/** What a call has to respect right now, and the questions and news there are to call with. */
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import type { HomeSnapshot } from '../types';
import { calls, newsEntry, newsId, questionEntry, type Entry } from './entries';
import type { Given } from './model';

const watchPage = (changed: () => void) => {
  document.addEventListener('visibilitychange', changed);
  return () => document.removeEventListener('visibilitychange', changed);
};
const hiddenPage = () => document.visibilityState === 'hidden';

/** Where words are being typed: in "Your turn" itself, or elsewhere. */
type Typing = 'no' | 'your_turn' | 'elsewhere';

/** Which field that takes words has the focus; the field of a call's own card does not count. */
function typingNow(): Typing {
  const el = document.activeElement;
  if (!(el instanceof HTMLElement) || el.closest('.call-ask')) return 'no';
  // its "Send" takes the focus from the field with the press: the words are still being sent
  const tile = el.closest('.wg-k-your_turn');
  const written = [...(tile?.querySelectorAll<HTMLInputElement>('textarea, input') ?? [])];
  if (written.some((f) => f.value.trim() !== '')) return 'your_turn';
  const plain = ['', 'text', 'search', 'email', 'url', 'number', 'password'];
  const field =
    el instanceof HTMLTextAreaElement ||
    el.isContentEditable ||
    (el instanceof HTMLInputElement && plain.includes(el.getAttribute('type') ?? ''));
  if (!field) return 'no';
  return el.closest('.wg-k-your_turn') ? 'your_turn' : 'elsewhere';
}

function useTyping(): Typing {
  const [typing, setTyping] = useState<Typing>('no');
  useEffect(() => {
    // after the focus has landed: one field left for another is still typing
    const read = () => queueMicrotask(() => setTyping(typingNow()));
    // where it goes to is read when it lands: a browser says nothing has it in between, long enough to draw
    const left = (e: FocusEvent) => {
      if (!e.relatedTarget) read();
    };
    document.addEventListener('focusin', read);
    document.addEventListener('focusout', left);
    read();
    return () => {
      document.removeEventListener('focusin', read);
      document.removeEventListener('focusout', left);
    };
  }, []);
  return typing;
}

/** How long after a quiet spell what arrives still counts as come during it: the board is read again at once. */
const CATCH_UP_MS = 3000;

/** True while quiet, and for a moment after. */
function useCatchingUp(quiet: boolean): boolean {
  const [catching, setCatching] = useState(false);
  if (quiet && !catching) setCatching(true);
  useEffect(() => {
    if (quiet || !catching) return undefined;
    const timer = setTimeout(() => setCatching(false), CATCH_UP_MS);
    return () => clearTimeout(timer);
  }, [quiet, catching]);
  return catching;
}

/** How many who once called are remembered to be drawn; past it the oldest that are not asked now go. */
const KEPT = 200;

function remembered(old: ReadonlyMap<string, Entry>, fresh: Entry[]): ReadonlyMap<string, Entry> {
  const next = new Map([...old, ...fresh.map((entry) => [entry.id, entry] as const)]);
  const asked = new Set(fresh.map((entry) => entry.id));
  for (const id of next.keys()) {
    if (next.size <= KEPT) break;
    if (!asked.has(id)) next.delete(id);
  }
  return next;
}

/** The news: tickets that ask for review and did not when Home was opened. */
function useNews(snapshot: HomeSnapshot | null) {
  const [first, setFirst] = useState<{ project: string; ids: Set<string> } | null>(null);
  const project = snapshot?.project?.id ?? '';
  // another project has its own reviews: what it has when it is shown is no news
  if (snapshot && first?.project !== project) {
    setFirst({ project, ids: new Set((snapshot.reviews ?? []).map(newsId)) });
  }
  return useMemo(
    () => (snapshot?.reviews ?? []).filter((r) => first?.project === project && !first.ids.has(newsId(r))),
    [snapshot, first, project],
  );
}

export interface Around {
  snapshot: HomeSnapshot | null;
  /** Full screen, screen sharing, Focus, a locked or covered screen. */
  away: boolean;
  /** Another screen has the AI step forward. */
  elsewhere?: boolean;
  dragging: boolean;
  /** Open here though the board may not list them: answers on their way, and answers just taken back. */
  unlisted: ReadonlySet<string>;
}

/** What a call is made of at this moment: who waits, and whether the screen or the reader can take one now. */
export function useGiven({ snapshot, away, elsewhere = false, dragging, unlisted }: Around) {
  const hidden = useSyncExternalStore(watchPage, hiddenPage);
  const typing = useTyping();
  const news = useNews(snapshot);
  const [entries, setEntries] = useState<ReadonlyMap<string, Entry>>(new Map());

  const fresh = useMemo(() => {
    if (!snapshot || elsewhere) return [];
    const asked = (snapshot.questions ?? []).filter(calls).map((q) => ({
      entry: questionEntry(q, snapshot),
      dueAt: q.remindAt ? Date.parse(q.remindAt) : null,
    }));
    return [...asked, ...news.map((r) => ({ entry: newsEntry(r, snapshot), dueAt: null }))];
  }, [snapshot, news, elsewhere]);

  // what left the answer is still drawn while it is sent, cheered or said to be over
  const [seen, setSeen] = useState<typeof fresh | null>(null);
  if (seen !== fresh) {
    setSeen(fresh);
    setEntries((old) =>
      remembered(
        old,
        fresh.map(({ entry }) => entry),
      ),
    );
  }

  const quiet = hidden || away;
  const busy = typing !== 'no' || dragging;
  // while the call is held "Your turn" only counts: no question on a shared screen, no second way to it. Not under
  // the hands of one who types an answer there, unless others may see the screen
  const held = away || ((busy || hidden) && typing !== 'your_turn');
  const holding = !elsewhere && held && (snapshot?.questions ?? []).some(calls);
  // not the other screen's turn: a question that becomes this one's then calls as a new one does
  const catching = useCatchingUp(quiet);
  const given = useMemo<Given>(() => {
    const open = fresh.map(({ entry, dueAt }) => ({ id: entry.id, dueAt }));
    const listed = new Set(open.map((q) => q.id));
    const extra = [...unlisted].filter((id) => !listed.has(id)).map((id) => ({ id, dueAt: null }));
    return {
      quiet,
      busy,
      catching,
      open: [...extra, ...open],
      mine: new Set((snapshot?.answering ?? []).map((q) => q.id)),
    };
  }, [fresh, snapshot, quiet, busy, catching, unlisted]);

  return { given, entries, news, holding };
}
