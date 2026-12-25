import { useEffect, useRef, useState } from 'react';
import type { CanvasBoard, CanvasPage } from '../../../api/canvases';
import { LiveBoardThumb } from '../EditorParts';
import { NameField } from './NameField';
import { ShellIcon } from './ShellIcon';
import { composing, kindOf, matches, moveBefore, sizeOf } from './names';
import { menuAt, menuAtPoint, type MenuAt } from './PopMenu';
import { useRowDrag } from './useRowDrag';
import styles from './Shell.module.css';

/** From this many frames the title says how many there are. */
const COUNT_FROM = 12;

export interface FramesProps {
  canvasId: string;
  /** The frames of the open page, in the order Present steps through. */
  frames: CanvasBoard[];
  /** Every frame and page, for "Search all pages". */
  all: CanvasBoard[];
  pages: CanvasPage[];
  selected: string[];
  /** Open comments by frame. */
  comments: Record<string, number>;
  canEdit: boolean;
  /** The frame whose name is being typed in this list. */
  renaming: string | null;
  setRenaming: (id: string | null) => void;
  /** Select these frames and show the one that was clicked. */
  onPick: (ids: string[], clicked: CanvasBoard) => void;
  onOpen: (b: CanvasBoard) => void;
  onRename: (id: string, name: string) => void;
  onReorder: (ids: string[]) => void;
  onComments: (b: CanvasBoard) => void;
  onMenu: (at: MenuAt, b: CanvasBoard) => void;
  onNew: () => void;
  /** Changes each time the search is asked for from elsewhere (Ctrl F on the plane). */
  findAsked?: number;
}

