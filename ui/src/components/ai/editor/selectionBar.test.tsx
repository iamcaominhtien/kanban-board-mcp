// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('../../../api/client', () => ({ client: http }));

import type { EditorSurface } from '../../../api/editorAi';
import { ToastProvider } from '../../Toast';
import type { EditorAdapter } from './types';
import { EditorAiSelectionBar, useEditorAi } from './useEditorAi';

const root = document.createElement('div');
root.tabIndex = 0;
const adapter: EditorAdapter = {
  root: () => root,
  capture: () => ({
    selection: 'Offline mode',
    before: '',
    after: '',
    where: () => new DOMRect(10, 10, 100, 20),
    current: () => 'Offline mode',
    apply: () => true,
  }),
};

function Bar({ surface }: { surface: EditorSurface }) {
  const ai = useEditorAi({ surface, projectId: 'p1', ideaId: surface === 'idea' ? 'IDEA-1' : undefined, adapter });
  return <EditorAiSelectionBar ai={ai} adapter={adapter} />;
}

const CAP = "Today's AI budget for ideas is used up. It resets tomorrow.";

async function show(surface: EditorSurface, code: string) {
  http.get.mockResolvedValue({
    data: {
      surface,
      label: 'x',
      availability: { code, message: code === 'ok' ? undefined : CAP },
      menu: [],
      bar: [{ action: 'improve', label: 'Improve', hint: '', result: 'replace' }],
      estimate: null,
      memberId: null,
    },
  });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ToastProvider>
        <Bar surface={surface} />
      </ToastProvider>
    </QueryClientProvider>,
  );
  root.focus();
  await waitFor(() => {
    document.dispatchEvent(new Event('selectionchange'));
    expect(screen.getByRole('button', { name: 'Improve' })).toBeTruthy();
  });
  return screen.getByRole('button', { name: 'Improve' }) as HTMLButtonElement;
}

beforeEach(() => document.body.appendChild(root));
afterEach(() => {
  cleanup();
  root.remove();
  vi.clearAllMocks();
});

describe('the AI bar on a selection (gh-395)', () => {
  it('on an idea page the AI cannot be asked about now, it says why and offers nothing to press', async () => {
    const improve = await show('idea', 'cap');
    expect(improve.disabled).toBe(true);
    expect(screen.getByRole('status').textContent).toBe(CAP);
  });

  it('on an idea page that may ask, the actions are offered', async () => {
    const improve = await show('idea', 'ok');
    expect(improve.disabled).toBe(false);
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('other editors are as before', async () => {
    const improve = await show('doc', 'cap');
    expect(improve.disabled).toBe(false);
    expect(screen.queryByRole('status')).toBeNull();
  });
});
