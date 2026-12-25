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
import { boardFileUrl, canvasFailure, type CanvasBoard, type DesignComponent } from '../../../api/canvases';
import { AskDialog } from '../safety/AskDialog';
import { FloatBar } from '../shell/PlaneBits';
import { menuAt, menuAtPoint, type Entries, type MenuAt } from '../shell/PopMenu';
import { componentOf, InsertPanel, type Thing } from '../shell/InsertPanel';
import insertStyles from '../shell/InsertPanel.module.css';
import { ShellIcon } from '../shell/ShellIcon';
import shell from '../shell/Shell.module.css';
import { aligned, around, groupTag, placed, putAt, spread, stacks, type Decls, type Side as Edge } from './arrange';
import { clip, clipboard, dressed, hold, sameText, type Clipboard } from './clipboard';
import {
  axisOf,
  backInLine,
  dropAt,
  isFree,
  movedFreely,
  noDropWords,
  stepPlace,
  withEmptied,
  writtenIndex,
  type Drop,
} from './drop';
import { servedTags } from './editCopy';
import {
  PICTURE_TYPES,
  altOf,
  plainWords,
  entryOf,
  isPicture,
  markup,
  signIn,
  tooBigWords,
  type Kind,
  marginOf,
  type Room,
} from './elements';
import type { FrameStore } from './frameStore';
import { copyMarkup, untied } from './components';
import { detachStyle, type Box } from './geometry';
import { liftGhost, type Ghost } from './ghost';
import type { FrameStep } from './history';
import { landing, markAt, placeWords, roomAt, type Place, pasting } from './landing';
import { NAME, nameOf } from './names';
import type { Fight, OneStep, PartsApi, PartsView } from './parts';
import { freeSpot, snap, type Guide, type Named } from './place';
import { preview, restore, sizeTo, startSize, type Resized, type Start } from './resize';
import { runIn, type Run, type Typing } from './runs';
import { FrameSession, idOf, type Make, type SettleStep } from './session';
import { SIZES, placeOf, sizeAt, withSize } from './sizes';
import { changedSince, pictureOf, type Picture } from './changed';
import { HIDDEN, LOCKED, isGroup, isHidden, isLocked, kindOf, layerName, layersOf, outermost, underLock } from './tree';
import {
  COMING,
  elementsWith,
  EditError,
  applyEdits,
  duplicate,
  following,
  headBlock,
  insert,
  move,
  readHeadBlock,
  readPage,
  remove,
  reorder,
  setAttribute,
  setStyle,
  setText,
  together,
  unmarked,
  unwrap,
  wrap,
  type Change,
} from './source';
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
  /** Whether words are being typed or a part is being dragged in the frame. */
  busy: () => boolean;
  /** Whether a part is selected. */
  selected: () => boolean;
  clear: () => void;
  /** Undo or redo put another page text in the store. */
  travelled: (tag: number | undefined, dir: 'undo' | 'redo') => void;
  /** Put a new thing in, where the insert list would. */
  insert: (kind: Thing) => void;
  /** A new thing is dragged over a place of the screen (`null`: not any more). */
  dragThing: (thing: Thing, at: { clientX: number; clientY: number } | null) => void;
  /** It is let go there, or not at all (`null`). */
  dropThing: (thing: Thing, at: { clientX: number; clientY: number } | null) => void;
  /** Files are held over a place of the screen (`null`: not any more). `false` when that is not in the frame. */
  over: (at: { clientX: number; clientY: number } | null) => boolean;
  /** Files are let go there. `false` when that is not in the frame. */
  drop: (files: File[], at: { clientX: number; clientY: number }) => boolean;
  /** Wait until every picture on its way is there; `false` when one was refused. `null` when there is none. */
  uploads: () => Promise<boolean> | null;
  /** The menu of the selected part, or of the frame. */
  menu: () => void;
  /** Go on without the pictures that are still on their way. */
  leaveOut: () => void;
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
  /** Write the box of a picture anew in every page Undo and Redo can bring back. */
  settle: SettleStep;
  /** Undo everything back to before this step. */
  undoTo: (tag: number) => void;
  /** A press inside the frame. `false` when something else has to be answered first. */
  onPress: () => boolean;
  /** Move the plane by so many screen pixels. */
  onPan: (dx: number, dy: number) => void;
  onMenu: (at: MenuAt, entries: Entries, label: string, testId: string) => void;
  /** Start a comment at a place of the frame (0 to 1 each way); without it nobody may comment. */
  onComment?: (x: number, y: number) => void;
  /** The insert list is open. */
  /** The components of the canvas, to be put into the frame. */
  components: DesignComponent[];
  /** "Save as component" was picked for the selected part. */
  onSaveComponent: () => void;
  inserting: boolean;
  onInserting: (open: boolean, press?: PointerEvent) => void;
  /** The frame is empty and its owner wants it so: the tool bar says how to go on. */
  onBlank: (blank: boolean) => void;
  /** Move the plane by so many screen pixels, in a moment. `lost`: the person moved it elsewhere meanwhile. */
  onGlide: (dx: number, dy: number, lost?: (back: () => void) => void) => void;
  /** The page texts of this frame that undo can bring back. */
  texts: () => string[];
  /** The frame was closed while a picture was on its way: it was left out. */
  onLost: () => void;
  onLeave: () => void;
  /** What is selected and how the page is now, for the panels beside the plane; `null` when the frame is left. */
  onParts?: (view: PartsView | null) => void;
  /** Type another name for a part, in the list of layers. */
  onRename?: (el: Element) => void;
  /** Choose the colour of what is selected. */
  onColour?: () => void;
  /** The frame could not be opened for editing. */
  onFail: (error: unknown) => void;
  /** @param stay - Until it is answered, not only for a moment. */
  say: (text: string, action?: { label: string; run: () => void }, stay?: boolean) => () => boolean;
}

type Side = 'nw' | 'n' | 'ne' | 'w' | 'e' | 'sw' | 's' | 'se';
const SIDES: Side[] = ['nw', 'n', 'ne', 'w', 'e', 'sw', 's', 'se'];

/** Said when a change to the page could not be made. */
const CANNOT = 'This part cannot be changed here. Ask AI to change it instead.';

