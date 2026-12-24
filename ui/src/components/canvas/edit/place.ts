/** Things placed freely: where they hold on when the screen narrows, and what they line up with. */
import type { Box } from './geometry';

const px = (n: number) => `${Math.round(n * 100) / 100}px`;

/**
 * The declarations that put a free part at `x`, `y` of the box it is placed in. It stays near the left, the right or
 * the centre, whichever third it is in, and never past the edge of a narrower screen.
 * @param room - The width of the box it is placed in.
 */
export function holdOn(x: number, y: number, width: number, room: number): Record<string, string> {
  const centre = x + width / 2;
  const w = px(width);
  const inside = x >= -0.5 && x + width <= room + 0.5;
  let left: string;
  if (!inside) left = px(x);
  else if (centre < room / 3) left = `max(0px, min(${px(x)}, 100% - ${w}))`;
  else if (centre > (room * 2) / 3) left = `max(0px, 100% - ${px(room - x)})`;
  else {
    const off = x - room / 2;
    left = `clamp(0px, 50% ${off < 0 ? '-' : '+'} ${px(Math.abs(off))}, 100% - ${w})`;
  }
  return { left, top: px(y), right: 'auto', bottom: 'auto', 'max-width': '100%' };
}

/** Where a free part is in the box it is placed in, and how much room there is. Leaves the part as it was. */
export function freeSpot(el: HTMLElement): { x: number; y: number; width: number; room: number; scale: number } {
  const old = el.getAttribute('style');
  const cs = el.ownerDocument.defaultView!.getComputedStyle(el);
  const [x, y] = [parseFloat(cs.left) || 0, parseFloat(cs.top) || 0];
  const shown = el.getBoundingClientRect().width;
  const scale = el.offsetWidth && Math.abs(shown - el.offsetWidth) >= 1 ? shown / el.offsetWidth : 1;
  const width = scale === 1 ? shown : el.offsetWidth;
  for (const [p, v] of Object.entries({
    width: '100%',
    'max-width': 'none',
    'min-width': '0',
    'box-sizing': 'border-box',
    margin: '0',
  }))
    el.style.setProperty(p, v, 'important');
  const room = el.offsetWidth;
  if (old === null) el.removeAttribute('style');
  else el.setAttribute('style', old);
  return { x, y, width, room, scale };
}

export interface Guide {
  /** The line, in the frame's pixels; `width` 0 for an upright one. */
  line: Box;
  label?: string;
  /** A second line, for the space between two things. */
  other?: Box;
}

export interface Named {
  box: Box;
  name: string;
}

/**
 * Move a box by a little so that it lines up with something near.
 * @param others - The things around it.
 * @param page - The frame's own box.
 * @param near - How close counts, in the frame's pixels.
 */
export function snap(
  box: Box,
  others: Named[],
  page: Box,
  near: number,
  axes: { x: boolean; y: boolean } = { x: true, y: true },
): { dx: number; dy: number; guides: Guide[] } {
  type Try = { d: number; guide: (moved: Box) => Guide; rank: number };
  const xs: Try[] = [];
  const ys: Try[] = [];
  const consider = (list: Try[], d: number, rank: number, guide: Try['guide']) => {
    if (Math.abs(d) <= near) list.push({ d, rank, guide });
  };
  consider(xs, page.x + page.width / 2 - (box.x + box.width / 2), 0, () => ({
    line: { x: page.x + page.width / 2, y: page.y, width: 0, height: page.height },
    label: 'Centre of the page',
  }));
  for (const o of others) {
    const label = `Lines up with ${o.name}`;
    const b = o.box;
    const upright = (x: number) => (m: Box) => {
      const top = Math.min(m.y, b.y);
      return { line: { x, y: top, width: 0, height: Math.max(m.y + m.height, b.y + b.height) - top }, label };
    };
    const level = (y: number) => (m: Box) => {
      const left = Math.min(m.x, b.x);
      return { line: { x: left, y, width: Math.max(m.x + m.width, b.x + b.width) - left, height: 0 }, label };
    };
    consider(xs, b.x - box.x, 1, upright(b.x));
    consider(xs, b.x + b.width - (box.x + box.width), 1, upright(b.x + b.width));
    consider(xs, b.x + b.width / 2 - (box.x + box.width / 2), 2, upright(b.x + b.width / 2));
    consider(ys, b.y - box.y, 1, level(b.y));
    consider(ys, b.y + b.height - (box.y + box.height), 1, level(b.y + b.height));
    consider(ys, b.y + b.height / 2 - (box.y + box.height / 2), 2, level(b.y + b.height / 2));
  }
  // The same space as between the others, for things one above the other
  const column = others
    .filter((o) => o.box.x < box.x + box.width && box.x < o.box.x + o.box.width)
    .sort((a, b) => a.box.y - b.box.y);
  const gaps = new Set<number>();
  for (let i = 1; i < column.length; i++) {
    const g = Math.round(column[i].box.y - column[i - 1].box.y - column[i - 1].box.height);
    if (g > 0 && g <= 80) gaps.add(g);
  }
  for (const o of column) {
    for (const g of gaps) {
      const across = (y: number): Box => ({ x: page.x, y, width: page.width, height: 0 });
      const under = o.box.y + o.box.height;
      consider(ys, under + g - box.y, 0.5, () => ({ line: across(under), other: across(under + g), label: String(g) }));
      consider(ys, o.box.y - g - (box.y + box.height), 0.5, () => ({
        line: across(o.box.y - g),
        other: across(o.box.y),
        label: String(g),
      }));
    }
  }
  const best = (list: Try[]) => list.sort((a, b) => Math.abs(a.d) - Math.abs(b.d) || a.rank - b.rank)[0];
  const x = axes.x ? best(xs) : undefined;
  const y = axes.y ? best(ys) : undefined;
  const moved = { ...box, x: box.x + (x?.d ?? 0), y: box.y + (y?.d ?? 0) };
  return { dx: x?.d ?? 0, dy: y?.d ?? 0, guides: [x, y].flatMap((t) => (t ? [t.guide(moved)] : [])) };
}
