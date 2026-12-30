// The manager of Home on the desktop (home.js), with a screen, windows and a layer made up: switching it, the windows
// per screen, when they draw, and what happens when the layer fails.
const test = require('node:test');
const assert = require('node:assert');
const { EventEmitter } = require('node:events');
const { createScreenBook } = require('../home-screen-book');
const { createDesktopHome, matchDisplay, recordFailure, FAILURE_WINDOW_MS, ASK_TIMEOUT_MS, RETRY_MS, ACTIVITY_MS, RELEASE_MS } = require('../home');

const display = (id, x, width = 800, height = 600, scaleFactor = 1) => ({
  id,
  scaleFactor,
  bounds: { x, y: 0, width, height },
});

/** Timers that run only when told to. */
function fakeTimers() {
  let next = 1;
  let now = 0;
  const due = new Map();
  return {
    now: () => now,
    setTimeout: (fn, ms) => {
      due.set(next, { fn, at: now + ms });
      return next++;
    },
    clearTimeout: (id) => due.delete(id),
    /** Lets `ms` pass, running what falls due, promises settled in between. */
    async pass(ms) {
      const end = now + ms;
      for (;;) {
        for (let i = 0; i < 20; i += 1) await Promise.resolve();
        const first = [...due].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!first) break;
        due.delete(first[0]);
        now = first[1].at;
        first[1].fn();
      }
      now = end;
      for (let i = 0; i < 20; i += 1) await Promise.resolve();
    },
  };
}

function world({ preferences = {}, displays = [display(1, 0)], failing = false, supported = true, claimed = false, unwritable = false } = {}) {
  const timers = fakeTimers();
  const log = [];
  const stored = { ...preferences };
  const windows = [];
  class Window {
    constructor(options) {
      this.options = options;
      this.destroyed = false;
      this.size = [options.width, options.height];
      const contents = Object.assign(new EventEmitter(), {
        painting: true,
        sent: [],
        input: [],
        send: (channel, payload) => contents.sent.push([channel, payload]),
        sendInputEvent: (event) => contents.input.push(event),
        focusCommands: [],
        debugger: {
          attached: false,
          isAttached: () => contents.debugger.attached,
          attach: () => (contents.debugger.attached = true),
          sendCommand: async (command, params) => contents.focusCommands.push([command, params.enabled ?? params.level]),
        },
        setFrameRate: (rate) => (contents.rate = rate),
        isPainting: () => contents.painting,
        startPainting: () => (contents.painting = true),
        stopPainting: () => (contents.painting = false),
        invalidate: () => {},
        styles: [],
        insertCSS: async () => contents.styles.push('touched'),
        removeInsertedCSS: async () => contents.styles.push('put back'),
      });
      this.webContents = contents;
      windows.push(this);
    }
    loadFile(file, { query }) {
      this.query = query;
    }
    isDestroyed() {
      return this.destroyed;
    }
    destroy() {
      this.destroyed = true;
    }
    getContentSize() {
      return this.size;
    }
    setContentSize(width, height) {
      this.size = [width, height];
    }
  }
  const screen = Object.assign(new EventEmitter(), {
    displays,
    getAllDisplays: () => screen.displays,
    getPrimaryDisplay: () => screen.displays[0],
  });
  const layer = {
    fails: failing,
    windowOptions: () => ({ show: false, webPreferences: { offscreen: true } }),
    attach: async (url) => {
      log.push(`attach ${url}`);
      if (layer.fails) throw new Error('no Plasma');
    },
    detach: async () => {
      log.push('detach');
      delete stored.homeKde;
    },
    detachSync: () => log.push('detachSync'),
    otherWallpaper: async () => true,
  };
  const bridges = [];
  const world_ = { timers, log, stored, windows, screen, layer, bridges, tray: null, told: [] };
  const save = (change) => Object.assign(stored, change) && !unwritable;
  world_.book = createScreenBook({ screen, read: () => stored, save, now: timers.now });
  world_.home = createDesktopHome({
    BrowserWindow: Window,
    screen,
    book: world_.book,
    screensChanged: () => (world_.screensTold = (world_.screensTold ?? 0) + 1),
    layer: supported ? layer : null,
    createBridge: (on) => {
      // as the real one: it remembers the screens that asked
      const known = new Set();
      const bridge = {
        on: { ...on, screen: (name) => (known.add(name), on.screen(name)) },
        screens: () => [...known],
        raised: [],
        frames: [],
        listen: async () => `http://bridge/${bridges.length}`,
        setFrame: (key, image) => bridge.frames.push([key, image]),
        dropped: [],
        drop: (key) => bridge.dropped.push(key),
        raise: (pid) => bridge.raised.push(pid),
        close: () => log.push('close'),
      };
      bridges.push(bridge);
      return bridge;
    },
    createSignals: (set) => {
      world_.signal = set;
      return { start: () => log.push('signals'), stop: () => log.push('signals off') };
    },
    createTray: (actions) => {
      world_.actions = actions;
      return { show: (paused) => (world_.tray = paused ? 'paused' : 'on'), hide: () => (world_.tray = null) };
    },
    read: () => stored,
    // as the app's own: it remembers also what it could not write
    save,
    windowOptions: () => ({ preload: 'preload.js', sandbox: true }),
    indexFile: () => 'index.html',
    wire: () => {},
    openFallback: (query) => log.push(`fallback ${JSON.stringify(query)}`),
    showDesktop: () => log.push('show desktop'),
    startWithComputer: (on) => log.push(`start with the computer ${on}`),
    claim: () => !claimed,
    refused: (why) => log.push(why ? `refused ${why}` : 'refused'),
    openBoard: () => log.push('board'),
    quit: () => log.push('quit'),
    changed: () => world_.told.push(world_.home?.view().status),
    tell: () => {},
    now: timers.now,
    timers,
  });
  return world_;
}

