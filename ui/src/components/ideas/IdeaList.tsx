import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { focusOnMount } from './focusOnMount';
import { ideaRuleError, useSetIdeaProject } from '../../api/ideas';
import type { IdeaBucketCounts, IdeaRow, IdeaScope, IdeaStage } from '../../types/idea';
import { ARCHIVE_REASON_LABELS, STAGE_LABELS } from '../../types/idea';
import { absoluteTime } from '../../utils/relativeTime';
import type { Project } from '../../types';
import { useToast } from '../Toast';
import { displayName } from '../docs/docsShared';
import { ProjectSelect } from './TriageDialogs';
import {
  AiChip,
  Demand,
  ReadinessBar,
  StagePill,
  ageLabel,
  backDate,
  sourceLine,
  warningLabel,
  archivedBy,
} from './ideaShared';
import { IdeaIcon, type IdeaIconName } from './ideaIcons';

export type StageFilter = 'active' | IdeaStage;
export const LIST_FILTERS: StageFilter[] = [
  'active',
  'exploring',
  'ready',
  'building',
  'parked',
  'shipped',
  'archived',
];

/** Filter chips of the list: Active plus one per stage, with the counts of the scope being looked at. */
export function StageChips({
  value,
  onChange,
  counts,
}: {
  value: StageFilter;
  onChange: (f: StageFilter) => void;
  counts?: IdeaBucketCounts;
}) {
  return (
    <>
      {LIST_FILTERS.map((f) => {
        const n = counts ? (f === 'active' ? counts.active : counts.stages[f]) : undefined;
        return (
          <button key={f} type="button" className="is-chip" aria-pressed={value === f} onClick={() => onChange(f)}>
            {f === 'active' ? 'Active' : STAGE_LABELS[f]} {n !== undefined && <b>{n}</b>}
          </button>
        );
      })}
    </>
  );
}

/** The icon of where an idea came from, as the design draws it on the second line of a row. */
const SOURCE_ICONS: Partial<Record<IdeaRow['source'], IdeaIconName>> = {
  ai: 'sparkle',
  doc: 'book',
  comment: 'comment',
  ticket: 'square',
  selection: 'book',
  picture: 'image',
  import: 'download',
};

/**
 * A warning chip: At risk, Stale n days, Waiting n days.
 * @param props.plain - Words only, as the cards of the Stages view draw it.
 */
export function WarningChip({ warning, plain }: { warning: string; plain?: boolean }) {
  const l = warningLabel(warning);
  return (
    <span className={`is-warn ${l.tone === 'risk' ? 'is-warn-risk' : ''}`}>
      {!plain && <IdeaIcon name={l.tone === 'risk' ? 'warning' : 'clock'} size={11} strokeWidth={2} />}
      {l.text}
    </span>
  );
}

/** The ticket an idea became: its key with a dot, green once it shipped. A click opens the ticket. */
function TicketChip({ idea, onOpenTicket }: { idea: IdeaRow; onOpenTicket: (ticketId: string) => void }) {
  if (!idea.ticket) return null;
  const { id, title, status } = idea.ticket;
  return (
    <button
      type="button"
      className="is-ticket-chip is-chip-btn"
      onClick={(e) => {
        e.stopPropagation();
        onOpenTicket(id);
      }}
      title={[title, status].filter(Boolean).join(' · ') || undefined}
    >
      <span className="is-dot" style={{ background: idea.stage === 'shipped' ? '#2E6F40' : '#E8861A' }} />
      {id}
    </button>
  );
}

/** Title, warnings and what the row says about a parked or archived idea. */
function IdeaTitle({ idea, children }: { idea: IdeaRow; children?: ReactNode }) {
  const by = idea.stage === 'archived' ? archivedBy(idea) : null;
  const why = [idea.archiveReason && ARCHIVE_REASON_LABELS[idea.archiveReason], by && `by ${by}`, idea.archiveNote]
    .filter(Boolean)
    .join(' · ');
  return (
    <div className="is-row-title">
      <span>{idea.title}</span> {idea.source === 'ai' && <AiChip />}
      {idea.stage === 'parked' && idea.parkUntil && (
        <span className="is-warn is-warn-grey">
          <IdeaIcon name="calendar" size={11} strokeWidth={2} />
          Back {backDate(idea.parkUntil)}
        </span>
      )}
      {idea.stage === 'archived' && idea.archiveReason && (
        <span className="is-warn is-warn-grey is-archive-note" title={why}>
          {why}
        </span>
      )}
      {idea.warnings.map((w) => (
        <WarningChip key={w} warning={w} />
      ))}
      {children}
    </div>
  );
}

