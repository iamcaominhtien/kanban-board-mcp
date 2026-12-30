// Home on the desktop, the rules that need no Electron: preferences, what the system says, when to draw, what closing
// and the last window do, starting with the computer, one instance and the tray.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const prefs = require('../home-prefs');
const { createHomeState, draws, coveredArea, isCovered, UNKNOWN } = require('../home-state');
const lifecycle = require('../home-lifecycle');
const { trayTemplate, createHomeTray } = require('../home-tray');
const { createMonitorReader, readInhibited, createLinuxSignals } = require('../home-signals');
const { writePreferences, mergePreferences } = require('../main-helpers');

test('the preference is off for a new install and for anything that cannot be read', () => {
  const off = { on: false, displays: 'main', startWithComputer: false };
  for (const stored of [undefined, {}, { home: null }, { home: 'yes' }, { home: { on: 'true' } }]) {
    assert.deepStrictEqual(prefs.readHome(stored), off, JSON.stringify(stored));
  }
  assert.deepStrictEqual(prefs.readHome({ home: { on: true, displays: 'left' } }), { ...off, on: true });
  assert.deepStrictEqual(prefs.readHome({ home: { displays: 'all', startWithComputer: true } }), {
    ...off,
    displays: 'all',
    startWithComputer: true,
  });
});

test('a change of the preference keeps the keys this version does not know', () => {
  const next = prefs.homeChange({ keepAwake: false, home: { on: false, lock: 'board' } }, { on: true });
  assert.deepStrictEqual(next, { home: { lock: 'board', on: true, displays: 'main', startWithComputer: false } });
});

test('only whole entries of saved wallpapers are put back', () => {
  const saved = [{ id: 1, plugin: 'org.kde.image' }, { id: '2', plugin: 'x' }, { id: 3 }, null];
  assert.deepStrictEqual(prefs.savedWallpapers({ homeKde: { saved } }), [saved[0]]);
  assert.deepStrictEqual(prefs.savedWallpapers({}), []);
});

test('home-state starts with every value null and tells only of a change', () => {
  const told = [];
  const home = createHomeState((state) => told.push(state), () => 111);
  assert.deepStrictEqual(home.get(), UNKNOWN);
  assert.deepStrictEqual(Object.keys(home.get()), [
    'covered',
    'fullscreen',
    'sharing',
    'focus',
    'locked',
    'battery',
    'unlockedAt',
  ]);
  home.set({ covered: null });
  assert.strictEqual(told.length, 0);
  for (const name of ['covered', 'fullscreen', 'sharing', 'focus', 'locked', 'battery']) {
    home.set({ [name]: true });
    assert.strictEqual(home.get()[name], true, name);
    home.set({ [name]: false });
    assert.strictEqual(home.get()[name], false, name);
  }
  home.reset();
  assert.deepStrictEqual(home.get(), UNKNOWN);
});

test('unlockedAt is set when a locked screen is unlocked, and not before', () => {
  let at = 1000;
  const home = createHomeState(() => {}, () => at);
  home.set({ locked: false });
  assert.strictEqual(home.get().unlockedAt, null);
  home.set({ locked: true });
  at = 2000;
  home.set({ locked: false });
  assert.strictEqual(home.get().unlockedAt, 2000);
});

test('Home draws unless it is paused, covered, under a full screen or locked', () => {
  assert.strictEqual(draws(UNKNOWN), true);
  assert.strictEqual(draws({ ...UNKNOWN, battery: true, sharing: true, focus: true }), true);
  for (const name of ['covered', 'fullscreen', 'locked']) {
    assert.strictEqual(draws({ ...UNKNOWN, [name]: true }), false, name);
  }
  assert.strictEqual(draws(UNKNOWN, true), false);
});

test('covered is the union of the windows over the work area', () => {
  const area = { x: 0, y: 0, width: 100, height: 100 };
  const left = { x: -10, y: -10, width: 60, height: 120 };
  const right = { x: 50, y: 0, width: 80, height: 100 };
  assert.strictEqual(coveredArea([left, right], area), 10_000);
  assert.strictEqual(coveredArea([left, left], area), 5000);
  assert.strictEqual(isCovered([left, right], area), true);
  assert.strictEqual(isCovered([left], area), false);
  assert.strictEqual(isCovered([], area), false);
  assert.strictEqual(isCovered([left], { x: 0, y: 0, width: 0, height: 0 }), false);
});

