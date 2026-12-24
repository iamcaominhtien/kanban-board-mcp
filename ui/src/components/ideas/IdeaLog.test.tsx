// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ideaKeys } from '../../api/ideas';
import type { Idea, IdeaLogEntry } from '../../types/idea';
import { ToastProvider } from '../Toast';
import { IdeaLog } from './IdeaLog';
import { attachmentLink, plainText } from './logText';

const state = vi.hoisted(() => ({
  me: 'user',
  log: [] as unknown[] | null,
  del: vi.fn(async () => ({})),
  patch: vi.fn(async (_url: string, _body: unknown) => ({ data: {} })),
}));

vi.mock('../notifications/notificationUi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../notifications/notificationUi')>()),
  currentActor: () => state.me,
}));
vi.mock('../../api/members', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../api/members')>()),
  useMembers: () => ({ data: [{ name: 'Mia', role: 'member', kind: 'human' }] }),
}));
vi.mock('../../api/client', () => ({
  client: {
    // null stands for a log that has not arrived
    // only the log answers; the rest (AI status, members) never arrives
    get: (url: string) =>
      url.endsWith('/log') && state.log !== null ? Promise.resolve({ data: state.log }) : new Promise(() => {}),
    delete: state.del,
    patch: state.patch,
    post: vi.fn(),
  },
  apiSecretOf: () => null,
}));

afterEach(() => {
  cleanup();
  state.me = 'user';
  state.del.mockClear();
  state.patch.mockClear();
  localStorage.clear();
});

const IDEA = {
  id: 'IDEA-1',
  projectId: 'p1',
  owner: 'Olga',
  stage: 'exploring',
  logCount: 1,
  assumptions: [],
  canEdit: true,
} as unknown as Idea;

const entry = (over: Partial<IdeaLogEntry> = {}): IdeaLogEntry => ({
  id: 'e1',
  ideaId: 'IDEA-1',
  kind: 'finding',
  body: 'People lose drafts',
  author: 'Mia',
  ai: false,
  pinned: false,
  assumptionId: null,
  attachments: [{ name: 'proof.png', url: '/uploads/proof-0123456789ab.png' }],
  ticketId: null,
  createdAt: new Date().toISOString(),
  ...over,
});

function show(log: IdeaLogEntry[] | null) {
  state.log = log;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <IdeaLog idea={IDEA} fallbackProjectId="p1" readOnly={false} closed={false} />
      </ToastProvider>
    </QueryClientProvider>,
  );
  return client;
}

const openMenu = async () => fireEvent.click(await screen.findByRole('button', { name: /Actions for the entry by/ }));

describe('research log', () => {
  it('shows that it is loading, not that nothing was logged', () => {
    show(null);
    expect(screen.getByRole('status', { name: /loading/i })).toBeTruthy();
    expect(screen.queryByText('Nothing logged yet')).toBeNull();
  });

  it('asks before deleting, names the files, and Keep sends nothing', async () => {
    show([entry()]);
    await openMenu();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }));
    const dialog = screen.getByRole('alertdialog');
    expect(dialog.textContent).toContain('Its attachments are removed too. It stays in Activity as “entry deleted”.');
    expect(within(dialog).getByText('proof.png')).toBeTruthy();
    expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: 'Keep' }));
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(state.del).not.toHaveBeenCalled();

    await openMenu();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }));
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(state.del).toHaveBeenCalledWith('/api/idea-tickets/IDEA-1/log/e1'));
  });

  it('offers Edit and Delete only to the author, the idea owner or a project admin', async () => {
    state.me = 'Zed';
    show([entry()]);
    await openMenu();
    expect(screen.getByRole('menuitem', { name: 'Pin' })).toBeTruthy();
    expect(screen.queryByRole('menuitem', { name: 'Edit' })).toBeNull();
    expect(screen.queryByRole('menuitem', { name: 'Delete' })).toBeNull();
  });

  it('never sends the old text over one somebody else wrote while the entry was being edited', async () => {
    state.me = 'Mia';
    const client = show([entry()]);
    await openMenu();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Edit' }));
    fireEvent.click(
      within(within(screen.getByTestId('log-entry')).getByRole('group', { name: 'Kind of entry' })).getByText(
        'Decision',
      ),
    );
    // the owner rewrites the text meanwhile and the list is fetched again
    await act(async () => {
      client.setQueryData(ideaKeys.log('IDEA-1'), [entry({ body: 'Rewritten by the owner' })]);
    });
    const article = screen.getByTestId('log-entry');
    fireEvent.click(within(article).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(state.patch).toHaveBeenCalled());
    expect(state.patch.mock.calls[0][1]).toEqual({ kind: 'decision' });
  });

  it('sends only what an edit changed: a file taken off, never the untouched text', async () => {
    state.me = 'Mia';
    show([entry()]);
    await openMenu();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Edit' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove proof.png' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(state.patch).toHaveBeenCalled());
    expect(state.patch.mock.calls[0][1]).toEqual({ attachments: [] });
  });
});

describe('what an entry links to', () => {
  it('never makes a link of an address that could run something', () => {
    for (const url of ['javascript:alert(1)', 'JaVaScRiPt:x', 'data:text/html,<script>1</script>', ' javascript:x'])
      expect(attachmentLink({ name: 'a', url }).href).toBeUndefined();
    expect(attachmentLink({ name: 'a', url: '/uploads/a.png' }).href).toContain('/uploads/a.png');
    expect(attachmentLink({ name: 'a', url: 'https://example.com' }).href).toBe('https://example.com');
  });

  it('reads an entry as plain text', () => {
    expect(plainText('**3 of 4** lose [drafts](https://x.y)')).toBe('3 of 4 lose drafts');
  });
});
