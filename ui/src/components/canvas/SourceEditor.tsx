import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  addBoard,
  boardFileUrl,
  canvasFailure,
  designSystemCssUrl,
  designSystemJsUrl,
  fetchBoardSource,
  heartbeatBoard,
  lockBoard,
  fetchCanvas,
  makeVersion,
  saveBoardContent,
  unlockBoard,
  unlockBoardNow,
  useDesignSystem,
  type CanvasBoard,
  type CanvasFailure,
} from '../../api/canvases';
import { formatFileSize } from '../../utils/fileIcons';
import { CanvasIcon } from './CanvasIcon';
import { AskDialog } from './safety/AskDialog';
import { CanvasMessage } from './safety/CanvasMessage';
import { TwoTabs, clock } from './safety/TwoTabs';
import { FieldDialog } from './shell/FieldDialog';
import { composing } from './shell/names';
import { useLook } from './shell/useLook';
import shell from './shell/Shell.module.css';
import { dataUrl, previewDocument } from './sourcePreview';
import {
  DeviceFrame,
  ViewportControls,
  defaultViewportFor,
  effectiveViewportDims,
  type ViewportState,
} from './ViewportControls';
import styles from './Canvas.module.css';

type EditorMode = 'code' | 'split';
const MODES: EditorMode[] = ['split', 'code'];

/** "Started 6 minutes ago. " for the lock card, or nothing when the time is not known. */
function startedAgo(since?: string): string {
  const t = since ? new Date(since).getTime() : NaN;
  if (Number.isNaN(t)) return '';
  const mins = Math.max(0, Math.floor((Date.now() - t) / 60000));
  if (mins < 1) return 'Started just now. ';
  if (mins < 60) return `Started ${mins} minute${mins === 1 ? '' : 's'} ago. `;
  const hrs = Math.floor(mins / 60);
  return `Started ${hrs} hour${hrs === 1 ? '' : 's'} ago. `;
}

interface Props {
  canvasId: string;
  canvasTitle: string;
  board: CanvasBoard;
  /** Lock idle time in seconds (from the server's limits). */
  lockIdleSeconds?: number;
  /** This person's name: a newer save under it came from another tab. */
  me?: string;
  /** The person may look at the code and copy it, not change it. */
  readOnly?: boolean;
  /** Called after Save to canvas, with the saved board. */
  onSaved: (board: CanvasBoard) => void;
  /** Called when content was written and the editor stays open. */
  onWritten?: (board: CanvasBoard) => void;
  /** Called on Cancel, or when the editor could not start. */
  onClose: () => void;
  /** A new board was made from a lost-lock draft ("Save as new board"). */
  onNewBoard?: (board: CanvasBoard) => void;
}

const draftKey = (c: string, b: string) => `kanban-canvas-source:${c}:${b}`;
/** The files the editor shows as text (the server's TEXT_EXT); everything else is a picture or a font. */
const TEXT = /\.(html?|css|txt|md|json|m?js|cjs|svg|xml|csv)$/i;

/**
 * Edit a board's source with a live preview that runs like the file opened in a browser. Opening it only reads the
 * source; the first edit takes the lock on this board (nobody else can change its content, everyone can still look,
 * comment and move it, and the AI can still update it until then). The lock ends on Save, Cancel, closing, or after
 * 10 idle minutes (the person is told first). A draft is kept on this computer.
 * @param props - The canvas, the board and what to do when it ends.
 */
