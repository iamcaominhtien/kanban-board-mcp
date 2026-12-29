// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Ticket } from '../../../types';
import type { Worktree } from '../../../types/aiCode';

const http = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() }));
vi.mock('../../../api/client', () => ({ client: http }));

import { TicketHandover } from './TicketHandover';
import { AiBoardContext } from '../aiUi';

const wt = (over: Partial<Worktree & { route: string }> = {}, uncommitted: string[] = []): Worktree =>
  ({
    ticketId: 'KAN-1',
    projectId: 'p',
    repo: '/r',
    path: '/r.worktrees/KAN-1',
    branch: 'ai/KAN-1-x',
    base: 'main',
    port: 5181,
    state: 'active',
    handover: null,
    prUrl: null,
    prNumber: null,
    conflictFiles: [],
    preparedAt: null,
    prepareS: null,
    createdAt: '',
    lastUsedAt: null,
    mergedAt: null,
    live: { uncommitted, sizeMb: 420, exists: true, ahead: 1 },
    ...over,
  }) as Worktree;

function setup(worktree: Worktree | null, projectRoute = 'auto', release: unknown = null) {
  http.get.mockImplementation((url: string) => {
    if (url.endsWith('/release')) return Promise.resolve({ data: release });
    if (url.endsWith('/ai/worktree')) return Promise.resolve({ data: worktree });
    if (url.endsWith('/ai/settings'))
      return Promise.resolve({ data: { ops: { worktrees: { handover: projectRoute } } } });
    if (url.endsWith('/ai/board')) return Promise.resolve({ data: { tickets: {} } });
    return Promise.reject(new Error(`unexpected GET ${url}`));
  });
}
const ticket = { id: 'KAN-1', projectId: 'p', assignee: 'dev1' } as unknown as Ticket;
const renderIt = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AiBoardContext.Provider
        value={{
          projectId: 'p',
          members: new Map([['dev1', { id: 'dev1', kind: 'ai', name: 'Dev An' }]]) as never,
          runsByTicket: new Map(),
          settings: null,
        }}
      >
        <TicketHandover ticket={ticket} />
      </AiBoardContext.Provider>
    </QueryClientProvider>,
  );

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe('TicketHandover', () => {
  it('has nothing to merge and no route to choose while the ticket joins a release', async () => {
    const release = { key: 'KAN-200', version: '5.12', state: 'running', ticketState: 'at_work' };
    setup(wt({ route: 'local' } as never), 'local', release);
    renderIt();
    expect(await screen.findByTestId('handover-worktree')).toBeTruthy();
    await waitFor(() => expect(screen.queryByTestId('ready-to-hand-over')).toBeNull());
    expect(screen.queryByTestId('merge-btn')).toBeNull();
    cleanup();
    setup(wt({ route: 'local' } as never), 'local', { ...release, ticketState: 'moved_out' });
    renderIt();
    expect(await screen.findByTestId('merge-btn')).toBeTruthy();
  });

  it('says that an older pull request rests while the ticket is in a release', async () => {
    const release = { key: 'KAN-200', version: '5.12', state: 'running', ticketState: 'waiting' };
    setup(wt({ route: 'pr', prUrl: 'https://x/pr/7', prNumber: 7 } as never), 'pr', release);
    renderIt();
    expect((await screen.findByTestId('handover-pr-rests')).textContent).toContain('the board does nothing with it');
  });

  it('says why the board hands a branch with the code of a release over to nobody', async () => {
    const why = 'The branch of KAN-1 also holds code of release 5.12 that is not in main.';
    setup(wt({ route: 'pr', heldBack: why } as never));
    renderIt();
    expect((await screen.findByTestId('handover-held-back')).textContent).toContain(why);
    expect(screen.queryByTestId('ready-to-hand-over')).toBeNull();
  });

  it('renders nothing without a worktree or after it is removed', async () => {
    setup(null);
    const { container, unmount } = renderIt();
    await waitFor(() => expect(http.get).toHaveBeenCalled());
    expect(container.textContent).toBe('');
    unmount();
    setup(wt({ state: 'removed' }));
    const second = renderIt();
    await waitFor(() => expect(http.get).toHaveBeenCalled());
    expect(second.container.textContent).toBe('');
  });

  it('hands over by the route the server names, and offers Merge here instead', async () => {
    setup(wt({ route: 'pr', prUrl: 'https://x/pr/7', prNumber: 7 } as never, ['a.ts', 'b.ts']));
    http.patch.mockResolvedValue({ data: wt() });
    renderIt();
    expect(await screen.findByTestId('ready-to-hand-over')).toBeTruthy();
    expect(screen.getByTestId('handover-route').textContent).toContain('hands over by opening a pull request');
    expect(screen.getByTestId('handover-route').textContent).toContain('guessed it from the repository');
    expect(screen.getByText(/2 files changed, not committed/)).toBeTruthy();
    expect(screen.getByTestId('handover-pr').textContent).toBe('Pull request #7');
    expect(screen.queryByTestId('merge-btn')).toBeNull();
    expect(screen.queryByTestId('route-pr')).toBeNull();
    fireEvent.click(screen.getByTestId('merge-here'));
    await waitFor(() => expect(http.patch).toHaveBeenCalledWith('/tickets/KAN-1/ai/handover', { route: 'local' }));
  });

  it('uses the project route when the server names none, and says it is the project choice', async () => {
    setup(wt(), 'branch');
    renderIt();
    expect(await screen.findByText('leaving the branch')).toBeTruthy();
    expect(screen.getByTestId('handover-route').textContent).toContain('The project chose it');
    expect(screen.getByTestId('merge-here')).toBeTruthy();
    expect(screen.getByTestId('route-pr')).toBeTruthy();
  });

  it('a route of its own can go back to the project one', async () => {
    setup(wt({ route: 'branch', handover: 'branch' } as never), 'pr');
    http.patch.mockResolvedValue({ data: wt() });
    renderIt();
    expect((await screen.findByTestId('handover-route')).textContent).toContain(
      'That is its own choice; the project’s is opening a pull request',
    );
    fireEvent.click(screen.getByTestId('route-auto'));
    await waitFor(() => expect(http.patch).toHaveBeenCalledWith('/tickets/KAN-1/ai/handover', { route: 'auto' }));
  });

  it('merges on this machine, and reports success and a PR link', async () => {
    setup(wt({ route: 'local' } as never));
    http.post.mockResolvedValue({ data: { merged: true, prUrl: 'https://x/pr/9' } });
    renderIt();
    const btn = await screen.findByTestId('merge-btn');
    expect(screen.getByText(/Merging also removes the worktree/)).toBeTruthy();
    fireEvent.click(btn);
    expect((await screen.findByTestId('merge-done')).textContent).toContain('Merged.');
    expect(http.post).toHaveBeenCalledWith('/tickets/KAN-1/ai/merge');
    expect(screen.getByText('Pull request').getAttribute('href')).toBe('https://x/pr/9');
  });

  it('disables Merge while something is uncommitted', async () => {
    setup(wt({ route: 'local' } as never, ['a.ts']));
    renderIt();
    const btn = (await screen.findByTestId('merge-btn')) as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    expect(btn.title).toBe('Commit or keep the changes in the worktree first');
  });

  it('shows why a merge was refused', async () => {
    setup(wt({ route: 'local' } as never));
    http.post.mockResolvedValue({ data: { merged: false, refused: 'The main checkout is dirty' } });
    renderIt();
    fireEvent.click(await screen.findByTestId('merge-btn'));
    expect((await screen.findByTestId('merge-refused')).textContent).toBe('The main checkout is dirty');
  });

  it('shows the error when the merge call fails', async () => {
    setup(wt({ route: 'local' } as never));
    http.post.mockRejectedValue({ response: { data: { detail: 'git exploded' } } });
    renderIt();
    fireEvent.click(await screen.findByTestId('merge-btn'));
    expect(await screen.findByText('git exploded')).toBeTruthy();
  });

  it('says a merged worktree is gone', async () => {
    setup(wt({ state: 'merged' }));
    renderIt();
    expect(await screen.findByText(/Merged\. The worktree is removed and its port is given back\./)).toBeTruthy();
    expect(screen.queryByTestId('ready-to-hand-over')).toBeNull();
  });

  it('names the files of a conflict with the base branch', async () => {
    setup(wt({ state: 'conflict', route: 'local', conflictFiles: ['api/tickets.py', 'ui/tickets.ts'] } as never));
    renderIt();
    const box = await screen.findByTestId('handover-conflict');
    expect(box.textContent).toContain('Cannot be merged: main has moved');
    expect(box.textContent).toContain('2 files differ from main: api/tickets.py, ui/tickets.ts.');
    expect(screen.getByTestId('worktree-state').textContent).toBe('Conflict with main');
  });

  it('says what keeps the worktree and lets a person move the outputs, commit the code or discard', async () => {
    const w = wt({}, ['src/a.ts', 'qa/evidence/TC-1.png']);
    w.live = { ...w.live!, outputs: ['qa/evidence/TC-1.png'] };
    setup(w);
    http.post.mockImplementation((url: string) => {
      if (url.endsWith('/outputs'))
        return Promise.resolve({ data: { moved: ['qa/evidence/TC-1.png'], to: '/ws/KAN-1/from-worktree/x' } });
      if (url.endsWith('/commit')) return Promise.resolve({ data: { committed: true, left: [] } });
      return Promise.resolve({ data: wt({ state: 'removed' }) });
    });
    renderIt();
    const box = await screen.findByTestId('worktree-not-committed');
    expect(box.textContent).toContain('2 files not committed');
    expect(box.textContent).toContain('qa/evidence/TC-1.png · output');
    fireEvent.click(screen.getByTestId('move-outputs'));
    await waitFor(() => expect(http.post).toHaveBeenCalledWith('/tickets/KAN-1/ai/worktree/outputs'));
    expect((await screen.findByTestId('tidy-note')).textContent).toContain('/ws/KAN-1/from-worktree/x');
    fireEvent.click(screen.getByTestId('commit-leftovers'));
    await waitFor(() => expect(http.post).toHaveBeenCalledWith('/tickets/KAN-1/ai/worktree/commit'));
    // discarding asks first
    fireEvent.click(screen.getByTestId('discard-worktree'));
    expect(http.post).not.toHaveBeenCalledWith('/tickets/KAN-1/ai/worktree/remove', { force: true });
    expect(screen.getByTestId('discard-worktree').textContent).toBe('Discard 2 files and remove');
    fireEvent.click(screen.getByTestId('discard-worktree'));
    await waitFor(() => expect(http.post).toHaveBeenCalledWith('/tickets/KAN-1/ai/worktree/remove', { force: true }));
  });
});
