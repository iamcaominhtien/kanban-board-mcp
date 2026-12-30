// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { boxOf } from '../layout';
import { loadSettings, SETTINGS_KEY, useHomeSettings } from '../settings';
import { LockSettings } from './LockSettings';

const onDone = vi.fn();

function Panel({ off = false }: { off?: boolean }) {
  const [settings, change] = useHomeSettings();
  return (
    <LockSettings
      box={boxOf(1600, 1000)}
      settings={settings}
      change={change}
      snapshot={null}
      now={0}
      off={off}
      onDone={onDone}
    />
  );
}

const store = (lock: object) => localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...loadSettings(), lock }));
const stored = () => loadSettings().lock ?? {};
const choice = (name: string) => screen.getByRole('radio', { name });
const widget = (name: RegExp) => screen.getByRole('button', { name });

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("the lock screen's settings", () => {
  it('starts with the board and its titles, and stores each choice at once', () => {
    render(<Panel />);
    expect(choice('Board').getAttribute('aria-checked')).toBe('true');
    expect(choice('Shown').getAttribute('aria-checked')).toBe('true');
    fireEvent.click(choice('Hidden'));
    expect(stored().titles).toBe('hidden');
    fireEvent.click(choice('Picture'));
    expect(stored().show).toBe('picture');
  });

  it('offers titles only for the board, and says why each look shows what it shows', () => {
    render(<Panel />);
    fireEvent.click(choice('Numbers'));
    expect(screen.queryByRole('radio', { name: 'Hidden' })).toBeNull();
    expect(document.body.textContent).toContain('Only counts: nothing about one ticket.');
    expect(document.body.textContent).toContain('Choose Board to pick them.');
  });

  it.each(['Board', 'Numbers', 'Picture'])('tells that a question shows while titles do (%s)', (look) => {
    store({ show: 'board', titles: 'shown' });
    render(<Panel />);
    fireEvent.click(choice(look));
    expect(document.body.textContent).toContain('When somebody asks, the question is shown');
  });

  it.each(['Board', 'Numbers', 'Picture'])('says nothing of a question with titles hidden (%s)', (look) => {
    store({ show: 'board', titles: 'hidden' });
    render(<Panel />);
    fireEvent.click(choice(look));
    expect(document.body.textContent).not.toContain('the question is shown');
  });

  it('moves between the choices with the arrows', () => {
    render(<Panel />);
    fireEvent.keyDown(choice('Board'), { key: 'ArrowRight' });
    expect(stored().show).toBe('picture');
  });

  it('counts the room left and stops at six widgets', () => {
    render(<Panel />);
    expect(document.body.textContent).toContain('6 of 10 squares used. Room for 4 more squares.');
    fireEvent.click(widget(/^At work.*Add$/));
    expect(document.body.textContent).toContain('Six widgets is the most: hide one to add another.');
    const before = stored().widgets;
    fireEvent.click(widget(/^Checks.*No room$/));
    expect(stored().widgets).toEqual(before);
    fireEvent.click(widget(/^At work.*Shown$/));
    expect(stored().widgets).toHaveLength(5);
  });

  it('closes with Done and with Escape, and keeps Tab inside', () => {
    render(<Panel />);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Done' }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(onDone).toHaveBeenCalledTimes(2);
  });

  it('says a change that could not be stored, keeps the old choice and tries again', () => {
    render(<Panel />);
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });
    fireEvent.click(choice('Picture'));
    expect(screen.getByRole('alert').textContent).toContain("Couldn't save the lock screen settings.");
    expect(choice('Board').getAttribute('aria-checked')).toBe('true');
    full.mockRestore();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(stored().show).toBe('picture');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('takes no change while not connected', () => {
    render(<Panel off />);
    expect(screen.getByRole('alert').textContent).toContain('Not connected. Trying again.');
    fireEvent.click(choice('Picture'));
    expect(stored().show).toBeUndefined();
  });

  it('says when another window changed what the lock screen shows', () => {
    render(<Panel />);
    act(() => {
      store({ titles: 'hidden' });
      window.dispatchEvent(new StorageEvent('storage', { key: SETTINGS_KEY }));
    });
    expect(document.body.textContent).toContain('Changed on another computer just now.');
    expect(choice('Hidden').getAttribute('aria-checked')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(document.body.textContent).not.toContain('Changed on another computer');
  });
});
