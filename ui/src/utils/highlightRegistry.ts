/**
 * The page's text highlights (CSS Custom Highlight API). A `::highlight()` rule gives every element of the page a
 * style of its own to work out, whether or not anything is highlighted: with the app's 42 names, one restyle of a
 * long page took 1.3 s. So each rule is written `:where(:root[data-hl~='name']) ::highlight(name)`, and this module
 * keeps `data-hl` on `<html>` to the names that hold a range. Register highlights only through it.
 */

type Registry = Map<string, unknown>;

const registry = (): Registry | null => (globalThis.CSS as unknown as { highlights?: Registry })?.highlights ?? null;

/** Puts `name` among the names in use on `<html>`, or takes it out. */
function inUse(name: string, used: boolean): void {
  const root = document.documentElement;
  const names = new Set(root.dataset.hl?.split(' '));
  if (names.has(name) === used) return;
  if (used) names.add(name);
  else names.delete(name);
  if (names.size) root.dataset.hl = [...names].join(' ');
  else delete root.dataset.hl;
}

/**
 * Registers a highlight under its `::highlight()` name. Nothing happens where the browser has no highlights.
 * @param name - The name its CSS rules use.
 * @param highlight - A `Highlight`; one with no range in it costs no style.
 */
export function setHighlight(name: string, highlight: unknown): void {
  const reg = registry();
  if (!reg) return;
  reg.set(name, highlight);
  inUse(name, (highlight as { size?: number }).size !== 0);
}

/** Takes the highlight of that name away. */
export function deleteHighlight(name: string): void {
  registry()?.delete(name);
  inUse(name, false);
}
