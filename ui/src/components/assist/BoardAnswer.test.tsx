// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChatDetail, ChatMessage } from '../../types/assist';
import { AiBoardContext, type AiBoardState } from '../ai/aiUi';
import { BoardAnswer } from './BoardAnswer';
import { HeldNote, useHeld, type Held } from './askState';
import { clockText } from './roundText';

const shown = vi.hoisted(() => ({
  line: undefined as unknown,
  asked: false,
  failed: false,
  pending: false,
  online: true,
  data: undefined as unknown,
  error: undefined as unknown,
  ask: vi.fn(),
  openLog: vi.fn(),
  close: vi.fn(),
  openToday: vi.fn(),
  openTicket: vi.fn(),
}));
vi.mock('../../api/assist', () => ({
  assistApi: {},
  assistKeys: { checkin: (id: string) => ['checkin', id] },
  useCheckinLine: () => ({ data: shown.line }),
}));
vi.mock('../../hooks/useOnline', () => ({ useOnline: () => shown.online }));
vi.mock('../aiteam/logLink', () => ({ openLog: shown.openLog }));
vi.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
  useMutation: () => ({
    mutate: shown.ask,
    isPending: shown.pending,
    isError: shown.failed,
    isSuccess: shown.asked,
    submittedAt: new Date(2026, 2, 10, 15, 10).getTime(),
    data: shown.data,
    error: shown.error,
  }),
}));
vi.mock('./AssistContext', () => ({ useAssist: () => ({ close: shown.close, onOpenTicket: shown.openTicket }) }));
// whether keys are links yet: the real one asks the board first
const linking = vi.hoisted(() => ({ late: false }));
vi.mock('../MarkdownRenderer', () => ({
  // lists and keys as the real one writes them, without the lookups behind a key
  MarkdownRenderer: ({ children }: { children: string }) => (
    <ul>
      {children.split('\n').map((line) => (
        <li key={line}>
          <span className={linking.late ? 'not-yet' : 'is-ticket-text'} tabIndex={0}>
            {line.replace('- ', '')}
          </span>
        </li>
      ))}
    </ul>
  ),
}));

const message = (text: string, context: ChatMessage['context'] = {}) =>
  ({ id: 'm1', role: 'ai', text, context, createdAt: '2026-03-10T08:00:00Z' }) as ChatMessage;
const chat = { id: 'c1', projectId: 'p1', scope: 'project' } as ChatDetail;
const show = (msg: ChatMessage) => render(<BoardAnswer msg={msg} chat={chat} question="What is up?" />);
const log = (over = {}) => ({
  from: 'log' as const,
  since: '2026-03-09T18:00:00Z',
  until: null,
  counted: false,
  ...over,
});

