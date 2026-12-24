// @vitest-environment jsdom
import { cleanup, fireEvent, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useLockTriggers } from './useLockTriggers';

const MINUTE = 60_000;

describe('useLockTriggers', () => {
  const onLock = vi.fn();
  const mount = (minutes: number, locked = false) =>
    renderHook(({ locked }) => useLockTriggers(minutes, locked, onLock), { initialProps: { locked } });

  beforeEach(() => {
    vi.useFakeTimers();
    onLock.mockClear();
  });
  afterEach(() => {
    cleanup();
    document.body.innerHTML = '';
    vi.useRealTimers();
  });

  it('keeps the waking key from a layer that was listening before', () => {
    const layer = vi.fn();
    window.addEventListener('keydown', layer, true);
    mount(5);
    vi.setSystemTime(Date.now() + MINUTE * 30);
    fireEvent.keyDown(document.body, { code: 'Delete', key: 'Delete' });
    window.removeEventListener('keydown', layer, true);
    expect(onLock).toHaveBeenCalled();
    expect(layer).not.toHaveBeenCalled();
  });

  it('locks after the minutes without input, not a second before', () => {
    mount(1);
    vi.advanceTimersByTime(MINUTE - 1000);
    expect(onLock).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    expect(onLock).toHaveBeenCalled();
  });

  it('starts the time again on any input', () => {
    mount(1);
    vi.advanceTimersByTime(MINUTE - 1000);
    fireEvent.pointerMove(document.body);
    vi.advanceTimersByTime(MINUTE - 1000);
    expect(onLock).not.toHaveBeenCalled();
  });

  it('never locks when off', () => {
    mount(0);
    vi.advanceTimersByTime(MINUTE * 60);
    expect(onLock).not.toHaveBeenCalled();
  });

  it('locks on the first move after the machine slept past the limit', () => {
    mount(5);
    vi.setSystemTime(Date.now() + MINUTE * 30);
    fireEvent.pointerMove(document.body);
    expect(onLock).toHaveBeenCalled();
  });

  it('keeps the key that wakes a slept machine from the app', () => {
    mount(5);
    const app = vi.fn();
    window.addEventListener('keydown', app);
    vi.setSystemTime(Date.now() + MINUTE * 30);
    const went = fireEvent.keyDown(document.body, { key: 'r', code: 'KeyR' });
    window.removeEventListener('keydown', app);
    expect(onLock).toHaveBeenCalled();
    expect(went).toBe(false);
    expect(app).not.toHaveBeenCalled();
  });

  it('starts the time again after unlocking', () => {
    const hook = mount(1);
    vi.advanceTimersByTime(MINUTE);
    onLock.mockClear();
    hook.rerender({ locked: true });
    vi.advanceTimersByTime(MINUTE * 5);
    hook.rerender({ locked: false });
    vi.advanceTimersByTime(MINUTE - 1000);
    expect(onLock).not.toHaveBeenCalled();
  });

  it('waits while a frame has the focus, and gives a full limit after it', () => {
    const frame = document.body.appendChild(document.createElement('iframe'));
    mount(1);
    frame.focus();
    vi.advanceTimersByTime(MINUTE * 3);
    expect(onLock).not.toHaveBeenCalled();
    // the focus moves back into the page (jsdom does not blur a frame)
    const button = document.body.appendChild(document.createElement('button'));
    button.focus();
    vi.advanceTimersByTime(MINUTE - 1000);
    expect(onLock).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    expect(onLock).toHaveBeenCalled();
  });

  it('waits while a video plays and while something is full screen', () => {
    const video = document.body.appendChild(document.createElement('video'));
    const paused = vi.spyOn(video, 'paused', 'get').mockReturnValue(false);
    mount(1);
    vi.advanceTimersByTime(MINUTE * 3);
    expect(onLock).not.toHaveBeenCalled();
    paused.mockReturnValue(true);
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => video });
    vi.advanceTimersByTime(MINUTE * 3);
    expect(onLock).not.toHaveBeenCalled();
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => null });
    vi.advanceTimersByTime(MINUTE);
    expect(onLock).toHaveBeenCalled();
  });

  it('locks on Alt+L although an editor over the page stops its keys', () => {
    mount(0);
    const stop = (e: Event) => e.stopPropagation();
    window.addEventListener('keydown', stop, true);
    fireEvent.keyDown(document.body, { code: 'KeyL', altKey: true });
    window.removeEventListener('keydown', stop, true);
    expect(onLock).toHaveBeenCalledTimes(1);
  });

  it('locks on Alt+L, but not from a text field or with Ctrl', () => {
    mount(0);
    const input = document.body.appendChild(document.createElement('input'));
    fireEvent.keyDown(input, { code: 'KeyL', altKey: true });
    fireEvent.keyDown(document.body, { code: 'KeyL', altKey: true, ctrlKey: true });
    fireEvent.keyDown(document.body, { code: 'KeyL', altKey: true, repeat: true });
    expect(onLock).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { code: 'KeyL', altKey: true });
    expect(onLock).toHaveBeenCalledTimes(1);
  });
});
