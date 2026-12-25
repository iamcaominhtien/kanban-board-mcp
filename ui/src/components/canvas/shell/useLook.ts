import { useSyncExternalStore } from 'react';
import './look.css';

/** The two looks of the canvas editor. They change the editor around the frames, never a frame. */
export type Look = 'light' | 'dark';

const KEY = 'kanban-canvas-look';
const listeners = new Set<() => void>();
let memory: Look = 'light'; // used where the browser keeps nothing (private windows)

function read(): Look {
  try {
    return localStorage.getItem(KEY) === 'dark' ? 'dark' : 'light';
  } catch {
    return memory;
  }
}

/** Change the look and remember it on this computer. */
export function setLook(next: Look): void {
  memory = next;
  try {
    localStorage.setItem(KEY, next);
  } catch {
    /* it lasts until the page is closed */
  }
  listeners.forEach((l) => l());
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  window.addEventListener('storage', fn); // another tab changed it
  return () => {
    listeners.delete(fn);
    window.removeEventListener('storage', fn);
  };
}

/** The look chosen on this computer; light until someone changes it, whatever the system asks for. */
export function useLook(): Look {
  return useSyncExternalStore(subscribe, read, () => 'light');
}
