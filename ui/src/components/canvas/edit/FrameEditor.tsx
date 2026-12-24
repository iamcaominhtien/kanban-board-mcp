/**
 * Editing the page of a frame where it stands on the canvas: pointing, selecting, typing, moving and resizing its
 * parts (boards EditSelect, EditText, EditMove, EditReach). It is drawn over the frame's edit copy, which never gets
 * the pointer or the keys itself.
 */
import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useReducer,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from 'react';
import { boardFileUrl, canvasFailure, type CanvasBoard } from '../../../api/canvases';
import { AskDialog } from '../safety/AskDialog';
import { FloatBar } from '../shell/PlaneBits';
import { menuAt, menuAtPoint, type Entries, type MenuAt } from '../shell/PopMenu';
import { ShellIcon } from '../shell/ShellIcon';
import shell from '../shell/Shell.module.css';
import { axisOf, backInLine, dropAt, isFree, stepPlace, writtenIndex, type Drop } from './drop';
import { servedTags } from './editCopy';
import type { FrameStore } from './frameStore';
import { detachStyle, type Box } from './geometry';
import { liftGhost, type Ghost } from './ghost';
import type { FrameStep } from './history';
import { nameOf } from './names';
import { freeSpot, holdOn, snap, type Guide, type Named } from './place';
import { preview, restore, sizeTo, startSize, type Resized, type Start } from './resize';
import { runIn, type Run, type Typing } from './runs';
import { FrameSession, idOf, type Make } from './session';
import { placeOf } from './sizes';
import { EditError, duplicate, move, remove, reorder, setStyle, setText, together, applyEdits } from './source';
import { TextBox } from './TextBox';
import styles from './FrameEditor.module.css';

export interface FrameEditorHandle {
  /** A key pressed while the canvas has the keyboard. `true` when it was for the frame. */
  key: (e: KeyboardEvent) => boolean;
  /** Stop a drag or a resize; `false` when there is none. */
  cancel: () => boolean;
  /** One step out: what holds the selected part, then nothing selected. `false` when there is nothing to leave. */
  up: () => boolean;
  /** End the typing and keep the words. */
  finish: () => void;
  /** Whether a part is selected. */
  selected: () => boolean;
  clear: () => void;
  /** Undo or redo put another page text in the store. */
  travelled: (tag: number | undefined, dir: 'undo' | 'redo') => void;
}

interface Props {
  handle: Ref<FrameEditorHandle>;
  canvasId: string;
  board: CanvasBoard;
  store: FrameStore;
  /** The most a frame may hold, in bytes. */
  limitBytes: number;
  /** Where the frame stands on the plane, in screen pixels of the plane. */
  at: { left: number; top: number };
  zoom: number;
  /** The part of the plane no panel covers. */
  room: { w: number; h: number };
  clear: { left: number; right: number; height: number };
  /** Another tool is in hand: the pointer is not for the parts of the frame. */
  passive: boolean;
  /** The frame is being brought into view. */
  entering: boolean;
  host: () => HTMLElement | null;
  record: (step: FrameStep) => void;
  merge: (tag: number, after: string) => boolean;
  /** Undo everything back to before this step. */
  undoTo: (tag: number) => void;
  /** A press inside the frame. `false` when something else has to be answered first. */
  onPress: () => boolean;
  /** Move the plane by so many screen pixels. */
  onPan: (dx: number, dy: number) => void;
  onMenu: (at: MenuAt, entries: Entries, label: string, testId: string) => void;
  /** Start a comment at a place of the frame (0 to 1 each way); without it nobody may comment. */
  onComment?: (x: number, y: number) => void;
  onLeave: () => void;
  /** The frame could not be opened for editing. */
  onFail: (error: unknown) => void;
  say: (text: string, action?: { label: string; run: () => void }) => () => boolean;
}

type Side = 'nw' | 'n' | 'ne' | 'w' | 'e' | 'sw' | 's' | 'se';
const SIDES: Side[] = ['nw', 'n', 'ne', 'w', 'e', 'sw', 's', 'se'];

interface Dragging {
  kind: 'move';
  el: HTMLElement;
  /** What a release without a move selects. */
  hit: Element;
  from: { x: number; y: number };
  last: { x: number; y: number; ctrl: boolean; shift: boolean };
  moved: boolean;
  free: boolean;
  ghost?: Ghost;
  drop?: Drop | null;
  spot?: ReturnType<typeof freeSpot>;
  /** Where a free part is now, in the box it is placed in. */
  to?: { x: number; y: number };
  box?: Box;
  others?: Named[];
  old: string | null;
}
interface Resizing {
  kind: 'resize';
  el: HTMLElement;
  side: Side;
  from: { x: number; y: number };
  moved: boolean;
  start: Start;
  angle: number;
  drawn: boolean;
  spot: ReturnType<typeof freeSpot> | null;
  out?: Resized;
  decls?: Record<string, string>;
  /** It ended at the size it began with. */
  kept?: boolean;
}

