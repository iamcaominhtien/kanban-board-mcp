// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { onlineManager } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  BoardAction,
  BoardActionKind,
  BoardActions,
  BoardChange,
  BoardRound,
  Desk,
  HealthConfig,
  HealthPanel,
  Insight,
} from '../../types/assist';
import { AiBoardContext, type AiBoardState } from '../ai/aiUi';
import { BoardHealthPanel, BoardHealthToast } from './BoardHealth';
import { clockText, dayText, everyText, fullRoundText, modelText, sidebarUnseen, whenText } from './roundText';
import { afterUndo, afterYes } from './suggestionText';
import { currentActor } from '../notifications/notificationUi';

const api = vi.hoisted(() => ({
  runHealth: vi.fn(async () => ({})),
  healthSeen: vi.fn(async () => {}),
  snoozeAll: vi.fn(async () => {}),
  insight: vi.fn(async () => ({})),
  updateSettings: vi.fn(async () => ({})),
  boardYes: vi.fn(async () => ({})),
  boardNo: vi.fn(async () => ({})),
  boardUndo: vi.fn(async (): Promise<{ learned: string | null }> => ({ learned: null })),
  visit: vi.fn(async (): Promise<{ since: string | null }> => ({ since: null })),
  choose: vi.fn(async () => {}),
}));
const shown = vi.hoisted(() => ({
  panel: undefined as unknown,
  desk: undefined as unknown,
  refetchDesk: vi.fn(async () => ({})),
  failed: null as Error | null,
  deskError: null as Error | null,
  state: undefined as unknown,
  refetch: vi.fn(async () => ({})),
  actions: undefined as unknown,
  actionsError: null as Error | null,
  actionsPending: false,
  refetchActions: vi.fn(async () => ({})),
  event: undefined as ((data: string) => void) | undefined,
  ticket: undefined as unknown,
  members: [] as { id: string; name: string }[],
  /** How the check of the log is; tested for itself in aiteam. */
  logCare: undefined as unknown,
}));
const openTicket = vi.hoisted(() => vi.fn());
const askChat = vi.hoisted(() => vi.fn());

