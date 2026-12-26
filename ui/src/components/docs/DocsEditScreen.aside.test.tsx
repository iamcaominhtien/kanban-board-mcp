// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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

describe('Reload of a publish conflict while another window saved the draft (gh-428)', () => {
  it('drops only this window’s text, though the connection never lapsed', async () => {
    const theirs: DocsPage = {
      ...PAGE,
      hasUnpublishedChanges: true,
      draft: {
        title: PAGE.title,
        content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'newer words' }] }] },
        author: 'user',
        updatedAt: '2026-11-13T10:00:00Z',
      } as DocsPage['draft'],
    };
    vi.spyOn(client, 'get').mockImplementation((url: string) =>
      url === '/docs/pages/p1' ? Promise.resolve({ data: theirs }) : new Promise<never>(() => undefined),
    );
    const remove = vi.spyOn(client, 'delete').mockResolvedValue({ data: {} });
    vi.spyOn(client, 'post').mockImplementation((url: string) =>
      url.endsWith('/publish')
        ? Promise.reject({ response: { status: 409, data: { detail: { code: 'conflict', latestVersion: 3 } } } })
        : // the check for comments that would be orphaned cannot be made: the dialog opens without it
          Promise.reject(new Error('not here')),
    );
    show('desktop');
    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
    fireEvent.click(await screen.findByTestId('confirm-publish'));
    fireEvent.click(await screen.findByTestId('reload-theirs'));
    expect(await screen.findByText(/The draft saved elsewhere was kept\./)).toBeTruthy();
    expect(remove).not.toHaveBeenCalled();
  });
});

describe('the publish dialog while the publish is on its way (gh-428)', () => {
  it('offers no Cancel or close that would do nothing', async () => {
    vi.spyOn(client, 'post').mockImplementation((url: string) =>
      url.endsWith('/publish') ? new Promise<never>(() => undefined) : Promise.reject(new Error('not here')),
    );
    show('desktop');
    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
    fireEvent.click(await screen.findByTestId('confirm-publish'));
    await waitFor(() =>
      expect((screen.getByRole('button', { name: 'Cancel' }) as HTMLButtonElement).disabled).toBe(true),
    );
    expect((screen.getByRole('button', { name: 'Close' }) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('a publish the server refused (gh-428)', () => {
  it('still says so after the next autosave got through', async () => {
    vi.spyOn(client, 'post').mockImplementation((url: string) =>
      url.endsWith('/publish')
        ? Promise.reject({ response: { status: 500, data: { detail: 'The page could not be published.' } } })
        : Promise.reject(new Error('not here')),
    );
    const saved = vi.spyOn(client, 'put').mockResolvedValue({ data: PAGE });
    show('desktop');
    fireEvent.change(screen.getByDisplayValue(PAGE.title), { target: { value: 'A new title' } });
    fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
    fireEvent.click(await screen.findByTestId('confirm-publish'));
    expect(await screen.findByText('The page could not be published.')).toBeTruthy();
    const before = saved.mock.calls.length;
    fireEvent.change(screen.getByDisplayValue('A new title'), { target: { value: 'A newer title' } });
    await waitFor(() => expect(saved.mock.calls.length).toBeGreaterThan(before), { timeout: 8000 });
    await new Promise((done) => setTimeout(done, 50));
    expect(screen.getByText('The page could not be published.')).toBeTruthy();
  }, 15000);
});

describe('coming back online while someone types (gh-390)', () => {
  it('keeps the words typed while the published page is asked for', async () => {
    const theirs = {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'published by someone else' }] }],
    };
    const newer: DocsPage = { ...PAGE, version: 3, content: theirs };
    let reads = 0;
    let answer: (page: { data: DocsPage }) => void = () => undefined;
    vi.spyOn(client, 'get').mockImplementation((url: string) => {
      if (url !== '/docs/pages/p1') return new Promise<never>(() => undefined);
      reads += 1;
      if (reads === 1) return Promise.resolve({ data: PAGE });
      if (reads === 2) return new Promise((done) => (answer = done));
      return Promise.resolve({ data: newer });
    });
    show('desktop');
    act(() => void window.dispatchEvent(new Event('offline')));
    act(() => void window.dispatchEvent(new Event('online')));
    await waitFor(() => expect(reads).toBe(2));
    const surface = screen.getByTestId('docs-editor-surface');
    const { editor } = document.querySelector('.ProseMirror') as unknown as {
      editor: { commands: { insertContentAt: (at: number, text: string) => void } };
    };
    // the answer comes before the editor has passed the keys on
    await act(async () => {
      fireEvent(document.querySelector('.ProseMirror')!, new InputEvent('beforeinput', { bubbles: true }));
      editor.commands.insertContentAt(1, 'typed just now ');
      answer({ data: newer });
    });
    await new Promise((done) => setTimeout(done, 500));
    expect(surface.textContent).toContain('typed just now');
  });
});