/** The second line of a row: the tags, then the owner or where the idea came from, then its key. */
function IdeaSub({ idea }: { idea: IdeaRow }) {
  const from = sourceLine(idea);
  const who = idea.owner ?? idea.createdBy;
  return (
    <div className="is-row-sub">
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
      {from ? (
        <span className="is-row-who" title={from}>
          <IdeaIcon name={SOURCE_ICONS[idea.source] ?? 'page'} size={13} />
          {/* the sparkle already says that an AI suggested it */}
          {idea.source === 'ai' ? (idea.sourceRef?.by ?? idea.createdBy ?? from) : from}
        </span>
      ) : (
        who && (
          <span className="is-row-who">
            <IdeaIcon name="edit" size={13} />
            {displayName(who)}
          </span>
        )
      )}
      <span className="is-mono is-muted is-nowrap">{idea.id}</span>
    </div>
  );
}

/**
 * The project menu of an idea that has none. A project picked in the open menu is taken at once. On a closed menu the
 * arrow keys and letters change the value while they look for a project, so there it waits for Enter or "Move".
 */
function AssignProject({ onAssign, onCancel }: { onAssign: (id: string | null) => void; onCancel: () => void }) {
  const [picked, setPicked] = useState<string | null>(null);
  const looking = useRef(false);
  return (
    <span
      className="is-assign"
      role="none"
      onPointerDown={() => (looking.current = false)}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onCancel();
        else if (e.key === 'Enter' && picked && (e.target as HTMLElement).tagName === 'SELECT') {
          e.preventDefault();
          e.stopPropagation();
          onAssign(picked);
        } else looking.current = e.key.length === 1 ? e.key !== ' ' : /^(Arrow|Home|End|Page)/.test(e.key) && !e.altKey;
      }}
    >
      <ProjectSelect autoFocus value={picked} onChange={(id) => (looking.current ? setPicked(id) : onAssign(id))} />
      {picked && (
        <button type="button" className="is-btn is-btn-sm is-btn-primary" onClick={() => onAssign(picked)}>
          Move
        </button>
      )}
    </span>
  );
}

/** The ideas a list does not show, and the ways to them. */
interface Elsewhere {
  waiting: number;
  onTriage?: () => void;
  archived: number;
  onShowArchived?: () => void;
}

interface ListProps {
  ideas: IdeaRow[];
  scope: IdeaScope;
  projects: Project[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onOpen: (id: string) => void;
  onOpenTicket: (ticketId: string) => void;
  emptyAction?: ReactNode;
  /** How many ideas of this scope are still in the Inbox, and the way to them: an empty list says so. */
  waiting?: number;
  onTriage?: () => void;
  /** How many ideas of this scope are archived, and the way to them: an empty list says so. */
  archived?: number;
  onShowArchived?: () => void;
  /** Clears the search and every filter: the way back from "No idea matches". */
  onClear: () => void;
  /** Filters are on: say "no match" instead of "no ideas yet". */
  filtered: boolean;
}

/** Where the ideas are when the list has none: in Triage, archived, or still to be written. */
function WhereTheyAre({ waiting, onTriage, archived, onShowArchived }: Elsewhere) {
  if (waiting > 0)
    return (
      <div>
        {waiting === 1 ? '1 idea is' : `${waiting} ideas are`} waiting in Triage.{' '}
        <button type="button" className="is-link" onClick={onTriage}>
          Open Triage
        </button>
      </div>
    );
  if (archived > 0)
    return (
      <div>
        {archived === 1 ? '1 idea is' : `${archived} ideas are`} archived.{' '}
        <button type="button" className="is-link" onClick={onShowArchived}>
          Show archived
        </button>
      </div>
    );
  return <div>Press C to write one down. It goes to the Inbox first.</div>;
}

/** The list with no idea in it, with no search or filter on. */
function NoIdeasYet({ action, ...elsewhere }: Elsewhere & { action: ReactNode }) {
  return (
    <div className="is-empty">
      {/* an h3 for its style (.is-empty h3), announced as the level under the page's h1 */}
      <h3 aria-level={2}>No ideas here yet</h3>
      <WhereTheyAre {...elsewhere} />
      <div style={{ marginTop: 14 }}>{action}</div>
    </div>
  );
}

/** The ranked list: where an idea is, how much of it was tested, who wants it and whether it became a ticket. */
export function IdeaList({
  ideas,
  scope,
  projects,
  selectedId,
  onSelect,
  onOpen,
  onOpenTicket,
  emptyAction,
  waiting = 0,
  onTriage,
  archived = 0,
  onShowArchived,
  onClear,
  filtered,
}: ListProps) {
  const toast = useToast();
  const setProject = useSetIdeaProject();
  const [assigning, setAssigning] = useState<string | null>(null);
  // Esc in the project menu puts the keyboard back on the Assign button that opened it
  const cancelled = useRef<string | null>(null);
  const bodyRef = useRef<HTMLTableSectionElement>(null);
  // ideas of more than one project, or of none: the project takes the place of demand and ticket, as designed
  const showProject = scope !== 'project';
  const projectName = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);

