import { useDroppable } from '@dnd-kit/core';
import type { Column as ColumnType, Member, Ticket } from '../types';
import type { TicketActivityRecency } from '../utils/activityFilter';
import { DraggableTicketCard } from './DraggableTicketCard';
import styles from './Board.module.css';
import { useAiBoardState } from './ai/aiUi';
import loading from './AppLoading.module.css';
import { LineIcon } from './ui/LineIcon';

interface ColumnProps {
  column: ColumnType;
  tickets: Ticket[];
  allTickets?: Ticket[];
  onCardClick: (ticket: Ticket) => void;
  memberMap?: Map<string, Member>;
  /** Tickets are still loading: real lane header, skeleton cards (same size as real cards, so nothing moves). */
  skeletonCards?: number;
  /** While tickets load: this lane's count, known before its cards (AL-1); the pill stays a skeleton without it. */
  loadingCount?: number;
  onReopen?: (ticket: Ticket) => void;
  onPending?: (ticket: Ticket) => void;
  onResume?: (ticket: Ticket) => void;
  onDelete?: (ticket: Ticket) => void;
  /** What the card being dragged carries: a closed ticket (reopen) or a pending one. */
  dragKind?: 'reopen' | 'pending' | null;
  /** Enter on a card: open it. */
  onCardOpen?: (ticket: Ticket) => void;
  /** The selected parent and its sub-tickets, drawn with the green ring (Sub-task Grouping 1). */
  selectedGroup?: Set<string> | null;
  /** A transient change of the lane count (a reopen): +1 in the target lane, −1 (was N) in the source lane. */
  countDelta?: number;
  /** Height of the card being dragged: the target slot takes it (Drag & Drop 2, target ghost). */
  dropSlotHeight?: number | null;
  /** Computes recency metadata for a ticket when the activity filter is enabled. */
  getActivityRecency?: (ticket: Ticket) => TicketActivityRecency | null;
}

/**
 * One board column and its draggable ticket cards.
 * @param props.column - Column definition (status and title).
 * @param props.tickets - Tickets in this column.
 * @param props.allTickets - All project tickets, used for lookups such as blockers.
 * @param props.onCardClick - Called with the clicked ticket.
 * @param props.memberMap - Members by id, used to render assignees.
 * @param props.skeletonCards - While tickets load, show this many skeleton cards under the real header.
 */
