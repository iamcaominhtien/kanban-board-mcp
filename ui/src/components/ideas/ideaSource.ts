import type { Idea, IdeaSource, IdeaSourceRef } from '../../types/idea';

/** The shortest highlighted text that "Make idea" is offered for, in characters: a word of two is one in Japanese. */
const MIN_TEXT = 2;

/** What a place that shows text says about itself, so an idea made there can lead back to it. */
export interface IdeaPlace {
  source: 'doc' | 'ticket' | 'comment';
  /** The Docs page or the ticket the text is on (for a comment: the one it is on). */
  id: string;
  /** What the source is called: the page's title, the ticket's key. Empty: the title of that page on screen. */
  label: string;
  projectId?: string;
  /** Where a comment is; a comment on a ticket unless it says "doc". */
  place?: 'doc';
  /** `comment-<id>`: the thread or comment to show. */
  anchor?: string;
  /** Inline Docs comments are in a side panel that has to be opened. */
  panel?: boolean;
}

/** The attribute that marks an element whose text can become an idea. */
export function ideaPlace(place: IdeaPlace): { 'data-idea-source': string } {
  return { 'data-idea-source': JSON.stringify(place) };
}

/** The address of a place in this app (`/?proj=…&docs=…#…`). */
export function placeUrl(place: Pick<IdeaPlace, 'source' | 'id' | 'projectId' | 'place' | 'anchor'>): string {
  const q = new URLSearchParams();
  if (place.projectId) q.set('proj', place.projectId);
  q.set(place.source === 'doc' || place.place === 'doc' ? 'docs' : 'ticket', place.id);
  const hash = place.anchor ? `#${place.anchor}` : '';
  return `/?${q}${hash}`;
}

/** The title of a page that is on screen, or the id when it is not. */
function labelOnScreen(id: string): string {
  for (const el of document.querySelectorAll<HTMLElement>('[data-idea-source]')) {
    const { id: other, label } = JSON.parse(el.dataset.ideaSource ?? '{}') as Partial<IdeaPlace>;
    if (other === id && label) return label;
  }
  return id;
}

/** The place an element is in, or null when no idea can be made from its text. */
function placeOf(node: Node | null): IdeaPlace | null {
  const el = node instanceof Element ? node : node?.parentElement;
  const holder = el?.closest<HTMLElement>('[data-idea-source]');
  if (!holder) return null;
  try {
    const place = JSON.parse(holder.dataset.ideaSource ?? '') as IdeaPlace;
    // a comment on a page does not know the page's title: the page beside it does
    if (!place.label) place.label = labelOnScreen(place.id);
    return place;
  } catch {
    return null;
  }
}

/** A highlighted text and where it is. */
export interface PickedText {
  text: string;
  place: IdeaPlace;
  rect: DOMRect;
}

/** The text highlighted now, when an idea can be made from it. */
export function pickedText(): PickedText | null {
  // the text of a field being written in is not on the page yet
  if (/^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName ?? '')) return null;
  const sel = window.getSelection();
  const text = sel?.toString().trim() ?? '';
  if (!sel || sel.rangeCount === 0 || text.length < MIN_TEXT) return null;
  const place = placeOf(sel.anchorNode);
  return place && { text, place, rect: sel.getRangeAt(0).getBoundingClientRect() };
}

/** The first sentence of a text, cut after a whole word when it is long. */
function firstSentence(text: string): string {
  const line = text.split(/[.\n]/)[0].trim();
  if (line.length <= 90) return line;
  const cut = line.slice(0, 91);
  const space = cut.lastIndexOf(' ');
  return space > 40 ? cut.slice(0, space) : cut.slice(0, 90);
}

/** What Quick add starts with for a highlighted text: its first sentence as the title, all of it as the quote. */
export function prefillFrom({ text, place }: Pick<PickedText, 'text' | 'place'>): {
  title: string;
  description: string;
  source: IdeaSource;
  sourceRef: IdeaSourceRef;
} {
  return {
    title: firstSentence(text),
    description: `> ${text.replace(/\n/g, '\n> ')}`,
    source: place.source,
    sourceRef: {
      kind: place.source,
      id: place.id,
      label: place.label,
      place: place.place,
      anchor: place.anchor,
      panel: place.panel,
      url: placeUrl(place),
      quote: text.slice(0, 600),
    },
  };
}

/** What the source is called. The id of a Docs page says nothing to a reader; a ticket key does. */
export function sourceName({ source, sourceRef: { id, label, place } }: Pick<Idea, 'source' | 'sourceRef'>): string {
  // a Doc that was not on screen when the idea was made has its id for a label
  if (label && label !== id) return label;
  if (source === 'doc' || place === 'doc') return source === 'comment' ? 'A comment in a Doc' : 'A Doc';
  return id ?? '';
}

