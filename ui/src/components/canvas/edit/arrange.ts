/** Lining parts up, making the space between them equal, and putting them in a box of their own. */
import { isFree, sideBySide } from './drop';
import type { Box } from './geometry';
import { freeSpot, holdOn } from './place';
import { preview, restore } from './resize';
import { GROUP } from './tree';

/** Declarations to set; `null` takes one out. */
export type Decls = Record<string, string | null>;
export type Side = 'left' | 'centre' | 'right' | 'top' | 'middle' | 'bottom';

const num = (n: number) => Math.round(n * 100) / 100;
const pixels = (n: number) => `${num(n)}px`;

/** Where a part stands on its page, in pixels. */
export const boxOf = (el: Element): Box => {
  const { x, y, width, height } = el.getBoundingClientRect();
  return { x, y, width, height };
};

/** The box around several boxes. */
export function around(boxes: Box[]): Box {
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  return {
    x,
    y,
    width: Math.max(...boxes.map((b) => b.x + b.width)) - x,
    height: Math.max(...boxes.map((b) => b.y + b.height)) - y,
  };
}

/** Where each box goes so that they share an edge or a middle of `all`: the box around them, or one that is given. */
export function aligned(boxes: Box[], side: Side, all: Box = around(boxes)): { x: number; y: number }[] {
  return boxes.map((b) => {
    switch (side) {
      case 'left':
        return { x: all.x, y: b.y };
      case 'centre':
        return { x: all.x + (all.width - b.width) / 2, y: b.y };
      case 'right':
        return { x: all.x + all.width - b.width, y: b.y };
      case 'top':
        return { x: b.x, y: all.y };
      case 'middle':
        return { x: b.x, y: all.y + (all.height - b.height) / 2 };
      default:
        return { x: b.x, y: all.y + all.height - b.height };
    }
  });
}

/** Whether moving each box to its new place would lay two of them over each other that are apart now. */
export function stacks(boxes: Box[], to: { x: number; y: number }[]): boolean {
  const over = (a: Box, b: Box) =>
    a.x < b.x + b.width - 1 && b.x < a.x + a.width - 1 && a.y < b.y + b.height - 1 && b.y < a.y + a.height - 1;
  const moved = boxes.map((b, i) => ({ ...b, x: to[i].x, y: to[i].y }));
  return moved.some((a, i) => moved.some((b, j) => j > i && over(a, b) && !over(boxes[i], boxes[j])));
}

/** Where each box goes so that the spaces between them are equal. The first and the last stay. */
export function spread(boxes: Box[], across: boolean): { x: number; y: number }[] {
  const start = (b: Box) => (across ? b.x : b.y);
  const size = (b: Box) => (across ? b.width : b.height);
  const order = boxes.map((_, i) => i).sort((a, b) => start(boxes[a]) - start(boxes[b]));
  const [first, last] = [boxes[order[0]], boxes[order[order.length - 1]]];
  const between = order.slice(1, -1);
  const room = start(last) - (start(first) + size(first)) - between.reduce((n, i) => n + size(boxes[i]), 0);
  const gap = room / (order.length - 1);
  const out = boxes.map((b) => ({ x: b.x, y: b.y }));
  let at = start(first) + size(first) + gap;
  for (const i of between) {
    out[i][across ? 'x' : 'y'] = at;
    at += size(boxes[i]) + gap;
  }
  return out;
}

/** The declarations that put a free part somewhere without its width changing. The part is left showing them. */
export function putAt(
  el: HTMLElement,
  old: string | null,
  base: Record<string, string>,
  x: number,
  y: number,
  spot: { width: number; room: number },
): Record<string, string> {
  const decls = { ...base, ...holdOn(x, y, spot.width, spot.room) };
  if (spot.width > spot.room + 0.5) delete decls['max-width'];
  preview(el, old, decls);
  if (Math.abs(el.offsetWidth - Math.round(spot.width)) > 1 && !base.width) {
    decls['box-sizing'] = 'border-box';
    decls.width = `${Math.ceil(spot.width * 100) / 100}px`;
    preview(el, old, decls);
  }
  return decls;
}

/**
 * The declarations that show a part somewhere else by so much, with everything around it staying where it is. A free part
 * is placed there; one in line gives with one side of the space around it what it takes with the other.
 * The part is left showing them.
 */
