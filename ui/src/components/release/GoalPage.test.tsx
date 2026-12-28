// @vitest-environment jsdom
/** The goal page of a release (issue #495), state by state (design/detail/goal.html). */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GoalPoint, Release, ReleaseGoal } from '../../types/aiReleases';
import type { Ticket } from '../../types';

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() }));
vi.mock('../../api/client', () => ({ client: http }));

import { AiBoardContext } from '../ai/aiUi';
import { ToastProvider } from '../Toast';
import { PLAN_UNDO_MS } from './GoalPage';
import { ReleaseScreens } from './ReleaseScreens';

const goal = (over: Partial<ReleaseGoal> = {}): ReleaseGoal => ({
  goal: '',
  forWhom: '',
  example: '',
  doneWhen: [],
  notThisTime: [],
  rejectIf: [],
  mustNotBreak: [],
  ...over,
});
const WRITTEN = goal({ goal: 'Filters stay', doneWhen: ['Reload keeps them', 'An old link opens'] });

const point = (id: string, over: Partial<GoalPoint> = {}): GoalPoint => ({
  id,
  text: `Question ${id}?`,
  options: [
    { key: `${id}-a`, label: `Yes ${id}`, cost: 'One column.', suggested: true, line: `Line ${id}` },
    { key: `${id}-b`, label: `No ${id}`, cost: '', suggested: false, line: '' },
  ],
  answer: null,
  ...over,
});
const answered = (id: string, by = 'user') =>
  point(id, { answer: { key: `${id}-a`, text: `Yes ${id}`, by, at: '', line: `Line ${id}` } });

function release(over: Partial<Release> = {}): Release {
  return {
    key: 'KAN-200',
    title: 'Filters that stay',
    projectId: 'kan',
    version: '5.12',
    branch: 'release/5.12',
    baseBranch: 'main',
    state: 'draft',
    pauseReason: null,
    approvedBy: null,
    approvedAt: null,
    prNumber: null,
    prUrl: null,
    tickets: [],
    blocked: null,
    noChecks: false,
    canChange: true,
    goal: goal(),
    said: '',
    points: [],
    asking: 'idle',
    askingWhy: null,
    askedTeam: null,
    pmTeams: [{ id: 'team-1', name: 'Frontend team' }],
    ...over,
  };
}
const asked = (over: Partial<Release> = {}) =>
  release({ goal: WRITTEN, said: 'The board remembers.', points: [point('p1'), point('p2')], ...over });

const HEAD = {
  id: 'KAN-200',
  title: 'Filters that stay',
  projectId: 'kan',
  type: 'release',
  status: 'in-progress',
  priority: 'medium',
  description: '',
  acceptanceCriteria: [],
  assignee: null,
  createdAt: '2026-12-24T09:12:00Z',
} as unknown as Ticket;
const board: { release: Release | null } = { release: null };
let client: QueryClient;
const openTeams = vi.fn();
const onClose = vi.fn();

const refuse = (status: number, detail: string) => ({ isAxiosError: true, response: { status, data: { detail } } });
/** The server takes the next request and answers with this release. */
const answers = (next: Release) => async () => {
  board.release = next;
  return { data: next };
};

function show(now: Release | null) {
  board.release = now;
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <AiBoardContext.Provider
        value={{ projectId: 'kan', members: new Map(), runsByTicket: new Map(), settings: null, openAiPage: openTeams }}
      >
        <ToastProvider>
          <ReleaseScreens ticket={HEAD} onClose={onClose} onOpenTicket={vi.fn()} onOpenAsTicket={vi.fn()} />
        </ToastProvider>
      </AiBoardContext.Provider>
    </QueryClientProvider>,
  );
}

const words = () => (document.body.textContent ?? '').replace(/\s+/g, ' ');
const shows = (...texts: string[]) =>
  waitFor(() => {
    for (const text of texts) expect(words()).toContain(text);
  });
const button = (name: string | RegExp) => screen.getByRole('button', { name }) as HTMLButtonElement;
const noButton = (name: string | RegExp) => expect(screen.queryByRole('button', { name })).toBeNull();
const isOff = (el: HTMLElement) => el.getAttribute('aria-disabled') === 'true';
const press = async (name: string | RegExp) => {
  await act(async () => {
    fireEvent.click(button(name));
  });
};
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

