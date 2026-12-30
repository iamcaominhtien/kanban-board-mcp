/**
 * Reads `GET /api/home` and keeps it fresh: on every event of the server, and every few seconds in case an event was
 * lost. An answer that did not change changes nothing on the page, so nothing is drawn again. A hidden page reads
 * nothing.
 */
import camelcaseKeys from 'camelcase-keys';
import { useCallback, useEffect, useRef, useState } from 'react';
import { actorHeaderValue } from '../api/actorHeader';
import { client } from '../api/client';
import { resolveOrigin } from '../api/resolveOrigin';
import { Answers } from './characters/answers';
import type { Pace } from './desktop/view';
import type { HomeSnapshot, Period } from './types';

/** How often the page asks when no event says anything changed. */
export const POLL_MS = 5000;
/** How often Home asks while windows cover it behind the desktop. */
export const SLOW_MS = 60_000;
/** A server that does not answer in this time is not there. */
const TIMEOUT_MS = 4000;
/** A burst of events asks once. */
const BURST_MS = 150;
const RECONNECT_MS = 3000;
/** How old an answer read for another screen may be: a little less than the time between two questions. */
const SHARED_MS = POLL_MS - 500;

export interface Reading {
  data: HomeSnapshot | null;
  /**
   * `failed`: nothing could be read. `offline`: what is shown is the last answer, and `since` says when it was given.
   */
  state: 'loading' | 'ready' | 'failed' | 'offline';
  /** The time of the last good answer. */
  since: number | null;
  retry: () => void;
  /** Tells of the answers that changed nothing. */
  answers: Answers;
}

interface Question {
  project: string | null;
  days: Period;
  /** Set after an absence: the answer then says what changed since. */
  since?: string;
}

const statusOf = (error: unknown): number | undefined =>
  (error as { response?: { status?: number } } | null)?.response?.status;

/** A 200 from something that is not this server (a sign-in page of a network, a proxy's page) is no answer. */
export function isBoard(data: unknown): data is HomeSnapshot {
  const answer = data as Partial<HomeSnapshot> | null;
  return Array.isArray(answer?.columns) && Array.isArray(answer?.projects);
}

type Shown = Omit<Reading, 'retry' | 'answers'>;
type Show = (next: (shown: Shown) => Shown) => void;

/** What is shown after an answer said "not changed": only a state that said something else changes. */
const unchanged =
  (since: number) =>
  (shown: Shown): Shown =>
    shown.state === 'ready' ? shown : { ...shown, state: 'ready', since };

/** What is shown after no answer came: the last one, said to be old, or that there is none. */
const unanswered =
  (good: number | null) =>
  (shown: Shown): Shown => {
    const state = shown.data ? 'offline' : 'failed';
    return shown.state === state ? shown : { ...shown, state, since: good ?? shown.since };
  };

/** Calls `onEvent` for every event of the server, and connects again when the line drops. Returns how to stop. */
function onEvents(onEvent: () => void): () => void {
  if (typeof EventSource === 'undefined') return () => undefined;
  let live = true;
  let reconnect: ReturnType<typeof setTimeout> | undefined;
  let events: EventSource;
  const connect = () => {
    if (!live) return;
    events = new EventSource(`${resolveOrigin()}/events`);
    events.onmessage = onEvent;
    events.onopen = onEvent;
    events.onerror = () => {
      events.close();
      onEvent();
      reconnect = setTimeout(connect, RECONNECT_MS);
    };
  };
  connect();
  return () => {
    live = false;
    clearTimeout(reconnect);
    events.close();
  };
}

interface Asked extends Question {
  etag: string;
  /** When this page last heard that something changed. */
  heard: number;
  slow: boolean;
}

interface Answered {
  status: number;
  etag: string;
  data: HomeSnapshot | null;
}

/** Asks the server. */
async function askServer({ project, days, since, etag }: Asked): Promise<Answered> {
  const response = await client.get<HomeSnapshot>('/api/home', {
    params: { project: project ?? undefined, days, since },
    headers: etag ? { 'If-None-Match': etag } : {},
    validateStatus: (status) => status === 200 || status === 304,
    timeout: TIMEOUT_MS,
  });
  const answered = String(response.headers.etag ?? '');
  return { status: response.status, etag: answered, data: response.status === 200 ? response.data : null };
}

/** Asks through the app, which asks the server once for all screens that ask the same. */
async function askApp({ project, days, since, etag, heard, slow }: Asked): Promise<Answered> {
  const answer = await window.electronAPI?.homeScreens?.read({
    params: { project: project ?? undefined, days, since },
    etag,
    since: heard,
    maxAge: slow ? SLOW_MS : SHARED_MS,
    actor: actorHeaderValue(),
  });
  if (answer?.status !== 200 && answer?.status !== 304) {
    throw Object.assign(new Error('the board was not read'), { response: { status: answer?.status } });
  }
  const data = answer.body ? (camelcaseKeys(JSON.parse(answer.body), { deep: true }) as HomeSnapshot) : null;
  return { status: answer.status, etag: answer.etag, data };
}

