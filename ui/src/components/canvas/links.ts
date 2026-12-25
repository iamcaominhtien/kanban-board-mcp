/**
 * Links between frames: an element that carries `data-kb-link="<board id>"` goes to that frame in Present.
 * The attribute is part of the frame's own page, so it travels with saves, exports, copies and AI updates.
 */
import { boardFileUrl, type CanvasBoard, type CanvasDoc, type DeletedEntry } from '../../api/canvases';

export const LINK = 'data-kb-link';
const LINKED = `[${LINK}]`;

/** The id of the frame an element goes to; empty when it goes nowhere. */
export const linkOf = (el: Element): string => el.getAttribute(LINK)?.trim() ?? '';

/** `closest` that goes on from inside a component (its shadow tree) to the element that holds it. */
export const closestAcross = (el: Element | null, selector: string): Element | null => {
  while (el) {
    const found = el.closest?.(selector) ?? null;
    if (found) return found;
    el = (el.getRootNode?.() as ShadowRoot | undefined)?.host ?? null;
  }
  return null;
};

/** The closest element, from `el` outwards, that has a link. */
export const linkedFrom = (el: Element | null): Element | null => {
  const found = closestAcross(el, LINKED);
  return found && linkOf(found) ? found : null;
};

/** Every element of a page that has a link. */
export const linkedIn = (page: ParentNode): Element[] => [...page.querySelectorAll(LINKED)].filter(linkOf);

/** Where a link leads now. */
export type LinkState =
  | { kind: 'frame'; board: CanvasBoard; pageName: string }
  | { kind: 'deleted'; name: string; by: string; at: string; entryId: string }
  | { kind: 'nowhere' };

/** Where a link to the frame `to` leads now: to a frame, to a deleted one, or nowhere. */
export function linkState(doc: CanvasDoc, to: string, deleted: DeletedEntry[]): LinkState {
  const board = doc.boards.find((b) => b.id === to);
  if (board) return { kind: 'frame', board, pageName: doc.pages.find((p) => p.id === board.page)?.name ?? '' };
  for (const e of deleted) {
    const name = e.kind === 'board' ? (e.itemId === to ? e.name : undefined) : e.inside?.find((f) => f.id === to)?.name;
    if (name !== undefined) return { kind: 'deleted', name, by: e.by, at: e.at, entryId: e.id };
  }
  return { kind: 'nowhere' };
}

/** A frame's name as seen from a page: the page is named too when the frame is on another one. */
export const titleFrom = (doc: CanvasDoc, board: CanvasBoard, page: string): string =>
  board.page === page ? board.name : `${doc.pages.find((p) => p.id === board.page)?.name ?? ''} › ${board.name}`;

/** "today", "yesterday" or "on 3 Dec". */
export function whenWords(at: string, now: Date = new Date()): string {
  const then = new Date(at);
  if (Number.isNaN(then.getTime())) return '';
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((day(now) - day(then)) / 86_400_000);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  const year = then.getFullYear() === now.getFullYear() ? {} : ({ year: 'numeric' } as const);
  return `on ${then.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...year })}`;
}

/**
 * How many elements of these frames go to one of `ids`. A frame that cannot be read counts as none.
 * @param atHand - The page of a frame as it is here, when that is newer than what the server has.
 */
export async function countLinks(
  canvasId: string,
  boards: CanvasBoard[],
  ids: Set<string>,
  atHand: (b: CanvasBoard) => string | undefined = () => undefined,
): Promise<number> {
  const counts: number[] = [];
  const count = async (b: CanvasBoard) => {
    if (!b.content?.rev || !b.content.entry) return 0;
    try {
      let text = atHand(b);
      if (text === undefined) {
        const res = await fetch(boardFileUrl(canvasId, b.id, b.content.rev, b.content.entry), {
          credentials: 'include',
        });
        if (!res.ok) return 0;
        text = await res.text();
      }
      if (!text.includes(LINK)) return 0;
      const page = new DOMParser().parseFromString(text, 'text/html');
      return linkedIn(page).filter((el) => ids.has(linkOf(el))).length;
    } catch {
      return 0;
    }
  };
  // a few at a time: a canvas may have hundreds of frames
  for (let i = 0; i < boards.length; i += 6) counts.push(...(await Promise.all(boards.slice(i, i + 6).map(count))));
  return counts.reduce((a, b) => a + b, 0);
}

/** The words that follow "Deleted …" when links led to what was deleted; empty when none did. */
export const lostLinks = (n: number): string =>
  n === 0 ? '' : n === 1 ? ' 1 link to it now goes nowhere.' : ` ${n} links to it now go nowhere.`;
