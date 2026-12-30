/**
 * The call on Home: who stands in front, what a click does at the board, and what the cards of the board show
 * meanwhile (`design/detail/call.md`).
 */
import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import axios from 'axios';
import { client } from '../../api/client';
import { questionsApi } from '../../api/questions';
import type { AnswerBody, Question } from '../../types/questions';
import type { HomeSnapshot } from '../types';
import type { CallActions, CallPanel } from './CallStage';
import { NOT_NOW, questionEntry, shortWho, suggestionOf, type Entry, type Person } from './entries';
import {
  answered,
  bring,
  closed,
  ended,
  endedUnread,
  isNews,
  putOff,
  read,
  rejoin,
  reminds,
  reopened,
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
import { NOTES, stillLost, takeable, viewOf, type Around as Shown, type CallView } from './view';

/** How long "Later" puts a question off before the board answers (`LATER_MINUTES`). */
const LATER_MS = 10 * 60_000;

/** What a call makes of the card of a ticket. */
export interface CardCall {
  /** Who it is, for a card that has no character of its own left. */
  person?: Person;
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
  /** Another screen has the AI step forward. */
  elsewhere?: boolean;
  /** A widget is being dragged. */
  dragging: boolean;
  /** Asks the app to show a ticket. */
  open: (projectId: string, ticket: string) => void;
}

const statusOf = (error: unknown): number | undefined => (error as { response?: { status?: number } }).response?.status;

/** Every row of a question's ticket, or of every state it can be in when it has none. */
async function rowOf(entry: Entry): Promise<Question | undefined> {
  const path = `/projects/${entry.projectId}/questions`;
  const asked = entry.ticket
    ? [{ ticket: entry.ticket }]
    : ['answered', 'answering', 'open', 'defaulted', 'withdrawn'].map((state) => ({ state }));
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
  full: entry.person.who,
  words,
  endsAt,
  fromAll,
});

const without = <T>(map: ReadonlyMap<string, T>, id: string) => new Map([...map].filter(([key]) => key !== id));

/** Keys that each stand for `ms` from the last time they were added. */
function useForAWhile(ms: number) {
  const [keys, setKeys] = useState<ReadonlySet<string>>(new Set());
  const [timers] = useState(() => new Map<string, ReturnType<typeof setTimeout>>());
  const drop = useCallback((key: string) => setKeys((old) => new Set([...old].filter((x) => x !== key))), []);
  const add = useCallback(
    (key: string) => {
      clearTimeout(timers.get(key));
      timers.set(
        key,
        setTimeout(() => drop(key), ms),
      );
      setKeys((old) => new Set(old).add(key));
    },
    [timers, drop, ms],
  );
  useEffect(() => () => timers.forEach(clearTimeout), [timers]);
  return [keys, add] as const;
}

/** The "Ready to read" tags: each new one stands for a few seconds. */
function useNewsTags(news: HomeSnapshot['reviews']) {
  const [tags, tag] = useForAWhile(TAG_MS);
  const told = useRef(new Set<string>());
  useEffect(() => {
    for (const r of news) {
      if (told.current.has(`${r.key}:${r.since}`)) continue;
      told.current.add(`${r.key}:${r.since}`);
      tag(r.key);
    }
  }, [news, tag]);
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
  for (const q of snapshot?.questions ?? []) {
    if (snapshot && q.level === 'can_wait') {
      set(q.ticketId, { state: 'ask', person: questionEntry(q, snapshot).person });
    }
  }
  for (const id of Object.keys(model.later)) {
    const waves = model.wave?.ids.includes(id) === true;
    const entry = entries.get(id);
    set(entry?.ticket, {
      state: waves ? 'ask' : 'rest',
      once: waves,
      tag: 'Waits for later',
      person: entry?.person,
    });
  }
  return cards;
}

/** How a try to answer ended: the board took it, it did not and can be tried again, or there is nothing to try. */
type Sent = 'sent' | 'lost' | 'over';