const key = (d) => `${d.bounds.x},${d.bounds.y},${d.bounds.width},${d.bounds.height}`;
/** The layer asks for pictures, as the plugin does once it is on a screen. */
async function ask(w, d = w.screen.displays[0]) {
  w.bridges.at(-1).on.screen(key(d));
  await w.timers.pass(0);
}

test('a screen of the layer is matched by its place, also when it counts a scaled screen differently', () => {
  const displays = [display(1, 0, 800, 600, 2), display(2, 800)];
  assert.strictEqual(matchDisplay({ x: 800, y: 0, width: 800, height: 600 }, displays).id, 2);
  assert.strictEqual(matchDisplay({ x: 0, y: 0, width: 1600, height: 1200 }, displays).id, 1);
  assert.strictEqual(matchDisplay({ x: 0, y: 0, width: 1, height: 1 }, []), null);
});

test('failures older than ten minutes count no more', () => {
  assert.deepStrictEqual(recordFailure([0], FAILURE_WINDOW_MS - 1), [0, FAILURE_WINDOW_MS - 1]);
  assert.deepStrictEqual(recordFailure([0], FAILURE_WINDOW_MS + 1), [FAILURE_WINDOW_MS + 1]);
});

test('turning Home on stores it, starts with the computer, and puts one offscreen window on each screen', async () => {
  const w = world({ displays: [display(1, 0), display(2, 800, 1024, 768, 2)] });
  await w.home.turnOn();
  assert.strictEqual(w.stored.home.on, true);
  assert.strictEqual(w.stored.home.startWithComputer, true);
  assert.strictEqual(w.stored.homeIntroduced, true);
  assert.ok(w.log.includes('start with the computer true'));
  assert.strictEqual(w.tray, 'on');
  assert.deepStrictEqual(w.windows.map((win) => win.query), [
    { home: '1', desktop: 'main', screen: 's1' },
    { home: '1', desktop: 'main', screen: 's2' },
  ]);
  const [first, second] = w.windows;
  assert.strictEqual(first.options.show, false);
  assert.strictEqual(first.options.webPreferences.preload, 'preload.js');
  assert.deepStrictEqual(second.options.webPreferences.offscreen, { deviceScaleFactor: 2 });
  assert.strictEqual(first.webContents.rate, 6);
  assert.strictEqual(w.home.view().status, 'starting');
  await ask(w);
  assert.strictEqual(w.home.view().status, 'on');
  assert.strictEqual(w.home.view().done, true);
  w.home.acknowledge();
  assert.strictEqual(w.home.view().done, false);
  assert.strictEqual(w.home.owns(first.webContents), true);
  assert.strictEqual(w.home.owns({}), false);
});

test('turning Home off shows the board, takes the windows and the tray away and puts the wallpaper back', async () => {
  const w = world();
  await w.home.turnOn();
  await ask(w);
  w.log.length = 0;
  await w.home.turnOff();
  assert.deepStrictEqual(w.log, ['start with the computer false', 'board', 'close', 'signals off', 'detach']);
  assert.strictEqual(w.stored.home.on, false);
  assert.strictEqual(w.tray, null);
  assert.ok(w.windows.every((win) => win.destroyed));
  assert.strictEqual(w.home.view().status, 'off');
});

test('without a layer nothing is offered and nothing starts', async () => {
  const w = world({ supported: false, preferences: { home: { on: true } } });
  await w.home.start();
  await w.home.turnOn();
  await w.home.set({ on: true });
  assert.strictEqual(w.home.active(), false);
  assert.strictEqual(w.home.view().supported, false);
  assert.deepStrictEqual(w.log, []);
  assert.strictEqual(w.tray, null);
  w.home.shutdown();
});

test('pictures of a screen go to the layer, and a click comes back to the page under it', async () => {
  const w = world();
  await w.home.turnOn();
  await ask(w);
  const [win] = w.windows;
  win.webContents.emit('paint', {}, {}, 'picture');
  assert.deepStrictEqual(w.bridges[0].frames.at(-1), ['0,0,800,600', 'picture']);
  w.bridges[0].on.tap('0,0,800,600', 10, 20);
  assert.deepStrictEqual(win.webContents.input.map((e) => e.type), ['mouseMove', 'mouseDown', 'mouseUp']);
  assert.deepStrictEqual([win.webContents.input[1].x, win.webContents.input[1].y], [10, 20]);
});

test('the layer is asked to bring the window of this process up, only while there is a layer', async () => {
  const w = world();
  w.home.raise();
  await w.home.turnOn();
  await ask(w);
  w.home.raise();
  assert.deepStrictEqual(w.bridges[0].raised, [process.pid]);
});

