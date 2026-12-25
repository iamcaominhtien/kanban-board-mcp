/**
 * Move the rules of today's visual editor (a `<style data-kb-edits>` block, which it writes before `</head>`) onto the elements
 * they match, as one undoable step.
 */
import { applyEdits, readPage, remove, setStyle, type Change } from './source';
import { written } from './rules';
import { splitDeclarations } from './styleAttribute';

const OPEN = /<style data-kb-edits>([\s\S]*?)<\/style>/g;

interface Rule {
  selector: string;
  declarations: [string, string][];
  /** The rule as written, kept when it is not moved. */
  raw: string;
}

/** The declarations of a rule's body, or `null` when it is not a plain list of them. */
function declarationsOf(body: string): [string, string][] | null {
  const { ranges, closed } = splitDeclarations(body);
  const out: [string, string][] = [];
  if (!closed || body.includes('{')) return null;
  for (const [start, end] of ranges) {
    const d = body.slice(start, end);
    const at = d.indexOf(':');
    const [prop, value] = [d.slice(0, at).trim(), d.slice(at + 1).trim()];
    if (at > 0 && prop && value) out.push([prop, value]);
    else if (d.trim()) return null;
  }
  return out;
}

/** The block cut into its rules. What is not a plain rule (`@media`) has no declarations and is never moved. */
function rules(css: string): Rule[] {
  const out: Rule[] = [];
  let start = 0;
  let brace = -1;
  let depth = 0;
  const push = (end: number) => {
    const raw = css.slice(start, end).trim();
    start = end;
    if (!raw) return;
    // A rule that was never closed stays as written
    const plain = brace >= 0 && raw.endsWith('}') && !raw.startsWith('@');
    const declarations = plain ? declarationsOf(css.slice(brace + 1, end - 1)) : null;
    const selector = declarations ? raw.slice(0, raw.indexOf('{')).trim() : '';
    out.push({ selector, declarations: declarations ?? [], raw });
    brace = -1;
  };
  for (const m of css.matchAll(
    /\/\*[\s\S]*?(?:\*\/|$)|"(?:\\[\s\S]|[^"\\])*"?|'(?:\\[\s\S]|[^'\\])*'?|[{};]|[^"'/{};]+|\//g,
  )) {
    if (m[0] === '{') {
      if (depth++ === 0) brace = m.index;
    } else if (m[0] === '}') {
      if (--depth <= 0) {
        depth = 0;
        push(m.index + 1);
      }
    } else if (m[0] === ';' && depth === 0) push(m.index + 1);
  }
  push(css.length);
  return out;
}

const asWritten = (r: Rule) => r.raw || `${r.selector} { ${r.declarations.map(([p, v]) => `${p}: ${v};`).join(' ')} }`;

/** A rough specificity, enough for the selectors the visual editor writes (ids, attributes, tags, nth-of-type). */
function weight(selector: string): number {
  const ids = selector.match(/#(?:\\.|[\w-])+/g)?.length ?? 0;
  const classes = selector.match(/\.(?:\\.|[\w-])+|\[[^\]]*\]|:(?!:)[\w-]+(?:\([^)]*\))?/g)?.length ?? 0;
  const tags = selector.match(/(?:^|[\s>+~])[a-z][\w-]*/gi)?.length ?? 0;
  return ids * 10000 + classes * 100 + tags;
}

const STATE = /:(hover|focus|active|focus-within|focus-visible|visited)\b/g;

/** Whether two properties set the same thing (`background` and `background-color`). */
const overlaps = (a: string, b: string) => a === b || a.startsWith(`${b}-`) || b.startsWith(`${a}-`);