beforeEach(() => {
  Object.assign(shown, { line: undefined, asked: false, failed: false, pending: false, online: true });
  Object.assign(shown, { data: undefined, error: undefined });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('what the page adds to an answer', () => {
  it('shows five items of a long list, then all of them with the focus on the first that came in', () => {
    show(message([1, 2, 3, 4, 5, 6, 7].map((n) => `- KAN-${n}`).join('\n')));
    expect(screen.queryByText('KAN-6')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show all 7' }));
    expect(document.activeElement?.textContent).toBe('KAN-6');
    expect(screen.queryByRole('button', { name: /^Show all/ })).toBeNull();
  });

  it('gives the focus to the first new key also when it is linked only later', async () => {
    linking.late = true;
    show(message([1, 2, 3, 4, 5, 6, 7].map((n) => `- KAN-${n}`).join('\n')));
    fireEvent.click(screen.getByRole('button', { name: 'Show all 7' }));
    screen.getByText('KAN-6').className = 'is-ticket-text';
    screen.getByText('KAN-6').closest('li')?.append(document.createElement('i'));
    await vi.waitFor(() => expect(document.activeElement?.textContent).toBe('KAN-6'));
    linking.late = false;
  });

  it('does not show the marked line of an answer the person stopped', () => {
    const stopped = { ...message('KAN-1 goes well.\n[[offer: ask_team KAN-1]]\n'), state: 'stopped' as const };
    show(stopped);
    expect(screen.queryByText(/offer/)).toBeNull();
  });

  it('leads to no one log when several projects were read', () => {
    show(message('- KAN-1', { sources: [log({ several: true })] }));
    expect(screen.getByText(/^From the log, /)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'the log' })).toBeNull();
  });

  it('writes the line of the log under an answer that read it', () => {
    show(message('- KAN-1', { sources: [log()] }));
    expect(screen.getByText('the log').closest('p')?.textContent).toMatch(/^From the log, /);
  });

  it('leads from "the log" in the line to the entries it speaks of', () => {
    const source = log({ until: '2026-03-10T00:00:00Z', ticket: 'KAN-1' });
    show(message('- KAN-1', { sources: [source] }));
    fireEvent.click(screen.getByRole('button', { name: 'the log' }));
    const filters = { since: '2026-03-09T18:00:00Z', until: '2026-03-10T00:00:00Z', ticket: 'KAN-1' };
    expect(shown.openLog).toHaveBeenCalledWith('p1', 'p1', { filters, entry: null });
  });

  it('leads to the log for numbers instead of entries', () => {
    show(message('- 412 entries', { sources: [log({ counted: true })] }));
    expect(screen.queryByRole('button', { name: 'the log' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Open them in the log' }));
    const state = { filters: { since: '2026-03-09T18:00:00Z' }, entry: null };
    expect(shown.openLog).toHaveBeenCalledWith('p1', 'p1', state);
    // what a link opens leaves the chat open beside it
    expect(shown.close).not.toHaveBeenCalled();
    // only where there is no room beside the chat does it make way
    document.documentElement.style.setProperty('--as-chat-w', '0px');
    fireEvent.click(screen.getByRole('button', { name: 'Open them in the log' }));
    document.documentElement.style.removeProperty('--as-chat-w');
    expect(shown.close).toHaveBeenCalledTimes(1);
  });

  it('leads to the entry of the change that can be undone', () => {
    show(message('- raised', { sources: [log()], offer: { undo: 'a1', entryId: 'e1', projectId: 'p1' } }));
    expect(screen.queryByRole('button', { name: 'the log' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Undo it in the log' }));
    expect(shown.openLog).toHaveBeenCalledWith('p1', 'p1', { filters: {}, entry: 'e1' });
  });
});

describe('"Ask the team" under an answer', () => {
  const offer = { askTeam: 'KAN-1', projectId: 'p1' };

  it('asks on a press, and says it uses the plan', () => {
    show(message('- going', { offer }));
    expect(screen.getByText('KAN-1 · Uses your Claude plan')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Ask the team' }));
    expect(shown.ask).toHaveBeenCalledOnce();
  });

  it('leaves the key out of the plan note when the answer names the ticket itself', () => {
    show(message('- KAN-1 is going', { offer }));
    expect(screen.getByText('Uses your Claude plan')).toBeTruthy();
    cleanup();
    // another ticket than the words speak of is named beside the button
    show(message('- KAN-12 is going', { offer }));
    expect(screen.getByText('KAN-1 · Uses your Claude plan')).toBeTruthy();
  });

  it('says when it asked, and takes the focus', () => {
    shown.asked = true;
    show(message('- going', { offer }));
    const said = screen.getByRole('status');
    const clock = clockText(new Date(2026, 2, 10, 15, 10));
    expect(said.textContent).toBe(`Asked at ${clock}. The answer comes on the ticket.`);
    expect(document.activeElement).toBe(said);
    expect(screen.queryByRole('button', { name: 'Ask the team' })).toBeNull();
  });

  it('knows that the team was asked since the answer was written', () => {
    shown.line = { checkin: { state: 'asked', askedAt: '2026-03-10T08:05:00Z' } };
    show(message('- going', { offer }));
    expect(screen.getByRole('status').textContent).toContain('Asked at ');
  });

  it('offers to try again after a failure, with the focus there', () => {
    shown.failed = true;
    show(message('- going', { offer }));
    expect(screen.getByRole('alert').textContent).toBe("Couldn't ask the team. Nothing was changed.");
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Try again' }));
  });

  it('says the team was not asked when the board knew already', () => {
    shown.asked = true;
    shown.data = { state: 'not_needed', reason: 'question' };
    shown.line = { explains: 'question', checkin: null };
    show(message('- going', { offer }));
    const said = screen.getByRole('status').textContent;
    expect(said).toBe(
      'It asked you a question and waits for your answer. The board knew this, so the team was not asked.',
    );
    expect(screen.queryByRole('button', { name: 'Ask the team' })).toBeNull();
  });

  it('gives the button back once what the board knew is over', () => {
    shown.asked = true;
    shown.data = { state: 'not_needed', reason: 'command' };
    shown.line = { explains: null, checkin: null };
    show(message('- going', { offer }));
    expect(screen.getByRole('button', { name: 'Ask the team' })).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('the team was not asked');
  });

  it('gives the day of a limit that holds the team back for days', () => {
    shown.line = { off: 'limit', limitUntil: new Date(Date.now() + 3 * 86_400_000).toISOString(), checkin: null };
    show(message('- going', { offer }));
    expect(screen.getByText(/^Held back by your limit until [A-Z][a-z]+day \d\d:\d\d\.$/)).toBeTruthy();
  });

  it('says a question did not get there, and can be pressed again', () => {
    shown.asked = true;
    shown.data = { state: 'not_needed', reason: 'not_live' };
    show(message('- going', { offer }));
    expect(screen.getByRole('status').textContent).toContain('did not reach it');
    expect(screen.getByRole('button', { name: 'Ask the team' })).toBeTruthy();
  });

  it('cannot be pressed once the run is over, and says so', () => {
    shown.line = { off: 'no_run', checkin: null };
    show(message('- going', { offer }));
    expect((screen.getByRole('button', { name: 'Ask the team' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('No team works on this ticket now.')).toBeTruthy();
    expect(screen.queryByText(/Uses your Claude plan/)).toBeNull();
  });

  it('gives the reason of the server when it refuses', () => {
    shown.failed = true;
    const detail = 'No team works on this ticket now.';
    shown.error = Object.assign(new Error('409'), { isAxiosError: true, response: { status: 409, data: { detail } } });
    show(message('- going', { offer }));
    expect(screen.getByRole('alert').textContent).toContain(detail);
  });

  it('cannot be pressed by a person who only reads, and says why', () => {
    const refused = 'You can read this project, not change it.';
    show(message('- going', { offer: { ...offer, refused } }));
    expect((screen.getByRole('button', { name: 'Ask the team' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(refused)).toBeTruthy();
  });
});

// what the AI writes differs; what the page adds to it is by what the answer read
describe('the answers of design/detail/states.json', () => {
  const today = { from: 'today' as const, since: '2026-03-10T08:00:00Z', until: null, counted: false };
  it.each([
    ['keys', 'The teams ended 1 run.', [log()], /^From the log, /],
    ['first', 'Move the date of KAN-120.', [today], /^From the look /],
    ['first_again', 'KAN-162 is done with. Now:', [today], /^From the look /],
    ['chain', 'Three tickets wait, one behind the other.', [today], /^From the look /],
    ['circle', 'Three tickets wait for each other in a circle.', [today], /^From the look /],
    ['no_first', 'Nothing needs you now.', [today], /^From the look /],
    ['not_stuck', 'Nothing is stuck.', [today], /^From the look /],
    ['nothing', 'No run and no change since yesterday 18:00.', [log({ since: null })], null],
    ['nobody', 'Nobody works on KAN-176.', [], null],
    ['unknown', 'The board does not know that.', [], null],
    ['not_there', 'There is no KAN-999 on this board.', [], null],
  ])('%s: the words of the answer, and the line under it', (_state, text, sources, line) => {
    show(message(text, { sources }));
    expect(screen.getByText(text)).toBeTruthy();
    const said = [...document.querySelectorAll('.as-from')]
      .map((p) => p.textContent ?? '')
      .find((t) => t.startsWith('From '));
    expect(said === undefined ? null : line?.test(said)).toBe(line === null ? null : true);
  });

  it('vietnamese: the line is in the language of the question', () => {
    const msg = message('Các team đã chạy xong 1 lượt.', { sources: [log()] });
    render(<BoardAnswer msg={msg} chat={chat} question="Tối qua các team làm được gì?" />);
    // the design draws this line without a link
    expect(screen.queryByRole('button', { name: 'nhật ký' })).toBeNull();
    expect(document.querySelector('.as-from')?.textContent).toMatch(/^Từ nhật ký, /);
  });
});

describe('why the chat cannot be asked', () => {
  let held: Held | null = null;
  const openAiTab = vi.fn();
  function Probe({ blocked }: Readonly<{ blocked?: { why: 'limit' | 'no_account'; until?: string } }>) {
    held = useHeld({ boardAi: { blocked } } as Parameters<typeof useHeld>[0]);
    return held && <HeldNote held={held} onOpenToday={shown.openToday} onLeave={shown.close} />;
  }
  const probe = (blocked?: Parameters<typeof Probe>[0]['blocked']) =>
    render(
      <AiBoardContext.Provider value={{ openAiTab } as unknown as AiBoardState}>
        <Probe blocked={blocked} />
      </AiBoardContext.Provider>,
    );

  it('is nothing while it can be asked, and after a limit has opened', () => {
    probe();
    expect(held).toBeNull();
    cleanup();
    probe({ why: 'limit', until: '2000-01-01T00:00:00Z' });
    expect(held).toBeNull();
  });

  it('says the connection is gone', () => {
    shown.online = false;
    probe();
    expect(held).toEqual({
      why: 'offline',
      field: 'Not connected',
      note: 'Not connected. You can ask when the connection is back.',
    });
  });

  it('says until when the limit holds', () => {
    const until = new Date(Date.now() + 3_600_000).toISOString();
    probe({ why: 'limit', until });
    const field = `Held back by your limit until ${clockText(new Date(until))}`;
    expect(held?.field).toBe(field);
    expect(screen.getByRole('status').textContent).toBe(`${field}. The page Today and the log still work.Open Today`);
    fireEvent.click(screen.getByRole('button', { name: 'Open Today' }));
    expect(shown.openToday).toHaveBeenCalled();
    expect(shown.close).not.toHaveBeenCalled();
    // where there is no room beside the chat, it makes way for the page
    document.documentElement.style.setProperty('--as-chat-w', '0px');
    fireEvent.click(screen.getByRole('button', { name: 'Open Today' }));
    document.documentElement.style.removeProperty('--as-chat-w');
    expect(shown.close).toHaveBeenCalledTimes(1);
  });

  it('gives the day of a limit that opens on another day', () => {
    probe({ why: 'limit', until: new Date(Date.now() + 3 * 86_400_000).toISOString() });
    expect(held?.field).toMatch(/^Held back by your limit until [A-Z][a-z]+day \d\d:\d\d$/);
  });

  it('leads to the accounts when none is connected', () => {
    probe({ why: 'no_account' });
    expect(held?.field).toBe('No Claude account is connected');
    fireEvent.click(screen.getByRole('button', { name: 'Connect an account' }));
    expect(openAiTab).toHaveBeenCalledWith('accounts');
    expect(shown.close).toHaveBeenCalled();
  });
});
