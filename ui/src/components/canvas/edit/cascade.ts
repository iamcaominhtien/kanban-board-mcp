/** Which declaration gives an element a value, and which elements take a value from a shared style. */

/** Where a value comes from. */
export interface Origin {
  /** As it is written, such as `var(--accent)`. */
  value: string;
  /** On the element itself, not in a rule. */
  own: boolean;
}

type Weight = [number, number, number];
const more = (a: Weight, b: Weight) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

/** The weight of one selector (no commas outside brackets), close enough for the pages people make. */
export function weightOf(selector: string): Weight {
  let rest = selector;
  const total: Weight = [0, 0, 0];
  // the arguments of :is, :not and :has count as their heaviest one, those of :where as nothing
  const inner = /:(is|not|has|where|matches)\(((?:[^()]|\([^()]*\))*)\)/;
  for (let m = inner.exec(rest); m; m = inner.exec(rest)) {
    if (m[1] !== 'where') {
      const top = cut(m[2]).map(weightOf).sort(more).pop() ?? [0, 0, 0];
      top.forEach((n, i) => (total[i] += n));
    }
    rest = rest.slice(0, m.index) + rest.slice(m.index + m[0].length);
  }
  const count = (re: RegExp, i: number) => {
    total[i] += rest.match(re)?.length ?? 0;
    rest = rest.replace(re, ' ');
  };
  count(/\[[^\]]*\]/g, 1);
  count(/#[\w-]+/g, 0);
  count(/\.[\w-]+/g, 1);
  count(/::[\w-]+(\([^)]*\))?/g, 2);
  count(/:[\w-]+(\([^)]*\))?/g, 1);
  count(/[a-z][\w-]*/gi, 2);
  return total;
}

/** A selector list, cut at its own commas. */
function cut(list: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < list.length; i++) {
    if (list[i] === '(' || list[i] === '[') depth++;
    else if (list[i] === ')' || list[i] === ']') depth--;
    else if (list[i] === ',' && !depth) {
      out.push(list.slice(from, i));
      from = i + 1;
    }
  }
  return [...out, list.slice(from)].map((s) => s.trim()).filter(Boolean);
}

/** One rule of a page that may set a value. */
export interface Rule {
  selectors: string[];
  style: CSSStyleDeclaration;
}

/** The rules of some stylesheets that hold at this width, in their order. */
export function rulesOf(sheets: Iterable<CSSStyleSheet>, matches: (media: string) => boolean): Rule[] {
  const out: Rule[] = [];
  const walk = (rules: CSSRuleList, outer: string | null) => {
    for (const rule of Array.from(rules)) {
      const media = (rule as CSSMediaRule).media;
      if (media && !matches(media.mediaText)) continue;
      const { selectorText, style } = rule as CSSStyleRule;
      let selector: string | null = selectorText ?? null;
      if (selector && outer)
        selector = selector.includes('&') ? selector.replace(/&/g, `:is(${outer})`) : `:is(${outer}) ${selector}`;
      if (selector && style?.length) out.push({ selectors: cut(selector), style });
      const inner = (rule as CSSGroupingRule).cssRules;
      if (inner?.length) walk(inner, selector ?? outer);
    }
  };
  for (const sheet of sheets) {
    try {
      walk(sheet.cssRules, null);
    } catch {
      // another site's stylesheet cannot be read
    }
  }
  return out;
}

/** The rules of a page on screen. */
export const rulesIn = (doc: Document): Rule[] =>
  rulesOf(
    [...Array.from(doc.styleSheets), ...(doc.adoptedStyleSheets ?? [])],
    (m) => doc.defaultView?.matchMedia?.(m).matches ?? true,
  );

/** A value, and the shorthands that set it as one of several. */
export const WIDER: Record<string, string[]> = {
  'background-color': ['background'],
  'background-image': ['background'],
  'border-top-color': ['border-color', 'border-top', 'border'],
  'border-right-color': ['border-color', 'border-right', 'border'],
  'border-bottom-color': ['border-color', 'border-bottom', 'border'],
  'border-left-color': ['border-color', 'border-left', 'border'],
  'border-top-width': ['border-width', 'border-top', 'border'],
  'border-top-style': ['border-style', 'border-top', 'border'],
  'border-top-left-radius': ['border-radius'],
  'font-family': ['font'],
  'font-size': ['font'],
  'font-weight': ['font'],
  'line-height': ['font'],
  'flex-grow': ['flex'],
  'flex-basis': ['flex'],
  'align-items': ['place-items'],
  left: ['inset'],
  top: ['inset'],
  'padding-top': ['padding'],
  'padding-right': ['padding'],
  'padding-bottom': ['padding'],
  'padding-left': ['padding'],
  'margin-top': ['margin'],
  'margin-right': ['margin'],
  'margin-bottom': ['margin'],
  'margin-left': ['margin'],
  'row-gap': ['gap'],
  'column-gap': ['gap'],
  'border-top-right-radius': ['border-radius'],
  'border-bottom-right-radius': ['border-radius'],
  'border-bottom-left-radius': ['border-radius'],
  'border-right-width': ['border-width', 'border-right', 'border'],
  'border-right-style': ['border-style', 'border-right', 'border'],
  'border-bottom-width': ['border-width', 'border-bottom', 'border'],
  'border-bottom-style': ['border-style', 'border-bottom', 'border'],
  'border-left-width': ['border-width', 'border-left', 'border'],
  'border-left-style': ['border-style', 'border-left', 'border'],
};

