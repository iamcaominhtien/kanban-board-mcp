import type { DesignToken } from '../../../api/canvases';
import { sameColour } from './colour';

/** The `:root` variables written in a page, and its hex colours, the most used first. */
function scan(page: Document): { vars: [string, string][]; hexes: string[] } {
  const vars: [string, string][] = [];
  for (const sheet of Array.from(page.styleSheets)) {
    try {
      for (const rule of Array.from(sheet.cssRules)) {
        if (!(rule instanceof CSSStyleRule) || rule.selectorText !== ':root') continue;
        for (const prop of Array.from(rule.style))
          if (prop.startsWith('--')) vars.push([prop, rule.style.getPropertyValue(prop).trim()]);
      }
    } catch {
      /* cross-origin stylesheet */
    }
  }
  const freq = new Map<string, number>();
  for (const h of page.documentElement.innerHTML.match(/#[0-9a-fA-F]{6}\b/g) ?? [])
    freq.set(h.toUpperCase(), (freq.get(h.toUpperCase()) ?? 0) + 1);
  const hexes = [...freq].sort((a, b) => b[1] - a[1]).slice(0, 6);
  return { vars, hexes: hexes.map(([hex]) => hex) };
}

/**
 * The shared styles the frames' pages have and `held` does not: their `:root` variables, their most used colours and
 * the first body font. A used colour that is already there, under any name, is not added again; a variable is, since
 * pages give one colour several names.
 * @param pages - The documents of the frames.
 * @param held - Every style the canvas has, its own and the borrowed ones.
 */
export function collectStyles(pages: Document[], held: DesignToken[]): DesignToken[] {
  const found = pages.map(scan);
  const added: DesignToken[] = [];
  // the canvas's own styles can come twice in `held`; each is one
  const own = [...new Map(held.map((t) => [t.name, t])).values()];
  const all = () => [...own, ...added];
  const named = (name: string) => all().some((t) => t.name === name);
  const hasColour = (value: string) => all().some((t) => sameColour(t.value, value));
  const colours = () => all().filter((t) => t.group === 'color' || t.value.startsWith('#')).length;
  const add = (name: string, value: string) => {
    const colour = value.startsWith('#');
    const label = name.startsWith('--color-extracted-') ? `Colour ${colours() + 1}` : name.replace(/^--/, '');
    added.push({ name, value, group: colour ? 'color' : 'other', label });
  };
  for (const [name, value] of found.flatMap((f) => f.vars)) if (!named(name)) add(name, value);
  let n = 1;
  for (const hex of found.flatMap((f) => f.hexes)) {
    if (hasColour(hex)) continue;
    while (named(`--color-extracted-${n}`)) n += 1;
    add(`--color-extracted-${n}`, hex);
  }
  const font = pages.map((p) => (p.body ? getComputedStyle(p.body).fontFamily : '')).find(Boolean);
  if (font && !named('--font-sans'))
    added.push({ name: '--font-sans', value: font, group: 'typography', label: 'Body font' });
  return added;
}
