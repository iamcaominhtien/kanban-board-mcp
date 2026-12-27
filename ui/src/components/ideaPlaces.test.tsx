// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const http = vi.hoisted(() => ({ get: vi.fn(async () => ({ data: [] })), post: vi.fn() }));
vi.mock('./ai/questions/TicketQuestions', () => ({
  useTicketCards: () => ({ query: { dataUpdatedAt: 0 }, rows: [] }),
}));
vi.mock('../api/client', async (original) => ({
  ...(await original<typeof import('../api/client')>()),
  client: http,
}));

import type { Comment } from '../types/ticket';
import { CommentsSection } from './CommentsSection';
import { MarkdownEditor } from './MarkdownEditor';
import { ToastProvider } from './Toast';

const wrap = (node: ReactNode) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ToastProvider>{node}</ToastProvider>
    </QueryClientProvider>,
  );

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal('CSS', { escape: (s: string) => s });
});
afterEach(() => {
  cleanup();
  window.getSelection()?.removeAllRanges();
  vi.unstubAllGlobals();
});

describe('a description you read (gh-400)', () => {
  it('keeps the highlight at the end of a drag, and still opens for editing on a click', () => {
    wrap(<MarkdownEditor value="Guests cannot see why." onChange={vi.fn()} editAriaLabel="Edit it" />);
    const view = screen.getByRole('button', { name: 'Edit it' });
    window.getSelection()!.selectAllChildren(screen.getByText('Guests cannot see why.'));
    fireEvent.click(view);
    expect(screen.queryByRole('button', { name: 'Edit it' })).toBe(view);
    window.getSelection()!.removeAllRanges();
    fireEvent.click(view);
    expect(screen.queryByRole('button', { name: 'Edit it' })).toBeNull();
  });
});

describe('comments of a ticket (gh-400)', () => {
  const comments: Comment[] = Array.from({ length: 10 }, (_, i) => ({
    id: `c${i}`,
    text: `Comment number ${i}`,
    author: 'user',
    at: `2026-12-0${(i % 9) + 1}T00:00:00Z`,
  }));
  const section = (focus: string | null) => (
    <CommentsSection
      ticketId="KAN-1"
      projectId="p1"
      comments={comments}
      focusCommentId={focus}
      onAdd={vi.fn()}
      onEdit={vi.fn()}
      onDelete={vi.fn()}
      onRestore={vi.fn()}
    />
  );
  const shown = () => comments.filter((c) => screen.queryByText(c.text)).map((c) => c.id);

  it('unfolds the older comments when a link names one of them', () => {
    wrap(section(null));
    const folded = comments.map((c) => c.id).filter((id) => !shown().includes(id));
    expect(folded.length).toBeGreaterThan(0);
    cleanup();
    wrap(section(folded[0]));
    expect(shown()).toContain(folded[0]);
  });

  it('says of each comment where it is, so an idea leads back to that one', () => {
    wrap(section(null));
    const place = screen.getByText('Comment number 9').closest<HTMLElement>('[data-idea-source]')!.dataset.ideaSource!;
    expect(JSON.parse(place)).toMatchObject({ source: 'comment', id: 'KAN-1', projectId: 'p1', anchor: 'comment-c9' });
  });
});
