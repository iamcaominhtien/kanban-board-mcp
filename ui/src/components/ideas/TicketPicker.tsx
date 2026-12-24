import { useEffect, useRef, useState } from 'react';
import { useResolveTickets } from '../../api/docs';
import { useTickets } from '../../api/tickets';
import { ticketDot } from './ideaCards';

const SHOWN = 6;

/**
 * Finds a ticket by its title or key: the project's tickets as you type, and a ticket of another project by its whole
 * key.
 * @param props.projectId - The project whose tickets are listed; none for an idea without a project.
 * @param props.ticketProject - The project a ticket key belongs to.
 * @param props.taken - Why a ticket cannot be picked, in a word; empty when it can.
 */
export function TicketPicker({
  projectId,
  ticketProject,
  disabled = false,
  taken = () => '',
  onPick,
}: {
  projectId: string | null;
  ticketProject: (key: string) => string | undefined;
  disabled?: boolean;
  taken?: (id: string) => string;
  onPick: (ticket: { id: string; title: string }) => void;
}) {
  const [q, setQ] = useState('');
  const box = useRef<HTMLInputElement>(null);
  const tickets = useTickets(projectId ?? '');
  const words = q.trim().toLowerCase();
  const own = (tickets.data ?? []).filter(
    (t) => !words || t.id.toLowerCase().includes(words) || t.title.toLowerCase().includes(words),
  );
  const key = /^[a-z][a-z0-9]*-\d+$/i.test(q.trim()) ? q.trim().toUpperCase() : '';
  const other = key && !own.some((t) => t.id === key) ? ticketProject(key) : undefined;
  const found = useResolveTickets(other ? [{ projectId: other, keys: [key] }] : []);
  const all = [
    ...own.map((t) => ({ id: t.id, title: t.title, status: t.status as string })),
    ...found.map((r) => ({ id: r.key!, title: r.title ?? '', status: r.ticketStatus ?? '' })),
  ];

  useEffect(() => box.current?.focus(), []);

  return (
    <div className="is-choose" data-testid="ticket-picker">
      <input
        ref={box}
        className="is-input"
        type="search"
        value={q}
        aria-label="Find a ticket"
        placeholder={projectId ? 'Find a ticket by title or key' : 'A ticket key, for example KAN-198'}
        onChange={(e) => setQ(e.target.value)}
      />
      {all.slice(0, SHOWN).map((t) => {
        const why = taken(t.id);
        return (
          <button
            key={t.id}
            type="button"
            className="is-choose-row"
            disabled={disabled || !!why}
            onClick={() => onPick({ id: t.id, title: t.title })}
          >
            <span className="is-ticket-chip">
              <span className="is-dot" style={{ background: ticketDot(t.status) }} aria-hidden="true" />
              {t.id}
            </span>
            <span className="is-choose-text">{t.title}</span>
            {why && <span className="is-muted">{why}</span>}
          </button>
        );
      })}
      {all.length > SHOWN && <span className="is-muted">{all.length - SHOWN} more: type to narrow the list.</span>}
      {all.length === 0 && !tickets.isLoading && (words || projectId) && (
        <span className="is-muted" role="status">
          {words ? `No ticket matches “${q.trim()}”.` : 'This project has no tickets yet.'}
        </span>
      )}
    </div>
  );
}
