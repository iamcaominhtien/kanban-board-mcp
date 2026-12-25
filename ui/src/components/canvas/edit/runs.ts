/** The words of a frame that can be typed over: one run of text inside one element. */

export interface Run {
  el: HTMLElement;
  /** `null` when the element has no words yet. */
  node: Text | null;
  /** Which of the element's own runs it is; `null` when it is all the element holds. */
  child: number | null;
}

const NO_WORDS = new Set(
  'area base br canvas col embed hr iframe img input link meta object option script select source style table tbody tfoot thead tr ul ol dl textarea title track video audio wbr'.split(
    ' ',
  ),
);
const HTML = 'http://www.w3.org/1999/xhtml';

const textsOf = (el: Element) => Array.from(el.childNodes).filter((n): n is Text => n.nodeType === 3);
const said = (n: Text) => !!n.data.trim();

function runOf(el: HTMLElement, node: Text): Run {
  const texts = textsOf(el);
  return { el, node, child: el.children.length || texts.length > 1 ? texts.indexOf(node) : null };
}

/**
 * The words of an element to type over: the run at a point when one is there, else its first.
 * `null` when it holds no words of its own.
 */
export function runIn(el: Element, point?: { x: number; y: number }): Run | null {
  if (el.namespaceURI !== HTML || NO_WORDS.has(el.localName) || el.localName === 'body') return null;
  const holder = el as HTMLElement;
  const texts = textsOf(holder).filter(said);
  if (point) {
    const hit = texts.find((n) => rectsOf(n).some((r) => inside(r, point)));
    if (hit) return runOf(holder, hit);
  }
  if (texts.length) return runOf(holder, texts[0]);
  if (holder.children.length) return null;
  // Emptied words, or a box made for them
  const wordy =
    /^(h[1-6]|p|a|button|span|label|li|td|th|b|i|em|strong|small|blockquote|figcaption|legend|dt|dd|summary)$/;
  if (!holder.hasAttribute('data-kb-empty') && !wordy.test(holder.localName)) return null;
  return { el: holder, node: textsOf(holder)[0] ?? null, child: null };
}

const inside = (r: DOMRect, p: { x: number; y: number }) =>
  p.x >= r.left && p.x <= r.right && p.y >= r.top && p.y <= r.bottom;

/** The boxes of a stretch of text, one for each line. */
export function rectsOf(node: Text, from = 0, to = node.length): DOMRect[] {
  const range = node.ownerDocument.createRange();
  range.setStart(node, Math.min(from, node.length));
  range.setEnd(node, Math.min(to, node.length));
  return Array.from(range.getClientRects?.() ?? []);
}

/** The place in the text under a point, or `null`. */
export function offsetAt(node: Text, x: number, y: number): number | null {
  const doc = node.ownerDocument as Document & {
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
    caretRangeFromPoint?: (x: number, y: number) => Range | null;
  };
  const at = doc.caretPositionFromPoint?.(x, y);
  if (at) return at.offsetNode === node ? at.offset : null;
  const r = doc.caretRangeFromPoint?.(x, y);
  return r && r.startContainer === node ? r.startOffset : null;
}

export interface Typing {
  /** The words as they are typed over, without the space the page is written with around them. */
  first: string;
  /** Show other words in the frame. */
  show: (words: string) => void;
  /** Where in the shown text word number `i` is. */
  at: (i: number) => number;
  /** The text node the words are shown in. */
  node: Text;
  /** Put the frame back as it was, ready for the change to be made. */
  end: () => void;
  /** What goes into the page for these words, and whether their line breaks need a style to show. */
  written: (words: string) => { text: string; lines: boolean };
  /** Other runs in the element whose line breaks, only there in how the page is written, would begin to show. */
  others: { el: HTMLElement; child: number | null; text: string }[];
}

/** The space a browser closes up; one that does not break is not among it. */
const SPACE = '[ \\t\\r\\n\\f]';
const SPACES = new RegExp(`${SPACE}+`, 'g');
const LEAD = new RegExp(`^${SPACE}*`);
const TAIL = new RegExp(`${SPACE}*$`);

/** The runs inside `el`, besides `mine`, that are written over more than one line. */
function brokenRuns(el: HTMLElement, mine: Text | null): (Run & { node: Text })[] {
  const view = el.ownerDocument.defaultView!;
  return [el, ...Array.from(el.querySelectorAll<HTMLElement>('*'))]
    .filter((e) => e.hasAttribute('data-kb-id') && !/^pre|^break/.test(view.getComputedStyle(e).whiteSpace))
    .flatMap((e) => textsOf(e).map((n) => runOf(e, n) as Run & { node: Text }))
    .filter((x) => x.node !== mine && x.node.data.includes('\n'));
}

/** Start typing over a run of words. */
export function typeOver(run: Run): Typing {
  const { el } = run;
  const doc = el.ownerDocument;
  const css = doc.defaultView!.getComputedStyle(el);
  const kept = /^(pre|pre-wrap|break-spaces)$/.test(css.whiteSpace);
  const lines = kept || css.whiteSpace === 'pre-line';
  const oldStyle = el.getAttribute('style');
  const oldData = run.node?.data ?? '';
  const node = run.node ?? el.appendChild(doc.createTextNode(''));
  const wasEmpty = el.hasAttribute('data-kb-empty');
  const lead = kept ? '' : LEAD.exec(oldData)![0];
  const tail = kept || lead.length === oldData.length ? '' : TAIL.exec(oldData)![0];
  const inner = oldData.slice(lead.length, oldData.length - tail.length);
  const first = kept ? inner : inner.replace(lines ? /[ \t\r\f]+/g : SPACES, ' ');
  // Beside another thing a space is one that shows; alone it never does
  const before = run.child === null || !lead ? '' : ' ';
  const after = run.child === null || !tail ? '' : ' ';
  const others = run.child === null || lines ? [] : brokenRuns(el, node);
  const were = others.map((o) => o.node.data);
  const flatOf = (i: number) => were[i].replace(SPACES, ' ');
  return {
    first,
    others: others.map((o, i) => ({ el: o.el, child: o.child, text: flatOf(i) })),
    node,
    at: (i) => before.length + i,
    show: (words) => {
      // Spaces in a row or at the end would close up under the one who types them
      const shown = kept ? words : words.replace(/ (?= |$|\n)/g, '\u00a0');
      node.data = before + shown + (/(^|\n)$/.test(words) ? '\u200b' : '') + after;
      if (words.includes('\n') && !lines) {
        el.style.whiteSpace = 'pre-line';
        others.forEach((o, i) => (o.node.data = flatOf(i)));
      }
      if (words) el.removeAttribute('data-kb-empty');
      else if (run.child === null) el.setAttribute('data-kb-empty', '');
    },
    end: () => {
      others.forEach((o, i) => (o.node.data = were[i]));
      if (run.node) node.data = oldData;
      else node.remove();
      if (oldStyle === null) el.removeAttribute('style');
      else el.setAttribute('style', oldStyle);
      el.toggleAttribute('data-kb-empty', wasEmpty);
    },
    written: (typed) => {
      // one line break at the very end shows nothing
      const words = run.child === null && !kept ? typed.replace(/\n$/, '') : typed;
      const many = words.includes('\n') && !lines;
      const flat = (s: string) => (many || lines ? s.replace(/\s+/, run.child === null ? '' : ' ') : s);
      return { text: words.trim() || kept ? flat(lead) + words + flat(tail) : '', lines: many && !!words.trim() };
    },
  };
}
