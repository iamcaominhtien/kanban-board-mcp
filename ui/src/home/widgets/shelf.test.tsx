// @vitest-environment jsdom
/** What the widgets below the board do: what a click sends and opens, and what they say when it does not work. */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { question } from '../kit/states';
import { boxOf } from '../layout';
import { defaultPlaces } from '../places';
import { Shelf } from '../Shelf';
import type { HomeSnapshot, HomeUsage } from '../types';
import { widgetOf } from '.';
import { short, sinceDay } from './format';

const get = vi.hoisted(() => vi.fn());
const post = vi.hoisted(() => vi.fn());
const patch = vi.hoisted(() => vi.fn());
vi.mock('../../api/client', () => ({ client: { get, post, patch } }));

const NOW = Date.parse('2026-10-14T14:32:00Z');

const snapshot = (over: Partial<HomeSnapshot> = {}): HomeSnapshot => ({
  at: '2026-10-14T14:32:00Z',
  project: { id: 'p1', name: 'KAN', prefix: 'KAN' },
  projects: [],
  days: 7,
  columns: [],
  reviews: [],
  ...over,
});

const ask = vi.fn();

function show(id: string, data: HomeSnapshot, off = false, size = widgetOf(id)!.sizes[0]) {
  const Body = widgetOf(id)!.component;
  const props = { size, state: 'ready' as const, now: NOW, off, otherProject: null };
  const view = render(<Body {...props} snapshot={data} ask={ask} retry={vi.fn()} />);
  return (next: HomeSnapshot) => view.rerender(<Body {...props} snapshot={next} ask={ask} retry={vi.fn()} />);
}

