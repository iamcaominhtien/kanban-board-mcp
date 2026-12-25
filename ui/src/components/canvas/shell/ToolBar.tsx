import type { ReactNode } from 'react';
import type { CommentDrawMode } from '../BoardAnnotator';
import { ZOOM_MAX, ZOOM_MIN } from '../planeMath';
import { ShellIcon, type ShellIconName } from './ShellIcon';
import { IconButton } from './TopBar';
import insert from './InsertPanel.module.css';
import styles from './Shell.module.css';

export type Tool = 'select' | 'hand' | 'board' | 'label' | 'note' | 'arrow' | 'comment';

/** The tools in the order of the bar, each with its key. */
export const TOOLS: { id: Tool; key: string; name: string; icon: ShellIconName }[] = [
  { id: 'select', key: 'V', name: 'Select', icon: 'select' },
  { id: 'hand', key: 'H', name: 'Hand', icon: 'hand' },
  { id: 'board', key: 'B', name: 'Frame', icon: 'frame' },
  { id: 'label', key: 'T', name: 'Text', icon: 'text' },
  { id: 'note', key: 'N', name: 'Note', icon: 'note' },
  { id: 'arrow', key: 'A', name: 'Arrow', icon: 'arrow' },
  { id: 'comment', key: 'C', name: 'Comment', icon: 'pin' },
];

const WAYS: { id: CommentDrawMode; name: string; hint: string }[] = [
  { id: 'pin', name: 'Pin', hint: 'Click a spot' },
  { id: 'element', name: 'Element', hint: 'Click one part of a frame' },
  { id: 'box', name: 'Box', hint: 'Drag a box around an area' },
  { id: 'freehand', name: 'Draw', hint: 'Draw around an area' },
];

