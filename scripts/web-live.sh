#!/usr/bin/env bash
# Runs the board as a web app that follows the newest `main` on GitHub, with no desktop build.
#
#   scripts/web-live.sh run        # foreground: sync, build, serve, and keep checking for a new main
#   scripts/web-live.sh once       # sync and build once (no server), e.g. to warm the build caches
#   scripts/web-live.sh install    # a macOS LaunchAgent: starts at login, restarts if it stops
#   scripts/web-live.sh uninstall  # removes the LaunchAgent (the server stops with it)
#   scripts/web-live.sh status     # what is running, which commit, where the log is
#
# How it works: it keeps its own clone of the repository (never your working checkout, so your uncommitted work and
# branches are not touched) in $WEB_LIVE_HOME/src. Every WEB_LIVE_INTERVAL seconds it fetches origin/main. When main has
# moved it builds the Rust server (only when server/ changed) and the UI (only when ui/ or CHANGELOG.md changed),
# swaps both in together and restarts the server on the same port. Open tabs notice the new build (a small script is
# added to the served index.html, not to the repository) and reload themselves when you are not typing.
#
# The server uses the board you already have (~/.kanban-board/config.json), so it is the same data as the desktop app:
# do not run the two at the same time on one SQLite file. The server listens on 127.0.0.1 only.
#
# Settings (environment): WEB_LIVE_HOME (default ~/.kanban-board/web-live), WEB_LIVE_PORT (10001), WEB_LIVE_BRANCH (main),
# WEB_LIVE_INTERVAL (60 seconds), WEB_LIVE_REMOTE (the origin URL of this checkout).
set -euo pipefail

REPO="${WEB_LIVE_REPO:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
HOME_DIR="${WEB_LIVE_HOME:-$HOME/.kanban-board/web-live}"
PORT="${WEB_LIVE_PORT:-10001}"
BRANCH="${WEB_LIVE_BRANCH:-main}"
INTERVAL="${WEB_LIVE_INTERVAL:-60}"
SRC="$HOME_DIR/src"
LIVE_UI="$HOME_DIR/ui"
BIN="$HOME_DIR/bin/kanban-server"
STATE="$HOME_DIR/state"
LOG="$HOME_DIR/web-live.log"
SERVER_LOG="$HOME_DIR/server.log"
PIDFILE="$STATE/server.pid"
LABEL="com.kanban-board.web-live"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"

mkdir -p "$HOME_DIR" "$STATE" "$HOME_DIR/bin" "$LIVE_UI"

log() { printf '%s  %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$*" | tee -a "$LOG" >&2; }

remote_url() {
  if [[ -n "${WEB_LIVE_REMOTE:-}" ]]; then printf '%s' "$WEB_LIVE_REMOTE"; else git -C "$REPO" remote get-url origin; fi
}

ensure_clone() {
  if [[ -d "$SRC/.git" ]]; then return; fi
  log "Cloning $(remote_url) ($BRANCH) into $SRC"
  git clone --quiet --single-branch --branch "$BRANCH" "$(remote_url)" "$SRC"
}

# Writes the paths that changed between two commits ("all" when there is no earlier commit).
changed_paths() {
  local old="$1" new="$2"
  if [[ "$old" == "none" ]] || ! git -C "$SRC" cat-file -e "$old^{commit}" 2>/dev/null; then echo "all"; return; fi
  git -C "$SRC" diff --name-only "$old" "$new"
}

# True when any changed path matches one of the egrep patterns.
touched() {
  local changed="$1"; shift
  [[ "$changed" == "all" ]] && return 0
  grep -Eq "$1" <<<"$changed"
}

build_ui() {
  log "Building the UI"
  (
    cd "$SRC/ui"
    if [[ ! -d node_modules ]] || ! cmp -s package-lock.json node_modules/.web-live-lock; then
      npm ci --no-audit --no-fund
      cp package-lock.json node_modules/.web-live-lock
    fi
    exec npm run build
  ) &
  wait $!   # in the background and waited for, so a stop signal is handled at once, not after the build
}

build_server() {
  log "Building the server (release; the first build takes several minutes)"
  (cd "$SRC/server" && exec cargo build --release --locked -p kanban-server) &
  wait $!
}

# Copies the built UI to the folder the server reads and adds the reload script to its index.html.
publish_ui() {
  local sha="$1"
  local stage="$HOME_DIR/ui.stage"
  rm -rf "$stage"
  cp -R "$SRC/ui/dist" "$stage"
  cat >"$stage/web-live-reload.js" <<'JS'
// Added by scripts/web-live.sh: reloads this tab when a newer build of main is being served.
(function () {
  var current = null;
  function build() {
    return fetch('/web-live-build.txt', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.text() : null; })
      .then(function (t) { t = t && t.trim(); return t && /^[0-9a-f]{7,40}$/.test(t) ? t : null; })
      .catch(function () { return null; });
  }
  function typing() {
    var a = document.activeElement;
    return !!a && a !== document.body && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable);
  }
  function check() {
    build().then(function (now) {
      if (!now) return;
      if (current === null) { current = now; return; }
      if (now !== current && !typing()) location.reload();
    });
  }
  check();
  setInterval(check, 15000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) check(); });
})();
JS
  printf '%s\n' "${sha:0:12}" >"$stage/web-live-build.txt"
  perl -0pi -e 's#</body>#<script src="/web-live-reload.js"></script></body>#' "$stage/index.html"
  grep -q web-live-reload.js "$stage/index.html" || { log "index.html has no </body>: reload script not added"; }
  # keep the old files for a moment so tabs that still hold them can load their chunks, then swap
  rsync -a "$stage/" "$LIVE_UI/"
  # the build id goes last: a tab reloads only once every file of the new build is in place
  printf '%s\n' "${sha:0:12}" >"$LIVE_UI/web-live-build.txt"
  rm -rf "$stage"
}

