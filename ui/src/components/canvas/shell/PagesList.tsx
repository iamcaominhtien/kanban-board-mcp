import { useMemo, useRef, useState } from 'react';
import type { CanvasBoard, CanvasPage } from '../../../api/canvases';
import { NameField } from './NameField';
import { ShellIcon } from './ShellIcon';
import { composing, matches, moveBefore } from './names';
import { menuAt, menuAtPoint, type Entries, type MenuAt } from './PopMenu';
import { useRowDrag } from './useRowDrag';
import styles from './Shell.module.css';

/** From this many pages the list has a search box. */
export const PAGES_SEARCH_FROM = 6;

export interface PagesProps {
  /** In the person's order. */
  pages: CanvasPage[];
  boards: CanvasBoard[];
  pageId: string | null;
  canEdit: boolean;
  /** The page whose name is being typed. */
  renaming: string | null;
  setRenaming: (id: string | null) => void;
  onSelect: (id: string) => void;
  onAdd: () => void;
  onRename: (id: string, name: string) => void;
  onReorder: (ids: string[]) => void;
  onDelete: (id: string) => void;
  onMenu: (at: MenuAt, entries: Entries, label: string, testId: string) => void;
  /** The control that hides the panel, at the end of the title. */
  end?: React.ReactNode;
  tall?: boolean;
}

/** The pages of the canvas: switch, add, rename in place, move, delete. */
export function PagesList(p: PagesProps) {
  const { pages, boards, pageId, canEdit, renaming, setRenaming } = p;
  const [find, setFind] = useState('');
  const list = useRef<HTMLUListElement>(null);
  const many = pages.length >= PAGES_SEARCH_FROM;
  const typed = many ? find : '';
  const shown = pages.filter((x) => matches(x.name, typed));
  const counts = useMemo(() => {
    const out: Record<string, number> = {};
    for (const b of boards) out[b.page] = (out[b.page] ?? 0) + 1;
    return out;
  }, [boards]);
  const ids = pages.map((x) => x.id);
  const drag = useRowDrag(list, canEdit && !typed.trim(), (id, before) => p.onReorder(moveBefore(ids, id, before)));

  const entries = (page: CanvasPage): Entries => {
    const at = ids.indexOf(page.id);
    return [
      { label: 'Rename', icon: 'pencil', keys: 'F2', run: () => setRenaming(page.id) },
      {
        label: 'Move up',
        icon: 'up',
        off: at === 0 ? 'It is the first page' : undefined,
        run: () => p.onReorder(moveBefore(ids, page.id, ids[at - 1])),
      },
      {
        label: 'Move down',
        icon: 'down',
        off: at === ids.length - 1 ? 'It is the last page' : undefined,
        run: () => p.onReorder(moveBefore(ids, page.id, ids[at + 2] ?? null)),
      },
      'sep',
      {
        label: 'Delete page',
        icon: 'trash',
        danger: true,
        off: ids.length === 1 ? 'A canvas needs at least one page' : undefined,
        run: () => p.onDelete(page.id),
        testId: 'canvas-page-delete',
      },
    ];
  };
  const open = (at: MenuAt, page: CanvasPage) =>
    p.onMenu(at, entries(page), `Page ${page.name}`, 'canvas-page-row-menu');

  return (
    <>
      <div className={styles.sec}>
        <h2>{many ? `Pages · ${pages.length}` : 'Pages'}</h2>
        {canEdit && (
          <button
            type="button"
            className={styles.mini}
            aria-label="Add page"
            data-hint="Add page"
            onClick={p.onAdd}
            data-testid="canvas-page-add"
          >
            <ShellIcon name="plus" size={14} />
          </button>
        )}
        {p.end}
      </div>
      {many && (
        <div className={styles.field} style={{ marginBottom: 4 }}>
          <ShellIcon name="search" size={14} />
          <input
            value={find}
            placeholder="Filter pages…"
            aria-label="Filter pages"
            onChange={(e) => setFind(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Escape' || composing(e) || !find) return;
              e.stopPropagation();
              setFind('');
            }}
          />
        </div>
      )}
      <ul ref={list} className={`${styles.list} ${p.tall ? styles.flyPages : styles.pages}`} data-testid="canvas-pages">
        {shown.map((page, i) => {
          const on = page.id === pageId;
          const line = drag.state && drag.state.at === i ? styles.dropAbove : '';
          const last = drag.state && drag.state.at === shown.length && i === shown.length - 1 ? styles.dropBelow : '';
          return (
            <li
              key={page.id}
              data-row={page.id}
              className={`${styles.row} ${on ? styles.rowOn : ''} ${line} ${last} ${drag.state?.id === page.id ? styles.rowDrag : ''}`}
              onPointerDown={(e) => drag.start(e, page.id)}
              onContextMenu={(e) => {
                if (!canEdit) return;
                e.preventDefault();
                e.stopPropagation();
                open(menuAtPoint(e.clientX, e.clientY), page);
              }}
              data-testid="canvas-page-row"
            >
              {renaming === page.id ? (
                <>
                  <ShellIcon name="page" />
                  <NameField
                    value={page.name}
                    label="Page name"
                    testId="canvas-page-name"
                    onDone={(name) => {
                      setRenaming(null);
                      if (name) p.onRename(page.id, name);
                    }}
                  />
                </>
              ) : (
                <button
                  type="button"
                  className={styles.rowMain}
                  aria-current={on ? 'page' : undefined}
                  data-hint={page.name}
                  data-hint-cut
                  data-hint-side="right"
                  onClick={() => !drag.wasDrag() && p.onSelect(page.id)}
                  onDoubleClick={() => canEdit && setRenaming(page.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'F2' && canEdit) {
                      e.preventDefault();
                      e.stopPropagation();
                      setRenaming(page.id);
                    }
                  }}
                >
                  <ShellIcon name="page" />
                  <span className={styles.rowName} data-cut>
                    {page.name}
                  </span>
                </button>
              )}
              {canEdit && renaming !== page.id && (
                <button
                  type="button"
                  className={`${styles.mini} ${styles.rowMore}`}
                  aria-label={`Menu of the page ${page.name}`}
                  aria-haspopup="menu"
                  data-no-drag
                  onClick={(e) => open(menuAt(e.currentTarget), page)}
                  data-testid="canvas-page-more"
                >
                  <ShellIcon name="more" size={14} />
                </button>
              )}
              <span className={styles.rowCount} aria-label={`${counts[page.id] ?? 0} frames`}>
                {counts[page.id] ?? 0}
              </span>
            </li>
          );
        })}
      </ul>
      {!shown.length && <p className={styles.say}>No matching pages.</p>}
    </>
  );
}
