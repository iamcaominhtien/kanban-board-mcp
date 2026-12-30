// Which screen is which, and what each one shows: the list `home.screens` of the preferences. Pure: it takes the
// displays as Electron gives them and the stored list, and returns new lists. Where it is not certain which screen a
// display is, it takes the choice that shows less: a wrong match would put private ticket titles on the wrong screen.

/** The layouts of Home, as `ui/src/home/settings.ts` names them. */
const LAYOUTS = new Set(['board-shelf', 'board', 'shelf', 'turn', 'side', 'picture']);
const MOVEMENTS = new Set(['full', 'calm', 'still']);
const LOCKS = new Set(['board', 'numbers', 'picture']);
const PERIODS = new Set([1, 7, 14, 30, 'all']);
/** The screen ratios a layout stores its places for (`ratioKey` of the UI). */
const RATIOS = ['16:10', '16:9', '21:9', '9:16'];
/** The project choice that pins none: the board's columns are the server's pick, and the runs are all runs. */
const ALL_RUNS = 'all';

/** What a screen's setup is made of; the rest of an entry says which screen it is. */
const SETUP = ['show', 'layout', 'project', 'last', 'days', 'background', 'movement', 'lock', 'own'];
/** A change of one of these sets a new screen up. */
const SETS_UP = ['show', 'same_as', 'layout', 'project'];

/** A name that is a connector or says nothing: it is no name, since another screen on that port would have it too. */
const PLAIN_LABEL = /^(?:unknown|generic)\b/i;
const CONNECTOR_NAMES = /^(?:e?DP|DisplayPort|HDMI(?:-A)?|DVI(?:-[IDA])?|VGA|LVDS|DSI|Virtual|XWAYLAND|DUMMY|None|default)/i;
/** What stands behind the name of a connector: numbers, one digit at a time so that no text takes long to match. */
const PORTS = /^(?:[- _]?\d)*$/;
/** The connectors of a laptop's own screen, which some Linux systems do not flag as built in. */
const BUILT_IN = /^(?:eDP|LVDS|DSI)(?![a-z])/i;

const DEFAULT_SETUP = Object.freeze({
  show: 'home',
  layout: 'board-shelf',
  project: null,
  last: null,
  days: 7,
  background: 'starry',
  movement: 'full',
  lock: 'board',
  own: {},
});

/** What Home shows of a display: its name (empty when it has none), whether it is built in, its size and place. */
function isConnector(label) {
  const name = CONNECTOR_NAMES.exec(label);
  return name !== null && PORTS.test(label.slice(name[0].length));
}

function describe(display) {
  const label = String(display.label ?? '').trim();
  const internal = display.internal === true || BUILT_IN.test(label);
  const named = label !== '' && !PLAIN_LABEL.test(label) && !isConnector(label);
  const { x, y, width, height } = display.bounds;
  return {
    label: named ? label : '',
    internal,
    w: display.size?.width ?? width,
    h: display.size?.height ?? height,
    x,
    y,
  };
}

const sameBounds = (a, b) => a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;

/** The displays without the mirrored copies: of equal bounds the main one stands for all. */
function unmirrored(displays, primaryId) {
  const main = displays.filter((d) => d.id === primaryId);
  const rest = displays.filter((d) => d.id !== primaryId);
  const shown = [];
  for (const display of [...main, ...rest]) {
    if (!shown.some((other) => sameBounds(other.bounds, display.bounds))) shown.push(display);
  }
  return shown;
}

/**
 * The keys of the screens that are there but show a copy of another's picture: they are drawn with that one, and are
 * not said to be unplugged.
 *
 * @param {string[]} here - the keys that cannot be copies
 */
function mirroredKeys(displays, primaryId, entries, here) {
  const shown = unmirrored(displays, primaryId);
  const left = entries.filter((e) => !here.includes(e.key));
  const keys = [];
  for (const desc of displays.filter((d) => !shown.includes(d)).map(describe)) {
    const sized = (e) => Number(e.match.w === desc.w && e.match.h === desc.h);
    const alikeFirst = (a, b) => sized(b) - sized(a) || b.used - a.used;
    const entry = left.filter((e) => groupOf(e.match) === groupOf(desc)).sort(alikeFirst)[0];
    if (entry) keys.push(...left.splice(left.indexOf(entry), 1).map((e) => e.key));
  }
  return keys;
}

