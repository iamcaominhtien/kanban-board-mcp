/**
 * One frame being edited by hand: its page text (in the store), its edit copy on screen, and what each step changed in
 * that copy, so that undo needs no reload.
 */
import type { FrameStep, Settle } from './history';
import { drawnPage, makeCopy } from './editCopy';
import { UNREAD } from './freeze';
import type { FrameStore, OpenFile } from './frameStore';
import { moveKbEdits } from './kbEdits';
import { applyTracked, byId } from './live';
import { makesContent, mustAsk, rearranged, written } from './rules';
import { SIZES, followParts, sizedParts, sizeAt, withSize, placeOf } from './sizes';
import {
  COMING,
  EditError,
  applyEdits,
  headBlock,
  readHeadBlock,
  setStyle,
  together,
  type Change,
  type Live,
} from './source';

let tags = 0;
/** A name for a step no other step has. */
export const newTag = () => (tags += 1);

export interface SessionDeps {
  boardId: string;
  store: FrameStore;
  /** Where the frame's page draws: the copy is put over it. */
  host: () => HTMLElement | null;
  /** The address of the page at a content revision. */
  url: (rev: number, entry: string) => string;
  size: () => { w: number; h: number };
  /** The design system's tags for this canvas. */
  tags: (url: string) => Promise<string>;
  /** The most a frame may hold. */
  limitBytes: number;
  record: (step: FrameStep) => void;
  merge: (tag: number, after: string) => boolean;
  settle: SettleStep;
}

interface Back {
  doc: Document;
  live: Live[];
  back: () => void;
}

export type Make = (source: string) => Change;

/** `CanvasHistory.settleFrame` of the canvas the frame is on. */
export type SettleStep = (tag: number, mark: string, to: Settle) => { text: string; last: boolean } | null;

/** The number of an element in the page text. Throws an `EditError` for one that a script made. */
export const idOf = (el: Element) => {
  const id = el.getAttribute('data-kb-id');
  if (id === null) throw new EditError('that part is not written in the page');
  return Number(id);
};

/** Tags a person expects words in: left without any, they say so while the frame is edited. */
const WORDY = 'h1, h2, h3, h4, h5, h6, p, button, a, label, li, td, th, blockquote, figcaption, legend, dt, dd';
const EMPTY_CSS = `[data-kb-empty]::before { content: 'Empty text'; opacity: 0.7; }
[data-kb-empty] { min-height: 1.2em; }
[data-kb-hollow] { min-height: 64px; align-items: center; justify-content: center; border-radius: 8px;
  outline: 1.5px dashed #8b938d; outline-offset: -1.5px; }
img[data-kb-id]:not([src]):not([srcset]) {
  content: url("data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='0' height='0'/>"); }
[data-kb-hollow]::before { content: 'Empty. Insert into it.'; font: 400 12px system-ui, sans-serif; color: #66736b; }
[data-kb-lifted] { opacity: 0.3 !important; }
[data-kb-lifted], [data-kb-lifted] * { pointer-events: none !important; }`;

/** One frame while it is edited: every change goes to the page text and to the copy on screen. */
export class FrameSession {
  frame: HTMLIFrameElement | null = null;
  private readonly backs = new Map<number, Back>();
  private read: { text: string; doc: Document } | null = null;
  private building = 0;
  /** Copies being made: until the last one is there, the one on screen is behind the text. */
  private pending = 0;
  private closed = false;
  /** Parts somebody waits on (a picture on its way): each is found again when the copy is made anew. */
  readonly tracked = new Set<{ el: HTMLElement | null; mark: string }>();

  constructor(private readonly deps: SessionDeps) {}

  get doc(): Document | null {
    return this.frame?.contentDocument ?? null;
  }

  get file(): OpenFile {
    const f = this.deps.store.get(this.deps.boardId);
    if (!f) throw new Error('the frame is not open');
    return f;
  }

