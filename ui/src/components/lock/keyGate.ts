/**
 * The gate of the lock screen. Its capture listeners are added when this module is first imported (`main.tsx` imports
 * it before anything else), so while the screen is locked no key, pointer or focus handler of the app runs: many of
 * them listen on `window` too, and only an earlier listener can stop those.
 */

interface Lock {
  overlay: HTMLElement;
  onUnlock: () => void;
}

let locked: Lock | null = null;
/** The key that unlocked: its repeats, keypress and keyup are swallowed too. */
let swallowing: string | null = null;
/** True while focus moves into or out of the overlay: no handler may see it (several save on blur). */
let moving = false;

const MODIFIERS = new Set(['Shift', 'Control', 'Alt', 'Meta', 'AltGraph', 'CapsLock', 'Fn']);
const KEYS = ['keydown', 'keypress', 'keyup'];
const FOCUS = ['focus', 'blur', 'focusin', 'focusout'];
const OTHERS = [
  'pointerdown',
  'pointerup',
  'pointermove',
  'pointerover',
  'pointerout',
  'pointercancel',
  'mousedown',
  'mouseup',
  'mousemove',
  'mouseover',
  'mouseout',
  'click',
  'dblclick',
  'auxclick',
  'contextmenu',
  'wheel',
  'touchstart',
  'touchmove',
  'touchend',
  'beforeinput',
  'paste',
  'copy',
  'cut',
  'dragstart',
  'dragover',
  'drop',
];

/** Whether the lock screen is up. */
export const isLocked = () => locked !== null;

function unlock(): void {
  const current = locked;
  locked = null;
  current?.onUnlock();
}

function onKey(event: Event): void {
  const e = event as KeyboardEvent;
  const code = e.code || e.key;
  if (swallowing === code) {
    if (e.type === 'keydown' && !e.repeat) {
      // its keyup never came (the window lost focus): this is a new press
      swallowing = null;
    } else {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.type === 'keyup') swallowing = null;
      return;
    }
  }
  if (!locked) return;
  e.stopImmediatePropagation();
  // Ctrl and Meta combos stay the browser's own (reload, switch tab): the app does not see them and nothing unlocks
  if (e.ctrlKey || e.metaKey) return;
  if (MODIFIERS.has(e.key)) return;
  e.preventDefault();
  if (e.type !== 'keydown' || e.repeat) return;
  swallowing = code;
  unlock();
}

function onFocus(event: Event): void {
  if (moving) {
    event.stopImmediatePropagation();
    return;
  }
  if (!locked) return;
  event.stopImmediatePropagation();
  // something focused itself under the lock: take the focus back, so nothing can be typed there
  const { overlay } = locked;
  if (event.type === 'focusin' && event.target instanceof Node && !overlay.contains(event.target)) {
    quietly(() => overlay.focus({ preventScroll: true }));
  }
}

function onOther(event: Event): void {
  if (!locked) return;
  event.stopImmediatePropagation();
  if (event.type === 'click') {
    event.preventDefault();
    unlock();
  } else if (event.type !== 'pointerdown' && event.type !== 'touchstart' && event.type !== 'touchend') {
    // the three left alone keep the click that unlocks coming
    if (event.cancelable) event.preventDefault();
  }
}

function quietly(run: () => void): void {
  const was = moving;
  moving = true;
  try {
    run();
  } finally {
    moving = was;
  }
}

for (const type of KEYS) window.addEventListener(type, onKey, true);
for (const type of FOCUS) window.addEventListener(type, onFocus, true);
for (const type of OTHERS) window.addEventListener(type, onOther, { capture: true, passive: false });

/**
 * Locks: moves the focus to the overlay, so nothing typed or pasted reaches the field underneath.
 * @param overlay - The lock screen's element; it must be focusable.
 * @param onUnlock - Called once, by a key press or a click.
 * @returns Releases the lock and gives the focus and the text selection back.
 */
export function engageLock(overlay: HTMLElement, onUnlock: () => void): () => void {
  if (document.fullscreenElement) void document.exitFullscreen?.();
  const focused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const selection = window.getSelection();
  const range = focused?.isContentEditable && selection?.rangeCount ? selection.getRangeAt(0).cloneRange() : undefined;
  // a frame keeps the keys to itself: take them away and do not hand them back
  const inFrame = focused instanceof HTMLIFrameElement;
  quietly(() => {
    if (inFrame) focused.blur();
    overlay.focus({ preventScroll: true });
  });
  locked = { overlay, onUnlock };

  return () => {
    if (locked?.overlay === overlay) locked = null;
    quietly(() => {
      if (!focused || inFrame || focused === document.body || !focused.isConnected) {
        overlay.blur();
        return;
      }
      focused.focus({ preventScroll: true });
      if (range?.startContainer.isConnected) {
        const current = window.getSelection();
        current?.removeAllRanges();
        current?.addRange(range);
      }
    });
  };
}
