/**
 * The call on Home: who stands in front, what a click does at the board, and what the cards of the board show
 * meanwhile (`design/detail/call.md`).
 */
import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { client } from '../../api/client';
import { questionsApi } from '../../api/questions';
import type { AnswerBody, Question } from '../../types/questions';
import type { HomeSnapshot } from '../types';
import type { CallActions, CallPanel } from './CallStage';
import { NOT_NOW, shortWho, suggestionOf, type Entry } from './entries';
import {
  answered,
  bring,
  ended,
  endedUnread,
  isNews,
  notPutOff,
  putOff,
  read,
  sentForGood,
  showAgain,
  TAG_MS,
  UNDO_MS,
  undone,
  type Line,
  type Model,
} from './model';
import { ring } from './ring';
import { useGiven } from './useGiven';
import { useModel } from './useModel';
import { NOTES, takeable, viewOf, type Around as Shown, type CallView } from './view';

/** How long "Later" puts a question off before the board answers (`LATER_MINUTES`). */
const LATER_MS = 10 * 60_000;

/** What a call makes of the card of a ticket. */
export interface CardCall {
  state?: 'ask' | 'rest';
  /** One wave, then still. */
  once?: boolean;
  tag?: string;
}

export interface CallProps {
  snapshot: HomeSnapshot | null;
  offline: boolean;
  /** Full screen, screen sharing, Focus, a locked or covered screen: nothing of a call may show. */
  away: boolean;
  /** A widget is being dragged. */
  dragging: boolean;
  /** Asks the app to show a ticket. */
  open: (projectId: string, ticket: string) => void;
}

const statusOf = (error: unknown): number | undefined => (error as { response?: { status?: number } }).response?.status;

/** Every row of a question's ticket, or of the states a question can end in when it has none. */
async function rowOf(entry: Entry): Promise<Question | undefined> {
  const path = `/projects/${entry.projectId}/questions`;
  const asked = entry.ticket
    ? [{ ticket: entry.ticket }]
    : ['answered', 'defaulted', 'withdrawn'].map((state) => ({ state }));
  for (const params of asked) {
    const { data } = await client.get<Question[]>(path, { params });
    const row = data.find((q) => q.id === entry.id);
    if (row) return row;
  }
  return undefined;
}

/** Why a question is over without your answer; `null` when it is not over. */
function whyOver(row: Question | undefined): string | null {
  if (row?.state === 'open') return null;
  if (row?.state === 'defaulted') return 'Answered by the clock.';
  if (row && row.state !== 'withdrawn') return `Answered by ${row.answeredBy ?? 'the board'}.`;
  return 'The question was withdrawn.';
}

const lineOf = (entry: Entry, words: string, endsAt: number, fromAll: boolean): Line => ({
  id: entry.id,
  who: shortWho(entry.person.who),
  words,
  endsAt,
  fromAll,
});

const without = <T>(map: ReadonlyMap<string, T>, id: string) => new Map([...map].filter(([key]) => key !== id));

/** The "Ready to read" tags: each new one stands for a few seconds. */
function useNewsTags(news: HomeSnapshot['reviews']) {
  const [tags, setTags] = useState<ReadonlySet<string>>(new Set());
  const told = useRef(new Set<string>());
  useEffect(() => {
    const fresh = news.filter((r) => !told.current.has(`${r.key}:${r.since}`));
    if (fresh.length === 0) return;
    for (const r of fresh) {
      told.current.add(`${r.key}:${r.since}`);
      setTimeout(() => setTags((old) => new Set([...old].filter((key) => key !== r.key))), TAG_MS);
    }
    setTags((old) => new Set([...old, ...fresh.map((r) => r.key)]));
  }, [news]);
  return tags;
}

/** How long a question that was taken back counts as open without the board listing it: two of its readings. */
const UNLISTED_MS = 12_000;

/** What the cards of the board show for the questions of a call. */
function cardsOf(
  model: Model,
  entries: ReadonlyMap<string, Entry>,
  snapshot: HomeSnapshot | null,
  news: ReadonlySet<string>,
): Map<string, CardCall> {
  const cards = new Map<string, CardCall>();
  const set = (ticket: string | null | undefined, call: CardCall) => {
    if (ticket) cards.set(ticket, { ...cards.get(ticket), ...call });
  };
  for (const key of news) set(key, { tag: 'Ready to read' });
  for (const q of snapshot?.questions ?? []) if (q.level === 'can_wait') set(q.ticketId, { state: 'ask' });
  for (const id of Object.keys(model.later)) {
    const waves = model.wave?.id === id;
    set(entries.get(id)?.ticket, { state: waves ? 'ask' : 'rest', once: waves, tag: 'Waits for later' });
  }
  return cards;
}

