/** The parts of a frame as the list of layers shows them: what is a row, what holds what, and what each is called. */
import type { ShellIconName } from '../shell/ShellIcon';
import { hasWords } from './drop';
import { NAME, nameOf } from './names';

/** A part with this cannot be selected on the canvas. It is written in the page, so it holds for everybody. */
export const LOCKED = 'data-kb-locked';
/** A hidden part has this, with the `display` its own style had before. */
export const HIDDEN = 'data-kb-hidden';
/** A box made with "Group". */
export const GROUP = 'data-kb-group';

/** What a part is, for the panel and the icon of its row. */
export type PartKind =
  | 'frame'
  | 'container'
  | 'rectangle'
  | 'ellipse'
  | 'line'
  | 'text'
  | 'link'
  | 'image'
  | 'icon'
  | 'list'
  | 'table'
  | 'button'
  | 'input'
  | 'textarea'
  | 'checkbox'
  | 'select'
  | 'other';

const SVG = 'http://www.w3.org/2000/svg';
const NOT_ROWS =
  'script, style, template, noscript, link, meta, title, base, br, wbr, option, optgroup, source, track, colgroup, ' +
  'area, [data-kb-ghost], [data-kb-still]';
/** Words set apart inside a sentence: they are the sentence's, not rows of their own. */
const INLINE = 'b, i, em, strong, u, s, small, mark, sub, sup, font, span, code, abbr, time';
const styleOf = (el: Element) => el.ownerDocument.defaultView?.getComputedStyle(el);

/** What a part is. A page somebody else wrote uses other tags for the same things. */
export function kindOf(el: Element): PartKind {
  const tag = el.localName;
  const role = el.getAttribute('role');
  if (tag === 'body' || tag === 'html') return 'frame';
  if (el.namespaceURI === SVG) return tag === 'svg' ? 'icon' : 'other';
  if (tag === 'input') {
    const type = el.getAttribute('type')?.toLowerCase() ?? '';
    if (/^(button|submit|reset)$/.test(type)) return 'button';
    if (/^(checkbox|radio)$/.test(type)) return 'checkbox';
    return type === 'image' ? 'image' : 'input';
  }
  if (tag === 'button' || role === 'button') return 'button';
  if (tag === 'a') return 'link';
  if (tag === 'img') return 'image';
  if (tag === 'hr') return 'line';
  if (tag === 'textarea') return 'textarea';
  if (tag === 'select') return 'select';
  if (/^(ul|ol|menu)$/.test(tag)) return 'list';
  if (tag === 'table') return 'table';
  if (/^(canvas|video|audio|iframe|object|embed|picture|dl|tr|tbody|thead|tfoot)$/.test(tag)) return 'other';
  if (tag === 'label' && el.querySelector(':scope > input:is([type="checkbox"], [type="radio"])')) return 'checkbox';
  if (/^(p|h[1-6]|label|legend|figcaption|caption|pre|blockquote|li|dt|dd|td|th|summary)$/.test(tag))
    return hasWords(el) || !el.children.length ? 'text' : 'container';
  if (hasWords(el)) return 'text';
  if (!el.children.length && !el.hasAttribute('data-kb-hollow') && (role === 'img' || !holdsThings(el))) {
    return el.namespaceURI !== SVG && /^50%/.test(styleOf(el)?.borderTopLeftRadius ?? '') ? 'ellipse' : 'rectangle';
  }
  if (el.matches(INLINE)) return 'text';
  return 'container';
}

/** An empty box made to hold things, not a shape. */
const holdsThings = (el: Element) => /flex|grid/.test(styleOf(el)?.display ?? '') && el.getAttribute('role') !== 'img';

/** The rows under a part, in the order of the page. */
export function layersOf(el: Element): Element[] {
  if (/^(svg|select|button|textarea|input|canvas|picture|object|iframe|video|audio)$/.test(el.localName)) {
    // a button may hold an icon beside its words
    if (el.localName !== 'button' || !el.children.length) return [];
  }
  if (kindOf(el) === 'checkbox') return [];
  const words = hasWords(el);
  return Array.from(el.children).flatMap((c) => {
    if (c.matches(NOT_ROWS)) return [];
    // the parts of a table a person does not see are left out: its rows stand right under it
    if (/^(tbody|thead|tfoot)$/.test(c.localName)) return layersOf(c);
    if (words && c.matches(INLINE)) return [];
    return [c];
  });
}

/** What holds a part, as the list shows it: the row above it. */
export function rowAbove(el: Element): Element | null {
  let at = el.parentElement;
  while (at && /^(tbody|thead|tfoot)$/.test(at.localName)) at = at.parentElement;
  return at?.localName === 'html' ? null : at;
}