/** The frames of the open page, with search, order and names. */
export function FramesList(p: FramesProps) {
  const { frames, selected, canEdit, renaming, setRenaming } = p;
  const [find, setFind] = useState<string | null>(p.findAsked ? '' : null);
  const [everywhere, setEverywhere] = useState(false);
  const list = useRef<HTMLUListElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const kept = useRef(0); // where the full list was before the search
  const typed = (find ?? '').trim();
  const shown = typed ? (everywhere ? p.all : frames).filter((b) => matches(b.name, typed)) : frames;
  const ids = frames.map((b) => b.id);
  const drag = useRowDrag(list, canEdit && find === null, (id, before) => p.onReorder(moveBefore(ids, id, before)));

  const openFind = () => {
    if (find === null) kept.current = list.current?.scrollTop ?? 0;
    setFind((f) => f ?? '');
    field.current?.focus();
  };
  const closeFind = () => {
    setFind(null);
    setEverywhere(false);
    requestAnimationFrame(() => {
      if (!list.current) return;
      list.current.scrollTop = kept.current;
      list.current.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
    });
  };
  const asked = useRef(p.findAsked ?? 0);
  useEffect(() => {
    if (!p.findAsked || p.findAsked === asked.current) return;
    asked.current = p.findAsked;
    openFind();
    // only when it is asked for
  }, [p.findAsked]); // eslint-disable-line react-hooks/exhaustive-deps
  // the row of the frame selected on the plane comes into view
  const only = selected.length === 1 ? selected[0] : null;
  useEffect(() => {
    if (only) list.current?.querySelector(`[data-row="${only}"]`)?.scrollIntoView?.({ block: 'nearest' });
  }, [only]);

  const pick = (e: React.MouseEvent, b: CanvasBoard) => {
    if (drag.wasDrag()) return;
    if (e.shiftKey && selected.length && ids.includes(b.id)) {
      const from = ids.indexOf(selected.find((x) => ids.includes(x)) ?? b.id);
      const to = ids.indexOf(b.id);
      p.onPick(ids.slice(Math.min(from, to), Math.max(from, to) + 1), b);
    } else if (e.ctrlKey || e.metaKey)
      p.onPick(selected.includes(b.id) ? selected.filter((x) => x !== b.id) : [...selected, b.id], b);
    else p.onPick([b.id], b);
  };

  const row = (b: CanvasBoard, i: number) => {
    const on = selected.includes(b.id);
    const kind = kindOf(b);
    const at = ids.indexOf(b.id);
    const line = drag.state && drag.state.at === i ? styles.dropAbove : '';
    const last = drag.state && drag.state.at === shown.length && i === shown.length - 1 ? styles.dropBelow : '';
    return (
      <li
        key={b.id}
        data-row={b.id}
        className={`${styles.row} ${styles.frameRow} ${on ? styles.rowOn : ''} ${line} ${last} ${drag.state?.id === b.id ? styles.rowDrag : ''}`}
        onPointerDown={(e) => drag.start(e, b.id)}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          p.onMenu(menuAtPoint(e.clientX, e.clientY), b);
        }}
        data-testid="canvas-board-row"
      >
        <button
          type="button"
          className={styles.rowMain}
          aria-pressed={on}
          aria-label={`${b.name}, ${kind.name}, ${sizeOf(b)}`}
          data-hint={b.name}
          data-hint-cut
          data-hint-side="right"
          onClick={(e) => pick(e, b)}
          onDoubleClick={(e) => {
            if (canEdit && (e.target as HTMLElement).closest('[data-cut]')) setRenaming(b.id);
            else p.onOpen(b);
          }}
          onKeyDown={(e) => {
            if (!canEdit) return;
            const move = e.altKey && !typed && (e.key === 'ArrowUp' || e.key === 'ArrowDown');
            if (e.key !== 'F2' && !move) return;
            e.preventDefault();
            e.stopPropagation();
            if (e.key === 'F2') setRenaming(b.id);
            else if (e.key === 'ArrowUp' && at > 0) p.onReorder(moveBefore(ids, b.id, ids[at - 1]));
            else if (e.key === 'ArrowDown' && at < ids.length - 1)
              p.onReorder(moveBefore(ids, b.id, ids[at + 2] ?? null));
          }}
          style={renaming === b.id ? { flex: 'none' } : undefined}
        >
          {at >= 0 && <span className={styles.order}>{at + 1}</span>}
          <span className={styles.thumb}>
            <LiveBoardThumb canvasId={p.canvasId} board={b} w={38} h={34} />
          </span>
          {renaming !== b.id && (
            <span className={styles.frameText}>
              <span className={styles.rowName} data-cut>
                {b.name}
              </span>
              <span className={styles.frameSize}>
                <span data-hint={kind.name} style={{ display: 'inline-flex' }}>
                  <ShellIcon name={kind.icon} size={12} />
                </span>
                <span className={styles.sizeText}>{sizeOf(b)}</span>
              </span>
            </span>
          )}
        </button>
        {renaming === b.id && (
          <NameField
            value={b.name}
            label="Frame name"
            onDone={(name) => {
              setRenaming(null);
              if (name) p.onRename(b.id, name);
            }}
          />
        )}
        {!!p.comments[b.id] && renaming !== b.id && (
          <button
            type="button"
            className={styles.bubbles}
            aria-label={`${p.comments[b.id]} open comments on ${b.name}`}
            data-no-drag
            onClick={() => p.onComments(b)}
          >
            <ShellIcon name="comment" size={14} />
            {p.comments[b.id]}
          </button>
        )}
        {renaming !== b.id && (
          <button
            type="button"
            className={`${styles.mini} ${styles.rowMore}`}
            aria-label={`Menu of the frame ${b.name}`}
            aria-haspopup="menu"
            data-no-drag
            onClick={(e) => p.onMenu(menuAt(e.currentTarget), b)}
          >
            <ShellIcon name="more" size={14} />
          </button>
        )}
      </li>
    );
  };

  const title =
    typed && !(shown.length === 0 && !everywhere)
      ? `${everywhere ? 'All pages' : 'Frames'} · ${shown.length} found`
      : frames.length >= COUNT_FROM
        ? `Frames · ${frames.length}`
        : 'Frames';
  return (
    <div
      style={{ display: 'contents' }}
      onKeyDown={(e) => {
        // with the search open Escape brings back the full list, wherever the focus is in it
        if (e.key === 'Escape' && find !== null && !composing(e)) {
          e.stopPropagation();
          return closeFind();
        }
        if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'f') return;
        e.preventDefault();
        e.stopPropagation();
        openFind();
      }}
      data-testid="canvas-boards-panel"
    >
      <div className={styles.sec}>
        <h2>{title}</h2>
        {find === null ? (
          <button
            type="button"
            className={styles.mini}
            aria-label="Find a frame"
            data-hint="Find a frame"
            data-hint-keys="Ctrl F"
            onClick={openFind}
            data-testid="canvas-find-btn"
          >
            <ShellIcon name="search" size={14} />
          </button>
        ) : (
          <button
            type="button"
            className={styles.mini}
            aria-label="Close the search"
            data-hint="Close the search"
            onClick={closeFind}
          >
            <ShellIcon name="close" size={14} />
          </button>
        )}
      </div>
      {find !== null && (
        <div className={styles.field} style={{ marginBottom: 4 }}>
          <ShellIcon name="search" size={14} />
          <input
            ref={field}
            autoFocus
            value={find}
            placeholder="Find a frame"
            aria-label="Find a frame"
            onChange={(e) => {
              setFind(e.target.value);
              if (!e.target.value.trim()) setEverywhere(false);
            }}
            data-testid="canvas-find"
          />
          {find && (
            <button
              type="button"
              className={styles.mini}
              aria-label="Clear"
              onClick={() => {
                setFind('');
                setEverywhere(false);
                field.current?.focus();
              }}
            >
              <ShellIcon name="close" size={12} />
            </button>
          )}
        </div>
      )}
      {everywhere && typed ? (
        <ul className={`${styles.list} ${styles.frames}`}>
          {p.pages.map((page) => {
            const here = shown.filter((b) => b.page === page.id);
            return here.length ? (
              <li key={page.id} style={{ display: 'contents' }}>
                <div className={styles.group}>{page.name}</div>
                <ul style={{ display: 'contents', listStyle: 'none' }}>{here.map((b, i) => row(b, i))}</ul>
              </li>
            ) : null;
          })}
        </ul>
      ) : (
        <ul ref={list} className={`${styles.list} ${styles.frames}`}>
          {shown.map((b, i) => row(b, i))}
        </ul>
      )}
      {!shown.length && (
        <div className={styles.say}>
          {!typed
            ? 'No frames on this page yet.'
            : everywhere
              ? 'No frame on this canvas is named like that.'
              : 'No frame on this page is named like that.'}
          {(typed ? !everywhere : canEdit) && (
            <button
              type="button"
              className={`${styles.btn} ${styles.small} ${styles.wide}`}
              style={{ marginTop: 8 }}
              onClick={() => {
                if (!typed) return p.onNew();
                setEverywhere(true);
                field.current?.focus(); // this button goes away
              }}
            >
              {typed ? 'Search all pages' : 'New frame'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