vi.mock('../../api/assist', () => ({
  assistApi: api,
  useHealth: () => ({ data: shown.panel, isError: !!shown.failed, error: shown.failed, refetch: shown.refetch }),
  useAssistState: () => ({ data: shown.state }),
  useDesk: () => ({
    data: shown.desk,
    isError: !!shown.deskError,
    error: shown.deskError,
    refetch: shown.refetchDesk,
  }),
  useBoardActions: () => ({
    data: shown.actions,
    isPending: shown.actionsPending,
    isError: !!shown.actionsError,
    error: shown.actionsError,
    dataUpdatedAt: NOW.getTime(),
    refetch: shown.refetchActions,
  }),
}));
vi.mock('../../api/aiLog', () => ({
  useLogCare: () => ({ data: shown.logCare }),
  useLogCareActions: () => ({}),
}));
vi.mock('../../api/tickets', async (original) => ({
  ...(await original<typeof import('../../api/tickets')>()),
  useTicket: () => ({ data: shown.ticket }),
}));
vi.mock('../../api/members', async (original) => ({
  ...(await original<typeof import('../../api/members')>()),
  useMembers: () => ({ data: shown.members }),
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
    ask: askChat,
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
  askTeams: false,
  weekend: false,
  badgeToast: true,
  everyMinutes: 60,
  ai: true,
  model: 'haiku',
  effort: 'low',
  may: {
    tag: 'does',
    link: 'does',
    comment: 'does',
    priority: 'asks',
    dueDate: 'asks',
    assign: 'asks',
    status: 'asks',
    criteria: 'asks',
    duplicate: 'asks',
    start: 'asks',
    answer: 'asks',
    restart: 'asks',
  },
  learned: null,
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

function tree() {
  const board = { projectId: 'p1', members: new Map(), settings: null, runsByTicket: new Map(), openAiTab };
  return (
    <AiBoardContext.Provider value={board as unknown as AiBoardState}>
      <BoardHealthPanel onClose={close} />
    </AiBoardContext.Provider>
  );
}

function open(over: Partial<HealthPanel> = {}) {
  shown.panel = panel(over);
  return render(tree());
}

const text = () => screen.getByRole('dialog', { name: 'Board AI' }).textContent ?? '';
const button = (name: string | RegExp) => screen.getByRole('button', { name });

/** The desk of a board somebody chose for. */
const today: Desk = {
  day: {
    text: ['1 ticket is stuck.', 'I tidied nothing this morning.', '1 thing needs your yes.'],
    greet: true,
    byAi: false,
    at: null,
    nextLook: null,
    nextFull: null,
  },
  done: { total: 1, since: at(13, 17, 40) },
  teams: [],
  mode: 'help',
  chosen: at(1, 8),
  chosenBy: 'An Nguyen',
  canChange: true,
  noTeam: false,
};

beforeEach(() => {
  shown.desk = today;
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

  it('asks from the desk in a new chat about this project', () => {
    open();
    fireEvent.change(screen.getByLabelText('Ask Board AI'), { target: { value: ' What is late? ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }));
    expect(close).toHaveBeenCalled();
    expect(askChat).toHaveBeenCalledWith({ scope: 'project', text: 'What is late?', fresh: true });
  });

  it('before the first round says when it comes', () => {
    open({ rounds: [], digest: null, needsAction: [], unseen: 0 });
    expect(text()).toContain('Not checked yet · Board AI · Kanban Redesign');
    expect(text()).toContain('No round yet. The first is tomorrow at 08:00.');
    expect(text()).toContain('Nothing to show yet');
    expect(text()).toContain('Press “Check the board now” when you do not want to wait.');
    expect(button('Today')).toBeTruthy();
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
    open({ rounds: [round({ ai })], schedule: { ...cfg, ai: ai !== 'off' } });
    expect(text()).toContain(`${line} Next look at 09:00, next round tomorrow at 08:00.`);
  });

  it('without an account says so and leads to the accounts', () => {
    const why = 'The Claude account of the team is signed out.';
    open({ rounds: [round({ ai: 'not_ready' })], notReady: { why, account: true } });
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
    expect(screen.getByRole('alert').textContent).toContain("Couldn't load Board AI. No connection");
    expect(text()).not.toContain('Not checked yet');
    fireEvent.click(button('Try again'));
    expect(shown.refetch).toHaveBeenCalled();
    shown.failed = null;
  });

  it('is a native dialog beside the chat: a click beside it closes it, one inside does not', () => {
    open();
    const page = screen.getByRole('dialog', { name: 'Board AI' });
    expect(page.tagName).toBe('DIALOG');
    // what closes or answers a key behind it looks for this
    expect(page.hasAttribute('data-over-board')).toBe(true);
    close.mockClear();
    fireEvent.click(page);
    expect(close).not.toHaveBeenCalled();
    fireEvent.click(page.parentElement as HTMLElement);
    expect(close).toHaveBeenCalledTimes(1);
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
    expect(screen.getByTestId('health-toast').textContent).toContain('2 things need attention.');
    // Board AI may have changed something in that round: the toast does not say it did not
    expect(screen.getByTestId('health-toast').textContent).not.toContain('Nothing has been changed');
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
  const head = () => screen.getByRole('dialog', { name: 'Board AI' }).querySelector('header')?.textContent ?? '';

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
    // "AI help is off" only when the owner switched it off: a paused project leaves it out too
    const without = (over: Partial<HealthPanel>) =>
      whenText(panel({ rounds: [round({ ai: 'off' })], nextLook: null, nextFull: null, ...over }), NOW);
    expect(without({ schedule: { ...cfg, ai: false } })).toBe('Last round today at 08:00, without AI: AI help is off.');
    expect(without({ paused: true })).toBe('Last round today at 08:00, without AI: the project is paused.');
    expect(without({})).toBe('Last round today at 08:00, without AI.');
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

const action = (over: Partial<BoardAction>): BoardAction => ({
  id: 'ba-1',
  projectId: 'p1',
  kind: 'priority',
  ticketId: 'KAN-162',
  ticketTitle: 'Export with files',
  change: { field: 'priority', old: 'medium', new: 'high' },
  reason: 'It is due on Friday and two tickets wait for it.',
  by: 'rule',
  evidence: [
    { ticketId: 'KAN-162', title: 'Export with files', line: 'Due Friday 16 Oct, not started' },
    { ticketId: 'KAN-170', title: 'Share an export by link', line: 'Waits for KAN-162' },
  ],
  state: 'suggested',
  decidedBy: null,
  createdAt: at(14, 8),
  decidedAt: null,
  undoneAt: null,
  recent: true,
  toMember: null,
  fromMember: null,
  runActive: false,
  runSince: null,
  had: [],
  ...over,
});

const priority = action({});
const date = action({
  id: 'ba-2',
  kind: 'due_date',
  ticketId: 'KAN-120',
  ticketTitle: 'Print a board on one page',
  change: { field: 'due_date', old: '2026-10-12', new: '2026-10-16' },
  reason: 'It was due on Monday and nobody has started it.',
  evidence: [],
  by: 'ai',
});
const start = action({
  id: 'ba-3',
  kind: 'start',
  ticketId: 'KAN-174',
  change: { field: 'assignee', old: null, new: 'team-1' },
  toMember: { id: 'team-1', name: 'Frontend team', kind: 'ai' },
  evidence: [],
  by: 'ai',
});
const tagged = action({
  id: 'ba-9',
  kind: 'tag',
  ticketId: 'KAN-145',
  change: { tag: 'import' },
  reason: 'Its title says import.',
  state: 'done',
  evidence: [],
});

function withActions(items: BoardAction[], over: Partial<BoardActions> = {}, panelOver: Partial<HealthPanel> = {}) {
  shown.actions = { total: items.length, items, canChange: true, ...over };
  return open(panelOver);
}

/** What the client raises for a refused request. */
const refused = (detail: unknown, status = 409) => ({ isAxiosError: true, response: { status, data: { detail } } });

const press = async (name: string | RegExp) => {
  await act(async () => {
    fireEvent.click(button(name));
  });
};

const escape = () => {
  fireEvent.keyDown(document, { key: 'Escape' });
};

describe('what Board AI did and asks', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.clearAllMocks();
    shown.actions = undefined;
  });

  it('shows neither card before the first round', () => {
    withActions([], {}, { rounds: [] });
    expect(screen.queryByTestId('needs-yes')).toBeNull();
    expect(screen.queryByTestId('done-for-you')).toBeNull();
  });

  it('says after a round that nothing waits, with the number 0', () => {
    withActions([]);
    expect(screen.getByTestId('needs-yes').textContent).toBe('Needs your yes0Nothing waits for you.');
    expect(screen.queryByTestId('done-for-you')).toBeNull();
  });

  it('says that the project is paused, and lets no team start', async () => {
    withActions([start, priority], {}, { paused: true, usesPlan: false });
    expect(text()).toContain(
      'This project is paused. I look, and I change nothing by myself until it goes on. Your yes still counts.',
    );
    const row = screen.getByTestId('suggestion-start');
    expect(row.textContent).toContain('This project is paused, so no team can start');
    const yes = within(row).getByRole('button', { name: /^Yes/ });
    expect(yes.getAttribute('aria-disabled')).toBe('true');
    await act(async () => {
      fireEvent.click(yes);
    });
    expect(screen.queryByRole('alertdialog')).toBeNull();
    await press('Yes: Give KAN-162 a higher priority?');
    expect(api.boardYes).toHaveBeenCalledWith('ba-1', false, false);
  });

  it('puts the focus back on Why? when the open suggestion is closed', async () => {
    withActions([priority, date]);
    await press('Why: Give KAN-162 a higher priority?');
    await act(async () => {
      escape();
    });
    expect(document.activeElement).toBe(button('Why: Give KAN-162 a higher priority?'));
  });

  it('calls a person without a name Somebody', () => {
    localStorage.setItem('kanbanActor', 'Ha My');
    withActions([{ ...priority, state: 'done', decidedBy: 'user', decidedAt: at(14, 8, 10) }]);
    expect(screen.getByTestId('done-priority').textContent).toContain('Somebody said yes');
  });

  it('asks with the question, the reason and the change, and marks what always asks', () => {
    const found = { ...finding, ticketId: 'KAN-162' };
    withActions([priority, date], {}, { needsAction: [found] });
    const [first, second] = [screen.getByTestId('suggestion-priority'), screen.getByTestId('suggestion-due_date')];
    expect(first.textContent).toContain('Give KAN-162 a higher priority?');
    expect(first.textContent).toContain('It is due on Friday and two tickets wait for it.');
    expect(first.textContent).toMatch(/Priority.*Medium.*becomes.*High/);
    expect(first.textContent).not.toContain('Always asks you');
    expect(second.textContent).toContain('Move KAN-120 to Friday?');
    expect(second.textContent).toMatch(/Due.*12 Oct.*becomes.*16 Oct/);
    expect(second.textContent).toContain('Always asks you');
    expect(screen.getByTestId('needs-yes').textContent).toContain('Nothing here has happened yet.');
    expect(screen.getByTestId('insight-stuck').textContent).toContain('I ask above.');
  });

  it('sends Yes and No for the row that was pressed', async () => {
    withActions([priority, date]);
    await press('Yes: Give KAN-162 a higher priority?');
    expect(api.boardYes).toHaveBeenCalledWith('ba-1', false, false);
    await press('No: Move KAN-120 to Friday?');
    expect(api.boardNo).toHaveBeenCalledWith('ba-2');
    expect(shown.refetchActions).toHaveBeenCalled();
  });

  it('moves between the rows with the arrows, and answers or undoes with Y, N and U', async () => {
    withActions([priority, date, tagged]);
    const key = async (name: string) => {
      await act(async () => {
        fireEvent.keyDown(document.activeElement as HTMLElement, { key: name });
      });
    };
    button('Yes: Give KAN-162 a higher priority?').focus();
    await key('ArrowDown');
    expect(document.activeElement).toBe(button('Yes: Move KAN-120 to Friday?'));
    await key('ArrowUp');
    expect(document.activeElement).toBe(button('Yes: Give KAN-162 a higher priority?'));
    await key('n');
    expect(api.boardNo).toHaveBeenCalledWith('ba-1');
    button('Yes: Move KAN-120 to Friday?').focus();
    await key('Y');
    expect(api.boardYes).toHaveBeenCalledWith('ba-2', false, false);
    button(/^Undo: /).focus();
    await key('u');
    expect(api.boardUndo).toHaveBeenCalledWith('ba-9', false);
    // with a modifier the key belongs to the browser or the board
    api.boardNo.mockClear();
    button('Yes: Move KAN-120 to Friday?').focus();
    await act(async () => {
      fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'n', ctrlKey: true });
    });
    expect(api.boardNo).not.toHaveBeenCalled();
  });

  it('keeps the focus in the list when the pressed button goes away', async () => {
    const leaves = (items: BoardAction[]) =>
      shown.refetchActions.mockImplementationOnce(async () => {
        shown.actions = { total: items.length, items, canChange: true };
        return {};
      });
    const second = { ...tagged, id: 'ba-10', ticketId: 'KAN-146' };
    withActions([priority, date, tagged, second]);
    leaves([{ ...priority, state: 'refused' }, date, tagged, second]);
    button('No: Give KAN-162 a higher priority?').focus();
    await press('No: Give KAN-162 a higher priority?');
    expect(document.activeElement).toBe(button('Yes: Move KAN-120 to Friday?'));
    leaves([date, tagged, { ...second, state: 'undone' }]);
    button('Undo: Added the tag “import”, KAN-146').focus();
    await press('Undo: Added the tag “import”, KAN-146');
    expect(document.activeElement).toBe(button('Undo: Added the tag “import”, KAN-145'));
  });

  it('puts the focus on the Undo of the row the last Yes moved down', async () => {
    shown.refetchActions.mockImplementationOnce(async () => {
      shown.actions = { total: 1, items: [{ ...priority, state: 'done', decidedBy: 'user' }], canChange: true };
      return {};
    });
    withActions([priority]);
    button('Yes: Give KAN-162 a higher priority?').focus();
    await press('Yes: Give KAN-162 a higher priority?');
    expect(document.activeElement).toBe(button(/^Undo: /));
  });

  it('answers one suggestion after the other with Y and N from the heading', async () => {
    const second = { ...date, id: 'ba-20' };
    const third = { ...start, id: 'ba-21' };
    const answered = { ...priority, state: 'done' as const, decidedBy: 'user' };
    shown.refetchActions.mockImplementationOnce(async () => {
      shown.actions = { total: 3, items: [answered, second, third], canChange: true };
      return {};
    });
    withActions([priority, second, third]);
    const heading = screen.getByRole('heading', { name: 'Board AI' });
    heading.focus();
    await act(async () => void fireEvent.keyDown(heading, { key: 'y' }));
    expect(api.boardYes).toHaveBeenCalledWith(priority.id, false, false);
    expect(document.activeElement).toBe(button('Yes: Move KAN-120 to Friday?'));
    await act(async () => void fireEvent.keyDown(document.activeElement!, { key: 'n' }));
    expect(api.boardNo).toHaveBeenCalledWith('ba-20');
  });

  it('puts what a round brings at the end of the list, and says so', async () => {
    withActions([priority, tagged]);
    const newer = { ...date, id: 'ba-30' };
    shown.actions = { total: 3, items: [newer, priority, tagged], canChange: true };
    shown.panel = panel({ rounds: [round({ id: 'full-later', endedAt: at(14, 8, 16) })] });
    await act(async () => void shown.event!('p1 board_ai.round'));
    const rows = within(screen.getByTestId('needs-yes')).getAllByRole('listitem');
    expect(rows.map((row) => row.getAttribute('data-testid'))).toEqual(['suggestion-priority', 'suggestion-due_date']);
    expect(text()).toContain('Checked just now. 1 new thing needs your yes, at the end of the list.');
  });

  it('answers nothing more while a key is held down', async () => {
    withActions([priority]);
    const heading = screen.getByRole('heading', { name: 'Board AI' });
    await act(async () => void fireEvent.keyDown(heading, { key: 'y', repeat: true }));
    const yes = button('Yes: Give KAN-162 a higher priority?');
    await act(async () => void fireEvent.keyDown(yes, { key: 'y', repeat: true }));
    expect(api.boardYes).not.toHaveBeenCalled();
    // false: the press was refused, so no click follows it
    expect(fireEvent.keyDown(yes, { key: 'Enter', repeat: true })).toBe(false);
    expect(fireEvent.keyDown(yes, { key: 'Enter' })).toBe(true);
    await press('Why: Give KAN-162 a higher priority?');
    const opened = screen.getByTestId('suggestion-open').querySelector('button')!;
    expect(fireEvent.keyDown(opened, { key: 'Enter', repeat: true })).toBe(false);
  });

  it('says that a ticked criterion keeps the written criteria', async () => {
    api.boardUndo.mockRejectedValueOnce(refused({ reason: 'ticked', by: 'Ha My' }));
    withActions([tagged]);
    await press(/^Undo: /);
    expect(screen.getByRole('alert').textContent).toBe('Somebody ticked one of them. Nothing was changed.');
  });

  it('asks once more before a Yes starts a team, and Esc closes only that question', async () => {
    withActions([start]);
    await press('Yes: Start the Frontend team on KAN-174?');
    const box = screen.getByRole('alertdialog');
    expect(box.textContent).toContain('The team starts at once');
    expect(api.boardYes).not.toHaveBeenCalled();
    escape();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(close).not.toHaveBeenCalled();
    await press('Yes: Start the Frontend team on KAN-174?');
    await press('Start the team');
    expect(api.boardYes).toHaveBeenCalledWith('ba-3', false, true);
  });

  it.each(['Not now', 'Esc'])(
    'gives the focus back to the button that asked, when %s closes the question',
    async (how) => {
      withActions([start]);
      const yes = button('Yes: Start the Frontend team on KAN-174?');
      yes.focus();
      await press('Yes: Start the Frontend team on KAN-174?');
      expect(document.activeElement).toBe(button('Not now'));
      if (how === 'Esc') escape();
      else await press('Not now');
      expect(screen.queryByRole('alertdialog')).toBeNull();
      expect(document.activeElement).toBe(yes);
    },
  );

  it('opens one suggestion from Why, with the tickets it counts, and offers to always do it', async () => {
    withActions([priority]);
    await press('Why: Give KAN-162 a higher priority?');
    const shownOne = screen.getByTestId('suggestion-open');
    expect(shownOne.textContent).toContain('Waits for KAN-162');
    expect(shownOne.textContent).toContain('What changes');
    expect(shownOne.textContent).toContain('Priority of KAN-162');
    expect(shownOne.textContent).toContain('I do not ask this about KAN-162 again for 30 days.');
    expect(document.activeElement).toBe(button('Yes, make it high'));
    await press('Always do this');
    expect(api.boardYes).toHaveBeenCalledWith('ba-1', true, false);
    escape();
    expect(screen.queryByTestId('suggestion-open')).toBeNull();
    expect(close).not.toHaveBeenCalled();
  });

  it('never offers Always for what only asks, nor for a priority the AI proposed', async () => {
    withActions([action({ by: 'ai' }), date]);
    await press('Why: Give KAN-162 a higher priority?');
    expect(screen.queryByRole('button', { name: 'Always do this' })).toBeNull();
    await act(async () => {
      fireEvent.click(within(screen.getByTestId('suggestion-open')).getByRole('button', { name: 'Close' }));
    });
    await press('Why: Move KAN-120 to Friday?');
    expect(screen.queryByRole('button', { name: 'Always do this' })).toBeNull();
    expect(screen.getByTestId('suggestion-open').textContent).toContain('This one always asks you.');
  });

  it('says Nothing else under one change, and shows the ticket of a suggestion nothing else counts', async () => {
    const twin = action({
      id: 'ba-4',
      kind: 'duplicate',
      ticketId: 'KAN-180',
      change: { oldStatus: 'todo', duplicateOf: 'KAN-12' },
      evidence: [],
      by: 'ai',
    });
    withActions([date, twin]);
    await press('Why: Move KAN-120 to Friday?');
    const shownOne = () => screen.getByTestId('suggestion-open');
    expect(shownOne().textContent).toContain('Nothing else');
    // nothing counts for it, yet its own ticket is shown and can be opened
    expect(shownOne().querySelector('.bh-ticket')?.textContent).toContain('Print a board on one page');
    await act(async () => {
      fireEvent.click(within(shownOne()).getByRole('button', { name: 'Close' }));
    });
    await press(/^Why: Close KAN-180/);
    expect(shownOne().textContent).not.toContain('Nothing else');
  });

  it('numbers the criteria it would write, on the paper', async () => {
    const lines = ['Select several tickets.', 'One menu gives all of them away.'];
    withActions([action({ kind: 'criteria', change: { criteria: lines }, evidence: [], by: 'ai' })]);
    await press('Read them: Add 2 criteria to KAN-162?');
    const shownOne = screen.getByTestId('suggestion-open');
    const listed = [...shownOne.querySelectorAll('.bh-paper ol > li')].map((li) => li.textContent);
    expect(listed).toEqual(lines);
    expect(shownOne.textContent).not.toContain('Criteria of KAN-162');
    expect(shownOne.textContent).toContain('No criteria');
    expect(shownOne.textContent).toContain('the ticket stays as it is. I do not ask this about KAN-162 again');
    expect(shownOne.querySelector('.bh-lock')?.textContent).toContain('This one always asks you.');
  });

  it.each([
    ['Yes, make it high', 'done', 'is-done', 'KAN-162 is High now'],
    ['No', 'refused', 'is-plain', 'KAN-162 stays Medium'],
  ] as const)('ends "%s" on a card with its mark', async (press_, state, card, title) => {
    shown.refetchActions.mockImplementationOnce(async () => {
      shown.actions = { total: 1, items: [{ ...priority, state, decidedBy: 'user' }], canChange: true };
      return {};
    });
    withActions([priority]);
    await press('Why: Give KAN-162 a higher priority?');
    await press(press_);
    const ended = screen.getByTestId('suggestion-open');
    expect(ended.textContent).toContain(title);
    expect(ended.classList.contains(card)).toBe(true);
    expect(ended.querySelector('.bh-tick')?.classList.contains('is-off')).toBe(state === 'refused');
  });

  it('says that somebody else answered first, and keeps the row without its buttons', async () => {
    api.boardYes.mockRejectedValueOnce(refused({ state: 'done', decided_by: 'An Nguyen', decided_at: at(14, 8, 13) }));
    shown.refetchActions.mockImplementationOnce(async () => {
      shown.actions = { total: 0, items: [], canChange: true };
      return {};
    });
    withActions([priority]);
    await press('Yes: Give KAN-162 a higher priority?');
    const row = screen.getByTestId('suggestion-priority');
    expect(within(row).getByRole('alert').textContent).toBe(
      'An Nguyen already said yes to KAN-162, at 08:13. Your click changed nothing.',
    );
    expect(within(row).queryByRole('button', { name: /^Yes/ })).toBeNull();
  });

  it('says what the board refused and keeps the suggestion', async () => {
    api.boardYes.mockRejectedValueOnce(refused('KAN-162 is in a release that runs.'));
    withActions([priority]);
    await press('Yes: Give KAN-162 a higher priority?');
    expect(screen.getByRole('alert').textContent).toBe(
      'The board says no: KAN-162 is in a release that runs. Nothing was changed.',
    );
    expect(button('Yes: Give KAN-162 a higher priority?')).toBeTruthy();
  });

  it('undoes what was done, and says when the kind asks again from now on', async () => {
    api.boardUndo.mockResolvedValueOnce({ learned: 'tag' });
    shown.refetchActions.mockImplementationOnce(async () => {
      shown.actions = { total: 1, items: [{ ...tagged, state: 'undone' }], canChange: true };
      return {};
    });
    withActions([tagged]);
    expect(screen.getByTestId('done-tag').textContent).toContain('Added the tag “import”');
    await press('Undo: Added the tag “import”, KAN-145');
    expect(api.boardUndo).toHaveBeenCalledWith('ba-9', false);
    expect(screen.getByTestId('done-tag').textContent).toContain(
      'Put back: the tag “import” is gone. Three tags were undone in 14 days, so from now on I ask before I add one. Change this in Settings',
    );
    expect(screen.queryByRole('button', { name: /^Undo/ })).toBeNull();
    expect(screen.getByTestId('needs-yes').textContent).toContain('Nothing waits for you.');
  });

  it('says who changed the ticket when an Undo is not possible', async () => {
    api.boardUndo.mockRejectedValueOnce(refused({ reason: 'changed', by: 'Ha My' }));
    withActions([tagged]);
    await press(/^Undo: /);
    expect(screen.getByRole('alert').textContent).toBe('Changed by Ha My since. Nothing was changed.');
    // it cannot be undone any more, so nothing offers it
    expect(screen.queryByRole('button', { name: /^Undo: / })).toBeNull();
  });

  it('asks before an Undo stops a team at work', async () => {
    withActions([{ ...start, state: 'done', runActive: true, runSince: at(14, 8, 9) }]);
    await press(/^Undo: /);
    const box = screen.getByRole('alertdialog', { name: 'Undo, and stop the Frontend team?' });
    expect(box.textContent).toContain('The team is at work on KAN-174 for 3 minutes.');
    expect(api.boardUndo).not.toHaveBeenCalled();
    await press('Stop the team');
    expect(api.boardUndo).toHaveBeenCalledWith('ba-3', true);
  });

  it('says under an undone row that it does not do it again, or who else put it back', () => {
    const gone = { ...tagged, state: 'undone' as const };
    const raised = action({ id: 'ba-5', state: 'undone', decidedBy: 'user', change: priority.change });
    const hers = action({
      id: 'ba-6',
      ticketId: 'KAN-9',
      state: 'undone',
      decidedBy: 'user',
      undoneAt: at(14, 8, 20),
      change: { ...priority.change, undoneBy: 'Ha My' },
    });
    withActions([gone, raised, hers]);
    const rows = screen.getByTestId('done-for-you').textContent;
    expect(rows).toContain('Put back: the tag “import” is gone. I do not add it again for 30 days.');
    expect(rows).toContain('Put back: the priority is Medium again. I do not ask this again for 30 days.');
    expect(rows).toContain('Put back by Ha My at 08:20: the priority is Medium again.');
  });

  it.each([
    ['boardYes', priority, 'Yes: Give KAN-162 a higher priority?', "Couldn't change KAN-162. Nothing was changed."],
    ['boardNo', priority, 'No: Give KAN-162 a higher priority?', "Couldn't keep your No. Nothing was changed."],
    ['boardUndo', tagged, 'Undo: Added the tag “import”, KAN-145', "Couldn't undo this. Nothing was changed."],
  ] as const)('says when %s did not reach the board, and offers to try again', async (call, item, pressed, said) => {
    api[call].mockRejectedValueOnce(new Error('No connection'));
    withActions([item]);
    await press(pressed);
    expect(screen.getByRole('alert').textContent).toBe(said);
    await press(/^Try again/);
    expect(api[call]).toHaveBeenCalledTimes(2);
  });

  it('keeps the question up while a team starts, and says when it could not', async () => {
    let fail: (error: Error) => void = () => {};
    api.boardYes.mockImplementationOnce(() => new Promise((_, reject) => (fail = reject)));
    withActions([start]);
    await press('Yes: Start the Frontend team on KAN-174?');
    await press('Start the team');
    expect(screen.getByRole('alertdialog').textContent).toContain('Starting');
    escape();
    expect(screen.getByRole('alertdialog')).toBeTruthy();
    await act(async () => fail(new Error('down')));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(screen.getByRole('alert').textContent).toBe("Couldn't start the team. Nothing was changed.");
  });

  it('says when a team could not be stopped', async () => {
    api.boardUndo.mockRejectedValueOnce(new Error('down'));
    withActions([{ ...start, state: 'done', runActive: true }]);
    await press(/^Undo: /);
    await press('Stop the team');
    expect(screen.getByRole('alert').textContent).toBe("Couldn't stop the team. It works on.");
  });

  it('says after a No what it will not ask again, and when a suggestion is gone', async () => {
    shown.refetchActions.mockImplementationOnce(async () => {
      shown.actions = { total: 1, items: [{ ...priority, state: 'refused' }], canChange: true };
      return {};
    });
    withActions([priority]);
    await press('No: Give KAN-162 a higher priority?');
    expect(screen.getByTestId('needs-yes').textContent).toContain(
      'KAN-162 stays as it is, and I do not ask this about it again for 30 days.',
    );
    cleanup();
    api.boardYes.mockRejectedValueOnce(refused({ state: 'gone' }));
    withActions([date]);
    await press('Yes: Move KAN-120 to Friday?');
    expect(screen.getByRole('alert').textContent).toBe(
      'KAN-120 changed meanwhile, so this no longer fits. Nothing was changed.',
    );
  });

  const team = action({
    id: 'ba-7',
    kind: 'assign',
    ticketId: 'KAN-176',
    change: { field: 'assignee', old: null, new: 'team-2', runId: 'run-1' },
    toMember: { id: 'team-2', name: 'Backend team', kind: 'ai' },
    evidence: [],
    by: 'ai',
  });

  it('says what Undo does after a team got a ticket, and what it did', async () => {
    shown.refetchActions.mockImplementationOnce(async () => {
      shown.actions = { total: 1, items: [{ ...team, state: 'done', decidedBy: 'user' }], canChange: true };
      return {};
    });
    withActions([team]);
    await press('Why: Give KAN-176 to the Backend team?');
    await press('Yes, give it to the team');
    await press('Give it to the team');
    const ended = () => screen.getByTestId('suggestion-open').textContent;
    expect(ended()).toContain(
      'Undo stops the team and takes the ticket back from it; what it wrote so far stays in its branch.',
    );
    shown.refetchActions.mockImplementationOnce(async () => {
      shown.actions = { total: 1, items: [{ ...team, state: 'undone', decidedBy: 'user' }], canChange: true };
      return {};
    });
    await act(async () => {
      fireEvent.click(within(screen.getByTestId('suggestion-open')).getByRole('button', { name: /Undo/ }));
    });
    expect(ended()).toContain('Put back: nobody has KAN-176');
    expect(ended()).toContain(
      'The team stopped, and its work is kept in its branch. I do not ask this about KAN-176 again for 30 days.',
    );
  });

  it('says in the open suggestion that somebody else answered first', async () => {
    api.boardYes.mockRejectedValueOnce(refused({ state: 'done', decided_by: 'An Nguyen', decided_at: at(14, 8, 13) }));
    shown.refetchActions.mockImplementationOnce(async () => {
      shown.actions = {
        total: 1,
        items: [{ ...priority, state: 'done', decidedBy: 'An Nguyen', decidedAt: at(14, 8, 13) }],
        canChange: true,
      };
      return {};
    });
    withActions([priority]);
    await press('Why: Give KAN-162 a higher priority?');
    await press('Yes, make it high');
    const ended = screen.getByTestId('suggestion-open').textContent;
    expect(ended).toContain('An Nguyen already said yes');
    expect(ended).toContain('KAN-162 is High since 08:13. Your click changed nothing.');
  });

  it('takes no answer while offline, and says since when the list stands', async () => {
    onlineManager.setOnline(false);
    withActions([priority]);
    expect(screen.getByTestId('needs-yes').textContent).toContain(
      'Not connected. This is what the board last said, at 08:12.',
    );
    await press('Yes: Give KAN-162 a higher priority?');
    expect(api.boardYes).not.toHaveBeenCalled();
    onlineManager.setOnline(true);
  });

  it('shows its place while the list loads, and offers to try again when it cannot', async () => {
    shown.actionsPending = true;
    open();
    expect(screen.getByTestId('needs-yes-loading').textContent).toBe('Needs your yes');
    cleanup();
    shown.actionsPending = false;
    shown.actionsError = new Error('down');
    open();
    const card = screen.getByTestId('needs-yes-failed');
    expect(card.textContent).toContain("Couldn't load what needs your yes.");
    await press('Try again');
    expect(shown.refetchActions).toHaveBeenCalled();
    shown.actionsError = null;
  });

  it('says in the settings what a choice means, and when a choice was not saved', async () => {
    api.updateSettings.mockRejectedValueOnce(new Error('No connection'));
    withActions([]);
    await press('Settings');
    const settings = screen.getByTestId('may-settings');
    const choose = async (name: string, choice: string) => {
      await act(async () => {
        fireEvent.click(within(within(settings).getByRole('group', { name })).getByRole('radio', { name: choice }));
      });
    };
    await choose('Change a priority', 'Leaves it');
    // in the row of that choice, not at the top
    const row = within(settings).getByRole('group', { name: 'Change a priority' }).closest('.bh-row');
    expect(row?.textContent ?? '').toContain("Couldn't save this. Nothing was changed.");
  });

  it.each([
    [{ priority: 'does' }, 'Only when the board’s own count shows that it is wrong.'],
    [{ priority: 'leaves' }, 'What waits for your yes now stays. Nothing new of this kind comes.'],
  ] as const)('explains the choice %o under its kind', async (may, note) => {
    shown.actions = { total: 0, items: [], canChange: true };
    open({ schedule: { ...cfg, may: { ...cfg.may, ...may } } });
    await press('Settings');
    expect(screen.getByTestId('may-settings').textContent).toContain(note);
  });

  it('says since when a kind asks again, and why', async () => {
    shown.actions = { total: 0, items: [], canChange: true };
    open({ schedule: { ...cfg, may: { ...cfg.may, tag: 'asks' }, learned: { kind: 'tag', at: at(14, 8) } } });
    await press('Settings');
    expect(screen.getByTestId('may-settings').textContent).toContain(
      'It asks since 14 October: three tags were undone in 14 days.',
    );
  });

  it('shows somebody who only reads what waits, with the buttons switched off', () => {
    withActions([priority, tagged], { canChange: false });
    expect(screen.getByTestId('needs-yes').textContent).toContain(
      'You can read this project, not change it. A member who can change it answers here.',
    );
    for (const found of screen.getAllByRole('button', { name: /^(Yes|No|Undo)/ }))
      expect(found.getAttribute('aria-disabled')).toBe('true');
    expect(button('Why: Give KAN-162 a higher priority?')).toBeTruthy();
  });

  it.each([
    ['This ticket has no criteria. Can you add what must be true when it is done?', 'Ask for criteria on KAN-162?'],
    ['This ticket is missing criteria and a date. Can you add them?', 'Ask for what is missing on KAN-162?'],
    ['Nobody has this ticket. Can you say who takes it?', 'Comment on KAN-162?'],
    ['Do we still need the criteria from last year?', 'Comment on KAN-162?'],
  ])('asks about the comment "%s" with a title that says what it asks for', (comment, title) => {
    withActions([action({ kind: 'comment', change: { comment }, evidence: [] })]);
    expect(screen.getByTestId('suggestion-comment').querySelector('h4')?.textContent).toBe(title);
  });

  it('says that a Yes stops the team that is at work', async () => {
    const person = { id: 'm-2', name: 'Ha My', kind: 'human' };
    const busy = action({
      kind: 'assign',
      change: { field: 'assignee', old: 'team-1', new: 'm-2' },
      toMember: person,
      runActive: true,
      evidence: [],
    });
    withActions([busy]);
    expect(screen.getByTestId('suggestion-assign').textContent).toContain('Stops the team at work');
    await press(/^Why: /);
    expect(screen.getByTestId('suggestion-open').textContent).toContain(
      'The team now at work on it stops, and its work is kept in its branch.',
    );
  });

  it('says it was told, when the Yes to a row stops a team', async () => {
    const busy = action({
      kind: 'assign',
      change: { field: 'assignee', old: 'team-1', new: 'm-2' },
      toMember: { id: 'm-2', name: 'Ha My', kind: 'human' },
      runActive: true,
      evidence: [],
    });
    withActions([busy]);
    await press(/^Yes/);
    expect(api.boardYes).toHaveBeenCalledWith(busy.id, false, true);
  });

  it('claims no stop for a duplicate, which leaves the team at work', async () => {
    const change = { oldStatus: 'todo', duplicateOf: 'KAN-12' };
    withActions([action({ kind: 'duplicate', change, runActive: true, evidence: [] })]);
    expect(screen.getByTestId('suggestion-duplicate').textContent).not.toContain('Stops the team');
    await press(/^Why: /);
    expect(screen.getByTestId('suggestion-open').textContent).not.toContain('now at work on it stops');
  });

  it('claims no team at work when the Yes started none', () => {
    const idle = { ...team, state: 'undone' as const, decidedBy: 'user', change: { ...team.change, runId: undefined } };
    withActions([idle]);
    const rows = screen.getByTestId('done-for-you').textContent;
    expect(rows).toContain('nobody has it');
    expect(rows).not.toContain('The team stopped');
    expect(afterYes(team)).toBe('The Backend team has KAN-176 now');
    expect(afterYes({ ...team, runActive: true })).toBe('The Backend team has KAN-176 and works on it');
  });

  it.each<[BoardActionKind, BoardChange, string]>([
    ['duplicate', { oldStatus: 'backlog', duplicateOf: 'KAN-12' }, 'KAN-162 is in Backlog again'],
    ['criteria', { criteria: ['a', 'b', 'c'] }, 'the 3 criteria are gone'],
    ['criteria', { criteria: ['a'] }, 'the criterion is gone'],
  ])('says what an Undo of "%s" put back', (kind, change, fact) => {
    expect(afterUndo(action({ kind, change }))).toBe(`Put back: ${fact}`);
  });

  it('takes the keys from the heading of a card too', async () => {
    withActions([priority, date]);
    const heading = screen.getByRole('heading', { name: 'Needs your yes' });
    await act(async () => {
      fireEvent.keyDown(heading, { key: 'ArrowDown' });
    });
    expect(document.activeElement).toBe(button('Yes: Give KAN-162 a higher priority?'));
    await act(async () => {
      fireEvent.keyDown(heading, { key: 'n' });
    });
    expect(api.boardNo).toHaveBeenCalledWith('ba-1');
  });

  it('closes the question before a team starts by a click beside it, not inside it', async () => {
    withActions([start]);
    await press(/^Yes: /);
    const box = screen.getByRole('alertdialog');
    fireEvent.click(box);
    expect(screen.getByRole('alertdialog')).toBeTruthy();
    await act(async () => {
      fireEvent.click(box.parentElement as HTMLElement);
    });
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('shows five and the rest on demand', async () => {
    const many = Array.from({ length: 7 }, (_, i) => action({ id: `ba-${i}`, ticketId: `KAN-${i}` }));
    withActions(many);
    expect(screen.getAllByTestId('suggestion-priority')).toHaveLength(5);
    await press('Show all 7');
    expect(screen.getAllByTestId('suggestion-priority')).toHaveLength(7);
    // the focus goes to the first one that just appeared
    expect(document.activeElement).toBe(within(screen.getAllByTestId('suggestion-priority')[5]).getByText('Yes'));
    await press('Show 5');
    expect(screen.getAllByTestId('suggestion-priority')).toHaveLength(5);
  });

  it('looks again when another window answers a suggestion', () => {
    withActions([priority]);
    act(() => shown.event?.('{"type":"board_ai.action","project_id":"p1","id":"ba-1"}'));
    expect(shown.refetchActions).toHaveBeenCalledTimes(1);
    expect(shown.refetch).not.toHaveBeenCalled();
  });

  it('lets the owner say what it may do, and locks what it may only ask about', async () => {
    withActions([]);
    await press('Settings');
    const settings = screen.getByTestId('may-settings');
    expect(settings.textContent).toContain('It can ask you, but never does it by itself.');
    const row = (name: string) => within(within(settings).getByRole('group', { name }));
    const choice = (name: string, value: string | RegExp) =>
      row(name).getByRole<HTMLInputElement>('radio', { name: value });
    expect(choice('Add a tag', 'Does it').checked).toBe(true);
    expect(choice('Set or move a date', /^Does it\./).disabled).toBe(true);
    await act(async () => {
      fireEvent.click(choice('Change a priority', 'Does it'));
    });
    expect(api.updateSettings).toHaveBeenLastCalledWith('p1', { health: { may: { priority: 'does' } } });
    await act(async () => {
      fireEvent.click(choice('Set or move a date', 'Leaves it'));
    });
    expect(api.updateSettings).toHaveBeenLastCalledWith('p1', { health: { may: { dueDate: 'leaves' } } });
  });

  it('lets somebody who only reads change none of it', async () => {
    withActions([], { canChange: false });
    await press('Settings');
    const group = within(screen.getByTestId('may-settings')).getByRole<HTMLFieldSetElement>('group', {
      name: 'Add a tag',
    });
    expect(group.disabled).toBe(true);
  });
});

describe('the states of the design', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    vi.setSystemTime(NOW);
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.clearAllMocks();
    shown.actions = undefined;
    shown.ticket = undefined;
    shown.members = [];
  });

  const bot = { id: 'team-1', name: 'Frontend team', kind: 'ai' };
  const opened = async (item: BoardAction) => {
    withActions([item]);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /^Why: / }));
    });
    return screen.getByTestId('suggestion-open');
  };

  it.each([
    ['due_date', {}, 'Yes: the date changes at once and you can undo it.No:'],
    ['tag', { change: { tag: 'import' } }, 'Yes: it changes at once and you can undo it.No:'],
    ['status', { holder: 'Tran Vu' }, 'Yes: it moves at once and you can undo it. Tran Vu keeps it.No:'],
    ['status', {}, 'Yes: it moves at once and you can undo it.No:'],
    ['start', { toMember: bot }, 'Yes: I ask once more, because the team starts to work at once.No:'],
    ['assign', { toMember: bot }, 'Yes: I ask once more, because the team starts to work at once.No:'],
  ] as const)('says what a Yes to %s does (suggestion.open.%s)', async (kind, over, words) => {
    const card = await opened(action({ kind, ...over }));
    expect(card.textContent).toContain(words);
    const startsTeam = 'toMember' in over;
    expect(card.textContent?.includes('Uses your Claude plan')).toBe(startsTeam);
  });

  it.each([
    ['done', 'KAN-162 changed meanwhile: it is done. Nothing was changed.'],
    ['review', 'KAN-162 changed meanwhile: it is in Review. Nothing was changed.'],
    ['todo', 'KAN-162 changed meanwhile. Nothing was changed.'],
    [null, 'KAN-162 changed meanwhile: it is deleted. Nothing was changed.'],
  ])('says what became of a ticket whose suggestion is gone: %s (suggestion.open.gone)', async (status, words) => {
    api.boardYes.mockRejectedValueOnce(refused({ state: 'gone' }));
    shown.refetchActions.mockImplementationOnce(async () => {
      shown.actions = { total: 1, items: [{ ...priority, state: 'gone', ticketStatus: status }], canChange: true };
      return {};
    });
    await opened(priority);
    await press('Yes, make it high');
    expect(screen.getByTestId('suggestion-open').textContent).toContain(words);
  });

  const raised = action({ state: 'done', decidedBy: 'user', decidedAt: at(14, 8, 14), now: 'low' });
  const kept = () => api.boardUndo.mockRejectedValueOnce(refused({ reason: 'changed', by: 'Ha My' }));

  it('says on the row of a Yes what somebody made of it since (desk.done.changed_since_yes)', async () => {
    kept();
    withActions([raised]);
    await press(/^Undo: /);
    expect(screen.getByRole('alert').textContent).toBe('Ha My made it Low since. Nothing was changed.');
  });

  it('says on a row done by itself only who changed it (desk.done.changed_since)', async () => {
    kept();
    withActions([{ ...raised, decidedBy: null, decidedAt: null }]);
    await press(/^Undo: /);
    expect(screen.getByRole('alert').textContent).toBe('Changed by Ha My since. Nothing was changed.');
  });

  it('heads the open card with what stands now (suggestion.open.changed_since)', async () => {
    kept();
    shown.refetchActions.mockImplementationOnce(async () => {
      shown.actions = { total: 1, items: [{ ...raised, now: 'high' }], canChange: true };
      return {};
    });
    shown.refetchActions.mockImplementationOnce(async () => {
      shown.actions = { total: 1, items: [raised], canChange: true };
      return {};
    });
    await opened(priority);
    await press('Yes, make it high');
    await press('Undo');
    const card = screen.getByTestId('suggestion-open');
    expect(within(card).getByRole('heading').textContent).toBe('KAN-162 is Low now');
    expect(card.textContent).toContain('Changed by Ha My since. Nothing was changed.');
  });

  it('takes the line about a No away after ten seconds (desk.ask.refused)', async () => {
    shown.refetchActions.mockImplementationOnce(async () => {
      shown.actions = { total: 2, items: [{ ...priority, state: 'refused' }, date], canChange: true };
      return {};
    });
    withActions([priority, date]);
    await press('No: Give KAN-162 a higher priority?');
    const card = () => screen.getByTestId('needs-yes').textContent;
    const line = 'KAN-162 stays as it is. I do not ask this about it again for 30 days.';
    expect(card()).toContain(line);
    act(() => void vi.advanceTimersByTime(10_000));
    expect(card()).not.toContain(line);
  });

  it('lets a row somebody else answered leave after ten seconds (desk.ask.taken)', async () => {
    api.boardYes.mockRejectedValueOnce(refused({ state: 'done', decided_by: 'An Nguyen', decided_at: at(14, 8, 13) }));
    shown.refetchActions.mockImplementationOnce(async () => {
      shown.actions = { total: 1, items: [date], canChange: true };
      return {};
    });
    withActions([priority, date]);
    await press('Yes: Give KAN-162 a higher priority?');
    expect(screen.getByRole('alert').textContent).toContain('An Nguyen already said yes to KAN-162');
    act(() => void vi.advanceTimersByTime(10_000));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getAllByTestId(/^suggestion-/)).toHaveLength(1);
  });

  it.each([
    ['due_date', '2026-10-15', 'moved the date to 15 Oct'],
    ['due_date', null, 'removed the date'],
    ['priority', 'high', 'made the priority High'],
    ['status', 'in-progress', 'moved it to In progress'],
    ['assignee', 'm-1', 'gave it to Ha My'],
    ['acceptance_criterion', 'x', 'changed the acceptance criterion'],
  ])('says for a short while what somebody just did: %s (suggestion.open.changed)', async (field, to, deed) => {
    shown.members = [{ id: 'm-1', name: 'Ha My' }];
    const entry = (actor: string, after: number) => ({
      field,
      from: null,
      to,
      actor,
      at: new Date(NOW.getTime() + after).toISOString(),
    });
    // what was there when it opened is not news, and neither is what the person looking does
    shown.ticket = { activityLog: [entry('An Nguyen', -60_000), entry(currentActor(), 2000)] };
    const view = withActions([priority]);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /^Why: / }));
    });
    expect(text()).not.toContain('Changed just now');
    shown.ticket = { activityLog: [entry('An Nguyen', 1000), entry(currentActor(), 2000)] };
    view.rerender(tree());
    const line = `An Nguyen ${deed} · Changed just now`;
    expect(text()).toContain(line);
    // above the card, where the drawing has it
    expect(screen.getByTestId('suggestion-open').textContent).not.toContain(line);
    act(() => void vi.advanceTimersByTime(10_000));
    expect(text()).not.toContain(line);
  });

  it('reads the list again when a ticket changes while a suggestion is open, and not otherwise', async () => {
    // the server's announcement of a ticket names no project
    const tickets = JSON.stringify({ type: 'invalidate', topics: ['tickets'] });
    const send = async () => {
      await act(async () => {
        shown.event?.(tickets);
        shown.event?.(tickets);
      });
      act(() => void vi.advanceTimersByTime(200));
    };
    withActions([priority]);
    await send();
    expect(shown.refetchActions).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /^Why: / }));
    });
    await send();
    expect(shown.refetchActions).toHaveBeenCalledOnce();
  });

  it('keeps the focus on the Undo of the team just started, not on the row that moves out', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    const started = { ...start, state: 'done' as const, decidedBy: 'user', decidedAt: at(14, 8, 14), runActive: true };
    shown.refetchActions.mockImplementationOnce(async () => {
      shown.actions = { total: 2, items: [started, priority], canChange: true };
      return {};
    });
    withActions([start, priority]);
    const yes = 'Yes: Start the Frontend team on KAN-174?';
    button(yes).focus();
    await press(yes);
    await press('Start the team');
    act(() => void vi.advanceTimersByTime(200));
    expect(document.activeElement).toBe(button('Undo: Started the Frontend team, KAN-174'));
    vi.unstubAllGlobals();
  });

  const yesRaised = 'Yes: Give KAN-162 a higher priority?';
  const thenList = (items: BoardAction[]) =>
    shown.refetchActions.mockImplementationOnce(async () => {
      shown.actions = { total: items.length, items, canChange: true };
      return {};
    });

  it('offers to always do it on the row, and says what follows (desk.ask.list, desk.ask.always)', async () => {
    const tag = { ...tagged, state: 'suggested' as const, by: 'ai' as const };
    thenList([{ ...tag, state: 'done', decidedBy: 'user', decidedAt: at(14, 8, 14) }]);
    withActions([tag, { ...priority, by: 'ai' }]);
    // a priority the AI read has no such link
    expect(screen.queryByRole('button', { name: /^Yes, and always do this: Give/ })).toBeNull();
    await press(/^Yes, and always do this: /);
    expect(api.boardYes).toHaveBeenLastCalledWith(tag.id, true, false);
    expect(screen.getByTestId('needs-yes').textContent).toContain(
      'From now on I add a tag by myself when it fits and the project already uses it. Each one stands under “Done for you”. Change this in Settings',
    );
  });

  it('says which keys answer, only to somebody who may answer (desk.ask.list, desk.done.list)', () => {
    withActions([priority, tagged]);
    expect(screen.getByTestId('needs-yes').textContent).toContain('↑ ↓ move, Y yes, N no');
    expect(text()).toContain('U undo');
    cleanup();
    withActions([priority, tagged], { canChange: false });
    expect(text()).not.toContain('Y yes, N no');
    expect(text()).not.toContain('U undo');
  });

  it('keeps a row somebody else answered in its place (desk.ask.taken)', async () => {
    api.boardYes.mockRejectedValueOnce(refused({ state: 'done', decided_by: 'An Nguyen', decided_at: at(14, 8, 13) }));
    thenList([date]);
    withActions([priority, date]);
    await press(yesRaised);
    expect(screen.getAllByTestId(/^suggestion-/).map((row) => row.getAttribute('data-testid'))).toEqual([
      'suggestion-priority',
      'suggestion-due_date',
    ]);
  });

  it('goes on to the next one after a No (suggestion.open.done)', async () => {
    thenList([{ ...priority, state: 'refused', decidedBy: 'user' }, date]);
    withActions([priority, date]);
    await press('Why: Give KAN-162 a higher priority?');
    await press('No');
    await press('Open the next one');
    expect(within(screen.getByTestId('suggestion-open')).getByRole('heading', { level: 3 }).textContent).toContain(
      'KAN-120',
    );
  });

  it('offers no Undo of a Yes somebody else gave (suggestion.open.taken)', async () => {
    api.boardYes.mockRejectedValueOnce(refused({ state: 'done', decided_by: 'An Nguyen', decided_at: at(14, 8, 13) }));
    thenList([{ ...priority, state: 'done', decidedBy: 'An Nguyen', decidedAt: at(14, 8, 13) }]);
    await opened(priority);
    await press('Yes, make it high');
    const ended = screen.getByTestId('suggestion-open');
    expect(ended.textContent).toContain('An Nguyen already said yes');
    expect(within(ended).queryByRole('button', { name: /Undo/ })).toBeNull();
    expect(ended.textContent).toContain('Nothing else waits for you.');
  });

  it('shows a reader the answers, off, with the reason above the card (suggestion.open.no_right)', async () => {
    withActions([priority], { canChange: false });
    await press(/^Why: /);
    const card = screen.getByTestId('suggestion-open');
    const yes = within(card).getByRole('button', { name: 'Yes, make it high' });
    expect(yes.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(yes);
    const always = within(card).getByRole('button', { name: 'Always do this' });
    expect(always.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(always);
    fireEvent.click(within(card).getByRole('button', { name: 'No' }));
    expect(api.boardYes).not.toHaveBeenCalled();
    expect(api.boardNo).not.toHaveBeenCalled();
    expect(card.textContent).toContain('No: I do not ask this about KAN-162 again');
    expect(text()).toContain('You can read this project, not change it. A member who can change it answers here.');
  });

  it('stands the tickets of any other kind than a priority side by side (suggestion.open.duplicate)', async () => {
    const card = await opened(action({ kind: 'duplicate', change: { duplicateOf: 'KAN-170' } }));
    expect(card.querySelectorAll('.bh-evidence.is-pairs > *')).toHaveLength(2);
  });
});

