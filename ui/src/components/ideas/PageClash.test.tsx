// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { PageClashDialog } from './PageClash';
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
