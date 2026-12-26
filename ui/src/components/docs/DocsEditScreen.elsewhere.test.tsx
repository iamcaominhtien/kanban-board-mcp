// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DocsPage } from '../../types/docs';

vi.mock('../../api/tickets', () => ({
  uploadAnyFile: vi.fn(),
  uploadDescriptionImage: vi.fn(),
  useTickets: () => ({ data: [] }),
}));

import { client } from '../../api/client';
import { ToastProvider } from '../Toast';
import { DocsEditScreen } from './DocsEditScreen';

// jsdom has no layout; ProseMirror measures the selection to scroll it into view
const noRects = () =>
  ({ length: 0, item: () => null, [Symbol.iterator]: [][Symbol.iterator] }) as unknown as DOMRectList;
const rect = () => ({ x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, toJSON: () => ({}) });
Range.prototype.getClientRects = noRects;
Range.prototype.getBoundingClientRect = rect;
document.elementFromPoint = () => null;

beforeEach(() => {
  localStorage.clear();
  const pending = () => new Promise<never>(() => undefined);
  vi.spyOn(client, 'get').mockImplementation(pending);
  vi.spyOn(client, 'post').mockImplementation(pending);
  vi.spyOn(client, 'put').mockImplementation(pending);
  class IO {
    observe() {}
    disconnect() {}
    unobserve() {}
  }
  vi.stubGlobal('IntersectionObserver', IO);
  vi.stubGlobal('ResizeObserver', IO);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const doc = (text: string) => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});

const draft = (title: string, updatedAt: string) => ({
  title,
  markdown: 'Opening words.',
  format: 'rich' as const,
  content: doc('Opening words.'),
  baseVersion: 1,
  saves: 1,
  updatedAt,
  author: 'you',
  aiSource: null,
});

const PAGE: DocsPage = {
  id: 'p1',
  projectId: 'proj',
  parentId: null,
  title: 'Handbook',
  slug: 'handbook',
  status: 'published',
  version: 1,
  markdown: 'Opening words.',
  format: 'rich',
  content: doc('Opening words.'),
  settings: {},
  headings: [],
  path: [],
  createdBy: 'you',
  updatedBy: 'you',
  updatedAt: '2026-11-12T10:00:00Z',
  createdAt: '2026-11-01T10:00:00Z',
  hasUnpublishedChanges: false,
  draft: draft('Handbook', 't1'),
};

/** The server's refusal of a save made on top of an older draft. */
const changed = () =>
  Object.assign(new Error('409'), {
    response: { status: 409, data: { detail: { code: 'draft_changed', message: 'saved again' } } },
  });

/** The page as the server has it, and the answer to a save that was taken. */
const serverPage = (title: string, updatedAt: string) => ({ data: { ...PAGE, draft: draft(title, updatedAt) } });

function show() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <DocsEditScreen projectId="proj" page={PAGE} nodes={[]} onExit={() => undefined} layout="desktop" />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

/** The server answers for the page only: the editor's other reads stay on their way. */
const serverHas = (title: string, updatedAt: string) =>
  vi
    .spyOn(client, 'get')
    .mockImplementation((url: string) =>
      url === '/docs/pages/p1' ? Promise.resolve(serverPage(title, updatedAt)) : new Promise<never>(() => undefined),
    );

const type = (title: string) => fireEvent.change(screen.getByLabelText('Page title'), { target: { value: title } });
const saveNow = () => fireEvent.keyDown(document, { key: 's', ctrlKey: true });
type Sent = { title: string; baseDraftAt: string };
const sent = (put: { mock: { calls: unknown[][] } }) =>
  put.mock.calls.filter(([url]) => url === '/docs/pages/p1/draft').map((call) => call[1] as Sent);

describe('a draft saved by another window that is online too', () => {
  it('is not written over: the save is refused and the person chooses', async () => {
    const put = vi.spyOn(client, 'put').mockRejectedValueOnce(changed());
    const get = serverHas('Their title', 't2');
    show();
    type('My title');
    saveNow();
    await screen.findByTestId('draft-elsewhere-bar');
    expect(sent(put)).toMatchObject([{ title: 'My title', baseDraftAt: 't1' }]);
    expect(get).toHaveBeenCalled();
    expect((screen.getByLabelText('Page title') as HTMLInputElement).value).toBe('My title');

    // only the person's choice sends it, on top of the draft they were shown
    put.mockResolvedValue(serverPage('My title', 't3'));
    fireEvent.click(screen.getByRole('button', { name: 'Replace it with mine' }));
    await waitFor(() => expect(sent(put)).toHaveLength(2));
    expect(sent(put)[1]).toMatchObject({ title: 'My title', baseDraftAt: 't2' });
  });

  it('is saved on from when it holds the words this window sends', async () => {
    const put = vi
      .spyOn(client, 'put')
      .mockRejectedValueOnce(changed())
      .mockResolvedValue(serverPage('Same words', 't3'));
    serverHas('Same words', 't2');
    show();
    type('Same words');
    saveNow();
    await waitFor(() => expect(sent(put)).toHaveLength(2));
    expect(sent(put)[1]).toMatchObject({ baseDraftAt: 't2' });
    expect(screen.queryByTestId('draft-elsewhere-bar')).toBeNull();
  });

  it('is not published over either', async () => {
    const post = vi.spyOn(client, 'post').mockImplementation((url: string) => {
      if (url.endsWith('/publish')) return Promise.reject(changed());
      return Promise.resolve({ data: { count: 0, orphaned: [] } });
    });
    serverHas('Their title', 't2');
    show();
    fireEvent.click(screen.getByTestId('publish'));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: /^Publish/ }));
    await screen.findByTestId('draft-elsewhere-bar');
    const published = post.mock.calls.filter(([url]) => url === '/docs/pages/p1/publish');
    expect(published).toHaveLength(1);
    expect(published[0][1]).toMatchObject({ baseDraftAt: 't1' });
  });
});

describe('typing while a save is on its way', () => {
  it('waits for it, and sends the next words on top of the draft it made', async () => {
    let answer: (v: unknown) => void = () => undefined;
    const put = vi
      .spyOn(client, 'put')
      .mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)))
      .mockResolvedValue(serverPage('Two', 't3'));
    show();
    type('One');
    saveNow();
    await waitFor(() => expect(sent(put)).toHaveLength(1));
    type('Two');
    saveNow();
    await new Promise((done) => setTimeout(done, 30));
    expect(sent(put)).toHaveLength(1);

    answer(serverPage('One', 't2'));
    await waitFor(() => expect(sent(put)).toHaveLength(2));
    expect(sent(put)[1]).toMatchObject({ title: 'Two', baseDraftAt: 't2' });
  });
});
