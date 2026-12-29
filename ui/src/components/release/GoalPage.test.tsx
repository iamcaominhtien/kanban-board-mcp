// @vitest-environment jsdom
/** The goal page of a release (issue #495), state by state (design/detail/goal.html). */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GoalLine, GoalPoint, Release, ReleaseGoal } from '../../types/aiReleases';
import type { Ticket } from '../../types';

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() }));
vi.mock('../../api/client', () => ({ client: http }));

import { beforeGo } from '../ai/release/beforeGoFixtures';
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

/** The lines as the server names them: here by what they said first, so a test can follow one through its changes. */
const named = (...lines: [id: string, text: string][]): Partial<Release> => ({
  goal: { ...WRITTEN, doneWhen: lines.map(([, text]) => text) },
  lines: lines.map(([id, text]): GoalLine => ({ id, text })),
});
const RELOAD = 'Reload keeps them';
const OLD_LINK = 'An old link opens';
const BOTH: [string, string][] = [
  ['reload', RELOAD],
  ['link', OLD_LINK],
];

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
  point(id, { answer: { key: `${id}-a`, text: `Yes ${id}`, by, at: 'then' } });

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
    planning: {
      state: 'idle',
      planned: false,
      again: false,
      runId: null,
      team: null,
      why: null,
      asksRunId: null,
      readFailed: false,
    },
    changed: null,
    goal: goal(),
    lines: (over.goal?.doneWhen ?? []).map((text) => ({ id: text === RELOAD ? 'reload' : 'link', text })),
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
const sentTo = () => http.put.mock.calls.slice(-1)[0]?.[0];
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
    if (url.endsWith('/before-go')) return { data: beforeGo() };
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
    expect(http.post).toHaveBeenCalledWith('/releases/KAN-200/points/p1/answer', {
      option: 'p1-a',
      label: 'Yes p1',
      question: 'Question p1?',
    });
    await shows('1 point is not clear yet', 'One point I cannot decide for you', 'Works when the point is answered.');
    http.post.mockImplementation(answers(asked()));
    await press('Change the answer of point 1');
    expect(http.post).toHaveBeenLastCalledWith('/releases/KAN-200/points/p1/reopen', { at: 'then' });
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
    expect(http.post).toHaveBeenCalledWith('/releases/KAN-200/points/a/answer', {
      text: 'Only here',
      question: 'Question a?',
    });
    await press('Take all 5 suggestions');
    expect(http.post).toHaveBeenLastCalledWith('/releases/KAN-200/points/take-suggestions', {
      seen: five.map(({ id, text }) => ({ point: id, question: text, label: `Yes ${id}` })),
    });
  });

  it('“Take both suggestions” says which point somebody else had answered', async () => {
    show(asked());
    await shows('Question p1?');
    const theirs = point('p1', { answer: { key: 'p1-b', text: 'No p1', by: 'Ha Nguyen', at: 'then' } });
    http.post.mockImplementation(answers(asked({ points: [theirs, answered('p2')] })));
    await press('Take both suggestions');
    await shows('“Question p1?” was already answered by Ha Nguyen. That answer stays: “No p1”');
    expect(words()).not.toContain('“Question p2?” was already');
    await press('OK');
    expect(words()).not.toContain('was already answered');
  });

  it('while an answer is saved its field is away, and comes back with the words when it is refused', async () => {
    show(asked({ points: [point('p1')] }));
    await shows('Question p1?');
    const label = 'Or answer in your own words';
    type(label, 'Per person');
    let fail: (why: unknown) => void = () => undefined;
    http.post.mockReturnValueOnce(new Promise((_, reject) => (fail = reject)));
    await press('Send');
    expect(screen.queryByLabelText(label)).toBeNull();
    expect(words()).toContain('Saving');
    await act(async () => fail(refuse(409, 'The question has changed')));
    await shows('The question has changed');
    expect(document.activeElement).toBe(screen.getByLabelText(label));
    expect(screen.getByLabelText<HTMLInputElement>(label).value).toBe('Per person');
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
  const planning = (): Release =>
    asked({ points: [], planning: { ...release().planning, state: 'planning', planned: true } });
  const advance = async (ms: number) => {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });
  };

  it('starts the team at once, “Undo” stops it, and after 10 seconds the plan opens', async () => {
    show(asked({ points: [] }));
    await shows('Plan it');
    vi.useFakeTimers();
    http.post.mockImplementation(answers(planning()));
    fireEvent.click(button('Plan it'));
    await advance(0);
    expect(http.post).toHaveBeenLastCalledWith('/releases/KAN-200/plan');
    expect(words()).toContain('PM and BA write the plan. You get it once, to approve.');
    expect(document.activeElement).toBe(button('Undo'));
    noButton('Add a line');
    http.post.mockImplementation(answers(asked({ points: [] })));
    fireEvent.click(button('Undo'));
    await advance(0);
    expect(http.post).toHaveBeenLastCalledWith('/releases/KAN-200/plan/stop');
    expect(button('Add a line')).toBeTruthy();

    http.post.mockImplementation(answers(planning()));
    fireEvent.click(button('Plan it'));
    await advance(PLAN_UNDO_MS);
    expect(words()).toContain('PM and BA are writing the plan');
    expect(words()).toContain('You can close the page.');
  });

  it('an “Undo” that does not arrive says that the team still plans, and can be tried again', async () => {
    show(asked({ points: [] }));
    await shows('Plan it');
    http.post.mockImplementation(answers(planning()));
    await press('Plan it');
    http.post.mockRejectedValue(new Error('down'));
    await press('Undo');
    await shows('stop it. The team is still planning.');
    expect(words()).not.toContain('Nothing was changed');
    http.post.mockImplementation(answers(asked({ points: [] })));
    await press('Try again');
    expect(http.post).toHaveBeenLastCalledWith('/releases/KAN-200/plan/stop');
    expect(words()).not.toContain('The team is still planning');
    expect(button('Plan it')).toBeTruthy();
  });

  it('a refusal is said and nothing is planned', async () => {
    show(asked({ points: [] }));
    await shows('Plan it');
    http.post.mockRejectedValue(refuse(409, 'Add an AI team with a PM first.'));
    await press('Plan it');
    await shows('Add an AI team with a PM first.');
    expect(words()).not.toContain('PM and BA write the plan');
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
    http.put.mockImplementation(answers(asked(named(['reload', 'Reload: all on'], ['link', OLD_LINK]))));
    await act(async () => {
      fireEvent.keyDown(screen.getByLabelText('Line of “Done when”'), { key: 'Enter' });
    });
    expect(sentTo()).toBe('/releases/KAN-200/goal/lines/reload');
    expect(sent()).toEqual({ text: 'Reload: all on', was: RELOAD });
    await shows('Reload: all on');
  });

  it('a line is added, deleted and put back where it was', async () => {
    show(asked());
    await shows('Reload keeps them');
    await press('Add a line');
    type('Line of “Done when”', 'Third');
    http.put.mockImplementation(answers(asked(named(...BOTH, ['new', 'Third']))));
    await press('Save');
    expect(sentTo()).toMatch(/^\/releases\/KAN-200\/goal\/lines\/[0-9a-f]{32}$/);
    expect(sent()).toEqual({ text: 'Third', was: null });
    await press('An old link opens');
    http.put.mockImplementation(answers(asked(named(['reload', RELOAD], ['new', 'Third']))));
    await press('Delete');
    expect(sent()).toEqual({ text: '', was: OLD_LINK });
    await shows('Line deleted');
    http.put.mockImplementation(answers(asked(named(...BOTH, ['new', 'Third']))));
    await press('Undo');
    expect(sentTo()).toBe('/releases/KAN-200/goal/lines/link');
    expect(sent()).toEqual({ text: OLD_LINK, was: null, at: 1, back: true });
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
    board.release = asked(named(['reload', 'Their line'], ['link', OLD_LINK]));
    refused();
    await press('Save');
    await shows('Changed by Ha Nguyen', 'The line now says: “Their line”');
    expect(value('Your words')).toBe('My line');
    await press('Save mine');
    expect(sentTo()).toBe('/releases/KAN-200/goal/lines/reload');
    expect(sent()).toEqual({ text: 'My line', was: 'Their line' });
  });

  it('a refusal says nothing about the line of now while this window does not know it', async () => {
    show(asked());
    await shows(RELOAD);
    await press(RELOAD);
    type(LINE, 'My line');
    refused();
    await press('Save');
    await shows('Changed by Ha Nguyen', 'Your words are kept here.');
    expect(words()).not.toContain('The line now says');
    expect(value('Your words')).toBe('My line');
  });

  it('“Save mine” on a removed line adds it and touches no other line', async () => {
    show(asked());
    await shows(RELOAD);
    await press(RELOAD);
    type(LINE, 'My line');
    board.release = asked(named(['link', OLD_LINK], ['more', 'Another one']));
    refused();
    await press('Save');
    await shows('Changed by Ha Nguyen', 'The line was removed meanwhile.');
    http.put.mockImplementation(
      answers(asked(named(['link', OLD_LINK], ['more', 'Another one'], ['reload', 'My line']))),
    );
    await press('Save mine');
    expect(sentTo()).toBe('/releases/KAN-200/goal/lines/reload');
    expect(sent()).toEqual({ text: 'My line', was: null, at: 0, back: true });
    await shows(OLD_LINK, 'Another one', 'My line');
  });

  it('what is typed in one line stays while another is saved, deleted or refused', async () => {
    show(asked());
    await shows(RELOAD);
    await press(RELOAD);
    await press(OLD_LINK);
    const [first, second] = screen.getAllByLabelText(LINE);
    fireEvent.change(first, { target: { value: 'First, changed' } });
    let answer = () => undefined as void;
    http.put.mockImplementationOnce(async () => {
      await new Promise<void>((done) => {
        answer = done;
      });
      board.release = asked(named(['reload', 'First, changed'], ['link', OLD_LINK]));
      return { data: board.release };
    });
    await act(async () => {
      fireEvent.click(screen.getAllByRole('button', { name: 'Save' })[0]);
    });
    fireEvent.change(second, { target: { value: 'Typed meanwhile' } });
    await act(async () => answer());
    await waitFor(() => expect(button('First, changed')).toBeTruthy());
    expect(value(LINE)).toBe('Typed meanwhile');
    http.put.mockImplementation(answers(asked(named(['reload', 'First, changed'], ['link', 'Typed meanwhile']))));
    await press('Save');
    expect(sentTo()).toBe('/releases/KAN-200/goal/lines/link');
    expect(sent()).toEqual({ text: 'Typed meanwhile', was: OLD_LINK });
  });

  it('a line whose list moves under the hands keeps its field, its words and the focus', async () => {
    show(asked());
    await shows(OLD_LINK);
    await press(OLD_LINK);
    const field = screen.getByLabelText(LINE);
    type(LINE, 'Half typed');
    expect(document.activeElement).toBe(field);
    await look(asked(named(['a', 'New on top'], ['b', 'And one more'])));
    await waitFor(() => expect(button('New on top')).toBeTruthy());
    expect(document.activeElement).toBe(screen.getByLabelText(LINE));
    expect(value(LINE)).toBe('Half typed');
  });

  it('a line that could not be deleted keeps what was typed in it', async () => {
    show(asked());
    await shows(RELOAD);
    await press(RELOAD);
    type(LINE, 'Half typed');
    http.put.mockRejectedValueOnce(new Error('Network Error'));
    await press('Delete');
    await shows("Couldn't delete the line.");
    expect(value(LINE)).toBe('Half typed');
    // the note belongs to the line: it tries the delete again, and goes with it
    http.put.mockImplementation(answers(asked(named(['link', OLD_LINK]))));
    await press('Try again');
    expect(sent()).toEqual({ text: '', was: RELOAD });
    await shows('Line deleted');
    expect(words()).not.toContain("Couldn't delete");
    http.put.mockRejectedValueOnce(new Error('Network Error'));
    await press('Undo');
    await shows("Couldn't put the line back. It is still deleted.");
    http.put.mockImplementation(answers(asked(named(...BOTH))));
    await press('Undo');
    // the line is back, open, with the words that were typed in it
    await waitFor(() => expect(value(LINE)).toBe('Half typed'));
    expect(words()).not.toContain("Couldn't");
  });

  it('“Undo” after “Delete” gives back the words that were typed in the line, unsaved', async () => {
    show(asked());
    await shows(RELOAD);
    await press(RELOAD);
    type(LINE, 'Half typed');
    http.put.mockImplementation(answers(asked(named(['link', OLD_LINK]))));
    await press('Delete');
    await shows('Line deleted');
    http.put.mockImplementation(answers(asked(named(...BOTH))));
    http.put.mockClear();
    await press('Undo');
    await waitFor(() => expect(value(LINE)).toBe('Half typed'));
    // only the line went back: the typed words wait for “Save”
    expect(http.put).toHaveBeenCalledTimes(1);
    expect(sent()).toEqual({ text: RELOAD, was: null, at: 0, back: true });
    expect(document.activeElement).toBe(screen.getByLabelText(LINE));
    await press('Save');
    expect(sent()).toEqual({ text: 'Half typed', was: RELOAD });
  });

  it('typing after a delete that failed keeps the line: no “Try again” deletes the new words', async () => {
    show(asked());
    await shows(RELOAD);
    await press(RELOAD);
    http.put.mockRejectedValueOnce(new Error('Network Error'));
    await press('Delete');
    await shows("Couldn't delete the line.");
    type(LINE, 'Better words');
    noButton('Try again');
    expect(value(LINE)).toBe('Better words');
    put({ doneWhen: ['Better words', OLD_LINK] });
    await press('Save');
    expect(sent()).toEqual({ text: 'Better words', was: RELOAD });
  });

  it('a delete whose answer was lost shows as deleted once the line is seen to be gone', async () => {
    show(asked());
    await shows(RELOAD);
    await press(RELOAD);
    http.put.mockImplementationOnce(async () => {
      board.release = asked(named(['link', OLD_LINK]));
      throw new Error('Network Error');
    });
    await press('Delete');
    await shows('Line deleted');
    expect(words()).not.toContain("Couldn't");
    http.put.mockImplementation(answers(asked(named(...BOTH))));
    await press('Undo');
    expect(sent()).toEqual({ text: RELOAD, was: null, at: 0, back: true });
    await waitFor(() => expect(document.activeElement).toBe(button(RELOAD)));
  });

  it('a save whose answer was lost is not said to have changed nothing', async () => {
    show(asked());
    await shows(RELOAD);
    const lost = (next: Release) => async () => {
      board.release = next;
      throw new Error('Network Error');
    };
    await press(RELOAD);
    type(LINE, 'Better words');
    const saved = named(['reload', 'Better words'], ['link', OLD_LINK]);
    http.put.mockImplementationOnce(lost(asked(saved)));
    await press('Save');
    await waitFor(() => expect(button('Better words')).toBeTruthy());
    http.post.mockImplementationOnce(lost(asked({ ...saved, points: [answered('p1'), point('p2')] })));
    await press(/Yes p1/);
    await waitFor(() => expect(button('Change the answer of point 1')).toBeTruthy());
    expect(words()).not.toContain("Couldn't");
  });

  it('somebody else’s answer moves no focus: a space would take it back', async () => {
    show(asked());
    await shows('Question p1?');
    const own = screen.getAllByLabelText('Or answer in your own words')[0];
    own.focus();
    own.blur();
    await look(asked({ points: [answered('p1', 'Ha'), point('p2')] }));
    await waitFor(() => expect(button('Change the answer of point 1')).toBeTruthy());
    expect(document.activeElement).toBe(document.body);
  });

  it('words typed while an unchanged line is refused are not hidden', async () => {
    show(asked());
    await shows(RELOAD);
    await press(RELOAD);
    let fail: (why: unknown) => void = () => undefined;
    http.put.mockReturnValueOnce(new Promise((_, reject) => (fail = reject)));
    await press('Save');
    type(LINE, 'Mine after all');
    await act(async () => fail(refuse(409, 'Changed by Ha Nguyen')));
    await shows('Your words are kept here.');
    expect(value('Your words')).toBe('Mine after all');
  });

  it('an answer that comes back takes the focus from nobody who types', async () => {
    show(asked());
    await shows('Question p1?');
    let done: (now: unknown) => void = () => undefined;
    http.post.mockReturnValueOnce(new Promise((resolve) => (done = resolve)));
    await press(/Yes p1/);
    await press('For whom: Not written yet');
    const field = screen.getByLabelText('For whom');
    field.focus();
    board.release = asked({ points: [answered('p1'), point('p2')] });
    await act(async () => done({ data: board.release }));
    await waitFor(() => expect(button('Change the answer of point 1')).toBeTruthy());
    expect(document.activeElement).toBe(field);
  });

  it('a page of the release that opens leaves the focus with somebody typing beside it', async () => {
    const chat = document.body.appendChild(document.createElement('textarea'));
    chat.focus();
    show(asked());
    await shows('Question p1?');
    expect(document.activeElement).toBe(chat);
    chat.remove();
  });

  it('a long line is shown whole while it is changed', async () => {
    const long = 'A board with four hundred tickets opens as fast as it does today, also on the old phone';
    show(asked(named(['reload', RELOAD], ['link', long])));
    await shows(long);
    await press(RELOAD);
    expect(screen.getByLabelText<HTMLTextAreaElement>(LINE).rows).toBe(1);
    await press('Cancel');
    await press(long);
    expect(screen.getByLabelText<HTMLTextAreaElement>(LINE).rows).toBe(3);
  });

  it('words typed while the first goal is saved are kept', async () => {
    show(release());
    await shows('No goal yet');
    type('The goal', 'Filters');
    let answer = () => undefined as void;
    http.put.mockImplementationOnce(async () => {
      await new Promise<void>((done) => {
        answer = done;
      });
      board.release = release({ goal: goal({ goal: 'Filters' }) });
      return { data: board.release };
    });
    await act(async () => {
      fireEvent.blur(screen.getByLabelText('The goal'));
    });
    expect((screen.getByLabelText('The goal') as HTMLTextAreaElement).readOnly).toBe(true);
    // another look at the page shows the field again, open for typing
    await press('Release');
    await press('Goal');
    await shows('For whom');
    type('The goal', 'Filters stay');
    await act(async () => answer());
    await shows('Not asked yet');
    expect(value('The goal')).toBe('Filters stay');
    await press('Save');
    expect(sent()).toEqual({ field: 'goal', value: 'Filters stay', was: 'Filters' });
  });

  it('an answer in one’s own words is there again after “Change”, after another tab and when the PM asks again', async () => {
    const OWN = 'Or answer in your own words';
    const mine = point('p1', { answer: { key: null, text: 'Only here', by: 'user', at: 'then' } });
    show(asked({ points: [mine] }));
    await shows('Only here');
    http.post.mockImplementation(answers(asked({ points: [point('p1')] })));
    await press('Change the answer of point 1');
    expect((screen.getByLabelText(OWN) as HTMLInputElement).value).toBe('Only here');
    fireEvent.change(screen.getByLabelText(OWN), { target: { value: 'Only here, and there' } });
    await press('Release');
    await press('Goal');
    await shows('Question p1?');
    expect((screen.getByLabelText(OWN) as HTMLInputElement).value).toBe('Only here, and there');
    await look(asked({ points: [point('p2')] }));
    await shows('The PM no longer asks “Question p1?” Your words were: “Only here, and there”');
    await press('Clear');
    expect(words()).not.toContain('Only here, and there');
  });

  it('words typed at a point that somebody else answers are shown', async () => {
    show(asked());
    await shows('Question p1?');
    fireEvent.change(screen.getAllByLabelText('Or answer in your own words')[0], { target: { value: 'My answer' } });
    await look(asked({ points: [answered('p1', 'Ha'), point('p2')] }));
    await shows('Your words were not sent: “My answer”');
    await press('Clear');
    expect(words()).not.toContain('Your words were not sent');
  });

  it('a refusal gives the focus to the refused words, so a key pressed twice throws nothing away', async () => {
    show(asked());
    await shows(RELOAD);
    await press(RELOAD);
    type(LINE, 'My line');
    button('Save').focus();
    refused();
    await press('Save');
    await shows('Changed by Ha Nguyen');
    const mine = screen.getByLabelText('Your words');
    expect(document.activeElement).toBe(mine);
    // and nothing is saved over words that nobody has read yet
    fireEvent.keyDown(mine, { key: 'Enter' });
    await shows('Changed by Ha Nguyen', 'Your words are kept here.');
    expect(http.put).toHaveBeenCalledTimes(1);
    expect(value('Your words')).toBe('My line');
    // the field stays while the words pass through what the line said before
    type('Your words', RELOAD);
    expect(value('Your words')).toBe(RELOAD);
  });

  it('a line opened, not changed and removed meanwhile can be put back', async () => {
    show(asked());
    await shows(RELOAD);
    await press(RELOAD);
    board.release = asked(named(['link', OLD_LINK]));
    refused();
    await press('Save');
    await shows('The line was removed meanwhile.');
    noButton('Keep it');
    button('Leave it out');
    put({ doneWhen: [RELOAD, OLD_LINK] });
    await press('Put it back');
    expect(sent()).toEqual({ text: RELOAD, was: null, at: 0, back: true });
  });

  it('a save that did not come through gives the focus to “Try again”, and takes it from nobody', async () => {
    show(asked());
    await shows(RELOAD);
    await press(RELOAD);
    type(LINE, 'Better words');
    screen.getByLabelText(LINE).focus();
    http.put.mockRejectedValueOnce(new Error('Network Error'));
    await press('Save');
    await shows("Couldn't save.");
    expect(document.activeElement).toBe(button('Try again'));
    // the person is writing something else by now
    await press('For whom: Not written yet');
    const other = screen.getByLabelText('For whom');
    other.focus();
    http.put.mockRejectedValueOnce(new Error('Network Error'));
    await press('Try again');
    await waitFor(() => expect(http.put).toHaveBeenCalledTimes(2));
    expect(document.activeElement).toBe(other);
  });

  it('Esc and Enter of an input method do not close or save', async () => {
    show(asked());
    await shows(RELOAD);
    await press(RELOAD);
    type(LINE, 'Bộ lọc');
    const field = screen.getByLabelText(LINE);
    fireEvent.keyDown(field, { key: 'Escape', isComposing: true });
    fireEvent.keyDown(field, { key: 'Enter', keyCode: 229 });
    expect(value(LINE)).toBe('Bộ lọc');
    expect(http.put).not.toHaveBeenCalled();
    // nor does the page behind the field: the same keys at a point and in the goal
    fireEvent.keyDown(screen.getAllByLabelText('Or answer in your own words')[0], { key: 'Escape', keyCode: 229 });
    fireEvent.keyDown(document.body, { key: 'Escape', isComposing: true });
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(field, { key: 'Escape' });
    expect(screen.queryByLabelText(LINE)).toBeNull();
  });

  it('the keyboard leaves the board behind the page, and goes back to the card when it closes', async () => {
    const card = document.body.appendChild(document.createElement('button'));
    card.focus();
    const { unmount } = show(asked());
    await shows('Question p1?');
    expect(document.activeElement).toBe(document.body);
    unmount();
    expect(document.activeElement).toBe(card);
    card.remove();
  });

  it('a new release opens with the focus in its goal, whatever had it on the board', async () => {
    const card = document.body.appendChild(document.createElement('button'));
    card.focus();
    show(release());
    await shows('No goal yet');
    expect(document.activeElement).toBe(screen.getByLabelText('The goal'));
    card.remove();
  });

  it('the empty goal does not take the focus from somebody typing elsewhere', async () => {
    show(asked());
    await shows('For whom');
    await press('For whom: Not written yet');
    const field = screen.getByLabelText('For whom');
    field.focus();
    await look(asked({ goal: { ...WRITTEN, goal: '' } }));
    await waitFor(() => expect(screen.getByLabelText('The goal')).toBeTruthy());
    expect(document.activeElement).toBe(field);
  });

  it('a first goal left behind by a lost connection has its buttons and is not saved by itself', async () => {
    show(release());
    await shows('No goal yet');
    type('The goal', 'Filters stay');
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await act(async () => {
      window.dispatchEvent(new Event('offline'));
    });
    fireEvent.blur(screen.getByLabelText('The goal'));
    online.mockReturnValue(true);
    await act(async () => {
      window.dispatchEvent(new Event('online'));
    });
    expect(value('The goal')).toBe('Filters stay');
    expect(http.put).not.toHaveBeenCalled();
    put({ goal: 'Filters stay' });
    await press('Save');
    expect(sent()).toEqual({ field: 'goal', value: 'Filters stay', was: '' });
  });

  it('a refused delete shows the line of now, to keep or to delete', async () => {
    show(asked());
    await shows(RELOAD);
    await press(RELOAD);
    board.release = asked(named(['reload', 'Their line'], ['link', OLD_LINK]));
    refused();
    await press('Delete');
    await shows('Changed by Ha Nguyen', 'The line now says: “Their line”');
    expect(words()).not.toContain('Your words are kept here');
    noButton('Save mine');
    expect(document.activeElement).toBe(button('Keep it'));
    http.put.mockImplementation(answers(asked(named(['link', OLD_LINK]))));
    await press('Delete');
    expect(sent()).toEqual({ text: '', was: 'Their line' });
    await shows('Line deleted');
  });

  it('the browser asks before the tab closes over words that are nowhere else', async () => {
    // only what this page listens with: the pages of other tests are still in the window
    const listen = vi.spyOn(window, 'addEventListener');
    show(asked());
    await shows(RELOAD);
    await press(RELOAD);
    const guards = listen.mock.calls.filter(([name]) => name === 'beforeunload').map(([, guard]) => guard);
    listen.mockRestore();
    const page = new EventTarget();
    for (const guard of guards) page.addEventListener('beforeunload', guard);
    const asks = () => !page.dispatchEvent(new Event('beforeunload', { cancelable: true }));
    expect(asks()).toBe(false);
    type(LINE, 'My line');
    expect(asks()).toBe(true);
    await press('Cancel');
    expect(asks()).toBe(false);
    fireEvent.change(screen.getAllByLabelText('Or answer in your own words')[0], { target: { value: 'My answer' } });
    expect(asks()).toBe(true);
    http.post.mockImplementation(answers(asked({ points: [answered('p1'), point('p2')] })));
    await act(async () => {
      fireEvent.click(screen.getByText('Yes p1'));
    });
    await shows('1 point is not clear yet');
    // the person picked an answer beside their words: nothing is lost with them
    expect(asks()).toBe(false);
    expect(words()).not.toContain('Your words were not sent');
  });

  it('“Add a line” goes to the new line that is open', async () => {
    show(asked());
    await shows(RELOAD);
    await press('Add a line');
    type(LINE, 'New');
    screen.getByText('Done when').focus();
    button('Add a line').focus();
    await press('Add a line');
    expect(screen.getAllByLabelText(LINE)).toHaveLength(1);
    expect(document.activeElement).toBe(screen.getByLabelText(LINE));
  });

  it('a refusal for another reason than a change offers no “Save mine”', async () => {
    show(asked());
    await shows(RELOAD);
    await press(RELOAD);
    type(LINE, 'My line');
    http.put.mockRejectedValueOnce(refuse(409, 'The goal does not change while the release is ready or handed over.'));
    await press('Save');
    await shows('The goal does not change while');
    noButton('Save mine');
    expect(value(LINE)).toBe('My line');
  });

  it('an open line keeps its words when the line changes or goes underneath', async () => {
    show(asked());
    await shows('Reload keeps them');
    await press('Reload keeps them');
    type(LINE, 'Half typed');
    await look(asked(named(['link', OLD_LINK])));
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
    http.put.mockImplementation(answers(asked(named(['link', OLD_LINK]))));
    await press('Save');
    expect(sent()).toEqual({ text: '', was: RELOAD });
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
    expect(words().split('A change of the goal pauses the release.')).toHaveLength(before + 1);
  });

  it('a removed line is said to be removed', async () => {
    show(asked());
    await shows('Reload keeps them');
    await press('Reload keeps them');
    type(LINE, 'Mine');
    board.release = asked(named());
    http.put.mockRejectedValueOnce(refuse(409, 'Changed by PM'));
    await press('Save');
    await shows('The line was removed meanwhile.');
  });
});

