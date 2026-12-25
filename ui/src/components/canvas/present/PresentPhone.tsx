import { useEffect, useRef, useState, type ReactNode, type TouchEvent } from 'react';
import { PopMenu, menuAt, type MenuAt } from '../shell/PopMenu';
import { ShellIcon } from '../shell/ShellIcon';
import { swipeOf } from './frameWiring';
import styles from './Present.module.css';

export type Sheet = 'pages' | 'comments' | null;

/**
 * Closes a sheet with the back gesture too: the open sheet is one step of the browser's history.
 */
function useBackCloses(open: boolean, close: () => void) {
  const latest = useRef(close);
  latest.current = close;
  const leaving = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (!open) return;
    window.clearTimeout(leaving.current);
    if (!window.history.state?.canvasSheet)
      window.history.pushState({ ...window.history.state, canvasSheet: true }, '');
    const pop = () => latest.current();
    window.addEventListener('popstate', pop);
    return () => {
      window.removeEventListener('popstate', pop);
      // a moment later: the step is kept when the sheet is only drawn again
      leaving.current = window.setTimeout(() => {
        if (window.history.state?.canvasSheet) window.history.back();
      });
    };
  }, [open]);
}

/** The line that says why a phone offers no way to edit. */
function ReadOnlyLine({ canEdit }: { canEdit: boolean }) {
  return <p className={styles.readOnly}>Read only on a phone.{canEdit ? ' Edit on a computer.' : ''}</p>;
}

/** The frame on a phone, with its name and place above it and the read only line under it. */
export function PhoneCaptioned({
  name,
  position,
  canEdit,
  children,
}: {
  name: string;
  /** "1 of 3" within the page. */
  position: string;
  canEdit: boolean;
  children: ReactNode;
}) {
  return (
    <>
      <p className={styles.phoneName}>
        <b>{name}</b> <span data-testid="present-position">{position}</span>
      </p>
      {children}
      <ReadOnlyLine canEdit={canEdit} />
    </>
  );
}

/** Present on a phone: one frame at a time, the pages and comments in sheets from below. Read only. */
export function PresentPhone({
  title,
  name,
  pageName,
  pages,
  pageId,
  onPage,
  onClose,
  onPrev,
  onNext,
  canEdit,
  sheet,
  onSheet,
  comments,
  onDownload,
  onCopy,
  children,
}: {
  /** The canvas. */
  title: string;
  /** The frame shown, empty when the page has none. */
  name: string;
  pageName: string;
  pages: { id: string; name: string; frames: number }[];
  pageId: string | null;
  onPage: (id: string) => void;
  onClose: () => void;
  /** `null` at either end of the page. */
  onPrev: (() => void) | null;
  onNext: (() => void) | null;
  canEdit: boolean;
  sheet: Sheet;
  onSheet: (s: Sheet) => void;
  comments: ReactNode;
  onDownload: () => void;
  onCopy: () => void;
  /** The frame and the messages over it. */
  children: ReactNode;
}) {
  const [more, setMore] = useState<MenuAt | null>(null);
  const from = useRef<{ x: number; y: number } | null>(null);
  useBackCloses(!!sheet, () => onSheet(null));
  const down = (e: TouchEvent) => {
    from.current = { x: e.touches[0].screenX, y: e.touches[0].screenY };
  };
  const up = (e: TouchEvent) => {
    const dir = swipeOf(from.current, e.changedTouches[0]);
    from.current = null;
    if (dir === 1) onNext?.();
    if (dir === -1) onPrev?.();
  };
  return (
    <>
      <header className={styles.phoneHead}>
        <button type="button" className={styles.icon} aria-label="Close" onClick={onClose} data-testid="present-exit">
          <ShellIcon name="left" />
        </button>
        <b>{title}</b>
        <button
          type="button"
          className={styles.icon}
          aria-label="Comments"
          onClick={() => onSheet('comments')}
          data-testid="present-comments-toggle"
        >
          <ShellIcon name="comment" />
        </button>
        <button
          type="button"
          className={styles.icon}
          aria-label="More"
          aria-haspopup="menu"
          onClick={(e) => setMore(more ? null : menuAt(e.currentTarget, true))}
        >
          <ShellIcon name="more" />
        </button>
      </header>
      <div className={styles.phoneStage} onTouchStart={down} onTouchEnd={up}>
        {children}
      </div>
      {!name && <ReadOnlyLine canEdit={canEdit} />}
      <footer className={styles.phoneFoot}>
        <button type="button" className={styles.button} disabled={!onPrev} onClick={() => onPrev?.()}>
          <ShellIcon name="left" size={14} /> Previous
        </button>
        <button type="button" className={styles.button} onClick={() => onSheet('pages')} data-testid="present-page">
          {pageName} · Pages
        </button>
        <button type="button" className={styles.button} disabled={!onNext} onClick={() => onNext?.()}>
          <ShellIcon name="right" size={14} /> Next
        </button>
      </footer>
      {sheet && (
        <div className={styles.under} onMouseDown={(e) => e.target === e.currentTarget && onSheet(null)}>
          {sheet === 'pages' ? (
            <div className={styles.sheet} role="dialog" aria-label="Pages" data-testid="present-pages">
              <h2>PAGES</h2>
              {pages.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={styles.pageRow}
                  aria-current={p.id === pageId ? 'true' : undefined}
                  onClick={() => {
                    onSheet(null);
                    onPage(p.id);
                  }}
                >
                  <b>{p.name}</b>
                  <span>
                    {p.frames} {p.frames === 1 ? 'frame' : 'frames'}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <div className={`${styles.sheet} ${styles.sheetComments}`}>{comments}</div>
          )}
        </div>
      )}
      {more && (
        <PopMenu
          at={more}
          label="More"
          testId="present-more"
          onClose={() => setMore(null)}
          entries={[
            { label: 'Download', icon: 'download', run: onDownload },
            { label: 'Copy link', icon: 'link', run: onCopy },
          ]}
        />
      )}
    </>
  );
}
