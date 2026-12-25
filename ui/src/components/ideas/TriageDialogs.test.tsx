// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() }));
vi.mock('../../api/client', async (original) => ({
  ...(await original<typeof import('../../api/client')>()),
  client: http,
}));

import type { Idea } from '../../types/idea';
import { ArchiveDialog, IdeaProjectDialog, MergeDialog } from './TriageDialogs';

vi.mock('./ideaRights', () => ({ useProjectRights: () => ({ write: false, own: false }) }));

afterEach(cleanup);

const dialog = (node: ReactNode) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      {node}
    </QueryClientProvider>,
  );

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

describe('before an idea is moved or merged (gh-428)', () => {
  it('says that a project the person can only view cannot be left again', async () => {
    http.get.mockResolvedValue({ data: [{ id: 'p2', name: 'Other', prefix: 'OTH', color: '#000' }] });
    dialog(<IdeaProjectDialog idea={{ id: 'IDEA-1', projectId: 'p1' }} to="p2" onClose={() => {}} />);
    expect((await screen.findByRole('alert')).textContent).toContain('You can only view that project');
    // the move then says that the person was told: the server refuses it otherwise
    http.put.mockResolvedValue({ data: {} });
    fireEvent.click(screen.getByRole('button', { name: 'Move idea' }));
    await waitFor(() => expect(http.put).toHaveBeenCalled());
    expect(http.put.mock.calls[0][1]).toEqual({ projectId: 'p2', acceptViewOnly: true });
  });

  it('does not choose the advised idea when the person may not edit it', async () => {
    http.get.mockImplementation(async (url: string) => ({
      data: url.endsWith('/IDEA-2') ? { id: 'IDEA-2', title: 'Closed to me', stage: 'exploring', canEdit: false } : [],
    }));
    const idea = { id: 'IDEA-1', title: 'Dark mode', stage: 'inbox', projectId: 'p1' } as unknown as Idea;
    const advised = { id: 'IDEA-2', title: 'Closed to me', stage: 'exploring' as const };
    dialog(<MergeDialog idea={idea} suggested={advised} onClose={() => {}} onDone={() => {}} />);
    await waitFor(() => expect(screen.queryByRole('radio', { name: /Closed to me/ })).toBeNull());
    expect(screen.queryByRole('radio', { checked: true })).toBeNull();
  });
});
