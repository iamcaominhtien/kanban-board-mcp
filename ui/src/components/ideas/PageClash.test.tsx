// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { PageClashDialog, PageDraftOffer } from './PageClash';
import { AUTOSAVE_MS } from './usePageSave';

vi.mock('../Toast', () => ({ useToast: () => ({ success: () => {}, error: () => {} }) }));

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const show = (lastTyped: () => number, readOnly = false) =>
  render(
    <PageClashDialog
      clash={{ rev: 1, body: 'theirs', by: 'Mia' }}
      mine="mine"
      readOnly={readOnly}
      taking={false}
      lastTyped={lastTyped}
      onKeepMine={() => {}}
      onTakeTheirs={() => Promise.resolve()}
    />,
  );

const button = (name: string) => screen.queryByRole('button', { name });

describe('PageClashDialog', () => {
  it('opens only once the person has stopped typing, with a banner until then', async () => {
    let typed = Date.now();
    show(() => typed);
    expect(screen.queryByRole('dialog')).toBeNull();
    screen.getByTestId('page-clash-banner');

    await act(() => vi.advanceTimersByTimeAsync(AUTOSAVE_MS / 2));
    typed = Date.now();
    await act(() => vi.advanceTimersByTimeAsync(AUTOSAVE_MS / 2 + 10));
    expect(screen.queryByRole('dialog')).toBeNull();

    await act(() => vi.advanceTimersByTimeAsync(AUTOSAVE_MS));
    screen.getByRole('dialog');
  });

  it('keeps Tab and Shift+Tab inside the dialog', () => {
    show(() => 0);
    const dialog = screen.getByRole('dialog');
    const stops = Array.from(dialog.querySelectorAll<HTMLElement>('button, pre'));
    const first = stops[0];
    const last = button('Keep mine')!;

    last.focus();
    fireEvent.keyDown(last, { key: 'Tab' });
    expect(document.activeElement).toBe(first);
    fireEvent.keyDown(first, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(last);
  });

  it('does not offer to keep a text the page can no longer take', () => {
    show(() => 0, true);

    expect(button('Keep mine')).toBeNull();
    expect(button('Take theirs')).toBeNull();
    expect(button('Show the page as it is now')).not.toBeNull();
    expect(button('Copy my text')).not.toBeNull();
  });
});

describe('PageDraftOffer', () => {
  const unsaved = () => {
    render(
      <PageDraftOffer
        draft={{ text: 'words', base: '' }}
        pageChanged
        readOnly={false}
        onUse={() => {}}
        onDiscard={() => {}}
      />,
    );
    return screen.getByLabelText('Unsaved text');
  };

  it('is a tab stop only while its text overflows the box, so the keyboard can scroll it', () => {
    expect(unsaved().getAttribute('tabindex')).toBeNull();
    cleanup();
    const tall = vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(500);
    expect(unsaved().getAttribute('tabindex')).toBe('0');
    tall.mockRestore();
  });

  const offered = (text: string) => {
    render(
      <PageDraftOffer draft={{ text, base: '' }} pageChanged readOnly={false} onUse={() => {}} onDiscard={() => {}} />,
    );
    return screen.getByLabelText('Unsaved text').textContent;
  };
  const OWN = [
    'pullQuote',
    'columns',
    'titled',
    'column',
    '/columns',
    'block',
    '/block',
    'align=',
    'line-height=',
    'before=',
    'after=',
    'indent=',
    'dropcap=',
    'style=',
    'file=',
    'numbers=',
    'lines=',
    'width=',
    'px=',
    'gap=',
    'ratio=',
    'color=',
    'icon=',
    'kind=',
  ];

  it('leaves out every comment line the editor writes itself', () => {
    for (const name of OWN) {
      expect(offered(`before\n<!-- ${name}x -->\nafter`), name).toBe('before\nafter');
      cleanup();
    }
    // several in a row, one with words after it on the line
    expect(offered('<!-- align=left -->\n<!-- block -->\n<!-- color=red -->tail\n<!-- /block -->')).toBe('tail');
  });

  it('keeps a comment the writer typed, and one that does not start the line', () => {
    const text = '<!-- note to self -->\nword <!-- block -->\n<!-- align -->\n<!-- block\n-->';
    expect(offered(text)).toBe(text);
  });
});
