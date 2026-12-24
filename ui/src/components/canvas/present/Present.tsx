import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  addThread,
  canvasDownloadUrl,
  canvasKeys,
  canvasMarkdown,
  fetchDeleted,
  useCanvas as useCanvasQuery,
  useCanvasThreads,
  type CanvasBoard,
  type CanvasDelivery,
} from '../../../api/canvases';
import { actorName } from '../../../utils/relativeTime';
import { StreamPill } from '../../workspace/StreamPill';
import { BoardAnnotator, type CommentDrawMode, type CreatedAnnotation } from '../BoardAnnotator';
import { BoardFrame } from '../BoardFrame';
import canvasStyles from '../Canvas.module.css';
import { CanvasCommentComposer } from '../CanvasCommentComposer';
import type { ViewCanvasRequest } from '../CanvasContext';
import { NOTE_BG } from '../CanvasStatic';
import { linkState, whenWords } from '../links';
import { orderedBoards } from '../planeMath';
import { isDocumentResponsive } from '../responsiveDetect';
import { AskDialog } from '../safety/AskDialog';
import safety from '../safety/safety.module.css';
import { copyText } from '../shell/copyText';
import { orderedPages } from '../shell/names';
import { LINK_COPIED, oneLine, type Say } from '../shell/notify';
import { plainWords } from '../shell/plainWords';
import { PopMenu, menuAt, type MenuAt } from '../shell/PopMenu';
import { ShellIcon } from '../shell/ShellIcon';
import { DiscardDialog, type ThreadContext } from '../shell/ThreadView';
import { useLook } from '../shell/useLook';
import { useCanvasMentions } from '../useCanvasMentions';
import { useSize } from '../useWidth';
import { AllFrames } from './AllFrames';
import { DeviceOutline, OUTLINE } from './DeviceOutline';
import { wireFrame, type FrameHooks } from './frameWiring';
import { LiveThumb } from './LiveThumb';
import { PhoneCaptioned, PresentPhone, type Sheet } from './PresentPhone';
import { PresentSide } from './PresentSide';
import { PresentTools, toolsMenu, type ToolsMenu } from './PresentTools';
import { FRAME_SIZE, clampZoom, deviceOf, drawnSize, scaleFor, type Size, type Zoom } from './size';
import styles from './Present.module.css';

const PHONE = '(max-width: 760px)';

const TABBED = 'button, a[href], input, textarea, select, iframe, [tabindex], [contenteditable="true"]';

/** Tab goes round inside Present, not into the app behind it. */
function keepTab(root: HTMLElement, e: KeyboardEvent): void {
  const all = [...root.querySelectorAll<HTMLElement>(TABBED)].filter(
    (el) => el.tabIndex >= 0 && !(el as HTMLButtonElement).disabled,
  );
  const [first, last] = [all[0], all[all.length - 1]];
  const at = document.activeElement;
  const next = e.shiftKey ? (at === first || at === root ? last : null) : at === last ? first : null;
  if (!next) return;
  e.preventDefault();
  next.focus();
}

function usePhone(): boolean {
  const [phone, setPhone] = useState(() => !!window.matchMedia?.(PHONE).matches);
  useEffect(() => {
    const media = window.matchMedia?.(PHONE);
    if (!media) return;
    const change = () => setPhone(media.matches);
    media.addEventListener?.('change', change);
    return () => media.removeEventListener?.('change', change);
  }, []);
  return phone;
}

interface Props {
  request: ViewCanvasRequest;
  me: string;
  onClose: () => void;
  /** "Open canvas"; left out when Present was opened from the editor, where Close goes back to it. */
  onEdit?: (canvasId: string, boardId?: string) => void;
}

/**
 * Present: the one way to view a canvas. The frames are live and follow their links; the arrows step through every
 * frame of every page in order; comments are read and written beside them. On a phone it is the read only view.
 */
