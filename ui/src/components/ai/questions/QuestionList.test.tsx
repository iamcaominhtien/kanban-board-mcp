// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Question } from '../../../types/questions';

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('../../../api/client', () => ({ client: http }));

import { questionKeys } from '../../../api/questions';
import { answering, question } from './fixtures';
import { EMPTY_MEMORY, leave, remember, showHeld } from './list';
import { QuestionList } from './QuestionList';

/** Every question the stand-in server holds; its list of open ones is in this order. */
let rows: Question[] = [];
let client: QueryClient;

const numbered = (n: number, over: Partial<Question> = {}) =>
  question({ id: `q${n}`, ticketId: `KAN-${n}`, runId: `r${n}`, text: `Question number ${n}?`, ...over });
const many = (n: number) => Array.from({ length: n }, (_, i) => numbered(i + 1));

async function server(next: Question[]) {
  rows = next;
  await act(() => client.invalidateQueries());
}

function open(given: Question[], others = 0) {
  rows = given;
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <QuestionList projectId="p1" others={others}>
        {others > 0 && <div>Another thing that waits</div>}
      </QuestionList>
    </QueryClientProvider>,
  );
}

const heading = () => screen.getByRole('heading', { name: /Needs you/ }).textContent;
const cards = () => screen.queryAllByRole('article').map((a) => a.querySelector('[class*="text"]')?.textContent);
const tick = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const list = () => screen.getAllByRole('article')[0].closest('[data-row]')!.parentElement!;

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ shouldAdvanceTime: true });
  localStorage.clear();
  http.get.mockImplementation((_url: string, opts?: { params?: { ticket?: string } }) => {
    const ticket = opts?.params?.ticket;
    return Promise.resolve({
      // like the board: the open ones, and one with no ticket while it can still be taken back
      data: ticket
        ? rows.filter((q) => q.ticketId === ticket)
        : rows.filter((q) => q.state === 'open' || (q.state === 'answering' && !q.ticketId)),
    });
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('Needs you', () => {
  it('shows a skeleton, then says nothing waits', async () => {
    open([]);
    expect(screen.getByLabelText('Loading the questions')).toBeTruthy();
    expect(await screen.findByText('Nothing waits for you.')).toBeTruthy();
    expect(screen.getByTestId('at-needs-you-empty')).toBeTruthy();
  });

  it('counts the questions and what else waits, and keeps the server order', async () => {
    open([numbered(2), numbered(1)], 2);
    await screen.findByText('Question number 2?');
    expect(heading()).toBe('Needs you · 4');
    expect(cards()).toEqual(['Question number 2?', 'Question number 1?']);
    expect(screen.queryByText('Nothing waits for you.')).toBeNull();
  });

  it('counts what else waits when no question is open', async () => {
    open([], 2);
    await waitFor(() => expect(screen.queryByLabelText('Loading the questions')).toBeNull());
    expect(heading()).toBe('Needs you · 2');
    expect(screen.queryByText('Nothing waits for you.')).toBeNull();
  });

  it('says when the questions could not be read, and reads them again', async () => {
    http.get.mockRejectedValueOnce(new Error('down'));
    open([numbered(1)]);
    expect((await screen.findByRole('alert')).textContent).toContain("Couldn't load the questions.");
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Question number 1?')).toBeTruthy();
  });

  it('keeps three open and the others one line each; a click opens one, its text folds it', async () => {
    open(many(10));
    await screen.findByText('Question number 1?');
    expect(screen.getAllByRole('article')).toHaveLength(3);
    expect(screen.getByText('7 more, in the order of what they hold up')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Question number 4\?/ }));
    expect(screen.getAllByRole('article')).toHaveLength(4);
    const fourth = screen.getAllByRole('article')[3];
    expect(document.activeElement).toBe(fourth);
    fireEvent.change(fourth.querySelector('input')!, { target: { value: 'kept' } });
    fireEvent.click(screen.getByRole('button', { name: 'Question number 4?' }));
    expect(screen.getAllByRole('article')).toHaveLength(3);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /Question number 4\?/ }));
    fireEvent.click(screen.getByRole('button', { name: /Question number 4\?/ }));
    expect(screen.getAllByRole('article')[3].querySelector('input')!.value).toBe('kept');
  });

  it('holds a new question back while somebody is in the list, and counts it at once', async () => {
    open([numbered(1)]);
    await screen.findByText('Question number 1?');
    fireEvent.pointerEnter(list());
    await server([numbered(2), numbered(1)]);
    expect(await screen.findByText('1 new question')).toBeTruthy();
    expect(heading()).toBe('Needs you · 2');
    expect(cards()).toEqual(['Question number 1?']);
    fireEvent.click(screen.getByRole('button', { name: 'Show it' }));
    expect(cards()).toEqual(['Question number 2?', 'Question number 1?']);
    expect(screen.getByText('New')).toBeTruthy();
    expect(screen.getByText(/asked just now/)).toBeTruthy();
    await tick(10_100);
    expect(screen.queryByText('New')).toBeNull();
  });

  it('offers to show "them" when more than one is held back', async () => {
    open([numbered(1)]);
    await screen.findByText('Question number 1?');
    fireEvent.pointerEnter(list());
    await server([numbered(1), numbered(2), numbered(3)]);
    expect(await screen.findByRole('button', { name: 'Show them' })).toBeTruthy();
  });

  it('shows the held question once the pointer has left', async () => {
    open([numbered(1)]);
    await screen.findByText('Question number 1?');
    fireEvent.pointerEnter(list());
    await server([numbered(1), numbered(2)]);
    await screen.findByText('1 new question');
    fireEvent.pointerLeave(screen.getByTestId('at-needs-you'));
    expect(cards()).toEqual(['Question number 1?', 'Question number 2?']);
    expect(screen.queryByText('1 new question')).toBeNull();
  });

  it('draws the line beside the heading, not among the cards, and holds while the pointer goes to it', async () => {
    open([numbered(1)]);
    await screen.findByText('Question number 1?');
    fireEvent.pointerEnter(list());
    await server([numbered(2), numbered(1)]);
    const line = (await screen.findByText('1 new question')).closest('output')!;
    expect(line.parentElement).toBe(screen.getByRole('heading', { name: /Needs you/ }).parentElement);
    fireEvent.pointerOut(screen.getByRole('article'), { relatedTarget: line });
    expect(cards()).toEqual(['Question number 1?']);
  });

  it('gives the focus to the new card itself after "Show it", so that a space does not answer it', async () => {
    open([numbered(1)]);
    await screen.findByText('Question number 1?');
    act(() => screen.getByRole('button', { name: /Leave it/ }).focus());
    await server([numbered(2), numbered(1)]);
    const show = await screen.findByRole('button', { name: 'Show it' });
    act(() => show.focus());
    fireEvent.click(show);
    expect(document.activeElement).toBe(screen.getAllByRole('article')[0]);
    expect(document.activeElement?.textContent).toContain('Question number 2?');
  });

  it('gives the focus to the line of a new question that is folded', async () => {
    open(many(4));
    await screen.findByText('Question number 1?');
    fireEvent.pointerEnter(list());
    await server(many(5));
    fireEvent.click(await screen.findByRole('button', { name: 'Show it' }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /Question number 5\?/ }));
  });

  it('holds a question back over what else waits, and shows it at once where nothing stands', async () => {
    open([], 1);
    fireEvent.pointerEnter(await screen.findByText('Another thing that waits'));
    await waitFor(() => expect(screen.queryByLabelText('Loading the questions')).toBeNull());
    await server([numbered(1)]);
    expect(await screen.findByText('1 new question')).toBeTruthy();
    expect(cards()).toEqual([]);
    cleanup();
    open([]);
    fireEvent.pointerEnter(await screen.findByText('Nothing waits for you.'));
    await server([numbered(1)]);
    expect(await screen.findByText('Question number 1?')).toBeTruthy();
  });

  it('keeps the order of the cards while somebody is in the list', async () => {
    open([numbered(1), numbered(2)]);
    await screen.findByText('Question number 1?');
    fireEvent.pointerEnter(list());
    await server([numbered(2, { blocks: 3 }), numbered(1)]);
    expect(await screen.findByText(/holds up 3 tickets/)).toBeTruthy();
    expect(cards()).toEqual(['Question number 1?', 'Question number 2?']);
    fireEvent.pointerLeave(screen.getByTestId('at-needs-you'));
    expect(cards()).toEqual(['Question number 2?', 'Question number 1?']);
  });

  it('gives the focus to the next card itself, not to a choice, when the card that had it leaves', async () => {
    fireEvent.keyDown(document.body, { key: 'Tab' });
    open([numbered(1), numbered(2)]);
    await screen.findByText('Question number 1?');
    act(() => screen.getAllByRole('button', { name: /Leave it/ })[0].focus());
    // the answer takes the choices off the card, and "Sent" takes "Undo" with it
    await server([answering(numbered(1)), numbered(2)]);
    await screen.findByText(/Sent in \d+ s/);
    await server([numbered(1, { state: 'answered', answeredBy: 'Admin' }), numbered(2)]);
    await screen.findByText('Sent');
    expect(document.activeElement).toBe(document.body);
    await tick(3300);
    await waitFor(() => expect(cards()).toEqual(['Question number 2?']));
    expect(document.activeElement).toBe(screen.getByRole('article'));
  });

  it('takes no focus when the person has clicked elsewhere before the card leaves', async () => {
    open([numbered(1), numbered(2)]);
    await screen.findByText('Question number 1?');
    act(() => screen.getAllByRole('button', { name: /Leave it/ })[0].focus());
    await server([answering(numbered(1)), numbered(2)]);
    await screen.findByText(/Sent in \d+ s/);
    fireEvent.pointerDown(document.body);
    await server([numbered(1, { state: 'answered', answeredBy: 'Admin' }), numbered(2)]);
    await screen.findByText('Sent');
    await tick(3300);
    await waitFor(() => expect(cards()).toEqual(['Question number 2?']));
    expect(document.activeElement).toBe(document.body);
  });

  it('keeps an answered card when its ticket was last read before the question was asked', async () => {
    open([numbered(1)]);
    await screen.findByText('Question number 1?');
    // the ticket was open earlier: its questions are cached, and there were none yet
    client.setQueryData(questionKeys.ticket('p1', 'KAN-1'), []);
    // the board takes a moment to say what the ticket's questions are now, as over a real network
    const quick = http.get.getMockImplementation()!;
    http.get.mockImplementation(async (url: string, opts?: { params?: { ticket?: string } }) => {
      if (opts?.params?.ticket) await new Promise((done) => setTimeout(done, 200));
      return quick(url, opts);
    });
    await server([answering(numbered(1))]);
    // one tick starts the read of the ticket's questions, the next one lets it answer
    await tick(100);
    await tick(1000);
    expect(screen.getByText(/Sent in \d+ s/)).toBeTruthy();
  });

  it('says "Sent" for a question with no ticket, which leaves the list once it has gone out', async () => {
    const bare = { ticketId: null, runId: null, asker: { kind: 'outside' as const, label: 'Claude Code' } };
    open([numbered(1, bare)]);
    await screen.findByText('Question number 1?');
    await server([answering(numbered(1, bare))]);
    expect(await screen.findByText(/Sent in \d+ s/)).toBeTruthy();
    // gone out: no list and no ticket has it any more
    await server([numbered(1, { ...bare, state: 'answered', answeredBy: 'Admin' })]);
    expect(await screen.findByText('Sent')).toBeTruthy();
  });

  it('does not hold questions back after the control with the focus left the page', async () => {
    fireEvent.keyDown(document.body, { key: 'Tab' });
    open([numbered(1)]);
    await screen.findByText('Question number 1?');
    const option = screen.getByRole('button', { name: /Leave it/ });
    act(() => option.focus());
    // another window answers: the choices go, and the browser tells nobody that the focus went with them
    await server([answering({ ...numbered(1), answeredBy: 'Ha Nguyen' })]);
    await screen.findByText(/Answered by Ha Nguyen/);
    await server([answering({ ...numbered(1), answeredBy: 'Ha Nguyen' }), numbered(2)]);
    expect(await screen.findByText('Question number 2?')).toBeTruthy();
    expect(screen.queryByText('1 new question')).toBeNull();
  });

  it('keeps the card while an Undo is on its way, and while it says it was too late', async () => {
    open([numbered(1)]);
    await screen.findByText('Question number 1?');
    http.post.mockImplementationOnce(() => Promise.resolve({ data: answering(numbered(1)) }));
    let tooLate = () => {};
    http.post.mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          tooLate = () =>
            reject(Object.assign(new Error('late'), { response: { status: 409, data: { detail: 'Already sent' } } }));
        }),
    );
    fireEvent.click(screen.getByRole('button', { name: /Leave it/ }));
    rows = [answering(numbered(1))];
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    await server([answering({ ...numbered(1), state: 'answered' })]);
    // the card has left the open list by now, and reads its row with its ticket
    await server([answering({ ...numbered(1), state: 'answered' })]);
    expect(await screen.findByText('Sent', { exact: true })).toBeTruthy();
    await tick(6_000);
    expect(cards()).toEqual(['Question number 1?']);
    await act(async () => tooLate());
    expect(await screen.findByText('Already sent. To change it, write in the ticket chat.')).toBeTruthy();
    // the line stays ten seconds, then the card leaves like any answered one
    await tick(10_100);
    await tick(3_500);
    expect(cards()).toEqual([]);
  });

  it('keeps a card that was answered through "Sent", then lets it go and counts it out', async () => {
    open([numbered(1), numbered(2)]);
    await screen.findByText('Question number 1?');
    await server([answering(numbered(1)), numbered(2)]);
    expect(await screen.findByText(/Sent in \d+ s/)).toBeTruthy();
    expect(heading()).toBe('Needs you · 2');
    await server([numbered(1, { state: 'answered', answeredBy: 'Admin' }), numbered(2)]);
    expect(await screen.findByText('Sent')).toBeTruthy();
    await tick(3300);
    await waitFor(() => expect(cards()).toEqual(['Question number 2?']));
    expect(heading()).toBe('Needs you · 1');
  });

  it('keeps another person’s answer for ten seconds', async () => {
    open([numbered(1)]);
    await screen.findByText('Question number 1?');
    await server([numbered(1, { state: 'answered', answeredBy: 'Ha Nguyen', answer: { text: 'No' } })]);
    expect(await screen.findByText(/Answered by Ha Nguyen/)).toBeTruthy();
    await tick(5000);
    expect(screen.getByText(/Answered by Ha Nguyen/)).toBeTruthy();
    await tick(5400);
    expect(await screen.findByText('Nothing waits for you.')).toBeTruthy();
  });

  it('says a question was withdrawn for three seconds, then folds it away', async () => {
    open([numbered(1)]);
    await screen.findByText('Question number 1?');
    await server([numbered(1, { state: 'withdrawn' })]);
    expect(await screen.findByText('No longer needed. The run was stopped.')).toBeTruthy();
    await tick(3300);
    expect(await screen.findByText('Nothing waits for you.')).toBeTruthy();
  });

  it('drops a suggestion that was taken at once, and opens the next folded question', async () => {
    open(many(4));
    await screen.findByText('Question number 1?');
    await server([numbered(1, { state: 'defaulted' }), ...many(4).slice(1)]);
    await tick(10);
    await waitFor(() => expect(cards()).toEqual(['Question number 2?', 'Question number 3?', 'Question number 4?']));
  });

  it('keeps the last list while offline and says from when it is', async () => {
    open([numbered(1)]);
    await screen.findByText('Question number 1?');
    Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => false });
    act(() => void window.dispatchEvent(new Event('offline')));
    expect(screen.getAllByText(/Not connected\. This is what the board last said, at/)).toHaveLength(1);
    expect(screen.getByRole('button', { name: /Leave it/ }).getAttribute('aria-disabled')).toBe('true');
    Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => true });
  });
});

describe('the memory of the list', () => {
  const [a, b, c] = many(3);

  it('keeps a card that left the server list at its place', () => {
    const first = remember(EMPTY_MEMORY, [a, b, c], false);
    expect(remember(first, [a, c], false).shown).toEqual([a, b, c]);
    expect(remember(first, [a, b, c], false)).toBe(first);
  });

  it('does not bring a card back that has left, unless its question is open again', () => {
    const gone = leave(remember(EMPTY_MEMORY, [a, b], false), 'q1');
    expect(remember(gone, [{ ...a, state: 'answered' }, b], false).shown).toEqual([b]);
    expect(remember(gone, [a, b], false).shown).toEqual([a, b]);
  });

  it('has nothing to show when nothing was held back', () => {
    const empty = remember(EMPTY_MEMORY, [], false);
    expect(showHeld(empty, [])).toBe(empty);
  });
});
