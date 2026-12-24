/** What locks the screen on its own: Alt+L, and a set time without input. */
import { useEffect, useRef } from 'react';

/** Whether typing goes into the element: there Alt+L belongs to the field (on some layouts it types a letter). */
export function isTextEntry(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || target.closest('[contenteditable="true"]')) return true;
  if (target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return true;
  return (
    target instanceof HTMLInputElement && !['button', 'checkbox', 'radio', 'range', 'submit'].includes(target.type)
  );
}

/**
 * Whether being still says nothing about being away: a frame (draw.io, a canvas board, an embed) keeps its input to
 * itself, a film is watched without touching anything, and full screen is someone looking.
 */
function awayCannotBeTold(): boolean {
  if (document.activeElement instanceof HTMLIFrameElement || document.fullscreenElement) return true;
  return Array.from(document.querySelectorAll('video')).some((v) => !v.paused && !v.ended);
}

const ACTIVITY = ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart'];

/**
 * Calls `onLock` after `minutes` without input (0 = never) and on Alt+L. While `locked` nothing runs; unlocking
 * starts the time again.
 */
export function useLockTriggers(minutes: number, locked: boolean, onLock: () => void): void {
  const lock = useRef(onLock);
  lock.current = onLock;

  useEffect(() => {
    if (locked) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'KeyL' || !e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.repeat) return;
      if (isTextEntry(e.target)) return;
      e.preventDefault();
      lock.current();
    };
    // capture: the editors drawn over the page (sketch) stop keys from going further
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [locked]);

  useEffect(() => {
    if (locked || !minutes) return;
    const limit = minutes * 60_000;
    let last = Date.now();
    /** Locks when the time is up; true when it did. */
    const check = () => {
      if (awayCannotBeTold()) last = Date.now();
      else if (Date.now() - last >= limit) {
        lock.current();
        return true;
      }
      return false;
    };
    const active = (event: Event) => {
      // the first input after the machine slept must not hide how long it slept, nor act on the app
      if (check() && event.type !== 'pointermove') {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
      last = Date.now();
    };
    for (const type of ACTIVITY) window.addEventListener(type, active, true);
    const timer = window.setInterval(check, 1000);
    return () => {
      for (const type of ACTIVITY) window.removeEventListener(type, active, true);
      window.clearInterval(timer);
    };
  }, [minutes, locked]);
}