function shifted(el: HTMLElement, to: { x: number; y: number }, base: Record<string, string>): Record<string, string> {
  const old = el.getAttribute('style');
  const css = el.ownerDocument.defaultView!.getComputedStyle(el);
  const off = () => {
    const b = boxOf(el);
    return { x: to.x - b.x, y: to.y - b.y };
  };
  const near = (d: { x: number; y: number }) => Math.abs(d.x) < 0.1 && Math.abs(d.y) < 0.1;
  let d = off();
  if (near(d)) return base;
  if (isFree(el)) {
    const spot = freeSpot(el);
    let [x, y] = [spot.x, spot.y];
    let decls = base;
    for (let pass = 0; pass < 3 && !near(d); pass++) {
      [x, y] = [x + d.x / spot.scale, y + d.y / spot.scale];
      decls = putAt(el, old, base, x, y, spot);
      d = off();
    }
    return decls;
  }
  const of = (p: string) => parseFloat(css.getPropertyValue(p)) || 0;
  const margin = { l: of('margin-left'), r: of('margin-right'), t: of('margin-top'), b: of('margin-bottom') };
  const by = { x: 0, y: 0 };
  let decls: Record<string, string> = base;
  for (let pass = 0; pass < 3 && !near(d); pass++) {
    [by.x, by.y] = [by.x + d.x, by.y + d.y];
    decls = {
      ...base,
      ...(by.x ? { 'margin-left': pixels(margin.l + by.x), 'margin-right': pixels(margin.r - by.x) } : {}),
      ...(by.y ? { 'margin-top': pixels(margin.t + by.y), 'margin-bottom': pixels(margin.b - by.y) } : {}),
    };
    preview(el, old, decls);
    d = off();
  }
  if (Math.abs(d.x) < 0.5 && Math.abs(d.y) < 0.5) return decls;
  // margins that fold into each other, or that the box around it does not count: it is only drawn elsewhere
  preview(el, old, base);
  d = off();
  const has = css.position === 'relative' ? { x: of('left'), y: of('top') } : { x: 0, y: 0 };
  decls = { ...base, position: 'relative', left: pixels(has.x + d.x), top: pixels(has.y + d.y) };
  preview(el, old, decls);
  return decls;
}

/** The declarations that put each part at its place, and with `sizes` at that size. Leaves the parts as they were. */
export function placed(
  els: HTMLElement[],
  to: { x: number; y: number; width?: number; height?: number }[],
): Record<string, string>[] {
  const olds = els.map((el) => el.getAttribute('style'));
  const out = els.map((): Record<string, string> => ({}));
  els.forEach((el, i) => {
    const b = boxOf(el);
    const { width, height } = to[i];
    if (width !== undefined && Math.abs(b.width - width) > 0.5) out[i].width = pixels(width);
    if (height !== undefined && Math.abs(b.height - height) > 0.5) out[i].height = pixels(height);
    if (out[i].width || out[i].height) {
      out[i]['box-sizing'] = 'border-box';
      if (!isFree(el)) out[i].flex = 'none';
      preview(el, olds[i], out[i]);
    }
  });
  // moving one may move another (they share a line), so all are looked at twice
  for (let pass = 0; pass < 2; pass++)
    els.forEach((el, i) => {
      out[i] = shifted(el, to[i], out[i]);
    });
  els.forEach((el, i) => restore(el, olds[i]));
  return out;
}

/** The start tag of the box a group is put in: it holds its parts the way the box around them did. */
export function groupTag(els: HTMLElement[]): string {
  const mark = `<div ${GROUP}=""`;
  if (els.every(isFree)) {
    const spots = els.map((el) => {
      const s = freeSpot(el);
      const b = boxOf(el);
      return { x: s.x, y: s.y, width: b.width / s.scale, height: b.height / s.scale };
    });
    const b = around(spots);
    return `${mark} style="position:absolute;left:${pixels(b.x)};top:${pixels(b.y)};width:${pixels(b.width)};height:${pixels(b.height)}">`;
  }
  const parent = els[0].parentElement!;
  const css = parent.ownerDocument.defaultView!.getComputedStyle(parent);
  const relative = els.some(isFree) ? 'position:relative;' : '';
  const row = sideBySide(parent, els) ?? false;
  if (/flex|grid/.test(css.display)) {
    const gap = (row ? css.columnGap : css.rowGap).replace('normal', '0px');
    const items = css.alignItems === 'normal' ? 'stretch' : css.alignItems;
    return `${mark} style="${relative}display:flex;flex-direction:${row ? 'row' : 'column'};gap:${gap};align-items:${items}${row ? ';min-width:0' : ''}">`;
  }
  return `${mark}${row ? ` style="${relative}display:inline-block"` : relative ? ` style="${relative}"` : ''}>`;
}