drawio_dir() {
  if [[ -f "$REPO/dist-drawio/index.html" ]]; then printf '%s' "$REPO/dist-drawio"; return; fi
  if [[ -f "$SRC/dist-drawio/index.html" ]]; then printf '%s' "$SRC/dist-drawio"; return; fi
  if [[ -x "$SRC/desktop/scripts/fetch-drawio.sh" ]] && "$SRC/desktop/scripts/fetch-drawio.sh" >&2; then
    printf '%s' "$SRC/dist-drawio"
  fi
}

stop_server() {
  [[ -f "$PIDFILE" ]] || return 0
  local pid; pid="$(cat "$PIDFILE")"
  if kill -0 "$pid" 2>/dev/null; then
    kill "$pid" 2>/dev/null || true
    for _ in $(seq 1 50); do kill -0 "$pid" 2>/dev/null || break; sleep 0.2; done
    kill -9 "$pid" 2>/dev/null || true
  fi
  rm -f "$PIDFILE"
}

server_alive() { [[ -f "$PIDFILE" ]] && kill -0 "$(cat "$PIDFILE")" 2>/dev/null; }

start_server() {
  [[ -x "$BIN" ]] || return 0
  local drawio; drawio="$(drawio_dir || true)"
  log "Starting the server on http://127.0.0.1:$PORT"
  (
    export KANBAN_PORT="$PORT" KANBAN_UI_DIST="$LIVE_UI"
    [[ -n "$drawio" ]] && export KANBAN_DRAWIO_DIR="$drawio"
    exec "$BIN" </dev/null >>"$SERVER_LOG" 2>&1
  ) &
  echo $! >"$PIDFILE"
}

# One round: fetch main; when it moved, build, swap and restart. Returns 0 either way.
sync_once() {
  ensure_clone
  git -C "$SRC" fetch --quiet origin "$BRANCH" || { log "git fetch failed (offline?): keeping the current build"; return 0; }
  local new old failed
  new="$(git -C "$SRC" rev-parse FETCH_HEAD)"
  old="$(cat "$STATE/sha" 2>/dev/null || echo none)"
  failed="$(cat "$STATE/failed" 2>/dev/null || echo none)"
  if [[ "$new" == "$old" || "$new" == "$failed" ]]; then return 0; fi

  log "main moved: ${old:0:8} -> ${new:0:8}"
  git -C "$SRC" checkout --quiet --force --detach "$new"
  local changed; changed="$(changed_paths "$old" "$new")"
  local need_server=0 need_ui=0
  touched "$changed" '^(server/|Cargo)' && need_server=1
  touched "$changed" '^(ui/|CHANGELOG.md)' && need_ui=1
  [[ -x "$BIN" ]] || need_server=1
  [[ -f "$LIVE_UI/index.html" ]] || need_ui=1

  if { [[ $need_server == 1 ]] && ! build_server; } || { [[ $need_ui == 1 ]] && ! build_ui; }; then
    echo "$new" >"$STATE/failed"
    log "Build failed for ${new:0:8}: still serving ${old:0:8}. It is tried again when main moves."
    return 0
  fi

  if [[ $need_server == 1 ]]; then
    cp "$SRC/server/target/release/kanban-server" "$BIN.new" && mv "$BIN.new" "$BIN"
  fi
  # the UI always carries the new build id (it is what open tabs compare)
  if [[ $need_ui == 1 ]]; then publish_ui "$new"; else printf '%s\n' "${new:0:12}" >"$LIVE_UI/web-live-build.txt"; fi
  echo "$new" >"$STATE/sha"
  rm -f "$STATE/failed"
  if [[ $need_server == 1 ]]; then stop_server; fi
  log "Now serving ${new:0:8}"
}

