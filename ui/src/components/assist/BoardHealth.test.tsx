// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BoardRound, HealthConfig, HealthPanel, Insight } from '../../types/assist';
import { AiBoardContext, type AiBoardState } from '../ai/aiUi';
import { BoardHealthPanel, BoardHealthToast } from './BoardHealth';
import { dayText, everyText, fullRoundText, modelText, sidebarUnseen, whenText } from './roundText';

const api = vi.hoisted(() => ({
  runHealth: vi.fn(async () => ({})),
  healthSeen: vi.fn(async () => {}),
  snoozeAll: vi.fn(async () => {}),
  insight: vi.fn(async () => ({})),
  updateSettings: vi.fn(async () => ({})),
}));
const shown = vi.hoisted(() => ({
  panel: undefined as unknown,
  failed: null as Error | null,
  state: undefined as unknown,
  refetch: vi.fn(async () => ({})),
  event: undefined as ((data: string) => void) | undefined,
}));
const openTicket = vi.hoisted(() => vi.fn());

vi.mock('../../api/assist', () => ({
  assistApi: api,
  useHealth: () => ({ data: shown.panel, isError: !!shown.failed, error: shown.failed, refetch: shown.refetch }),
  useAssistState: () => ({ data: shown.state }),
}));
vi.mock('../../hooks/sseEvents', () => ({
  subscribeSSE: (listener: (data: string) => void) => {
    shown.event = listener;
    return () => {};
  },
}));
vi.mock('./AssistContext', () => ({
  useAssist: () => ({
    projectId: 'p1',
    projectName: 'Kanban Redesign',
    healthOpen: false,
    setHealthOpen: vi.fn(),
    onOpenTicket: openTicket,
  }),
}));

/** Wednesday 14 October, 08:12, in the time of this computer. */
const NOW = new Date(2026, 9, 14, 8, 12);
const at = (day: number, hour: number, minute = 0) => new Date(2026, 9, day, hour, minute).toISOString();

const cfg: HealthConfig = {
  time: '08:00',
  days: [0, 1, 2, 3, 4],
  stuckDays: 3,
  wipLimit: 3,
  maxInsights: 8,
  returnIfWorse: true,
  weekend: false,
  badgeToast: true,
  everyMinutes: 60,
  ai: true,
  model: 'haiku',
  effort: 'low',
};

const round = (over: Partial<BoardRound> = {}): BoardRound => ({
  id: 'full-2026-10-14-p1',
  kind: 'full',
  startedAt: at(14, 8),
  endedAt: at(14, 8),
  found: 1,
  new: 1,
  resolved: 0,
  ai: 'used',
  runId: null,
  error: null,
  ...over,
});

const finding: Insight = {
  id: 'i1',
  projectId: 'p1',
  kind: 'stuck',
  ticketId: 'KAN-128',
  title: 'Keep the width of a column',
  detail: 'Ha My has it. Nothing happened for 5 days.',
  data: {},
  score: 60,
  state: 'open',
  snoozedUntil: null,
  seen: false,
  draftId: null,
  createdAt: at(14, 8),
  updatedAt: at(14, 8),
};

const panel = (over: Partial<HealthPanel> = {}): HealthPanel => ({
  digest: {
    id: 'd1',
    day: '2026-10-14',
    createdAt: at(14, 8),
    cost: 0,
    tokens: 0,
    done: ['a', 'b', 'c'],
    inProgress: ['d'],
    blocked: [],
    text: 'Two sentences.',
    tickets: 1,
    stalePages: 2,
  },
  needsAction: [finding],
  snoozed: [],
  dismissed: [],
  unseen: 1,
  drafts: [],
  usesPlan: true,
  schedule: cfg,
  rounds: [round()],
  nextLook: at(14, 9),
  nextFull: at(15, 8),
  boardAi: 'Board AI',
  enabled: true,
  ...over,
});

const openAiTab = vi.fn();
const close = vi.fn();

function open(over: Partial<HealthPanel> = {}) {
  shown.panel = panel(over);
  const board = { projectId: 'p1', members: new Map(), settings: null, runsByTicket: new Map(), openAiTab };
  return render(
    <AiBoardContext.Provider value={board as unknown as AiBoardState}>
      <BoardHealthPanel onClose={close} />
    </AiBoardContext.Provider>,
  );
}