const KINDS: Record<PartKind, { name: string; icon: ShellIconName }> = {
  frame: { name: 'Frame', icon: 'frame' },
  container: { name: 'Container', icon: 'container' },
  rectangle: { name: 'Rectangle', icon: 'rectangle' },
  ellipse: { name: 'Ellipse', icon: 'ellipse' },
  line: { name: 'Line', icon: 'slant' },
  text: { name: 'Text', icon: 'words' },
  link: { name: 'Link', icon: 'link' },
  image: { name: 'Picture', icon: 'picture' },
  icon: { name: 'Icon', icon: 'star' },
  list: { name: 'List', icon: 'bullets' },
  table: { name: 'Table', icon: 'cells' },
  button: { name: 'Button', icon: 'pushbutton' },
  input: { name: 'Input', icon: 'field' },
  textarea: { name: 'Text area', icon: 'longfield' },
  checkbox: { name: 'Checkbox', icon: 'tick' },
  select: { name: 'Dropdown', icon: 'dropdown' },
  other: { name: 'Element', icon: 'rectangle' },
};

/** Whether a part is a container made by Group. */
export const isGroup = (el: Element) => el.hasAttribute(GROUP);

/** The word for what a part is, and its icon. */
export function kindWords(el: Element): { name: string; icon: ShellIconName } {
  const kind = kindOf(el);
  if (isGroup(el)) return { name: 'Group', icon: 'group' };
  if (kind === 'other') return { name: nameOf(el), icon: 'rectangle' };
  // a box with words and other parts in it is what the canvas calls it: a container
  if (kind === 'text' && el.localName === 'div' && el.children.length) return { ...KINDS.text, name: 'Container' };
  if (kind === 'text' && /^(td|th)$/.test(el.localName)) return { name: 'Cell', icon: 'words' };
  if (kind === 'text' && el.localName === 'li') return { name: 'List item', icon: 'words' };
  if (kind === 'icon' && el.querySelectorAll('*').length > 6) return { name: 'Drawing', icon: 'star' };
  return KINDS[kind];
}

const tidy = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);

/** The words of a part as they are read: those of two blocks inside it do not run together. */
function wordsOf(el: Element): string {
  const view = el.ownerDocument.defaultView;
  const read = (node: Node): string => {
    if (node.nodeType === 3) return node.nodeValue ?? '';
    if (!(node instanceof (view?.Element ?? Element))) return '';
    const inside = Array.from(node.childNodes, read).join('');
    const display = view?.getComputedStyle(node as Element).display;
    return !display || /^(inline|contents)/.test(display) ? inside : ` ${inside} `;
  };
  return Array.from(el.childNodes, read).join('');
}

/** The name of a row nobody named: its words, else what it is. */
export function automaticName(el: Element): string {
  const kind = kindOf(el);
  if (kind === 'frame') return 'Screen';
  if (isGroup(el)) return 'Group';
  if (/^(text|button|link|checkbox)$/.test(kind)) {
    const own = tidy(el.localName === 'input' ? el.getAttribute('value') : wordsOf(el));
    return own || kindWords(el).name;
  }
  if (/^(input|textarea|select)$/.test(kind)) {
    const labels = (el as HTMLInputElement).labels;
    return (
      tidy(el.getAttribute('aria-label') || labels?.[0]?.textContent || el.getAttribute('placeholder')) ||
      kindWords(el).name
    );
  }
  if (kind === 'icon') return tidy(el.getAttribute('aria-label')) || kindWords(el).name;
  if (kind === 'container' && /^(section|form|nav|header|footer|main|aside|article|dialog)$/.test(el.localName))
    return nameOf(el);
  return kindWords(el).name;
}

/** The name of a row. */
export const layerName = (el: Element) => el.getAttribute(NAME)?.trim() || automaticName(el);

/** Whether a part was hidden by hand. */
export const isHidden = (el: Element) => el.hasAttribute(HIDDEN);
/** Whether a part is locked: the canvas does not select it. */
export const isLocked = (el: Element) => el.hasAttribute(LOCKED);
/** Whether the part, or something that holds it, is locked. */
export const underLock = (el: Element) => !!el.closest(`[${LOCKED}]`);

/** The parts without those that stand inside another one of them, in the order of the page. */
export function outermost(els: Element[]): Element[] {
  const list = els.filter((el) => !els.some((o) => o !== el && o.contains(el)));
  return list.sort((a, b) => (a.compareDocumentPosition(b) & 4 ? -1 : 1));
}
