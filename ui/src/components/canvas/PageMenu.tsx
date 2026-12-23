import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { CanvasBoard, CanvasPage } from '../../api/canvases';
import { CanvasIcon } from './CanvasIcon';
import styles from './Canvas.module.css';

interface Props {
  pages: CanvasPage[];
  boards: CanvasBoard[];
  pageId: string | null;
  canEdit?: boolean;
  /** 'up' for CanvasEditor bottom dock (dark), 'down' for CanvasViewer top bar (light). */
  direction: 'up' | 'down';
  testIdPrefix: 'canvas' | 'viewer';
  onSelect: (pageId: string) => void;
  onAdd?: () => void;
  onRename?: (pageId: string, name: string) => void;
  onDelete?: (pageId: string) => void;
  /** Opens "Recently deleted"; the row is shown when this is given. */
  onShowDeleted?: () => void;
  /** How many things wait there; asked each time the menu opens. */
  countDeleted?: () => Promise<number>;
}

/** Compact page selector popover (upward for Editor dock, downward for Viewer header) with search and page CRUD. */
export function PageMenu({
  pages,
  boards,
  pageId,
  canEdit,
  direction,
  testIdPrefix,
  onSelect,
  onAdd,
  onRename,
  onDelete,
  onShowDeleted,
  countDeleted,
}: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editVal, setEditVal] = useState('');
  const [menuPos, setMenuPos] = useState<{ top: number; left: number } | null>(null);
  const [deletedCount, setDeletedCount] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const current = pages.find((p) => p.id === pageId) ?? pages[0];
  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const b of boards) {
      map.set(b.page, (map.get(b.page) ?? 0) + 1);
    }
    return map;
  }, [boards]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return pages;
    return pages.filter((p) => p.name.toLowerCase().includes(q));
  }, [pages, query]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        wrapRef.current &&
        !wrapRef.current.contains(target) &&
        (!menuRef.current || !menuRef.current.contains(target))
      ) {
        setOpen(false);
        setEditingId(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        setEditingId(null);
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const isDark = direction === 'up';
  const curCount = current ? (counts.get(current.id) ?? 0) : 0;

  return (
    <div ref={wrapRef} style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }} data-ui>
      <button
        type="button"
        onClick={() => {
          // without an answer the row simply carries no number
          if (!open) void countDeleted?.().then(setDeletedCount, () => setDeletedCount(0));
          setOpen((v) => {
            const next = !v;
            if (next && direction === 'down' && wrapRef.current) {
              const r = wrapRef.current.getBoundingClientRect();
              setMenuPos({
                top: Math.round(r.bottom + 6),
                left: Math.min(Math.round(r.left), Math.max(8, window.innerWidth - 282)),
              });
            }
            return next;
          });
          setQuery('');
          setEditingId(null);
        }}
        aria-expanded={open}
        aria-haspopup="menu"
        data-testid={`${testIdPrefix}-page-menu-btn`}
        title={`Switch page (${current?.name ?? 'Page'} · ${curCount} ${curCount === 1 ? 'board' : 'boards'})`}
        className={
          isDark
            ? `${styles.pageBtnDark} ${open ? styles.pageBtnDarkOn : ''}`
            : `${styles.pageBtnLight} ${open ? styles.pageBtnLightOn : ''}`
        }
      >
        <CanvasIcon name="layers" size={13} />
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {current?.name ?? 'Pages'}
        </span>
        <span
          style={{
            fontSize: 11,
            opacity: 0.72,
            fontVariantNumeric: 'tabular-nums',
            flexShrink: 0,
          }}
        >
          ({curCount})
        </span>
        <CanvasIcon name={isDark ? 'up' : 'down'} size={12} />
      </button>

      {open &&
        (() => {
          const menuNode = (
            <div
              ref={menuRef}
              role="menu"
              aria-label="Pages"
              data-testid={`${testIdPrefix}-page-menu`}
              style={{
                ...(direction === 'down' && menuPos
                  ? { position: 'fixed', top: menuPos.top, left: menuPos.left, zIndex: 9500 }
                  : { position: 'absolute', bottom: 'calc(100% + 10px)', left: 0, zIndex: 120 }),
                width: 270,
                maxHeight: 380,
                display: 'flex',
                flexDirection: 'column',
                borderRadius: 12,
                background: isDark ? '#18221c' : '#fff',
                color: isDark ? '#edf5ef' : '#1e2a22',
                border: isDark ? '1px solid #2e3e34' : '1px solid #d5ded8',
                boxShadow: isDark ? '0 14px 36px rgba(0,0,0,0.55)' : '0 10px 28px rgba(30,42,34,0.18)',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  padding: '8px 10px 6px',
                  borderBottom: isDark ? '1px solid #26352c' : '1px solid #edf2ee',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  fontSize: 11,
                  fontWeight: 600,
                  color: isDark ? '#98afa0' : '#5b6b60',
                }}
              >
                <span>Pages ({pages.length})</span>
                <span>{boards.length} boards</span>
              </div>

              {pages.length >= 6 && (
                <div style={{ padding: '6px 8px', borderBottom: isDark ? '1px solid #26352c' : '1px solid #edf2ee' }}>
                  <input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Filter pages…"
                    autoFocus
                    data-testid={`${testIdPrefix}-page-search`}
                    style={{
                      width: '100%',
                      boxSizing: 'border-box',
                      padding: '5px 8px',
                      borderRadius: 7,
                      border: isDark ? '1px solid #304237' : '1px solid #c7d2cb',
                      background: isDark ? '#101813' : '#f7faf8',
                      color: isDark ? '#edf5ef' : '#1e2a22',
                      fontSize: 12,
                      outline: 'none',
                    }}
                  />
                </div>
              )}

              <div style={{ overflowY: 'auto', padding: 6, flex: 1 }}>
                {filtered.length === 0 && (
                  <div style={{ padding: '12px 8px', fontSize: 12, opacity: 0.65, textAlign: 'center' }}>
                    No matching pages
                  </div>
                )}
                {filtered.map((p) => {
                  const active = p.id === current?.id;
                  const n = counts.get(p.id) ?? 0;
                  return (
                    <div
                      key={p.id}
                      data-testid="canvas-tab"
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        padding: '5px 8px',
                        borderRadius: 8,
                        background: active ? (isDark ? 'rgba(63,163,99,0.22)' : '#e7f4eb') : 'transparent',
                        marginBottom: 2,
                      }}
                    >
                      {editingId === p.id ? (
                        <input
                          value={editVal}
                          autoFocus
                          onChange={(e) => setEditVal(e.target.value)}
                          onBlur={() => {
                            const trimmed = editVal.trim();
                            if (trimmed && trimmed !== p.name) onRename?.(p.id, trimmed);
                            setEditingId(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                            if (e.key === 'Escape') setEditingId(null);
                          }}
                          style={{
                            flex: 1,
                            padding: '3px 6px',
                            borderRadius: 5,
                            border: '1px solid #2e6f40',
                            background: isDark ? '#0e1511' : '#fff',
                            color: isDark ? '#fff' : '#1e2a22',
                            fontSize: 12,
                          }}
                        />
                      ) : (
                        <button
                          type="button"
                          role="menuitemradio"
                          aria-checked={active}
                          onClick={() => {
                            onSelect(p.id);
                            setOpen(false);
                          }}
                          onDoubleClick={() => {
                            if (!canEdit || !onRename) return;
                            setEditingId(p.id);
                            setEditVal(p.name);
                          }}
                          style={{
                            flex: 1,
                            minWidth: 0,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 8,
                            border: 'none',
                            background: 'transparent',
                            color: 'inherit',
                            cursor: 'pointer',
                            padding: 0,
                            textAlign: 'left',
                            fontSize: 12.5,
                            fontWeight: active ? 600 : 400,
                          }}
                        >
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {p.name}
                          </span>
                          <span style={{ fontSize: 11, opacity: 0.65, flexShrink: 0 }}>{n}</span>
                        </button>
                      )}

                      {canEdit && onRename && editingId !== p.id && (
                        <button
                          type="button"
                          aria-label={`Rename ${p.name}`}
                          title="Rename page"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingId(p.id);
                            setEditVal(p.name);
                          }}
                          style={{
                            border: 'none',
                            background: 'transparent',
                            color: 'inherit',
                            opacity: 0.65,
                            cursor: 'pointer',
                            padding: 2,
                          }}
                        >
                          <CanvasIcon name="edit" size={12} />
                        </button>
                      )}

                      {canEdit && onDelete && (
                        <button
                          type="button"
                          aria-label={`Delete ${p.name}`}
                          title={pages.length <= 1 ? 'A canvas needs at least one page.' : 'Delete page'}
                          disabled={pages.length <= 1}
                          data-testid={`canvas-page-delete-${p.id}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (pages.length <= 1) return;
                            // the question that follows stands on its own
                            setOpen(false);
                            onDelete(p.id);
                          }}
                          style={{
                            border: 'none',
                            background: 'transparent',
                            color: 'inherit',
                            opacity: pages.length <= 1 ? 0.25 : 0.65,
                            cursor: pages.length <= 1 ? 'not-allowed' : 'pointer',
                            padding: 2,
                          }}
                        >
                          <CanvasIcon name="trash" size={12} />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {canEdit && onAdd && (
                <div
                  style={{
                    padding: 6,
                    borderTop: isDark ? '1px solid #26352c' : '1px solid #edf2ee',
                  }}
                >
                  <button
                    type="button"
                    className={isDark ? styles.pageAddDark : styles.pageAddLight}
                    data-testid="canvas-page-add"
                    onClick={() => {
                      onAdd();
                      setOpen(false);
                    }}
                  >
                    <CanvasIcon name="plus" size={13} /> New page
                  </button>
                </div>
              )}
              {onShowDeleted && (
                <div style={{ padding: 6, borderTop: isDark ? '1px solid #26352c' : '1px solid #edf2ee' }}>
                  <button
                    type="button"
                    role="menuitem"
                    data-testid="canvas-recently-deleted"
                    onClick={() => {
                      onShowDeleted();
                      setOpen(false);
                    }}
                    style={{
                      width: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      minHeight: 32,
                      padding: '0 8px',
                      border: 'none',
                      borderRadius: 8,
                      background: 'transparent',
                      color: 'inherit',
                      cursor: 'pointer',
                      fontSize: 12.5,
                      textAlign: 'left',
                    }}
                  >
                    <CanvasIcon name="trash" size={13} />
                    <span style={{ flex: 1 }}>Recently deleted</span>
                    {!!deletedCount && <span style={{ fontSize: 11, opacity: 0.65 }}>{deletedCount}</span>}
                  </button>
                </div>
              )}
            </div>
          );
          return direction === 'down' && menuPos ? createPortal(menuNode, document.body) : menuNode;
        })()}
    </div>
  );
}
