// The setups of the screens as the app keeps them, and what each page of Home reads and writes of them. The rules of
// which screen is which are in `home-screens.js`; this holds the list in the preferences and speaks the pages' words.
const screens = require('./home-screens');
const { readHome } = require('./home-prefs');

/** What is one for every screen, in the settings' own names. */
const SHARED = ['backlog', 'suggest', 'askAi'];

/** A project a screen starts with: not "the last one shown" and not "All runs". */
const isProjectId = (value) => typeof value === 'string' && value !== screens.ALL_RUNS;

/** The lock screen's titles and widgets, one for every screen; what it shows is each screen's own. */
function lockOfAll(lock) {
  if (!lock || typeof lock !== 'object') return null;
  const { show, ...one } = lock;
  return Object.keys(one).length > 0 ? one : null;
}

function readShared(stored) {
  const flags = SHARED.filter((name) => typeof stored?.[name] === 'boolean').map((name) => [name, stored[name]]);
  const lock = lockOfAll(stored?.lock);
  return { ...Object.fromEntries(flags), ...(lock && { lock }) };
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** A screen's setup as the settings of a page (`HomeSettings` of `ui/src/home/settings.ts`). */
function settingsOf(setup, shared) {
  const project = isProjectId(setup.project) ? setup.project : null;
  return {
    version: 1,
    start: setup.layout,
    ...(project && { startProject: project }),
    project: setup.project === screens.ALL_RUNS ? null : (setup.last ?? project),
    // a project chosen on Home then takes the place of all runs
    ...(setup.project === screens.ALL_RUNS && { allRuns: true }),
    days: setup.days,
    movement: setup.movement,
    background: setup.background,
    own: setup.own,
    ...shared,
    lock: { ...shared.lock, show: setup.lock },
  };
}

/** The change of a setup that a page's settings ask for, against what the page was given. */
function setupChange(before, after) {
  const change = {};
  if (after.start && after.start !== before.start) change.layout = after.start;
  // "Project at start": a project, or "the last one shown" in place of the one it had
  if (after.startProject !== before.startProject) change.project = after.startProject ?? null;
  if (after.project !== before.project) change.last = after.project;
  if (after.days !== before.days) change.days = after.days;
  if (after.movement !== before.movement) change.movement = after.movement;
  if (after.background && after.background !== before.background) change.background = after.background;
  if (after.lock?.show && after.lock.show !== before.lock.show) change.lock = after.lock.show;
  if (after.own !== undefined && !same(after.own, before.own)) change.own = after.own;
  return change;
}

/**
 * @param {object} deps
 * @param {object} deps.screen - Electron's `screen`
 * @param {() => object} deps.read - the preferences
 * @param {(change: object) => boolean | void} deps.save - `false` when the preferences could not be written
 * @param {() => number} [deps.now]
 */
function createScreenBook({ screen, read, save, now = Date.now }) {
  /** What was said of a screen without a name, until it is unplugged. */
  const session = new Map();
  let connected = [];
  /** The entries as they were before the last copy, while nothing else was changed since. */
  let beforeCopy = null;

  const home = () => read().home ?? {};
  const entries = () => screens.readScreens(home().screens);
  const shared = () => readShared(home().shared);
  const store = (part) => save({ home: { ...home(), ...part } }) !== false;
  const primaryId = () => screen.getPrimaryDisplay()?.id;

  /** Reads which screens are there and which entry each one is; returns them. */
  function sync() {
    const displays = screen.getAllDisplays();
    for (const id of session.keys()) {
      if (!displays.some((d) => d.id === id)) session.delete(id);
    }
    const preferences = read();
    // `newOwner`: Home was first turned on by a version that has this list, so nothing was chosen before it
    const before = {
      had: preferences.homeIntroduced === true && home().newOwner !== true,
      displays: readHome(preferences).displays,
    };
    const found = screens.identify({
      displays,
      primaryId: primaryId(),
      stored: entries(),
      alone: home().alone ?? null,
      session,
      before,
      now: now(),
    });
    connected = found.connected;
    const next = { screens: found.entries, alone: found.alone };
    // the time a screen was last seen is not worth a write of its own
    const bare = (list) => (list ?? []).map(({ used, ...entry }) => entry);
    if (!same(bare(next.screens), bare(home().screens)) || !same(next.alone, home().alone ?? null)) store(next);
    return connected;
  }

  const keyOfDisplay = (id) => connected.find((c) => c.display.id === id)?.key ?? null;
  const entryOf = (key, list = entries()) => list.find((e) => e.key === key);
  const mainKey = () => keyOfDisplay(primaryId()) ?? entries()[0]?.key ?? null;
  /** The setup a screen shows, its own or the one it follows. */
  function effectiveOf(key, list = entries()) {
    const entry = entryOf(key, list);
    return entry ? screens.effective(entry, list) : null;
  }

  /**
   * The screen a window that is no screen's stands for: the main one if it was set up, else the first that was. Such a
   * window never shows the painting, so what it changes must not set a new screen up.
   */
  function ownerKey() {
    const list = entries();
    const main = entryOf(mainKey(), list);
    return (main?.set_up ? main : list.find((e) => e.set_up))?.key ?? null;
  }

  /** A cable was pulled: what was said of a screen without a name is forgotten at once, before the list is read. */
  const unplugged = (id) => session.delete(id);

  /** The settings a page of the screen `key` reads; `null` while there is no list. */
  function settings(key) {
    const setup = effectiveOf(key);
    return setup && settingsOf(setup, shared());
  }

  /** Whether the settings of before this list have still to be taken over. */
  const toAdopt = () => entries().length > 0 && home().adopted !== true;

  /**
   * Takes over what Home remembered before each screen had a setup (`kb.home.v1`): the main screen gets all of it,
   * and every screen that was there keeps the period, the movement and the project that held for all of them.
   */
  function adopt(before) {
    if (!toAdopt()) return true;
    if (!before || typeof before !== 'object') return store({ adopted: true });
    const main = mainKey();
    const change = {
      layout: before.start,
      project: before.startProject ?? null,
      last: before.project,
      days: before.days,
      movement: before.movement,
      // a settings file from before the paintings names none
      ...(before.background && { background: before.background }),
      lock: before.lock?.show ?? 'board',
      own: before.own ?? {},
    };
    let list = screens.update(entries(), main, change);
    const { days, movement, project, last } = change;
    const { background } = change;
    const forAll = { days, movement, project, last, ...(background && { background }) };
    for (const entry of list.filter((e) => e.key !== main && e.set_up && !e.same_as)) {
      list = screens.update(list, entry.key, forAll);
    }
    return store({ screens: list, shared: readShared(before), adopted: true });
  }

  /** Stores what a page of the screen `key` changed in its settings; false when it could not be written. */
  function write(key, after) {
    const before = settings(key);
    if (!before || !after || typeof after !== 'object') return false;
    const part = {};
    const change = setupChange(before, after);
    if (Object.keys(change).length > 0) {
      // the project a page keeps by itself leaves the undo of a copy alone
      if (Object.keys(change).some((name) => name !== 'last')) beforeCopy = null;
      part.screens = screens.update(entries(), key, change);
    }
    const one = { ...shared(), ...readShared(after) };
    if (!same(one, shared())) part.shared = one;
    return Object.keys(part).length === 0 || store(part);
  }

  /** A row of a screen; a project chosen there is shown at once, not only at the next start. */
  function changed(list, key, change) {
    const shown = isProjectId(change?.project) ? { last: change.project } : {};
    return store({ screens: screens.update(list, key, { ...change, ...shown }) });
  }

  /** Takes back the last copy; a screen that was plugged in since keeps its entry. */
  function undo(before) {
    if (!before) return false;
    return store({ screens: entries().map((entry) => before.find((e) => e.key === entry.key) ?? entry) });
  }

  /** One row of one screen, a copy and its undo, a swap or "Forget this screen", from the part Screens of Settings. */
  function act(action) {
    const list = entries();
    const { key, from, change } = action;
    const before = beforeCopy;
    beforeCopy = action.do === 'copy' ? list : null;
    if (action.do === 'change') return changed(list, key, change);
    if (action.do === 'copy') return store({ screens: screens.copy(list, key, from) });
    if (action.do === 'undo') return undo(before);
    if (action.do === 'swap') return store({ screens: screens.swap(list, key, from) });
    if (action.do === 'forget') {
      if (connected.some((c) => c.key === key)) return false;
      return store({ screens: screens.forget(list, key) });
    }
    return false;
  }

  /** "Yes" or "No" to "Is this Screen 2?" on the screen `key`. */
  function answer(key, yes) {
    const conn = connected.find((c) => c.key === key);
    if (!conn?.ask) return false;
    const asked = conn.ask;
    let list = entries();
    if (yes) {
      // the entry that was made for this connection is not needed: the screen is the one asked about
      if (!entryOf(key, list)?.set_up) list = screens.forget(list, key);
      store({ screens: list });
      session.set(conn.display.id, { key: asked, ask: null });
    } else {
      session.set(conn.display.id, { key, ask: null });
    }
    sync();
    return true;
  }

  /** Marks that the line of a new screen was shown, so that it does not come again. */
  function helloShown(key) {
    const entry = entryOf(key);
    if (entry && !entry.hello_shown) store({ screens: screens.update(entries(), key, { hello_shown: true }) });
  }

  /** How high the system's bar at the bottom of a screen is, so that nothing of the page hides behind it. */
  function insetOf(display) {
    const { bounds, workArea } = display ?? {};
    return workArea ? Math.max(0, bounds.y + bounds.height - workArea.y - workArea.height) : 0;
  }

  /** What the part "Screens" of Settings draws, and what a page needs to know of its own screen. */
  function view(key) {
    const list = entries();
    const primary = mainKey();
    const displays = screen.getAllDisplays();
    // nor the screen a question is about: the page needs its name to ask
    const taken = connected.flatMap((c) => [c.key, c.ask]);
    const copies = screens.mirroredKeys(displays, primaryId(), list, taken);
    return {
      key,
      main: key === primary,
      mirrored: displays.length > connected.length,
      screens: list.map((entry) => {
        const conn = connected.find((c) => c.key === entry.key);
        const bounds = conn?.display.bounds;
        return {
          ...screens.effective(entry, list),
          connected: Boolean(conn),
          // shows a mirrored picture of another: known by name and setup, but not drawn, and not said to be unplugged
          copy: copies.includes(entry.key),
          main: entry.key === primary,
          ask: conn?.ask ?? null,
          inset: insetOf(conn?.display),
          rect: bounds ?? {
            x: entry.match.x,
            y: entry.match.y,
            width: entry.match.w,
            height: entry.match.h,
          },
        };
      }),
      shared: shared(),
    };
  }

  return {
    sync,
    connected: () => connected,
    entries,
    keyOfDisplay,
    mainKey,
    ownerKey,
    unplugged,
    effectiveOf,
    settings,
    toAdopt,
    adopt,
    write,
    act,
    answer,
    helloShown,
    view,
  };
}

module.exports = { createScreenBook, settingsOf, setupChange };