describe('what a check-in suggests', () => {
  const answer = action({
    id: 'ba-answer',
    kind: 'answer',
    ticketId: 'KAN-150',
    change: { team: 'Frontend team', answer: 'Which date format do you want?', answeredAt: at(14, 7, 40) },
    reason: 'It said it is blocked.',
    by: 'ai',
    evidence: [],
  });
  const restart = action({
    id: 'ba-restart',
    kind: 'restart',
    ticketId: 'KAN-151',
    change: { team: 'Backend team', lastStepAt: at(14, 6, 52), done: 2, total: 4, of: 'criteria' },
    reason: 'No answer for 15 minutes.',
    by: 'rule',
    evidence: [],
  });

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.clearAllMocks();
    shown.actions = undefined;
  });

  it('shows what a blocked team said, and leads to the ticket to answer it', async () => {
    withActions([answer]);
    expect(text()).toContain('The Frontend team cannot go on with KAN-150');
    expect(text()).toContain('“Which date format do you want?”');
    await press(/^Answer on the ticket: /);
    expect(openTicket).toHaveBeenCalledWith('KAN-150');
    expect(api.boardYes).not.toHaveBeenCalled();
  });

  it('does nothing on Y in an answer row, which has no yes', async () => {
    withActions([answer]);
    button(/^Answer on the ticket: /).focus();
    await act(async () => {
      fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'y' });
    });
    expect(openTicket).not.toHaveBeenCalled();
    expect(api.boardYes).not.toHaveBeenCalled();
  });

  it('opens a blocked answer with the words of the team, and offers no Always', async () => {
    withActions([answer]);
    await press(/^Why: /);
    const one = screen.getByTestId('suggestion-open').textContent ?? '';
    expect(one).toContain('The team’s own answer. Board AI did not change it.');
    expect(one).toContain('I do not show this again; the question stays on the ticket.');
    expect(one).not.toContain('This one always asks you.');
    expect(screen.queryByRole('button', { name: 'Always do this' })).toBeNull();
    // it speaks as itself, and there is nothing that would change by a yes
    expect(one).toContain(`Frontend team ${clockText(new Date(at(14, 7, 40)))}“Which date format do you want?”`);
    expect(one).not.toContain('What changes');
    expect(one).not.toContain('Nothing has changed yet.');
  });

  it('asks before it stops a team that does not answer, and says what a Yes costs', async () => {
    withActions([restart]);
    expect(text()).toContain('Stop the Backend team and let it go on with KAN-151?');
    expect(text()).toContain('It goes on in the same conversation. Nothing it wrote is lost.');
    expect(text()).toContain('Uses your Claude plan');
    await press(/^Yes: /);
    expect(api.boardYes).toHaveBeenCalledWith('ba-restart', false, false);
  });

  it('opens a restart with what the board last saw', async () => {
    withActions([restart]);
    await press(/^Why: /);
    const one = screen.getByTestId('suggestion-open').textContent ?? '';
    // what was last seen stands with the ticket, not with what a yes does
    expect(screen.getByTestId('suggestion-open').querySelector('.bh-ticket')?.textContent).toContain(
      '2 of 4 criteria ticked',
    );
    expect(screen.getByTestId('suggestion-open').querySelector('.bh-paper')?.textContent).toBe(
      'The run stops and goes on in the same conversation. Nothing it wrote is lost.',
    );
    expect(one).toContain('This one always asks you. You cannot turn that off.');
    expect(one).toContain('The board saw no step, no command and no answer.');
    expect(one).toContain('it is left alone. I do not ask this run again for 2 hours.');
  });

  it('tells when it asked by the clock of this computer, not of the server', async () => {
    const asked = { ...restart.change, askedAt: at(14, 7, 30) };
    withActions([{ ...restart, change: asked, reason: 'I asked at 02:30, and there was no answer for 15 minutes.' }]);
    const own = `I asked at ${clockText(new Date(at(14, 7, 30)))}, and there was no answer for 15 minutes.`;
    expect(text()).toContain(own);
    await press(/^Why: /);
    expect(screen.getByTestId('suggestion-open').textContent).toContain(own);
  });

  it('tells when a blocked team was asked and answered by the same clock', async () => {
    const change = { ...answer.change, askedAt: at(14, 7, 30), answeredAt: at(14, 7, 41) };
    withActions([{ ...answer, change, reason: 'I asked at 02:30. It answered at 02:41:' }]);
    await press(/^Why: /);
    expect(screen.getByTestId('suggestion-open').textContent).toContain(
      `I asked at ${clockText(new Date(at(14, 7, 30)))}. It answered at ${clockText(new Date(at(14, 7, 41)))}:`,
    );
  });

  it('keeps a done check-in in the list without an Undo', () => {
    withActions([{ ...restart, state: 'done' }]);
    expect(text()).toContain('Stopped the Backend team, and it went on');
    expect(screen.queryByRole('button', { name: /^Undo: / })).toBeNull();
    // and no key is offered for it
    expect(screen.getByTestId('done-for-you').querySelector('kbd')).toBeNull();
  });
});

