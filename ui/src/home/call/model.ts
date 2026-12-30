/**
 * What happens to each question of a call, without React or a clock of its own (`design/detail/call.md`, "What a click
 * does to each question"; `design/detail/flow.js` is the same table as code). A question is in one place only: in
 * front, in the row, being sent (a line with Undo), put off, or over. Every function takes the time and returns a new
 * state.
 *
 * A question is named by its id, a ticket that is ready to read by `news:<ticket>:<since>`.
 */

/** How long Home stays dimmed, once for a scene. */
export const DIM_MS = 8000;
/** The next one comes this long after an answer. */
export const NEXT_MS = 1200;
/** The server holds an answer this long (`UNDO_SECONDS`). */
export const UNDO_MS = 10_000;
/** A card that is over without your answer says why this long. */
export const ENDED_MS = 3000;
/** The "Ready to read" tag on a card. */
export const TAG_MS = 6000;
/** One wave of the reminder. */
export const WAVE_MS = 1040;
/** "Nothing waits for you" stands this long. */
export const ALL_DONE_MS = 2000;
/** A card takes no click while it moves in, and this long after. */
export const LOCK_MS = 400;
/** A character that runs in; the card pops after half of it. */
export const RUN_MS = 700;
const POP_MS = 320;
const POP_AFTER_MS = 350;

/** How the one in front came: it ran in, it stood there already, or it only popped up. */
export type How = 'run' | 'stand' | 'pop';

/** Whether this call is news, something to read, and not a question. */
export const isNews = (id: string): boolean => id.startsWith('news:');

/** One answer on its way out, with its Undo. */
export interface Line {
  id: string;
  /** "PM, Frontend: Leave it for 5.13" in its two parts. */
  who: string;
  /** The same with the whole name of the team. */
  full?: string;
  words: string;
  endsAt: number;
  /** It was sent by "Send all": nobody steps forward while one of these runs. */
  fromAll: boolean;
  /** Undo did not reach the board. */
  failed?: boolean;
  /** A reading of the board has not asked it: asked again, it was taken back elsewhere. */
  taken?: boolean;
}

/** What is remembered of a question put off, also over a reload. */
export interface Later {
  /** When the server's reminder falls due, in milliseconds since 1970. */
  due: number;
  /** It has waved: after that it only waits. */
  waved: boolean;
}

export interface Model {
  front: string | null;
  how: How;
  /** Those who wait, in the server's order, news last. */
  row: string[];
  later: Record<string, Later>;
  /** The newest first. */
  lines: Line[];
  /** Over or answered: it never comes again, unless Undo brings it back. */
  done: string[];
  /** Arrived while Home had to be quiet: it stands there without a run or a sound. */
  silent: string[];
  /** A scene is going on: nobody who comes now dims Home or makes a sound. */
  calling: boolean;
  dimUntil: number;
  /** The one that cheers, and until when nobody else comes. */
  cheer: { id: string; until: number } | null;
  lockUntil: number;
  /** The one in front is over without your answer. `words` is empty while the reason is read. */
  ended: { id: string; words: string; until: number; failed: boolean; taken?: boolean } | null;
  /** How often a sound was due. */
  chime: number;
  /** The reminder wave of the cards that fell due together. */
  wave: { ids: string[]; until: number } | null;
  /** "Nothing waits for you" until then. */
  allDoneUntil: number;
  /** The reminder times of the board already taken in, so one set elsewhere is told from one known. */
  reminders: Record<string, number>;
}

export interface Given {
  /** Full screen, screen sharing, Focus, a locked or covered screen, or a hidden page. */
  quiet: boolean;
  /** Typing in a field, or dragging a widget: a call that would come now waits. */
  busy: boolean;
  /** Quiet ended a moment ago: what arrives now came while nobody could see it. */
  catching?: boolean;
  /** Every question and news there is, in the server's order. `dueAt` is set for one that is put off. */
  open: { id: string; dueAt: number | null }[];
  /** Questions answered elsewhere by you: they leave without a word. */
  mine: ReadonlySet<string>;
}

export const EMPTY: Model = {
  front: null,
  how: 'run',
  row: [],
  later: {},
  lines: [],
  done: [],
  silent: [],
  calling: false,
  dimUntil: 0,
  cheer: null,
  lockUntil: 0,
  ended: null,
  chime: 0,
  wave: null,
  allDoneUntil: 0,
  reminders: {},
};

const MOVE_MS: Record<How, number> = { run: Math.max(RUN_MS, POP_AFTER_MS + POP_MS), pop: POP_MS, stand: 0 };
const lockFor = (how: How): number => MOVE_MS[how] + LOCK_MS;

