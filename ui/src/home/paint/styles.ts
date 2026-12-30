/**
 * The colours of the paintings as CSS: the table of `colours.json` becomes one rule for each painting, which gives
 * the names of `tokens.css` other paint. The Starry Night has no rule: its colours are those of `tokens.css`.
 */
import table from './colours.json';
import type { PaintingId } from './paintings';

type Extras = Partial<Record<PaintingId, Record<string, string>>>;

/** The names a painting gives other values, and those values. */
export function variablesOf(id: PaintingId): Record<string, string> {
  if (id === 'starry') return {};
  const column = table.paintings.indexOf(id);
  const painted = table.colours.map((row) => [row.token, row.values[column]]);
  // the ring around what has the keyboard's focus is the painting's deep colour
  const ring = table.colours.find((row) => row.name === 'deep')!.values[column];
  return { ...Object.fromEntries(painted), '--ring': ring, ...(table.extras as Extras)[id] };
}

const rule = (id: PaintingId) => {
  const lines = Object.entries(variablesOf(id)).map(([name, value]) => `  ${name}: ${value};`);
  return [`.desk[data-painting='${id}'] {`, ...lines, '}'].join('\n');
};

/** The rules of all paintings. */
export const paintingCss = (): string =>
  table.paintings
    .filter((id) => id !== 'starry')
    .map((id) => rule(id as PaintingId))
    .join('\n');

const ID = 'home-paintings';

/** Puts the rules into the page, once. */
export function installPaintings(page: Document | undefined = globalThis.document) {
  if (!page || page.getElementById(ID)) return;
  const style = page.createElement('style');
  style.id = ID;
  style.textContent = paintingCss();
  page.head.appendChild(style);
}
