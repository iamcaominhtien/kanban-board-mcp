// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ChatDetail, ChatMessage } from '../../types/assist';
import { AnswerBlock } from './AnswerBlock';

const retry = vi.hoisted(() => vi.fn(() => Promise.resolve()));
vi.mock('../../api/assist', () => ({ assistApi: { retry }, assistKeys: {} }));
vi.mock('@tanstack/react-query', () => ({ useQueryClient: () => ({ invalidateQueries: vi.fn() }) }));
vi.mock('./AssistContext', () => ({ useAssist: () => null }));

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

  it('failed: the question is still there, and can be tried again', () => {
    render(<AnswerBlock msg={answer({ state: 'error' })} chat={chat('all')} />);
    expect(screen.getByTestId('answer-error').textContent).toBe(
      'Couldn’t answer. Your question is still here.Try again',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalledWith('m2', false);
  });

  it('keeps the words of the chat of a page', () => {
    render(<AnswerBlock msg={answer({ state: 'error' })} chat={chat('doc')} />);
    expect(screen.getByTestId('answer-error').textContent).toContain('Couldn’t get an answer');
    expect(screen.getByRole('button', { name: 'Copy error details' })).toBeTruthy();
  });
});