describe('the settings for asking teams', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    shown.actions = undefined;
  });

  it('turns asking teams on, and says it uses the plan', async () => {
    open();
    fireEvent.click(button('Settings'));
    const teams = screen.getByTestId('team-settings');
    expect(teams.textContent).toContain('After 25 minutes, one question. Each is one more turn for the team.');
    expect(teams.textContent).toContain('Uses your Claude plan');
    await act(async () => fireEvent.click(screen.getByRole('switch', { name: 'Ask teams that are quiet' })));
    expect(api.updateSettings).toHaveBeenLastCalledWith('p1', { health: { askTeams: true } });
  });

  it('lets stopping a silent team only be asked or left, with the first answer locked', async () => {
    withActions([]);
    fireEvent.click(button('Settings'));
    const row = screen.getByRole('group', { name: 'Stop a team that does not answer, and let it go on' });
    const radios = within(row).getAllByRole<HTMLInputElement>('radio');
    expect(radios.map((r) => r.disabled)).toEqual([true, false, false]);
    expect(radios[0].closest('label')?.title).toBe('It can ask you, but never does it by itself');
    await act(async () => fireEvent.click(within(row).getByRole('radio', { name: 'Leaves it' })));
    expect(api.updateSettings).toHaveBeenLastCalledWith('p1', {
      health: { may: { restart: 'leaves' } },
    });
  });

  it('stands after everything else in the settings', () => {
    open();
    fireEvent.click(button('Settings'));
    const teams = screen.getByTestId('team-settings');
    expect(teams.parentElement?.lastElementChild).toBe(teams);
  });
});

