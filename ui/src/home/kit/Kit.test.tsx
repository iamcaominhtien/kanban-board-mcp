// @vitest-environment jsdom
/** Every state of the design for the shelf's widgets is opened once on the kit page, and its words are looked for. */
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clock } from '../widgets/format';
import Kit from './Kit';
import { STATES } from './states';
import { MORE_STATES } from './statesMore';

vi.mock('../../hooks/useBackendStatus', () => ({ useBackendStatus: () => ({ status: 'ready' }) }));

// the UI's own CI job checks out ui/ alone: there the design folder is absent and only the check against it cannot run
const found = import.meta.glob<{ id: string; tickets: string[]; words: string }[]>(
  '../../../../design/detail/states.json',
  { eager: true, import: 'default' },
);
const rows = Object.values(found)[0]?.filter((r) => r.tickets.includes('B7a') || r.tickets.includes('B7b'));
const wordsOf = new Map(rows?.map((r) => [r.id, r.words.split(' | ')]));

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const ALL = [...STATES, ...MORE_STATES];

const said = () =>
  [
    document.querySelector('.kit-tile')?.textContent,
    ...[...document.querySelectorAll('.kit-tile [aria-label]')].map((e) => e.getAttribute('aria-label')),
    ...[...document.querySelectorAll<HTMLInputElement>('.kit-tile input')].map((e) => e.value),
  ]
    .join(' | ')
    .replace(/\u00a0/g, ' ');

// the design writes 24-hour times; the page follows this computer
const shown = (words: string) =>
  words.replace(/\b(\d\d):(\d\d)\b/g, (_, h, m) => clock(new Date(2026, 9, 14, Number(h), Number(m)).toISOString()));

describe('the states of the widgets', () => {
  it.runIf(rows)('are all on the kit page, and nothing else', () => {
    expect(ALL.map((s) => s.id).sort()).toEqual(rows.map((r) => r.id).sort());
  });

  it.each(ALL.map((s) => s.id))('%s', async (id) => {
    render(<Kit only={id} />);
    // twice: what an effect starts is timed once the first act has drawn it
    await act(() => vi.advanceTimersByTimeAsync(500));
    await act(() => vi.advanceTimersByTimeAsync(500));
    expect(document.querySelectorAll('.kit-tile section')).toHaveLength(1);
    for (const words of wordsOf.get(id) ?? []) expect(said()).toContain(shown(words));
  });
});