const byPlace = (a, b) => a.desc.x - b.desc.x || a.desc.y - b.desc.y;
const samePlace = (entry, desc) => entry.match.x === desc.x && entry.match.y === desc.y;
const keyNumber = (key) => Number(key.slice(1));
const nextKey = (entries) => `s${entries.reduce((most, e) => Math.max(most, keyNumber(e.key)), 0) + 1}`;
const nameOf = (key, desc) => {
  if (desc.internal) return 'Built-in';
  return desc.label || `Screen ${keyNumber(key)}`;
};
const isUnnamed = (entry) => !entry.match.internal && entry.match.label === '';

/** The setup a screen shows: its own, or, when it follows another, that one's with its own `show`. */
function effective(entry, entries) {
  const followed = entry.same_as && entries.find((e) => e.key === entry.same_as && !e.same_as);
  if (!followed) return { ...entry };
  const shared = Object.fromEntries(SETUP.filter((name) => name !== 'show').map((name) => [name, followed[name]]));
  return { ...entry, ...shared };
}

/** Whether a screen may hold a question: it was set up and shows more than a picture. */
function showsTickets(entry, entries) {
  if (!entry.set_up) return false;
  const setup = effective(entry, entries);
  return setup.show === 'home' && setup.layout !== 'picture';
}

/** How much a setup shows: nothing of Home, a picture, or tickets. */
function reveals(entry, entries) {
  if (entry.show === 'nothing') return 0;
  return showsTickets(entry, entries) ? 2 : 1;
}

/** A screen never seen before: the painting only, until the owner sets it up. `base` is the main screen's setup. */
function newEntry(entries, desc, base, now) {
  const key = nextKey(entries);
  return {
    key,
    name: nameOf(key, desc),
    match: { ...desc, n: 0 },
    ...DEFAULT_SETUP,
    project: base?.project ?? null,
    last: base?.last ?? null,
    days: base?.days ?? DEFAULT_SETUP.days,
    background: base?.background ?? DEFAULT_SETUP.background,
    movement: base?.movement ?? DEFAULT_SETUP.movement,
    layout: 'picture',
    lock: 'picture',
    own: {},
    same_as: null,
    set_up: false,
    hello_shown: false,
    used: now,
  };
}

/**
 * The screens of the first start: the main one has the setup Home had. The others, when the owner had Home before, keep
 * what "Other displays" said (`all`: the same as the main one; else the picture); for a new owner they are new screens.
 */
function firstEntries(shown, primaryId, before, now) {
  const main = shown.find((d) => d.id === primaryId) ?? shown[0];
  const entries = [];
  const first = { ...newEntry(entries, describe(main), null, now), ...DEFAULT_SETUP, own: {}, set_up: true };
  entries.push(first);
  const bound = new Map([[main.id, first.key]]);
  const others = shown.filter((d) => d !== main).map((display) => ({ display, desc: describe(display) }));
  for (const { display, desc } of others.sort(byPlace)) {
    const entry = newEntry(entries, desc, first, now);
    if (before?.had) {
      entry.set_up = true;
      if (before.displays === 'all') entry.same_as = first.key;
      // it showed the painting and nothing else: the layout Picture without its counters
      else entry.own = { picture: paintingOnly() };
    }
    entries.push(entry);
    bound.set(display.id, entry.key);
  }
  return { entries: numbered(entries), bound };
}

/** Numbers these entries of one group, left to right. */
function place(group) {
  group
    .toSorted((a, b) => a.match.x - b.match.x || a.match.y - b.match.y)
    .forEach((entry, n) => {
      entry.match.n = n;
    });
}

/** Sets each entry's place among those of its name, left to right. */
function numbered(entries) {
  const groups = Map.groupBy(entries, (e) => groupOf(e.match));
  for (const group of groups.values()) place(group);
  return entries;
}

/** Screens of one group are told apart by their place only. */
const groupOf = (match) => (match.internal ? 'built-in' : `name ${match.label}`);

/** Takes from `cands` the first by `order` and returns it. */
function take(cands, order) {
  if (cands.length === 0) return null;
  const best = [...cands].sort(order)[0];
  cands.splice(cands.indexOf(best), 1);
  return best;
}

const byNumber = (a, b) => a.match.n - b.match.n || keyNumber(a.key) - keyNumber(b.key);

/**
 * The entries for the connected screens of one name (`conns`, left to right). With as many as are known they go by
 * place. With fewer than are known, each gets the one that shows least, since it cannot be known which was
 * unplugged. With one more than are known, a screen that does not stand where a known one stood is a new one.
 */
