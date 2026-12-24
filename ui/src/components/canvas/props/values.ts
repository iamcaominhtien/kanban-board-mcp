/** What the Properties tab reads from the parts that are selected, and how a typed value is written on them. */
import { putAt, type Decls } from '../edit/arrange';
import { originOf, sharedColourIn, type Rule } from '../edit/cascade';
import { isFree, sideBySide } from '../edit/drop';
import { freeSpot } from '../edit/place';
import { restore, sizeTo, startSize } from '../edit/resize';
import { MIXED, type Shown } from './Fields';

/** The computed style of an element, in the window it stands in. */
export const cssOf = (el: Element) => el.ownerDocument.defaultView!.getComputedStyle(el);
/** One value when all parts have the same, `MIXED` when not. */
export function common<T extends string | number | boolean>(
  els: HTMLElement[],
  read: (el: HTMLElement) => T,
): Shown<T> {
  if (!els.length) return null;
  const first = read(els[0]);
  return els.every((el) => read(el) === first) ? first : MIXED;
}
const round = (n: number) => Math.round(n * 100) / 100;
/** A length in pixels as the browser gives it; `0` for `auto` and `normal`. */
export const px = (el: Element, prop: string) => round(parseFloat(cssOf(el).getPropertyValue(prop)) || 0);

/** The size of a part on its own, in whole pixels: not that of the room it takes when it is turned or zoomed. */
export function sizeSeen(el: HTMLElement): { width: number; height: number } {
  const r = el.getBoundingClientRect();
  const straight =
    el.offsetWidth === undefined ||
    (Math.abs(r.width - el.offsetWidth) < 1 && Math.abs(r.height - el.offsetHeight) < 1);
  const { width, height } = straight ? r : { width: el.offsetWidth, height: el.offsetHeight };
  return { width: Math.round(width), height: Math.round(height) };
}

export const EDGES = ['top', 'right', 'bottom', 'left'] as const;
/** The sides of a part that have a border; all four when none has. */
export function edgesOf(el: HTMLElement): (typeof EDGES)[number][] {
  const has = (test: (e: string) => boolean) => EDGES.filter(test);
  const on = has((e) => px(el, `border-${e}-width`) > 0);
  if (on.length) return on;
  // made 0 wide a moment ago
  const styled = has((e) => !/none|hidden/.test(cssOf(el).getPropertyValue(`border-${e}-style`)));
  return styled.length ? styled : [...EDGES];
}
/** The declarations that change the border of a part on the sides that have one, and leave the other sides alone. */
export function borderTo(el: HTMLElement, what: 'width' | 'style' | 'color', value: string): Decls {
  const edges = edgesOf(el);
  if (edges.length < 4) return Object.fromEntries(edges.map((e) => [`border-${e}-${what}`, value]));
  const own = el.style.getPropertyValue(`border-${what}`)
    ? []
    : edges.filter((e) => el.style.getPropertyValue(`border-${e}-${what}`));
  // a side set by itself would win over the one for all
  return { ...Object.fromEntries(own.map((e) => [`border-${e}-${what}`, null])), [`border-${what}`]: value };
}

/** Where a part is, in what holds it. */
export function spotOf(el: HTMLElement): { x: number; y: number } {
  if (isFree(el)) {
    const s = freeSpot(el);
    return { x: Math.round(s.x), y: Math.round(s.y) };
  }
  const [b, p] = [el.getBoundingClientRect(), el.parentElement!.getBoundingClientRect()];
  return { x: Math.round(b.x - p.x), y: Math.round(b.y - p.y) };
}

/** The declarations that put a free part at a typed place. */
export function placeAt(el: HTMLElement, to: { x?: number; y?: number }): Decls {
  const old = el.getAttribute('style');
  const spot = freeSpot(el);
  const decls = putAt(el, old, {}, to.x ?? spot.x, to.y ?? spot.y, spot);
  restore(el, old);
  return decls;
}

const plainly = (decls: Record<string, string>) =>
  Object.fromEntries(Object.entries(decls).map(([p, v]) => [p, v.replace(/\s*!important$/, '')]));