/** In the server's order, news after every question. */
function sorted(ids: string[], order: string[]): string[] {
  const rank = (id: string) => (isNews(id) ? order.length : 0) + order.indexOf(id);
  return [...ids].sort((a, b) => rank(a) - rank(b));
}

/** Puts a question in front; its card takes no click while it moves and for a moment after. */
function comeIn(m: Model, id: string, how: How, now: number): Model {
  return {
    ...m,
    front: id,
    how,
    row: m.row.filter((x) => x !== id),
    lockUntil: now + lockFor(how),
    ended: null,
    calling: true,
    allDoneUntil: 0,
  };
}

/** Whether somebody is being sent by "Send all": then nobody steps forward. */
export const held = (m: Model): boolean => m.lines.some((line) => line.fromAll);

/** The first of the row comes forward when nobody is in front and nothing forbids it. */
function stepForward(m: Model, given: Given, now: number): Model {
  const blocked = m.front !== null || m.cheer !== null || held(m) || given.quiet || given.busy;
  if (blocked || m.row.length === 0) return m;
  const id = m.row[0];
  if (m.calling) return comeIn(m, id, 'run', now);
  if (m.silent.includes(id)) return comeIn(m, id, 'stand', now);
  const next = comeIn(m, id, 'run', now);
  // only news is left: it comes forward without a scene
  return isNews(id) ? next : { ...next, dimUntil: now + DIM_MS, chime: m.chime + 1 };
}

/** Where every question of the newest answer of the board belongs. */
function placeArrivals(m: Model, given: Given): Model {
  const there = new Set([m.front, m.cheer?.id, ...m.row, ...m.lines.map((l) => l.id), ...m.done]);
  const order = given.open.map((q) => q.id);
  const later = { ...m.later };
  const row = [...m.row];
  const silent = [...m.silent];
  const done = [...m.done];
  // questions first: news that comes with one waits behind it
  const questionsFirst = [...given.open].sort((a, b) => Number(isNews(a.id)) - Number(isNews(b.id)));
  for (const { id, dueAt } of questionsFirst) {
    if (there.has(id) || later[id]) continue;
    if (dueAt !== null) {
      later[id] = { due: dueAt, waved: false };
      continue;
    }
    // news that finds nobody waiting stays a tag on its card
    if (isNews(id) && !m.calling && row.length === 0) {
      done.push(id);
      continue;
    }
    row.push(id);
    if (given.quiet || given.catching) silent.push(id);
  }
  return { ...m, later, row: sorted(row, order), silent, done };
}

/**
 * What the board stopped asking and now asks again was taken back elsewhere: its line or its "answered by" card goes,
 * and it is a question again.
 */
function placeReturns(m: Model, given: Given): Model {
  const open = new Set(given.open.map((q) => q.id));
  const back = (over: { id: string; taken?: boolean }) => over.taken === true && open.has(over.id);
  const lines = m.lines.filter((line) => !back(line));
  const returned = m.lines.length - lines.length;
  const marked = lines.map((line) => (line.taken || open.has(line.id) ? line : { ...line, taken: true }));
  let ended = m.ended;
  if (ended && back(ended)) ended = null;
  else if (ended && !ended.taken && !open.has(ended.id)) ended = { ...ended, taken: true };
  // the line was all that kept it out: without it the board's list places it again
  const lineGone = returned > 0 ? new Set(m.lines.filter(back).map((line) => line.id)) : null;
  const done = lineGone ? m.done.filter((id) => !lineGone.has(id)) : m.done;
  return { ...m, lines: marked, ended, done };
}

/** Two reminder times this close are the same one: the clock of the page and that of the board differ a little. */
const SAME_REMINDER_MS = 60_000;

/** Puts off what was put off elsewhere: its reminder is one this call has not taken in yet. */
function placeReminders(m: Model, given: Given, now: number): Model {
  const reminders = { ...m.reminders };
  const off = new Map<string, number>();
  for (const { id, dueAt } of given.open) {
    if (dueAt === null || dueAt <= now) continue;
    const known = reminders[id];
    reminders[id] = dueAt;
    const fresh = known === undefined || Math.abs(known - dueAt) > SAME_REMINDER_MS;
    if (fresh && ((m.front === id && !m.ended) || m.row.includes(id))) off.set(id, dueAt);
  }
  if (off.size === 0) return { ...m, reminders };
  const later = { ...m.later };
  for (const [id, due] of off) later[id] = { due, waved: false };
  const front = m.front !== null && off.has(m.front) ? null : m.front;
  return { ...m, reminders, later, front, row: m.row.filter((id) => !off.has(id)) };
}