const wait = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));
const button = (name: string) => screen.getByRole('button', { name });
const click = async (name: string) => {
  fireEvent.click(button(name));
  await wait();
};
const said = () => document.body.textContent ?? '';
const widget = () => document.querySelector('section') as HTMLElement;
const refused = (detail: string) => Object.assign(new Error(detail), { response: { data: { detail } } });

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  vi.clearAllMocks();
  post.mockResolvedValue({ data: question('q1', { state: 'answering', undoLeftMs: 10_000 }) });
  get.mockResolvedValue({ data: [question('q1', { state: 'answered' })] });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('Your turn', () => {
  const one = snapshot({ questions: [question('q1')], doneToday: 3 });

  it('sends the answer, and takes it back with "Undo"', async () => {
    show('your_turn', one);
    await click('In the URL');
    expect(post).toHaveBeenCalledWith('/questions/q1/answer', { key: 'url' });
    expect(said()).toContain('In the URL: sent in 10 s');
    expect(document.activeElement).toBe(button('Undo'));
    await click('Undo');
    expect(post).toHaveBeenLastCalledWith('/questions/q1/undo');
    expect(button('In the URL')).toBeTruthy();
    await wait(20_000);
    expect(get).not.toHaveBeenCalled();
  });

  it('says it was answered once it went, and goes on to what is next, under the pointer too', async () => {
    show('your_turn', one);
    fireEvent.pointerEnter(widget());
    await click('In the URL');
    await wait(10_000);
    await wait();
    expect(said()).toContain('Answered. Frontend team goes on.');
    // the snapshot may still hold the question for a few seconds
    await click('Show the next question');
    expect(said()).toContain('to answer');
    expect(said()).toContain('3 done today');
  });

  it('says why an answer did not go, for six seconds', async () => {
    post.mockRejectedValue(refused('This question was already answered.'));
    show('your_turn', one);
    await click('In memory');
    expect(screen.getByRole('alert').textContent).toBe('Not sent: This question was already answered.');
    await wait(6000);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(button('In memory')).toBeTruthy();
  });

  it('says so when the run ended before the answer went', async () => {
    get.mockResolvedValue({ data: [question('q1', { state: 'withdrawn' })] });
    show('your_turn', one);
    await click('In the URL');
    await wait(10_000);
    expect(said()).toContain('Not sent: the run ended first.');
  });

  it('keeps the question under the pointer when an older one arrives, and takes it once the pointer left', async () => {
    const update = show('your_turn', one);
    fireEvent.pointerEnter(widget());
    const older = question('q0', { text: 'An older one?', askedAt: '2026-01-01T00:00:00Z' });
    update(snapshot({ questions: [question('q1'), older] }));
    expect(said()).toContain('1 more');
    expect(said()).not.toContain('An older one?');
    fireEvent.pointerLeave(widget());
    expect(said()).toContain('An older one?');
  });

  it('takes words for a question without options, and no focus before a click', async () => {
    show('your_turn', snapshot({ questions: [question('q1', { options: [] })] }));
    const field = screen.getByRole('textbox', { name: 'Your answer' });
    expect(document.activeElement).not.toBe(field);
    await click('Send');
    expect(post).not.toHaveBeenCalled();
    fireEvent.change(field, { target: { value: '  notes.md ' } });
    await click('Send');
    expect(post).toHaveBeenCalledWith('/questions/q1/answer', { text: 'notes.md' });
  });

  it('opens the ticket for a third answer and for one that needs a reason', async () => {
    const option = (key: string, needsReason = false) => ({
      key,
      label: key,
      cost: '',
      suggested: false,
      needsReason,
    });
    show(
      'your_turn',
      snapshot({ questions: [question('q1', { options: [option('a', true), option('b'), option('c')] })] }),
    );
    await click('a');
    await click('Other answers');
    expect(post).not.toHaveBeenCalled();
    expect(ask).toHaveBeenCalledTimes(2);
    expect(ask).toHaveBeenLastCalledWith({ command: 'open-ticket', project: 'p1', ticket: 'KAN-q1' });
  });

  it('sends nothing while there is no connection', () => {
    show('your_turn', one, true);
    expect((button('In the URL') as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('a second click that comes with the first', () => {
  // the browser counts the clicks of a double click: the second one says 2
  const again = (name: string) => fireEvent.click(button(name), { detail: 2 });

  it('does not press what the first one drew', async () => {
    get.mockResolvedValue({ data: { status: 'testing', acceptanceCriteria: [{ done: true }] } });
    show(
      'ready_to_close',
      snapshot({ readyToClose: [{ key: 'KAN-5', title: 't', criteriaDone: 1, criteriaTotal: 1, testsPass: true }] }),
    );
    await click('Close the ticket');
    again('Close');
    await wait();
    fireEvent.keyDown(button('Close'), { key: 'Enter', repeat: true });
    expect(patch).not.toHaveBeenCalled();
    expect(said()).toContain('Close KAN-5?');
  });

  it('does not answer the next question', async () => {
    show('your_turn', snapshot({ questions: [question('q1'), question('q2', { askedAt: '2026-10-14T15:00:00Z' })] }));
    await click('In the URL');
    await wait(10_000);
    await wait();
    await click('Show the next question');
    again('In the URL');
    await wait();
    expect(post).toHaveBeenCalledTimes(1);
  });
});

describe('Your turn, when things change around it', () => {
  it('lets a dead question go when its button had the focus', async () => {
    const two = question('q2', { text: 'The second one?', askedAt: '2026-10-14T15:00:00Z' });
    get.mockResolvedValue({ data: [question('q1', { state: 'withdrawn' })] });
    show('your_turn', snapshot({ questions: [question('q1'), two] }));
    button('In the URL').focus();
    await click('In the URL');
    await wait(10_000);
    await wait();
    expect(said()).toContain('The second one?');
    expect(said()).toContain('Not sent: the run ended first.');
  });

  it('leaves the focus where the person took it', async () => {
    const elsewhere = document.body.appendChild(document.createElement('button'));
    show('your_turn', snapshot({ questions: [question('q1')] }));
    await click('In the URL');
    elsewhere.focus();
    await wait(10_000);
    await wait();
    expect(document.activeElement).toBe(elsewhere);
    elsewhere.remove();
  });

  it('says when the team still waits for something else', async () => {
    get.mockResolvedValue({ data: [question('q1', { state: 'answered', waitsForOther: true })] });
    show('your_turn', snapshot({ questions: [question('q1')] }));
    await click('In the URL');
    await wait(10_000);
    await wait();
    expect(said()).toContain('Answered. The team goes on when its other question has an answer too.');
  });

  it('lets the 3x1 size say on two lines that the team still waits, with all of it in the tooltip', async () => {
    get.mockResolvedValue({ data: [question('q1', { state: 'answered', waitsForOther: true })] });
    show('your_turn', snapshot({ questions: [question('q1')] }), false, '3x1');
    await click('In the URL');
    await wait(10_000);
    await wait();
    const line = 'Answered. The team goes on when its other question has an answer too.';
    expect(screen.getByText(line).className).toBe('wg-b');
    expect(screen.getByTitle(line).tagName).toBe('SECTION');
  });

  it('keeps why "Undo" failed while the answer goes', async () => {
    post.mockResolvedValueOnce({ data: question('q1', { state: 'answering', undoLeftMs: 1000 }) });
    post.mockRejectedValueOnce(refused('Already sent'));
    get.mockReturnValue(new Promise(() => undefined));
    show('your_turn', snapshot({ questions: [question('q1')] }));
    await click('In the URL');
    await click('Undo');
    await wait(1000);
    expect(said()).toContain('sending');
    expect(screen.getByRole('alert').textContent).toBe('Not undone: Already sent');
  });

  it('gives every answer of a question without a ticket, or opens the board for one that needs a reason', async () => {
    const option = (key: string, needsReason = false) => ({ key, label: key, cost: '', suggested: false, needsReason });
    show('your_turn', snapshot({ questions: [question('q1', { ticketId: null, options: [option('a', true)] })] }));
    await click('a');
    expect(ask).toHaveBeenCalledWith({ command: 'open-board', project: 'p1' });
  });
  it('leaves the next question alone when an answer was given somewhere else', async () => {
    const two = question('q2', { text: 'The second one?', askedAt: '2026-10-14T15:00:00Z' });
    const update = show('your_turn', snapshot({ questions: [question('q1'), two] }));
    const held = question('q1', { state: 'answering', answer: { key: 'url', label: 'In the URL' }, undoLeftMs: 7000 });
    update(snapshot({ questions: [two], answering: [held] }));
    await wait();
    expect(said()).toContain('The second one?');
    expect(said()).not.toContain('sent in');
  });

  it('lets go of a question under the pointer once it was answered somewhere else', () => {
    const two = question('q2', { text: 'The second one?', askedAt: '2026-10-14T15:00:00Z' });
    const update = show('your_turn', snapshot({ questions: [question('q1'), two] }));
    fireEvent.pointerEnter(widget());
    update(snapshot({ questions: [two] }));
    expect(said()).toContain('The second one?');
  });

  it('names the question a reason is about once another one shows', async () => {
    const two = question('q2', { text: 'The second one?', askedAt: '2026-10-14T15:00:00Z' });
    get.mockResolvedValue({ data: [question('q1', { state: 'withdrawn' })] });
    show('your_turn', snapshot({ questions: [question('q1'), two] }));
    await click('In the URL');
    await wait(10_000);
    await wait();
    expect(screen.getByRole('alert').textContent).toBe('KAN-q1: Not sent: the run ended first.');
  });
  it('drops a question answered elsewhere after "Undo", under the focus too, once the board has listed it', async () => {
    const update = show('your_turn', snapshot({ questions: [question('q1')] }));
    await click('In the URL');
    await click('Undo');
    update(snapshot({ questions: [] }));
    update(snapshot({ questions: [question('q1')] }));
    button('In the URL').focus();
    update(snapshot({ questions: [] }));
    expect(screen.queryByRole('button', { name: 'In the URL' })).toBeNull();
  });

  it('puts the typed text back after "Undo" of an answer found held, as after a reload', async () => {
    const held = question('q1', { options: [], state: 'answering', answer: { text: 'notes.md' }, undoLeftMs: 7000 });
    post.mockResolvedValue({ data: question('q1', { options: [] }) });
    const update = show('your_turn', snapshot({ questions: [], answering: [held] }));
    await wait();
    await click('Undo');
    update(snapshot({ questions: [question('q1', { options: [] })] }));
    expect((screen.getByRole('textbox') as HTMLInputElement).value).toBe('notes.md');
  });
});

describe('Your turn, while the board catches up', () => {
  const two = question('q2', { text: 'The second one?', askedAt: '2026-10-14T15:00:00Z' });
  const both = () => snapshot({ questions: [question('q1'), two] });

  it('stays on its question while the answer is under way', async () => {
    post.mockReturnValue(new Promise(() => {}));
    const update = show('your_turn', both());
    await click('In the URL');
    update(snapshot({ questions: [two] }));
    expect(said()).not.toContain('The second one?');
    expect((button('In the URL') as HTMLButtonElement).disabled).toBe(true);
  });

  it('keeps the question taken back until a later snapshot lists it', async () => {
    const update = show('your_turn', both());
    await click('In the URL');
    await click('Undo');
    update(snapshot({ questions: [two] }));
    expect(said()).not.toContain('The second one?');
    update(both());
    expect(said()).not.toContain('The second one?');
  });

  it('does not take a click that comes as another question takes the place', async () => {
    const update = show('your_turn', both());
    update(snapshot({ questions: [two] }));
    await click('In the URL');
    expect(post).not.toHaveBeenCalled();
    await wait(600);
    await click('In the URL');
    expect(post).toHaveBeenCalledWith('/questions/q2/answer', { key: 'url' });
  });
});

describe('what a person does not lose', () => {
  it('gives the focus back to the pressed answer when the board refuses it', async () => {
    let refuse = (_: Error) => {};
    post.mockReturnValue(new Promise((_, reject) => (refuse = reject)));
    show('your_turn', snapshot({ questions: [question('q1')] }));
    button('In memory').focus();
    await click('In memory');
    // a browser takes the focus off a button that is turned off; jsdom does not
    const other = document.body.appendChild(document.createElement('input'));
    other.focus();
    other.remove();
    refuse(refused('This question was already answered.'));
    await wait();
    expect(document.activeElement).toBe(button('In memory'));
  });

  it('keeps what was typed after "Undo", and gives the focus to what took the button\'s place', async () => {
    show('your_turn', snapshot({ questions: [question('q1', { options: [] })] }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'notes.md' } });
    await click('Send');
    await click('Undo');
    expect((screen.getByRole('textbox') as HTMLInputElement).value).toBe('notes.md');
    expect(document.activeElement).toBe(button('Send'));
  });

  it('gives the focus back to the widget after "Keep", and "Escape" keeps too', async () => {
    const list = [{ key: 'KAN-5', title: 't', criteriaDone: 1, criteriaTotal: 1, testsPass: true }];
    show('ready_to_close', snapshot({ readyToClose: list }));
    await click('Close the ticket');
    await click('Keep');
    expect(document.activeElement).toBe(button('Close the ticket'));
    await click('Close the ticket');
    // the widget used the key, so it closes nothing else
    expect(fireEvent.keyDown(button('Close'), { key: 'Escape' })).toBe(false);
    expect(said()).not.toContain('Close KAN-5?');
    expect(patch).not.toHaveBeenCalled();
  });

  it('offers "Undo" for an answer the board still holds when Home opens, once', async () => {
    const held = question('q1', { state: 'answering', answer: { key: 'url', label: 'In the URL' }, undoLeftMs: 7000 });
    const update = show('your_turn', snapshot({ questions: [], answering: [held] }));
    await wait();
    expect(said()).toContain('In the URL: sent in 10 s');
    await click('Undo');
    update(snapshot({ questions: [question('q1')], answering: [{ ...held }] }));
    await wait();
    expect(said()).not.toContain('sent in');
    expect(button('In the URL')).toBeTruthy();
  });

  it('leaves the focus alone for an answer found held when Home opens', async () => {
    const held = question('q1', { state: 'answering', answer: { key: 'url', label: 'In the URL' }, undoLeftMs: 7000 });
    show('your_turn', snapshot({ questions: [], answering: [held] }));
    await wait();
    expect(button('Undo')).toBeTruthy();
    expect(document.activeElement).toBe(document.body);
  });
});

describe('Checks', () => {
  it('draws the failed pull request first, and says how many have no room', () => {
    const pulls = ['passed', 'passed', 'passed', 'failed'].map((state, i) => ({
      number: 40 - i,
      key: `KAN-${i}`,
      state: state as 'passed' | 'failed',
    }));
    show('checks', snapshot({ pulls }));
    expect(said()).toContain('37 failed');
    expect(said()).toContain('1 more');
  });
});

describe('Ready to close', () => {
  const ready = snapshot({
    readyToClose: [{ key: 'KAN-5', title: 'Filters', criteriaDone: 2, criteriaTotal: 2, testsPass: false }],
  });
  const read = (done: boolean, status = 'testing') =>
    get.mockResolvedValue({ data: { status, acceptanceCriteria: [{ done }] } });

  it('asks before it sets the ticket to Done, and "Keep" changes nothing', async () => {
    read(true);
    show('ready_to_close', ready);
    expect(said()).toContain('2 of 2 criteria');
    expect(said()).not.toContain('tests pass');
    await click('Close the ticket');
    expect(document.activeElement).toBe(button('Close'));
    await click('Keep');
    expect(patch).not.toHaveBeenCalled();
    await click('Close the ticket');
    await click('Close');
    expect(patch).toHaveBeenCalledWith('/tickets/KAN-5/status', { status: 'done' });
    expect(said()).toContain('KAN-5 is closed.');
    expect(said()).toContain('No other ticket is waiting.');
  });

  it.each([
    [false, 'testing', 'Not closed: not every criterion is ticked.'],
    [true, 'done', 'Not closed: it is done already.'],
  ])('reads the ticket again first (criterion done: %s, status: %s)', async (done, status, words) => {
    read(done, status);
    show('ready_to_close', ready);
    await click('Close the ticket');
    await click('Close');
    expect(patch).not.toHaveBeenCalled();
    expect(said()).toContain(words);
    await wait(6000);
    expect(said()).not.toContain(words);
  });

  it('names the ticket a reason is about once the next one shows', async () => {
    read(true);
    const two = { key: 'KAN-6', title: 'Next', criteriaDone: 1, criteriaTotal: 1, testsPass: true };
    const update = show('ready_to_close', ready);
    await click('Close the ticket');
    update(snapshot({ readyToClose: [two] }));
    await wait();
    expect(screen.getByRole('alert').textContent).toBe('KAN-5: It is not ready to close any more.');
  });

  it('takes a ticket the board shows as Done for closed, though the reply was lost', async () => {
    get.mockResolvedValueOnce({ data: { status: 'testing', acceptanceCriteria: [{ done: true }] } });
    get.mockResolvedValue({ data: { status: 'done' } });
    patch.mockRejectedValueOnce(new Error('lost'));
    show('ready_to_close', ready);
    await click('Close the ticket');
    await click('Close');
    expect(said()).toContain('KAN-5 is closed.');
  });

  it('puts the focus on the next ticket after "Close", not on the page', async () => {
    read(true);
    const two = { key: 'KAN-6', title: 'Next', criteriaDone: 1, criteriaTotal: 1, testsPass: true };
    const list = snapshot({ readyToClose: [...(ready.readyToClose ?? []), two] });
    show('ready_to_close', list);
    await click('Close the ticket');
    button('Close').focus();
    await click('Close');
    await wait(6000);
    expect(document.activeElement).toBe(button('Close the ticket'));
  });

  it('puts the focus on the line that says it closed, when nothing else is ready', async () => {
    read(true);
    show('ready_to_close', ready);
    await click('Close the ticket');
    button('Close').focus();
    await click('Close');
    expect(document.activeElement?.textContent).toBe('KAN-5 is closed.');
  });

  it("says the server's reason when it refuses", async () => {
    read(true);
    patch.mockRejectedValueOnce(refused('Acceptance criteria are not all done.'));
    show('ready_to_close', ready);
    await click('Close the ticket');
    await click('Close');
    expect(said()).toContain('Not closed: Acceptance criteria are not all done.');
  });
});

describe('a click on a widget', () => {
  it.each([
    [
      'review',
      'Open Review',
      {
        reviews: [
          { key: 'KAN-2', title: '', by: '', since: null },
          { key: 'KAN-1', title: '', by: '', since: null },
        ],
      },
    ],
    ['overdue', 'Open Overdue', { overdue: [{ key: 'KAN-1', title: '', due: '2026-10-12T09:00:00Z' }] }],
    [
      'waiting_on',
      'Open Waiting on someone',
      { waitingOn: [{ key: 'KAN-1', title: 'a', person: 'b', since: '2026-10-11T09:00:00Z' }] },
    ],
    [
      'checks',
      'Open Checks',
      {
        pulls: [
          { number: 3, key: 'KAN-3', state: 'passed' as const },
          { number: 1, key: 'KAN-1', state: 'failed' as const },
        ],
      },
    ],
  ])('%s opens the ticket that waits longest or failed', async (id, name, data) => {
    show(id, snapshot(data));
    await click(name);
    expect(ask).toHaveBeenCalledWith({ command: 'open-ticket', project: 'p1', ticket: 'KAN-1' });
  });
});

describe('Claude usage', () => {
  const account = (name: string, used: number, readAt: string): HomeUsage => ({
    account: name,
    fiveHour: { used, resetsAt: null },
    sevenDay: { used: 41, resetsAt: null },
    readAt,
  });

  it('shows the account used last and tells the other one in its tooltip', () => {
    const usage = [account('spare', 8, '2026-10-14T14:00:00Z'), account('main', 62, '2026-10-14T14:30:00Z')];
    show('claude_usage', snapshot({ usage }));
    expect(said()).toContain('62%');
    expect(said()).toContain('main, week 41%');
    expect(widget().title).toBe('Account spare: 5 hours 8%, week 41%');
    expect(widget().querySelector('button')).toBeNull();
  });
});

describe('the content of a widget', () => {
  it('moves in once: Home standing still and moving again does not play it again', () => {
    show('checks', snapshot({ pulls: [{ number: 1, key: 'KAN-1', state: 'failed' }] }));
    const content = () => document.querySelector('.wg-p') as HTMLElement;
    expect(content().classList.contains('wg-new')).toBe(true);
    // jsdom has no AnimationEvent, so React listens to the prefixed name
    const ended = (of: Element) => fireEvent(of, new Event('webkitAnimationEnd', { bubbles: true }));
    ended(content().firstElementChild!);
    expect(content().classList.contains('wg-new')).toBe(true);
    ended(content());
    expect(content().className).toBe('wg-p');
  });

  it('shows the widget as failed when one field of the answer is not what it should be', () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    const props = { state: 'ready' as const, now: NOW, off: false, otherProject: null, ask, retry: vi.fn() };
    const data = snapshot({ questions: {} as never });
    const box = boxOf(1600, 1000);
    render(<Shelf {...props} snapshot={data} box={box} places={defaultPlaces(box.ratio, box.cols)} />);
    expect(said()).toContain("Couldn't read your questions.");
    logged.mockRestore();
  });
});

describe('a field the server left out or sent wrong', () => {
  it.each([
    ['overdue', { overdue: [{ key: 'KAN-1' } as never] }],
    ['tokens', { tokensByDay: [{ tokens: 1 } as never] }],
    ['your_turn', { questions: [question('q1', { options: undefined as never })] }],
    ['review', { reviews: null as never }],
  ])('does not blank Home (%s)', (id, over) => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    const props = { state: 'ready' as const, now: NOW, off: false, otherProject: null, ask, retry: vi.fn() };
    const box = boxOf(1600, 1000);
    const places = defaultPlaces(box.ratio, box.cols);
    render(<Shelf {...props} snapshot={snapshot(over as Partial<HomeSnapshot>)} box={box} places={places} />);
    expect(document.querySelectorAll('section').length).toBeGreaterThan(5);
    expect(widgetOf(id)).toBeTruthy();
    logged.mockRestore();
  });
});

describe('a long account name', () => {
  it('is cut by how wide it is drawn: a CJK letter takes two', () => {
    const account = (name: string) =>
      ({ account: name, readAt: '2026-10-14T14:00:00Z', fiveHour: { used: 5 } }) as HomeUsage;
    show('claude_usage', snapshot({ usage: [account('开发团队共享账户名称很长'), account('b')] }));
    expect(said()).toContain('开发团队共享…');
  });

  it('counts the widest Latin letters as two', () => {
    const account = (name: string) =>
      ({ account: name, readAt: '2026-10-14T14:00:00Z', fiveHour: { used: 5 } }) as HomeUsage;
    show('claude_usage', snapshot({ usage: [account('WWWWWWWWWWWWWWWW'), account('b')] }));
    expect(said()).toContain('WWWWWW…');
    expect(said()).not.toContain('WWWWWWW…');
  });
});

describe('the numbers', () => {
  it('are written short from a thousand on', () => {
    expect([999, 1000, 1234].map(short)).toEqual(['999', '1k', '1.2k']);
    expect([535_000, 693_000_000].map(short)).toEqual(['535k', '693M']);
  });

  it('name the weekday of a date of the last six days, and the date of an older one', () => {
    expect(sinceDay('2026-10-12T09:00:00Z', NOW)).toBe('since Monday');
    expect(sinceDay('2026-10-03T09:00:00Z', NOW)).toBe('since 3 Oct');
  });
});