test('a Home nobody has seen for a while lets go of its caches, once, and keeps them when it is seen again', async () => {
  const w = world();
  await w.home.turnOn();
  await ask(w);
  const contents = w.windows[0].webContents;
  const area = { x: 0, y: 0, width: 800, height: 560 };
  const report = (windows) => w.bridges[0].on.windows('0,0,800,600', { area, windows });
  const released = () => contents.focusCommands.filter(([name]) => name === 'Memory.simulatePressureNotification');
  report([area]);
  await w.timers.pass(RELEASE_MS - 1000);
  report([]);
  await w.timers.pass(RELEASE_MS);
  assert.deepStrictEqual(released(), [], 'seen again in time');
  report([area]);
  report([area]);
  await w.timers.pass(RELEASE_MS);
  assert.deepStrictEqual(released(), [['Memory.simulatePressureNotification', 'critical']]);
  // the keys still have their outline after the page's debugger was taken for this
  report([]);
  w.bridges[0].on.key('0,0,800,600', 'Tab', false);
  assert.ok(contents.focusCommands.some(([name, enabled]) => name === 'Emulation.setFocusEmulationEnabled' && enabled));
});

test('a covered, full screen or locked Home stops painting; a paused one once its line is drawn', async () => {
  const w = world();
  await w.home.turnOn();
  await ask(w);
  const contents = w.windows[0].webContents;
  const area = { x: 0, y: 0, width: 800, height: 560 };
  const report = (windows) => w.bridges[0].on.windows('0,0,800,600', { area, windows });
  report([area]);
  assert.strictEqual(contents.painting, false);
  assert.strictEqual(w.home.state(contents).covered, true);
  report([]);
  assert.strictEqual(contents.painting, true);
  report([{ x: 0, y: 0, width: 10, height: 10, fullscreen: true }]);
  assert.strictEqual(contents.painting, false);
  report([]);
  w.signal({ locked: true });
  assert.strictEqual(contents.painting, false);
  w.signal({ locked: false });
  assert.strictEqual(contents.painting, true);
  assert.ok(contents.sent.some(([channel, state]) => channel === 'home-state' && state.unlockedAt !== null));
  w.actions.pause();
  assert.strictEqual(w.tray, 'paused');
  assert.strictEqual(contents.painting, true);
  await w.timers.pass(2000);
  assert.strictEqual(contents.painting, false);
  w.actions.resume();
  assert.strictEqual(contents.painting, true);
});

test('two failures within ten minutes open Home as a window, once, and it stays on', async () => {
  const w = world({ failing: true });
  await w.home.turnOn();
  await w.timers.pass(RETRY_MS + 1000);
  assert.strictEqual(w.log.filter((line) => line.startsWith('attach')).length, 2);
  assert.deepStrictEqual(w.log.filter((line) => line.startsWith('fallback')), [
    'fallback {"home":"1","desktop":"window"}',
  ]);
  assert.strictEqual(w.home.view().status, 'window');
  assert.strictEqual(w.home.view().windowNews, true);
  assert.strictEqual(w.home.view().on, true);
  assert.strictEqual(w.tray, 'on');
  w.home.acknowledge();
  assert.strictEqual(w.home.view().windowNews, false);
  await w.timers.pass(60_000);
  assert.strictEqual(w.log.filter((line) => line.startsWith('attach')).length, 2);
});

test('a layer that asks for no picture has failed, and one failure is only tried again', async () => {
  const w = world();
  await w.home.turnOn();
  await w.timers.pass(ASK_TIMEOUT_MS + RETRY_MS);
  assert.strictEqual(w.bridges.length, 2);
  await ask(w);
  assert.strictEqual(w.home.view().status, 'on');
  // ten minutes later one more is the first again
  await w.timers.pass(FAILURE_WINDOW_MS);
  w.windows.at(-1).webContents.emit('render-process-gone');
  await w.timers.pass(RETRY_MS);
  await ask(w);
  assert.strictEqual(w.home.view().status, 'on');
  assert.ok(!w.log.some((line) => line.startsWith('fallback')));
});

test('screens that come and go get and lose their window; a change of work area alone does nothing', async () => {
  const w = world();
  await w.home.turnOn();
  await ask(w);
  w.screen.displays = [display(1, 0), display(2, 800)];
  w.screen.emit('display-added');
  await w.timers.pass(0);
  assert.strictEqual(w.windows.filter((win) => !win.destroyed).length, 2);
  w.screen.displays = [display(1, 0, 1024, 768)];
  w.screen.emit('display-removed');
  await w.timers.pass(0);
  assert.strictEqual(w.windows.filter((win) => !win.destroyed).length, 1);
  assert.deepStrictEqual(w.windows[0].size, [1024, 768]);
  const attached = () => w.log.filter((line) => line.startsWith('attach')).length;
  const before = attached();
  w.screen.emit('display-metrics-changed', {}, w.screen.displays[0], ['workArea']);
  await w.timers.pass(0);
  assert.strictEqual(attached(), before);
});

test('a Plasma that restarts while the screens change is not a failure of Home', async () => {
  const w = world();
  await w.home.turnOn();
  await ask(w);
  w.layer.fails = true;
  w.screen.emit('display-added');
  await w.timers.pass(RETRY_MS);
  w.layer.fails = false;
  await w.timers.pass(RETRY_MS);
  assert.strictEqual(w.home.view().status, 'on');
  assert.ok(!w.log.some((line) => line.startsWith('fallback')));
});