# Sends TERM to a process and everything it started.
kill_tree() {
  local pid="$1" child
  for child in $(pgrep -P "$pid" 2>/dev/null || true); do kill_tree "$child"; done
  kill "$pid" 2>/dev/null || true
}

cmd_run() {
  trap 'log "Stopping"; for j in $(jobs -p); do kill_tree "$j"; done; stop_server; exit 0' INT TERM
  log "web-live starting (branch $BRANCH, every ${INTERVAL}s, port $PORT)"
  while true; do
    sync_once || log "sync round failed"
    server_alive || start_server
    # `wait` returns at once when a signal arrives, so the trap above runs without waiting out the sleep
    sleep "$INTERVAL" & wait $! || true
  done
}

cmd_install() {
  [[ "$(uname)" == "Darwin" ]] || { echo "install is for macOS (launchd); on Linux run this under systemd or tmux" >&2; exit 1; }
  mkdir -p "$(dirname "$PLIST")"
  # the agent runs a copy, so switching branches in this checkout cannot break it; run `install` again to update it
  cp "${BASH_SOURCE[0]}" "$HOME_DIR/web-live.sh"
  chmod +x "$HOME_DIR/web-live.sh"
  cat >"$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array><string>/bin/bash</string><string>$HOME_DIR/web-live.sh</string><string>run</string></array>
  <key>EnvironmentVariables</key><dict>
    <key>PATH</key><string>$PATH</string>
    <key>HOME</key><string>$HOME</string>
    <key>WEB_LIVE_REPO</key><string>$REPO</string>
    <key>WEB_LIVE_REMOTE</key><string>$(remote_url)</string>
    <key>WEB_LIVE_PORT</key><string>$PORT</string>
    <key>WEB_LIVE_BRANCH</key><string>$BRANCH</string>
    <key>WEB_LIVE_INTERVAL</key><string>$INTERVAL</string>
  </dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>$HOME_DIR/launchd.out</string>
  <key>StandardErrorPath</key><string>$HOME_DIR/launchd.err</string>
</dict></plist>
EOF
  launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
  launchctl bootstrap "gui/$(id -u)" "$PLIST"
  echo "Installed. First start builds everything (several minutes); watch: tail -f $LOG"
  echo "Open http://127.0.0.1:$PORT when 'Now serving' appears."
}

cmd_uninstall() {
  launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
  rm -f "$PLIST"
  stop_server
  echo "Removed. Files stay in $HOME_DIR (delete it to reclaim the disk)."
}

cmd_status() {
  if server_alive; then echo "server: running (pid $(cat "$PIDFILE")) on http://127.0.0.1:$PORT"; else echo "server: not running"; fi
  echo "commit: $(cut -c1-8 "$STATE/sha" 2>/dev/null || echo none)   failed: $(cut -c1-8 "$STATE/failed" 2>/dev/null || echo none)"
  echo "log:    $LOG"
  if launchctl print "gui/$(id -u)/$LABEL" >/dev/null 2>&1; then echo "launchd: installed"; else echo "launchd: not installed"; fi
}

case "${1:-run}" in
  run) cmd_run ;;
  once) sync_once ;;
  install) cmd_install ;;
  uninstall) cmd_uninstall ;;
  status) cmd_status ;;
  *) sed -n 2,9p "${BASH_SOURCE[0]}"; exit 2 ;;
esac
