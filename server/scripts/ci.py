#!/usr/bin/env python3
"""What `.github/workflows/ci.yml` runs to test only what a change can break, and to build only what changed.

    python3 scripts/ci.py plan HEAD^     # the crates to test, split over machines, as a line for $GITHUB_OUTPUT
    python3 scripts/ci.py plan --all     # every crate (the nightly run)
    python3 scripts/ci.py fresh          # after the cache is restored: let cargo reuse what did not change
    python3 scripts/ci.py trim           # before the cache is saved: drop what is not worth its size

A crate is tested when it, or a crate it is built from, changed. The nightly run tests everything, which also finds
what this misses: a test that starts the whole server can break on a crate it is not built from.
"""

import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

SERVER = Path(__file__).resolve().parent.parent
DEBUG = SERVER / "target" / "debug"
SOURCES = SERVER / "target" / "ci-sources.json"
# their tests also run on a real PostgreSQL and MariaDB: slow, so before the night only when they changed themselves
DATABASE_CRATES = {"kb-db", "kb-dbkit"}
# Built with every choice of crates: together they use every library with every feature, so cargo finds in the cache
# what it needs. Without them a few crates want some library with fewer features, and it and all above it are built again.
PROGRAMS = ("kanban-server", "kanban-mcp-stdio", "fake-claude")
MACHINES = 8
# test programs one machine builds and runs; a small change does not need four machines
PROGRAMS_PER_MACHINE = 25
# crates with a test of 20 to 50 seconds: as much work as this many more test programs
LONG_TESTS = {"kb-ai-api": 40, "kb-fuzzy": 15, "kb-richdoc": 15, "kb-notify": 15, "kb-db": 15}
# files no test reads
NO_TEST = re.compile(r"(README|PORTING)\.md$|^e2e/|^scripts/|^\.gitignore$|^rustfmt\.toml$")
LONG_AGO = 1_000_000_000


def git(*arguments):
    """The lines `git` prints, run in the server's folder."""
    return subprocess.run(["git", *arguments], cwd=SERVER, check=True, stdout=subprocess.PIPE, text=True).stdout.splitlines()


def crates():
    """`{name: {folder, needs, programs}}` of the workspace; `needs` has the crates of its tests too."""
    command = ["cargo", "metadata", "--format-version", "1", "--no-deps"]
    packages = json.loads(subprocess.run(command, cwd=SERVER, check=True, stdout=subprocess.PIPE).stdout)["packages"]
    names = {p["name"] for p in packages}
    return {
        p["name"]: {
            "folder": Path(p["manifest_path"]).parent.relative_to(SERVER).as_posix(),
            "needs": {d["name"] for d in p["dependencies"]} & names,
            "programs": 1 + sum("test" in t["kind"] for t in p["targets"]),
        }
        for p in packages
    }


def readers(path, workspace):
    """The crates whose Rust code names this file or a folder it is in (a golden file, a schema)."""
    # contract/golden/docs_routes/pages.json -> docs_routes/pages.json, pages.json, docs_routes, pages
    parts = [part for part in Path(path).parts if part not in ("contract", "golden")]
    words = {Path(part).stem for part in parts}
    found = set()
    for name, crate in workspace.items():
        for source in (SERVER / crate["folder"]).rglob("*.rs"):
            text = source.read_text(errors="replace")
            if any(re.search(rf"\b{re.escape(word)}\b", text) for word in words):
                found.add(name)
                break
    return found


def affected(changed, workspace):
    """The crates to test for these changed files (relative to the server's folder)."""
    hit = set()
    for path in changed:
        if NO_TEST.search(path):
            continue
        owner = [name for name, crate in workspace.items() if path.startswith(crate["folder"] + "/")]
        # a file nobody owns or names (Cargo.lock, a new kind of file) can change anything
        hit |= set(owner) or (path.startswith("contract/") and readers(path, workspace)) or set(workspace)
    while True:
        more = {name for name, crate in workspace.items() if crate["needs"] & hit} - hit
        if not more:
            return hit
        hit |= more


def split(chosen, workspace, machines=MACHINES):
    """The crates over as few machines as they need, evenly by their work; each has PROGRAMS too."""
    if not chosen:
        return []
    chosen = set(chosen) - set(PROGRAMS)
    work = lambda name: workspace[name]["programs"] + LONG_TESTS.get(name, 0)
    total = sum(map(work, chosen))
    parts = [[] for _ in range(max(1, min(machines, -(-total // PROGRAMS_PER_MACHINE))))]
    size = lambda part: sum(map(work, part))
    for name in sorted(chosen, key=lambda name: (-work(name), name)):
        min(parts, key=size).append(name)
    return [[*part, *PROGRAMS] for part in parts]


def plan(base):
    """Print `tests=` (the matrix) and `databases=` for a change since `base`, or for everything."""
    workspace = crates()
    chosen, databases = set(workspace), True
    if base != "--all":
        changed = git("diff", "--name-only", "--no-renames", "--relative", base, "HEAD", "--", ".")
        chosen = affected(changed, workspace)
        databases = any(path.startswith(tuple(workspace[name]["folder"] + "/" for name in DATABASE_CRATES)) for path in changed)
    parts = split(chosen, workspace)
    include = [{"part": f"{i}/{len(parts)}", "packages": " ".join(f"-p {n}" for n in part)} for i, part in enumerate(parts, 1)]
    print("tests=" + json.dumps(include))
    print("databases=" + json.dumps(databases))
    print("crates to test: " + (", ".join(sorted(chosen)) or "none"), file=sys.stderr)


def contents():
    """`{file: hash of its content}` of the server's files, as committed."""
    return {path: entry.split()[1] for entry, path in (line.split("\t") for line in git("ls-files", "-s"))}


def fresh():
    """Date every file the cached build already saw to long ago.

    Cargo compares dates, and a checkout dates every file to now, so without this it builds all our crates again.
    """
    before = json.loads(SOURCES.read_text()) if SOURCES.is_file() else {}
    same = [path for path, content in contents().items() if before.get(path) == content]
    for path in same:
        if (SERVER / path).is_file():
            os.utime(SERVER / path, (LONG_AGO, LONG_AGO))
    print(f"{len(same)} files as in the cached build")


def trim(keep_programs=False):
    """Drop the test programs (each holds the whole server) and note which sources the build saw.

    Only right after a build of the whole workspace: a crate it left out would later pass for built.
    `keep_programs` only takes the note (clippy makes no programs).
    """
    SOURCES.write_text(json.dumps(contents()))
    if keep_programs:
        return
    programs = {crate["folder"].split("/")[-1].replace("-", "_") for crate in crates().values()}
    for file in (DEBUG / "deps").iterdir():
        if file.suffix == "" and os.access(file, os.X_OK):
            file.unlink()
    for folder in (DEBUG / "incremental").glob("*"):
        if folder.name.rsplit("-", 1)[0] not in programs:
            shutil.rmtree(folder)


if __name__ == "__main__":
    match sys.argv[1:]:
        case ["plan", base]:
            plan(base)
        case ["fresh"]:
            fresh()
        case ["trim"]:
            trim()
        case ["trim", "--keep-programs"]:
            trim(keep_programs=True)
        case _:
            sys.exit(__doc__)
