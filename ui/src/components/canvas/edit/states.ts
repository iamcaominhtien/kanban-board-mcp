/**
 * The looks a component takes while it is pointed at, pressed or focused. A copy carries its look on its own elements,
 * so what the frame's rules say about these states goes with the component: the server adds these rules to every frame.
 */
import { rulesIn } from './cascade';

/** Marks the part of a component's `css` that holds these rules. */
export const STATES = '/*kb-states*/';

const COMPONENT = 'data-kb-component';
const PART = 'data-kb-part';
const STATE = /:(?:hover|active|focus-visible|focus-within|focus)(?![\w-])/g;

/** The rules kept in a component's `css`, with their mark, or `''`. */
export const statesOf = (css: string): string => (css.includes(STATES) ? css.slice(css.indexOf(STATES)) : '');

/** A selector with its states taken out: what it names when nothing is pointed at. */
const still = (selector: string): string =>
  selector
    .replace(STATE, '\uE000')
    .replace(/(^|[\s>+~(,])\uE000+(?=$|[\s>+~),])/g, '$1*')
    .replace(/\uE000/g, '');

/** Where the compound that starts before `from` ends: at the next combinator outside brackets. */
function compoundEnd(selector: string, from: number): number {
  let depth = 0;
  for (let i = from; i < selector.length; i++) {
    const c = selector[i];
    if (c === '(' || c === '[') depth++;
    else if (c === ')' || c === ']') depth--;
    else if (!depth && /[\s>+~]/.test(c)) return i;
  }
  return selector.length;
}

/** The one compound of a selector that names a state, or `null` when it is not one this can carry over. */
function split(selector: string): { state: string; head: string; below: boolean } | null {
  const found = [...selector.matchAll(STATE)];
  if (!found.length) return null;
  const end = compoundEnd(selector, found[0].index);
  // a state inside brackets (`:not(:hover)`) or on two elements at once is left out
  let depth = 0;
  for (const c of selector.slice(0, found[0].index)) depth += c === '(' ? 1 : c === ')' ? -1 : 0;
  if (depth || found.some((m) => m.index >= end)) return null;
  const tail = selector.slice(end);
  if (/^\s*[+~]/.test(tail)) return null;
  return { state: found.map((m) => m[0]).join(''), head: selector.slice(0, end), below: !!tail.trim() };
}

const matches = (el: Element, selector: string) => {
  try {
    return el.matches(selector);
  } catch {
    return false;
  }
};

/** The declarations of a rule, cut at its own semicolons. */
const declarations = (css: string): [string, string][] =>
  (css.match(/(?:[^;"'()]|"[^"]*"|'[^']*'|\((?:[^()"']|"[^"]*"|'[^']*'|\([^()]*\))*\))+/g) ?? []).flatMap(
    (d): [string, string][] => {
      const at = d.indexOf(':');
      if (at < 0) return [];
      const value = d
        .slice(at + 1)
        .replace(/!\s*important\s*$/i, '')
        .trim();
      return value ? [[d.slice(0, at).trim(), value]] : [];
    },
  );

/** Where an element stands under `root`: the tags, each with its number among its like. */
function pathOf(root: Element, el: Element): string {
  const steps: string[] = [];
  for (let x = el; x !== root && x.parentElement; x = x.parentElement) {
    let n = 0;
    for (let b = x.previousElementSibling; b; b = b.previousElementSibling) if (b.localName === x.localName) n++;
    steps.unshift(`${x.localName}:${n}`);
  }
  return steps.join('/');
}

/**
 * The state rules of an element on screen, written for the copies of the component `tag`.
 * @param el - The element the component is made from, in the frame that draws it.
 * @param made - The component's markup, whose elements carry their names.
 * @param shared - Names of the canvas's shared values: every frame has these, other variables are written out.
 * @returns The rules after the `STATES` mark, or `''` when there are none.
 */
export function statesFrom(el: Element, made: Element, tag: string, shared: Set<string>): string {
  const win = el.ownerDocument.defaultView!;
  const names = new Map(
    [made, ...Array.from(made.querySelectorAll('*'))].map((x) => [pathOf(made, x), x.getAttribute(PART)]),
  );
  const root = `[${COMPONENT}="${tag}"]`;
  /** How a copy's rule names the element, or `null` for one the component does not have. */
  const naming = (x: Element): string | null => {
    if (x === el) return '';
    const part = names.get(pathOf(el, x));
    return part ? `[${PART}="${part}"]` : null;
  };
  const inside = [el, ...Array.from(el.querySelectorAll('*'))];
  const out: string[] = [];
  const moving = new Set<Element>();
  for (const rule of rulesIn(el.ownerDocument)) {
    for (const selector of rule.selectors) {
      // what the server added for copies is not the frame's own: see `statesOf`
      const at = selector.includes(COMPONENT) ? null : split(selector);
      if (!at) continue;
      for (const subject of inside) {
        if (!matches(subject, still(selector))) continue;
        let pointed: Element | null = subject;
        if (at.below) {
          const head = still(at.head);
          for (pointed = subject.parentElement; pointed && !matches(pointed, head); pointed = pointed.parentElement);
        }
        if (!pointed || !el.contains(pointed)) continue;
        const on = naming(pointed);
        const to = naming(subject);
        if (on === null || to === null) continue;
        const computed = win.getComputedStyle(subject);
        const body = declarations(rule.style.cssText)
          .map(([name, value]) => {
            const own = value.replace(/var\(\s*(--[\w-]+)\s*(?:,(?:[^()]|\([^()]*\))*)?\)/g, (whole, v: string) =>
              shared.has(v) ? whole : computed.getPropertyValue(v).trim() || whole,
            );
            // a file of this frame is not there in another
            return /url\((?!\s*["']?(?:data:|#|https?:))/i.test(own) ? '' : `${name}:${own}!important`;
          })
          .filter(Boolean)
          .join(';');
        if (!body) continue;
        const target = pointed === subject ? '' : ` ${to || root}`;
        const base = on ? `${root} ${on}` : root;
        out.push(`${base}${at.state}${target}{${body}}`);
        moving.add(subject);
      }
    }
  }
  // how it gets from one look to the other
  for (const x of moving) {
    const on = naming(x)!;
    const css = win.getComputedStyle(x);
    const duration = css.getPropertyValue('transition-duration');
    const transition = css.getPropertyValue('transition');
    if (transition && /[1-9]/.test(duration || transition))
      out.push(`${on ? `${root} ${on}` : root}{transition:${transition}!important}`);
  }
  return out.length ? `\n${STATES}\n${out.join('\n')}` : '';
}
