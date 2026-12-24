// @vitest-environment jsdom
/** The page of an idea: what is formatted in the editor is in the saved Markdown, and opens again. */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Editor } from '@tiptap/react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../api/tickets', () => ({ useTickets: () => ({ data: [] }) }));

import { ToastProvider } from '../../Toast';
import { DocsEditor, type DocsEditorHandle } from './DocsEditor';
import { insertColumns } from './blocks/commands';
import { setAlign, toggleMark } from './ribbon/format';

afterEach(cleanup);

async function open(markdown: string) {
  const ref = createRef<DocsEditorHandle>();
  const onChange = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ToastProvider>
        <DocsEditor
          ref={ref}
          projectId="p1"
          markdown={markdown}
          onChange={onChange}
          nodes={[]}
          currentPageId="i1"
          pageTitle="Idea"
          bare
        />
      </ToastProvider>
    </QueryClientProvider>,
  );
  await screen.findByTestId('docs-editor-surface');
  return { editor: ref.current!.getEditor() as Editor, save: () => ref.current!.flush(), onChange };
}

describe('DocsEditor with a stored Markdown page', () => {
  it('saves subscript, alignment and columns, and opens them again', async () => {
    const { editor, save } = await open('H2O');
    act(() => {
      editor.commands.setTextSelection({ from: 2, to: 3 });
      toggleMark(editor, 'subscript');
      setAlign(editor, 'center');
      editor.commands.setTextSelection(4);
    });
    expect(save()).toBe('<!-- align=center -->\nH<sub>2</sub>O');
    act(() => void insertColumns(editor, 2));
    const md = save();
    cleanup();

    const again = await open(md);
    expect(again.editor.view.dom.querySelector('sub')?.textContent).toBe('2');
    expect(again.editor.getJSON().content?.map((n) => n.type)).toContain('columns');
    expect(again.editor.getJSON().content?.[0].attrs?.textAlign).toBe('center');
  });

  it('copies a callout with its title when the selection starts at it', async () => {
    const { editor } = await open('<!-- titled color=violet kind=custom -->\n> [!INFO] Watch out\n> Budget\n\nend');
    act(() => void editor.chain().focus().selectAll().run());
    editor.view.dom.tabIndex = 0;
    editor.view.dom.focus();
    const data = new Map<string, string>();
    const event = new Event('copy', { bubbles: true, cancelable: true });
    Object.assign(event, {
      clipboardData: { clearData: () => data.clear(), setData: (type: string, v: string) => data.set(type, v) },
    });
    editor.view.dom.querySelector('input')!.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(data.get('text/html')).toMatch(/data-pm-slice/);
    expect(data.get('text/html')).toMatch(/data-title="Watch out"/);
  });

  it('does not save a page that was only opened', async () => {
    const { save, onChange } = await open('* old\n* list\n\n\n\nx<sub>2</sub>');
    expect(save()).toBe('* old\n* list\n\n\n\nx<sub>2</sub>');
    expect(onChange).not.toHaveBeenCalled();
  });
});
