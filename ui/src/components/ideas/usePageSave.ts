/**
 * Saving the text of an idea page without losing anybody's words.
 *
 * Every save says which version of the page it was written on. When the page moved on in the meantime the server
 * refuses it, and the person chooses which text stays. Text that has not reached the server is kept in memory while
 * the app is open (so a tab or page switch cannot lose it) and in localStorage, to be offered after a reload.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ideaRuleError, useEditIdeaPage, type PagePatch } from '../../api/ideas';
import type { Idea } from '../../types/idea';
import { currentActor } from '../notifications/notificationUi';

/** How long typing has to pause before the page is saved. */
export const AUTOSAVE_MS = 900;

/** The server's text that a save of ours would have replaced. */
export interface PageClash {
  rev: number;
  body: string;
  /** Who wrote it, when known. */
  by: string | null;
}

/** Text written here that never reached the server, and the text it was written on. */
export interface PageDraft {
  text: string;
  base: string;
  /** Where it is stored: one place per window, so two windows never write over each other. */
  slot?: string;
  /** When it was written, to offer the newest first. */
  at?: number;
  /** Without Web Locks: when the window that wrote it last said it is open. */
  beat?: number;
}

/** `offer`: text left over from before waits for an answer. */
export type PageStatus = 'saved' | 'saving' | 'error' | 'clash' | 'offer';

interface Session {
  value: string;
  /** The server text `value` was written on, and its version. */
  saved: string;
  rev: number;
  busy: boolean;
  clash: PageClash | null;
  /** The server text that "Keep mine" replaces, until a save has recorded it in the activity. */
  aside: string | null;
  offer: PageDraft | null;
  status: PageStatus;
  /** Texts sent whose answer never came: the server may hold one of them. */
  unsure: string[];
  /** Blocks this window added under the page ("Add to the page"), merged into its own typing instead of asked about. */
  added: string[];
  /** When a key last changed the page. */
  typedAt: number;
  /** "Take theirs" is under way: typing waits, or it would be replaced unseen. */
  taking: boolean;
  /** The last save failed because the server could not be reached. */
  retry: boolean;
  notify: () => void;
}

/** Saves that are not finished, kept when the editor goes away. */
const sessions = new Map<string, Session>();

/** How often a save that could not reach the server is tried again. */
export const RETRY_MS = 10_000;