export function SourceEditor({
  canvasId,
  canvasTitle,
  board,
  lockIdleSeconds = 600,
  onSaved,
  onWritten,
  onClose,
  onNewBoard,
  me = 'user',
  readOnly = false,
}: Props) {
  const look = useLook();
  const [naming, setNaming] = useState(false);
  const [phase, setPhase] = useState<'locking' | 'ready' | 'busy' | 'lost' | 'blocked'>('locking');
  const [blocker, setBlocker] = useState<CanvasFailure | null>(null);
  const [files, setFiles] = useState<{ path: string; text: string }[]>([]);
  const [entry, setEntry] = useState('index.html');
  const [active, setActive] = useState('index.html');
  const [contentRev, setContentRev] = useState<number | null>(null);
  const [assets, setAssets] = useState<Record<string, string>>({});
  const [editorMode, setEditorMode] = useState<EditorMode>('split');
  const [viewport, setViewport] = useState<ViewportState>(() => defaultViewportFor(board.w));
  const [serverFiles, setServerFiles] = useState<Record<string, string>>({});
  const dsQuery = useDesignSystem(canvasId);
  const [error, setError] = useState<CanvasFailure | null>(null);
  const [idleWarn, setIdleWarn] = useState(false);
  const [draftKept, setDraftKept] = useState(false);
  const [copied, setCopied] = useState(false);
  const [locked, setLocked] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [other, setOther] = useState<{
    files: { path: string; text: string }[];
    entry: string;
    rev: number;
    at: string;
    mine: number;
  } | null>(null);
  const [later, setLater] = useState(false);
  const [aside, setAside] = useState<{ files: { path: string; text: string }[]; entry: string } | null>(null);
  const hideAside = useCallback(() => setAside(null), []);
  // text typed earlier and never saved, over a frame that has changed since: the person says which one to work on
  const [stale, setStale] = useState<{ files: { path: string; text: string }[]; entry: string } | null>(null);
  const layer = useRef<HTMLDivElement>(null);
  const touched = useRef(false); // a draft is written only once something was edited here
  const keepDraft = useRef<(() => void) | null>(null); // writes what the draft does not have yet
  const overNewer = useRef(false); // saving will replace content this person has not seen
  const shown = useRef<{ files: { path: string; text: string }[]; entry: string }>({ files: [], entry: '' });
  const last = useRef(Date.now());
  const has = useRef(false);
  const heldOnce = useRef(false); // text typed under a lock is on screen: a later refusal keeps the editor open
  const gone = useRef(false);
  const revRef = useRef<number | null>(null);
  const pending = useRef<Promise<'ok' | 'reloaded' | 'failed'> | null>(null);

  const touch = useCallback(() => {
    last.current = Date.now();
    setIdleWarn(false);
  }, []);

  /** The board's pictures and fonts of one revision, as data addresses for the preview. */
  const loadAssets = useCallback(
    async (rev: number | null) => {
      const bin = board.content?.files.filter((f) => !TEXT.test(f.path)) ?? [];
      const next: Record<string, string> = {};
      await Promise.all(
        bin.slice(0, 60).map(async (f) => {
          try {
            const r = await fetch(boardFileUrl(canvasId, board.id, rev ?? 0, f.path));
            if (r.ok)
              next[f.path] = dataUrl(
                await r.arrayBuffer(),
                r.headers.get('content-type')?.split(';')[0] ?? 'application/octet-stream',
              );
          } catch {
            /* a missing picture shows as missing */
          }
        }),
      );
      if (!gone.current) setAssets(next);
    },
    [canvasId, board.id, board.content],
  );

  // read the source (no lock: the lock is taken on the first edit)
  useEffect(() => {
    gone.current = false;
    void (async () => {
      try {
        const src = await fetchBoardSource(canvasId, board.id);
        if (gone.current) return;
        const saved = (() => {
          try {
            const raw = localStorage.getItem(draftKey(canvasId, board.id));
            return raw
              ? (JSON.parse(raw) as {
                  rev: number | null;
                  files: { path: string; text: string }[];
                  entry: string;
                  overNewer?: boolean;
                })
              : null;
          } catch {
            return null;
          }
        })();
        const useDraft = !!saved && saved.rev === src.rev;
        const differs = !!saved && saved.files.some((f) => src.files.find((s) => s.path === f.path)?.text !== f.text);
        if (saved && !useDraft && differs) setStale({ files: saved.files, entry: saved.entry });
        touched.current = useDraft;
        overNewer.current = useDraft && !!saved.overNewer;
        const list = useDraft
          ? saved.files
          : src.files.length
            ? src.files
            : [{ path: 'index.html', text: '<h1>New frame</h1>\n' }];
        setFiles(list);
        setServerFiles(Object.fromEntries(src.files.map((f) => [f.path, f.text])));
        setEntry(useDraft ? saved.entry : src.entry);
        setActive(useDraft ? saved.entry : src.entry);
        revRef.current = src.rev;
        setContentRev(src.rev);
        setDraftKept(useDraft);
        setPhase('ready');
        await loadAssets(src.rev);
      } catch (e) {
        if (gone.current) return;
        setBlocker(canvasFailure(e));
        setPhase('blocked');
      }
    })();
    return () => {
      gone.current = true;
      if (has.current) {
        has.current = false;
        void unlockBoard(canvasId, board.id).catch(() => undefined);
      }
    };
    // the source is read once per board, not on every refresh of the plane
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canvasId, board.id]);

  /**
   * Take the lock (once). When the source changed on the server while the editor sat unlocked, the latest source is
   * loaded instead of being overwritten and 'reloaded' tells the caller its edit was dropped.
   */
  const acquire = useCallback((): Promise<'ok' | 'reloaded' | 'failed'> => {
    if (has.current) return Promise.resolve('ok');
    pending.current ??= (async () => {
      try {
        await lockBoard(canvasId, board.id);
        if (gone.current) {
          void unlockBoard(canvasId, board.id).catch(() => undefined);
          return 'failed' as const;
        }
        has.current = true;
        heldOnce.current = true;
        setLocked(true);
        touch();
        const src = await fetchBoardSource(canvasId, board.id);
        if (src.rev === revRef.current) return 'ok' as const;
        revRef.current = src.rev;
        setFiles(src.files.length ? src.files : [{ path: 'index.html', text: '<h1>New frame</h1>\n' }]);
        setEntry(src.entry);
        setActive(src.entry);
        setServerFiles(Object.fromEntries(src.files.map((f) => [f.path, f.text])));
        setContentRev(src.rev);
        setDraftKept(false);
        if (touched.current) {
          // what was typed here is not thrown away: the person says which of the two to go on with
          const typed = shown.current;
          setStale((was) => was ?? typed);
          setNotice(null);
        } else {
          setNotice('This frame was changed while you were looking at it. The latest source is loaded; edit again.');
        }
        void loadAssets(src.rev);
        return 'reloaded' as const;
      } catch (e) {
        if (has.current) {
          has.current = false;
          setLocked(false);
          void unlockBoard(canvasId, board.id).catch(() => undefined);
        }
        if (!gone.current) {
          const f = canvasFailure(e);
          if (!heldOnce.current) {
            setBlocker(f);
            setPhase('blocked');
          } else if (f.code === 'board_locked') {
            // the editor stays and offers ways to keep the text
            setBlocker(f);
            setPhase('lost');
          } else setError(f);
        }
        return 'failed' as const;
      } finally {
        pending.current = null;
      }
    })();
    return pending.current;
  }, [canvasId, board.id, touch, loadAssets]);

  // it covers the editor, so the keys are its own from the start: Escape leaves it
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    if (!layer.current?.contains(before)) layer.current?.focus({ preventScroll: true });
    return () => {
      if (before?.isConnected && before !== document.body) before.focus({ preventScroll: true });
    };
  }, []);

  // whatever closes it (Escape, somebody else's lock, the frame deleted elsewhere), the last words typed are kept
  useEffect(() => () => keepDraft.current?.(), []);

  // a reload or a closed tab: others must not wait for the lock
  useEffect(() => {
    const away = () => {
      keepDraft.current?.();
      if (!has.current) return;
      has.current = false;
      setLocked(false);
      unlockBoardNow(canvasId, board.id);
    };
    window.addEventListener('pagehide', away);
    return () => window.removeEventListener('pagehide', away);
  }, [canvasId, board.id]);

  // heartbeat while the person is here; stop when they have been idle, so the lock can end
  useEffect(() => {
    if (phase !== 'ready' || !locked) return;
    const t = window.setInterval(async () => {
      const idle = (Date.now() - last.current) / 1000;
      setIdleWarn(idle > lockIdleSeconds * 0.9);
      if (idle > lockIdleSeconds - 5) {
        // away too long: the frame is let go for others; the text stays here and in the draft
        has.current = false;
        setLocked(false);
        setIdleWarn(false);
        setNotice('You have been away, so this frame is no longer held for you. Your text is still here.');
        void unlockBoard(canvasId, board.id).catch(() => undefined);
        return;
      }
      try {
        const r = await heartbeatBoard(canvasId, board.id);
        if (!r.alive) {
          // the lock ended (a restart, or somebody took it): try to get it back, else say so
          try {
            await lockBoard(canvasId, board.id);
          } catch (e) {
            has.current = false;
            setLocked(false);
            setBlocker(canvasFailure(e));
            setPhase('lost');
          }
        }
      } catch {
        /* offline: the draft below keeps the work */
      }
    }, 20_000);
    return () => window.clearInterval(t);
  }, [phase, locked, canvasId, board.id, lockIdleSeconds]);

  // a draft is kept on this computer
  useEffect(() => {
    if ((phase !== 'ready' && phase !== 'lost') || !touched.current || stale) return;
    keepDraft.current = () => {
      try {
        const draft = { rev: contentRev, files, entry, overNewer: overNewer.current || undefined };
        localStorage.setItem(draftKey(canvasId, board.id), JSON.stringify(draft));
        setDraftKept(true);
      } catch {
        /* ignore */
      }
    };
    const t = window.setTimeout(() => {
      keepDraft.current?.();
      keepDraft.current = null;
    }, 600);
    return () => window.clearTimeout(t);
  }, [files, entry, phase, canvasId, board.id, contentRev, stale]);

  shown.current = { files, entry };
  const activeFile = files.find((f) => f.path === active) ?? files[0];
  const size = useMemo(() => files.reduce((n, f) => n + new Blob([f.text]).size, 0), [files]);
  const dsInfo = useMemo(() => {
    const rev = dsQuery.data?.rev ?? 0;
    return rev > 0 ? { cssUrl: designSystemCssUrl(canvasId, rev), jsUrl: designSystemJsUrl(canvasId, rev) } : null;
  }, [canvasId, dsQuery.data?.rev]);
  // Compute dirty paths dynamically by comparing current files with server-loaded files (covers restored drafts,
  // newly added files, and Undo/Redo accurately).
  const dirtyPaths = useMemo(() => {
    const dirty = new Set<string>();
    for (const f of files) {
      if (!(f.path in serverFiles) || serverFiles[f.path] !== f.text) dirty.add(f.path);
    }
    return dirty;
  }, [files, serverFiles]);
  const preview = useMemo(() => {
    const text = Object.fromEntries(files.map((f) => [f.path, f.text]));
    return previewDocument(
      text[entry] !== undefined ? entry : (files[0]?.path ?? 'index.html'),
      text,
      assets,
      // the saved folder, so scripts, modules and fetches by relative path find the files that are not edited here
      boardFileUrl(canvasId, board.id, contentRev ?? 0, ''),
      { dirtyPaths, designSystem: dsInfo },
    );
  }, [files, entry, assets, canvasId, board.id, contentRev, dirtyPaths, dsInfo]);
  const lines = (activeFile?.text.match(/\n/g)?.length ?? 0) + 1;

  const clearDraft = () => {
    keepDraft.current = null;
    try {
      localStorage.removeItem(draftKey(canvasId, board.id));
    } catch {
      /* ignore */
    }
  };
  const save = async () => {
    setError(null);
    setPhase('busy');
    if ((await acquire()) !== 'ok') {
      setPhase((p) => (p === 'blocked' || p === 'lost' ? p : 'ready'));
      return;
    }
    try {
      if (overNewer.current) {
        await makeVersion(canvasId, { name: 'Before your unsaved text' });
        overNewer.current = false;
      }
      const out = await saveBoardContent(canvasId, board.id, {
        files,
        entry,
        baseContentRev: contentRev ?? 0,
        release: true,
      });
      has.current = false;
      setLocked(false);
      clearDraft();
      onSaved(out.board);
    } catch (e) {
      const f = canvasFailure(e);
      if (f.code === 'board_conflict' && f.latestAuthor === me) {
        await askWhichTab();
        return;
      }
      setError(f);
      setPhase(f.code === 'board_locked' ? 'lost' : 'ready');
      if (f.code === 'board_locked') setBlocker(f);
    }
  };
  // ---- the same frame saved from another tab: nothing is written over until the person picks ----
  const askWhichTab = async () => {
    try {
      const [src, c] = await Promise.all([fetchBoardSource(canvasId, board.id), fetchCanvas(canvasId)]);
      setOther({ files: src.files, entry: src.entry, rev: src.rev ?? 0, at: c.updatedAt, mine: Date.now() });
      setLater(false);
    } catch (e) {
      setError(canvasFailure(e));
    }
    setPhase('ready');
  };
  const write = async (content: { files: typeof files; entry: string }, base: number) => {
    await lockBoard(canvasId, board.id);
    return saveBoardContent(canvasId, board.id, { ...content, baseContentRev: base, release: true });
  };
  const keepThis = async () => {
    if (!other) return;
    setPhase('busy');
    try {
      await makeVersion(canvasId, { name: 'Saved in the other tab' });
      const out = await write({ files, entry }, other.rev);
      has.current = false;
      clearDraft();
      onSaved(out.board);
    } catch (e) {
      setError(canvasFailure(e));
      await askWhichTab();
    }
  };
  const takeOther = async () => {
    if (!other) return;
    const mine = { files, entry };
    let written: number | null = null; // this tab's text is in the frame, theirs is still to be put back
    setPhase('busy');
    try {
      // both go into History: theirs as it stands, then this one, and theirs is put back on top
      await makeVersion(canvasId, { name: 'Saved in the other tab' });
      const first = await write(mine, other.rev);
      written = first.board.content?.rev ?? 0;
      await makeVersion(canvasId, { name: 'Set aside in this tab' });
      const out = await write({ files: other.files, entry: other.entry }, first.board.content?.rev ?? 0);
      const rev = out.board.content?.rev ?? 0;
      onWritten?.(out.board);
      has.current = false;
      setLocked(false);
      revRef.current = rev;
      setContentRev(rev);
      setFiles(other.files);
      setServerFiles(Object.fromEntries(other.files.map((f) => [f.path, f.text])));
      setEntry(other.entry);
      setActive(other.entry);
      clearDraft();
      setOther(null);
      setError(null);
      setAside(mine);
      setPhase('ready');
    } catch (e) {
      setError(canvasFailure(e));
      if (written === null) await askWhichTab();
      else {
        // asking again from the server would offer this tab's text twice: keep theirs in hand and write over ours
        setOther({ ...other, rev: written });
        setPhase('ready');
      }
    }
  };
  const takeBack = () => {
    if (!aside) return;
    touched.current = true;
    setFiles(aside.files);
    setEntry(aside.entry);
    setActive(aside.entry);
    setAside(null);
  };
  const picture = (list: typeof files, page: string) =>
    previewDocument(
      page,
      Object.fromEntries(list.map((f) => [f.path, f.text])),
      assets,
      boardFileUrl(canvasId, board.id, contentRev ?? 0, ''),
    ).srcDoc;
  const saveAsNewBoard = async () => {
    setPhase('busy');
    try {
      const form = files.map((f) => ({ file: new Blob([f.text], { type: 'text/plain' }), path: f.path }));
      const out = await addBoard(canvasId, { kind: 'html', name: `${board.name} (mine)`, entry }, form);
      clearDraft();
      onNewBoard?.(out.board);
      onClose();
    } catch (e) {
      setError(canvasFailure(e));
      setPhase('lost');
    }
  };
  const cancel = () => {
    if (has.current) {
      has.current = false;
      setLocked(false);
      void unlockBoard(canvasId, board.id).catch(() => undefined);
    }
    onClose();
  };

  const setText = (text: string) => {
    const p = activeFile?.path;
    touch();
    touched.current = true;
    setFiles((fs) => fs.map((f) => (f.path === p ? { ...f, text } : f)));
    void acquire();
  };

  const addFile = (typed: string) => {
    const name = typed.trim();
    setNaming(false);
    if (!TEXT.test(name)) {
      setError({
        code: 'invalid_file',
        message:
          'Add an .html, .css, .js, .mjs, .svg, .json, .xml, .csv, .txt or .md file here. Pictures and fonts come with Replace content.',
        status: 422,
      });
      return;
    }
    touched.current = true;
    setFiles((fs) => [...fs, { path: name, text: '' }]);
    setActive(name);
    void acquire();
  };

  if (phase === 'blocked') {
    return createPortal(
      <div className={`${styles.scrim} ${styles.root}`} data-look={look} data-canvas-layer>
        <div
          className={styles.dialog}
          role="alertdialog"
          aria-label="Someone else is editing"
          data-testid="canvas-source-blocked"
        >
          <div className={styles.dialogHead}>
            {blocker?.code === 'board_locked'
              ? `${blocker.holder} is editing ${board.name}`
              : 'Could not open the frame'}
          </div>
          <div className={styles.dialogBody}>
            <div>
              {blocker?.code === 'board_locked'
                ? `${startedAgo(blocker.since)}You can still look, comment and move the frame. Editing is off until they save or leave.`
                : blocker?.message}
            </div>
            {blocker?.code === 'board_locked' && (
              <div className={styles.hint}>
                You can edit once they save or cancel, close the frame, or leave it alone for 10 minutes.
              </div>
            )}
          </div>
          <div className={styles.dialogFoot}>
            <button type="button" className={`${styles.btn} ${styles.btnPrimary}`} onClick={onClose} autoFocus>
              OK
            </button>
          </div>
        </div>
      </div>,
      document.body,
    );
  }

  return createPortal(
    <div
      className={`${styles.root} ${shell.shell} ${styles.sourceLayer}`}
      data-look={look}
      role="dialog"
      aria-modal="true"
      aria-label={`${readOnly ? 'Code of' : 'Edit'} ${board.name}`}
      data-testid="canvas-source-editor"
      data-canvas-layer
      ref={layer}
      tabIndex={-1}
      style={{ outline: 'none' }}
      onKeyDownCapture={(e) => {
        touch();
        if (e.key === 'Escape' && !composing(e)) {
          e.stopPropagation();
          cancel();
        }
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
          e.preventDefault();
          if (phase === 'ready' && !readOnly) void save();
        }
      }}
      onPointerDownCapture={touch}
    >
      <div className={styles.header}>
        <span className={styles.chip}>
          <CanvasIcon name="code" size={12} /> HTML
        </span>
        <b style={{ fontSize: 15 }}>{board.name}</b>
        <span className={styles.hint}>on canvas {canvasTitle}</span>
        <div className={styles.segmented} role="group" aria-label="Edit mode" style={{ marginLeft: 8 }}>
          {MODES.map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={editorMode === m}
              onClick={() => setEditorMode(m)}
              data-testid={`source-mode-${m}`}
            >
              {m === 'split' ? 'Split' : 'Code'}
            </button>
          ))}
        </div>
        <span className={styles.spacer} />
        {other && later && (
          <span className={styles.hint} data-testid="canvas-choose-later">
            Kept on this computer{' '}
            <button type="button" className={styles.btn} onClick={() => setLater(false)}>
              Choose now
            </button>
          </span>
        )}
        {phase === 'ready' && locked && (
          <span className={styles.chip} data-testid="canvas-locked-for-you">
            <CanvasIcon name="lock" size={12} /> Locked for you
          </span>
        )}
        {readOnly && <span className={styles.hint}>View only</span>}
        {phase === 'ready' && !locked && !readOnly && (
          <span className={styles.hint} data-testid="canvas-not-locked">
            Not locked until you edit
          </span>
        )}
        {draftKept && <span className={styles.hint}>Draft kept on this computer</span>}
        <button type="button" className={styles.btn} onClick={cancel} data-testid="canvas-source-cancel">
          {readOnly ? 'Close' : 'Cancel'}
        </button>
        {!readOnly && (
          <button
            type="button"
            className={`${styles.btn} ${styles.btnPrimary}`}
            disabled={phase !== 'ready'}
            onClick={() => void save()}
            data-testid="canvas-source-save"
          >
            {phase === 'busy' ? 'Saving…' : 'Save to canvas'}
          </button>
        )}
      </div>
      {idleWarn && phase === 'ready' && locked && (
        <div
          className={`${styles.bannerWarn}`}
          style={{
            padding: '8px 16px',
            borderBottom: '1px solid var(--lk-border)',
            display: 'flex',
            gap: 12,
            alignItems: 'center',
          }}
          role="status"
        >
          <CanvasIcon name="warning" size={16} /> You have been idle. The lock on {board.name} ends in about a minute so
          others can edit it.
          <button type="button" className={`${styles.btn} ${styles.btnSm}`} onClick={touch}>
            Keep editing
          </button>
        </div>
      )}
      {notice && (
        <div
          className={styles.bannerWarn}
          style={{
            padding: '8px 16px',
            borderBottom: '1px solid var(--lk-border)',
            display: 'flex',
            gap: 12,
            alignItems: 'center',
          }}
          role="status"
          data-testid="canvas-source-notice"
        >
          <CanvasIcon name="warning" size={16} /> {notice}
          <button type="button" className={`${styles.btn} ${styles.btnSm}`} onClick={() => setNotice(null)}>
            OK
          </button>
        </div>
      )}
      {error && (
        <div
          className={styles.bannerErr}
          style={{ padding: '10px 16px', borderBottom: '1px solid var(--lk-border)' }}
          role="alert"
          data-testid="canvas-source-error"
        >
          <b>
            {error.code === 'board_too_large'
              ? `This frame is ${formatFileSize(error.sizeBytes ?? size)}`
              : error.code === 'board_conflict'
                ? `${error.latestAuthor ?? 'Someone'} saved a newer version`
                : 'Could not save'}
          </b>
          <div style={{ fontSize: 13 }}>{error.message}</div>
          {error.code === 'board_conflict' && (
            <div style={{ fontSize: 13 }}>Your source stays in the editor. Saving it as a new frame keeps both.</div>
          )}
          <div style={{ marginTop: 6, display: 'flex', gap: 8 }}>
            <button type="button" className={`${styles.btn} ${styles.btnSm}`} onClick={() => setError(null)}>
              Back to editor
            </button>
            {error.code === 'board_conflict' && (
              <button type="button" className={`${styles.btn} ${styles.btnSm}`} onClick={() => void saveAsNewBoard()}>
                Save as new frame
              </button>
            )}
          </div>
        </div>
      )}
      {phase === 'lost' && (
        <div
          className={styles.bannerWarn}
          style={{ padding: '12px 16px', borderBottom: '1px solid var(--lk-border)' }}
          role="alert"
          data-testid="canvas-lock-lost"
        >
          <b>Your lock on {board.name} ended</b>
          <div style={{ fontSize: 13 }}>
            {blocker?.holder ? `${blocker.holder} is editing it now. ` : ''}Your changes are kept as a draft on this
            computer. Nothing is lost.
          </div>
          <div style={{ marginTop: 8, display: 'flex', gap: 8 }}>
            <button
              type="button"
              className={`${styles.btn} ${styles.btnSm} ${styles.btnPrimary}`}
              onClick={() => void saveAsNewBoard()}
            >
              Save as new frame
            </button>
            <button
              type="button"
              className={`${styles.btn} ${styles.btnSm}`}
              onClick={() => {
                void navigator.clipboard
                  ?.writeText(files.map((f) => `/* ${f.path} */\n${f.text}`).join('\n\n'))
                  .then(() => setCopied(true));
              }}
            >
              {copied ? 'Copied' : 'Copy my source'}
            </button>
          </div>
        </div>
      )}
      <div className={styles.sourceBody} style={{ display: 'flex', flex: 1, minHeight: 0 }}>
        <div className={styles.sourceCode} style={{ flex: editorMode === 'code' ? 1 : '0 0 44%', minWidth: 320 }}>
          <div className={styles.fileTabs} role="tablist">
            {files.map((f) => (
              <button
                key={f.path}
                type="button"
                role="tab"
                aria-selected={f.path === activeFile?.path}
                className={`${styles.tab} ${f.path === activeFile?.path ? styles.tabOn : ''}`}
                onClick={() => setActive(f.path)}
              >
                {f.path}
                {f.path === entry && <span className={styles.hint}>page</span>}
              </button>
            ))}
            {!readOnly && (
              <button type="button" className={styles.tab} onClick={() => setNaming(true)}>
                + Add file
              </button>
            )}
            <span className={styles.spacer} />
            <span className={styles.hint}>
              {lines} {lines === 1 ? 'line' : 'lines'} · {formatFileSize(size)}
            </span>
          </div>
          {phase === 'locking' ? (
            <div className={styles.hint} style={{ padding: 16 }}>
              Opening the source…
            </div>
          ) : (
            <textarea
              className={styles.editorArea}
              value={activeFile?.text ?? ''}
              spellCheck={false}
              aria-label={`Source of ${activeFile?.path ?? 'file'}`}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Tab' && !e.shiftKey) {
                  e.preventDefault();
                  const el = e.currentTarget;
                  const s = el.selectionStart;
                  setText(`${el.value.slice(0, s)}  ${el.value.slice(el.selectionEnd)}`);
                  requestAnimationFrame(() => el.setSelectionRange(s + 2, s + 2));
                }
              }}
              data-testid="canvas-source-text"
              disabled={phase !== 'ready'}
              readOnly={readOnly}
            />
          )}
        </div>
        {editorMode !== 'code' && (
          <div className={styles.sourcePreview} style={{ flex: 1, minWidth: 0 }}>
            <div className={styles.previewBar}>
              <ViewportControls value={viewport} onChange={setViewport} compact />
              <span
                className={styles.chip}
                style={{ background: 'var(--lk-accent-soft)', color: 'var(--lk-text)' }}
                title="Runs like the file opened in a browser"
              >
                Live preview
              </span>
              <span className={styles.spacer} />
              <span className={styles.hint}>
                {Math.round(board.w)} × {Math.round(board.h)}
              </span>
            </div>
            <div className={styles.previewStage}>
              {(() => {
                const dims = effectiveViewportDims(viewport);
                const frameW = dims.w > 0 ? dims.w : '100%';
                const frameH = dims.h > 0 ? dims.h : '100%';
                return (
                  <DeviceFrame
                    category={viewport.category}
                    showFrame={viewport.showFrame}
                    rotated={viewport.rotated}
                    title={board.name}
                  >
                    <iframe
                      className={styles.previewFrame}
                      style={{ width: frameW, height: frameH, minHeight: 420 }}
                      title="Live preview"
                      srcDoc={preview.srcDoc}
                      data-testid="canvas-source-preview"
                    />
                  </DeviceFrame>
                );
              })()}
            </div>
          </div>
        )}
      </div>
      {naming && (
        <FieldDialog
          title="Add a file"
          testId="canvas-add-code-file"
          submit="Add file"
          fields={[{ label: 'File name, for example style.css', value: 'style.css', maxLength: 120 }]}
          problem={([name]) =>
            !name.trim()
              ? 'Type a name.'
              : files.some((f) => f.path === name.trim())
                ? 'There is a file with this name already.'
                : null
          }
          onDone={([name]) => addFile(name)}
          onClose={() => setNaming(false)}
        />
      )}
      {stale && !readOnly && phase === 'ready' && (
        <AskDialog
          testId="canvas-stale-draft"
          wide
          title="You have text here that was never saved"
          onDismiss={cancel}
          choices={[
            {
              label: 'Use what I typed',
              tone: 'primary',
              focus: true,
              run: () => {
                overNewer.current = true;
                touched.current = true;
                setFiles(stale.files);
                setEntry(stale.entry);
                setActive(stale.entry);
                setDraftKept(true);
                setStale(null);
              },
            },
            {
              label: 'Use the newer frame',
              run: () => {
                clearDraft();
                setStale(null);
              },
            },
          ]}
        >
          <p>You typed it before “{board.name}” was changed, and it has not been saved.</p>
        </AskDialog>
      )}
      {other && !later && (
        <TwoTabs
          name={board.name}
          width={board.w}
          height={board.h}
          here={{ srcDoc: picture(files, entry), when: `Here, ${clock(other.mine)}` }}
          other={{ srcDoc: picture(other.files, other.entry), when: `Other tab, ${clock(other.at)}` }}
          busy={phase === 'busy'}
          onKeep={() => void keepThis()}
          onUseOther={() => void takeOther()}
          onLater={() => setLater(true)}
        />
      )}
      {aside && (
        <CanvasMessage
          message={{ key: 1, text: 'Showing the other one.', action: { label: 'Undo', run: takeBack } }}
          onGone={hideAside}
        />
      )}
    </div>,
    document.body,
  );
}
