/** What Home draws for a call at one moment: plain data, so the page of states can show any of them. */
import { suggestionOf, type Entry } from './entries';
import { held, isNews, type How, type Id, type Model } from './model';

export interface OptionView {
  key: string;
  label: string;
  cost: string;
  paint: 'yes' | 'no';
  /** For the page of states. */
  look?: 'hover' | 'pressed' | 'focus';
}

export interface CardView {
  id: Id;
  who: string;
  sub: string;
  text: string;
  /** A text that scrolls and can be reached with the keyboard. */
  long: boolean;
  options: OptionView[];
  /** A text field in place of the answers. */
  field: boolean;
  /** It hangs from the foot and grows upward. */
  tall: boolean;
  later: boolean;
  note: { text: string; bad?: boolean } | null;
  /** The buttons are off. */
  off: boolean;
  /** It takes no click and keeps its colours. */
  busy: boolean;
  retry: boolean;
}

export interface WaiterView {
  id: Id;
  role: string;
  team: { name: string; color: string | null };
  who: string;
  tag: string;
  news: boolean;
}

export interface LineView {
  id: Id;
  who: string;
  words: string;
  seconds: number;
  failed?: boolean;
}

export interface CallerView {
  id: Id;
  role: string;
  team: { name: string; color: string | null };
  who: string;
  state: 'ask' | 'done';
  how: How;
}

export interface CallView {
  dim: boolean;
  caller: CallerView | null;
  card: CardView | null;
  row: WaiterView[];
  /** How many more wait than the row shows. */
  more: number;
  rowOff: boolean;
  takeAll: number | null;
  lines: LineView[];
  /** "1 waits for later" while somebody is in front. */
  waitLine: string | null;
  calm: { text: string; again: boolean } | null;
  /** "2 sent. Couldn't send the answer about KAN-207." */
  partly: string | null;
}

export const NO_CALL: CallView = {
  dim: false,
  caller: null,
  card: null,
  row: [],
  more: 0,
  rowOff: false,
  takeAll: null,
  lines: [],
  waitLine: null,
  calm: null,
  partly: null,
};

export const NOTES = {
  sending: 'Sending your answer…',
  failed: "Couldn't send your answer. Nothing was sent. Choose again.",
  offline: 'Not connected. Trying again. You can answer when the board is back.',
  noRight: 'Only the owner of this project can answer.',
  reading: 'Reading the question…',
  unread: "Couldn't read the question.",
  notPutOff: "Couldn't reach the board. It was not put off.",
};

/** A text this long scrolls inside its card. */
const LONG = 240;
/** The row holds this many; with more, two and the number of the others. */
const ROW = 3;

export interface Around {
  entries: ReadonlyMap<Id, Entry>;
  now: number;
  quiet: boolean;
  offline: boolean;
  sending: ReadonlySet<Id>;
  noRight: ReadonlySet<Id>;
  /** What a card says after a try that did not work. */
  notes: ReadonlyMap<Id, string>;
  partly: { sent: number; id: Id } | null;
}

/** How many were put off, as one line. */
export const laterWords = (n: number): string => (n === 1 ? '1 waits for later' : `${n} wait for later`);

const costOf = (cost: string, suggested: boolean): string =>
  suggested && !cost.startsWith('Suggested') ? `Suggested. ${cost}`.trim() : cost;

function offReason(m: Model, x: Around, id: Id): { text: string; bad?: boolean; retry?: boolean } | null {
  if (m.ended?.id === id) {
    if (m.ended.failed) return { text: NOTES.unread, bad: true, retry: true };
    return { text: m.ended.words || NOTES.reading };
  }
  if (x.offline) return { text: NOTES.offline };
  if (x.sending.has(id)) return { text: NOTES.sending };
  return x.noRight.has(id) ? { text: NOTES.noRight } : null;
}

