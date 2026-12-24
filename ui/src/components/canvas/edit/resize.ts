/** Giving a part a new size by hand: the declarations that make it so, found by trying them on the part. */

/** A part is never made smaller than this. */
export const LEAST = 8;

export interface Resized {
  decls: Record<string, string>;
  /** It takes the whole width of the box it is in, whatever that is. */
  fills: boolean;
}

export interface Start {
  width: number;
  height: number;
  /** Screen pixels of the frame for each pixel of the part (a scaled parent). */
  scale: number;
  /** The width inside the box it is in, for a part in the flow. */
  room: number | null;
  inline: boolean;
  borderBox: boolean;
  /** What its padding and border add to `width` and `height`. */
  extraW: number;
  extraH: number;
  old: string | null;
  /** Declarations that turned out to be needed for a size to hold. */
  also: Record<string, string>;
}

/** Measure a part before it is resized. */
export function startSize(el: HTMLElement): Start {
  const view = el.ownerDocument.defaultView!;
  const cs = view.getComputedStyle(el);
  const n = (p: string) => parseFloat(cs.getPropertyValue(p)) || 0;
  const free = /absolute|fixed/.test(cs.position);
  const r = el.getBoundingClientRect();
  const scale = el.offsetWidth && Math.abs(r.width - el.offsetWidth) >= 1 ? r.width / el.offsetWidth : 1;
  // A tilted part's own size is not that of the box around it
  const tilted = cs.transform !== 'none' && !/^matrix\([^,]+, 0, 0,/.test(cs.transform);
  const parent = el.parentElement;
  let room: number | null = null;
  if (parent && !free) {
    const p = view.getComputedStyle(parent);
    room = parent.clientWidth - (parseFloat(p.paddingLeft) || 0) - (parseFloat(p.paddingRight) || 0);
    if (p.display.includes('grid') && p.gridTemplateColumns.split(' ').length > 1) room = null;
    else room -= n('margin-left') + n('margin-right');
  }
  return {
    width: scale === 1 && !tilted ? r.width : el.offsetWidth,
    height: scale === 1 && !tilted ? r.height : el.offsetHeight,
    scale: tilted ? 1 : scale,
    room,
    inline: cs.display === 'inline',
    borderBox: cs.boxSizing === 'border-box',
    extraW: n('padding-left') + n('padding-right') + n('border-left-width') + n('border-right-width'),
    extraH: n('padding-top') + n('padding-bottom') + n('border-top-width') + n('border-bottom-width'),
    old: el.getAttribute('style'),
    also: {},
  };
}

/** Put the own style of a part back. */
export function restore(el: HTMLElement, old: string | null): void {
  if (old === null) el.removeAttribute('style');
  else el.setAttribute('style', old);
}

/** Show declarations on a part without writing them down. */
export function preview(el: HTMLElement, old: string | null, decls: Record<string, string>): void {
  restore(el, old);
  for (const [p, v] of Object.entries(decls)) {
    const forced = /\s*!important$/.test(v);
    el.style.setProperty(p, v.replace(/\s*!important$/, ''), forced ? 'important' : '');
  }
}

/**
 * Show a part at a size and return the declarations that did it.
 * @param want - The size of its whole box in its own pixels; a side left out stays as it is.
 * @param forced - Every declaration wins over the page (a part the frame draws itself).
 */
export function sizeTo(
  el: HTMLElement,
  start: Start,
  want: { width?: number; height?: number },
  forced = false,
  snapRoom = 0,
): Resized {
  const fills = want.width !== undefined && start.room !== null && want.width >= start.room - snapRoom;
  const own = (whole: number, extra: number) =>
    `${Math.round((start.borderBox || forced ? whole : whole - extra) * 100) / 100}px`;
  const base: Record<string, string> = {};
  if (start.inline) base.display = 'inline-block';
  if (forced) base['box-sizing'] = 'border-box';
  if (want.width !== undefined) {
    if (fills) {
      if (!start.borderBox) base['box-sizing'] = 'border-box';
      base.width = '100%';
    } else base.width = own(Math.max(LEAST, want.width), start.extraW);
  }
  if (want.height !== undefined)
    base.height =
      fills && !start.borderBox
        ? `${Math.round(Math.max(LEAST, want.height) * 100) / 100}px`
        : own(Math.max(LEAST, want.height), start.extraH);
  const target = {
    width: fills ? start.room! : Math.max(LEAST, want.width ?? 0),
    height: Math.max(LEAST, want.height ?? 0),
  };
  const holds = () =>
    (want.width === undefined || Math.abs(el.offsetWidth - target.width) <= 1) &&
    (want.height === undefined || Math.abs(el.offsetHeight - target.height) <= 1);
  const all = () => {
    const d: Record<string, string> = { ...base, ...start.also };
    if ('!' in d) {
      delete d['!'];
      // the most and the least too: a rule may force those as well
      for (const p of ['width', 'height', 'max-width', 'min-width', 'max-height', 'min-height'])
        if (d[p]) d[p] += ' !important';
    }
    return d;
  };
  const show = () => {
    const d = all();
    preview(
      el,
      start.old,
      forced
        ? Object.fromEntries(Object.entries(d).map(([p, v]) => [p, `${v.replace(' !important', '')} !important`]))
        : d,
    );
  };
  show();
  // What may stand in the way of a size, one after the other; what did not help is left out again
  const tries: Record<string, string>[] = [
    { flex: 'none' },
    ...(want.width !== undefined ? [{ 'max-width': 'none' }, { 'min-width': '0' }] : []),
    ...(want.height !== undefined ? [{ 'max-height': 'none' }, { 'min-height': '0' }] : []),
    // the mark for `!important` on the size, over a rule of the page that has it
    { '!': '' },
  ];
  if (!holds()) {
    const before = start.also;
    let added = { ...before };
    for (const t of tries) {
      if (Object.keys(t).every((k) => k in added)) continue;
      added = { ...added, ...t };
      start.also = added;
      show();
      if (holds()) break;
    }
    if (holds()) {
      for (const k of Object.keys(added).filter((k) => !(k in before))) {
        const { [k]: _one, ...rest } = start.also;
        const had = start.also;
        start.also = rest;
        show();
        if (!holds()) start.also = had;
      }
      show();
    } else {
      // Its own words are wider than that: the size is still what was asked for
      start.also = before;
      show();
    }
  }
  return { decls: all(), fills };
}
