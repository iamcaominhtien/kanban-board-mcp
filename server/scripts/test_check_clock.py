"""Tests of check_clock.py."""

import tempfile
import unittest
from pathlib import Path

import check_clock


class CheckClock(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.crates = Path(self.tmp.name)

    def write(self, where, text):
        path = self.crates / where
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")

    def test_a_direct_read_is_refused_and_passes_once_removed(self):
        for crate in check_clock.CRATES:
            for read in ("Utc::now()", "chrono::Local::now()", "at.unwrap_or_else(Utc::now)", "std::time::SystemTime::now()"):
                with self.subTest(crate=crate, read=read):
                    self.write(f"{crate}/src/a/b.rs", f"fn f() {{\n    let t = {read};\n}}\n")
                    self.assertEqual([f"{crate}/src/a/b.rs:2: let t = {read};"], check_clock.offenders(self.crates))
                    self.write(f"{crate}/src/a/b.rs", "fn f() {\n    let t = kb_base::time::now();\n}\n")
                    self.assertEqual([], check_clock.offenders(self.crates))

    def test_a_line_that_says_why_passes(self):
        self.write("kb-ai/src/a.rs", "let t = Utc::now(); // real time: how long it took\n// Utc::now() in a comment\n")
        self.assertEqual([], check_clock.offenders(self.crates))

    def test_a_reason_is_needed(self):
        for comment in ("// real time:", "// not real time: x"):
            with self.subTest(comment=comment):
                self.write("kb-ai/src/a.rs", f"let t = Utc::now(); {comment}\n")
                self.assertEqual(1, len(check_clock.offenders(self.crates)))

    def test_the_clock_itself_and_other_crates_are_not_looked_at(self):
        self.write("kb-base/src/time.rs", "Utc::now()\n")
        self.write("kb-log/src/a.rs", "Utc::now()\n")
        self.assertEqual([], check_clock.offenders(self.crates))

    def test_the_repository_passes(self):
        self.assertEqual([], check_clock.offenders(Path(__file__).resolve().parent.parent / "crates"))


if __name__ == "__main__":
    unittest.main()