/** The card of the question in front, with its note and whether its buttons can be used. */
export function cardOf(m: Model, x: Around, entry: Entry): CardView {
  const off = offReason(m, x, entry.id);
  const failed = x.notes.get(entry.id);
  const news = isNews(entry.id);
  const long = entry.text.length > LONG;
  const field = entry.options.length === 0;
  return {
    id: entry.id,
    who: entry.person.who,
    sub: entry.sub,
    text: entry.text,
    long,
    options: entry.options.map((o) => ({
      key: o.key,
      label: o.label,
      cost: costOf(o.cost, o.suggested),
      paint: o.suggested && !news ? 'yes' : 'no',
    })),
    field: field && !off,
    tall: long || entry.options.length > 3,
    later: !news,
    note: off ?? (failed ? { text: failed, bad: true } : null),
    off: off !== null,
    busy: x.now < m.lockUntil,
    retry: off?.retry === true,
  };
}

const waiterOf = (entry: Entry): WaiterView => ({
  id: entry.id,
  role: entry.person.role,
  team: entry.person.team,
  who: entry.person.who,
  tag: entry.tag,
  news: isNews(entry.id),
});

const found = (x: Around, ids: Id[]): Entry[] =>
  ids.map((id) => x.entries.get(id)).filter((e): e is Entry => e !== undefined);

/** Those whose suggestion "Take all" sends: in front and in the row, never news, never one put off. */
export function takeable(m: Model, x: Around): Entry[] {
  if (x.offline || x.sending.size > 0) return [];
  const front = m.front && !m.ended ? [m.front] : [];
  return found(x, [...front, ...m.row]).filter((e) => suggestionOf(e) !== undefined && !x.noRight.has(e.id));
}

function callerOf(m: Model, x: Around): CallerView | null {
  const id = m.front ?? m.cheer?.id;
  const entry = id ? x.entries.get(id) : undefined;
  if (!entry) return null;
  const state = m.front === null || isNews(entry.id) ? 'done' : 'ask';
  return { id: entry.id, ...entry.person, state, how: m.how };
}

/** The line in the middle when nobody is in front and nobody waits in the row. */
function calmOf(m: Model, now: number): CallView['calm'] {
  if (m.front !== null || m.cheer !== null || m.row.length > 0 || held(m)) return null;
  const later = Object.keys(m.later).length;
  if (later > 0) return { text: laterWords(later), again: true };
  return m.allDoneUntil > now ? { text: 'Nothing waits for you', again: false } : null;
}

const linesOf = (m: Model, now: number): LineView[] =>
  m.lines.map((l) => ({
    id: l.id,
    who: l.who,
    words: l.words,
    seconds: Math.max(1, Math.ceil((l.endsAt - now) / 1000)),
    failed: l.failed,
  }));

function partlyWords(x: Around): string | null {
  if (!x.partly) return null;
  const about = x.entries.get(x.partly.id)?.ticket;
  const which = about ? `the answer about ${about}` : 'one answer';
  return `${x.partly.sent} sent. Couldn't send ${which}.`;
}

/** Everything a call draws at this moment; nothing while the screen must stay quiet. */
export function viewOf(m: Model, x: Around): CallView {
  // nothing of a call shows on a screen that others see, or that nobody looks at
  if (x.quiet) return NO_CALL;
  const front = m.front ? x.entries.get(m.front) : undefined;
  const row = found(x, m.row);
  const shown = row.length > ROW ? row.slice(0, ROW - 1) : row;
  const all = takeable(m, x).length;
  const later = Object.keys(m.later).length;
  const somebody = m.front !== null || m.cheer !== null;
  return {
    dim: front !== undefined && x.now < m.dimUntil,
    caller: callerOf(m, x),
    card: front ? cardOf(m, x, front) : null,
    row: shown.map(waiterOf),
    more: row.length - shown.length,
    rowOff: x.sending.size > 0,
    takeAll: all > 1 && !m.cheer ? all : null,
    lines: linesOf(m, x.now),
    // also while the answers of "Send all" are on their way and nobody is in front yet
    waitLine: (somebody || m.lines.length > 0) && later > 0 && m.lines.length <= ROW ? laterWords(later) : null,
    calm: calmOf(m, x.now),
    partly: partlyWords(x),
  };
}