/** Takes away what the board no longer asks. */
function placeDepartures(m: Model, given: Given, now: number): Model {
  const open = new Set(given.open.map((q) => q.id));
  const gone = (id: string) => !open.has(id);
  const later = Object.fromEntries(Object.entries(m.later).filter(([id]) => !gone(id)));
  // one that is over is forgotten once the board lists it no more: asked again, it calls again
  const done = m.done.filter((id) => open.has(id) || given.mine.has(id));
  const next: Model = { ...m, later, row: m.row.filter((id) => !gone(id)), done };
  const id = m.front;
  if (id === null || !gone(id) || m.ended?.id === id) return next;
  // yours elsewhere, news that was read, or a screen that must stay quiet: it leaves without a word, and calls again
  // if the board asks it again
  if (given.mine.has(id) || isNews(id) || given.quiet) return { ...next, front: null };
  return { ...next, ended: { id, words: '', until: now + 60_000, failed: false } };
}

/** What time alone does: ends a cheer, a card that is over, a line, a wave and the wait of a question put off. */
function expire(m: Model, given: Given, now: number): Model {
  let next = m;
  if (next.cheer && next.cheer.until <= now) next = { ...next, cheer: null };
  if (next.ended && next.ended.until <= now && next.ended.words) {
    // one the board has not listed since may be asked again before its next reading: it is not held out
    const done = next.ended.taken ? next.done : [...next.done, next.ended.id];
    next = { ...next, front: null, done, ended: null };
  }
  const lines = next.lines.filter((line) => line.endsAt > now);
  if (lines.length !== next.lines.length) {
    const sent = next.lines.filter((line) => line.endsAt <= now).map((line) => line.id);
    next = { ...next, lines, done: [...next.done, ...sent] };
  }
  if (next.wave && next.wave.until <= now) next = { ...next, wave: null };
  return remind(next, given, now);
}

/** 10 minutes after "Later": it waves once from its card, or joins the row while somebody is in front. */
function remind(m: Model, given: Given, now: number): Model {
  const due = Object.entries(m.later).filter(([, later]) => !later.waved && later.due <= now);
  if (due.length === 0 || given.quiet || given.busy) return m;
  const later = { ...m.later };
  if (m.front !== null) {
    for (const [id] of due) delete later[id];
    const back = due.map(([id]) => id);
    return {
      ...m,
      later,
      row: sorted(
        [...m.row, ...back],
        given.open.map((q) => q.id),
      ),
    };
  }
  for (const [id, entry] of due) later[id] = { ...entry, waved: true };
  return { ...m, later, wave: { ids: due.map(([id]) => id), until: now + WAVE_MS } };
}

/** Whether anything of a call still stands. */
const standing = (m: Model): boolean => m.front !== null || m.cheer !== null || m.row.length > 0;

/** The state after time and the board's newest answer. */
export function settle(m: Model, given: Given, now: number): Model {
  let next = placeArrivals(placeReturns(m, given), given);
  next = placeDepartures(placeReminders(next, given, now), given, now);
  next = expire(next, given, now);
  if (given.quiet) {
    // what stands comes back without a run, a dim or a sound
    next = { ...next, dimUntil: 0, how: 'stand', silent: [...new Set([...next.silent, ...next.row])] };
  }
  next = stepForward(next, given, now);
  if (standing(next) || held(next) || !next.calling) return next;
  const nothing = Object.keys(next.later).length === 0;
  return { ...next, calling: false, dimUntil: 0, silent: [], allDoneUntil: nothing ? now + ALL_DONE_MS : 0 };
}

/** When time alone changes the state next; `null` when nothing is due. */
export function nextTime(m: Model, now: number): number | null {
  const times = [
    m.cheer?.until,
    m.ended?.words ? m.ended.until : undefined,
    m.dimUntil,
    m.lockUntil,
    m.wave?.until,
    m.allDoneUntil,
    ...m.lines.map((line) => line.endsAt),
    // each second of a count
    ...m.lines.map((line) => line.endsAt - Math.floor((line.endsAt - now - 1) / 1000) * 1000),
    ...Object.values(m.later)
      .filter((later) => !later.waved)
      .map((later) => later.due),
  ].filter((time): time is number => time !== undefined && time > now);
  return times.length > 0 ? Math.min(...times) : null;
}

const withoutLater = (later: Record<string, Later>, id: string): Record<string, Later> =>
  Object.fromEntries(Object.entries(later).filter(([key]) => key !== id));

