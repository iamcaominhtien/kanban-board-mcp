// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ChatMessage } from '../../types/assist';
import type { Idea } from '../../types/idea';

const post = vi.hoisted(() => vi.fn().mockResolvedValue({}));
vi.mock('../../api/ideas', () => ({
  useAddComment: () => ({ mutateAsync: post }),
  useAddLogEntry: () => ({ mutateAsync: vi.fn() }),
  useSaveToWorkspace: () => ({ mutateAsync: vi.fn() }),
}));
vi.mock('../assist/ScopedChat', () => ({
  ScopedChat: ({ answerActions }: { answerActions: (m: ChatMessage, a?: string) => ReactNode }) => (
    <div>{answerActions({ id: 'm1', text: 'Try a waiting list' } as ChatMessage)}</div>
  ),
}));
vi.mock('../ai/aiUi', () => ({ useAiBoardState: () => ({}) }));

import { IdeaChat } from './IdeaChat';

afterEach(cleanup);

const idea = { id: 'IDEA-1', canEdit: true, stage: 'exploring', projectId: 'p1' } as Idea;

describe('Ask AI about an idea', () => {
  it('still says an answer is posted after the chat is closed and opened again', async () => {
    const client = new QueryClient();
    const open = () =>
      render(
        <QueryClientProvider client={client}>
          <IdeaChat idea={idea} onClose={vi.fn()} />
        </QueryClientProvider>,
      );
    const first = open();
    fireEvent.click(screen.getByRole('button', { name: /Post to comments/ }));
    await screen.findByText(/Posted to comments/);
    first.unmount();
    open();
    screen.getByText(/Posted to comments/);
    expect(post).toHaveBeenCalledTimes(1);
  });
});
