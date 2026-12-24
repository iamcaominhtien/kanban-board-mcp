import { useRef } from 'react';
import { createPortal } from 'react-dom';
import safety from '../safety/safety.module.css';
import { useDialogKeys } from './useDialogKeys';
import { useLook } from './useLook';
import styles from './Shell.module.css';

type Row = [what: string, keys: string];
/** Every shortcut of the editor, by what it is for. The ones marked `edit` are left out for someone who can only look. */
const GROUPS: { name: string; rows: Row[]; edit?: Row[]; editOnly?: boolean }[] = [
  {
    name: 'Tools',
    rows: [
      ['Select', 'V'],
      ['Hand', 'H, or hold Space'],
    ],
    edit: [
      ['Frame', 'B'],
      ['Text', 'T'],
      ['Note', 'N'],
      ['Arrow', 'A'],
    ],
  },
  {
    name: 'Selecting',
    rows: [
      ['Next frame', 'Tab'],
      ['Previous frame', 'Shift Tab'],
      ['Add to the selection', 'Shift click'],
      ['Menu', 'Shift F10'],
      ['Close or go back', 'Esc'],
    ],
  },
  {
    name: 'Changing',
    rows: [['Try it', 'I']],
    edit: [
      ['Open a frame', 'Enter, or double click'],
      ['Code view', 'E'],
      ['Rename', 'F2'],
      ['Duplicate', 'Ctrl D'],
      ['Move', 'Arrow keys'],
      ['Move further', 'Shift arrow keys'],
      ['Delete', 'Del'],
      ['Undo', 'Ctrl Z'],
      ['Redo', 'Ctrl Shift Z'],
    ],
  },
  {
    name: 'In a frame',
    editOnly: true,
    rows: [
      ['Next, previous', 'Tab, Shift Tab'],
      ['What is underneath', 'Ctrl click'],
      ['What holds it, then leave', 'Esc'],
      ['Edit words', 'Enter'],
      ['New line in words', 'Shift Enter'],
      ['Move freely, or in line', 'Shift M'],
      ['Move', 'Arrow keys'],
      ['Move further', 'Shift arrow keys'],
    ],
  },
  {
    name: 'View',
    rows: [
      ['Fit everything', '0'],
      ['Zoom to 100%', '1'],
      ['Zoom to the selection', '2'],
      ['Zoom in, zoom out', 'Ctrl +, Ctrl −'],
      ['Map', 'M'],
      ['Focus on the plane', 'F'],
      ['Present', 'P'],
      ['Light or dark look', 'Shift D'],
      ['This list', '?'],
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
        style={{ width: 980 }}
        role="dialog"
        aria-modal="true"
        aria-label="Keyboard shortcuts"
        data-testid="canvas-keys"
      >
        <h3>Keyboard shortcuts</h3>
        <div className={styles.keys}>
          {GROUPS.filter((g) => canEdit || !g.editOnly).map((g) => (
            <div key={g.name}>
              <h4>{g.name}</h4>
              <dl>
                {[
                  ...g.rows,
                  ...(canEdit ? (g.edit ?? []) : []),
                  ...(g.name === 'Tools' && canComment ? [['Comment', 'C'] as Row] : []),
                ].map(([what, keys]) => (
                  <div key={what} style={{ display: 'contents' }}>
                    <dt>{what}</dt>
                    <dd>{keys}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </div>
        <div className={safety.actions}>
          <button type="button" className={safety.btn} onClick={onClose} autoFocus>
            Close
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
