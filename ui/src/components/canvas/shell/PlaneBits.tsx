import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { canvasKeys, fetchVersion } from '../../../api/canvases';
import { CanvasStatic } from '../CanvasStatic';
import { useSize } from '../useWidth';
import { ShellIcon } from './ShellIcon';
import { orderedPages } from './names';
import plane from './Plane.module.css';
import styles from './Shell.module.css';

/** The room a small bar keeps to the edges of the plane, and to what it belongs to. */
const EDGE = 8;
/** Up to this many frames of an older version are drawn as they looked; more would make the window slow. */
const LIVE_UP_TO = 24;

/**
 * A small bar for what is selected: above it when there is room, else under its name, and always whole inside the part
 * of the plane that no panel covers.
 * @param props.at - The left edge and the top of what it belongs to, in pixels of the plane.
 * @param props.under - Where it goes instead when it would cover the name (or the words) of what it belongs to.
 * @param props.room - The width that no panel covers.
 */
export function FloatBar({
  at,
  under,
  room,
  label,
  children,
  testId,
  clear,
}: {
  at: { left: number; top: number };
  under: number;
  room: number;
  label: string;
  children: ReactNode;
  testId?: string;
  /** Room taken by buttons in the upper corners of the plane: the bar keeps beside them. */
  clear?: { left: number; right: number; height: number };
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 44 });
  // the bar's own words decide its size, so it is measured after each drawing
  // measured after every drawing on purpose; the same size again changes nothing, so it does not run in a circle
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const w = ref.current?.offsetWidth ?? 0;
    const h = ref.current?.offsetHeight ?? 44;
    setBox((b) => (b.w === w && b.h === h ? b : { w, h }));
  });
  const above = at.top - box.h - EDGE;
  const best = above >= EDGE ? above : Math.max(EDGE, under + EDGE);
  // on a narrow plane it goes under the buttons in the corners, not half under the panel
  const fits = !clear || best >= clear.height || box.w <= room - clear.left - Math.max(EDGE, clear.right);
  const top = fits ? best : clear.height;
  const beside = !!clear && top < clear.height;
  const from = beside ? Math.max(EDGE, clear.left) : EDGE;
  const to = room - (beside ? Math.max(EDGE, clear.right) : EDGE);
  return (
    <div
      ref={ref}
      className={`${styles.float} ${plane.bar}`}
      role="toolbar"
      aria-label={label}
      style={{
        left: Math.max(from, Math.min(at.left, to - box.w)),
        top,
        pointerEvents: 'auto',
      }}
      data-ui
      data-testid={testId}
    >
      {children}
    </div>
  );
}

/**
 * What an empty page says: what a frame is, and the two ways to add the first one.
 * @param props.whole - No page of the canvas has a frame.
 * @param props.focus - Its first button takes the focus (not while the name of a new page is typed).
 */
export function EmptyCard({
  canEdit,
  whole,
  focus,
  onAdd,
  onFiles,
}: {
  canEdit: boolean;
  whole: boolean;
  focus: boolean;
  onAdd: () => void;
  onFiles: () => void;
}) {
  return (
    <div className={styles.empty} data-ui data-testid="canvas-empty">
      <h3>This {whole ? 'canvas' : 'page'} is empty</h3>
      <p>A frame holds one page, picture, sketch or diagram. Put frames side by side to show a flow.</p>
      {canEdit && (
        <>
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 8 }}>
            <button type="button" autoFocus={focus} className={`${styles.btn} ${styles.primary}`} onClick={onAdd}>
              <ShellIcon name="frame" /> {whole ? 'Add your first frame' : 'Add a frame'}
            </button>
            <button type="button" className={styles.btn} onClick={onFiles}>
              <ShellIcon name="upload" /> Start from files
            </button>
          </div>
          <p className={styles.tiny}>You can also drop files here.</p>
        </>
      )}
    </div>
  );
}

/** A problem with saving, over the top of the plane, with what can be done about it. */
export function Trouble({
  title,
  children,
  actions,
  testId,
}: {
  title: string;
  children: ReactNode;
  actions: { label: string; run: () => void; main?: boolean; testId?: string }[];
  testId: string;
}) {
  return (
    <div className={plane.trouble} role="alert" data-ui data-testid={testId}>
      <ShellIcon name="warning" size={18} />
      <div>
        <b>{title}</b>
        {children}
        <div className={plane.troubleActions}>
          {actions.map((a) => (
            <button
              key={a.label}
              type="button"
              className={`${styles.btn} ${styles.small} ${a.main ? styles.primary : ''}`}
              onClick={a.run}
              data-testid={a.testId}
            >
              {a.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/** An older version of the page on show, over the plane; nothing in it can be changed. */
export function VersionPreview({
  canvasId,
  version,
  pageId,
  room,
  onBack,
}: {
  canvasId: string;
  version: number;
  pageId: string | null;
  /** The width that no panel covers. */
  room: number;
  onBack: () => void;
}) {
  const q = useQuery({
    queryKey: [...canvasKeys.versions(canvasId), 'one', version],
    queryFn: () => fetchVersion(canvasId, version),
    staleTime: Infinity,
  });
  const { ref, size } = useSize<HTMLDivElement>();
  const doc = q.data?.doc;
  // the page may not have been there yet: then the first one of that version
  const page = doc && (doc.pages.find((p) => p.id === pageId) ?? orderedPages(doc.pages)[0]);
  return (
    <div
      className={`${styles.preview} ${styles.dots}`}
      style={{ width: room }}
      data-ui
      data-testid="canvas-version-shown"
    >
      <div className={styles.banner} role="status">
        <ShellIcon name="history" />
        <span>
          You are looking at version {version}. Nothing is changed.
          {!!doc &&
            !!page &&
            doc.boards.filter((b) => b.page === page.id).length > LIVE_UP_TO &&
            ' With this many frames, only their outlines are drawn.'}
        </span>
        <button
          type="button"
          className={`${styles.btn} ${styles.small}`}
          onClick={onBack}
          data-testid="canvas-back-now"
        >
          Back to now
        </button>
      </div>
      <div ref={ref} style={{ width: '100%', height: '100%', display: 'grid', placeItems: 'center' }}>
        {doc && page && size.w > 0 ? (
          <CanvasStatic
            canvasId={canvasId}
            doc={doc}
            pageId={page.id}
            width={size.w}
            maxHeight={Math.max(200, size.h)}
            names
            bare
            live={LIVE_UP_TO}
          />
        ) : q.isError ? (
          <div className={styles.wait} role="alert">
            <span>This version could not be opened.</span>
            <button type="button" className={`${styles.btn} ${styles.small}`} onClick={() => void q.refetch()}>
              Try again
            </button>
          </div>
        ) : (
          <div className={styles.wait} role="status">
            <span className={styles.spinner} /> Opening version {version}…
          </div>
        )}
      </div>
    </div>
  );
}