/** The declarations that give a part a typed size. A rule of the frame that is in the way is not pushed aside. */
export function sizeOf(el: HTMLElement, want: { width?: number; height?: number }): Decls {
  if (!(el instanceof el.ownerDocument.defaultView!.HTMLElement))
    return Object.fromEntries(Object.entries(want).map(([p, v]) => [p, `${v}px`]));
  const start = startSize(el);
  const { decls } = sizeTo(el, start, want);
  restore(el, start.old);
  return plainly(decls);
}

export type Way = 'fixed' | 'fill' | 'fit';
const inRow = (el: HTMLElement) => {
  const p = cssOf(el.parentElement!);
  return p.display.includes('flex') ? !p.flexDirection.startsWith('column') : null;
};

/** Whether a side of a part is a number, the room there is, or what is in it. */
export function wayOf(el: HTMLElement, side: 'width' | 'height', rules: Rule[]): Way {
  const css = cssOf(el);
  const row = inRow(el);
  const along = side === 'width' ? row === true : row === false;
  const across = side === 'width' ? row === false : row === true;
  if (!isFree(el) && along && parseFloat(css.flexGrow) > 0) return 'fill';
  const said = originOf(el, side, rules);
  const set = said?.value.replace(/\s*!important$/, '') ?? 'auto';
  if (/^(100%|stretch|-webkit-fill-available|-moz-available|100d?v[wh])$/.test(set)) return 'fill';
  if (/content/.test(set)) return 'fit';
  if (set !== 'auto' && set !== 'initial') return 'fixed';
  const picture = /^(img|svg)$/.test(el.localName);
  if (across && !isFree(el) && !picture) {
    const how = css.alignSelf === 'auto' ? cssOf(el.parentElement!).alignItems : css.alignSelf;
    return /stretch|normal/.test(how) ? 'fill' : 'fit';
  }
  if (isFree(el) || picture || /^(input|select|textarea|button|table)$/.test(el.localName))
    // a picture has the size of its file, unless its tag gives one
    return picture && !said && (el.localName === 'svg' || el.hasAttribute(side)) ? 'fixed' : 'fit';
  if (side === 'height' || along) return 'fit';
  return /^(block|flex|grid|list-item|flow-root)$/.test(css.display) ? 'fill' : 'fit';
}

/** The declarations for "Fixed", "Fill" and "Fit content". */
export function wayTo(el: HTMLElement, side: 'width' | 'height', way: Way): Decls {
  const row = inRow(el);
  const along = !isFree(el) && (side === 'width' ? row === true : row === false);
  const least = side === 'width' ? 'min-width' : 'min-height';
  const inline: Decls = cssOf(el).display === 'inline' ? { display: 'inline-block' } : {};
  if (way === 'fixed') {
    const size = side === 'width' ? el.offsetWidth : el.offsetHeight;
    const border: Decls = cssOf(el).boxSizing === 'border-box' ? {} : { 'box-sizing': 'border-box' };
    return { ...inline, ...border, [side]: `${size}px`, ...(along ? { flex: 'none' } : {}) };
  }
  if (way === 'fill') {
    if (along) return { flex: '1 1 0', [least]: '0', [side]: 'auto' };
    if (side === 'height' && row) return { height: 'auto', 'align-self': 'stretch' };
    return { ...inline, 'box-sizing': 'border-box', [side]: '100%' };
  }
  return {
    ...inline,
    [side]: side === 'width' ? 'fit-content' : 'auto',
    ...(along ? { flex: 'none' } : {}),
    ...(side === 'height' && row ? { 'align-self': 'flex-start' } : {}),
  };
}

export type Flow = 'column' | 'row' | 'wrap';
/** How a box arranges what is in it; `null` when it does not. */
export function flowOf(el: HTMLElement): Flow | 'grid' | null {
  const css = cssOf(el);
  if (css.display.includes('grid')) return 'grid';
  if (!css.display.includes('flex')) return null;
  return css.flexDirection.startsWith('column') ? 'column' : css.flexWrap === 'nowrap' ? 'row' : 'wrap';
}
/** What makes a box arrange its contents this way. */
export const flowTo = (flow: Flow): Decls => ({
  'flex-direction': flow === 'column' ? 'column' : 'row',
  'flex-wrap': flow === 'wrap' ? 'wrap' : 'nowrap',
});

