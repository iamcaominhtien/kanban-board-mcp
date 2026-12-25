// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() }));
vi.mock('../../api/client', async (original) => ({
  ...(await original<typeof import('../../api/client')>()),
  client: http,
}));

import type { Idea } from '../../types/idea';
import { ArchiveDialog } from './TriageDialogs';

afterEach(cleanup);

describe('a decision on an idea somebody else moved', () => {
  it('is refused with the idea named, and cannot be pressed again', async () => {
    const detail = { code: 'moved_since', message: 'It has been moved to Exploring in the meantime' };
    http.get.mockResolvedValue({ data: [] });
    http.post.mockRejectedValue({ response: { status: 409, data: { detail } } });
    const idea = { id: 'IDEA-1', title: 'Dark mode', stage: 'inbox', projectId: 'p1' } as unknown as Idea;
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}>
        <ArchiveDialog idea={idea} onClose={() => {}} onDone={() => {}} />
      </QueryClientProvider>,
    );
    const archive = screen.getByRole<HTMLButtonElement>('button', { name: 'Archive' });
    fireEvent.click(archive);
    expect((await screen.findByRole('alert')).textContent).toBe(
      '“Dark mode” has been moved to Exploring in the meantime. Nothing was changed.',
    );
    expect(archive.disabled).toBe(true);
  });
});
