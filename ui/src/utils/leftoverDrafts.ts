/**
 * Text written in this browser that never reached the server, kept in localStorage to be offered after a reload: one
 * place per window, so two windows never write over each other. Used by idea pages and ticket descriptions.
 */

/** Text written here that never reached the server, and the text it was written on. */
export interface PageDraft {
  text: string;
  base: string;
  /** A later text that was sent and not yet answered: the server may hold this one instead of `base`. */
  also?: string;
  /** Where it is stored: one place per window, so two windows never write over each other. */
  slot?: string;
  /** When it was written, to offer the newest first. */
  at?: number;
  /** Without Web Locks: when the window that wrote it last said it is open. */
  beat?: number;
}

/** Tells this load of the app from another window or an earlier visit. */
const windowId = Math.random().toString(36).slice(2, 10);
/** The stored places this module owns. */
const OURS = /^(idea|ticket)-draft:/;

/** This window's slot under `prefix`, the place (with its `:` at the end) a draft belongs to. */
export const ownSlot = (prefix: string) => prefix + windowId;

const WINDOW_LOCK = 'idea-draft-window:';
// held for as long as this window lives: the browser lets it go when the window goes, however it goes
void navigator.locks?.request(WINDOW_LOCK + windowId, () => new Promise(() => {}));

// A plain-http address has no locks: a window says inside its own stored texts that it is still there.
/** Longer than the slowest timer of a hidden tab. */
const BEAT_FOR_MS = 70_000;

/** Marks this window's stored texts as held by an open window (`at`), or as left behind (0). */
function beat(at: number) {
  try {
    for (const key of Object.keys(localStorage)) {
      if (!OURS.test(key) || !key.endsWith(`:${windowId}`)) continue;
      const draft = JSON.parse(localStorage.getItem(key) ?? 'null') as PageDraft | null;
      if (draft) localStorage.setItem(key, JSON.stringify({ ...draft, beat: at }));
    }
  } catch {
    // no store: nothing is offered from it either
  }
}
/** From `pagehide` on: what is still typed or flushed then is left behind, not held by this window. */
let leaving = false;
if (!navigator.locks && typeof window !== 'undefined') {
  setInterval(() => beat(Date.now()), 5_000);
  window.addEventListener('pagehide', () => {
    leaving = true;
    beat(0);
  });
  window.addEventListener('pageshow', () => {
    leaving = false;
    beat(Date.now());
  });
}

/** Whether another window said lately that it still holds this text. */
const held = (d: PageDraft) =>
  !navigator.locks && !d.slot!.endsWith(`:${windowId}`) && Math.abs(Date.now() - (d.beat ?? 0)) < BEAT_FOR_MS;

/**
 * Calls `then` with the ids of the other windows of the app that are open: their unsent text is theirs to send, not
 * left over. Without the Web Locks API (a plain-http address) each window's own word in the store is read, at once.
 */
export function withOpenWindows(then: (open: Set<string>) => void) {
  if (!navigator.locks) return then(new Set());
  const others = (names: string[]) =>
    new Set(names.filter((n) => n.startsWith(WINDOW_LOCK)).map((n) => n.slice(WINDOW_LOCK.length)));
  void navigator.locks.query().then(
    ({ held = [] }) => {
      const open = others(held.map((lock) => lock.name ?? ''));
      open.delete(windowId);
      then(open);
    },
    () => then(new Set()),
  );
}

function readSlot(slot: string): PageDraft | null {
  try {
    const found = JSON.parse(localStorage.getItem(slot) ?? 'null') as PageDraft | null;
    return found && typeof found.text === 'string' && typeof found.base === 'string' ? { ...found, slot } : null;
  } catch {
    return null;
  }
}

/**
 * The newest left-over text of this place that the page does not already hold, from this window or one that
 * is no longer `open`.
 */
export function nextDraft(prefix: string, body: string, open: Set<string>): PageDraft | null {
  let slots: string[] = [];
  try {
    slots = Object.keys(localStorage).filter((k) => k.startsWith(prefix));
  } catch {
    return null;
  }
  const drafts = slots.map(readSlot).filter((d): d is PageDraft => !!d);
  for (const d of drafts) if (d.text === body) dropSlot(d.slot!);
  const left = drafts.filter((d) => d.text !== body && !open.has(d.slot!.slice(prefix.length)) && !held(d));
  left.sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
  return left[0] ?? null;
}

/** Stores this window's unsent text. */
export function keepDraft(prefix: string, { text, base, also }: PageDraft) {
  try {
    const alive = navigator.locks ? {} : { beat: leaving ? 0 : Date.now() };
    localStorage.setItem(ownSlot(prefix), JSON.stringify({ text, base, also, at: Date.now(), ...alive }));
  } catch {
    // a full or blocked store: the text still lives in the open app
  }
}

/**
 * Moves a draft that is offered out of this window's own slot, so what is typed next does not write over it.
 * @returns The draft with its new place; unchanged if it was not in this window's slot.
 */
export function setAside(prefix: string, draft: PageDraft): PageDraft {
  if (draft.slot !== ownSlot(prefix)) return draft;
  const slot = `${prefix}left-${draft.at ?? Date.now()}`;
  try {
    localStorage.setItem(slot, JSON.stringify({ ...draft, slot: undefined }));
    localStorage.removeItem(draft.slot);
  } catch {
    return draft;
  }
  return { ...draft, slot };
}

/** Removes a stored draft, only if it still holds `text` when that is given. */
export function dropSlot(slot: string, text?: string) {
  if (text !== undefined && readSlot(slot)?.text !== text) return;
  try {
    localStorage.removeItem(slot);
  } catch {
    // nothing to do
  }
}

/** Removes this window's draft, only if it still holds `text` when that is given. */
export const dropDraft = (prefix: string, text?: string) => dropSlot(ownSlot(prefix), text);
