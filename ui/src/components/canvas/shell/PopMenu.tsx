import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { ShellIcon, type ShellIconName } from './ShellIcon';
import { sayKeys } from './sayKeys';
import styles from './Shell.module.css';

/** One row of a menu. */
export interface Entry {
  label: string;
  icon?: ShellIconName;
  /** The shortcut that does the same. */
  keys?: string;
  danger?: boolean;
  /** Why it cannot be used now; the row is then greyed and says so. */
  off?: string;
  /** What it does, for a row whose name does not say it. */
  hint?: string;
  /** A tick before the current choice of a group. */
  checked?: boolean;
  run?: () => void;
  sub?: Entries;
  /** Said in a card under the submenu. */
  subNotes?: string[];
  testId?: string;
}
export type Entries = (Entry | 'sep')[];

/** Where a menu opens: under a button (its right edges in line with `end`), or at a point. */
export interface MenuAt {
  left: number;
  right: number;
  top: number;
  bottom: number;
  end?: boolean;
}

/** The place of a control that opens a menu. */
export function menuAt(el: Element, end = false): MenuAt {
  const r = el.getBoundingClientRect();
  return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, end };
}
/** The place of a right click. */
export const menuAtPoint = (x: number, y: number): MenuAt => ({ left: x, right: x, top: y, bottom: y });

let opener: HTMLElement | null = null;
/** What had the focus when the last menu opened: a dialog opened from a row gives the focus back to it. */
export const menuOpener = () => opener;

const rowsOf = (el: HTMLElement | null) =>
  Array.from(el?.querySelectorAll<HTMLElement>(':scope > [role^="menuitem"]') ?? []);

