/** The project and period chip with its menu, and the button that says another project waits. */
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { Box } from './layout';
import { PERIODS } from './settings';
import type { HomeColumn, HomeProject, Period } from './types';
import { useLeave } from './useLeave';

/** The words of a period, in the menu. */
const NAMES: Record<string, string> = {
  '1': 'Today',
  '7': '7 days',
  '14': '14 days',
  '30': '30 days',
  all: 'All time',
};

/** The words of a period beside the project's name. */
export function periodWords(days: Period): string {
  if (days === 'all') return 'all time';
  return days === 1 ? 'today' : `last ${days} days`;
}

/** The words of the button for other projects that wait, and `null` when none does. */
export function otherWaits(projects: readonly HomeProject[], shown: string): string | null {
  const waiting = projects.filter((p) => p.id !== shown && p.waits > 0);
  if (!waiting.length) return null;
  if (waiting.length > 1) return `${waiting.reduce((n, p) => n + p.waits, 0)} wait in other projects`;
  return `${waiting[0].waits} ${waiting[0].waits === 1 ? 'waits' : 'wait'} in ${waiting[0].name}`;
}

/** The projects of the menu: those with something waiting first, then by name. */
export function menuOrder(projects: readonly HomeProject[]): HomeProject[] {
  return [...projects].sort((a, b) => Number(b.waits > 0) - Number(a.waits > 0) || a.name.localeCompare(b.name));
}

function projectWords(p: HomeProject, shown: string): string {
  if (p.id === shown) return p.name;
  if (p.waits > 0) return `${p.name}, ${p.waits} ${p.waits === 1 ? 'waits' : 'wait'}`;
  return p.name;
}

const icon = (className: string, d: string, width = 2) => (
  <svg
    className={className}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={width}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d={d} />
  </svg>
);

interface Row {
  key: string;
  words: string;
  /** Set on a row that is one of a choice; a row without it does something. */
  checked?: boolean;
  /** The row opens another menu. */
  more?: boolean;
  choose: () => void;
}

/** A menu under the chip: arrows move, Enter chooses, Escape or a click outside closes it. */
function Menu({ label, rows, box, onClose }: { label: string; rows: Row[]; box: Box; onClose: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  useLeave(root);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    root.current?.querySelector('button')?.focus();
    const outside = (e: Event) => {
      const target = e.target as Element;
      if (root.current?.contains(target) || target.closest?.('[aria-haspopup]')) return;
      // a click on nothing would take the focus off the chip that closing gives it to
      if (!target.closest?.('button, a, input, select, textarea, [tabindex]')) e.preventDefault();
      close.current();
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [label]);

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape' || e.key === 'Tab') {
      e.preventDefault();
      close.current();
      return;
    }
    const items = [...(root.current?.querySelectorAll('button') ?? [])];
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: items.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    items[(to + items.length) % items.length]?.focus();
  };

  return (
    <div
      ref={root}
      className="panel panel-menu"
      role="menu"
      aria-label={label}
      tabIndex={-1}
      style={{ left: box.left, top: box.head - 6 }}
      onKeyDown={onKey}
    >
      {rows.map((row) => (
        <button
          key={row.key}
          type="button"
          className="sel"
          role={row.checked === undefined ? 'menuitem' : 'menuitemradio'}
          aria-checked={row.checked}
          aria-haspopup={row.more ? 'menu' : undefined}
          onClick={row.choose}
        >
          <span>{row.words}</span>
          <span aria-hidden="true">{row.checked ? '✓' : ''}</span>
        </button>
      ))}
    </div>
  );
}

export interface HeaderProps {
  box: Box;
  /** `null` while nothing has been read. */
  project: { id: string; name: string } | null;
  projects: HomeProject[];
  days: Period;
  /** Another line stands beside the project: the orange button gives way. */
  quiet: boolean;
  /** The server is not there: nothing can be changed. */
  off: boolean;
  /** The columns this window has no room for that hold tickets. */
  hidden: Pick<HomeColumn, 'status' | 'name' | 'total'>[];
  onColumn: (status: string) => void;
  onProject: (id: string) => void;
  onDays: (days: Period) => void;
}

/** The chip `project · period`, its menus and the orange button. */
export function Header(props: HeaderProps) {
  const { box, project, projects, days, quiet, off, hidden, onColumn, onProject, onDays } = props;
  const [menu, setMenu] = useState<'project' | 'days' | null>(null);
  const chip = useRef<HTMLButtonElement>(null);
  const close = () => {
    setMenu(null);
    chip.current?.focus();
  };
  const choose = (act: () => void) => () => {
    close();
    act();
  };
  const other = project && !quiet ? otherWaits(projects, project.id) : null;
  const projectRows: Row[] = [
    ...menuOrder(projects).map((p) => ({
      key: p.id,
      words: projectWords(p, project?.id ?? ''),
      checked: p.id === project?.id,
      choose: choose(() => onProject(p.id)),
    })),
    ...hidden.map((c) => ({
      key: c.status,
      words: `${c.name}, ${c.total} ${c.total === 1 ? 'ticket' : 'tickets'}`,
      choose: choose(() => onColumn(c.status)),
    })),
    { key: 'days', words: `Show changes from: ${NAMES[String(days)]}`, more: true, choose: () => setMenu('days') },
  ];
  const dayRows: Row[] = PERIODS.map((p) => ({
    key: String(p),
    words: NAMES[String(p)],
    checked: p === days,
    choose: choose(() => onDays(p)),
  }));

  return (
    <>
      <span className="dtop-chip">
        <button
          ref={chip}
          type="button"
          className="dchip dchip-proj"
          aria-haspopup="menu"
          aria-expanded={menu !== null}
          disabled={!project || off}
          onClick={() => setMenu(menu ? null : 'project')}
        >
          {icon('i-18 i-sun', 'M4 4h16v12h-6v-6h-4v10H4z')}
          <b>{project?.name ?? 'Loading'}</b> <span>{project ? periodWords(days) : ''}</span>
          {icon('i-16', 'M6 9l6 6 6-6')}
        </button>
      </span>
      {other && (
        <button type="button" className="dchip dchip-alert" aria-haspopup="menu" onClick={() => setMenu('project')}>
          <b>{other}</b>
        </button>
      )}
      {menu === 'project' && <Menu label="Project" rows={projectRows} box={box} onClose={close} />}
      {menu === 'days' && <Menu label="Show changes from" rows={dayRows} box={box} onClose={close} />}
    </>
  );
}
