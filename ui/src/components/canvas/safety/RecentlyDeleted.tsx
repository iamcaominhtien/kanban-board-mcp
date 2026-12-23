import { useCallback, useEffect, useState } from 'react';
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
  onClose: () => void;
}

/** The deleted frames and pages of a canvas, each with its way back. */
export function RecentlyDeleted({ canvasId, me, canEdit, settle, onRestored, onClose }: Props) {
  const [entries, setEntries] = useState<DeletedEntry[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState<{ entry: string | null } | null>(null);

  const load = useCallback(async () => {
    try {
      await settle();
      setEntries(await fetchDeleted(canvasId));
      setFailed((f) => (f?.entry ? f : null));
    } catch {
      setFailed({ entry: null });
    }
  }, [canvasId, settle]);
  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [onClose]);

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
    <div className={`${styles.look} ${styles.list}`} data-ui role="dialog" aria-label="Recently deleted">
      <div className={styles.head}>
        <button type="button" className={styles.icon} onClick={onClose} aria-label="Back to the canvas">
          <CanvasIcon name="left" size={14} />
        </button>
        <span>Recently deleted</span>
        <button type="button" className={styles.icon} onClick={onClose} aria-label="Close">
          <CanvasIcon name="close" size={14} />
        </button>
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
      {entries?.length === 0 && (
        <div className={styles.hint}>
          Nothing has been deleted. Deleted frames and pages wait here until you bring them back.
        </div>
      )}
      {entries?.map((e) => (
        <div key={e.id} className={styles.card} data-testid="canvas-deleted-entry">
          <div className={styles.row}>
            <CanvasIcon name={e.kind === 'page' ? 'file' : 'frame'} size={14} />
            <strong className={styles.name} title={e.name}>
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
