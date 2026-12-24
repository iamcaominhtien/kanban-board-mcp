/** Fields that only one kind of element has. */
import { createElement, useEffect, useRef, useState } from 'react';
import type { Decls } from '../edit/arrange';
import type { OneStep, PartsApi } from '../edit/parts';
import { idOf } from '../edit/session';
import { ShellIcon } from '../shell/ShellIcon';
import { composing } from '../shell/names';
import { dropAt } from '../shell/useRowDrag';
import { Group, NumberField, PickField, Segments, Small, Switch } from './Fields';
import { IconChooser } from './IconChooser';
import {
  addColumn,
  addLike,
  addRow,
  choicesOf,
  choose,
  chosenIn,
  putTo,
  redraw,
  removeColumn,
  retag,
  rewrite,
  shapeOf,
  takeOut,
} from './parts';
import { SHAPES, cssOf, lineOf, lineTo, paintOf, type Line } from './values';
import shell from '../shell/Shell.module.css';
import styles from './Props.module.css';

type Set = (decls: Decls | ((x: HTMLElement) => Decls), opts?: { step?: OneStep }) => void;

/** The choices of a dropdown or the items of a list: rename, add, remove and put in another order. */
export function ItemsPart({ box, kind, api }: { box: HTMLElement; kind: 'choices' | 'items'; api: PartsApi }) {
  const choices = kind === 'choices';
  const rows: HTMLElement[] = choices
    ? choicesOf(box)
    : (Array.from(box.children).filter((c) => c.localName === 'li') as HTMLElement[]);
  const [editing, setEditing] = useState<number | null>(null);
  const [drag, setDrag] = useState<{ from: number; at: number } | null>(null);
  const list = useRef<HTMLUListElement>(null);
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);
  const own = (r: HTMLElement) => {
    const texts = Array.from(r.childNodes)
      .filter((n) => n.nodeType === 3)
      .map((n) => n.textContent)
      .join(' ');
    return (texts.trim() || r.textContent || '').replace(/\s+/g, ' ').trim();
  };
  const word = choices ? 'Choice' : 'Item';
  const place = (r: HTMLElement) => Array.from(r.parentElement!.children).indexOf(r);
  const move = (from: number, to: number) => {
    const [row, before] = [rows[from], rows[to > from ? to + 1 : to]];
    if (!row || to < 0 || to >= rows.length || to === from) return;
    if (before && before.parentElement !== row.parentElement) return;
    const at = before ? place(before) - (place(before) > place(row) ? 1 : 0) : row.parentElement!.children.length - 1;
    api.write([row], ([x]) => putTo(x, at));
  };
  const start = (e: React.PointerEvent, from: number) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const middles = Array.from(list.current?.children ?? []).map((r) => {
      const b = r.getBoundingClientRect();
      return b.top + b.height / 2;
    });
    let at = from;
    const go = (ev: PointerEvent) => {
      at = dropAt(middles, ev.clientY);
      setDrag({ from, at });
    };
    const end = () => {
      window.removeEventListener('pointermove', go);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('keydown', key, true);
      stop.current = null;
      setDrag(null);
    };
    const up = () => {
      end();
      move(from, at > from ? at - 1 : at);
    };
    const key = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape') return;
      ev.preventDefault();
      ev.stopPropagation();
      end();
    };
    window.addEventListener('pointermove', go);
    window.addEventListener('pointerup', up);
    window.addEventListener('keydown', key, true);
    stop.current = end;
  };
  const drop = (i: number) => {
    if (rows.length > 1) api.write([rows[i]], ([x]) => takeOut(x));
  };
  const done = (i: number, typed: string | null) => {
    setEditing(null);
    if (typed === null || typed.trim() === own(rows[i])) return;
    if (!typed.trim()) return drop(i);
    api.write([rows[i]], ([x]) => rewrite(x, typed.trim()));
  };
  const chosen = choices ? chosenIn(box) : null;
  return (
    <>
      <Group name={choices ? 'Choices' : 'Items'}>
        <ul ref={list} className={styles.items} data-testid={`props-${kind}`}>
          {rows.map((r, i) => (
            <li
              key={i}
              className={`${styles.item} ${drag?.at === i ? styles.above : ''} ${drag?.at === rows.length && i === rows.length - 1 ? styles.below : ''}`}
            >
              <span className={styles.grip} aria-hidden="true" onPointerDown={(e) => start(e, i)}>
                <ShellIcon name="more" size={14} />
              </span>
              {editing === i ? (
                <input
                  className={styles.field}
                  defaultValue={own(r)}
                  autoFocus
                  aria-label={`${word} ${i + 1}`}
                  data-untyped
                  onInput={(e) => {
                    const field = e.currentTarget;
                    field.toggleAttribute('data-untyped', field.value === field.defaultValue);
                  }}
                  onFocus={(e) => e.currentTarget.select()}
                  onBlur={(e) => editing === i && done(i, e.currentTarget.value)}
                  onKeyDown={(e) => {
                    if (composing(e)) return;
                    if (e.key !== 'Enter' && e.key !== 'Escape') return;
                    e.preventDefault();
                    e.stopPropagation();
                    done(i, e.key === 'Enter' ? e.currentTarget.value : null);
                  }}
                />
              ) : (
                <button
                  type="button"
                  className={styles.itemName}
                  aria-label={`${word} ${i + 1}: ${own(r)}`}
                  onDoubleClick={() => setEditing(i)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === 'F2') setEditing(i);
                    else if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
                      const to = i + (e.key === 'ArrowUp' ? -1 : 1);
                      move(i, to);
                      (list.current?.children[to]?.querySelector('button') as HTMLElement | null)?.focus();
                    } else return;
                    e.preventDefault();
                    e.stopPropagation();
                  }}
                >
                  {own(r) || '—'}
                </button>
              )}
              <button
                type="button"
                className={shell.mini}
                style={{ width: 22, height: 22 }}
                aria-label={`Remove ${own(r) || `${word.toLowerCase()} ${i + 1}`}`}
                aria-disabled={rows.length < 2 || undefined}
                data-hint={rows.length < 2 ? `Keep at least one ${word.toLowerCase()}` : undefined}
                onClick={() => drop(i)}
              >
                <ShellIcon name="close" size={12} />
              </button>
            </li>
          ))}
        </ul>
        <Small
          icon="plus"
          onClick={() => {
            const last = rows[rows.length - 1] ?? null;
            const n = rows.length + 1;
            api.write(
              last ? [box, last] : [box],
              ([b, l]) => addLike(b, l ?? null, choices ? 'option' : 'li', choices ? `Choice ${n}` : 'New item'),
              undefined,
              () => setEditing(rows.length),
            );
          }}
          testId={`props-add-${kind}`}
        >
          Add {word.toLowerCase()}
        </Small>
      </Group>
      {choices && (
        <PickField
          label="Chosen at start"
          value={chosen ? String(rows.indexOf(chosen)) : 'none'}
          choices={[...rows.map((r, i) => ({ id: String(i), label: own(r) })), { id: 'none', label: 'Nothing' }]}
          onSet={(v) => api.write([box], ([b]) => choose(b, v === 'none' ? null : choicesOf(b)[Number(v)]))}
          testId="props-chosen"
        />
      )}
    </>
  );
}

