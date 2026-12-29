/** The words Home says instead of a board, and the one line beside the project. */
import { useRef, type ReactNode } from 'react';
import type { Box } from './layout';
import type { Period } from './types';
import type { HoldHandlers } from './useHeld';
import { useLeave } from './useLeave';

type HoldFocus = Pick<HoldHandlers, 'onFocus' | 'onBlur'>;

/**
 * The one line beside the project.
 * @param hold - Set on the line of the changes that wait: the focus on it holds them as on the board itself.
 */
export function Line({ alert, hold, children }: { alert?: boolean; hold?: HoldFocus; children: ReactNode }) {
  const Tag = alert ? 'div' : 'output';
  const ref = useRef<HTMLDivElement & HTMLOutputElement>(null);
  useLeave(ref);
  return (
    <Tag
      ref={ref}
      className="hello hello-top"
      role={alert ? 'alert' : undefined}
      data-hold={hold ? '' : undefined}
      {...hold}
    >
      {children}
    </Tag>
  );
}

/** A card where the columns start. */
function EmptyCard({ box, title, line, children }: { box: Box; title: string; line?: string; children: ReactNode }) {
  return (
    <section className="empty-card" aria-live="polite" style={{ left: box.left, top: box.head }}>
      <h2>{title}</h2>
      {line && <p>{line}</p>}
      <span>{children}</span>
    </section>
  );
}

/** There is no project at all. */
export function NoProject({ box, off, onAdd }: { box: Box; off: boolean; onAdd: () => void }) {
  return (
    <EmptyCard box={box} title="No project yet" line="Add a project to see its board.">
      <button type="button" className="bt" disabled={off} onClick={onAdd}>
        Add a project
      </button>
    </EmptyCard>
  );
}

function emptyTitle(days: Period): string {
  return days === 1 ? 'Nothing changed today' : `Nothing changed in ${days} days`;
}

export interface NothingProps {
  box: Box;
  days: Period;
  project: string;
  /** All the project's tickets, however old; `null` while that is not known. */
  older: number | null;
  off: boolean;
  onShowAll: () => void;
  onNewTicket: () => void;
}

/** No ticket changed in the period, or the project has none at all. */
export function Nothing({ box, days, project, older, off, onShowAll, onNewTicket }: NothingProps) {
  const none = older === 0 || days === 'all';
  const title = none ? 'No ticket yet.' : emptyTitle(days);
  const noun = older === 1 ? 'ticket' : 'tickets';
  const line = older ? `${older} older ${noun} in ${project}.` : undefined;
  return (
    <EmptyCard box={box} title={title} line={line}>
      {!none && (
        <button type="button" className="bt" onClick={onShowAll}>
          Show all
        </button>
      )}
      <button type="button" className={none ? 'bt' : 'bt bt-sand'} disabled={off} onClick={onNewTicket}>
        New ticket
      </button>
    </EmptyCard>
  );
}