function matchGroup(conns, known, entries, add) {
  if (known.length > conns.length) return leastRevealing(conns, known, entries);
  const setUp = known.filter((e) => e.set_up);
  const found = new Map();
  const left = [...known];
  const setUpFirst = (a, b) => Number(b.set_up) - Number(a.set_up) || byNumber(a, b);
  for (const conn of conns) {
    const there = take(
      left.filter((e) => samePlace(e, conn.desc)),
      setUpFirst,
    );
    if (!there) continue;
    left.splice(left.indexOf(there), 1);
    found.set(conn, there);
  }
  for (const conn of conns.filter((c) => !found.has(c))) {
    found.set(conn, byPlaceAmong(left, known.length, setUp.length, conns.length) ?? add(conn.desc));
  }
  return found;
}

function leastRevealing(conns, known, entries) {
  const found = new Map();
  const left = [...known];
  for (const conn of conns) {
    const least = (a, b) =>
      reveals(a, entries) - reveals(b, entries) ||
      Number(samePlace(b, conn.desc)) - Number(samePlace(a, conn.desc)) ||
      byNumber(a, b);
    found.set(conn, take(left, least));
  }
  return found;
}

/**
 * The next known entry for a screen that stands in a new place: the next from the left when there are as many screens
 * as before, else only one that was never set up.
 */
function byPlaceAmong(left, known, setUp, connected) {
  if (known === connected) return take(left, byNumber);
  const among = setUp === connected ? left.filter((e) => e.set_up) : left.filter((e) => !e.set_up);
  const next = take(among, byNumber);
  if (next) left.splice(left.indexOf(next), 1);
  return next;
}

/**
 * A screen without a name beside others: it gets a place that was never set up, and `ask` names the set-up screen
 * without a name that it may be, the one of the same size first, then the last used.
 */
function matchUnnamed(conn, entries, taken, add) {
  const free = entries.filter((e) => isUnnamed(e) && !taken.has(e.key));
  const sized = (e) => Number(e.match.w === conn.desc.w && e.match.h === conn.desc.h);
  const order = (a, b) => sized(b) - sized(a) || b.used - a.used;
  const spare = free.filter((e) => !e.set_up).sort(order)[0] ?? add(conn.desc);
  const ask = free.filter((e) => e.set_up).sort(order)[0];
  return { entry: spare, ask: ask?.key ?? null };
}

/** The entry that is the only screen of the last time, when this one is the only screen and has its size. */
function onlyOne(conns, entries, alone) {
  if (conns.length !== 1 || !alone) return null;
  const [{ desc }] = conns;
  if (desc.label || desc.internal || alone.w !== desc.w || alone.h !== desc.h) return null;
  // only one that was set up: a new entry must not take the question of which screen this is with it
  return entries.find((e) => e.key === alone.key && e.set_up && isUnnamed(e)) ?? null;
}

/**
 * Which entry each connected display is.
 *
 * @param {object} input
 * @param {object[]} input.displays - Electron's
 * @param {number} input.primaryId
 * @param {object[]} input.stored - `home.screens`
 * @param {{key: string, w: number, h: number}|null} input.alone - the only screen of the last time, if there was one
 * @param {Map<number, {key: string, ask: string|null}>} input.session - what was said of a screen without a name since
 *   it was plugged in
 * @param {{had: boolean, displays: 'main'|'all'}} input.before - what was chosen before there was a list
 * @returns {{entries: object[], connected: {display: object, key: string, ask: string|null}[], alone: object|null}}
 */
function identify({ displays, primaryId, stored, alone, session, before, now }) {
  const shown = unmirrored(displays, primaryId);
  if (shown.length === 0) return { entries: stored, connected: [], alone };
  const first = stored.length === 0 ? firstEntries(shown, primaryId, before, now) : null;
  const entries = first ? first.entries : structuredClone(stored);
  const main = () => entries.find((e) => e.key === 's1') ?? entries[0];
  const add = (desc) => {
    const entry = newEntry(entries, desc, main(), now);
    entries.push(entry);
    return entry;
  };
  const conns = shown.map((display) => ({ display, desc: describe(display) }));
  const found = new Map();
  const taken = new Set();
  const give = (conn, entry, ask = null) => {
    found.set(conn.display.id, { display: conn.display, key: entry.key, ask });
    taken.add(entry.key);
  };
  if (first) {
    for (const conn of conns) give(conn, entries.find((e) => e.key === first.bound.get(conn.display.id)));
  } else {
    matchNamed(conns, entries, add, give);
    matchRest(conns, entries, { alone, session }, taken, add, give);
  }
  for (const conn of conns) {
    const { key } = found.get(conn.display.id);
    seen(
      entries.find((e) => e.key === key),
      conn.desc,
      now,
    );
  }
  renumber(entries, conns, found);
  // while a screen without a name stays plugged in, it stays the same one, also when its size changes
  for (const { display, desc } of conns) {
    const { key, ask } = found.get(display.id);
    if (!desc.label && !desc.internal) session.set(display.id, { key, ask });
  }
  const only = conns.length === 1 ? found.get(conns[0].display.id) : null;
  return {
    entries,
    connected: conns.map((conn) => found.get(conn.display.id)),
    alone: only ? { key: only.key, w: conns[0].desc.w, h: conns[0].desc.h } : null,
  };
}

