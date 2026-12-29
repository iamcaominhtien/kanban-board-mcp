// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OutsideAi } from '../../types/outside';
import type { Question } from '../../types/questions';

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('../../api/client', () => ({ client: http }));

import { OPEN_SETTINGS_EVENT } from '../aiteam/settingsLink';
import { question } from '../ai/questions/fixtures';
import { QuestionCard } from '../ai/questions/QuestionCard';
import { OutsideList } from './OutsideList';
import { OutsideName } from './OutsideName';
import { lastLine, since, splitLabel } from './words';

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

const ai = (over: Partial<OutsideAi> = {}): OutsideAi => ({
  id: 'a',
  label: 'Claude Code',
  clientName: 'claude-code',
  ticketId: 'KAN-158',
  ticketTitle: 'Guide page for filters',
  ticketDeleted: false,
  lastAction: 'comment',
  firstSeen: ago(30),
  lastSeen: ago(1),
  atWork: true,
  questionId: null,
  ...over,
});

const online = (value: boolean) =>
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => value });

const onOpenTicket = vi.fn();

function open() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <OutsideList projectId="p1" onOpenTicket={onOpenTicket} />
    </QueryClientProvider>,
  );
  return client;
}

const answer = (rows: OutsideAi[]) => http.get.mockImplementation(() => Promise.resolve({ data: rows }));
const words = () => screen.getByTestId('outside-list').textContent ?? '';

beforeEach(() => {
  vi.clearAllMocks();
  online(true);
});
afterEach(cleanup);

describe('the list of the AIs from outside', () => {
  it('says there are none and leads to the settings of MCP', async () => {
    answer([ai({ lastSeen: ago(25 * 60) })]);
    const opened = vi.fn();
    window.addEventListener(OPEN_SETTINGS_EVENT, (e) => opened((e as CustomEvent).detail), { once: true });
    open();
    expect(await screen.findByText(/None in the last 24 hours\./)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'How to connect one' }));
    expect(opened).toHaveBeenCalledWith({ page: 'integrations' });
  });

  it('says who is at work, who is quiet, who only read and whose ticket is gone', async () => {
    answer([
      ai(),
      ai({ id: 'b', label: 'Claude Code 2', lastSeen: ago(24), ticketDeleted: true }),
      ai({ id: 'c', label: 'Outside AI', ticketId: null, ticketTitle: null, lastAction: null, lastSeen: ago(0) }),
    ]);
    open();
    const rows = await screen.findAllByTestId('outside-row');
    expect(rows[0].textContent).toContain('At work');
    expect(rows[0].textContent).toContain('Wrote a comment, 1 min ago');
    expect(rows[1].textContent).toContain('Quiet');
    expect(rows[1].textContent).toContain('KAN-158, deleted');
    expect(rows[2].textContent).toContain('No ticket yet');
    expect(rows[2].textContent).toContain('It has only read so far, last call just now');
    fireEvent.click(screen.getByRole('button', { name: 'KAN-158 Guide page for filters' }));
    expect(onOpenTicket).toHaveBeenCalledWith('KAN-158');
  });

  it.each([
    ['its first choice', '<button>Fold</button><button data-option="a">Yes, staging</button>'],
    ['the field for an own answer', '<button>Fold</button><input aria-label="Own answer" />'],
  ])('takes a person from a question to its card, on %s', async (_, inside) => {
    answer([ai({ questionId: 'q1' })]);
    const card = document.createElement('div');
    card.dataset.question = 'q1';
    card.innerHTML = inside;
    card.scrollIntoView = vi.fn();
    document.body.appendChild(card);
    try {
      open();
      expect(await screen.findByText('Waits for your answer')).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Answer' }));
      expect(card.scrollIntoView).toHaveBeenCalled();
      expect(document.activeElement).toBe(card.lastElementChild);
    } finally {
      card.remove();
    }
  });

  it('shows loading, then the failure with the way to try again', async () => {
    let fail: (e: Error) => void = () => {};
    http.get.mockImplementation(() => new Promise((_, reject) => (fail = reject)));
    open();
    expect(screen.getByTestId('outside-loading')).toBeTruthy();
    await act(async () => fail(new Error('down')));
    expect((await screen.findByRole('alert')).textContent).toContain("Couldn't load the AIs from outside.");
    expect(document.activeElement?.textContent).toBe('Try again');
    answer([ai()]);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByTestId('outside-row')).toBeTruthy();
  });

  it('leaves the focus in the field a person is typing in when the load fails', async () => {
    const field = document.body.appendChild(document.createElement('input'));
    field.focus();
    http.get.mockImplementation(() => Promise.reject(new Error('down')));
    try {
      open();
      expect(await screen.findByRole('button', { name: 'Try again' })).toBeTruthy();
      expect(document.activeElement).toBe(field);
    } finally {
      field.remove();
    }
  });

  it('keeps what the board last said while it cannot be reached', async () => {
    answer([ai()]);
    const client = open();
    await screen.findByTestId('outside-row');
    http.get.mockImplementation(() => Promise.reject(new Error('down')));
    await act(() => client.invalidateQueries());
    expect(await screen.findByText(/Not connected\. This is what the board last said, at \d\d:\d\d\./)).toBeTruthy();
    expect(screen.getByTestId('outside-row')).toBeTruthy();
    expect(words()).toContain('Claude Code');
  });
});

