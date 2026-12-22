/**
 * Move the rules of today's visual editor (a `<style data-kb-edits>` block, which it writes before `</head>`) onto the elements
 * they match, as one undoable step.
 */
import { applyEdits, readPage, setStyle, type Change } from './source';
import { written } from './rules';

const OPEN = /<style data-kb-edits>([\s\S]*?)<\/style>/g;

interface Rule {
  selector: string;
  declarations: [string, string][];
}

/** The rules in the form the visual editor writes them: `selector { prop: value !important; }`. */
function rules(css: string): Rule[] {
  return Array.from(css.matchAll(/([^{}]+)\{([^{}]*)\}/g), (m) => ({
    selector: m[1].trim(),
    declarations: m[2].split(';').flatMap((d): [string, string][] => {
      const at = d.indexOf(':');
      const [prop, value] = [d.slice(0, at).trim(), d.slice(at + 1).trim()];
      return at > 0 && prop && value ? [[prop, value]] : [];
    }),
  }));
}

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
  for (const r of all) {
    if (r.selector.search(STATE) < 0) continue;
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
    if (r.selector.search(STATE) < 0 && !r.selector.includes('::')) {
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
    if (held.length) stays.set(i, { selector: r.selector, declarations: held });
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
  const body = kept
    .map((r) => `  ${r.selector} { ${r.declarations.map(([p, v]) => `${p}: ${v};`).join(' ')} }`)
    .join('\n');
  let left = kept.length ? `<style data-kb-edits-kept>\n${body}\n</style>` : '';
  for (;;) {
    const block = new RegExp(OPEN.source).exec(current);
    if (!block) break;
    // In the edit copy the emptied block goes too; a kept block already looks right where it is
    const id = readPage(current).elements.findIndex(
      (el) => el.sourceCodeLocation!.startTag!.startOffset === block.index,
    );
    add({ edits: [{ at: block.index, remove: block[0], insert: left }], live: left ? [] : [{ kind: 'remove', id }] });
    left = '';
  }
  return step;
}