/** An answer was taken by the board: a line with Undo, and the one in front cheers. */
export function answered(m: Model, line: Line, now: number): Model {
  const front = m.front === line.id;
  return {
    ...m,
    later: withoutLater(m.later, line.id),
    front: front ? null : m.front,
    row: m.row.filter((id) => id !== line.id),
    lines: [line, ...m.lines.filter((l) => l.id !== line.id)],
    cheer: front && !line.fromAll ? { id: line.id, until: now + NEXT_MS } : m.cheer,
    dimUntil: front ? 0 : m.dimUntil,
    ended: front ? null : m.ended,
  };
}

/** Undo: that question is back, in front when nobody is there, else in the row. The others stay sent. */
export function undone(m: Model, id: string, order: string[], now: number): Model {
  const lines = m.lines.filter((line) => line.id !== id);
  const cheer = m.cheer?.id === id ? null : m.cheer;
  const next = { ...m, lines, cheer, done: m.done.filter((x) => x !== id) };
  // the board's reading may have brought it back before the reply to "Undo" did
  if (next.front === id || next.row.includes(id)) return next;
  if (next.front !== null || (cheer && !held(next))) return { ...next, row: sorted([...next.row, id], order) };
  return comeIn(next, id, 'pop', now);
}

/** A line whose time is over at the board: it goes. */
export const sentForGood = (m: Model, id: string): Model => ({ ...m, lines: m.lines.filter((line) => line.id !== id) });

/** "Later": the one in front is put off, and the next one comes at once. */
export function putOff(m: Model, id: string, due: number): Model {
  if (m.front !== id) return m;
  return { ...m, front: null, ended: null, dimUntil: 0, later: { ...m.later, [id]: { due, waved: false } } };
}

/** "Later" did not reach the board while the next one is being answered: it stands in the row, nothing changes places. */
export function rejoin(m: Model, id: string, order: string[]): Model {
  const later = { ...m.later };
  delete later[id];
  return { ...m, later, reminders: knowing(m, [id]), row: sorted([...m.row, id], order) };
}

/** It cannot be answered here any more: in front, its card says why for 3 s; else it just goes. */
export function closed(m: Model, id: string, words: string, now: number): Model {
  if (m.front === id) return { ...m, dimUntil: 0, ended: { id, words, until: now + ENDED_MS, failed: false } };
  return { ...m, row: m.row.filter((x) => x !== id), later: withoutLater(m.later, id), done: [...m.done, id] };
}

/** The board still asks the one that seemed to be over: its card stays. */
export const reopened = (m: Model, id: string): Model => (m.ended?.id === id ? { ...m, ended: null } : m);

/** When the board said it will remind of one put off here: that time is this "Later", not another one. */
export const reminds = (m: Model, id: string, at: number): Model => ({ ...m, reminders: { ...m.reminders, [id]: at } });

/** What the board was told to remind of is known: its reminder time is not another "Later". */
const knowing = (m: Model, ids: string[]): Record<string, number> => {
  const reminders = { ...m.reminders };
  // the board's own time, once it has said it, stays
  for (const id of ids) if (m.later[id]) reminders[id] ??= m.later[id].due;
  return reminders;
};

/** One of the row, or of those put off, comes forward; the one in front goes to the row. */
export function bring(m: Model, id: string, order: string[], now: number): Model {
  const later = { ...m.later };
  delete later[id];
  const back = m.front !== null && m.front !== id && !m.ended ? [m.front] : [];
  const done = m.ended ? [...m.done, m.ended.id] : m.done;
  const row = sorted([...m.row, ...back], order);
  const reminders = knowing(m, [id]);
  const next = { ...m, later, reminders, done, cheer: null, dimUntil: 0, wave: null, row };
  return comeIn(next, id, 'run', now);
}

/** "Show again": all of those put off wait in the row, and the first comes forward. */
export function showAgain(m: Model, order: string[], now: number): Model {
  const ids = Object.keys(m.later);
  if (ids.length === 0) return m;
  const row = sorted([...m.row, ...ids], order);
  const next = { ...m, later: {}, reminders: knowing(m, ids), wave: null, row };
  if (next.front !== null) return next;
  return comeIn(next, next.row[0], 'run', now);
}

/** News that was opened or put away. */
export function read(m: Model, id: string): Model {
  return {
    ...m,
    front: m.front === id ? null : m.front,
    row: m.row.filter((x) => x !== id),
    done: [...m.done, id],
  };
}

/** Why the one in front is over: its card says it for 3 s. */
export function ended(m: Model, id: string, words: string, now: number): Model {
  if (m.ended?.id !== id) return m;
  return { ...m, dimUntil: 0, ended: { id, words, until: now + ENDED_MS, failed: false } };
}

/** The reason could not be read. */
export function endedUnread(m: Model, id: string, now: number): Model {
  if (m.ended?.id !== id) return m;
  return { ...m, ended: { id, words: '', until: now + 60_000, failed: true } };
}
