// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ChatDetail, ChatMessage } from '../../types/assist';
import { AnswerBlock } from './AnswerBlock';

const retry = vi.hoisted(() => vi.fn(() => Promise.resolve()));
const invalidateQueries = vi.hoisted(() => vi.fn(() => Promise.resolve()));
vi.mock('../../api/assist', () => ({ assistApi: { retry }, assistKeys: { chat: (id: string) => ['chat', id] } }));
vi.mock('@tanstack/react-query', () => ({ useQueryClient: () => ({ invalidateQueries }) }));
vi.mock('./AssistContext', () => ({ useAssist: () => null }));
vi.mock('../MarkdownRenderer', () => ({ MarkdownRenderer: ({ children }: { children: string }) => <p>{children}</p> }));

const answer = (over: Partial<ChatMessage>) =>
  ({
    id: 'm2',
    role: 'ai',
    text: '',
    steps: [],
    context: {},
    error: { message: 'exit 1' },
    createdAt: new Date().toISOString(),
    ...over,
  }) as ChatMessage;
const chat = (scope: string) => ({ id: 'c1', projectId: 'p1', scope, messages: [] }) as unknown as ChatDetail;

afterEach(cleanup);

describe('the states of an answer in Board AI’s chat about the board', () => {
  it('thinking: it reads what happened on the board', () => {
    render(<AnswerBlock msg={answer({ state: 'thinking' })} chat={chat('project')} />);
    expect(screen.getByText('Reading what happened on the board')).toBeTruthy();
  });

  it('failed: the line of the design, with why on it, and can be tried again', () => {
    render(<AnswerBlock msg={answer({ state: 'error' })} chat={chat('all')} />);
    const note = screen.getByTestId('answer-error');
    expect(note.textContent).toBe('Couldn’t answer. Your question is still here.Try again');
    expect(note.title).toBe('exit 1');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalledWith('m2', false);
  });

  // the chat is polled only while an answer is being written: without this the failed line stays, with no wait line
  it('reads the chat again once a new try was asked for, so that the wait shows', async () => {
    invalidateQueries.mockClear();
    render(<AnswerBlock msg={answer({ state: 'error' })} chat={chat('project')} />);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await vi.waitFor(() => expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ['chat', 'c1'] }));
  });

  it('failed: what the person can do is written out under the line', () => {
    const message = 'Claude Code is signed out. Sign it in, then try again: Not logged in';
    render(<AnswerBlock msg={answer({ state: 'error', error: { message } })} chat={chat('project')} />);
    expect(screen.getByText('Claude Code is signed out. Sign it in, then try again.')).toBeTruthy();
  });

  it('draws as the design does only in the chat about the board', () => {
    const msg = answer({ state: 'thinking' });
    const { unmount } = render(<AnswerBlock msg={msg} chat={chat('project')} />);
    expect(screen.getByTestId('answer-thinking').className).toContain('as-drawn');
    unmount();
    render(<AnswerBlock msg={msg} chat={chat('doc')} />);
    expect(screen.getByTestId('answer-thinking').className).not.toContain('as-drawn');
    expect(screen.getByText('Thinking…')).toBeTruthy();
  });

  it('lets the wait fade over what comes, and passes its focus on', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    const page = chat('project');
    const { rerender } = render(<AnswerBlock msg={answer({ state: 'thinking' })} chat={page} />);
    screen.getByRole('button', { name: 'Stop' }).focus();
    rerender(<AnswerBlock msg={answer({ state: 'error' })} chat={page} />);
    expect(screen.getByTestId('answer-thinking').closest('.as-away')).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Try again' }));
    vi.unstubAllGlobals();
  });

  it('keeps the words of the chat of a page', () => {
    render(<AnswerBlock msg={answer({ state: 'error' })} chat={chat('doc')} />);
    expect(screen.getByTestId('answer-error').textContent).toContain('Couldn’t get an answer');
    expect(screen.getByRole('button', { name: 'Copy error details' })).toBeTruthy();
  });

  it('puts the focus on Try again when the answer it waited for fails, and not on an old failure', () => {
    const page = chat('project');
    const { rerender } = render(<AnswerBlock msg={answer({ state: 'thinking' })} chat={page} />);
    (document.activeElement as HTMLElement | null)?.blur();
    rerender(<AnswerBlock msg={answer({ state: 'error' })} chat={page} />);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Try again' }));
    cleanup();
    render(<AnswerBlock msg={answer({ state: 'error' })} chat={page} />);
    expect(document.activeElement).toBe(document.body);
  });

  it('leaves the focus where the person is writing something else', () => {
    const page = chat('project');
    const other = document.body.appendChild(document.createElement('textarea'));
    const { rerender } = render(<AnswerBlock msg={answer({ state: 'thinking' })} chat={page} />);
    other.focus();
    rerender(<AnswerBlock msg={answer({ state: 'error' })} chat={page} />);
    expect(document.activeElement).toBe(other);
    other.remove();
  });

  it('does not show the marked line of the button while the answer is written', () => {
    const msg = answer({ state: 'streaming', text: 'KAN-1 goes well.\n[[offer: ask_te' });
    render(<AnswerBlock msg={msg} chat={chat('project')} />);
    expect(screen.getByTestId('answer-streaming').textContent).not.toContain('offer');
    expect(screen.getByText('KAN-1 goes well.')).toBeTruthy();
  });
});
