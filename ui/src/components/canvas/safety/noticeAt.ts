/** Where the notice about an AI change sits, in pixels of the plane. */
export interface Spot {
  left: number;
  top: number;
}

/**
 * Under its frame. While most of the frame is in view the notice is kept inside the plane and above the tool bar;
 * once it is not, the notice goes with its frame instead of being held at the edge, over whatever is next to it. `frame` is the frame as it is drawn
 * on the plane and `plane` the size of the plane, both in screen pixels.
 */
export function noticeAt(
  frame: { left: number; top: number; width: number; height: number },
  plane: { w: number; h: number },
): Spot {
  const { left, top, width, height } = frame;
  const bottom = top + height;
  const across = Math.min(left + width, plane.w) - Math.max(left, 0) >= Math.min(width, plane.w) / 2;
  const down = Math.min(bottom, plane.h) - Math.max(top, 0) >= Math.min(height, plane.h) / 2;
  return {
    left: across ? Math.max(8, Math.min(left, plane.w - 320)) : left,
    top: down ? Math.max(8, Math.min(bottom + 8, plane.h - 172)) : bottom + 8,
  };
}