/** A frame drawn with the pointer around what is to be selected. */
interface Banding {
  kind: 'band';
  from: { x: number; y: number };
  moved: boolean;
  /** What was selected before. */
  was: Element[];
  add: boolean;
  /** In the frame's own pixels. */
  box: Box | null;
  /** What a release without a move selects. */
  hit: Element;
}
/** Several parts made larger or smaller together. */
interface Scaling {
  kind: 'scale';
  side: Side;
  from: { x: number; y: number };
  moved: boolean;
  els: HTMLElement[];
  olds: (string | null)[];
  boxes: Box[];
  decls: Record<string, string>[] | null;
}
interface Dragging {
  kind: 'move';
  el: HTMLElement;
  /** The other free parts that go along. */
  mates?: { el: HTMLElement; old: string | null; spot: ReturnType<typeof freeSpot>; to?: { x: number; y: number } }[];
  /** Everything selected, when it is dragged as one. */
  group?: HTMLElement[];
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

/** A picture on its way to the server, and the element that is to show it. */
interface Upload {
  el: HTMLElement | null;
  /** How much of it has gone, 0 to 1. */
  part: number;
  stop: AbortController;
  /** Names its box in the page. */
  mark: string;
  /** The step that made the box, or gave it that mark. */
  tag: number;
  /** The box was made for it, so it goes when the picture does not come. */
  made: boolean;
  /** Given up with the button of the message that waits for it: its box goes too. */
  leftOut?: boolean;
  /** `false` when it was refused, and that was said. */
  done: Promise<boolean>;
}

/** The place pointed at in the insert list, or under what is dragged. */
interface Aim {
  words: string;
  mark: ReturnType<typeof markAt>;
  /** Where the words stand: beside the mark, or under the frame. */
  under: boolean;
  files?: boolean;
}

/** The insert list is this wide, with the room it keeps on both sides. */
const PANEL = 322 + 24;

const isPictureBox = (el: Element | null | undefined): el is HTMLImageElement => el?.localName === 'img';
const isBlank = (el: Element | null | undefined) => isPictureBox(el) && !el.getAttribute('src');
let marks = 0;
/** A name for the box of a picture, also apart from one an earlier visit left in the page. */
const newMark = () => `${Date.now().toString(36)}-${(marks += 1)}`;
/**
 * The page with a picture shown in its box.
 * @param el - The box, on screen or read from `page`.
 */
const pictured = (page: string, id: number, el: HTMLElement, src: string, alt: string) => {
  const { style } = el;
  // the look of the empty box goes, a size somebody gave it stays
  const looks: Record<string, string | null> = {};
  if (isBlank(el)) {
    looks.background = looks['border-radius'] = null;
    if (style.height === '76px') looks.height = 'auto';
    else looks['object-fit'] = 'cover';
    if (style.width === '100%') looks.width = null;
    if (style.flexBasis === '120px') looks.flex = null;
    looks['max-width'] = '100%';
    looks['align-self'] = 'flex-start';
  }
  // words somebody wrote about the picture stay; those made from the name of the old file do not
  const own = el.getAttribute('alt')?.trim();
  const fromFile = own && (el.getAttribute('src') ?? '').includes(`/${plainWords(own)}`);
  const set = (name: string, value: string | null) => (x: string) => setAttribute(x, id, name, value);
  return together(page, [
    set('src', src),
    set(COMING, null),
    ...(own && !fromFile ? [] : [set('alt', alt)]),
    ...['srcset', 'sizes'].filter((a) => el.hasAttribute(a)).map((a) => set(a, null)),
    ...Object.entries(looks).map(
      ([name, v]) =>
        (x: string) =>
          setStyle(x, id, name, v),
    ),
  ]);
};
/** Whether the page shows nothing at all. */
const isEmptyPage = (doc: Document) =>
  !!doc.body &&
  !doc.body.textContent?.trim() &&
  !Array.from(doc.body.children).some((c) => !c.matches('style, link, template, meta, [data-kb-ghost]'));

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

const FREE = ['position', 'left', 'top', 'right', 'bottom', 'margin', 'width', 'height', 'box-sizing', 'max-width'];

/** Put a part before another one in a box. Numbers are read from the page as it then is. */
const placeMake =
  (el: Element, parent: Element, before: Element | null): Make =>
  (s) => {
    const index = writtenIndex(parent, el, before);
    if (index === null) throw new EditError('that place is not written in the page');
    return el.parentElement === parent ? reorder(s, idOf(el), index) : move(s, idOf(el), idOf(parent), index);
  };

/**
 * The steps that put `parts` in a row before `first`, or at the end. Numbers are followed from step to step: 0 is the
 * box, 1 is `first` when there is one, and the parts come from `from` on.
 */
function placeSteps(parts: HTMLElement[], box: Element, first: Element | null, from: number) {
  return parts.map((_, k) => (source: string, at: (i: number) => number): Change => {
    const page = readPage(source);
    const parent = page.elements[at(0)];
    const kids = parent.childNodes.filter((c): c is (typeof page.elements)[number] => 'tagName' in c);
    const me = page.elements[at(from + k)];
    const rest = kids.filter((c) => c !== me);
    let index = first ? rest.indexOf(page.elements[at(1)]) : rest.length;
    if (!first && box.localName === 'body') while (index && rest[index - 1].tagName === 'script') index--;
    if (index < 0) throw new EditError('that place is not written in the page');
    return kids.includes(me) ? reorder(source, at(from + k), index) : move(source, at(from + k), at(0), index);
  });
}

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
  /** What else is selected beside `sel`. */
  const [mates, setMates] = useState<Element[]>([]);
  const matesRef = useRef<Element[]>([]);
  const setMany = useCallback((els: Element[]) => {
    const [first = null, ...rest] = els;
    selRef.current = first;
    matesRef.current = rest;
    setSelected(first);
    setMates(rest);
  }, []);
  const setSel = useCallback((el: Element | null) => setMany(el ? [el] : []), [setMany]);
  const [fight, setFight] = useState<Fight | null>(null);
  const [marked, setMarked] = useState<Element[]>([]);
  /** Counts the changes of the page, for the panels. */
  const [turn, turned] = useReducer((n: number) => n + 1, 0);
  const [hover, setHover] = useState<Element | null>(null);
  /** The selected part whose label the pointer is on. */
  const [underPointer, setUnderPointer] = useState<Element | null>(null);
  const badge = useRef<HTMLSpanElement>(null);
  const [ring, setRing] = useState<Element | null>(null);
  /** The part that was selected with Enter: the keyboard's ring stays around it while it is the selected one. */
  const [byKey, setByKey] = useState<Element | null>(null);
  const [typing, setTyping] = useState<Run | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [guides, setGuides] = useState<Guide[]>([]);
  const [told, setTold] = useState<string | null>(null);
  const [shift, setShift] = useState(false);
  const act = useRef<Dragging | Resizing | Banding | Scaling | null>(null);
  const ender = useRef<(() => void) | null>(null);
  const queued = useRef<{ x: number; y: number; twice: boolean } | null>(null);
  const nudged = useRef<{ tag: number; at: number; el: Element } | null>(null);
  const session = useRef<FrameSession | null>(null);
  const boardId = board.id;
  const jobs = useRef<Upload[]>([]);
  const takeOutRef = useRef<(job: Upload) => Promise<unknown>>(() => Promise.resolve());
  const [aimed, setAimed] = useState<Aim | null>(null);
  /** "Blank" was pressed: the card does not come back in this visit. */
  const [blank, setBlank] = useState(false);
  const [pasted, setPasted] = useState<string | null>(null);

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
      record: (step) => {
        turned();
        layoutSaid.current?.();
        layoutSaid.current = null;
        now.current.record(step);
      },
      merge: (tag, after) => {
        turned();
        return now.current.merge(tag, after);
      },
      settle: (tag, mark, to) => now.current.settle(tag, mark, to),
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
      // gone to another page of the app: what is still on its way does not come, and the page is saved without its box
      const lost = jobs.current.filter((j) => !j.stop.signal.aborted);
      lost.forEach((j) => {
        j.stop.abort();
        void takeOutRef.current(j);
      });
      if (lost.length) now.current.onLost();
    };
  }, [boardId]);

  /** The same part in a copy that was made anew. */
  const again = useCallback(
    async (rebuild: () => Promise<boolean>) => {
      const places = [selRef.current, ...matesRef.current].flatMap((el) => (el?.isConnected ? [placeOf(el)] : []));
      const made = await rebuild().catch(() => false);
      turned();
      if (made && places.length)
        setMany(
          places.flatMap((place) => {
            try {
              return session.current?.doc?.querySelector(place) ?? [];
            } catch {
              return []; // the place cannot be named any more
            }
          }),
        );
      else if (!made && matesRef.current.some((el) => !el.isConnected))
        setMany([selRef.current, ...matesRef.current].filter((el): el is Element => !!el?.isConnected));
      else if (selRef.current && selRef.current.ownerDocument !== session.current?.doc) setSel(null);
      setHover(null);
      setRing(null);
      draw();
    },
    [setSel, setMany],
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
  const busy = useCallback(() => typingNow.current || asking.current || !!act.current || !!jobs.current.length, []);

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

  // pictures and fonts that arrive late move things, and so does scrolling
  const doc = ready ? session.current?.doc : null;
  useEffect(() => {
    if (!doc) return;
    const f = () => draw();
    doc.addEventListener('load', f, true);
    doc.addEventListener('scroll', f, true);
    return () => {
      doc.removeEventListener('load', f, true);
      doc.removeEventListener('scroll', f, true);
    };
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
  const tell = (words: string, ms = 1200) => {
    setTold(words);
    window.clearTimeout(tellTimer.current);
    tellTimer.current = window.setTimeout(() => setTold(null), ms);
  };
  useEffect(() => () => window.clearTimeout(tellTimer.current), []);

  // ---- changes ----
  /** Whether the frame takes changes at the moment. */
  const open = () => ready && !working && !ask && !session.current?.making;

  // Why the last change could not start: gone with its OK, or when another one starts
  /** Takes the message away; `false` when it was not there any more. */
  const refusal = useRef<(() => boolean) | null>(null);
  const refuse = (words: string) => {
    const close = now.current.say(words, { label: 'OK', run: () => void refusal.current?.() }, true);
    refusal.current = () => {
      refusal.current = null;
      return close();
    };
  };

  // Taken away with words still being typed (the browser's Back): they are ended, so they are saved like any other.
  // A layout effect: the frame's page is still there to take them.
  useLayoutEffect(() => () => ender.current?.(), [boardId]);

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
      now.current.say(CANNOT);
    }
    draw();
  };

  /**
   * Make a change to some parts, after the question when the frame draws one of them itself.
   * @param boxes - Boxes whose order the change counts on.
   * @param f - Makes it; gets the same parts, which are new ones when the frame was kept as it looks.
   * @param adds - Something new is put in: asked for in every frame that makes a part of itself.
   */
  const change = (
    els: (Element | null)[],
    f: (els: (HTMLElement | null)[]) => void,
    boxes: Element[] = [],
    adds = false,
  ) => {
    const s = session.current;
    if (!s) return;
    // a part of a copy that is gone has a number that now belongs to another one
    if (els.some((el) => el && !here(el))) return draw();
    if (!(adds && s.makes) && !s.drawn(els) && !s.shuffled(boxes))
      return safely(() => f(els as (HTMLElement | null)[]));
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
        const kin = [selRef.current, ...matesRef.current].flatMap((el) => {
          const i = els.indexOf(el);
          return el && i >= 0 && parts[i] ? [parts[i]] : [];
        });
        setMany(kin.length ? kin : parts[0] ? [parts[0]] : []);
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

  const moveFreely = (els: HTMLElement[]) =>
    change(els, (parts) => {
      const mine = parts.filter((el): el is HTMLElement => !!el);
      // read before any of them leaves its row: the others close up behind it
      const all = mine.map((el) => {
        const old = el.getAttribute('style');
        const was = boxOf(el);
        const out = detachStyle(el);
        preview(el, old, out);
        const spot = freeSpot(el);
        let decls: Record<string, string> = { ...out, ...putAt(el, old, out, spot.x, spot.y, spot) };
        const is = boxOf(el);
        if (Math.abs(is.x - was.x) > 0.6 || Math.abs(is.y - was.y) > 0.6 || Math.abs(is.width - was.width) > 0.6)
          decls = out;
        restore(el, old);
        return decls;
      });
      session.current!.commit((src) =>
        together(
          src,
          mine.map((el, k) => session.current!.styles(el, all[k])),
        ),
      );
    });

  const inLine = (el: HTMLElement, step: OneStep = {}) =>
    change([el], ([mine]) => {
      if (!mine) return;
      const s = session.current!;
      const old = mine.getAttribute('style');
      const was = boxOf(mine);
      for (const p of FREE) mine.style.removeProperty(p);
      // A part its page places freely stays so unless its own style says otherwise
      const forced = isFree(mine);
      if (forced) mine.style.setProperty('position', 'static');
      // A size that is not the one it has by itself was given by somebody, and stays. The box to measure is its own.
      const sized = (['width', 'height'] as const).filter((side) => {
        const own = old && new RegExp(`(?:^|;)\\s*${side}\\s*:\\s*[\\d.]+px`, 'i').test(old);
        return own && Math.abs(boxOf(mine)[side] - was[side]) > 1;
      });
      const keeps = new Set<string>(sized.length ? [...sized, 'box-sizing'] : []);
      const css = mine.ownerDocument.createElement('i').style;
      css.cssText = old ?? '';
      for (const p of keeps) mine.style.setProperty(p, css.getPropertyValue(p), css.getPropertyPriority(p));
      const d = backInLine(mine, { x: was.x + was.width / 2, y: was.y + was.height / 2 });
      restore(mine, old);
      const off = s.styles(mine, {
        ...Object.fromEntries(FREE.filter((p) => !keeps.has(p)).map((p) => [p, null])),
        ...(forced ? { position: 'static' } : {}),
      });
      const goes = d?.parent.hasAttribute('data-kb-id') ? d : null;
      const tag = s.commit(
        (src) => together(src, [off, ...(goes ? [placeMake(mine, goes.parent, goes.before)] : [])]),
        step.tag,
      );
      step.tag ??= tag ?? undefined;
      // A badge does not become a bar because a column stretches what is in it
      if (
        tag &&
        goes &&
        !keeps.has('width') &&
        mine.isConnected &&
        boxOf(mine).width > Math.max(was.width * 1.5, was.width + 24)
      )
        styleBy(mine, { width: 'fit-content' }, tag);
    });
  /** Put parts back in line, or place them freely; without `on` they become what the first one is not. */
  const freely = (els: HTMLElement[], on = els.length > 0 && !isFree(els[0])) => {
    if (on) return moveFreely(els.filter((el) => !isFree(el)));
    const step: OneStep = {};
    // the last first, so that each finds the ones that follow it
    els
      .filter(isFree)
      .reverse()
      .forEach((el) => inLine(el, step));
  };

  // ---- what is selected, as one ----
  /** The parts something is done to: never the page itself, and nothing that is inside another one of them. */
  const chosen = (): HTMLElement[] =>
    outermost(
      [selRef.current, ...matesRef.current].filter((el): el is Element => here(el) && !whole(el)),
    ) as HTMLElement[];
  const siblings = (els: Element[]) => els.every((el) => el.parentElement === els[0]?.parentElement);
  const only = (parts: (HTMLElement | null)[]) => parts.filter((el): el is HTMLElement => !!el);
  /** What a message calls some parts. */
  const called = (els: Element[]) => (els.length === 1 ? `“${layerName(els[0])}”` : `${els.length} elements`);

  const doubleUp = (els: HTMLElement[] = chosen()) => {
    if (!els.length) return;
    change(els, (parts) => {
      const mine = only(parts);
      const s = session.current!;
      const frees = mine.map(isFree);
      const tag = s.commit((src) =>
        following(
          src,
          mine.map(idOf),
          mine.map((_, k) => (x, at) => duplicate(x, at(k))),
        ),
      );
      const copies = mine.map((el) => el.nextElementSibling as HTMLElement | null);
      if (!tag || copies.some((c) => !c)) return;
      const made = copies as HTMLElement[];
      for (const [k, copy] of made.entries()) {
        if (!frees[k]) continue;
        const old = copy.getAttribute('style');
        const spot = freeSpot(copy);
        const decls = putAt(copy, old, {}, spot.x + 10, spot.y + 10, spot);
        restore(copy, old);
        styleBy(copy, decls, tag);
      }
      setMany(made);
    });
  };

  const erase = (els: HTMLElement[] = chosen(), quiet = false) => {
    if (!els.length) return;
    const words = called(els);
    change(els, (parts) => {
      const mine = only(parts);
      setSel(null);
      setHover(null);
      // a picture on its way is given up, and with it the box that was made for it
      const stay = withEmptied(mine).filter((el) => {
        const job = jobs.current.find((j) => j.el === el && !j.stop.signal.aborted);
        job?.stop.abort();
        if (job) void takeOut(job);
        return !job?.made;
      });
      if (!stay.length) return;
      const tag = session.current!.commit((src) =>
        following(
          src,
          stay.map(idOf),
          stay.map((_, k) => (x, at) => remove(x, at(k))),
        ),
      );
      if (tag && !quiet) {
        const { say, undoTo } = now.current;
        say(`Deleted ${words}.`, { label: 'Undo', run: () => undoTo(tag) });
      }
    });
  };

  const forced = (decls: Decls) =>
    Object.fromEntries(
      Object.entries(decls).flatMap(([p, v]) =>
        v === null ? [] : [[p, `${v.replace(/\s*!important$/, '')} !important`]],
      ),
    );
  const shownBy = (el: Element, decls: Decls) => {
    const css = el.ownerDocument.defaultView!.getComputedStyle(el);
    return Object.keys(decls)
      .filter((p) => decls[p] !== null)
      .map((p) => css.getPropertyValue(p))
      .join('|');
  };
  /** What the parts would show with nothing in the way of these declarations. */
  const wished = (el: HTMLElement, decls: Decls) => {
    const old = el.getAttribute('style');
    preview(el, old, forced(decls));
    const seen = shownBy(el, decls);
    restore(el, old);
    return seen;
  };
  /** Set the look of parts of the page on screen. Gives the step, or `null` when nothing changed. */
  const lookNow = (els: HTMLElement[], of: Decls | ((el: HTMLElement) => Decls), into?: number): number | null => {
    const s = session.current!;
    const all = els
      .map((el) => ({ el, decls: typeof of === 'function' ? of(el) : of }))
      .filter(({ decls }) => Object.keys(decls).length)
      .map((x) => ({ ...x, drawn: s.drawn([x.el]), want: wished(x.el, x.decls) }));
    // a part the frame draws has its look in a rule of its own: what that cannot change nothing set here can
    for (const { el, decls, drawn, want } of all) {
      const set = drawn ? forced(decls) : {};
      if (!Object.keys(set).length) continue;
      const trial = el.ownerDocument.createElement('style');
      trial.textContent = `${placeOf(el)} { ${Object.entries(set)
        .map(([p, v]) => `${p}: ${v};`)
        .join(' ')} }`;
      el.ownerDocument.head.appendChild(trial);
      const got = shownBy(el, decls);
      trial.remove();
      if (got !== want) {
        setFight({ els, decls, state: 'never' });
        return null;
      }
    }
    const inline = all.filter((x) => !x.drawn);
    const ruled = all.filter((x) => x.drawn);
    const tag = s.commit((src) => {
      const steps: Make[] = inline.map(({ el, decls }) => s.styles(el, decls));
      if (ruled.length)
        steps.push((x) => {
          let css = readHeadBlock(x, SIZES);
          for (const { el, decls } of ruled) {
            const place = placeOf(el);
            const next = Object.entries({ ...sizeAt(css, place), ...decls }).filter(
              (d): d is [string, string] => d[1] !== null,
            );
            css = withSize(css, place, next.length ? Object.fromEntries(next) : null);
          }
          return headBlock(x, SIZES, css);
        });
      return together(src, steps);
    }, into);
    const lost = inline.filter(({ el, decls, want }) => shownBy(el, decls) !== want);
    setFight(
      lost.length ? { els: lost.map((x) => x.el), decls: lost[0].decls, state: 'lost', tag: tag ?? undefined } : null,
    );
    turned();
    return tag;
  };
  /** Where a part would stand if nothing of the frame's own style were in the way of these declarations. */
  const unheld = (el: HTMLElement, decls: Record<string, string>) => {
    const old = el.getAttribute('style');
    preview(el, old, forced(decls));
    const box = boxOf(el);
    restore(el, old);
    return box;
  };
  const sayIfHeld = (el: HTMLElement, wanted: Box) => {
    if (shiftedBy(el, wanted) > 1.5) tell('The frame’s own style holds it there', 4000);
  };
  /** Set what a drag made, and say so when the frame's own style puts the part back. */
  const dragged = (el: HTMLElement, decls: Record<string, string>) => {
    const wanted = unheld(el, decls);
    lookNow([el], decls);
    sayIfHeld(el, wanted);
  };
  const stepped = (step: OneStep | undefined, tag: number | null) => {
    if (step && tag !== null) step.tag = tag;
  };
  const look: PartsApi['look'] = (els, decls, step) => {
    if (!open()) return Promise.resolve(false);
    unshow();
    return holding(() => safely(() => stepped(step, lookNow(els.filter(here) as HTMLElement[], decls, step?.tag))));
  };
  /** Parts whose look is only tried, with the style they had. */
  const tried = useRef(new Map<HTMLElement, string | null>());
  const unshow = () => {
    tried.current.forEach((old, el) => restore(el, old));
    tried.current.clear();
  };
  const show: PartsApi['show'] = (els, decls) => {
    unshow();
    if (decls)
      for (const el of els.filter(here) as HTMLElement[]) {
        const old = el.getAttribute('style');
        tried.current.set(el, old);
        preview(el, old, forced(decls));
      }
    draw();
  };
  const write: PartsApi['write'] = (els, make, step, then) => {
    if (!open()) return;
    void holding(() =>
      change(els, (parts) => {
        const mine = only(parts);
        stepped(step, session.current!.commit(make(mine), step?.tag));
        then?.(mine);
        turned();
      }),
    );
  };
  /** "Use my value": over any rule of the frame. */
  const force = () => {
    const f = fight;
    if (!f || f.state !== 'lost' || !open()) return;
    void holding(() =>
      safely(() => {
        const els = f.els.filter(here);
        const s = session.current!;
        const set = forced(f.decls);
        const tag = s.commit((src) =>
          together(
            src,
            els.map((el) => s.styles(el, set)),
          ),
        );
        setFight({ ...f, state: 'won', tag: tag ?? undefined });
      }),
    );
  };

  // ---- arranging ----
  const why: PartsApi['why'] = (what) => {
    const els = chosen();
    switch (what) {
      case 'paste':
        return clipboard() ? undefined : 'Copy something first';
      case 'align':
        return els.length ? undefined : 'Select an element first';
      case 'gaps':
        return els.length >= 3 ? undefined : 'Select 3 or more';
      case 'group':
        if (els.length < 2) return 'Select 2 or more';
        return siblings(els) && !els.some((el) => /^(li|tr|td|th|tbody|thead|tfoot)$/.test(el.localName))
          ? undefined
          : 'Select elements that stand side by side in the same container';
      case 'ungroup':
        return els.length === 1 && loose(els[0]) ? undefined : 'Select a group first';
      default:
        if (els.length !== 1 && !siblings(els)) return 'Select elements in the same container';
        return els.length && els.every(isFree) ? undefined : 'Choose “Move freely” first';
    }
  };
  /** Whether a box is only there to hold its things together. */
  const loose = (el: HTMLElement) => {
    if (isGroup(el)) return true;
    if (el.localName !== 'div' || !layersOf(el).length || kindOf(el) !== 'container' || isFree(el)) return false;
    const css = el.ownerDocument.defaultView!.getComputedStyle(el);
    return (
      /^(rgba\(0, 0, 0, 0\)|transparent)$/.test(css.backgroundColor) &&
      css.backgroundImage === 'none' &&
      css.boxShadow === 'none' &&
      ['Top', 'Right', 'Bottom', 'Left'].every(
        (e) =>
          !parseFloat(css[`border${e}Width` as 'borderTopWidth']) && !parseFloat(css[`padding${e}` as 'paddingTop']),
      )
    );
  };
  /** Show parts at other places, as one step. */
  const lineUp = (to: (boxes: Box[], parts: HTMLElement[]) => { x: number; y: number }[]) => {
    const els = chosen();
    if (!els.length || !open()) return;
    void holding(() =>
      change(els, (parts) => {
        const mine = only(parts);
        const were = mine.map(boxOf);
        const spots = to(were, mine);
        if (!mine.every(isFree) && stacks(were, spots)) return tell('That would put them on top of each other', 4000);
        const decls = placed(mine, spots);
        if (lookNow(mine, (el) => decls[mine.indexOf(el)]) === null) tell('Already there');
      }),
    );
  };
  const align = (side: Edge) =>
    lineUp((boxes, parts) => {
      if (parts.length > 1) return aligned(boxes, side);
      // one alone lines up with the inside of what holds it
      const holder = parts[0].parentElement!;
      const css = holder.ownerDocument.defaultView!.getComputedStyle(holder);
      const b = whole(holder) ? { x: 0, y: 0, width: board.w, height: board.h } : boxOf(holder);
      const [l, t, r, d] = [css.paddingLeft, css.paddingTop, css.paddingRight, css.paddingBottom].map(
        (v) => parseFloat(v) || 0,
      );
      return aligned(boxes, side, { x: b.x + l, y: b.y + t, width: b.width - l - r, height: b.height - t - d });
    });
  const gaps = (across: boolean) => {
    if (!why('gaps')) lineUp((boxes) => spread(boxes, across));
  };

  const group = () => {
    const els = chosen();
    if (why('group') || !open()) return;
    void holding(() =>
      change(
        els,
        (parts) => {
          const mine = only(parts);
          const s = session.current!;
          const was = mine.map(boxOf);
          const tagText = groupTag(mine);
          const tag = s.commit((src) =>
            following(src, mine.map(idOf), [
              (x, at) => wrap(x, at(0), tagText),
              // the box has the number its first thing had
              ...mine
                .slice(1)
                .map((_, k) => (x: string, at: (i: number) => number) => move(x, at(k + 1), at(0) - 1, k + 1)),
            ]),
          );
          const box = mine[0].parentElement as HTMLElement;
          if (!tag || !isGroup(box)) return;
          const row = mine.every(
            (el) => el.previousElementSibling === null || mine.includes(el.previousElementSibling as HTMLElement),
          );
          const all = around(was);
          // where they stood next to each other nothing may be seen to move
          const near =
            row &&
            mine.every(
              (el, k) => Math.abs(boxOf(el).x - was[k].x) < all.width && Math.abs(boxOf(el).y - was[k].y) < all.height,
            );
          if (near && mine.some((el, k) => shiftedBy(el, was[k]) > 0.5)) {
            const decls = placed([box, ...mine], [all, ...was]);
            lookNow([box, ...mine], (el) => decls[[box, ...mine].indexOf(el)], tag);
          }
          setSel(box);
        },
        [els[0].parentElement!],
      ),
    );
  };
  const shiftedBy = (el: Element, was: Box) => {
    const b = boxOf(el);
    return Math.max(
      Math.abs(b.x - was.x),
      Math.abs(b.y - was.y),
      Math.abs(b.width - was.width),
      Math.abs(b.height - was.height),
    );
  };
  const ungroup = () => {
    const [el] = chosen();
    if (why('ungroup') || !open()) return;
    void holding(() =>
      change([el], ([mine]) => {
        if (!mine) return;
        const kids = Array.from(mine.children).filter((k) => !k.matches(NOT_SEEN)) as HTMLElement[];
        const was = kids.map(boxOf);
        const tag = session.current!.commit((src) => unwrap(src, idOf(mine)));
        if (!tag) return;
        if (kids.some((k, n) => shiftedBy(k, was[n]) > 0.5)) {
          const decls = placed(kids, was);
          lookNow(kids, (k) => decls[kids.indexOf(k)], tag);
        }
        setMany(kids);
      }),
    );
  };

  const hide = (els: Element[], on: boolean) => {
    const parts = els.filter((el) => here(el) && !whole(el) && isHidden(el) !== on) as HTMLElement[];
    if (!parts.length || !open()) return;
    void holding(() =>
      safely(() => {
        // the page may be a newer one by now, where the same numbers are of other parts
        if (!parts.every(here)) return draw();
        const s = session.current!;
        const [drawn, written] = [parts.filter((el) => s.drawn([el])), parts.filter((el) => !s.drawn([el]))];
        const tag = s.commit((src) =>
          together(
            src,
            written.map((el) => (x: string) => {
              const id = idOf(el);
              if (on) {
                const had = el.style.getPropertyValue('display');
                const how = el.style.getPropertyPriority('display') ? ' !important' : '';
                return together(x, [
                  (y) => setAttribute(y, id, HIDDEN, had && had + how),
                  (y) => setStyle(y, id, 'display', 'none !important'),
                ]);
              }
              const had = el.getAttribute(HIDDEN);
              // one the page itself hides has no note of how it was
              return together(x, [
                (y) => setStyle(y, id, 'display', had === null ? 'block' : had || null),
                (y) => setAttribute(y, id, HIDDEN, null),
              ]);
            }),
          ),
        );
        if (drawn.length) lookNow(drawn, { display: on ? 'none' : null }, tag ?? undefined);
        setHover(null);
      }),
    );
  };
  const lock = (els: Element[], on: boolean) => {
    const parts = els.filter((el) => here(el) && !whole(el) && isLocked(el) !== on);
    if (!parts.length) return;
    write(
      parts,
      (mine) => (src) =>
        together(
          src,
          mine.map((el) => (x: string) => setAttribute(x, idOf(el), LOCKED, on ? '' : null)),
        ),
      undefined,
      () => setHover(null),
    );
  };
  /** Draw free parts over, or under, the others in the same box. */
  const stack = (front: boolean) => {
    const els = chosen();
    const no = why('stack');
    if (no) return els.length ? tell(no) : undefined;
    const parent = els[0].parentElement!;
    write(els, (mine) => (src) => {
      const css = (el: Element) => el.ownerDocument.defaultView!.getComputedStyle(el);
      const height = (el: Element) => Number.parseInt(css(el).zIndex, 10) || 0;
      const others = Array.from(parent.children).filter(
        (k) => !mine.includes(k as HTMLElement) && !k.matches(NOT_SEEN) && css(k).position !== 'static',
      );
      const level = others.length ? (front ? Math.max : Math.min)(...others.map(height)) : 0;
      const order = front ? mine : [...mine].reverse();
      return following(src, order.map(idOf), [
        ...order
          .map((el, k) => ({ el, k }))
          .filter(({ el }) => height(el) !== level)
          .map(
            ({ k }) =>
              (x: string, at: (i: number) => number) =>
                setStyle(x, at(k), 'z-index', String(level)),
          ),
        ...order.map((el, k) => (x: string, at: (i: number) => number) => {
          const end = writtenIndex(parent as HTMLElement, el, null);
          return reorder(x, at(k), front ? (end ?? 0) : 0);
        }),
      ]);
    });
  };
  const rename = (el: Element, name: string) => {
    const next = name.trim();
    if ((el.getAttribute(NAME) ?? '') === next) return;
    write(
      [el],
      ([mine]) =>
        (src) =>
          setAttribute(src, idOf(mine), NAME, next || null),
    );
  };
  /** Put parts one after the other before a part of a box, or at its end. */
  const placeAll = (els: Element[], parent: Element, before: Element | null) => {
    const parts = outermost(els.filter(here)) as HTMLElement[];
    if (!parts.length || parts.some((el) => el.contains(parent)) || !open()) return;
    let next = before;
    while (next && parts.includes(next as HTMLElement)) next = next.nextElementSibling;
    void holding(() =>
      change(
        [parent, next, ...parts],
        ([box, first, ...rest]) => {
          const mine = only(rest);
          if (!box) return;
          session.current!.commit((src) =>
            following(
              src,
              [idOf(box), ...(first ? [idOf(first)] : []), ...mine.map(idOf)],
              placeSteps(mine, box, first, first ? 2 : 1),
            ),
          );
          setMany(mine);
        },
        [parent, ...parts.map((el) => el.parentElement!)],
      ),
    );
  };

  // ---- copying ----
  /** The parts that were copied and what was pasted of them, in this frame. */
  const copies = useRef<{ of: Clipboard; els: WeakSet<Element> } | null>(null);
  const copyParts = (els = chosen()): boolean => {
    const s = session.current;
    if (!els.length || !s) return false;
    const read = (address: string, name: string) =>
      fetch(address)
        .then((r) => (r.ok ? r.blob() : null))
        .then((b) => b && new File([b], name, { type: b.type }))
        .catch(() => null);
    const next: Clipboard = {
      canvasId: now.current.canvasId,
      boardId,
      clips: clip(els, s.file.text, read),
      words: called(els),
    };
    hold(next);
    copies.current = { of: next, els: new WeakSet(els) };
    // a picture copied elsewhere before is not what Ctrl V means now
    void navigator.clipboard
      ?.writeText(els.map((el) => el.textContent?.trim() ?? '').join('\n') || ' ')
      .catch(() => undefined);
    turned();
    return true;
  };
  const cut = () => {
    const els = chosen();
    if (!open() || !copyParts(els)) return;
    void holding(() => {
      erase(els, true);
      tell(`Cut ${called(els)}`);
    });
  };
  const pasteParts = () => {
    const held = clipboard();
    const s = session.current;
    if (!s?.doc || !open()) return;
    if (!held)
      return void now.current.say('Copy something inside a frame first. A copied frame is pasted on the canvas.');
    const at = here(selRef.current) ? selRef.current : null;
    if (copies.current?.of !== held) copies.current = { of: held, els: new WeakSet() };
    const { els: mine } = copies.current;
    const holder = s.doc.createElement('template');
    holder.innerHTML = held.clips.map((c) => c.html).join('');
    const place = pasting(Array.from(holder.content.children), at, !!at && mine.has(at), s.doc);
    if (!place) return void now.current.say('Select a row or a choice first. What you copied goes after it.');
    void holding(() => {
      void (async () => {
        const srcs = new Map<string, string>();
        const done: (() => void)[] = [];
        let missing = false;
        if (held.boardId !== boardId)
          for (const c of held.clips)
            for (const [src, coming] of c.pictures) {
              if (srcs.has(src)) continue;
              const file = await coming;
              try {
                if (!file) throw new Error('not read');
                const sent = await now.current.store.addPicture(boardId, file, { wanted: () => now.current.texts() });
                srcs.set(src, sent.src);
                done.push(sent.placed);
              } catch {
                missing = true;
              }
            }
        if (s.closing || !here(place.parent)) return;
        if (srcs.size) s.rebase();
        change(
          [place.parent, here(place.before) ? place.before : null],
          ([parent, before]) => {
            if (!parent) return;
            const same = held.boardId === boardId;
            const text = held.clips
              .map((c) =>
                same && c.text !== null ? sameText(c, parent.ownerDocument) : dressed(c, parent, before, srcs),
              )
              // another canvas may have a component of the same name that is not this one
              .map((t) => (held.canvasId === now.current.canvasId ? t : untied(t)))
              .map(unmarked);
            const made = write1({ parent, before }, text.join('\n'));
            if (!made) return;
            const all: HTMLElement[] = [];
            for (let el: Element | null = made.el; el && all.length < text.length; el = el.nextElementSibling)
              all.push(el as HTMLElement);
            const loose = same ? all.filter(isFree) : [];
            const spots = loose.map((el) => freeSpot(el));
            const taken = loose.map((el) =>
              Array.from(el.parentElement!.children)
                .filter((x): x is HTMLElement => !all.includes(x as HTMLElement) && isFree(x as HTMLElement))
                .map((x) => freeSpot(x)),
            );
            // all of them one step away from what is there, which they would hide
            let by = 10;
            const covers = () =>
              spots.some((spot, i) =>
                taken[i].some((p) => Math.abs(p.x - spot.x - by) < 2 && Math.abs(p.y - spot.y - by) < 2),
              );
            while (by < 400 && covers()) by += 10;
            loose.forEach((el, i) => {
              const old = el.getAttribute('style');
              const decls = putAt(el, old, {}, spots[i].x + by, spots[i].y + by, spots[i]);
              restore(el, old);
              styleBy(el, decls, made.tag);
            });
            all.forEach((el) => mine.add(el));
            setMany(all);
            showPart(made.el);
          },
          [place.parent],
          true,
        );
        done.forEach((f) => f());
        if (missing) now.current.say('A picture in it could not be copied. Add it again.');
      })();
    });
  };
  const write1 = (p: { parent: HTMLElement; before: Element | null }, text: string) => writeAt(p, () => text);

  /** Let a side follow what is inside again. */
  const automatic = (el: HTMLElement, side: Side) => {
    const s = session.current!;
    const decls: Record<string, string> = side === 'e' || side === 'w' ? { width: 'fit-content' } : { height: 'auto' };
    if (s.drawn([el])) s.sizeDrawn(el, decls);
    else styleBy(el, decls);
  };

  // ---- putting something in ----
  const input = useRef<HTMLInputElement>(null);
  const chooseFor = useRef<HTMLElement | null>(null);
  /** Just inserted: its size was shown for a moment, and comes back when it is selected again or resized. */
  const [shownOnce, setShownOnce] = useState<Element | null>(null);
  const sizeTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(sizeTimer.current), []);
  useEffect(() => setShownOnce((el) => (el === sel ? el : null)), [sel]);
  const sizeShortly = (el: Element) => {
    window.clearTimeout(sizeTimer.current);
    sizeTimer.current = window.setTimeout(() => selRef.current === el && setShownOnce(el), 1000);
  };
  /** Something was picked while the frame was still being opened. */
  const waiting = useRef<Thing | null>(null);

  /** Bring a part into view: in the frame, then the frame on the plane. */
  const showPart = (el: Element, added?: Thing) => {
    reveal(el);
    const { at: where, zoom: z, room: r, onGlide, say } = now.current;
    const b = el.getBoundingClientRect();
    const near = (from: number, to: number, least: number, most: number) =>
      from < least ? least - from : to > most ? Math.max(least - from, most - to) : 0;
    const dx = near(where.left + b.left * z, where.left + b.right * z, 8, r.w - 8);
    const dy = near(where.top + b.top * z, where.top + b.bottom * z, 60, r.h - 110);
    if (!dx && !dy) return;
    onGlide(dx, dy, (back) => {
      if (!added) return;
      const name = componentOf(added, now.current.components) ? 'component' : entryOf(added as Kind).name.toLowerCase();
      const close = say(
        `Added ${/^[aeiou]/.test(name) ? 'an' : 'a'} ${name} ${dy > 0 ? 'above' : 'below'} what you see.`,
        {
          label: 'Show it',
          run: () => {
            close();
            back();
          },
        },
      );
    });
  };

  /** Write new markup at a place. Gives its first element and the step. */
  const writeAt = (p: Place, make: (room: Room) => string): { el: HTMLElement; tag: number } | null => {
    const s = session.current!;
    const index = writtenIndex(p.parent, null, p.before);
    const text = make(roomAt(p));
    let id = '';
    const tag = s.commit((src) => {
      const made = insert(src, idOf(p.parent), index ?? 0, `${text}\n`);
      const live = made.live[0];
      id = ((live.kind === 'insert' || live.kind === 'beside') && /data-kb-id="(\d+)"/.exec(live.html)?.[1]) || '';
      return made;
    });
    const el = s.doc?.querySelector<HTMLElement>(`[data-kb-id="${id}"]`);
    return tag && el ? { el, tag } : null;
  };

  /**
   * Take the frame, then do it. Somebody else has it: say so, and nothing is changed. Resolves whether it was done;
   * never rejects, so a caller may leave the result.
   */
  const holding = (run: () => void): Promise<boolean> => {
    const saver = now.current.store.get(boardId)?.saver;
    if (!saver) return Promise.resolve(false);
    refusal.current?.();
    const go = () => {
      run();
      return true;
    };
    const refused = (e: unknown) => {
      const f = canvasFailure(e);
      if (f.status !== 423 && !f.holder) return go();
      refuse(`${f.holder ?? 'Somebody else'} is editing this frame. Try again when they finish.`);
      return false;
    };
    return saver
      .claim()
      .then(go, refused)
      .catch((e: unknown) => {
        // the change itself failed: it is not left unsaid
        console.error(e);
        now.current.say(CANNOT);
        draw();
        return false;
      });
  };

  /** The page text of a thing for a place. */
  const written = (thing: Thing, room: Room) => {
    const component = componentOf(thing, now.current.components);
    return component ? copyMarkup(component, marginOf(room)) : markup(thing as Kind, room);
  };
  const put = (kind: Thing, place: Place) =>
    void holding(() =>
      change(
        [place.parent, place.before],
        ([parent, before]) => {
          const made = parent && writeAt({ parent, before }, (room) => written(kind, room));
          if (!made) return;
          setRing(null);
          setHover(null);
          setSel(made.el);
          sizeShortly(made.el);
          showPart(made.el, kind);
          const run = kind === 'text' ? runIn(made.el) : null;
          if (run) type(run);
          if (kind === 'image') choose(made.el);
        },
        [place.parent],
        true,
      ),
    );
  /** Put a new thing where the insert list says it goes. */
  const insertKind = (kind: Thing) => {
    now.current.onInserting(false);
    setAimed(null);
    if (!ready) waiting.current = kind;
    else if (open()) void put(kind, landing(selRef.current, session.current!.doc!));
  };
  useEffect(() => {
    const kind = waiting.current;
    waiting.current = null;
    if (ready && kind) insertKind(kind);
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Takes away the message whose Undo is for the layout: it would take what was done since with it. */
  const layoutSaid = useRef<(() => boolean) | null>(null);
  const addLayout = () => {
    if (!open()) return;
    void holding(() =>
      safely(() => {
        const page = session.current?.doc?.body;
        // pressed twice, or something was put in meanwhile
        if (!page || !isEmptyPage(page.ownerDocument)) return;
        const made = writeAt({ parent: page, before: null }, (room) => signIn(!room.space));
        if (!made) return;
        setSel(page);
        const { undoTo, say } = now.current;
        layoutSaid.current = say('Added the Sign in layout.', { label: 'Undo', run: () => undoTo(made.tag) });
      }),
    );
  };

  /** The place under a point of the screen for something new, and how it is shown. */
  const placeAt = (e: { clientX: number; clientY: number }): (Place & { aim: Aim }) | null => {
    const d = session.current?.doc;
    const r = layer.current?.getBoundingClientRect();
    if (!d || !r || !open()) return null;
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return null;
    const to = dropAt(d.createElement('div'), pointOf(e));
    if (!to) return null;
    const place = { parent: to.parent, before: to.before };
    return { ...place, aim: { words: placeWords(place), mark: { line: to.line, box: to.box }, under: true } };
  };

  // ---- pictures ----
  const choose = (el: HTMLElement) => {
    chooseFor.current = el;
    if (input.current) input.current.value = '';
    input.current?.click();
  };
  const WRONG_KIND = 'This kind of file cannot go inside a frame.';

  /** Whether its box is still on screen, waiting for it. */
  const waits = (j: Upload) => !!j.el?.isConnected && j.el.getAttribute(COMING) === j.mark;

  /**
   * Send a picture and show it in `el`.
   * @param made - The step that made its empty box, and the mark it has. Without it the box was there before, and gets
   *   its mark as a step of its own: the one the picture then belongs to.
   */
  const send = (file: File, el: HTMLElement, made?: { tag: number; mark: string }) => {
    const s = session.current!;
    const p = now.current;
    const mark = made?.mark ?? newMark();
    const tag = made?.tag ?? s.commit((src) => setAttribute(src, idOf(el), COMING, mark));
    if (tag === null) return;
    const job: Upload = {
      el,
      mark,
      tag,
      made: !!made,
      part: 0,
      stop: new AbortController(),
      done: Promise.resolve(true),
    };
    jobs.current.push(job);
    s.tracked.add(job);
    const sent = p.store.addPicture(boardId, file, {
      wanted: () => now.current.texts(),
      signal: job.stop.signal,
      onProgress: (part) => {
        job.part = part;
        draw();
      },
    });
    /** Resolves once the copy is whole: `false` when the picture is not wanted any more. */
    const rested = async () => {
      while (s.making) await new Promise((r) => setTimeout(r, 50));
      if (job.stop.signal.aborted) return false;
      if (waits(job)) return true;
      job.stop.abort();
      await takeOut(job);
      return false;
    };
    job.done = sent
      .then(
        async ({ src, placed }) => {
          if (await rested()) safely(() => showPicture(job, src, altOf(file.name)));
          else if (job.leftOut) await takeOut(job);
          placed();
          return true;
        },
        async (e: unknown) => {
          // taking its box out makes the copy again: not under the hands of somebody typing or dragging
          while (!s.closing && (typingNow.current || act.current)) await new Promise((r) => setTimeout(r, 100));
          if (job.leftOut) await takeOut(job);
          if (!(await rested())) return true;
          await notAdded(e, file, job);
          return false;
        },
      )
      .finally(() => {
        s.tracked.delete(job);
        jobs.current = jobs.current.filter((j) => j !== job);
        countSettled();
      });
    draw();
  };
  const showPicture = (job: Upload, src: string, alt: string) => {
    const s = session.current!;
    const el = job.el!;
    s.rebase();
    el.addEventListener('load', () => here(el) && selRef.current === el && showPart(el), { once: true });
    s.commit((page) => pictured(page, idOf(el), el, src, alt), job.tag, {
      mark: job.mark,
      to: (tag) => {
        const box = new DOMParser().parseFromString(tag, 'text/html').body.firstElementChild as HTMLElement;
        return applyEdits(tag, pictured(tag, elementsWith(tag, COMING).get(job.mark)!, box, src, alt).edits);
      },
    });
  };
  /** The picture does not come: no page keeps the box that was made for it, or the mark of one that was there. */
  const takeOut = async (job: Upload) => {
    const s = session.current;
    const p = now.current;
    const { el } = job;
    if (!s || !p.store.get(boardId)) return;
    const there = waits(job) && here(el);
    if (there && job.made && selRef.current === el) setSel(null);
    const was = p.settle(job.tag, job.mark, (tag) =>
      job.made
        ? null
        : applyEdits(tag, setAttribute(tag, elementsWith(tag, COMING).get(job.mark)!, COMING, null).edits),
    );
    if (s.closing) return p.store.set(boardId, was?.text ?? unmarked(p.store.get(boardId)!.text));
    if (!there || !was?.last) s.forgetSteps();
    if (!there) return;
    if (!was)
      return safely(() =>
        s.commit((src) => (job.made ? remove(src, idOf(el!)) : setAttribute(src, idOf(el!), COMING, null))),
      );
    p.store.set(boardId, was.text);
    if (!job.made) return el!.removeAttribute(COMING);
    if (!was.last) el!.remove();
    await again(() => (was.last ? s.travelled(job.tag, 'undo') : s.rebuild()));
  };
  takeOutRef.current = takeOut;
  const notAdded = async (e: unknown, file: File, job: Upload) => {
    const p = now.current;
    const el = job.el!;
    const place = { parent: el.parentElement!, before: el.nextElementSibling };
    await takeOut(job);
    const f = canvasFailure(e);
    if (f.status === 413 && f.limitBytes && f.sizeBytes)
      return refuse(tooBigWords(f.limitBytes - (f.sizeBytes - file.size)));
    if (f.code === 'not_a_picture') return refuse(WRONG_KIND);
    if (f.status === 423)
      return refuse(`${f.holder ?? 'Somebody else'} is editing this frame. Try again when they finish.`);
    const saver = p.store.get(boardId)?.saver;
    if (f.status === 409) {
      if (saver?.dirty) return saver.refused(e);
      return refuse('This frame changed a moment ago. Try again.');
    }
    const close = p.say(
      'The picture was not added. Try again.',
      {
        label: 'Try again',
        run: () => {
          close();
          if (!open()) return;
          if (!job.made && here(el)) replacePicture(file, el);
          else addPictures([file], here(place.parent) ? place : landing(selRef.current, session.current!.doc!));
        },
      },
      true,
    );
    refusal.current = () => {
      refusal.current = null;
      return close();
    };
  };
  /** The picture just added, until somebody presses on something. */
  const lastAdded = useRef<Element | null>(null);
  /** Put picture files in at a place, one after the other. */
  const addPictures = (files: File[], place: Place) => {
    const good = files.filter(isPicture);
    if (good.length)
      void holding(() =>
        change(
          [place.parent, place.before],
          ([parent, before]) => {
            for (const file of parent ? good : []) {
              const mark = newMark();
              const made = writeAt({ parent: parent!, before }, (room) =>
                markup('image', room).replace('<img', `<img ${COMING}="${mark}"`),
              );
              if (!made) continue;
              setSel(made.el);
              lastAdded.current = made.el;
              showPart(made.el);
              send(file, made.el, { tag: made.tag, mark });
            }
          },
          [place.parent],
          true,
        ),
      );
    if (good.length < files.length) refuse(WRONG_KIND);
  };
  /** Show another picture in the place of this one. */
  const replacePicture = (file: File, el: HTMLElement) => {
    if (!isPicture(file)) return refuse(WRONG_KIND);
    void holding(() =>
      change([el], ([mine]) => {
        if (!mine) return;
        setSel(mine);
        if (isBlank(mine)) lastAdded.current = mine;
        send(file, mine);
      }),
    );
  };
  // Taken out while it was on its way (Delete, Undo): it is not wanted any more
  useEffect(() => {
    const s = session.current;
    if (!s || s.making) return;
    for (const j of jobs.current) {
      if (waits(j) || j.stop.signal.aborted) continue;
      j.stop.abort();
      void takeOut(j);
    }
  });
  // Closing the page would lose it: the browser asks first
  useEffect(() => {
    const f = (e: BeforeUnloadEvent) => {
      if (jobs.current.length) e.preventDefault();
    };
    window.addEventListener('beforeunload', f);
    return () => window.removeEventListener('beforeunload', f);
  }, []);

  const paste = (e: ClipboardEvent) => {
    const t = e.target instanceof Element ? e.target : null;
    const root = layer.current?.closest('[data-look]');
    if (!root || t?.closest('input, textarea, select, [contenteditable=true]')) return;
    if (t && t !== document.body && !root.contains(t)) return;
    if (Array.from(document.querySelectorAll('[data-canvas-layer]')).some((l) => l !== root && !l.contains(root)))
      return;
    const files = Array.from(e.clipboardData?.files ?? []);
    if (!files.length || !open() || typing || act.current) return;
    window.clearTimeout(pasteSoon.current);
    e.preventDefault();
    const el = here(selRef.current) ? selRef.current : null; // Undo may have taken it out
    // one pasted after another goes beside it: only a picture somebody chose is replaced
    if (isPictureBox(el) && el !== lastAdded.current) replacePicture(files[0], el);
    else addPictures(files, landing(el, session.current!.doc!));
    if (isPicture(files[0])) setPasted(files[0].name || 'picture');
  };
  const pasteRef = useRef(paste);
  pasteRef.current = paste;
  useEffect(() => {
    const f = (e: ClipboardEvent) => pasteRef.current(e);
    window.addEventListener('paste', f);
    return () => window.removeEventListener('paste', f);
  }, []);
  useEffect(() => {
    if (!pasted) return;
    const t = window.setTimeout(() => setPasted(null), 2500);
    return () => window.clearTimeout(t);
  }, [pasted]);

  // ---- pointer ----
  const pointOf = (e: { clientX: number; clientY: number }) => {
    const r = layer.current!.getBoundingClientRect();
    return { x: (e.clientX - r.x) / now.current.zoom, y: (e.clientY - r.y) / now.current.zoom };
  };
  const pick = (x: number, y: number): Element | null => {
    const d = session.current?.doc;
    if (!d) return null;
    // a locked part, and all that is in it, lets the pointer through to what is behind it
    const hit = stackAt(d, x, y).find((e) => !underLock(e));
    return hit ? outOf(hit) : d.body;
  };
  const typeAt = (x: number, y: number) => {
    const d = session.current?.doc;
    const deep = d && stackAt(d, x, y).find((e) => !underLock(e));
    if (!deep) return;
    if (isBlank(deep)) return choose(deep as HTMLElement);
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
    lastAdded.current = null;
    window.clearTimeout(sizeTimer.current);
    setShownOnce(null);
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
      const under = [...new Set(stackAt(d, p.x, p.y).map(outOf))].filter((x) => !whole(x) && !underLock(x));
      if (under.length) setSel(under[(under.indexOf(cur as Element) + 1) % under.length]);
      return;
    }
    const hit = pick(p.x, p.y);
    if (!hit) return;
    const all = chosen();
    if (e.shiftKey && !whole(hit)) {
      const on = all.find((x) => x === hit) ?? all.find((x) => x.contains(hit) && x !== hit && !layersOf(x).length);
      setMany(on ? all.filter((x) => x !== on) : [...all.filter((x) => !x.contains(hit) && !hit.contains(x)), hit]);
      return;
    }
    const mine = all.length > 1 ? all.find((x) => x.contains(hit)) : undefined;
    // the empty part of the page, or of a box that fills it: a frame is drawn around things from here. A drag on the
    // empty part of any other box moves that box, selected or not
    // (a box that fills the screen, once clicked, does not take the drags on what is in it either)
    const held = cur && !fillsScreen(cur) ? cur : null;
    if (!mine && !held?.contains(hit) && (whole(hit) || (layersOf(hit).length > 0 && fillsScreen(hit))))
      return band(e, hit, all);
    if (!mine && whole(hit) && (!cur || whole(cur))) return band(e, hit, all);
    // What is selected is what a drag moves, also when it lies under something; a click takes what is on top
    const within = held && !whole(held) && (held.contains(hit) || stackAt(d, p.x, p.y).some((x) => outOf(x) === held));
    const el = mine ?? (within ? held : hit);
    if (!within && !mine) setSel(hit);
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
      group: mine ? all : undefined,
    };
  };
  /** A box as large as the screen is the page to the person: they do not see a thing to move there. */
  const fillsScreen = (el: Element) => {
    if (kindOf(el) !== 'container') return false;
    const b = boxOf(el);
    return b.width >= now.current.board.w * 0.9 && b.height >= now.current.board.h * 0.9;
  };
  const band = (e: React.PointerEvent, hit: Element, was: Element[]) => {
    layer.current?.setPointerCapture(e.pointerId);
    act.current = {
      kind: 'band',
      from: { x: e.clientX, y: e.clientY },
      moved: false,
      was,
      add: e.shiftKey,
      box: null,
      hit,
    };
  };
  /** Select everything the drawn frame touches: the things right in the box it began in. */
  const catchIn = (a: Banding, e: { clientX: number; clientY: number }) => {
    const [p, q] = [pointOf({ clientX: a.from.x, clientY: a.from.y }), pointOf(e)];
    const box = {
      x: Math.min(p.x, q.x),
      y: Math.min(p.y, q.y),
      width: Math.abs(p.x - q.x),
      height: Math.abs(p.y - q.y),
    };
    a.box = box;
    const touched = layersOf(a.hit).filter((el) => {
      if (underLock(el)) return false;
      const b = boxOf(el);
      if (!b.width || !b.height) return false;
      return b.x < box.x + box.width && box.x < b.x + b.width && b.y < box.y + box.height && box.y < b.y + b.height;
    });
    setMany([...(a.add ? a.was.filter((x) => !touched.includes(x)) : []), ...touched]);
    draw();
  };

  const grab = (e: React.PointerEvent, side: Side) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    setShownOnce(null);
    const el = selRef.current as HTMLElement | null;
    if (!props.onPress() || !open() || !el) return;
    const many = chosen();
    if (many.length > 1) {
      layer.current?.setPointerCapture(e.pointerId);
      act.current = {
        kind: 'scale',
        side,
        from: { x: e.clientX, y: e.clientY },
        moved: false,
        els: many,
        olds: many.map((x) => x.getAttribute('style')),
        boxes: many.map(boxOf),
        decls: null,
      };
      return;
    }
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
    const kin = a.group?.filter((el) => el !== a.el) ?? [];
    if (a.free) {
      a.spot = freeSpot(a.el);
      a.mates = kin.filter(isFree).map((el) => ({ el, old: el.getAttribute('style'), spot: freeSpot(el) }));
      a.box = around([a.el, ...a.mates.map((m) => m.el)].map(boxOf));
      a.others = lined([a.el, ...a.mates.map((m) => m.el)]);
      return;
    }
    a.ghost = liftGhost(a.el, a.group ? `${a.group.length} elements` : nameOf(a.el));
    for (const el of [a.el, ...kin]) el.setAttribute('data-kb-lifted', '');
  };
  /** What a free part can line up with: everything of some size that is not in it and does not hold it. */
  const lined = (els: Element[]): Named[] =>
    Array.from(els[0].ownerDocument.body.querySelectorAll('*'))
      .filter(
        (x) =>
          !x.matches(NOT_SEEN) &&
          !els.some((el) => x.contains(el) || el.contains(x)) &&
          !x.parentElement?.closest('svg'),
      )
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
    const seen = (to: { x: number; y: number }, width: number) => ({
      // over any rule of the page: this is only what is seen while it is dragged
      left: `${to.x}px !important`,
      top: `${to.y}px !important`,
      right: 'auto !important',
      bottom: 'auto !important',
      width: `${width}px !important`,
      'box-sizing': 'border-box !important',
    });
    preview(a.el, a.old, seen(a.to, spot.width));
    for (const m of a.mates ?? []) {
      m.to = { x: m.spot.x + dx / m.spot.scale, y: m.spot.y + dy / m.spot.scale };
      preview(m.el, m.old, seen(m.to, m.spot.width));
    }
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

  // resting on a locked part says why it cannot be selected
  const lockedAt = useRef<Element | null>(null);
  const lockTimer = useRef<number | undefined>(undefined);
  const [lockSaid, setLockSaid] = useState<{ x: number; y: number } | null>(null);
  useEffect(() => () => window.clearTimeout(lockTimer.current), []);

  /** Several parts grow together from the side across from the one that is pulled. */
  const pullAll = (a: Scaling, e: React.PointerEvent) => {
    const z = now.current.zoom;
    const all = around(a.boxes);
    const [dx, dy] = [(e.clientX - a.from.x) / z, (e.clientY - a.from.y) / z];
    const by = (d: number, size: number, low: string, high: string) =>
      a.side.includes(high)
        ? Math.max(0.1, (size + d) / size)
        : a.side.includes(low)
          ? Math.max(0.1, (size - d) / size)
          : 1;
    let [kx, ky] = [by(dx, all.width, 'w', 'e'), by(dy, all.height, 'n', 's')];
    if (e.shiftKey && a.side.length === 2) kx = ky = Math.max(kx, ky);
    const from = {
      x: a.side.includes('w') ? all.x + all.width : all.x,
      y: a.side.includes('n') ? all.y + all.height : all.y,
    };
    a.els.forEach((el, i) => restore(el, a.olds[i]));
    a.decls = placed(
      a.els,
      a.boxes.map((b) => ({
        x: from.x + (b.x - from.x) * kx,
        y: from.y + (b.y - from.y) * ky,
        width: Math.max(8, b.width * kx),
        height: Math.max(8, b.height * ky),
      })),
    );
    a.els.forEach((el, i) => preview(el, a.olds[i], a.decls![i]));
    draw();
  };

  const glide = (e: React.PointerEvent) => {
    const a = act.current;
    if (!a) {
      if (e.pointerType === 'touch' || !open() || typing) return;
      const p = pointOf(e);
      const hit = pick(p.x, p.y);
      if (hit !== hover) setHover(hit);
      // the label gives way to what the pointer wants to see under it
      const r = badge.current?.getBoundingClientRect();
      const on =
        !!r?.width && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      setUnderPointer(on && !(hit && sel?.contains(hit)) ? sel : null);
      const top = stackAt(session.current!.doc!, p.x, p.y)[0];
      const shut = top && underLock(top) ? top.closest(`[${LOCKED}]`) : null;
      if (shut !== lockedAt.current) {
        lockedAt.current = shut;
        window.clearTimeout(lockTimer.current);
        setLockSaid(null);
        if (shut) lockTimer.current = window.setTimeout(() => setLockSaid(p), 500);
      }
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
      setHover(null);
      if (a.kind !== 'band') claim(() => act.current === a && settle(a));
    }
    if (a.kind === 'band') return catchIn(a, e);
    if (a.kind === 'scale') return pullAll(a, e);
    if (a.kind === 'resize') return pull(a, e);
    a.last = { x: e.clientX, y: e.clientY, ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey };
    follow(a);
    if (rolling.current === undefined) roll();
  };

  const settle = (a: Dragging | Resizing | Banding | Scaling) => {
    act.current = null;
    if (a.kind === 'band' || a.kind === 'scale') {
      if (a.kind === 'scale') a.els.forEach((el, i) => restore(el, a.olds[i]));
      countSettled();
      return draw();
    }
    if (a.kind === 'resize') {
      const { start, el } = a;
      a.kept = Math.abs(el.offsetWidth - start.width) < 0.6 && Math.abs(el.offsetHeight - start.height) < 0.6;
    }
    if (rolling.current !== undefined) cancelAnimationFrame(rolling.current);
    rolling.current = undefined;
    setGuides([]);
    if (a.kind === 'resize') restore(a.el, a.start.old);
    else if (a.free) {
      restore(a.el, a.old);
      a.mates?.forEach((m) => restore(m.el, m.old));
    } else {
      a.ghost?.remove();
      for (const el of [a.el, ...(a.group ?? [])]) el.removeAttribute('data-kb-lifted');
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
      if (a.kind === 'move' || a.kind === 'band') setSel(a.hit);
      return;
    }
    if (a.kind === 'band') return;
    if (a.kind === 'scale') {
      const { els, decls } = a;
      if (!decls || !els.every(here)) return;
      return safely(() => void lookNow(els, (el) => decls[els.indexOf(el)]));
    }
    if (a.kind === 'resize') {
      const { el, decls, drawn, out } = a;
      // pulled against the side of the box it is in, or back to where it began
      if (!decls || !out || !here(el)) return;
      // it did not get another size at all: the handle was brought back, or the frame's own style holds it
      if (a.kept) return void (drawn || sayIfHeld(el, unheld(el, decls)));
      return safely(() => void (drawn ? session.current!.sizeDrawn(el, decls) : dragged(el, decls)));
    }
    if (a.free) {
      const { to, spot } = a;
      if (!to || !spot) return;
      if (a.mates?.length) {
        const all = [{ el: a.el, to, spot }, ...a.mates.map((m) => ({ el: m.el, to: m.to ?? m.spot, spot: m.spot }))];
        return change(
          all.map((x) => x.el),
          (parts) => {
            const decls = parts.map((el, i) => {
              const old = el!.getAttribute('style');
              const d = putAt(el!, old, {}, all[i].to.x, all[i].to.y, all[i].spot);
              restore(el!, old);
              return d;
            });
            lookNow(only(parts), (el) => decls[parts.indexOf(el)]);
          },
        );
      }
      return change([a.el], ([el]) => {
        if (!el) return;
        const old = el.getAttribute('style');
        const decls = putAt(el, old, {}, to.x, to.y, spot);
        restore(el, old);
        dragged(el, decls);
      });
    }
    if (a.drop && a.group) return placeAll(a.group, a.drop.parent, a.drop.before);
    if (a.drop && !a.drop.same) drop(a.el, a.drop);
  };

  /** Select what an undo or a redo changed and bring it into view, so that it is seen to have done something. */
  const showChanged = (before: Picture) => {
    const doc = session.current?.doc;
    if (!doc || typingNow.current || act.current) return;
    const parts = [...new Set(changedSince(before, doc).map(outOf))].filter((el) => !whole(el) && !underLock(el));
    // the outermost ones: what is inside them came with them
    const top = parts.filter((el) => !parts.some((other) => other !== el && other.contains(el)));
    if (!top.length) return;
    // all of it is selected already: the others stay selected with it
    const selected = chosen();
    if (!top.every((el) => (selected as Element[]).includes(el))) setMany(top);
    showPart(top[0]);
    draw();
  };

  // ---- keyboard ----
  /** What Tab goes through, in the order of the page. */
  const stops = (): Element[] => {
    const body = session.current?.doc?.body;
    return Array.from(body?.querySelectorAll('*') ?? []).filter((el) => {
      if (el.matches(NOT_SEEN) || outOf(el) !== el || underLock(el)) return false;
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

  const arrowAll = (els: HTMLElement[], key: string, big: boolean) => {
    if (!els.every(isFree)) return tell('Choose “Move freely” first');
    const by = big ? 10 : 1;
    const [dx, dy] = { ArrowLeft: [-by, 0], ArrowRight: [by, 0], ArrowUp: [0, -by], ArrowDown: [0, by] }[key] ?? [0, 0];
    change(els, (parts) => {
      const mine = only(parts);
      const decls = mine.map((el) => {
        const old = el.getAttribute('style');
        const spot = freeSpot(el);
        const d = putAt(el, old, {}, spot.x + dx, spot.y + dy, spot);
        restore(el, old);
        return d;
      });
      const last = nudged.current;
      const into = last && last.el === mine[0] && Date.now() - last.at < TOGETHER_MS ? last.tag : undefined;
      const tag = lookNow(mine, (el) => decls[mine.indexOf(el)], into);
      if (tag) nudged.current = { tag, at: Date.now(), el: mine[0] };
      tell(`${ARROWS[key]} ${by}`);
    });
  };
  const pasteSoon = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(pasteSoon.current), []);
  /** The menu of what is selected, over it. */
  const menuOfSelection = (): boolean => {
    const el = here(selRef.current) ? selRef.current : session.current?.doc?.body;
    const r = el?.getBoundingClientRect();
    const b = layer.current?.getBoundingClientRect();
    if (!el || !r || !b) return false;
    menu(menuAtPoint(b.x + r.left * zoom + 20, b.y + r.top * zoom + 20), el);
    return true;
  };

  const enterOn = (el: Element) => {
    if (isPictureBox(el)) return choose(el);
    const run = runIn(el);
    if (run) type(run);
  };

  /**
   * The picture that files let go here are for: an empty box under the pointer or selected, or the selected picture
   * when they are let go on it, as pasting replaces it. `undefined` adds them.
   */
  const pictureAt = (d: Document, where: { clientX: number; clientY: number }) => {
    const p = pointOf(where);
    const under = stackAt(d, p.x, p.y)[0];
    return [under, selRef.current].find(
      (x) => here(x) && (isBlank(x) || (x === under && x === selRef.current && isPictureBox(x))),
    );
  };

  const dragThing = (_: Thing, where: { clientX: number; clientY: number } | null) =>
    setAimed((where && placeAt(where)?.aim) || null);
  const dropThing = (thing: Thing, where: { clientX: number; clientY: number } | null) => {
    const to = where && placeAt(where);
    setAimed(null);
    if (to) void put(thing, { parent: to.parent, before: to.before });
  };
  useImperativeHandle(handle, () => ({
    key: (e) => {
      if (typing || act.current) return true;
      const el = selRef.current;
      const mod = e.ctrlKey || e.metaKey;
      const letter = e.key.toLowerCase();
      // Alt and Shift change what a key types; its place on the keyboard stays
      const place = e.code?.startsWith('Key') ? e.code.slice(3).toLowerCase() : letter;
      if (mod && !e.altKey) {
        if (e.shiftKey && !['g', 'h', 'l'].includes(place)) return false;
        const run: Record<string, () => void> = {
          d: () => doubleUp(),
          a: () => {
            const from = here(el) && !whole(el) ? el.parentElement! : session.current!.doc!.body;
            setMany(layersOf(from).filter((x) => !isLocked(x) && !isHidden(x)));
          },
          c: () => void copyParts(),
          x: cut,
          g: () => {
            const no = e.shiftKey ? why('ungroup') : why('group');
            if (no) tell(no);
            else if (e.shiftKey) ungroup();
            else group();
          },
          h: () => hide(chosen(), !chosen().every(isHidden)),
          l: () => lock(chosen(), !chosen().every(isLocked)),
        };
        if ((place === 'h' || place === 'l') && !e.shiftKey) return false;
        if (place === 'v') {
          // a picture in the clipboard comes with the browser's own event, right after this one
          window.clearTimeout(pasteSoon.current);
          pasteSoon.current = window.setTimeout(pasteParts, 60);
          return false;
        }
        // words marked in a panel are copied by the browser
        if (place === 'c' && window.getSelection()?.toString()) return false;
        if (!run[place]) return false;
        if (open()) run[place]();
        return true;
      }
      if (e.altKey && !mod && !e.shiftKey) {
        const side = { a: 'left', h: 'centre', d: 'right' }[place] as Edge | undefined;
        if (!side) return false;
        align(side);
        return true;
      }
      if (mod || e.altKey) return false;
      if (letter === ']' || letter === '[') {
        stack(letter === ']');
        return true;
      }
      if (e.key === 'F2') {
        if (el && !whole(el)) now.current.onRename?.(el);
        return true;
      }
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
        if (open()) erase();
        return true;
      }
      if (e.key.startsWith('Arrow')) {
        const all = chosen();
        if (open() && all.length === 1) arrow(all[0], e.key, e.shiftKey);
        else if (open() && all.length) arrowAll(all, e.key, e.shiftKey);
        return true;
      }
      if (e.shiftKey && letter === 'm') {
        if (open()) freely(chosen());
        return true;
      }
      if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
        return menuOfSelection();
      }
      return false;
    },
    cancel: () => {
      const a = act.current;
      if (a) settle(a);
      if (a?.kind === 'band') setMany(a.was);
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
    busy: () => !!typing || !!act.current,
    selected: () => !!selRef.current || !!ender.current,
    clear: () => {
      ender.current?.();
      setSel(null);
      setRing(null);
    },
    travelled: (tag, dir) => {
      nudged.current = null;
      setFight(null);
      unshow();
      const doc = tag === undefined ? null : session.current?.doc;
      const before = doc ? pictureOf(doc) : null;
      void again(() => session.current?.travelled(tag, dir) ?? Promise.resolve(false)).then(() => {
        if (before) showChanged(before);
      });
    },
    insert: insertKind,
    dragThing,
    dropThing,
    menu: () => void menuOfSelection(),
    over: (where) => {
      const to = where && placeAt(where);
      const r = layer.current?.getBoundingClientRect();
      const d = session.current?.doc;
      const replaces = !!where && !!d && !!pictureAt(d, where);
      const inFrame =
        !!where &&
        !!r &&
        where.clientX >= r.left &&
        where.clientX <= r.right &&
        where.clientY >= r.top &&
        where.clientY <= r.bottom;
      setAimed(
        inFrame
          ? {
              ...(to?.aim ?? { mark: { line: null, box: null }, under: true }),
              words: replaces ? 'Drop to replace the picture' : 'Drop to add the picture',
              files: true,
            }
          : null,
      );
      return inFrame;
    },
    drop: (files, where) => {
      setAimed(null);
      const r = layer.current?.getBoundingClientRect();
      if (!r || where.clientX < r.left || where.clientX > r.right || where.clientY < r.top || where.clientY > r.bottom)
        return false;
      const d = session.current?.doc;
      if (!d || !open()) refuse('This frame is not ready yet. Try again.');
      else {
        const box = pictureAt(d, where);
        const [first, ...more] = files;
        if (box && !jobs.current.some((j) => j.el === box)) {
          replacePicture(first, box as HTMLElement);
          if (more.length) addPictures(more, landing(box, d));
        } else addPictures(files, placeAt(where) ?? landing(null, d));
      }
      return true;
    },
    leaveOut: () =>
      jobs.current.forEach((j) => {
        j.leftOut = true;
        j.stop.abort();
      }),
    uploads: () =>
      jobs.current.length ? Promise.all(jobs.current.map((j) => j.done)).then((all) => all.every(Boolean)) : null,
  }));

  // ---- the menu of a part ----
  const menu = (where: MenuAt, el: Element) => {
    const body = whole(el);
    const els = body ? [] : chosen();
    const many = els.length > 1;
    const free = !body && els.every(isFree);
    const comment = props.onComment;
    const r = el.getBoundingClientRect();
    const run = !many && runIn(el);
    const some = 'Select one element first';
    const hidden = els.every(isHidden);
    const locked = els.every(isLocked);
    const entries: Entries = [
      ...(isPictureBox(el) && !many
        ? [
            {
              label: isBlank(el) ? 'Choose a picture…' : 'Replace picture…',
              icon: 'picture' as const,
              keys: 'Enter',
              run: () => choose(el),
              testId: 'frame-menu-picture',
            },
          ]
        : [
            {
              label: 'Edit text',
              icon: 'text' as const,
              keys: 'Enter',
              off: many ? some : run ? undefined : 'There are no words of its own in it',
              run: () => enterOn(el),
              testId: 'frame-menu-text',
            },
          ]),
      {
        label: many ? 'Select what holds them' : 'Select what holds it',
        icon: 'up',
        keys: 'Esc',
        off: body ? 'This is the whole frame.' : undefined,
        run: () => setSel(el.parentElement && outOf(el.parentElement)),
        testId: 'frame-menu-parent',
      },
      {
        label: 'Insert…',
        icon: 'plus',
        keys: '/',
        run: () => now.current.onInserting(true),
        testId: 'frame-menu-insert',
      },
      'sep',
      ...(body
        ? []
        : ([
            { label: 'Cut', keys: 'Ctrl X', run: cut, testId: 'frame-menu-cut' },
            { label: 'Copy', icon: 'copy', keys: 'Ctrl C', run: () => void copyParts(), testId: 'frame-menu-copy' },
          ] as Entries)),
      { label: 'Paste', keys: 'Ctrl V', off: why('paste'), run: pasteParts, testId: 'frame-menu-paste' },
      ...(body
        ? []
        : ([
            {
              label: 'Duplicate',
              icon: 'copy',
              keys: 'Ctrl D',
              run: () => doubleUp(),
              testId: 'frame-menu-duplicate',
            },
            'sep',
            {
              label: 'Group',
              icon: 'group',
              keys: 'Ctrl G',
              off: why('group'),
              run: group,
              testId: 'frame-menu-group',
            },
            {
              label: 'Ungroup',
              keys: 'Ctrl Shift G',
              off: why('ungroup'),
              run: ungroup,
              testId: 'frame-menu-ungroup',
            },
            {
              label: 'Save as component',
              icon: 'component',
              off: many ? 'Group them first' : undefined,
              run: () => now.current.onSaveComponent(),
              testId: 'frame-menu-component',
            },
            'sep',
            {
              label: 'Align',
              icon: 'alignLeft',
              sub: [
                { label: 'Align left', icon: 'alignLeft', keys: 'Alt A', run: () => align('left') },
                { label: 'Align centre', icon: 'alignCentre', keys: 'Alt H', run: () => align('centre') },
                { label: 'Align right', icon: 'alignRight', keys: 'Alt D', run: () => align('right') },
                'sep',
                { label: 'Align top', run: () => align('top') },
                { label: 'Align middle', run: () => align('middle') },
                { label: 'Align bottom', run: () => align('bottom') },
                'sep',
                { label: 'Equal gaps across', icon: 'gaps', off: why('gaps'), run: () => gaps(true) },
                { label: 'Equal gaps down', off: why('gaps'), run: () => gaps(false) },
              ],
              testId: 'frame-menu-align',
            },
            free
              ? {
                  label: 'In line',
                  keys: 'Shift M',
                  run: () => freely(els, false),
                  hint: 'It goes back into the row or column beside it.',
                  testId: 'frame-menu-inline',
                }
              : {
                  label: 'Move freely',
                  keys: 'Shift M',
                  hint: 'It stays exactly where you drop it, and the things around it close up.',
                  run: () => freely(els, true),
                  testId: 'frame-menu-free',
                },
            {
              label: 'Bring to front',
              keys: ']',
              off: why('stack'),
              run: () => stack(true),
              testId: 'frame-menu-front',
            },
            {
              label: 'Send to back',
              keys: '[',
              off: why('stack'),
              run: () => stack(false),
              testId: 'frame-menu-back',
            },
          ] as Entries)),
      'sep',
      ...(comment
        ? ([
            {
              label: 'Comment',
              icon: 'pin',
              keys: 'C',
              off: many ? some : undefined,
              run: () => comment((r.left + r.width / 2) / board.w, (r.top + r.height / 2) / board.h),
              testId: 'frame-menu-comment',
            },
          ] as Entries)
        : []),
      ...(body
        ? []
        : ([
            {
              label: hidden ? 'Show' : 'Hide',
              icon: hidden ? 'eye' : 'hide',
              keys: 'Ctrl Shift H',
              run: () => hide(els, !hidden),
              testId: 'frame-menu-hide',
            },
            {
              label: locked ? 'Unlock' : 'Lock',
              icon: locked ? 'unlock' : 'lock',
              keys: 'Ctrl Shift L',
              run: () => lock(els, !locked),
              testId: 'frame-menu-lock',
            },
            'sep',
            {
              label: many ? `Delete ${els.length} elements` : 'Delete',
              icon: 'trash',
              keys: 'Del',
              danger: true,
              run: () => erase(),
              testId: 'frame-menu-delete',
            },
          ] as Entries)),
    ];
    while (entries[entries.length - 1] === 'sep') entries.pop();
    props.onMenu(where, entries, many ? `${els.length} elements` : nameOf(el), 'frame-part-menu');
  };

  // ---- the panels beside the plane ----
  const latest: PartsApi = {
    select: (els, see) => {
      const next = els.filter(here);
      ender.current?.();
      setMany(next);
      setRing(null);
      if (see && next[0] && !whole(next[0])) showPart(next[0]);
    },
    point: (el) => setHover(here(el) ? el : null),
    mark: (els) => setMarked(els.filter(here)),
    look,
    show,
    write,
    asks: (els) => !!session.current && (session.current.drawn(els) || session.current.shuffled(els)),
    rename,
    place: placeAll,
    align,
    gaps,
    group: () => !why('group') && group(),
    ungroup: () => !why('ungroup') && ungroup(),
    hide,
    lock,
    stack,
    copy: () => copyParts(),
    cut,
    paste: pasteParts,
    duplicate: () => open() && doubleUp(),
    erase: () => open() && erase(),
    freely: (on) => open() && freely(chosen(), on),
    picture: (el) => open() && here(el) && choose(el as HTMLElement),
    force,
    undoTo: (tag) => now.current.undoTo(tag),
    why,
    menu: (where, el) => open() && menu(menuAtPoint(where.x, where.y), el),
  };
  const latestApi = useRef(latest);
  latestApi.current = latest;
  const [api] = useState(
    () =>
      new Proxy({} as PartsApi, {
        get:
          (_, name) =>
          (...args: unknown[]) =>
            (latestApi.current[name as keyof PartsApi] as (...a: unknown[]) => unknown)(...args),
      }),
  );
  useEffect(() => setFight(null), [sel, mates]);
  useEffect(() => setMarked([]), [sel, mates, turn]);
  useEffect(() => {
    const d = ready && !working ? session.current?.doc : null;
    now.current.onParts?.(
      d
        ? {
            boardId,
            doc: d,
            sel: [sel, ...mates].filter((el): el is HTMLElement => !!el && el.isConnected && el.ownerDocument === d),
            hover,
            fight,
            turn,
            api,
          }
        : null,
    );
  }, [ready, working, doc, sel, mates, hover, fight, turn, api, boardId, board.w, board.h, settled]);
  useEffect(() => () => now.current.onParts?.(null), []);

  // ---- drawing ----
  const a = act.current;
  const dragging = !!a?.moved && a.kind !== 'band';
  const banding = a?.kind === 'band' && a.moved ? a : null;
  const scaled = (b: Box) => ({ left: b.x * zoom, top: b.y * zoom, width: b.width * zoom, height: b.height * zoom });
  const live = here(sel) ? sel : null;
  const all = [live, ...mates].filter(here);
  const many = all.length > 1;
  const selBox =
    live && !entering
      ? scaled(many ? around(all.map(boxOf)) : boxOf(whole(live) ? live.ownerDocument.documentElement : live))
      : null;
  const unseen = !!live && !many && !whole(live) && !live.getClientRects().length;
  if (selBox && live && whole(live))
    Object.assign(selBox, { left: 0, top: 0, width: board.w * zoom, height: board.h * zoom });
  const pointed =
    here(hover) && !all.includes(hover) && !dragging && !banding && !typing && !passive && !whole(hover) ? hover : null;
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
  // in a narrow plane the zoom stands above the tools
  const barUnder =
    at.top + frameH + 52 < room.h - (room.w < 780 ? 140 : 70) && at.top + frameH > 0 ? at.top + frameH : 0;
  /** Under the tools, or past an edge: its bar would stand over other things, and a message may say where it is. */
  const inSight = !!selBox && at.top + selBox.top < room.h - 110 && at.top + selBox.top + selBox.height > 0;
  const showTools = !!selBox && !unseen && !dragging && !banding && !typing && !shift && !passive && ready && !working;
  const toolRow: ReactNode =
    showTools && live && !whole(live) && !isBlank(live) && inSight ? (
      <FloatBar
        at={{ left: at.left + Math.min(selBox.left, board.w * zoom), top: at.top - 22 }}
        under={barUnder}
        room={room.w}
        clear={props.clear}
        label={many ? `${all.length} elements` : nameOf(live)}
        testId="frame-part-bar"
      >
        {many && (
          <button
            type="button"
            className={shell.btn}
            onClick={() => now.current.onColour?.()}
            data-testid="frame-part-colour"
          >
            Colour
          </button>
        )}
        {!many && runIn(live) && (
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
          onClick={() => open() && doubleUp()}
          data-testid="frame-part-duplicate"
        >
          Duplicate
        </button>
        <button type="button" className={shell.btn} onClick={() => open() && erase()} data-testid="frame-part-delete">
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
  const line = dropping?.drop?.line ?? (dropping ? null : aimed?.mark.line);
  const target =
    dropping?.drop && (!line || dropping.drop.box) ? dropping.drop.box : dropping ? null : (aimed?.mark.box ?? null);
  // ---- what is said about putting things in ----
  const emptyPage = !!doc && isEmptyPage(doc);
  const tip = emptyPage && blank && !ask && !working;
  useEffect(() => now.current.onBlank(tip), [tip]);
  useEffect(() => () => now.current.onBlank(false), []);
  const { left: frameL, right: frameR } = { left: at.left, right: at.left + board.w * zoom };
  const panelLeft = frameL >= PANEL || frameL >= room.w - frameR;
  const corner = panelLeft ? props.clear.left : props.clear.right;
  const panelTop = corner > 8 ? props.clear.height : 8;
  // Room beside the frame for the list, when there is some to be had
  useEffect(() => {
    if (!props.inserting || entering) return;
    const lack = panelLeft ? PANEL - frameL : PANEL - (room.w - frameR);
    const spare = panelLeft ? room.w - frameR - 8 : frameL - 8;
    if (lack > 0 && spare >= lack) props.onGlide(panelLeft ? lack : -lack, 0);
  }, [props.inserting, entering]); // eslint-disable-line react-hooks/exhaustive-deps
  const newPlace = props.inserting && doc ? landing(live, doc) : null;
  const aim = (kind: Thing | null) => {
    const d = session.current?.doc;
    if (!kind || !d || !open()) return setAimed(null);
    const place = landing(selRef.current, d);
    const name = componentOf(kind, now.current.components)?.name ?? entryOf(kind as Kind).name;
    setAimed({ words: `${name} goes here`, mark: markAt(place), under: false });
  };
  const sending = jobs.current.filter((j) => here(j.el));
  const blanks = doc ? Array.from(doc.querySelectorAll('img[data-kb-id]:not([src])')) : [];
  const picked =
    live && isBlank(live) && !sending.some((j) => j.el === live) && !dragging && !props.inserting && !aimed;
  const pictureTop = selBox && picked ? at.top + selBox.top - 8 - 116 : 0;
  // as one line in the empty box or beside the frame it covers nothing; without room for either, over the box
  const within = picked && !!selBox && selBox.width >= 540 && selBox.height >= 44;
  const beside = frameR + 316 <= room.w ? frameR + 8 : frameL >= 316 ? frameL - 308 : null;
  const mark = aimed?.mark;
  const aimBox = mark?.line ?? mark?.box;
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
        onPointerLeave={() => {
          setHover(null);
          setUnderPointer(null);
          setLockSaid(null);
          lockedAt.current = null;
          window.clearTimeout(lockTimer.current);
        }}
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
          const many = chosen().length > 1 && chosen().some((x) => x.contains(hit));
          const el =
            selRef.current && !whole(selRef.current) && (many || selRef.current.contains(hit)) ? selRef.current : hit;
          if (!many) setSel(el);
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
        {marked.filter(here).map((el, i) => (
          <div
            key={i}
            className={`${styles.ring} ${styles.marked}`}
            style={grown(scaled(boxOf(el)), 2)}
            data-testid="frame-marked"
          />
        ))}
        {banding?.box && <div className={styles.band} style={scaled(banding.box)} data-testid="frame-band" />}
        {many &&
          !typing &&
          !dropping &&
          all.map((el, i) => (
            <div key={i} className={`${styles.ring} ${styles.one}`} style={scaled(boxOf(el))} data-testid="frame-one" />
          ))}
        {lockSaid && !dragging && !banding && (
          <span
            className={styles.badge}
            style={{ left: lockSaid.x * zoom + 14, top: lockSaid.y * zoom + 18 }}
            role="status"
            data-testid="frame-locked"
          >
            Locked. Unlock it in Layers.
          </span>
        )}
        {pointed && (
          <div
            className={`${styles.ring} ${styles.pointed}`}
            style={scaled(boxOf(pointed))}
            data-testid="frame-pointed"
          />
        )}
        {selBox && !unseen && !typing && !dropping && !(banding && !many) && (
          <div
            className={`${styles.ring} ${styles.on}`}
            style={selBox}
            data-testid="frame-selected"
            data-name={many ? `${all.length} selected` : live ? nameOf(live) : undefined}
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
        {selBox &&
          live &&
          !ringed &&
          !typing &&
          !dropping &&
          !guided &&
          !aimed &&
          (live !== shownOnce || told || keyed) && (
            <span
              ref={badge}
              className={styles.badge}
              style={{ ...badgeAt(selBox), visibility: !told && underPointer === live ? 'hidden' : undefined }}
              data-testid="frame-badge"
            >
              {told ??
                (many
                  ? `${all.length} selected`
                  : unseen
                    ? `${nameOf(live)} · hidden`
                    : resizing
                      ? resizing.out?.fills
                        ? `Fills the width × ${px(resizing.el.offsetHeight)}`
                        : sizeWords({ width: resizing.el.offsetWidth, height: resizing.el.offsetHeight })
                      : whole(live)
                        ? 'Whole frame'
                        : keyed
                          ? `${nameOf(live)} · selected`
                          : `${movedFreely(live) ? 'Moved freely' : nameOf(live)} · ${sizeWords((live as HTMLElement).offsetWidth === undefined ? boxOf(live) : tilted(live as HTMLElement))}`)}
            </span>
          )}
        {selBox &&
          live &&
          !whole(live) &&
          !unseen &&
          !banding &&
          !typing &&
          !passive &&
          !working &&
          (!dragging || resizing || a?.kind === 'scale') &&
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
            {noDropWords(dropping.el, lastAt.x < 0 || lastAt.y < 0 || lastAt.x > board.w || lastAt.y > board.h)}
          </span>
        )}
        {blanks.map((el) => (
          <div
            key={el.getAttribute('data-kb-id')}
            className={insertStyles.blank}
            style={scaled(boxOf(el))}
            data-testid="frame-picture-blank"
          >
            <ShellIcon name="picture" size={22} />
            {boxOf(el).width * zoom >= 150 && 'Choose a picture'}
          </div>
        ))}
        {sending.map((j, i) => (
          <div
            key={i}
            className={insertStyles.sending}
            style={scaled(boxOf(j.el!))}
            role="status"
            data-testid="frame-uploading"
          >
            Uploading… {Math.round(j.part * 100)}%
            <span>
              <i style={{ width: `${j.part * 100}%` }} />
            </span>
          </div>
        ))}
        {aimed?.files && <div className={insertStyles.dropping} data-testid="frame-file-over" />}
        {aimed && (aimed.under || aimBox) && (
          <span
            className={`${insertStyles.badge} ${aimed.files ? insertStyles.under : ''}`}
            style={
              aimed.under
                ? {
                    // all of its words stay in the window
                    left: aimed.files
                      ? (board.w * zoom) / 2
                      : Math.min(0, room.w - 8 - at.left - Math.min(300, aimed.words.length * 7.5 + 20)),
                    top: Math.min(frameH + 12, room.h - 110 - at.top),
                  }
                : { left: aimBox!.x * zoom, top: (aimBox!.y + aimBox!.height) * zoom + 8 }
            }
            data-testid="frame-aim"
          >
            {aimed.words}
          </span>
        )}
        {pasted && selBox && live && isPictureBox(live) && (
          <span
            className={insertStyles.pasted}
            // low in the picture, where no bar comes
            style={{ left: selBox.left + 8, top: Math.min(selBox.top + selBox.height, room.h - 120 - at.top) - 44 }}
            role="status"
            data-testid="frame-pasted"
          >
            Pasted: {pasted}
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
      <input
        ref={input}
        type="file"
        accept={PICTURE_TYPES}
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          const el = chooseFor.current;
          if (file && here(el) && open()) replacePicture(file, el as HTMLElement);
        }}
        data-testid="frame-picture-input"
      />
      {props.inserting && !passive && (
        <InsertPanel
          components={props.components}
          at={{
            left: panelLeft ? 12 : Math.max(12, room.w - PANEL + 12),
            top: panelTop,
            // the tools below stay free; in a narrow plane the zoom stands above them
            maxHeight: Math.max(200, room.h - panelTop - (!panelLeft && room.w < 780 ? 142 : 78)),
          }}
          foot={newPlace ? placeWords(newPlace) : 'The frame is being opened…'}
          onPoint={aim}
          onPick={insertKind}
          onDrag={dragThing}
          onDrop={(kind, e) => {
            props.onInserting(false);
            dropThing(kind, e);
          }}
          onClose={(press) => {
            setAimed(null);
            props.onInserting(false, press);
          }}
        />
      )}
      {emptyPage && !blank && !ask && !working && !entering && !aimed && (
        <div
          className={insertStyles.empty}
          style={{
            left: Math.min(Math.max((frameL + frameR) / 2, 162), Math.max(162, room.w - 162)),
            top: Math.min(Math.max(at.top + frameH * 0.46, 130), room.h - 70 - 116),
          }}
          data-ui
          data-testid="frame-empty-card"
        >
          <h3>This frame is empty</h3>
          <p>Press Insert to add your first element, or start with a layout.</p>
          <div className={insertStyles.ways}>
            <button
              type="button"
              className={shell.btn}
              onClick={() => {
                setBlank(true);
                props.onPress();
              }}
              data-testid="frame-empty-blank"
            >
              <ShellIcon name="rectangle" /> Blank
            </button>
            <button
              type="button"
              className={shell.btn}
              onClick={() => {
                props.onPress();
                addLayout();
              }}
              data-testid="frame-empty-signin"
            >
              <ShellIcon name="field" /> Sign in
            </button>
          </div>
        </div>
      )}
      {picked && selBox && !typing && !ask && (
        <div
          className={insertStyles.picture}
          style={
            within
              ? {
                  left: at.left + selBox.left + selBox.width / 2,
                  top: at.top + selBox.top + selBox.height / 2,
                  transform: 'translate(-50%, -50%)',
                  flexDirection: 'row',
                  alignItems: 'center',
                  width: 'max-content',
                  padding: '4px 10px',
                }
              : beside === null
                ? {
                    left: Math.min(Math.max(8, at.left + selBox.left), Math.max(8, room.w - 308)),
                    // over the box; where the plane begins, under it and its badge
                    top:
                      pictureTop >= 60 ? pictureTop : Math.min(at.top + selBox.top + selBox.height + 40, room.h - 200),
                  }
                : { left: beside, top: Math.max(60, Math.min(at.top + selBox.top, room.h - 200)) }
          }
          data-ui
          data-testid="frame-picture-card"
        >
          <b>Add a picture</b>
          <button
            type="button"
            className={`${shell.btn} ${shell.primary}`}
            onClick={() => open() && choose(live as HTMLElement)}
            data-testid="frame-picture-choose"
          >
            <ShellIcon name="upload" /> Choose a file
          </button>
          <p>Or drop it on the frame, or paste with Ctrl + V.</p>
        </div>
      )}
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