test('with Home off, closing and quitting are as before on every system', () => {
  for (const platform of ['linux', 'darwin', 'win32']) {
    assert.strictEqual(lifecycle.closeHides({ homeOn: false, quitting: false }), false);
    assert.strictEqual(lifecycle.quitsWithoutWindows({ platform, homeOn: false }), platform !== 'darwin', platform);
  }
});

test('with Home on, closing hides the window and the app stays, until it is quitting', () => {
  assert.strictEqual(lifecycle.closeHides({ homeOn: true, quitting: false }), true);
  assert.strictEqual(lifecycle.closeHides({ homeOn: true, quitting: true }), false);
  for (const platform of ['linux', 'darwin', 'win32']) {
    assert.strictEqual(lifecycle.quitsWithoutWindows({ platform, homeOn: true }), false, platform);
  }
});

test('a start at log-in has no window only while Home is on', () => {
  const argv = ['app', '--background'];
  assert.strictEqual(lifecycle.startsHidden({ argv, homeOn: true }), true);
  assert.strictEqual(lifecycle.startsHidden({ argv, homeOn: false }), false);
  assert.strictEqual(lifecycle.startsHidden({ argv: ['app'], homeOn: true }), false);
});

test('the second start is refused only while the lock is held', () => {
  const calls = [];
  let free = true;
  const app = {
    requestSingleInstanceLock: () => free,
    releaseSingleInstanceLock: () => calls.push('release'),
    on: (name) => calls.push(`on ${name}`),
    removeListener: (name) => calls.push(`off ${name}`),
  };
  const one = lifecycle.createSingleInstance(app, () => {});
  assert.strictEqual(one.take(), true);
  assert.strictEqual(one.take(), true);
  assert.strictEqual(one.held(), true);
  one.release();
  one.release();
  assert.strictEqual(one.held(), false);
  assert.deepStrictEqual(calls, ['on second-instance', 'off second-instance', 'release']);
  free = false;
  assert.strictEqual(lifecycle.createSingleInstance(app, () => {}).take(), false);
});

test('starting with the computer writes an autostart entry on Linux, for this user only, and removes it', () => {
  const configHome = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-autostart-'));
  const file = path.join(configHome, 'autostart', 'kanban-board-home.desktop');
  const command = ['/opt/My Apps/Kanban $1.AppImage', '--user-data-dir=/tmp/50%'];
  lifecycle.setStartWithComputer({ platform: 'linux', on: true, command, configHome });
  const entry = fs.readFileSync(file, 'utf8');
  assert.match(entry, /^\[Desktop Entry\]\nType=Application\nName=Kanban Board\n/);
  assert.ok(entry.includes(String.raw`Exec="/opt/My Apps/Kanban \\$1.AppImage" --user-data-dir=/tmp/50%% --background`), entry);
  assert.strictEqual(fs.statSync(file).mode & 0o777, 0o600);
  lifecycle.setStartWithComputer({ platform: 'linux', on: false, command, configHome });
  assert.strictEqual(fs.existsSync(file), false);
  // turning it off again, with nothing there, is not an error
  lifecycle.setStartWithComputer({ platform: 'linux', on: false, command, configHome });
  fs.rmSync(configHome, { recursive: true });
});

test('starting with the computer is the login item on macOS and Windows', () => {
  for (const platform of ['darwin', 'win32']) {
    const calls = [];
    const app = { setLoginItemSettings: (settings) => calls.push(settings) };
    lifecycle.setStartWithComputer({ platform, on: true, app, command: [], configHome: '' });
    assert.deepStrictEqual(calls, [{ openAtLogin: true, args: ['--background'] }]);
  }
});

