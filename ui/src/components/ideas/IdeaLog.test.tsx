// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ideaKeys } from '../../api/ideas';
import type { Idea, IdeaLogEntry } from '../../types/idea';
import { ToastProvider } from '../Toast';
import { evidenceTitle } from './evidence';
import { IdeaLog } from './IdeaLog';
import { attachmentLink, plainText } from './logText';
import { forgetDrafts, readDraft, useDraft } from './useDraft';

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
    // a file used elsewhere is kept, and the screen says so before the delete (N86)
    expect(dialog.textContent).toContain('removed too, except a file something else on the board still uses.');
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

  it('says which file of a deleted entry the board kept', async () => {
    const head = vi.fn(async (url: string) => ({ ok: url.includes('shared-') }));
    vi.stubGlobal('fetch', head);
    show([
      entry({
        attachments: [
          { name: 'own.png', url: '/uploads/own-0123456789ab.png' },
          { name: 'plan.pdf', url: '/uploads/shared-0123456789cd.pdf' },
        ],
      }),
    ]);
    await openMenu();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }));
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText(/Kept: plan\.pdf\./)).toBeTruthy();
    expect(screen.queryByText(/own\.png\./)).toBeNull();
    vi.unstubAllGlobals();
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

  const pick = (kind: string) =>
    fireEvent.click(
      within(within(screen.getByTestId('log-entry')).getByRole('group', { name: 'Kind of entry' })).getByText(kind),
    );

  it('does not blame somebody else when Save is pressed again before the list has reloaded', async () => {
    state.me = 'Mia';
    let saved: (v: { data: object }) => void = () => {};
    state.patch.mockImplementationOnce(() => new Promise((resolve) => (saved = resolve)));
    show([entry()]);
    await openMenu();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Edit' }));
    pick('Decision');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(state.patch).toHaveBeenCalledTimes(1));
    // one more change while that is on its way, and the list does not come back
    pick('Note');
    state.log = null;
    await act(async () => saved({ data: entry({ kind: 'decision' }) }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(state.patch).toHaveBeenCalledTimes(2));
    expect(screen.queryByText(/Somebody else changed this entry/)).toBeNull();
    expect(state.patch.mock.calls[1][1]).toEqual({ kind: 'note' });
  });

  it('leaves no edit open behind an entry that was deleted while being edited', async () => {
    state.me = 'Mia';
    const other = entry({ id: 'e2', body: 'Second', attachments: [] });
    let deleted: (v: object) => void = () => {};
    state.del.mockImplementationOnce(() => new Promise((resolve) => (deleted = resolve)));
    const client = show([entry(), other]);
    const menus = () => screen.findAllByRole('button', { name: /Actions for the entry by/ });
    fireEvent.click((await menus())[0]);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Edit' }));
    fireEvent.click(
      within(within(screen.getAllByTestId('log-entry')[0]).getByRole('group', { name: 'Kind of entry' })).getByText(
        'Decision',
      ),
    );
    expect(readDraft('log-edit:IDEA-1:e1')).toContain('decision');
    fireEvent.click((await menus())[0]);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }));
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(state.del).toHaveBeenCalled());
    // the server's event reloads the list before the answer to the delete arrives
    state.log = [other];
    await act(async () => {
      client.setQueryData(ideaKeys.log('IDEA-1'), [other]);
    });
    await waitFor(() => expect(screen.getAllByTestId('log-entry')).toHaveLength(1));
    await act(async () => deleted({}));
    expect(readDraft('log-edit:IDEA-1:e1')).toBe('');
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

  it('hands over a workspace file as the file, not as the preview data', () => {
    const url = 'http://localhost:3000/tickets/IDEA-1/workspace/file?path=research%2Fa.md';
    expect(attachmentLink({ name: 'a.md', url }).href).toBe(`${url}&download=true`);
    const picture = url.replace('a.md', 'a.png');
    expect(attachmentLink({ name: 'a.png', url: picture }).href).toBe(picture);
  });

  it('shows the words of a log entry used as evidence, not its markdown', () => {
    const title = '**4 of 5** lose drafts\n\n![Untitled sketch](sketch:sk_1)';
    expect(evidenceTitle({ kind: 'note', ref: 'log:e1', title })).toBe('4 of 5 lose drafts');
  });

  // an empty log has its box behind "Log entry", as the board draws it
  const openBox = async () => fireEvent.click((await screen.findAllByRole('button', { name: 'Log entry' }))[0]);

  it('shows an empty log without the box, which "Log entry" opens with the focus', async () => {
    show([]);
    expect(await screen.findByText('Nothing logged yet')).toBeTruthy();
    expect(screen.queryByRole('textbox', { name: 'Log entry' })).toBeNull();
    await openBox();
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Log entry' }));
  });

  it('asks before a reload only while there are words the server does not have', async () => {
    show([]);
    await openBox();
    const box = await screen.findByRole('textbox', { name: 'Log entry' });
    const leaving = () => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(leaving()).toBe(false);
    box.textContent = 'not saved yet';
    fireEvent.input(box);
    expect(leaving()).toBe(true);
    // the desktop window holds too: its shell asks Leave or Stay (desktop/main.js)
    window.electronAPI = { openPath: vi.fn() } as unknown as typeof window.electronAPI;
    expect(leaving()).toBe(true);
    window.electronAPI = undefined;
    forgetDrafts();
    expect(leaving()).toBe(false);
  });

  it('holds a reload back for a comment or an assumption being written', () => {
    const { result } = renderHook(() => useDraft('comment:IDEA-1'));
    act(() => result.current[1]('half a comment'));
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    forgetDrafts();
  });

  it('does not hold a reload back for a kind picked and nothing written', async () => {
    show([]);
    await openBox();
    fireEvent.click(await screen.findByRole('button', { name: 'Finding' }));
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });

  it('reads an entry as plain text', () => {
    expect(plainText('**3 of 4** lose [drafts](https://x.y)')).toBe('3 of 4 lose drafts');
  });
});
