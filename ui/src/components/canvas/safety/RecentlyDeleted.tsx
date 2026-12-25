import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchDeleted, restoreDeleted, type DeletedEntry, type Restored } from '../../../api/canvases';
import { CanvasIcon } from '../CanvasIcon';
import { byWhom, deletedWhen } from './when';
import styles from './safety.module.css';

interface Props {
  canvasId: string;
  me: string;
  canEdit: boolean;
  /** Save what is on screen first, so a delete just made is in the list. */
  settle: () => Promise<unknown>;
  onRestored: (restored: Restored) => Promise<unknown>;
  /** How many things are in the list, each time it is read. */
  onCount?: (count: number) => void;
  /** How many the editor counted last: another number than this list shows means that the list is out of date. */
  counted?: number;
  onClose: () => void;
  /** Whether it lies over the plane (closed with a cross) or in place of the lists of the open panel (a way back). */
  over?: boolean;
}

/** The deleted frames and pages of a canvas, each with its way back. */
export function RecentlyDeleted({ canvasId, me, canEdit, settle, onRestored, onCount, counted, onClose, over }: Props) {
  const [entries, setEntries] = useState<DeletedEntry[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState<{ entry: string | null } | null>(null);

  const count = useRef(onCount);
  count.current = onCount;

  // the editor makes a new `settle` on every render, and saving renders it again: `load` must not follow it
  const save = useRef(settle);
  save.current = settle;

  const load = useCallback(async () => {
    try {
      await save.current();
      const list = await fetchDeleted(canvasId);
      setEntries(list);
      count.current?.(list.length);
      setFailed((f) => (f?.entry ? f : null));
    } catch {
      setFailed({ entry: null });
    }
  }, [canvasId]);
  useEffect(() => {
    void load();
  }, [load]);
  const held = useRef<number | null>(null);
  held.current = entries?.length ?? null;
  useEffect(() => {
    if (counted !== undefined && held.current !== null && held.current !== counted) void load();
  }, [counted, load]);

  const bringBack = async (id: string) => {
    setBusy(id);
    setFailed(null);
    try {
      await settle();
      await onRestored(await restoreDeleted(canvasId, id));
      await load();
    } catch (e) {
      // gone already (brought back in another tab): the fresh list says so
      if ((e as { response?: { status?: number } }).response?.status === 404) await load();
      else setFailed({ entry: id });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className={`${styles.look} ${styles.list}`} data-testid="canvas-deleted">
      <div className={styles.head}>
        {!over && (
          <button type="button" className={styles.icon} onClick={onClose} aria-label="Back" data-hint="Back">
            <CanvasIcon name="left" size={14} />
          </button>
        )}
        <h2>Recently deleted</h2>
        {over && (
          <button type="button" className={styles.icon} onClick={onClose} aria-label="Close" data-hint="Close">
            <CanvasIcon name="close" size={14} />
          </button>
        )}
      </div>
      {failed && (
        <div className={styles.problem} role="alert">
          {failed.entry
            ? 'Could not bring it back. Your connection may be down.'
            : 'Could not load the list. Your connection may be down.'}
          <button
            type="button"
            className={`${styles.btn} ${styles.small}`}
            onClick={() => void (failed.entry ? bringBack(failed.entry) : load())}
          >
            Try again
          </button>
        </div>
      )}
      {!entries && !failed && [1, 2, 3].map((i) => <span key={i} className={styles.waiting} aria-hidden="true" />)}
      {entries?.length === 0 && (
        <div className={styles.hint}>
          Nothing has been deleted. Deleted frames and pages wait here until you bring them back.
        </div>
      )}
      {entries?.map((e) => (
        <div key={e.id} className={styles.card} data-testid="canvas-deleted-entry">
          <div className={styles.row}>
            <CanvasIcon name={e.kind === 'page' ? 'file' : 'frame'} size={14} />
            <strong className={styles.name} data-hint={e.name} data-hint-cut data-hint-side="right">
              {e.name}
            </strong>
          </div>
          <div className={styles.row}>
            <span className={styles.meta}>
              {byWhom(e.by, me)} · {deletedWhen(e.at)}
              {e.kind === 'page' && e.frames > 0 && ` · ${e.frames} ${e.frames === 1 ? 'frame' : 'frames'}`}
            </span>
            {canEdit && (
              <button
                type="button"
                className={`${styles.btn} ${styles.small}`}
                disabled={busy !== null}
                onClick={() => void bringBack(e.id)}
              >
                {busy === e.id ? 'Bringing back…' : 'Bring back'}
              </button>
            )}
          </div>
        </div>
      ))}
      {!!entries?.length && <div className={styles.hint}>Things deleted before this update are not listed here.</div>}
    </div>
  );
}
