// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DocsLayout } from '../../hooks/useDocsLayout';
import type { DocsPage } from '../../types/docs';

vi.mock('../../api/tickets', () => ({
  uploadAnyFile: vi.fn(),
  uploadDescriptionImage: vi.fn(),
  useTickets: () => ({ data: [] }),
}));

import { client } from '../../api/client';
import { ToastProvider } from '../Toast';
import { DocsEditScreen } from './DocsEditScreen';
import { setAsideLocalDraft, writeLocalDraft } from './richPage';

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

const PAGE: DocsPage = {
  id: 'p1',
  projectId: 'proj',
  parentId: null,
  title: 'The Salt Road',
  slug: 'salt-road',
  status: 'published',
  version: 2,
  markdown: 'Nobody remembered who had first called it the salt road.',
  format: 'rich',
  content: {
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        content: [{ type: 'text', text: 'Nobody remembered who had first called it the salt road.' }],
      },
    ],
  },
  settings: { width: 'narrow', bodyFont: 'lora', eyebrow: 'Chapter three' },
  headings: [],
  path: [],
  createdBy: 'Hoa Mai',
  updatedBy: 'Hoa Mai',
  updatedAt: '2026-11-12T10:00:00Z',
  createdAt: '2026-11-01T10:00:00Z',
  hasUnpublishedChanges: false,
  draft: null,
};

function show(layout: DocsLayout) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const onOpenSettings = vi.fn();
  render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <DocsEditScreen
          projectId="proj"
          projectName="Kanban Board"
          page={PAGE}
          nodes={[]}
          onExit={() => undefined}
          layout={layout}
          onOpenSettings={onOpenSettings}
        />
      </ToastProvider>
    </QueryClientProvider>,
  );
  return { onOpenSettings };
}

describe('a copy the saved draft passed, inside the editor (gh-390, K5)', () => {
  it('is offered there too, goes in exactly, and leaves the text it replaced to swap back', async () => {
    const para = (text: string) => ({
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
    });
    writeLocalDraft('p1', { content: para('words I typed offline'), title: PAGE.title, baseVersion: 2, draftAt: null });
    setAsideLocalDraft('p1');
    show('desktop');
    const offer = () => screen.getByTestId('page-draft');
    const surface = () => screen.getByTestId('docs-editor-surface');
    expect(offer().textContent).toContain('words I typed offline');
    fireEvent.click(within(offer()).getByRole('button', { name: 'Put it in the editor' }));
    await waitFor(() => expect(surface().textContent).toContain('words I typed offline'));
    expect(offer().textContent).toContain('Nobody remembered');
    fireEvent.click(within(offer()).getByRole('button', { name: 'Put it in the editor' }));
    await waitFor(() => expect(surface().textContent).toContain('Nobody remembered'));
    expect(offer().textContent).toContain('words I typed offline');
  });
});

describe('opening the editor on a copy kept on this device', () => {
  it.each([
    [false, 0],
    [true, 1],
  ])('typed offline: %s, says it is being sent %i time(s)', async (offline, said) => {
    // the first read of the page answers (was it saved elsewhere?), the one the merge makes does not yet
    let reads = 0;
    vi.spyOn(client, 'get').mockImplementation((url: string) =>
      url === '/docs/pages/p1' && ++reads === 1 ? Promise.resolve({ data: PAGE }) : new Promise<never>(() => undefined),
    );
    const content = {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'kept words' }] }],
    };
    writeLocalDraft('p1', { content, title: PAGE.title, baseVersion: 2, draftAt: null, offline });
    show('desktop');
    if (said) await waitFor(() => expect(screen.queryAllByText(/Merging…/)).toHaveLength(said));
    else await waitFor(() => expect(reads).toBe(1));
    await new Promise((done) => setTimeout(done, 20));
    expect(screen.queryAllByText(/Merging…/)).toHaveLength(said);
  });
});
