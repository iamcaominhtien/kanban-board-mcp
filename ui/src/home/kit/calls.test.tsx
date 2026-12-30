// @vitest-environment jsdom
/** One test for each `call.*` state of design/detail/states.json: the kit page opens it and its words are looked for. */
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Kit from './Kit';
import { CALL_STATES } from './callStates';

vi.mock('../../hooks/useBackendStatus', () => ({ useBackendStatus: () => ({ status: 'ready' }) }));

// the UI's own CI job checks out ui/ alone: there the design folder is absent and only the check against it cannot run
const found = import.meta.glob<{ id: string; words: string }[]>('../../../../design/detail/states.json', {
  eager: true,
  import: 'default',
});
const rows = Object.values(found)[0]?.filter((r) => r.id.startsWith('call.'));
const wordsOf = new Map(rows?.map((r) => [r.id, r.words.split(' | ')]));

// what the design page writes for its reader, or draws around the call to set the scene
const NOTES = new Set([
  'The call comes when you finish typing',
  'The call comes when you drop the widget',
  'No scene and no sound: Your turn counts it',
  'It counts in “3 done today” of Your turn',
  'New ticket title',
]);
// what "Your turn" says beside the call, in the design's sample words: that widget's own tests cover it
const WIDGET: Record<string, string> = {
  'call.caller.quiet': 'Nothing waits for you',
  'call.caller.silent': 'waiting for your answer',
};

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const IDS = Object.keys(CALL_STATES).map((id) => `call.${id}`);

const said = () =>
  [
    document.body.textContent,
    ...[...document.querySelectorAll('[aria-label]')].map((e) => e.getAttribute('aria-label')),
    ...[...document.querySelectorAll<HTMLInputElement>('input, textarea')].map((e) => e.value),
  ]
    .join(' | ')
    .replace(/\u00a0/g, ' ');

async function open(id: string) {
  render(<Kit only={id} />);
  await act(() => vi.advanceTimersByTimeAsync(500));
  await act(() => vi.advanceTimersByTimeAsync(500));
}

describe('the states of the call', () => {
  it.runIf(rows)('are all on the kit page, and nothing else', () => {
    expect([...IDS].sort()).toEqual(rows!.map((r) => r.id).sort());
  });

  it.each(IDS)('%s', async (id) => {
    await open(id);
    const text = said();
    const missing = (wordsOf.get(id) ?? []).filter((w) => !NOTES.has(w) && WIDGET[id] !== w && !text.includes(w));
    expect(missing).toEqual([]);
  });

  it.each(['call.caller.loading', 'call.caller.read_failed'])('%s shows the note and no question yet', async (id) => {
    await open(id);
    expect(document.body.textContent).not.toContain('Try once more');
    expect(document.querySelector<HTMLElement>('.call-scroll')?.hidden).toBe(true);
  });

  it('names the whole team in the box of many answers', async () => {
    await open('call.take_all.sent_many');
    expect(document.querySelector('.call-sent .call-item b')?.textContent).toBe('PM, Frontend team');
  });
});
