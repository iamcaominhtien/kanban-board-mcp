import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  fetchBoardSource,
  fetchDeleted,
  addBoard,
  addThread,
  bringBack,
  canvasDownloadUrl,
  type CanvasDesignSystem,
  canvasFailure,
  canvasKeys,
  canvasMarkdown,
  dismissAiNotice,
  duplicateBoard,
  importFiles,
  moveToDocs,
  replaceBoard,
  saveCanvas,
  useCanvasThreads,
  type CanvasBoard,
  type CanvasDelivery,
  type CanvasThread,
  type EarlierEntry,
  type PinAnchor,
  type NoteColor,
  type Restored,
  useDesignSystem,
  type DeletedEntry,
  restoreDeleted,
} from '../../api/canvases';
import { useToast } from '../Toast';
import { useDiagrams } from '../diagrams/DiagramsContext';
import { useSketch } from '../sketch/SketchContext';
import { BoardFrame } from './BoardFrame';
import { FitProbe } from './FitProbe';
import { anchorAt } from './pinAnchor';
import { useCanvasMentions } from './useCanvasMentions';
import { useCanvas, type CanvasResult, type OpenCanvasRequest } from './CanvasContext';
import { NOTE_BG } from './CanvasStatic';
import { HistoryPanel } from './HistoryPanel';
import { MoveToDocsDialog } from './MoveToDocsDialog';
import { SourceEditor } from './SourceEditor';
import { boardToGif, boardToPng, boardToSvg, fileStem, liveAnimation, saveBlob } from './boardCapture';
import { printBoards } from './exportBoard';
import { newId } from './ids';
import { importSketchFile } from './sketchImport';
import {
  arrowLine,
  boundsOf,
  fitView,
  intersects,
  isSnapshot,
  orderedBoards,
  rectFrom,
  resizeRect,
  snapMove,
  stepBoard,
  toPlane,
  zoomAt,
  type Guide,
  type Handle,
  type Rect,
  type View,
} from './planeMath';
import { useCanvasEditor } from './useCanvasEditor';
import type { Step } from './edit/history';
import type { OneStep, PartsView } from './edit/parts';
import { clipboard, hold } from './edit/clipboard';
import { written } from './edit/rules';
import { PropertiesTab, type Target } from './props/PropertiesTab';
import { layerName } from './edit/tree';
import { useShared } from './props/useShared';
import { useCopies, useLibrary } from './props/useLibrary';
import { FoughtDialog, SaveComponentDialog, UpdateCopiesDialog } from './props/ComponentDialogs';
import { ownPart, type Frames } from './props/library';
import { COMPONENT, isBehind, isMadeHere } from './edit/components';
import { statesOf } from './edit/states';
import { LABEL_SIZES, type FrameActions } from './props/PlanePanel';
import { LayersTree } from './shell/LayersTree';
import { AiChanges } from './safety/AiChanges';
import { AiNotice } from './safety/AiNotice';
import { noticeAt } from './safety/noticeAt';
import { AskDialog } from './safety/AskDialog';
import { EarlierVersions } from './safety/EarlierVersions';
import { entryTitle } from './safety/earlierWords';
import { CanvasMessage, type Message } from './safety/CanvasMessage';
import { RecentlyDeleted } from './safety/RecentlyDeleted';
import { askWords } from './safety/askWords';
import { openInNewWindow, openInWorkspaceTab } from '../workspace/workspaceWindow';
import { BoardAnnotator, type CommentDrawMode } from './BoardAnnotator';
import { LinkMarks } from './LinkMarks';
import { countLinks, lostLinks } from './links';
import { FrameGuard } from './edit/FrameGuard';
import { FrameEditor, type FrameEditorHandle } from './edit/FrameEditor';
import { FrameStore, readDraft } from './edit/frameStore';
import { unmarked, withBody } from './edit/source';
import { openHere, type OpenHere } from './edit/windows';
import type { CanvasFailure } from '../../api/canvases';
import { CanvasCommentComposer } from './CanvasCommentComposer';
import { DesignSystemPanel } from './DesignSystemPanel';
import { buildDesignSystemFrames } from './designSystemBoards';
import { useSize, useWidth } from './useWidth';
import { CommentsTab } from './shell/CommentsTab';
import { FieldDialog } from './shell/FieldDialog';
import { FramesList } from './shell/FramesList';
import { HintLayer } from './shell/HintLayer';
import { KeysDialog } from './shell/KeysDialog';
import { DeletedRow, FlyOut, Rail, type LeftList } from './shell/LeftPanel';
import { MAP, MiniMap } from './shell/MiniMap';
import { NameField } from './shell/NameField';
import { Opening } from './shell/Opening';
import { PagesList } from './shell/PagesList';
import { BesidePin } from './shell/BesidePin';
import { EmptyCard, FloatBar, Trouble, VersionPreview } from './shell/PlaneBits';
import { PopMenu, menuAt, menuAtPoint, type Entries, type MenuAt } from './shell/PopMenu';
import { ShellIcon } from './shell/ShellIcon';
import { DiscardDialog, ThreadView, editKey, type ThreadContext } from './shell/ThreadView';
import { ToolBar, ZoomBox, type Tool } from './shell/ToolBar';
import { TopBar } from './shell/TopBar';
import { copyText } from './shell/copyText';
import { frameEntries, moreEntries, planeEntries, type DownloadKind } from './shell/menus';
import { changedPages } from './docMerge';
import { composing, orderedPages, shortName, sizeOf } from './shell/names';
import { LINK_COPIED, SayContext, oneLine } from './shell/notify';
import { TRADE_WORDS, plainWords } from './shell/plainWords';
import { useRemembered } from './shell/prefs';
import { setLook, useLook } from './shell/useLook';
import { toFriendly } from '../../utils/mentionText';
import planeStyles from './shell/Plane.module.css';
import shell from './shell/Shell.module.css';
import styles from './Canvas.module.css';

const COLORS: NoteColor[] = ['yellow', 'green', 'blue', 'pink', 'purple', 'grey'];
const viewKey = (c: string, p: string) => `kanban-canvas-view:${c}:${p}`;
/** From these widths (px) the left panel stands open: the whole window, and what a Docs page leaves beside its tree. */
const WIDE_WINDOW = 1600;
const WIDE_PAGE = 1100;
const RIGHT_WIDTH = 288;
/** From this width of the canvas the Properties tab opens by itself with a selection; under it a button does. */
const PROPS_WIDTH = 900;
/** So long after a press on the plane: a double click must not find the panel under the pointer. */
const PROPS_AFTER = 300;
/** What a list over the plane covers of it, from its left edge. */
const FLY_COVERS = 248;
/** Under this width of free plane the map and the zoom sit above the tool bar. */
const NARROW_PLANE = 780;
/** How far down and across the plane the buttons at its top left (“All frames”) reach, in screen pixels. */
const CHIPS_BELOW = 60;
const CHIPS_WIDE = 160;
/** The least a frame can be. */
const LEAST = { w: 320, h: 120 };
/** A frame is never edited smaller than this: its words could not be read. */
const EDIT_ZOOM = 0.4;
const ENTER_MS = 250;
/** The widest and tallest a frame can be; the server keeps to it too. */
const MOST = 50_000;
const PHONE = { w: 390, h: 844 };
const HANDLES: Handle[] = ['nw', 'n', 'ne', 'w', 'e', 'sw', 's', 'se'];
const HELD = 'Someone is editing a frame. Try again when they finish.';

function readView(c: string, p: string): View | null {
  try {
    const raw = localStorage.getItem(viewKey(c, p));
    return raw ? (JSON.parse(raw) as View) : null;
  } catch {
    return null;
  }
}

interface Props {
  canvasId: string;
  request: OpenCanvasRequest;
  /** `overlay` is the full window over the page; `page` is a canvas that is a Docs page (no Done, saves as it goes). */
  variant?: 'overlay' | 'page';
  me: string;
  /** Hide the editor DOM (releasing GPU layers) while a full-screen viewer/present overlay sits on top. */
  hidden?: boolean;
  /** Render inline inside a parent container (e.g. a multi-tab Workspace window) without portaling. */
  inline?: boolean;
  /** Where the canvas belongs, for the top bar (the path of a Docs page); by default "in" its owner. */
  where?: ReactNode;
  /** What Docs offers for the page the canvas is on; shown in the ⋯ menu. */
  pageEntries?: Entries;
  onClose: (result: CanvasResult | null) => void;
}

// A board's picture does not change while it is dragged or the plane is zoomed, so it is not redrawn
const MemoFrame = memo(
  BoardFrame,
  (a, b) =>
    a.canvasId === b.canvasId &&
    a.live === b.live &&
    a.interactive === b.interactive &&
    a.scale === b.scale &&
    a.reloadKey === b.reloadKey &&
    a.board.id === b.board.id &&
    a.board.w === b.board.w &&
    a.board.h === b.board.h &&
    a.board.kind === b.board.kind &&
    a.board.ref === b.board.ref &&
    a.board.content?.rev === b.board.content?.rev,
);

interface Drag {
  kind: 'pan' | 'move' | 'resize' | 'marquee' | 'draw';
  start: { x: number; y: number }; // plane
  startScreen: { x: number; y: number };
  startView: View;
  items?: { id: string; list: 'boards' | 'notes' | 'labels'; x: number; y: number; w: number; h: number }[];
  handle?: Handle;
  id?: string;
  moved: boolean;
  additive?: boolean;
}

/**
 * The canvas editor: a top bar, the left panel (pages, frames, recently deleted), the plane with frames, notes, arrows
 * and labels, the tool bar, and one right panel (comments, shared styles, history).
 * Everything is reachable from the keyboard (press ? for the list).
 * @param props.canvasId - The canvas.
 * @param props.request - Where it was opened from, and what to select.
 * @param props.variant - Full window, or inside a Docs page.
 * @param props.me - Who is editing.
 * @param props.onClose - Called with the canvas when Done, or null when closed without one.
 */
