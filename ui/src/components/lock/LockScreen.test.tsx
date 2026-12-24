// @vitest-environment jsdom
import './keyGate';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const q = vi.hoisted(() => ({ tickets: {} as Record<string, unknown>, ai: {} as Record<string, unknown> }));
vi.mock('../../api/tickets', () => ({ useTickets: () => ({ refetch: vi.fn(), ...q.tickets }) }));
vi.mock('../../api/ai', () => ({ useAiBoard: () => ({ refetch: vi.fn(), ...q.ai }) }));
vi.mock('../../api/members', () => ({ useMembers: () => ({ data: [] }) }));

import { writeHomePref } from '../home/homePrefs';
import { LockScreen } from './LockScreen';
import { isLocked } from './keyGate';

const onBlur = vi.fn();

function Page({ onUnlocked }: { onUnlocked?: () => void }) {
  const [locked, setLocked] = useState(false);
  return (
    <>
      <input aria-label="title" defaultValue="half typed" onBlur={onBlur} />
      <button type="button" onClick={() => setLocked(true)}>
        lock
      </button>
      {locked && (
        <LockScreen
          projectId="p1"
          projectName="Alpha"
          onUnlock={() => {
            setLocked(false);
            onUnlocked?.();
          }}
        />
      )}
    </>
  );
}

