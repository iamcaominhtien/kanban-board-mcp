import { useEffect, useMemo, useRef, useState } from 'react';
import type { PartsView } from '../edit/parts';
import { isHidden, isLocked, kindOf, kindWords, layerName, layersOf, outermost, rowAbove } from '../edit/tree';
import { NameField } from './NameField';
import { ShellIcon } from './ShellIcon';
import type { Entries, MenuAt } from './PopMenu';
import { menuAt, menuAtPoint } from './PopMenu';
import shell from './Shell.module.css';
import styles from './Layers.module.css';

interface Row {
  el: Element;
  level: number;
  /** The rows in it, whether they are shown or not. */
  kids: number;
  /** Something that holds it is hidden, or it is itself. */
  dim: boolean;
}

/** Where a dragged row would go. */
interface Drop {
  /** The row the mark is on. */
  row: Element;
  how: 'above' | 'below' | 'into';
  parent: Element;
  before: Element | null;
  no?: string;
}

const HELD = /^(tr|td|th|li|option)$/;
/** Why a part cannot stand in a box, if so. */
function refused(els: Element[], parent: Element): string | undefined {
  if (els.some((el) => el.contains(parent))) return 'A container cannot go inside itself';
  if (parent.closest('form') && els.some((el) => el.matches('form') || el.querySelector('form')))
    return 'A form cannot go inside a form';
  if (els.some((el) => HELD.test(el.localName) && el.parentElement !== parent)) return 'It stays in its list or table';
  if (
    /^(ul|ol|table|tr|select|p|h[1-6]|button|a)$/.test(parent.localName) &&
    els.some((el) => el.parentElement !== parent)
  )
    return 'Nothing can go in there';
  return undefined;
}

/**
 * What a frame holds, as a tree.
 * @param view - The open frame; `null` while none is open: `still` is then a page that can only be looked at.
 * @param onOpen - Opens the frame and selects the part that was clicked, by its number in the page.
 */
