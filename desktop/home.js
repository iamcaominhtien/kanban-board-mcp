// Home on the desktop: the switch, one window per screen drawn behind the icons, the tray and what the pages are told.
// What is particular to a system comes in as the `layer` (native/linux-kde.js); without one the switch is not offered
// and nothing here starts.
const { createHomeState, draws, isCovered } = require('./home-state');
const prefs = require('./home-prefs');
const { screenRect } = require('./home-bridge');
const { showsTickets, screenForCalls } = require('./home-screens');

/** Home moves at most this often behind the icons (docs/design/home-trial.md). */
const FRAME_RATE = 6;
/** The layer asks for a picture within this long after it is put on, or it did not start. */
const ASK_TIMEOUT_MS = 8000;
/** How long after Plasma names another activity its desktops are asked for. */
const ACTIVITY_MS = 1000;
/** Between the two tries of a layer that failed: at log-in Plasma may not be there yet. */
const RETRY_MS = 5000;
/** How often a change of screens or a wallpaper to put back is tried again while Plasma does not answer. */
const TRIES = 4;
/** Two failures within this long: Home opens as a window instead of behind the icons. */
const FAILURE_WINDOW_MS = 10 * 60 * 1000;
/** How long a page has to draw "Home is paused." before its last picture is taken, and that one to arrive. */
const SETTLE_MS = 1000;
const LAST_MS = 300;
/** How long Home has not been seen before its caches are let go; a window that passes over it costs nothing. */
const RELEASE_MS = 5000;
/** How long after painting starts again the page's style is touched, and how long the touch lasts: a few pictures. */
const TOUCH_MS = 100;
const TOUCHED_MS = 200;
/** A second click this soon and this near is the second half of a double click, which opens an icon, not two things. */
const TWICE_MS = 500;
const TWICE_PIXELS = 8;

/** The failures that still count at `now`, this one included. */
function recordFailure(failures, now) {
  return [...failures.filter((at) => now - at < FAILURE_WINDOW_MS), now];
}

/** How far a rectangle of the layer is from a screen's, in the screen's own units or in real pixels. */
function distance(rect, display) {
  const { x, y, width, height } = display.bounds;
  const scale = display.scaleFactor || 1;
  const off = (factor) =>
    Math.abs(rect.x - x * factor) +
    Math.abs(rect.y - y * factor) +
    Math.abs(rect.width - width * factor) +
    Math.abs(rect.height - height * factor);
  return Math.min(off(1), off(scale), off(1 / scale));
}

/** How far the two counts of one screen's pixels may be apart: a size scaled by a half is rounded to a whole pixel. */
const SAME_PIXELS = 4;

/**
 * The screen a rectangle of the layer is: the layer and Electron may count a scaled screen's pixels differently, so
 * the nearest one is taken. `null` when there is no screen.
 */
function matchDisplay(rect, displays) {
  let best = null;
  for (const display of displays) {
    if (!best || distance(rect, display) < distance(rect, best)) best = display;
  }
  return best;
}

/** What changes a screen's picture; the work area does not (it changes when a panel does). */
const PICTURE_METRICS = ['bounds', 'scaleFactor', 'rotation'];

const sameBounds = (a, b) => a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;

/** Says something to a page, when it is still there. */
function send(win, channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

// the pages told that they have the focus
const focused = new WeakSet();

/** The page's debugger, attached the first time; `null` while developer tools hold the page. */
function debuggerOf(contents) {
  if (!contents.debugger.isAttached()) {
    try {
      contents.debugger.attach();
    } catch {
      return null;
    }
  }
  return contents.debugger;
}

/**
 * Tells an offscreen page it has the focus: it never gets the system's, and without it nothing shows where Tab is.
 * With developer tools on the page the keys still arrive, without the outline.
 */
function emulateFocus(contents) {
  // developer tools may have taken the debugger away since: then it is told again
  if (focused.has(contents) && contents.debugger.isAttached()) return;
  const tools = debuggerOf(contents);
  if (!tools) return;
  focused.add(contents);
  tools.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => {});
}