/** The screens that are known by their name, or as the built-in one. */
function matchNamed(conns, entries, add, give) {
  const named = conns.filter((c) => c.desc.internal || c.desc.label).sort(byPlace);
  for (const [group, members] of Map.groupBy(named, (c) => groupOf(c.desc))) {
    const known = entries.filter((e) => groupOf(e.match) === group && (e.match.internal || e.match.label));
    for (const [conn, entry] of matchGroup(members, known, entries, add)) give(conn, entry);
  }
}

/** The screens without a name. */
function matchRest(conns, entries, { alone, session }, taken, add, give) {
  const rest = conns.filter((c) => !c.desc.internal && !c.desc.label).sort(byPlace);
  const only = onlyOne(conns, entries, alone);
  if (only) {
    give(conns[0], only);
    return;
  }
  const open = [];
  for (const conn of rest) {
    const said = session.get(conn.display.id);
    const entry = said && entries.find((e) => e.key === said.key && !taken.has(e.key));
    if (entry) give(conn, entry, said.ask && !taken.has(said.ask) ? said.ask : null);
    else open.push(conn);
  }
  const asked = new Set([...session.values()].map((said) => said.ask));
  for (const conn of open) {
    const { entry, ask } = matchUnnamed(conn, entries, new Set([...taken, ...asked]), add);
    session.set(conn.display.id, { key: entry.key, ask });
    if (ask) asked.add(ask);
    give(conn, entry, ask);
  }
}

/** Keeps where and how large the screen was. */
function seen(entry, desc, now) {
  entry.match = { ...entry.match, label: desc.label, internal: desc.internal, w: desc.w, h: desc.h };
  entry.used = now;
}

/**
 * Keeps the places, left to right. Not while fewer screens of one name are there than were set up: the places of the
 * two are what tells them apart when both are back.
 */
function renumber(entries, conns, found) {
  const places = new Map(conns.map((c) => [found.get(c.display.id).key, c.desc]));
  for (const group of Map.groupBy(entries, (e) => groupOf(e.match)).values()) {
    const here = group.filter((e) => places.has(e.key));
    if (here.length < group.length) continue;
    for (const entry of here) Object.assign(entry.match, { x: places.get(entry.key).x, y: places.get(entry.key).y });
    place(here);
  }
}

/**
 * Where an AI steps forward: the screen under the pointer if it shows tickets, else the main one, else any other that
 * does; `null` when none does.
 *
 * @param {{display: object, key: string}[]} connected
 */
function screenForCalls({ connected, entries, primaryId, pointer }) {
  const eligible = connected
    .filter(({ key }) => {
      const entry = entries.find((e) => e.key === key);
      return entry && showsTickets(entry, entries);
    })
    .sort((a, b) => a.display.bounds.x - b.display.bounds.x || a.display.bounds.y - b.display.bounds.y);
  const holds = ({ x, y, width, height }) =>
    Boolean(pointer) && pointer.x >= x && pointer.x < x + width && pointer.y >= y && pointer.y < y + height;
  const chosen =
    eligible.find((c) => holds(c.display.bounds)) ?? eligible.find((c) => c.display.id === primaryId) ?? eligible[0];
  return chosen?.key ?? null;
}

const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
const isProject = (value) => value === null || (typeof value === 'string' && value !== '' && value.length <= 200);

/** What may be written into a setup. */
const ALLOWED = {
  show: (v) => v === 'home' || v === 'nothing',
  same_as: (v) => v === null || (typeof v === 'string' && /^s\d+$/.test(v)),
  layout: (v) => LAYOUTS.has(v),
  project: isProject,
  last: isProject,
  days: (v) => PERIODS.has(v),
  background: (v) => typeof v === 'string' && v.length <= 40,
  movement: (v) => MOVEMENTS.has(v),
  lock: (v) => LOCKS.has(v),
  own: isObject,
  set_up: (v) => v === true,
  hello_shown: (v) => v === true,
};

/** The entries of `change` that may be stored. */
const clean = (change) =>
  Object.fromEntries(Object.entries(change ?? {}).filter(([name, value]) => ALLOWED[name]?.(value)));

