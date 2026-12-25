import { useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { CommentDrawMode } from '../BoardAnnotator';
import { AskDialog } from '../safety/AskDialog';
import { PopMenu, menuAt, type Entries, type MenuAt } from '../shell/PopMenu';
import { ShellIcon, type ShellIconName } from '../shell/ShellIcon';
import { MAX_CUSTOM_DIM, MIN_CUSTOM_DIM, VIEWPORT_PRESETS } from '../ViewportControls';
import { DEVICE_PRESET, FRAME_SIZE, deviceOf, presetSize, type Device, type Size } from './size';
import styles from './Present.module.css';

export const COMMENT_WAYS: { mode: CommentDrawMode; label: string; icon: ShellIconName }[] = [
  { mode: 'pin', label: 'Pin on a spot', icon: 'pin' },
  { mode: 'element', label: 'On an element', icon: 'select' },
  { mode: 'box', label: 'Draw a box', icon: 'rectangle' },
  { mode: 'freehand', label: 'Draw freehand', icon: 'line' },
];

/** `layer`: where the menu is drawn. The bar is placed itself, so a menu inside it would be placed wrongly. */
export type ToolsMenu = { what: 'size' | 'comment'; at: MenuAt; layer: HTMLElement };

/** A menu of the bar, opened from one of its buttons. */
export const toolsMenu = (what: ToolsMenu['what'], button: Element): ToolsMenu => ({
  what,
  at: menuAt(button),
  layer: button.closest<HTMLElement>('[data-look]') ?? document.body,
});

interface Props {
  /** `false`: the frame does not change with width. */
  responsive: boolean;
  frame: { w: number; h: number };
  drawn: { w: number; h: number };
  size: Size;
  onSize: (s: Size) => void;
  outline: boolean;
  onOutline: () => void;
  scale: number;
  fitOn: 'fit' | 'width' | null;
  onZoom: (factor: number) => void;
  onPercent: () => void;
  onFit: (mode: 'fit' | 'width') => void;
  grid: boolean;
  onGrid: () => void;
  strip: boolean;
  onStrip: () => void;
  oneFrame: boolean;
  canComment: boolean;
  commentTool: CommentDrawMode | null;
  lastTool: CommentDrawMode;
  onCommentTool: (mode: CommentDrawMode | null) => void;
  notes: boolean;
  onNotes: () => void;
  focus: boolean;
  onFocus: () => void;
  menu: ToolsMenu | null;
  onMenu: (m: ToolsMenu | null) => void;
}

/** The floating bar of Present: width, zoom, the other views and the comment tool. */
export function PresentTools(p: Props) {
  const [custom, setCustom] = useState<{ w: string; h: string } | null>(null);
  const device = deviceOf(p.size, p.frame.w);
  const tool = (
    label: string,
    icon: ShellIconName,
    run: (el: HTMLElement) => void,
    on?: boolean,
    more?: { off?: string; testId?: string; menu?: boolean },
  ) => (
    <button
      type="button"
      className={`${styles.tool} ${on ? styles.on : ''}`}
      aria-label={label}
      title={more?.off ?? label}
      aria-pressed={more?.menu ? undefined : on}
      aria-haspopup={more?.menu ? 'menu' : undefined}
      aria-disabled={more?.off ? true : undefined}
      data-testid={more?.testId}
      onClick={(e) => !more?.off && run(e.currentTarget)}
    >
      <ShellIcon name={icon} />
    </button>
  );
  const kind = (d: Device, label: string) =>
    tool(label, d, () => p.onSize(presetSize(DEVICE_PRESET[d])), device === d, { testId: `present-${d}` });

  const sizes: Entries = [
    {
      label: 'Frame size',
      keys: `${Math.round(p.frame.w)} × ${Math.round(p.frame.h)}`,
      checked: p.size.id === 'frame',
      run: () => p.onSize(FRAME_SIZE),
    },
    'sep',
    ...VIEWPORT_PRESETS.map((v) => ({
      label: v.w ? v.label.replace(/ \(.*\)$/, '') : v.label,
      keys: v.w ? `${v.w} × ${v.h}` : undefined,
      checked: p.size.id === v.id,
      testId: `present-size-${v.id}`,
      run: () => p.onSize(presetSize(v.id)),
    })),
    'sep',
    {
      label: 'Custom…',
      testId: 'present-size-custom',
      checked: p.size.id === 'custom',
      run: () => setCustom({ w: String(Math.round(p.drawn.w)), h: String(Math.round(p.drawn.h)) }),
    },
  ];
  const ways: Entries = COMMENT_WAYS.map((w) => ({
    label: w.label,
    icon: w.icon,
    checked: p.lastTool === w.mode ? true : undefined,
    testId: `present-comment-${w.mode}`,
    run: () => p.onCommentTool(w.mode),
  }));
  const fits = (v: string) => {
    const n = Number(v);
    return v.trim() !== '' && Number.isFinite(n) && n >= MIN_CUSTOM_DIM && n <= MAX_CUSTOM_DIM;
  };
  const okay = !!custom && fits(custom.w) && fits(custom.h);
  const apply = () => {
    if (!custom || !okay) return;
    p.onSize({ id: 'custom', w: Math.round(Number(custom.w)), h: Math.round(Number(custom.h)), rotated: false });
    setCustom(null);
  };
  const field = (name: 'w' | 'h', label: string) => (
    <label className={styles.number}>
      {label}
      <input
        autoFocus={name === 'w'}
        inputMode="numeric"
        value={custom?.[name] ?? ''}
        aria-invalid={!fits(custom?.[name] ?? '')}
        onChange={(e) => setCustom((c) => c && { ...c, [name]: e.target.value })}
        onKeyDown={(e) => e.key === 'Enter' && apply()}
        data-testid={`present-custom-${name}`}
      />
    </label>
  );
  const sep: ReactNode = <span className={styles.sep} />;
  return (
    <>
      {p.responsive ? (
        <>
          {kind('desktop', 'Desktop')}
          {kind('tablet', 'Tablet')}
          {kind('phone', 'Phone')}
          <button
            type="button"
            className={styles.sizeButton}
            aria-label="Frame size"
            aria-haspopup="menu"
            data-testid="present-size"
            onClick={(e) => p.onMenu(p.menu?.what === 'size' ? null : toolsMenu('size', e.currentTarget))}
          >
            {Math.round(p.drawn.w)} × {Math.round(p.drawn.h)}
            <ShellIcon name="down" size={12} />
          </button>
          {device !== 'desktop' &&
            tool(
              'Rotate',
              'rotate',
              () => {
                const s = p.size.id === 'frame' ? { ...p.drawn, id: 'custom', rotated: false } : p.size;
                p.onSize({ ...s, rotated: !s.rotated });
              },
              p.size.rotated,
            )}
          {tool('Device outline', 'outline', p.onOutline, p.outline)}
        </>
      ) : (
        <span className={styles.fixed} data-testid="present-fixed">
          Fixed width · {Math.round(p.frame.w)} × {Math.round(p.frame.h)}
        </span>
      )}
      {sep}
      {tool('Zoom out', 'minus', () => p.onZoom(1 / 1.25))}
      <button
        type="button"
        className={styles.percent}
        title="100% or fit the window"
        data-testid="present-zoom"
        onClick={p.onPercent}
      >
        {Math.round(p.scale * 100)}%
      </button>
      {tool('Zoom in', 'plus', () => p.onZoom(1.25))}
      {tool('Fit screen', 'fitScreen', () => p.onFit('fit'), p.fitOn === 'fit')}
      {tool('Fit width', 'fitWidth', () => p.onFit('width'), p.fitOn === 'width')}
      {sep}
      {tool('All frames', 'frames', p.onGrid, p.grid)}
      {tool('Small frames', 'strip', p.onStrip, p.strip, {
        off: p.oneFrame ? 'This page has one frame.' : undefined,
      })}
      {p.canComment &&
        tool(
          'Comment',
          'pin',
          (el) => {
            if (p.commentTool) p.onCommentTool(null);
            else p.onMenu(p.menu?.what === 'comment' ? null : toolsMenu('comment', el));
          },
          !!p.commentTool,
          { testId: 'present-comment', menu: true },
        )}
      {tool('Notes', 'note', p.onNotes, p.notes)}
      {tool('Focus', 'focus', p.onFocus, p.focus, { testId: 'present-focus' })}
      {p.menu &&
        createPortal(
          <PopMenu
            at={p.menu.at}
            label={p.menu.what === 'size' ? 'Frame size' : 'Comment'}
            testId={`present-menu-${p.menu.what}`}
            entries={p.menu.what === 'size' ? sizes : ways}
            onClose={() => p.onMenu(null)}
          />,
          p.menu.layer,
        )}
      {custom && (
        <AskDialog
          testId="present-custom"
          title="Custom size"
          onDismiss={() => setCustom(null)}
          choices={[{ label: 'Apply', tone: 'primary', disabled: !okay, run: apply }]}
        >
          <div className={styles.numbers}>
            {field('w', 'Width')}
            {field('h', 'Height')}
          </div>
          {!okay && (
            <p className={styles.bad}>
              Use a width and height between {MIN_CUSTOM_DIM} and {MAX_CUSTOM_DIM}.
            </p>
          )}
        </AskDialog>
      )}
    </>
  );
}
