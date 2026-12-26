// @vitest-environment jsdom
import { cleanup, createEvent, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MarkdownEditor } from './MarkdownEditor';
import { ToastProvider } from './Toast';

afterEach(cleanup);

const picture = (name: string) => new File(['x'], name, { type: 'image/png' });
const stored = (name: string) => ({
  url: `/uploads/${name}`,
  name,
  markdown: `![${name}](/uploads/${name})`,
});

describe('a picture pasted while another is on its way', () => {
  it('waits for it, and both end up in the text in order', async () => {
    const answers: (() => void)[] = [];
    const upload = vi.fn(
      (file: File) => new Promise<ReturnType<typeof stored>>((done) => answers.push(() => done(stored(file.name)))),
    );
    const onChange = vi.fn();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ToastProvider>
          <MarkdownEditor value="words" onChange={onChange} onUploadImage={upload as never} />
        </ToastProvider>
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Edit description' }));
    const box = document.querySelector<HTMLElement>('[contenteditable="true"]')!;
    const paste = (name: string) => {
      const event = createEvent.paste(box, {
        clipboardData: { items: [{ kind: 'file', getAsFile: () => picture(name) }] },
      });
      fireEvent(box, event);
      return event;
    };

    paste('one.png');
    // left to the browser, the second one would be written into the text as a data: address
    expect(paste('two.png').defaultPrevented).toBe(true);
    expect(upload).toHaveBeenCalledTimes(1);

    answers[0]();
    await waitFor(() => expect(upload).toHaveBeenCalledTimes(2));
    answers[1]();
    await waitFor(() => expect(box.querySelectorAll('img')).toHaveLength(2));
    expect(Array.from(box.querySelectorAll('img'), (img) => img.alt)).toEqual(['one.png', 'two.png']);
    expect(onChange.mock.lastCall![0]).toMatch(/one\.png[\s\S]*two\.png/);
    expect(onChange.mock.lastCall![0]).not.toContain('data:');
  });
});