describe('the name of an AI from outside', () => {
  it('says what it is after the pointer rests, at once for the keyboard, and Esc closes it', () => {
    vi.useFakeTimers();
    render(<OutsideName label="Claude Code 2" />);
    const name = screen.getByRole('button');
    fireEvent.pointerEnter(name);
    act(() => vi.advanceTimersByTime(399));
    expect(screen.queryByRole('tooltip')).toBeNull();
    act(() => vi.advanceTimersByTime(1));
    expect(screen.getByRole('tooltip').textContent).toBe(
      'Claude Code 2An AI from outside, over MCPThe board did not start it, so it has no run.',
    );
    fireEvent.pointerLeave(name);
    expect(screen.queryByRole('tooltip')).toBeNull();
    fireEvent.focus(name);
    expect(screen.getByRole('tooltip')).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('tooltip')).toBeNull();
    vi.useRealTimers();
  });

  it('keeps the number apart from a name that may be cut', () => {
    expect(splitLabel('Claude Code 12')).toEqual(['Claude Code', ' 12']);
    expect(splitLabel('release-notes-helper')).toEqual(['release-notes-helper', '']);
  });

  it('counts the time since the last call', () => {
    const now = Date.parse('2026-11-05T12:00:00Z');
    expect(since('2026-11-05T11:59:30Z', now)).toBe('just now');
    expect(since('2026-11-05T11:36:00Z', now)).toBe('24 min ago');
    expect(since('2026-11-05T07:00:00Z', now)).toBe('5 h ago');
    expect(lastLine(ai({ lastAction: 'picture', lastSeen: '2026-11-05T11:57:00Z' }), now)).toBe(
      'Added a picture, 3 min ago',
    );
  });
});

describe('the card of a question from outside', () => {
  const asked = (over: Partial<Question>) =>
    question({ asker: { kind: 'outside', label: 'Claude Code 2' }, runId: null, ticketId: 'KAN-158', ...over });
  const card = (q: Question) =>
    render(
      <QueryClientProvider client={new QueryClient()}>
        <QuestionCard question={q} />
      </QueryClientProvider>,
    );

  it('shows the asker as a program from outside', () => {
    answer([]);
    card(asked({}));
    expect(screen.getByText('Claude Code 2')).toBeTruthy();
    expect(screen.getByTestId('outside-avatar')).toBeTruthy();
  });

  it('says where the answer went when the asker was gone', () => {
    answer([]);
    card(
      asked({
        state: 'answered',
        answer: { key: 'yes', label: 'Yes, staging' },
        askerGone: true,
        answeredAt: '2026-11-05T14:27:00Z',
        answeredBy: 'Admin',
      }),
    );
    expect(screen.getByText('Claude Code 2 is gone. Your answer is a comment on KAN-158.')).toBeTruthy();
  });
});
