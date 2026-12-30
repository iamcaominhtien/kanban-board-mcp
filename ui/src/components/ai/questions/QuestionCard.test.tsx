// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Question } from '../../../types/questions';

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('../../../api/client', () => ({ client: http }));

import { hhmm } from '../aiUi';
import { answering, LEAVE, option, question, RETRY } from './fixtures';
import { TicketQuestions } from './TicketQuestions';
import { STEADY_MS } from './steady';

/** The rows the stand-in server holds. */
let rows: Question[] = [];
let client: QueryClient;

const put = (row: Question) => {
  rows = rows.map((q) => (q.id === row.id ? row : q));
  return { data: row };
};
const refused = (detail = 'Already sent') =>
  Promise.reject(Object.assign(new Error('refused'), { response: { status: 409, data: { detail } } }));

/** What another window or the clock did: the server's row changes and the card reads it again. */
async function meanwhile(row: Question) {
  put(row);
  await act(() => client.invalidateQueries());
}

function open(...given: Question[]) {
  rows = given;
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <TicketQuestions projectId="p1" ticketId="KAN-211" />
    </QueryClientProvider>,
  );
  return screen.findByText(given[0].text);
}

const online = (value: boolean) => {
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => value });
};
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const off = (name: string | RegExp) => button(name).getAttribute('aria-disabled') === 'true';
const text = () => screen.getByTestId('ticket-questions').textContent ?? '';
const SUGGESTED = /Leave it for 5\.13/;
const OTHER = /Try once more/;
const field = () => screen.getByRole('textbox') as HTMLInputElement;

beforeEach(() => {
  vi.clearAllMocks();
  online(true);
  http.get.mockImplementation(() => Promise.resolve({ data: rows }));
  http.post.mockImplementation((url: string, body: { key?: string; text?: string }) => {
    const row = rows[0];
    if (url.endsWith('/undo')) return Promise.resolve(put(question({ ...row, state: 'open', answer: null })));
    if (url.endsWith('/later')) return Promise.resolve(put({ ...row, remindAt: '2026-11-05T14:36:00Z' }));
    const label = row.options.find((o) => o.key === body.key)?.label;
    const { state, answeredBy, answeredAt, undoUntil, undoLeftMs } = answering();
    const given = { state, answeredBy, answeredAt, undoUntil, undoLeftMs, answer: { ...body, label } };
    return Promise.resolve(put({ ...row, ...given }));
  });
});
afterEach(cleanup);

/** The person sees where the focus went before they press a key: a key in the same moment is not for it. */
const noticed = () => {
  const now = performance.now() + STEADY_MS;
  vi.spyOn(performance, 'now').mockReturnValueOnce(now);
};

/** The board runs on its own clock: this computer's is `ahead` milliseconds before it (or behind it). */
function boardClock(ahead: number) {
  const now = () => Date.now() - ahead;
  const answered = (over: Partial<Question> = {}, at = now()): Question =>
    answering({
      ...over,
      answeredAt: new Date(at).toISOString(),
      undoUntil: new Date(at + 10_000).toISOString(),
      undoLeftMs: Math.max(0, at + 10_000 - now()),
    });
  return { now, answered };
}

