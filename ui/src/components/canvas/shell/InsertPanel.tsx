import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { DesignComponent } from '../../../api/canvases';
import { best, entryOf, find, type Entry, type Kind } from '../edit/elements';
import { ShellIcon } from './ShellIcon';
import shell from './Shell.module.css';
import styles from './InsertPanel.module.css';

const GROUPS = ['Layout', 'Content', 'Form'] as const;
/** How far the pointer goes before a press on an entry becomes a drag. */
const DRAG_FROM = 4;

/** A thing that can be put in: one of the list, or a component of the canvas, named by its tag. */
export type Thing = Kind | `component:${string}`;

/** The component a thing stands for, or `undefined` for a thing of the list. */
export const componentOf = (thing: Thing, all: DesignComponent[]) =>
  thing.startsWith('component:') ? all.find((c) => thing === `component:${c.tag}`) : undefined;

interface Props {
  /** The components of the canvas, listed after the other things. */
  components: DesignComponent[];
  /** Where a new thing goes, in words. */
  foot: string;
  /** Where it stands on the plane, and how high it may be. */
  at: { left: number; top: number; maxHeight: number };
  /** Point at the place for an entry; `null` when none is pointed at. */
  onPoint: (kind: Thing | null) => void;
  onPick: (kind: Thing) => void;
  /** An entry is dragged to a place on the screen. */
  onDrag: (kind: Thing, at: { clientX: number; clientY: number }) => void;
  /** It is let go there, or not at all (`null`). */
  onDrop: (kind: Thing, at: { clientX: number; clientY: number } | null) => void;
  /** @param press - The press somewhere else that closed it, when that is how. */
  onClose: (press?: PointerEvent) => void;
}