/**
 * Has a page that nobody sees give back what it can make again: decoded pictures and caches, as when the system
 * runs short of memory. The page itself stays, so nothing in it is lost.
 */
function release(entry) {
  if (entry.win.isDestroyed()) return;
  debuggerOf(entry.win.webContents)
    ?.sendCommand('Memory.simulatePressureNotification', { level: 'critical' })
    .catch(() => {});
}

/**
 * @param {object} deps
 * @param {Function} deps.BrowserWindow
 * @param {object} deps.screen - Electron's `screen`
 * @param {object} deps.book - `createScreenBook(...)`: the setups of the screens
 * @param {() => {show: Function}} [deps.numbers] - draws each screen's number large
 * @param {object|null} deps.layer - `createKdeLayer(...)`, null where the system has none
 * @param {Function} deps.createBridge
 * @param {(set: (change: object) => void) => {start: Function, stop: Function}} deps.createSignals
 * @param {(actions: object) => {show: Function, hide: Function}} deps.createTray
 * @param {() => object} deps.read - the preferences
 * @param {(change: object) => boolean | void} deps.save - `false` when the preferences could not be written
 * @param {() => object} deps.windowOptions - the web preferences every page of the app has (preload, sandbox)
 * @param {() => string} deps.indexFile
 * @param {(win: object) => void} deps.wire - what every second window of the app gets (links, navigation)
 * @param {(query: object) => object} deps.openFallback - the normal Home window
 * @param {(on: boolean) => void} deps.startWithComputer
 * @param {() => boolean} deps.claim - makes this the only copy of the app that may have Home; false when another is
 * @param {(why?: 'unsaved') => void} deps.refused - says that Home was not turned on: another copy runs, or, with
 *   'unsaved', the settings cannot be written
 * @param {() => void} deps.openBoard
 * @param {() => void} deps.quit
 * @param {() => void} deps.changed - the menu and the app's pages read the view again
 * @param {() => number} [deps.now]
 */