describe('goal.field.empty', () => {
  const EMPTY = 'No line yet. Add how you will know it is done.';
  it('asks for a line once the page is written, and not before', async () => {
    show(release({ goal: goal({ goal: 'Filters stay' }) }));
    await shows('Not asked yet');
    expect(words()).not.toContain(EMPTY);
    cleanup();
    show(asked(named()));
    await shows(EMPTY);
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

  it('load failed for a draft with tickets: the words of its plan page', async () => {
    http.get.mockImplementation(async (url: string) => {
      if (url === '/releases')
        return { data: [{ key: 'KAN-200', version: '5.12', state: 'draft', tickets: ['KAN-1'], planned: true }] };
      throw new Error('down');
    });
    show(null);
    await shows('Couldn’t load the plan.', 'The plan of release 5.12');
  });

  it('load failed: says so and tries again', async () => {
    const get = http.get.getMockImplementation();
    http.get.mockImplementation(async (url: string) =>
      url === '/releases' ? { data: [{ key: 'KAN-200', version: '5.12', state: 'draft', tickets: [] }] } : get?.(url),
    );
    show(null);
    await shows('Couldn’t load the goal.', 'Release 5.12, Filters that stay');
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

describe('a question about the goal while the team is at work on the plan', () => {
  const atWork = { ...release().planning, state: 'checking' as const, planned: true };

  it('is off before the PM was asked, and says why', async () => {
    show(release({ goal: goal({ goal: 'Filters stay' }), planning: atWork }));
    // a release with a plan opens on it
    await shows('The plan of release');
    await press('Goal');
    await shows('Ask the PM');
    expect(isOff(button('Ask the PM'))).toBe(true);
    expect(button('Ask the PM').title).toBe('Wait for the team');
  });

  it('is not offered again after the PM has answered', async () => {
    show(asked({ planning: atWork }));
    await shows('The plan of release');
    await press('Goal');
    await shows('Plan it');
    noButton('Ask again');
  });
});