/** A page behind the desktop reads through the app. */
const reader = () => (new URLSearchParams(window.location.search).has('screen') ? askApp : askServer);

/**
 * Asks one question once, then again and again until stopped.
 * @param question - The project and the period.
 * @param set - Takes what is now to show.
 * @param gone - Called when the asked project is not there any more.
 * @param answers - Told of each answer that changed nothing.
 * @param pace - How often to ask now: as always, once a minute, or not at all.
 * @returns `ask` reads again at once, forgetting the last answer's tag; `wake` reads if the pace allows it; `stop`
 *   ends it.
 */
function watch({ project, days, since }: Question, set: Show, gone: () => void, answers: Answers, pace: () => Pace) {
  let live = true;
  let running = false;
  let again = false;
  let etag = '';
  let good: number | null = null;
  let burst: ReturnType<typeof setTimeout> | undefined;
  let heard = 0;
  const get = reader();

  async function once() {
    try {
      const response = await get({ project, days, since, etag, heard, slow: pace() === 'slow' });
      if (!live) return;
      if (response.status === 200 && !isBoard(response.data)) {
        etag = '';
        return set(unanswered(good));
      }
      const at = Date.now();
      good = at;
      if (response.status !== 200) {
        set(unchanged(at));
        return answers.unchanged();
      }
      etag = response.etag;
      set(() => ({ data: response.data, state: 'ready', since: at }));
    } catch (error) {
      if (!live) return;
      if (project && statusOf(error) === 404) {
        // the old board goes with its project: kept, it would name that project as Home's own again
        set(() => ({ data: null, state: 'loading', since: null }));
        return gone();
      }
      etag = '';
      set(unanswered(good));
    }
  }

  let asked = 0;
  /** Whether it is time to ask: never while resting, once a minute while slow. */
  const due = () => {
    const now = pace();
    return now === 'live' || (now === 'slow' && Date.now() - asked >= SLOW_MS);
  };

  async function read() {
    if (!live || document.visibilityState === 'hidden') return;
    if (running) {
      again = true;
      return;
    }
    running = true;
    do {
      again = false;
      asked = Date.now();
      await once();
    } while (again && live);
    running = false;
  }

  const soon = () => {
    heard = Date.now();
    clearTimeout(burst);
    burst = setTimeout(() => due() && void read(), BURST_MS);
  };
  const seen = () => void read();
  const tick = () => due() && void read();
  document.addEventListener('visibilitychange', seen);
  const poll = setInterval(tick, POLL_MS);
  // also at rest: a page opened while Home is paused (a screen just plugged in) still shows the board
  void read();
  const stopEvents = onEvents(soon);

  return {
    ask: () => {
      etag = '';
      heard = Date.now();
      void read();
    },
    wake: seen,
    stop: () => {
      live = false;
      clearInterval(poll);
      clearTimeout(burst);
      stopEvents();
      document.removeEventListener('visibilitychange', seen);
    },
  };
}

/**
 * The board Home shows.
 * @param question - The project (`null`: the server picks) and the period.
 * @param ready - False while the desktop app is still starting its server.
 * @param onGone - Called when the asked project is not there any more.
 * @param pace - `slow` while windows cover Home behind the desktop, `rest` while locked or paused.
 */
export function useSnapshot(
  { project, days, since }: Question,
  ready: boolean,
  onGone: () => void,
  pace: Pace = 'live',
): Reading {
  const [reading, setReading] = useState<Shown>({ data: null, state: 'loading', since: null });
  const ask = useRef<() => void>(() => undefined);
  const gone = useRef(onGone);
  gone.current = onGone;
  const [answers] = useState(() => new Answers());
  const paceNow = useRef(pace);
  paceNow.current = pace;
  const wake = useRef<() => void>(() => undefined);

  useEffect(() => {
    if (!ready) return undefined;
    const watching = watch(
      { project, days, since },
      setReading,
      () => gone.current(),
      answers,
      () => paceNow.current,
    );
    ask.current = watching.ask;
    wake.current = watching.wake;
    return watching.stop;
  }, [project, days, since, ready, answers]);

  // shown again, or unlocked: the present state at once
  const before = useRef(pace);
  useEffect(() => {
    if (pace === 'live' && before.current !== 'live') wake.current();
    before.current = pace;
  }, [pace]);

  const retry = useCallback(() => {
    setReading((r) => (r.state === 'failed' ? { ...r, state: 'loading' } : r));
    ask.current();
  }, []);

  return { ...reading, retry, answers };
}