function createDesktopHome(deps) {
  const { BrowserWindow, screen, layer, book, now = Date.now, timers = { setTimeout, clearTimeout } } = deps;
  // 'off', 'starting', 'on' (behind the icons) or 'window' (it could not stay there)
  let status = 'off';
  let paused = false;
  let done = false;
  let windowSaid = false;
  let failures = [];
  let other = false;
  // asked to go off: what is being tried again for Home on is dropped
  let leaving = false;
  // what Electron does not tell the pages: the screen is switched off
  let screenOff = false;
  // "Show Desktop": the windows are still there for Plasma, and hide nothing
  let desktopShown = false;
  let lastTap = null;
  let bridge = null;
  let tray = null;
  let signals = null;
  let askTimer = null;
  let activityTimer = null;
  // whether this copy took Home up: a second start quits at once, and must not undo the first one's
  let mine = false;
  // steps that change the wallpaper run one after another
  let queue = Promise.resolve();
  const windows = new Map();
  // what every window of Home is told, whatever its screen: the Home window reads it too
  const common = createHomeState((state) => {
    for (const entry of windows.values()) entry.state.set(globalPart(state));
    deps.tell?.('home-state', state);
  }, now);
  const globalPart = ({ sharing, focus, locked, battery }) => ({ sharing, focus, locked, battery });

  // the questions each page knows of, and the screen whose page has the AI step forward while there is one
  const asking = new Map();
  let callKey = null;
  // the screen whose stored setup has just come back, to be said once
  let restored = null;

  const settings = () => prefs.readHome(deps.read());
  /** Whether wallpapers are still waiting to be put back. */
  const hasSaved = () => prefs.savedWallpapers(deps.read()).length > 0;
  const supported = () => Boolean(layer);
  /** Whether the app behaves as with Home on: the tray, closing hides, one instance. */
  const active = () => supported() && settings().on;

  function view() {
    return {
      supported: supported(),
      ...settings(),
      introduced: deps.read().homeIntroduced === true,
      paused,
      status,
      done,
      windowNews: status === 'window' && !windowSaid,
      otherWallpaper: other,
    };
  }

  function changed() {
    const state = view();
    for (const { win } of windows.values()) send(win, 'home-desktop', state);
    deps.changed?.();
  }

  const windowOf = (screenKey) => [...windows.values()].find((entry) => entry.screenKey === screenKey);
  const screenKeyOf = (sender) =>
    [...windows.values()].find(({ win }) => !win.isDestroyed() && sender === win.webContents)?.screenKey ?? null;

  /** Whether the screen may hold a question: its page is there and its setup shows tickets. */
  function holdsCalls(screenKey, list = book.entries()) {
    const entry = list.find((e) => e.key === screenKey);
    return Boolean(entry && windowOf(screenKey) && showsTickets(entry, list));
  }

  /** The screens on which an AI may step forward now. */
  const eligible = () => {
    const list = book.entries();
    return book.connected().filter(({ key }) => holdsCalls(key, list));
  };

  // there is no open question, so the next one chooses its screen anew
  let quiet = true;

  /** One screen has the AI step forward, and what waits behind the last question stays with it. */
  function routeCalls() {
    const open = [...asking.values()].some((ids) => ids.size > 0);
    if (open && quiet) callKey = null;
    quiet = !open;
    if (callKey && holdsCalls(callKey)) return;
    callKey = screenForCalls({
      connected: eligible(),
      entries: book.entries(),
      primaryId: screen.getPrimaryDisplay()?.id,
      pointer: screen.getCursorScreenPoint?.(),
    });
  }

  /** Whether the questions belong to another screen than this page's; a window that is no screen's has them only alone. */
  function elsewhere(screenKey) {
    if (!screenKey) return windows.size > 0;
    if (!holdsCalls(screenKey)) return true;
    return eligible().length > 1 && callKey !== screenKey;
  }

  /** What one page is told of the screens; `null` while there is no list of them. */
  function pageView(sender) {
    if (!supported() || book.entries().length === 0) return null;
    const own = screenKeyOf(sender);
    const key = own ?? book.ownerKey();
    return {
      ...book.view(key),
      desktop: Boolean(own),
      elsewhere: elsewhere(own),
      restored: restored === own && own !== null,
    };
  }

  /** Every page of Home reads the screens again. */
  function screensChanged() {
    for (const { win } of windows.values()) {
      if (!win.isDestroyed()) send(win, 'home-screens', pageView(win.webContents));
    }
    deps.screensChanged?.();
  }

  /**
   * The page of `sender` knows of these open questions. Returns whether they are another screen's: the page is told in
   * the same step, before it starts a call with what it knew earlier.
   */
  function ask(sender, ids) {
    const key = screenKeyOf(sender);
    if (key) {
      asking.set(key, new Set(Array.isArray(ids) ? ids.filter((id) => typeof id === 'string') : []));
      const before = callKey;
      routeCalls();
      if (callKey !== before) screensChanged();
    }
    return elsewhere(key);
  }

  /**
   * Whether a notification of a question must come without its words: nobody set up a screen that is there, or no
   * screen may hold the question, so the words could stand on a screen that others see.
   */
  function hidesWords() {
    if (status !== 'on' && status !== 'starting') return false;
    const list = book.entries();
    const unset = book.connected().some(({ key }) => !list.find((e) => e.key === key)?.set_up);
    return unset || eligible().length === 0;
  }

  /**
   * After a setup changed, or a screen came or went: the windows, the wallpapers and the pages follow. `wallpapers` is
   * false when no screen can have changed between Home and the system's wallpaper.
   */
  async function follow(wallpapers) {
    if (running()) {
      syncWindows();
      if (wallpapers) {
        await persist(() => layer.attach(bridge.url, leftAlone), running, 'Home was not put on the screens');
      }
    } else {
      book.sync();
    }
    routeCalls();
    screensChanged();
  }

  /** The screens whose "Show" says nothing, which keep the system's wallpaper. */
  const shownNothing = () =>
    book
      .connected()
      .filter(({ key }) => book.effectiveOf(key)?.show === 'nothing')
      .map(({ key }) => key)
      .join();

  /** Runs a write of the screen list and has Home follow it; resolves to what the write gave. */
  function written(write) {
    const before = shownNothing();
    const result = write();
    const after = queue.then(async () => {
      if (result !== false) await follow(shownNothing() !== before);
    });
    queue = after;
    return result;
  }

  /** Whether Plasma's desktop at `rect` is a screen that shows nothing of Home. */
  function leftAlone(rect) {
    const display = matchDisplay(rect, screen.getAllDisplays());
    const key = display && book.keyOfDisplay(display.id);
    return Boolean(key) && book.effectiveOf(key)?.show === 'nothing';
  }

  /** What the windows hide, as the layer last reported it; nothing with "Show Desktop". */
  function cover(entry) {
    if (entry.hides) entry.state.set(desktopShown ? { covered: false, fullscreen: false } : entry.hides);
  }

  /**
   * Touches the page's style and takes the touch back. A page that stood still while it was not painted hands out its
   * old picture until something in it is drawn anew; `invalidate` alone does not do that, and neither does a change of
   * `:root`.
   */
  async function touch(win) {
    if (win.isDestroyed()) return;
    try {
      const key = await win.webContents.insertCSS('body { opacity: 0.999 !important; }');
      await wait(TOUCHED_MS);
      if (!win.isDestroyed()) await win.webContents.removeInsertedCSS(key);
    } catch {
      // the page went away meanwhile
    }
  }

  /** Lets a paused page fade its line in, takes the finished picture of it and stops painting. */
  function settleDown(entry) {
    const alive = () => !entry.win.isDestroyed();
    entry.settle = timers.setTimeout(() => {
      if (!alive()) return;
      entry.win.webContents.invalidate();
      void touch(entry.win);
      entry.settle = timers.setTimeout(() => alive() && entry.win.webContents.stopPainting(), LAST_MS);
    }, SETTLE_MS);
  }

  /** Draws, or rests: covered, full screen and locked stop at once, a pause once its line is on screen. */
  function pace(entry) {
    const { win } = entry;
    if (win.isDestroyed()) return;
    timers.clearTimeout(entry.settle);
    const state = entry.state.get();
    const seen = !screenOff && draws(state);
    if (seen) {
      timers.clearTimeout(entry.release);
      entry.release = null;
    } else {
      entry.release ??= timers.setTimeout(() => release(entry), RELEASE_MS);
    }
    if (seen && !win.webContents.isPainting()) {
      win.webContents.startPainting();
      win.webContents.invalidate();
      timers.setTimeout(() => void touch(win), TOUCH_MS);
    }
    if (seen && paused) {
      settleDown(entry);
    } else if (!seen) {
      win.webContents.stopPainting();
    }
  }

  /** The screens a window was made for: a later one of the same screen keeps the project the person has since chosen. */
  const opened = new Set();

  function createWindow(display, screenKey) {
    const base = layer.windowOptions();
    const { width, height } = display.bounds;
    const win = new BrowserWindow({
      ...base,
      width,
      height,
      useContentSize: true,
      enableLargerThanScreen: true,
      backgroundColor: '#0e1a3a',
      webPreferences: {
        ...deps.windowOptions(),
        ...base.webPreferences,
        offscreen: { deviceScaleFactor: display.scaleFactor || 1 },
        backgroundThrottling: false,
      },
    });
    const entry = { win, display, screenKey, key: null, image: null, settle: null, release: null };
    entry.state = createHomeState((state) => {
      send(win, 'home-state', state);
      pace(entry);
    }, now);
    entry.state.set(globalPart(common.get()));
    deps.wire(win);
    win.webContents.setFrameRate(FRAME_RATE);
    win.webContents.on('paint', (_event, _dirty, image) => {
      // the first paint of an offscreen page can hold no pixels, which no layer can show
      if (image.isEmpty?.()) return;
      entry.image = image;
      if (entry.key) bridge?.setFrame(entry.key, image);
    });
    win.webContents.on('render-process-gone', () => fail('the page of Home stopped'));
    win.webContents.on('did-finish-load', () => {
      send(win, 'home-state', entry.state.get());
      send(win, 'home-desktop', view());
      // a page loaded while Home rests has its time to draw from now on
      if (paused) pace(entry);
    });
    const query = { home: '1', desktop: 'main', screen: screenKey, ...(opened.has(screenKey) && { again: '1' }) };
    opened.add(screenKey);
    win.loadFile(deps.indexFile(), { query });
    windows.set(display.id, entry);
    return entry;
  }

  /** Ties a window to the name the layer has for no screen any more, and has its old picture forgotten. */
  function unbind(entry) {
    if (entry.key) bridge?.drop(entry.key);
    entry.key = null;
  }

  function closeWindow(id) {
    const entry = windows.get(id);
    if (!entry) return;
    unbind(entry);
    // "Its setup is back." was said on that page
    if (restored === entry.screenKey) restored = null;
    windows.delete(id);
    asking.delete(entry.screenKey);
    timers.clearTimeout(entry.settle);
    timers.clearTimeout(entry.release);
    if (!entry.win.isDestroyed()) entry.win.destroy();
  }

  /** One window per screen that shows Home, each its screen's size; a mirrored copy has the window of the one it copies. */
  function syncWindows() {
    const wanted = new Map(
      book
        .sync()
        .filter(({ key }) => book.effectiveOf(key)?.show !== 'nothing')
        .map((conn) => [conn.display.id, conn]),
    );
    for (const [id, entry] of windows) {
      const conn = wanted.get(id);
      const stale = conn?.key !== entry.screenKey || conn.display.scaleFactor !== entry.display.scaleFactor;
      if (stale) closeWindow(id);
      else if (!sameBounds(conn.display.bounds, entry.display.bounds)) {
        entry.display = conn.display;
        unbind(entry);
        entry.win.setContentSize(conn.display.bounds.width, conn.display.bounds.height);
      }
    }
    for (const [id, conn] of wanted) {
      if (!windows.has(id)) createWindow(conn.display, conn.key);
    }
    bindKnown();
  }

  /**
   * Ties each window without a name to the one the layer asks by for its screen already: the layer asks for a new name
   * only once, so a window made again or resized would get no picture to it.
   */
  function bindKnown() {
    for (const key of bridge?.screens() ?? []) {
      const rect = screenRect(key);
      const display = matchDisplay(rect, screen.getAllDisplays());
      const entry = display && distance(rect, display) <= SAME_PIXELS && windows.get(display.id);
      if (entry && !entry.key) {
        entry.key = key;
        if (entry.image) bridge.setFrame(key, entry.image);
      }
    }
  }

  /**
   * The window of the screen the layer names, tied to that name from now on. `null` when no screen stands there: the
   * nearest one's picture must not go out under this name.
   */
  function entryFor(key) {
    const rect = screenRect(key);
    const display = matchDisplay(rect, screen.getAllDisplays());
    const entry = display && distance(rect, display) <= SAME_PIXELS && windows.get(display.id);
    if (!entry) return null;
    for (const other of windows.values()) {
      if (other !== entry && other.key === key) unbind(other);
    }
    if (entry.key !== key) unbind(entry);
    entry.key = key;
    return entry;
  }

  const layerEvents = {
    screen(key) {
      timers.clearTimeout(askTimer);
      const entry = entryFor(key);
      // the first question comes from inside the bridge, before it knows the screen: answer in the next turn
      queueMicrotask(() => {
        if (entry?.image) bridge?.setFrame(key, entry.image);
        else entry?.win.webContents.invalidate();
      });
      if (status === 'starting') {
        status = 'on';
        changed();
      }
    },
    tap(key, x, y) {
      const entry = entryFor(key);
      if (!entry || entry.win.isDestroyed()) return;
      const twice =
        lastTap?.key === key && now() - lastTap.at < TWICE_MS && Math.hypot(x - lastTap.x, y - lastTap.y) < TWICE_PIXELS;
      lastTap = { key, x, y, at: now() };
      if (twice) return;
      const rect = screenRect(key);
      const [width, height] = entry.win.getContentSize();
      const at = { x: Math.round((x * width) / rect.width), y: Math.round((y * height) / rect.height) };
      const contents = entry.win.webContents;
      contents.sendInputEvent({ type: 'mouseMove', ...at });
      contents.sendInputEvent({ type: 'mouseDown', button: 'left', clickCount: 1, ...at });
      contents.sendInputEvent({ type: 'mouseUp', button: 'left', clickCount: 1, ...at });
    },
    key(screenKey, key, shift) {
      const entry = entryFor(screenKey);
      if (!entry || entry.win.isDestroyed()) return;
      const contents = entry.win.webContents;
      emulateFocus(contents);
      const event = { keyCode: key, modifiers: shift ? ['shift'] : [] };
      contents.sendInputEvent({ type: 'keyDown', ...event });
      const typed = key === 'Enter' ? '\r' : key;
      if ([...typed].length === 1) contents.sendInputEvent({ type: 'char', keyCode: typed, modifiers: event.modifiers });
      contents.sendInputEvent({ type: 'keyUp', ...event });
    },
    windows(key, { area, windows: open }) {
      const entry = entryFor(key);
      if (!entry) return;
      entry.hides = { covered: isCovered(open, area), fullscreen: open.some((window) => window.fullscreen === true) };
      cover(entry);
    },
  };

  const wait = (ms) => new Promise((resolve) => timers.setTimeout(resolve, ms));

  /**
   * Runs a call of the layer until it answers. Plasma may be restarting, which is not a failure of Home's layer.
   * Gives up quietly after `TRIES`, or when `wanted` says it is no longer needed.
   */
  async function persist(call, wanted, what) {
    for (let attempt = 1; attempt <= TRIES && wanted(); attempt += 1) {
      try {
        await call();
        return;
      } catch (error) {
        console.error(`[home] ${what}:`, error.message);
        if (attempt < TRIES) await wait(RETRY_MS);
      }
    }
  }

  const running = () => !leaving && Boolean(bridge) && (status === 'starting' || status === 'on');

  const onDisplays = () => {
    queue = queue.then(async () => {
      if (!running()) return;
      syncWindows();
      routeCalls();
      await persist(() => layer.attach(bridge.url, leftAlone), running, 'the screens changed, and Home was not put on them');
      screensChanged();
    });
  };
  /** Another activity has desktops of its own, which Plasma makes after it says so. */
  const onActivity = () => {
    timers.clearTimeout(activityTimer);
    activityTimer = timers.setTimeout(onDisplays, ACTIVITY_MS);
  };
  const onMetrics = (_event, _display, metrics = PICTURE_METRICS) => {
    if (metrics.some((metric) => PICTURE_METRICS.includes(metric))) onDisplays();
  };

  const onRemoved = (_event, display) => {
    // at once: the queue may be waiting for Plasma while another screen is plugged in under the same id
    book.unplugged(display?.id);
    onDisplays();
  };

  const DISPLAY_EVENTS = [
    ['display-added', onDisplays],
    ['display-removed', onRemoved],
    ['display-metrics-changed', onMetrics],
  ];

  /** Takes the windows and the line to the layer away; the wallpaper is the caller's. */
  function tearDown() {
    timers.clearTimeout(askTimer);
    timers.clearTimeout(activityTimer);
    for (const [event, listener] of DISPLAY_EVENTS) screen.removeListener(event, listener);
    for (const id of windows.keys()) closeWindow(id);
    bridge?.close();
    bridge = null;
  }

  /** Puts the wallpapers back; while Plasma does not answer they stay saved, and the next start tries again. */
  const detach = () => persist(() => layer.detach(), () => status !== 'on', 'the wallpaper was not put back');

  function fail(reason) {
    if (status !== 'starting' && status !== 'on') return;
    console.error('[home] the desktop layer failed:', reason);
    failures = recordFailure(failures, now());
    tearDown();
    queue = queue.then(async () => {
      if (leaving || !active()) return;
      if (failures.length < 2) {
        await wait(RETRY_MS);
        if (!leaving && active()) await attach();
        return;
      }
      await detach();
      status = 'window';
      windowSaid = false;
      // "Home is on your desktop" is not so, and its OK would have to be pressed before this line's
      done = false;
      deps.openFallback({ home: '1', desktop: 'window' });
      changed();
    });
  }

  /** Puts Home on every screen; a failure is counted and tried once more. */
  async function attach() {
    status = 'starting';
    changed();
    const next = deps.createBridge(layerEvents);
    bridge = next;
    try {
      next.url = await next.listen();
      syncWindows();
      for (const [event, listener] of DISPLAY_EVENTS) screen.on(event, listener);
      await layer.attach(next.url, leftAlone);
    } catch (error) {
      fail(error.message);
      return;
    }
    // a failure may have come while Plasma was answering
    if (status === 'starting' && bridge === next) {
      // every screen shows nothing: there is no picture to ask for
      if (windows.size === 0) {
        status = 'on';
        changed();
        return;
      }
      askTimer = timers.setTimeout(() => fail('the wallpaper asked for no picture'), ASK_TIMEOUT_MS);
    }
  }

  /**
   * Opens Settings on the screen under the pointer, on its page behind the icons, with the desktop shown. With no such
   * page, or while Home rests, a window of its own has them: else nobody would see them.
   */
  function openSettings() {
    const point = screen.getCursorScreenPoint?.();
    const under = point && screen.getDisplayNearestPoint?.(point);
    const entry = windows.get(under?.id) ?? windowOf(book.mainKey()) ?? windows.values().next().value;
    if (!entry || paused) {
      deps.openFallback({ home: '1', settings: '1' });
      return;
    }
    deps.showDesktop?.();
    send(entry.win, 'home-screens-open');
  }

  const actions = {
    openBoard: () => deps.openBoard(),
    settings: () => openSettings(),
    pause: () => setPaused(true),
    resume: () => setPaused(false),
    off: () => void turnOff(),
    quit: () => deps.quit(),
  };

  function setPaused(value) {
    if (paused === value || status === 'off') return;
    paused = value;
    tray?.show(paused);
    changed();
    for (const entry of windows.values()) pace(entry);
  }

  /** What Home on needs besides the layer: the tray and the system's signals. */
  function arm() {
    tray ??= deps.createTray(actions);
    tray.show(paused);
    if (!signals) {
      signals = deps.createSignals(({ screenOff: off, desktopShown: shown, activity, ...change }) => {
        if (off !== undefined && off !== screenOff) {
          screenOff = off;
          for (const entry of windows.values()) pace(entry);
        }
        if (shown !== undefined) {
          desktopShown = shown;
          for (const entry of windows.values()) cover(entry);
        }
        if (activity !== undefined) onActivity();
        common.set(change);
      });
      signals.start();
    }
  }

  function disarm() {
    tray?.hide();
    tray = null;
    signals?.stop();
    signals = null;
    screenOff = false;
    desktopShown = false;
    common.reset();
  }

  /** At the app's start: Home comes back when it was on; a wallpaper left from a crash goes back when it was not. */
  function start() {
    queue = queue.then(async () => {
      if (!supported() || status !== 'off') return;
      mine = true;
      if (!active()) {
        if (hasSaved()) await detach();
        return;
      }
      // the entry names the program it starts, which may have moved since it was written
      if (settings().startWithComputer) deps.startWithComputer(true);
      arm();
      await attach();
    });
    return queue;
  }

  function turnOn() {
    leaving = false;
    queue = queue.then(async () => {
      if (!supported() || status !== 'off') return;
      if (!deps.claim()) {
        deps.refused();
        changed();
        return;
      }
      mine = true;
      const first = deps.read().homeIntroduced !== true;
      const on = prefs.homeChange(deps.read(), { on: true, startWithComputer: true, ...(first && { newOwner: true }) });
      if (deps.save({ ...on, homeIntroduced: true }) === false) {
        // the file does not say Home is on, so no later step would hold: what is remembered says the same
        deps.save(prefs.homeChange(deps.read(), { on: false, startWithComputer: false }));
        deps.refused('unsaved');
        changed();
        return;
      }
      deps.startWithComputer(true);
      done = first;
      paused = false;
      failures = [];
      arm();
      await attach();
      await refreshOtherWallpaper();
    });
    return queue;
  }

  function turnOff() {
    leaving = true;
    queue = queue.then(async () => {
      if (!active()) return;
      deps.save(prefs.homeChange(deps.read(), { on: false, startWithComputer: false }));
      deps.startWithComputer(false);
      // the board window may be hidden, and without the tray nothing else brings it back; before the other windows go,
      // so the app is never without one
      deps.openBoard();
      tearDown();
      status = 'off';
      paused = false;
      done = false;
      disarm();
      changed();
      // a window of its own has the calls again
      screensChanged();
      await detach();
      changed();
      await refreshOtherWallpaper();
    });
    return queue;
  }

  /** What the Settings page changes: the switch itself, "Start with the computer", the other screens. */
  async function set(change) {
    if (!supported()) return view();
    if (change?.on === true) await turnOn();
    else if (change?.on === false) await turnOff();
    else {
      const next = prefs.homeChange(deps.read(), change ?? {});
      deps.save(next);
      if (typeof change?.startWithComputer === 'boolean') deps.startWithComputer(next.home.startWithComputer);
      changed();
    }
    return view();
  }

  /** The person read a line: "Home is on your desktop" or "Home couldn't stay behind the desktop". */
  function acknowledge() {
    if (done) done = false;
    else windowSaid = true;
    changed();
  }

  async function refreshOtherWallpaper() {
    if (!supported()) return false;
    let found = false;
    try {
      found = await layer.otherWallpaper();
    } catch {
      // Plasma does not say: nothing to warn about
    }
    if (found !== other) {
      other = found;
      changed();
    }
    return other;
  }

  /** At quit, without waiting: the wallpaper goes back before the process ends. Home stays on for the next start. */
  function shutdown() {
    if (!supported() || !mine) return;
    tearDown();
    status = 'off';
    disarm();
    if (!hasSaved()) return;
    try {
      layer.detachSync();
    } catch (error) {
      console.error('[home] the wallpaper was not put back:', error.message);
    }
  }

  return {
    supported,
    active,
    view,
    state: (sender) => [...windows.values()].find(({ win }) => sender === win.webContents)?.state.get() ?? common.get(),
    start,
    set,
    turnOn,
    turnOff,
    pause: actions.pause,
    resume: actions.resume,
    acknowledge,
    refreshOtherWallpaper,
    shutdown,
    /** Has the layer bring the app's window up, which the app alone may not after a click the layer heard. */
    raise: () => bridge?.raise(process.pid),
    screens: {
      view: pageView,
      /** The settings the page of `sender` reads; `null` when it keeps them in the browser's own store. */
      settings(sender) {
        if (!supported() || book.entries().length === 0) return null;
        const key = screenKeyOf(sender) ?? book.ownerKey();
        return key && { settings: book.settings(key), adopt: book.toAdopt() };
      },
      adopt: (before) => written(() => book.adopt(before)),
      write: (sender, after) => written(() => book.write(screenKeyOf(sender) ?? book.ownerKey(), after)),
      act: (action) => written(() => book.act(action)),
      /** `of` names the asked screen when it is not the page's own (Settings on another one). */
      answer(sender, yes, of) {
        const key = of ?? screenKeyOf(sender);
        const asked = book.connected().find((c) => c.key === key)?.ask;
        if (!asked) return false;
        return written(() => {
          if (yes) restored = asked;
          return book.answer(key, yes);
        });
      },
      helloShown(sender) {
        const key = screenKeyOf(sender);
        if (key) book.helloShown(key);
      },
      ask,
      hidesWords,
      showNumbers: () => deps.numbers?.().show(book.connected()),
    },
    openSettings,
    /** The web contents of the windows behind the icons, which may ask for what Home asks for. */
    owns: (sender) => [...windows.values()].some(({ win }) => !win.isDestroyed() && sender === win.webContents),
    windows: () => [...windows.values()].map((entry) => entry.win),
    tell(channel, payload) {
      for (const { win } of windows.values()) send(win, channel, payload);
    },
  };
}

module.exports = {
  createDesktopHome,
  matchDisplay,
  recordFailure,
  FRAME_RATE,
  ASK_TIMEOUT_MS,
  ACTIVITY_MS,
  RETRY_MS,
  RELEASE_MS,
  TRIES,
  FAILURE_WINDOW_MS,
};