describe('LockScreen', () => {
  const appKeys = vi.fn();
  const appCapture = vi.fn();
  const appClicks = vi.fn();
  const types = ['keydown', 'keypress', 'keyup'];

  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    q.ai = { data: { tickets: {} } };
    q.tickets = { data: [{ id: 'A-1', title: 'Secret plan', status: 'review', priority: 'medium', blockedBy: [] }] };
    for (const type of types) {
      window.addEventListener(type, appKeys);
      window.addEventListener(type, appCapture, true);
    }
    window.addEventListener('click', appClicks);
  });
  afterEach(() => {
    cleanup();
    localStorage.clear();
    for (const type of types) {
      window.removeEventListener(type, appKeys);
      window.removeEventListener(type, appCapture, true);
    }
    window.removeEventListener('click', appClicks);
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  const lock = () => fireEvent.click(screen.getByRole('button', { name: 'lock' }));
  const dialog = () => screen.queryByRole('dialog', { name: 'Lock screen' });
  const editTitle = () => {
    const input = screen.getByLabelText<HTMLInputElement>('title');
    input.focus();
    input.setSelectionRange(4, 4);
    return input;
  };

  it('unlocks on a key that no listener of the app sees, keyup included', () => {
    render(<Page />);
    lock();
    appClicks.mockClear();
    const down = fireEvent.keyDown(document.activeElement!, { key: 'r', code: 'KeyR' });
    expect(down).toBe(false); // its default action is prevented: nothing is typed
    expect(dialog()).toBeNull();
    fireEvent.keyDown(document.body, { key: 'r', code: 'KeyR', repeat: true });
    fireEvent.keyUp(document.body, { key: 'r', code: 'KeyR' });
    expect(appKeys).not.toHaveBeenCalled();
    expect(appCapture).not.toHaveBeenCalled();
    // the next press is the app's again
    fireEvent.keyDown(document.body, { key: 'r', code: 'KeyR' });
    expect(appCapture).toHaveBeenCalled();
  });

  it('stays locked on a lone modifier, a Ctrl or Meta combo, a held key and a moving mouse', () => {
    render(<Page />);
    lock();
    for (const init of [
      { key: 'Shift', code: 'ShiftLeft' },
      { key: 'Alt', code: 'AltLeft' },
      { key: 'v', code: 'KeyV', ctrlKey: true },
      { key: 'k', code: 'KeyK', metaKey: true },
      { key: 'l', code: 'KeyL', altKey: true, repeat: true },
    ]) {
      fireEvent.keyDown(dialog()!, init);
    }
    fireEvent.mouseMove(dialog()!);
    fireEvent.pointerMove(dialog()!);
    expect(dialog()).toBeTruthy();
    expect(appKeys).not.toHaveBeenCalled();
  });

  it('unlocks on a click, which the app does not get', () => {
    render(<Page />);
    lock();
    appClicks.mockClear();
    fireEvent.click(dialog()!);
    expect(dialog()).toBeNull();
    expect(appClicks).not.toHaveBeenCalled();
    expect(isLocked()).toBe(false);
  });

  it('does not unlock on the release of a button held while locking', () => {
    render(<Page />);
    lock();
    fireEvent.click(dialog()!, { detail: 1 });
    expect(dialog()).toBeTruthy();
    fireEvent.mouseDown(dialog()!);
    fireEvent.click(dialog()!, { detail: 1 });
    expect(dialog()).toBeNull();
  });

  it('keeps the second press of a double click from the app, but not a press elsewhere', () => {
    render(<Page />);
    lock();
    fireEvent.mouseDown(dialog()!);
    fireEvent.click(dialog()!, { detail: 1, clientX: 40, clientY: 40 });
    const pressed = vi.fn();
    window.addEventListener('pointerdown', pressed);
    const press = (x: number) =>
      fireEvent(document.body, new MouseEvent('pointerdown', { bubbles: true, clientX: x, clientY: 40 }));
    press(42);
    expect(pressed).not.toHaveBeenCalled();
    press(300);
    expect(pressed).toHaveBeenCalledTimes(1);
    window.removeEventListener('pointerdown', pressed);
  });

  it('unlocks for someone who keeps clicking', () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    render(<Page />);
    lock();
    fireEvent.mouseDown(dialog()!);
    fireEvent.click(dialog()!, { detail: 2 });
    expect(dialog()).toBeTruthy();
    vi.advanceTimersByTime(600);
    fireEvent.click(dialog()!, { detail: 3 });
    expect(dialog()).toBeNull();
    vi.useRealTimers();
  });

  it('lets the release of a press held while locking reach the app, and nothing else', () => {
    render(<Page />);
    const seen: string[] = [];
    const listen = (e: Event) => seen.push(e.type);
    const types = ['mouseup', 'mousemove', 'pointerup'];
    for (const type of types) window.addEventListener(type, listen);
    const pointer = (type: string, target: Element) => {
      const event = new MouseEvent(type, { bubbles: true });
      Object.defineProperty(event, 'pointerId', { value: 1 });
      fireEvent(target, event);
    };
    pointer('pointerdown', document.body);
    fireEvent.mouseDown(document.body);
    lock();
    fireEvent.mouseMove(dialog()!);
    pointer('pointerup', dialog()!);
    fireEvent.mouseUp(dialog()!);
    expect(seen).toEqual(['pointerup', 'mouseup']);
    // a press made on the lock screen stays there
    pointer('pointerdown', dialog()!);
    pointer('pointerup', dialog()!);
    fireEvent.mouseUp(dialog()!);
    expect(seen).toEqual(['pointerup', 'mouseup']);
    expect(dialog()).toBeTruthy();
    for (const type of types) window.removeEventListener(type, listen);
  });

  it('gives back the focus and the caret, without a blur the field could save on', () => {
    render(<Page />);
    const input = editTitle();
    // the button's click does not move the focus here, as in Safari and on idle
    lock();
    expect(document.activeElement).toBe(dialog());
    fireEvent.keyDown(document.activeElement!, { key: 'x', code: 'KeyX' });
    expect(document.activeElement).toBe(input);
    expect(input.selectionStart).toBe(4);
    expect(input.value).toBe('half typed');
    expect(onBlur).not.toHaveBeenCalled();
  });

  it('lets the field see the focus come back when the window was away', () => {
    vi.spyOn(document, 'hasFocus').mockReturnValue(false);
    const onFocus = vi.fn();
    render(<Page />);
    const input = editTitle();
    input.addEventListener('focus', onFocus);
    lock();
    fireEvent.keyDown(document.activeElement!, { key: 'x', code: 'KeyX' });
    expect(onFocus).toHaveBeenCalledTimes(1);
  });

  it('keeps the second click of a double click from the app, and stays locked on one', () => {
    render(<Page />);
    lock();
    fireEvent.click(dialog()!, { detail: 2 });
    expect(dialog()).toBeTruthy();
    fireEvent.mouseDown(dialog()!);
    fireEvent.click(dialog()!, { detail: 1 });
    appClicks.mockClear();
    fireEvent.click(document.body, { detail: 2 });
    fireEvent.dblClick(document.body, { detail: 2 });
    expect(appClicks).not.toHaveBeenCalled();
    fireEvent.click(document.body, { detail: 1 });
    expect(appClicks).toHaveBeenCalledTimes(1);
  });

  it('does not count zero waiting while the AI state is unknown', () => {
    q.tickets = { data: [] };
    q.ai = { data: undefined };
    render(<Page />);
    lock();
    expect(dialog()!.textContent).toContain('– waiting on you');
  });

  it('takes the focus back from a field that grabs it under the lock', () => {
    render(<Page />);
    lock();
    screen.getByLabelText('title').focus();
    expect(document.activeElement).toBe(dialog());
  });

  it('shows counts but no ticket title or key until titles are turned on', () => {
    render(<Page />);
    lock();
    expect(dialog()!.textContent).toContain('1 waiting on you · 0 in progress · 0 blocked · 0 done today');
    expect(dialog()!.textContent).not.toMatch(/Secret plan|A-1/);
    fireEvent.click(dialog()!);
    writeHomePref('showTitles', true);
    lock();
    expect(dialog()!.textContent).toContain('Secret plan');
  });

  it('leaves the counts out while the tickets are unknown', () => {
    q.tickets = { data: undefined };
    render(<Page />);
    lock();
    expect(dialog()!.textContent).not.toContain('waiting on you');
  });
});
