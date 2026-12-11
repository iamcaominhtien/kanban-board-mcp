#!/usr/bin/env bash
# Runs the board in development with watch and reload, like `uvicorn --reload`, on the code in THIS checkout
# (including what is not committed):
#
#   - the UI: Vite's dev server with hot reload, at http://localhost:5173
#   - the server: rebuilt and restarted when a .rs file under server/ changes (debug build), on 127.0.0.1:8000,
#     where the UI's dev server forwards its API calls (ui/vite.config.ts)
#
# For a copy that follows `main` on GitHub instead, use scripts/web-live.sh.
#
#   scripts/web-dev.sh              # the board you already have (~/.kanban-board/config.json)
#   WEB_DEV_ISOLATED=1 scripts/web-dev.sh   # an empty board in a temporary folder, so a trial cannot touch your data
#
# The server watcher is cargo-watch (`cargo install cargo-watch --locked`) or watchexec (`brew install watchexec`);
# with neither, the server runs once without reload and the script says so.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SERVER_PORT=8000   # fixed: ui/vite.config.ts proxies to it

if lsof -iTCP:"$SERVER_PORT" -sTCP:LISTEN >/dev/null 2>&1; then
  echo "Port $SERVER_PORT is in use (the desktop app, web-live or another dev server?). Stop it first." >&2
  exit 1
fi

if [[ "${WEB_DEV_ISOLATED:-}" == "1" ]]; then
  TMP="$(mktemp -d)"
  export KANBAN_CONFIG_DIR="$TMP/config" KANBAN_DB_PATH="$TMP/data/kanban.db"
  mkdir -p "$KANBAN_CONFIG_DIR" "$TMP/data"
  echo "Isolated board in $TMP (removed when you stop this script)"
fi

[[ -d "$ROOT/ui/node_modules" ]] || (cd "$ROOT/ui" && npm ci --no-audit --no-fund)

PIDS=()
cleanup() {
  trap - INT TERM EXIT
  for pid in "${PIDS[@]:-}"; do [[ -n "$pid" ]] && kill "$pid" 2>/dev/null || true; done
  # the watcher's child (the server) can outlive the watcher: stop what still listens on our port
  lsof -tiTCP:"$SERVER_PORT" -sTCP:LISTEN 2>/dev/null | xargs -r kill 2>/dev/null || true
  # and the AI runner the server started (it can outlive the server); only this checkout's binary matches
  pkill -f "$ROOT/server/target/debug/kanban-server" 2>/dev/null || true
  [[ -n "${TMP:-}" ]] && rm -rf "$TMP"
  exit 0
}
trap cleanup INT TERM EXIT

cd "$ROOT/server"
RUN=(cargo run -p kanban-server -- --port "$SERVER_PORT")
if cargo watch --version >/dev/null 2>&1; then
  cargo watch -w crates -w bins -w Cargo.toml -w Cargo.lock -x 'run -p kanban-server -- --port 8000' &
elif command -v watchexec >/dev/null 2>&1; then
  watchexec -r -w crates -w bins -w Cargo.toml -w Cargo.lock -e rs,toml -- "${RUN[@]}" &
else
  echo "No cargo-watch or watchexec: the server will not restart on changes (cargo install cargo-watch --locked)." >&2
  "${RUN[@]}" &
fi
PIDS+=($!)

cd "$ROOT/ui"
echo "UI: http://localhost:5173   (server: http://127.0.0.1:$SERVER_PORT, first build takes a few minutes)"
npm run dev -- --host 127.0.0.1 &
PIDS+=($!)

wait
