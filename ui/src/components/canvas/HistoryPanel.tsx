import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  canvasDownloadUrl,
  canvasFailure,
  canvasKeys,
  compareVersions,
  nameVersion,
  restoreVersion,
  sourceDiff,
  useCanvasVersions,
  type CanvasBoard,
  type CanvasVersion,
  type CompareRow,
} from '../../api/canvases';
import { absoluteTime, actorName, relativeTime } from '../../utils/relativeTime';
import { BoardFrame } from './BoardFrame';
import { AskDialog } from './safety/AskDialog';
import { ShellIcon } from './shell/ShellIcon';
import { composing } from './shell/names';
import { oneLine, type Say } from './shell/notify';
import { plainWords } from './shell/plainWords';
import { useDialogKeys } from './shell/useDialogKeys';
import { useLook } from './shell/useLook';
import { useWidth } from './useWidth';
import own from './shell/History.module.css';
import comments from './shell/Comments.module.css';
import styles from './shell/Shell.module.css';

interface Props {
  canvasId: string;
  canEdit: boolean;
  /** The older version shown on the plane; null is the canvas as it is now. */
  version: number | null;
  onVersion: (version: number | null) => void;
  /** Called after a restore, so the editor reloads. */
  onRestored: () => void;
  /** Saves what is on screen, so restoring keeps it in the version made first. */
  settle?: () => Promise<unknown>;
  /** A frame's name, to say which one somebody is editing. */
  frameName?: (boardId: string) => string;
  say: Say;
  hideMessage: () => void;
}

/** Why a version was made. */
function reasonOf(v: CanvasVersion): string {
  if (v.reason === 'auto') return 'Saved in Docs';
  if (v.reason === 'before_restore') return 'Before a restore';
  if (v.reason === 'create') return 'Created';
  if (v.reason === 'restore') {
    const from = /\d+/.exec(v.note ?? v.summary ?? '')?.[0];
    return from ? `Restored version ${from}` : 'Restored';
  }
  return 'Done';
}

/**
 * History, in the right panel: every Done, every restore and every 10 minutes of change in a Docs page makes a version
 * of the whole canvas. Picking an older one shows it on the plane; it can be named, compared, downloaded and restored
 * (which makes a new version, so nothing is lost).
 * @param props - The canvas, the version on show and what to do after a restore.
 */
