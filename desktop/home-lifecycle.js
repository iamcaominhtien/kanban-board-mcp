// How the app lives beside the desktop while Home is on: what closing and the last window do, one instance, and
// starting with the computer. With Home off every rule is what it was.
const fs = require('node:fs');
const path = require('node:path');

/** A start at login: the app comes up without its window. */
const BACKGROUND_FLAG = '--background';

/** Closing the main window hides it instead: only while Home is on, and not while the app is quitting. */
const closeHides = ({ homeOn, quitting }) => homeOn && !quitting;

/** Whether the app quits when the last window closes. */
const quitsWithoutWindows = ({ platform, homeOn }) => !homeOn && platform !== 'darwin';

/** Whether this start should show no window: asked for at login, and there is Home to show instead. */
const startsHidden = ({ argv, homeOn }) => homeOn && argv.includes(BACKGROUND_FLAG);

/**
 * Takes the lock that makes a second start show the board instead. Held only while Home is on.
 * `onSecond` runs in the first instance. Returns false when another instance holds it: this one should quit.
 */
function createSingleInstance(app, onSecond) {
  let held = false;
  return {
    take() {
      if (held) return true;
      held = app.requestSingleInstanceLock();
      if (held) app.on('second-instance', onSecond);
      return held;
    },
    held: () => held,
    release() {
      if (!held) return;
      app.removeListener('second-instance', onSecond);
      app.releaseSingleInstanceLock();
      held = false;
    },
  };
}

/** Switches that open the app to a debugger, or change what its scripts may do: they were for one run. */
const DEBUG_SWITCH = /^--(?:remote-debugging-|remote-allow-origins|inspect|js-flags)/;

/** The switches of this run that a start with the computer keeps: a data folder, no sandbox. */
const startFlags = (args) =>
  args.filter((arg) => arg.startsWith('--') && arg !== BACKGROUND_FLAG && !DEBUG_SWITCH.test(arg));

/** One argument of a desktop entry's `Exec`, quoted as the specification asks. */
function execArgument(text) {
  if (!/[ \t\n"'\\><~|&;$*?#()`]/.test(text)) return text.replaceAll('%', '%%');
  const quoted = text.replaceAll(/(["`$\\])/g, String.raw`\$1`).replaceAll('%', '%%');
  // a backslash is escaped once for the value and once for the quoting
  return `"${quoted.replaceAll('\\', '\\\\')}"`;
}

/** The autostart entry of the Linux desktops (XDG). `command` is the program and its arguments. */
function autostartEntry(command) {
  return [
    '[Desktop Entry]',
    'Type=Application',
    'Name=Kanban Board',
    `Exec=${command.map(execArgument).join(' ')}`,
    'Terminal=false',
    'X-GNOME-Autostart-enabled=true',
    '',
  ].join('\n');
}

/**
 * Makes the app start with the computer, or stops that.
 *
 * @param {object} o
 * @param {string} o.platform
 * @param {boolean} o.on
 * @param {object} o.app - Electron's app, for macOS and Windows
 * @param {string[]} o.command - the program to start and its arguments (Linux)
 * @param {string} o.configHome - `$XDG_CONFIG_HOME` or `~/.config` (Linux)
 */
function setStartWithComputer({ platform, on, app, command, configHome, files = fs }) {
  if (platform !== 'linux') {
    app.setLoginItemSettings({ openAtLogin: on, args: [BACKGROUND_FLAG] });
    return;
  }
  const file = path.join(configHome, 'autostart', 'kanban-board-home.desktop');
  if (!on) {
    files.rmSync(file, { force: true });
    return;
  }
  files.mkdirSync(path.dirname(file), { recursive: true });
  files.writeFileSync(file, autostartEntry([...command, BACKGROUND_FLAG]), { mode: 0o600 });
}

module.exports = {
  BACKGROUND_FLAG,
  closeHides,
  quitsWithoutWindows,
  startsHidden,
  startFlags,
  createSingleInstance,
  autostartEntry,
  setStartWithComputer,
};