  /** Load the page and show the copy. Resolves to a draft that was left behind, if there is one. */
  async open(rev: number): Promise<{ text: string; older: boolean } | null> {
    const file = await this.deps.store.load(this.deps.boardId, rev);
    const left = this.deps.store.leftBehind(file);
    if (left && !left.older) this.replace(left.text);
    await this.rebuild();
    return left?.older ? left : null;
  }

  /** Put another text in the place of the page, as one step. */
  replace(text: string): void {
    const file = this.file;
    const before = file.text;
    this.deps.store.set(this.deps.boardId, text);
    this.deps.record({
      kind: 'frame',
      boardId: this.deps.boardId,
      path: file.entry,
      before,
      after: text,
      tag: newTag(),
    });
  }

  /** Make the copy again from the text. What was scrolled stays where it was. */
  async rebuild(): Promise<boolean> {
    const mine = (this.building += 1);
    const host = this.deps.host();
    if (!host) return false;
    const file = this.file;
    const url = this.deps.url(file.saver.rev, file.entry);
    const { w, h } = this.deps.size();
    this.pending += 1;
    let frame: HTMLIFrameElement;
    try {
      // a frame that was never saved is served nowhere yet
      const tags = file.saver.rev ? await this.deps.tags(url) : '';
      frame = await makeCopy({ host, source: file.text, url, tags, width: w, height: h });
    } finally {
      this.pending -= 1;
    }
    if (this.closed || mine !== this.building) {
      frame.remove();
      return false;
    }
    const doc = frame.contentDocument!;
    const style = doc.createElement('style');
    style.setAttribute('data-kb-still', '');
    style.textContent = EMPTY_CSS;
    doc.head.appendChild(style);
    const old = this.frame;
    for (const t of this.tracked) t.el = doc.querySelector<HTMLElement>(`[${COMING}="${t.mark}"]`);
    old?.contentDocument?.querySelectorAll('[data-kb-id]').forEach((el) => {
      if (!el.scrollTop && !el.scrollLeft) return;
      const same = doc.querySelector(`[data-kb-id="${el.getAttribute('data-kb-id')}"]`);
      if (same) [same.scrollLeft, same.scrollTop] = [el.scrollLeft, el.scrollTop];
    });
    frame.style.visibility = '';
    host.querySelectorAll('iframe[data-copy]').forEach((f) => f !== frame && f.remove());
    this.frame = frame;
    this.markEmpty();
    return true;
  }

  /** The frame changed size on the plane. */
  resize(w: number, h: number): void {
    if (this.frame) Object.assign(this.frame.style, { width: `${w}px`, height: `${h}px` });
  }

  private markEmpty(): void {
    this.doc?.querySelectorAll(`${WORDY}, [data-kb-empty]`).forEach((el) => {
      const empty = !el.children.length && !el.textContent?.trim() && el.hasAttribute('data-kb-id');
      const drawnByCss = empty && !el.hasAttribute('data-kb-empty') && el.getBoundingClientRect().height > 0;
      // A button that is only an icon drawn by its style is not one whose words were taken out
      if (empty && !drawnByCss) el.setAttribute('data-kb-empty', '');
      else if (!empty) el.removeAttribute('data-kb-empty');
    });
    // A container nothing is in yet takes no room in the page: it shows itself only here
    this.doc?.querySelectorAll<HTMLElement>('div[data-kb-id]').forEach((el) => {
      const { display, flexDirection } = el.style;
      const hollow = display === 'flex' && flexDirection === 'column' && !el.children.length && !el.textContent?.trim();
      el.toggleAttribute('data-kb-hollow', hollow);
    });
  }

  /** The frame has a newer revision with one more file: what is put in from now on is read from there. */
  rebase(): void {
    const file = this.file;
    this.doc?.querySelector('base[data-kb-still]')?.setAttribute('href', this.deps.url(file.saver.rev, file.entry));
  }

  /** The element whose words were just taken out. */
  setEmpty(el: Element): void {
    el.setAttribute('data-kb-empty', '');
  }