export function HistoryPanel(p: Props) {
  const { canvasId, canEdit, version, onVersion, settle, say } = p;
  const q = useCanvasVersions(canvasId);
  const qc = useQueryClient();
  const versions = q.data ?? [];
  const newest = versions[0]?.version ?? null;
  const picked = version ?? newest;
  const [held, setHeld] = useState<{ version: number; holder: string; frame: string } | null>(null);
  const [asking, setAsking] = useState<CanvasVersion | null>(null);
  const [naming, setNaming] = useState<number | null>(null);
  const [compare, setCompare] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const refresh = () => qc.invalidateQueries({ queryKey: canvasKeys.versions(canvasId) });

  const restore = async (n: number) => {
    setBusy(true);
    setHeld(null);
    try {
      await settle?.();
      await restoreVersion(canvasId, n);
      onVersion(null);
      p.onRestored();
      await refresh();
      // the version made just before the restore is the way back
      const list = qc.getQueryData<CanvasVersion[]>(canvasKeys.versions(canvasId)) ?? [];
      const before = list.find((v) => v.reason === 'before_restore' && v.version > n);
      say(
        `Version ${n} is back.`,
        before && {
          label: 'Undo',
          run: () => {
            p.hideMessage();
            void restoreVersion(canvasId, before.version)
              .then(() => {
                p.onRestored();
                return refresh();
              })
              .catch((e: unknown) => say(oneLine('Could not undo', plainWords(e))));
          },
        },
      );
    } catch (e) {
      const f = canvasFailure(e);
      const by = f.locks?.[0];
      if (f.code === 'board_locked' && by)
        setHeld({ version: n, holder: by.holder, frame: p.frameName?.(by.boardId) ?? 'a frame' });
      else say(oneLine('Could not restore', plainWords(e)));
    } finally {
      setBusy(false);
    }
  };
  const name = async (n: number, words: string) => {
    setNaming(null);
    try {
      await nameVersion(canvasId, n, words.trim() || null);
      await refresh();
    } catch (e) {
      say(oneLine('Could not save the name', plainWords(e)));
    }
  };

  return (
    <div style={{ display: 'contents' }} data-testid="canvas-history">
      {q.isError ? (
        <div className={comments.problem} role="alert">
          History could not be loaded.
          <button type="button" className={`${styles.btn} ${styles.small}`} onClick={() => void q.refetch()}>
            Try again
          </button>
        </div>
      ) : (
        <p className={comments.line}>
          {q.data && !versions.length
            ? 'No versions yet. One is made when you press Done.'
            : 'Versions of the whole canvas.'}
        </p>
      )}
      {q.isPending &&
        [1, 2, 3].map((i) => (
          <div key={i} className={comments.card} aria-hidden="true">
            <span className={styles.skel} style={{ width: '40%' }} />
            <span className={styles.skel} style={{ width: '80%' }} />
          </div>
        ))}
      {versions.map((v) => (
        <div key={v.version} style={{ display: 'contents' }}>
          {naming === v.version ? (
            <NameVersion v={v} onCancel={() => setNaming(null)} onSave={(words) => void name(v.version, words)} />
          ) : (
            <button
              type="button"
              className={own.version}
              aria-pressed={picked === v.version}
              onClick={() => onVersion(v.version === newest ? null : v.version)}
              data-testid="canvas-version"
            >
              <span className={own.top}>
                Version {v.version}
                {v.name && (
                  <span className={own.tag} data-hint={v.name} data-hint-cut>
                    {v.name}
                  </span>
                )}
              </span>
              <span className={own.when} data-hint={absoluteTime(v.createdAt)}>
                {relativeTime(v.createdAt)} · {actorName(v.author)}
              </span>
              {reasonOf(v)}
            </button>
          )}
          {picked === v.version && naming !== v.version && (
            <>
              {canEdit &&
                (v.version === newest ? (
                  <button
                    type="button"
                    className={`${styles.btn} ${styles.small}`}
                    aria-disabled="true"
                    data-hint="This is the current version"
                  >
                    This is the current version
                  </button>
                ) : (
                  <button
                    type="button"
                    className={`${styles.btn} ${styles.small} ${styles.primary}`}
                    disabled={busy}
                    onClick={() => setAsking(v)}
                    data-testid="canvas-restore"
                  >
                    Restore this version
                  </button>
                ))}
              <div className={comments.pair}>
                {canEdit && (
                  <button
                    type="button"
                    className={`${styles.btn} ${styles.small}`}
                    onClick={() => setNaming(v.version)}
                    data-testid="canvas-name-version"
                  >
                    <ShellIcon name="text" size={14} /> Name…
                  </button>
                )}
                <button
                  type="button"
                  className={`${styles.btn} ${styles.small}`}
                  aria-disabled={v.version <= 1 || undefined}
                  data-hint={v.version <= 1 ? 'There is nothing before it' : undefined}
                  onClick={() => v.version > 1 && setCompare(v.version)}
                  data-testid="canvas-compare"
                >
                  <ShellIcon name="copy" size={14} /> Compare
                </button>
              </div>
              <a
                className={`${styles.btn} ${styles.small}`}
                href={canvasDownloadUrl(canvasId, undefined, v.version)}
                download
              >
                <ShellIcon name="download" size={14} /> Download ZIP
              </a>
              {canEdit && v.version !== newest && (
                <p className={comments.line}>Restoring makes a new version. Nothing is lost.</p>
              )}
            </>
          )}
        </div>
      ))}
      {asking && (
        <AskDialog
          testId="canvas-restore-ask"
          title={`Restore version ${asking.version}?`}
          onDismiss={() => setAsking(null)}
          choices={[
            { label: 'Cancel', focus: true, run: () => setAsking(null) },
            {
              label: 'Restore',
              tone: 'primary',
              run: () => {
                setAsking(null);
                void restore(asking.version);
              },
            },
          ]}
        >
          <p>Every page and frame goes back to how it looked on {absoluteTime(asking.createdAt)}.</p>
          <p>How it looks now is saved first as a new version in History, so you can return to it.</p>
        </AskDialog>
      )}
      {held && (
        <AskDialog
          testId="canvas-restore-held"
          title={`Cannot restore version ${held.version} now`}
          onDismiss={() => setHeld(null)}
          choices={[
            { label: 'Close', run: () => setHeld(null) },
            { label: 'Try again', tone: 'primary', focus: true, run: () => void restore(held.version) },
          ]}
        >
          <p>Someone is editing a frame. Try again when they finish.</p>
          <p>
            Nothing was changed. {held.holder} is editing “{held.frame}”.
          </p>
        </AskDialog>
      )}
      {compare != null && <ComparePane canvasId={canvasId} b={compare} onClose={() => setCompare(null)} />}
    </div>
  );
}

function NameVersion({
  v,
  onCancel,
  onSave,
}: {
  v: CanvasVersion;
  onCancel: () => void;
  onSave: (words: string) => void;
}) {
  const [words, setWords] = useState(v.name ?? '');
  return (
    <form
      className={own.naming}
      onSubmit={(e) => {
        e.preventDefault();
        onSave(words);
      }}
    >
      <label style={{ display: 'contents' }}>
        Name of version {v.version}
        <input
          autoFocus
          className={styles.field}
          value={words}
          maxLength={80}
          onFocus={(e) => e.target.select()}
          onChange={(e) => setWords(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Escape' || composing(e)) return;
            e.stopPropagation();
            onCancel();
          }}
          data-testid="canvas-version-name"
        />
      </label>
      <div className={comments.pair}>
        <button type="button" className={`${styles.btn} ${styles.small}`} onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className={`${styles.btn} ${styles.small} ${styles.primary}`}>
          Save name
        </button>
      </div>
    </form>
  );
}

