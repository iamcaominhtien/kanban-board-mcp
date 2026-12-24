/** Where things are: selection boxes over a zoomed frame, where a dragged item lands, and taking one out of the flow. */

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * The selection box of an element, in the coordinates of the page that holds the frame.
 * @param frame - The frame's own box there (no border or padding).
 * @param el - The element's `getBoundingClientRect()` inside the frame, which already counts scroll and transforms.
 * @param zoom - 1 is the frame's own size.
 */
export function overlayBox(frame: { x: number; y: number }, el: Box, zoom: number): Box {
  return { x: frame.x + el.x * zoom, y: frame.y + el.y * zoom, width: el.width * zoom, height: el.height * zoom };
}

/**
 * The place a dragged item takes among its neighbours, for a row, a column, a wrapped row or a grid.
 * @param others - The boxes of the other children, in document order.
 * @param point - Where the pointer is, in the same coordinates.
 * @param across - Whether the items stand side by side; found from the boxes when it is left out, which cannot tell
 * when there is only one.
 */
export function dropIndex(others: Box[], point: { x: number; y: number }, across?: boolean): number {
  const sharesLine = (a: Box, b: Box) => a.y < b.y + b.height - 1 && b.y < a.y + a.height - 1;
  const inLines = across ?? others.some((a, i) => others.some((b, j) => i !== j && sharesLine(a, b)));
  let index = 0;
  for (const r of others) {
    // In a single column the middle decides; where items share lines, the line comes first, then the middle across
    const before = inLines
      ? point.y >= r.y + r.height || (point.y >= r.y && point.x > r.x + r.width / 2)
      : point.y > r.y + r.height / 2;
    if (before) index++;
  }
  return index;
}

/**
 * The declarations that take `el` out of the flow without it moving on the screen. They are tried on the element and
 * corrected by what is measured, so padding, margins and transformed parents are accounted for; the element is left as
 * it was.
 */
export function detachStyle(el: HTMLElement): Record<string, string> {
  const before = el.getBoundingClientRect();
  const old = el.getAttribute('style');
  // `offsetWidth` is a whole number: a word rounded down to it would wrap. A scaled parent leaves only that to go by.
  const exact = (shown: number, whole: number) => (Math.abs(shown - whole) < 1 ? Math.ceil(shown * 100) / 100 : whole);
  const style: Record<string, string> = {
    position: 'absolute',
    left: `${el.offsetLeft}px`,
    top: `${el.offsetTop}px`,
    margin: '0',
    width: `${exact(before.width, el.offsetWidth)}px`,
    height: `${exact(before.height, el.offsetHeight)}px`,
    'box-sizing': 'border-box',
  };
  for (const [k, v] of Object.entries(style)) el.style.setProperty(k, v);
  // Screen pixels per page pixel of this element (a scaled parent)
  const wide = el.offsetWidth ? el.getBoundingClientRect().width / el.offsetWidth : 1;
  const scale = Math.abs(before.width - el.offsetWidth) < 1 ? 1 : wide;
  for (let pass = 0; pass < 2; pass++) {
    const now = el.getBoundingClientRect();
    const dx = (before.x - now.x) / scale;
    const dy = (before.y - now.y) / scale;
    if (Math.abs(dx) < 0.1 && Math.abs(dy) < 0.1) break;
    style.left = `${Math.round((parseFloat(style.left) + dx) * 100) / 100}px`;
    style.top = `${Math.round((parseFloat(style.top) + dy) * 100) / 100}px`;
    el.style.left = style.left;
    el.style.top = style.top;
  }
  if (old === null) el.removeAttribute('style');
  else el.setAttribute('style', old);
  return style;
}

/**
 * How a flex or grid box shows its children compared with the order they are written in. `null` when something else
 * places them (`order`, a grid area, `wrap-reverse`), so that moving them in the page would not move them on screen.
 */
export function screenOrder(parent: Element): 'written' | 'reversed' | null {
  const view = parent.ownerDocument.defaultView!;
  const box = view.getComputedStyle(parent);
  if (box.flexWrap === 'wrap-reverse') return null;
  const placed = Array.from(parent.children).some((child) => {
    const c = view.getComputedStyle(child);
    return (
      (c.order || '0') !== '0' ||
      [c.gridRowStart, c.gridColumnStart].some((v) => !!v && v !== 'auto' && !v.startsWith('span'))
    );
  });
  if (placed) return null;
  return box.display.includes('flex') && box.flexDirection.endsWith('-reverse') ? 'reversed' : 'written';
}