  useEffect(() => {
    // Only the keys scroll to the row they reach, which may be below the fold. A click selects its row too, and a list
    // that moves under a pressed mouse button takes the click to something else.
    const go = (n: number) => {
      onSelect(ideas[n].id);
      bodyRef.current?.rows[n]?.scrollIntoView?.({ block: 'nearest' });
    };
    // arrow keys move the selection, Enter opens it
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      if (t?.isContentEditable || ideas.length === 0) return;
      const i = ideas.findIndex((x) => x.id === selectedId);
      if (e.key === 'ArrowDown' || e.key === 'j') {
        e.preventDefault();
        go(Math.min(ideas.length - 1, i + 1));
      } else if (e.key === 'ArrowUp' || e.key === 'k') {
        e.preventDefault();
        go(Math.max(0, i - 1));
      } else if (e.key === 'Enter' && i >= 0 && !(t && /^(BUTTON|A)$/.test(t.tagName))) {
        e.preventDefault();
        onOpen(ideas[i].id);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [ideas, selectedId, onSelect, onOpen]);

  async function assign(idea: IdeaRow, projectId: string | null) {
    setAssigning(null);
    if (!projectId) return;
    const undo = async () => {
      try {
        await setProject.mutateAsync({ id: idea.id, projectId: null });
      } catch (e) {
        toast.error('Could not undo the move', ideaRuleError(e).message);
      }
    };
    try {
      await setProject.mutateAsync({ id: idea.id, projectId });
      toast.success(`Moved to ${projectName.get(projectId)?.name ?? 'the project'}`, idea.title, undefined, {
        label: 'Undo',
        onClick: () => void undo(),
      });
    } catch (e) {
      const refused = ideaRuleError(e);
      // nothing here asks for the yes this move needs: the idea's own page does
      const why =
        refused.code === 'view_only_project'
          ? 'You can only view that project. To move it there all the same, open the idea and pick the project there.'
          : refused.message;
      toast.error('Could not move the idea', why);
    }
  }

  if (ideas.length === 0) {
    if (filtered) return <NoMatch onClear={onClear} />;
    return (
      <NoIdeasYet
        waiting={waiting}
        onTriage={onTriage}
        archived={archived}
        onShowArchived={onShowArchived}
        action={emptyAction}
      />
    );
  }

  return (
    <table className={`is-table ${showProject ? 'is-table-all' : ''}`} aria-label="Ideas">
      <thead>
        <tr>
          <th>Idea</th>
          {showProject && <th className="is-th-project">Project</th>}
          <th className="is-th-stage">Stage</th>
          <th className="is-th-ready">{showProject ? 'Readiness' : 'Readiness (assumptions)'}</th>
          {!showProject && <th className="is-th-demand">Demand</th>}
          {!showProject && <th className="is-th-ticket">Ticket</th>}
          <th className="is-th-updated">Updated</th>
        </tr>
      </thead>
      <tbody ref={bodyRef}>
        {ideas.map((idea) => {
          const project = idea.projectId ? projectName.get(idea.projectId) : null;
          return (
            <tr
              key={idea.id}
              className={`is-row${idea.stage === 'archived' ? ' is-row-archived' : ''}`}
              tabIndex={0}
              aria-selected={selectedId === idea.id}
              onClick={() => onOpen(idea.id)}
              onFocus={() => onSelect(idea.id)}
              data-testid={`idea-row-${idea.id}`}
            >
              <td>
                <IdeaTitle idea={idea}>
                  {showProject && <TicketChip idea={idea} onOpenTicket={onOpenTicket} />}
                </IdeaTitle>
                {!showProject && <IdeaSub idea={idea} />}
              </td>
              {showProject && (
                <td onClick={(e) => assigning === idea.id && e.stopPropagation()}>
                  {project ? (
                    <span className="is-row-project" title={project.prefix}>
                      <span className="is-dot" style={{ background: project.color }} /> <span>{project.name}</span>
                    </span>
                  ) : assigning === idea.id ? (
                    <AssignProject
                      onAssign={(id) => void assign(idea, id)}
                      onCancel={() => {
                        cancelled.current = idea.id;
                        setAssigning(null);
                      }}
                    />
                  ) : (
                    <span className="is-row-project">
                      <span className="is-warn">No project</span>
                      {idea.canEdit && (
                        <button
                          type="button"
                          className="is-btn is-btn-sm"
                          ref={cancelled.current === idea.id ? focusOnMount : undefined}
                          // once: a row that comes back after a search must not take the keyboard
                          onFocus={() => (cancelled.current = null)}
                          onClick={(e) => {
                            e.stopPropagation();
                            setAssigning(idea.id);
                          }}
                        >
                          <IdeaIcon name="folder" size={13} />
                          Assign
                        </button>
                      )}
                    </span>
                  )}
                </td>
              )}
              <td>
                <StagePill stage={idea.stage} />
              </td>
              <td>
                <ReadinessBar idea={idea} />
              </td>
              {!showProject && (
                <td>
                  <Demand voters={idea.voters} size={22} />
                </td>
              )}
              {!showProject && (
                <td>
                  {idea.ticket ? (
                    <TicketChip idea={idea} onOpenTicket={onOpenTicket} />
                  ) : (
                    <span className="is-muted">—</span>
                  )}
                </td>
              )}
              <td className="is-muted is-td-updated" title={absoluteTime(idea.updatedAt)}>
                {ageLabel(idea.updatedAt)}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** What the colours of the readiness bar mean. */
export function ReadinessLegend() {
  return (
    <div className="is-legend" data-testid="idea-legend">
      <span>
        <i className="is-seg-validated" /> Validated
      </span>
      <span>
        <i className="is-seg-disproved" /> Disproved
      </span>
      <span>
        <i className="is-legend-open" /> Still untested
      </span>
    </div>
  );
}

/** Where a search does find ideas that the list leaves out, or what to try when it finds none. */
function FoundElsewhere({ waiting, onTriage, archived, onShowArchived }: Elsewhere) {
  if (archived > 0)
    return (
      <div>
        {archived === 1 ? '1 archived idea matches' : `${archived} archived ideas match`}.{' '}
        <button type="button" className="is-link" onClick={onShowArchived}>
          Show archived
        </button>
      </div>
    );
  if (waiting > 0)
    return (
      <div>
        {waiting === 1 ? '1 idea in Triage matches' : `${waiting} ideas in Triage match`}.{' '}
        <button type="button" className="is-link" onClick={onTriage}>
          Open Triage
        </button>
      </div>
    );
  return <div>Try another filter or search.</div>;
}

/** A search or a filter that nothing matches, with the way back to every idea. */
export function NoMatch({
  onClear,
  archived = 0,
  onShowArchived,
  waiting = 0,
  onTriage,
}: {
  onClear: () => void;
  /** How many ideas still in the Inbox the search does find. */
  waiting?: number;
  onTriage?: () => void;
  /** How many archived ideas the search does find, where they are not shown. */
  archived?: number;
  onShowArchived?: () => void;
}) {
  return (
    <div className="is-empty">
      <h3 aria-level={2}>No idea matches</h3>
      <FoundElsewhere waiting={waiting} onTriage={onTriage} archived={archived} onShowArchived={onShowArchived} />
      <div style={{ marginTop: 14 }}>
        <button type="button" className="is-btn" onClick={onClear}>
          Clear search and filters
        </button>
      </div>
    </div>
  );
}