/** Whether words are being written on the card in front. */
const writingOnCard = (): boolean => {
  const field = document.activeElement;
  return field instanceof HTMLTextAreaElement && field.closest('.call-ask') !== null && field.value.trim() !== '';
};

/** Whether the board may have done what was asked though this is all that came back. */
const unknown = (error: unknown): boolean => {
  const status = statusOf(error);
  if (status === undefined) return axios.isAxiosError(error);
  // somebody was first (409), or a gateway between answered in the board's place
  return status === 409 || (status >= 502 && status <= 504);
};

/** Answering, undoing and putting off at the board, and what each leaves behind when it does not work. */
function useBoard(
  change: ReturnType<typeof useModel>['change'],
  order: string[],
  [sending, setSending]: [ReadonlySet<string>, Dispatch<SetStateAction<ReadonlySet<string>>>],
  keepOpen: (id: string) => void,
) {
  const [notes, setNotes] = useState<ReadonlyMap<string, string>>(new Map());
  const [partly, setPartly] = useState<{ sent: number; lost: string[] } | null>(null);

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

  /**
   * What a try that did not work leaves. `text` is what the card says when the question is still to be answered,
   * `unsure` what it says when the board cannot be asked what is true.
   */
  const failed = useCallback(
    async (entry: Entry, error: unknown, text: string, unsure: string = NOTES.unsure): Promise<Sent> => {
      const close = (words: string) => change((m, now) => closed(m, entry.id, words, now));
      if (statusOf(error) === 403) {
        close(NOTES.noRight);
        return 'over';
      }
      // the row says what is true
      if (unknown(error)) {
        try {
          const why = whyOver(await rowOf(entry));
          if (why) {
            close(why);
            return 'over';
          }
        } catch {
          note(entry.id, unsure);
          return 'lost';
        }
      }
      note(entry.id, text);
      return 'lost';
    },
    [change, note],
  );

  /** Sends one answer. */
  const send = useCallback(
    async (entry: Entry, body: AnswerBody, words: string, fromAll: boolean): Promise<Sent> => {
      clear(entry.id);
      try {
        const row = await questionsApi.answer(entry.id, body);
        const endsAt = row.undoEndsAt ?? Date.now() + UNDO_MS;
        change((m, now) => answered(m, lineOf(entry, words, endsAt, fromAll), now));
        return 'sent';
      } catch (error) {
        return failed(entry, error, entry.options.length === 0 ? NOTES.failedText : NOTES.failed);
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
      let sent = 0;
      for (const entry of rows) {
        const choice = suggestionOf(entry);
        if (!choice) continue;
        const how = await send(entry, { key: choice.key }, choice.label, true);
        if (how === 'sent') sent += 1;
        if (how === 'lost') lost.push(entry.id);
      }
      onItsWay(ids, false);
      if (lost.length === 0) return;
      // back like after Undo: in front when nobody is there
      change((m, now) => (m.front === null ? bring(m, lost[0], order, now) : m));
      if (sent > 0) setPartly({ sent, lost });
    },
    [send, onItsWay, change, order],
  );

  const later = useCallback(
    async (entry: Entry) => {
      const { id } = entry;
      clear(id);
      change((m, now) => putOff(m, id, now + LATER_MS));
      try {
        const row = await questionsApi.later(id);
        const at = row.remindAt;
        if (at) change((m) => reminds(m, id, Date.parse(at)));
      } catch (error) {
        // it comes forward again to say so, unless that takes a field from under the hands
        const typing = writingOnCard();
        change((m, now) => {
          if (!m.later[id]) return m;
          // a refusal has to be said, so it comes forward all the same
          const stays = typing && m.front !== null && statusOf(error) !== 403;
          return stays ? rejoin(m, id, order) : bring(m, id, order, now);
        });
        await failed(entry, error, NOTES.notPutOff, NOTES.notPutOff);
      }
    },
    [change, clear, failed, order],
  );

  const undo = useCallback(
    async (id: string) => {
      try {
        await questionsApi.undo(id);
        // open again, though the last reading of the board may not list it yet
        keepOpen(id);
        change((m, now) => undone(m, id, order, now), id);
      } catch (error) {
        // the board no longer holds it: it is sent
        if (statusOf(error) === 409) change((m) => sentForGood(m, id));
        else change((m) => ({ ...m, lines: m.lines.map((l) => (l.id === id ? { ...l, failed: true } : l)) }));
      }
    },
    [change, order, keepOpen],
  );

  return { sending, notes, partly, answer, sendAll, later, undo, clearPartly: setPartly };
}

/** Reads why the one in front is over, for its card to say. */
function useWhyOver(
  model: Model,
  entries: ReadonlyMap<string, Entry>,
  change: ReturnType<typeof useModel>['change'],
  keepOpen: (id: string) => void,
) {
  const [again, setAgain] = useState(0);
  const asked = model.ended && !model.ended.words && !model.ended.failed ? model.ended.id : null;
  const known = useRef(entries);
  known.current = entries;
  useEffect(() => {
    const entry = asked ? known.current.get(asked) : undefined;
    if (!entry) return;
    rowOf(entry).then(
      (row) => {
        const why = whyOver(row);
        if (why) return change((m, now) => ended(m, entry.id, why, now));
        // still open: the last reading of the board was behind
        keepOpen(entry.id);
        change((m) => reopened(m, entry.id), entry.id);
      },
      () => change((m, now) => endedUnread(m, entry.id, now)),
    );
  }, [asked, again, change, keepOpen]);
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
export function useCall({ snapshot, offline, away, elsewhere, dragging, open }: CallProps) {
  const [onTheWay, setOnTheWay] = useState<ReadonlySet<string>>(new Set());
  const [takenBack, keepOpen] = useForAWhile(UNLISTED_MS);
  const unlisted = useMemo(() => new Set([...onTheWay, ...takenBack]), [onTheWay, takenBack]);
  const { given, entries, news, holding } = useGiven({ snapshot, away, elsewhere, dragging, unlisted });
  const { model, now, change } = useModel(given, snapshot !== null, elsewhere);
  const order = useMemo(() => given.open.map((q) => q.id), [given]);
  const board = useBoard(change, order, [onTheWay, setOnTheWay], keepOpen);
  const retryRead = useWhyOver(model, entries, change, keepOpen);
  const tags = useNewsTags(news);

  const chimed = useRef(model.chime);
  useEffect(() => {
    // a sound that cannot play is no fault of the call
    if (model.chime > chimed.current) ring().catch(() => undefined);
    chimed.current = model.chime;
  }, [model.chime]);

  /** Answered here though the last reading of the board may still ask it. */
  const justAnswered = useMemo(
    () => new Set([...model.lines.map((l) => l.id), ...board.sending]),
    [model.lines, board.sending],
  );
  const around: Shown = {
    entries,
    now,
    quiet: given.quiet,
    offline,
    sending: board.sending,
    notes: board.notes,
    partly: board.partly,
    busy: given.busy,
    stillAsked: (snapshot?.questions ?? []).some((q) => !justAnswered.has(q.id)),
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
    later: (id) => {
      const entry = entries.get(id);
      if (entry) void board.later(entry);
    },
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
    tryAgain: () => {
      for (const id of stillLost(model, board.partly?.lost ?? [])) {
        const entry = entries.get(id);
        const choice = entry ? suggestionOf(entry) : undefined;
        if (entry && choice) void board.answer(entry, { key: choice.key }, choice.label);
      }
    },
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
  /** Whether all the board asks was put off here: then there is nothing "Your turn" could answer in its place. */
  const onlyPutOff = (snapshot?.questions ?? []).every((q) => model.later[q.id] !== undefined);
  const quiet = given.quiet;
  const putOffIds = useMemo(() => new Set(Object.keys(model.later)), [model.later]);
  return { view, panel, actions, cards, takeCard, answeredHere, justAnswered, onlyPutOff, putOffIds, holding, quiet };
}