function Rows({
  entries,
  label,
  onClose,
  onBack,
  testId,
  sub,
  atPoint,
  bounds,
}: {
  entries: Entries;
  label: string;
  onClose: () => void;
  onBack?: () => void;
  testId?: string;
  sub?: boolean;
  atPoint?: boolean;
  bounds: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState<{ at: number; byKey: boolean } | null>(null);
  useEffect(() => {
    // a right click has no row under the keyboard yet: the menu itself takes the focus, and an arrow goes to a row
    if (!sub) (atPoint ? ref.current : rowsOf(ref.current)[0])?.focus();
  }, [sub, atPoint]);
  const act = (e: Entry, at: number, byKey: boolean) => {
    if (e.off) return;
    if (e.sub) {
      setOpen({ at, byKey });
      return;
    }
    onClose();
    e.run?.();
  };
  return (
    <div
      ref={ref}
      className={styles.menu}
      role="menu"
      tabIndex={-1}
      aria-label={label}
      data-testid={testId}
      style={{ maxHeight: bounds }}
      onKeyDown={(e) => {
        const rows = rowsOf(ref.current);
        const at = rows.indexOf(document.activeElement as HTMLElement);
        const go = (i: number) => rows[(i + rows.length) % rows.length]?.focus();
        if (e.key === 'ArrowDown') go(at + 1);
        else if (e.key === 'ArrowUp') go(at < 0 ? rows.length - 1 : at - 1);
        else if (e.key === 'Home') go(0);
        else if (e.key === 'End') go(rows.length - 1);
        else if (e.key === 'ArrowRight') {
          const i = Number(rows[at]?.dataset.at ?? -1);
          const entry = entries[i];
          if (entry && entry !== 'sep' && entry.sub && !entry.off) setOpen({ at: i, byKey: true });
        } else if (e.key === 'ArrowLeft' && onBack) onBack();
        else if (e.key === 'Escape') (onBack ?? onClose)();
        else if (e.key === 'Tab') onClose();
        else if (e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey) {
          // a letter goes to the next row that begins with it
          const next = [...rows.slice(at + 1), ...rows.slice(0, at + 1)].find((r) =>
            r.dataset.name?.toLowerCase().startsWith(e.key.toLowerCase()),
          );
          next?.focus();
        } else return e.stopPropagation(); // no other key reaches what is behind the menu
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      {entries.map((e, i) =>
        e === 'sep' ? (
          <div key={i} className={styles.sep} role="separator" />
        ) : (
          <Row
            key={i}
            entry={e}
            at={i}
            open={open?.at === i ? open : null}
            onAct={(byKey) => act(e, i, byKey)}
            onPoint={() => setOpen(e.sub && !e.off ? { at: i, byKey: false } : null)}
            onClose={onClose}
            onBack={() => {
              setOpen(null);
              rowsOf(ref.current)
                .find((r) => r.dataset.at === String(i))
                ?.focus();
            }}
          />
        ),
      )}
    </div>
  );
}

function Row({
  entry: e,
  at,
  open,
  onAct,
  onPoint,
  onClose,
  onBack,
}: {
  entry: Entry;
  at: number;
  open: { byKey: boolean } | null;
  onAct: (byKey: boolean) => void;
  onPoint: () => void;
  onClose: () => void;
  onBack: () => void;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button
        ref={ref}
        type="button"
        role={e.checked === undefined ? 'menuitem' : 'menuitemcheckbox'}
        aria-checked={e.checked}
        aria-disabled={e.off ? true : undefined}
        aria-haspopup={e.sub ? 'menu' : undefined}
        aria-expanded={e.sub ? !!open : undefined}
        tabIndex={-1}
        className={`${styles.item} ${open ? styles.itemOpen : ''} ${e.danger ? styles.itemDanger : ''}`}
        data-at={at}
        data-name={e.label}
        data-testid={e.testId}
        data-hint={e.off || e.hint || undefined}
        data-hint-side="right"
        onClick={(ev) => onAct(ev.detail === 0)}
        onPointerEnter={(ev) => ev.pointerType !== 'touch' && onPoint()}
      >
        <span className={styles.itemIcon}>
          {e.checked ? <ShellIcon name="check" size={14} /> : e.icon && <ShellIcon name={e.icon} size={14} />}
        </span>
        <span className={styles.itemName}>{e.label}</span>
        {(e.keys || e.sub) && (
          <span className={styles.itemEnd}>
            {e.sub ? <ShellIcon name="right" size={12} /> : e.keys && sayKeys(e.keys)}
          </span>
        )}
      </button>
      {open && e.sub && (
        <SubMenu
          parent={ref}
          entries={e.sub}
          notes={e.subNotes}
          label={e.label}
          focus={open.byKey}
          onClose={onClose}
          onBack={onBack}
        />
      )}
    </>
  );
}

function SubMenu({
  parent,
  entries,
  notes,
  label,
  focus,
  onClose,
  onBack,
}: {
  parent: RefObject<HTMLButtonElement | null>;
  entries: Entries;
  notes?: string[];
  label: string;
  focus: boolean;
  onClose: () => void;
  onBack: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [bounds, setBounds] = useState(2000);
  useLayoutEffect(() => {
    const el = ref.current;
    const menu = parent.current?.closest<HTMLElement>('[role="menu"]');
    const root = parent.current?.closest<HTMLElement>('[data-look]');
    if (!el || !menu || !root) return;
    const box = root.getBoundingClientRect();
    const m = menu.getBoundingClientRect();
    const row = parent.current!.getBoundingClientRect();
    setBounds(box.height - 16);
    // beside the menu where there is room, otherwise on its other side; never out of the editor
    const w = el.offsetWidth;
    const right = m.right + 8 + w <= box.right - 8;
    const left = right ? m.right + 8 : m.left - 8 - w >= box.left + 8 ? m.left - 8 - w : box.right - 8 - w;
    const top = Math.max(box.top + 8, Math.min(row.top - 5, box.bottom - 8 - el.offsetHeight));
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
    if (focus) rowsOf(el.querySelector('[role="menu"]'))[0]?.focus();
  }, [parent, focus, entries]);
  return (
    <div ref={ref} style={{ position: 'fixed', zIndex: 201, left: 0, top: 0 }}>
      <Rows entries={entries} label={label} onClose={onClose} onBack={onBack} sub bounds={bounds} />
      {!!notes?.length && (
        <div className={styles.noteCard}>
          {notes.map((n) => (
            <p key={n}>{n}</p>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * A menu of the editor. It opens where asked, stays inside the editor, takes the focus (arrows move, Enter acts, right
 * and left open and leave a submenu, Escape closes) and gives the focus back to what had it.
 */
export function PopMenu({
  at,
  entries,
  label,
  onClose,
  testId,
}: {
  at: MenuAt;
  entries: Entries;
  label: string;
  onClose: () => void;
  testId?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [bounds, setBounds] = useState(2000);
  const close = useRef(onClose);
  close.current = onClose;
  // read while drawing: by the time an effect runs, a row has the focus
  const [before] = useState(() => (opener = document.activeElement as HTMLElement | null));
  useLayoutEffect(() => {
    const el = ref.current;
    const root = el?.closest<HTMLElement>('[data-look]');
    if (!el || !root) return;
    const box = root.getBoundingClientRect();
    setBounds(box.height - 16);
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const left = at.end ? at.right - w : at.left;
    const below = at.bottom + 8;
    const top = below + h <= box.bottom - 8 || at.top - 8 - h < box.top + 8 ? below : at.top - 8 - h;
    el.style.left = `${Math.max(8, Math.min(left - box.left, box.width - 8 - w))}px`;
    el.style.top = `${Math.max(8, Math.min(top - box.top, box.height - 8 - h))}px`;
  }, [at, bounds]);
  useEffect(() => {
    const outside = (e: PointerEvent) => {
      const t = e.target as Element;
      // a press on the button that opened it is a click there, which closes it
      if (!ref.current?.contains(t) && !t.closest?.('[aria-haspopup="menu"]')) close.current();
    };
    window.addEventListener('pointerdown', outside, true);
    const el = ref.current;
    return () => {
      window.removeEventListener('pointerdown', outside, true);
      // a row that opened something else has already moved the focus on
      const lost =
        !document.activeElement || document.activeElement === document.body || el?.contains(document.activeElement);
      if (lost && before?.isConnected) before.focus({ preventScroll: true });
    };
  }, [before]);
  return (
    <div ref={ref} className={styles.pop} data-ui>
      <Rows
        entries={entries}
        label={label}
        onClose={onClose}
        testId={testId}
        atPoint={at.left === at.right}
        bounds={bounds}
      />
    </div>
  );
}