/** Answering, undoing and putting off at the board, and what each leaves behind when it does not work. */
function useBoard(
  change: ReturnType<typeof useModel>['change'],
  entries: ReadonlyMap<string, Entry>,
  order: string[],
  [sending, setSending]: [ReadonlySet<string>, Dispatch<SetStateAction<ReadonlySet<string>>>],
  setTakenBack: Dispatch<SetStateAction<ReadonlySet<string>>>,
) {
  const [noRight, setNoRight] = useState<ReadonlySet<string>>(new Set());
  const [notes, setNotes] = useState<ReadonlyMap<string, string>>(new Map());
  const [partly, setPartly] = useState<{ sent: number; id: string } | null>(null);

  const note = useCallback((id: string, text: string) => setNotes((old) => new Map(old).set(id, text)), []);
  const clear = useCallback((id: string) => setNotes((old) => without(old, id)), []);
  const onItsWay = useCallback(
    (ids: string[], on: boolean) => {
      setSending((old) => {
        const next = new Set(old);
        for (const id of ids) {
          if (on) next.add(id);
          else next.delete(id);
        }
        return next;
      });
    },
    [setSending],
  );

  const failed = useCallback(
    (id: string, error: unknown, text: string) => {
      if (statusOf(error) === 403) setNoRight((old) => new Set(old).add(id));
      else note(id, text);
    },
    [note],
  );

  /** Sends one answer; whether the board took it. */
  const send = useCallback(
    async (entry: Entry, body: AnswerBody, words: string, fromAll: boolean): Promise<boolean> => {
      clear(entry.id);
      try {
        const row = await questionsApi.answer(entry.id, body);
        const endsAt = row.undoEndsAt ?? Date.now() + UNDO_MS;
        change((m, now) => answered(m, lineOf(entry, words, endsAt, fromAll), now));
        return true;
      } catch (error) {
        failed(entry.id, error, NOTES.failed);
        return false;
      }
    },
    [change, clear, failed],
  );

  const answer = useCallback(
    async (entry: Entry, body: AnswerBody, words: string) => {
      setPartly(null);
      onItsWay([entry.id], true);
      await send(entry, body, words, false);
      onItsWay([entry.id], false);
    },
    [send, onItsWay],
  );

  const sendAll = useCallback(
    async (rows: Entry[]) => {
      setPartly(null);
      const ids = rows.map((e) => e.id);
      onItsWay(ids, true);
      const lost: string[] = [];
      for (const entry of rows) {
        const choice = suggestionOf(entry);
        if (choice && !(await send(entry, { key: choice.key }, choice.label, true))) lost.push(entry.id);
      }
      onItsWay(ids, false);
      if (lost.length === 0) return;
      // back like after Undo: in front when nobody is there
      change((m, now) => (m.front === null ? bring(m, lost[0], order, now) : m));
      if (lost.length < rows.length) setPartly({ sent: rows.length - lost.length, id: lost[0] });
    },
    [send, onItsWay, change, order],
  );

  const later = useCallback(
    async (id: string) => {
      clear(id);
      change((m, now) => putOff(m, now + LATER_MS));
      try {
        await questionsApi.later(id);
      } catch (error) {
        failed(id, error, NOTES.notPutOff);
        change((m, now) => notPutOff(m, id, order, now));
      }
    },
    [change, clear, failed, order],
  );

  const undo = useCallback(
    async (id: string) => {
      try {
        await questionsApi.undo(id);
        // open again, though the last reading of the board may not list it yet
        setTakenBack((old) => new Set(old).add(id));
        setTimeout(() => setTakenBack((old) => new Set([...old].filter((x) => x !== id))), UNLISTED_MS);
        change((m, now) => undone(m, id, order, now), id);
      } catch (error) {
        // the board no longer holds it: it is sent
        if (statusOf(error) === 409) change((m) => sentForGood(m, id));
        else change((m) => ({ ...m, lines: m.lines.map((l) => (l.id === id ? { ...l, failed: true } : l)) }));
      }
    },
    [change, order, setTakenBack],
  );

  const retryAll = useCallback(() => {
    const entry = partly && entries.get(partly.id);
    const choice = entry ? suggestionOf(entry) : undefined;
    if (entry && choice) void answer(entry, { key: choice.key }, choice.label);
  }, [partly, entries, answer]);

  return { sending, noRight, notes, partly, answer, sendAll, later, undo, retryAll, clearPartly: setPartly };
}

/** Reads why the one in front is over, for its card to say. */
function useWhyOver(model: Model, entries: ReadonlyMap<string, Entry>, change: ReturnType<typeof useModel>['change']) {
  const [again, setAgain] = useState(0);
  const asked = model.ended && !model.ended.words && !model.ended.failed ? model.ended.id : null;
  const known = useRef(entries);
  known.current = entries;
  useEffect(() => {
    const entry = asked ? known.current.get(asked) : undefined;
    if (!entry) return;
    rowOf(entry).then(
      (row) => change((m, now) => ended(m, entry.id, whyOver(row) ?? 'The question was withdrawn.', now)),
      () => change((m, now) => endedUnread(m, entry.id, now)),
    );
  }, [asked, again, change]);
  return useCallback(() => {
    change((m) => (m.ended ? { ...m, ended: { ...m.ended, failed: false } } : m));
    setAgain((n) => n + 1);
  }, [change]);
}

