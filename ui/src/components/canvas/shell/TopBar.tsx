import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ShellIcon, type ShellIconName } from './ShellIcon';
import { composing } from './names';
import { menuAt, type MenuAt } from './PopMenu';
import { setLook, useLook } from './useLook';
import styles from './Shell.module.css';

/** What the bar says about saving. */
export type SavedWord = 'Saved' | 'Saving…' | 'Kept on this computer' | 'Not saved';

interface Props {
  title: string;
  onTitle: (name: string) => void;
  /** Where the canvas belongs: "in KAN-142", or the path in Docs. */
  where: ReactNode;
  /** The open page, shown while the list of pages is folded away; null hides it. */
  pageName: string | null;
  /** The ⋯ menu is open. */
  moreOpen: boolean;
  onPages: () => void;
  saved: SavedWord;
  canEdit: boolean;
  /** A Docs page saves as it goes: no Done, and Share. */
  isPage: boolean;
  /** It stays open whatever is pressed (a Workspace tab). */
  inline: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  history: boolean;
  onHistory: () => void;
  comments: boolean;
  openComments: number;
  onComments: () => void;
  onPresent: () => void;
  onMore: (at: MenuAt) => void;
  onShare: () => void;
  onDone: () => void;
  onClose: () => void;
  busy: boolean;
}

/** A control drawn as an icon; its name and shortcut show as a hint. */
export function IconButton({
  name,
  icon,
  keys,
  on,
  off,
  onClick,
  testId,
  children,
  popup,
  open,
}: {
  name: string;
  icon: ShellIconName;
  keys?: string;
  on?: boolean;
  off?: boolean;
  onClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
  testId?: string;
  children?: ReactNode;
  popup?: boolean;
  open?: boolean;
}) {
  return (
    <button
      type="button"
      className={`${styles.btn} ${children ? '' : styles.icon} ${popup ? '' : styles.ghost} ${on || open ? styles.on : ''}`}
      aria-label={name}
      aria-pressed={on}
      aria-haspopup={popup ? 'menu' : undefined}
      aria-expanded={popup ? !!open : undefined}
      aria-disabled={off || undefined}
      data-hint={name}
      data-hint-keys={keys}
      onClick={(e) => !off && onClick(e)}
      data-testid={testId}
    >
      <ShellIcon name={icon} />
      {children}
    </button>
  );
}

/** The bar at the top of the editor: the name, where it belongs, whether it is saved, and what acts on the whole canvas. */
export function TopBar(p: Props) {
  const look = useLook();
  const next = look === 'dark' ? 'Light look' : 'Dark look';
  const [typed, setTyped] = useState(p.title);
  const back = useRef(false);
  useEffect(() => setTyped(p.title), [p.title]);
  return (
    <div className={styles.bar} data-bar>
      <div className={styles.barIn}>
        {p.canEdit ? (
          <input
            className={styles.name}
            value={typed}
            maxLength={200}
            aria-label="Canvas name"
            data-hint={typed}
            data-hint-cut
            onChange={(e) => setTyped(e.target.value)}
            onBlur={() => {
              const name = back.current ? '' : typed.trim();
              back.current = false;
              if (name && name !== p.title) p.onTitle(name);
              else setTyped(p.title);
            }}
            onKeyDown={(e) => {
              if (composing(e) || (e.key !== 'Enter' && e.key !== 'Escape')) return;
              e.stopPropagation();
              back.current = e.key === 'Escape';
              e.currentTarget.blur();
            }}
            data-testid="canvas-title"
          />
        ) : (
          <h1 className={styles.name} data-hint={p.title} data-hint-cut data-testid="canvas-title">
            {p.title}
          </h1>
        )}
        <span className={styles.sub}>
          <span>{p.where}</span>
        </span>
        {p.pageName && (
          <button
            type="button"
            className={`${styles.btn} ${styles.ghost} ${styles.pageLink}`}
            aria-label={`Page ${p.pageName}, all pages`}
            data-hint="Pages"
            onClick={p.onPages}
            data-testid="canvas-page-link"
          >
            <ShellIcon name="page" size={14} />
            <span>{p.pageName}</span>
            <ShellIcon name="down" size={12} />
          </button>
        )}
        {p.canEdit ? (
          <span
            className={styles.saved}
            role="status"
            data-hint={p.saved}
            data-testid={p.saved === 'Kept on this computer' ? 'canvas-draft-kept' : 'canvas-saved'}
          >
            <ShellIcon name={p.saved === 'Saved' ? 'check' : p.saved === 'Saving…' ? 'redo' : 'warning'} size={14} />
            <span className={styles.savedWord}>{p.saved}</span>
          </span>
        ) : (
          <span className={styles.saved} data-hint="View only" data-testid="canvas-view-only">
            <ShellIcon name="info" size={14} />
            <span className={styles.savedWord}>View only</span>
          </span>
        )}
        <span className={styles.grow} />
        {p.canEdit && (
          <>
            <IconButton
              name="Undo"
              icon="undo"
              keys="Ctrl Z"
              off={!p.canUndo}
              onClick={p.onUndo}
              testId="canvas-undo"
            />
            <IconButton
              name="Redo"
              icon="redo"
              keys="Ctrl Shift Z"
              off={!p.canRedo}
              onClick={p.onRedo}
              testId="canvas-redo"
            />
          </>
        )}
        <IconButton
          name={next}
          icon={look === 'dark' ? 'sun' : 'moon'}
          keys="Shift D"
          onClick={() => setLook(look === 'dark' ? 'light' : 'dark')}
          testId="canvas-look"
        />
        <IconButton name="History" icon="history" on={p.history} onClick={p.onHistory} testId="canvas-history-btn" />
        <IconButton name="Comments" icon="comment" on={p.comments} onClick={p.onComments} testId="canvas-comments-btn">
          {p.openComments > 0 && <span>{p.openComments}</span>}
        </IconButton>
        <button
          type="button"
          className={styles.btn}
          aria-label="Present"
          data-hint="Present"
          data-hint-keys="P"
          onClick={p.onPresent}
          data-testid="canvas-present-btn"
        >
          <ShellIcon name="play" size={14} />
          <span className={styles.word}>Present</span>
        </button>
        <IconButton
          name="More"
          icon="more"
          popup
          open={p.moreOpen}
          onClick={(e) => p.onMore(menuAt(e.currentTarget, true))}
          testId="canvas-download-btn"
        />
        {p.isPage ? (
          <button type="button" className={styles.btn} onClick={p.onShare} data-testid="canvas-share">
            <ShellIcon name="link" /> <span className={styles.word}>Share</span>
          </button>
        ) : p.canEdit ? (
          <button
            type="button"
            className={`${styles.btn} ${styles.primary}`}
            disabled={p.busy}
            onClick={p.onDone}
            data-testid="canvas-done"
          >
            Done
          </button>
        ) : (
          <button type="button" className={styles.btn} onClick={p.onClose} data-testid="canvas-close">
            Close
          </button>
        )}
      </div>
    </div>
  );
}