export function CanvasEditor({
  canvasId,
  request,
  variant = 'overlay',
  me,
  hidden = false,
  inline = false,
  where,
  pageEntries,
  onClose,
}: Props) {
  const ed = useCanvasEditor(canvasId);
  const { doc, canvas } = ed;
  const api = useCanvas();
  const look = useLook();
  const qc = useQueryClient();
  const toast = useToast();
  const sketchApi = useSketch();
  const diagrams = useDiagrams();
  const isPage = variant === 'page';
  const canEdit = !!canvas?.canEdit;
  const canComment = !!canvas && canvas.role !== 'viewer';
  const { ref: planeRef, size: win } = useSize<HTMLDivElement>();
  const { ref: bodyRef, width: bodyW } = useWidth<HTMLDivElement>(0);

  const [pageId, setPageId] = useState<string | null>(null);
  const lastPage = useRef<string | null>(null);
  const [view, setView] = useState<View>({ zoom: 1, x: 0, y: 0 });
  const [tool, setTool] = useState<Tool>('select');
  const [commentMode, setCommentMode] = useState<CommentDrawMode>('pin');
  const [sel, setSel] = useState<string[]>(request.boardId ? [request.boardId] : []);
  // the right panel: one tab at a time, History over them; `parked` is the tab of a panel hidden with its chevron, or
  // of one brought back with "Show panel", which is there again when the canvas is opened next
  const [parked, setParked] = useRemembered<'none' | 'comments' | 'design' | 'props' | 'kept-comments' | 'kept-design'>(
    'right-hidden',
    'none',
  );
  const [openedTab, setTab] = useState<'comments' | 'design' | null>(() =>
    parked === 'kept-comments' ? 'comments' : parked === 'kept-design' ? 'design' : null,
  );
  // Properties is there while something is selected and no other tab is open; in a narrow canvas once it is asked for
  const [propsAsked, setPropsAsked] = useState(false);
  const [propsReady, setPropsReady] = useState(false);
  const [askColour, setAskColour] = useState(0);
  const [stylesKey, setStylesKey] = useState(0);
  // the open frame as the panels beside it see it, and the layer whose name is being typed
  const [parts, setParts] = useState<PartsView | null>(null);
  const partsRef = useRef(parts);
  partsRef.current = parts;
  const [layerNaming, setLayerNaming] = useState<Element | null>(null);
  const layerNext = useRef<{ board: string; id: number | null } | null>(null);
  const [history, setHistory] = useState(false);
  const [version, setVersion] = useState<number | null>(null);
  // the left panel: as wide as the window allows, kept open, or hidden
  const [left, setLeft] = useRemembered<'auto' | 'open' | 'hidden'>('left', 'auto');
  const [fly, setFly] = useState<LeftList | null>(null);
  const [findAsked, setFindAsked] = useState(0);
  const [map, setMap] = useRemembered<'on' | 'off'>('map', 'on');
  const showMap = map === 'on';
  const [deletedCount, setDeletedCount] = useState(0);
  const [deletedEntries, setDeletedEntries] = useState<DeletedEntry[]>([]);
  const [menu, setMenu] = useState<{ at: MenuAt; entries: Entries; label: string; testId: string } | null>(null);
  const [focus, setFocus] = useState(false);
  const [space, setSpace] = useState(false);
  const [panning, setPanning] = useState(false);
  const [guides, setGuides] = useState<Guide[]>([]);
  const [marquee, setMarquee] = useState<Rect | null>(null);
  const [rubber, setRubber] = useState<{ from: string; to: { x: number; y: number } } | null>(null);
  const [editNote, setEditNote] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState<string | null>(null);
  /** The words as they were when their box was opened, and at which revision. */
  const opened = useRef({ text: '', rev: 0 });
  // the frame whose name is being typed on the plane or in the list, and the page
  const [renaming, setRenaming] = useState<{ id: string; at: 'plane' | 'list' } | null>(null);
  const [pageNaming, setPageNaming] = useState<string | null>(null);
  const [asking, setAsking] = useState<{ what: 'size' | 'arrow'; id: string } | null>(null);
  // the board whose page takes clicks and keys (to try a prototype); the others stay pictures the plane can move
  const [tryId, setTryId] = useState<string | null>(null);
  const [source, setSource] = useState<string | null>(null);
  // the frame whose page is being edited where it stands; it is also the one selected on the plane
  const [inside, setInside] = useState<string | null>(null);
  const insideRef = useRef(inside);
  insideRef.current = inside;
  const [entering, setEntering] = useState(false);
  const frameEditor = useRef<FrameEditorHandle>(null);
  // the insert list of the open frame; the card that asks for a frame first; a blank frame that waits for its first part
  const [inserting, setInserting] = useState(false);
  const [askFrame, setAskFrame] = useState(false);
  const [blankFrame, setBlankFrame] = useState(false);
  // a frame just made, entered as soon as it is on the plane
  const [enterNext, setEnterNext] = useState<string | null>(null);
  const [resizing, setResizing] = useState<string | null>(null);
  const [pinDraft, setPinDraft] = useState<{
    boardId: string | null;
    x: number;
    y: number;
    page: string | null;
    anchor?: PinAnchor | null;
  } | null>(null);
  const [pinText, setPinText] = useState('');
  const mentions = useCanvasMentions(canvas && canvas.role !== 'viewer' ? canvasId : null, me);
  const [pinNotes, setPinNotes] = useState<Record<string, CanvasDelivery[]>>({});
  // the open thread: read in the panel, or on a card beside its pin
  const [thread, setThread] = useState<{ id: string; place: 'panel' | 'card' } | null>(null);
  const [onlyFrame, setOnlyFrame] = useState(0);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  // words that are not sent yet are never thrown away without asking: what to do once the person says yes
  const [discard, setDiscard] = useState<{ yes: () => void; no: () => void } | null>(null);
  const pinBusy = useRef(false);
  const [seenViewOnly, setSeenViewOnly] = useState(false);
  const [keys, setKeys] = useState(false);
  const [pointed, setPointed] = useState<string | null>(null);
  const [dropping, setDropping] = useState(false);
  const [moveDocs, setMoveDocs] = useState(false);
  const [moveBusy, setMoveBusy] = useState(false);
  const [moveError, setMoveError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [message, setMessage] = useState<Message | null>(null);
  const [askDelete, setAskDelete] = useState<string | null>(null);
  // "Earlier versions of this frame" and "See what AI changed", each open for one frame
  const [earlierFor, setEarlierFor] = useState<string | null>(null);
  const [comparing, setComparing] = useState<string | null>(null);
  const messages = useRef(0);
  const shownMessage = useRef<number | null>(null);
  const hideMessage = useCallback(() => {
    shownMessage.current = null;
    setMessage(null);
  }, []);
  /** Show a message. The function it gives takes it away again, and says whether it was still there. */
  const say = useCallback(
    (text: string, action?: Message['action'], stay = false) => {
      const key = (messages.current += 1);
      shownMessage.current = key;
      setMessage({ key, text, action, stay });
      return () => {
        const there = shownMessage.current === key;
        if (there) hideMessage();
        return there;
      };
    },
    [hideMessage],
  );
  const [busy, setBusy] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const noteColor = useRef<NoteColor>('yellow');
  const drag = useRef<Drag | null>(null);
  const chips = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const replaceInput = useRef<HTMLInputElement>(null);
  const replaceFor = useRef<string | null>(null);
  const viewRef = useRef(view);
  viewRef.current = view;
  const pageRef = useRef<string | null>(null);
  pageRef.current = pageId;
  const started = useRef(false);

  // ---- the pages of frames changed by hand ----
  const [, showStore] = useState(0);
  const editor = useRef(ed);
  editor.current = ed;
  const [store] = useState(
    () =>
      new FrameStore(canvasId, {
        changed: () => showStore((n) => n + 1),
        saved: (board) => {
          editor.current.ownSave(board);
          void editor.current.reload().catch(() => undefined);
        },
        failed: () => undefined, // the card over the plane reads it from the store
        nameOf: (id) => editor.current.current()?.boards.find((b) => b.id === id)?.name,
      }),
  );
  useEffect(() => () => void store.close(), [store]);
  useEffect(() => {
    const away = () => store.letGo();
    window.addEventListener('pagehide', away);
    return () => window.removeEventListener('pagehide', away);
  }, [store]);
  const shared = useShared(canvasId, canEdit, {
    boards: () => ed.current()?.boards ?? [],
    textOf: (b) => {
      const f = store.get(b.id);
      return f && store.text(b.id, f.entry, b.content?.rev ?? 0);
    },
    frames: () => planeRef.current?.querySelectorAll('iframe') ?? [],
    editing: parts?.doc ?? null,
  });
  const contentRev = (id: string) => ed.current()?.boards.find((b) => b.id === id)?.content?.rev ?? 0;
  const frames: Frames = {
    canvasId,
    boards: () => ed.current()?.boards ?? [],
    store: () => store,
    inside: () => insideRef.current,
    busy: (id) => insideRef.current === id && !!frameEditor.current?.busy(),
    redraw: (id) => {
      if (insideRef.current === id) frameEditor.current?.travelled(undefined, 'redo');
    },
    settle: (id) => {
      if (insideRef.current === id) frameEditor.current?.finish();
    },
  };
  /** Show in every frame what another version of the shared styles changes. */
  const showStyles = (was: CanvasDesignSystem, now: CanvasDesignSystem) => {
    const before = new Map(was.tokens.map((t) => [t.name, t.value]));
    const changed = now.tokens.filter((t) => before.get(t.name) !== t.value);
    if (changed.length) shared.show(Object.fromEntries(changed.map((t) => [t.name, t.value])));
    // what a frame is served with; a copy made here is in the page itself
    const served = (d: CanvasDesignSystem) =>
      JSON.stringify([
        d.source_canvas_id,
        d.shared_css,
        d.components.map((c) => (isMadeHere(c) ? statesOf(c.css) : c)).filter(Boolean),
      ]);
    const gone = was.tokens.some((t) => !now.tokens.some((n) => n.name === t.name));
    if (gone || served(was) !== served(now)) setReloadKey((k) => k + 1);
  };
  const library = useLibrary(canvasId, {
    frames,
    record: ed.recordLibrary,
    say,
    undo: (step) => void ed.undo(step),
    shown: showStyles,
  });
  ed.pages.current = {
    library: library.travel,
    text: (id, path) => store.text(id, path, contentRev(id)),
    load: (id) => store.load(id, contentRev(id)),
    busy: (id) => insideRef.current === id && !!frameEditor.current?.busy(),
    apply: ({ boardId, text, tag }, dir) => {
      store.set(boardId, text);
      if (insideRef.current === boardId && frameEditor.current) return frameEditor.current.travelled(tag, dir);
      // nobody is in the frame: what it shows is what the server has
      void store.leave(boardId);
      say(`${dir === 'undo' ? 'Undone' : 'Done again'} in “${boardById(boardId)?.name ?? 'a frame'}”.`);
    },
    shared: async (name, value, from) => {
      const done = await shared.change(name, (was) => (from === null || was === from || was === value ? value : null));
      if (done.kind === 'saved') setStylesKey((n) => n + 1);
      if (done.kind === 'failed')
        say('Could not save the shared style. Try again when the connection is back.', undefined, true);
      return done;
    },
    lost: () => say('That change was in a frame that is not here any more, so it was left out.'),
  };
  /** Wait for the pictures that are still on their way into the open frame. `false` when one was refused. */
  const arrived = async (): Promise<boolean> => {
    const coming = frameEditor.current?.uploads();
    if (!coming) return true;
    const close = say(
      'The picture is still being added…',
      { label: 'Leave it out', run: () => frameEditor.current?.leaveOut() },
      true,
    );
    const all = await coming;
    close();
    return all;
  };
  /** Save everything: what was typed in a frame, then the plane. */
  const saveAll = async () => {
    frameEditor.current?.finish();
    await arrived();
    const pages = await store.flush();
    return (await editor.current.saveNow()) && pages;
  };

  const ready = ed.status === 'ready';
  const threadsQ = useCanvasThreads(canvasId, ready);
  const threads: CanvasThread[] = useMemo(() => threadsQ.data ?? [], [threadsQ.data]);

  // first load: pick the page tab, restore its view, select the asked board
  useEffect(() => {
    if (!doc || started.current) return;
    started.current = true;
    const target = request.boardId ? doc.boards.find((b) => b.id === request.boardId) : undefined;
    const requestedPage = request.pageId && doc.pages.some((p) => p.id === request.pageId) ? request.pageId : undefined;
    const first = target?.page ?? requestedPage ?? orderedPages(doc.pages)[0]?.id ?? null;
    setPageId(first);
  }, [doc, request.boardId, request.pageId]);
  // keep the active page tab in the URL when open as an overlay so reloads stay on the same tab
  useEffect(() => {
    if (isPage || !pageId) return;
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.get('canvas') === canvasId && url.searchParams.get('canvasPage') !== pageId) {
        url.searchParams.set('canvasPage', pageId);
        window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
      }
    } catch {
      // ignore
    }
  }, [isPage, canvasId, pageId]);
  useEffect(() => {
    if (doc && pageId && !doc.pages.some((p) => p.id === pageId)) setPageId(orderedPages(doc.pages)[0]?.id ?? null);
  }, [doc, pageId]);

  const pageBoards = useMemo(() => (doc && pageId ? doc.boards.filter((b) => b.page === pageId) : []), [doc, pageId]);
  const pageNotes = useMemo(() => (doc && pageId ? doc.notes.filter((n) => n.page === pageId) : []), [doc, pageId]);
  const pageLabels = useMemo(() => (doc && pageId ? doc.labels.filter((n) => n.page === pageId) : []), [doc, pageId]);
  const pageArrows = useMemo(() => (doc && pageId ? doc.arrows.filter((n) => n.page === pageId) : []), [doc, pageId]);
  const ordered = useMemo(() => (doc && pageId ? orderedBoards(doc, pageId) : []), [doc, pageId]);
  const boardById = useCallback((id: string) => doc?.boards.find((b) => b.id === id), [doc]);
  // a pin put on an element of a page follows that element, whatever the width the page is drawn at
  const [frameTick, setFrameTick] = useState(0);
  const bumpFrames = useCallback(() => setFrameTick((t) => t + 1), []);
  const frameOf = useCallback(
    (id: string) => {
      const item = planeRef.current?.querySelector(`[data-item="${id}"]`);
      return item?.querySelector<HTMLIFrameElement>('iframe[data-copy]') ?? item?.querySelector('iframe') ?? null;
    },
    [planeRef],
  );
  const anchorFor = (b: CanvasBoard, fx: number, fy: number): PinAnchor | null => {
    try {
      const d = frameOf(b.id)?.contentDocument;
      return d ? anchorAt(d, fx * b.w, fy * b.h, b.w) : null;
    } catch {
      return null;
    }
  };
  void frameTick;

  const rectOf = useCallback(
    (id: string): Rect | null => {
      const x = doc?.boards.find((b) => b.id === id) ?? doc?.notes.find((n) => n.id === id);
      return x ? { x: x.x, y: x.y, w: x.w, h: x.h } : null;
    },
    [doc],
  );

  // ---- the panels and the part of the plane they leave free ----
  const standing = left === 'open' || (left === 'auto' && bodyW >= (isPage ? WIDE_PAGE : WIDE_WINDOW));
  // what the Properties tab is about: the open frame, or the one thing selected on the plane
  const target: Target | null = useMemo(() => {
    if (!doc || !canEdit || version !== null || sel.length !== 1) return null;
    const [id] = sel;
    const board = doc.boards.find((x) => x.id === id && x.page === pageId);
    if (board) return { kind: 'board', item: board };
    const note = pageNotes.find((x) => x.id === id);
    if (note) return { kind: 'note', item: note };
    const label = pageLabels.find((x) => x.id === id);
    if (label) return { kind: 'label', item: label };
    const arrow = pageArrows.find((x) => x.id === id);
    return arrow ? { kind: 'arrow', item: arrow } : null;
  }, [doc, canEdit, version, sel, pageId, pageNotes, pageLabels, pageArrows]);
  const targeted = !!target;
  useEffect(() => {
    if (!targeted || inside) return setPropsReady(targeted);
    let t = 0;
    const look = () => {
      // not in the middle of a drag
      if (drag.current?.moved) t = window.setTimeout(look, 100);
      else setPropsReady(true);
    };
    t = window.setTimeout(look, PROPS_AFTER);
    return () => window.clearTimeout(t);
  }, [targeted, inside]);
  // the panel was hidden while another tab was open: it stays hidden until something else is selected
  const [hidWith, setHidWith] = useState<string | null>(null);
  const hid = !!sel.length && hidWith === sel.join(' ');
  const propsWait = parked === 'props' || hid || (bodyW < PROPS_WIDTH && !propsAsked);
  const props = targeted && (propsReady || !!inside || propsAsked) && !propsWait;
  // shared styles are for who may edit
  const tab = openedTab === 'design' && !canEdit ? 'comments' : (openedTab ?? (props ? 'props' : null));
  const rightOpen = !focus && (history || !!tab);
  const leftWidth = focus || left === 'hidden' ? 0 : standing ? 232 : 56;
  const flyOpen = !focus && !standing && left !== 'hidden' && !!fly;
  const freeW = win.w - (rightOpen ? RIGHT_WIDTH : 0);
  /** The free width once one thing is selected, which opens the Properties tab. */
  const freeWithOne = focus || (!rightOpen && (propsWait || !canEdit)) ? freeW : win.w - RIGHT_WIDTH;
  const narrow = freeW < NARROW_PLANE;
  const openTab = useCallback(
    (next: 'comments' | 'design') => {
      setHistory(false);
      setVersion(null);
      setTab(next);
      setHidWith(null);
      setParked('none');
    },
    [setParked],
  );
  /** Show the Properties tab of what is selected. */
  const openProps = useCallback(() => {
    setHistory(false);
    setVersion(null);
    setTab(null);
    setPropsAsked(true);
    setHidWith(null);
    setParked('none');
  }, [setParked]);
  const hiddenTab =
    targeted && propsWait && !hid
      ? 'props'
      : parked === 'design' && canEdit
        ? 'design'
        : parked === 'comments' || parked === 'design'
          ? 'comments'
          : null;
  const closeRight = () => {
    if (history) {
      setHistory(false);
      setVersion(null);
    } else {
      setTab(null);
      setParked('none');
    }
  };
  const closeFly = useCallback(() => {
    const was = document.activeElement;
    const inside = !was || was === document.body || !!was.closest('[data-fly]');
    setFly((f) => {
      if (f && inside)
        requestAnimationFrame(() =>
          (rootRef.current?.querySelector<HTMLElement>(`[data-list="${f}"]`) ?? planeRef.current)?.focus({
            preventScroll: true,
          }),
        );
      return null;
    });
  }, [planeRef]);
  const openPages = () => {
    if (left === 'hidden') setLeft('auto');
    setFly('pages');
  };
  // when a panel takes or gives back width, what is on the plane stays where it is on the screen
  const wasLeft = useRef(leftWidth);
  useLayoutEffect(() => {
    const moved = leftWidth - wasLeft.current;
    wasLeft.current = leftWidth;
    if (moved && lastPage.current) setView((v) => ({ ...v, x: v.x + moved / v.zoom }));
  }, [leftWidth]);

  // ---- the view of a page tab is remembered for each person ----
  const viewFor = useCallback(
    (ids?: string[]): View => {
      const rects = ids?.length
        ? ids.map((id) => rectOf(id)).filter((r): r is Rect => !!r)
        : [
            ...pageBoards.map((b) => ({ x: b.x, y: b.y - 22, w: b.w, h: b.h + 22 })),
            ...pageNotes.map((n) => ({ x: n.x, y: n.y, w: n.w, h: n.h })),
            ...pageLabels.map((l) => ({
              x: l.x,
              y: l.y,
              w: Math.max(80, l.text.length * l.size * 0.6),
              h: l.size * 1.4,
            })),
          ];
      const box = boundsOf(rects);
      if (!box) return { zoom: 1, x: 0, y: 0 };
      // only the part that no list, panel or bar covers
      const l = flyOpen ? FLY_COVERS : 0;
      const below = narrow ? (showMap ? 200 : 140) : showMap ? 128 : 84;
      // over a chosen frame its bar stands above its name
      const above = ids?.length ? 68 : 30;
      const room = { w: (ids?.length === 1 ? freeWithOne : freeW) - l, h: Math.max(200, win.h - above - below) };
      const v = fitView(box, room, 24, ids?.length ? 2 : 1);
      return { ...v, x: v.x - l / v.zoom, y: v.y - above / v.zoom };
    },
    [pageBoards, pageNotes, pageLabels, rectOf, win, flyOpen, freeW, freeWithOne, narrow, showMap],
  );
  const fit = useCallback((ids?: string[]) => setView(viewFor(ids)), [viewFor]);
  // for what was only just added: it is on the plane by the time the picture is drawn
  const fitRef = useRef(fit);
  fitRef.current = fit;
  const fitSoon = useCallback(
    (ids?: string[]) => requestAnimationFrame(() => requestAnimationFrame(() => fitRef.current(ids))),
    [],
  );
  const measured = win.w >= 200 && win.h >= 100;
  useEffect(() => {
    if (!pageId || !doc || !measured) return;
    if (lastPage.current && lastPage.current !== pageId) {
      try {
        localStorage.setItem(viewKey(canvasId, lastPage.current), JSON.stringify(viewRef.current));
      } catch {
        /* ignore */
      }
    }
    if (lastPage.current !== pageId) {
      lastPage.current = pageId;
      const saved = readView(canvasId, pageId);
      if (saved) setView(saved);
      else if (request.boardId && boardById(request.boardId)?.page === pageId) fit([request.boardId]);
      else fit();
    }
  }, [pageId, doc, measured, canvasId, fit, request.boardId, boardById]);
  useEffect(() => {
    const t = window.setTimeout(() => {
      if (!pageRef.current) return;
      try {
        localStorage.setItem(viewKey(canvasId, pageRef.current), JSON.stringify(viewRef.current));
      } catch {
        /* ignore */
      }
    }, 400);
    return () => window.clearTimeout(t);
  }, [view, canvasId]);
  const lockOf = useCallback((id: string) => ed.locks.find((l) => l.boardId === id), [ed.locks]);
  const commentsByBoard = useMemo(() => {
    const out: Record<string, number> = {};
    for (const t of threads) if (t.status === 'open' && t.boardId) out[t.boardId] = (out[t.boardId] ?? 0) + 1;
    return out;
  }, [threads]);
  const openOnPage = threads.filter((t) => t.status === 'open').length;

  // how many things can be brought back: read again a moment after something was deleted or came back
  const things = doc ? doc.pages.length * 10_000 + doc.boards.length : -1;
  const saving = ed.save === 'saving';
  useEffect(() => {
    if (things < 0 || !canEdit || saving) return;
    const t = window.setTimeout(
      () =>
        void fetchDeleted(canvasId)
          .then((list) => {
            setDeletedCount(list.length);
            setDeletedEntries(list);
          })
          .catch(() => undefined),
      1200,
    );
    return () => window.clearTimeout(t);
  }, [things, saving, canEdit, canvasId]);

  // ---- helpers for changes ----
  const patchBoard = (id: string, fn: (b: CanvasBoard) => void, opts?: { history?: boolean }) =>
    ed.mutate((d) => {
      const b = d.boards.find((x) => x.id === id);
      if (b) fn(b);
    }, opts);
  const reload = useCallback(async () => {
    await ed.reload();
    void qc.invalidateQueries({ queryKey: canvasKeys.one(canvasId) });
    void qc.invalidateQueries({ queryKey: canvasKeys.versions(canvasId) });
    setReloadKey((k) => k + 1);
  }, [ed, qc, canvasId]);
  const fail = useCallback((title: string, e: unknown) => say(oneLine(title, plainWords(e))), [say]);

  /**
   * Send what is unsaved before frames are put on a page: the server puts a frame for a page it has not heard of on
   * the first one. Resolves false, and says so, when the page could not be saved.
   */
  const pageReady = async (id: string | null | undefined) => {
    await ed.saveNow();
    if (!id || ed.pageSaved(id)) return true;
    say('This page is not saved yet, so nothing was added. Try again once it is saved.');
    return false;
  };

  const doAddBoard = async (
    kind: CanvasBoard['kind'],
    opts: { ref?: string; name?: string; files?: File[]; at?: Rect; still?: boolean } = {},
  ) => {
    setBusy(true);
    try {
      if (!(await pageReady(pageId))) return null;
      const out = await addBoard(
        canvasId,
        {
          kind,
          page: pageId ?? undefined,
          ref: opts.ref,
          name: opts.name,
          ...(opts.at ? { size: 'phone', x: Math.round(opts.at.x), y: Math.round(opts.at.y) } : {}),
        },
        opts.files?.map((f) => ({ file: f, path: f.name })),
      );
      await reload();
      const at = opts.at;
      if (at && (at.w !== PHONE.w || at.h !== PHONE.h))
        patchBoard(
          out.board.id,
          (b) => {
            b.w = Math.round(at.w);
            b.h = Math.round(at.h);
          },
          { history: false },
        );
      setSel([out.board.id]);
      if (!at && !opts.still) fitSoon([out.board.id]);
      return out.board;
    } catch (e) {
      fail('Could not add the frame', e);
      return null;
    } finally {
      setBusy(false);
    }
  };
  const ownerKindForSketch = canvas?.ownerKind === 'page' ? 'doc' : (canvas?.ownerKind ?? 'doc');
  const addSketch = async () => {
    // asked before the drawing is made: one that cannot be put on the page would be left over
    if (!canvas || !(await pageReady(pageId))) return;
    const r = await sketchApi.openSketch({
      ownerKind: ownerKindForSketch as 'doc' | 'ticket' | 'idea' | 'comment',
      ownerId: canvas.ownerId,
      projectId: canvas.projectId ?? undefined,
      title: 'Sketch',
      ownerLabel: canvas.title,
    });
    if (r) await doAddBoard('sketch', { ref: r.id, name: r.title });
  };
  const addDiagram = async () => {
    if (!canvas?.projectId || !diagrams || !(await pageReady(pageId))) return;
    diagrams.openEditor({
      projectId: canvas.projectId,
      label: 'Diagram',
      saveTo: canvas.title,
      itemKind: ownerKindForSketch === 'ticket' ? 'ticket' : ownerKindForSketch === 'comment' ? 'comment' : 'doc',
      itemId: canvas.ownerId,
      onSaved: (d) => void doAddBoard('diagram', { ref: d.id, name: d.label }),
    });
  };

  const importDropped = async (files: File[]) => {
    if (!canEdit || !files.length) return;
    const html: File[] = [];
    for (const f of files) {
      const n = f.name.toLowerCase();
      if (n.endsWith('.drawio') && diagrams && canvas?.projectId) {
        await diagrams.importFile(
          {
            projectId: canvas.projectId,
            saveTo: canvas.title,
            itemKind: 'doc',
            itemId: canvas.ownerId,
            onSaved: (d) => void doAddBoard('diagram', { ref: d.id, name: d.label }),
          },
          f,
        );
      } else if (n.endsWith('.sketch') || n.endsWith('.sketch.json')) {
        try {
          const s = await importSketchFile(f, {
            ownerKind: ownerKindForSketch as 'doc',
            ownerId: canvas?.ownerId ?? '',
            projectId: canvas?.projectId ?? undefined,
          });
          await doAddBoard('sketch', { ref: s.id, name: s.title });
        } catch (e) {
          fail('Could not add the sketch', e);
        }
      } else html.push(f);
    }
    if (!html.length) return;
    setBusy(true);
    try {
      if (!(await pageReady(pageId))) return;
      const out = await importFiles(canvasId, html, pageId ?? undefined);
      await reload();
      if (out.boards.length) {
        setSel(out.boards.map((b) => b.id));
        fitSoon(out.boards.map((b) => b.id));
      }
      if (out.failed.length)
        say(
          oneLine(
            `“${out.failed[0].name}” could not become a frame`,
            TRADE_WORDS.test(out.failed[0].message) ? 'Use a page, a picture or a ZIP file.' : out.failed[0].message,
          ),
        );
    } catch (e) {
      fail('Could not add the files', e);
    } finally {
      setBusy(false);
    }
  };

  // ---- pointer ----
  const local = (e: { clientX: number; clientY: number }) => {
    const r = planeRef.current?.getBoundingClientRect();
    return { x: e.clientX - (r?.left ?? 0), y: e.clientY - (r?.top ?? 0) };
  };
  const hitOf = (target: HTMLElement) => {
    const el = target.closest('[data-item]') as HTMLElement | null;
    return el ? { id: el.dataset.item as string, kind: el.dataset.kind as string } : null;
  };

  const onPointerDown = (e: React.PointerEvent) => {
    const t = e.target as HTMLElement;
    if (t.closest('[data-ui]') || spent.current === e.nativeEvent) return;
    if (pinDraft && pinText.trim()) {
      // once the press is over: the browser gives the focus to the plane first and would take it from the question
      window.setTimeout(() => orAsk(() => undefined), 0);
      return;
    }
    if (pinDraft && tool !== 'comment') setPinDraft(null);
    if (tryId) setTryId(null); // a click on the plane (not in the page) ends it
    if (editNote || editLabel) return;
    planeRef.current?.focus({ preventScroll: true });
    setThread((t) => (t?.place === 'card' ? null : t));
    const s = local(e);
    const p = toPlane(view, s);
    const base = { start: p, startScreen: s, startView: view, moved: false };
    if (e.button === 1 || tool === 'hand' || space) {
      takeOver();
      drag.current = { kind: 'pan', ...base };
      setPanning(true);
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      return;
    }
    if (e.button !== 0) return;
    setAskFrame(false);
    if (inside && tool === 'select') {
      // beside the frame: first nothing is selected in it, then it is left
      if (frameEditor.current?.selected()) frameEditor.current.clear();
      else void leaveFrame();
      return;
    }
    const hit = hitOf(t);
    const handleEl = t.closest('[data-handle]') as HTMLElement | null;
    if (handleEl && canEdit) {
      const id = handleEl.dataset.board as string;
      const b = boardById(id);
      if (b) {
        drag.current = {
          kind: 'resize',
          ...base,
          id,
          handle: handleEl.dataset.handle as Handle,
          items: [{ id, list: 'boards', x: b.x, y: b.y, w: b.w, h: b.h }],
        };
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      }
      return;
    }
    if (tool === 'board' && canEdit) {
      drag.current = { kind: 'draw', ...base };
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      return;
    }
    if (tool === 'note' && canEdit) {
      const id = newId('n');
      ed.mutate((d) => {
        d.notes.push({
          id,
          page: pageId as string,
          x: Math.round(p.x - 80),
          y: Math.round(p.y - 50),
          w: 160,
          h: 100,
          text: '',
          color: noteColor.current,
          by: '',
          rev: undefined as unknown as number,
        });
      });
      // the field opens after the click has finished: the browser focuses the plane on mouse down and would close it
      window.setTimeout(() => setEditNote(id), 0);
      setSel([id]);
      setTool('select');
      return;
    }
    if (tool === 'label' && canEdit) {
      const id = newId('t');
      ed.mutate((d) => {
        d.labels.push({
          id,
          page: pageId as string,
          x: Math.round(p.x),
          y: Math.round(p.y),
          text: 'Label',
          size: 24,
          rev: undefined as unknown as number,
        });
      });
      window.setTimeout(() => setEditLabel(id), 0);
      setSel([id]);
      setTool('select');
      return;
    }
    if (tool === 'arrow' && canEdit) {
      if (hit && (hit.kind === 'board' || hit.kind === 'note')) {
        if (!rubber) setRubber({ from: hit.id, to: p });
        else if (rubber.from !== hit.id) {
          const from = rubber.from;
          ed.mutate((d) => {
            d.arrows.push({
              id: newId('a'),
              page: pageId as string,
              from,
              to: hit.id,
              label: '',
              rev: undefined as unknown as number,
            });
          });
          setRubber(null);
          setTool('select');
        }
      } else setRubber(null);
      return;
    }
    if (tool === 'comment') {
      if (!canComment) return;
      const b = hit?.kind === 'board' ? boardById(hit.id) : undefined;
      setPinText('');
      setPinDraft(
        b
          ? {
              boardId: b.id,
              x: Math.min(1, Math.max(0, (p.x - b.x) / b.w)),
              y: Math.min(1, Math.max(0, (p.y - b.y) / b.h)),
              page: pageId,
              anchor: anchorFor(
                b,
                Math.min(1, Math.max(0, (p.x - b.x) / b.w)),
                Math.min(1, Math.max(0, (p.y - b.y) / b.h)),
              ),
            }
          : { boardId: null, x: p.x, y: p.y, page: pageId },
      );
      return;
    }
    // select
    if (hit && canEdit) {
      const additive = e.shiftKey;
      let next = sel;
      if (additive) next = sel.includes(hit.id) ? sel.filter((i) => i !== hit.id) : [...sel, hit.id];
      else if (!sel.includes(hit.id)) next = [hit.id];
      setSel(next);
      if (next.includes(hit.id) && hit.kind !== 'arrow') {
        const items = next
          .map((id) => {
            const b = boardById(id);
            if (b) return { id, list: 'boards' as const, x: b.x, y: b.y, w: b.w, h: b.h };
            const n = doc?.notes.find((x) => x.id === id);
            if (n) return { id, list: 'notes' as const, x: n.x, y: n.y, w: n.w, h: n.h };
            const l = doc?.labels.find((x) => x.id === id);
            if (l)
              return {
                id,
                list: 'labels' as const,
                x: l.x,
                y: l.y,
                w: Math.max(80, l.text.length * l.size * 0.6),
                h: l.size * 1.4,
              };
            return null;
          })
          .filter((x): x is NonNullable<typeof x> => !!x);
        drag.current = { kind: 'move', ...base, items };
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      }
      return;
    }
    if (hit) {
      setSel([hit.id]);
      return;
    }
    // empty plane: a box selects, a drag with no key pans nothing
    if (!e.shiftKey) setSel([]);
    drag.current = { kind: 'marquee', ...base, additive: e.shiftKey };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const s = local(e);
    const d = drag.current;
    const z = view.zoom;
    if (!d) {
      if (rubber) setRubber({ ...rubber, to: toPlane(view, s) });
      return;
    }
    const p = toPlane(view, s);
    if (d.kind === 'pan') {
      setView({
        zoom: d.startView.zoom,
        x: d.startView.x - (s.x - d.startScreen.x) / d.startView.zoom,
        y: d.startView.y - (s.y - d.startScreen.y) / d.startView.zoom,
      });
      d.moved = true;
      return;
    }
    if (!d.moved && Math.hypot(s.x - d.startScreen.x, s.y - d.startScreen.y) < 3) return;
    if (!d.moved) {
      d.moved = true;
      if (d.kind === 'move' || d.kind === 'resize') ed.beginStep(); // one undo step for the whole drag
    }
    if (d.kind === 'move' && d.items) {
      const dx = p.x - d.start.x;
      const dy = p.y - d.start.y;
      const union = boundsOf(d.items.map((i) => ({ x: i.x + dx, y: i.y + dy, w: i.w, h: i.h })));
      const others = [...pageBoards, ...pageNotes]
        .filter((o) => !d.items?.some((i) => i.id === o.id))
        .map((o) => ({ x: o.x, y: o.y, w: o.w, h: o.h }));
      const snap = union && !e.altKey ? snapMove(union, others, 8, z) : { dx: 0, dy: 0, guides: [] as Guide[] };
      setGuides(snap.guides);
      ed.mutate(
        (doc2) => {
          for (const i of d.items ?? []) {
            const target = doc2[i.list].find((x) => x.id === i.id);
            if (target) {
              target.x = Math.round(i.x + dx + snap.dx);
              target.y = Math.round(i.y + dy + snap.dy);
            }
          }
        },
        { history: 'merge' },
      );
    } else if (d.kind === 'resize' && d.items && d.handle && d.id) {
      const i = d.items[0];
      const r = resizeRect(
        { x: i.x, y: i.y, w: i.w, h: i.h },
        d.handle,
        p.x - d.start.x,
        p.y - d.start.y,
        undefined,
        undefined,
        e.shiftKey,
      );
      setResizing(d.id);
      patchBoardQuiet(d.id, r);
    } else if (d.kind === 'draw') setMarquee(rectFrom(d.start, p));
    else if (d.kind === 'marquee') {
      const box = rectFrom(d.start, p);
      setMarquee(box);
      const hit = [...pageBoards, ...pageNotes]
        .filter((o) => intersects(box, { x: o.x, y: o.y, w: o.w, h: o.h }))
        .map((o) => o.id);
      setSel(d.additive ? Array.from(new Set([...sel, ...hit])) : hit);
    }
  };
  const patchBoardQuiet = (id: string, r: Rect) =>
    ed.mutate(
      (d) => {
        const b = d.boards.find((x) => x.id === id);
        if (b) {
          b.x = Math.round(r.x);
          b.y = Math.round(r.y);
          b.w = Math.round(r.w);
          b.h = Math.round(r.h);
        }
      },
      { history: 'merge' },
    );
  const onPointerUp = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    setPanning(false);
    setGuides([]);
    setMarquee(null);
    setResizing(null);
    if (d?.kind === 'draw' && e.type !== 'pointercancel') {
      // a drag draws the frame; a click puts a phone there
      const box = d.moved ? rectFrom(d.start, toPlane(view, local(e))) : { ...d.start, ...PHONE };
      setTool('select');
      void doAddBoard('empty', { at: { ...box, w: Math.max(LEAST.w, box.w), h: Math.max(LEAST.h, box.h) } });
    }
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      /* not captured */
    }
    if (d?.kind === 'marquee' && !d.moved && !d.additive) setSel([]);
  };

  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    if (moving.current && !overtake.current) return;
    takeOver();
    const s = local(e);
    if (e.ctrlKey || e.metaKey) setView((v) => zoomAt(v, Math.exp(-e.deltaY * 0.0022), s));
    else
      setView((v) => ({
        ...v,
        x: v.x + (e.shiftKey ? e.deltaY : e.deltaX) / v.zoom,
        y: v.y + (e.shiftKey ? 0 : e.deltaY) / v.zoom,
      }));
  };
  // the wheel must be able to cancel the browser's own zoom and scroll, which a React handler (passive) cannot
  const wheelRef = useRef(onWheel);
  wheelRef.current = onWheel;
  useEffect(() => {
    const el = planeRef.current;
    if (!el) return;
    const fn = (e: WheelEvent) => wheelRef.current(e);
    el.addEventListener('wheel', fn, { passive: false });
    return () => el.removeEventListener('wheel', fn);
  }, [planeRef, ed.status]);
  const zoomBy = (f: number) => setView((v) => zoomAt(v, f, { x: freeW / 2, y: win.h / 2 }));
  const wholeSize = () =>
    setView((v) =>
      oneBoard
        ? { zoom: 1, x: oneBoard.x + oneBoard.w / 2 - freeW / 2, y: oneBoard.y + oneBoard.h / 2 - win.h / 2 }
        : zoomAt(v, 1 / v.zoom, { x: freeW / 2, y: win.h / 2 }),
    );

  // ---- actions on boards ----
  // a frame of another page is never acted on from here: nobody sees it
  const selectedBoards = sel.map(boardById).filter((b): b is CanvasBoard => !!b && b.page === pageId);
  const oneBoard = selectedBoards.length === 1 ? selectedBoards[0] : null;
  const editBoard = (id: string) => {
    const b = boardById(id);
    if (!b) return;
    if (canEnter(b)) enter(id);
    else if (b.kind === 'html' || b.kind === 'empty') openCode(id);
    else if (!canEdit) return;
    else if (b.kind === 'sketch' && b.ref && canvas) {
      void sketchApi
        .openSketch({
          ownerKind: ownerKindForSketch as 'doc',
          ownerId: canvas.ownerId,
          sketchId: b.ref,
          projectId: canvas.projectId ?? undefined,
          title: b.name,
        })
        .then(() => setReloadKey((k) => k + 1));
    } else if (b.kind === 'diagram' && b.ref && canvas?.projectId && diagrams) {
      diagrams.openEditor({
        projectId: canvas.projectId,
        diagramId: b.ref,
        saveTo: canvas.title,
        onSaved: () => setReloadKey((k) => k + 1),
      });
    } else if (b.kind === 'image' && b.content && canvas) {
      // "Draw on it": the picture opens in Sketch on a locked layer and the marked-up copy becomes a board of its own
      void sketchApi
        .openSketch({
          ownerKind: ownerKindForSketch as 'doc',
          ownerId: canvas.ownerId,
          projectId: canvas.projectId ?? undefined,
          baseImageUrl: `/uploads/canvases/${canvas.id}/boards/${b.id}/r${b.content.rev}/${b.content.entry}`,
          title: `${b.name} (marked up)`,
        })
        .then((r) => (r ? doAddBoard('sketch', { ref: r.id, name: r.title }) : null));
    }
  };
  // ---- editing a frame where it stands ----
  const moving = useRef<number | undefined>(undefined);
  useEffect(() => () => void (moving.current && cancelAnimationFrame(moving.current)), []);
  /** What is to be done when the plane has arrived; another glide that takes over does it at its own end. */
  const landing = useRef<(() => void)[]>([]);
  const land = () => landing.current.splice(0).forEach((then) => then());
  /** Bring the plane to a view in a moment, not with a jump. */
  const glideTo = (to: View, then: () => void) => {
    landing.current.push(then);
    const from = viewRef.current;
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const began = performance.now();
    const step = () => {
      const t = still ? 1 : Math.min(1, (performance.now() - began) / ENTER_MS);
      const k = 1 - (1 - t) ** 3;
      const zoom = from.zoom * (to.zoom / from.zoom) ** k;
      // the place under the pointer of a zoom: x and y go with how much of the zoom is done
      const part = to.zoom === from.zoom ? k : (1 / from.zoom - 1 / zoom) / (1 / from.zoom - 1 / to.zoom);
      setView(t === 1 ? to : { zoom, x: from.x + (to.x - from.x) * part, y: from.y + (to.y - from.y) * part });
      moving.current = t === 1 ? undefined : requestAnimationFrame(step);
      if (t === 1) land();
    };
    if (moving.current) cancelAnimationFrame(moving.current);
    step();
  };
  // The plane moves to show something: the person who moves it elsewhere meanwhile wins, and is told
  const overtake = useRef<(() => void) | null>(null);
  const takeOver = () => {
    const lost = overtake.current;
    if (!lost) return;
    overtake.current = null;
    if (moving.current) cancelAnimationFrame(moving.current);
    moving.current = undefined;
    land();
    lost();
  };
  const glideBy = (dx: number, dy: number, lost?: (back: () => void) => void) => {
    const v = viewRef.current;
    const to = { zoom: v.zoom, x: v.x - dx / v.zoom, y: v.y - dy / v.zoom };
    const done = () => void (overtake.current = null);
    overtake.current = () => lost?.(() => glideTo({ ...to, zoom: to.zoom }, () => undefined));
    glideTo(to, done);
  };
  // a frame nobody has written yet opens as an empty page
  const canEnter = (b: CanvasBoard | null | undefined): boolean =>
    canEdit && !!b && (b.kind === 'html' || b.kind === 'empty') && version === null;
  /** Open a frame for editing. `false` when it cannot be, and that was said. */
  const enter = (id: string, keepList = false): boolean => {
    const b = boardById(id);
    if (!b || !canEnter(b)) return false;
    if (inside === id) return true;
    const held = ed.locks.find((l) => l.boardId === id && l.holder !== me);
    if (held) {
      say(`${held.holder} is editing this frame. Try again when they finish.`);
      return false;
    }
    showPageOf(b);
    setTryId(null);
    setTool('select');
    setThread((t) => (t?.place === 'card' ? null : t));
    if (!keepList) setFly(null);
    setSel([id]);
    setInside(id);
    const v = viewRef.current;
    const listCovers = keepList && flyOpen ? FLY_COVERS : 0;
    const seen =
      b.page === pageId &&
      v.zoom >= EDIT_ZOOM &&
      (b.x - v.x) * v.zoom >= listCovers &&
      (b.y - v.y) * v.zoom >= 22 &&
      // nor with its name under “All frames”
      ((b.y - v.y) * v.zoom >= CHIPS_BELOW + 22 || (b.x - v.x) * v.zoom >= CHIPS_WIDE) &&
      (b.x + b.w - v.x) * v.zoom <= freeWithOne &&
      (b.y + b.h - v.y) * v.zoom <= win.h;
    if (seen) return true;
    const to = viewFor([id]);
    if (to.zoom < EDIT_ZOOM) {
      // too long to show whole: its top
      to.zoom = EDIT_ZOOM;
      to.x = b.x + b.w / 2 - (freeWithOne + listCovers) / 2 / EDIT_ZOOM;
      to.y = b.y - 68 / EDIT_ZOOM;
    }
    // the name of the frame stands clear of “All frames”, which shows once inside
    if ((b.x - to.x) * to.zoom < CHIPS_WIDE) to.y -= Math.max(0, CHIPS_BELOW + 22 - (b.y - to.y) * to.zoom) / to.zoom;
    setEntering(true);
    glideTo(to, () => setEntering(false));
    return true;
  };
  // What was changed by hand in a frame and never reached the server is told about when the canvas opens
  const enterRef = useRef(enter);
  enterRef.current = enter;
  useEffect(() => {
    if (!enterNext || !doc?.boards.some((b) => b.id === enterNext)) return;
    setEnterNext(null);
    enterRef.current(enterNext);
  }, [enterNext, doc]);
  /** Make an empty frame, in the middle of the view when nothing stands there, and enter it. */
  const newFrame = async () => {
    setAskFrame(false);
    const v = viewRef.current;
    const at = {
      x: Math.round(v.x + freeW / 2 / v.zoom - PHONE.w / 2),
      y: Math.round(v.y + win.h / 2 / v.zoom - PHONE.h / 2),
      ...PHONE,
    };
    const taken = [...pageBoards, ...pageNotes].some(
      (b) => b.x < at.x + at.w && at.x < b.x + b.w && b.y < at.y + at.h && at.y < b.y + b.h,
    );
    const made = await doAddBoard('empty', taken ? { still: true } : { at });
    if (made) setEnterNext(made.id);
  };
  /** The Insert button and its key: the list of the open frame, or of the one that is selected. */
  const pressInsert = () => {
    if (!canEdit || version !== null) return;
    if (inside) {
      setTool('select');
      if (inserting) return closeInsert();
      frameEditor.current?.finish();
      return setInserting(true);
    }
    if (oneBoard && canEnter(oneBoard)) {
      if (enter(oneBoard.id)) setInserting(true);
      return;
    }
    setAskFrame((v) => !v);
  };
  const planeStep = useRef<{ tag: number; step: Step | null }>({ tag: 0, step: null });
  const copiedFrames = useRef<string[] | null>(null);
  /** The press that closed the list: it does nothing more on the plane. */
  const spent = useRef<PointerEvent | null>(null);
  const closeInsert = (press?: PointerEvent) => {
    spent.current = press ?? null;
    setInserting(false);
    planeRef.current?.focus({ preventScroll: true });
  };
  useEffect(() => {
    if (!inside) setInserting(false);
    else setAskFrame(false);
  }, [inside]);
  const looked = useRef(false);
  /** The message about frames whose changes were left on this computer, while it may still be up. */
  const leftSaid = useRef<{ ids: string[]; close: () => boolean } | null>(null);
  const here = useRef<OpenHere | null>(null);
  useEffect(() => {
    const mine = openHere(canvasId);
    here.current = mine;
    return () => mine.leave();
  }, [canvasId]);
  useEffect(() => {
    if (!doc || !canEdit || looked.current) return;
    looked.current = true;
    void (async () => {
      // another window may be in the middle of it
      if (await here.current?.elsewhere) return;
      const left: CanvasBoard[] = [];
      for (const b of doc.boards) {
        if (!['html', 'empty'].includes(b.kind) || !readDraft(canvasId, b.id)) continue;
        const f = await store.load(b.id, b.content?.rev ?? 0).catch(() => null);
        if (f && store.leftBehind(f)) left.push(b);
      }
      if (!left.length || insideRef.current) return;
      const [first] = left;
      const names = left.map((b) => `“${b.name}”`).join(', ');
      const close = say(
        `Changes to ${names} were not saved. They are kept on this computer.`,
        {
          label: left.length > 1 ? `Open “${first.name}”` : 'Open the frame',
          run: () => {
            close();
            enterRef.current(first.id);
          },
        },
        true,
      );
      leftSaid.current = { ids: left.map((b) => b.id), close };
    })();
  }, [doc, canEdit, canvasId, store, say]);
  // it goes once nothing it names is left: the frame was opened, or what was kept of it has reached the server
  useEffect(() => {
    const said = leftSaid.current;
    if (!said || said.ids.some((id) => id !== inside && readDraft(canvasId, id))) return;
    leftSaid.current = null;
    said.close();
  });
  /** Take the edit copy away once the frame itself shows what was made in it. */
  const retire = (id: string) => {
    const host = planeRef.current?.querySelector(`[data-copy-host="${id}"]`);
    const copy = host?.querySelector('iframe[data-copy]');
    if (!host || !copy) return;
    const look = () => {
      if (!copy.isConnected || insideRef.current === id) return;
      const f = store.get(id);
      const own = host.parentElement?.querySelector<HTMLIFrameElement>('iframe[data-testid="board-iframe"]');
      const there =
        !f ||
        (!f.saver.dirty &&
          contentRevRef.current(id) >= f.saver.rev &&
          (!own ||
            (own.src.includes(`/r/${contentRevRef.current(id)}/`) &&
              own.style.opacity === '1' &&
              own.dataset.loaded !== undefined)));
      if (there) copy.remove();
      else window.setTimeout(look, 150);
    };
    look();
  };
  const contentRevRef = useRef(contentRev);
  contentRevRef.current = contentRev;
  /** Whether the open frame can stay open: nothing else took its place on the screen. */
  const stays = useRef(false);
  stays.current = version === null && tryId === null && !!inside && boardById(inside)?.page === pageId;
  const leaveFrame = (): Promise<boolean> => {
    const id = insideRef.current;
    if (!id) return Promise.resolve(true);
    // a picture still on its way goes with the frame, unless the frame itself is gone
    if (frameEditor.current?.uploads() && editor.current.current()?.boards.some((b) => b.id === id))
      return arrived().then((all) => {
        if (insideRef.current !== id) return true;
        // a picture was refused: the frame stays open, with what is said about it
        if (!all && stays.current) {
          setSel([id]);
          return false;
        }
        return leaveFrameRef.current();
      });
    frameEditor.current?.cancel();
    frameEditor.current?.finish();
    if (moving.current) cancelAnimationFrame(moving.current);
    moving.current = undefined;
    landing.current = [];
    overtake.current = null;
    insideRef.current = null;
    setEntering(false);
    setInside(null);
    const saved = store.leave(id);
    retire(id);
    return saved;
  };
  const leaveFrameRef = useRef(leaveFrame);
  leaveFrameRef.current = leaveFrame;
  // anything that selects something else, shows another page or an older version leaves the frame
  const gone = !!inside && !!doc && !doc.boards.some((b) => b.id === inside);
  const elsewhere = !!inside && (sel.length !== 1 || sel[0] !== inside || version !== null || tryId !== null);
  useEffect(() => {
    const id = insideRef.current;
    // taken away here (an undone "New frame") nothing has to be said
    if (gone && id && editor.current.onServer(id)) void store.leave(id);
    else if (gone && id) {
      const kept = store.orphan(id);
      say(
        kept
          ? 'This frame was deleted somewhere else. What you changed is kept on this computer.'
          : 'This frame was deleted somewhere else.',
        {
          label: 'Recently deleted',
          run: () => showDeletedRef.current(),
        },
      );
    }
    if (gone || elsewhere) void leaveFrameRef.current();
  }, [gone, elsewhere, store, say]);
  /**
   * Save what was changed by hand in these frames, or in the frames of these pages, before they go: Undo and "Recently
   * deleted" then bring that back too. `null` when there is nothing to wait for.
   */
  const settleFrames = (ids: Set<string>): Promise<boolean> | null => {
    const changed = (doc?.boards ?? [])
      .filter((b) => ids.has(b.id) || ids.has(b.page))
      .map((b) => b.id)
      .filter((id) => id === insideRef.current || store.get(id)?.saver.dirty);
    if (!changed.length) return null;
    return Promise.all(changed.map((id) => (id === insideRef.current ? leaveFrame() : store.leave(id)))).then(
      async (ok) => {
        await new Promise((told) => window.setTimeout(told));
        return ok.every(Boolean);
      },
    );
  };
  /** Why a frame somebody else is in cannot be removed. */
  const heldBy = (lock: { boardId: string; holder: string }) =>
    `${lock.holder} is editing “${boardById(lock.boardId)?.name ?? 'a frame'}”. Try again when they finish.`;
  /** The code view and the files of a frame work on what the server has. */
  const openCode = (id: string) =>
    void (async () => {
      if (!(await (inside === id ? leaveFrame() : store.leave(id)))) return;
      const b = boardById(id);
      // what a reload left on this computer goes first, or saving in the code view would ask which of two to keep
      if (b && canEdit && readDraft(canvasId, id)) {
        const f = await store.load(id, b.content?.rev ?? 0).catch(() => null);
        const left = f && store.leftBehind(f);
        if (left?.older) {
          say(`“${b.name}” has changes that were not saved. Choose which to keep, then open its code.`);
          enterRef.current(id);
          return;
        }
        if (left) {
          store.set(id, left.text);
          if (!(await store.leave(id))) return;
        }
      }
      setSource(id);
    })();
  const removeSelection = (only: string[] = sel.filter((id) => (boardById(id)?.page ?? pageId) === pageId)) => {
    if (!canEdit || !only.length) return;
    const ids = new Set(only);
    const theirs = ed.locks.find((l) => ids.has(l.boardId) && l.holder !== me);
    if (theirs) {
      say(heldBy(theirs));
      return;
    }
    const first = settleFrames(ids);
    // what could not be saved is told by its own card, and the frame stays
    if (first) return void first.then((ok) => ok && removeSelectionRef.current(only));
    const frames = only.map((id) => boardById(id)).filter((b): b is CanvasBoard => !!b);
    const carried = frames.some(
      (b) => commentsByBoard[b.id] || doc?.arrows.some((a) => a.from === b.id || a.to === b.id),
    );
    const kinds = (['notes', 'labels', 'arrows'] as const).map((l) => (doc?.[l] ?? []).filter((x) => ids.has(x.id)));
    const others = kinds.flat().length;
    const word = kinds[0].length ? 'note' : kinds[1].length ? 'label' : 'arrow';
    const step = removeItems(ids);
    setSel([]);
    if (!step) return;
    const what =
      frames.length === 1
        ? `“${frames[0].name}”`
        : frames.length
          ? `${frames.length} frames`
          : others === 1
            ? `the ${word}`
            : `${others} things`;
    const tail = carried ? `, with ${frames.length === 1 ? 'its' : 'their'} comments and arrows` : '';
    sayDeleted(
      `Deleted ${what}${tail}.`,
      {
        label: 'Undo',
        run: () => {
          ed.undo(step);
          hideMessage();
        },
      },
      new Set(frames.map((b) => b.id)),
    );
  };
  /** Say what was deleted, and then how many links lead nowhere because of it. */
  const sayDeleted = (text: string, action: NonNullable<Message['action']>, gone: Set<string>) => {
    const stillThere = say(text, action);
    if (!gone.size || !doc) return;
    const left = doc.boards.filter((b) => !gone.has(b.id));
    const atHand = (b: CanvasBoard) => (b.content ? store.text(b.id, b.content.entry, b.content.rev) : undefined);
    void countLinks(canvasId, left, gone, atHand).then((n) => {
      if (n && stillThere()) say(text + lostLinks(n), action);
    });
  };
  const removeSelectionRef = useRef(removeSelection);
  removeSelectionRef.current = removeSelection;
  const removeItems = (ids: Set<string>) =>
    ed.mutate((d) => {
      d.pages = d.pages.filter((p) => !ids.has(p.id));
      d.boards = d.boards.filter((b) => !ids.has(b.id) && !ids.has(b.page));
      d.notes = d.notes.filter((n) => !ids.has(n.id) && !ids.has(n.page));
      d.labels = d.labels.filter((l) => !ids.has(l.id) && !ids.has(l.page));
      d.arrows = d.arrows.filter((a) => !ids.has(a.id) && !ids.has(a.from) && !ids.has(a.to) && !ids.has(a.page));
    });
  const deletePage = (pid: string) => {
    const page = doc?.pages.find((p) => p.id === pid);
    if (!page || !doc) return;
    setAskDelete(null);
    const theirs = ed.locks.find(
      (l) => l.holder !== me && doc.boards.some((b) => b.page === pid && b.id === l.boardId),
    );
    if (theirs) {
      say(heldBy(theirs));
      return;
    }
    const first = settleFrames(new Set([pid]));
    if (first) return void first.then((ok) => ok && deletePageRef.current(pid));
    const gone = new Set(doc.boards.filter((b) => b.page === pid).map((b) => b.id));
    const n = gone.size;
    const step = removeItems(new Set([pid]));
    if (pageId === pid) setPageId(orderedPages(doc.pages).find((p) => p.id !== pid)?.id ?? null);
    setSel([]);
    if (!step) return;
    sayDeleted(
      `Deleted the page “${page.name}”${n ? ` and its ${n === 1 ? 'frame' : `${n} frames`}` : ''}.`,
      {
        label: 'Undo',
        run: () => {
          ed.undo(step);
          setPageId(pid);
          hideMessage();
        },
      },
      gone,
    );
  };
  const deletePageRef = useRef(deletePage);
  deletePageRef.current = deletePage;
  useEffect(() => {
    if (!ed.held) return;
    say(HELD);
  }, [ed.held, say]);
  const showDeletedRef = useRef(() => {});
  showDeletedRef.current = () => {
    hideMessage();
    setFocus(false);
    if (left === 'hidden') setLeft('auto');
    setFly('deleted');
  };
  // the frame whose code is open can be deleted by somebody else: say so instead of only closing
  const sourceGone = !!source && !!doc && !doc.boards.some((b) => b.id === source);
  useEffect(() => {
    if (!sourceGone) return;
    setSource(null);
    say('This frame was deleted somewhere else. What you typed is kept on this computer.', {
      label: 'Recently deleted',
      run: () => showDeletedRef.current(),
    });
  }, [sourceGone, say]);
  // bringing something back: the plane is read again, then the thing is selected and in view
  const onRestored = useCallback(
    async (r: Restored) => {
      await reload();
      ed.forgetRemoved(r.restored);
      setRestored(r);
    },
    [reload, ed],
  );
  const [restored, setRestored] = useState<Restored | null>(null);
  // from a broken link: the frame comes back and what is open stays open
  const reviveFrame = async (entryId: string, name: string) => {
    try {
      if (!(await saveAll())) return;
      const r = await restoreDeleted(canvasId, entryId);
      await reload();
      ed.forgetRemoved(r.restored);
      say(`Brought back “${name}”.`);
    } catch (e) {
      fail('Could not bring it back', e);
    }
  };
  useEffect(() => {
    if (!restored || !doc) return;
    const id = restored.itemId;
    const onPage =
      restored.kind === 'page' ? doc.pages.find((p) => p.id === id)?.id : doc.boards.find((b) => b.id === id)?.page;
    if (!onPage) return;
    setRestored(null);
    setPageId(onPage);
    setSel(restored.kind === 'board' ? [id] : []);
    fitSoon(restored.kind === 'board' ? [id] : undefined);
    say(`Brought back “${restored.name}”.`, {
      label: 'Undo',
      run: () => {
        removeItems(new Set(restored.restored));
        setSel([]);
        hideMessage();
      },
    });
    // once for each thing brought back, when the plane holds it
  }, [restored, doc]); // eslint-disable-line react-hooks/exhaustive-deps
  // ---- earlier versions of one frame ----
  const bringFrameBack = async (boardId: string, entry: EarlierEntry, base: number | null) => {
    await saveAll();
    const name = boardById(boardId)?.name ?? 'the frame';
    const was = await pageOf(boardId).catch(() => null);
    const out = await bringBack(canvasId, boardId, entry.rev, base);
    ed.ownSave(out.board);
    setEarlierFor(null);
    setComparing(null);
    // the save worked: say so and offer Undo even if reading the canvas again fails (the poll reads it later)
    void reload().catch(() => undefined);
    const now = out.board.content?.rev;
    const step = base && now && base !== now ? ed.recordServer(broughtBack(boardId, name, was, base, now)) : null;
    say(
      `Brought back “${entryTitle(entry, me)}” in “${name}”. No other frame changed.`,
      step
        ? {
            label: 'Undo',
            run: () => {
              hideMessage();
              ed.undo(step);
            },
          }
        : undefined,
    );
  };
  /** The page of a frame as the server has it, in the form it is edited in, and the revision it is of. */
  const pageOf = async (boardId: string) => {
    const src = await fetchBoardSource(canvasId, boardId);
    const page = src.files.find((f) => f.path === src.entry)?.text ?? '';
    return { text: unmarked(withBody(page)), rev: src.rev };
  };
  /**
   * Undo and redo of an earlier version that was brought back: the server is asked for the other one, unless the frame
   * was changed since by somebody else.
   * @param was - The page before; `null` when it could not be read, and then nothing is checked on redo.
   */
  const broughtBack = (boardId: string, name: string, was: { text: string } | null, before: number, after: number) => {
    const made = pageOf(boardId).catch(() => null);
    return async (dir: 'undo' | 'redo') => {
      try {
        await saveAll();
        const there = await pageOf(boardId);
        const expected = dir === 'undo' ? (await made)?.text : was?.text;
        if (expected !== undefined && there.text !== expected) {
          say(`“${name}” was changed since, so it was left as it is. Its earlier versions are all kept.`);
          return 'gone' as const;
        }
        const back = await bringBack(canvasId, boardId, dir === 'undo' ? before : after, there.rev);
        ed.ownSave(back.board);
        // waited for: an Undo pressed again at once would still see the frame as it was, and ask about "their change"
        await reload().catch(() => undefined);
        return 'done' as const;
      } catch (e) {
        fail('Could not undo that', e);
        return 'failed' as const;
      }
    };
  };
  const dismissNotice = (boardId: string) => {
    const seen = boardById(boardId)?.aiChanged?.beforeRev;
    if (seen === undefined) return;
    void dismissAiNotice(canvasId, boardId, seen)
      .then(() => reload())
      .catch((e: unknown) => fail('Could not dismiss the notice', e));
  };
  const duplicate = async (boards: CanvasBoard[] = selectedBoards) => {
    if (!canEdit || !boards.length) return;
    const made: string[] = [];
    await saveAll();
    for (const b of boards) {
      try {
        made.push((await duplicateBoard(canvasId, b.id)).board.id);
      } catch (e) {
        fail('Could not duplicate', e);
      }
    }
    if (!made.length) return;
    await reload();
    ed.added(made);
    setSel(made);
    fitSoon(made);
  };
  const nudge = (dx: number, dy: number) => {
    if (!canEdit || !sel.length) return;
    ed.mutate((d) => {
      for (const list of ['boards', 'notes', 'labels'] as const)
        for (const i of d[list])
          if (sel.includes(i.id)) {
            i.x += dx;
            i.y += dy;
          }
    });
  };
  const making = (what: string, b: CanvasBoard, make: () => Promise<Blob>, end: string) => {
    say(`Making the ${what}…`);
    void make()
      .then((blob) => {
        const name = `${fileStem(b.name)}.${end}`;
        saveBlob(blob, name);
        say(`Saved “${name}”.`);
      })
      .catch(() => say('Could not make the file. Try Files (ZIP).'));
  };
  const animatedOf = (b: CanvasBoard): 'yes' | 'no' | 'unknown' => {
    const info = liveAnimation(frameOf(b.id));
    return info === null ? 'unknown' : info.count > 0 ? 'yes' : 'no';
  };
  const copy = (text: string) =>
    void copyText(text).then((ok) =>
      say(ok ? LINK_COPIED : 'Could not copy. Allow this page to use the clipboard, then try again.'),
    );
  /** Save what is on screen before it is shown or downloaded, and say so when that did not work. */
  const settle = async () => {
    if (await saveAll()) return;
    say('Not everything is saved yet. This is the canvas as it was last saved.');
  };
  /** `name`: the file name, when the server does not give one; a link with it never leaves the canvas. */
  const download =
    (url: string, name = '') =>
    (e?: { preventDefault: () => void }) => {
      e?.preventDefault();
      void settle().then(() => {
        const a = document.createElement('a');
        a.href = url;
        a.download = name;
        a.click();
      });
    };
  const downloadKind = (kind: DownloadKind, b: CanvasBoard | null) => {
    if (!canvas) return;
    if (kind === 'zip') return download(canvasDownloadUrl(canvasId, b?.id))();
    if (kind === 'page') {
      const origin = new URL(canvasDownloadUrl(canvasId), window.location.href).origin;
      return download(
        `${origin}/canvases/${canvasId}/overview.png${pageId ? `?page=${pageId}` : ''}`,
        `${canvas.title}.png`,
      )();
    }
    if (kind === 'pdf') {
      if (!printBoards(canvasId, canvas.title, b ? [b] : ordered))
        say('Could not open the document. Allow this page to open new tabs, then try again.');
      return;
    }
    if (!b) return;
    if (kind === 'png') making('picture', b, () => boardToPng(canvasId, b, 2), 'png');
    else if (kind === 'svg') making('drawing', b, () => boardToSvg(canvasId, b), 'svg');
    else making('moving picture', b, () => boardToGif(canvasId, b), 'gif');
  };
  const effective = useDesignSystem(canvasId).data;
  const components = effective?.components ?? [];
  /** The selection of the open frame, as components see it. */
  const chosen = parts && parts.boardId === inside ? parts.sel.filter((el) => el !== parts.doc.body) : [];
  const copyRoot = chosen.length === 1 ? chosen[0].closest(`[${COMPONENT}]`) : null;
  const picked = chosen.length
    ? { count: chosen.length, name: layerName(chosen[0]), copyOf: copyRoot?.getAttribute(COMPONENT) ?? null }
    : null;
  // counted again when a frame or a component has changed, and only while they are listed
  const copies = useCopies(
    frames,
    components,
    tab === 'design'
      ? [library.turn, effective?.rev, parts?.turn, doc?.boards.map((b) => `${b.id}.${b.content?.rev}`).join()].join(
          '|',
        )
      : null,
  );
  const [componentAsk, setComponentAsk] = useState<
    | { kind: 'save'; element: Element; boardId: string }
    | {
        kind: 'update';
        element: Element | null;
        tag: string;
        name: string;
        count: number;
        follows: boolean;
        borrowed: boolean;
        /** The frame the selected copy is in. */
        boardId?: string;
      }
    | null
  >(null);
  const askSave = () => {
    const view = partsRef.current;
    if (!view || view.sel.length !== 1 || view.sel[0] === view.doc.body) return;
    setComponentAsk({ kind: 'save', element: view.sel[0], boardId: view.boardId });
  };
  const askUpdate = (tag: string) => {
    const component = components.find((c) => c.tag === tag);
    if (!component) return;
    // a component from another canvas is not changed here: its copies can only catch up with it
    const borrowed = !!effective && !ownPart(effective).components.some((c) => c.tag === tag);
    const element = borrowed ? null : copyRoot;
    if (!borrowed && !element) return;
    const count = (borrowed ? copies.get(tag)?.behind : copies.get(tag)?.count) ?? 0;
    const follows = !element || isBehind(element, component);
    const boardId = partsRef.current?.boardId;
    setComponentAsk({ kind: 'update', element, tag, name: component.name, count, follows, borrowed, boardId });
  };
  /** A component to put into a frame as soon as that frame is open. */
  const coming = useRef<{ thing: `component:${string}`; boardId: string } | null>(null);
  const insertComponent = (tag: string) => {
    const thing = `component:${tag}` as const;
    if (inside && frameEditor.current) return frameEditor.current.insert(thing);
    if (!oneBoard || !enter(oneBoard.id)) return void say('Select a frame first');
    coming.current = { thing, boardId: oneBoard.id };
  };
  useEffect(() => {
    const waiting = coming.current;
    if (!waiting) return;
    // the frame did not open, or another one did: it is not put there later
    if (inside !== waiting.boardId) coming.current = null;
    else if (parts?.boardId === inside) {
      coming.current = null;
      frameEditor.current?.insert(waiting.thing);
    }
  }, [parts, inside]);

  const changedBy = (ask: NonNullable<typeof ed.ask>) => {
    const { list, id } = ask.changed[0];
    if (list === 'shared' || list === 'library') return '';
    // new content names its writer; for a move or a rename, whoever saved the canvas when it was noticed
    if (list === 'boards' && ask.step.kind === 'plane') {
      const then = ask.step.changes.find((c) => c.list === list && c.id === id);
      const was = (ask.dir === 'undo' ? then?.after : then?.before)?.content as { rev?: number } | undefined;
      const now = boardById(id)?.content;
      if (now?.by && was && now.rev !== was.rev) return now.by;
    }
    return ed.authorOf(id);
  };
  const present = async (from?: string) => {
    if (!canvas) return;
    await settle();
    // the frame that is selected, else the first one by frame order
    // on a page with no frames Present says so instead of showing another page
    const empty = !!pageId && !doc?.boards.some((b) => b.page === pageId);
    // (a selected note there is not a frame to start from)
    const boardId = from ?? (empty ? undefined : (oneBoard?.id ?? sel[0]));
    api.present({ id: canvas.id, boardId, pageId: empty ? pageId : undefined });
  };
  /** Whether leaving would lose a change of the shared styles that could not be saved; then it is said first. */
  const leavingAnyway = useRef(false);
  const stylesUnsaved = (leaveAnyway: () => void) => {
    // "Leave without it" holds for this one try: when something else keeps the canvas open, it is told about again
    if (leavingAnyway.current) return false;
    const anyway = () => {
      leavingAnyway.current = true;
      leaveAnyway();
      leavingAnyway.current = false;
    };
    const putOff = library.putOff();
    const unsaved = !!library.kept.current;
    if (!putOff && !unsaved) return false;
    const update = putOff && `“Update copies” of “${putOff}” was put off and is not made yet.`;
    const styles = unsaved && 'A change of the shared styles is not saved.';
    const what = [update, styles].filter(Boolean).join(' ');
    const how = putOff ? 'Press it again under “Shared styles”.' : 'Save it under “Shared styles” first.';
    say(`${what} ${how}`, { label: 'Leave without it', run: anyway });
    return true;
  };
  const done = async () => {
    if (stylesUnsaved(() => void done())) return;
    setBusy(true);
    frameEditor.current?.finish();
    // the message about a picture that was refused is read here, not lost with the canvas
    if (!(await arrived())) return setBusy(false);
    const ok = await saveAll();
    if (!ok) {
      setBusy(false);
      say(
        ed.conflict
          ? 'Not everything is saved yet. Choose which changes to keep first.'
          : 'Not everything is saved yet. Try again when the connection is back.',
      );
      return;
    }
    try {
      if (canEdit)
        await saveCanvas(canvasId, {
          baseRev: ed.revRef.current,
          checkpoint: true,
        });
      ed.discardDraft();
      const c = await ed.reload();
      void qc.invalidateQueries({ queryKey: canvasKeys.one(canvasId) });
      void qc.invalidateQueries({ queryKey: canvasKeys.versions(canvasId) });
      onClose({ id: c.id, title: c.title, markdown: canvasMarkdown(c), canvas: c });
    } catch (e) {
      fail('Could not finish', e);
    } finally {
      setBusy(false);
    }
  };
  const leave = async () => {
    frameEditor.current?.finish();
    if (!isPage) {
      if (!(await arrived())) return;
      await saveAll();
    }
    await store.close();
    void qc.invalidateQueries({ queryKey: canvasKeys.one(canvasId) });
    if (canvas) onClose({ id: canvas.id, title: canvas.title, markdown: canvasMarkdown(canvas), canvas });
    else onClose(null);
  };
  /** A reply or a change of a comment that was written and not sent, wherever it is. */
  const unsentIn = () =>
    threads.find(
      (t) =>
        drafts[t.id]?.trim() ||
        t.comments.some((c) => {
          const words = drafts[editKey(c.id)];
          return words !== undefined && words !== toFriendly(c.body);
        }),
    );
  /** Do `then` at once, or ask first when the new comment has words that are not sent. */
  const orAsk = (then: () => void) => {
    if (!pinDraft || !pinText.trim()) return then();
    setDiscard({
      yes: () => {
        dropDraft();
        then();
      },
      no: writeOn,
    });
  };
  /** The same before the editor closes, where unsent replies and changes would be lost too. */
  const leaveOrAsk = (then: () => void) => {
    const t = unsentIn();
    if (!t) return orAsk(then);
    setDiscard({
      yes: () => {
        dropDraft();
        setDrafts({});
        then();
      },
      no: () => {
        setDiscard(null);
        if (pinDraft && pinText.trim()) return writeOn();
        openTab('comments');
        showThread(t.id, 'panel');
        backToWords('canvas-thread-open');
      },
    });
  };
  /** Put the cursor back in the unsent words of `where`, once the question has given the focus back. */
  const backToWords = (where: string) =>
    void window.setTimeout(() => {
      const fields = rootRef.current?.querySelectorAll<HTMLTextAreaElement>(`[data-testid="${where}"] textarea`);
      const words = [...(fields ?? [])].filter((f) => f.value.trim()).pop(); // the reply is under the comments
      words?.focus();
      words?.setSelectionRange(words.value.length, words.value.length); // a field drawn anew starts at its first letter
    }, 0);
  const writeOn = () => {
    setDiscard(null);
    backToWords('canvas-pin-draft');
  };
  const close = () => {
    if (!stylesUnsaved(() => close())) leaveOrAsk(() => void leave());
  };
  // for the button of a message: it is pressed later, when other words may have been typed than when it was made
  const later = useRef({ leaveOrAsk, goPage: (_pid: string) => {} });
  const saveCopyOfCanvas = async () => {
    try {
      await saveAll();
      const c = await ed.saveCopy();
      if (!c) return;
      void copyText(canvasMarkdown(c));
      say(`Saved as “${c.title}”.`, {
        label: 'Open the copy',
        run: () => {
          hideMessage();
          const open = () =>
            void api.openCanvas({
              ownerKind: c.ownerKind,
              ownerId: c.ownerId,
              canvasId: c.id,
              projectId: c.projectId ?? undefined,
              ownerLabel: request.ownerLabel,
            });
          // one editor over the page at a time: this one makes room first
          if (isPage || inline) open();
          else later.current.leaveOrAsk(() => void leave().then(() => window.setTimeout(open, 0)));
        },
      });
      if (ed.conflict) await ed.loadTheirs();
    } catch (e) {
      fail('Could not save a copy', e);
    }
  };

  // at once, not at the next render: the letters typed right after Ctrl F belong to the search
  const openFind = () =>
    flushSync(() => {
      setFocus(false);
      setFly(standing ? null : 'frames');
      if (left === 'hidden') setLeft('auto');
      setFindAsked((n) => n + 1);
    });
  const renameCanvas = (name: string) =>
    void saveCanvas(canvasId, { baseRev: ed.revRef.current, title: name })
      .then(() => reload())
      .catch((e: unknown) => fail('Could not rename the canvas', e));
  /**
   * Keep what was typed into a note or into words on the plane. Somebody else may have changed them while the box was
   * open: then nothing typed leaves theirs, and something typed is saved as made on the words the box was opened with,
   * so the person is asked whose to keep.
   * @param list - What was typed into.
   * @param now - The note or words as they are now.
   * @param text - What the box holds.
   */
  const typed = (list: 'notes' | 'labels', now: { id: string; text: string }, text: string) => {
    const was = opened.current;
    const theirs = now.text !== was.text;
    if (!text.trim()) {
      if (theirs)
        say(`Somebody changed ${list === 'notes' ? 'this note' : 'these words'} meanwhile, so they were kept.`);
      else ed.mutate((d) => void (d[list] = d[list].filter((q) => q.id !== now.id) as never));
      return;
    }
    if (text === was.text || text === now.text) return;
    ed.mutate((d) => {
      const x = d[list].find((q) => q.id === now.id);
      if (!x) return;
      x.text = text;
      if (theirs) x.rev = was.rev;
    });
  };
  const nameFrame = (id: string, name: string) =>
    name !== boardById(id)?.name && patchBoard(id, (b) => void (b.name = name.slice(0, 200)));
  /** Show another page. Nothing of the page left behind stays selected or half written. */
  const toPage = (pid: string, select: string[] = []) => {
    setPageId(pid);
    setSel(select);
    if (pid === pageId) return;
    setPinDraft(null);
    setTryId(null);
    setRubber(null);
  };
  const addPage = () => orAsk(makePage);
  const makePage = () => {
    const id = newId('p');
    ed.mutate((d) => {
      const taken = new Set(d.pages.map((p) => p.name));
      let n = d.pages.length + 1;
      while (taken.has(`Page ${n}`)) n += 1;
      const last = Math.max(-1, ...orderedPages(d.pages).map((p, i) => p.order ?? i));
      d.pages.push({ id, name: `Page ${n}`, order: last + 1, rev: undefined as unknown as number });
    });
    toPage(id);
    setPageNaming(id);
  };
  const askDeletePage = (pid: string) => {
    const holds =
      doc?.boards.some((b) => b.page === pid) ||
      doc?.notes.some((n) => n.page === pid) ||
      doc?.labels.some((l) => l.page === pid) ||
      threads.some((t) => t.page === pid);
    if (holds) setAskDelete(pid);
    else deletePage(pid);
  };
  const goPage = (pid: string) => orAsk(() => toPage(pid));
  later.current = { leaveOrAsk, goPage };
  const commentOn = (b: CanvasBoard) => {
    if (pinDraft?.boardId === b.id && pinText.trim()) return writeOn(); // it is being written already
    orAsk(() => {
      showPageOf(b);
      setSel([b.id]);
      setThread(null);
      setPinText('');
      setPinDraft({ boardId: b.id, x: 0.5, y: 0.5, page: b.page, anchor: anchorFor(b, 0.5, 0.5) });
    });
  };
  /** A frame found on another page is acted on where it can be seen. */
  const showPageOf = (b: CanvasBoard) => {
    if (b.page === pageId) return;
    toPage(b.page, [b.id]);
    fitSoon([b.id]);
  };
  const renameOnPlane = (b: CanvasBoard) => {
    showPageOf(b);
    const [x, y] = [(b.x - view.x) * view.zoom, (b.y - view.y) * view.zoom];
    // the field stands above the frame: it must be in sight while it is typed in
    if (b.page === pageId && (x < 0 || x > freeW - 80 || y < 24 || y > win.h - 80)) fit([b.id]);
    setRenaming({ id: b.id, at: 'plane' });
  };
  const dropDraft = () => {
    setPinDraft(null);
    setPinText('');
    setDiscard(null);
  };
  const closeDraft = () => orAsk(dropDraft);
  /** Open a thread beside its pin; the list stays in the panel, and the plane moves only when the pin is out of sight. */
  const openThread = (id: string | null) => {
    const t = threads.find((x) => x.id === id);
    const page = t && (t.boardId ? boardById(t.boardId)?.page : t.page);
    if (page && page !== pageId) orAsk(() => showThread(id, 'card'));
    else showThread(id, 'card');
  };
  const showThread = (id: string | null, place: 'panel' | 'card') => {
    setThread(id ? { id, place } : null);
    const t = threads.find((x) => x.id === id);
    if (!t) return;
    const b = t.boardId ? boardById(t.boardId) : undefined;
    const page = b?.page ?? (t.boardId ? null : t.page);
    if (page && page !== pageId) toPage(page, b ? [b.id] : []);
    else if (b) setSel([b.id]);
    if (t.boardId && !b) return;
    const at = b ? { x: b.x + t.x * b.w, y: b.y + t.y * b.h } : { x: t.x, y: t.y };
    const move = () =>
      setView((v) => {
        const px = (at.x - v.x) * v.zoom;
        const py = (at.y - v.y) * v.zoom;
        const l = flyOpen ? FLY_COVERS : 0;
        if (px > l + 24 && px < freeW - 24 && py > 40 && py < win.h - 120) return v;
        return { ...v, x: at.x - (l + (freeW - l) / 2) / v.zoom, y: at.y - win.h / 2 / v.zoom };
      });
    // another page puts its own remembered view back first
    if (page && page !== pageId) requestAnimationFrame(() => requestAnimationFrame(move));
    else move();
  };
  /** Opens a menu; a second press on the button that opened it closes it. */
  const showMenu = (m: NonNullable<typeof menu>) =>
    setMenu((cur) =>
      cur && m.at.left !== m.at.right && cur.at.left === m.at.left && cur.at.top === m.at.top ? null : m,
    );
  const frameMenu = (at: MenuAt, b: CanvasBoard) => {
    if (!canvas) return;
    if (!sel.includes(b.id)) setSel([b.id]);
    const lock = lockOf(b.id);
    const heldBy = lock && lock.holder !== me ? lock.holder : null;
    showMenu({
      at,
      label: `Frame ${b.name}`,
      testId: 'canvas-board-menu',
      entries: frameEntries(b, {
        canEdit,
        canComment,
        heldBy,
        moves: animatedOf(b),
        live: !isSnapshot(view.zoom),
        enter: canEnter(b) ? () => enter(b.id) : undefined,
        edit: () => editBoard(b.id),
        tryIt: () => {
          showPageOf(b);
          setTryId(b.id);
        },
        comment: () => commentOn(b),
        rename: () => renameOnPlane(b),
        size: (w, h) =>
          patchBoard(b.id, (x) => {
            x.w = w;
            x.h = h;
          }),
        fitHeight: () => patchBoard(b.id, (x) => void (x.fit = true)),
        customSize: () => setAsking({ what: 'size', id: b.id }),
        copy: () => copyFrames([b]),
        duplicate: () => void duplicate([b]),
        replace: () => {
          void leaveFrame();
          replaceFor.current = b.id;
          replaceInput.current?.click();
        },
        download: (kind) => downloadKind(kind, b),
        picture: () => {
          say('Making the picture…');
          void boardToPng(canvasId, b, 2)
            .then((blob) => navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]))
            .then(() => say(`“${b.name}” is copied as a picture.`))
            .catch(() => say('Could not copy the picture. Try Download, Picture (PNG).'));
        },
        link: () => copy(canvasMarkdown(canvas, b.id)),
        present: () => void present(b.id),
        earlier: () => setEarlierFor(b.id),
        code: () => openCode(b.id),
        remove: () => removeSelection([b.id]),
      }),
    });
  };
  const addFrom = (what: 'empty' | 'file' | 'sketch' | 'diagram') => {
    if (what === 'file') return fileInput.current?.click();
    setTool('select');
    if (what === 'empty') void doAddBoard('empty');
    else if (what === 'sketch') void addSketch();
    else void addDiagram();
  };
  const planeMenu = (at: MenuAt) =>
    showMenu({
      at,
      label: 'Canvas',
      testId: 'canvas-plane-menu',
      entries: planeEntries({
        canEdit,
        canComment,
        paste: clipboard() || copiedFrames.current?.some((id) => boardById(id)) ? pasteFrames : null,
        selectAll,
        map: showMap,
        zoomed: Math.round(view.zoom * 100) !== 100,
        tool: pickTool,
        add: addFrom,
        canSketch: sketchApi.available,
        canDiagram: !!diagrams && !!canvas?.projectId,
        fit: () => fit(),
        whole: wholeSize,
        toggleMap: () => setMap(showMap ? 'off' : 'on'),
        focus: () => setFocus(true),
        present: () => void present(),
        keys: () => setKeys(true),
      }),
    });
  const moreMenu = (at: MenuAt) => {
    if (!canvas) return;
    const b = oneBoard;
    const here = { kind: 'canvas' as const, canvasId, pageId: pageId ?? undefined, title: canvas.title };
    showMenu({
      at,
      label: 'More',
      testId: 'canvas-more-menu',
      entries: moreEntries({
        canEdit,
        frame: b,
        moves: b ? animatedOf(b) : 'unknown',
        isPage,
        inline,
        canMove: canEdit && !!canvas.projectId && !canvas.pageId && !isPage,
        pageEntries,
        copy: () => void saveCopyOfCanvas(),
        download: (kind) => downloadKind(kind, b),
        code: () => b && openCode(b.id),
        styles: () => openTab('design'),
        keys: () => setKeys(true),
        link: () => copy(canvasMarkdown(canvas)),
        tab: () => void settle().then(() => openInWorkspaceTab(here)),
        window: () => void settle().then(() => openInNewWindow(here)),
        move: () => setMoveDocs(true),
      }),
    });
  };
  const pickTool = (t: Tool) => {
    // in a frame a text is one more thing in it
    if (inside && t === 'label') {
      setTool('select');
      return frameEditor.current?.insert('text');
    }
    setAskFrame(false);
    setTool(t);
    setRubber(null);
    if (t !== 'select') setTryId(null);
  };
  const cancelDrag = () => {
    const d = drag.current;
    if (!d) return false;
    drag.current = null;
    if (d.moved && (d.kind === 'move' || d.kind === 'resize')) ed.cancelStep();
    if (d.kind === 'pan') setView(d.startView);
    setPanning(false);
    setGuides([]);
    setMarquee(null);
    setResizing(null);
    return true;
  };
  // ---- the Properties tab ----
  const patchTarget = (part: Record<string, unknown>, step?: OneStep) => {
    if (!target) return;
    const list = `${target.kind}s` as 'boards' | 'notes' | 'arrows' | 'labels';
    // letters typed and arrows pressed in a row are one step, until something else was done
    const merge = step?.tag !== undefined && step.tag === planeStep.current.tag && ed.isLast(planeStep.current.step);
    const made = ed.mutate(
      (d) => {
        const x = (d[list] as { id: string }[]).find((i) => i.id === target.item.id);
        if (x) Object.assign(x, part);
      },
      merge ? { history: 'merge' } : {},
    );
    if (merge) return;
    planeStep.current = { tag: planeStep.current.tag - 1, step: made };
    if (step) step.tag = planeStep.current.tag;
  };
  const frameActions = (b: CanvasBoard): FrameActions => ({
    rename: (name) => nameFrame(b.id, name),
    patch: patchTarget,
    fit: () => patchBoard(b.id, (x) => void (x.fit = true)),
    customSize: () => setAsking({ what: 'size', id: b.id }),
    earlier: () => setEarlierFor(b.id),
    replace: () => {
      void leaveFrame();
      replaceFor.current = b.id;
      replaceInput.current?.click();
    },
    openSource: () => editBoard(b.id),
    enter: canEnter(b) ? () => void enter(b.id) : undefined,
    code: b.kind === 'html' || b.kind === 'empty' ? () => openCode(b.id) : undefined,
  });
  const changeAll = async ({
    name,
    value,
    tag,
  }: {
    name: string;
    value: (was: string) => string;
    tag: number | undefined;
  }) => {
    const done = await shared.change(name, value);
    if (done.kind !== 'saved') {
      if (tag !== undefined && insideRef.current) ed.undoFrameTo(insideRef.current, tag);
      say('Could not change the shared style. Try again when the connection is back.');
      return null;
    }
    const step = ed.recordShared({ kind: 'shared', name, before: done.before, after: done.after }, tag);
    return { undo: () => void ed.undo(step), last: () => ed.isLast(step) };
  };
  /** Parts of other frames that "Change all" would change, while it is pointed at. */
  const [otherMarks, setOtherMarks] = useState<Awaited<ReturnType<typeof shared.places>>>([]);
  const marking = useRef(0);
  const markOthers = (of: { name: string; props: string[] } | null) => {
    const mine = (marking.current += 1);
    if (!of) return setOtherMarks((was) => (was.length ? [] : was));
    const wanted = () => mine === marking.current;
    // not for a pointer that only passes over the button
    window.setTimeout(() => {
      if (!wanted()) return;
      void shared.places(inside, of.name, of.props, wanted).then((all) => wanted() && setOtherMarks(all));
    }, 120);
  };
  const shareColour = async (label: string, css: string) => {
    const name = await shared.add(label, css);
    say(name ? `“${label}” is a shared colour now.` : 'Could not save the shared colour. Try again.', undefined, !name);
    return name;
  };

  // ---- the list of layers ----
  // the list does not lie on the frame it is about
  const clearOf = useRef(() => {});
  clearOf.current = () => {
    const b = boardById(inside ?? oneBoard?.id ?? '');
    const v = viewRef.current;
    if (!b || (b.x - v.x) * v.zoom >= FLY_COVERS || (b.x + b.w - v.x) * v.zoom <= 0) return;
    const aside = { ...v, x: b.x - (FLY_COVERS + 24) / v.zoom };
    glideTo((b.x + b.w - aside.x) * v.zoom <= freeWithOne ? aside : viewFor([b.id]), () => undefined);
  };
  const layersOver = flyOpen && fly === 'layers';
  /** The list and the open frame are worked in together, where there is room for both. */
  const layersStay = layersOver && !!inside && freeWithOne - FLY_COVERS >= 360;
  useEffect(() => {
    if (layersOver) clearOf.current();
  }, [layersOver]);
  /** `seen`: how wide the plane was until now. */
  const underPanel = useRef<(seen: number) => void>(() => {});
  underPanel.current = (seen) => {
    const b = boardById(inside ?? '');
    const v = viewRef.current;
    if (!b) {
      // a note or words just put at the edge: they are typed in there
      const it = target?.kind === 'note' || target?.kind === 'label' ? target.item : null;
      const put = it && { x: it.x, w: 'size' in it ? Math.max(80, it.text.length * it.size * 0.6) : it.w };
      const over = put ? (put.x + put.w - v.x) * v.zoom + 24 - freeW : 0;
      if (put && over > 0 && (put.x - v.x) * v.zoom < seen) setView({ ...v, x: v.x + over / v.zoom });
      return;
    }
    const right = (b.x + b.w - v.x) * v.zoom;
    // one that was seen whole and now lies under the panel; somebody who looks at a part of it stays there
    if (right > freeW && right <= seen && b.x >= v.x) glideTo(viewFor([b.id]), () => undefined);
  };
  const wide = useRef(win.w);
  const panelWas = useRef(rightOpen);
  useEffect(() => {
    // Present covers the editor: it is not drawn, and nothing changed when it is drawn again as it was
    if (!measured || (win.w === wide.current && rightOpen === panelWas.current)) return;
    const seen = Math.max(wide.current, win.w);
    wide.current = win.w;
    panelWas.current = rightOpen;
    if (rightOpen) underPanel.current(seen);
  }, [rightOpen, win.w, measured]);
  const openLayer = (id: number | null) => {
    const b = oneBoard;
    if (!b || !canEnter(b)) return;
    layerNext.current = { board: b.id, id };
    if (!enter(b.id, true)) layerNext.current = null;
  };
  const renameLayer = (el: Element) => {
    if (left === 'hidden') setLeft('auto');
    setFocus(false);
    if (standing) setFly(null);
    else setFly('layers');
    setLayerNaming(el);
  };

  /** Ctrl F6: the next part of the editor takes the keyboard. */
  const nextPart = (back: boolean) => {
    const root = rootRef.current;
    if (!root) return;
    const stops = [
      '[data-bar]',
      '[data-testid="canvas-left"], [data-testid="canvas-rail"]',
      '[data-testid="canvas-plane"]',
      '[data-testid="canvas-tools"]',
      '[data-testid="canvas-right"]',
    ]
      .map((s) => root.querySelector<HTMLElement>(s))
      .filter((x): x is HTMLElement => !!x);
    const from = document.activeElement;
    const at = stops.findIndex((s) => s.contains(from) && !(s === planeRef.current && from !== s));
    const next = stops[(at + (back ? -1 : 1) + stops.length * 2) % stops.length];
    const first =
      next === planeRef.current
        ? next
        : next.querySelector<HTMLElement>(
            '[role="tab"][aria-selected="true"], [role="treeitem"][tabindex="0"], button:not(:disabled), input, a[href]',
          );
    root.dataset.by = 'keys';
    first?.focus({ preventScroll: true });
  };
  /** Frames copied on the plane, for Ctrl V there. */
  const copyFrames = (of = selectedBoards) => {
    if (!of.length) return;
    copiedFrames.current = of.map((b) => b.id);
    // Ctrl V inside a frame does not bring back what was copied before
    hold(null);
    say(of.length === 1 ? `Copied “${of[0].name}”.` : `Copied ${of.length} frames.`);
  };
  const selectAll = () => setSel([...pageBoards, ...pageNotes, ...pageLabels].map((x) => x.id));
  const pasteFrames = () => {
    // a part copied since is what was copied last
    const boards = clipboard() ? [] : (copiedFrames.current?.map(boardById).filter((b): b is CanvasBoard => !!b) ?? []);
    if (boards.length) void duplicate(boards);
    else if (clipboard()) say('Open a frame first, then paste. What you copied goes into it.');
  };

  /** Escape takes away one thing at a time, the nearest first, and closes the editor only when nothing is left. */
  const escape = () => {
    if (cancelDrag() || frameEditor.current?.cancel()) return;
    if (menu) setMenu(null);
    else if (inserting) closeInsert();
    else if (askFrame) setAskFrame(false);
    else if (message?.stay) hideMessage();
    else if (tryId) setTryId(null);
    else if (pinDraft) closeDraft();
    else if (rubber) setRubber(null);
    else if (tool !== 'select') setTool('select');
    else if (thread?.place === 'card') setThread(null);
    // a list opened over the frame goes before what is selected in it
    else if (inside && fly && (!layersStay || document.activeElement?.closest('[data-fly]'))) closeFly();
    else if (inside) {
      if (!frameEditor.current?.up()) void leaveFrame();
    } else if (version !== null) setVersion(null);
    else if (fly) closeFly();
    else if (rightOpen && history) closeRight();
    else if (rightOpen && thread) setThread(null);
    else if (rightOpen && tab !== 'props') closeRight();
    else if (focus) setFocus(false);
    else if (sel.length) setSel([]);
    else if (!isPage && !inline) close();
  };

  /** Undo or redo one step, and say so when what it changed is on another page. */
  const undoStep = (forward: boolean) => {
    hideMessage();
    const was = doc;
    if (!(forward ? ed.redo() : ed.undo()) || !was) return;
    const now = ed.current();
    const on = now && changedPages(was, now);
    const other = on && !on.includes(pageId ?? '') ? now.pages.find((p) => on.includes(p.id)) : undefined;
    if (other)
      say(`${forward ? 'Done again' : 'Undone'} on “${other.name}”.`, {
        label: 'Show it',
        run: () => {
          hideMessage();
          later.current.goPage(other.id);
        },
      });
  };

  // ---- keyboard ----
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (composing(e) || e.defaultPrevented) return;
      const typing = !!t.closest('input, textarea, select, [contenteditable=true]');
      // it leaves a field as well as a list or a bar
      if ((e.ctrlKey || e.metaKey) && e.key === 'F6' && rootRef.current?.contains(t)) {
        e.preventDefault();
        nextPart(e.shiftKey);
        return;
      }
      // a field that has its own use for Escape keeps it; one that has not lets it through
      // in a field where nothing is half typed, Undo is the editor's: the field has nothing to take back
      const undoes = (e.ctrlKey || e.metaKey) && !e.altKey && /^[zy]$/i.test(e.key);
      if (typing && e.key !== 'Escape' && !(undoes && t.matches('select, [type="checkbox"], [data-untyped]'))) return;
      // another canvas layer (the source editor, a dialog) is on top: its keys are its own
      if (Array.from(document.querySelectorAll('[data-canvas-layer]')).some((el) => el !== rootRef.current)) return;
      if (document.querySelector('[data-sketch-layer], [data-diagram-layer]')) return;
      // in a Docs page the rest of the app is beside the editor: keys pressed there are not the editor's
      if (isPage && t !== document.body && !rootRef.current?.contains(t)) return;
      if (menu && e.key !== 'Escape') return; // the keys of an open menu are its own
      const key = e.key.toLowerCase();
      const mod = e.ctrlKey || e.metaKey;
      if (version !== null && mod && ['z', 'y', 'd'].includes(key)) return e.preventDefault(); // it is only looked at
      if (key === ' ') {
        if (t.closest('button, a, [role="button"]')) return; // Space presses what has the focus
        e.preventDefault();
        setSpace(true);
        return;
      }
      if (mod && key === 'z') {
        e.preventDefault();
        undoStep(e.shiftKey);
        return;
      }
      if (mod && key === 'y') {
        e.preventDefault();
        undoStep(true);
        return;
      }
      if (e.shiftKey && !mod && !e.altKey && key === 'd') {
        setLook(look === 'dark' ? 'light' : 'dark');
        return;
      }
      const letter = e.code?.startsWith('Key') ? e.code.slice(3).toLowerCase() : key;
      const forFrame = mod
        ? !e.altKey && (['a', 'c', 'x', 'v', 'g'].includes(letter) || (e.shiftKey && ['h', 'l'].includes(letter)))
        : e.altKey && !e.shiftKey && ['a', 'h', 'd'].includes(letter);
      if (forFrame && inside) {
        if (tool === 'select' && frameEditor.current?.key(e)) e.preventDefault();
        else if (letter === 'a') e.preventDefault();
        if (letter === 'c' || letter === 'x') copiedFrames.current = null;
        return;
      }
      if (mod && !e.shiftKey && !e.altKey && canEdit && (letter === 'c' || letter === 'v')) {
        if (letter === 'c' && window.getSelection()?.toString()) return; // marked words are copied by the browser
        if (letter === 'c') copyFrames();
        else pasteFrames();
        return;
      }
      if (mod && key === 'a') {
        // the browser would mark every word of the editor
        if (t !== document.body || !isPage) e.preventDefault();
        if (canEdit && version === null && (t === planeRef.current || t === document.body) && tool === 'select')
          selectAll();
        return;
      }
      if (mod && key === 'f') {
        e.preventDefault();
        openFind();
        return;
      }
      if (inside && key !== 'escape') {
        // the keys of the frame that is open; none of them may reach the frame itself
        const elsewhereOnScreen =
          !!t.closest('[role="menu"], [data-fly], [data-right]') ||
          (key === 'enter' && !!t.closest('button, a, [role="button"]')) ||
          (key === 'tab' && t !== planeRef.current && t !== document.body);
        if (elsewhereOnScreen && (key === 'enter' || key === 'tab' || key.startsWith('arrow'))) return;
        if (key === '/' && !mod) return (e.preventDefault(), pressInsert());
        if (key === 't' && !mod && !e.altKey) return (e.preventDefault(), pickTool('label'));
        if (tool === 'select' && frameEditor.current?.key(e)) return e.preventDefault();
        if (key === 'e' && !mod && !e.shiftKey) return openCode(inside);
        if (key === 'tab' || (!mod && ['b', 'n', 'a', 't', 'delete', 'backspace', 'enter'].includes(key))) return;
        if (key.startsWith('arrow') || (mod && key === 'd')) return e.preventDefault();
      }
      if (mod && key === 'd') {
        e.preventDefault();
        void duplicate();
        return;
      }
      if (mod && (key === '=' || key === '+')) {
        e.preventDefault();
        zoomBy(1.25);
        return;
      }
      if (mod && key === '-') {
        e.preventDefault();
        zoomBy(0.8);
        return;
      }
      if (mod && key === '0') {
        e.preventDefault();
        fit();
        return;
      }
      if (mod) return;
      if (key === 'escape') {
        e.preventDefault();
        escape();
        return;
      }
      if (version !== null && !['?', 'f', 'm', '0', '1'].includes(key)) return; // an old version is only looked at
      if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
        e.preventDefault();
        const el = oneBoard && planeRef.current?.querySelector(`[data-item="${oneBoard.id}"]`);
        const r = (el || planeRef.current)?.getBoundingClientRect();
        if (r) {
          const at = menuAtPoint(Math.max(r.left, 0) + 40, Math.max(r.top, 0) + 40);
          if (oneBoard) frameMenu(at, oneBoard);
          else planeMenu(at);
        }
        return;
      }
      if (key === '?') return setKeys(true);
      if (key === 'f2' && oneBoard && canEdit) {
        e.preventDefault();
        return renameOnPlane(oneBoard);
      }
      if (key === '/' && canEdit) {
        e.preventDefault(); // some browsers search the page with it
        return pressInsert();
      }
      if (key === 'v') return pickTool('select');
      if (key === 'h') return pickTool('hand');
      if (key === 'b' && canEdit) return pickTool('board');
      if (key === 'n' && canEdit) return pickTool('note');
      if (key === 'a' && canEdit) return pickTool('arrow');
      if (key === 't' && canEdit) return pickTool('label');
      if (key === 'c' && canComment) return pickTool('comment');
      if (key === 'm') return setMap(showMap ? 'off' : 'on');
      if (key === 'f') return setFocus((v) => !v);
      if (key === 'p') return void present();
      if (key === 'i' && oneBoard?.kind === 'html') return setTryId((v) => (v === oneBoard.id ? null : oneBoard.id));
      if (key === 'e' && oneBoard) return canEnter(oneBoard) ? openCode(oneBoard.id) : editBoard(oneBoard.id);
      if (key === 'enter' && oneBoard) {
        if (t.closest('button, a, [role="button"]')) return; // Enter presses what has the focus
        return canEdit ? editBoard(oneBoard.id) : void present(oneBoard.id);
      }
      if (key === '0') return fit();
      if (key === '1') return wholeSize();
      if (key === '2' && sel.length) return fit(sel);
      // Tab steps through the frames while the plane has the focus; elsewhere it moves on as usual
      if (key === 'tab') {
        if (t !== planeRef.current && t !== document.body) return;
        const end = e.shiftKey ? ordered[0] : ordered[ordered.length - 1];
        const next =
          oneBoard && end?.id === oneBoard.id ? null : stepBoard(ordered, oneBoard?.id ?? null, e.shiftKey ? -1 : 1);
        // past the last frame Tab goes on to the tools, past the first one back to the bar above
        planeRef.current?.focus({ preventScroll: true });
        if (!next) return;
        e.preventDefault();
        setSel([next.id]);
        fit([next.id]);
        return;
      }
      if (key === 'delete' || key === 'backspace') {
        e.preventDefault();
        removeSelection();
        return;
      }
      if (!key.startsWith('arrow') || t.closest('[role="menu"], [data-fly], [data-right]')) return;
      const step = e.shiftKey ? 50 : 10;
      if (key === 'arrowleft') return (e.preventDefault(), nudge(-step, 0));
      if (key === 'arrowright') return (e.preventDefault(), nudge(step, 0));
      if (key === 'arrowup') return (e.preventDefault(), nudge(0, -step));
      if (key === 'arrowdown') return (e.preventDefault(), nudge(0, step));
    };
    const up = (e: KeyboardEvent) => {
      if (e.key === ' ') setSpace(false);
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
    // the handler reads current state on every key, so it is bound again on every render
  });

  // ---- rendering ----
  const z = view.zoom;
  const live = !isSnapshot(z);
  const pad = 300 / z;
  const viewRect = measured
    ? { x: view.x - pad, y: view.y - pad, w: win.w / z + pad * 2, h: win.h / z + pad * 2 }
    : null;
  const sx = (x: number) => (x - view.x) * z;
  const sy = (y: number) => (y - view.y) * z;
  // the dots keep a calm spacing on screen: when zoomed far out, every other (or every fourth) dot is dropped
  let dot = 20 * z;
  while (dot < 10) dot *= 2;
  const bg = { backgroundSize: `${dot}px ${dot}px`, backgroundPosition: `${-view.x * z}px ${-view.y * z}px` };
  const rootClass = `${styles.root} ${shell.shell} ${isPage ? styles.pageHost : styles.layer}`;

  // the layers of a frame that is only selected are read from its page
  const layersShown = canEdit && !focus && left !== 'hidden' && (standing ? fly !== 'deleted' : fly === 'layers');
  const layersOf = layersShown && oneBoard && (oneBoard.kind === 'html' || oneBoard.kind === 'empty') ? oneBoard : null;
  const layersRev = layersOf?.content?.rev ?? 0;
  const layersId = layersOf?.id;
  const reads = !!layersId && !inside;
  const [stillPage, setStillPage] = useState<{ id: string; doc: Document } | null>(null);
  useEffect(() => {
    if (!layersId || !reads) return;
    let on = true;
    store.load(layersId, layersRev).then(
      (f) => on && setStillPage({ id: layersId, doc: written(f.text) }),
      () => on && setStillPage(null),
    );
    return () => void (on = false);
  }, [layersId, layersRev, reads, store]);
  // the layer that was clicked before its frame was open
  useEffect(() => {
    const next = layerNext.current;
    if (!parts || !next) return;
    layerNext.current = null;
    if (parts.boardId !== next.board) return;
    const el = next.id === null ? parts.doc.body : parts.doc.querySelector(`[data-kb-id="${next.id}"]`);
    if (el) parts.api.select([el], true);
  }, [parts]);

  if (ed.status !== 'ready' || !doc || !canvas) {
    const opening = (
      <div
        className={rootClass}
        data-look={look}
        data-canvas-layer={isPage ? undefined : ''}
        data-testid="canvas-editor-loading"
      >
        <Opening
          state={ed.status === 'missing' ? 'missing' : ed.status === 'failed' ? 'failed' : 'loading'}
          canClose={!isPage}
          onRetry={ed.openAgain}
          onClose={() => onClose(null)}
        />
      </div>
    );
    return inline || isPage ? opening : createPortal(opening, document.body);
  }

  const empty = !pageBoards.length && !pageNotes.length && !pageLabels.length;
  const pages = orderedPages(doc.pages);
  const pageName = pages.find((p) => p.id === pageId)?.name ?? '';
  const looking = version !== null;
  const framesShown = standing || (flyOpen && fly === 'frames');
  const openCard = thread?.place === 'card' ? threads.find((t) => t.id === thread.id) : undefined;
  const openInPanel = thread?.place === 'panel' ? (threads.find((t) => t.id === thread.id) ?? null) : null;
  const barFor =
    oneBoard && !inside && sel.length === 1 && !drag.current?.moved && tryId !== oneBoard.id ? oneBoard : null;
  const oneNote = canEdit && sel.length === 1 ? pageNotes.find((n) => n.id === sel[0]) : undefined;
  const oneLabel = canEdit && sel.length === 1 ? pageLabels.find((l) => l.id === sel[0]) : undefined;
  const insideBoard = inside ? pageBoards.find((b) => b.id === inside) : undefined;
  const troubled = store.failed();
  // the insert list needs the height
  const shownMap = showMap && !focus && !empty && !inserting;
  const reorder = (list: 'pages' | 'boards', ids: string[]) =>
    ed.mutate((d) => {
      ids.forEach((id, i) => {
        const x = (d[list] as { id: string; order?: number }[]).find((q) => q.id === id);
        if (x) x.order = i;
      });
    });
  const ctx: ThreadContext = {
    canvasId,
    title: canvas.title,
    projectId: canvas.projectId,
    me,
    canComment,
    nameOf: (id) => (id ? (boardById(id)?.name ?? 'A deleted frame') : 'The canvas'),
    say,
    hideMessage,
    notes: pinNotes,
    setNotes: (id, notes) => setPinNotes((cur) => ({ ...cur, [id]: notes })),
    drafts,
    setDraft: (id, words) =>
      setDrafts((cur) => {
        const { [id]: _was, ...rest } = cur;
        return words === null ? rest : { ...rest, [id]: words };
      }),
  };
  /** Where a comment being written points, on the screen. */
  const draftSpot = (d: NonNullable<typeof pinDraft>) => {
    const b = d.boardId ? boardById(d.boardId) : undefined;
    return b ? { x: sx(b.x + d.x * b.w), y: sy(b.y + d.y * b.h) } : { x: sx(d.x), y: sy(d.y) };
  };
  const sendPin = () => {
    const d = pinDraft;
    if (!d || !pinText.trim() || pinBusy.current) return;
    pinBusy.current = true;
    void addThread(canvasId, {
      body: mentions.store(pinText.trim()),
      boardId: d.boardId,
      x: d.x,
      y: d.y,
      anchor: d.anchor,
      page: d.boardId ? undefined : d.page,
    })
      .then((t) => {
        dropDraft();
        setTool('select');
        setPinNotes((cur) => ({ ...cur, [t.id]: t.deliveries ?? [] }));
        void qc.invalidateQueries({ queryKey: canvasKeys.threads(canvasId) });
        setThread({ id: t.id, place: 'card' });
      })
      .catch((e: unknown) => fail('Could not send. Your words are still here', e))
      .finally(() => (pinBusy.current = false));
  };
  const showStyleFrames = async () => {
    const isStyles = (name: string) => ['design system', 'shared styles'].includes(name.trim().toLowerCase());
    const existing = doc.pages.find((p) => isStyles(p.name));
    if (existing && doc.boards.some((b) => b.page === existing.id)) return goPage(existing.id);
    const target = existing?.id ?? newId('p');
    const addTo = (d: typeof doc) => {
      if (d.pages.some((p) => p.id === target)) return;
      const last = Math.max(-1, ...orderedPages(d.pages).map((p, i) => p.order ?? i));
      d.pages.push({ id: target, name: 'Shared styles', order: last + 1, rev: undefined as unknown as number });
    };
    ed.mutate(addTo);
    try {
      if (!(await pageReady(target))) return;
      const made: { id: string; w: number; h: number; x: number; y: number }[] = [];
      for (const spec of buildDesignSystemFrames(canvasId)) {
        const file = new File([spec.html], 'index.html', { type: 'text/html' });
        const res = await addBoard(
          canvasId,
          { kind: 'html', name: spec.name, page: target, size: 'desktop', x: spec.x, y: spec.y },
          [{ file, path: 'index.html' }],
        );
        made.push({ id: res.board.id, w: spec.w, h: spec.h, x: spec.x, y: spec.y });
      }
      await qc.invalidateQueries({ queryKey: canvasKeys.one(canvasId) });
      ed.mutate((d) => {
        addTo(d);
        for (const c of made) {
          const b = d.boards.find((x) => x.id === c.id);
          if (b) Object.assign(b, { w: c.w, h: c.h, x: c.x, y: c.y, page: target });
        }
      });
      setReloadKey((k) => k + 1);
      goPage(target);
      say(`Added the page “Shared styles” with ${made.length} frames.`);
    } catch (e) {
      fail('Could not add the frames', e);
    }
  };

  // ---- the left panel ----
  const pagesList = (end?: ReactNode, tall = false) => (
    <PagesList
      pages={pages}
      boards={doc.boards}
      pageId={pageId}
      canEdit={canEdit}
      renaming={pageNaming}
      setRenaming={setPageNaming}
      onSelect={goPage}
      onAdd={addPage}
      onRename={(id, name) =>
        ed.mutate((d) => {
          const x = d.pages.find((q) => q.id === id);
          if (x) x.name = name;
        })
      }
      onReorder={(ids) => reorder('pages', ids)}
      onDelete={askDeletePage}
      onMenu={(at, entries, label, testId) => showMenu({ at, entries, label, testId })}
      end={end}
      tall={tall}
    />
  );
  const framesList = (
    <FramesList
      canvasId={canvasId}
      frames={ordered}
      all={doc.boards}
      pages={pages}
      selected={sel}
      comments={commentsByBoard}
      canEdit={canEdit}
      findAsked={findAsked}
      renaming={renaming?.at === 'list' ? renaming.id : null}
      setRenaming={(id) => setRenaming(id ? { id, at: 'list' } : null)}
      onPick={(ids, clicked) => {
        if (clicked.page === pageId) setSel(ids);
        else return orAsk(() => (toPage(clicked.page, ids), fitSoon([clicked.id])));
        fitSoon([clicked.id]);
      }}
      onOpen={(b) => (canEdit ? editBoard(b.id) : void present(b.id))}
      onRename={nameFrame}
      onReorder={(ids) => reorder('boards', ids)}
      onComments={(b) => {
        setSel([b.id]);
        setThread(null);
        openTab('comments');
        setOnlyFrame((n) => n + 1);
      }}
      onMenu={frameMenu}
      onNew={() => void doAddBoard('empty')}
    />
  );
  /** Bring a frame into sight, on whatever page it is. */
  const showFrame = (b: CanvasBoard) => {
    if (b.page !== pageId) return orAsk(() => (toPage(b.page, [b.id]), fitSoon([b.id])));
    setSel([b.id]);
    fitSoon([b.id]);
  };
  // a frame that has just been left is still told about until the next drawing
  const openParts =
    parts && parts.boardId === inside && parts.doc.defaultView && parts.sel.every((el) => el.isConnected)
      ? parts
      : null;
  const layersList = canEdit && (
    <LayersTree
      key={layersOf?.id}
      view={openParts}
      still={stillPage && stillPage.id === layersOf?.id ? stillPage.doc : null}
      frameName={layersOf?.name ?? null}
      renaming={layerNaming}
      onRenaming={setLayerNaming}
      onOpen={openLayer}
      onMenu={(at, entries, label, testId) => showMenu({ at, entries, label, testId })}
    />
  );
  const deletedList = (
    <RecentlyDeleted
      canvasId={canvasId}
      me={me}
      canEdit={canEdit}
      settle={saveAll}
      onRestored={onRestored}
      onCount={setDeletedCount}
      counted={deletedCount}
      onClose={closeFly}
      over={!standing}
    />
  );
  const keepOpen = (
    <button
      type="button"
      className={shell.mini}
      aria-label="Keep the panel open"
      data-hint="Keep open"
      onClick={() => {
        setLeft('open');
        setFly(null);
      }}
      data-testid="canvas-left-pin"
    >
      <ShellIcon name="panel" size={14} />
    </button>
  );
  const hideLeft = (
    <button
      type="button"
      className={shell.mini}
      aria-label="Hide panel"
      data-hint="Hide panel"
      onClick={() => {
        // one opened by hand in a small window folds to its icons again; the standing one of a wide window hides
        setLeft(left === 'open' && bodyW < (isPage ? WIDE_PAGE : WIDE_WINDOW) ? 'auto' : 'hidden');
        setFly(null);
      }}
      data-testid="canvas-left-hide"
    >
      <ShellIcon name="left" size={14} />
    </button>
  );
  const leftPanel = focus ? null : left === 'hidden' ? null : standing ? (
    <aside className={shell.left} aria-label="Pages and frames" data-ui data-testid="canvas-left">
      {fly === 'deleted' ? (
        deletedList
      ) : (
        <>
          {pagesList(hideLeft)}
          {framesList}
          {layersList}
        </>
      )}
      {canEdit && (
        <DeletedRow
          count={deletedCount}
          on={fly === 'deleted'}
          onOpen={() => setFly(fly === 'deleted' ? null : 'deleted')}
        />
      )}
    </aside>
  ) : (
    <>
      <Rail
        open={fly}
        canEdit={canEdit}
        pageName={pageName}
        deletedCount={deletedCount}
        onOpen={(l) => {
          setFindAsked(0);
          if (fly === l) closeFly();
          else setFly(l);
        }}
      />
      {fly && (
        <FlyOut
          key={fly}
          label={{ pages: 'Pages', frames: 'Frames', layers: 'Layers', deleted: 'Recently deleted' }[fly]}
          testId={fly === 'pages' ? 'canvas-page-menu' : `canvas-${fly}-list`}
          stays={layersStay}
          onClose={() => setFly(null)}
        >
          {fly === 'pages'
            ? pagesList(keepOpen, true)
            : fly === 'frames'
              ? framesList
              : fly === 'layers'
                ? layersList
                : deletedList}
        </FlyOut>
      )}
    </>
  );

  // ---- the plane ----
  const world = (
    <div
      className={planeStyles.world}
      style={{ transform: `translate(${-view.x * z}px, ${-view.y * z}px) scale(${z})` }}
    >
      <svg
        width="1"
        height="1"
        style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible', pointerEvents: 'none' }}
        aria-hidden="true"
      >
        <defs>
          {['cv-arrow', 'cv-arrow-on'].map((id) => (
            <marker
              key={id}
              id={id}
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path
                d="M0 0L10 5L0 10Z"
                style={{ fill: id === 'cv-arrow' ? 'var(--lk-text-muted)' : 'var(--lk-select)' }}
              />
            </marker>
          ))}
        </defs>
        {pageArrows.map((a) => {
          const from = rectOf(a.from);
          const to = rectOf(a.to);
          if (!from || !to) return null;
          const l = arrowLine(from, to);
          const on = sel.includes(a.id);
          return (
            <g key={a.id}>
              <line
                {...l}
                style={{ stroke: on ? 'var(--lk-select)' : 'var(--lk-text-muted)' }}
                strokeWidth={(on ? 3 : 2) / z}
                markerEnd={`url(#cv-arrow${on ? '-on' : ''})`}
              />
              <line
                {...l}
                stroke="transparent"
                strokeWidth={14 / z}
                style={{ pointerEvents: 'stroke', cursor: 'pointer' }}
                data-item={a.id}
                data-kind="arrow"
              />
            </g>
          );
        })}
        {rubber &&
          (() => {
            const from = rectOf(rubber.from);
            if (!from) return null;
            return (
              <line
                {...arrowLine(from, { x: rubber.to.x, y: rubber.to.y, w: 0, h: 0 })}
                style={{ stroke: 'var(--lk-select)' }}
                strokeWidth={2 / z}
                strokeDasharray={`${6 / z} ${4 / z}`}
              />
            );
          })()}
      </svg>
      {pageBoards.map((b) => {
        const inView =
          !viewRect || tryId === b.id || inside === b.id || intersects(viewRect, { x: b.x, y: b.y, w: b.w, h: b.h });
        return (
          <div
            key={b.id}
            className={planeStyles.frame}
            style={{
              left: b.x,
              top: b.y,
              width: b.w,
              height: b.h,
              opacity: inside && inside !== b.id ? 0.45 : undefined,
              // the hairline and the shadow keep their size on screen
              boxShadow: `0 0 0 ${1 / z}px rgba(60, 70, 62, 0.45), 0 ${6 / z}px ${18 / z}px rgba(0, 0, 0, 0.2)`,
            }}
          >
            <div
              className={planeStyles.body}
              data-item={b.id}
              data-kind="board"
              data-testid="canvas-board"
              data-hint={
                inside || tool !== 'select'
                  ? undefined
                  : canEnter(b)
                    ? // not over “… is editing”
                      ed.locks.some((l) => l.boardId === b.id && l.holder !== me)
                      ? undefined
                      : 'Double click to open'
                    : !canEdit
                      ? 'Double click to present'
                      : undefined
              }
              onPointerEnter={() => setPointed(b.id)}
              onPointerLeave={() => setPointed((p) => (p === b.id ? null : p))}
            >
              {inView && (
                <MemoFrame
                  canvasId={canvasId}
                  board={b}
                  scale={1}
                  live={live}
                  reloadKey={reloadKey}
                  interactive={tryId === b.id}
                  onLoaded={bumpFrames}
                  hideEmptyLabel
                />
              )}
              {/* the copy a person edits is put here, over the page itself */}
              <div data-copy-host={b.id} style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }} />
            </div>
          </div>
        );
      })}
      {canEdit &&
        pageBoards
          .filter((b) => b.fit)
          .map((b) => (
            <FitProbe
              key={`${b.id}-${b.content?.rev}`}
              canvasId={canvasId}
              board={b}
              onFit={(h) =>
                patchBoard(
                  b.id,
                  (x) => {
                    x.h = Math.max(LEAST.h, h);
                    x.fit = false;
                  },
                  { history: false },
                )
              }
            />
          ))}
      {pageNotes.map((n) => (
        <div
          key={n.id}
          className={`${planeStyles.note} ${sel.includes(n.id) ? planeStyles.noteOn : ''}`}
          style={{ left: n.x, top: n.y, width: n.w, height: n.h, background: NOTE_BG[n.color] }}
          data-item={n.id}
          data-kind="note"
          data-testid="canvas-note"
        >
          {editNote === n.id ? (
            <textarea
              className={planeStyles.noteEdit}
              defaultValue={n.text}
              autoFocus
              data-ui
              aria-label="Note text"
              maxLength={1000}
              onFocus={() => (opened.current = { text: n.text, rev: n.rev })}
              onBlur={(e) => {
                setEditNote(null);
                typed('notes', n, e.target.value);
              }}
              onKeyDown={(e) => {
                if (e.key !== 'Escape' || composing(e)) return;
                e.stopPropagation();
                e.currentTarget.blur();
              }}
            />
          ) : (
            n.text
          )}
          <span className={planeStyles.noteBy}>{n.by || 'U'}</span>
        </div>
      ))}
      {pageLabels.map((l) => (
        <div
          key={l.id}
          className={`${planeStyles.label} ${sel.includes(l.id) ? planeStyles.noteOn : ''}`}
          style={{ left: l.x, top: l.y, fontSize: l.size }}
          data-item={l.id}
          data-kind="label"
          data-testid="canvas-label"
        >
          {editLabel === l.id ? (
            <input
              className={planeStyles.labelEdit}
              defaultValue={l.text}
              autoFocus
              data-ui
              aria-label="Text"
              maxLength={200}
              onFocus={(e) => {
                opened.current = { text: l.text, rev: l.rev };
                e.target.select();
              }}
              style={{ fontSize: 'inherit', width: Math.max(80, l.text.length * l.size * 0.65) }}
              onBlur={(e) => {
                setEditLabel(null);
                typed('labels', l, e.target.value);
              }}
              onKeyDown={(e) => {
                if ((e.key !== 'Enter' && e.key !== 'Escape') || composing(e)) return;
                e.stopPropagation();
                e.currentTarget.blur();
              }}
            />
          ) : (
            l.text
          )}
        </div>
      ))}
    </div>
  );
  const frameMarks = (b: CanvasBoard) => {
    const selected = sel.includes(b.id) && !inside;
    const lock = lockOf(b.id);
    const lockedByOther = !!lock && lock.holder !== me;
    const bw = b.w * z;
    const bh = b.h * z;
    const naming = renaming?.at === 'plane' && renaming.id === b.id;
    const edge =
      tryId === b.id
        ? planeStyles.edgeTry
        : selected
          ? planeStyles.edgeOn
          : inside === b.id
            ? ''
            : pointed === b.id && !inside && tool === 'select'
              ? planeStyles.edgePointed
              : b.aiSavedBy
                ? planeStyles.edgeAi
                : '';
    return (
      <div
        key={b.id}
        className={planeStyles.mark}
        style={{
          left: sx(b.x),
          top: sy(b.y),
          width: bw,
          height: bh,
          opacity: inside && inside !== b.id ? 0.45 : undefined,
        }}
      >
        {inside !== b.id && (b.kind === 'empty' || (b.kind === 'html' && !b.content)) && (
          <div className={planeStyles.none} data-testid="board-empty-label">
            {bw >= 90 && bh >= 30 ? 'Empty frame' : ''}
          </div>
        )}
        {lockedByOther && (
          <div className={planeStyles.busy} data-testid="canvas-lock-ribbon">
            <ShellIcon name="pencil" size={12} /> {`${lock?.holder} is editing`}
          </div>
        )}
        {edge && <div className={`${planeStyles.edge} ${edge}`} />}
        {(bw >= 50 || selected || naming) && (
          <div
            className={`${planeStyles.title} ${naming ? planeStyles.titleEdit : ''}`}
            data-hint={b.name}
            data-hint-cut
            data-item={b.id}
            data-kind="board"
            data-frame-name
          >
            {naming ? (
              <NameField
                value={b.name}
                label="Frame name"
                className={planeStyles.nameEdit}
                testId="canvas-frame-name"
                onDone={(name) => {
                  setRenaming(null);
                  if (name) nameFrame(b.id, name);
                  planeRef.current?.focus({ preventScroll: true });
                }}
              />
            ) : (
              <span className={planeStyles.titleName} data-cut>
                {b.name}
              </span>
            )}
            {bw >= 150 && !naming && <span className={planeStyles.titleSize}>{sizeOf(b)}</span>}
            {b.aiSavedBy && (bw >= 180 || selected) && !naming && (
              <span
                className={planeStyles.ai}
                data-hint={`${b.aiSavedBy} changed this frame`}
                data-testid="canvas-ai-chip"
              >
                {b.aiSavedBy}
              </span>
            )}
          </div>
        )}
        {/* on a frame a few letters wide the number would stand on the frame beside it */}
        {framesShown && bw >= 60 && (
          <span className={planeStyles.order} data-testid="canvas-order-badge">
            {ordered.findIndex((o) => o.id === b.id) + 1}
          </span>
        )}
        {selected &&
          canEdit &&
          tryId !== b.id &&
          HANDLES.map((h) => (
            <span
              key={h}
              className={planeStyles.handle}
              data-handle={h}
              data-board={b.id}
              style={{
                left: (h.includes('w') ? 0 : h.includes('e') ? bw : bw / 2) - 4.5,
                top: (h.includes('n') ? 0 : h.includes('s') ? bh : bh / 2) - 4.5,
                cursor: `${h}-resize`,
              }}
            />
          ))}
        {resizing === b.id && (
          <span className={`${shell.badge} ${planeStyles.sizeBadge}`} data-testid="canvas-size-badge">
            {sizeOf(b)}
          </span>
        )}
        {tryId === b.id && (
          <div
            className={`${shell.float} ${planeStyles.trying}`}
            // a frame taller than the window still shows how to stop
            style={{ left: Math.max(0, 8 - sx(b.x)), top: Math.min(bh + 8, win.h - 130 - sy(b.y)) }}
            data-ui
          >
            <span className={shell.aboveWord}>Trying it</span>
            <button
              type="button"
              className={`${shell.btn} ${shell.small}`}
              onClick={() => setTryId(null)}
              data-testid="canvas-try-stop"
            >
              Stop
            </button>
          </div>
        )}
        <BoardAnnotator
          boardW={b.w}
          boardH={b.h}
          viewW={bw}
          viewH={bh}
          getIframe={() => frameOf(b.id)}
          threads={threads.filter((t) => t.boardId === b.id && (t.status === 'open' || thread?.id === t.id))}
          selectedThreadId={thread?.id ?? null}
          onSelectThread={(id) => pickPin(id)}
          drawMode={tool === 'comment' && canComment ? commentMode : null}
          onCreate={(ann) => {
            if (pinDraft && pinText.trim()) return orAsk(() => undefined);
            setThread(null);
            setPinDraft({
              boardId: b.id,
              x: ann.x,
              y: ann.y,
              page: b.page,
              anchor: ann.anchor,
            });
            setPinText('');
          }}
        />
      </div>
    );
  };
  const pickPin = (id: string | null) => {
    if (pinDraft && pinText.trim()) return orAsk(() => id && showThread(id, 'card'));
    setPinDraft(null);
    if (!id) return setThread(null);
    openThread(id);
  };
  /** Whether enough of a frame shows beside the panels for a bar or a notice over it to be read as its own. */
  const inSight = (b: Rect) => {
    const w = Math.min(sx(b.x + b.w), freeW) - Math.max(sx(b.x), 0);
    const h = Math.min(sy(b.y + b.h), win.h) - Math.max(sy(b.y), 0);
    return w >= Math.min(60, b.w * z) && h >= Math.min(40, b.h * z);
  };
  const noticeRoom = (left: number) => {
    const overMap = shownMap && left < MAP.w + 32;
    return { w: freeW, h: win.h - (overMap ? (narrow ? 110 : 46) : 0) };
  };
  const overPlane = (
    <div className={planeStyles.over}>
      {guides.map((g, i) => (
        <div
          key={i}
          className={planeStyles.guide}
          style={
            g.axis === 'x'
              ? { left: sx(g.at), top: 0, bottom: 0, width: 1 }
              : { top: sy(g.at), left: 0, right: 0, height: 1 }
          }
        />
      ))}
      {marquee && (
        <div
          className={planeStyles.box}
          style={{ left: sx(marquee.x), top: sy(marquee.y), width: marquee.w * z, height: marquee.h * z }}
        />
      )}
      {pageArrows.map((a) => {
        const from = rectOf(a.from);
        const to = rectOf(a.to);
        if (!a.label || !from || !to) return null;
        const l = arrowLine(from, to);
        return (
          <span
            key={a.id}
            className={planeStyles.arrowWord}
            style={{ left: sx((l.x1 + l.x2) / 2), top: sy((l.y1 + l.y2) / 2), pointerEvents: 'auto' }}
            data-item={a.id}
            data-kind="arrow"
          >
            {a.label}
          </span>
        );
      })}
      {otherMarks
        .filter((m) => m.page === pageId)
        .map((m, i) => (
          <div
            key={i}
            className={planeStyles.marked}
            style={{ left: sx(m.x) - 2, top: sy(m.y) - 2, width: m.width * z + 4, height: m.height * z + 4 }}
            data-testid="other-marked"
          />
        ))}
      {insideBoard && (
        <FrameGuard
          key={insideBoard.id}
          onFault={() => {
            void leaveFrame();
            say('Something went wrong in this frame. What you changed before is kept. Open it again to go on.');
          }}
        >
          <FrameEditor
            key={insideBoard.id}
            handle={frameEditor}
            canvasId={canvasId}
            board={insideBoard}
            store={store}
            limitBytes={canvas.limits.boardBytes}
            at={{ left: sx(insideBoard.x), top: sy(insideBoard.y) }}
            zoom={z}
            room={{ w: freeW, h: win.h }}
            clear={{
              left: chips.current?.offsetWidth ? chips.current.offsetWidth + 24 : 8,
              right: hiddenTab && !rightOpen ? 140 : 8,
              height: 62,
            }}
            passive={tool !== 'select' || space}
            entering={entering}
            host={() => planeRef.current?.querySelector<HTMLElement>(`[data-copy-host="${insideBoard.id}"]`) ?? null}
            record={ed.recordFrame}
            components={components}
            onSaveComponent={askSave}
            merge={ed.mergeFrame}
            settle={ed.settleFrame}
            onLost={() =>
              toast.error('A picture was left out', 'You went on while it was still being added. Add it again.')
            }
            undoTo={(tag) => {
              hideMessage();
              ed.undoFrameTo(insideBoard.id, tag);
            }}
            onPress={() => {
              if (pinDraft && pinText.trim()) {
                window.setTimeout(() => orAsk(() => undefined), 0);
                return false;
              }
              setPinDraft(null);
              setThread((t) => (t?.place === 'card' ? null : t));
              planeRef.current?.focus({ preventScroll: true });
              return true;
            }}
            onPan={(dx, dy) => setView((v) => ({ ...v, x: v.x - dx / v.zoom, y: v.y - dy / v.zoom }))}
            onMenu={(at, entries, label, testId) => showMenu({ at, entries, label, testId })}
            inserting={inserting}
            onInserting={(open, press) => (open ? setInserting(true) : closeInsert(press))}
            onBlank={setBlankFrame}
            onGlide={glideBy}
            texts={() => ed.frameTexts(insideBoard.id)}
            onComment={
              canComment
                ? (x, y) =>
                    orAsk(() => {
                      setThread(null);
                      setPinText('');
                      setPinDraft({
                        boardId: insideBoard.id,
                        x: Math.min(1, Math.max(0, x)),
                        y: Math.min(1, Math.max(0, y)),
                        page: insideBoard.page,
                        anchor: anchorFor(insideBoard, x, y),
                      });
                    })
                : undefined
            }
            onLeave={() => void leaveFrame()}
            onParts={setParts}
            onRename={renameLayer}
            onColour={() => {
              openProps();
              setAskColour((n) => n + 1);
            }}
            onFail={(e) => {
              void leaveFrame();
              fail('Could not open the frame', e);
            }}
            say={say}
          />
        </FrameGuard>
      )}
      {insideBoard && openParts && !looking && (
        <LinkMarks
          view={openParts}
          doc={doc}
          deleted={deletedEntries}
          board={insideBoard}
          boxOf={(b) => ({ left: sx(b.x), top: sy(b.y), width: b.w * z, height: b.h * z })}
          zoom={z}
          onShow={showFrame}
        />
      )}
      {pageBoards.map(frameMarks)}
      {canEdit &&
        !looking &&
        pageBoards.map((b) => {
          if (!b.aiChanged) return null;
          const at = { left: sx(b.x), top: sy(b.y), width: b.w * z, height: b.h * z };
          if (!inSight(b)) return null;
          return (
            <AiNotice
              key={b.id}
              style={noticeAt(at, noticeRoom(at.left))}
              onSee={() => setComparing(b.id)}
              onDismiss={() => dismissNotice(b.id)}
            />
          );
        })}
      {threads
        .filter((t) => !t.boardId && (t.page === pageId || !t.page) && (t.status === 'open' || thread?.id === t.id))
        .map((t) => (
          <button
            key={t.id}
            type="button"
            className={`${styles.pin} ${thread?.id === t.id ? styles.pinOn : ''} ${t.status === 'resolved' ? styles.pinResolved : ''}`}
            style={{ left: sx(t.x), top: sy(t.y), pointerEvents: 'auto' }}
            data-ui
            data-pin={t.id}
            onClick={() => pickPin(t.id)}
            aria-label={`Comment ${t.number}`}
          >
            {t.number}
          </button>
        ))}
      {barFor && !looking && inSight(barFor) && (
        <FloatBar
          at={{ left: sx(barFor.x), top: sy(barFor.y) - 22 }}
          under={sy(barFor.y)}
          room={freeW}
          label={`Frame ${barFor.name}`}
          testId="canvas-frame-bar"
        >
          {canComment && (
            <button
              type="button"
              className={shell.btn}
              onClick={() => commentOn(barFor)}
              data-testid="canvas-board-comment"
            >
              Comment
            </button>
          )}
          {canEdit && (
            <>
              <button type="button" className={shell.btn} onClick={() => void duplicate([barFor])}>
                Duplicate
              </button>
              <button type="button" className={shell.btn} onClick={() => removeSelection([barFor.id])}>
                Delete
              </button>
            </>
          )}
          <button
            type="button"
            className={`${shell.btn} ${shell.icon}`}
            aria-label="More for this frame"
            aria-haspopup="menu"
            data-hint="More"
            data-hint-side="top"
            onClick={(e) => frameMenu(menuAt(e.currentTarget), barFor)}
            data-testid="canvas-board-menu-btn"
          >
            <ShellIcon name="more" />
          </button>
        </FloatBar>
      )}
      {oneNote && !editNote && (
        <FloatBar
          at={{ left: sx(oneNote.x), top: sy(oneNote.y) }}
          under={sy(oneNote.y + oneNote.h)}
          room={freeW}
          label="Note colour"
        >
          <span style={{ display: 'inline-flex', gap: 8, padding: 4 }}>
            {COLORS.map((c) => (
              <button
                key={c}
                type="button"
                className={planeStyles.dot}
                aria-label={`Note colour ${c}`}
                aria-pressed={oneNote.color === c}
                style={{ background: NOTE_BG[c] }}
                onClick={() => {
                  noteColor.current = c;
                  ed.mutate((d) => {
                    const n = d.notes.find((q) => q.id === oneNote.id);
                    if (n) n.color = c;
                  });
                }}
              />
            ))}
          </span>
        </FloatBar>
      )}
      {oneLabel && !editLabel && (
        <FloatBar
          at={{ left: sx(oneLabel.x), top: sy(oneLabel.y) }}
          under={sy(oneLabel.y + oneLabel.size * 1.4)}
          room={freeW}
          label="Text size"
        >
          {LABEL_SIZES.map(({ id, label, size: s }) => (
            <button
              key={id}
              type="button"
              className={`${shell.btn} ${shell.small} ${oneLabel.size === s ? shell.on : ''}`}
              aria-label={`Text size ${label.toLowerCase()}`}
              aria-pressed={oneLabel.size === s}
              onClick={() =>
                ed.mutate((d) => {
                  const l = d.labels.find((q) => q.id === oneLabel.id);
                  if (l) l.size = s;
                })
              }
            >
              {label}
            </button>
          ))}
        </FloatBar>
      )}
    </div>
  );
  /** The thing under the pointer: the plane holds the pointer after a press, so its events do not name it. */
  const under = (e: React.MouseEvent) => {
    const first = (e.target as HTMLElement).closest<HTMLElement>('[data-item]');
    if (first) return first;
    for (const el of document.elementsFromPoint?.(e.clientX, e.clientY) ?? []) {
      const item = el.closest<HTMLElement>('[data-item]');
      if (item) return item;
    }
    return null;
  };
  const planeClass = `${planeStyles.plane} ${
    tool === 'hand' || space
      ? panning
        ? planeStyles.grab
        : planeStyles.hand
      : tool !== 'select'
        ? planeStyles.cross
        : ''
  }`;
  const plane = (
    <div
      ref={planeRef}
      className={planeClass}
      style={bg}
      tabIndex={0}
      role="application"
      aria-label={`The plane of the page ${pageName}`}
      data-testid="canvas-plane"
      data-zoom={z.toFixed(3)}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onDoubleClick={(e) => {
        if ((e.target as HTMLElement).closest('[data-ui]')) return;
        const el = under(e);
        const id = el?.dataset.item;
        if (!el || !id || tool !== 'select') return;
        const kind = el.dataset.kind;
        if (kind === 'board') {
          if (!canEdit) void present(id);
          else if (el.dataset.frameName !== undefined) setRenaming({ id, at: 'plane' });
          else if (boardById(id)?.kind === 'image') fit([id]);
          else editBoard(id);
        } else if (!canEdit) return;
        else if (kind === 'note') setEditNote(id);
        else if (kind === 'label') setEditLabel(id);
        else if (kind === 'arrow') setAsking({ what: 'arrow', id });
      }}
      onContextMenu={(e) => {
        if ((e.target as HTMLElement).closest('[data-ui]')) return;
        e.preventDefault();
        if (looking) return;
        const el = under(e);
        const b = el?.dataset.kind === 'board' ? boardById(el.dataset.item as string) : undefined;
        const at = menuAtPoint(e.clientX, e.clientY);
        if (b) frameMenu(at, b);
        else planeMenu(at);
      }}
      onDragOver={(e) => {
        if (canEdit && Array.from(e.dataTransfer.types).includes('Files')) {
          e.preventDefault();
          // over the open frame a picture goes into it; anywhere else files become frames
          setDropping(!frameEditor.current?.over(e));
        }
      }}
      onDragLeave={(e) => {
        if (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)) return;
        setDropping(false);
        frameEditor.current?.over(null);
      }}
      onDrop={(e) => {
        if (!canEdit) return;
        e.preventDefault();
        setDropping(false);
        const files = Array.from(e.dataTransfer.files);
        frameEditor.current?.over(null);
        if (files.length && !frameEditor.current?.drop(files, e)) void importDropped(files);
      }}
    >
      {world}
      {overPlane}
      {dropping && (
        <div className={planeStyles.drop} data-testid="canvas-drop-veil">
          Drop to add frames
        </div>
      )}
      {empty && !busy && !looking && (
        <EmptyCard
          canEdit={canEdit}
          whole={!doc.boards.length}
          focus={!pageNaming}
          onAdd={() => void newFrame()}
          onFiles={() => fileInput.current?.click()}
        />
      )}
    </div>
  );

  // ---- the right panel ----
  const rightPanel = rightOpen && (
    <aside
      className={shell.right}
      aria-label={
        history ? 'History' : tab === 'design' ? 'Shared styles' : tab === 'props' ? 'Properties' : 'Comments'
      }
      data-ui
      data-right
      data-testid="canvas-right"
    >
      {history ? (
        <>
          <div className={shell.rightHead}>
            <ShellIcon name="history" size={16} />
            History
            <span className={shell.grow} />
            <button
              type="button"
              className={shell.mini}
              aria-label="Close history"
              data-hint="Close"
              onClick={closeRight}
              data-testid="canvas-history-close"
            >
              <ShellIcon name="close" size={14} />
            </button>
          </div>
          <div className={shell.pane}>
            <HistoryPanel
              canvasId={canvasId}
              canEdit={canEdit}
              version={version}
              onVersion={setVersion}
              onRestored={() => {
                setVersion(null);
                void reload();
              }}
              settle={saveAll}
              frameName={(id) => boardById(id)?.name ?? 'a frame'}
              say={say}
              hideMessage={hideMessage}
            />
          </div>
        </>
      ) : (
        <>
          <div className={shell.tabs} role="tablist" aria-label="Panel">
            {canEdit && (
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'props'}
                aria-disabled={!target}
                className={`${shell.tab} ${tab === 'props' ? shell.tabOn : ''}`}
                data-hint={target ? undefined : 'Select something first'}
                onClick={() => target && openProps()}
                data-testid="canvas-tab-properties"
              >
                Properties
              </button>
            )}
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'comments'}
              className={`${shell.tab} ${tab === 'comments' ? shell.tabOn : ''}`}
              onClick={() => openTab('comments')}
              data-testid="canvas-tab-comments"
            >
              Comments
              {!!openOnPage && <span>{openOnPage}</span>}
            </button>
            {canEdit && (
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'design'}
                className={`${shell.tab} ${tab === 'design' ? shell.tabOn : ''}`}
                onClick={() => openTab('design')}
                data-testid="canvas-tab-design-system"
              >
                Shared styles
              </button>
            )}
            <span className={shell.grow} />
            <button
              type="button"
              className={shell.mini}
              aria-label="Hide panel"
              data-hint="Hide panel"
              onClick={() => {
                setParked(tab ?? 'comments');
                setHidWith(tab === 'props' ? null : sel.join(' '));
                setPropsAsked(false);
                setTab(null);
              }}
              data-testid="canvas-right-hide"
            >
              <ShellIcon name="right" size={14} />
            </button>
          </div>
          <div className={shell.pane} role="tabpanel">
            {tab === 'props' && target ? (
              <FrameGuard
                key={`${target.item.id} ${inside === target.item.id}`}
                onFault={() => {
                  void leaveFrame();
                  setSel([]);
                  say('Something went wrong here. What you changed before is kept. Select it again to go on.');
                }}
              >
                <PropertiesTab
                  target={target}
                  view={openParts}
                  least={LEAST}
                  most={MOST}
                  frame={target.kind === 'board' ? frameActions(target.item) : frameActions({} as CanvasBoard)}
                  nameOf={(id) => boardById(id)?.name ?? (doc.notes.some((n) => n.id === id) ? 'A note' : 'A frame')}
                  onPatch={patchTarget}
                  onDelete={() => removeSelection()}
                  tokens={shared.tokens}
                  elsewhere={(name, props) => shared.elsewhere(inside, name, props)}
                  onMarkOthers={markOthers}
                  onChangeAll={changeAll}
                  onShare={shareColour}
                  onCode={() => inside && openCode(inside)}
                  askColour={askColour}
                  links={{
                    doc,
                    deleted: deletedEntries,
                    showMenu: (at, entries, label, testId) => showMenu({ at, entries, label, testId }),
                    bringBack: (entryId, name) => void reviveFrame(entryId, name),
                    say,
                  }}
                />
              </FrameGuard>
            ) : tab === 'design' ? (
              <DesignSystemPanel
                key={stylesKey}
                canvasId={canvasId}
                projectId={canvas.projectId}
                canEdit={canEdit}
                hasSpecPage={doc.pages.some(
                  (p) =>
                    ['design system', 'shared styles'].includes(p.name.trim().toLowerCase()) &&
                    doc.boards.some((b) => b.page === p.id),
                )}
                onOpenSpecPage={showStyleFrames}
                onLiveTokens={shared.show}
                onSaved={(_ds, needsReload) => {
                  if (needsReload) setReloadKey((k) => k + 1);
                }}
                onMenu={(at, entries, label, testId) => showMenu({ at, entries, label, testId })}
                library={library}
                selection={picked}
                copies={copies}
                onSaveAsComponent={askSave}
                canInsert={!!inside || !!oneBoard}
                onInsert={insertComponent}
                onDrag={(tag, at) => frameEditor.current?.dragThing(`component:${tag}`, at)}
                onDrop={(tag, at) => frameEditor.current?.dropThing(`component:${tag}`, at)}
                onUpdateCopies={askUpdate}
              />
            ) : (
              <CommentsTab
                threads={threads}
                boardId={oneBoard?.id ?? null}
                onlyFrame={onlyFrame}
                openThread={openInPanel}
                selected={thread?.id ?? null}
                onOpen={openThread}
                onAddComment={() => pickTool('comment')}
                loading={threadsQ.isLoading}
                ctx={ctx}
              />
            )}
          </div>
        </>
      )}
    </aside>
  );

  const sized = asking?.what === 'size' ? boardById(asking.id) : undefined;
  const arrow = asking?.what === 'arrow' ? doc.arrows.find((a) => a.id === asking.id) : undefined;
  const pagesState = store.state();
  const sending = pagesState === 'saving' || shared.saving || library.state === 'saving';
  const saved =
    ed.save === 'saving' || (sending && ed.save === 'idle' && !ed.conflict)
      ? 'Saving…'
      : pagesState === 'failed' || ed.draftKept || ed.conflict || ed.save !== 'idle'
        ? 'Kept on this computer'
        : library.state === 'unsaved'
          ? 'Not saved'
          : 'Saved';

  const allFrames = (
    <div className={shell.float}>
      <button
        type="button"
        className={shell.btn}
        onClick={() => {
          void leaveFrame();
          planeRef.current?.focus({ preventScroll: true });
        }}
        data-testid="canvas-all-frames"
      >
        <ShellIcon name="left" size={14} /> All frames
      </button>
    </div>
  );
  /** Why the page of a frame could not be saved, and what can be done. */
  const pageTrouble = (id: string, failure: CanvasFailure) => {
    const name = boardById(id)?.name ?? 'this frame';
    const tryAgain = (rev?: number) => () =>
      void store.retry(id, rev).then((ok) => {
        // the person is not in the frame any more: others may change it again
        if (ok && insideRef.current !== id) void store.leave(id);
      });
    const giveUp = () => {
      store.forget(id);
      void leaveFrame();
      void reload();
    };
    if (failure.code === 'board_conflict')
      return (
        <Trouble
          title={`${failure.latestAuthor ?? 'Someone'} changed “${name}” too`}
          testId="canvas-frame-conflict"
          actions={[
            { label: 'Keep mine', main: true, run: tryAgain(failure.latestRev ?? undefined) },
            { label: 'Use theirs', run: giveUp, testId: 'canvas-frame-theirs' },
          ]}
        >
          <p>
            Your changes are kept on this computer. Keep yours, and theirs stays in “Earlier versions of this frame”, or
            use theirs.
          </p>
        </Trouble>
      );
    const held = failure.code === 'board_locked';
    return (
      <Trouble
        title={held ? `${failure.holder ?? 'Someone'} is editing “${name}”` : `Could not save “${name}”`}
        testId="canvas-frame-failed"
        actions={[
          { label: 'Try again', main: true, run: tryAgain() },
          ...(held ? [{ label: 'Drop my changes', run: giveUp }] : []),
        ]}
      >
        <p>
          Your changes are kept on this computer.{' '}
          {held ? 'Try again when they finish.' : 'Try again when the connection is back.'}
        </p>
        {!held && !TRADE_WORDS.test(failure.message) && failure.code !== 'offline' && <p>{failure.message}</p>}
      </Trouble>
    );
  };

  const content = (
    <SayContext.Provider value={say}>
      <div
        ref={rootRef}
        className={rootClass}
        style={hidden ? { display: 'none' } : undefined}
        role="dialog"
        aria-modal={!isPage && !inline}
        aria-label={`Canvas ${canvas.title}`}
        data-look={look}
        onPointerDownCapture={() => (rootRef.current!.dataset.by = 'pointer')}
        onKeyDownCapture={(e) => e.key === 'Tab' && (rootRef.current!.dataset.by = 'keys')}
        data-testid="canvas-editor"
        data-canvas-editor
        data-canvas-layer={isPage ? undefined : ''}
      >
        {!focus && (
          <TopBar
            title={canvas.title}
            onTitle={renameCanvas}
            where={
              where ??
              (request.ownerLabel
                ? `in ${request.ownerLabel}`
                : canvas.ownerKind === 'page'
                  ? 'in Docs'
                  : `in ${canvas.ownerKind} ${canvas.ownerId.slice(0, 12)}`)
            }
            pageName={!standing && pages.length > 1 ? pageName : null}
            onPages={openPages}
            moreOpen={menu?.testId === 'canvas-more-menu'}
            saved={saved}
            canEdit={canEdit}
            isPage={isPage}
            inline={inline}
            canUndo={!looking && ed.canUndo()}
            canRedo={!looking && ed.canRedo()}
            onUndo={() => undoStep(false)}
            onRedo={() => undoStep(true)}
            history={history}
            onHistory={() => {
              if (history) return closeRight();
              void saveAll();
              setHistory(true);
            }}
            comments={rightOpen && !history && tab === 'comments'}
            openComments={openOnPage}
            onComments={() => {
              if (rightOpen && !history && tab === 'comments') closeRight();
              else openTab('comments');
            }}
            onPresent={() => void present()}
            onMore={moreMenu}
            onShare={() => copy(canvasMarkdown(canvas))}
            onDone={() => leaveOrAsk(() => void done())}
            onClose={close}
            busy={busy}
          />
        )}
        <div className={shell.body} ref={bodyRef}>
          {leftPanel}
          <div className={shell.stage}>
            {plane}
            {looking && (
              <VersionPreview
                canvasId={canvasId}
                version={version}
                pageId={pageId}
                room={freeW}
                onBack={() => setVersion(null)}
              />
            )}
            <div
              className={`${shell.chrome} ${rightOpen ? shell.chromeSide : ''} ${troubled || ed.conflict || ed.save === 'error' || ed.save === 'offline' ? shell.chromeOver : ''} ${!inside && sel.length === 1 ? shell.chromeLow : ''}`}
            >
              {focus ? (
                <div ref={chips} className={shell.chips} data-ui>
                  {inside && allFrames}
                  <div className={shell.float}>
                    <button
                      type="button"
                      className={shell.btn}
                      onClick={() => setFocus(false)}
                      data-testid="canvas-leave-focus"
                    >
                      <ShellIcon name="close" size={14} /> Leave focus <span className={shell.hintKey}>F</span>
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {(left === 'hidden' || inside) && !looking && (
                    <div ref={chips} className={shell.chips} data-ui>
                      {inside && allFrames}
                      {left === 'hidden' && (
                        <div className={shell.float}>
                          <button
                            type="button"
                            className={shell.btn}
                            aria-label="Show panel: pages and frames"
                            onClick={() => setLeft('auto')}
                            data-testid="canvas-left-show"
                          >
                            <ShellIcon name="panel" size={14} /> Show panel
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                  {hiddenTab && !rightOpen && !looking && (
                    <div className={`${shell.float} ${shell.showRight}`} data-ui>
                      <button
                        type="button"
                        className={shell.btn}
                        aria-label={`Show panel: ${hiddenTab === 'props' ? 'Properties' : hiddenTab === 'design' ? 'Shared styles' : 'Comments'}`}
                        onClick={() => {
                          if (hiddenTab === 'props') return openProps();
                          openTab(hiddenTab);
                          setParked(`kept-${hiddenTab}`);
                        }}
                        data-testid="canvas-right-show"
                      >
                        <ShellIcon name="panel" size={14} /> Show panel
                      </button>
                    </div>
                  )}
                </>
              )}
              {!looking && ed.conflict && (
                <Trouble
                  title={`${ed.conflict.author} saved a newer version`}
                  testId="canvas-conflict"
                  actions={[
                    { label: 'Save as copy', main: true, run: () => void saveCopyOfCanvas() },
                    { label: 'Load theirs', run: () => void ed.loadTheirs(), testId: 'canvas-load-theirs' },
                    { label: 'Replace theirs', run: () => void ed.keepMine() },
                  ]}
                >
                  <p>
                    You both changed the same frame or note. Your changes are kept on this computer: save yours as a
                    copy of the canvas, or load theirs.
                  </p>
                </Trouble>
              )}
              {!looking && !ed.conflict && (ed.save === 'error' || ed.save === 'offline') && (
                <Trouble
                  title="Could not save"
                  testId="canvas-save-failed"
                  actions={[{ label: 'Try again', main: true, run: ed.retry }]}
                >
                  <p>Your changes are kept on this computer. They are saved when the connection is back.</p>
                  {ed.save === 'error' && ed.failure && !TRADE_WORDS.test(ed.failure) && <p>{ed.failure}</p>}
                </Trouble>
              )}
              {!looking &&
                !ed.conflict &&
                ed.save !== 'error' &&
                ed.save !== 'offline' &&
                troubled?.failure &&
                pageTrouble(troubled.boardId, troubled.failure)}
              {!canEdit && !looking && !focus && left !== 'hidden' && !seenViewOnly && (
                <div className={shell.banner} role="status" data-ui data-testid="canvas-view-only-line">
                  <ShellIcon name="info" />
                  {canComment
                    ? 'You can look and comment. You cannot change this canvas.'
                    : 'You can look. You cannot change this canvas.'}
                  <button
                    type="button"
                    className={shell.mini}
                    style={{ color: 'inherit' }}
                    aria-label="Hide this line"
                    onClick={() => setSeenViewOnly(true)}
                  >
                    <ShellIcon name="close" size={14} />
                  </button>
                </div>
              )}
              {shownMap && !looking && (
                <MiniMap
                  frames={pageBoards}
                  notes={pageNotes}
                  view={view}
                  size={{ w: freeW, h: win.h }}
                  onCentre={(x, y) => setView((v) => ({ ...v, x: x - freeW / 2 / v.zoom, y: y - win.h / 2 / v.zoom }))}
                />
              )}
              {!looking && (
                <>
                  <ZoomBox zoom={z} onBy={zoomBy} onWhole={wholeSize} onFit={() => fit()} />
                  <ToolBar
                    tool={tool}
                    onTool={pickTool}
                    canEdit={canEdit}
                    canComment={canComment}
                    way={commentMode}
                    writing={!!pinDraft}
                    onWay={setCommentMode}
                    canSketch={sketchApi.available}
                    canDiagram={!!diagrams && !!canvas.projectId}
                    onAdd={addFrom}
                    inside={!!inside}
                    inserting={inserting}
                    onInsert={pressInsert}
                    tip={blankFrame && !!inside && !message}
                    first={askFrame && !inside ? () => void newFrame() : undefined}
                  />
                </>
              )}
            </div>
            {pinDraft && !looking && (
              <BesidePin
                plane={planeRef}
                pin={draftSpot(pinDraft)}
                room={{ w: freeW, h: win.h - 72 }}
                width={340}
                label="New comment"
                testId="canvas-pin-draft"
              >
                <CanvasCommentComposer
                  compact
                  autoFocus
                  value={pinText}
                  onChange={setPinText}
                  projectId={canvas.projectId}
                  members={mentions.suggest}
                  placeholder="Write a comment…"
                  submitLabel="Comment"
                  testId="canvas-pin-input"
                  onCancel={closeDraft}
                  onSubmit={sendPin}
                />
              </BesidePin>
            )}
            {openCard && !looking && (
              <BesidePin
                key={openCard.id}
                plane={planeRef}
                pin={openCard.id}
                room={{ w: freeW, h: win.h - 72 }}
                label={`Comment ${openCard.number}`}
              >
                <ThreadView t={openCard} place="card" ctx={ctx} onClose={() => setThread(null)} />
              </BesidePin>
            )}
            {rightPanel}
          </div>
        </div>
        <HintLayer root={rootRef} />
        {menu && (
          <PopMenu
            key={`${menu.testId} ${menu.at.left} ${menu.at.top}`}
            at={menu.at}
            entries={menu.entries}
            label={menu.label}
            testId={menu.testId}
            onClose={() => setMenu(null)}
          />
        )}
        <input
          ref={fileInput}
          type="file"
          hidden
          multiple
          accept=".html,.htm,.zip,.png,.jpg,.jpeg,.gif,.webp,.svg,.drawio,.sketch,.json"
          data-testid="canvas-file-input"
          onChange={(e) => {
            const f = Array.from(e.target.files ?? []);
            e.target.value = '';
            if (f.length) setTool('select');
            void importDropped(f);
          }}
        />
        <input
          ref={replaceInput}
          type="file"
          hidden
          multiple
          accept=".html,.htm,.zip,.css,.png,.jpg,.jpeg,.gif,.webp,.svg"
          onChange={(e) => {
            const f = Array.from(e.target.files ?? []);
            e.target.value = '';
            const id = replaceFor.current;
            if (!id || !f.length) return;
            void ed
              .changeContent(async () => {
                const out = await replaceBoard(canvasId, id, f, boardById(id)?.content?.rev ?? 0);
                ed.ownSave(out.board);
              })
              .catch((err: unknown) => fail('Could not replace what is in the frame', err));
          }}
        />
        {source && boardById(source) && (
          <SourceEditor
            canvasId={canvasId}
            canvasTitle={canvas.title}
            board={boardById(source)!}
            me={me}
            lockIdleSeconds={canvas.limits.lockIdleSeconds}
            readOnly={!canEdit}
            onClose={() => setSource(null)}
            onWritten={ed.ownSave}
            onSaved={(board) => {
              ed.ownSave(board);
              setSource(null);
              void reload();
              say(`Saved “${board.name}”.`);
            }}
            onNewBoard={() => void reload()}
          />
        )}
        {keys && <KeysDialog canEdit={canEdit} canComment={canComment} onClose={() => setKeys(false)} />}
        {earlierFor && (
          <EarlierVersions
            canvasId={canvasId}
            board={boardById(earlierFor)}
            me={me}
            onBringBack={(entry, base) => bringFrameBack(earlierFor, entry, base)}
            onClose={() => setEarlierFor(null)}
          />
        )}
        {comparing && boardById(comparing) && (
          <AiChanges
            canvasId={canvasId}
            board={boardById(comparing)!}
            me={me}
            onBringBack={(entry, base) => bringFrameBack(comparing, entry, base)}
            onKeep={() => {
              setComparing(null);
              dismissNotice(comparing);
            }}
            onClose={() => setComparing(null)}
            onAll={() => {
              // nothing is decided yet: the notice stays until a version is brought back or it is dismissed
              setComparing(null);
              setEarlierFor(comparing);
            }}
            onUnavailable={() => {
              // nothing was seen yet, so the notice stays
              setComparing(null);
              setEarlierFor(comparing);
            }}
          />
        )}
        {message && (
          // beside the right panel only where the line still has room there
          <CanvasMessage
            message={message}
            onGone={hideMessage}
            aside={rightOpen && win.w >= RIGHT_WIDTH + 480 ? RIGHT_WIDTH : 0}
          />
        )}
        {componentAsk?.kind === 'save' && (
          <SaveComponentDialog
            element={componentAsk.element}
            tokens={effective?.tokens ?? []}
            taken={components.map((c) => c.name)}
            onSave={(name) => {
              setComponentAsk(null);
              void library.saveAs(componentAsk.element, componentAsk.boardId, name).then((done) => {
                if (done) setStylesKey((n) => n + 1);
              });
            }}
            onClose={() => setComponentAsk(null)}
          />
        )}
        {componentAsk?.kind === 'update' && (
          <UpdateCopiesDialog
            name={componentAsk.name}
            count={componentAsk.count}
            follows={componentAsk.follows}
            borrowed={componentAsk.borrowed}
            onUpdate={() => {
              setComponentAsk(null);
              void library.updateCopies(componentAsk.tag, componentAsk.element, componentAsk.boardId);
            }}
            onClose={() => setComponentAsk(null)}
          />
        )}
        {library.fought && <FoughtDialog fought={library.fought} />}
        {discard && (
          <DiscardDialog
            onKeep={discard.no}
            onDiscard={() => {
              setDiscard(null);
              discard.yes();
            }}
          />
        )}
        {sized && (
          <FieldDialog
            title={`Size of “${shortName(sized.name)}”`}
            testId="canvas-size-dialog"
            submit="Change size"
            fields={[
              { label: 'Width', value: String(Math.round(sized.w)), maxLength: 5 },
              { label: 'Height', value: String(Math.round(sized.h)), maxLength: 5 },
            ]}
            problem={([w, h]) =>
              !/^\d+$/.test(w.trim()) || !/^\d+$/.test(h.trim())
                ? 'Type whole numbers.'
                : Number(w) < LEAST.w || Number(h) < LEAST.h
                  ? `The width is at least ${LEAST.w} and the height at least ${LEAST.h}.`
                  : Number(w) > MOST || Number(h) > MOST
                    ? 'The width and the height are at most 50,000.'
                    : null
            }
            onDone={([w, h]) => {
              patchBoard(sized.id, (x) => {
                x.w = Number(w);
                x.h = Number(h);
              });
              setAsking(null);
            }}
            onClose={() => setAsking(null)}
          />
        )}
        {arrow && (
          <FieldDialog
            title="Words on the arrow"
            testId="canvas-arrow-dialog"
            submit="Save"
            fields={[{ label: 'Words', value: arrow.label ?? '', maxLength: 120 }]}
            onDone={([label]) => {
              ed.mutate((d) => {
                const x = d.arrows.find((q) => q.id === arrow.id);
                if (x) x.label = label.trim();
              });
              setAsking(null);
            }}
            onClose={() => setAsking(null)}
          />
        )}
        {askDelete &&
          (() => {
            const page = doc.pages.find((p) => p.id === askDelete);
            if (!page) return null;
            const n = doc.boards.filter((b) => b.page === askDelete).length;
            return (
              <AskDialog
                testId="canvas-delete-page"
                title={`Delete the page “${shortName(page.name)}”?`}
                onDismiss={() => setAskDelete(null)}
                choices={[
                  { label: 'Cancel', focus: true, run: () => setAskDelete(null) },
                  { label: 'Delete page', tone: 'danger', run: () => deletePage(askDelete) },
                ]}
              >
                <p>
                  {n === 0
                    ? 'Its notes and labels leave the canvas with it.'
                    : `Its ${n} ${n === 1 ? 'frame, its' : 'frames, their'} notes and comments leave the canvas with it.`}
                </p>
                <p>You can bring the whole page back from Recently deleted.</p>
              </AskDialog>
            );
          })()}
        {ed.ask &&
          (() => {
            const words = askWords(ed.ask, doc, changedBy(ed.ask), me);
            return (
              <AskDialog
                testId="canvas-undo-ask"
                wide
                title={words.title}
                onDismiss={ed.dismissAsk}
                choices={[
                  { label: 'Keep their change', tone: 'primary', focus: true, run: () => ed.answer(false) },
                  { label: words.anyway, run: () => ed.answer(true) },
                ]}
              >
                <p>{words.body}</p>
              </AskDialog>
            );
          })()}
        {moveDocs && canvas.projectId && (
          <MoveToDocsDialog
            projectId={canvas.projectId}
            defaultName={canvas.title}
            busy={moveBusy}
            error={moveError}
            onCancel={() => setMoveDocs(false)}
            onMove={(r) => {
              setMoveBusy(true);
              setMoveError(null);
              void moveToDocs(canvasId, { title: r.name, parentId: r.parentId })
                .then(() => {
                  setMoveDocs(false);
                  say('Moved to Docs. The text it came from keeps showing it.');
                  return reload();
                })
                .catch((e: unknown) => setMoveError(canvasFailure(e).message))
                .finally(() => setMoveBusy(false));
            }}
          />
        )}
      </div>
    </SayContext.Provider>
  );
  return isPage || inline ? content : createPortal(content, document.body);
}