/** Turn "Arrange the contents" on: things keep standing the way they stand. */
export function arrangeOn(el: HTMLElement): Decls {
  const kids = Array.from(el.children) as HTMLElement[];
  const row = kids.length > 1 && (sideBySide(el, kids) ?? false);
  return { display: 'flex', 'flex-direction': row ? 'row' : 'column', 'flex-wrap': 'nowrap' };
}

const ENDS = ['start', 'center', 'end'] as const;
const endOf = (v: string) => (/center/.test(v) ? 1 : /end|right|bottom/.test(v) ? 2 : 0);
/** Which of the nine places the contents stand at: `[across, down]`, each 0 to 2. */
export function cornerOf(el: HTMLElement): [number, number] {
  const css = cssOf(el);
  const [main, cross] = [endOf(css.justifyContent), endOf(css.alignItems)];
  return css.display.includes('flex') && css.flexDirection.startsWith('column') ? [cross, main] : [main, cross];
}
/** What puts the contents of a box at one of nine places: `across` and `down` are 0, 1 or 2. */
export function cornerTo(el: HTMLElement, across: number, down: number): Decls {
  const css = cssOf(el);
  const column = css.display.includes('flex') && css.flexDirection.startsWith('column');
  const word = (i: number) => (ENDS[i] === 'center' ? 'center' : `flex-${ENDS[i]}`);
  return { 'justify-content': word(column ? down : across), 'align-items': word(column ? across : down) };
}

/** The declarations a fill is set with: over a written `background` that is only a colour, else beside it. */
export function fillTo(el: HTMLElement, css: string): Decls {
  if (cssOf(el).backgroundImage !== 'none') return { 'background-color': null, background: css };
  return el.style.getPropertyValue('background') ? { background: css } : { 'background-color': css };
}

/** The colour of a property, and the shared one it is taken from. */
export function colourAt(el: HTMLElement, prop: string, rules: Rule[], names: Set<string>) {
  // the colour of words comes from what holds them when they have none of their own
  let from: Element | null = el;
  while (prop === 'color' && from?.parentElement && !originOf(from as HTMLElement, prop, rules))
    from = from.parentElement;
  const name = sharedColourIn(originOf((from ?? el) as HTMLElement, prop, rules)?.value);
  const picture = prop === 'background-color' && cssOf(el).backgroundImage !== 'none';
  return {
    seen: picture ? ('other' as const) : cssOf(el).getPropertyValue(prop),
    shared: name && names.has(name) && !picture ? name : null,
  };
}

/** The shapes an icon is drawn with. */
export const SHAPES = 'path,circle,ellipse,rect,line,polyline,polygon';
/** What gives an icon its colour: which parts, which property of them, and whether it is drawn in lines. */
export function paintOf(svg: Element): { on: Element[]; prop: 'fill' | 'stroke' | 'color'; lines: boolean } {
  const shapes = Array.from(svg.querySelectorAll(SHAPES)).filter((s) => !s.closest('defs,clipPath,mask'));
  const first = shapes[0] ?? svg;
  const prop = cssOf(first).stroke !== 'none' ? 'stroke' : 'fill';
  const lines = prop === 'stroke';
  const seen = (x: Element) => cssOf(x).getPropertyValue(prop);
  const own = (x: Element) => (x as SVGElement).style.getPropertyValue(prop) || x.getAttribute(prop);
  if (first === svg || (!own(first) && seen(first) === seen(svg))) return { on: [svg], prop, lines };
  // it takes the colour of the words around it
  if (/^currentcolor$/i.test(own(first) ?? '')) return { on: [svg], prop: 'color', lines };
  return { on: shapes.filter((s) => seen(s) === seen(first)), prop, lines };
}