/** The words of the link back to a source, or null for an idea with no place to go back to. */
export function sourceLinkLabel(idea: Pick<Idea, 'source' | 'sourceRef'>): string | null {
  const { id, place } = idea.sourceRef;
  if (!id) return null;
  if (idea.source === 'doc') return 'Go to the place in the Doc';
  if (idea.source === 'comment') return place === 'doc' ? 'Go to the comment in the Doc' : 'Go to the comment';
  if (idea.source === 'ticket') return `Go to the place in ${idea.sourceRef.label ?? id}`;
  return null;
}

/** A request to show the place an idea came from (`App` listens). */
export const OPEN_SOURCE_EVENT = 'kanban:open-idea-source';

/** Shows the place an idea came from: the Doc, the ticket or the comment, at the text that was highlighted. */
export function openIdeaSource(idea: Pick<Idea, 'source' | 'sourceRef'>): void {
  const detail: IdeaSourceRef = { ...idea.sourceRef, kind: idea.source };
  window.dispatchEvent(new CustomEvent(OPEN_SOURCE_EVENT, { detail }));
}

const BLOCKS = 'p,li,td,th,h1,h2,h3,h4,h5,h6,blockquote,pre,[data-block-id]';
/** What a page draws inside its text that a highlight leaves out: comment numbers, copy buttons, heading links. */
const NOT_TEXT = 'button,.dk-anchor,svg,[data-nocomment],script,style';
const MARK = 'dk-link-arrive';
const STEP_MS = 150;

/**
 * The block of `root` that holds the start of `quote`. Spaces and line breaks do not count: a highlight over several
 * blocks has line breaks that the page does not.
 */
export function blockWithText(root: HTMLElement, quote: string): HTMLElement | null {
  const wanted = quote.replace(/\s+/g, '').slice(0, 200);
  if (!wanted) return null;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.parentElement?.closest(NOT_TEXT) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  const starts: { at: number; node: Node }[] = [];
  let all = '';
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = (node.textContent ?? '').replace(/\s+/g, '');
    if (!text) continue;
    starts.push({ at: all.length, node });
    all += text;
  }
  const at = all.indexOf(wanted);
  if (at < 0) return null;
  // the last text node that starts at or before it: `starts` is in reading order
  let node: Node | undefined;
  for (const s of starts) {
    if (s.at > at) break;
    node = s.node;
  }
  const block = node?.parentElement?.closest<HTMLElement>(BLOCKS);
  return block && root.contains(block) ? block : (node?.parentElement ?? null);
}

/** The element on screen that shows the place `ref` names. */
function holderOf(ref: IdeaSourceRef): HTMLElement | null {
  const all = Array.from(document.querySelectorAll<HTMLElement>('[data-idea-source]'));
  return (
    all.find((el) => {
      const place = placeOf(el);
      return place?.source === ref.kind && place?.id === ref.id && (!ref.anchor || place?.anchor === ref.anchor);
    }) ?? null
  );
}

/**
 * Waits for the place `ref` names to be on screen, scrolls to the highlighted text and marks it for a moment.
 * @param ref - What the idea kept of its source; `kind` says what it is.
 * @param waitMs - How long the place may take to load.
 * @returns "text" when the text was found, "place" when only its Doc, ticket or comment was, "none" when neither.
 */
export async function revealSource(ref: IdeaSourceRef, waitMs = 8000): Promise<'text' | 'place' | 'none'> {
  const show = (el: HTMLElement) => {
    el.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
    el.classList.remove(MARK);
    // the box is measured so that the mark's animation starts again
    el.getBoundingClientRect();
    el.classList.add(MARK);
    window.setTimeout(() => el.classList.remove(MARK), 4000);
  };
  let holder: HTMLElement | null = null;
  for (let waited = 0; waited <= waitMs; waited += STEP_MS) {
    holder = holderOf(ref);
    const block = holder && ref.quote ? blockWithText(holder, ref.quote) : null;
    if (block) {
      show(block);
      return 'text';
    }
    // a page is drawn piece by piece: a place without the text yet gets some more time
    if (holder && (!ref.quote || waited >= waitMs / 2)) break;
    await new Promise((resolve) => window.setTimeout(resolve, STEP_MS));
  }
  if (!holder) return 'none';
  if (holder.offsetHeight > 0 && ref.anchor) show(holder);
  return 'place';
}