export function Column({
  column,
  tickets,
  allTickets,
  onCardClick,
  memberMap,
  skeletonCards,
  loadingCount,
  onReopen,
  onPending,
  onResume,
  onDelete,
  dragKind = null,
  onCardOpen,
  selectedGroup,
  countDelta,
  dropSlotHeight,
  getActivityRecency,
}: ColumnProps) {
  const { setNodeRef, isOver } = useDroppable({ id: column.id });
  const { runsByTicket } = useAiBoardState();
  const aiRunning = tickets.filter((t) => {
    const r = runsByTicket.get(t.id);
    return r && (r.state === 'running' || r.state === 'starting');
  }).length;

  const columnTicketIds = new Set(tickets.map((t) => t.id));

  // Sort by createdAt descending (newest first) before applying hierarchy
  const sorted = [...tickets].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  // Build ordered list: parents first, then their children immediately after
  const ordered: Ticket[] = [];
  const placed = new Set<string>();

  for (const ticket of sorted) {
    if (placed.has(ticket.id)) continue;
    // Only place as root if it's not a child of another ticket in this column
    const isChildInColumn = ticket.parentId != null && columnTicketIds.has(ticket.parentId);
    if (isChildInColumn) continue;
    // Place the ticket, then its children (and their children: Story > ticket > sub-ticket) immediately after
    const place = (t: Ticket) => {
      ordered.push(t);
      placed.add(t.id);
      for (const child of sorted) {
        if (child.parentId === t.id && !placed.has(child.id)) place(child);
      }
    };
    place(ticket);
  }
  // Any remaining (shouldn't happen, but safety net)
  for (const ticket of sorted) {
    if (!placed.has(ticket.id)) ordered.push(ticket);
  }

  return (
    <div
      ref={setNodeRef}
      data-column-id={column.id}
      className={`${styles.column} ${isOver ? styles.columnDragOver : ''}`}
    >
      <div className={styles.columnHeaderContainer}>
        <div className={styles.columnHeaderTop}>
          <span className={styles.columnLabel}>{column.label}</span>
          {aiRunning > 0 && (
            <span
              className="ai-col-chip"
              style={{ marginLeft: 'auto', marginRight: 6 }}
              data-testid="column-ai-running"
            >
              <span className="ai-pulse" style={{ width: 6, height: 6, borderRadius: '50%', background: '#2E6F40' }} />
              {aiRunning} AI running
            </span>
          )}
          {skeletonCards !== undefined && loadingCount !== undefined ? (
            <span
              className={styles.columnBadge}
              style={{ backgroundColor: column.accentColor }}
              aria-label={`${loadingCount} active tickets`}
              data-testid="column-loading-count"
            >
              {loadingCount}
            </span>
          ) : skeletonCards !== undefined ? (
            <span className={`${loading.skel} ${loading.skelBadge}`} aria-hidden="true" />
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <span
                className={styles.columnBadge}
                style={{ backgroundColor: column.accentColor }}
                aria-label={`${tickets.length - tickets.filter((t) => t.pending).length} active tickets`}
              >
                {tickets.length - tickets.filter((t) => t.pending).length}
              </span>
              {countDelta ? (
                <span
                  className={styles.countDelta}
                  style={{ color: countDelta > 0 ? '#2E6F40' : '#B4791E' }}
                  data-testid="column-count-delta"
                >
                  {countDelta > 0
                    ? `+${countDelta}`
                    : `−${-countDelta} (was ${tickets.length - tickets.filter((t) => t.pending).length - countDelta})`}
                </span>
              ) : null}
              {tickets.filter((t) => t.pending).length > 0 && (
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    color: '#34455A',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 3,
                    whiteSpace: 'nowrap',
                  }}
                  title={`${tickets.filter((t) => t.pending).length} pending`}
                >
                  <svg
                    width="10"
                    height="10"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="#5B6F86"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    style={{ flexShrink: 0 }}
                  >
                    <path d="M8.5 5.5V18.5" />
                    <path d="M15.5 5.5V18.5" />
                  </svg>
                  +{tickets.filter((t) => t.pending).length}
                  <span className={styles.pendingWord}> pending</span>
                </span>
              )}
            </div>
          )}
        </div>
        <div className={styles.columnBar} style={{ backgroundColor: column.accentColor }} />
      </div>

      <div className={styles.columnBody} data-column-body aria-hidden={skeletonCards !== undefined ? true : undefined}>
        {skeletonCards !== undefined &&
          Array.from({ length: skeletonCards }).map((_, i) => (
            <div key={i} className={loading.skelCard} style={{ opacity: i > 0 ? 0.75 : 1 }}>
              <div className={loading.skel} style={{ width: 64, height: 10 }} />
              <div className={loading.skel} style={{ width: 90, height: 16, borderRadius: 999 }} />
              <div className={loading.skel} style={{ width: '100%', height: 12 }} />
              <div className={loading.skel} style={{ width: '70%', height: 12 }} />
            </div>
          ))}
        {skeletonCards === undefined && ordered.length === 0 && !isOver && (
          <div className={styles.emptyState}>
            <span className={styles.emptyIcon} aria-hidden="true">
              <LineIcon name="square" size={20} />
            </span>
            <span className={styles.emptyText}>No tickets</span>
          </div>
        )}
        {ordered.map((ticket) => {
          const indented = ticket.parentId != null && columnTicketIds.has(ticket.parentId);
          // Story > ticket > sub-ticket in one column: the third level steps in once more
          const parentOfTicket = ticket.parentId
            ? (allTickets ?? tickets).find((t) => t.id === ticket.parentId)
            : undefined;
          const deep = indented && parentOfTicket?.parentId != null && columnTicketIds.has(parentOfTicket.parentId);
          const childTicketsForThis = (allTickets ?? tickets).filter((t) => t.parentId === ticket.id);
          const subtaskStats =
            childTicketsForThis.length > 0
              ? {
                  total: childTicketsForThis.length,
                  completed: childTicketsForThis.filter((c) => c.status === 'done').length,
                }
              : undefined;

          return indented ? (
            <div key={ticket.id} className={deep ? styles.childIndentDeep : styles.childIndent}>
              <DraggableTicketCard
                ticket={ticket}
                allTickets={allTickets}
                onCardClick={onCardClick}
                onCardOpen={onCardOpen}
                groupSelected={selectedGroup?.has(ticket.id)}
                memberMap={memberMap}
                subtaskStats={subtaskStats}
                onReopen={onReopen}
                onPending={onPending}
                onResume={onResume}
                onDelete={onDelete}
                activityRecency={getActivityRecency?.(ticket)}
              />
            </div>
          ) : (
            <DraggableTicketCard
              key={ticket.id}
              ticket={ticket}
              allTickets={allTickets}
              onCardClick={onCardClick}
              onCardOpen={onCardOpen}
              groupSelected={selectedGroup?.has(ticket.id)}
              memberMap={memberMap}
              subtaskStats={subtaskStats}
              onReopen={onReopen}
              onPending={onPending}
              onResume={onResume}
              onDelete={onDelete}
              activityRecency={getActivityRecency?.(ticket)}
            />
          );
        })}
        {isOver && (
          <div
            className={`${styles.dropTargetGhost} ${dragKind === 'reopen' ? styles.dropTargetReopen : ''} ${dragKind === 'pending' ? styles.dropTargetPending : ''}`}
            style={dropSlotHeight ? { minHeight: dropSlotHeight } : undefined}
          >
            {/* A plain move is just the slot, no text (the reopen and pending hints keep theirs) */}
            {dragKind === 'reopen' ? 'Drop to reopen' : dragKind === 'pending' ? 'Drop - stays pending' : null}
          </div>
        )}
      </div>
    </div>
  );
}
