---
name: release-bump
description: >-
  Checklist for bumping the release version and updating CHANGELOG.md in
  kanban-board-mcp so GitHub Actions "Auto Release on PR Merge" triggers cleanly.
  Use when preparing a release PR or bumping the app version.
---

# Release Version Bump Checklist (`kanban-board-mcp`)

## Files to Update Together
Always bump **every** version file to the same `X.Y.Z` (never exclude lockfiles when searching for the previous version):

1. `server/Cargo.toml` — `[workspace.package] version = "X.Y.Z"`
2. `server/Cargo.lock` — run `cd server && cargo update --workspace --offline` (required because `desktop/scripts/build-server.sh` builds with `cargo build --release --locked`)
3. `ui/package.json` — `"version": "X.Y.Z"`
4. `ui/package-lock.json` — both top-level `"version"` and `packages[""].version`
5. `desktop/package.json` — `"version": "X.Y.Z"`
6. `desktop/package-lock.json` — both top-level `"version"` and `packages[""].version`
7. `CHANGELOG.md` — add a `## [X.Y.Z] - YYYY-MM-DD` section directly under `## [Unreleased]`

## Pre-PR Verification
Before opening or merging the release PR, verify `.github/workflows/release.yml` guards:
1. `git tag --list "vX.Y.Z"` returns empty (tag does not exist yet).
2. `grep -q "## \[X.Y.Z\]" CHANGELOG.md` succeeds.
3. All 5 package/manifest/lock files report the exact same `X.Y.Z`:
   ```bash
   node -e '
     for (const f of ["ui/package.json", "ui/package-lock.json", "desktop/package.json", "desktop/package-lock.json"]) {
       const j = require("./" + f);
       console.log(f, j.version, j.packages?.[""]?.version ?? "");
     }
   '
   grep '^version =' server/Cargo.toml
   (cd server && cargo metadata --locked --format-version 1 >/dev/null && echo "Cargo.lock OK")
   ```
