// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Editor } from '@tiptap/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DocsPage } from '../../types/docs';

vi.mock('../../api/tickets', () => ({
  uploadAnyFile: vi.fn(),
  uploadDescriptionImage: vi.fn(),
  useTickets: () => ({ data: [] }),
}));
// the AI menu and the dialog are tested by themselves: here, only what the editor does when the server wrote the draft
vi.mock('../assist/DocsAi', async (original) => ({
  ...(await original<object>()),
  DocsAi: (props: { onCreateTickets: (selection: string) => void }) => (
    <button type="button" onClick={() => props.onCreateTickets('')}>
      Make tickets
    </button>
  ),
}));
vi.mock('./ai/CreateTicketsDialog', () => ({
  CreateTicketsDialog: (props: { onDraftChanged: (deleted?: string[]) => void }) => (
    <>
      <button type="button" onClick={() => props.onDraftChanged()}>
        Draft written by the server
      </button>
      <button type="button" onClick={() => props.onDraftChanged(['K-1'])}>
        Tickets undone
      </button>
    </>
  ),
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

const doc = (text: string) => ({
  type: 'doc',
  content: [{ type: 'paragraph', attrs: { blockId: 'b1' }, content: [{ type: 'text', text }] }],
});

const PAGE: DocsPage = {
  id: 'p1',
  projectId: 'proj',
  parentId: null,
  title: 'Handbook',
  slug: 'handbook',
  status: 'published',
  version: 1,
  markdown: 'Call the vendor',
  format: 'rich',
  content: doc('Call the vendor'),
  settings: {},
  headings: [],
  path: [],
  createdBy: 'you',
  updatedBy: 'you',
  updatedAt: '2026-11-12T10:00:00Z',
  createdAt: '2026-11-01T10:00:00Z',
  hasUnpublishedChanges: false,
  draft: null,
};

const DRAFT = {
  title: 'Handbook',
  markdown: 'Call the vendor K-1',
  format: 'rich' as const,
  content: doc('Call the vendor K-1'),
  baseVersion: 1,
  saves: 1,
  updatedAt: 't1',
  author: 'you',
  aiSource: null,
};

beforeEach(() => {
  localStorage.clear();
  const pending = () => new Promise<never>(() => undefined);
  vi.spyOn(client, 'post').mockImplementation(pending);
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

describe('a draft the server wrote, then took away again (Undo of tickets made from the page)', () => {
  it('leaves the published text in the editor and saves nothing', async () => {
    let onServer: DocsPage = { ...PAGE, draft: DRAFT };
    vi.spyOn(client, 'get').mockImplementation((url: string) =>
      url === '/docs/pages/p1' ? Promise.resolve({ data: onServer }) : new Promise<never>(() => undefined),
    );
    const put = vi.spyOn(client, 'put').mockImplementation(() => Promise.resolve({ data: { ...PAGE, draft: DRAFT } }));
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Make tickets' }));
    const written = await screen.findByRole('button', { name: 'Draft written by the server' });
    fireEvent.click(written);
    await screen.findByText('Call the vendor K-1');

    onServer = PAGE;
    fireEvent.click(written);
    await waitFor(() => expect(screen.queryByText('Call the vendor K-1')).toBeNull());
    expect(screen.getByText('Call the vendor')).toBeDefined();
    // longer than the autosave waits: a draft the server wrote is not sent back to it
    await new Promise((done) => setTimeout(done, 3500));
    expect(put.mock.calls.filter(([url]) => url === '/docs/pages/p1/draft')).toEqual([]);
  }, 15000);

  it('keeps words typed as the draft arrives, before the editor has reported them', async () => {
    const surface = () => screen.getByTestId('docs-editor-surface') as unknown as { editor: Editor };
    vi.spyOn(client, 'get').mockImplementation((url: string) => {
      if (url !== '/docs/pages/p1') return new Promise<never>(() => undefined);
      // as a key press does: the input event first, then the change
      fireEvent(screen.getByTestId('docs-editor-surface'), new InputEvent('beforeinput', { bubbles: true }));
      surface().editor.commands.insertContentAt(1, 'Typed. ');
      return Promise.resolve({ data: { ...PAGE, draft: DRAFT } });
    });
    vi.spyOn(client, 'put').mockImplementation(() => new Promise<never>(() => undefined));
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Make tickets' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Draft written by the server' }));
    await new Promise((done) => setTimeout(done, 600));
    expect(surface().editor.getText()).toBe('Typed. Call the vendor');
  });

  it('takes the keys of undone tickets out of words that are not saved yet, and keeps the words', async () => {
    const surface = () => screen.getByTestId('docs-editor-surface') as unknown as { editor: Editor };
    const chip = { type: 'ticketRef', attrs: { key: 'K-1' } };
    const keyed = {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Call the vendor ' }, chip] }],
    };
    let onServer: DocsPage = { ...PAGE, draft: { ...DRAFT, content: keyed } };
    vi.spyOn(client, 'get').mockImplementation((url: string) =>
      url === '/docs/pages/p1' ? Promise.resolve({ data: onServer }) : new Promise<never>(() => undefined),
    );
    const put = vi.spyOn(client, 'put').mockImplementation(() => new Promise<never>(() => undefined));
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Make tickets' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Draft written by the server' }));
    await waitFor(() => expect(JSON.stringify(surface().editor.getJSON())).toContain('ticketRef'));

    fireEvent(screen.getByTestId('docs-editor-surface'), new InputEvent('beforeinput', { bubbles: true }));
    surface().editor.commands.insertContentAt(1, 'Typed. ');
    onServer = PAGE;
    fireEvent.click(screen.getByRole('button', { name: 'Tickets undone' }));
    await waitFor(() => expect(JSON.stringify(surface().editor.getJSON())).not.toContain('ticketRef'));
    expect(surface().editor.getText()).toBe('Typed. Call the vendor');
    fireEvent.keyDown(document, { key: 's', ctrlKey: true });
    await waitFor(() => expect(put).toHaveBeenCalled());
    const [, sent] = put.mock.calls.find(([url]) => url === '/docs/pages/p1/draft') as [
      string,
      { baseDraftAt: unknown },
    ];
    expect(JSON.stringify(sent)).not.toContain('K-1');
    expect(sent.baseDraftAt).toBeNull();
  });
});