test('the tray offers Open board, Home settings, Pause or Resume Home, Home off and Quit', () => {
  const did = [];
  const actions = Object.fromEntries(['openBoard', 'settings', 'pause', 'resume', 'off', 'quit'].map((n) => [n, () => did.push(n)]));
  const labels = (paused) => trayTemplate({ paused, actions }).map((entry) => entry.label);
  assert.deepStrictEqual(labels(false), ['Open board', 'Home settings', 'Pause Home', 'Home off', 'Quit']);
  assert.deepStrictEqual(labels(true), ['Open board', 'Home settings', 'Resume Home', 'Home off', 'Quit']);
  for (const entry of [...trayTemplate({ paused: false, actions }), trayTemplate({ paused: true, actions })[2]]) {
    entry.click();
  }
  assert.deepStrictEqual(did, ['openBoard', 'settings', 'pause', 'off', 'quit', 'resume']);
});

test('the tray icon is made once, gets its menu again and goes', () => {
  const log = [];
  class Tray {
    constructor() {
      log.push('new');
    }
    setToolTip() {}
    on() {}
    setContextMenu(menu) {
      log.push(menu[2].label);
    }
    destroy() {
      log.push('destroy');
    }
  }
  const nativeImage = { createFromPath: (file) => ({ resize: () => (assert.ok(fs.existsSync(file)), {}) }) };
  const tray = createHomeTray({ Tray, Menu: { buildFromTemplate: (t) => t }, nativeImage, actions: {} });
  tray.show(false);
  tray.show(true);
  tray.hide();
  tray.hide();
  assert.deepStrictEqual(log, ['new', 'Pause Home', 'Resume Home', 'destroy']);
});

test('a lock and Do not disturb are read from the session bus as they happen', () => {
  const told = [];
  const read = createMonitorReader((change) => told.push(change));
  [
    'signal time=1 sender=:1.1 -> destination=(null destination) serial=1 path=/ScreenSaver; interface=org.freedesktop.ScreenSaver; member=ActiveChanged',
    '   boolean true',
    'signal time=2 path=/org/freedesktop/Notifications; interface=org.freedesktop.DBus.Properties; member=PropertiesChanged',
    '   string "org.freedesktop.Notifications"',
    '   array [',
    '      dict entry(',
    '         string "Inhibited"',
    '         variant             boolean true',
    '      )',
    '   ]',
    'signal time=3 path=/ScreenSaver; interface=org.freedesktop.ScreenSaver; member=ActiveChanged',
    '   boolean false',
  ].forEach(read);
  assert.deepStrictEqual(told, [{ locked: true }, { focus: true }, { locked: false }]);
  assert.strictEqual(readInhibited('   variant       boolean false'), false);
  assert.strictEqual(readInhibited('Error org.freedesktop.DBus.Error'), null);
});

test('the Linux signals give battery, lock and remote session, and say nothing they do not know', () => {
  const listeners = {};
  const powerMonitor = {
    isOnBatteryPower: () => false,
    getSystemIdleState: () => 'active',
    on: (name, fn) => (listeners[name] = fn),
    removeListener: (name) => delete listeners[name],
  };
  const child = { on() {}, kill: () => told.push('killed'), stdout: { setEncoding() {}, on() {} } };
  const processes = { spawn: () => child, execFile: (_c, _a, _o, done) => done(new Error('no notifications'), '') };
  const told = [];
  for (const [env, sharing] of [[{}, null], [{ XRDP_SESSION: '1' }, true]]) {
    told.length = 0;
    const signals = createLinuxSignals({ set: (c) => told.push(c), powerMonitor, processes, env });
    signals.start();
    assert.deepStrictEqual(told, [{ battery: false, locked: false, sharing }]);
    listeners['on-battery']();
    listeners['on-ac']();
    assert.deepStrictEqual(told.slice(1), [{ battery: true }, { battery: false }]);
    signals.stop();
    assert.deepStrictEqual(Object.keys(listeners), []);
  }
});