export function Present({ request, me, onClose, onEdit }: Props) {
  const look = useLook();
  const phone = usePhone();
  const qc = useQueryClient();
  const q = useCanvasQuery(request.id);
  const c = q.data;
  const threadsQ = useCanvasThreads(request.id, !!c);
  const threads = useMemo(() => threadsQ.data ?? [], [threadsQ.data]);
  const mentions = useCanvasMentions(request.id, me);
  const canComment = !!c && c.role !== 'viewer';

  const [currentId, setCurrentId] = useState<string | null>(null);
  const [emptyPage, setEmptyPage] = useState<string | null>(null);
  const [zoom, setZoom] = useState<Zoom>('auto');
  const [size, setSize] = useState<Size>(FRAME_SIZE);
  const [outline, setOutline] = useState(false);
  const [grid, setGrid] = useState(false);
  const [strip, setStrip] = useState(false);
  const [notes, setNotes] = useState(false);
  const [focus, setFocus] = useState(false);
  const [side, setSide] = useState(!!(request.comments || request.threadId));
  const [sheet, setSheet] = useState<Sheet>(request.threadId ? 'comments' : null);
  const [selected, setSelected] = useState<string | null>(request.threadId ?? null);
  const [tool, setTool] = useState<CommentDrawMode | null>(null);
  const [lastTool, setLastTool] = useState<CommentDrawMode>('pin');
  const [menu, setMenu] = useState<ToolsMenu | null>(null);
  const [pageMenu, setPageMenu] = useState<MenuAt | null>(null);
  const [draft, setDraft] = useState<(CreatedAnnotation & { boardId: string }) | null>(null);
  const [body, setBody] = useState('');
  /** What to do once the person agrees to throw the unsent words away. */
  const [leaving, setLeaving] = useState<(() => void) | null>(null);
  const [warn, setWarn] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; action?: { label: string; run: () => void } } | null>(null);
  const [keys, setKeys] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [pinNotes, setPinNotes] = useState<Record<string, CanvasDelivery[]>>({});

  const flat = useMemo(() => (c ? orderedPages(c.doc.pages).flatMap((p) => orderedBoards(c.doc, p.id)) : []), [c]);
  const frames = useMemo(() => flat.map((b) => b.id), [flat]);
  const threadBoard = threads.find((t) => t.id === request.threadId)?.boardId;
  // asked to show a page that has no frames: that is what is shown, not a frame of another page
  const askedEmpty =
    !currentId && !request.boardId && !threadBoard && !!c?.doc.pages.some((p) => p.id === request.pageId)
      ? flat.some((b) => b.page === request.pageId)
        ? null
        : (request.pageId ?? null)
      : null;
  const bare = emptyPage ?? askedEmpty;
  const board: CanvasBoard | undefined = bare
    ? undefined
    : (flat.find((b) => b.id === currentId) ??
      flat.find((b) => b.id === request.boardId) ??
      flat.find((b) => b.id === threadBoard) ??
      flat.find((b) => b.page === request.pageId) ??
      flat[0]);
  const index = board ? flat.indexOf(board) : -1;
  const pages = c ? orderedPages(c.doc.pages) : [];
  const pageId = bare ?? board?.page ?? pages[0]?.id ?? null;
  const pageName = pages.find((p) => p.id === pageId)?.name ?? '';
  const onPage = board && c ? orderedBoards(c.doc, board.page) : [];

  const rootRef = useRef<HTMLDivElement>(null);
  const { ref: areaRef, size: area } = useSize<HTMLDivElement>();
  const stageRef = useRef<HTMLDivElement | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  // --- what is drawn, and how large ---------------------------------------
  const [responsive, setResponsive] = useState<Record<string, boolean>>({});
  const key = board ? `${board.id}:${board.content?.rev ?? 0}` : '';
  const adapts = !!board && board.kind === 'html' && responsive[key] !== false;
  const near = useMemo(() => {
    if (!c || !board) return [];
    const ids = new Set(
      c.doc.arrows.filter((a) => a.from === board.id || a.to === board.id).flatMap((a) => [a.from, a.to]),
    );
    return c.doc.notes.filter((n) => ids.has(n.id));
  }, [c, board]);
  const notesShown = notes && !phone && near.length > 0;
  const room = {
    w: Math.max(120, (area.w || 1280) - (phone ? 64 : 96) - (notesShown ? 240 : 0)),
    h: Math.max(120, (area.h || 800) - (phone ? 24 : 112)),
  };
  const sized = phone ? FRAME_SIZE : size;
  const drawn = board ? (adapts ? drawnSize(sized, board, room) : { w: board.w, h: board.h }) : { w: 1, h: 1 };
  const device = outline && adapts && !phone && board ? deviceOf(size, board.w) : null;
  const around = device ? OUTLINE[device] : { w: 0, h: 0 };
  const shownAs = scaleFor(
    phone ? 'width' : zoom,
    { w: drawn.w + around.w, h: drawn.h + around.h },
    room,
    sized.id === 'frame',
  );
  const { scale } = shownAs;
  const scaleRef = useRef(scale);
  scaleRef.current = scale;
  const zoomBy = useCallback((factor: number) => {
    setZoom((z) => clampZoom((typeof z === 'number' ? z : scaleRef.current) * factor));
  }, []);

  // --- messages -----------------------------------------------------------
  const say: Say = useCallback((text, action) => {
    const mine = { text, action };
    setMessage(mine);
    return () => setMessage((m) => (m === mine ? null : m));
  }, []);
  useEffect(() => {
    if (!message) return;
    // a phone has no Backspace: the way back of a link stays until the person moves on
    if (phone && message.action?.label === 'Back') return;
    const timer = window.setTimeout(() => setMessage(null), 6000);
    return () => window.clearTimeout(timer);
  }, [message, phone]);

  // --- moving between frames ----------------------------------------------
  const unsent = !!draft && !!body.trim();
  const guard = (then: () => void, closing = false) => {
    if (unsent || (closing && Object.values(drafts).some((w) => w.trim()))) setLeaving(() => then);
    else {
      setDraft(null);
      then();
    }
  };
  const show = (id: string) => {
    // with the frame it was about, not a moment after it
    setWarn(null);
    setCurrentId(id);
    setEmptyPage(null);
    setGrid(false);
  };
  // the way back is for links only: moving on by hand forgets it
  const trail = useRef<string[]>([]);
  const backSaid = useRef<(() => void) | null>(null);
  const moveTo = (id: string) => {
    // the frame already shown: nobody moved, so the way back is kept
    if (id === boardId) return show(id);
    trail.current = [];
    backSaid.current?.();
    show(id);
  };
  const go = (dir: 1 | -1) => {
    const next = index < 0 ? undefined : flat[index + dir];
    if (next) guard(() => moveTo(next.id));
  };
  /** A swipe on a phone stays on its page, as Back and Next do. */
  const goOnPage = (dir: 1 | -1) => {
    const next = board ? onPage[onPage.indexOf(board) + dir] : undefined;
    if (next) guard(() => moveTo(next.id));
  };
  const goPage = (id: string) => {
    const first = c ? orderedBoards(c.doc, id)[0] : undefined;
    guard(() => {
      if (first) moveTo(first.id);
      else {
        setEmptyPage(id);
        setGrid(false);
      }
    });
  };
  const close = () => guard(onClose, true);

  // --- links --------------------------------------------------------------
  const back = () => {
    const last = trail.current[trail.current.length - 1];
    setMessage(null);
    if (last)
      guard(() => {
        trail.current.pop();
        show(last);
      });
  };
  const follow = async (to: string) => {
    if (!c || !board) return;
    if (to === board.id) return setWarn('You are already on this frame.');
    const target = flat.find((b) => b.id === to);
    if (target) {
      return guard(() => {
        trail.current.push(board.id);
        show(target.id);
        const action = { label: 'Back', run: () => backRef.current() };
        const page = pages.find((p) => p.id === target.page)?.name ?? '';
        if (target.page !== board.page) backSaid.current = say(`Went to “${target.name}” on the page ${page}.`, action);
        else if (phone) backSaid.current = say(`Went to “${target.name}”.`, action);
        else setMessage(null);
      });
    }
    const deleted = await fetchDeleted(c.id).catch(() => []);
    const state = linkState(c.doc, to, deleted);
    setWarn(
      state.kind === 'deleted'
        ? `This link goes nowhere: the frame “${state.name}” was deleted by ${state.by === 'user' ? 'you' : actorName(state.by)} ${whenWords(state.at)}. You can bring it back from Recently deleted.`
        : 'This link goes nowhere: its frame is not on this canvas.',
    );
  };
  const backRef = useRef(back);
  backRef.current = back;

  // another frame starts afresh: fitted, at its top, with no message about the frame left
  const boardId = board?.id ?? null;
  useEffect(() => {
    setZoom('auto');
    setDraft(null);
    setBody('');
    setTool(null);
    setWarn(null);
    stageRef.current?.scrollTo?.({ top: 0, left: 0 });
  }, [boardId]);

  // --- the bars hide when nothing moves -----------------------------------
  const [idle, setIdle] = useState(false);
  const idleTimer = useRef<number | undefined>(undefined);
  const poke = useCallback(() => {
    setIdle(false);
    window.clearTimeout(idleTimer.current);
    idleTimer.current = window.setTimeout(() => setIdle(true), 3000);
  }, []);
  useEffect(() => {
    poke();
    window.addEventListener('pointermove', poke);
    window.addEventListener('pointerdown', poke);
    return () => {
      window.removeEventListener('pointermove', poke);
      window.removeEventListener('pointerdown', poke);
      window.clearTimeout(idleTimer.current);
    };
  }, [poke]);
  const hidden = idle && !side && !message && !warn && !menu && !pageMenu && !draft;

  // --- comments -----------------------------------------------------------
  const sending = useRef(false);
  const send = async () => {
    if (!c || !draft || !body.trim() || sending.current) return;
    sending.current = true;
    try {
      const t = await addThread(c.id, {
        body: mentions.store(body.trim()),
        boardId: draft.boardId,
        x: draft.x,
        y: draft.y,
        anchor: draft.anchor,
      });
      setDraft(null);
      setBody('');
      setTool(null);
      setPinNotes((cur) => ({ ...cur, [t.id]: t.deliveries ?? [] }));
      void qc.invalidateQueries({ queryKey: canvasKeys.threads(c.id) });
      setSelected(t.id);
      setSide(true);
    } catch (e) {
      say(oneLine('Could not send. Your words are still here', plainWords(e)));
    } finally {
      sending.current = false;
    }
  };
  const cancelDraft = () => {
    if (body.trim()) setLeaving(() => () => {});
    else setDraft(null);
  };
  const pickTool = (mode: CommentDrawMode | null) => {
    setTool(mode);
    if (mode) setLastTool(mode);
  };
  const ctx: ThreadContext = {
    canvasId: request.id,
    title: c?.title ?? '',
    projectId: c?.projectId,
    me,
    canComment,
    nameOf: (id) => (id ? (flat.find((b) => b.id === id)?.name ?? 'A deleted frame') : 'The canvas'),
    say,
    hideMessage: () => setMessage(null),
    notes: pinNotes,
    setNotes: (id, list) => setPinNotes((cur) => ({ ...cur, [id]: list })),
    drafts,
    setDraft: (id, words) =>
      setDrafts((cur) => {
        const { [id]: _was, ...rest } = cur;
        return words === null ? rest : { ...rest, [id]: words };
      }),
  };

  // --- keys ---------------------------------------------------------------
  /** Whether the person is moving with Tab: a pointer press ends it. */
  const tabbing = useRef(false);
  useEffect(() => {
    const press = () => {
      tabbing.current = false;
    };
    window.addEventListener('pointerdown', press, true);
    return () => window.removeEventListener('pointerdown', press, true);
  }, []);
  const escape = () => {
    if (warn) setWarn(null);
    else if (draft) cancelDraft();
    else if (tool) setTool(null);
    else if (menu || pageMenu) {
      setMenu(null);
      setPageMenu(null);
    } else if (sheet && phone) setSheet(null);
    else if (grid) setGrid(false);
    else if (focus) setFocus(false);
    else if (side && !phone) setSide(false);
    else close();
  };
  const onKey = (e: KeyboardEvent) => {
    poke();
    if (e.key === 'Tab') tabbing.current = true;
    // a dialog, a large picture or an open menu has the keys
    if (document.querySelector('[role="alertdialog"], [data-testid="canvas-image-lightbox"]')) return;
    if (rootRef.current?.querySelector('[role="menu"]')) return;
    const t = e.target as HTMLElement | null;
    if (e.key === 'Tab' && t?.ownerDocument === document && rootRef.current) keepTab(rootRef.current, e);
    // a field of Present keeps its keys; from a field of the frame only Escape gets here, and it leaves
    if (t?.ownerDocument === document && t.closest('input, textarea, select, [contenteditable=true]')) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key;
    const taken = () => {
      e.preventDefault();
      e.stopPropagation();
    };
    if (k === 'Escape') {
      taken();
      return escape();
    }
    // Space and Enter press a control reached with Tab; after a click Space still goes to the next frame
    if ((k === ' ' || k === 'Enter') && tabbing.current && t?.closest?.('button, a, [role="button"]')) return;
    const letter = k.toLowerCase();
    if (grid) {
      if (letter === 'g') {
        taken();
        setGrid(false);
      }
      return;
    }
    const run: Record<string, () => void> = {
      arrowright: () => go(1),
      pagedown: () => go(1),
      ' ': () => go(1),
      arrowleft: () => go(-1),
      pageup: () => go(-1),
      backspace: back,
    };
    if (!phone)
      Object.assign(run, {
        g: () => setGrid(true),
        f: () => setFocus((v) => !v),
        '0': () => setZoom('auto'),
        '+': () => zoomBy(1.25),
        '=': () => zoomBy(1.25),
        '-': () => zoomBy(1 / 1.25),
        '?': () => setKeys(true),
        c: () => {
          setSide(true);
          const button = rootRef.current?.querySelector('[data-testid="present-comment"]');
          if (canComment && button) setMenu(toolsMenu('comment', button));
        },
      });
    if (run[letter]) {
      taken();
      run[letter]();
    }
  };
  const keyRef = useRef(onKey);
  keyRef.current = onKey;
  useEffect(() => {
    const key = (e: KeyboardEvent) => keyRef.current(e);
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, []);

  // the view takes the keys, and gives the focus back when it closes
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    rootRef.current?.focus({ preventScroll: true });
    return () => {
      if (before?.isConnected) before.focus?.({ preventScroll: true });
    };
  }, []);

  // Ctrl or ⌘ with the wheel zooms the frame, not the browser's page
  const stage = useCallback(
    (node: HTMLDivElement | null) => {
      stageRef.current = node;
      node?.addEventListener(
        'wheel',
        (e) => {
          if (!e.ctrlKey && !e.metaKey) return;
          e.preventDefault();
          zoomBy(e.deltaY < 0 ? 1.15 : 1 / 1.15);
        },
        { passive: false },
      );
    },
    [zoomBy],
  );

  // --- the live page ------------------------------------------------------
  const hooks = useRef<FrameHooks>(null as unknown as FrameHooks);
  hooks.current = {
    follow: (to) => void follow(to),
    key: (e) => keyRef.current(e),
    active: poke,
    zoom: zoomBy,
    swipe: phone ? goOnPage : go,
  };
  const loaded = () => {
    const doc = boxRef.current?.querySelector('iframe')?.contentDocument;
    if (!doc) return;
    const accent = rootRef.current ? getComputedStyle(rootRef.current).getPropertyValue('--lk-accent').trim() : '';
    wireFrame(doc, () => hooks.current, accent || '#2e6f40');
    if (board?.kind !== 'html') return;
    const does = isDocumentResponsive(doc);
    setResponsive((prev) => (prev[key] === does ? prev : { ...prev, [key]: does }));
  };

  const openOnBoard = threads.filter((t) => t.boardId === boardId && (t.status === 'open' || t.id === selected));
  const messages = (
    <>
      {warn && (
        <div className={styles.warn} role="alert" data-testid="present-warning">
          <ShellIcon name="warning" />
          <div>
            <p>{warn}</p>
            <button type="button" className={styles.button} autoFocus onClick={() => setWarn(null)}>
              OK
            </button>
          </div>
        </div>
      )}
      {message && (
        <div className={styles.toast} role="status" data-testid="present-message">
          <span>{message.text}</span>
          {message.action && (
            <button type="button" onClick={message.action.run}>
              {message.action.label}
            </button>
          )}
        </div>
      )}
    </>
  );

  let content;
  if (q.isLoading) content = <p className={styles.nothing}>Loading…</p>;
  else if (q.isError || !c)
    content = (
      <div className={styles.nothing} data-testid="present-missing">
        <b>Canvas not found</b>
        <span>It was deleted, or you do not have access.</span>
      </div>
    );
  else if (!board) content = <p className={styles.nothing}>This page has no frames yet.</p>;
  else {
    const drawnFrame = (
      <DeviceOutline device={device} rotated={size.rotated || drawn.w > drawn.h} scale={scale} title={board.name}>
        <div
          ref={boxRef}
          className={styles.frame}
          data-testid="present-board"
          data-board={board.id}
          style={{ width: drawn.w * scale, height: drawn.h * scale }}
        >
          <BoardFrame
            key={board.id}
            canvasId={c.id}
            board={{ ...board, w: drawn.w, h: drawn.h }}
            scale={scale}
            live
            interactive
            onLoaded={loaded}
          />
          {(side || tool || phone) && (
            <BoardAnnotator
              boardW={drawn.w}
              boardH={drawn.h}
              viewW={drawn.w * scale}
              viewH={drawn.h * scale}
              getIframe={() => boxRef.current?.querySelector('iframe') ?? null}
              threads={openOnBoard}
              selectedThreadId={selected}
              onSelectThread={(id) => {
                setSelected(id);
                if (phone) setSheet('comments');
                else setSide(true);
              }}
              drawMode={canComment && !phone ? tool : null}
              onCreate={(a) => {
                setDraft({ ...a, boardId: board.id });
                setBody('');
              }}
            />
          )}
        </div>
      </DeviceOutline>
    );
    content = (
      <div className={styles.held}>
        {phone ? (
          <PhoneCaptioned
            name={board.name}
            position={`${onPage.indexOf(board) + 1} of ${onPage.length}`}
            canEdit={c.canEdit}
          >
            {drawnFrame}
          </PhoneCaptioned>
        ) : (
          drawnFrame
        )}
      </div>
    );
  }

  const comments = c && (
    <PresentSide
      threads={threads}
      frames={frames}
      boardId={boardId}
      pageId={board?.page ?? null}
      selected={selected}
      onSelect={setSelected}
      onGo={(t) =>
        guard(() => {
          setSelected(t.id);
          if (t.boardId) moveTo(t.boardId);
        })
      }
      onClose={() => (phone ? setSheet(null) : setSide(false))}
      sheet={phone}
      loading={threadsQ.isLoading}
      ctx={ctx}
    />
  );

  const dialogs = (
    <>
      {leaving && (
        <DiscardDialog
          onKeep={() => setLeaving(null)}
          onDiscard={() => {
            const then = leaving;
            setLeaving(null);
            setDraft(null);
            setBody('');
            then();
          }}
        />
      )}
      {keys && (
        <AskDialog
          testId="present-keys"
          title="Keys"
          onDismiss={() => setKeys(false)}
          choices={[{ label: 'Close', focus: true, run: () => setKeys(false) }]}
        >
          <dl className={styles.keys}>
            {[
              ['Previous, next', '← → Space PgUp PgDn'],
              ['Back after following a link', 'Backspace'],
              ['All frames', 'G'],
              ['Comment', 'C'],
              ['Zoom in, zoom out', '+ −'],
              ['Focus: top bar away, tools stay', 'F'],
              ['Back to the automatic fit', '0'],
              ['This list', '?'],
            ].map(([what, how]) => (
              <div key={what}>
                <dt>{what}</dt>
                <dd>{how}</dd>
              </div>
            ))}
          </dl>
        </AskDialog>
      )}
    </>
  );

  return createPortal(
    <div
      ref={rootRef}
      className={`${canvasStyles.root} ${safety.look} ${styles.root}`}
      data-look={look}
      data-canvas-layer
      role="dialog"
      aria-modal="true"
      aria-label={c?.title ?? 'Canvas'}
      tabIndex={-1}
      data-testid="canvas-present"
    >
      {phone ? (
        <PresentPhone
          title={c?.title ?? ''}
          name={board?.name ?? ''}
          pageName={pageName}
          pages={pages.map((p) => ({ id: p.id, name: p.name, frames: c ? orderedBoards(c.doc, p.id).length : 0 }))}
          pageId={pageId}
          onPage={goPage}
          onClose={close}
          onPrev={board && onPage.indexOf(board) > 0 ? () => go(-1) : null}
          onNext={board && onPage.indexOf(board) < onPage.length - 1 ? () => go(1) : null}
          canEdit={!!c?.canEdit}
          sheet={sheet}
          onSheet={setSheet}
          comments={comments}
          onDownload={() => {
            const a = document.createElement('a');
            a.href = canvasDownloadUrl(request.id, board?.id);
            a.download = '';
            a.click();
          }}
          onCopy={() =>
            void copyText(canvasMarkdown({ id: request.id, title: c?.title ?? '' }, boardId ?? undefined)).then((ok) =>
              say(ok ? LINK_COPIED : 'Could not copy. Allow this page to use the clipboard, then try again.'),
            )
          }
        >
          <div ref={areaRef} className={styles.area}>
            <div className={styles.stage} ref={stage}>
              <div className={styles.inner}>{content}</div>
            </div>
            {/* one above the other, as on a computer: the way back of a link stays and must not cover a warning */}
            <div className={styles.dock}>{messages}</div>
          </div>
        </PresentPhone>
      ) : (
        <>
          {!focus && (
            <header className={`${styles.bar} ${hidden ? styles.idle : ''}`} data-testid="present-bar">
              <div className={styles.left}>
                {c && (
                  <button
                    type="button"
                    className={styles.button}
                    aria-haspopup="menu"
                    data-testid="present-page"
                    onClick={(e) => setPageMenu(pageMenu ? null : menuAt(e.currentTarget))}
                  >
                    <ShellIcon name="down" size={14} />
                    <span>{pageName}</span>
                  </button>
                )}
                <b className={styles.name} title={board?.name}>
                  {board?.name}
                </b>
              </div>
              {board && (
                <div className={styles.nav}>
                  <button
                    type="button"
                    className={styles.icon}
                    aria-label="Previous frame"
                    title="Previous frame (←)"
                    disabled={index <= 0}
                    onClick={() => go(-1)}
                  >
                    <ShellIcon name="left" />
                  </button>
                  <span data-testid="present-position">
                    {index + 1} of {flat.length}
                  </span>
                  <button
                    type="button"
                    className={styles.icon}
                    aria-label="Next frame"
                    title="Next frame (→)"
                    disabled={index >= flat.length - 1}
                    onClick={() => go(1)}
                  >
                    <ShellIcon name="right" />
                  </button>
                </div>
              )}
              <div className={styles.right}>
                {c && <StreamPill targetKind="canvas" targetId={c.id} />}
                {c && (
                  <button
                    type="button"
                    className={`${styles.button} ${side ? styles.on : ''}`}
                    aria-pressed={side}
                    onClick={() => setSide((v) => !v)}
                    data-testid="present-comments-toggle"
                  >
                    <ShellIcon name="comment" size={14} /> Comments
                  </button>
                )}
                {c?.canEdit && onEdit && (
                  <button
                    type="button"
                    className={styles.button}
                    onClick={() => guard(() => onEdit(c.id, boardId ?? undefined), true)}
                    data-testid="canvas-open-editor"
                  >
                    Open canvas
                  </button>
                )}
                <button
                  type="button"
                  className={styles.button}
                  aria-label="Close"
                  title="Close (Esc)"
                  onClick={close}
                  data-testid="present-exit"
                >
                  <ShellIcon name="close" size={14} />
                </button>
              </div>
            </header>
          )}
          <div className={styles.main}>
            <div ref={areaRef} className={styles.area}>
              {grid && c ? (
                <AllFrames
                  canvasId={c.id}
                  doc={c.doc}
                  current={boardId}
                  onPick={(id) => guard(() => moveTo(id))}
                  onBack={() => setGrid(false)}
                />
              ) : (
                <>
                  <div className={styles.stage} ref={stage}>
                    <div className={`${styles.inner} ${notesShown ? styles.withNotes : ''}`}>
                      {notesShown && (
                        <div className={styles.notes} data-testid="present-notes">
                          {near.map((n) => (
                            <p key={n.id} style={{ background: NOTE_BG[n.color] }}>
                              {n.text}
                            </p>
                          ))}
                        </div>
                      )}
                      {content}
                    </div>
                  </div>
                  {board && index > 0 && (
                    <button
                      type="button"
                      className={`${styles.edge} ${styles.edgeLeft} ${hidden ? styles.idle : ''}`}
                      aria-hidden="true"
                      tabIndex={-1}
                      onClick={() => go(-1)}
                    >
                      <ShellIcon name="left" />
                    </button>
                  )}
                  {board && index < flat.length - 1 && (
                    <button
                      type="button"
                      className={`${styles.edge} ${styles.edgeRight} ${hidden ? styles.idle : ''}`}
                      aria-hidden="true"
                      tabIndex={-1}
                      onClick={() => go(1)}
                    >
                      <ShellIcon name="right" />
                    </button>
                  )}
                </>
              )}
              {draft && board && (
                <div className={styles.composer} data-testid="present-composer">
                  <b>New comment on “{board.name}”</b>
                  <CanvasCommentComposer
                    compact
                    autoFocus
                    value={body}
                    onChange={setBody}
                    projectId={c?.projectId}
                    members={mentions.suggest}
                    submitLabel="Send"
                    testId="present-new-comment"
                    onCancel={cancelDraft}
                    onSubmit={() => void send()}
                  />
                </div>
              )}
              {(grid || !c || !board) && messages}
              {!grid && c && board && (
                <div className={styles.dock}>
                  {/* in the flow of the bar, so that a message never covers it */}
                  {messages}
                  {strip && onPage.length > 1 && (
                    <div className={styles.strip} data-testid="present-strip">
                      {onPage.map((b) => (
                        <button
                          key={b.id}
                          type="button"
                          className={styles.cell}
                          aria-label={b.name}
                          title={b.name}
                          aria-current={b.id === board.id ? 'true' : undefined}
                          onClick={() => guard(() => moveTo(b.id))}
                        >
                          <span className={styles.small}>
                            <LiveThumb canvasId={c.id} board={b} w={96} h={64} />
                          </span>
                          <span>{b.name}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  <div
                    className={`${styles.tools} ${hidden ? styles.idle : ''}`}
                    role="toolbar"
                    aria-label="Viewing tools"
                    data-testid="present-tools"
                  >
                    <PresentTools
                      responsive={adapts}
                      frame={board}
                      drawn={drawn}
                      size={size}
                      onSize={(s) => {
                        setSize(s);
                        setZoom('auto');
                      }}
                      outline={outline}
                      onOutline={() => setOutline((v) => !v)}
                      scale={scale}
                      fitOn={shownAs.on}
                      onZoom={zoomBy}
                      onPercent={() => setZoom((z) => (z === 1 ? 'auto' : 1))}
                      onFit={setZoom}
                      grid={grid}
                      onGrid={() => setGrid(true)}
                      strip={strip}
                      onStrip={() => setStrip((v) => !v)}
                      oneFrame={onPage.length < 2}
                      canComment={canComment}
                      commentTool={tool}
                      lastTool={lastTool}
                      onCommentTool={pickTool}
                      notes={notes}
                      onNotes={() => setNotes((v) => !v)}
                      focus={focus}
                      onFocus={() => setFocus((v) => !v)}
                      menu={menu}
                      onMenu={setMenu}
                    />
                  </div>
                </div>
              )}
              {focus && (
                <button
                  type="button"
                  className={`${styles.button} ${styles.showBar}`}
                  onClick={() => setFocus(false)}
                  data-testid="present-show-bar"
                >
                  Show bar
                </button>
              )}
            </div>
            {side && comments}
          </div>
          {pageMenu && (
            <PopMenu
              at={pageMenu}
              label="Pages"
              testId="present-pages"
              onClose={() => setPageMenu(null)}
              entries={pages.map((p) => ({
                label: p.name,
                checked: p.id === pageId,
                run: () => goPage(p.id),
              }))}
            />
          )}
        </>
      )}
      {dialogs}
    </div>,
    document.body,
  );
}
