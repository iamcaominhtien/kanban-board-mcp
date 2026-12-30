// @vitest-environment jsdom
/** One test for each `call.*` state of design/detail/states.json: the kit page opens it and its words are looked for. */
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CallStage, type CallActions } from '../call/CallStage';
import type { CallView } from '../call/view';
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

// the window the design is drawn in: a smaller one shows fewer cards of its board
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('innerWidth', 1600);
  vi.stubGlobal('innerHeight', 1000);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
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

  it.each(['call.toString', 'call.constructor', 'call.nothing'])('%s is no state', async (id) => {
    await open(id);
    expect(document.body.textContent).toContain('No state has this name.');
  });

  it.each(['call.caller.loading', 'call.caller.read_failed'])('%s shows the note and no question yet', async (id) => {
    await open(id);
    expect(document.body.textContent).not.toContain('Try once more');
    // the room of the question stays, empty
    expect(document.querySelector('.call-scroll')?.textContent).toBe('');
  });

  it('names the whole team in the box of many answers', async () => {
    await open('call.take_all.sent_many');
    expect(document.querySelector('.call-sent .call-item b')?.textContent).toBe('PM, Frontend team');
  });
});

/** The call alone on the design's window, 1600×1000. */
function stage(view: CallView) {
  const actions = new Proxy({}, { get: () => () => undefined }) as CallActions;
  const room = { width: 1600, height: 1000, head: 158 };
  render(<CallStage view={view} panel={null} room={room} actions={actions} />);
}

const viewOf = (id: string): CallView => CALL_STATES[id]().view;

describe('where the call stands, as on its page', () => {
  const box = () => document.querySelector<HTMLElement>('.call-sent')!;
  const rows = () => box().querySelector<HTMLElement>('.call-rows')!;

  it('gives the box of many answers its full rows and its seconds while nobody stands', () => {
    stage(viewOf('take_all.sent_many'));
    expect(box().style.top).toBe('96px');
    expect(box().textContent).toContain('Undo within');
    expect(rows().style.maxHeight).toBe('');
  });

  it('keeps those rows low while a question stands under them', () => {
    stage({ ...viewOf('take_all.sent_many'), card: viewOf('take_all.offered').card });
    expect(box().textContent).not.toContain('Undo within');
    expect(rows().style.maxHeight).toBe('196px');
  });

  it('puts the line of those put off first in the column of answers while a card stands', () => {
    stage(viewOf('take_all.one_later'));
    const foot = document.querySelector<HTMLElement>('.call-foot')!;
    expect([foot.style.left, foot.style.top]).toEqual(['520px', '60px']);
  });

  it.each(['coming', 'held_typing', 'held_drag'])(
    'leaves "Your turn" counting while the caller is %s',
    async (state) => {
      await open(`call.caller.${state}`);
      expect(document.body.textContent).toContain('waiting for your answer');
    },
  );

  it('dims Home while the caller still runs in', async () => {
    await open('call.caller.coming');
    expect(document.querySelector('.call-dim:not(.is-off)')).not.toBeNull();
    expect(document.querySelector('.call-ask')).toBeNull();
  });

  it('spells the roles of those who wait', async () => {
    await open('call.row.all');
    expect(said()).toContain('Technical writer, Backend team');
    expect(said()).toContain('Tester, Backend team');
    expect(said()).toContain('Business analyst, Frontend team');
  });
});