const STATE: Record<CompareRow['state'], string> = {
  changed: 'Changed',
  added: 'Added',
  removed: 'Removed',
  same: 'Same',
};

function ComparePane({ canvasId, b, onClose }: { canvasId: string; b: number; onClose: () => void }) {
  const a = b - 1;
  const box = useRef<HTMLDivElement>(null);
  const look = useLook();
  useDialogKeys(box, onClose);
  const [rows, setRows] = useState<CompareRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [pick, setPick] = useState<string | null>(null);
  const [diff, setDiff] = useState<{ path: string; diff: string }[] | null>(null);
  useEffect(() => {
    let off = false;
    compareVersions(canvasId, a, b)
      .then((r) => !off && setRows(r.boards.filter((x) => x.state !== 'same')))
      .catch(() => !off && setFailed(true));
    return () => {
      off = true;
    };
  }, [canvasId, a, b]);
  const { ref, width } = useWidth<HTMLDivElement>(700);
  const show = rows?.find((r) => r.boardId === pick) ?? rows?.[0];
  const shown = show?.boardId;
  useEffect(() => setDiff(null), [shown]);
  useEffect(() => box.current?.querySelector<HTMLElement>('[data-close]')?.focus(), []);
  const hasCode = !!show && (show.kind === 'html' || show.kind === 'empty') && show.state === 'changed';
  const side = (bd: CanvasBoard | null, label: string, note?: string) => (
    <div className={own.cSide}>
      <h3>
        {label}
        {note && <span className={own.state}>{note}</span>}
      </h3>
      {bd ? (
        <div className={own.cFrame}>
          <BoardFrame
            canvasId={canvasId}
            board={bd}
            scale={Math.min(1, ((width - 16) / 2 - 2) / bd.w)}
            live
            rev={bd.content?.rev}
          />
        </div>
      ) : (
        <div className={own.cNone}>Not in this version</div>
      )}
    </div>
  );
  return createPortal(
    <div
      ref={box}
      className={own.compare}
      role="dialog"
      aria-modal="true"
      aria-label="Compare versions"
      data-look={look}
      data-canvas-layer
      data-testid="canvas-compare-view"
    >
      <div className={own.cHead}>
        <h2>
          Version {b} compared with version {a}
        </h2>
        <button
          type="button"
          className={`${styles.btn} ${diff ? styles.on : ''}`}
          disabled={!hasCode}
          onClick={() =>
            diff
              ? setDiff(null)
              : void sourceDiff(canvasId, show!.boardId, a, b)
                  .then((r) => setDiff(r.files))
                  .catch(() => setFailed(true))
          }
          data-testid="canvas-source-diff-btn"
        >
          {diff ? 'Close code view' : 'Open code view'}
        </button>
        <button
          type="button"
          className={`${styles.btn} ${styles.icon}`}
          aria-label="Close"
          onClick={onClose}
          data-close
        >
          <ShellIcon name="close" />
        </button>
      </div>
      <div className={own.cBody}>
        {failed && <p role="alert">Could not compare them. Check your connection, then try again.</p>}
        {!failed && !rows && <span className={styles.spinner} aria-label="Loading" />}
        {rows && !rows.length && (
          <p className={comments.line}>Nothing on the frames differs between these two versions.</p>
        )}
        {!!rows?.length && (
          <div className={own.cList}>
            <div className={styles.sec}>
              <h2>Frames that differ</h2>
            </div>
            {rows.map((r) => (
              <button
                key={r.boardId}
                type="button"
                className={own.pick}
                aria-pressed={r.boardId === show?.boardId}
                onClick={() => setPick(r.boardId)}
              >
                <ShellIcon name="frame" size={14} />
                <span title={r.name}>{r.name}</span>
                <small>{STATE[r.state]}</small>
              </button>
            ))}
          </div>
        )}
        <div className={own.cMain} ref={ref}>
          {show &&
            (diff ? (
              diff.map((f) => (
                <div key={f.path}>
                  <b>{f.path}</b>
                  <pre className={own.diff}>
                    {f.diff.split('\n').map((line, i) => (
                      <span
                        key={i}
                        className={
                          line.startsWith('+') && !line.startsWith('+++')
                            ? own.add
                            : line.startsWith('-') && !line.startsWith('---')
                              ? own.del
                              : undefined
                        }
                      >
                        {line || ' '}
                      </span>
                    ))}
                  </pre>
                </div>
              ))
            ) : (
              <div className={own.cPair}>
                {side(show.a, 'Before')}
                {side(show.b, 'After', STATE[show.state])}
              </div>
            ))}
        </div>
      </div>
    </div>,
    document.body,
  );
}