// encoded, so one name can never read as the start of another
const keyOf = (ideaId: string) => `${ideaId}:${encodeURIComponent(currentActor().toLowerCase())}`;
const storePrefix = (key: string) => `idea-draft:${key}:`;
/** Tells this load of the app from another window or an earlier visit. */
const windowId = Math.random().toString(36).slice(2, 10);
const ownSlot = (key: string) => storePrefix(key) + windowId;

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
      if (!key.startsWith('idea-draft:') || !key.endsWith(`:${windowId}`)) continue;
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
function withOpenWindows(then: (open: Set<string>) => void) {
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

/** `body` with `block` added under it. */
const under = (body: string, block: string) => (body ? `${body}\n\n${block}` : block);

function readSlot(slot: string): PageDraft | null {
  try {
    const found = JSON.parse(localStorage.getItem(slot) ?? 'null') as PageDraft | null;
    return found && typeof found.text === 'string' && typeof found.base === 'string' ? { ...found, slot } : null;
  } catch {
    return null;
  }
}

/**
 * The newest left-over text of this idea and person that the page does not already hold, from this window or one that
 * is no longer `open`.
 */
function nextDraft(key: string, body: string, open: Set<string>): PageDraft | null {
  let slots: string[] = [];
  try {
    slots = Object.keys(localStorage).filter((k) => k.startsWith(storePrefix(key)));
  } catch {
    return null;
  }
  const drafts = slots.map(readSlot).filter((d): d is PageDraft => !!d);
  for (const d of drafts) if (d.text === body) dropSlot(d.slot!);
  const left = drafts.filter((d) => d.text !== body && !open.has(d.slot!.slice(storePrefix(key).length)) && !held(d));
  return left.sort((a, b) => (b.at ?? 0) - (a.at ?? 0))[0] ?? null;
}

/** Stores this window's unsent text. */
function keepDraft(key: string, { text, base }: PageDraft) {
  try {
    const alive = navigator.locks ? {} : { beat: leaving ? 0 : Date.now() };
    localStorage.setItem(ownSlot(key), JSON.stringify({ text, base, at: Date.now(), ...alive }));
  } catch {
    // a full or blocked store: the text still lives in the open app
  }
}

/** Removes a stored draft, only if it still holds `text` when that is given. */
function dropSlot(slot: string, text?: string) {
  if (text !== undefined && readSlot(slot)?.text !== text) return;
  try {
    localStorage.removeItem(slot);
  } catch {
    // nothing to do
  }
}

/** Removes this window's draft, only if it still holds `text` when that is given. */
const dropDraft = (key: string, text?: string) => dropSlot(ownSlot(key), text);

/** Forgets every unfinished save (tests). */
export function forgetPageSessions() {
  sessions.clear();
}

/**
 * Adds a block under the page text. A page that moved on since `idea` was read gets the block under its newer text:
 * adding takes nothing away, so there is nothing to choose.
 * @param send - The page mutation.
 * @param idea - The idea as last read.
 * @param block - The Markdown to add.
 */
export async function appendToPage(
  send: (patch: PagePatch & { id: string }) => Promise<unknown>,
  idea: Idea,
  block: string,
) {
  let { body, bodyRev: rev } = idea;
  // an open page may hold typing the server has not seen: it takes the block under that typing too
  sessions.get(keyOf(idea.id))?.added.push(block);
  for (let attempt = 0; ; attempt++) {
    try {
      await send({ id: idea.id, body: under(body, block), baseRev: rev, ai: true });
      return;
    } catch (e) {
      const error = ideaRuleError(e);
      if (error.code !== 'page_conflict' || attempt === 3) throw e;
      body = String(error.extra.body ?? '');
      rev = Number(error.extra.rev);
    }
  }
}

const fresh = (idea: Idea): Session => ({
  value: idea.body,
  saved: idea.body,
  rev: idea.bodyRev,
  busy: false,
  clash: null,
  aside: null,
  offer: null,
  status: 'saved',
  unsure: [],
  added: [],
  typedAt: 0,
  taking: false,
  retry: false,
  notify: () => {},
});

/**
 * The page text of one idea, saved as it is typed.
 * @param idea - The idea as last read from the server.
 * @param flush - Makes the editor report typing it has not reported yet; called before its text is replaced.
 * @returns the text, what became of it, and the choices a clash or a left-over draft offers.
 */
export function usePageSave(idea: Idea, flush?: () => void) {
  const { mutateAsync } = useEditIdeaPage();
  const [, setTick] = useState(0);
  const redraw = useCallback(() => setTick((t) => t + 1), []);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const key = keyOf(idea.id);
  const id = idea.id;
  const flushRef = useRef(flush);
  flushRef.current = flush;

  const [session] = useState(() => {
    let found = sessions.get(key);
    let left: PageDraft | null = null;
    if (found && !found.busy && !found.clash && found.value !== found.saved) {
      // a save that failed while the page was left: offer it, rather than send it unasked
      left = { text: found.value, base: found.saved };
      found = undefined;
    }
    if (!found) {
      found = fresh(idea);
      found.offer = left;
      sessions.set(key, found);
    }
    return found;
  });
  const offer = session.offer;

  useEffect(() => {
    session.notify = redraw;
    redraw();
    return () => {
      session.notify = () => {};
    };
  }, [session, redraw]);

  const set = useCallback(
    (change: Partial<Session>) => {
      Object.assign(session, change);
      session.notify();
    },
    [session],
  );

  /** Offers the next left-over text, unless the page has something of its own to decide first. */
  const lookForDraft = useCallback(() => {
    withOpenWindows((open) => {
      // the answer comes later: keys the editor has not reported yet count as this page's own
      flushRef.current?.();
      if (session.offer || session.busy || session.clash || session.value !== session.saved || session.aside !== null)
        return;
      const offer = nextDraft(key, session.saved, open);
      if (offer) set({ offer });
    });
  }, [key, session, set]);

  /** Sends what is not saved yet, one request at a time, until the server holds the text on screen. */
  const push = useCallback(async () => {
    if (session.busy || session.clash) return;
    session.busy = true;
    try {
      while (session.value !== session.saved || session.aside !== null) {
        const text = session.value;
        set({ status: 'saving', retry: false });
        try {
          const setAside = session.aside ?? undefined;
          const data = await mutateAsync({ id, body: text, baseRev: session.rev, setAside });
          session.aside = null;
          session.saved = text;
          session.rev = data.bodyRev;
          session.unsure = [];
          dropDraft(key, text);
          if (session.value !== text) keepDraft(key, { text: session.value, base: text });
        } catch (e) {
          const error = ideaRuleError(e);
          if (error.code !== 'page_conflict') {
            session.unsure.push(text);
            set({ status: 'error', retry: error.status === 0 || error.status >= 500 });
            return;
          }
          const theirs: PageClash = {
            rev: Number(error.extra.rev),
            body: String(error.extra.body ?? ''),
            by: typeof error.extra.by === 'string' ? error.extra.by : null,
          };
          // our own save whose answer was lost, or a write that left the text we started from: nothing to choose
          const ours = session.unsure.includes(theirs.body);
          // or the page already says exactly what is on screen
          const same = theirs.body === session.value;
          if (ours || same) session.aside = null;
          if (ours || same || theirs.body === session.saved) {
            session.saved = theirs.body;
            session.rev = theirs.rev;
            continue;
          }
          // the page only gained a block this window added: it goes under the typing too, nothing to choose
          flushRef.current?.();
          const block = session.added.find((b) => theirs.body === under(session.saved, b));
          if (block !== undefined) {
            session.added.splice(session.added.indexOf(block), 1);
            session.saved = theirs.body;
            session.rev = theirs.rev;
            set({ value: under(session.value, block) });
            keepDraft(key, { text: session.value, base: theirs.body });
            continue;
          }
          set({ clash: theirs, aside: null, status: 'clash' });
          return;
        }
      }
      dropDraft(key, session.saved);
      set({ status: 'saved' });
    } finally {
      session.busy = false;
      session.notify();
    }
  }, [id, key, mutateAsync, session, set]);

  const dirty = session.value !== session.saved;
  const { busy, clash, aside } = session;

  // a change made elsewhere is shown while there is nothing of ours to lose
  useEffect(() => {
    // the editor reports typing a moment late: ask for it first, or the new text would replace it unseen
    if (idea.body !== session.saved) flushRef.current?.();
    if (session.clash) {
      // the choice offered is between my text and the page as it is now, whoever wrote it last
      if (idea.body === session.value) {
        // the page came to say what was written here: nothing left to choose
        set({ clash: null, saved: idea.body, rev: idea.bodyRev, status: 'saved' });
      } else if (idea.bodyRev > session.clash.rev) {
        const by = idea.body === session.clash.body ? session.clash.by : null;
        set({ clash: { rev: idea.bodyRev, body: idea.body, by } });
        // the read does not say who wrote: a save on the old version is refused, and the refusal names them
        if (!by)
          void Promise.resolve(mutateAsync({ id, body: session.value, baseRev: session.rev })).catch((e) => {
            const { code, extra } = ideaRuleError(e);
            const now = session.clash;
            if (code === 'page_conflict' && now?.rev === Number(extra.rev) && typeof extra.by === 'string')
              set({ clash: { ...now, by: extra.by } });
          });
      }
      return;
    }
    if (session.busy || session.value !== session.saved || session.aside !== null || idea.bodyRev < session.rev) return;
    session.rev = idea.bodyRev;
    if (idea.body !== session.saved) set({ value: idea.body, saved: idea.body, status: 'saved', unsure: [] });
  }, [idea.body, idea.bodyRev, id, mutateAsync, session, set, busy, clash, aside, dirty]);

  // on opening the page: a window that has closed since it was last open may have left text behind
  useEffect(() => lookForDraft(), [lookForDraft]);

  useEffect(() => {
    if (offer && offer.text === idea.body) {
      if (offer.slot) dropSlot(offer.slot, offer.text);
      set({ offer: null });
      lookForDraft();
    }
  }, [offer, idea.body, set, lookForDraft]);

  // a save that never reached the server is tried again, without waiting for more typing
  const { status, retry } = session;
  useEffect(() => {
    if (status !== 'error' || !retry) return;
    const again = () => void push();
    const every = setInterval(again, RETRY_MS);
    window.addEventListener('online', again);
    return () => {
      clearInterval(every);
      window.removeEventListener('online', again);
    };
  }, [status, retry, push]);

  // closing or reloading the window: take the last keys from the editor, so they are in the stored draft
  useEffect(() => {
    const leave = () => flushRef.current?.();
    window.addEventListener('pagehide', leave);
    return () => window.removeEventListener('pagehide', leave);
  }, []);

  // leaving the page sends what is waiting for the pause
  useEffect(
    () => () => {
      if (timer.current) {
        clearTimeout(timer.current);
        timer.current = null;
        void push();
      }
    },
    [push],
  );

  /** Saves once nothing has been typed for a while. */
  const wait = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = null;
      flushRef.current?.();
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      void push();
    }, AUTOSAVE_MS);
  }, [push]);

  const change = useCallback(
    (text: string) => {
      if (text === session.value) return;
      set({ value: text });
      // the two texts are now the same: nothing is left to choose
      if (session.clash && text === session.clash.body) {
        set({ saved: text, rev: session.clash.rev, clash: null, status: 'saved' });
      }
      if (text === session.saved && session.aside === null) dropDraft(key);
      else keepDraft(key, { text, base: session.saved });
      wait();
    },
    [key, session, set, wait],
  );

  /** A key changed the page; its text comes later, through `change`. */
  const typing = useCallback(() => {
    session.typedAt = Date.now();
    if (session.clash) return;
    if (session.status === 'saved') set({ status: 'saving' });
    wait();
  }, [session, set, wait]);

  /** Keeps the text on screen; the server's version is recorded in the activity. */
  const keepMine = useCallback(() => {
    const theirs = session.clash;
    if (!theirs) return;
    // `saved` stays the text we wrote on until the save is taken, so a failure here still asks again later
    keepDraft(key, { text: session.value, base: session.saved });
    set({ clash: null, rev: theirs.rev, aside: theirs.body });
    void push().then(lookForDraft);
  }, [key, push, session, set, lookForDraft]);

  /** Takes the server's text; ours is recorded in the activity first, so a failure here changes nothing. */
  const takeTheirs = useCallback(async () => {
    const theirs = session.clash;
    if (!theirs) return;
    flushRef.current?.();
    const mine = session.value;
    set({ taking: true });
    try {
      await mutateAsync({ id, setAside: mine });
    } finally {
      set({ taking: false });
    }
    dropDraft(key, mine);
    set({ clash: null, value: theirs.body, saved: theirs.body, rev: theirs.rev, status: 'saved', unsure: [] });
    lookForDraft();
  }, [id, key, mutateAsync, session, set, lookForDraft]);

  /** Shows the server's text on a page that can no longer be changed; ours stays as a left-over text to copy. */
  const showTheirs = useCallback(async () => {
    const theirs = session.clash;
    if (!theirs) return;
    flushRef.current?.();
    const left = { text: session.value, base: session.saved, slot: ownSlot(key) };
    keepDraft(key, left);
    set({ clash: null, value: theirs.body, saved: theirs.body, rev: theirs.rev, status: 'saved', offer: left });
  }, [key, session, set]);

  /** Puts the left-over text back; a page that moved on since asks which to keep. */
  const takeOffer = useCallback(() => {
    const left = session.offer;
    // never over typing the server does not hold yet
    if (!left || session.busy || session.value !== session.saved) return;
    // from here on it is this window's text
    if (left.slot) dropSlot(left.slot);
    keepDraft(key, left);
    if (idea.body !== left.base) {
      set({
        offer: null,
        value: left.text,
        saved: left.base,
        clash: { rev: idea.bodyRev, body: idea.body, by: null },
        status: 'clash',
      });
      return;
    }
    set({ offer: null, value: left.text, saved: idea.body, rev: idea.bodyRev });
    keepDraft(key, { text: left.text, base: idea.body });
    void push().then(lookForDraft);
  }, [idea.body, idea.bodyRev, key, push, session, set, lookForDraft]);

  const discardOffer = useCallback(() => {
    const left = session.offer;
    if (!left) return;
    dropSlot(left.slot ?? ownSlot(key), left.text);
    set({ offer: null });
    lookForDraft();
  }, [key, session, set, lookForDraft]);

  const lastTyped = useCallback(() => session.typedAt, [session]);

  return {
    value: session.value,
    status: offer ? ('offer' as const) : session.status,
    clash,
    offer,
    taking: session.taking,
    change,
    typing,
    lastTyped,
    retryNow: push,
    keepMine,
    takeTheirs,
    showTheirs,
    takeOffer,
    discardOffer,
  };
}
