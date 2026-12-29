#!/usr/bin/env bash
# A KDE Plasma session in a sandbox, for trying the desktop layer without a graphics card and without a real desktop.
#
#   kde.sh start x11|wayland [1|2]   start Plasma with desktop icons and a panel, on one or two displays
#   kde.sh run COMMAND...            run a command inside the session
#   kde.sh shot FILE.png             take a picture of the whole screen
#   kde.sh displays 1|2              plug the second display in or out (X11)
#   kde.sh restart-shell             restart plasmashell, as after a crash of it
#   kde.sh stop                      end the session and everything started in it
#
# Needs the Ubuntu 24.04 packages named in README.md ("Try it on Linux"). KDE_TRIAL_DIR is the folder of the session
# (its own home folder, so your settings are never read or written), KDE_TRIAL_DISPLAY the X display number (97).
set -euo pipefail

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
dir=${KDE_TRIAL_DIR:-${TMPDIR:-/tmp}/home-trial-kde}
number=${KDE_TRIAL_DISPLAY:-97}
env_file=$dir/session.env

fail() {
  echo "kde.sh: $1" >&2
  exit 1
}

need_session() {
  [[ -f $env_file ]] || fail "no session is running. Start one: kde.sh start x11"
}

# Waits until the command answers, at most the given number of seconds.
wait_for() {
  local seconds=$1 what=$2
  shift 2
  for ((i = 0; i < seconds * 5; i++)); do
    if "$@" >/dev/null 2>&1; then return 0; fi
    sleep 0.2
  done
  fail "$what did not start in $seconds s, see $dir/*.log"
}

# Remembers a program of the session, so that stop ends exactly these.
remember() {
  echo "$1" >>"$dir/pids"
}

in_session() {
  (
    set -a
    # shellcheck source=/dev/null
    source "$env_file"
    set +a
    exec "$@"
  )
}

has_desktop_window() {
  in_session xdotool search --class plasmashell
}

# Prints the window in which KWin shows its second Wayland display.
second_display() {
  # xdotool finds these windows by name in no way, so take the list of xwininfo, the topmost first
  DISPLAY=$1 xwininfo -root -tree | awk '/KDE Wayland Compositor/ { seen += 1; if (seen == 1) top = $1 } END { if (seen < 2) exit 1; print top }'
}

displays() {
  local count=$1 line=(--output DUMMY0 --mode 1280x800 --pos 0x0 --primary)
  if [[ $count == 2 ]]; then
    # the driver has a mode of this size for every output that is connected or not
    DISPLAY=:$number xrandr --addmode DUMMY1 1280x800 2>/dev/null || true
    line+=(--output DUMMY1 --mode 1280x800 --pos 1280x0)
  else
    line+=(--output DUMMY1 --off)
  fi
  DISPLAY=:$number xrandr "${line[@]}"
}

write_home() {
  local home=$dir/home
  # each session starts from a fresh home folder; only one that this script made is ever removed
  if [[ -f $dir/made-by-kde.sh ]]; then rm -rf "$home"; fi
  [[ ! -e $home ]] || fail "$home exists and is not from this script. Name another folder in KDE_TRIAL_DIR"
  touch "$dir/made-by-kde.sh"
  mkdir -p "$home/Desktop" "$home/.config" "$home/.local/share" "$dir/run"
  chmod 700 "$dir/run"
  echo "a file on the desktop" >"$home/Desktop/notes.txt"
  mkdir -p "$home/Desktop/Work"
  printf '[KDE Action Restrictions]\n' >"$home/.config/kdeglobals"
  # no welcome window, no lock while a test runs, no session dialogs
  printf '[Daemon]\nAutolock=false\nLockOnResume=false\n' >"$home/.config/kscreenlockerrc"
  printf '[General]\nconfirmLogout=false\nloginMode=emptySession\n' >"$home/.config/ksmserverrc"
  printf '[Compositing]\nBackend=OpenGL\nEnabled=true\nWindowsBlockCompositing=false\n' >"$home/.config/kwinrc"
  printf '[Basic Settings]\nIndexing-Enabled=false\n' >"$home/.config/baloofilerc"
}

