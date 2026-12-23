import type { CanvasBoard, CanvasPage } from '../../../api/canvases';

/** A name as it is searched: no accents, no capitals, and `đ` as `d`, so "hoa don" finds "Hoá đơn". */
export function plain(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .trim();
}

/** Whether a name holds what was typed. */
export function matches(name: string, typed: string): boolean {
  return plain(name).includes(plain(typed));
}

/** The pages in the order a person gave them (a page without an order keeps its place in the file). */
export function orderedPages<T extends CanvasPage>(pages: T[]): T[] {
  return pages
    .map((page, at) => ({ page, at, order: page.order ?? at }))
    .sort((a, b) => a.order - b.order || a.at - b.at)
    .map((x) => x.page);
}

/** `ids` with one moved to stand before another (`null`: at the end). */
export function moveBefore(ids: string[], id: string, before: string | null): string[] {
  if (id === before) return ids;
  const rest = ids.filter((x) => x !== id);
  const at = before === null ? rest.length : rest.indexOf(before);
  return [...rest.slice(0, at), id, ...rest.slice(at)];
}

/** A name short enough for the title of a dialog. */
export function shortName(name: string, most = 40): string {
  const letters = Array.from(name);
  return letters.length > most ? `${letters.slice(0, most).join('').trimEnd()}…` : name;
}

/** What a frame holds, as an icon and its name. */
export function kindOf(b: CanvasBoard): { icon: 'page' | 'picture' | 'pencil' | 'diagram'; name: string } {
  if (b.kind === 'image') return { icon: 'picture', name: 'Picture' };
  if (b.kind === 'sketch') return { icon: 'pencil', name: 'Sketch' };
  if (b.kind === 'diagram') return { icon: 'diagram', name: 'Diagram' };
  return { icon: 'page', name: b.kind === 'empty' ? 'Empty frame' : 'Page' };
}

/** “390 × 844” */
export const sizeOf = (b: { w: number; h: number }) => `${Math.round(b.w)} × ${Math.round(b.h)}`;

/** Whether an input method is still building a word: Enter and Escape then belong to it. */
export const composing = (e: { nativeEvent?: { isComposing?: boolean }; isComposing?: boolean; keyCode?: number }) =>
  !!(e.nativeEvent?.isComposing || e.isComposing || e.keyCode === 229);