describe.each([
  ['60 s ahead of', 60_000],
  ['60 s behind', -60_000],
])('a computer whose clock is %s the board', (_, ahead) => {
  it('gives ten seconds to undo an answer it sent', async () => {
    await open(question());
    http.post.mockImplementationOnce(() => Promise.resolve(put(boardClock(ahead).answered())));
    noticed();
    fireEvent.click(button(OTHER));
    expect(await screen.findByText('Sent in 10 s')).toBeTruthy();
    expect(button('Undo')).toBeTruthy();
    expect(await screen.findByText('Sent in 9 s', {}, { timeout: 2000 })).toBeTruthy();
  });

  it('shows what is left in another window and after a reload, and takes the answer back there', async () => {
    const board = boardClock(ahead);
    await open(board.answered({}, board.now() - 3500));
    expect(screen.getByText('Sent in 7 s')).toBeTruthy();
    expect(await screen.findByText('Sent in 6 s', {}, { timeout: 2000 })).toBeTruthy();
    fireEvent.click(button('Undo'));
    expect(await screen.findByText('Not sent. The question is open again.')).toBeTruthy();
    expect(http.post).toHaveBeenCalledWith('/questions/q1/undo');
  });

  it('offers no Undo once the ten seconds are over', async () => {
    const board = boardClock(ahead);
    await open(board.answered({}, board.now() - 12_000));
    expect(screen.getByText('Sending')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
  });
});

describe('an open question', () => {
  it('shows who asks, what it holds up, the choices with cost and suggestion, a field and when it goes on', async () => {
    const q = question({ blocks: 4 });
    await open(q);
    expect(screen.getByRole('article', { name: 'PM, Frontend team asks' })).toBeTruthy();
    expect(text()).toContain(`KAN-211 · asked at ${hhmm(q.askedAt)} · holds up 4 tickets`);
    expect(text()).toContain('Stops the work');
    expect(button(SUGGESTED).textContent).toContain('Suggested');
    expect(button(SUGGESTED).textContent).toContain('The other 10 can go out in 5.12.');
    expect(button(OTHER).textContent).not.toContain('Suggested');
    expect(screen.getByLabelText('Or answer in your own words')).toBe(field());
    expect(off('Send')).toBe(true);
    expect(button('Send').title).toBe('Type an answer first');
    expect(text()).toContain(`At ${hhmm(q.defaultAt)} it goes on with the suggestion.`);
    expect(button('Later, remind me in 10 min')).toBeTruthy();
  });

  it('that cannot be undone waits, and says no time', async () => {
    await open(question({ reversible: false, defaultAt: null }));
    expect(text()).toContain('It waits for your answer.');
    expect(text()).not.toContain('goes on with the suggestion');
  });

  it('without choices has only the field, named "Your answer"', async () => {
    await open(question({ options: [], defaultAt: null }));
    expect(screen.getByLabelText('Your answer')).toBe(field());
    expect(screen.queryByRole('button', { name: SUGGESTED })).toBeNull();
  });

  it.each([
    ['six choices', question({ options: [1, 2, 3, 4, 5, 6].map((n) => option(`o${n}`, `Choice ${n}`)) })],
    ['no suggestion', question({ options: [{ ...LEAVE, suggested: false }, RETRY] })],
    ['long texts', question({ text: 'An old link can carry any text. '.repeat(20).trim() })],
    ['Vietnamese', question({ text: 'Để ghi chú về ticket bị ẩn sang bản 5.13?' })],
    ['an AI from outside', question({ asker: { kind: 'outside', label: 'Claude Code 2' }, runId: null })],
  ])('draws %s', async (_, q) => {
    await open(q);
    for (const o of q.options) expect(button(new RegExp(o.label.replace('.', '\\.')))).toBeTruthy();
  });

  it('draws the text as it is: no Markdown, no link', async () => {
    await open(question({ text: 'Use **this** [link](https://example.test)?' }));
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('that can wait shows the choice the work went on with, which cannot be pressed again', async () => {
    await open(question({ level: 'can_wait', defaultAt: null }));
    expect(text()).toContain('Can wait');
    expect(off(SUGGESTED)).toBe(true);
    expect(button(SUGGESTED).title).toBe('It went on with this already');
    expect(off(OTHER)).toBe(false);
    expect(text()).toContain('It went on with the suggestion. You can change it until the ticket is done.');
    expect(screen.queryByRole('button', { name: /Later/ })).toBeNull();
    fireEvent.click(button(SUGGESTED));
    expect(http.post).not.toHaveBeenCalled();
  });

  const fromOutside = { asker: { kind: 'outside' as const, label: 'Claude Code' }, runId: null };

  it('offers no "Later" for an AI from outside: nothing would ring', async () => {
    await open(question(fromOutside));
    expect(screen.queryByRole('button', { name: /Later/ })).toBeNull();
  });

  it('does not say an AI from outside went on with a question that can wait', async () => {
    await open(question({ ...fromOutside, level: 'can_wait', defaultAt: null }));
    expect(text()).toContain('It waits for your answer.');
    expect(off(SUGGESTED)).toBe(false);
  });

  it('says where a changed suggestion went for an AI from outside', async () => {
    await open(answering({ ...fromOutside, state: 'answered', changed: true }));
    expect(text()).toContain('It is a comment on KAN-211. Claude Code may have gone on');
    expect(text()).not.toContain('The team gets it');
  });

  it('"Later" sets the reminder and says when both happen', async () => {
    fireEvent.keyDown(document.body, { key: 'Tab' }); // a person at the keyboard
    const q = question();
    await open(q);
    fireEvent.click(button('Later, remind me in 10 min'));
    await screen.findByText(`You are reminded at ${hhmm('2026-11-05T14:36:00Z')}.`);
    expect(http.post).toHaveBeenCalledWith('/questions/q1/later');
    expect(screen.queryByRole('button', { name: /Later/ })).toBeNull();
    expect(text()).toContain('it goes on with the suggestion.');
    expect(document.activeElement).toBe(document.querySelector('[data-option]'));
  });

  it('says so when the reminder could not be set', async () => {
    await open(question());
    http.post.mockRejectedValueOnce(new Error('down'));
    fireEvent.click(button('Later, remind me in 10 min'));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toBe("Couldn't set the reminder. Nothing was changed.");
  });
});

describe('answering', () => {
  it('one click sends the choice; it shows the ten seconds with Undo in focus', async () => {
    await open(question());
    fireEvent.click(button(OTHER));
    expect(http.post).toHaveBeenCalledWith('/questions/q1/answer', { key: 'retry' });
    expect(await screen.findByText('Sent in 10 s')).toBeTruthy();
    expect(document.activeElement).toBe(button('Undo'));
    expect(text()).toContain('Try once more');
    expect(text()).not.toContain('Stops the work');
  });

  it('shows "Sending" with every choice off while the answer is on its way', async () => {
    await open(question());
    http.post.mockReturnValueOnce(new Promise(() => undefined));
    fireEvent.click(button(OTHER));
    expect(screen.getByText('Sending')).toBeTruthy();
    expect(off(SUGGESTED)).toBe(true);
    expect(button(OTHER).title).toBe('Your answer is on its way');
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('sends own words with Enter; Esc empties the field', async () => {
    await open(question());
    fireEvent.change(field(), { target: { value: 'typed' } });
    fireEvent.keyDown(field(), { key: 'Escape' });
    expect(field().value).toBe('');
    fireEvent.keyDown(field(), { key: 'Enter' });
    expect(http.post).not.toHaveBeenCalled();
    fireEvent.change(field(), { target: { value: '  Leave it, and write why  ' } });
    http.post.mockReturnValueOnce(new Promise(() => undefined));
    fireEvent.keyDown(field(), { key: 'Enter' });
    expect(http.post).toHaveBeenCalledWith('/questions/q1/answer', { text: 'Leave it, and write why' });
    expect(field().readOnly).toBe(true);
  });

  it('keeps the words and offers "Try again" when nothing went out', async () => {
    await open(question());
    http.post.mockRejectedValueOnce(new Error('down'));
    fireEvent.change(field(), { target: { value: 'Neither' } });
    fireEvent.click(button('Send'));
    expect((await screen.findByRole('alert')).textContent).toContain("Couldn't send. Nothing went out.");
    expect(field().value).toBe('Neither');
    expect(document.activeElement).toBe(button('Try again'));
    noticed();
    fireEvent.click(button('Try again'));
    expect(await screen.findByText('Sent in 10 s')).toBeTruthy();
    expect(http.post).toHaveBeenLastCalledWith('/questions/q1/answer', { text: 'Neither' });
  });

  it('Undo opens the question again, puts the focus back and keeps the typed words', async () => {
    fireEvent.keyDown(document.body, { key: 'Tab' }); // a person at the keyboard
    await open(question());
    fireEvent.change(field(), { target: { value: 'half a thought' } });
    fireEvent.click(button(OTHER));
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    expect(await screen.findByText('Not sent. The question is open again.')).toBeTruthy();
    expect(http.post).toHaveBeenLastCalledWith('/questions/q1/undo');
    expect(document.activeElement).toBe(button(OTHER));
    expect(field().value).toBe('half a thought');
  });

  it('after the mouse the focus goes to the card, not to a choice a space would send', async () => {
    await open(question());
    fireEvent.pointerDown(button(OTHER));
    fireEvent.click(button(OTHER));
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    await screen.findByText('Not sent. The question is open again.');
    expect(document.activeElement).toBe(screen.getByRole('article'));
  });

  it('a question that could wait says it goes on as before after Undo', async () => {
    await open(question({ level: 'can_wait', defaultAt: null }));
    fireEvent.click(button(OTHER));
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    expect(await screen.findByText('Not sent. It goes on with the suggestion, as before.')).toBeTruthy();
  });

  it('does not say "Already sent" when Undo is refused because someone else answered', async () => {
    await open(question());
    fireEvent.click(button(OTHER));
    await screen.findByRole('button', { name: 'Undo' });
    http.post.mockImplementationOnce(() => {
      put(question({ ...rows[0], answeredBy: 'Ha Nguyen' }));
      return refused('Answered by Ha Nguyen');
    });
    fireEvent.click(button('Undo'));
    await waitFor(() => expect(text()).toContain('Ha Nguyen'));
    expect(screen.queryByText(/Already sent/)).toBeNull();
  });

  it('says "Already sent" when Undo came too late', async () => {
    await open(question());
    fireEvent.click(button(OTHER));
    await screen.findByRole('button', { name: 'Undo' });
    http.post.mockImplementationOnce(() => {
      put(question({ ...rows[0], state: 'answered', undoUntil: null, undoLeftMs: null }));
      return refused();
    });
    fireEvent.click(button('Undo'));
    expect(await screen.findByText('Already sent. To change it, write in the ticket chat.')).toBeTruthy();
    expect(text()).toContain('You answered, ');
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Change' })).toBeNull();
  });

  it('offers to try again when Undo did not reach the board', async () => {
    await open(question());
    fireEvent.click(button(OTHER));
    await screen.findByRole('button', { name: 'Undo' });
    http.post.mockRejectedValueOnce(new Error('down'));
    fireEvent.click(button('Undo'));
    expect((await screen.findByRole('alert')).textContent).toContain(
      "Couldn't take it back. It goes out when the ten seconds are over.",
    );
    noticed();
    fireEvent.click(button('Try again'));
    expect(await screen.findByText('Not sent. The question is open again.')).toBeTruthy();
  });

  it('shows "Taking it back" while Undo is on its way', async () => {
    await open(question());
    fireEvent.click(button(OTHER));
    await screen.findByRole('button', { name: 'Undo' });
    http.post.mockReturnValueOnce(new Promise(() => undefined));
    fireEvent.click(button('Undo'));
    expect(screen.getByText('Taking it back')).toBeTruthy();
  });

  it('says "Sent" and what happens next, then the answer as it is read later', async () => {
    await open(answering());
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      await meanwhile(answering({ state: 'answered', undoUntil: null, undoLeftMs: null }));
      expect(await screen.findByText('Sent')).toBeTruthy();
      expect(text()).toContain('The team goes on.');
      await act(() => vi.advanceTimersByTimeAsync(3100));
      expect(screen.queryByText('Sent')).toBeNull();
      expect(text()).toContain('You answered, ');
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([
    [{ waitsForOther: true }, 'The team goes on when its other question has an answer too.'],
    [{ waitsForCheck: true }, 'The team goes on when the checks in its folder have ended.'],
    [{ level: 'can_wait' as const }, 'The team gets it as a message.'],
  ])('says what happens after "Sent": %o', async (over, line) => {
    await open(answering(over));
    await meanwhile(answering({ ...over, state: 'answered', undoUntil: null, undoLeftMs: null }));
    expect(await screen.findByText('Sent')).toBeTruthy();
    expect(text()).toContain(line);
  });

  it('says "Sending", not "Sent", when the seconds are over and the board has not sent it', async () => {
    await open(answering({ undoLeftMs: 0 }));
    expect(screen.getByText('Sending')).toBeTruthy();
    expect(screen.queryByText('Sent')).toBeNull();
    expect(text()).not.toContain('The team goes on.');
  });

  it('shows who answered when it was someone else', async () => {
    await open(question());
    await meanwhile(answering({ answeredBy: 'Ha Nguyen' }));
    expect(await screen.findByText(/Answered by Ha Nguyen, /)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
  });

  it('reads the row again when somebody else was first', async () => {
    await open(question());
    http.post.mockImplementationOnce(() => {
      put(answering({ answeredBy: 'Ha Nguyen' }));
      return refused();
    });
    fireEvent.click(button(SUGGESTED));
    expect(await screen.findByText(/Answered by Ha Nguyen, /)).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says where to change a choice that is built into joined work', async () => {
    await open(question());
    const why = 'KAN-205 has joined already: change this from “Chosen for you” on the ticket.';
    http.post.mockImplementationOnce(() => refused(why));
    fireEvent.click(button(SUGGESTED));
    expect(await screen.findByText(why)).toBeTruthy();
  });
});

const taken = (over: Partial<Question> = {}) =>
  question({
    state: 'defaulted',
    answer: { key: 'leave', label: 'Leave it for 5.13' },
    answeredAt: '2026-11-05T14:28:00Z',
    ...over,
  });

describe('after the answer', () => {
  it('says where to change a suggestion that is built into joined work', async () => {
    await open(taken());
    const why = 'KAN-205 has joined already: change this from “Chosen for you” on the ticket.';
    http.post.mockImplementationOnce(() => refused(why));
    fireEvent.click(button('Change'));
    fireEvent.click(button(OTHER));
    expect(await screen.findByText(why)).toBeTruthy();
  });

  it('keeps its answer on Esc after a click by mouse too, when the focus is on the card', async () => {
    await open(question({ state: 'defaulted', answer: { key: 'leave', label: 'Leave it for 5.13' } }));
    fireEvent.pointerDown(button('Change'));
    fireEvent.click(button('Change'));
    const card = screen.getByRole('article');
    await waitFor(() => expect(document.activeElement).toBe(card));
    // handled, so the ticket around the card stays open
    expect(fireEvent.keyDown(card, { key: 'Escape' })).toBe(false);
    expect(button('Change')).toBeTruthy();
    expect(document.activeElement).toBe(card);
  });

  it('a suggestion that was taken can be changed; Keep it and Esc leave it', async () => {
    fireEvent.keyDown(document.body, { key: 'Tab' }); // a person at the keyboard
    await open(taken());
    expect(text()).toContain('Went on with the suggestion');
    fireEvent.click(button('Change'));
    expect(button(SUGGESTED).textContent).toContain('It went on with this');
    expect(document.activeElement).toBe(button(SUGGESTED));
    fireEvent.click(button('Keep it'));
    fireEvent.click(button('Change'));
    // the key is used up here: the ticket around the card does not close with it
    expect(fireEvent.keyDown(button(SUGGESTED), { key: 'Escape' })).toBe(false);
    expect(screen.queryByRole('button', { name: 'Keep it' })).toBeNull();
    expect(http.post).not.toHaveBeenCalled();
    fireEvent.click(button('Change'));
    fireEvent.click(button(OTHER));
    expect(http.post).toHaveBeenCalledWith('/questions/q1/answer', { key: 'retry' });
    expect(await screen.findByText('Sent in 10 s')).toBeTruthy();
  });

  it('a change that did not go out says so and can be tried again', async () => {
    await open(taken());
    fireEvent.click(button('Change'));
    http.post.mockRejectedValueOnce(new Error('offline'));
    fireEvent.click(button(OTHER));
    expect(await screen.findByText("Couldn't send. Nothing went out.")).toBeTruthy();
    noticed();
    fireEvent.click(button('Try again'));
    expect(await screen.findByText('Sent in 10 s')).toBeTruthy();
  });

  it('a suggestion taken while another question is open does not say the work went on', async () => {
    await open(taken({ waitsForOther: true }));
    expect(text()).toContain('Took the suggestion');
    expect(text()).not.toContain('Went on');
    expect(text()).toContain('The team goes on when its other question has an answer too.');
  });

  it('a change that was sent says so', async () => {
    await open(question({ state: 'answered', changed: true, answer: { key: 'retry', label: 'Try once more' } }));
    expect(text()).toContain('Changed to');
    expect(text()).toContain('The team gets it as a message.');
  });

  it('a question that could wait is closed with its ticket: nothing to change', async () => {
    await open(taken({ level: 'can_wait' }));
    expect(text()).toContain('Went on with the suggestion');
    expect(screen.queryByRole('button', { name: 'Change' })).toBeNull();
  });

  it.each([
    [{}, 'No longer needed. The run was stopped.'],
    [{ ticketDeleted: true }, 'The ticket was deleted.'],
  ])('a withdrawn question says why: %o', async (over, line) => {
    await open(question({ state: 'withdrawn', ...over }));
    expect(screen.getByText(line)).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('when nothing can be pressed', () => {
  it('offline says so with the time, and each choice says why it is off', async () => {
    online(false);
    await open(question());
    expect(text()).toMatch(/Not connected\. This is what the board last said, at \d\d:\d\d\./);
    expect(off(SUGGESTED)).toBe(true);
    expect(button(SUGGESTED).title).toBe('Not connected. Try again when the board answers.');
    fireEvent.click(button(SUGGESTED));
    expect(http.post).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: /Later/ })).toBeNull();
  });
});

const ACCEPT = option('accept', 'Accept anyway', { needsReason: true });
const boards = (over: Partial<Question> = {}) =>
  question({
    asker: { kind: 'board' },
    options: [LEAVE, ACCEPT],
    action: {
      kind: 'release_ticket',
      release: 'KAN-200',
      version: '5.12',
      ticket: 'KAN-211',
      missing: ['The note does not say which filter hides the ticket'],
    },
    ...over,
  });

describe('a member who may only read', () => {
  afterEach(() => localStorage.removeItem('kanbanActor'));

  it("sees the board's own user by name, not as someone else than themselves", async () => {
    localStorage.setItem('kanbanActor', 'Vy Tran');
    await open(question({ state: 'answered', answer: { key: 'leave', label: 'Leave it' }, answeredBy: 'Admin' }));
    expect(screen.getByText(/^Answered by Admin/)).toBeTruthy();
  });

  it('sees the choices off with the reason, and no Later', async () => {
    localStorage.setItem('kanbanActor', 'Vy Tran');
    const members = [{ id: 'm1', name: 'Vy Tran', role: 'viewer', kind: 'human' }];
    await open(question());
    http.get.mockImplementation((url: string) => Promise.resolve({ data: url.endsWith('/members') ? members : rows }));
    await act(() => client.invalidateQueries());
    await waitFor(() => expect(off(SUGGESTED)).toBe(true));
    expect(text()).toContain('You can read this project, not answer for it.');
    expect(button(SUGGESTED).getAttribute('title')).toBe('You can read this project, not answer for it.');
    expect(screen.queryByRole('button', { name: /^Later/ })).toBeNull();
    fireEvent.click(button(SUGGESTED));
    expect(http.post).not.toHaveBeenCalled();
  });
});

describe('the question of the board', () => {
  it('has no field: the board does only what the choices say', async () => {
    await open(boards());
    expect(screen.getByRole('article', { name: 'The board asks' })).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  const HELD = 'Commits of this branch hold files that must not be pushed:';
  const heldQuestion = (files: string[], mark: string, said: string) => {
    const asked = boards();
    return { ...asked, action: { ...asked.action, missing: [said], why: { held: { files, mark, said } } } };
  };

  it('over more held files than its line names: the window lists every one and sends the mark of that list', async () => {
    const said = `${HELD} \`s0/.env\` (a secret or a login) and 8 more.`;
    const files = Array.from({ length: 9 }, (_, n) => `s${n}/.env`);
    await open(heldQuestion(files, 'm1', said));
    fireEvent.click(button(/Accept anyway/));
    const dialog = screen.getByRole('dialog', { name: 'Accept KAN-211 anyway?' });
    expect(dialog.textContent).toContain('See all 9 files');
    expect(dialog.textContent).toContain('s8/.env');
    expect(dialog.textContent).toContain('you looked at all 9 files and they are fine to push.');
    fireEvent.change(screen.getByLabelText('Why is it good enough?'), { target: { value: 'made up' } });
    fireEvent.click(dialog.querySelector('button:last-child') as HTMLButtonElement);
    expect(http.post).toHaveBeenCalledWith('/questions/q1/answer', { key: 'accept', text: 'made up', heldMark: 'm1' });
  });

  it('comes back with the new list, and says so, when a held file changed while it was open', async () => {
    const said = `${HELD} \`.env\` (a secret or a login).`;
    const changed = `${HELD} \`.env\`, \`key.pem\` (a secret or a login).`;
    const words = 'The held files changed since they were listed. Look at the list again, then accept.';
    await open(heldQuestion(['.env'], 'm1', said));
    http.post.mockRejectedValueOnce({ response: { status: 409, data: { detail: words } } });
    http.get.mockResolvedValue({ data: [heldQuestion(['.env', 'key.pem'], 'm2', changed)] });
    fireEvent.click(button(/Accept anyway/));
    fireEvent.change(screen.getByLabelText('Why is it good enough?'), { target: { value: 'made up' } });
    fireEvent.click(screen.getByRole('dialog').querySelector('button:last-child') as HTMLButtonElement);
    await waitFor(() => expect(screen.getByRole('dialog').textContent).toContain('key.pem'));
    expect(screen.getByRole('alert').textContent).toBe(words);
    expect((screen.getByLabelText('Why is it good enough?') as HTMLTextAreaElement).value).toBe('made up');
    fireEvent.click(screen.getByRole('dialog').querySelector('button:last-child') as HTMLButtonElement);
    expect(http.post).toHaveBeenLastCalledWith('/questions/q1/answer', {
      key: 'accept',
      text: 'made up',
      heldMark: 'm2',
    });
  });

  it('brings the window back too when "Try again" finds that the held files changed', async () => {
    const said = `${HELD} \`.env\` (a secret or a login).`;
    const words = 'The held files changed since they were listed. Look at the list again, then accept.';
    await open(heldQuestion(['.env'], 'm1', said));
    http.post.mockRejectedValueOnce(new Error('down'));
    fireEvent.click(button(/Accept anyway/));
    fireEvent.change(screen.getByLabelText('Why is it good enough?'), { target: { value: 'made up' } });
    fireEvent.click(screen.getByRole('dialog').querySelector('button:last-child') as HTMLButtonElement);
    await screen.findByRole('button', { name: 'Try again' });
    http.post.mockRejectedValueOnce({ response: { status: 409, data: { detail: words } } });
    noticed();
    fireEvent.click(button('Try again'));
    await waitFor(() => expect(screen.getByRole('dialog').textContent).toContain(words));
  });

  it('asks for a reason before it sends, and keeps the reason after Cancel', async () => {
    await open(boards());
    fireEvent.click(button(/Accept anyway/));
    const dialog = screen.getByRole('dialog', { name: 'Accept KAN-211 anyway?' });
    expect(dialog.textContent).toContain('It joins release 5.12 although this is missing:');
    expect(dialog.textContent).toContain('The note does not say which filter hides the ticket');
    expect(dialog.textContent).toContain('Write a reason first. It is kept with the ticket.');
    const reason = () => screen.getByLabelText('Why is it good enough?') as HTMLTextAreaElement;
    expect(document.activeElement).toBe(reason());
    const go = () => screen.getByRole('dialog').querySelector('button[title], button:last-child') as HTMLButtonElement;
    fireEvent.click(go());
    expect(http.post).not.toHaveBeenCalled();
    fireEvent.change(reason(), { target: { value: 'Good enough for now' } });
    fireEvent.click(button('Cancel'));
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(button(/Accept anyway/));
    expect(reason().value).toBe('Good enough for now');
    fireEvent.keyDown(reason(), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(button(/Accept anyway/));
    fireEvent.click(go());
    expect(http.post).toHaveBeenCalledWith('/questions/q1/answer', { key: 'accept', text: 'Good enough for now' });
    expect(await screen.findByText('Sent in 10 s')).toBeTruthy();
    await meanwhile(
      boards({ state: 'answered', answer: { key: 'accept', label: 'Accept anyway' }, answeredBy: 'Admin' }),
    );
    expect(await screen.findByText('The board tries to put it into release 5.12.')).toBeTruthy();
  });

  const done = (key: string, label: string, over: Partial<Question>, result: string) =>
    boards({
      options: [LEAVE, option('once', 'Try once more', { cost: 'One more try, in the same conversation.' }), ACCEPT],
      answer: { key, label },
      action: { kind: 'release_ticket', release: 'KAN-200', version: '5.12', ticket: 'KAN-211', result },
      ...over,
    });

  it('names the release, not its ticket, when nothing is left that can start; it waits for the person', async () => {
    await open(
      boards({
        ticketId: 'KAN-200',
        action: { kind: 'release_blocked', release: 'KAN-200', version: '5.12' },
        text: 'Every ticket that is left waits for KAN-211, which is set aside.',
        defaultAt: null,
      }),
    );
    expect(text()).toMatch(/Release 5\.12 · asked at \d\d:\d\d/);
    expect(text()).toContain('It waits for your answer.');
  });

  it('says what came of the answer', async () => {
    await open(
      done('leave', 'Leave it for later', { state: 'answered', answeredBy: 'Admin' }, 'KAN-211 moved out of 5.12.'),
    );
    expect(text()).toContain('You answered');
    expect(text()).toContain('Leave it for later');
    expect(text()).toContain('KAN-211 moved out of 5.12.');
  });

  it('went on with the suggestion: says so, and Change offers the other two, with no field', async () => {
    const result = 'Nobody answered: KAN-211 moved out of 5.12.';
    await open(done('leave', 'Leave it for later', { state: 'defaulted' }, result));
    expect(text()).toContain('Went on with the suggestion');
    expect(text()).toContain(result);
    fireEvent.click(button('Change'));
    expect(text()).toContain('It went on with this.');
    expect(text()).toContain('It comes back and gets one more try.');
    expect(screen.queryByRole('textbox')).toBeNull();
    fireEvent.click(button('Keep it'));
    expect(text()).toContain(result);
  });

  it('Change to Accept anyway asks for the reason, and taking it back leaves the suggestion', async () => {
    const result = 'Nobody answered: KAN-211 moved out of 5.12.';
    const went = done('leave', 'Leave it for later', { state: 'defaulted' }, result);
    await open(went);
    fireEvent.click(button('Change'));
    fireEvent.click(button(/^Accept anyway/));
    const window = await screen.findByRole('dialog');
    fireEvent.change(within(window).getByRole('textbox'), { target: { value: 'Nobody uses it.' } });
    http.post.mockImplementationOnce(async () => {
      const row = answering({ ...went, state: 'answering', answer: { key: 'accept', label: 'Accept anyway' } });
      put(row);
      return { data: row };
    });
    fireEvent.click(within(window).getByRole('button', { name: 'Accept anyway' }));
    const undo = await screen.findByRole('button', { name: 'Undo' });
    expect(http.post).toHaveBeenCalledWith('/questions/q1/answer', { key: 'accept', text: 'Nobody uses it.' });
    http.post.mockImplementationOnce(async () => {
      put(went);
      return { data: went };
    });
    fireEvent.click(undo);
    expect(await screen.findByText('Not sent. It goes on with the suggestion, as before.')).toBeTruthy();
    expect(text()).toContain('Went on with the suggestion');
    expect(button('Change')).toBeTruthy();
  });

  it('a changed answer says what came of it, and one of a release that is ready cannot be changed', async () => {
    const waits = 'KAN-211 waits for its turn, one more try.';
    await open(done('once', 'Try once more', { state: 'answered', answeredBy: 'Admin', changed: true }, waits));
    expect(text()).toContain('Changed to');
    expect(text()).toContain(waits);
    cleanup();
    const closed = done('leave', 'Leave it for later', { state: 'defaulted' }, 'Nobody answered: it moved out.');
    await open({ ...closed, action: { ...closed.action, closed: true } });
    expect(screen.queryByRole('button', { name: 'Change' })).toBeNull();
  });

  it('that nobody has to answer any more says only that', async () => {
    await open(boards({ state: 'withdrawn' }));
    expect(text()).toContain('No longer needed.');
    expect(text()).not.toContain('The run was stopped');
  });

  it('closes the window when the question was answered meanwhile', async () => {
    await open(boards());
    fireEvent.click(button(/Accept anyway/));
    await meanwhile(
      boards({ state: 'answered', answer: { key: 'leave', label: 'Leave it' }, answeredBy: 'Ha Nguyen' }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(http.post).not.toHaveBeenCalled();
  });
});