test('a start with Home on brings it back; with Home off a wallpaper left by a crash is put back', async () => {
  const on = world({ preferences: { home: { on: true }, homeIntroduced: true } });
  await on.home.start();
  await ask(on);
  assert.strictEqual(on.home.view().status, 'on');
  assert.strictEqual(on.home.view().done, false);
  await on.home.start();
  assert.strictEqual(on.bridges.length, 1);

  const off = world({ preferences: { homeKde: { saved: [{ id: 1, plugin: 'org.kde.image' }] } } });
  await off.home.start();
  assert.deepStrictEqual(off.log, ['detach']);
  assert.strictEqual(off.tray, null);
});

test('at quit the wallpaper goes back at once, and Home stays on for the next start', async () => {
  const w = world();
  await w.home.turnOn();
  await ask(w);
  w.stored.homeKde = { saved: [{ id: 1, plugin: 'org.kde.image' }] };
  w.home.shutdown();
  assert.ok(w.log.includes('detachSync'));
  assert.strictEqual(w.stored.home.on, true);
  assert.strictEqual(w.tray, null);
});

test('a second start that quits at once leaves the first copy\'s Home where it is', async () => {
  // what the second copy reads: the first one's words, from the file both write
  const preferences = { home: { on: true }, homeIntroduced: true, homeKde: { saved: [{ id: 1, plugin: 'org.kde.image' }] } };
  const second = world({ preferences, claimed: true });
  second.home.shutdown();
  await second.home.turnOn();
  second.home.shutdown();
  assert.ok(!second.log.some((line) => line.startsWith('detach')), second.log.join(', '));
});

test('Settings changes "Start with the computer" alone and reads another wallpaper app', async () => {
  const w = world();
  await w.home.turnOn();
  await ask(w);
  const view = await w.home.set({ startWithComputer: false });
  assert.strictEqual(view.startWithComputer, false);
  assert.strictEqual(view.on, true);
  assert.ok(w.log.includes('start with the computer false'));
  assert.strictEqual(await w.home.refreshOtherWallpaper(), true);
});

test('a key pressed on the desktop goes to the page of that screen, typed text too', async () => {
  const w = world();
  await w.home.turnOn();
  await ask(w);
  const { webContents } = w.windows[0];
  const sent = () => webContents.input.splice(0).map((e) => [e.type, e.keyCode, ...e.modifiers]);
  w.bridges[0].on.key('0,0,800,600', 'Tab', true);
  assert.deepStrictEqual(sent(), [['keyDown', 'Tab', 'shift'], ['keyUp', 'Tab', 'shift']]);
  w.bridges[0].on.key('0,0,800,600', 'Enter', false);
  assert.deepStrictEqual(sent(), [['keyDown', 'Enter'], ['char', '\r'], ['keyUp', 'Enter']]);
  w.bridges[0].on.key('0,0,800,600', 'ệ', false);
  assert.deepStrictEqual(sent(), [['keyDown', 'ệ'], ['char', 'ệ'], ['keyUp', 'ệ']]);
  // the page is told it has the focus, once: without it no outline shows where Tab is
  assert.deepStrictEqual(webContents.focusCommands, [['Emulation.setFocusEmulationEnabled', true]]);
});

test('an empty first picture is not passed on, and a new one is asked for', async () => {
  const w = world();
  await w.home.turnOn();
  const { webContents } = w.windows[0];
  let asked = 0;
  webContents.invalidate = () => (asked += 1);
  const empty = { isEmpty: () => true };
  webContents.emit('paint', {}, {}, empty);
  await ask(w);
  webContents.emit('paint', {}, {}, empty);
  assert.deepStrictEqual(w.bridges[0].frames, []);
  assert.strictEqual(asked, 1);
});

const painted = (win) => win.webContents.emit('paint', {}, {}, `picture of ${win.query.desktop}`);

test('with another copy of the app running Home is not turned on, and nothing is touched', async () => {
  const w = world({ claimed: true });
  await w.home.turnOn();
  assert.deepStrictEqual(w.log, ['refused']);
  assert.deepStrictEqual(w.stored, {});
  assert.strictEqual(w.windows.length, 0);
});

test('when the preferences cannot be written Home stays off and says so', async () => {
  const w = world({ unwritable: true });
  await w.home.turnOn();
  assert.ok(w.log.includes('refused unsaved'), w.log.join(', '));
  assert.strictEqual(w.home.view().status, 'off');
  assert.strictEqual(w.home.active(), false);
  assert.strictEqual(w.tray, null);
  assert.strictEqual(w.windows.length, 0);
  assert.ok(!w.log.some((line) => line.startsWith('attach') || line === 'start with the computer true'));
});

test('a window made again on a screen scaled by a half is still tied to it', async () => {
  // 2560 pixels at 150% are 1706.67 to Electron, which says 1707
  const w = world({ displays: [display(1, 0), display(2, 800, 1707, 960, 1.5)] });
  await w.home.turnOn();
  await ask(w);
  w.bridges[0].on.screen('1200,0,2560,1440');
  await w.timers.pass(0);
  // "Nothing" takes the second screen's window away, and "Home" makes one again
  w.home.screens.act({ do: 'change', key: 's2', change: { show: 'nothing' } });
  await w.timers.pass(0);
  w.home.screens.act({ do: 'change', key: 's2', change: { show: 'home' } });
  await w.timers.pass(0);
  const made = w.windows.at(-1);
  assert.strictEqual(w.windows.length, 3);
  painted(made);
  assert.strictEqual(w.bridges[0].frames.at(-1)?.[0], '1200,0,2560,1440');
});