describe('the page Board AI', () => {
  it('says that it could not load, with "Try again", and shows nothing of the day', () => {
    shown.desk = undefined;
    shown.deskError = new Error('no answer');
    open();
    expect(screen.getByRole('alert').textContent).toContain("Couldn't load Board AI. no answer");
    expect(screen.queryByTestId('insight-stuck')).toBeNull();
    fireEvent.click(button('Try again'));
    expect(shown.refetchDesk).toHaveBeenCalled();
    shown.deskError = null;
  });

  it('after "Not here" asks nothing, says who chose it and counts once on a press', async () => {
    shown.desk = { ...today, mode: 'off' };
    withActions([priority]);
    expect(screen.queryByTestId('needs-yes')).toBeNull();
    const heading = screen.getByRole('heading', { name: 'Board AI' });
    for (const key of ['y', 'n']) await act(async () => void fireEvent.keyDown(heading, { key }));
    expect(api.boardYes).not.toHaveBeenCalled();
    expect(api.boardNo).not.toHaveBeenCalled();
    expect(screen.getByTestId('chose-off').textContent).toContain('An Nguyen chose “Not here”');
    expect(screen.queryByTestId('health-digest')).toBeNull();
    await press('Check the board now');
    expect(text()).toContain('Counted just now, without AI. Nothing was changed.');
    expect(screen.queryByTestId('chose-off')).toBeNull();
  });

  it('says that the AI does not help with the round, and leads to the setting', async () => {
    shown.desk = { ...today, aiOn: false };
    open();
    expect(screen.getByTestId('no-ai').textContent).toContain('I count what is stuck and late');
    fireEvent.click(button('Turn it on in Settings'));
    expect(screen.getByTestId('health-settings')).toBeTruthy();
  });

  it('gives a reader the buttons switched off', async () => {
    shown.actions = { total: 1, items: [priority], canChange: false };
    open();
    const yes = button('Yes: Give KAN-162 a higher priority?');
    expect(yes.getAttribute('aria-disabled')).toBe('true');
    await act(async () => void fireEvent.click(yes));
    await act(async () => void fireEvent.click(button('No: Give KAN-162 a higher priority?')));
    expect(api.boardYes).not.toHaveBeenCalled();
    expect(api.boardNo).not.toHaveBeenCalled();
    shown.actions = undefined;
  });

  it('says what happened to a finding that was dismissed', async () => {
    open();
    const row = screen.getByTestId('insight-stuck');
    await act(async () => void fireEvent.click(within(row).getByRole('button', { name: /^Dismiss: / })));
    expect(text()).toContain('is dismissed. It comes back only if it gets worse.');
  });

  it('keeps the Tab key inside the question before a team starts', async () => {
    withActions([start]);
    await press('Yes: Start the Frontend team on KAN-174?');
    expect(document.activeElement).toBe(button('Not now'));
    fireEvent.keyDown(document.activeElement!, { key: 'Tab' });
    expect(document.activeElement).toBe(button('Start the team'));
    fireEvent.keyDown(document.activeElement!, { key: 'Tab' });
    expect(document.activeElement).toBe(button('Not now'));
  });

  it('notes the visit once', async () => {
    shown.desk = today;
    await act(async () => void open());
    expect(api.visit).toHaveBeenCalledTimes(1);
    expect(api.visit).toHaveBeenCalledWith('p1');
  });

  it('shows the first look, and nothing else, until somebody chose', () => {
    shown.desk = { ...today, chosen: null };
    open();
    expect(screen.getByTestId('first-look')).toBeTruthy();
    expect(screen.queryByTestId('insight-stuck')).toBeNull();
    expect(screen.queryByLabelText('Ask Board AI')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Today' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Check the board now' })).toBeNull();
  });

  it('shows the lines of today, the teams and the field that asks', () => {
    shown.desk = today;
    open();
    expect(screen.getByTestId('desk-day').textContent).toContain('Good morning. 1 ticket is stuck.');
    expect(screen.getByTestId('teams-say').textContent).toContain('No team was asked in the last day.');
    expect(screen.getByLabelText('Ask Board AI')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Log' }).getAttribute('href')).toContain('member=board-ai');
  });

  it('opens the snoozed list from under the findings and leads back', () => {
    open({ snoozed: [{ ...panel().needsAction[0], id: 'i9', state: 'snoozed' }] });
    fireEvent.click(button('1 snoozed'));
    expect(button('Restore: Keep the width of a column')).toBeTruthy();
    fireEvent.click(button('Back to today'));
    expect(button('Dismiss: Keep the width of a column')).toBeTruthy();
  });
});

describe('the keys from the heading of the page', () => {
  it('lands on the Yes of the first suggestion, not on the ticket key before it', () => {
    shown.actions = { total: 1, canChange: true, items: [action({ state: 'suggested' })] };
    open();
    const heading = screen.getByRole('heading', { level: 2, name: 'Board AI' });
    heading.focus();
    fireEvent.keyDown(heading, { key: 'ArrowDown' });
    expect(document.activeElement?.getAttribute('data-key')).toBe('y');
  });
});

describe('the log that is not in order', () => {
  afterEach(() => {
    shown.logCare = undefined;
  });

  it('says so on the page, with the way to the red card', () => {
    shown.logCare = { state: 'broken', broken: { fault: 'missing' }, keep: { days: null } };
    open();
    const line = screen.getByTestId('log-broken-line');
    expect(line.textContent).toBe('The log is not in order: one entry is missing. Open the log');
    expect(within(line).getByRole('link', { name: 'Open the log' }).getAttribute('href')).toContain('aiteam=log');
  });

  it('says nothing while the log is in order', () => {
    open();
    expect(screen.queryByTestId('log-broken-line')).toBeNull();
  });
});
