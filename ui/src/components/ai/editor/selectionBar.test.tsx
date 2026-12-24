// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('../../../api/client', () => ({ client: http }));

import type { EditorSurface } from '../../../api/editorAi';
import { ToastProvider } from '../../Toast';
import { CaptureContext, type CaptureApi } from '../../ideas/captureContext';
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

async function show(surface: EditorSurface, code: string, capture?: CaptureApi) {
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
        {capture ? (
          <CaptureContext.Provider value={capture}>
            <Bar surface={surface} />
          </CaptureContext.Provider>
        ) : (
          <Bar surface={surface} />
        )}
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

describe('Make idea in the AI bar (gh-400)', () => {
  it('is offered after the AI actions, and only where ideas can be made', async () => {
    const open = vi.fn();
    await show('doc', 'ok');
    expect(screen.queryByTestId('make-idea')).toBeNull();
    cleanup();
    const place = JSON.stringify({ source: 'ticket', id: 'KAN-1', label: 'KAN-1' });
    root.setAttribute('data-idea-source', place);
    root.textContent = 'Offline mode for the board';
    const claimed = vi.fn(() => () => undefined);
    Range.prototype.getBoundingClientRect = () => new DOMRect(10, 10, 100, 20);
    window.getSelection()!.selectAllChildren(root);
    await show('ticket_description', 'ok', { open, claim: claimed, available: true });
    fireEvent.click(screen.getByTestId('make-idea'));
    root.removeAttribute('data-idea-source');
    root.textContent = '';
    expect(claimed).toHaveBeenCalled();
    expect(open.mock.calls[0][0]).toMatchObject({ description: '> Offline mode for the board', source: 'ticket' });
  });
});

describe('the AI bar on a selection (gh-395)', () => {
  it('on an idea page the AI cannot be asked about now, it says why and offers nothing to press', async () => {
    const improve = await show('idea', 'cap');
    expect(improve.getAttribute('aria-disabled')).toBe('true');
    const why = screen.getByRole('status');
    expect(why.textContent).toBe(CAP);
    // the keyboard still reaches the action and is told why; pressing it asks nothing
    expect(improve.disabled).toBe(false);
    expect(improve.getAttribute('aria-describedby')).toBe(why.id);
    fireEvent.click(improve);
    expect(http.post).not.toHaveBeenCalled();
  });

  it('on an idea page that may ask, the actions are offered', async () => {
    const improve = await show('idea', 'ok');
    expect(improve.getAttribute('aria-disabled')).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('other editors are as before', async () => {
    const improve = await show('doc', 'cap');
    expect(improve.getAttribute('aria-disabled')).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
  });
});