export function LayersTree({
  view,
  still,
  frameName,
  renaming,
  onRenaming,
  onOpen,
  onMenu,
}: {
  view: PartsView | null;
  still: Document | null;
  frameName: string | null;
  /** The part whose name is asked for from the canvas (F2). */
  renaming: Element | null;
  onRenaming: (el: Element | null) => void;
  onOpen: (id: number | null) => void;
  onMenu: (at: MenuAt, entries: Entries, label: string, testId: string) => void;
}) {
  const doc = view?.doc ?? still;
  const api = view?.api;
  const turn = view?.turn;
  const sel = useMemo(() => new Set<Element>(view?.sel ?? []), [view?.sel]);
  // what a person opened or closed; the rows of a new page begin with the first level open
  const [opened, setOpened] = useState<WeakMap<Element, boolean>>(() => new WeakMap());
  const [, redraw] = useState(0);
  const [drop, setDrop] = useState<Drop | null>(null);
  const [dragged, setDragged] = useState<Element | null>(null);
  const list = useRef<HTMLUListElement>(null);
  const stop = useRef<(() => void) | null>(null);
  const wasDrag = useRef(false);
  /** The selected row is still to be brought into sight. */
  const seek = useRef(false);
  useEffect(() => () => stop.current?.(), []);

  const body = doc?.body ?? null;
  const isOpen = (el: Element, level: number) => opened.get(el) ?? level < 2;
  const open = (el: Element, on: boolean) => {
    opened.set(el, on);
    setOpened(opened);
    redraw((n) => n + 1);
  };
  // what is selected is always in sight
  const first = view?.sel[0];
  useEffect(() => {
    if (!first) return;
    let changed = false;
    for (let up = rowAbove(first); up; up = rowAbove(up)) {
      if (opened.get(up) !== true) changed = true;
      opened.set(up, true);
    }
    if (changed) redraw((n) => n + 1);
    seek.current = true;
  }, [first, opened, turn]);
  // its row may only be there after the ones above it were opened
  useEffect(() => {
    const row = seek.current && list.current?.querySelector('[aria-selected="true"]');
    if (!row) return;
    seek.current = false;
    row.scrollIntoView?.({ block: 'nearest' });
  });

  const rows: Row[] = [];
  const walk = (el: Element, level: number, dim: boolean) => {
    const kids = layersOf(el);
    const hidden = dim || isHidden(el);
    rows.push({ el, level, kids: kids.length, dim: hidden });
    if (kids.length && isOpen(el, level)) kids.forEach((k) => walk(k, level + 1, hidden));
  };
  if (body) walk(body, 0, false);

  const pick = (e: React.MouseEvent | React.KeyboardEvent, el: Element) => {
    if (!api || !view) return onOpen(Number(el.getAttribute('data-kb-id') ?? 0) || null);
    if (e.shiftKey && view.sel.length) {
      const all = rows.map((r) => r.el);
      const [a, b] = [all.indexOf(view.sel[0]), all.indexOf(el)];
      const between = a < 0 ? [el] : all.slice(Math.min(a, b), Math.max(a, b) + 1);
      return api.select([view.sel[0], ...outermost(between.filter((x) => x !== body && x !== view.sel[0]))]);
    }
    if ((e.ctrlKey || e.metaKey) && el !== body) {
      const rest = view.sel.filter((x) => x !== el && x !== body);
      return api.select(sel.has(el) ? rest : [...rest.filter((x) => !x.contains(el) && !el.contains(x)), el]);
    }
    api.select([el], true);
  };

  // ---- dragging a row ----
  const start = (e: React.PointerEvent, el: Element) => {
    wasDrag.current = false;
    if (!api || e.button !== 0 || e.pointerType === 'touch' || el === body) return;
    if ((e.target as HTMLElement).closest('input, [data-no-drag]')) return;
    const from = { x: e.clientX, y: e.clientY };
    const els = sel.has(el) && sel.size > 1 ? outermost([...sel]) : [el];
    let at: Drop | null = null;
    let over: Element | null = null;
    let into = false;
    let timer: number | undefined;
    let last = from;
    let scroll: number | undefined;
    const look = () => {
      const box = list.current;
      if (!box) return;
      const b = box.getBoundingClientRect();
      if (last.y < b.top + 28) box.scrollTop -= 8;
      else if (last.y > b.bottom - 28) box.scrollTop += 8;
      const items = Array.from(box.querySelectorAll<HTMLElement>('[data-layer]'));
      const i = items.findIndex((r) => last.y < r.getBoundingClientRect().bottom);
      const item = items[i < 0 ? items.length - 1 : i];
      const row = item && shown.current[Number(item.dataset.layer)];
      if (!row) return;
      const r = item.getBoundingClientRect();
      const part = i < 0 ? 1 : (last.y - r.top) / r.height;
      const holds = row.el === body || kindOf(row.el) === 'container';
      const how: Drop['how'] =
        row.el === body || (holds && part > 0.3 && part < 0.7) ? 'into' : part < 0.5 ? 'above' : 'below';
      const parent = how === 'into' ? row.el : row.el.parentElement!;
      const before = how === 'into' ? null : how === 'above' ? row.el : row.el.nextElementSibling;
      at = { row: row.el, how, parent, before, no: refused(els, parent) };
      // it opens after the pointer has rested on its middle, wherever the row was entered
      if (row.el !== over || into !== (how === 'into')) {
        over = row.el;
        into = how === 'into';
        window.clearTimeout(timer);
        timer = window.setTimeout(() => how === 'into' && row.kids > 0 && open(row.el, true), 500);
      }
      setDrop(at);
    };
    const move = (ev: PointerEvent) => {
      last = { x: ev.clientX, y: ev.clientY };
      if (!wasDrag.current) {
        if (Math.hypot(last.x - from.x, last.y - from.y) <= 4) return;
        wasDrag.current = true;
        setDragged(el);
        scroll = window.setInterval(look, 60);
      }
      look();
    };
    const end = () => {
      window.clearTimeout(timer);
      window.clearInterval(scroll);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', end);
      window.removeEventListener('keydown', key, true);
      stop.current = null;
      setDrop(null);
      setDragged(null);
    };
    const up = (ev: PointerEvent) => {
      const b = list.current?.getBoundingClientRect();
      const inside = !!b && ev.clientX > b.left - 12 && ev.clientX < b.right + 12;
      const to = at;
      const did = wasDrag.current;
      end();
      if (did && inside && to && !to.no) api.place(els, to.parent, to.before);
    };
    const key = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape' || !wasDrag.current) return;
      ev.preventDefault();
      ev.stopPropagation();
      end();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', end);
    window.addEventListener('keydown', key, true);
    stop.current = end;
  };
  const shown = useRef(rows);
  shown.current = rows;

  const menu = (at: MenuAt, el: Element) => {
    if (!api || !view) return;
    if (!sel.has(el)) api.select([el]);
    const root = el === body;
    const several = sel.has(el) && sel.size > 1;
    const none = root ? 'This is the whole frame.' : undefined;
    // what is said about the selection is known once the row is selected
    window.setTimeout(() => {
      onMenu(
        at,
        [
          { label: 'Copy', icon: 'copy', keys: 'Ctrl C', off: none, run: () => void api.copy() },
          { label: 'Paste', keys: 'Ctrl V', off: api.why('paste'), run: () => api.paste() },
          { label: 'Duplicate', icon: 'copy', keys: 'Ctrl D', off: none, run: () => api.duplicate() },
          'sep',
          { label: 'Group', icon: 'group', keys: 'Ctrl G', off: none ?? api.why('group'), run: () => api.group() },
          { label: 'Ungroup', keys: 'Ctrl Shift G', off: none ?? api.why('ungroup'), run: () => api.ungroup() },
          {
            label: 'Rename',
            icon: 'pencil',
            keys: 'F2',
            off: none ?? (several ? 'Select one element.' : undefined),
            run: () => onRenaming(el),
          },
          'sep',
          { label: 'Delete', icon: 'trash', keys: 'Del', danger: true, off: none, run: () => api.erase() },
        ],
        layerName(el),
        'layer-menu',
      );
    }, 0);
  };

  const keys = (e: React.KeyboardEvent, r: Row, i: number) => {
    const all = Array.from(list.current?.querySelectorAll<HTMLElement>('[role="treeitem"]') ?? []);
    const go = (n: number) => all[Math.min(all.length - 1, Math.max(0, n))]?.focus();
    const shut = r.kids > 0 && !isOpen(r.el, r.level);
    // what goes on to the editor is about what is selected: the row the keys are on
    const about = e.ctrlKey || e.metaKey ? /^[cxvdghl]$/i.test(e.key) : /^(Delete|Backspace)$/.test(e.key);
    if (about && !e.altKey && api && !sel.has(r.el)) api.select([r.el]);
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'ArrowDown') go(i + 1);
    else if (e.key === 'ArrowUp') go(i - 1);
    else if (e.key === 'Home') go(0);
    else if (e.key === 'End') go(all.length - 1);
    else if (e.key === 'ArrowRight') {
      if (shut) open(r.el, true);
      else if (r.kids) go(i + 1);
    } else if (e.key === 'ArrowLeft') {
      if (r.kids && !shut) open(r.el, false);
      else go(rows.findIndex((x) => x.el === rowAbove(r.el)));
    } else if (e.key === 'Enter' || e.key === ' ') pick(e, r.el);
    else if (e.key === 'F2' && api && r.el !== body) onRenaming(r.el);
    else if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) menu(menuAt(e.currentTarget), r.el);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  const at = rows.findIndex((r) => sel.has(r.el));
  return (
    <>
      <div className={shell.sec}>
        <h2>Layers</h2>
      </div>
      {!doc || !frameName ? (
        <p className={shell.say} data-testid="layers-none">
          Select a frame to see what is in it.
        </p>
      ) : (
        <ul
          ref={list}
          className={`${shell.list} ${styles.tree}`}
          role="tree"
          aria-label={`Layers of ${frameName}`}
          aria-multiselectable="true"
          onPointerLeave={() => api?.point(null)}
          data-testid="canvas-layers-tree"
        >
          {rows.map((r, i) => {
            const { el } = r;
            const root = el === body;
            const on = sel.has(el);
            const [locked, hidden] = [isLocked(el), isHidden(el)];
            const name = layerName(el);
            const mark = drop?.row === el && !drop.no ? styles[drop.how] : '';
            return (
              <li
                key={el.getAttribute('data-kb-id') ?? `d${i}`}
                className={`${shell.row} ${styles.row} ${on ? shell.rowOn : ''} ${mark} ${dragged === el ? shell.rowDrag : ''} ${view?.hover === el ? styles.hover : ''}`}
                // deep down the steps get smaller, so that the name keeps its room
                style={{ paddingLeft: 4 + Math.min(r.level, 3) * 14 + Math.max(0, Math.min(r.level, 12) - 3) * 3 }}
                role="treeitem"
                aria-level={r.level + 1}
                aria-selected={on}
                aria-expanded={r.kids ? isOpen(el, r.level) : undefined}
                aria-label={`${name}${name === kindWords(el).name || root ? '' : `, ${kindWords(el).name}`}${hidden ? ', hidden' : ''}${locked ? ', locked' : ''}`}
                tabIndex={i === Math.max(0, at) ? 0 : -1}
                data-layer={i}
                data-testid="layer-row"
                onPointerDown={(e) => start(e, el)}
                onPointerEnter={() => !dragged && api?.point(root ? null : el)}
                onClick={(e) => {
                  if (wasDrag.current) return void (wasDrag.current = false);
                  if (!(e.target as HTMLElement).closest('input, button')) pick(e, el);
                }}
                onDoubleClick={(e) => {
                  if (api && !root && !(e.target as HTMLElement).closest('button')) onRenaming(el);
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  menu(menuAtPoint(e.clientX, e.clientY), el);
                }}
                onKeyDown={(e) => !(e.target as HTMLElement).closest('input, button') && keys(e, r, i)}
              >
                {r.kids ? (
                  <button
                    type="button"
                    className={styles.chevron}
                    tabIndex={-1}
                    data-no-drag
                    aria-label={isOpen(el, r.level) ? 'Close' : 'Open'}
                    onClick={() => open(el, !isOpen(el, r.level))}
                  >
                    <ShellIcon name={isOpen(el, r.level) ? 'down' : 'right'} size={14} />
                  </button>
                ) : (
                  <span className={styles.chevron} />
                )}
                <ShellIcon name={root ? 'frame' : kindWords(el).icon} size={14} />
                {renaming === el ? (
                  <NameField
                    value={el.getAttribute('data-kb-name') ?? name}
                    label="Name of the layer"
                    empty
                    onDone={(next) => {
                      onRenaming(null);
                      // the name it had by itself is not one somebody gave it
                      if (next !== null && api && !(next === name && !el.hasAttribute('data-kb-name')))
                        api.rename(el, next);
                      list.current?.querySelector<HTMLElement>(`[data-layer="${i}"]`)?.focus();
                    }}
                  />
                ) : (
                  <span
                    className={`${shell.rowName} ${styles.name} ${r.dim ? styles.dim : ''}`}
                    data-hint={name}
                    data-hint-cut
                    data-hint-side="right"
                  >
                    {name}
                  </span>
                )}
                {api && !root && renaming !== el && (
                  <>
                    <button
                      type="button"
                      className={`${shell.mini} ${styles.act} ${locked ? styles.kept : ''}`}
                      tabIndex={-1}
                      data-no-drag
                      aria-label={`${locked ? 'Unlock' : 'Lock'} ${name}`}
                      data-hint={locked ? 'Unlock' : 'Lock'}
                      onClick={() => api.lock([el], !locked)}
                      data-testid="layer-lock"
                    >
                      <ShellIcon name={locked ? 'lock' : 'unlock'} size={14} />
                    </button>
                    <button
                      type="button"
                      className={`${shell.mini} ${styles.act} ${hidden ? styles.kept : ''}`}
                      tabIndex={-1}
                      data-no-drag
                      aria-label={`${hidden ? 'Show' : 'Hide'} ${name}`}
                      data-hint={hidden ? 'Show' : 'Hide'}
                      onClick={() => api.hide([el], !hidden)}
                      data-testid="layer-hide"
                    >
                      <ShellIcon name={hidden ? 'hide' : 'eye'} size={14} />
                    </button>
                  </>
                )}
              </li>
            );
          })}
          {rows.length === 1 && (
            <li className={shell.say} role="none">
              This frame is empty. Use Insert to add something.
            </li>
          )}
        </ul>
      )}
      {drop?.no && (
        <p className={styles.no} role="status" data-testid="layer-refused">
          {drop.no}
        </p>
      )}
    </>
  );
}