/** The list that is open over the call. */
function usePanel(model: Model, around: Shown) {
  const [opened, setOpened] = useState<{ kind: 'take' | 'all'; count: number } | null>(null);
  const ids = [model.front, ...model.row].filter((id): id is string => id !== null);
  const rows =
    opened?.kind === 'take'
      ? takeable(model, around)
      : ids.map((id) => around.entries.get(id)).filter((e): e is Entry => e !== undefined);
  // with one left the list closes and that card stands in front; with none there is nothing to show
  const over = opened !== null && (rows.length < 2 || around.quiet);
  if (over) setOpened(null);
  let panel: CallPanel = null;
  if (opened && !over) {
    panel =
      opened.kind === 'take' ? { kind: 'take', rows, changed: rows.length < opened.count } : { kind: 'all', rows };
  }
  return { panel, rows, setOpened };
}

/** The call Home draws now, what its buttons do, and what the cards on the board say about it. */
export function useCall({ snapshot, offline, away, dragging, open }: CallProps) {
  const [onTheWay, setOnTheWay] = useState<ReadonlySet<string>>(new Set());
  const [takenBack, setTakenBack] = useState<ReadonlySet<string>>(new Set());
  const unlisted = useMemo(() => new Set([...onTheWay, ...takenBack]), [onTheWay, takenBack]);
  const { given, entries, news } = useGiven({ snapshot, away, dragging, unlisted });
  const { model, now, change } = useModel(given, snapshot !== null);
  const order = useMemo(() => given.open.map((q) => q.id), [given]);
  const board = useBoard(change, entries, order, [onTheWay, setOnTheWay], setTakenBack);
  const retryRead = useWhyOver(model, entries, change);
  const tags = useNewsTags(news);

  const chimed = useRef(model.chime);
  useEffect(() => {
    if (model.chime > chimed.current) void ring();
    chimed.current = model.chime;
  }, [model.chime]);

  const around: Shown = {
    entries,
    now,
    quiet: given.quiet,
    offline,
    sending: board.sending,
    noRight: board.noRight,
    notes: board.notes,
    partly: board.partly,
  };
  const view: CallView = viewOf(model, around);
  const { panel, rows, setOpened } = usePanel(model, around);

  const pick = (id: string, key: string) => {
    const entry = entries.get(id);
    const choice = entry?.options.find((o) => o.key === key);
    if (!entry || !choice) return;
    if (isNews(id)) {
      if (key !== NOT_NOW && entry.ticket) open(entry.projectId, entry.ticket);
      change((m) => read(m, id));
    } else if (choice.needsReason) {
      // only the app can ask for the reason
      if (entry.ticket) open(entry.projectId, entry.ticket);
    } else {
      void board.answer(entry, { key }, choice.label);
    }
  };

  const actions: CallActions = {
    pick,
    typed: (id, text) => {
      const entry = entries.get(id);
      if (entry) void board.answer(entry, { text }, text);
    },
    later: (id) => void board.later(id),
    retry: retryRead,
    bring: (id) => {
      setOpened(null);
      board.clearPartly(null);
      change((m, at) => bring(m, id, order, at));
    },
    undo: (id) => void board.undo(id),
    openTake: () => setOpened({ kind: 'take', count: view.takeAll ?? 0 }),
    openAll: () => setOpened({ kind: 'all', count: rows.length }),
    closePanel: () => setOpened(null),
    sendAll: () => {
      setOpened(null);
      void board.sendAll(rows);
    },
    again: () => change((m, at) => showAgain(m, order, at)),
    tryAgain: board.retryAll,
  };

  const cards = useMemo(() => cardsOf(model, entries, snapshot, tags), [model, entries, snapshot, tags]);
  /** A click on the card of a ticket whose question was put off brings it in front; `false` for any other card. */
  const takeCard = (ticket: string): boolean => {
    const id = Object.keys(model.later).find((x) => entries.get(x)?.ticket === ticket);
    if (!id || given.quiet) return false;
    change((m, at) => bring(m, id, order, at));
    return true;
  };

  /** What the call has answered: "Your turn" does not offer the same Undo a second time. */
  const answeredHere = useMemo(
    () => new Set([...model.done, ...model.lines.map((l) => l.id)]),
    [model.done, model.lines],
  );
  return { view, panel, actions, cards, takeCard, answeredHere, quiet: given.quiet };
}
