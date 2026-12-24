/**
 * The looks a component takes while it is pointed at, pressed or focused. A copy carries its look on its own elements,
 * so what the frame's rules say about these states goes with the component: the server adds these rules to every frame.
 */
import { rulesIn, weightOf, WIDER, type Rule } from './cascade';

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

/** The server cuts a longer `css` short, in the middle of a rule: whole rules are kept up to here. */
const MOST = 60_000;

interface Declaration {
  name: string;
  value: string;
  forced: boolean;
}

/** The declarations of a rule, cut at its own semicolons. */
const declarations = (css: string): Declaration[] =>
  (css.match(/(?:[^;"'()]|"[^"]*"|'[^']*'|\((?:[^()"']|"[^"]*"|'[^']*'|\([^()]*\))*\))+/g) ?? []).flatMap((d) => {
    const at = d.indexOf(':');
    if (at < 0) return [];
    const forced = /!\s*important\s*$/i.test(d);
    const value = d
      .slice(at + 1)
      .replace(/!\s*important\s*$/i, '')
      .trim();
    return value ? [{ name: d.slice(0, at).trim(), value, forced }] : [];
  });

/** Named like a part of a shorthand that does not set them. */
const APART = new Set([
  'outline-offset',
  'transform-origin',
  'transform-style',
  'transform-box',
  'border-collapse',
  'border-spacing',
  'color-scheme',
]);

/** Whether `name` is one of the things the shorthand `wide` sets. */
const partOf = (name: string, wide: string): boolean =>
  !APART.has(name) &&
  (!!WIDER[name]?.includes(wide) ||
    (name.endsWith('radius') ? wide === 'border-radius' && name !== wide : name.startsWith(`${wide}-`)));

type Weight = [number, number, number];
const heavier = (a: Weight, b: Weight) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

/**
 * What wins over one declaration of a state rule on this element: its own style, or a rule that holds at rest too and
 * weighs more. `null` when nothing of the declaration ever shows; else the parts of it that say otherwise, the winner
 * last, to be written after it.
 */
function overruled(el: Element, mine: Declaration, weight: Weight, order: number, rules: Rule[]): Declaration[] | null {
  const parts: { d: Declaration; rank: number[] }[] = [];
  /** Whether `other` takes the whole declaration away; a part of it that wins is kept in `parts`. */
  const takes = (other: Declaration, above: boolean, rank: number[]) => {
    if (other.forced === mine.forced ? !above : !other.forced) return false;
    if (other.name === mine.name || partOf(mine.name, other.name)) return true;
    if (partOf(other.name, mine.name)) parts.push({ d: other, rank: [Number(other.forced), ...rank] });
    return false;
  };
  const own = declarations(el.getAttribute('style') ?? '');
  if (own.some((d) => takes(d, true, [1]))) return null;
  const gone = rules.some((rule, i) =>
    rule.selectors.some((selector) => {
      if (selector.includes(COMPONENT) || selector.match(STATE) || !matches(el, selector)) return false;
      const theirs = weightOf(selector);
      const by = heavier(theirs, weight);
      return declarations(rule.style.cssText).some((d) =>
        takes(d, by > 0 || (by === 0 && i > order), [0, ...theirs, i]),
      );
    }),
  );
  if (gone) return null;
  const by = (a: number[], b: number[]) => a.reduce((found, n, i) => found || n - (b[i] ?? 0), 0);
  return parts.sort((a, b) => by(a.rank, b.rank)).map((p) => p.d);
}

/** One rule of a `STATES` block, which is written a rule to a line. */
interface Line {
  selector: string;
  declarations: Declaration[];
  text: string;
}
const linesOf = (css: string): Line[] =>
  statesOf(css)
    .split('\n')
    .flatMap((text) => {
      const open = text.indexOf('{');
      if (open < 0 || !text.endsWith('}')) return [];
      return [{ selector: text.slice(0, open), declarations: declarations(text.slice(open + 1, -1)), text }];
    });

/** The lines of a block, the whole ones that `most` characters hold. */
function fitted(lines: string[], most: number): string {
  let size = STATES.length + 2;
  const kept = lines.filter((line) => {
    if (size + line.length + 1 > most) return false;
    size += line.length + 1;
    return true;
  });
  return kept.length ? `\n${STATES}\n${kept.join('\n')}` : '';
}

/**
 * The state rules of a component taken anew: what the frame says now, over what the component had. A frame that says
 * nothing of a state, or only some of it, does not take the rest away. What it says comes last and in its own order.
 * @param room - How many characters the block may have.
 */
export function mergeStates(old: string, now: string, room = MOST): string {
  const fresh = linesOf(now);
  const said = new Set(fresh.flatMap((l) => l.declarations.map((d) => `${l.selector} ${d.name}`)));
  const kept = linesOf(old).flatMap((l) => {
    const rest = l.declarations.filter((d) => !said.has(`${l.selector} ${d.name}`));
    return rest.length ? [`${l.selector}{${rest.map((d) => `${d.name}:${d.value}!important`).join(';')}}`] : [];
  });
  return fitted([...kept, ...fresh.map((l) => l.text)], room);
}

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
  const out: { line: string; weight: Weight; forced: boolean }[] = [];
  const moving = new Set<Element>();
  const rules = rulesIn(el.ownerDocument);
  rules.forEach((rule, order) => {
    for (const selector of rule.selectors) {
      // what the server added for copies is not the frame's own: see `mergeStates`
      const at = selector.includes(COMPONENT) ? null : split(selector);
      if (!at) continue;
      const weight = weightOf(selector);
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
        const written = ({ name, value }: Declaration): string[] => {
          const own = value.replace(/var\(\s*(--[\w-]+)\s*(?:,(?:[^()]|\([^()]*\))*)?\)/g, (whole, v: string) =>
            shared.has(v) ? whole : computed.getPropertyValue(v).trim() || whole,
          );
          // a file of this frame is not there in another
          return /url\((?!\s*["']?(?:data:|#|https?:))/i.test(own) ? [] : [`${name}:${own}!important`];
        };
        const target = pointed === subject ? '' : ` ${to || root}`;
        const base = on ? `${root} ${on}` : root;
        for (const forced of [false, true]) {
          const body = declarations(rule.style.cssText)
            .filter((d) => d.forced === forced)
            .flatMap((d) => {
              const parts = overruled(subject, d, weight, order, rules);
              const said = parts ? [d, ...parts].map(written) : [];
              // a part that cannot be said (a file of this frame) would be lost under the rest: all of it stays behind
              return said.every((w) => w.length) ? said.flat() : [];
            })
            .join(';');
          if (!body) continue;
          out.push({ line: `${base}${at.state}${target}{${body}}`, weight, forced });
          moving.add(subject);
        }
      }
    }
  });
  // every declaration is written as `!important`, so what was forced, then what weighed more, comes later
  const lines = out
    .sort((a, b) => Number(a.forced) - Number(b.forced) || heavier(a.weight, b.weight))
    .map((r) => r.line);
  // how it gets from one look to the other
  for (const x of moving) {
    const on = naming(x)!;
    const css = win.getComputedStyle(x);
    const duration = css.getPropertyValue('transition-duration');
    const transition = css.getPropertyValue('transition');
    if (transition && /[1-9]/.test(duration || transition))
      lines.push(`${on ? `${root} ${on}` : root}{transition:${transition}!important}`);
  }
  return fitted(lines, MOST);
}
