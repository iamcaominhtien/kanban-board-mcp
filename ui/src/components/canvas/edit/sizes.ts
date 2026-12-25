/**
 * The size a person gave to a part the frame's own scripts draw. That part is not written in the page, so its size is a
 * rule in the page's `<style data-kb-sizes>` block, which finds the part by its place each time it is drawn.
 */

/** The attribute that names the block. */
export const SIZES = 'data-kb-sizes';

const LINE = /^\s*(.+?) \{ (.*) \}\s*$/;

/** The rules of a block: selector and what is between its braces. */
function rulesOf(css: string | null): [string, string][] {
  return (css ?? '').split('\n').flatMap((line): [string, string][] => {
    const m = LINE.exec(line);
    return m ? [[m[1], m[2]]] : [];
  });
}

const blockOf = (rules: [string, string][]) =>
  rules.length ? `\n${rules.map(([s, d]) => `${s} { ${d} }`).join('\n')}\n` : null;

// Tests run where the browser's own is missing
const escapeId = (id: string) =>
  typeof (globalThis as { CSS?: { escape?: unknown } }).CSS?.escape === 'function'
    ? CSS.escape(id)
    : id.replace(/[^\w-]/g, (c) => `\\${c}`).replace(/^\d/, (d) => `\\3${d} `);

/**
 * The place of a drawn part: down by position from the nearest part above it that is written with an `id` of its own.
 * An `id` a script made is not used: it may be another one the next time.
 */
export function placeOf(el: Element): string {
  const doc = el.ownerDocument;
  const steps: string[] = [];
  for (let at: Element | null = el; at; at = at.parentElement) {
    if (at === doc.body) return ['body', ...steps].join(' > ');
    if (at.id && at.hasAttribute('data-kb-id') && doc.querySelectorAll(`[id="${CSS_STRING(at.id)}"]`).length === 1)
      return [`#${escapeId(at.id)}`, ...steps].join(' > ');
    const parent: Element | null = at.parentElement;
    if (!parent) break;
    steps.unshift(`:nth-child(${Array.from(parent.children).indexOf(at) + 1})`);
  }
  return steps.join(' > ');
}

const CSS_STRING = (s: string) => s.replace(/["\\]/g, '\\$&');

/**
 * The block with the size of one part set, or with `null` taken out.
 * @param decls - Declarations; each is made to win over what the scripts set.
 */
export function withSize(css: string | null, place: string, decls: Record<string, string> | null): string | null {
  const rules = rulesOf(css).filter(([s]) => s !== place);
  if (decls) {
    const body = Object.entries(decls)
      .map(([p, v]) => `${p}: ${v} !important;`)
      .join(' ');
    rules.push([place, body]);
  }
  return blockOf(rules);
}

/** The declarations a person set for one part before, without their `!important`. */
export function sizeAt(css: string | null, place: string): Record<string, string> {
  const body = rulesOf(css).find(([s]) => s === place)?.[1] ?? '';
  return Object.fromEntries(
    body
      .split(';')
      .map((d) => d.replace(/\s*!important\s*$/, '').split(/:\s*/, 2))
      .filter((d) => d.length === 2)
      .map(([p, v]) => [p.trim(), v.trim()]),
  );
}

/** Each sized part with its rule, looked up before the page's structure changes. */
export function sizedParts(doc: Document, css: string | null): { el: Element | null; place: string; body: string }[] {
  return rulesOf(css).map(([place, body]) => {
    let el: Element | null = null;
    try {
      el = doc.querySelector(place);
    } catch {
      // a rule someone else wrote; it stays as it is
    }
    return { el, place, body };
  });
}

/** The block after the structure changed: every rule follows its part, and a part that is gone takes its rule along. */
export function followParts(parts: ReturnType<typeof sizedParts>): string | null {
  return blockOf(
    parts.flatMap(({ el, place, body }): [string, string][] =>
      !el ? [[place, body]] : el.isConnected ? [[placeOf(el), body]] : [],
    ),
  );
}
