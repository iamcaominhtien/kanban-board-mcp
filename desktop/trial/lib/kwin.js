// What KWin knows of every window in a Wayland session, native apps too. The window list of X11 has only the apps that run
// through XWayland, so without this a native app that covers the painting or fills the screen is not seen.
//
// KWin runs a small script of ours (its public scripting interface, over D-Bus) that sends the places of the windows each
// time one changes: no titles, no names of apps. `dbus-monitor` prints them for us; the real app would own a D-Bus name.
// The script lives in KWin's memory only: stop() takes it out, and after a crash it is gone at the next login.

const { execFile, spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const NAME = 'homeTrial';
const INTERFACE = 'org.homeTrial';

/** Runs inside KWin 5.27, never here. Plasma 6 has other names for some of these (`windowList`, `frameGeometry`). */
function insideKWin() {
  /* global workspace, callDBus */
  function tell() {
    const seen = workspace.clientList().filter((window) =>
      !window.desktopWindow && !window.dock && !window.minimized
      && (window.onAllDesktops || window.desktop === workspace.currentDesktop));
    const lines = seen.map(({ fullScreen, geometry: { x, y, width, height } }) => [fullScreen ? 1 : 0, x, y, width, height].join(','));
    callDBus('INTERFACE', '/', 'INTERFACE', 'windows', `windows ${lines.join(';')}`);
  }
  function follow(window) {
    window.geometryChanged.connect(tell);
    window.fullScreenChanged.connect(tell);
    window.minimizedChanged.connect(tell);
    window.desktopChanged.connect(tell);
  }
  workspace.clientList().forEach(follow);
  workspace.clientAdded.connect((window) => {
    follow(window);
    tell();
  });
  workspace.clientRemoved.connect(tell);
  workspace.currentDesktopChanged.connect(tell);
  tell();
}

/** Returns the windows of one line of `dbus-monitor`, or null for any other line. */
function windowsOf(line) {
  const found = /^\s*string "windows ([^"]*)"$/.exec(line);
  if (!found) return null;
  return found[1].split(';').filter(Boolean).map((text) => {
    const [fullScreen, x, y, width, height] = text.split(',').map(Number);
    return { fullScreen: fullScreen === 1, x, y, width, height };
  });
}

/** Calls KWin's scripting interface. Resolves with false when KWin does not answer. */
function call(method, ...args) {
  return new Promise((resolve) => {
    const all = ['--session', '--print-reply', '--reply-timeout=2000', '--dest=org.kde.KWin', '/Scripting', `org.kde.kwin.Scripting.${method}`];
    execFile('dbus-send', [...all, ...args], { timeout: 3000 }, (error) => resolve(!error));
  });
}

class KWin {
  /** `folder` is where the script file goes: KWin reads it from there. */
  constructor(folder) {
    this.file = path.join(folder, 'kwin-windows.js');
    /** The windows on this workspace, or null as long as KWin has not said. */
    this.windows = null;
  }

  /** Starts to listen. Does nothing where there is no KWin. */
  async start() {
    fs.writeFileSync(this.file, `(${insideKWin.toString().replaceAll('INTERFACE', INTERFACE)})();\n`);
    this.monitor = spawn('dbus-monitor', ['--session', `interface='${INTERFACE}'`], { stdio: ['ignore', 'pipe', 'ignore'] });
    this.monitor.on('error', () => {}); // no such program: the X11 list stays the only one
    let rest = '';
    this.monitor.stdout.on('data', (text) => {
      const lines = (rest + text).split('\n');
      rest = lines.pop();
      for (const line of lines) this.windows = windowsOf(line) ?? this.windows;
    });
    await new Promise((resolve) => this.monitor.stdout.once('data', resolve).once('close', resolve)); // it listens now
    await call('unloadScript', `string:${NAME}`); // one that a crash left
    await call('loadScript', `string:${this.file}`, `string:${NAME}`);
    await call('start');
  }

  async stop() {
    this.monitor?.kill();
    this.windows = null;
    await call('unloadScript', `string:${NAME}`);
  }
}

/** Returns whether an app fills this rectangle. */
function fills(windows, { x, y, width, height }) {
  return windows.some((window) => window.fullScreen
    && window.x <= x && window.y <= y && window.x + window.width >= x + width && window.y + window.height >= y + height);
}

module.exports = { KWin, fills, windowsOf };