/** The properties a state rule sets, by element: moved inline as `!important`, a value would beat that rule. */
function stateProps(all: Rule[], doc: Document): Map<number, string[]> {
  const out = new Map<number, string[]>();
  // A rule inside `@media` or `@supports` also has to keep beating the plain rule it was written after
  const inside = all
    .filter((r) => r.raw.startsWith('@'))
    .flatMap((r) => rules(r.raw.slice(r.raw.indexOf('{') + 1, r.raw.lastIndexOf('}'))));
  for (const r of [...all.filter((r) => r.selector.search(STATE) >= 0), ...inside]) {
    if (!r.selector) continue;
    let targets: Element[];
    try {
      targets = Array.from(doc.querySelectorAll(r.selector.replace(STATE, '') || '*'));
    } catch {
      continue;
    }
    for (const t of targets) {
      const id = Number(t.getAttribute('data-kb-id'));
      out.set(id, [...(out.get(id) ?? []), ...r.declarations.map(([p]) => p)]);
    }
  }
  return out;
}

/**
 * One change that sets every movable rule on its elements and drops the block. A rule for a state (`:hover`) or for
 * something not written in the page stays in the block, and so does a declaration that such a state rule changes.
 * Empty when there is no block.
 */
export function moveKbEdits(source: string): Change {
  const blocks = Array.from(source.matchAll(OPEN));
  if (!blocks.length) return { edits: [], live: [] };
  const doc = written(source);
  const all = blocks.flatMap((b) => rules(b[1]));
  const ordered = all
    .map((r, i) => ({ r, i }))
    .sort((a, b) => weight(a.r.selector) - weight(b.r.selector) || a.i - b.i);

  const styles = new Map<number, Map<string, string>>();
  const states = stateProps(all, doc);
  /** What stays in the block, by the rule's place in it, so the order is kept. */
  const stays = new Map<number, Rule>();
  for (const { r, i } of ordered) {
    let targets: Element[] = [];
    if (r.selector && r.selector.search(STATE) < 0 && !r.selector.includes('::')) {
      try {
        targets = Array.from(doc.querySelectorAll(r.selector));
      } catch {
        targets = [];
      }
    }
    const ids = targets.map((t) => t.getAttribute('data-kb-id'));
    if (!ids.length || ids.some((id) => id === null)) {
      stays.set(i, r);
      continue;
    }
    const held = r.declarations.filter(([p]) => ids.some((id) => states.get(Number(id))?.some((q) => overlaps(p, q))));
    if (held.length) stays.set(i, { selector: r.selector, declarations: held, raw: '' });
    for (const id of ids.map(Number)) {
      const decls = styles.get(id) ?? new Map<string, string>();
      for (const [prop, value] of r.declarations) {
        if (held.some(([p]) => p === prop)) continue;
        decls.delete(prop);
        decls.set(prop, value);
      }
      styles.set(id, decls);
    }
  }
  const kept = [...stays].sort((a, b) => a[0] - b[0]).map(([, r]) => r);

  const step: Change = { edits: [], live: [] };
  let current = source;
  const add = (c: Change) => {
    current = applyEdits(current, c.edits);
    step.edits.push(...c.edits);
    step.live.push(...c.live);
  };
  // Styles first: they leave the numbering alone, which removing the block would not
  for (const [id, decls] of styles) for (const [prop, value] of decls) add(setStyle(current, id, prop, value));
  // A rule that stays keeps its place in the page, under another attribute name so it is not moved twice
  const body = kept.map((r) => `  ${asWritten(r)}`).join('\n');
  let left = kept.length ? `<style data-kb-edits-kept>\n${body}\n</style>` : '';
  for (;;) {
    const block = new RegExp(OPEN.source).exec(current);
    if (!block) break;
    // In the edit copy the emptied block goes too; a kept block already looks right where it is
    if (left) add({ edits: [{ at: block.index, remove: block[0], insert: left }], live: [] });
    else {
      const id = readPage(current).elements.findIndex(
        (el) => el.sourceCodeLocation!.startTag!.startOffset === block.index,
      );
      add(remove(current, id));
    }
    left = '';
  }
  return step;
}