const ARROWS: Record<string, string> = { ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓' };

type Ask = { kind: 'question'; yes: () => void } | { kind: 'older'; text: string };

/** How far the pointer goes before a press becomes a drag, in screen pixels. */
const DRAG_FROM = 4;
/** How near counts as in line, in screen pixels. */
const NEAR = 6;
/** Within this much of the upper or lower edge of the plane a drag moves the plane. */
const EDGE = 40;
/** Arrow keys within this time are one step. */
const TOGETHER_MS = 1000;
/** What keeps a click on a word from selecting the letters' own mark instead of the sentence. */
const MARKS = /^(b|i|em|strong|u|s|small|mark|sub|sup|br|wbr|font)$/;
const NOT_SEEN =
  'script, style, template, noscript, link, meta, title, base, br, wbr, [data-kb-ghost], [data-kb-ghost] *';
const SVG = 'http://www.w3.org/2000/svg';

const boxOf = (el: Element): Box => {
  const { x, y, width, height } = el.getBoundingClientRect();
  return { x, y, width, height };
};
const ownWords = (el: Element) => Array.from(el.childNodes).some((n) => n.nodeType === 3 && !!n.nodeValue?.trim());
const whole = (el: Element) => el.localName === 'body' || el.localName === 'html';
const isMedia = (el: Element) => /^(img|svg|canvas|video|iframe)$/.test(el.localName);

const inWords = (el: Element) =>
  /^(inline|contents)/.test(el.ownerDocument.defaultView?.getComputedStyle(el).display || 'inline');

/** The part a click takes: a drawing as a whole, and a sentence rather than one word set bold in it. */
function outOf(el: Element): Element {
  let at = el;
  if (at.namespaceURI === SVG)
    while (at.localName !== 'svg' || at.parentElement?.namespaceURI === SVG) {
      if (!at.parentElement) break;
      at = at.parentElement;
    }
  // a bold title on a line of its own is a thing, not a word in a sentence
  while (MARKS.test(at.localName) && at.parentElement && ownWords(at.parentElement) && inWords(at))
    at = at.parentElement;
  return at.localName === 'html' ? at.ownerDocument.body : at;
}

function stackAt(doc: Document, x: number, y: number): Element[] {
  return doc.elementsFromPoint(x, y).filter((e) => !e.closest('[data-kb-ghost]'));
}

/** Scroll what holds a part, inside the frame only, until it shows. */
function reveal(el: Element): void {
  const doc = el.ownerDocument;
  for (let at = el.parentElement; at; at = at.parentElement) {
    const root = at === doc.documentElement;
    if (!root && !/auto|scroll/.test(doc.defaultView!.getComputedStyle(at).overflowY)) continue;
    const r = el.getBoundingClientRect();
    const b = root ? { top: 0, bottom: doc.defaultView!.innerHeight } : at.getBoundingClientRect();
    if (r.top < b.top) at.scrollTop -= b.top - r.top;
    else if (r.bottom > b.bottom) at.scrollTop += Math.min(r.bottom - b.bottom, r.top - b.top);
  }
}

/** The declarations that put a free part somewhere without its width changing. */
function putAt(
  el: HTMLElement,
  old: string | null,
  base: Record<string, string>,
  x: number,
  y: number,
  spot: { width: number; room: number },
) {
  const decls = { ...base, ...holdOn(x, y, spot.width, spot.room) };
  if (spot.width > spot.room + 0.5) delete decls['max-width'];
  preview(el, old, decls);
  if (Math.abs(el.offsetWidth - Math.round(spot.width)) > 1 && !base.width) {
    decls['box-sizing'] = 'border-box';
    decls.width = `${Math.ceil(spot.width * 100) / 100}px`;
    preview(el, old, decls);
  }
  return decls;
}

const FREE = ['position', 'left', 'top', 'right', 'bottom', 'margin', 'width', 'height', 'box-sizing', 'max-width'];

/** Put a part before another one in a box. Numbers are read from the page as it then is. */
const placeMake =
  (el: Element, parent: Element, before: Element | null): Make =>
  (s) => {
    const index = writtenIndex(parent, el, before);
    if (index === null) throw new EditError('that place is not written in the page');
    return el.parentElement === parent ? reorder(s, idOf(el), index) : move(s, idOf(el), idOf(parent), index);
  };

const px = (n: number) => String(Math.round(n));
const sizeWords = (r: { width: number; height: number }) => `${px(r.width)} × ${px(r.height)}`;

/** The parts of one open frame under the pointer and the keyboard, drawn over its edit copy. */
export function FrameEditor(props: Props) {
  const { handle, board, zoom, at, room, passive, entering } = props;
  const now = useRef(props);
  now.current = props;
  const layer = useRef<HTMLDivElement>(null);
  const [, draw] = useReducer((n: number) => n + 1, 0);
  const [ready, setReady] = useState(false);
  const [working, setWorking] = useState(false);
  const [sel, setSelected] = useState<Element | null>(null);
  const selRef = useRef<Element | null>(null);
  const setSel = useCallback((el: Element | null) => {
    selRef.current = el;
    setSelected(el);
  }, []);
  const [hover, setHover] = useState<Element | null>(null);
  const [ring, setRing] = useState<Element | null>(null);
  /** The part that was selected with Enter: the keyboard's ring stays around it while it is the selected one. */
  const [byKey, setByKey] = useState<Element | null>(null);
  const [typing, setTyping] = useState<Run | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [guides, setGuides] = useState<Guide[]>([]);
  const [told, setTold] = useState<string | null>(null);
  const [shift, setShift] = useState(false);
  const act = useRef<Dragging | Resizing | null>(null);
  const ender = useRef<(() => void) | null>(null);
  const queued = useRef<{ x: number; y: number; twice: boolean } | null>(null);
  const nudged = useRef<{ tag: number; at: number; el: Element } | null>(null);
  const session = useRef<FrameSession | null>(null);
  const boardId = board.id;

  // ---- opening and leaving ----
  useEffect(() => {
    const p = now.current;
    const s = new FrameSession({
      boardId,
      store: p.store,
      host: () => now.current.host(),
      url: (rev, entry) => boardFileUrl(p.canvasId, boardId, rev, entry),
      size: () => ({ w: now.current.board.w, h: now.current.board.h }),
      tags: (url) =>
        fetch(url)
          .then((r) => (r.ok ? r.text() : ''))
          .then(servedTags)
          .catch(() => ''),
      limitBytes: p.limitBytes,
      record: (step) => now.current.record(step),
      merge: (tag, after) => now.current.merge(tag, after),
    });
    session.current = s;
    let off = false;
    s.open(p.board.content?.rev ?? 0).then(
      (older) => {
        if (off) return;
        setReady(true);
        if (older) setAsk({ kind: 'older', text: older.text });
      },
      (e: unknown) => !off && now.current.onFail(e),
    );
    return () => {
      off = true;
      s.close();
    };
  }, [boardId]);

  /** The same part in a copy that was made anew. */
  const again = useCallback(
    async (rebuild: () => Promise<boolean>) => {
      const place = selRef.current?.isConnected ? placeOf(selRef.current) : null;
      const made = await rebuild().catch(() => false);
      if (made && place) {
        let same: Element | null = null;
        try {
          same = session.current?.doc?.querySelector(place) ?? null;
        } catch {
          // the place cannot be named any more
        }
        setSel(same);
      } else if (selRef.current && selRef.current.ownerDocument !== session.current?.doc) setSel(null);
      setHover(null);
      setRing(null);
      draw();
    },
    [setSel],
  );

  /** Whether a part belongs to the copy that is on screen now (one of a copy taken away still counts as connected). */
  const here = (el: Element | null | undefined): el is Element =>
    !!el && el.isConnected && el.ownerDocument === session.current?.doc;
  // In the middle of typing or a drag nothing is taken from under the hand: `settled` counts their ends
  const [settled, countSettled] = useReducer((n: number) => n + 1, 0);
  const typingNow = useRef(false);
  typingNow.current = !!typing;
  const asking = useRef(false);
  asking.current = !!ask || working;
  const busy = useCallback(() => typingNow.current || asking.current || !!act.current, []);

  // somebody else changed the frame, and there is nothing of ours to keep
  const rev = board.content?.rev ?? 0;
  useEffect(() => {
    const s = session.current;
    const f = now.current.store.get(boardId);
    if (!ready || !s || !f || busy() || f.saver.dirty || rev <= f.saver.rev) return;
    void now.current.store.load(boardId, rev, busy).then(
      (got) => (got === f ? undefined : again(() => s.rebuild())),
      () => undefined,
    );
  }, [rev, ready, boardId, again, busy, typing, ask, working, settled]);

  useLayoutEffect(() => {
    session.current?.resize(board.w, board.h);
    draw();
  }, [board.w, board.h]);

  // pictures and fonts that arrive late move things
  const doc = ready ? session.current?.doc : null;
  useEffect(() => {
    if (!doc) return;
    const f = () => draw();
    doc.addEventListener('load', f, true);
    return () => doc.removeEventListener('load', f, true);
  }, [doc]);

  useEffect(() => {
    const f = (e: KeyboardEvent) => setShift(e.shiftKey);
    const lost = () => setShift(false);
    window.addEventListener('keydown', f, true);
    window.addEventListener('keyup', f, true);
    window.addEventListener('blur', lost);
    return () => {
      window.removeEventListener('keydown', f, true);
      window.removeEventListener('keyup', f, true);
      window.removeEventListener('blur', lost);
    };
  }, []);

  const tellTimer = useRef<number | undefined>(undefined);
  const tell = (words: string) => {
    setTold(words);
    window.clearTimeout(tellTimer.current);
    tellTimer.current = window.setTimeout(() => setTold(null), 1200);
  };
  useEffect(() => () => window.clearTimeout(tellTimer.current), []);

  // ---- changes ----
  /** Whether the frame takes changes at the moment. */
  const open = () => ready && !working && !ask && !session.current?.making;

  // Why the last change could not start: gone with its OK, or when another one starts
  /** Takes the message away; `false` when it was not there any more. */
  const refusal = useRef<(() => boolean) | null>(null);
  const refuse = (words: string) => {
    const close = now.current.say(words, { label: 'OK', run: () => void refusal.current?.() });
    refusal.current = () => {
      refusal.current = null;
      return close();
    };
  };

  // The Undo of that message is for this frame: gone when the frame is left
  const keptSaid = useRef<(() => boolean) | null>(null);
  useEffect(() => () => void keptSaid.current?.(), []);
  /** Take the frame before a longer change to it. When somebody else has it, `stop` puts back what was begun. */
  const claim = (stop: () => void) =>
    void now.current.store
      .get(boardId)
      ?.saver.claim()
      .catch((e: unknown) => {
        const f = canvasFailure(e);
        // without a connection the change is kept here and saved later
        if (f.status !== 423 && !f.holder) return;
        stop();
        const saver = now.current.store.get(boardId)?.saver;
        // a change was made before the answer came: the card that says whose to keep tells it
        if (saver?.dirty) return saver.refused(e);
        refuse(`${f.holder ?? 'Somebody else'} is editing this frame. Try again when they finish.`);
      });

  const safely = (f: () => void) => {
    try {
      f();
    } catch (e) {
      if (!(e instanceof EditError) && !(e instanceof Error)) throw e;
      now.current.say('This part cannot be changed here. Ask AI to change it instead.');
    }
    draw();
  };

  /**
   * Make a change to some parts, after the question when the frame draws one of them itself.
   * @param boxes - Boxes whose order the change counts on.
   * @param f - Makes it; gets the same parts, which are new ones when the frame was kept as it looks.
   */
  const change = (els: (Element | null)[], f: (els: (HTMLElement | null)[]) => void, boxes: Element[] = []) => {
    const s = session.current;
    if (!s) return;
    // a part of a copy that is gone has a number that now belongs to another one
    if (els.some((el) => el && !here(el))) return draw();
    if (!s.drawn(els) && !s.shuffled(boxes)) return safely(() => f(els as (HTMLElement | null)[]));
    refusal.current?.();
    if (s.unreadable) {
      refuse('Part of this frame is a drawing that cannot be kept, so ask AI to change it instead.');
      return;
    }
    if (s.tooBig()) {
      refuse('This frame is too big to change by hand, so ask AI to change it instead.');
      return;
    }
    const yes = async () => {
      setAsk(null);
      if (s.making || els.some((el) => el && !here(el))) {
        refuse('This frame changed a moment ago. Try again.');
        return;
      }
      setWorking(true);
      // not only from the next drawing on: a newer version may arrive before it
      asking.current = true;
      try {
        const kept = await s.keep(els);
        if (!kept) return;
        const { undoTo } = now.current;
        const closeSaid = now.current.say('This frame now stays as you see it.', {
          label: 'Undo',
          run: () => undoTo(kept.tag),
        });
        const parts = kept.els;
        if (!parts) return;
        keptSaid.current = closeSaid;
        setWorking(false);
        setSel(parts[0]);
        setHover(null);
        safely(() => f(parts));
      } catch {
        setWorking(false);
        refuse('The frame could not be changed. Nothing was lost. Try again.');
      }
    };
    setAsk({ kind: 'question', yes: () => void yes() });
  };

  const type = (run: Run) =>
    change([run.el], ([el]) => {
      if (!el) return;
      // The part may be a new one with the same words in it
      const same = el === run.el ? run : textRun(el, run.child);
      if (!same) return;
      setSel(outOf(el));
      setRing(null);
      setHover(null);
      setTyping(same);
      claim(() => {
        setTyping(null);
        now.current.store.unjot(boardId);
      });
    });
  const textRun = (el: HTMLElement, child: number | null): Run | null => {
    if (child === null) return runIn(el);
    const node = Array.from(el.childNodes).filter((n): n is Text => n.nodeType === 3)[child];
    return node ? { el, node, child } : runIn(el);
  };
  const wordsMake = (run: Run, words: string, t: Typing): Make => {
    const { text, lines } = t.written(words);
    return (src) =>
      together(src, [
        (x) => setText(x, idOf(run.el), text, run.child),
        ...(lines ? t.others.map((o) => (x: string) => setText(x, idOf(o.el), o.text, o.child)) : []),
        ...(lines ? [(x: string) => setStyle(x, idOf(run.el), 'white-space', 'pre-line')] : []),
      ]);
  };
  const jot = (run: Run, words: string, t: Typing) => {
    const f = now.current.store.get(boardId);
    if (!f || !here(run.el)) return;
    try {
      now.current.store.jot(boardId, applyEdits(f.text, wordsMake(run, words, t)(f.text).edits));
    } catch {
      // words that cannot go there are told about when the typing ends
    }
  };
  const typed = (run: Run, words: string | null, t: Typing) => {
    setTyping(null);
    const s = session.current;
    if (words === null || !s) {
      now.current.store.unjot(boardId);
      return draw();
    }
    if (!here(run.el) || !now.current.store.get(boardId)) return draw();
    safely(() => {
      const { text } = t.written(words);
      s.commit(wordsMake(run, words, t));
      if (!text && run.child === null) s.setEmpty(run.el);
    });
    // words that were refused, or came out the same, do not come back later
    now.current.store.unjot(boardId);
  };

  const drop = (el: HTMLElement, d: Drop) =>
    change(
      [el, d.parent, d.before],
      ([mine, parent, before]) => {
        if (!mine || !parent) return;
        session.current!.commit(placeMake(mine, parent, before));
        // Moved on screen in a new copy the part is another one
        if (mine.isConnected) setSel(mine);
      },
      [el.parentElement, d.parent].filter((b): b is HTMLElement => !!b),
    );

  const styleBy = (el: HTMLElement, decls: Record<string, string>, into?: number) =>
    session.current!.commit(session.current!.styles(el, decls), into);

  const moveFreely = (el: HTMLElement) =>
    change([el], ([mine]) => {
      if (!mine) return;
      const old = mine.getAttribute('style');
      const was = boxOf(mine);
      const out = detachStyle(mine);
      preview(mine, old, out);
      const spot = freeSpot(mine);
      let decls: Record<string, string> = { ...out, ...putAt(mine, old, out, spot.x, spot.y, spot) };
      const is = boxOf(mine);
      if (Math.abs(is.x - was.x) > 0.6 || Math.abs(is.y - was.y) > 0.6 || Math.abs(is.width - was.width) > 0.6)
        decls = out;
      restore(mine, old);
      styleBy(mine, decls);
    });

  const inLine = (el: HTMLElement) =>
    change([el], ([mine]) => {
      if (!mine) return;
      const s = session.current!;
      const old = mine.getAttribute('style');
      const was = boxOf(mine);
      for (const p of FREE) mine.style.removeProperty(p);
      // A part its page places freely stays so unless its own style says otherwise
      const forced = isFree(mine);
      if (forced) mine.style.setProperty('position', 'static');
      const d = backInLine(mine, { x: was.x + was.width / 2, y: was.y + was.height / 2 });
      restore(mine, old);
      const off = s.styles(mine, {
        ...Object.fromEntries(FREE.map((p) => [p, null])),
        ...(forced ? { position: 'static' } : {}),
      });
      const goes = d?.parent.hasAttribute('data-kb-id') ? d : null;
      const tag = s.commit((src) => together(src, [off, ...(goes ? [placeMake(mine, goes.parent, goes.before)] : [])]));
      // A badge does not become a bar because a column stretches what is in it
      if (tag && goes && mine.isConnected && boxOf(mine).width > Math.max(was.width * 1.5, was.width + 24))
        styleBy(mine, { width: 'fit-content' }, tag);
    });
  const toggleFree = (el: Element) => (isFree(el) ? inLine(el as HTMLElement) : moveFreely(el as HTMLElement));

  const doubleUp = (el: Element) =>
    change([el], ([mine]) => {
      if (!mine) return;
      const s = session.current!;
      const free = isFree(mine);
      const tag = s.commit((src) => duplicate(src, idOf(mine)));
      const copy = mine.nextElementSibling as HTMLElement | null;
      if (!tag || !copy) return;
      if (free) {
        const old = copy.getAttribute('style');
        const spot = freeSpot(copy);
        const decls = putAt(copy, old, {}, spot.x + 10, spot.y + 10, spot);
        restore(copy, old);
        styleBy(copy, decls, tag);
      }
      setSel(copy);
    });

  const erase = (el: Element) =>
    change([el], ([mine]) => {
      if (!mine) return;
      setSel(null);
      setHover(null);
      session.current!.commit((src) => remove(src, idOf(mine)));
    });

  /** Let a side follow what is inside again. */
  const automatic = (el: HTMLElement, side: Side) => {
    const s = session.current!;
    const decls: Record<string, string> = side === 'e' || side === 'w' ? { width: 'fit-content' } : { height: 'auto' };
    if (s.drawn([el])) s.sizeDrawn(el, decls);
    else styleBy(el, decls);
  };

  // ---- pointer ----
  const pointOf = (e: { clientX: number; clientY: number }) => {
    const r = layer.current!.getBoundingClientRect();
    return { x: (e.clientX - r.x) / now.current.zoom, y: (e.clientY - r.y) / now.current.zoom };
  };
  const pick = (x: number, y: number): Element | null => {
    const d = session.current?.doc;
    if (!d) return null;
    const hit = stackAt(d, x, y)[0];
    return hit ? outOf(hit) : d.body;
  };
  const typeAt = (x: number, y: number) => {
    const d = session.current?.doc;
    const deep = d && stackAt(d, x, y)[0];
    if (!deep) return;
    const run = runIn(deep, { x, y }) ?? runIn(outOf(deep), { x, y });
    if (run) type(run);
  };
  // a click made while the frame was still being opened
  useEffect(() => {
    const q = queued.current;
    if (!ready || !q) return;
    queued.current = null;
    setSel(pick(q.x, q.y));
    if (q.twice) typeAt(q.x, q.y);
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps

  // The layer holds the pointer from the first press on a handle, so a double click there arrives at the layer
  const gripped = useRef<Side | null>(null);
  const press = (e: React.PointerEvent) => {
    if (e.button === 1) return;
    gripped.current = null;
    e.stopPropagation();
    if (!props.onPress() || e.button !== 0) return;
    const p = pointOf(e);
    if (!open()) {
      if (!ready) queued.current = { ...p, twice: false };
      return;
    }
    const d = session.current!.doc!;
    setRing(null);
    setTold(null);
    const cur = selRef.current;
    if (e.ctrlKey || e.metaKey) {
      const under = [...new Set(stackAt(d, p.x, p.y).map(outOf))].filter((x) => !whole(x));
      if (under.length) setSel(under[(under.indexOf(cur as Element) + 1) % under.length]);
      return;
    }
    const hit = pick(p.x, p.y);
    if (!hit) return;
    // What is selected is what a drag moves, also when it lies under something; a click takes what is on top
    const within = cur && !whole(cur) && (cur.contains(hit) || stackAt(d, p.x, p.y).some((x) => outOf(x) === cur));
    const el = within ? cur : hit;
    if (!within) setSel(hit);
    layer.current?.setPointerCapture(e.pointerId);
    act.current = {
      kind: 'move',
      el: el as HTMLElement,
      hit,
      from: { x: e.clientX, y: e.clientY },
      last: { x: e.clientX, y: e.clientY, ctrl: false, shift: false },
      moved: false,
      free: false,
      old: null,
    };
  };

  const grab = (e: React.PointerEvent, side: Side) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const el = selRef.current as HTMLElement | null;
    if (!props.onPress() || !open() || !el) return;
    gripped.current = side;
    layer.current?.setPointerCapture(e.pointerId);
    const s = session.current!;
    const m = /^matrix\(([^,]+), ([^,]+)/.exec(el.ownerDocument.defaultView!.getComputedStyle(el).transform);
    act.current = {
      kind: 'resize',
      el,
      side,
      from: { x: e.clientX, y: e.clientY },
      moved: false,
      start: startSize(el),
      angle: m ? Math.atan2(Number(m[2]), Number(m[1])) : 0,
      drawn: s.drawn([el]),
      spot: isFree(el) ? freeSpot(el) : null,
    };
  };

  const lift = (a: Dragging) => {
    a.moved = true;
    a.free = isFree(a.el);
    a.old = a.el.getAttribute('style');
    setHover(null);
    setGuides([]);
    if (a.free) {
      a.spot = freeSpot(a.el);
      a.box = boxOf(a.el);
      a.others = lined(a.el);
      return;
    }
    a.ghost = liftGhost(a.el, nameOf(a.el));
    a.el.setAttribute('data-kb-lifted', '');
  };
  /** What a free part can line up with: everything of some size that is not in it and does not hold it. */
  const lined = (el: Element): Named[] =>
    Array.from(el.ownerDocument.body.querySelectorAll('*'))
      .filter((x) => !x.matches(NOT_SEEN) && !x.contains(el) && !el.contains(x) && !x.parentElement?.closest('svg'))
      .slice(0, 400)
      .map((x) => ({ box: boxOf(x), name: nameOf(x) }))
      .filter((x) => x.box.width >= 8 && x.box.height >= 8);

  const follow = (a: Dragging) => {
    const z = now.current.zoom;
    const layerBox = layer.current!.getBoundingClientRect();
    const p = { x: (a.last.x - layerBox.x) / z, y: (a.last.y - layerBox.y) / z };
    const startAt = { x: (a.from.x - layerBox.x) / z, y: (a.from.y - layerBox.y) / z };
    let dx = p.x - startAt.x;
    let dy = p.y - startAt.y;
    if (!a.free) {
      a.ghost!.move(dx, dy);
      a.drop = dropAt(a.el, p);
      return draw();
    }
    const page = { x: 0, y: 0, width: now.current.board.w, height: now.current.board.h };
    const axes = { x: true, y: true };
    if (a.last.shift) {
      if (Math.abs(dx) >= Math.abs(dy)) [dy, axes.y] = [0, false];
      else [dx, axes.x] = [0, false];
    }
    const box = a.box!;
    const near = a.last.ctrl ? null : snap({ ...box, x: box.x + dx, y: box.y + dy }, a.others!, page, NEAR / z, axes);
    if (near) [dx, dy] = [dx + near.dx, dy + near.dy];
    // never lost past the edge of the frame
    dx = Math.max(-box.x, Math.min(dx, Math.max(-box.x, page.width - box.x - box.width)));
    dy = Math.max(-box.y, Math.min(dy, Math.max(-box.y, page.height - box.y - box.height)));
    const spot = a.spot!;
    a.to = { x: spot.x + dx / spot.scale, y: spot.y + dy / spot.scale };
    preview(a.el, a.old, {
      // over any rule of the page: this is only what is seen while it is dragged
      left: `${a.to.x}px !important`,
      top: `${a.to.y}px !important`,
      right: 'auto !important',
      bottom: 'auto !important',
      width: `${spot.width}px !important`,
      'box-sizing': 'border-box !important',
    });
    setGuides(near?.guides ?? []);
    draw();
  };

  // near the upper or lower edge of the plane a drag takes the plane along, slowly
  const rolling = useRef<number | undefined>(undefined);
  const roll = () => {
    const a = act.current;
    rolling.current = undefined;
    if (!a || a.kind !== 'move' || !a.moved) return;
    const p = now.current;
    const r = layer.current!.getBoundingClientRect();
    const top = r.y - p.at.top;
    const bottom = top + p.room.h;
    const up = a.last.y < top + EDGE && r.top < top + EDGE;
    const down = a.last.y > bottom - EDGE && r.bottom > bottom - EDGE;
    if (!up && !down) return;
    // the press moves with the page, so that the part stays under the pointer
    const step = up ? 6 : -6;
    a.from.y += step;
    p.onPan(0, step);
    rolling.current = requestAnimationFrame(() => {
      if (act.current !== a) return;
      follow(a);
      roll();
    });
  };
  useEffect(() => () => void (rolling.current && cancelAnimationFrame(rolling.current)), []);

  const pull = (a: Resizing, e: React.PointerEvent) => {
    const z = now.current.zoom * a.start.scale;
    const [sx, sy] = [(e.clientX - a.from.x) / z, (e.clientY - a.from.y) / z];
    // a tilted part grows along its own sides
    const [cos, sin] = [Math.cos(a.angle), Math.sin(a.angle)];
    let dx = sx * cos + sy * sin;
    let dy = -sx * sin + sy * cos;
    if (a.side.includes('w')) dx = -dx;
    if (a.side.includes('n')) dy = -dy;
    if (e.altKey) [dx, dy] = [dx * 2, dy * 2];
    const wide = /[ew]/.test(a.side);
    const high = /[ns]/.test(a.side);
    const { start } = a;
    let w = wide ? Math.max(8, start.width + dx) : start.width;
    let h = high ? Math.max(8, start.height + dy) : start.height;
    if (e.shiftKey && start.width && start.height) {
      const by =
        !high || (wide && Math.abs(w / start.width - 1) >= Math.abs(h / start.height - 1))
          ? w / start.width
          : h / start.height;
      // It cannot get wider than the box it is in, so there it does not get taller either
      const most = start.room === null || a.drawn ? by : Math.max(1, start.room / start.width);
      [w, h] = [start.width, start.height].map((n) => Math.max(8, n * Math.min(by, most)));
    }
    const both = e.shiftKey || isMedia(a.el);
    const want = { ...(wide || both ? { width: w } : {}), ...(high || both ? { height: h } : {}) };
    a.out = sizeTo(a.el, start, want, a.drawn, NEAR / z);
    a.decls = a.out.decls;
    if (a.spot && !a.drawn) {
      const width = want.width === undefined ? a.spot.width : a.el.offsetWidth;
      const height = a.el.offsetHeight;
      const x = a.spot.x + (e.altKey ? (start.width - width) / 2 : a.side.includes('w') ? start.width - width : 0);
      const y = a.spot.y + (e.altKey ? (start.height - height) / 2 : a.side.includes('n') ? start.height - height : 0);
      a.decls = putAt(a.el, start.old, a.out.decls, x, y, { width, room: a.spot.room });
    }
    draw();
  };

  const glide = (e: React.PointerEvent) => {
    const a = act.current;
    if (!a) {
      if (e.pointerType === 'touch' || !open() || typing) return;
      const p = pointOf(e);
      const hit = pick(p.x, p.y);
      if (hit !== hover) setHover(hit);
      return;
    }
    e.stopPropagation();
    if (!a.moved) {
      if (Math.hypot(e.clientX - a.from.x, e.clientY - a.from.y) < DRAG_FROM) return;
      if (a.kind === 'move') {
        // the page itself stays where it is
        if (whole(a.el)) return;
        lift(a);
      } else a.moved = true;
      claim(() => act.current === a && settle(a));
    }
    if (a.kind === 'resize') return pull(a, e);
    a.last = { x: e.clientX, y: e.clientY, ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey };
    follow(a);
    if (rolling.current === undefined) roll();
  };

  const settle = (a: Dragging | Resizing) => {
    act.current = null;
    if (a.kind === 'resize') {
      const { start, el } = a;
      a.kept = Math.abs(el.offsetWidth - start.width) < 0.6 && Math.abs(el.offsetHeight - start.height) < 0.6;
    }
    if (rolling.current !== undefined) cancelAnimationFrame(rolling.current);
    rolling.current = undefined;
    setGuides([]);
    if (a.kind === 'resize') restore(a.el, a.start.old);
    else if (a.free) restore(a.el, a.old);
    else {
      a.ghost?.remove();
      a.el.removeAttribute('data-kb-lifted');
    }
    countSettled();
    draw();
  };

  const release = (e: React.PointerEvent) => {
    const a = act.current;
    if (!a) return;
    e.stopPropagation();
    settle(a);
    if (e.type === 'pointercancel') return;
    if (!a.moved) {
      if (a.kind === 'move') setSel(a.hit);
      return;
    }
    if (a.kind === 'resize') {
      const { el, decls, drawn, out } = a;
      // pulled against the side of the box it is in, or back to where it began
      if (!decls || !out || !here(el) || a.kept) return;
      return safely(() => void (drawn ? session.current!.sizeDrawn(el, decls) : styleBy(el, decls)));
    }
    if (a.free) {
      const { to, spot } = a;
      if (!to || !spot) return;
      return change([a.el], ([el]) => {
        if (!el) return;
        const old = el.getAttribute('style');
        const decls = putAt(el, old, {}, to.x, to.y, spot);
        restore(el, old);
        styleBy(el, decls);
      });
    }
    if (a.drop && !a.drop.same) drop(a.el, a.drop);
  };

  // ---- keyboard ----
  /** What Tab goes through, in the order of the page. */
  const stops = (): Element[] => {
    const body = session.current?.doc?.body;
    return Array.from(body?.querySelectorAll('*') ?? []).filter((el) => {
      if (el.matches(NOT_SEEN) || outOf(el) !== el) return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });
  };
  const tab = (back: boolean): boolean => {
    const list = stops();
    const from = ring ?? selRef.current;
    const i = from ? list.indexOf(from) : -1;
    const next = i < 0 && back ? undefined : list[i + (back ? -1 : 1)];
    setRing(next ?? null);
    if (!next) return false;
    reveal(next);
    // and the plane, when that part of the frame is out of sight
    const r = next.getBoundingClientRect();
    const p = now.current;
    const [top, bottom] = [p.at.top + r.top * p.zoom, p.at.top + r.bottom * p.zoom];
    if (top < 60) p.onPan(0, 60 - top);
    else if (bottom > p.room.h - 110) p.onPan(0, Math.max(60 - top, p.room.h - 110 - bottom));
    draw();
    return true;
  };
  const arrow = (el: HTMLElement, key: string, big: boolean) => {
    const [dx, dy] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[key] ?? [0, 0];
    if (isFree(el)) {
      return change([el], ([mine]) => {
        if (!mine) return;
        const by = big ? 10 : 1;
        const old = mine.getAttribute('style');
        const spot = freeSpot(mine);
        const decls = putAt(mine, old, {}, spot.x + dx * by, spot.y + dy * by, spot);
        restore(mine, old);
        const last = nudged.current;
        const into = last && last.el === mine && Date.now() - last.at < TOGETHER_MS ? last.tag : undefined;
        const tag = styleBy(mine, decls, into);
        if (tag) nudged.current = { tag, at: Date.now(), el: mine };
        const r = freeSpot(mine);
        tell(`${ARROWS[key]} ${by} · ${dx ? `${px(r.x)} from left` : `${px(r.y)} from top`}`);
      });
    }
    if (!el.parentElement || whole(el)) return;
    const { across } = axisOf(el);
    if (across !== (dx !== 0)) return;
    const rtl = across && el.ownerDocument.defaultView!.getComputedStyle(el.parentElement).direction === 'rtl';
    const by = (dx + dy) * (rtl ? -1 : 1) < 0 ? -1 : 1;
    const step = stepPlace(el, by);
    if (!step) return;
    drop(el, { parent: el.parentElement, before: step.before, same: false, line: null, box: null });
    tell(`${ARROWS[key]} now ${step.index} of ${step.of}`);
  };

  const enterOn = (el: Element) => {
    const run = runIn(el);
    if (run) type(run);
  };

  useImperativeHandle(handle, () => ({
    key: (e) => {
      if (typing || act.current) return true;
      const el = selRef.current;
      const mod = e.ctrlKey || e.metaKey;
      const letter = e.key.toLowerCase();
      if (mod && letter === 'd') {
        if (open() && el && !whole(el)) doubleUp(el);
        return true;
      }
      if (mod || e.altKey) return false;
      if (e.key === 'Tab') return open() && tab(e.shiftKey);
      if (e.key === 'Enter') {
        if (!open()) return true;
        if (ring) {
          if (ring === el) enterOn(ring);
          else {
            setSel(ring);
            setByKey(ring);
          }
          setRing(null);
        } else if (el) enterOn(el);
        return true;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (open() && el && !whole(el)) erase(el);
        return true;
      }
      if (e.key.startsWith('Arrow')) {
        if (open() && el && !whole(el)) arrow(el as HTMLElement, e.key, e.shiftKey);
        return true;
      }
      if (e.shiftKey && letter === 'm') {
        if (open() && el && !whole(el)) toggleFree(el);
        return true;
      }
      if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
        const r = el?.getBoundingClientRect();
        const b = layer.current?.getBoundingClientRect();
        if (!el || !r || !b) return false;
        menu(menuAtPoint(b.x + r.left * zoom + 20, b.y + r.top * zoom + 20), el);
        return true;
      }
      return false;
    },
    cancel: () => {
      const a = act.current;
      if (a) settle(a);
      const told = refusal.current?.() ?? false;
      return !!a || told;
    },
    up: () => {
      if (ring) {
        setRing(null);
        return true;
      }
      const el = selRef.current;
      if (!el) return false;
      setSel(whole(el) ? null : el.parentElement && outOf(el.parentElement));
      return true;
    },
    finish: () => ender.current?.(),
    selected: () => !!selRef.current || !!ender.current,
    clear: () => {
      ender.current?.();
      setSel(null);
      setRing(null);
    },
    travelled: (tag, dir) => {
      nudged.current = null;
      void again(() => session.current?.travelled(tag, dir) ?? Promise.resolve(false));
    },
  }));

  // ---- the menu of a part ----
  const menu = (where: MenuAt, el: Element) => {
    const body = whole(el);
    const free = !body && isFree(el);
    const r = el.getBoundingClientRect();
    const comment = props.onComment;
    const entries: Entries = [
      ...(runIn(el)
        ? [
            {
              label: 'Edit text',
              icon: 'text' as const,
              keys: 'Enter',
              run: () => enterOn(el),
              testId: 'frame-menu-text',
            },
          ]
        : []),
      {
        label: 'Select what holds it',
        icon: 'up',
        keys: 'Esc',
        off: body ? 'This is the whole frame.' : undefined,
        run: () => setSel(el.parentElement && outOf(el.parentElement)),
        testId: 'frame-menu-parent',
      },
      ...(body
        ? []
        : ([
            'sep',
            {
              label: 'Duplicate',
              icon: 'copy',
              keys: 'Ctrl D',
              run: () => doubleUp(el),
              testId: 'frame-menu-duplicate',
            },
            free
              ? {
                  label: 'In line',
                  icon: 'panel',
                  keys: 'Shift M',
                  run: () => toggleFree(el),
                  hint: 'It goes back into the row or column beside it.',
                  testId: 'frame-menu-inline',
                }
              : {
                  label: 'Move freely',
                  icon: 'hand',
                  keys: 'Shift M',
                  hint: 'It stays exactly where you drop it, and the things around it close up.',
                  run: () => toggleFree(el),
                  testId: 'frame-menu-free',
                },
          ] as Entries)),
      ...(comment
        ? ([
            'sep',
            {
              label: 'Comment',
              icon: 'pin',
              keys: 'C',
              run: () => comment((r.left + r.width / 2) / board.w, (r.top + r.height / 2) / board.h),
              testId: 'frame-menu-comment',
            },
          ] as Entries)
        : []),
      ...(body
        ? []
        : ([
            'sep',
            {
              label: 'Delete',
              icon: 'trash',
              keys: 'Del',
              danger: true,
              run: () => erase(el),
              testId: 'frame-menu-delete',
            },
          ] as Entries)),
    ];
    props.onMenu(where, entries, nameOf(el), 'frame-part-menu');
  };

  // ---- drawing ----
  const a = act.current;
  const dragging = !!a?.moved;
  const scaled = (b: Box) => ({ left: b.x * zoom, top: b.y * zoom, width: b.width * zoom, height: b.height * zoom });
  const live = here(sel) ? sel : null;
  const selBox = live && !entering ? scaled(boxOf(whole(live) ? live.ownerDocument.documentElement : live)) : null;
  if (selBox && live && whole(live))
    Object.assign(selBox, { left: 0, top: 0, width: board.w * zoom, height: board.h * zoom });
  const pointed = here(hover) && hover !== sel && !dragging && !typing && !passive && !whole(hover) ? hover : null;
  const ringed = here(ring) ? ring : null;
  const resizing = a?.kind === 'resize' && a.moved ? a : null;
  const keyed = !!selBox && live === byKey && !typing && !dragging && !resizing;
  // The word of a guide stands where the badge of the part would
  const guided = guides.some((g) => g.label);
  const badgeAt = (b: { left: number; top: number; width: number; height: number }) => {
    // under the part; where the plane ends, over it
    const below = at.top + b.top + b.height + 8;
    const last = room.h - 26;
    return {
      left: Math.max(8 - at.left, b.left),
      top: (below > last ? Math.max(8, Math.min(last, at.top + b.top - 30)) : Math.max(8, below)) - at.top,
    };
  };
  const frameH = board.h * zoom;
  const barUnder = at.top + frameH + 52 < room.h - 70 && at.top + frameH > 0 ? at.top + frameH : 0;
  const showTools = !!selBox && !dragging && !typing && !shift && !passive && ready && !working;
  const toolRow: ReactNode =
    showTools && live && !whole(live) ? (
      <FloatBar
        at={{ left: at.left + Math.min(selBox.left, board.w * zoom), top: at.top - 22 }}
        under={barUnder}
        room={room.w}
        clear={props.clear}
        label={nameOf(live)}
        testId="frame-part-bar"
      >
        {runIn(live) && (
          <button
            type="button"
            className={shell.btn}
            onClick={() => open() && enterOn(live)}
            data-testid="frame-part-text"
          >
            Edit text
          </button>
        )}
        <button
          type="button"
          className={shell.btn}
          onClick={() => open() && doubleUp(live)}
          data-testid="frame-part-duplicate"
        >
          Duplicate
        </button>
        <button
          type="button"
          className={shell.btn}
          onClick={() => open() && erase(live)}
          data-testid="frame-part-delete"
        >
          Delete
        </button>
        <button
          type="button"
          className={`${shell.btn} ${shell.icon}`}
          aria-label="More for this part"
          aria-haspopup="menu"
          data-hint="More"
          data-hint-side="top"
          onClick={(e) => open() && menu(menuAt(e.currentTarget), live)}
          data-testid="frame-part-more"
        >
          <ShellIcon name="more" />
        </button>
      </FloatBar>
    ) : null;

  const dropping = a?.kind === 'move' && a.moved && !a.free ? a : null;
  const none = dropping && !dropping.drop;
  const line = dropping?.drop?.line;
  const target = dropping?.drop && (!line || dropping.drop.box) ? dropping.drop.box : null;
  const lastAt = dropping && layer.current ? pointOf({ clientX: dropping.last.x, clientY: dropping.last.y }) : null;

  return (
    <>
      <div
        ref={layer}
        className={styles.over}
        style={{
          left: at.left,
          top: at.top,
          width: board.w * zoom,
          height: frameH,
          pointerEvents: passive ? 'none' : 'auto',
          cursor: dragging && a?.kind === 'move' ? 'grabbing' : 'default',
        }}
        data-testid="frame-editor"
        data-ready={ready && !working ? '' : undefined}
        onPointerDown={press}
        onPointerMove={glide}
        onPointerUp={release}
        onPointerCancel={release}
        onPointerLeave={() => setHover(null)}
        onDoubleClick={(e) => {
          e.stopPropagation();
          const p = pointOf(e);
          const side = gripped.current;
          const el = selRef.current as HTMLElement | null;
          if (side) {
            if (side.length === 1 && el && open()) safely(() => automatic(el, side));
          } else if (!ready) queued.current = { ...p, twice: true };
          else if (open() && !typing && !e.ctrlKey && !e.metaKey) typeAt(p.x, p.y);
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (!open() || act.current) return;
          const p = pointOf(e);
          const hit = pick(p.x, p.y);
          if (!hit) return;
          // a right click on something inside the selected part is for the selected part
          const el = selRef.current && !whole(selRef.current) && selRef.current.contains(hit) ? selRef.current : hit;
          setSel(el);
          setHover(null);
          menu(menuAtPoint(e.clientX, e.clientY), el);
        }}
      >
        {entering && (
          <>
            <div className={styles.entering} />
            <span className={`${styles.badge} ${styles.zooming}`}>Zooming in…</span>
          </>
        )}
        {pointed && (
          <div
            className={`${styles.ring} ${styles.pointed}`}
            style={scaled(boxOf(pointed))}
            data-testid="frame-pointed"
          />
        )}
        {selBox && !typing && !dropping && (
          <div
            className={`${styles.ring} ${styles.on}`}
            style={selBox}
            data-testid="frame-selected"
            data-name={live ? nameOf(live) : undefined}
          />
        )}
        {ringed && (
          <>
            <div
              className={`${styles.ring} ${styles.focus}`}
              style={grown(scaled(boxOf(ringed)), 3)}
              data-testid="frame-focus"
            />
            <span className={styles.badge} style={badgeAt(scaled(boxOf(ringed)))}>
              {nameOf(ringed)} · press Enter to {ringed === sel ? 'edit' : 'select'}
            </span>
          </>
        )}
        {keyed && !ringed && selBox && (
          <div className={`${styles.ring} ${styles.focus}`} style={grown(selBox, 3)} data-testid="frame-focus" />
        )}
        {selBox && live && !ringed && !typing && !dropping && !guided && (
          <span className={styles.badge} style={badgeAt(selBox)} data-testid="frame-badge">
            {told ??
              (resizing
                ? resizing.out?.fills
                  ? `Fills the width × ${px(resizing.el.offsetHeight)}`
                  : sizeWords({ width: resizing.el.offsetWidth, height: resizing.el.offsetHeight })
                : whole(live)
                  ? 'Whole frame'
                  : keyed
                    ? `${nameOf(live)} · selected`
                    : `${isFree(live) ? 'Moved freely' : nameOf(live)} · ${sizeWords((live as HTMLElement).offsetWidth === undefined ? boxOf(live) : tilted(live as HTMLElement))}`)}
          </span>
        )}
        {selBox &&
          live &&
          !whole(live) &&
          !typing &&
          !passive &&
          !working &&
          (!dragging || resizing) &&
          SIDES.filter((h) => h.length === 2 || roomFor(selBox, h)).map((h) => (
            <span
              key={h}
              className={styles.handle}
              data-side={h}
              style={{
                left: selBox.left + (h.includes('w') ? 0 : h.includes('e') ? selBox.width : selBox.width / 2) - 4.5,
                top: selBox.top + (h.includes('n') ? 0 : h.includes('s') ? selBox.height : selBox.height / 2) - 4.5,
                cursor: `${h}-resize`,
              }}
              onPointerDown={(e) => grab(e, h)}
            />
          ))}
        {target && <div className={styles.box} style={scaled(target)} data-testid="frame-drop-box" />}
        {line && (
          <div
            className={styles.line}
            data-testid="frame-drop-line"
            style={
              line.across
                ? { left: line.x * zoom - 1.5, top: line.y * zoom, width: 3, height: line.height * zoom }
                : { left: line.x * zoom, top: line.y * zoom - 1.5, width: line.width * zoom, height: 3 }
            }
          />
        )}
        {none && lastAt && (
          <span
            className={styles.badge}
            style={{ left: lastAt.x * zoom + 14, top: lastAt.y * zoom + 18 }}
            data-testid="frame-no-drop"
          >
            Cannot drop here
          </span>
        )}
        {guides.map((g, i) => (
          <GuideLine key={i} guide={g} zoom={zoom} under={selBox ? badgeAt(selBox).top : null} />
        ))}
        {typing && doc && (
          <TextBox
            run={typing}
            zoom={zoom}
            ender={ender}
            onDone={(words, t) => typed(typing, words, t)}
            onJot={(words, t) => jot(typing, words, t)}
            onShown={draw}
          />
        )}
        {working && (
          <div className={styles.veil} onPointerDown={(e) => e.stopPropagation()}>
            <span className={styles.wait} role="status">
              <span className={styles.spin} /> Getting this frame ready…
            </span>
          </div>
        )}
      </div>
      {toolRow}
      {ask && (
        <Question
          ask={ask}
          onGone={() => {
            setAsk(null);
            // not decided: what was left behind stays for the next time
            if (ask.kind === 'older') now.current.onLeave();
          }}
          onOlder={(keep, text) => {
            setAsk(null);
            const s = session.current;
            if (keep && s) {
              s.replace(text);
              void again(() => s.rebuild());
            } else now.current.store.dropLeft(boardId);
          }}
        />
      )}
    </>
  );
}

/** Whether a handle in the middle of a side leaves the middle of the part free to be dragged. */
const roomFor = (b: { width: number; height: number }, h: Side) => {
  const [along, over] = /[ns]/.test(h) ? [b.width, b.height] : [b.height, b.width];
  return along >= 28 && over >= 16;
};

const grown = (b: { left: number; top: number; width: number; height: number }, by: number) => ({
  left: b.left - by,
  top: b.top - by,
  width: b.width + by * 2,
  height: b.height + by * 2,
});

/** The size of a part on its own, also when it is tilted. */
function tilted(el: HTMLElement): { width: number; height: number } {
  const r = el.getBoundingClientRect();
  const straight = Math.abs(r.width - el.offsetWidth) < 1 && Math.abs(r.height - el.offsetHeight) < 1;
  return straight ? r : { width: el.offsetWidth, height: el.offsetHeight };
}

/** One guide; the word of an upright one goes under the part that moves (`under`: that height on screen). */
function GuideLine({ guide, zoom, under }: { guide: Guide; zoom: number; under: number | null }) {
  const at = (l: Box) => ({
    left: l.x * zoom,
    top: l.y * zoom,
    width: Math.max(1, l.width * zoom),
    height: Math.max(1, l.height * zoom),
  });
  const { line, other, label } = guide;
  const upright = line.width === 0;
  const middle = other ? (line.y + other.y) / 2 : line.y;
  return (
    <>
      <div className={styles.guide} style={at(line)} data-testid="frame-guide" />
      {other && <div className={styles.guide} style={at(other)} />}
      {label && (
        <span
          className={styles.guideWord}
          style={
            upright
              ? { left: line.x * zoom + 6, top: under ?? line.y * zoom + 4 }
              : { left: line.x * zoom + 6, top: middle * zoom + (other ? -10 : 4) }
          }
        >
          {label}
        </span>
      )}
    </>
  );
}

/** What is asked or said before a frame is changed by hand. */
function Question({
  ask,
  onGone,
  onOlder,
}: {
  ask: Ask;
  onGone: () => void;
  onOlder: (keep: boolean, text: string) => void;
}) {
  if (ask.kind === 'question')
    return (
      <AskDialog
        testId="frame-edit-ask"
        onDismiss={onGone}
        choices={[
          { label: 'Cancel', focus: true, run: onGone },
          { label: 'Edit', tone: 'primary', run: () => ask.yes() },
        ]}
      >
        <p>
          If you edit this frame by hand, it stays as it looks now: its movement and buttons stop working for everyone.
          You can bring the old one back from the frame's menu, without the changes you make now.
        </p>
      </AskDialog>
    );
  return (
    <AskDialog
      testId="frame-older-draft"
      title="You have changes here that were never saved"
      onDismiss={onGone}
      choices={[
        { label: 'Use the newer frame', focus: true, run: () => onOlder(false, ask.text) },
        { label: 'Use what I typed', tone: 'primary', run: () => onOlder(true, ask.text) },
      ]}
    >
      <p>You made them before this frame was changed. If you use them, Undo brings the newer frame back.</p>
    </AskDialog>
  );
}
