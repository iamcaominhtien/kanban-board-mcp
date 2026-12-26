// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DocsPage } from '../../../types/docs';

const http = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() }));
vi.mock('../../../api/client', () => ({ client: http }));
vi.mock('../../../api/projects', () => ({ useProjects: () => ({ data: [] }) }));

import { ToastProvider } from '../../Toast';
import { CreateTicketsDialog } from './CreateTicketsDialog';

afterEach(cleanup);

const DRAFTS = {
  drafts: [
    {
      n: 1,
      text: 'write the guide',
      title: 'Write the guide',
      type: 'task',
      projectId: 'p',
      column: 'backlog',
      suggestedAssignee: null,
      dueDate: null,
    },
  ],
  skipped: [],
  cost: {},
};

function open(replaced: number, onDraftChanged: () => void) {
  http.post.mockReset();
  http.post.mockImplementation((url: string) => {
    if (url.endsWith('/ai/tickets/draft')) return Promise.resolve({ data: { id: 'j' } });
    if (url.endsWith('/ai/tickets/create'))
      return Promise.resolve({ data: { tickets: [{ id: 'K-1' }], undoToken: 'u', replaced, notReplaced: [] } });
    return Promise.resolve({ data: { deleted: 1, draftRestored: replaced > 0, removed: ['K-1'] } });
  });
  http.get.mockImplementation(() =>
    Promise.resolve({ data: { id: 'j', state: 'finished', result: DRAFTS, error: {} } }),
  );
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ToastProvider>
        <CreateTicketsDialog
          projectId="p"
          page={{ id: 'pg', title: 'Page' } as DocsPage}
          onClose={() => {}}
          onDraftChanged={onDraftChanged}
        />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

async function create() {
  const button = await screen.findByTestId('create-tickets-submit');
  await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(button);
}

describe('tickets from a page, in the editor', () => {
  it('says when the server rewrote the draft, and again when Undo puts it back', async () => {
    const changed = vi.fn();
    open(1, changed);
    await create();
    await waitFor(() => expect(changed).toHaveBeenCalledTimes(1));
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(changed).toHaveBeenCalledTimes(2));
    expect(changed).toHaveBeenLastCalledWith(['K-1']);
  });

  it('says nothing when no line was replaced', async () => {
    const changed = vi.fn();
    open(0, changed);
    await create();
    await screen.findByRole('button', { name: 'Undo' });
    expect(changed).not.toHaveBeenCalled();
  });
});