test('a window made again for a changed screen goes on sending its pictures', async () => {
  const w = world();
  await w.home.turnOn();
  await ask(w);
  // Plasma knows this screen already: it will not ask for it anew
  w.screen.displays = [display(1, 0, 800, 600, 2)];
  w.screen.emit('display-metrics-changed', {}, w.screen.displays[0], ['scaleFactor']);
  await w.timers.pass(0);
  assert.strictEqual(w.windows.length, 2);
  painted(w.windows[1]);
  assert.deepStrictEqual(w.bridges[0].frames.at(-1), ['0,0,800,600', 'picture of main']);
});

test('a resized screen is tied to the name Plasma asks by, whichever hears of the change first', async () => {
  const w = world();
  await w.home.turnOn();
  await ask(w);
  const [win] = w.windows;
  painted(win);
  // Plasma first: it asks for the new size while the app still has the old one
  w.screen.displays = [display(1, 0, 1024, 768)];
  w.bridges[0].on.screen('0,0,1024,768');
  w.screen.emit('display-metrics-changed', {}, w.screen.displays[0], ['bounds']);
  await w.timers.pass(0);
  w.bridges[0].frames.length = 0;
  painted(win);
  assert.deepStrictEqual(w.bridges[0].frames, [['0,0,1024,768', 'picture of main']]);
});

test('paused and then uncovered, or on a new screen, Home still draws its paused line before it rests', async () => {
  const w = world();
  await w.home.turnOn();
  await ask(w);
  const contents = w.windows[0].webContents;
  const area = { x: 0, y: 0, width: 800, height: 560 };
  w.bridges[0].on.windows('0,0,800,600', { area, windows: [area] });
  w.actions.pause();
  assert.strictEqual(contents.painting, false);
  w.bridges[0].on.windows('0,0,800,600', { area, windows: [] });
  assert.strictEqual(contents.painting, true);
  await w.timers.pass(2000);
  assert.strictEqual(contents.painting, false);

  w.screen.displays = [display(1, 0), display(2, 800)];
  w.screen.emit('display-added');
  await w.timers.pass(0);
  const added = w.windows.at(-1).webContents;
  // its page takes a while to load: the wait begins then
  await w.timers.pass(5000);
  added.painting = false;
  added.emit('did-finish-load');
  assert.strictEqual(added.painting, true);
  await w.timers.pass(2000);
  assert.strictEqual(added.painting, false);
});

test('turning Home off does not wait for the retries of a Plasma that is away', async () => {
  const w = world();
  await w.home.turnOn();
  await ask(w);
  w.layer.fails = true;
  w.screen.emit('display-added');
  await w.timers.pass(0);
  const off = w.home.turnOff();
  await w.timers.pass(RETRY_MS);
  await off;
  assert.strictEqual(w.home.view().status, 'off');
  assert.strictEqual(w.log.filter((line) => line.startsWith('attach')).length, 2);
});

test('a start with "Start with the computer" on writes the entry again, so it names this program', async () => {
  const w = world({ preferences: { home: { on: true, startWithComputer: true } } });
  await w.home.start();
  assert.ok(w.log.includes('start with the computer true'));
  const off = world({ preferences: { home: { on: true, startWithComputer: false } } });
  await off.home.start();
  assert.ok(!off.log.some((line) => line.startsWith('start with the computer')));
});

test('a double click is one click on the page', async () => {
  const w = world();
  await w.home.turnOn();
  await ask(w);
  const { input } = w.windows[0].webContents;
  const downs = () => input.filter((e) => e.type === 'mouseDown').length;
  w.bridges[0].on.tap('0,0,800,600', 10, 20);
  await w.timers.pass(150);
  w.bridges[0].on.tap('0,0,800,600', 12, 21);
  assert.strictEqual(downs(), 1);
  w.bridges[0].on.tap('0,0,800,600', 300, 20);
  assert.strictEqual(downs(), 2);
  await w.timers.pass(600);
  w.bridges[0].on.tap('0,0,800,600', 300, 20);
  assert.strictEqual(downs(), 3);
});

test('turning Home on or off reads again what draws the wallpaper', async () => {
  const w = world();
  let others = true;
  w.layer.otherWallpaper = async () => others;
  await w.home.refreshOtherWallpaper();
  others = false;
  await w.home.turnOn();
  assert.strictEqual(w.home.view().otherWallpaper, false);
  others = true;
  await w.home.turnOff();
  assert.strictEqual(w.home.view().otherWallpaper, true);
});

test('another activity gets Home too, once Plasma has its desktops', async () => {
  const w = world();
  await w.home.turnOn();
  await ask(w);
  const attaches = () => w.log.filter((line) => line.startsWith('attach')).length;
  w.signal({ activity: 'second' });
  await w.timers.pass(0);
  assert.strictEqual(attaches(), 1);
  await w.timers.pass(ACTIVITY_MS);
  assert.strictEqual(attaches(), 2);
  assert.strictEqual(w.home.state().activity, undefined);
});