/** What can be put into a frame: a list to look through, to search, and to click or drag from (board EditInsert). */
export function InsertPanel({ components, foot, at, onPoint, onPick, onDrag, onDrop, onClose }: Props) {
  const [words, setWords] = useState('');
  const [chip, setChip] = useState<{ kind: Thing; x: number; y: number } | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const now = useRef({ onDrag, onDrop, onClose, onPoint });
  now.current = { onDrag, onDrop, onClose, onPoint };
  const found = find(words);
  /** What Enter takes, shown once something is looked for. */
  const first = words.trim() ? best(found, words) : undefined;
  const [inField, setInField] = useState(true);
  const ready = inField ? first?.kind : undefined;
  useEffect(() => now.current.onPoint(ready ?? null), [ready]);

  useLayoutEffect(() => field.current?.focus({ preventScroll: true }), []);
  // a press anywhere else closes it; the button that opens it does so itself
  useEffect(() => {
    const down = (e: PointerEvent) => {
      const t = e.target as Element;
      if (!panel.current?.contains(t) && !t.closest('[data-insert]')) now.current.onClose(e);
    };
    window.addEventListener('pointerdown', down, true);
    return () => window.removeEventListener('pointerdown', down, true);
  }, []);

  const held = useRef<(() => void) | null>(null);
  useEffect(() => () => held.current?.(), []);
  const dragged = useRef(false);
  const press = (e: React.PointerEvent, kind: Thing) => {
    dragged.current = false;
    if (e.button !== 0) return;
    const from = { x: e.clientX, y: e.clientY };
    const { pointerId } = e;
    let moving = false;
    const end = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', gone);
      window.removeEventListener('keydown', key, true);
      held.current = null;
      setChip(null);
    };
    const move = (m: PointerEvent) => {
      if (m.pointerId !== pointerId) return;
      if (!moving && Math.hypot(m.clientX - from.x, m.clientY - from.y) < DRAG_FROM) return;
      moving = dragged.current = true;
      const plane = panel.current?.offsetParent?.getBoundingClientRect();
      setChip({ kind, x: m.clientX - (plane?.x ?? 0), y: m.clientY - (plane?.y ?? 0) });
      now.current.onDrag(kind, m);
    };
    const up = (m: PointerEvent) => {
      if (m.pointerId !== pointerId) return;
      end();
      if (moving) now.current.onDrop(kind, m);
    };
    const gone = () => {
      end();
      if (moving) now.current.onDrop(kind, null);
    };
    const key = (k: KeyboardEvent) => {
      if (k.key !== 'Escape' || !moving) return;
      k.preventDefault();
      k.stopImmediatePropagation();
      gone();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', gone);
    window.addEventListener('keydown', key, true);
    held.current = end;
  };

  const tiles = () => Array.from(panel.current?.querySelectorAll<HTMLButtonElement>('[data-insert-kind]') ?? []);
  /** The entry one step away on the grid, or the search field above the first row. */
  const step = (from: HTMLElement, key: string) => {
    const all = tiles();
    const i = all.indexOf(from as HTMLButtonElement);
    if (key === 'ArrowLeft') return all[i - 1];
    if (key === 'ArrowRight') return all[i + 1];
    const here = from.getBoundingClientRect();
    const down = key === 'ArrowDown';
    const rows = all
      .map((el) => ({ el, r: el.getBoundingClientRect() }))
      .filter(({ r }) => (down ? r.top > here.top + 2 : r.top < here.top - 2))
      .sort(
        (a, b) =>
          (down ? a.r.top - b.r.top : b.r.top - a.r.top) ||
          Math.abs(a.r.left - here.left) - Math.abs(b.r.left - here.left),
      );
    return rows[0]?.el ?? (down ? undefined : field.current);
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    const t = e.target as HTMLElement;
    const atField = t === field.current;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (words) {
        setWords('');
        field.current?.focus();
      } else onClose();
    } else if (atField && e.key === 'Enter') {
      e.preventDefault();
      if (first) onPick(first.kind);
    } else if (atField && e.key === 'ArrowDown') {
      e.preventDefault();
      tiles()[0]?.focus();
    } else if (!atField && e.key.startsWith('Arrow')) {
      e.preventDefault();
      step(t, e.key)?.focus();
    } else if (!atField && e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey)
      // a letter typed on the grid goes on with the search
      field.current?.focus();
    // the keys of the canvas are not for whoever is looking for something here
    if (!(e.ctrlKey || e.metaKey)) e.stopPropagation();
  };

  const tile = (e: Entry) => (
    <button
      key={e.kind}
      type="button"
      className={styles.tile}
      data-ready={ready === e.kind || undefined}
      data-insert-kind={e.kind}
      onPointerDown={(p) => press(p, e.kind)}
      onPointerEnter={() => onPoint(e.kind)}
      onPointerLeave={() => onPoint(ready ?? null)}
      onFocus={() => onPoint(e.kind)}
      onBlur={() => onPoint(null)}
      onClick={() => (dragged.current ? undefined : onPick(e.kind))}
      data-testid={`canvas-insert-${e.kind}`}
    >
      <ShellIcon name={e.icon} size={18} />
      {e.name}
    </button>
  );
  const plain = (s: string) =>
    s
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/gi, 'd')
      .toLowerCase();
  const mine = components.filter((c) => plain(c.name).includes(plain(words.trim())));
  const nameOf = (thing: Thing) => componentOf(thing, components)?.name ?? entryOf(thing as Kind).name;
  const iconOf = (thing: Thing) => (componentOf(thing, components) ? 'component' : entryOf(thing as Kind).icon);

  return (
    <>
      <div
        ref={panel}
        className={`${styles.panel} ${chip ? styles.away : ''}`}
        style={at}
        role="dialog"
        aria-label="Insert"
        data-ui
        data-testid="canvas-insert-panel"
        onKeyDown={onKeyDown}
      >
        <label className={`${shell.field} ${styles.search}`}>
          <ShellIcon name="search" size={14} />
          <input
            ref={field}
            type="text"
            aria-label="Search what to insert"
            placeholder="Search"
            value={words}
            onFocus={() => setInField(true)}
            onBlur={() => setInField(false)}
            onChange={(e) => setWords(e.target.value)}
            data-testid="canvas-insert-search"
          />
        </label>
        <div className={styles.list}>
          {GROUPS.map((g) => {
            const some = found.filter((e) => e.group === g);
            return some.length ? (
              <div key={g} role="group" aria-label={g} className={styles.group}>
                <h4>{g}</h4>
                <div className={styles.tiles}>{some.map(tile)}</div>
              </div>
            ) : null;
          })}
          {(!words.trim() || mine.length > 0) && (
            <div role="group" aria-label="Components" className={styles.group}>
              <h4>Components</h4>
              <div className={styles.tiles}>
                {mine.map((c) => {
                  const thing: Thing = `component:${c.tag}`;
                  return (
                    <button
                      key={c.tag}
                      type="button"
                      className={styles.tile}
                      data-insert-kind={thing}
                      title={c.name}
                      onPointerDown={(p) => press(p, thing)}
                      onPointerEnter={() => onPoint(thing)}
                      onPointerLeave={() => onPoint(ready ?? null)}
                      onFocus={() => onPoint(thing)}
                      onBlur={() => onPoint(null)}
                      onClick={() => (dragged.current ? undefined : onPick(thing))}
                      data-testid={`canvas-insert-component-${c.tag}`}
                    >
                      <ShellIcon name="component" size={18} />
                      <span className={styles.tileName}>{c.name}</span>
                    </button>
                  );
                })}
              </div>
              {!components.length && (
                <p className={styles.nothing}>
                  No components yet. Select something, right click and choose “Save as component”.
                </p>
              )}
            </div>
          )}
          {!found.length && !mine.length && (
            <p className={styles.nothing} role="status">
              Nothing is called “{words.trim()}”. Try “text”, “button” or “image”.
            </p>
          )}
        </div>
        <div className={styles.foot} data-testid="canvas-insert-foot">
          {foot}
        </div>
        <span className={styles.told} role="status">
          {first ? `${found.length} found. Enter adds ${first.name}.` : ''}
        </span>
      </div>
      {chip && (
        <div className={styles.chip} style={{ left: chip.x + 8, top: chip.y + 8 }} data-testid="canvas-insert-chip">
          <ShellIcon name={iconOf(chip.kind)} size={18} />
          {nameOf(chip.kind)}
        </div>
      )}
    </>
  );
}
