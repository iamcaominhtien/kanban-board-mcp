/**
 * What reaches the gallery and arranging from outside their own buttons: carrying a widget, Escape and undo on the
 * keyboard, a right click or a long press on a widget, and the focus a step asks for.
 */
import { useEffect, useRef, type MouseEvent, type PointerEvent } from 'react';
import { keyOf, rowsAsked, shelfRows, type Box } from '../layout';
import { squareAt, useDrag, type Carried, DRAG_PX } from './drag';
import { isOnce } from './useArrange';
import type { Arrangement } from './useArrange';

/** How long a press on a widget lasts before arranging starts. */
export const LONG_PRESS_MS = 550;

const typing = (target: EventTarget | null) => target instanceof Element && target.closest('input, textarea') !== null;

const named = (focus: string) =>
  [...document.querySelectorAll<HTMLElement>('[data-focus]')].find((el) => el.dataset.focus === focus);

/**
 * Gives the focus to the element a step named, once it is drawn. When what held the focus went with a step, or what a
 * step named is not there, the focus goes to a control that always is.
 */
function useFocus({ focus, setFocus, mode, places, note }: Arrangement) {
  // what stands where, as one text: the list itself is new at every drawing
  const stands = places.map((p) => `${keyOf(p)} ${p.col} ${p.row} ${p.size}`).join();
  /** What had the focus last: nothing is moved for a focus the person let go of. */
  const held = useRef<Element | null>(null);
  useEffect(() => {
    const seen = (e: FocusEvent) => (held.current = e.target as Element);
    document.addEventListener('focusin', seen);
    return () => document.removeEventListener('focusin', seen);
  }, []);
  useEffect(() => {
    if (!focus) return;
    // a failure the gallery opens with comes first
    const first = focus === 'find' ? named('retry') : undefined;
    (first ?? named(focus))?.focus();
    setFocus(null);
  }, [focus, setFocus]);
  useEffect(() => {
    if (mode === 'closed' || document.activeElement !== document.body) return;
    if (held.current?.isConnected !== false) return;
    named(mode === 'arrange' ? 'add-widgets' : 'find')?.focus();
  }, [focus, mode, stands, note]);
}

/** Escape and Ctrl or Cmd with Z, while the gallery or arranging is open. */
function useKeys(arranging: Arrangement) {
  const latest = useRef(arranging);
  latest.current = arranging;
  const open = arranging.mode !== 'closed';
  useEffect(() => {
    if (!open) return undefined;
    const down = (e: KeyboardEvent) => {
      // a widget used the key: a question of its own, or its field
      if (e.defaultPrevented) return undefined;
      if (e.key === 'Escape') {
        e.preventDefault();
        return latest.current.escape();
      }
      if (e.key.toLowerCase() !== 'z' || !(e.ctrlKey || e.metaKey) || e.shiftKey || typing(e.target)) return undefined;
      e.preventDefault();
      return latest.current.undo();
    };
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  }, [open]);
}

/** A right click or a press of 550 ms on a widget of the shelf starts arranging. */
function useLongPress(arranging: Arrangement, allowed: boolean) {
  const stop = useRef<() => void>(() => undefined);
  const pressed = useRef(false);
  useEffect(() => () => stop.current(), []);
  const onPointerDown = (e: PointerEvent) => {
    pressed.current = false;
    if (!allowed || e.button !== 0 || typing(e.target)) return;
    stop.current();
    const from = [e.clientX, e.clientY];
    const pointer = e.pointerId;
    const timer = setTimeout(() => {
      stop.current();
      pressed.current = true;
      // its click comes with the release: after it, Enter on the widget counts again
      const released = () => setTimeout(() => (pressed.current = false));
      window.addEventListener('pointerup', released, { once: true });
      arranging.enter('arrange');
    }, LONG_PRESS_MS);
    const moved = (m: globalThis.PointerEvent) => {
      if (m.pointerId !== pointer) return;
      if (Math.hypot(m.clientX - from[0], m.clientY - from[1]) >= DRAG_PX) stop.current();
    };
    const up = (u: globalThis.PointerEvent) => {
      if (u.pointerId === pointer) stop.current();
    };
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    window.addEventListener('pointermove', moved);
    stop.current = () => {
      clearTimeout(timer);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      window.removeEventListener('pointermove', moved);
    };
  };
  const onContextMenu = (e: MouseEvent) => {
    if (!allowed || typing(e.target)) return;
    e.preventDefault();
    stop.current();
    arranging.enter('arrange');
  };
  // the click that ends a long press opens nothing
  const onClickCapture = (e: MouseEvent) => {
    if (!pressed.current) return;
    pressed.current = false;
    e.preventDefault();
    e.stopPropagation();
  };
  return { onPointerDown, onContextMenu, onClickCapture };
}

/** The square a carried widget would land on now. */
function landing(box: Box, arranging: Arrangement, carried: Carried) {
  const others = arranging.places.filter((p) => carried.fresh || keyOf(p) !== keyOf(carried.place));
  const rows = shelfRows(box, rowsAsked(box, others));
  return squareAt(box, arranging.grid, rows, carried.place.size, carried);
}

/** @param preview - The shelf is the one of `?widgets=`: there is nothing to arrange. */
export function useHands(box: Box, arranging: Arrangement, preview: boolean) {
  useFocus(arranging);
  useKeys(arranging);
  const press = useLongPress(arranging, !preview && arranging.mode !== 'arrange');
  const drag = useDrag(box, {
    onStart: ({ place, fresh }) => {
      const there = arranging.places.find((p) => p.id === place.id);
      if (fresh && there && isOnce(place.id)) {
        arranging.already(there);
        return false;
      }
      if (arranging.mode !== 'arrange') arranging.enter('arrange');
      return true;
    },
    onDrop: (carried) => {
      const square = landing(box, arranging, carried);
      if (!square) return;
      const { place, fresh } = carried;
      if (fresh) arranging.addWidget(place.id, place.size, square);
      else arranging.moveTo(keyOf(place), square.col, square.row);
    },
  });
  const carried = drag.carried && {
    ...drag.carried,
    // one out of the gallery is a widget of its own until it lands
    key: drag.carried.fresh ? `fresh:${drag.carried.place.id}` : keyOf(drag.carried.place),
    size: drag.carried.place.size,
    square: landing(box, arranging, drag.carried),
  };
  return { carried, start: drag.start, wasDragged: drag.wasDragged, press };
}