test('the pages are told when what draws the wallpaper is found to have changed', async () => {
  const w = world();
  let others = false;
  w.layer.otherWallpaper = async () => others;
  await w.home.turnOn();
  await ask(w);
  w.told.length = 0;
  others = true;
  await w.home.refreshOtherWallpaper();
  assert.strictEqual(w.told.length, 1);
  await w.home.refreshOtherWallpaper();
  assert.strictEqual(w.told.length, 1);
});

test('a screen that is off draws nothing, and what the pages hear is as before', async () => {
  const w = world();
  await w.home.turnOn();
  await ask(w);
  const contents = w.windows[0].webContents;
  w.signal({ screenOff: true });
  assert.strictEqual(contents.painting, false);
  assert.ok(!('screenOff' in w.home.state(contents)));
  w.signal({ screenOff: false });
  assert.strictEqual(contents.painting, true);
});

test('with "Show Desktop" the windows hide nothing, until they come back', async () => {
  const w = world();
  await w.home.turnOn();
  await ask(w);
  const contents = w.windows[0].webContents;
  const area = { x: 0, y: 0, width: 800, height: 560 };
  const windows = [{ ...area, fullscreen: true }];
  w.bridges[0].on.windows('0,0,800,600', { area, windows });
  assert.strictEqual(contents.painting, false);
  w.signal({ desktopShown: true });
  assert.strictEqual(contents.painting, true);
  assert.deepStrictEqual([w.home.state(contents).covered, w.home.state(contents).fullscreen], [false, false]);
  assert.ok(!('desktopShown' in w.home.state(contents)));
  // what Plasma says meanwhile counts once the windows are back
  w.bridges[0].on.windows('0,0,800,600', { area, windows });
  assert.strictEqual(contents.painting, true);
  w.signal({ desktopShown: false });
  assert.strictEqual(contents.painting, false);
});

test('before a paused Home rests, the finished picture of its line is asked for', async () => {
  const w = world();
  await w.home.turnOn();
  await ask(w);
  const contents = w.windows[0].webContents;
  const calls = [];
  contents.invalidate = () => calls.push('invalidate');
  contents.stopPainting = () => (calls.push('stop'), (contents.painting = false));
  w.actions.pause();
  await w.timers.pass(2000);
  // the first picture after painting starts again holds the line not yet faded in
  assert.deepStrictEqual(calls, ['invalidate', 'stop']);
});

test('a picture painted again after a rest has its style touched, or it would be the old one', async () => {
  const w = world();
  await w.home.turnOn();
  await ask(w);
  const contents = w.windows[0].webContents;
  const area = { x: 0, y: 0, width: 800, height: 560 };
  const report = (windows) => w.bridges[0].on.windows('0,0,800,600', { area, windows });
  report([area]);
  await w.timers.pass(1000);
  contents.styles.length = 0;
  report([]);
  // the touch has to last past a picture: taken back at once it changes nothing
  await w.timers.pass(150);
  assert.deepStrictEqual(contents.styles, ['touched']);
  await w.timers.pass(850);
  assert.deepStrictEqual(contents.styles, ['touched', 'put back']);
  // and once more for the finished picture of the paused line
  w.actions.pause();
  contents.styles.length = 0;
  await w.timers.pass(2000);
  assert.deepStrictEqual(contents.styles, ['touched', 'put back']);
  // a window already gone is left alone
  report([area]);
  report([]);
  w.home.shutdown();
  contents.styles.length = 0;
  await w.timers.pass(1000);
  assert.deepStrictEqual(contents.styles, []);
});

test('only the first window of a run is told to open on the start project', async () => {
  const w = world();
  await w.home.turnOn();
  // another screen scale makes the window anew
  w.screen.displays = [display(1, 0, 800, 600, 2)];
  w.screen.emit('display-metrics-changed', {}, w.screen.displays[0], ['scaleFactor']);
  await w.timers.pass(0);
  assert.deepStrictEqual(w.windows.map((win) => win.query), [
    { home: '1', desktop: 'main', screen: 's1' },
    { home: '1', desktop: 'main', screen: 's1', again: '1' },
  ]);
});

const second = (over = {}) => ({ ...display(2, 800, 1920, 1080), ...over });
const list = (w) => w.stored.home.screens;

test('a mirrored screen is one box in Settings, not a second one said to be unplugged', async () => {
  const w = world({ displays: [display(1, 0), second()] });
  await w.home.turnOn();
  w.home.screens.act({ do: 'change', key: 's2', change: { layout: 'side' } });
  await w.timers.pass(0);
  w.screen.displays = [display(1, 0), display(2, 0)];
  w.screen.emit('display-metrics-changed', {}, w.screen.displays[1], ['bounds']);
  await w.timers.pass(0);
  const view = w.home.screens.view(w.windows[0].webContents);
  assert.strictEqual(view.mirrored, true);
  // known to the page by name and setup, and marked as not to be drawn
  assert.deepStrictEqual(view.screens.map((s) => [s.key, s.copy]), [['s1', false], ['s2', true]]);
  // the setup is kept for when the screens show each their own picture again
  assert.strictEqual(list(w).find((s) => s.key === 's2').layout, 'side');
});

