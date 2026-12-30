// What the Linux system says about the moment, for `home-state`: battery (Electron), locked and Do not disturb
// (D-Bus, heard as they happen) and a remote desktop session; and whether the screen is off (X11, asked every few
// seconds, for nothing tells it). Other systems tell nothing until B17 and B19.
const childProcess = require('node:child_process');

const WATCHED = [
  "type='signal',interface='org.freedesktop.ScreenSaver',member='ActiveChanged'",
  "type='signal',interface='org.freedesktop.DBus.Properties',member='PropertiesChanged',path='/org/freedesktop/Notifications'",
  "type='signal',interface='org.kde.KWin',member='showingDesktopChanged'",
  "type='signal',interface='org.kde.ActivityManager.Activities',member='CurrentActivityChanged'",
];

/** How often the screen is asked whether it is off. */
const SCREEN_MS = 10_000;

/** What `xset q` says about the screen: true when off, false when on, null when it does not say. */
function readScreenOff(reply) {
  const state = /Monitor is (?:in )?(On|Off|Standby|Suspend)/.exec(reply)?.[1];
  return state === undefined ? null : state !== 'On';
}

/**
 * Reads the output of `dbus-monitor` line by line. Calls `set({locked})` at a lock or an unlock, `set({focus})`
 * when Do not disturb turns on or off, `set({desktopShown})` at "Show Desktop" and `set({activity})` when another
 * activity comes up (the last two are no part of `home-state`).
 */
function createMonitorReader(set) {
  let member = '';
  let inhibited = false;
  return (line) => {
    if (line.startsWith('signal ')) {
      member = /member=(\w+)/.exec(line)?.[1] ?? '';
      inhibited = false;
      return;
    }
    const activity = member === 'CurrentActivityChanged' && /string "([^"]*)"/.exec(line)?.[1];
    if (activity) set({ activity });
    const value = /boolean (true|false)/.exec(line)?.[1];
    if (member === 'PropertiesChanged' && line.includes('string "Inhibited"')) inhibited = true;
    if (value === undefined) return;
    if (member === 'ActiveChanged') set({ locked: value === 'true' });
    if (member === 'showingDesktopChanged') set({ desktopShown: value === 'true' });
    if (inhibited) set({ focus: value === 'true' });
    inhibited = false;
  };
}

/** A boolean property (`Inhibited`, `showingDesktop`) as `dbus-send` prints it; null when the reply holds none. */
function readInhibited(reply) {
  const value = /boolean (true|false)/.exec(reply)?.[1];
  return value === undefined ? null : value === 'true';
}

/**
 * @param {object} deps
 * @param {(change: object) => void} deps.set - takes what changed of `home-state`
 */
function createLinuxSignals({
  set,
  powerMonitor,
  processes = childProcess,
  env = process.env,
  timers = { setInterval, clearInterval },
}) {
  let monitor = null;
  let asking = null;
  let off = false;
  const onBattery = () => set({ battery: true });
  const onPower = () => set({ battery: false });

  function listen() {
    const child = processes.spawn('dbus-monitor', ['--session', ...WATCHED], { env, stdio: ['ignore', 'pipe', 'ignore'] });
    child.on('error', () => {});
    const read = createMonitorReader(set);
    let rest = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (text) => {
      const lines = (rest + text).split('\n');
      rest = lines.pop();
      lines.forEach(read);
    });
    return child;
  }

  /** What is so already: the monitor tells only of changes. */
  function ask(name, { service, object, property }) {
    const args = [
      '--session',
      '--print-reply',
      `--dest=${service}`,
      object,
      'org.freedesktop.DBus.Properties.Get',
      `string:${service}`,
      `string:${property}`,
    ];
    processes.execFile('dbus-send', args, { env, timeout: 4000 }, (error, stdout) => {
      const value = error ? null : readInhibited(String(stdout));
      if (monitor && value !== null) set({ [name]: value });
    });
  }

  function askScreen() {
    processes.execFile('xset', ['q'], { env, timeout: 4000 }, (error, stdout) => {
      // without a word, as with power saving switched off, the screen is on
      const next = error ? false : readScreenOff(String(stdout)) === true;
      if (!asking || next === off) return;
      off = next;
      set({ screenOff: off });
    });
  }

  return {
    start() {
      set({
        battery: powerMonitor.isOnBatteryPower(),
        locked: powerMonitor.getSystemIdleState(60) === 'locked',
        sharing: env.XRDP_SESSION ? true : null,
      });
      powerMonitor.on('on-battery', onBattery);
      powerMonitor.on('on-ac', onPower);
      monitor = listen();
      ask('focus', {
        service: 'org.freedesktop.Notifications',
        object: '/org/freedesktop/Notifications',
        property: 'Inhibited',
      });
      ask('desktopShown', { service: 'org.kde.KWin', object: '/KWin', property: 'showingDesktop' });
      // under Wayland `xset` sees only the programs that still speak X11
      if (env.DISPLAY && env.XDG_SESSION_TYPE !== 'wayland') asking = timers.setInterval(askScreen, SCREEN_MS);
    },
    stop() {
      powerMonitor.removeListener('on-battery', onBattery);
      powerMonitor.removeListener('on-ac', onPower);
      monitor?.kill();
      monitor = null;
      if (asking) timers.clearInterval(asking);
      asking = null;
      off = false;
    },
  };
}

module.exports = { createMonitorReader, readInhibited, readScreenOff, createLinuxSignals };