  /**
   * Make a change in the page and show it, as one undo step.
   * @param make - Makes it on the page as it is then; read element numbers inside, not before.
   * @param into - Fold it into this step when that can be done.
   * @param box - The change writes this box of a picture anew: every page of the history gets it, not only this one.
   * @returns The step's tag, or `null` when nothing changed.
   */
  commit(make: Make, into?: number, box?: { mark: string; to: Settle }): number | null {
    const doc = this.doc;
    if (!doc) return null;
    if (/<style data-kb-edits>/.test(this.file.text)) {
      // The old editor's rules would win over what is set by hand, so they move onto their elements first
      let moved: Change | null = null;
      try {
        moved = moveKbEdits(this.file.text);
      } catch (e) {
        if (!(e instanceof EditError)) throw e;
      }
      if (moved) {
        // tried on the page the copy is numbered for: a change that is refused leaves no step of its own behind
        make(this.file.text);
        this.apply(doc, moved);
      }
    }
    return this.apply(doc, make(this.file.text), into, box);
  }

  private apply(doc: Document, change: Change, into?: number, box?: { mark: string; to: Settle }): number | null {
    if (!change.edits.length) return null;
    const file = this.file;
    const before = file.text;
    let after = applyEdits(before, change.edits);
    const css = readHeadBlock(before, SIZES);
    const parts = css ? sizedParts(doc, css) : [];
    const live = [...change.live];
    let back = applyTracked(doc, change.live);
    if (parts.length && readHeadBlock(after, SIZES) === css) {
      const next = followParts(parts);
      if (next !== css) {
        const follow = headBlock(after, SIZES, next);
        after = applyEdits(after, follow.edits);
        const first = back;
        const second = applyTracked(doc, follow.live);
        back = () => {
          second();
          first();
        };
        live.push(...follow.live);
      }
    }
    this.markEmpty();
    this.deps.store.set(this.deps.boardId, after);
    const old = into === undefined ? undefined : this.backs.get(into);
    let merged = false;
    let last = true;
    if (into !== undefined && box) {
      const was = this.deps.settle(into, box.mark, box.to);
      merged = !!was;
      last = !!was?.last;
    } else if (into !== undefined) merged = this.deps.merge(into, after);
    if (into !== undefined && merged && last && old?.doc === doc) {
      const [first, second] = [old.back, back];
      this.backs.set(into, {
        doc,
        live: [...old.live, ...live],
        back: () => {
          second();
          first();
        },
      });
      return into;
    }
    if (into !== undefined && merged) {
      // what was noted for the steps since speaks of a page that never was now: the copy is made again for those
      this.backs.clear();
      return into;
    }
    const tag = newTag();
    this.backs.set(tag, { doc, live, back });
    this.deps.record({ kind: 'frame', boardId: this.deps.boardId, path: file.entry, before, after, tag });
    return tag;
  }

  /** The steps were changed behind the copy: the next undo or redo makes it again. */
  forgetSteps(): void {
    this.backs.clear();
  }

  /** An undo or a redo put another text in the store: show it. Resolves `true` when the copy had to be made again. */
  async travelled(tag: number | undefined, dir: 'undo' | 'redo'): Promise<boolean> {
    const doc = this.doc;
    const known = tag === undefined ? undefined : this.backs.get(tag);
    if (this.pending || !doc || known?.doc !== doc) return this.rebuild();
    if (dir === 'undo') known.back();
    else known.back = applyTracked(doc, known.live);
    this.markEmpty();
    return false;
  }

  private writtenPage(): Document {
    const text = this.file.text;
    if (this.read?.text !== text) this.read = { text, doc: written(text) };
    return this.read.doc;
  }

  /** Whether changing any of these by hand means keeping the frame as it looks now. */
  drawn(els: (Element | null)[]): boolean {
    const page = this.writtenPage();
    return els.some((el) => !!el && el !== this.doc?.body && el !== this.doc?.documentElement && mustAsk(el, page));
  }

  /** Whether a script put the things of any of these boxes in another order than the page has. */
  shuffled(boxes: (Element | null)[]): boolean {
    const page = this.writtenPage();
    return boxes.some((box) => !!box && rearranged(box, page));
  }

