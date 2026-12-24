#!/usr/bin/env python3
"""Run the workspace's tests with several test programs at a time.

    python3 scripts/test.py -p kb-docs -p kb-mcp        # the arguments choose packages as `cargo test` does
    python3 scripts/test.py --workspace --exclude kb-app

`cargo test` runs one test program after another, and many of ours mostly wait: for the board's own rhythm (a
reminder every 30 seconds, a schedule every 20) or for a server they started. This builds the same programs, then
runs JOBS of them at a time (`TEST_JOBS`, default one per core). Each is still a process of its own, started in
its crate's folder as cargo does, so its tests see nothing new. The longest of the last run start first. A failed
program's output is printed, and the exit code is 1.
"""

import concurrent.futures
import json
import os
import subprocess
import sys
import time
from pathlib import Path

SERVER = Path(__file__).resolve().parent.parent
TIMES = SERVER / "target" / "test-times.json"
SLOWEST_SHOWN = 10


def build(chosen):
    """Build the chosen packages' test programs; `[(name, program, folder)]`."""
    command = ["cargo", "test", "--no-run", "--message-format=json-render-diagnostics", *chosen]
    done = subprocess.run(command, cwd=SERVER, stdout=subprocess.PIPE, text=True)
    if done.returncode:
        sys.exit(done.returncode)
    programs = []
    for line in done.stdout.splitlines():
        message = json.loads(line) if line.startswith("{") else {}
        if message.get("executable") and message["profile"]["test"]:
            folder = Path(message["manifest_path"]).parent
            programs.append((f"{folder.name}/{message['target']['name']}", message["executable"], folder))
    return programs


def run(program):
    """Run one program: `(name, seconds, exit code, output)`."""
    name, executable, folder = program
    started = time.monotonic()
    done = subprocess.run(
        [executable],
        cwd=folder,
        env={**os.environ, "CARGO_MANIFEST_DIR": str(folder)},
        stdin=subprocess.DEVNULL,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        errors="replace",
    )
    return name, time.monotonic() - started, done.returncode, done.stdout


def main():
    programs = build(sys.argv[1:])
    if not programs:
        sys.exit("no test programs: check the package names")
    last = json.loads(TIMES.read_text()) if TIMES.is_file() else {}
    programs.sort(key=lambda p: -last.get(p[0], 0))
    jobs = int(os.environ.get("TEST_JOBS") or os.cpu_count() or 1)
    print(f"{len(programs)} test programs, {jobs} at a time", flush=True)
    started = time.monotonic()
    times, failed, passed = {}, [], 0
    with concurrent.futures.ThreadPoolExecutor(jobs) as pool:
        for name, seconds, code, output in pool.map(run, programs):
            times[name] = round(seconds, 1)
            passed += sum(line.startswith("test ") and line.endswith(" ... ok") for line in output.splitlines())
            if code:
                failed.append(name)
                print(f"\n=== FAILED {name} (exit code {code})\n{output}", flush=True)
    TIMES.write_text(json.dumps({**last, **times}))
    for name, seconds in sorted(times.items(), key=lambda t: -t[1])[:SLOWEST_SHOWN]:
        print(f"{seconds:7.1f} s  {name}")
    print(f"{passed} tests passed, {len(failed)} programs failed, {time.monotonic() - started:.0f} s")
    if failed:
        sys.exit("failed: " + ", ".join(failed))


if __name__ == "__main__":
    main()
