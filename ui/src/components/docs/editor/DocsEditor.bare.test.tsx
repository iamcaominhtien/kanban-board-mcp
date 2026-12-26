// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Editor } from '@tiptap/react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createRef, type Ref } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../api/tickets', () => ({ useTickets: () => ({ data: [] }) }));

vi.mock('../../diagrams/DiagramEmbed', () => ({
  DiagramEmbed: ({ editLabel = 'Edit' }: { editLabel?: string }) => <i>{editLabel}</i>,
}));

import { ToastProvider } from '../../Toast';
import { DocsEditor, type DocsEditorHandle } from './DocsEditor';

afterEach(cleanup);

async function open(bare?: boolean, markdown = 'Intro', ref?: Ref<DocsEditorHandle>) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ToastProvider>
        <DocsEditor
          ref={ref}
          projectId="p1"
          markdown={markdown}
          onChange={vi.fn()}
          nodes={[]}
          currentPageId="pg1"
          pageTitle="Overview"
          bare={bare}
        />
      </ToastProvider>
    </QueryClientProvider>,
  );
  await screen.findByTestId('docs-editor-surface');
}

describe('DocsEditor bare (the page of an idea)', () => {
  it.each([
    '- mục một <!-- ghi chú\n  dòng 二 --> hết\n- mục hai',
    '1. mục một <!-- ghi chú\n   dòng 二 --> hết\n2. mục hai',
    '- cha\n  - mục một <!-- ghi chú\n    dòng 二 --> hết\n  - mục hai',
    '> mục một <!-- ghi chú\n> dòng 二 --> hết\n\nmục hai',
    '> - mục một <!-- ghi chú\n>   dòng 二 --> hết\n> - mục hai',
    '- mục một\nchữ <!-- ghi chú\ndòng 二 --> hết\n- mục hai',
  ])('writes the later lines of a comment back under the words it starts in: %j', async (markdown) => {
    const ref = createRef<DocsEditorHandle>();
    // a text that was only opened is handed back as it came: a letter has it written again
    const addLetter = async (from: string) => {
      cleanup();
      await open(true, from, ref);
      const { editor } = document.querySelector('.ProseMirror') as unknown as { editor: Editor };
      let at = 0;
      editor.state.doc.descendants((node, pos) => {
        if (node.isText && node.text!.includes('mục hai')) at = pos + node.nodeSize;
      });
      act(() => void editor.commands.insertContentAt(at, 'x'));
      return ref.current!.flush().trimEnd();
    };
    let written = markdown;
    for (let save = 1; save <= 3; save++) {
      written = await addLetter(written);
      expect(written).toBe(markdown.replace('mục hai', `mục hai${'x'.repeat(save)}`));
    }
  });

  it('draws the text without the toolbar', async () => {
    await open(true);
    expect(document.querySelector('.dk-bare')).toBeTruthy();
    expect(screen.queryByRole('toolbar')).toBeNull();
    screen.getByText('Intro');
  });

  it('opens a page that starts with a picture with the picture left alone', async () => {
    await open(true, '![slow](/uploads/slow.png)');
    await waitFor(() => expect(document.querySelector('img[src*="slow.png"]')).toBeTruthy());
    await waitFor(() => expect(document.querySelector('.ProseMirror-selectednode')).toBeNull());
    expect(screen.queryByRole('toolbar')).toBeNull();
  });

  it('names the tool on the Edit button of a diagram, and only there', async () => {
    await open(true, '![Flow](diagram:dg_0123abcd)');
    await screen.findByText('Edit diagram');
    cleanup();
    await open(false, '![Flow](diagram:dg_0123abcd)');
    expect(await screen.findByText('Edit')).toBeTruthy();
  });

  it('offers the options of a numbered list, which had their button in the toolbar, in the selection bar', async () => {
    // jsdom has no layout, and the bar asks where the selection is
    Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
    Range.prototype.getBoundingClientRect = () => new DOMRect();
    await open(true, '1. one\n2. two');
    const { editor } = document.querySelector('.ProseMirror') as unknown as { editor: Editor };
    act(() => void editor.commands.focus());
    act(() => void editor.commands.setTextSelection({ from: 3, to: 6 }));
    fireEvent.click(await screen.findByRole('button', { name: 'More formatting' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Numbered list options' }));
    const start = screen.getByRole('textbox', { name: 'Start at' });
    fireEvent.change(start, { target: { value: '5' } });
    fireEvent.keyDown(start, { key: 'Enter' });
    expect(editor.getAttributes('orderedList').start).toBe(5);
  });

  it('puts the ticket after the selected words, which stay', async () => {
    Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
    Range.prototype.getBoundingClientRect = () => new DOMRect();
    await open(true, 'alpha beta gamma');
    const { editor } = document.querySelector('.ProseMirror') as unknown as { editor: Editor };
    act(() => void editor.commands.focus());
    act(() => void editor.commands.setTextSelection({ from: 1, to: 11 }));
    fireEvent.click(await screen.findByRole('button', { name: 'Ticket' }));
    expect(editor.state.doc.textContent).toMatch(/^alpha beta \[\[.*- gamma$/);
  });

  it('takes the ticket text out again when the picker is closed with Escape', async () => {
    Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
    Range.prototype.getBoundingClientRect = () => new DOMRect();
    await open(true, 'alpha beta gamma');
    const { editor } = document.querySelector('.ProseMirror') as unknown as { editor: Editor };
    act(() => void editor.commands.focus());
    act(() => void editor.commands.setTextSelection({ from: 1, to: 11 }));
    fireEvent.click(await screen.findByRole('button', { name: 'Ticket' }));
    expect(editor.state.doc.textContent).toContain('[[');
    await waitFor(() => expect(document.querySelector('.suggestion, [role="listbox"]')).toBeTruthy());
    act(() => void fireEvent.keyDown(editor.view.dom, { key: 'Escape' }));
    expect(editor.state.doc.textContent).toBe('alpha beta gamma');
  });

  it('turns the selected words into a formula from the selection bar', async () => {
    Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
    Range.prototype.getBoundingClientRect = () => new DOMRect();
    await open(true, 'area x^2 here');
    const { editor } = document.querySelector('.ProseMirror') as unknown as { editor: Editor };
    act(() => void editor.commands.focus());
    act(() => void editor.commands.setTextSelection({ from: 6, to: 9 }));
    fireEvent.click(await screen.findByRole('button', { name: 'More formatting' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Formula' }));
    expect(editor.getJSON().content?.[0].content?.map((n) => n.type)).toContain('mathInline');
  });

  it('offers no formula for a selection it would take something out of', async () => {
    await open(true, 'see **bold** and x');
    const { editor } = document.querySelector('.ProseMirror') as unknown as { editor: Editor };
    act(() => void editor.commands.focus());
    act(() => void editor.commands.setTextSelection({ from: 1, to: 12 }));
    fireEvent.click(await screen.findByRole('button', { name: 'More formatting' }));
    expect(screen.queryByRole('menuitem', { name: 'Formula' })).toBeNull();
  });

  it('keeps the toolbar everywhere else', async () => {
    await open();
    expect(document.querySelector('.dk-bare')).toBeNull();
    expect(screen.getAllByRole('toolbar').length).toBeGreaterThan(0);
  });
});
