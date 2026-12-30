/**
 * The Log tab's filters on the address (`?proj=…&aiteam=log&member=…&log_ticket=KAN-1&entry=…`), and the days of the
 * "Which days" list. The ticket is `log_ticket`: the app opens the ticket window on `?ticket=`.
 */
import type { Ending, LogFilters } from '../../api/aiLog';

export interface LogState {
  filters: LogFilters;
  entry: string | null;
  /** The number of the wrong entry that "Show it" opened. */
  wrong?: number;
}

const NAMES = ['member', 'action', 'result', 'since', 'until', 'entry', 'log_ticket', 'wrong'] as const;
const ENDINGS: ReadonlySet<string> = new Set(['done', 'refused', 'failed', 'undone', 'at_work']);

/** The filters and the open entry of an address; what is not valid is left out. */
export function readLogState(search: string): LogState {
  const q = new URLSearchParams(search);
  const get = (name: string) => q.get(name) || undefined;
  const result = get('result');
  const date = (name: string) => {
    const value = get(name);
    return value && !Number.isNaN(Date.parse(value)) ? value : undefined;
  };
  return {
    filters: {
      member: get('member'),
      action: get('action'),
      result: result && ENDINGS.has(result) ? (result as Ending) : undefined,
      ticket: get('log_ticket'),
      since: date('since'),
      until: date('until'),
    },
    entry: get('entry') ?? null,
    wrong: Number(get('wrong')) || undefined,
  };
}

/** The address that opens the Log tab of this project on this state. */
export function buildLogLink(projectId: string, state: LogState, base: { href: string } = window.location): string {
  const url = new URL(base.href);
  for (const name of NAMES) url.searchParams.delete(name);
  url.searchParams.set('proj', projectId);
  url.searchParams.set('aiteam', 'log');
  const { ticket, ...rest } = state.filters;
  const more = { log_ticket: ticket, entry: state.entry ?? undefined, wrong: state.wrong?.toString() };
  for (const [name, value] of Object.entries({ ...rest, ...more })) if (value) url.searchParams.set(name, value);
  return url.toString();
}

/** Keep the address in step with the tab; null takes its names off. */
export function syncLogAddress(projectId: string, state: LogState | null): void {
  try {
    let next: string;
    if (state) next = buildLogLink(projectId, state);
    else {
      const url = new URL(window.location.href);
      if (url.searchParams.get('aiteam') !== 'log') return;
      for (const name of [...NAMES, 'aiteam']) url.searchParams.delete(name);
      next = url.toString();
    }
    if (next !== window.location.href) window.history.replaceState(window.history.state, '', next);
  } catch {
    /* an address that cannot be written: the tab still works */
  }
}

export type Days = '' | 'today' | 'yesterday' | '7' | '30' | 'one' | 'range';

export const DAYS: [Days, string][] = [
  ['', 'All days'],
  ['today', 'Today'],
  ['yesterday', 'Yesterday'],
  ['7', 'Last 7 days'],
  ['30', 'Last 30 days'],
  ['one', 'One day'],
];

/** Midnight of the person's clock, `back` days before `now`. */
function midnight(now: Date, back: number): string {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - back).toISOString();
}

/** The range of a choice of days. `day` (`2026-10-13`) for "One day". */
export function rangeOf(days: Days, day = '', now = new Date()): { since?: string; until?: string } {
  if (days === 'today') return { since: midnight(now, 0) };
  if (days === 'yesterday') return { since: midnight(now, 1), until: midnight(now, 0) };
  if (days === '7' || days === '30') return { since: midnight(now, Number(days) - 1) };
  if (days === 'one' && day) {
    const [y, m, d] = day.split('-').map(Number);
    return { since: new Date(y, m - 1, d).toISOString(), until: new Date(y, m - 1, d + 1).toISOString() };
  }
  return {};
}

/** Which choice gives this range. */
export function daysOf(filters: LogFilters, now = new Date()): Days {
  if (!filters.since && !filters.until) return '';
  for (const [days] of DAYS) {
    if (days === '' || days === 'one') continue;
    const range = rangeOf(days, '', now);
    if (range.since === filters.since && range.until === filters.until) return days;
  }
  const one = rangeOf('one', dayValue(filters.since), now);
  return one.since === filters.since && one.until === filters.until ? 'one' : 'range';
}

/** A range no choice of days gives, in words: an address can ask for any two moments. */
export function rangeWords({ since, until }: LogFilters): string {
  const words = (iso: string) => {
    const at = new Date(iso);
    const day = `${at.getDate()} ${at.toLocaleDateString('en-GB', { month: 'long' })}`;
    const clock = at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    return clock === '00:00' ? day : `${day}, ${clock}`;
  };
  if (since && until) return `${words(since)} to ${words(until)}`;
  if (since) return `Since ${words(since)}`;
  return until ? `Before ${words(until)}` : '';
}

/** The day of an instant for a date field (`2026-10-13`), in the person's clock. */
export function dayValue(iso: string | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

/** A whole ticket key, so that the list searches while it is typed. */
export const WHOLE_KEY = /^[A-Za-z][A-Za-z0-9]*-\d+$/;