test('the Linux signals tell a screen switched off, asking while they run', () => {
  const told = [];
  const ticks = new Set();
  let monitor = 'Monitor is On';
  const processes = {
    spawn: () => ({ on() {}, kill() {}, stdout: { setEncoding() {}, on() {} } }),
    execFile: (file, args, options, done) => done(null, file === 'xset' ? `DPMS is Enabled\n  ${monitor}\n` : ''),
  };
  const powerMonitor = { isOnBatteryPower: () => false, getSystemIdleState: () => 'active', on() {}, removeListener() {} };
  const timers = { setInterval: (fn) => (ticks.add(fn), fn), clearInterval: (fn) => ticks.delete(fn) };
  const signals = createLinuxSignals({ set: (c) => told.push(c), powerMonitor, processes, env: { DISPLAY: ':0' }, timers });
  signals.start();
  for (const [state, heard] of [
    ['Monitor is Off', [{ screenOff: true }]],
    // still off: nothing new to say
    ['Monitor is in Standby', []],
    ['Monitor is On', [{ screenOff: false }]],
  ]) {
    told.length = 0;
    monitor = state;
    for (const tick of ticks) tick();
    assert.deepStrictEqual(told, heard, state);
  }
  signals.stop();
  assert.strictEqual(ticks.size, 0);
});

test('a preference is written whole or not at all', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-preferences-'));
  const file = path.join(root, 'preferences.json');
  assert.strictEqual(writePreferences(file, { a: 1 }), true);
  const before = path.join(root, 'before');
  fs.linkSync(file, before);
  assert.strictEqual(writePreferences(file, { a: 2 }), true);
  // replaced, not written over: a write cut short leaves the old file
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(before, 'utf8')), { a: 1 });
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { a: 2 });
  assert.deepStrictEqual(fs.readdirSync(root).sort(), ['before', 'preferences.json']);
  fs.rmSync(root, { recursive: true });
});

test('a copy that does not have Home keeps its own word on it, and writes the other copy\'s back', () => {
  const file = { home: { on: true }, homeKde: { saved: [1] }, other: 1 };
  const own = { home: { on: false } };
  const { written, kept } = mergePreferences({ file, own, change: { keepAwake: false }, holds: false });
  assert.deepStrictEqual(written, { home: { on: true }, homeKde: { saved: [1] }, other: 1, keepAwake: false });
  assert.deepStrictEqual(kept.home, { on: false });
  assert.strictEqual(kept.homeKde, undefined);
  assert.strictEqual(kept.keepAwake, false);
  const holder = mergePreferences({ file, own, change: { keepAwake: false }, holds: true });
  assert.deepStrictEqual(holder.kept, holder.written);
  // what this copy itself changes it knows, lock or not
  assert.deepStrictEqual(mergePreferences({ file, own, change: { homeKde: { saved: [] } }, holds: false }).kept.homeKde, { saved: [] });
});

test('the Linux signals tell that another activity came up', () => {
  const told = [];
  const read = createMonitorReader((change) => told.push(change));
  read('signal time=1 sender=:1.0 -> destination=(null destination) serial=1 path=/ActivityManager/Activities; interface=org.kde.ActivityManager.Activities; member=CurrentActivityChanged');
  read('   string "3f1c-ab"');
  assert.deepStrictEqual(told, [{ activity: '3f1c-ab' }]);
});

test('a start with the computer keeps the switches of this run, but none that opens it to a debugger', () => {
  const given = [
    '--user-data-dir=/data',
    '--remote-debugging-port=9298',
    '--remote-debugging-pipe',
    '--remote-allow-origins=*',
    '--inspect',
    '--inspect-brk=1',
    '--js-flags=--expose-gc',
    lifecycle.BACKGROUND_FLAG,
    'board.json',
    '--no-sandbox',
  ];
  assert.deepStrictEqual(lifecycle.startFlags(given), ['--user-data-dir=/data', '--no-sandbox']);
});

test('the Linux signals tell "Show Desktop" of KWin', () => {
  const told = [];
  const read = createMonitorReader((change) => told.push(change));
  read('signal time=1 sender=:1.0 -> destination=(null destination) serial=1 path=/KWin; interface=org.kde.KWin; member=showingDesktopChanged');
  read('   boolean true');
  assert.deepStrictEqual(told, [{ desktopShown: true }]);
});
