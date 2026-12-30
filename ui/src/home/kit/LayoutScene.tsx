/**
 * `?home=1&kit=1&state=layouts.<part>.<state>`: Home on the design's sample board, led to that state by the clicks a
 * person would make. The settings it changes are put back when the page goes.
 */
import { useEffect, useRef } from 'react';
import type { AxiosAdapter, AxiosResponse, InternalAxiosRequestConfig } from 'axios';
import { client } from '../../api/client';
import HomeApp from '../HomeApp';
import { SETTINGS_KEY } from '../settings';
import { LAYOUT_STATES, PROPOSAL, type LayoutState, type Page } from './layoutStates';

const reply = (config: InternalAxiosRequestConfig, data: unknown, status = 200): AxiosResponse => ({
  data,
  status,
  statusText: '',
  headers: {},
  config,
});

const refuse = (config: InternalAxiosRequestConfig, detail: string, status: number) =>
  Promise.reject(Object.assign(new Error(detail), { response: reply(config, { detail }, status) }));

/** Answers Home's reading and the wish as the state says. */
const serverOf = (state: LayoutState): AxiosAdapter => {
  const answers = {
    layout: (config: InternalAxiosRequestConfig) => Promise.resolve(reply(config, PROPOSAL)),
    never: () => new Promise<AxiosResponse>(() => undefined),
    not_possible: (config: InternalAxiosRequestConfig) =>
      refuse(config, 'Home has no calendar widget. Nothing changed.', 422),
    ai_failed: (config: InternalAxiosRequestConfig) => refuse(config, "Claude didn't answer. Nothing changed.", 502),
  };
  return (config) => {
    if (config.url !== '/api/home/wish') return Promise.resolve(reply(config, state.snapshot));
    if (config.method === 'post') return answers[state.wish ?? 'never'](config);
    return Promise.resolve(reply(config, { ready: !state.noAccount, message: state.noAccount ?? '' }));
  };
};

/** How long a step waits for what it clicks. */
const TRIES = 200;

const pageOf = (live: () => boolean): Page => {
  const find = async (selector: string): Promise<HTMLElement> => {
    for (let tried = 0; tried < TRIES && live(); tried += 1) {
      const found = document.querySelector<HTMLElement>(selector);
      if (found) return found;
      await new Promise((done) => setTimeout(done, 10));
    }
    throw new Error(`The state never showed ${selector}`);
  };
  return {
    find,
    click: async (selector) => (await find(selector)).click(),
    type: async (selector, text) => {
      const field = (await find(selector)) as HTMLInputElement;
      // as a person types: React reads the value through the element's own setter
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, text);
      field.dispatchEvent(new Event('input', { bubbles: true }));
    },
  };
};

/** What is set up now; React may render a page twice before it keeps one. */
let prepared: { state: LayoutState; back: () => void } | null = null;

/** Sets what the state needs before Home reads anything; returns how to put it back. */
function set(state: LayoutState): () => void {
  if (prepared?.state === state) return prepared.back;
  prepared?.back();
  const { adapter } = client.defaults;
  const clock = Date.now;
  const kept = localStorage.getItem(SETTINGS_KEY);
  const write = Storage.prototype.setItem;
  client.defaults.adapter = serverOf(state);
  const behind = new Date(2026, 9, 14, ...state.time).getTime() - clock();
  Date.now = () => clock() + behind;
  localStorage.setItem(
    SETTINGS_KEY,
    JSON.stringify({ version: 1, days: 7, movement: 'full', project: null, ...state.settings }),
  );
  if (state.unsaved) {
    Storage.prototype.setItem = () => {
      throw new Error('full');
    };
  }
  const back = () => {
    prepared = null;
    client.defaults.adapter = adapter;
    Date.now = clock;
    Storage.prototype.setItem = write;
    if (kept === null) localStorage.removeItem(SETTINGS_KEY);
    else localStorage.setItem(SETTINGS_KEY, kept);
  };
  prepared = { state, back };
  return back;
}

/** Home in one state of the ready layouts. */
function Opened({ state }: { state: LayoutState }) {
  const back = useRef<(() => void) | null>(null);
  const shown = useRef(false);
  // before Home's first render reads the settings and the clock
  back.current ??= set(state);
  useEffect(() => {
    let live = true;
    // a moment later, so that React running the effect twice does not click twice
    const start = setTimeout(() => void state.play(pageOf(() => live)));
    return () => {
      live = false;
      clearTimeout(start);
    };
  }, [state]);
  useEffect(() => {
    shown.current = true;
    return () => {
      shown.current = false;
      // only when the page is gone for good, not while React mounts it again
      queueMicrotask(() => !shown.current && back.current?.());
    };
  }, []);
  return <HomeApp movement="still" sample scene={{ mode: 'closed', layout: state.layout }} />;
}

/** One state of the design by its name. */
export function LayoutScene({ id }: { id: string }) {
  const state = LAYOUT_STATES[id];
  if (!state) return <p>No state has this name.</p>;
  return <Opened state={state} />;
}
