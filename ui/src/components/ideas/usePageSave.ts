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
  notify: () => void;
}

/** Saves that are not finished, kept when the editor goes away. */
const sessions = new Map<string, Session>();

const keyOf = (ideaId: string) => `${ideaId}:${currentActor().toLowerCase()}`;
const storeKey = (key: string) => `idea-draft:${key}`;

function readDraft(key: string): PageDraft | null {
  try {
    const found = JSON.parse(localStorage.getItem(storeKey(key)) ?? 'null') as PageDraft | null;
    return found && typeof found.text === 'string' && typeof found.base === 'string' ? found : null;
  } catch {
    return null;
  }
}

function keepDraft(key: string, draft: PageDraft) {
  try {
    localStorage.setItem(storeKey(key), JSON.stringify(draft));
  } catch {
    // a full or blocked store: the text still lives in the open app
  }
}

/** Removes the stored draft, only if it still holds `text` when that is given. */
function dropDraft(key: string, text?: string) {
  if (text !== undefined && readDraft(key)?.text !== text) return;
  try {
    localStorage.removeItem(storeKey(key));
  } catch {
    // nothing to do
  }
}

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
  for (let attempt = 0; ; attempt++) {
    try {
      await send({ id: idea.id, body: body ? `${body}\n\n${block}` : block, baseRev: rev, ai: true });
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
      found.offer = left ?? readDraft(key);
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

  /** Sends what is not saved yet, one request at a time, until the server holds the text on screen. */
  const push = useCallback(async () => {
    if (session.busy || session.clash) return;
    session.busy = true;
    try {
      while (session.value !== session.saved || session.aside !== null) {
        const text = session.value;
        set({ status: 'saving' });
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
            set({ status: 'error' });
            return;
          }
          const theirs: PageClash = {
            rev: Number(error.extra.rev),
            body: String(error.extra.body ?? ''),
            by: typeof error.extra.by === 'string' ? error.extra.by : null,
          };
          // our own save whose answer was lost, or a write that left the text we started from: nothing to choose
          const ours = session.unsure.includes(theirs.body);
          if (ours) session.aside = null;
          if (ours || theirs.body === session.saved) {
            session.saved = theirs.body;
            session.rev = theirs.rev;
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

  const flushRef = useRef(flush);
  flushRef.current = flush;
  const dirty = session.value !== session.saved;
  const { busy, clash, aside } = session;

  // a change made elsewhere is shown while there is nothing of ours to lose
  useEffect(() => {
    // the editor reports typing a moment late: ask for it first, or the new text would replace it unseen
    if (idea.body !== session.saved) flushRef.current?.();
    if (session.clash) {
      // the choice offered is between my text and the page as it is now
      if (idea.bodyRev > session.clash.rev) {
        set({ clash: { rev: idea.bodyRev, body: idea.body, by: session.clash.by } });
      }
      return;
    }
    if (session.busy || session.value !== session.saved || session.aside !== null || idea.bodyRev < session.rev) return;
    session.rev = idea.bodyRev;
    if (idea.body !== session.saved) set({ value: idea.body, saved: idea.body, status: 'saved' });
  }, [idea.body, idea.bodyRev, session, set, busy, clash, aside, dirty]);

  useEffect(() => {
    if (offer && offer.text === idea.body) {
      dropDraft(key, offer.text);
      set({ offer: null });
    }
  }, [offer, idea.body, key, set]);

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

  const change = useCallback(
    (text: string) => {
      if (text === session.value) return;
      set({ value: text });
      if (text === session.saved && session.aside === null) dropDraft(key);
      else keepDraft(key, { text, base: session.saved });
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        timer.current = null;
        void push();
      }, AUTOSAVE_MS);
    },
    [key, push, session, set],
  );

  /** Keeps the text on screen; the server's version is recorded in the activity. */
  const keepMine = useCallback(() => {
    const theirs = session.clash;
    if (!theirs) return;
    // `saved` stays the text we wrote on until the save is taken, so a failure here still asks again later
    keepDraft(key, { text: session.value, base: session.saved });
    set({ clash: null, rev: theirs.rev, aside: theirs.body });
    void push();
  }, [key, push, session, set]);

  /** Takes the server's text; ours is recorded in the activity first, so a failure here changes nothing. */
  const takeTheirs = useCallback(async () => {
    const theirs = session.clash;
    if (!theirs) return;
    const mine = session.value;
    await mutateAsync({ id, setAside: mine });
    dropDraft(key, mine);
    set({ clash: null, value: theirs.body, saved: theirs.body, rev: theirs.rev, status: 'saved' });
  }, [id, key, mutateAsync, session, set]);

  /** Puts the left-over text back; a page that moved on since asks which to keep. */
  const takeOffer = useCallback(() => {
    const left = session.offer;
    if (!left) return;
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
    void push();
  }, [idea.body, idea.bodyRev, key, push, session, set]);

  const discardOffer = useCallback(() => {
    dropDraft(key, session.offer?.text);
    set({ offer: null });
  }, [key, session, set]);

  return {
    value: session.value,
    status: offer ? ('offer' as const) : session.status,
    clash,
    offer,
    change,
    keepMine,
    takeTheirs,
    takeOffer,
    discardOffer,
  };
}
