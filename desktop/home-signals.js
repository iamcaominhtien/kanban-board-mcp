// What the Linux system says about the moment, for `home-state`: battery (Electron), locked and Do not disturb
// (D-Bus, heard as they happen) and a remote desktop session. Other systems tell nothing until B17 and B19.
const childProcess = require('node:child_process');

const WATCHED = [
  "type='signal',interface='org.freedesktop.ScreenSaver',member='ActiveChanged'",
  "type='signal',interface='org.freedesktop.DBus.Properties',member='PropertiesChanged',path='/org/freedesktop/Notifications'",
];

/**
 * Reads the output of `dbus-monitor` line by line. Calls `set({locked})` at a lock or an unlock and `set({focus})`
 * when Do not disturb turns on or off.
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
    const value = /boolean (true|false)/.exec(line)?.[1];
    if (member === 'PropertiesChanged' && line.includes('string "Inhibited"')) inhibited = true;
    if (value === undefined) return;
    if (member === 'ActiveChanged') set({ locked: value === 'true' });
    if (inhibited) set({ focus: value === 'true' });
    inhibited = false;
  };
}

/** `Inhibited` as `dbus-send` prints it; null when the reply holds no boolean. */
function readInhibited(reply) {
  const value = /boolean (true|false)/.exec(reply)?.[1];
  return value === undefined ? null : value === 'true';
}

/**
 * @param {object} deps
 * @param {(change: object) => void} deps.set - takes what changed of `home-state`
 */
function createLinuxSignals({ set, powerMonitor, processes = childProcess, env = process.env }) {
  let monitor = null;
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

  function askFocus() {
    const args = [
      '--session',
      '--print-reply',
      '--dest=org.freedesktop.Notifications',
      '/org/freedesktop/Notifications',
      'org.freedesktop.DBus.Properties.Get',
      'string:org.freedesktop.Notifications',
      'string:Inhibited',
    ];
    processes.execFile('dbus-send', args, { env, timeout: 4000 }, (error, stdout) => {
      const focus = error ? null : readInhibited(String(stdout));
      if (monitor && focus !== null) set({ focus });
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
      askFocus();
    },
    stop() {
      powerMonitor.removeListener('on-battery', onBattery);
      powerMonitor.removeListener('on-ac', onPower);
      monitor?.kill();
      monitor = null;
    },
  };
}

module.exports = { createMonitorReader, readInhibited, createLinuxSignals };
