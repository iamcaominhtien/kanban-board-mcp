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
  ask: vi.fn(),
  openLog: vi.fn(),
  close: vi.fn(),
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
  }),
}));
vi.mock('./AssistContext', () => ({ useAssist: () => ({ close: shown.close, onOpenTicket: shown.openTicket }) }));
vi.mock('../MarkdownRenderer', () => ({
  // lists and keys as the real one writes them, without the lookups behind a key
  MarkdownRenderer: ({ children }: { children: string }) => (
    <ul>
      {children.split('\n').map((line) => (
        <li key={line}>
          <span className="is-ticket-text" tabIndex={0}>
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

  it('writes the line of the log under an answer that read it', () => {
    show(message('- KAN-1', { sources: [log()] }));
    expect(screen.getByText(/^From the log, /)).toBeTruthy();
  });

  it('leads to the log for numbers instead of entries', () => {
    show(message('- 412 entries', { sources: [log({ counted: true })] }));
    expect(screen.queryByText(/^From the log/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Open them in the log' }));
    const state = { filters: { since: '2026-03-09T18:00:00Z' }, entry: null };
    expect(shown.openLog).toHaveBeenCalledWith('p1', 'p1', state);
    expect(shown.close).toHaveBeenCalled();
  });

  it('leads to the entry of the change that can be undone', () => {
    show(message('- raised', { sources: [log()], offer: { undo: 'a1', entryId: 'e1', projectId: 'p1' } }));
    expect(screen.queryByText(/^From the log/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Undo it in the log' }));
    expect(shown.openLog).toHaveBeenCalledWith('p1', 'p1', { filters: {}, entry: 'e1' });
  });
});

describe('"Ask the team" under an answer', () => {
  const offer = { askTeam: 'KAN-1', projectId: 'p1' };

  it('asks on a press, and says it uses the plan', () => {
    show(message('- going', { offer }));
    expect(screen.getByText('Uses your Claude plan')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Ask the team' }));
    expect(shown.ask).toHaveBeenCalledOnce();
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

  it('cannot be pressed by a person who only reads, and says why', () => {
    const refused = 'You can read this project, not change it.';
    show(message('- going', { offer: { ...offer, refused } }));
    expect((screen.getByRole('button', { name: 'Ask the team' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(refused)).toBeTruthy();
  });
});

describe('why the chat cannot be asked', () => {
  let held: Held | null = null;
  const openAiTab = vi.fn();
  function Probe({ blocked }: Readonly<{ blocked?: { why: 'limit' | 'no_account'; until?: string } }>) {
    held = useHeld({ boardAi: { blocked } } as Parameters<typeof useHeld>[0]);
    return held && <HeldNote held={held} onLeave={shown.close} />;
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
    expect(screen.getByRole('status').textContent).toBe(`${field}. The page Today and the log still work.`);
  });

  it('leads to the accounts when none is connected', () => {
    probe({ why: 'no_account' });
    expect(held?.field).toBe('No Claude account is connected');
    fireEvent.click(screen.getByRole('button', { name: 'Connect an account' }));
    expect(openAiTab).toHaveBeenCalledWith('accounts');
    expect(shown.close).toHaveBeenCalled();
  });
});