/** The rows and columns of a table. */
export function TablePart({ table, cell, api }: { table: Element; cell: HTMLElement | null; api: PartsApi }) {
  const { rows, columns, joined } = shapeOf(table);
  const box = table as HTMLElement;
  const row = (cell?.closest('tr') as HTMLTableRowElement | null) ?? null;
  const column = cell ? (cell as HTMLTableCellElement).cellIndex : -1;
  const off = joined ? 'Some cells of this table are joined. Change it in the code view.' : undefined;
  const first = rows[0];
  const heading = !!first && Array.from(first.cells).every((c) => c.localName === 'th');
  const byId = (id: number) => box.ownerDocument.querySelector(`[data-kb-id="${id}"]`);
  const pick = cell ? undefined : 'Click a cell first';
  return (
    <Group name="Rows and columns">
      <div className={styles.two}>
        <NumberField label="Rows" value={rows.length} off onSet={() => undefined} testId="props-table-rows" />
        <NumberField label="Columns" value={columns} off onSet={() => undefined} testId="props-table-columns" />
        <Small icon="plus" off={off} onClick={() => api.write([box], ([t]) => addRow(t, row))} testId="props-add-row">
          Add row
        </Small>
        <Small
          icon="plus"
          off={off}
          onClick={() => api.write([box], ([t]) => addColumn(t, cell ? column : columns - 1))}
          testId="props-add-column"
        >
          Add column
        </Small>
        <Small
          icon="minus"
          off={off ?? pick ?? (rows.length < 2 ? 'Keep at least one row' : undefined)}
          onClick={() => {
            const id = idOf(box);
            api.write(
              [row!],
              ([r]) => takeOut(r),
              undefined,
              () => {
                const t = byId(id);
                if (t) api.select([t]);
              },
            );
          }}
          testId="props-remove-row"
        >
          Remove row
        </Small>
        <Small
          icon="minus"
          off={off ?? pick ?? (columns < 2 ? 'Keep at least one column' : undefined)}
          onClick={() => {
            const id = idOf(box);
            api.write(
              [box],
              ([t]) => removeColumn(t, column),
              undefined,
              () => {
                const t = byId(id);
                if (t) api.select([t]);
              },
            );
          }}
          testId="props-remove-column"
        >
          Remove column
        </Small>
      </div>
      <p className={styles.muted}>
        {cell
          ? 'Adds after the selected cell; removes its row or column.'
          : 'Click a cell to remove its row or column.'}
      </p>
      {first && (
        <Switch
          label="First row is a heading"
          value={heading}
          onSet={(on) => {
            const id = cell && first.contains(cell) ? idOf(cell) : null;
            api.write(
              Array.from(first.cells),
              (cells) => retag(cells, on ? 'th' : 'td'),
              undefined,
              () => {
                const c = id !== null && byId(id);
                if (c) api.select([c]);
              },
            );
          }}
          testId="props-table-heading"
        />
      )}
    </Group>
  );
}

