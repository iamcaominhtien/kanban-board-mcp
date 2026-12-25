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
    // the comment is marked as the AI's words
    expect(post).toHaveBeenCalledWith(expect.objectContaining({ ai: true }));
  });

  it.each([
    [1368, '400px', false],
    [1024, '400px', true],
    [600, '0px', false],
  ])('at %i px leaves the panel %s of the page, rail put away: %s', (window_, left, narrow) => {
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(400);
    window.innerWidth = window_;
    const view = render(
      <QueryClientProvider client={new QueryClient()}>
        <IdeaChat idea={idea} onClose={vi.fn()} />
      </QueryClientProvider>,
    );
    const root = document.documentElement;
    expect(root.style.getPropertyValue('--as-dock-w')).toBe(left);
    expect(root.hasAttribute('data-ask-ai-narrow')).toBe(narrow);
    view.unmount();
    expect(root.hasAttribute('data-ask-ai-narrow')).toBe(false);
    vi.restoreAllMocks();
  });
});