export const SHADOWS = [
  { id: 'none', label: 'None' },
  { id: '0 2px 8px rgba(28, 38, 32, 0.16)', label: 'Soft' },
  { id: '0 6px 18px rgba(28, 38, 32, 0.22)', label: 'Medium' },
  { id: '0 14px 36px rgba(28, 38, 32, 0.3)', label: 'Strong' },
];
const bare = (s: string) =>
  s
    .replace(/(\d)px/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
/** The shadow of a part as one of the choices, else as it is. */
export function shadowOf(el: HTMLElement): string {
  const seen = cssOf(el).boxShadow;
  const found = SHADOWS.find((s) => {
    const m = /^(.*?) (rgba\(.*\))$/.exec(s.id);
    return m ? bare(seen) === `${m[2]} ${bare(m[1])} 0` : seen === s.id;
  });
  return found?.id ?? 'other';
}

/** The first font of a list, without its quotes. */
export const firstFont = (list: string) => list.split(',')[0].replace(/['"]/g, '').trim();

/** Rules of a part's own that no field of the panel shows. */
const SHOWN_ELSEWHERE =
  /^(position|left|top|right|bottom|inset.*|width|height|margin.*|padding.*|display|flex.*|gap|row-gap|column-gap|justify-content|align-items|align-self|background|background-color|border.*|box-shadow|box-sizing|font|font-(family|size|weight|style|variant.*|stretch|kerning|feature-settings|optical-sizing|size-adjust|language-override|palette|variation-settings|synthesis.*)|line-height|letter-spacing|color|text-align)$/;
/** The declarations of an element's own that no field shows, for the box under "Advanced". */
export function extraOf(el: HTMLElement): Map<string, string> {
  const out = new Map<string, string>();
  for (const p of declared(el.style)) if (!SHOWN_ELSEWHERE.test(p)) out.set(p, ruleOf(el.style, p));
  return out;
}
const ruleOf = (s: CSSStyleDeclaration, p: string) =>
  s.getPropertyValue(p) + (s.getPropertyPriority(p) ? ' !important' : '');
/** The names in a style as it is written, shorthands as themselves. */
const declared = (s: CSSStyleDeclaration) =>
  [...s.cssText.matchAll(/(?:^|;)\s*([-\w]+)\s*:/g)].map((m) => m[1]).filter((p) => s.getPropertyValue(p));

/** What changes when the extra rules are typed anew; `null` when nothing in it can be read. */
export function extraTo(el: HTMLElement, typed: string): Decls | null {
  const was = extraOf(el);
  const trial = el.ownerDocument.createElement('i');
  trial.style.cssText = typed;
  const now = declared(trial.style);
  if (typed.trim() && now.length < typed.split(';').filter((x) => x.trim()).length) return null;
  const out: Decls = {};
  for (const p of was.keys()) if (!now.includes(p)) out[p] = null;
  for (const p of now) if (ruleOf(trial.style, p) !== was.get(p)) out[p] = ruleOf(trial.style, p);
  return out;
}

/** The line a part draws. */
export interface Line {
  thick: number;
  style: 'solid' | 'dashed' | 'dotted';
  down: boolean;
  length: number;
}
/** How a line is drawn now. */
export function lineOf(el: HTMLElement): Line & { colour: string } {
  const css = cssOf(el);
  const [w, h] = [el.offsetWidth, el.offsetHeight];
  const down = h > w;
  const edge = down ? 'left' : 'top';
  const wide = parseFloat(css.getPropertyValue(`border-${edge}-width`)) || 0;
  const drawn = wide > 0 && (down ? el.clientWidth : el.clientHeight) < 1;
  const style = css.getPropertyValue(`border-${edge}-style`);
  return {
    thick: Math.max(1, Math.round(drawn ? (down ? w : h) : down ? w : h)),
    style: drawn && /^(dashed|dotted)$/.test(style) ? (style as 'dashed') : 'solid',
    down,
    length: Math.round(Math.max(w, h)),
    colour: drawn ? `border-${edge}-color` : 'background-color',
  };
}
/** What draws a line another way. */
export function lineTo(el: HTMLElement, part: Partial<Line>): Decls {
  const was = lineOf(el);
  const now = { ...was, ...part };
  const colour = cssOf(el).getPropertyValue(was.colour);
  const [long, thin] = now.down ? ['height', 'width'] : ['width', 'height'];
  const size: Decls =
    now.down !== was.down || part.length !== undefined
      ? { [long]: `${now.length}px`, flex: 'none', ...(now.down ? {} : { 'max-width': '100%' }) }
      : {};
  if (now.style === 'solid') return { ...size, [thin]: `${now.thick}px`, border: '0', background: colour };
  return {
    ...size,
    [thin]: '0',
    background: 'none',
    border: '0',
    [now.down ? 'border-left' : 'border-top']: `${now.thick}px ${now.style} ${colour}`,
    [now.down ? 'border-top' : 'border-left']: null,
  };
}
