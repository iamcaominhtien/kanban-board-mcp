// @vitest-environment jsdom
import { cleanup, createEvent, fireEvent, render, screen } from '@testing-library/react';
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