/** The bar at the bottom: the tools, and above it the choices of the tool in hand. */
export function ToolBar({
  tool,
  onTool,
  canEdit,
  canComment,
  way,
  writing,
  onWay,
  onAdd,
  canSketch,
  canDiagram,
  inside = false,
  inserting = false,
  onInsert,
  tip = false,
  first,
}: {
  tool: Tool;
  onTool: (tool: Tool) => void;
  canEdit: boolean;
  canComment: boolean;
  way: CommentDrawMode;
  /** A comment is being written: the choices of the tool step aside. */
  writing: boolean;
  onWay: (way: CommentDrawMode) => void;
  onAdd: (what: 'empty' | 'file' | 'sketch' | 'diagram') => void;
  canSketch: boolean;
  canDiagram: boolean;
  /** A frame is open: the tools that put things on the plane step aside. */
  inside?: boolean;
  /** The insert list is open. */
  inserting?: boolean;
  onInsert?: () => void;
  /** Say how to add the first element of a blank frame. */
  tip?: boolean;
  /** Insert was pressed with no frame to insert into: make one. */
  first?: () => void;
}) {
  const shown = TOOLS.filter((t) =>
    inside && !['select', 'hand', 'label', 'comment'].includes(t.id)
      ? false
      : t.id === 'comment'
        ? canComment
        : canEdit || t.id === 'select' || t.id === 'hand',
  );
  const add = (what: Parameters<typeof onAdd>[0], label: string, off = false) => (
    <button
      type="button"
      className={`${styles.btn} ${styles.small}`}
      disabled={off}
      onClick={() => onAdd(what)}
      data-testid={`canvas-add-${what}`}
    >
      {label}
    </button>
  );
  return (
    <div
      className={`${styles.float} ${styles.tools}`}
      data-ui
      role="toolbar"
      aria-label="Tools"
      data-testid="canvas-tools"
    >
      {tool === 'board' && canEdit && (
        <div
          className={`${styles.float} ${styles.above}`}
          role="group"
          aria-label="Add a frame"
          data-testid="canvas-add-bar"
        >
          <span className={styles.aboveWord}>Drag to draw, or add:</span>
          {add('empty', 'Empty')}
          {add('file', 'From a file…')}
          {add('sketch', 'Sketch…', !canSketch)}
          {add('diagram', 'Diagram…', !canDiagram)}
        </div>
      )}
      {tool === 'comment' && canComment && !writing && (
        <div
          className={`${styles.float} ${styles.above}`}
          role="group"
          aria-label="How to point at something"
          data-testid="canvas-comment-mode-bar"
        >
          {WAYS.map((w) => (
            <button
              key={w.id}
              type="button"
              className={`${styles.btn} ${styles.small} ${way === w.id ? styles.on : ''}`}
              aria-pressed={way === w.id}
              data-hint={w.hint}
              data-hint-side="top"
              onClick={() => onWay(w.id)}
              data-testid={`canvas-comment-mode-${w.id}`}
            >
              {w.name}
            </button>
          ))}
        </div>
      )}
      {tip && !inserting && (
        <span className={insert.tip} role="status" data-testid="canvas-insert-tip">
          Press / or Insert to add elements
        </span>
      )}
      {first && (
        <div className={`${styles.float} ${insert.first}`} data-insert data-testid="canvas-insert-first">
          <h3>Open a frame first</h3>
          <p>Elements go inside a frame. Double click one, or make a new one.</p>
          <button
            type="button"
            className={`${styles.btn} ${styles.primary}`}
            onClick={first}
            data-testid="canvas-insert-new-frame"
          >
            <ShellIcon name="frame" /> New frame
          </button>
        </div>
      )}
      {canEdit && onInsert && (
        <button
          type="button"
          className={`${styles.tool} ${insert.insert} ${tip ? insert.pulse : ''}`}
          aria-label="Insert"
          aria-expanded={inserting}
          data-insert
          data-hint="Insert"
          data-hint-keys="/"
          data-hint-side="top"
          onClick={onInsert}
          data-testid="canvas-insert"
        >
          <ShellIcon name="plus" size={18} />
        </button>
      )}
      {shown.map((t) => (
        <button
          key={t.id}
          type="button"
          className={`${styles.tool} ${tool === t.id ? styles.toolOn : ''}`}
          aria-label={t.name}
          aria-pressed={tool === t.id}
          data-hint={t.name}
          data-hint-keys={t.key}
          data-hint-side="top"
          onClick={() => onTool(t.id)}
          data-testid={`canvas-tool-${t.id}`}
        >
          <ShellIcon name={t.icon} size={18} />
        </button>
      ))}
    </div>
  );
}

/** Zoom out, how far it is zoomed (a click goes back to 100%), zoom in, and fit. */
export function ZoomBox({
  zoom,
  onBy,
  onWhole,
  onFit,
}: {
  zoom: number;
  onBy: (factor: number) => void;
  onWhole: () => void;
  onFit: () => void;
}): ReactNode {
  return (
    <div className={`${styles.float} ${styles.zoom}`} data-ui role="group" aria-label="Zoom">
      <IconButton name="Zoom out" icon="minus" off={zoom <= ZOOM_MIN} onClick={() => onBy(0.8)} />
      <button
        type="button"
        className={styles.btn}
        style={{ minWidth: 58 }}
        aria-label={`Zoom ${Math.round(zoom * 100)}%, back to 100%`}
        data-hint="Back to 100%"
        data-hint-keys="1"
        data-hint-side="top"
        onClick={onWhole}
        data-testid="canvas-zoom"
      >
        {Math.round(zoom * 100)}%
      </button>
      <IconButton name="Zoom in" icon="plus" off={zoom >= ZOOM_MAX} onClick={() => onBy(1.25)} />
      <button
        type="button"
        className={styles.btn}
        data-hint="Fit everything"
        data-hint-keys="0"
        data-hint-side="top"
        onClick={onFit}
        data-testid="canvas-fit"
      >
        Fit
      </button>
    </div>
  );
}
