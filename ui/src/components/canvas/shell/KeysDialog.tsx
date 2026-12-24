import { useRef } from 'react';
import { createPortal } from 'react-dom';
import safety from '../safety/safety.module.css';
import { useDialogKeys } from './useDialogKeys';
import { ShellIcon } from './ShellIcon';
import { sayKeys } from './sayKeys';
import { useLook } from './useLook';
import styles from './Shell.module.css';

type Who = 'edit' | 'comment';
/** Every shortcut of the editor, by what it is for. A row for who may edit or comment is left out for everybody else. */
type Row = [what: string, keys: string, who?: Who];
const GROUPS: { name: string; rows: Row[] }[] = [
  {
    name: 'Tools',
    rows: [
      ['Select', 'V'],
      ['Hand', 'H or hold Space'],
      ['New frame', 'B', 'edit'],
      ['Text / label', 'T', 'edit'],
      ['Note', 'N', 'edit'],
      ['Arrow', 'A', 'edit'],
      ['Comment', 'C', 'comment'],
      ['Insert', '/', 'edit'],
    ],
  },
  {
    name: 'Selecting',
    rows: [
      ['Open a frame', 'Enter or double click', 'edit'],
      ['Select what holds it, then leave', 'Esc'],
      ['Add or remove', 'Shift + click', 'edit'],
      ['Reach what is underneath', 'Ctrl + click', 'edit'],
      ['Next / previous', 'Tab / Shift Tab'],
      ['Select all', 'Ctrl A', 'edit'],
      ['Edit words', 'Enter', 'edit'],
      ['New line in words', 'Shift Enter', 'edit'],
    ],
  },
  {
    name: 'Changing',
    rows: [
      ['Undo / redo', 'Ctrl Z / Ctrl Shift Z', 'edit'],
      ['Cut, copy, paste', 'Ctrl X, C, V', 'edit'],
      ['Duplicate', 'Ctrl D', 'edit'],
      ['Delete', 'Del', 'edit'],
      ['Nudge', 'Arrows, Shift for more', 'edit'],
      ['Move freely', 'Shift M', 'edit'],
      ['Front / back', '] / [', 'edit'],
      ['Hide / Lock', 'Ctrl Shift H / L', 'edit'],
      ['Group / ungroup', 'Ctrl G / Ctrl Shift G', 'edit'],
      ['Align left, centre, right', 'Alt A / H / D', 'edit'],
      ['Rename a frame or a layer', 'F2', 'edit'],
    ],
  },
  {
    name: 'View',
    rows: [
      ['Zoom', 'Ctrl + scroll, Ctrl + / −'],
      ['Pan', 'Scroll, Space + drag'],
      ['Fit everything', '0'],
      ['100% / selection', '1 / 2'],
      ['Map', 'M'],
      ['Focus', 'F'],
      ['Present', 'P'],
      ['Try it', 'I'],
      ['Code view', 'E', 'edit'],
      ['Next part of the editor', 'Ctrl F6'],
      ['Dark or light look', 'Shift D'],
    ],
  },
];

/** The keyboard shortcuts of the editor. */
export function KeysDialog({
  canEdit,
  canComment,
  onClose,
}: {
  canEdit: boolean;
  canComment: boolean;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const look = useLook();
  useDialogKeys(ref, onClose);
  const may = { edit: canEdit, comment: canComment };
  return createPortal(
    <div
      className={`${safety.look} ${safety.scrim}`}
      data-look={look}
      data-canvas-layer
      data-ui
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        ref={ref}
        className={safety.dialog}
        style={{ width: 1190 }}
        role="dialog"
        aria-modal="true"
        aria-label="Keyboard shortcuts"
        data-testid="canvas-keys"
      >
        <div className={styles.keysHead}>
          <h3>Keyboard shortcuts</h3>
          <button
            type="button"
            className={`${styles.btn} ${styles.icon} ${styles.ghost}`}
            aria-label="Close"
            onClick={onClose}
            autoFocus
            data-testid="canvas-keys-close"
          >
            <ShellIcon name="close" />
          </button>
        </div>
        <div className={styles.keys}>
          {GROUPS.map((g) => ({ ...g, rows: g.rows.filter(([, , who]) => !who || may[who]) }))
            .filter((g) => g.rows.length)
            .map((g) => (
              <div key={g.name}>
                <h4>{g.name}</h4>
                <dl>
                  {g.rows.map(([what, keys]) => (
                    <div key={what}>
                      <dt>{what}</dt>
                      <dd>{sayKeys(keys)}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
        </div>
      </div>
    </div>,
    document.body,
  );
}
