/**
 * Carrying a widget with the pointer: from the shelf while arranging, or as a picture out of the gallery. The widget
 * follows the pointer and the nearest square where it would land is named.
 */
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { CELL, PITCH, type Box, type Place } from '../layout';
import { dims, type Grid } from './grid';

/** Under this many screen pixels a press is a click. */
export const DRAG_PX = 6;
/** The space under the shelf, as in `layout.ts`. */
const BOTTOM = 86;

export interface Square {
  col: number;
  row: number;
}

const clamp = (n: number, most: number) => Math.min(most, Math.max(0, n));

/**
 * The square a carried widget would land on.
 * @param left - Where its left edge is now, in board pixels.
 * @param top - Where its top edge is now.
 * @param pointerY - The pointer: above the shelf and one row over it, or under the shelf, letting go cancels.
 * @param rows - The rows the shelf shows now.
 * @returns `null` outside the shelf (more than half a square beside it), and when the widget is larger than the grid.
 */
export function squareAt(
  box: Box,
  grid: Grid,
  rows: number,
  size: Place['size'],
  { left, top, pointerY }: { left: number; top: number; pointerY: number },
): Square | null {
  const [wide, tall] = dims(size);
  if (wide > grid.cols || tall > grid.rows) return null;
  const floor = box.height - BOTTOM - CELL;
  const reach = Math.min(rows + 1, grid.rows);
  if (pointerY < floor - (reach - 1) * PITCH - PITCH / 2 || pointerY > floor + CELL + PITCH / 2) return null;
  const across = (left - box.left) / PITCH;
  if (across < -0.5 || across > grid.cols - wide + 0.5) return null;
  const highest = Math.round((floor - top) / PITCH);
  return {
    col: clamp(Math.round(across), grid.cols - wide),
    row: clamp(highest - (tall - 1), grid.rows - tall),
  };
}

/** What is being carried. */
export interface Carried {
  /** What is carried: a place of the shelf, or a new one out of the gallery. */
  place: Place;
  fresh: boolean;
  /** Where its left top corner is now, in board pixels. */
  left: number;
  top: number;
  pointerY: number;
}

interface Press {
  place: Place;
  fresh: boolean;
  /** From the left top corner of the widget to the pointer, in board pixels. */
  grab: [number, number];
  from: [number, number];
  moved: boolean;
  /** The finger or the mouse that carries: what another one does is left alone. */
  pointer: number;
}

export interface DragHandlers {
  /** The pointer moved far enough: the widget leaves its place. `false` keeps it there. */
  onStart: (carried: Carried) => boolean;
  onDrop: (carried: Carried) => void;
}

/** The pointer in board pixels: the box is drawn at the window's left top corner and scaled by its zoom. */
const onBoard = (box: Box, e: { clientX: number; clientY: number }): [number, number] => [
  e.clientX / box.zoom,
  e.clientY / box.zoom,
];

/**
 * Follows a press on a widget until it is let go.
 * @returns What is carried now, and what starts a press. Escape lets go and nothing moves.
 */
export function useDrag(box: Box, { onStart, onDrop }: DragHandlers) {
  const [carried, setCarried] = useState<Carried | null>(null);
  const press = useRef<Press | null>(null);
  const latest = useRef<Carried | null>(null);
  const handlers = useRef({ onStart, onDrop, box });
  handlers.current = { onStart, onDrop, box };
  /** Set while a press is followed: takes the listeners off again. */
  const stop = useRef<() => void>(() => undefined);
  /** A drag ended on a button: the click that follows it is no click. */
  const dragged = useRef(false);

  const end = useCallback(() => {
    stop.current();
    press.current = null;
    latest.current = null;
    setCarried(null);
  }, []);
  useEffect(() => () => stop.current(), []);

  const start = useCallback(
    (event: ReactPointerEvent, place: Place, fresh: boolean, grab: [number, number]) => {
      if (event.button !== 0 || press.current?.moved) return;
      // no text gets selected under the hand: a later press on it would carry the text, not the widget
      event.preventDefault();
      stop.current();
      dragged.current = false;
      const pointer = event.pointerId;
      press.current = { place, fresh, grab, from: [event.clientX, event.clientY], moved: false, pointer };
      // the click a drag ends with comes at once: after it, a click is Enter or the space bar and counts again
      const released = (e: PointerEvent) => {
        if (e.pointerId !== pointer) return;
        window.removeEventListener('pointerup', released);
        window.removeEventListener('pointercancel', released);
        setTimeout(() => (dragged.current = false));
      };
      window.addEventListener('pointerup', released);
      window.addEventListener('pointercancel', released);
      const move = (e: PointerEvent) => {
        const held = press.current;
        if (held?.pointer !== e.pointerId) return;
        const far = Math.hypot(e.clientX - held.from[0], e.clientY - held.from[1]) >= DRAG_PX;
        if (!held.moved && !far) return;
        const [x, y] = onBoard(handlers.current.box, e);
        const next = {
          place: held.place,
          fresh: held.fresh,
          left: x - held.grab[0],
          top: y - held.grab[1],
          pointerY: y,
        };
        if (!held.moved) {
          dragged.current = true;
          if (!handlers.current.onStart(next)) return end();
          held.moved = true;
        }
        latest.current = next;
        setCarried(next);
      };
      const up = (e: PointerEvent) => {
        if (e.pointerId !== pointer) return;
        const last = latest.current;
        end();
        if (last) handlers.current.onDrop(last);
      };
      const cancelled = (e: PointerEvent) => {
        if (e.pointerId === pointer) end();
      };
      const key = (e: KeyboardEvent) => {
        if (e.key !== 'Escape' || !latest.current) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        end();
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', cancelled);
      window.addEventListener('keydown', key, true);
      stop.current = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', cancelled);
        window.removeEventListener('keydown', key, true);
      };
    },
    [end],
  );

  /** Whether the press that just ended carried something: its click is to be left alone. */
  const wasDragged = useCallback(() => {
    const was = dragged.current;
    dragged.current = false;
    return was;
  }, []);

  return { carried, start, cancel: end, wasDragged };
}
