import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import commentStyles from './Comments.module.css';

const GAP = 10;
const EDGE = 8;

/** Where a card of `card` size stands beside `pin`: right of it, or left when there is no room, and whole on the plane. */
export function besidePin(
  pin: { left: number; top: number; right: number },
  card: { w: number; h: number },
  room: { w: number; h: number },
): { left: number; top: number } {
  const after = pin.right + GAP;
  const left = after + card.w <= room.w - EDGE ? after : pin.left - GAP - card.w;
  return {
    left: Math.max(EDGE, Math.min(left, room.w - card.w - EDGE)),
    top: Math.max(EDGE, Math.min(pin.top, room.h - card.h - EDGE)),
  };
}

/**
 * A card beside a comment pin, or beside the spot that was clicked. It follows the pin when the plane moves.
 * @param props.pin - The thread whose pin it stands beside, or the spot in pixels of the plane.
 * @param props.room - The part of the plane that no panel covers.
 */
export function BesidePin({
  plane,
  pin,
  room,
  width,
  label,
  children,
  testId,
}: {
  plane: RefObject<HTMLElement | null>;
  pin: string | { x: number; y: number };
  room: { w: number; h: number };
  width?: number;
  label: string;
  children: ReactNode;
  testId?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState({ left: EDGE, top: 56 });
  // the pin and the size of the card are only known once drawn, and both change with the plane
  // measured after every drawing on purpose; the same size again changes nothing, so it does not run in a circle
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const el = ref.current;
    const host = plane.current?.getBoundingClientRect();
    if (!el || !host) return;
    let spot: { left: number; top: number; right: number } | null = null;
    if (typeof pin === 'string') {
      const r = plane.current?.querySelector(`[data-pin="${pin}"]`)?.getBoundingClientRect();
      if (r) spot = { left: r.left - host.left, top: r.top - host.top, right: r.right - host.left };
    } else spot = { left: pin.x, top: pin.y, right: pin.x };
    // a thread with no pin on the plane (resolved, or its frame is gone) keeps the corner
    const next = spot ? besidePin(spot, { w: el.offsetWidth, h: el.offsetHeight }, room) : { left: EDGE, top: 56 };
    setAt((a) => (Math.abs(a.left - next.left) < 1 && Math.abs(a.top - next.top) < 1 ? a : next));
  });
  return (
    <div
      ref={ref}
      className={commentStyles.float}
      role="group"
      aria-label={label}
      style={{ ...at, width, maxWidth: Math.max(200, room.w - 2 * EDGE), maxHeight: Math.max(160, room.h - 2 * EDGE) }}
      data-ui
      data-testid={testId}
    >
      {children}
    </div>
  );
}
