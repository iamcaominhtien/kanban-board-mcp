// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { holdTyping } from './holdTyping';

const press = (key: string, on: Element = document.body) => {
  const e = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  on.dispatchEvent(e);
  return e.defaultPrevented;
};

describe('typing while a drawing is saved', () => {
  const insert = vi.fn();
  beforeEach(() => {
    vi.useFakeTimers();
    document.execCommand = insert;
  });
  afterEach(() => {
    vi.useRealTimers();
    insert.mockReset();
    document.body.innerHTML = '';
  });

  const field = () => {
    const page = document.body.appendChild(document.createElement('textarea'));
    page.focus();
    return page;
  };

  it('is typed into the text once the caret is back there', () => {
    const held = holdTyping();
    expect(press('Q')).toBe(true);
    held.release(true);
    expect(press('z')).toBe(true);
    vi.advanceTimersByTime(100);
    expect(insert).not.toHaveBeenCalled();
    field();
    vi.advanceTimersByTime(100);
    expect(insert.mock.calls).toEqual([['insertText', false, 'Qz']]);
    expect(press('a')).toBe(false);
  });

  it('lets Backspace take back a kept letter, never what is in the text', () => {
    const held = holdTyping();
    press('a');
    press('b');
    expect(press('Backspace')).toBe(true);
    held.release(true);
    expect(press('Backspace')).toBe(true);
    // nothing left to take back: the key is still kept from the text
    expect(press('Backspace')).toBe(true);
    expect(press('Delete')).toBe(true);
    field();
    vi.advanceTimersByTime(100);
    expect(insert).not.toHaveBeenCalled();
  });

  it('keeps Enter in its place among the letters', () => {
    const held = holdTyping();
    press('a');
    expect(press('Enter')).toBe(true);
    press('b');
    held.release(true);
    field();
    vi.advanceTimersByTime(100);
    expect(insert.mock.calls.map((c) => c[2])).toEqual(['a', '\n', 'b']);
  });

  it('gives up when no caret comes back', () => {
    const held = holdTyping();
    press('a');
    held.release(true);
    vi.advanceTimersByTime(2000);
    expect(press('b')).toBe(false);
    expect(insert).not.toHaveBeenCalled();
  });

  it('is dropped when the drawing stays open, and shortcuts and its own fields are left alone', () => {
    const held = holdTyping();
    const layer = document.body.appendChild(document.createElement('div'));
    layer.setAttribute('data-sketch-layer', '');
    const title = layer.appendChild(document.createElement('input'));
    expect(press('a', title)).toBe(false);
    expect(press('Escape')).toBe(false);
    held.release(false);
    expect(press('a')).toBe(false);
  });
});
