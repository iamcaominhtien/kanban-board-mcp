// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { holdTyping } from './holdTyping';

const press = (key: string, on: Element = document.body) => {
  const e = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  on.dispatchEvent(e);
  return e.defaultPrevented;
};

describe('typing while a drawing is saved', () => {
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  it('is typed into the text once the caret is back there', () => {
    vi.useFakeTimers();
    const insert = vi.fn();
    document.execCommand = insert;
    const held = holdTyping();
    expect(press('Q')).toBe(true);
    held.release(true);
    expect(press('z')).toBe(true);
    const page = document.body.appendChild(document.createElement('textarea'));
    page.focus();
    vi.runAllTimers();
    expect(insert).toHaveBeenCalledWith('insertText', false, 'Qz');
    expect(press('a')).toBe(false);
  });

  it('is dropped when the drawing stays open, and shortcuts and fields are left alone', () => {
    const held = holdTyping();
    const title = document.body.appendChild(document.createElement('input'));
    expect(press('a', title)).toBe(false);
    expect(press('Enter')).toBe(false);
    held.release(false);
    expect(press('a')).toBe(false);
  });
});
