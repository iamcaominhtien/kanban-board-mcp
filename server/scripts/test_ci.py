"""Tests of ci.py: `python3 -m unittest discover -s scripts -p 'test_*.py'`, from server/."""

import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import ci

WORKSPACE = ci.crates()


def affected(*paths):
    return ci.affected(paths, WORKSPACE)


class Affected(unittest.TestCase):
    def test_a_crate_and_all_that_are_built_from_it(self):
        chosen = affected("crates/kb-mcp/src/lib.rs")
        self.assertLessEqual({"kb-mcp", "kb-app", "kanban-server"}, chosen)
        self.assertNotIn("kb-docs", chosen)
        self.assertLessEqual({"kb-docs", "kb-mcp"}, affected("crates/kb-docs/src/docs/pages.rs"))

    def test_a_test_file_counts_as_its_crate(self):
        self.assertIn("kb-docs", affected("crates/kb-docs/tests/test_docs.rs"))

    def test_a_contract_file_reaches_the_crates_that_name_it(self):
        chosen = affected("contract/mcp-tools.json")
        self.assertIn("kb-mcp", chosen)
        self.assertNotIn("kb-docs", chosen)
        self.assertIn("kb-files", affected("contract/golden/mimetypes.json"))

    def test_what_nobody_owns_reaches_everything(self):
        for path in ("Cargo.lock", "Cargo.toml", "contract/golden/no_crate_names_this.json", "new-folder/file"):
            self.assertEqual(affected(path), set(WORKSPACE), path)

    def test_text_and_e2e_reach_nothing(self):
        self.assertEqual(affected("README.md", "e2e/scenarios/01.mjs", "scripts/test.py"), set())


class Split(unittest.TestCase):
    def test_every_crate_once_on_as_few_machines_as_needed(self):
        parts = ci.split(set(WORKSPACE), WORKSPACE)
        self.assertEqual(sorted(sum(parts, [])), sorted(WORKSPACE))
        self.assertEqual(len(parts), ci.MACHINES)
        self.assertEqual(ci.split({"kanban-server"}, WORKSPACE), [["kanban-server"]])
        self.assertEqual(ci.split(set(), WORKSPACE), [])


class Fresh(unittest.TestCase):
    def test_only_files_with_the_content_the_build_saw_become_old(self):
        with tempfile.TemporaryDirectory() as folder:
            server = Path(folder)
            for name in ("same.rs", "changed.rs", "new.rs"):
                (server / name).write_text(name)
            note = server / "ci-sources.json"
            note.write_text(json.dumps({"same.rs": "1", "changed.rs": "1", "deleted.rs": "1"}))
            now = {"same.rs": "1", "changed.rs": "2", "new.rs": "1"}
            with mock.patch.multiple(ci, SERVER=server, SOURCES=note, contents=lambda: now):
                ci.fresh()
            old = {p.name for p in server.glob("*.rs") if os.stat(p).st_mtime == ci.LONG_AGO}
            self.assertEqual(old, {"same.rs"})


if __name__ == "__main__":
    unittest.main()