const put = (next: Partial<ReleaseGoal>) =>
  http.put.mockImplementation(answers(asked({ goal: { ...WRITTEN, ...next } })));
const sent = () => {
  const [call] = http.put.mock.calls.slice(-1);
  return call?.[1];
};

beforeEach(() => {
  for (const mock of Object.values(http)) mock.mockReset();
  http.get.mockImplementation(async (url: string) => {
    if (url === '/releases/KAN-200') {
      if (!board.release) throw refuse(500, 'down');
      return { data: board.release };
    }
    return { data: [] };
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('goal.page before the PM', () => {
  it('empty: the goal stands open, nothing can be asked or planned', async () => {
    show(release());
    await shows('Release 5.12, Filters that stay', 'No goal yet', 'Write one sentence about what should be true');
    expect(isOff(button('Ask the PM'))).toBe(true);
    expect(isOff(button('Plan it'))).toBe(true);
    expect(words()).toContain('Write the goal first');
    http.put.mockImplementation(answers(release({ goal: goal({ goal: 'Filters stay' }) })));
    type('The goal', '  Filters stay ');
    await act(async () => {
      fireEvent.blur(screen.getByLabelText('The goal'));
    });
    expect(http.put).toHaveBeenCalledWith('/releases/KAN-200/goal', { field: 'goal', value: 'Filters stay', was: '' });
    await shows('Not asked yet', 'I say it back in my own words');
  });

  it('sentence: the PM of the chosen team is asked', async () => {
    const teams = [
      { id: 'team-1', name: 'Frontend team' },
      { id: 'team-2', name: 'Backend team' },
    ];
    show(release({ goal: goal({ goal: 'Filters stay' }), pmTeams: teams }));
    await shows('Ask the PM of');
    fireEvent.change(screen.getByLabelText('Ask the PM of'), { target: { value: 'team-2' } });
    http.post.mockImplementation(answers(release({ goal: goal({ goal: 'Filters stay' }), asking: 'asking' })));
    await press('Ask the PM');
    expect(http.post).toHaveBeenCalledWith('/releases/KAN-200/ask', { teamId: 'team-2' });
    await shows('PM at work', 'PM is reading your goal', 'You can go on writing. What you change is kept.');
    expect(words()).toContain('Wait for the PM, or stop it');
    await press('Stop');
    expect(http.post).toHaveBeenLastCalledWith('/releases/KAN-200/ask/stop');
  });

  it('asking: looks again until the PM’s run has ended', async () => {
    show(release({ goal: goal({ goal: 'Filters stay' }), asking: 'asking' }));
    await shows('PM is reading your goal');
    board.release = asked();
    await waitFor(() => expect(words()).toContain('2 points are not clear yet'), { timeout: 4000 });
  });

  it('by hand: what was written may be planned without asking', async () => {
    show(release({ goal: WRITTEN }));
    await shows('Not asked yet. Ask the PM, or plan it as it is.');
    expect(isOff(button('Plan it'))).toBe(false);
  });

  it('no team with a PM: says so and opens the teams', async () => {
    show(release({ pmTeams: [] }));
    await shows('This project has no team with a PM.');
    await press('Open the teams');
    expect(openTeams).toHaveBeenCalled();
  });

  it('failed: what was written is kept and the PM is asked again', async () => {
    show(release({ goal: WRITTEN, asking: 'failed', askedTeam: 'team-1' }));
    await shows('The PM’s run failed. What you wrote is kept.');
    http.post.mockImplementation(answers(asked({ asking: 'asking' })));
    await press('Ask again');
    expect(http.post).toHaveBeenCalledWith('/releases/KAN-200/ask', { teamId: 'team-1' });
    await shows('Your lines stay as you wrote them.');
  });
});

describe('goal.page with points', () => {
  it('counts what is open and keeps Plan it off until all are answered', async () => {
    show(asked());
    await shows('2 points are not clear yet', 'Two points I cannot decide for you', 'Take both suggestions');
    expect(words()).toContain('Works when both points are answered.');
    fireEvent.click(button('Plan it'));
    expect(words()).not.toContain('PM and BA write the plan');
    http.post.mockImplementation(answers(asked({ points: [answered('p1'), point('p2')] })));
    await press(/Yes p1/);
    expect(http.post).toHaveBeenCalledWith('/releases/KAN-200/points/p1/answer', { option: 'p1-a' });
    await shows('1 point is not clear yet', 'One point I cannot decide for you', 'Works when the point is answered.');
    http.post.mockImplementation(answers(asked()));
    await press('Change the answer of point 1');
    expect(http.post).toHaveBeenLastCalledWith('/releases/KAN-200/points/p1/reopen');
  });

  it('takes words of one’s own, and every suggestion at once', async () => {
    const five = ['a', 'b', 'c', 'd', 'e'].map((id) => point(id));
    show(asked({ points: five }));
    await shows('5 points I cannot decide for you', 'Take all 5 suggestions', 'Works when all 5 points are answered.');
    const first = within(screen.getByRole('region', { name: 'Point 1' }));
    expect(isOff(first.getByRole('button', { name: 'Send' }))).toBe(true);
    fireEvent.change(first.getByLabelText('Or answer in your own words'), { target: { value: ' Only here ' } });
    http.post.mockImplementation(answers(asked({ points: five })));
    await act(async () => {
      fireEvent.click(first.getByRole('button', { name: 'Send' }));
    });
    expect(http.post).toHaveBeenCalledWith('/releases/KAN-200/points/a/answer', { text: 'Only here' });
    await press('Take all 5 suggestions');
    expect(http.post).toHaveBeenLastCalledWith('/releases/KAN-200/points/take-suggestions');
  });

  it('says why an answer was not kept', async () => {
    show(asked());
    await shows('Question p1?');
    http.post.mockRejectedValueOnce(new Error('Network Error'));
    await press(/Yes p1/);
    await shows("Couldn't save the answer. Nothing was changed.");
    http.post.mockRejectedValueOnce(refuse(409, 'Changed by Ha Nguyen'));
    await press('Try again');
    await shows('Changed by Ha Nguyen');
  });

  it('says for 10 seconds that somebody else answered', async () => {
    show(asked());
    await shows('Question p1?');
    vi.useFakeTimers();
    await act(async () => {
      client.setQueryData(['ai', 'releases', 'one', 'KAN-200'], asked({ points: [answered('p1', 'Ha'), point('p2')] }));
      await vi.advanceTimersByTimeAsync(10);
    });
    expect(words()).toContain('Ha answered a point just now.');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(words()).not.toContain('answered a point just now');
  });

  it('clear: nothing is open', async () => {
    show(asked({ points: [answered('p1'), answered('p2')] }));
    await shows('Clear', 'Nothing is open. Smaller choices are taken for you and marked.');
    expect(isOff(button('Plan it'))).toBe(false);
    expect(button('Ask again')).toBeTruthy();
  });
});

describe('Plan it', () => {
  it('can be undone for 10 seconds, then the tickets open; nothing is sent', async () => {
    show(asked({ points: [] }));
    await shows('Plan it');
    vi.useFakeTimers();
    fireEvent.click(button('Plan it'));
    expect(words()).toContain('PM and BA write the plan. You get it once, to approve.');
    expect(document.activeElement).toBe(button('Undo'));
    noButton('Add a line');
    fireEvent.click(button('Undo'));
    expect(button('Add a line')).toBeTruthy();
    fireEvent.click(button('Plan it'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(PLAN_UNDO_MS);
    });
    expect(words()).toContain('The team does not write plans yet. Add the tickets here.');
    expect(http.post).not.toHaveBeenCalled();
    expect(http.put).not.toHaveBeenCalled();
  });
});

describe('goal.field', () => {
  it('a line is changed with Enter and left with Esc, which does not close the page', async () => {
    show(asked());
    await shows('Reload keeps them');
    await press('Reload keeps them');
    const field = screen.getByLabelText('Line of “Done when”');
    fireEvent.keyDown(field, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
    expect(http.put).not.toHaveBeenCalled();
    await press('Reload keeps them');
    type('Line of “Done when”', 'Reload: all on');
    put({ doneWhen: ['Reload: all on', 'An old link opens'] });
    await act(async () => {
      fireEvent.keyDown(screen.getByLabelText('Line of “Done when”'), { key: 'Enter' });
    });
    expect(sent()).toEqual({
      field: 'done_when',
      value: ['Reload: all on', 'An old link opens'],
      was: WRITTEN.doneWhen,
    });
    await shows('Reload: all on');
  });

  it('a line is added, deleted and put back where it was', async () => {
    show(asked());
    await shows('Reload keeps them');
    await press('Add a line');
    type('Line of “Done when”', 'Third');
    put({ doneWhen: [...WRITTEN.doneWhen, 'Third'] });
    await press('Save');
    expect(sent()?.value).toEqual([...WRITTEN.doneWhen, 'Third']);
    await press('Reload keeps them');
    put({ doneWhen: ['An old link opens', 'Third'] });
    await press('Delete');
    await shows('Line deleted');
    put({ doneWhen: [...WRITTEN.doneWhen, 'Third'] });
    await press('Undo');
    expect(sent()).toEqual({
      field: 'done_when',
      value: ['Reload keeps them', 'An old link opens', 'Third'],
      was: ['An old link opens', 'Third'],
    });
    await waitFor(() => expect(words()).not.toContain('Line deleted'));
  });

  it('keeps the person’s words when somebody else saved first', async () => {
    show(asked());
    await shows('For whom');
    await press('For whom: Not written yet');
    type('For whom', 'My words');
    board.release = asked({ goal: { ...WRITTEN, forWhom: 'Their words' } });
    http.put.mockRejectedValueOnce(refuse(409, 'Changed by Ha Nguyen'));
    await press('Save');
    await shows('Changed by Ha Nguyen', 'Your words are kept here.', 'Their words');
    expect((screen.getByLabelText('Your words') as HTMLTextAreaElement).value).toBe('My words');
    put({ forWhom: 'My words' });
    await press('Save mine');
    expect(sent()).toEqual({ field: 'for_whom', value: 'My words', was: 'Their words' });
  });

  it('keeps the words and offers another try when nothing came back', async () => {
    show(asked());
    await shows('Not this time');
    await press('Not this time: Not written yet');
    type('Not this time', 'One\n\n Two ');
    http.put.mockRejectedValueOnce(new Error('Network Error'));
    await press('Save');
    await shows("Couldn't save. Nothing was changed.");
    put({ notThisTime: ['One', 'Two'] });
    await press('Try again');
    expect(sent()).toEqual({ field: 'not_this_time', value: ['One', 'Two'], was: [] });
  });
});

describe('the Release page', () => {
  it('shows the goal of the goal page, not “No goal written yet”', async () => {
    show(release({ goal: goal({ goal: 'Filters stay' }), state: 'running' }));
    await shows('Filters stay');
    expect(words()).not.toContain('No goal written yet.');
  });
});

describe('goal.page keeps what was typed', () => {
  const value = (label: string) => (screen.getByLabelText(label) as HTMLTextAreaElement).value;
  const LINE = 'Line of “Done when”';
  const look = async (next: Release) => {
    board.release = next;
    await act(async () => {
      await client.invalidateQueries();
    });
  };
  const refused = () => http.put.mockRejectedValueOnce(refuse(409, 'Changed by Ha Nguyen'));

  it('a refused line keeps the words and replaces that line on “Save mine”', async () => {
    show(asked());
    await shows('Reload keeps them');
    await press('Reload keeps them');
    type(LINE, 'My line');
    board.release = asked({ goal: { ...WRITTEN, doneWhen: ['Their line', 'An old link opens'] } });
    refused();
    await press('Save');
    await shows('Changed by Ha Nguyen', 'The line now says: “Their line”');
    expect(value('Your words')).toBe('My line');
    put({ doneWhen: ['My line', 'An old link opens'] });
    await press('Save mine');
    expect(sent()).toEqual({
      field: 'done_when',
      value: ['My line', 'An old link opens'],
      was: ['Their line', 'An old link opens'],
    });
  });

  it('an open line keeps its words when the line changes or goes underneath', async () => {
    show(asked());
    await shows('Reload keeps them');
    await press('Reload keeps them');
    type(LINE, 'Half typed');
    await look(asked({ goal: { ...WRITTEN, doneWhen: ['An old link opens'] } }));
    await waitFor(() => expect(screen.queryByText('Reload keeps them')).toBeNull());
    expect(value(LINE)).toBe('Half typed');
  });

  it('the first goal is not lost when somebody else writes it first', async () => {
    show(release());
    await shows('No goal yet');
    type('The goal', 'My goal');
    await look(release({ goal: goal({ goal: 'Their goal' }) }));
    expect(value('The goal')).toBe('My goal');
    refused();
    await act(async () => {
      fireEvent.keyDown(screen.getByLabelText('The goal'), { key: 'Enter' });
    });
    await shows('Changed by Ha Nguyen', 'The text now says: “Their goal”');
    expect(value('Your words')).toBe('My goal');
  });

  it('a lost connection leaves the editor and its words, with saving off', async () => {
    show(asked());
    await shows('For whom');
    await press('For whom: Not written yet');
    type('For whom', 'My words');
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await act(async () => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(value('For whom')).toBe('My words');
    expect(isOff(button('Save'))).toBe(true);
    online.mockReturnValue(true);
    await act(async () => {
      window.dispatchEvent(new Event('online'));
    });
    expect(value('For whom')).toBe('My words');
    expect(isOff(button('Save'))).toBe(false);
  });

  it('a refusal that is no conflict offers no “Save mine”', async () => {
    show(asked());
    await shows('For whom');
    await press('For whom: Not written yet');
    type('For whom', 'Too long');
    http.put.mockRejectedValueOnce(refuse(400, 'for_whom has at most 4000 characters.'));
    await press('Save');
    await shows('for_whom has at most 4000 characters.');
    noButton('Save mine');
  });

  it('after “Change” an answer of one’s own can be typed, and nothing takes the focus on opening', async () => {
    show(asked({ points: [answered('p1'), point('p2')] }));
    await shows('1 point is not clear yet');
    expect(document.activeElement).toBe(document.body);
    http.post.mockImplementation(answers(asked()));
    await press('Change the answer of point 1');
    await waitFor(() => expect(document.activeElement?.textContent).toContain('Yes p1'));
    const own = screen.getAllByLabelText('Or answer in your own words')[0];
    own.focus();
    fireEvent.change(own, { target: { value: 'm' } });
    expect(document.activeElement).toBe(own);
  });

  it('a reader gets no “Plan it”', async () => {
    show(release({ goal: WRITTEN, canChange: false }));
    await shows('You can read this project, not change it.', 'Not asked yet.');
    noButton('Plan it');
    expect(words()).not.toContain('Nothing is open');
  });

  it('a PM that waits says why, and Plan it stays off', async () => {
    show(release({ goal: WRITTEN, asking: 'waiting', askingWhy: 'AI is paused.' }));
    await shows('PM is waiting', 'AI is paused.', 'Wait for the PM, or stop it');
    expect(words()).not.toContain('PM is reading your goal');
  });
});

describe('goal.page after the first tester round', () => {
  const LINE = 'Line of “Done when”';
  const enter = async (label: string) => {
    screen.getByLabelText(label).focus();
    await act(async () => {
      fireEvent.keyDown(screen.getByLabelText(label), { key: 'Enter' });
    });
  };

  it('another line and another tab keep what was typed', async () => {
    show(asked());
    await shows('Reload keeps them');
    await press('Reload keeps them');
    type(LINE, 'Half typed');
    await press('An old link opens');
    expect(screen.getAllByLabelText(LINE).map((el) => (el as HTMLTextAreaElement).value)).toEqual([
      'Half typed',
      'An old link opens',
    ]);
    await press('Release');
    await press('Goal');
    await shows('For whom');
    expect((screen.getAllByLabelText(LINE)[0] as HTMLTextAreaElement).value).toBe('Half typed');
  });

  it('a line saved empty is deleted and can be put back', async () => {
    show(asked());
    await shows('Reload keeps them');
    await press('Reload keeps them');
    type(LINE, ' ');
    put({ doneWhen: ['An old link opens'] });
    await press('Save');
    await shows('Line deleted', 'Undo');
  });

  it('the focus goes back to the text after its editor closes', async () => {
    show(asked());
    await shows('For whom');
    await press('For whom: Not written yet');
    screen.getByLabelText('For whom').focus();
    await act(async () => {
      fireEvent.keyDown(screen.getByLabelText('For whom'), { key: 'Escape' });
    });
    await waitFor(() => expect(document.activeElement).toBe(button('For whom: Not written yet')));
    await press('Reload keeps them');
    put({ doneWhen: WRITTEN.doneWhen });
    await enter(LINE);
    await waitFor(() => expect(document.activeElement).toBe(button('Reload keeps them')));
  });

  it('“Ask the PM” leaves the focus on “Stop”', async () => {
    show(release({ goal: goal({ goal: 'Filters stay' }) }));
    await shows('Not asked yet');
    http.post.mockImplementation(answers(release({ goal: goal({ goal: 'Filters stay' }), asking: 'asking' })));
    button('Ask the PM').focus();
    await press('Ask the PM');
    await waitFor(() => expect(document.activeElement).toBe(button('Stop')));
  });

  it('a running release warns of the pause where the words are typed', async () => {
    show(asked({ state: 'running' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Goal' })).not.toBeNull());
    await press('Goal');
    await shows('For whom');
    const before = words().split('A change of the goal pauses the release.').length;
    await press('For whom: Not written yet');
    expect(words().split('A change of the goal pauses the release.').length).toBe(before + 1);
  });

  it('a removed line is said to be removed', async () => {
    show(asked());
    await shows('Reload keeps them');
    await press('Reload keeps them');
    type(LINE, 'Mine');
    board.release = asked({ goal: { ...WRITTEN, doneWhen: [] } });
    http.put.mockRejectedValueOnce(refuse(409, 'Changed by PM'));
    await press('Save');
    await shows('The line was removed meanwhile.');
  });
});

describe('goal.page by the state of the release', () => {
  const read = async (over: Partial<Release>, ...texts: string[]) => {
    show(asked({ points: [], ...over }));
    if (over.state && over.state !== 'draft') {
      await waitFor(() => expect(button('Goal')).toBeTruthy());
      await press('Goal');
    }
    await shows(...texts);
  };

  it('a running release opens on Release, and its goal warns of the pause', async () => {
    await read({ state: 'running' }, 'Approved', 'A change of the goal pauses the release.');
    expect(button('Add a line')).toBeTruthy();
  });

  it('a paused release whose goal changed points to the plan', async () => {
    await read(
      { state: 'paused', pauseReason: { code: 'goal', by: 'user', text: '' } },
      'The goal changed. Read it and approve it again to go on.',
    );
    await press('See the plan');
    noButton('See the plan');
  });

  it.each([
    ['ready', 'The goal does not change while the release is ready or handed over.'],
    ['released', 'The goal of a released release does not change.'],
  ] as const)('%s: the page is read', async (state, text) => {
    await read({ state }, text);
    noButton('Add a line');
    noButton(/^The goal:/);
  });

  it('no right: the page is read and the answers are off', async () => {
    show(asked({ canChange: false }));
    await shows('You can read this project, not change it.', 'Question p1?');
    noButton('Add a line');
    noButton('Take both suggestions');
    expect(isOff(button(/Yes p1/))).toBe(true);
  });

  it('offline: says what it shows and takes nothing', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    client = new QueryClient();
    show(asked());
    await shows('Not connected. This is what the board last said, at');
    noButton('Add a line');
    expect(isOff(button('Plan it'))).toBe(true);
  });

  it('load failed: says so and tries again', async () => {
    show(null);
    await shows('Couldn’t load the goal.');
    board.release = asked();
    await press('Try again');
    await shows('2 points are not clear yet');
  });

  it('a draft links to its tickets, and Plan is not open', async () => {
    show(asked());
    await shows('No plan yet');
    expect(isOff(button('Plan'))).toBe(true);
    await press('Release');
    await shows('KAN-200 · Release 5.12');
  });
});