/** The picture of an image. */
export function PicturePart({ el, api }: { el: HTMLElement; api: PartsApi }) {
  const img = el as HTMLImageElement;
  const src = img.getAttribute('src') ? img.currentSrc || img.src : '';
  return (
    <>
      <div className={styles.preview}>{src ? <img src={src} alt="" /> : <ShellIcon name="picture" size={24} />}</div>
      <Small icon="upload" onClick={() => api.picture(el)} testId="props-picture">
        {src ? 'Replace picture…' : 'Choose a picture…'}
      </Small>
    </>
  );
}

const GEOMETRY = 'd cx cy r rx ry x y width height x1 y1 x2 y2 points'.split(' ');

/** The drawing of an icon. */
export function IconPart({ svg, api }: { svg: HTMLElement; api: PartsApi }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const { on, prop, lines } = paintOf(svg);
  const colour = prop === 'color' ? 'currentColor' : cssOf(on[0]).getPropertyValue(prop);
  const paths = svg.querySelectorAll('path');
  return (
    <div ref={ref} className={styles.row} tabIndex={-1}>
      <span className={styles.tile}>
        {/* only the shapes: an icon of the page may carry anything */}
        <svg
          viewBox={svg.getAttribute('viewBox') ?? '0 0 24 24'}
          fill={lines ? 'none' : 'currentColor'}
          stroke={lines ? 'currentColor' : 'none'}
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          {Array.from(svg.querySelectorAll(SHAPES)).map((s, i) =>
            createElement(s.localName, {
              key: i,
              ...Object.fromEntries(GEOMETRY.flatMap((a) => (s.hasAttribute(a) ? [[a, s.getAttribute(a)!]] : []))),
            }),
          )}
        </svg>
      </span>
      <Small onClick={() => setOpen(!open)} testId="props-icon">
        Change icon
      </Small>
      {open && (
        <IconChooser
          from={ref}
          current={paths.length === 1 ? paths[0].getAttribute('d') : null}
          onPick={(icon) => {
            setOpen(false);
            api.write([svg], ([x]) => redraw(x, icon, colour === 'none' ? '#1c2620' : colour));
          }}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  );
}

/** The fields of a line. */
export function LinePart({
  el,
  set,
  colour,
}: {
  el: HTMLElement;
  set: Set;
  colour: (prop: string) => React.ReactNode;
}) {
  const line = lineOf(el);
  const to = (part: Partial<Line>, step?: OneStep) => set((x) => lineTo(x, part), { step });
  return (
    <>
      {colour(line.colour)}
      <div className={styles.two}>
        <NumberField
          label="Thickness"
          value={line.thick}
          least={1}
          most={32}
          onSet={(n, step) => to({ thick: Math.round(n) }, step)}
          testId="props-thickness"
        />
        <PickField
          label="Style"
          value={line.style}
          choices={[
            { id: 'solid', label: 'Solid' },
            { id: 'dashed', label: 'Dashed' },
            { id: 'dotted', label: 'Dotted' },
          ]}
          onSet={(v) => to({ style: v as Line['style'] })}
          testId="props-line-style"
        />
      </div>
      <Segments
        label="Direction"
        value={line.down ? 'down' : 'across'}
        choices={[
          { id: 'across', label: 'Across' },
          { id: 'down', label: 'Down' },
        ]}
        onSet={(v) => (v === 'down') !== line.down && to({ down: v === 'down' })}
      />
      <NumberField
        label="Length"
        value={line.length}
        least={8}
        onSet={(n, step) => to({ length: n }, step)}
        testId="props-length"
      />
    </>
  );
}
