// @vitest-environment jsdom
import { cleanup, createEvent, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MarkdownEditor } from './MarkdownEditor';
import { ToastProvider } from './Toast';

afterEach(cleanup);

function renderEditor(value: string) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <ToastProvider>
        <MarkdownEditor value={value} onChange={vi.fn()} />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

const view = () => screen.getByRole('button', { name: 'Edit description' });
const editing = () => document.querySelector('[contenteditable="true"]');

describe('clicks on the rendered description', () => {
  it.each([
    ['a web link', 'see [the pricing](https://example.com/p)', 'the pricing'],
    ['an uploaded file', '[report.pdf](/uploads/report.pdf)', /report\.pdf/],
  ])('a click on %s does not open the editor', (_what, md, text) => {
    renderEditor(md);
    fireEvent.click(screen.getAllByText(text)[0]);
    expect(editing()).toBeNull();
  });

  it('a click or Enter on plain text still opens the editor', () => {
    renderEditor('some [link](https://example.com) words');
    fireEvent.keyDown(screen.getByText('link'), { key: 'Enter' });
    expect(editing()).toBeNull();
    fireEvent.click(view());
    expect(editing()).not.toBeNull();
  });

  it('the second press of a double click selects nothing in the editor it opened', () => {
    renderEditor('words to double click');
    fireEvent.click(view());
    const press = createEvent.mouseDown(editing()!, { detail: 2 });
    fireEvent(editing()!, press);
    expect(press.defaultPrevented).toBe(true);
    const single = createEvent.mouseDown(editing()!, { detail: 1 });
    fireEvent(editing()!, single);
    expect(single.defaultPrevented).toBe(false);
  });

  it('the second click of a double click opens nothing that moved under the pointer', () => {
    renderEditor('words to double click');
    fireEvent.click(view());
    const reached = vi.fn();
    editing()!.addEventListener('click', reached);
    fireEvent.click(editing()!, { detail: 2 });
    expect(reached).not.toHaveBeenCalled();
    fireEvent.click(editing()!, { detail: 1 });
    expect(reached).toHaveBeenCalledTimes(1);
  });
});

describe('the composer of a log entry', () => {
  it('puts its toolbar after the text, for the Tab key too', () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ToastProvider>
          <MarkdownEditor value="" onChange={vi.fn()} startInEditMode composerFooter={<span>files</span>} />
        </ToastProvider>
      </QueryClientProvider>,
    );
    const bold = screen.getByRole('button', { name: 'Bold' });
    const text = editing() ?? document.querySelector('textarea')!;
    expect(text.compareDocumentPosition(bold) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe('a file added to the text', () => {
  let onChange = vi.fn();

  async function upload(name: string) {
    const url = '/uploads/a-0123456789ab.txt';
    onChange = vi.fn();
    const onUploadFile = vi.fn().mockResolvedValue({ markdown: `[${name}](${url})`, url, name });
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ToastProvider>
          <MarkdownEditor value="words" onChange={onChange} onUploadFile={onUploadFile} startInEditMode />
        </ToastProvider>
      </QueryClientProvider>,
    );
    fireEvent.drop(editing()!, { dataTransfer: { files: [new File(['x'], name)], types: ['Files'] } });
    await waitFor(() => expect(editing()!.querySelector('a')).not.toBeNull());
    return editing()!.querySelector('a')!;
  }

  it('links to where it is stored', async () => {
    expect((await upload('notes.txt')).getAttribute('href')).toBe('/uploads/a-0123456789ab.txt');
  });

  it('never takes a script for its address from its own name', async () => {
    const a = await upload('x](javascript:alert%281%29).txt');
    expect(a.getAttribute('href')).toBe('/uploads/a-0123456789ab.txt');
    expect(a.textContent).toBe('x](javascript:alert%281%29).txt');
  });

  it('links to where it is stored even when its name reads like another address', async () => {
    expect((await upload('x](foo).txt')).getAttribute('href')).toBe('/uploads/a-0123456789ab.txt');
  });

  it.each(['x](javascript:alert(1)).txt', 'b].txt', 'c[.txt', 'a [1] (final).pdf', 'notes.txt'])(
    'stores %s as one link to the upload, also after a reload',
    async (name) => {
      await upload(name);
      const stored: string = onChange.mock.lastCall![0];
      // a name with no bracket is stored as before
      if (!/[[\]]/.test(name)) expect(stored).toContain(`[${name}](/uploads/a-0123456789ab.txt)`);
      cleanup();
      renderEditor(stored);
      // the reading view draws an upload as one card, under its name
      const cards = [...document.querySelectorAll('[title^="Preview or download "]')];
      expect(cards.map((c) => c.getAttribute('title'))).toEqual([`Preview or download ${name}`]);
      expect(document.querySelector('a[title^="Download "]')!.getAttribute('href')).toContain('a-0123456789ab.txt');
    },
  );
});