start() {
  local mode=${1:-x11} count=${2:-1}
  [[ $mode == x11 || $mode == wayland ]] || fail "start x11 or start wayland"
  [[ $count == 1 || $count == 2 ]] || fail "one or two displays"
  [[ ! -f $env_file ]] || fail "a session is running already. End it: kde.sh stop"
  for program in Xorg dbus-daemon kwin_x11 plasmashell xrandr xdotool import; do
    command -v "$program" >/dev/null || fail "$program is missing, see README.md, \"Try it on Linux\""
  done
  mkdir -p "$dir"
  : >"$dir/pids"
  trap 'stop >/dev/null' ERR EXIT # a start that fails leaves nothing running
  write_home

  setsid Xorg ":$number" -config "$here/xorg-dummy.conf" -logfile "$dir/xorg.log" -noreset -ac >"$dir/xorg.out.log" 2>&1 &
  remember $!
  export DISPLAY=:$number
  wait_for 15 "the display server" xrandr
  displays "$([[ $mode == x11 ]] && echo "$count" || echo 2)"

  export HOME=$dir/home XDG_RUNTIME_DIR=$dir/run XDG_CONFIG_HOME=$dir/home/.config XDG_DATA_HOME=$dir/home/.local/share
  export XDG_CACHE_HOME=$dir/home/.cache XDG_CURRENT_DESKTOP=KDE KDE_FULL_SESSION=true KDE_SESSION_VERSION=5
  export XDG_MENU_PREFIX=plasma- LIBGL_ALWAYS_SOFTWARE=1 QT_LOGGING_RULES='*.debug=false'
  export XDG_CONFIG_DIRS=/etc/xdg XDG_DATA_DIRS=/usr/local/share:/usr/share DBUS_SESSION_BUS_ADDRESS=unix:path=$dir/run/bus
  setsid dbus-daemon --session --nofork --nopidfile "--address=$DBUS_SESSION_BUS_ADDRESS" >"$dir/dbus.log" 2>&1 &
  remember $!
  wait_for 5 "the message bus" test -S "$dir/run/bus"

  # Chromium does not run its own sandbox as root, which is what a container usually is
  if [[ $(id -u) == 0 ]]; then export ELECTRON_DISABLE_SANDBOX=1; fi

  local outer=$DISPLAY inner=$DISPLAY
  if [[ $mode == x11 ]]; then
    export XDG_SESSION_TYPE=x11
    setsid kwin_x11 --replace >"$dir/kwin.log" 2>&1 &
    remember $!
    wait_for 20 "KWin" sh -c 'xprop -root _NET_SUPPORTING_WM_CHECK | grep -q "window id"'
  else
    # KWin's own Wayland session inside a window of the display server, so that xdotool can move its pointer
    export XDG_SESSION_TYPE=wayland WAYLAND_DISPLAY=wayland-trial
    # the installed program carries a capability that a container may not give, and then does not start: a copy has none
    cp "$(command -v kwin_wayland)" "$dir/kwin_wayland"
    QT_QPA_PLATFORM='' setsid "$dir/kwin_wayland" --x11-display "$outer" --width 1280 --height 800 --output-count "$count" \
      --socket wayland-trial --xwayland >"$dir/kwin.log" 2>&1 &
    remember $!
    wait_for 20 "KWin" test -S "$dir/run/wayland-trial"
    wait_for 20 "XWayland" sh -c "ls /tmp/.X11-unix | grep -v X$number | grep -q ."
    inner=:$(find /tmp/.X11-unix -name 'X*' -newer "$dir/run/bus" ! -name "X$number" -printf '%f\n' | sort | head -1 | tr -d X)
    export QT_QPA_PLATFORM=wayland
  fi
  export DISPLAY=$inner
  {
    for name in HOME XDG_RUNTIME_DIR XDG_CONFIG_HOME XDG_DATA_HOME XDG_CACHE_HOME XDG_CURRENT_DESKTOP KDE_FULL_SESSION \
      KDE_SESSION_VERSION XDG_MENU_PREFIX LIBGL_ALWAYS_SOFTWARE QT_LOGGING_RULES XDG_CONFIG_DIRS XDG_DATA_DIRS \
      DBUS_SESSION_BUS_ADDRESS XDG_SESSION_TYPE DISPLAY WAYLAND_DISPLAY QT_QPA_PLATFORM ELECTRON_DISABLE_SANDBOX; do
      [[ -z ${!name-} ]] || printf '%s=%q\n' "$name" "${!name}"
    done
    printf 'KDE_TRIAL_OUTER=%q\n' "$outer"
  } >"$env_file"
  setsid plasmashell --no-respawn >"$dir/plasmashell.log" 2>&1 &
  remember $!
  if [[ $mode == x11 ]]; then
    wait_for 40 "the desktop" has_desktop_window
  else
    wait_for 40 "the desktop" sh -c "dbus-send --session --print-reply --dest=org.kde.plasmashell /PlasmaShell org.freedesktop.DBus.Peer.Ping"
  fi
  if [[ $mode == wayland && $count == 2 ]]; then
    # KWin opens one window for each display, both at the same place
    wait_for 20 "the second display" second_display "$outer"
    DISPLAY=$outer xdotool windowmove "$(second_display "$outer")" 1280 0
  fi
  sleep 3 # the wallpaper and the icons are painted after the window is there
  trap - ERR EXIT
  echo "KDE Plasma runs on $mode with $count display(s). Pictures: kde.sh shot FILE.png. End it: kde.sh stop"
}

restart_shell() {
  need_session
  in_session kquitapp5 plasmashell >/dev/null 2>&1 || true
  sleep 1
  in_session setsid plasmashell --no-respawn >>"$dir/plasmashell.log" 2>&1 &
  remember $!
  sleep 5
}

stop() {
  [[ -f $dir/pids ]] || { echo "kde.sh: no session is running"; return 0; }
  # last started, first ended; each was started with setsid, so its children go with it
  tac "$dir/pids" | while read -r pid; do
    kill -TERM -- "-$pid" 2>/dev/null || true
  done
  sleep 1
  while read -r pid; do
    kill -KILL -- "-$pid" 2>/dev/null || true
  done <"$dir/pids"
  rm -f "$env_file" "$dir/pids"
  echo "The session is ended. Its folder stays: $dir"
}

case ${1:-} in
start)
  shift
  start "$@"
  ;;
run)
  shift
  need_session
  in_session "$@"
  ;;
shot)
  need_session
  [[ -n ${2:-} ]] || fail "shot needs a file name"
  DISPLAY=:$number import -window root "$2"
  ;;
displays)
  need_session
  displays "${2:-1}"
  ;;
restart-shell) restart_shell ;;
stop) stop ;;
*)
  sed -n '2,12p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
  [[ -z ${1:-} ]] || exit 1
  ;;
esac