/** What a declaration list says about a property, also through a shorthand with `var()` in it. */
function said(style: CSSStyleDeclaration, prop: string): { value: string; forced: boolean } | null {
  let found: { value: string; forced: boolean; at: number } | null = null;
  const names = Array.from(style);
  for (const p of [prop, ...(WIDER[prop] ?? [])]) {
    const value = style.getPropertyValue(p).trim();
    if (!value) continue;
    const at = Math.max(names.lastIndexOf(p), 0);
    if (!found || p === prop || at > found.at)
      found = { value, forced: style.getPropertyPriority(p) === 'important', at };
    if (p === prop) break;
  }
  return found;
}

/** The declaration that gives `el` its `prop`, or `null` when none does (it is inherited, or the browser's own). */
export function originOf(el: Element, prop: string, rules: Rule[]): Origin | null {
  let best: { value: string; forced: boolean; weight: Weight } | null = null;
  for (const r of rules) {
    const s = said(r.style, prop);
    if (!s || (best?.forced && !s.forced)) continue;
    for (const selector of r.selectors) {
      let hit = false;
      try {
        hit = el.matches(selector);
      } catch {
        // a selector this browser cannot test
      }
      if (!hit) continue;
      const weight = weightOf(selector);
      if (!best || (s.forced && !best.forced) || more(weight, best.weight) >= 0) best = { ...s, weight };
    }
  }
  const own = 'style' in el ? said((el as HTMLElement).style, prop) : null;
  if (own && (own.forced || !best?.forced)) return { value: own.value, own: true };
  return best && { value: best.value, own: false };
}

/** The shared style that is the whole of a value (with or without what stands in for it), or `null`. */
export function sharedIn(value: string | null | undefined): string | null {
  const m = /^var\(\s*(--[\w-]+)\s*(,.*)?\)$/s.exec(value?.trim() ?? '');
  if (!m) return null;
  let depth = 0;
  for (const c of m[2] ?? '') {
    if (c === '(') depth++;
    else if (c === ')' && --depth < 0) return null; // another one stands behind it
  }
  return m[1];
}

/** The shared colour of a value that says more than a colour, such as `1px solid var(--line)`, if it has just one. */
export function sharedColourIn(value: string | null | undefined): string | null {
  const parts = words(value?.trim() ?? '');
  const held = parts.filter((p) => p.includes('var('));
  return held.length === 1 ? sharedIn(held[0]) : null;
}

/** A value cut at its own spaces, those in brackets aside. */
const words = (value: string) => value.match(/(?:[^\s()]|\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\))+/g) ?? [];

/** The properties a colour stands in. */
export const COLOUR_PROPS = [
  'background-color',
  'color',
  'border-top-color',
  'border-right-color',
  'border-bottom-color',
  'border-left-color',
  'fill',
  'stroke',
];

/** The properties a declaration list names, shorthands as they are written, with what it says of each. */
const DECLARED = /(?:^|;)\s*([\w-]+)\s*:\s*([^;]*)/g;

/**
 * The elements of a page that take a value from the shared style `name`, whatever property it stands in.
 * @param props - Properties looked at one by one, also where a shorthand sets them (the colours for a colour).
 */
export function usersOf(doc: Document, name: string, props: string[], rules: Rule[]): Element[] {
  if (!doc.body) return [];
  const uses = (v: string) => new RegExp(`var\\(\\s*${name}(?![\\w-])`).test(v);
  const known = new Set(props.flatMap((p) => [p, ...(WIDER[p] ?? [])]));
  const others = (css: string) =>
    [...css.matchAll(DECLARED)].filter((m) => uses(m[2]) && !known.has(m[1])).map((m) => m[1]);
  // only rules and styles that speak of it can win for it, so most elements are passed by
  const speak = rules.filter((r) => uses(r.style.cssText)).map((r) => ({ r, more: others(r.style.cssText) }));
  return [doc.body, ...Array.from(doc.body.querySelectorAll('*'))].filter((el) => {
    if (el.matches('script, style, template, [data-kb-ghost], [data-kb-ghost] *')) return false;
    const own = el.getAttribute('style') ?? '';
    const near = speak.filter(({ r }) => {
      try {
        return el.matches(r.selectors.join(','));
      } catch {
        return false;
      }
    });
    if (!near.length && !uses(own)) return false;
    const looked = new Set([...props, ...near.flatMap((n) => n.more), ...(uses(own) ? others(own) : [])]);
    return [...looked].some((p) => uses(originOf(el, p, rules)?.value ?? ''));
  });
}

/** A page that is not on screen, with the rules it would have at `width`. */
export function pageRules(source: string, width: number): { doc: Document; rules: Rule[] } {
  const doc = new DOMParser().parseFromString(source, 'text/html');
  const sheets = Array.from(doc.querySelectorAll('style')).flatMap((el) => {
    try {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(el.textContent ?? '');
      return [sheet];
    } catch {
      return el.sheet ? [el.sheet] : [];
    }
  });
  const holds = (media: string) => {
    const least = /min-width:\s*([\d.]+)px/.exec(media);
    const most = /max-width:\s*([\d.]+)px/.exec(media);
    return !/print/.test(media) && (!least || width >= Number(least[1])) && (!most || width <= Number(most[1]));
  };
  return { doc, rules: rulesOf(sheets, holds) };
}
