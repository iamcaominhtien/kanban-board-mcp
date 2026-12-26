// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const starter = vi.hoisted(() => ({ insert: (_markdown: string) => {} }));
vi.mock('../../../api/tickets', () => ({ useTickets: () => ({ data: [] }) }));
vi.mock('../../sketch/useSketchStarter', () => ({
  useSketchStarter: ({ onInsert }: { onInsert: (markdown: string) => void }) => {
    starter.insert = onInsert;
    return { available: true, start: vi.fn() };
  },
}));

import { ToastProvider } from '../../Toast';
import { DocsEditor } from './DocsEditor';

afterEach(cleanup);

describe('DocsEditor: putting a drawing into a page', () => {
  it('leaves the caret after it, so the next letter does not replace it', async () => {
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <ToastProvider>
          <DocsEditor
            projectId="p1"
            markdown=""
            onChange={vi.fn()}
            nodes={[]}
            currentPageId="pg1"
            pageTitle="Overview"
          />
        </ToastProvider>
      </QueryClientProvider>,
    );
    await screen.findByTestId('docs-editor-surface');
    act(() => starter.insert('![Plan](sketch:sk_0123abcd)'));
    expect(document.querySelector('.ProseMirror-selectednode')).toBeNull();
    expect(document.querySelector('.dk-pm [data-node-view-wrapper], .dk-pm .react-renderer')).toBeTruthy();
  });
});
