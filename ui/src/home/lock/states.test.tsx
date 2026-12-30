// @vitest-environment jsdom
/** Every state the design names for this screen is opened once on the kit page, and its words are looked for. */
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Kit from '../kit/Kit';
import { LOCK_PAGES, LOCK_PANELS } from '../kit/lockStates';
import { timeOf } from './words';

vi.mock('../../hooks/useBackendStatus', () => ({ useBackendStatus: () => ({ status: 'ready' }) }));

// the UI's own CI job checks out ui/ alone: there the design folder is absent and only the check against it cannot run
const found = import.meta.glob<{ id: string; tickets: string[] }[]>('../../../../design/detail/states.json', {
  eager: true,
  import: 'default',
});
const rows = Object.values(found)[0]?.filter((r) => r.tickets.includes('B11'));

const ALL = [
  ...Object.keys(LOCK_PAGES).map((s) => `lock.page.${s}`),
  ...Object.keys(LOCK_PANELS).map((s) => `lock.settings.${s}`),
];

/** What each state says that tells it from the others. */
const SAYS: Readonly<Record<string, string[]>> = {
  'lock.page.board': ['In progress', 'Import retries after a dropped connection', 'to answer'],
  'lock.page.board_hidden': ['KAN-145'],
  'lock.page.asks': [
    'PM, Frontend team asks',
    'Leave the note about hidden tickets for 5.13, or try once more?',
    'Unlock to answer. Home opens on it.',
    'KAN-208 waits',
    'KAN-207 waits',
    'ready to read',
    'Waits for you',
  ],
  'lock.page.asks_hidden': ['PM, Frontend team waits'],
  'lock.page.asks_many': ['+5 wait'],
  'lock.page.rest': ['Nobody is working', 'Nothing waits for you', 'next run tomorrow at', 'done today'],
  'lock.page.offline': ['as of'],
  'lock.page.loading': ['Reading the board…'],
  'lock.page.failed': ["Couldn't read the board."],
  'lock.page.empty': ['This project has no tickets.'],
  'lock.page.vi': ['Thanh lọc giữ nguyên trạng thái'],
  'lock.settings.board': ['Lock screen', 'What it shows', 'Ticket titles', 'You can look, but not click.'],
  'lock.settings.numbers': ['Only counts: nothing about one ticket.'],
  'lock.settings.picture': ['Only the painting and the clock.'],
  'lock.settings.hidden': ['Cards keep the ticket number, who works on it and how far it is.'],
  'lock.settings.full': ['Six widgets is the most: hide one to add another.', 'No room'],
  'lock.settings.saving': ['Saving…'],
  'lock.settings.failed': ["Couldn't save the lock screen settings.", 'Try again'],
  'lock.settings.offline': ['Not connected. Trying again. Changes are off until then.'],
  'lock.settings.changed': ['Changed on another computer just now.'],
};

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('the states of the lock screen', () => {
  it.runIf(rows)('are all on the kit page', () => {
    expect([...ALL].sort()).toEqual(rows?.map((r) => r.id).sort());
  });

  it.each(ALL)('%s', async (id) => {
    render(<Kit only={id} />);
    await act(() => vi.advanceTimersByTimeAsync(500));
    await act(() => vi.advanceTimersByTimeAsync(500));
    const screen = document.querySelector('main');
    expect(screen).not.toBeNull();
    for (const words of SAYS[id] ?? []) expect(screen?.textContent).toContain(words);
    if (id === 'lock.page.minute')
      expect(screen?.textContent).toContain(timeOf(new Date(2026, 9, 14, 14, 33).getTime()));
    if (id.startsWith('lock.page.'))
      expect(screen?.querySelectorAll('button, a[href], input, [tabindex]')).toHaveLength(0);
    if (id.endsWith('_hidden')) expect(screen?.outerHTML).not.toContain('Import retries');
  });
});