test('with no screen at all for a moment, as between two cables, nothing breaks', async () => {
  const w = world({ displays: [display(1, 0)] });
  await w.home.turnOn();
  await ask(w);
  const page = w.windows[0].webContents;
  w.screen.displays = [];
  w.screen.getPrimaryDisplay = () => undefined;
  w.screen.emit('display-removed', {}, { id: 1 });
  await w.timers.pass(0);
  assert.doesNotThrow(() => w.home.screens.ask(page, []));
  assert.doesNotThrow(() => w.home.screens.view(page));
});

test('beside two mirrored screens the one asked about is not taken for a copy', async () => {
  const w = world({ displays: [display(1, 0), second()] });
  await w.home.turnOn();
  w.home.screens.act({ do: 'change', key: 's2', change: { layout: 'side' } });
  w.screen.displays = [display(1, 0)];
  w.screen.emit('display-removed', {}, { id: 2 });
  await w.timers.pass(0);
  w.screen.displays = [display(1, 0), second({ id: 3 }), second({ id: 4 })];
  w.screen.emit('display-added', {}, w.screen.displays[1]);
  await w.timers.pass(0);
  const view = w.home.screens.view({});
  const asked = view.screens.find((s) => s.ask)?.ask;
  assert.strictEqual(asked, 's2');
  assert.strictEqual(view.screens.find((s) => s.key === asked).copy, false);
});

test('turning Home off tells a window of its own that the questions are its again', async () => {
  const w = world();
  await w.home.turnOn();
  await ask(w);
  w.screensTold = 0;
  await w.home.turnOff();
  assert.ok(w.screensTold > 0);
});

test('a screen set to Nothing has no window and keeps its wallpaper', async () => {
  const w = world({ displays: [display(1, 0), second()] });
  const kept = [];
  w.layer.attach = async (_url, leftAlone) => kept.push(w.screen.displays.filter((d) => leftAlone(d.bounds)).map((d) => d.id));
  await w.home.turnOn();
  w.home.screens.act({ do: 'change', key: 's2', change: { show: 'nothing' } });
  await w.timers.pass(0);
  assert.deepStrictEqual(kept, [[], [2]]);
  assert.strictEqual(w.windows[1].destroyed, true);
});

test('with Home set to Nothing on every screen there is no picture to wait for', async () => {
  const w = world({ preferences: { homeIntroduced: true, home: { screens: [
    { key: 's1', name: 'Screen 1', match: { label: '', internal: false, w: 800, h: 600, x: 0, y: 0, n: 0 }, show: 'nothing', set_up: true },
  ], alone: { key: 's1', w: 800, h: 600 } } } });
  await w.home.turnOn();
  await w.timers.pass(ASK_TIMEOUT_MS + RETRY_MS);
  assert.strictEqual(w.home.view().status, 'on');
  assert.strictEqual(w.windows.length, 0);
});

test('one screen has the AI step forward, and a screen nobody set up has none', async () => {
  const w = world({ displays: [display(1, 0), second()] });
  w.screen.getCursorScreenPoint = () => ({ x: 900, y: 10 });
  await w.home.turnOn();
  await ask(w);
  const [one, two] = w.windows.map((win) => win.webContents);
  // the second screen is new: it shows the painting, so a notification must not show words
  assert.strictEqual(w.home.screens.view(two).elsewhere, true);
  assert.strictEqual(w.home.screens.view(one).elsewhere, false);
  assert.strictEqual(w.home.screens.hidesWords(), true);

  w.home.screens.act({ do: 'change', key: 's2', change: { layout: 'board' } });
  await w.timers.pass(0);
  assert.strictEqual(w.home.screens.hidesWords(), false);
  // the page is told in the same step, so it does not start the call with what it knew before
  assert.strictEqual(w.home.screens.ask(two, ['q-1']), false);
  assert.strictEqual(w.home.screens.ask(one, ['q-1']), true);
  assert.strictEqual(w.home.screens.ask({}, ['q-1']), true);
  // the pointer was on the second screen
  assert.strictEqual(w.home.screens.view(two).elsewhere, false);
  assert.strictEqual(w.home.screens.view(one).elsewhere, true);
  // it stays there while the question is open, and is chosen anew for the next one
  w.screen.getCursorScreenPoint = () => ({ x: 10, y: 10 });
  w.home.screens.ask(one, ['q-1', 'q-2']);
  assert.strictEqual(w.home.screens.view(one).elsewhere, true);
  w.home.screens.ask(one, []);
  w.home.screens.ask(two, []);
  w.home.screens.ask(one, ['q-3']);
  assert.strictEqual(w.home.screens.view(one).elsewhere, false);
  // a window that is no screen's has the calls only while there is no page behind the icons
  assert.strictEqual(w.home.screens.view({}).elsewhere, true);
});