const text = () => screen.getByRole('dialog', { name: 'Board health' }).textContent ?? '';
const button = (name: string | RegExp) => screen.getByRole('button', { name });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  vi.setSystemTime(NOW);
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe('the Board health panel', () => {
  it('says when the board looked and looks next, the numbers and what it found', () => {
    open();
    expect(text()).toContain('Updated 08:00 today · Board AI · Kanban Redesign');
    expect(text()).toContain('Last round today at 08:00, with AI. Next look at 09:00, next round tomorrow at 08:00.');
    const numbers = screen.getByTestId('health-digest');
    expect(
      within(numbers)
        .getAllByRole('term')
        .map((t) => t.textContent),
    ).toEqual(['Done', 'In progress', 'Blocked', 'Docs pages out of date']);
    expect(
      within(numbers)
        .getAllByRole('definition')
        .map((d) => d.textContent),
    ).toEqual(['3', '1', '0', '2']);
    const row = screen.getByTestId('insight-stuck');
    expect(row.textContent).toContain('KAN-128 Keep the width of a column');
    expect(row.textContent).toContain('Ha My has it. Nothing happened for 5 days.');
    fireEvent.click(within(row).getByRole('button', { name: 'KAN-128' }));
    expect(openTicket).toHaveBeenCalledWith('KAN-128');
    fireEvent.click(button('Dismiss: Keep the width of a column'));
    expect(api.insight).toHaveBeenCalledWith('i1', 'dismiss');
    fireEvent.click(button('Snooze: Keep the width of a column'));
    fireEvent.click(screen.getByRole('menuitem', { name: '4 hours' }));
    expect(api.insight).toHaveBeenCalledWith('i1', 'snooze', 4);
    expect(document.activeElement?.textContent).not.toBe('Try again');
  });

  it('before the first round says when it comes', () => {
    open({ rounds: [], digest: null, needsAction: [], unseen: 0 });
    expect(text()).toContain('Not checked yet · Board AI · Kanban Redesign');
    expect(text()).toContain('No round yet. The first is tomorrow at 08:00.');
    expect(text()).toContain('Nothing to show yet');
    expect(text()).toContain('Press “Check the board now” when you do not want to wait.');
    expect(button('Needs action 0')).toBeTruthy();
  });

  it('before the first round still shows what a look found', () => {
    open({ rounds: [round({ kind: 'look', id: 'l1' })], digest: null });
    expect(text()).toContain('Updated 08:00 today');
    expect(text()).toContain('No round yet. The first is tomorrow at 08:00.');
    expect(screen.getByTestId('insight-stuck')).toBeTruthy();
    expect(text()).not.toContain('Nothing to show yet');
  });

  it('a look that found nothing leaves the first state as it was', () => {
    open({ rounds: [round({ kind: 'look', id: 'l1', found: 0 })], digest: null, needsAction: [] });
    expect(text()).toContain('Not checked yet');
    expect(text()).toContain('Nothing to show yet');
  });

  it.each([
    ['off', 'Last round today at 08:00, without AI: AI help is off.'],
    ['nothing_new', 'Last round today at 08:00, without AI: nothing was new.'],
  ] as const)('a round whose AI part was %s says so', (ai, line) => {
    open({ rounds: [round({ ai })] });
    expect(text()).toContain(`${line} Next look at 09:00, next round tomorrow at 08:00.`);
  });

  it('without an account says so and leads to the accounts', () => {
    open({ rounds: [round({ ai: 'not_ready' })] });
    expect(text()).toContain('No Claude account is connected, so I can only count.');
    expect(text()).toContain('Last round today at 08:00, without AI.');
    fireEvent.click(button('Connect an account'));
    expect(openAiTab).toHaveBeenCalledWith('accounts');
    expect(close).toHaveBeenCalled();
  });

  it('held back by the limit says when it is tried again', () => {
    open({ rounds: [round({ ai: 'limit' })] });
    expect(text()).toContain('Held back by your limit. I counted without AI. It is tried again tomorrow at 08:00.');
  });

  it('a failed AI part puts the focus on "Try again", which checks the board', async () => {
    open({ rounds: [round({ error: "The AI's answer could not be read." })] });
    expect(screen.getByRole('alert').textContent).toContain(
      "Couldn't finish the AI part of the round at 08:00. What I counted is here. Nothing is lost.",
    );
    expect(text()).not.toContain('Last round');
    expect(text()).toContain('Next look at 09:00, next round tomorrow at 08:00.');
    expect(document.activeElement).toBe(button('Try again'));
    await act(async () => fireEvent.click(button('Try again')));
    expect(api.runHealth).toHaveBeenCalledWith('p1');
  });

  it('while a round is made says so, keeps the button focused and takes no second press', () => {
    open({ rounds: [round({ id: 'r2', endedAt: null }), round()] });
    expect(text()).toContain('Looking at the board. You can go on.');
    expect(text()).not.toContain('Last round');
    const check = button('Checking the board');
    expect(check.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(check);
    expect(api.runHealth).not.toHaveBeenCalled();
    expect(screen.getByTestId('insight-stuck')).toBeTruthy();
  });

  it('checks the board on a press and keeps the focus there', async () => {
    let done = () => {};
    api.runHealth.mockImplementationOnce(() => new Promise((resolve) => (done = () => resolve({}))));
    open();
    const check = button('Check the board now');
    check.focus();
    await act(async () => fireEvent.click(check));
    expect(button('Checking the board')).toBe(check);
    expect(document.activeElement).toBe(check);
    await act(async () => done());
    expect(button('Check the board now')).toBe(check);
    expect(shown.refetch).toHaveBeenCalled();
  });

  it('reads again when a round of this project is told', () => {
    open();
    shown.event?.('{"type": "board_ai.round", "project_id": "other", "id": "x"}');
    expect(shown.refetch).not.toHaveBeenCalled();
    shown.event?.('{"type": "board_ai.round", "project_id": "p1", "id": "x"}');
    expect(shown.refetch).toHaveBeenCalledTimes(1);
  });

  it('shows the settings of the round in place of the findings, and Esc closes list, settings, panel', async () => {
    open();
    fireEvent.click(button('Settings'));
    for (const words of [
      'How often',
      'Look at the board',
      'Counts only. Free, and changes nothing.',
      'Full round',
      'Tidies, at most 10 changes.',
      'On weekends too',
      'Saturday and Sunday.',
      'Let AI help with the round',
      'Once a day, and when you press “Check the board now”. Only when something is new.',
      'Uses your Claude plan',
      'A small one is enough here.',
      'What it looks for',
      'Nothing happened for',
      'In progress, without a step or a comment.',
      'Too much at once',
      'Tickets in progress for one person or team.',
      'Findings at most',
      'The most urgent first.',
      'A dismissed one comes back only if it gets worse',
      'A number on the sidebar, and a line when something is new',
    ]) {
      expect(text()).toContain(words);
    }
    expect(screen.queryByTestId('insight-stuck')).toBeNull();
    fireEvent.click(button('Look at the board: Every hour'));
    const items = screen.getAllByRole('menuitemradio');
    expect(items.map((i) => i.textContent)).toEqual([
      'Off',
      'Every 15 minutes',
      'Every 30 minutes',
      'Every hour',
      'Every 2 hours',
      'Every 4 hours',
    ]);
    expect(document.activeElement).toBe(items[0]);
    fireEvent.keyDown(items[0], { key: 'ArrowDown' });
    expect(document.activeElement).toBe(items[1]);
    fireEvent.keyDown(items[1], { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(screen.getByTestId('health-settings')).toBeTruthy();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    expect(document.activeElement).toBe(button('Settings'));
    await act(async () => vi.advanceTimersByTime(200));
    expect(screen.queryByTestId('health-settings')).toBeNull();
    expect(close).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('saves each setting', async () => {
    open();
    fireEvent.click(button('Settings'));
    const choose = async (list: string, line: string) => {
      fireEvent.click(button(list));
      await act(async () => fireEvent.click(screen.getByRole('menuitemradio', { name: line })));
    };
    await choose('Look at the board: Every hour', 'Every 2 hours');
    expect(api.updateSettings).toHaveBeenLastCalledWith('p1', { health: { everyMinutes: 120 } });
    fireEvent.click(button('Model: Small, low effort'));
    expect(screen.getAllByRole('menuitemradio').map((i) => i.textContent)).toEqual([
      'Small, low effort',
      'Small, high effort',
      'Medium, low effort',
      'Large, low effort',
    ]);
    await act(async () => fireEvent.click(screen.getByRole('menuitemradio', { name: 'Large, low effort' })));
    expect(api.updateSettings).toHaveBeenLastCalledWith('p1', { health: { model: 'opus', effort: 'low' } });
    await choose('Nothing happened for: 3 days', '5 days');
    expect(api.updateSettings).toHaveBeenLastCalledWith('p1', { health: { stuckDays: 5 } });
    await choose('Too much at once: More than 3', 'More than 5');
    expect(api.updateSettings).toHaveBeenLastCalledWith('p1', { health: { wipLimit: 5 } });
    await choose('Findings at most: 8', '20');
    expect(api.updateSettings).toHaveBeenLastCalledWith('p1', { health: { maxInsights: 20 } });
    await act(async () => fireEvent.click(screen.getByRole('switch', { name: 'Let AI help with the round' })));
    expect(api.updateSettings).toHaveBeenLastCalledWith('p1', { health: { ai: false } });
    await act(async () => fireEvent.click(screen.getByRole('switch', { name: 'On weekends too' })));
    expect(api.updateSettings).toHaveBeenLastCalledWith('p1', { health: { weekend: true } });
  });

  it('keeps the old value when a save fails and says so', async () => {
    api.updateSettings.mockRejectedValueOnce(new Error('No connection'));
    open();
    fireEvent.click(button('Settings'));
    const weekends = screen.getByRole('switch', { name: 'On weekends too' });
    await act(async () => fireEvent.click(weekends));
    expect(weekends.getAttribute('aria-checked')).toBe('false');
    expect(text()).toContain('No connection');
  });

  it('asks for a time like 08:00 and saves days and time together', async () => {
    open();
    fireEvent.click(button('Settings'));
    fireEvent.click(button('Full round: Weekdays at 08:00'));
    expect(document.activeElement).toBe(button('Save'));
    fireEvent.change(screen.getByLabelText('Time'), { target: { value: '8' } });
    expect(screen.getByRole('alert').textContent).toBe('Write a time like 08:00.');
    fireEvent.click(button('Save'));
    expect(api.updateSettings).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Time'), { target: { value: '09:30' } });
    fireEvent.click(button('Fri'));
    await act(async () => fireEvent.click(button('Save')));
    expect(api.updateSettings).toHaveBeenLastCalledWith('p1', { health: { days: [0, 1, 2, 3], time: '09:30' } });
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    const round = button('Full round: Weekdays at 08:00');
    expect(document.activeElement).toBe(round);
    fireEvent.click(round);
    fireEvent.keyDown(button('Save'), { key: 'Escape' });
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    expect(document.activeElement).toBe(round);
  });

  it('names what failed: the AI part, or the round itself', () => {
    open({ rounds: [round({ ai: 'off', error: 'The board closed while it was checking.' })] });
    expect(screen.getByRole('alert').textContent).toBe('The board closed while it was checking.Try again');
    cleanup();
    open({ rounds: [round({ error: 'The AI took too long and was stopped.' })] });
    expect(screen.getByRole('alert').textContent).toContain("Couldn't finish the AI part of the round at 08:00.");
  });

  it('says what is missing when signing in would not help', () => {
    const why = 'Claude Code was not found on this computer. Install it, or add an AI team in Members.';
    open({ rounds: [round({ ai: 'not_ready' })], notReady: { why, account: false } });
    expect(text()).toContain(`${why} Until then I only count.`);
    // `is-warn` is a chip's class elsewhere: it would squeeze the note to one line of 21 px
    expect(screen.getByText(`${why} Until then I only count.`).parentElement?.className).toBe('bh-note bh-note-warn');
    expect(screen.queryByRole('button', { name: 'Connect an account' })).toBeNull();
  });

  it("says which clock a time is when the server's differs from this computer's", () => {
    open({ nextLook: null, nextFull: at(15, 12) });
    expect(text()).toContain('Next round tomorrow at 12:00 (08:00 on the server).');
    fireEvent.click(button('Settings'));
    expect(text()).toContain('08:00 on the server is 12:00 for you.');
  });

  it('says how many findings it leaves out', () => {
    open({ foundTotal: 30 });
    expect(text()).toContain('What I found1 of 30');
  });

  it('says that it could not load, and tries again', () => {
    shown.failed = new Error('No connection');
    shown.panel = undefined;
    const board = { projectId: 'p1', members: new Map(), settings: null, runsByTicket: new Map(), openAiTab };
    render(
      <AiBoardContext.Provider value={board as unknown as AiBoardState}>
        <BoardHealthPanel onClose={close} />
      </AiBoardContext.Provider>,
    );
    expect(screen.getByRole('alert').textContent).toContain("Couldn't load Board health. No connection");
    expect(text()).not.toContain('Not checked yet');
    fireEvent.click(button('Try again'));
    expect(shown.refetch).toHaveBeenCalled();
    shown.failed = null;
  });

  it('closes to show the ticket a finding names, by its key or inside its title', () => {
    open({ needsAction: [finding, { ...finding, id: 'i2', ticketId: 'KAN-9', title: 'KAN-9 waits for KAN-4' }] });
    for (const key of ['KAN-128', 'KAN-4']) {
      close.mockClear();
      openTicket.mockClear();
      fireEvent.click(button(key));
      // the panel lies over the ticket, so it closes first
      expect(close).toHaveBeenCalledOnce();
      expect(openTicket).toHaveBeenCalledOnce();
      expect(openTicket).toHaveBeenCalledWith(key);
    }
  });

  it('shows a choice before it is saved', async () => {
    api.updateSettings.mockReturnValueOnce(new Promise(() => {}));
    open();
    fireEvent.click(button('Settings'));
    const weekends = screen.getByRole('switch', { name: 'On weekends too' });
    await act(async () => fireEvent.click(weekends));
    expect(weekends.getAttribute('aria-checked')).toBe('true');
  });

  it('moves in the snooze menu with the arrows, and Esc closes only the menu', () => {
    open();
    const snooze = button('Snooze: Keep the width of a column');
    fireEvent.click(snooze);
    const items = screen.getAllByRole('menuitem');
    expect(items.map((i) => i.textContent)).toEqual(['1 hour', '4 hours', 'Until tomorrow', 'For a week']);
    expect(document.activeElement).toBe(items[0]);
    fireEvent.keyDown(items[0], { key: 'ArrowUp' });
    expect(document.activeElement).toBe(items[3]);
    fireEvent.keyDown(items[3], { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(snooze);
    expect(close).not.toHaveBeenCalled();
    fireEvent.click(snooze);
    fireEvent.blur(screen.getAllByRole('menuitem')[0], { relatedTarget: button('Close') });
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('shows the toast after a full round with something new, and none for what a look finds later', async () => {
    shown.state = { health: cfg, unseenInsights: 0, lastCheck: at(14, 8) };
    const view = render(<BoardHealthToast />);
    await act(async () => {});
    expect(screen.queryByTestId('health-toast')).toBeNull();
    shown.state = { health: cfg, unseenInsights: 2, lastCheck: at(14, 8) };
    view.rerender(<BoardHealthToast />);
    expect(screen.queryByTestId('health-toast')).toBeNull();
    shown.state = { health: cfg, unseenInsights: 2, lastCheck: at(15, 8) };
    view.rerender(<BoardHealthToast />);
    expect(screen.getByTestId('health-toast').textContent).toContain('2 things need attention');
  });
});

// desk.found.kinds and desk.found.criteria: the nine kinds, in the words of the design and in the order given
describe('the findings of each kind', () => {
  const KINDS: [string, string | null, string, string][] = [
    ['stuck', 'KAN-128', 'Keep the width of a column', 'Ha My has it. Nothing happened for 5 days.'],
    ['wip', null, 'Tran Vu has 5 tickets in progress', 'More than 3 at once.'],
    ['chain', 'KAN-168', 'Share links', 'KAN-170 waits for it, and KAN-173 waits for that one.'],
    ['unassigned', 'KAN-176', 'Check the import of old boards', 'High priority, and nobody has it.'],
    ['at_risk', 'KAN-120', 'Print a board on one page', 'Due on Monday, not started.'],
    ['priority', 'KAN-171', 'Share an export by link', 'It is High and waits for KAN-175, which is Medium.'],
    [
      'ended',
      'KAN-175',
      'Guide page for exports',
      'The Docs team’s last run ended 3 hours ago, and it is still in progress.',
    ],
    ['question', 'KAN-140', 'Filter bar keeps its state', 'A question of the Frontend team is open for 5 hours.'],
    ['no_criteria', 'KAN-150', 'Guide page for the shelf', 'The Docs team has it, and it has no criteria.'],
  ];

  it('lists each with its key, title and sentence, each with Snooze and Dismiss', () => {
    const needsAction = KINDS.map(([kind, ticketId, title, detail], n) => ({
      ...finding,
      id: `i${n}`,
      kind: kind as Insight['kind'],
      ticketId,
      title,
      detail,
    }));
    open({ needsAction });
    const rows = needsAction.map((i) => screen.getByTestId(`insight-${i.kind}`));
    rows.forEach((row, n) => {
      const [, ticketId, title, detail] = KINDS[n];
      expect(row.textContent).toContain(title);
      expect(row.textContent).toContain(detail);
      if (ticketId) expect(within(row).getByRole('button', { name: ticketId })).toBeTruthy();
      expect(within(row).getByRole('button', { name: /^Snooze/ })).toBeTruthy();
      expect(within(row).getByRole('button', { name: /^Dismiss/ })).toBeTruthy();
    });
    expect(
      rows.every((row, n) => !n || rows[n - 1].compareDocumentPosition(row) === Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true);
  });
});

describe('the label and the number beside Board AI', () => {
  const head = () => screen.getByRole('dialog', { name: 'Board health' }).querySelector('header')?.textContent ?? '';

  it('says beside "Check the board now" that a round uses the Claude plan', () => {
    open();
    expect(head()).toContain('Uses your Claude plan');
  });

  it('says nothing of the plan when the board says a round would not use it', () => {
    // off, paused, held back or nobody to ask: the server leaves `usesPlan` out
    open({ usesPlan: undefined });
    expect(head()).not.toContain('Uses your Claude plan');
  });

  it('keeps a failed check or save where it is seen, outside the part that scrolls', async () => {
    api.runHealth.mockRejectedValueOnce(new Error('No connection'));
    open();
    await act(async () => fireEvent.click(button('Check the board now')));
    expect(screen.getByRole('alert').closest('.bh-body')).toBeNull();
    api.updateSettings.mockRejectedValueOnce(new Error('Still none'));
    fireEvent.click(button('Settings'));
    await act(async () => fireEvent.click(screen.getByRole('switch', { name: 'On weekends too' })));
    expect(screen.getByText(/Still none/).closest('.bh-body')).toBeNull();
  });

  it('shows no number on the sidebar when it is switched off', () => {
    const state = (badgeToast: boolean) => ({ unseenInsights: 3, health: { ...cfg, badgeToast } });
    expect(sidebarUnseen(state(true))).toBe(3);
    expect(sidebarUnseen(state(false))).toBe(0);
    expect(sidebarUnseen(undefined)).toBe(0);
  });
});

describe('the words of a round', () => {
  it('names the day from today', () => {
    expect(dayText(new Date(2026, 9, 14, 23), NOW)).toBe('today');
    expect(dayText(new Date(2026, 9, 15, 0), NOW)).toBe('tomorrow');
    expect(dayText(new Date(2026, 9, 13, 8), NOW)).toBe('yesterday');
    expect(dayText(new Date(2026, 9, 19, 8), NOW)).toBe('on Monday');
    expect(dayText(new Date(2026, 9, 1, 8), NOW)).toBe('on 1 October');
  });

  it('tells only what will happen', () => {
    const off = panel({ nextLook: null, schedule: { ...cfg, everyMinutes: 0 } });
    expect(whenText(off, NOW)).toBe('Last round today at 08:00, with AI. Looks are off. Next round tomorrow at 08:00.');
    const paused = panel({ nextLook: null, nextFull: null });
    expect(whenText(paused, NOW)).toBe('Last round today at 08:00, with AI.');
    expect(whenText(panel({ rounds: [], nextLook: null, nextFull: null }), NOW)).toBe('No round yet.');
  });

  it('names lists and rounds', () => {
    expect([0, 15, 37, 60, 240].map(everyText)).toEqual([
      'Off',
      'Every 15 minutes',
      'Every 37 minutes',
      'Every hour',
      'Every 4 hours',
    ]);
    expect(modelText('sonnet', 'medium')).toBe('Medium, medium effort');
    expect(fullRoundText([0, 1, 2, 3, 4], '08:00', false)).toBe('Weekdays at 08:00');
    expect(fullRoundText([2, 0], '08:00', false)).toBe('Mon, Wed at 08:00');
    expect(fullRoundText([], '08:00', true)).toBe('Weekends at 08:00');
    expect(fullRoundText([], '08:00', false)).toBe('No day');
  });
});
