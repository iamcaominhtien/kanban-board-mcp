#!/usr/bin/env bash
# Starts a built AppImage in a sandbox and checks that the server it starts answers GET /health within 30 seconds.
# Needs a display: run it under Xvfb (`xvfb-run -a desktop/scripts/smoke-appimage.sh <file.AppImage>`).
# The installed program of the deb can be given instead: it takes the same start.
# It starts the AppImage with --appimage-extract-and-run, so it needs no FUSE (CI runners have none).
set -euo pipefail

APPIMAGE="$(realpath "${1:?usage: smoke-appimage.sh <file.AppImage>}")"
[[ -x "$APPIMAGE" ]] || chmod +x "$APPIMAGE"

SANDBOX="$(mktemp -d)"
mkdir -p "$SANDBOX/home" "$SANDBOX/config" "$SANDBOX/tmp"
ARGS=(--appimage-extract-and-run)
# Chromium refuses to run as root with its sandbox
if [[ "$(id -u)" == 0 ]]; then ARGS+=(--no-sandbox); fi

# none of the caller's board settings reach the app: it must not open anyone's database
for name in $(compgen -e | grep '^KANBAN_' || true); do unset "$name"; done
HOME="$SANDBOX/home" XDG_CONFIG_HOME="$SANDBOX/home/.config" TMPDIR="$SANDBOX/tmp" \
    KANBAN_CONFIG_DIR="$SANDBOX/config" KANBAN_LOG_DIR="$SANDBOX/logs" \
    setsid "$APPIMAGE" "${ARGS[@]}" > "$SANDBOX/app.log" 2>&1 &
APP_PID=$!

stop() {
    kill -TERM -- "-$APP_PID" 2>/dev/null || true
    sleep 1
    kill -KILL -- "-$APP_PID" 2>/dev/null || true
    rm -rf "$SANDBOX"
}
trap stop EXIT

# the server records the address it answers on in server.json of its config folder
for (( second = 1; second <= 30; second++ )); do
    URL="$(sed -n 's/.*"url":[[:space:]]*"\([^"]*\)".*/\1/p' "$SANDBOX/config/server.json" 2>/dev/null || true)"
    if [[ -n "$URL" ]] && curl -fsS --max-time 2 "$URL/health" > /dev/null 2>&1; then
        echo "✓ $(basename "$APPIMAGE") answered $URL/health after about ${second}s"
        exit 0
    fi
    kill -0 "$APP_PID" 2>/dev/null || break
    sleep 1
done
echo "ERROR: $(basename "$APPIMAGE") did not answer on its port within 30 seconds:" >&2
cat "$SANDBOX/app.log" >&2
exit 1