test('a screen without a name keeps its setup while it stays plugged in, and is asked about when it comes back', async () => {
  const w = world({ displays: [display(1, 0), second()] });
  await w.home.turnOn();
  await ask(w);
  w.home.screens.act({ do: 'change', key: 's2', change: { layout: 'side' } });
  await w.timers.pass(0);
  w.screen.displays = [display(1, 0), second({ bounds: { x: 800, y: 0, width: 1280, height: 720 } })];
  w.screen.emit('display-metrics-changed', {}, w.screen.displays[1], ['bounds']);
  await w.timers.pass(0);
  assert.deepStrictEqual(list(w).map((s) => s.key), ['s1', 's2']);

  w.screen.displays = [display(1, 0)];
  w.screen.emit('display-removed');
  await w.timers.pass(0);
  w.screen.displays = [display(1, 0), second({ id: 3 })];
  w.screen.emit('display-added');
  await w.timers.pass(0);
  const page = w.windows.at(-1).webContents;
  const view = w.home.screens.view(page);
  assert.strictEqual(view.screens.find((s) => s.key === view.key).ask, 's2');
  assert.strictEqual(view.screens.find((s) => s.key === view.key).set_up, false);

  w.home.screens.answer(page, true);
  await w.timers.pass(0);
  assert.deepStrictEqual(list(w).map((s) => [s.key, s.layout]), [['s1', 'board-shelf'], ['s2', 'side']]);
  const back = w.windows.at(-1).webContents;
  assert.strictEqual(w.home.screens.view(back).restored, true);
});

const picture = (name) => ({ name, isEmpty: () => false });

test('the picture of a screen is dropped with its window, so the next screen in its place never gets it', async () => {
  const w = world({ displays: [display(1, 0), second()] });
  await w.home.turnOn();
  await ask(w);
  const place = key(w.screen.displays[1]);
  await ask(w, w.screen.displays[1]);
  w.windows[1].webContents.emit('paint', {}, {}, picture('board of DELL'));
  w.screen.displays = [display(1, 0)];
  w.screen.emit('display-removed', {}, { id: 2 });
  await w.timers.pass(0);
  assert.ok(w.bridges[0].dropped.includes(place));
});

test('a screen the layer names before Electron lists it gets no picture of another screen', async () => {
  const w = world();
  await w.home.turnOn();
  await ask(w);
  w.windows[0].webContents.emit('paint', {}, {}, picture('board of the laptop'));
  w.bridges[0].frames.length = 0;
  await ask(w, second());
  assert.deepStrictEqual(w.bridges[0].frames, []);
  w.windows[0].webContents.emit('paint', {}, {}, picture('board of the laptop, again'));
  assert.deepStrictEqual(w.bridges[0].frames.map(([name]) => name), [key(display(1, 0))]);
});

test('a screen without a name unplugged and plugged in while Home is busy is asked about, not believed', async () => {
  const w = world({ displays: [display(1, 0), second()] });
  await w.home.turnOn();
  await ask(w);
  w.home.screens.act({ do: 'change', key: 's2', change: { layout: 'side' } });
  await w.timers.pass(0);
  // the same Display.id, and both events before the queue has looked
  w.screen.displays = [display(1, 0)];
  w.screen.emit('display-removed', {}, { id: 2 });
  w.screen.displays = [display(1, 0), second()];
  w.screen.emit('display-added', {}, w.screen.displays[1]);
  await w.timers.pass(0);
  assert.strictEqual(w.book.view('s1').screens.find((s) => s.connected && !s.main).ask, 's2');
});

test('a window that is no screen\u2019s never writes to a screen nobody set up, main or not', async () => {
  const w = world();
  await w.home.turnOn();
  await ask(w);
  const projector = second({ label: 'EPSON PJ' });
  // the projector comes and the system makes it the main screen
  w.screen.displays = [projector, display(1, 0)];
  w.screen.emit('display-added', {}, projector);
  await w.timers.pass(0);
  const page = w.home.screens.settings({});
  assert.strictEqual(page.settings.start, 'board-shelf');
  w.home.screens.write({}, { ...page.settings, start: 'board' });
  assert.deepStrictEqual(list(w).map((s) => [s.layout, s.set_up]), [['board', true], ['picture', false]]);
});

test('"Yes" for a screen can be said from Settings on another one', async () => {
  const w = world({ displays: [display(1, 0), second()] });
  await w.home.turnOn();
  await ask(w);
  w.home.screens.act({ do: 'change', key: 's2', change: { layout: 'side' } });
  w.screen.displays = [display(1, 0)];
  w.screen.emit('display-removed', {}, { id: 2 });
  await w.timers.pass(0);
  w.screen.displays = [display(1, 0), second({ id: 3 })];
  w.screen.emit('display-added', {}, w.screen.displays[1]);
  await w.timers.pass(0);
  const main = w.windows[0].webContents;
  const asking = w.home.screens.view(main).screens.find((s) => s.ask);
  assert.strictEqual(w.home.screens.answer(main, true, asking.key), true);
  await w.timers.pass(0);
  assert.deepStrictEqual(list(w).map((s) => s.layout), ['board-shelf', 'side']);
});

test('"Home settings" shows the desktop for the page behind it, and opens a window when there is no page or Home rests', async () => {
  const w = world();
  await w.home.turnOn();
  await ask(w);
  w.log.length = 0;
  w.home.openSettings();
  assert.deepStrictEqual(w.log, ['show desktop']);
  assert.deepStrictEqual(w.windows[0].webContents.sent.at(-1), ['home-screens-open', undefined]);
  w.home.pause();
  w.log.length = 0;
  w.home.openSettings();
  assert.deepStrictEqual(w.log, ['fallback {"home":"1","settings":"1"}']);
  w.home.resume();
  w.home.screens.act({ do: 'change', key: 's1', change: { show: 'nothing' } });
  await w.timers.pass(0);
  w.log.length = 0;
  w.home.openSettings();
  assert.deepStrictEqual(w.log, ['fallback {"home":"1","settings":"1"}']);
});