  /** Whether a script makes any of what the frame shows: a new thing then has no sure place in the page. */
  get makes(): boolean {
    return !!this.doc && makesContent(this.doc, this.writtenPage());
  }

  /** Whether the frame shows a drawing that cannot be read (made with a picture from another site), so not be kept. */
  get unreadable(): boolean {
    return !!this.doc?.querySelector(`[${UNREAD}]`);
  }

  /** Give a part the frame draws itself a size: the frame keeps running. */
  sizeDrawn(el: Element, decls: Record<string, string>): number | null {
    const place = placeOf(el);
    return this.commit((s) => {
      const css = readHeadBlock(s, SIZES);
      return headBlock(s, SIZES, withSize(css, place, { ...sizeAt(css, place), ...decls }));
    });
  }

  private asDrawn(marks: (Element | null)[]) {
    const doc = this.doc!;
    // The sizes set for drawn parts become their own, because their rules look for places that no longer hold
    const parts = sizedParts(doc, readHeadBlock(this.file.text, SIZES)).filter((p) => p.el);
    const was = parts.map((p) => p.el!.getAttribute('style'));
    parts.forEach((p) => {
      const own = p.el!.getAttribute('style')?.trim() ?? '';
      p.el!.setAttribute('style', `${own}${own && !own.endsWith(';') ? ';' : ''} ${p.body}`.trim());
    });
    try {
      return drawnPage(doc, marks);
    } finally {
      parts.forEach((p, i) =>
        was[i] === null ? p.el!.removeAttribute('style') : p.el!.setAttribute('style', was[i]!),
      );
    }
  }

  /** Whether the frame, kept as it looks, would hold more than a frame may. */
  tooBig(): boolean {
    const bytes = (s: string) => new TextEncoder().encode(s).length;
    const beside = this.file.files.filter((f) => f.path !== this.file.entry).reduce((n, f) => n + bytes(f.text), 0);
    return bytes(this.asDrawn([]).text) + beside > this.deps.limitBytes;
  }

  /**
   * Keep the frame as it looks now: save it so, as a new version of the same frame and one undo step.
   * @param els - Parts to find again in the new copy.
   * @throws When it could not be saved; the frame is then as it was.
   */
  async keep(els: (Element | null)[]): Promise<{ els: (HTMLElement | null)[] | null; tag: number } | null> {
    const { store, boardId } = this.deps;
    const file = this.file;
    // What was changed before goes first, so that a refusal below leaves exactly that
    if (!(await store.flush(boardId, true))) {
      store.back(boardId, file.text);
      throw new Error('not saved');
    }
    // left meanwhile: nothing was asked of the frame yet but a save
    if (this.closed) return null;
    const before = file.text;
    const { text, places } = this.asDrawn(els);
    store.set(boardId, text);
    if (!(await store.flush(boardId, true))) {
      store.back(boardId, before);
      throw new Error('not saved');
    }
    const tag = newTag();
    this.deps.record({ kind: 'frame', boardId, path: file.entry, before, after: text, tag });
    await this.rebuild();
    const doc = this.doc;
    // left meanwhile: the frame is kept, and there is nothing on screen to go on with
    if (this.closed || !doc) return { tag, els: null };
    return { tag, els: places.map((id) => (id === null ? null : byId(doc, id))) };
  }

  /** Set several declarations of one element as one change. */
  styles(el: Element, decls: Record<string, string | null>): Make {
    return (s) =>
      together(
        s,
        Object.entries(decls).map(
          ([p, v]) =>
            (now: string) =>
              setStyle(now, idOf(el), p, v),
        ),
      );
  }

  /** Whether a copy is being made: nothing may be changed until it is there. */
  get making(): boolean {
    return this.pending > 0;
  }

  /** The frame is being left: nothing is shown any more. */
  get closing(): boolean {
    return this.closed;
  }

  close(): void {
    this.closed = true;
    this.building += 1;
  }
}