/** No chains: who follows a screen that follows another follows that one, and nobody follows itself. */
function unchained(entries) {
  for (const entry of entries) {
    const followed = entries.find((e) => e.key === entry.same_as);
    if (entry.same_as && !followed) entry.same_as = null;
    else if (followed?.same_as) entry.same_as = followed.same_as === entry.key ? null : followed.same_as;
  }
  return entries;
}

/** A follower's write goes to the setup it shares; `show` and `same_as` are its own. */
const targetOf = (entry, name) => (name === 'show' || name === 'same_as' || !entry.same_as ? entry.key : entry.same_as);

/**
 * The entries with `change` written for the screen `key`. A screen that follows another writes to the shared setup,
 * and keeps what was its own.
 */
function update(entries, key, change) {
  const next = structuredClone(entries);
  const entry = next.find((e) => e.key === key);
  if (!entry) return entries;
  const allowed = clean(change);
  for (const [name, value] of Object.entries(allowed)) {
    const to = next.find((e) => e.key === targetOf(entry, name)) ?? entry;
    to[name] = value;
  }
  if (SETS_UP.some((name) => name in allowed)) entry.set_up = true;
  // a screen that now follows takes those who followed it along
  return unchained(next);
}

/** All of `from`'s setup for `key`, but not which screen it is. */
function copy(entries, key, from) {
  const source = entries.find((e) => e.key === from);
  if (!source || from === key || !entries.some((e) => e.key === key)) return entries;
  const follows = source.same_as && source.same_as !== key ? source.same_as : null;
  const setup = structuredClone(follows ? source : effective(source, entries));
  const taken = Object.fromEntries(SETUP.map((name) => [name, setup[name]]));
  return unchained(entries.map((e) => (e.key === key ? { ...e, ...taken, same_as: follows, set_up: true } : e)));
}

/** The setups of two screens change places; whoever followed one follows its setup. */
function swap(entries, a, b) {
  const one = entries.find((e) => e.key === a);
  const other = entries.find((e) => e.key === b);
  if (!one || !other) return entries;
  const mapped = (key) => {
    if (key === a) return b;
    return key === b ? a : key;
  };
  const setupOf = (entry) =>
    Object.fromEntries([...SETUP, 'set_up', 'same_as'].map((name) => [name, structuredClone(entry[name])]));
  return unchained(
    entries.map((entry) => {
      let next = entry;
      if (entry.key === a) next = { ...entry, ...setupOf(other) };
      if (entry.key === b) next = { ...entry, ...setupOf(one) };
      return { ...next, same_as: next.same_as && mapped(next.same_as) };
    }),
  );
}

/** The painting and nothing else: the layout Picture without its counters. */
const paintingOnly = () => Object.fromEntries(RATIOS.map((ratio) => [ratio, []]));

/** What a screen that followed shows once that screen is gone: its own setup, and no counts where it had none. */
function alone(entry) {
  const bare = entry.layout === 'picture' && !entry.own.picture;
  return { ...entry, same_as: null, own: bare ? { ...entry.own, picture: paintingOnly() } : entry.own };
}

/** Without that screen; who followed it shows its own setup again. */
function forget(entries, key) {
  return entries.filter((e) => e.key !== key).map((e) => (e.same_as === key ? alone(e) : e));
}

/** A stored list, with every entry this version cannot read left out and every odd value replaced. */
function readScreens(list) {
  if (!Array.isArray(list)) return [];
  const known = list.filter((e) => isObject(e) && /^s\d+$/.test(e.key) && isObject(e.match));
  return known.map((e) => ({
    ...DEFAULT_SETUP,
    // a layout this version does not know shows less, not the board
    layout: 'picture',
    ...clean(e),
    key: e.key,
    name: typeof e.name === 'string' ? e.name : e.key,
    match: {
      label: String(e.match.label ?? ''),
      internal: e.match.internal === true,
      w: Number(e.match.w) || 0,
      h: Number(e.match.h) || 0,
      x: Number(e.match.x) || 0,
      y: Number(e.match.y) || 0,
      n: Number(e.match.n) || 0,
    },
    same_as: ALLOWED.same_as(e.same_as) ? e.same_as : null,
    set_up: e.set_up === true,
    hello_shown: e.hello_shown === true,
    used: Number(e.used) || 0,
  }));
}

module.exports = {
  ALL_RUNS,
  DEFAULT_SETUP,
  describe,
  unmirrored,
  mirroredKeys,
  identify,
  effective,
  showsTickets,
  screenForCalls,
  update,
  copy,
  swap,
  forget,
  readScreens,
};
