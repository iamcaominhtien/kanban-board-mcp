/** Where the notice about an AI change sits, in pixels of the plane. */
export interface Spot {
  left: number;
  top: number;
  width: number;
}

const WIDE = 312;
/** The notice wraps its buttons below this width; narrower than `NARROW` they no longer fit. */
const NARROW = 200;

/**
 * Under its frame. It narrows rather than reach past the edge of the plane, and moves right only as far as its own
 * frame goes, so it is not pushed over a frame next to it. When too little of the frame is in view for that, it goes
 * with its frame. `frame` is the frame as drawn on the plane and `plane` the size of the plane, in screen pixels.
 */
export function noticeAt(
  frame: { left: number; top: number; width: number; height: number },
  plane: { w: number; h: number },
): Spot {
  const { left, top, width, height } = frame;
  const bottom = top + height;
  const start = Math.max(left, 8);
  // a frame that starts in view may be narrower than the notice; one cut off on the left bounds it
  const room = Math.min(plane.w - 8, left < 8 ? left + width : Infinity) - start;
  const fits = room >= NARROW;
  const wide = fits ? Math.min(WIDE, room) : WIDE;
  const down = Math.min(bottom, plane.h) - Math.max(top, 0) >= Math.min(height, plane.h) / 2;
  const reserve = wide < WIDE ? 208 : 172;
  return {
    left: fits ? start : left,
    top: down ? Math.max(8, Math.min(bottom + 8, plane.h - reserve)) : bottom + 8,
    width: wide,
  };
}
