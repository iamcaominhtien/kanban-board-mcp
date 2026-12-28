#!/usr/bin/env python3
"""Refuses a new direct read of the computer's clock in the crates whose time a test can move.

`kb_base::time::now()` (and `local_now()`) is the one that reads it. A line that must read it itself says why in a
comment on the same line: `// real time: how long it took`. It reads the text line by line, so it catches the
forgotten `Utc::now()`, not a renamed import or a time the database makes (`datetime('now')`).

    python3 scripts/check_clock.py        # in server/
"""

import re
import sys
from pathlib import Path

CRATES = (
    "kb-ai", "kb-ai-api", "kb-ai-know", "kb-ai-run", "kb-ai-scan", "kb-ai-work", "kb-app", "kb-assist", "kb-base",
    "kb-board", "kb-db", "kb-dbkit", "kb-docs", "kb-doctext", "kb-draw", "kb-ideas", "kb-mcp", "kb-notify",
    "kb-skills",
)
ALLOWED_FILE = "kb-base/src/time.rs"
# `now` with or without its brackets: `unwrap_or_else(Utc::now)` reads the clock too
READ = re.compile(r"\b(?:Utc|Local|SystemTime)::now\b")
REASON = re.compile(r"//\s*real time:\s*\S")


def offenders(crates: Path) -> list[str]:
    """`file:line: text` of every direct read under `crates`/*/src that gives no reason."""
    found = []
    for name in CRATES:
        for path in sorted((crates / name / "src").rglob("*.rs")):
            where = path.relative_to(crates).as_posix()
            if where == ALLOWED_FILE:
                continue
            for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
                if line.lstrip().startswith("//") or not READ.search(line) or REASON.search(line):
                    continue
                found.append(f"{where}:{number}: {line.strip()}")
    return found


def main() -> int:
    found = offenders(Path(__file__).resolve().parent.parent / "crates")
    if not found:
        return 0
    print("\n".join(found))
    print(
        "\nA test cannot move this time. Use kb_base::time::now() or local_now(); where the real time is meant "
        "(how long something took, a timeout, a temporary name, the app's log), add `// real time: <why>` to the line.",
        file=sys.stderr,
    )
    return 1


if __name__ == "__main__":
    sys.exit(main())
