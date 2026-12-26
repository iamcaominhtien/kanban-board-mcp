import { useState } from 'react';
import type { IdeaRow, IdeaStage } from '../../types/idea';
import { STAGE_LABELS } from '../../types/idea';
import { AiChip, ReadinessBar, StateCard, backDate } from './ideaShared';
import { IdeaIcon } from './ideaIcons';
import { WarningChip } from './IdeaList';

/** The dot before each column's name. */
const STAGE_DOTS: Record<IdeaStage, string> = {
  inbox: 'var(--stage-dot-inbox, #B8860B)',
  exploring: 'var(--stage-dot-exploring, #2F6FB0)',
  ready: 'var(--stage-dot-ready, #2E6F40)',
  building: 'var(--stage-dot-building, #E8861A)',
  parked: 'var(--stage-dot-parked, #9AA8A0)',
  shipped: 'var(--stage-dot-shipped, #7C5CD6)',
  archived: 'var(--stage-dot-parked, #9AA8A0)',
};
/** Columns an idea cannot be dropped into by hand: Building comes from Promote, Shipped from the ticket. */
const NO_DROP_HINT: IdeaStage[] = ['building', 'shipped'];

/** Only the columns whose name does not say how an idea gets there explain themselves. */
const COLUMNS: { stage: IdeaStage; hint?: string }[] = [
  { stage: 'exploring' },
  { stage: 'ready', hint: 'Everything that matters has been tested.' },
  { stage: 'building', hint: 'Promoted. Follows the ticket.' },
  { stage: 'parked' },
  { stage: 'shipped' },
];

interface Props {
  ideas: IdeaRow[];
  showArchived: boolean;
  onOpen: (id: string) => void;
  /** An idea was dropped on a column: the move flow decides what happens (dialog, checks, Promote). */
  onMove: (idea: IdeaRow, to: IdeaStage) => void;
}

/** The same ideas as columns. Dragging is allowed; a move that skips the checks asks first. */
export function IdeaStages({ ideas, showArchived, onOpen, onMove }: Props) {
  const [over, setOver] = useState<IdeaStage | null>(null);
  const columns = showArchived
    ? [...COLUMNS, { stage: 'archived' as IdeaStage, hint: 'Kept with their reason.' }]
    : COLUMNS;

  // a viewer of every idea shown has nothing to drag or drop
  const canDrop = ideas.length === 0 || ideas.some((i) => i.canEdit);
  const viewOnly = ideas.filter((i) => !i.canEdit).length;

  const board = (
    <div className="is-stages" role="list" aria-label="Stages">
      {columns.map(({ stage, hint }) => {
        const items = ideas.filter((i) => i.stage === stage);
        return (
          <section
            key={stage}
            className={`is-col ${over === stage ? 'is-col-over' : ''}`}
            role="listitem"
            aria-label={STAGE_LABELS[stage]}
            data-testid={`stage-col-${stage}`}
            onDragOver={(e) => {
              if (!canDrop) return;
              e.preventDefault();
              setOver(stage);
            }}
            onDragLeave={() => setOver((o) => (o === stage ? null : o))}
            onDrop={(e) => {
              e.preventDefault();
              setOver(null);
              const id = e.dataTransfer.getData('text/idea-id');
              const idea = ideas.find((i) => i.id === id);
              if (idea?.canEdit) onMove(idea, stage);
            }}
          >
            <header className="is-col-head">
              <span className="is-col-dot" style={{ background: STAGE_DOTS[stage] }} aria-hidden="true" />
              <b>{STAGE_LABELS[stage]}</b>
              <span className="is-muted">{items.length}</span>
            </header>
            {hint && <div className="is-col-hint">{hint}</div>}
            {items.map((idea) => (
              <article
                key={idea.id}
                className="is-card"
                draggable={idea.canEdit}
                tabIndex={0}
                title={idea.canEdit ? idea.id : `${idea.id} · view only`}
                data-testid={`idea-card-${idea.id}`}
                onDragStart={(e) => {
                  e.dataTransfer.setData('text/idea-id', idea.id);
                  e.dataTransfer.effectAllowed = 'move';
                }}
                onClick={() => onOpen(idea.id)}
                onKeyDown={(e) => e.target === e.currentTarget && e.key === 'Enter' && onOpen(idea.id)}
              >
                <div className="is-card-title">
                  {idea.title} {idea.source === 'ai' && <AiChip />}
                </div>
                {idea.warnings.slice(0, 1).map((w) => (
                  <span key={w} className="is-card-chip">
                    <WarningChip warning={w} plain />
                  </span>
                ))}
                {idea.tags.length > 0 && (
                  <div className="is-card-tags">
                    {idea.tags.slice(0, 4).map((t) => (
                      <span key={t} className="is-tag">
                        {t}
                      </span>
                    ))}
                    {idea.tags.length > 4 && (
                      <span className="is-tag" title={idea.tags.slice(4).join(', ')}>
                        +{idea.tags.length - 4}
                      </span>
                    )}
                  </div>
                )}
                <ReadinessBar idea={idea} />
                <div className="is-card-foot">
                  <span
                    className="is-card-votes"
                    title={idea.voters.length ? `Wanted by ${idea.voters.join(', ')}` : 'Nobody has asked for this yet'}
                  >
                    <IdeaIcon name="thumb" size={13} color="#5B6B60" />
                    {idea.voters.length}
                  </span>
                  <span className="is-mono is-muted is-card-key">{idea.id}</span>
                  <span className="is-grow" />
                  {idea.stage === 'parked' && idea.parkUntil && (
                    <span className="is-card-back">Back {backDate(idea.parkUntil)}</span>
                  )}
                  {idea.ticket && (
                    <span
                      className="is-ticket-chip"
                      title={[idea.ticket.title, idea.ticket.status].filter(Boolean).join(' · ') || undefined}
                    >
                      <span
                        className="is-dot"
                        style={{ background: idea.stage === 'shipped' ? '#2E6F40' : '#E8861A' }}
                      />
                      {idea.ticket.id}
                    </span>
                  )}
                  {idea.stage === 'ready' && idea.canEdit && (
                    <button
                      type="button"
                      className="is-btn is-btn-sm is-btn-primary"
                      data-testid={`stage-promote-${idea.id}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onMove(idea, 'building');
                      }}
                    >
                      <IdeaIcon name="rocket" size={12} />
                      Promote
                    </button>
                  )}
                </div>
              </article>
            ))}
            {/* with no idea at all there is nothing to drop */}
            {items.length === 0 && ideas.length > 0 && canDrop && !NO_DROP_HINT.includes(stage) && (
              <div className="is-col-empty">Drop an idea here</div>
            )}
          </section>
        );
      })}
    </div>
  );

  if (!viewOnly) return board;
  return (
    <>
      <StateCard icon="lock" title="View only" testId="view-only">
        {viewOnly === ideas.length
          ? 'Only owners and members can move ideas. You can still add one, and vote.'
          : 'Some of these ideas you can only view: the owners and members of their project can move them.'}
      </StateCard>
      {board}
    </>
  );
}
