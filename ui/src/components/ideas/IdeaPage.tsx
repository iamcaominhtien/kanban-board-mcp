import { PageClashDialog, PageDraftOffer } from './PageClash';
import { usePageSave, type PageStatus } from './usePageSave';
import { useCallback, useEffect, useId, useRef, useState, type ReactNode, useLayoutEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useScopeState } from '../../api/assist';
import { useDocsTree } from '../../api/docs';
import {
  ideaRuleError,
  useDeleteIdea,
  useEditIdeaPage,
  useIdea,
  useIdeaActivity,
  usePageEditors,
  useRecordOutcome,
  useResolveAssumption,
  useVote,
} from '../../api/ideas';
import { useTicket } from '../../api/tickets';
import { readShapeTurns, useIdeaAiStatus } from '../../api/ideaAi';
import type { Project } from '../../types';
import type { Idea, IdeaActivityEntry, IdeaStage } from '../../types/idea';
import { STAGE_LABELS } from '../../types/idea';
import { relativeTime } from '../../utils/relativeTime';
import { DocsEditor, type DocsEditorHandle } from '../docs/editor/DocsEditor';
import { Avatar, plural } from '../docs/docsShared';
import { useToast } from '../Toast';
import { currentActor } from '../notifications/notificationUi';
import { WorkspaceSection } from '../WorkspaceSection';
import { IdeaAssumptions, NoAssumptions, type AssumptionFocus } from './IdeaAssumptions';
import { IdeaActivityTab, IdeaComments } from './IdeaDiscussion';
import { IdeaLog } from './IdeaLog';
import { ToolButton } from './ToolButton';
import { IdeaEvidenceTab } from './IdeaEvidenceTab';
import {
  AiChip,
  Demand,
  ReadinessBadge,
  ReadinessBar,
  StagePill,
  StateCard,
  VIEWER_WRITE_NOTE,
  ageLabel,
  longAge,
  shortDate,
  openSentence,
  readySentence,
  statusLabel,
  sourceLine,
  archivedBy,
} from './ideaShared';
import { openIdeaSource, sourceLinkLabel, sourceName } from './ideaSource';
import { evidenceCards } from './pageEvidence';
import { IdeaIcon } from './ideaIcons';
import { RelatedTickets } from './ideaLinks';
import { IdeaProjectDialog, ProjectPill } from './TriageDialogs';
import { useIdeaMoves } from './useIdeaMoves';
import { AiRailCard, ShapeButton, ShapePanel } from './IdeaAiPanel';
import { AskAiButton, AskAiShortcut, IdeaChat } from './IdeaChat';
import { LineIcon } from '../ui/LineIcon';

type Tab = 'page' | 'assumptions' | 'evidence' | 'comments' | 'log' | 'workspace' | 'activity';
type SaveState = PageStatus | 'refused' | 'readonly';
/** What the header says of the page's text; anything not named here is "Saved". */
const SAVE_WORDS: Partial<Record<SaveState, string>> = {
  offer: 'Unsaved text found',
  clash: 'Not saved: choose a version',
  refused: 'Not saved: this idea can no longer be changed. Copy your text before you leave.',
  readonly: 'Read only',
  saving: 'Saving…',
  error: 'Could not save',
};

/** The words of one move in the idea's menu. */
function moveWords(stage: IdeaStage) {
  if (stage === 'archived') return 'Archive…';
  return stage === 'inbox' ? 'Back to the Inbox' : `Move to ${STAGE_LABELS[stage]}`;
}

/** The three tools of the header. Each takes the page: the title block and the side rail step aside. */
const TOOLS = ['log', 'workspace', 'activity'] as const;
const isTool = (tab: Tab): boolean => (TOOLS as readonly Tab[]).includes(tab);

interface Props {
  ideaId: string;
  /** The tab to open on (a link from a ticket to the idea log); the page tab by default. */
  initialTab?: string;
  /** Go to the Assumptions tab now ("Test them first"); answered with `onAssumptionsShown`. */
  showAssumptions?: boolean;
  onAssumptionsShown?: () => void;
  projects: Project[];
  onBack: () => void;
  onOpenIdea: (id: string) => void;
  onOpenTicket: (id: string) => void;
  onPromote: (idea: Pick<Idea, 'id' | 'title' | 'projectId' | 'stage' | 'tags' | 'body' | 'description'>) => void;
  /** Open Settings › Idea Space (from the AI states). */
  onOpenSettings?: () => void;
  /** Open Settings › Storage, where the workspace feature is switched on. */
  onOpenWorkspaceSettings?: () => void;
}

const MOVES: Record<IdeaStage, IdeaStage[]> = {
  inbox: ['exploring', 'parked', 'archived'],
  exploring: ['ready', 'parked', 'archived'],
  ready: ['exploring', 'parked', 'archived'],
  parked: ['inbox', 'exploring', 'archived'],
  building: [],
  shipped: ['exploring', 'archived'],
  archived: ['inbox', 'exploring'],
};

/** The idea as a page: writing, assumptions, evidence, comments, research log, workspace and activity. */
export function IdeaPage({
  ideaId,
  initialTab,
  showAssumptions,
  onAssumptionsShown,
  projects,
  onBack,
  onOpenIdea,
  onOpenTicket,
  onPromote,
  onOpenSettings,
  onOpenWorkspaceSettings,
}: Props) {
  const toast = useToast();
  const { data: idea, isLoading, isError, error, failureReason, refetch } = useIdea(ideaId);
  const edit = useEditIdeaPage();
  const vote = useVote();
  const outcome = useRecordOutcome();
  const del = useDeleteIdea();
  const [tab, setTab] = useState<Tab>('page');
  // where the Assumptions tab opens when something on the page points at one
  const [focus, setFocus] = useState<AssumptionFocus | null>(null);
  // the project dialog, with the project picked in the Details card (null: "No project")
  const [moveTo, setMoveTo] = useState<{ projectId: string | null } | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [saveState, setSaveState] = useState<SaveState | null>(null);
  const [shapeOpen, setShapeOpen] = useState(false);
  // Shape with AI and Ask AI are both docked on the right: only one is open at a time
  const [askOpen, setAskOpen] = useState(false);
  const moves = useIdeaMoves({ onPromote });
  const qc = useQueryClient();

  // by its prefix: a page may name tickets of other projects, above all after the idea moved
  const ticketProject = useCallback(
    (key: string) => projects.find((p) => p.prefix === key.slice(0, key.lastIndexOf('-')))?.id,
    [projects],
  );

  // the idea whose page has taken the keyboard once
  const landed = useRef('');

  useEffect(() => {
    setTab(
      (['page', 'assumptions', 'evidence', 'comments', 'log', 'workspace', 'activity'] as Tab[]).find(
        (t) => t === initialTab,
      ) ?? 'page',
    );
    // suggestions asked for when the idea was kept (ICT-5) wait in Shape with AI: it opens with them
    setShapeOpen(readShapeTurns(qc, ideaId).some((t) => t.unseen));
    setAskOpen(false);
    setFocus(null);
    setMoveTo(null);
    setMenuOpen(false);
  }, [ideaId, initialTab, qc]);

  // after the effect above, which puts a newly opened idea on its page tab
  useEffect(() => {
    if (!showAssumptions) return;
    setTab('assumptions');
    onAssumptionsShown?.();
  }, [showAssumptions, onAssumptionsShown, ideaId]);

  // a deleted idea is said at once: asking again cannot bring it back
  const why = (error ?? failureReason) as { response?: { status?: number } } | null;
  if (why?.response?.status === 404)
    return (
      <div className="is-empty">
        <h3>This idea is not here any more</h3>
        <p>It may have been deleted.</p>
        <button type="button" className="is-btn" onClick={onBack}>
          Back
        </button>
      </div>
    );
  if (isLoading) return <div className="is-empty">Loading the idea…</div>;
  if (isError || !idea) {
    return (
      <div className="is-empty">
        <h3>Could not open the idea</h3>
        <button type="button" className="is-btn" onClick={() => refetch()}>
          Try again
        </button>{' '}
        <button type="button" className="is-btn" onClick={onBack}>
          Back
        </button>
      </div>
    );
  }

  const closed = idea.stage === 'archived' || idea.stage === 'shipped';
  // a viewer reads, votes and comments: everything that changes the idea is off, and one card says so
  const viewer = !idea.canEdit;
  const readOnly = closed || viewer;
  const me = currentActor();
  const voted = idea.voters.includes(me);
  const promotable = ['inbox', 'exploring', 'ready'].includes(idea.stage);
  const project = projects.find((p) => p.id === idea.projectId);
  const from = sourceLine(idea);
  const staleDays = Math.floor((Date.now() - new Date(idea.updatedAt).getTime()) / 86400000);
  const disproved = idea.assumptions.filter((a) => a.state === 'disproved' && a.impact === 'high');
  const next = idea.assumptions.find((a) => a.id === idea.readiness.nextId);
  // what "Go to it" opens: the disproved one while that is what the readiness text is about, else the one to test first
  const pointAt =
    idea.readiness.state === 'at_risk' || (idea.readiness.highOpen === 0 && idea.readiness.disproved > 0)
      ? (disproved[0] ?? idea.assumptions.find((a) => a.state === 'disproved'))
      : next;
  const openTab = (to: Tab, at: AssumptionFocus | null = null) => {
    setFocus(at);
    setTab(to);
    // the menu is not drawn beside an open tool: it must not come back open with the page
    setMenuOpen(false);
  };
  const suggest = () => {
    setAskOpen(false);
    setShapeOpen(true);
  };
  const tabs: { id: Tab; label: string; n?: number }[] = [
    { id: 'page', label: 'Page' },
    { id: 'assumptions', label: 'Assumptions', n: idea.assumptions.length },
    { id: 'evidence', label: 'Evidence', n: evidenceCards(idea) },
    { id: 'comments', label: 'Comments', n: idea.commentCount },
  ];
  /** An arrow on a tab opens the one beside it and takes the focus there. */
  const moveAlongTabs = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!by) return;
    e.preventDefault();
    const next = tabs[(tabs.findIndex((t) => t.id === tab) + by + tabs.length) % tabs.length].id;
    openTab(next);
    e.currentTarget.parentElement?.querySelector<HTMLElement>(`[data-testid="tab-${next}"]`)?.focus();
  };

  return (
    <div className="is-page" data-testid="idea-page">
      <header className="is-page-head">
        <button
          type="button"
          className="is-btn is-btn-sm is-page-head-back"
          onClick={onBack}
          title="Back to Idea Space"
          aria-label="Back to Idea Space"
          // opened from a ticket or the list, whose button is gone: the keyboard starts here, not on the page
          ref={(el) => {
            if (!el || landed.current === ideaId) return;
            landed.current = ideaId;
            if (document.activeElement === document.body) el.focus({ preventScroll: true });
          }}
        >
          <IdeaIcon name="arrowLeft" size={14} />
          Idea Space
        </button>
        <span className="is-key-chip">{idea.id}</span>
        <span className="is-page-head-title" title={idea.title}>
          {idea.title}
        </span>
        <span className="is-grow" />
        {tab === 'page' && saveState && (
          <span
            className={`is-muted is-head-saved ${saveState === 'refused' ? 'is-head-saved-full' : ''}`}
            data-testid="page-save-state"
            aria-live="polite"
          >
            {SAVE_WORDS[saveState] ?? 'Saved'}
          </span>
        )}
        {TOOLS.map((t) => (
          <ToolButton
            key={t}
            idea={idea}
            tool={t}
            pressed={tab === t}
            onClick={() => openTab(tab === t ? 'page' : t)}
          />
        ))}
        <span className="is-head-sep" aria-hidden="true" />
        <AskAiButton
          projectId={idea.projectId}
          active={askOpen}
          onClick={() => {
            setShapeOpen(false);
            setAskOpen(!askOpen);
          }}
        />
        {!isTool(tab) && !readOnly && idea.stage !== 'building' && idea.stage !== 'parked' && (
          <button type="button" className="is-btn" onClick={() => moves.request(idea, 'parked')}>
            <IdeaIcon name="bars" size={14} />
            Park
          </button>
        )}
        {!readOnly && (
          <ShapeButton
            projectId={idea.projectId}
            active={shapeOpen}
            onClick={() => {
              setAskOpen(false);
              setShapeOpen(!shapeOpen);
            }}
          />
        )}
        {promotable && !viewer ? (
          <button type="button" className="is-btn is-btn-primary" onClick={() => onPromote(idea)} data-testid="promote">
            <IdeaIcon name="rocket" size={14} />
            Promote
          </button>
        ) : idea.ticket ? (
          <button type="button" className="is-btn is-btn-primary" onClick={() => onOpenTicket(idea.ticket!.id)}>
            <IdeaIcon name="external" size={14} />
            Open {idea.ticket.id}
          </button>
        ) : null}
        {!isTool(tab) && !viewer && (
          <div className="is-switch">
            <button
              type="button"
              className="is-btn"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen(!menuOpen)}
              aria-label="More actions"
            >
              <LineIcon name="more" size={16} />
            </button>
            {menuOpen && (
              <div
                className="is-switch-menu"
                role="menu"
                style={{ right: 0, left: 'auto', minWidth: 210 }}
                onMouseLeave={() => setMenuOpen(false)}
              >
                {MOVES[idea.stage]
                  .filter((s) => s !== 'parked')
                  .map((s) => (
                    <button
                      key={s}
                      type="button"
                      role="menuitem"
                      className="is-switch-item"
                      onClick={() => {
                        setMenuOpen(false);
                        moves.request(idea, s);
                      }}
                    >
                      {moveWords(s)}
                    </button>
                  ))}
                {!closed && idea.stage !== 'building' && (
                  <button
                    type="button"
                    role="menuitem"
                    className="is-switch-item"
                    onClick={() => {
                      setMenuOpen(false);
                      moves.decide(idea, 'merge');
                    }}
                  >
                    Merge into another idea…
                  </button>
                )}
                <div className="is-sep" />
                <button
                  type="button"
                  role="menuitem"
                  className="is-switch-item"
                  onClick={async () => {
                    setMenuOpen(false);
                    if (idea.stage === 'building')
                      return toast.error('Not allowed while the ticket is open', 'Close or remove the ticket first.');
                    if (!window.confirm(`Delete ${idea.id} for good? Archive keeps it searchable instead.`)) return;
                    try {
                      await del.mutateAsync(idea.id);
                      onBack();
                    } catch (e) {
                      toast.error('Could not delete', ideaRuleError(e).message);
                    }
                  }}
                >
                  Delete…
                </button>
              </div>
            )}
          </div>
        )}
      </header>

      <div className="is-page-row">
        <div
          className={`is-page-main${isTool(tab) ? ' is-page-main-tool' : ''}${shapeOpen && !readOnly ? ' is-with-ai' : ''}`}
        >
          <div className="is-page-col">
            {!isTool(tab) && (
              <>
                <TitleField
                  idea={idea}
                  readOnly={readOnly}
                  onSave={(title) =>
                    edit.mutate(
                      { id: idea.id, title },
                      { onError: (e) => toast.error('Could not rename', ideaRuleError(e).message) },
                    )
                  }
                />
                <div className="is-row-sub is-page-meta">
                  <StagePill stage={idea.stage} />
                  <ReadinessBadge readiness={idea.readiness} />
                  {(idea.owner ?? idea.createdBy) && (
                    <span className="is-row-who">
                      <Avatar name={idea.owner ?? idea.createdBy ?? ''} size={20} />
                      {(idea.owner ?? idea.createdBy) === 'user' ? 'You' : (idea.owner ?? idea.createdBy)}
                    </span>
                  )}
                  {from && (
                    <span className="is-row-who">
                      <IdeaIcon
                        name={idea.source === 'ai' ? 'sparkle' : idea.source === 'comment' ? 'comment' : 'book'}
                        size={12}
                      />
                      {sourceLinkLabel(idea) ? (
                        <button
                          type="button"
                          className="is-link is-source-line"
                          title={sourceLinkLabel(idea)!}
                          onClick={() => openIdeaSource(idea)}
                        >
                          {from}
                        </button>
                      ) : (
                        from
                      )}
                    </span>
                  )}
                  {idea.source === 'ai' && <AiChip />}
                  {idea.tags.map((t) => (
                    <span key={t} className="is-tag">
                      {t}
                    </span>
                  ))}
                </div>
                <div className="is-row-sub is-page-demand">
                  <button
                    type="button"
                    className="is-btn is-btn-sm"
                    aria-pressed={voted}
                    onClick={() => vote.mutate({ id: idea.id, on: !voted })}
                    data-testid="vote"
                  >
                    <IdeaIcon name={voted ? 'check' : 'thumb'} size={13} />
                    {voted ? 'You want this' : 'I want this'}
                  </button>
                  <Demand voters={idea.voters} max={4} />
                  {idea.voters.length > 0 && (
                    <span>{plural(idea.voters.length, 'person wants', 'people want')} this</span>
                  )}
                </div>

                <Banners
                  idea={idea}
                  viewer={viewer}
                  staleDays={staleDays}
                  disproved={disproved.map((a) => a.text)}
                  onPark={() => moves.request(idea, 'parked')}
                  onArchive={() => moves.request(idea, 'archived')}
                  onReopen={() => moves.request(idea, 'exploring')}
                  onChooseProject={() => setMoveTo({ projectId: null })}
                  onPromote={() => onPromote(idea)}
                  onOutcome={(o) => outcome.mutate({ id: idea.id, outcome: o })}
                  onOpenTicket={onOpenTicket}
                  onSeeEvidence={() => openTab('assumptions', disproved[0] && { id: disproved[0].id })}
                  projects={projects}
                />
              </>
            )}

            <div className="is-utabs" role="tablist" aria-label="Idea sections">
              {tabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  className="is-utab"
                  aria-selected={tab === t.id}
                  onClick={() => openTab(t.id)}
                  onKeyDown={moveAlongTabs}
                  data-testid={`tab-${t.id}`}
                >
                  {t.label} {t.n ? <span className="is-muted">{t.n}</span> : null}
                </button>
              ))}
            </div>

            <div className="is-page-body">
              {tab === 'page' && pageByAi(idea) && (
                <div className="is-page-ai" data-testid="page-ai-chip">
                  <span className="is-added-ai" title="Gone once a person edits the page text">
                    <IdeaIcon name="sparkle" size={12} /> AI · Added from AI chat
                  </span>
                </div>
              )}
              {tab === 'page' && (
                <PageTab
                  key={idea.id}
                  idea={idea}
                  projects={projects}
                  readOnly={readOnly}
                  onOpenTicket={onOpenTicket}
                  ticketProject={ticketProject}
                  onStatus={setSaveState}
                />
              )}
              {tab === 'assumptions' && (
                <IdeaAssumptions
                  key={idea.id}
                  idea={idea}
                  readOnly={readOnly}
                  onOpenTicket={onOpenTicket}
                  onOpenTab={openTab}
                  ticketProject={ticketProject}
                  focus={focus}
                  onSuggest={suggest}
                />
              )}
              {tab === 'evidence' && (
                <IdeaEvidenceTab
                  key={idea.id}
                  idea={idea}
                  readOnly={readOnly}
                  ticketProject={ticketProject}
                  onOpenTicket={onOpenTicket}
                  onOpenTab={openTab}
                />
              )}
              {tab === 'comments' && <IdeaComments key={idea.id} idea={idea} readOnly={false} canAttach={!readOnly} />}
              {tab === 'log' && (
                <IdeaLog
                  key={idea.id}
                  idea={idea}
                  fallbackProjectId={projects[0]?.id}
                  readOnly={viewer}
                  closed={closed}
                />
              )}
              {tab === 'workspace' && (
                <IdeaWorkspaceTab
                  idea={idea}
                  closed={closed}
                  viewer={viewer}
                  onOpenSettings={onOpenWorkspaceSettings}
                />
              )}
              {tab === 'activity' && <IdeaActivityTab idea={idea} />}
            </div>
          </div>

          {!isTool(tab) && (
            <aside className="is-rail" aria-label="Decide">
              <section className="is-rail-card" data-testid="readiness-card">
                <div className="is-rail-head">
                  <span className="is-label is-grow">Readiness</span>
                  <ReadinessBadge readiness={idea.readiness} />
                </div>
                {idea.readiness.total > 0 && (
                  <div className="is-rail-bar">
                    <ReadinessBar idea={idea} />
                  </div>
                )}
                <p className="is-rail-text">
                  {idea.readiness.total === 0
                    ? 'A bare idea is never promoted by accident.'
                    : idea.readiness.state === 'ready'
                      ? readySentence(idea.assumptions)
                      : idea.readiness.state === 'at_risk'
                        ? 'A high-impact assumption was disproved. Rethink before promoting.'
                        : openSentence(idea.readiness, idea.assumptions)}
                  {/* not while a disproved one is what the sentence above is about, and what "Go to it" opens */}
                  {next && pointAt === next && (
                    <>
                      {' '}
                      Start with <b>“{next.text}”</b>
                    </>
                  )}
                </p>
                {pointAt && (
                  <button
                    type="button"
                    className="is-btn is-btn-sm is-rail-go"
                    onClick={() => openTab('assumptions', { id: pointAt.id })}
                  >
                    <IdeaIcon name="arrowUpRight" size={13} />
                    Go to it
                  </button>
                )}
              </section>

              {idea.readiness.total === 0 && tab !== 'assumptions' && (
                <section className="is-rail-card">
                  <div className="is-label">Assumptions</div>
                  <NoAssumptions
                    projectId={idea.projectId}
                    readOnly={readOnly}
                    onAdd={() => openTab('assumptions', { id: 'new' })}
                    onSuggest={suggest}
                  />
                </section>
              )}

              <section className="is-rail-card">
                <div className="is-label">Details</div>
                <dl className="is-dl is-details">
                  <dt>Project</dt>
                  <dd>
                    <ProjectPill
                      plain
                      disabled={viewer || idea.stage === 'shipped'}
                      value={idea.projectId}
                      onChange={(id) => id !== idea.projectId && setMoveTo({ projectId: id })}
                    />
                  </dd>
                  <dt>Stage</dt>
                  <dd className="is-dd-row">
                    <StagePill stage={idea.stage} />
                    {idea.parkUntil ? <span className="is-muted">until {shortDate(idea.parkUntil)}</span> : null}
                  </dd>
                  <dt>Owner</dt>
                  <dd className="is-dd-why">
                    <OwnerField key={`${idea.id}-${idea.owner}`} idea={idea} readOnly={readOnly} />
                  </dd>
                  <dt>Effort guess</dt>
                  <dd>
                    <ClickToEdit
                      key={`${idea.id}-e-${idea.effortGuess}`}
                      value={idea.effortGuess ?? ''}
                      label="Effort guess"
                      placeholder="Small, medium, big…"
                      disabled={readOnly}
                      display={
                        idea.effortGuess ? (
                          <span>
                            <b>{idea.effortGuess}</b>{' '}
                            {effortByAi(idea) && !idea.effortGuess.includes('(AI estimate)') && (
                              <span className="is-muted">(AI estimate)</span>
                            )}
                          </span>
                        ) : null
                      }
                      onSave={(v) => edit.mutate({ id: idea.id, effortGuess: v || null })}
                    />
                  </dd>
                  <dt>Last touched</dt>
                  <dd>{longAge(idea.updatedAt)}</dd>
                </dl>
              </section>

              <section className="is-rail-card">
                <div className="is-label">Linked</div>
                <div className="is-linked">
                  {idea.ticket && (
                    <div className="is-linked-row">
                      <button
                        type="button"
                        className="is-ticket-chip is-chip-btn"
                        onClick={() => onOpenTicket(idea.ticket!.id)}
                        title={ticketHint(idea.ticket)}
                      >
                        <span
                          className="is-dot"
                          style={{ background: idea.stage === 'shipped' ? '#2E6F40' : '#E8861A' }}
                        />
                        {idea.ticket.id}
                      </button>
                      <span className="is-muted">
                        ticket{idea.ticket.status ? ` · ${statusLabel(idea.ticket.status)}` : ''}
                      </span>
                    </div>
                  )}
                  <RelatedTickets idea={idea} projectOf={ticketProject} onOpen={onOpenTicket} />
                  {idea.assumptions
                    .filter((a) => a.testTicketId)
                    .map((a) => (
                      <div key={a.id} className="is-linked-row">
                        <button
                          type="button"
                          className="is-ticket-chip is-chip-btn"
                          onClick={() => onOpenTicket(a.testTicketId!)}
                          title={a.text}
                        >
                          <TestDot ticketId={a.testTicketId!} />
                          {a.testTicketId}
                        </button>
                        <TestNote ticketId={a.testTicketId!} />
                      </div>
                    ))}
                  {idea.source !== 'manual' && (idea.sourceRef.label || idea.sourceRef.id) && (
                    <div className="is-linked-row">
                      {sourceLinkLabel(idea) ? (
                        <button
                          type="button"
                          className={`${idea.source === 'ticket' ? 'is-ticket-chip' : 'is-doc-chip'} is-chip-btn`}
                          title={sourceLinkLabel(idea)!}
                          aria-label={`${sourceName(idea)}: ${sourceLinkLabel(idea)}`}
                          onClick={() => openIdeaSource(idea)}
                          data-testid="open-source"
                        >
                          {idea.source !== 'ticket' && (
                            <IdeaIcon name={idea.source === 'doc' ? 'doc' : 'comment'} size={12} />
                          )}
                          {sourceName(idea)}
                        </button>
                      ) : (
                        <span className="is-doc-chip" title={idea.sourceRef.quote ?? undefined}>
                          <IdeaIcon name="link" size={12} />
                          {sourceName(idea)}
                        </span>
                      )}
                      <span className="is-muted">source</span>
                    </div>
                  )}
                  {idea.mergedIntoId && (
                    <div className="is-linked-row">
                      <button
                        type="button"
                        className="is-ticket-chip is-chip-btn"
                        onClick={() => onOpenIdea(idea.mergedIntoId!)}
                      >
                        {idea.mergedIntoId}
                      </button>
                      <span className="is-muted">merged into</span>
                    </div>
                  )}
                  {!idea.ticket && (
                    <div className="is-muted">
                      No ticket yet.{' '}
                      {idea.projectId
                        ? `Promote creates one in ${project?.name ?? 'the project'}.`
                        : 'Choose a project, then promote.'}
                    </div>
                  )}
                </div>
              </section>
              {!readOnly && <AiRailCard idea={idea} onOpen={suggest} />}
            </aside>
          )}
        </div>
        {shapeOpen && !readOnly && (
          <ShapePanel
            key={idea.id}
            idea={idea}
            onClose={() => setShapeOpen(false)}
            onOpenIdea={onOpenIdea}
            onOpenTicket={onOpenTicket}
            onOpenSettings={onOpenSettings}
            onChooseProject={() => setMoveTo({ projectId: null })}
          />
        )}
      </div>
      <AskAiShortcut
        projectId={idea.projectId}
        onToggle={() => {
          setShapeOpen(false);
          setAskOpen((v) => !v);
        }}
      />
      {askOpen && <IdeaChat idea={idea} onClose={() => setAskOpen(false)} />}
      {moveTo && <IdeaProjectDialog idea={idea} to={moveTo.projectId} onClose={() => setMoveTo(null)} />}
      {moves.dialogs}
    </div>
  );
}

/** Whether the newest change of the page text was made by the AI: its chip stays until a person edits the text. */
function pageByAi(idea: Idea): boolean {
  return !![...idea.activityTrail].reverse().find((e) => e.label.startsWith('Page text edited'))?.ai;
}

/** Whether the effort guess the idea has now was made by the AI. */
function effortByAi(idea: Idea): boolean {
  return !![...idea.activityTrail].reverse().find((e) => e.label.startsWith('Effort guess:'))?.ai;
}

/** Why the Owner field is off for someone who may otherwise change the idea. */
const OWNER_LOCKED = 'Only a project admin or the Owner can change this.';

/** The idea's Owner, off with a reason for someone who may not change it; a refusal of the server is said. */
function OwnerField({ idea, readOnly }: { idea: Idea; readOnly: boolean }) {
  const toast = useToast();
  const edit = useEditIdeaPage();
  // a viewer and a closed idea have their own notice: the reason is for this one field
  const locked = !readOnly && !!idea.ownerLocked;
  return (
    <ClickToEdit
      value={idea.owner ?? ''}
      label="Owner"
      placeholder="Nobody yet"
      disabled={readOnly || locked}
      why={locked ? OWNER_LOCKED : undefined}
      display={
        idea.owner ? (
          <span className="is-row-who">
            <Avatar name={idea.owner} size={20} />
            {idea.owner}
          </span>
        ) : null
      }
      onSave={(v) =>
        edit.mutate(
          { id: idea.id, owner: v || null },
          { onError: (e) => toast.error('Could not change the owner', ideaRuleError(e).message) },
        )
      }
    />
  );
}

/**
 * A value shown as text; a click (or Enter) turns it into a field, saved when it loses the focus.
 * @param why - Said under a disabled value, when nothing else on the page says why it is off.
 */
function ClickToEdit({
  value,
  label,
  placeholder,
  disabled,
  why,
  display,
  onSave,
}: {
  value: string;
  label: string;
  placeholder: string;
  disabled: boolean;
  why?: string;
  display: ReactNode;
  onSave: (value: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const whyId = useId();
  if (editing && !disabled) {
    return (
      <input
        className="is-input"
        defaultValue={value}
        placeholder={placeholder}
        aria-label={label}
        autoFocus
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          if (e.key === 'Escape') setEditing(false);
        }}
        onBlur={(e) => {
          setEditing(false);
          if (e.target.value.trim() !== value) onSave(e.target.value.trim());
        }}
      />
    );
  }
  return (
    <>
      <button
        type="button"
        className="is-click-edit"
        aria-label={`${label}: ${value || placeholder}. Change`}
        aria-describedby={why ? whyId : undefined}
        disabled={disabled}
        onClick={() => setEditing(true)}
        onFocus={() => setEditing(true)}
      >
        {display ?? <span className="is-muted">{placeholder}</span>}
      </button>
      {why && (
        <span id={whyId} className="is-muted">
          {why}
        </span>
      )}
    </>
  );
}

/** A title on one line: a run of white space with a line break in it is one space. */
const oneLine = (text: string) => text.replace(/\s+/g, (run) => (run.includes('\n') ? ' ' : run));

function TitleField({ idea, readOnly, onSave }: { idea: Idea; readOnly: boolean; onSave: (title: string) => void }) {
  const [value, setValue] = useState(idea.title);
  useEffect(() => setValue(idea.title), [idea.title, idea.id]);
  return (
    <textarea
      className="is-title-input"
      rows={1}
      value={value}
      readOnly={readOnly}
      aria-label="Idea title"
      onChange={(e) => setValue(oneLine(e.target.value))}
      onBlur={() => value.trim() && value.trim() !== idea.title && onSave(value.trim())}
      onKeyDown={(e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        e.currentTarget.blur();
      }}
    />
  );
}

const SHIPPED_ANSWERS = [
  ['validated', 'Validated'],
  ['disproved', 'Disproved'],
  ['unsure', 'Not sure'],
] as const;

/**
 * After an idea shipped, what each still open assumption turned out to be. "Not sure" is an answer: it is kept in the
 * activity, and the assumption is not asked about again until the idea ships again.
 */
function ShippedAssumptions({ idea }: { idea: Idea }) {
  const toast = useToast();
  const resolve = useResolveAssumption();
  const unsure = new Set(
    idea.activityTrail
      .filter((e) => e.label.startsWith('Not sure yet about ') && (!idea.shippedAt || e.at >= idea.shippedAt))
      .map((e) => e.meta?.assumption),
  );
  const open = idea.assumptions.filter((a) => (a.state === 'untested' || a.state === 'testing') && !unsure.has(a.id));
  // the answer being saved: once its row goes, or its buttons come back, the keyboard must not be left on the page
  const asked = useRef<{ id: string; row: number; button: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const ids = open.map((a) => a.id).join();
  useEffect(() => {
    const was = asked.current;
    if (!was || resolve.isPending) return;
    const gone = !ids.split(',').includes(was.id);
    if (gone) asked.current = null;
    if (document.activeElement && document.activeElement !== document.body) return;
    const rows = box.current?.querySelectorAll('.is-shipped-row');
    if (rows?.length) rows[Math.min(was.row, rows.length - 1)].querySelectorAll('button')[was.button]?.focus();
    else box.current?.focus();
  }, [ids, resolve.isPending]);
  if (!open.length && !asked.current) return null;
  if (!open.length)
    return (
      <div ref={box} tabIndex={-1} className="is-shipped-open is-muted">
        Every open assumption has its answer.
      </div>
    );
  return (
    <div ref={box} className="is-shipped-open" data-testid="shipped-assumptions">
      <span className="is-muted">
        What did the ticket show about each open assumption? Your answer updates the assumption and is saved on the
        idea.
      </span>
      {open.map((a, row) => (
        <fieldset key={a.id} className="is-group is-shipped-row" aria-label={a.text}>
          <span className="is-grow">{a.text}</span>
          {SHIPPED_ANSWERS.map(([outcome, label], button) => (
            <button
              key={outcome}
              type="button"
              className="is-btn is-btn-sm"
              disabled={resolve.isPending}
              onClick={() => {
                asked.current = { id: a.id, row, button };
                resolve.mutate(
                  { id: idea.id, assumptionId: a.id, outcome },
                  {
                    // the row goes away: say what happened to the answer
                    onSuccess: () => toast.success('Saved on the idea', `${label}: ${a.text}`),
                    onError: (e) => toast.error('Could not save the answer', ideaRuleError(e).message),
                  },
                );
              }}
            >
              {label}
            </button>
          ))}
        </fieldset>
      ))}
    </div>
  );
}

/** The card of a shipped idea: its ticket, the open assumptions and whether it worked. */
function ShippedCard({
  idea,
  viewer,
  onOutcome,
  onOpenTicket,
  onReopen,
}: {
  idea: Idea;
  viewer: boolean;
  onOutcome: (o: 'worked' | 'partly' | 'no') => void;
  onOpenTicket: (id: string) => void;
  onReopen: () => void;
}) {
  const ticket = idea.ticket;
  const closed = idea.shippedAt ? `, closed ${ageLabel(idea.shippedAt).toLowerCase()}. ` : '. ';
  return (
    <output className="is-block is-shipped" data-testid="shipped-card">
      <div className="is-shipped-title">
        <StagePill stage="shipped" icon="rocket" />
        <b>
          Shipped
          {ticket && (
            <>
              {' as '}
              <span className="is-ticket-chip">
                <span className="is-dot" style={{ background: '#2E6F40' }} />
                {ticket.id}
              </span>
            </>
          )}
        </b>
      </div>
      <div>
        {ticket && 'Ticket is Done'}
        {ticket && closed}
        Idea is now read only; comments are still open.
      </div>
      {!viewer && <ShippedAssumptions idea={idea} />}
      <div className="is-scard-actions">
        {idea.outcome ? (
          <span>Outcome: {idea.outcome}</span>
        ) : (
          !viewer && (
            <>
              <span>Did it work as expected?</span>
              <button type="button" className="is-btn is-btn-sm" onClick={() => onOutcome('worked')}>
                Yes
              </button>
              <button type="button" className="is-btn is-btn-sm" onClick={() => onOutcome('partly')}>
                Partly
              </button>
              <button type="button" className="is-btn is-btn-sm" onClick={() => onOutcome('no')}>
                No
              </button>
            </>
          )
        )}
        <span className="is-grow" />
        {ticket && (
          <button type="button" className="is-btn is-btn-sm" onClick={() => onOpenTicket(ticket.id)}>
            <IdeaIcon name="external" size={13} />
            Open the ticket
          </button>
        )}
        {!viewer && (
          <button type="button" className="is-btn is-btn-sm" onClick={onReopen}>
            Reopen
          </button>
        )}
      </div>
    </output>
  );
}

/** The card of an idea whose ticket is being built. */
function PromotedCard({
  idea,
  ticket,
  ticketProject,
  onOpenTicket,
}: {
  idea: Idea;
  ticket: NonNullable<Idea['ticket']>;
  /** The project's name, when the ticket is in another one than the idea. */
  ticketProject: string | undefined;
  onOpenTicket: (id: string) => void;
}) {
  return (
    <output className="is-block is-promoted" data-testid="promoted-card">
      <div className="is-promoted-card">
        <IdeaIcon name="rocket" size={18} strokeWidth={2} color="#1F5A31" />
        <div className="is-grow">
          <b>Promoted to</b>{' '}
          <span className="is-ticket-chip">
            <span className="is-dot" style={{ background: '#E8861A' }} />
            {ticket.id}
          </span>{' '}
          {ticketProject && <>in {ticketProject} </>}
          <span className="is-muted">
            {ticket.status ? `· ${statusLabel(ticket.status)}` : ''}
            {ticket.assigneeName ? ` · ${ticket.assigneeName}` : ''}
            {idea.promotedAt ? ` · promoted ${relativeTime(idea.promotedAt)}` : ''}
          </span>
        </div>
        <button type="button" className="is-btn is-btn-sm" onClick={() => onOpenTicket(ticket.id)}>
          <IdeaIcon name="external" size={14} />
          Open ticket
        </button>
      </div>
      <div className="is-promoted-next">
        <StagePill stage="building" />
        <span className="is-muted">→ moves to Shipped when {ticket.id} is Done</span>
      </div>
    </output>
  );
}

/** The banners that tell what needs a look: closed, stale, disproved, no project, shipped outcome. */
function Banners({
  idea,
  viewer,
  staleDays,
  disproved,
  onPark,
  onArchive,
  onReopen,
  onChooseProject,
  onPromote,
  onOutcome,
  onOpenTicket,
  onSeeEvidence,
  projects,
}: {
  idea: Idea;
  viewer: boolean;
  staleDays: number;
  disproved: string[];
  onPark: () => void;
  onArchive: () => void;
  onReopen: () => void;
  onChooseProject: () => void;
  onPromote: () => void;
  onOutcome: (o: 'worked' | 'partly' | 'no') => void;
  onOpenTicket: (id: string) => void;
  onSeeEvidence: () => void;
  projects: Project[];
}) {
  const elsewhere = idea.ticket?.status && idea.ticket.projectId !== idea.projectId;
  const ticketProject = elsewhere ? projects.find((p) => p.id === idea.ticket!.projectId)?.name : undefined;
  return (
    <div className="is-banners">
      {viewer && (
        <StateCard
          icon="lock"
          title={['inbox', 'exploring', 'ready'].includes(idea.stage) ? 'Only members can promote' : 'View only'}
          testId="view-only"
        >
          You can vote and comment on this idea. Only owners and members can change it.
        </StateCard>
      )}
      {idea.stage === 'archived' && (
        <StateCard
          icon="archive"
          title={`This idea is archived${idea.archiveReason ? ` (${idea.archiveReason.replace('_', ' ')})` : ''}`}
          actions={
            viewer ? undefined : (
              <button type="button" className="is-btn is-btn-sm" onClick={onReopen}>
                Reopen
              </button>
            )
          }
        >
          {archivedBy(idea) ? `Archived by ${archivedBy(idea)}. ` : ''}The log, workspace and activity stay readable;
          adding entries and files is turned off.
          {idea.archiveNote ? ` “${idea.archiveNote}”` : ''}
        </StateCard>
      )}
      {idea.stage === 'shipped' && (
        <ShippedCard
          idea={idea}
          viewer={viewer}
          onOutcome={onOutcome}
          onOpenTicket={onOpenTicket}
          onReopen={onReopen}
        />
      )}
      {idea.stage === 'building' && idea.ticket && (
        <PromotedCard idea={idea} ticket={idea.ticket} ticketProject={ticketProject} onOpenTicket={onOpenTicket} />
      )}
      {idea.formerTicket === 'deleted' && ['exploring', 'ready'].includes(idea.stage) && (
        <StateCard
          tone="risk"
          icon="trash"
          title={`${idea.formerTicketId} was deleted`}
          testId="ticket-lost"
          actions={
            viewer ? undefined : (
              <button type="button" className="is-btn is-btn-sm is-btn-primary" onClick={onPromote}>
                Promote again
              </button>
            )
          }
        >
          {idea.stage === 'ready' ? 'The idea is back to Ready. ' : ''}You can promote it again; nothing was lost.
        </StateCard>
      )}
      {idea.formerTicket === 'dropped' && ['exploring', 'ready'].includes(idea.stage) && (
        <StateCard
          tone="warn"
          icon="warning"
          title={`${idea.formerTicketId} was dropped`}
          testId="ticket-lost"
          actions={
            viewer ? undefined : (
              <>
                <button type="button" className="is-btn is-btn-sm" onClick={onPromote}>
                  Try again
                </button>
                <button type="button" className="is-btn is-btn-sm" onClick={onPark}>
                  Park
                </button>
                <button type="button" className="is-btn is-btn-sm" onClick={onArchive}>
                  Archive
                </button>
              </>
            )
          }
        >
          Its ticket was set to Won’t do. Try again with a new ticket, park the idea or archive it.
        </StateCard>
      )}
      {!viewer &&
        !['archived', 'shipped'].includes(idea.stage) &&
        idea.closedTests?.map((c) => (
          <TestResult key={c.assumptionId} idea={idea} assumptionId={c.assumptionId} ticketId={c.ticketId} />
        ))}
      {disproved.length > 0 && !['archived', 'shipped', 'building'].includes(idea.stage) && (
        <StateCard
          tone="risk"
          role="alert"
          icon="warning"
          title="A key assumption was disproved"
          actions={
            <button type="button" className="is-btn is-btn-sm" onClick={onSeeEvidence}>
              See the evidence
            </button>
          }
        >
          “{disproved[0]}” is disproved. Promoting now is not recommended.
        </StateCard>
      )}
      {staleDays >= 30 && ['exploring', 'ready'].includes(idea.stage) && (
        <StateCard
          tone="warn"
          icon="clock"
          title={`Not touched for ${staleDays} days`}
          actions={
            viewer ? undefined : (
              <>
                <button type="button" className="is-btn is-btn-sm" onClick={onPark}>
                  Park
                </button>
                <button type="button" className="is-btn is-btn-sm" onClick={onArchive}>
                  Archive
                </button>
              </>
            )
          }
        >
          Still worth doing? Test an assumption, park it, or archive it.
        </StateCard>
      )}
      {idea.projectId === null && !['archived', 'shipped'].includes(idea.stage) && (
        <StateCard
          icon="folder"
          title="This idea is not in a project"
          actions={
            viewer ? undefined : (
              <button type="button" className="is-btn is-btn-sm" onClick={onChooseProject}>
                Choose a project
              </button>
            )
          }
        >
          You can keep writing, testing and drawing. Choose a project when you want to promote it.
        </StateCard>
      )}
    </div>
  );
}

/** Green for a test that is done, grey for one that will not be, yellow while it is on. */
function testColour(status: string | undefined) {
  if (status === 'done') return '#2E6F40';
  return status === 'wont_do' ? '#9AA5A0' : '#E8B93A';
}

/**
 * The dot of a test ticket under Linked, by its status: green when done, grey when it will not be done, yellow while
 * the test is on. A ticket that cannot be loaded says so beside its key.
 */
function TestDot({ ticketId }: { ticketId: string }) {
  const { data, isError } = useTicket(ticketId);
  const colour = testColour(data?.status);
  return (
    <span
      className="is-dot"
      style={{ background: colour }}
      title={isError ? 'This ticket could not be loaded' : data && statusLabel(data.status)}
    />
  );
}

/** "test" beside a test ticket's key, or why nothing more is known of it. */
function TestNote({ ticketId }: { ticketId: string }) {
  return <span className="is-muted">{useTicket(ticketId).isError ? 'test · could not be loaded' : 'test'}</span>;
}

const ANSWERS = [
  ['validated', 'Yes, validated', 'check'],
  ['disproved', 'No, disproved', 'close'],
  ['unsure', 'Not sure yet', null],
] as const;

/** "KAN-241 was closed. Did the test show that …?": asked once a test ticket is closed, until someone answers. */
function TestResult({ idea, assumptionId, ticketId }: { idea: Idea; assumptionId: string; ticketId: string }) {
  const toast = useToast();
  const resolve = useResolveAssumption();
  const text = idea.assumptions.find((a) => a.id === assumptionId)?.text;
  // the answered card goes away with the button that was pressed: the keyboard goes on at the next card or the tabs
  const answered = useRef(false);
  useEffect(
    () => () => {
      if (!answered.current || (document.activeElement && document.activeElement !== document.body)) return;
      document
        .querySelector<HTMLElement>('[data-testid="test-result"] button, .is-page [role="tab"][aria-selected="true"]')
        ?.focus();
    },
    [],
  );
  if (!text) return null;
  const answer = (outcome: (typeof ANSWERS)[number][0]) => {
    answered.current = true;
    resolve.mutate(
      { id: idea.id, assumptionId, outcome },
      {
        onSuccess: () =>
          toast.success(
            outcome === 'unsure' ? 'Not sure yet: noted' : `Marked as ${outcome}`,
            'You can change it under Assumptions.',
          ),
        onError: (e) => {
          answered.current = false;
          toast.error('Could not save the answer', ideaRuleError(e).message);
        },
      },
    );
  };
  return (
    <section className="is-test-result" aria-label={`${ticketId} was closed`} data-testid="test-result">
      <div className="is-linked-row">
        <span className="is-ticket-chip">
          <span className="is-dot" style={{ background: '#2E6F40' }} />
          {ticketId}
        </span>{' '}
        <b>was closed</b>
      </div>
      <div>
        Did the test show that <b>“{text}”</b>?
      </div>
      <div className="is-test-result-actions">
        {ANSWERS.map(([outcome, label, icon]) => (
          <button
            key={outcome}
            type="button"
            className={`is-btn is-btn-sm${outcome === 'validated' ? ' is-btn-primary' : ''}`}
            disabled={resolve.isPending}
            onClick={() => answer(outcome)}
          >
            {icon && <IdeaIcon name={icon} size={14} />}
            {label}
          </button>
        ))}
      </div>
    </section>
  );
}

/** The ticket's title and status for a tooltip; someone outside its project gets neither. */
function ticketHint(ticket: NonNullable<Idea['ticket']>): string | undefined {
  return [ticket.title, ticket.status && statusLabel(ticket.status)].filter(Boolean).join(' · ') || undefined;
}

/** Who the AI files of an idea's folder were saved by, with when: the newest save of each path. */
function savedByAi(items: IdeaActivityEntry[]): Map<string, { by: string; at: string }> {
  const saved = new Map<string, { by: string; at: string }>();
  for (const i of items) {
    const path = i.kind === 'workspace' ? i.meta?.path : null;
    if (typeof path === 'string' && i.author && !saved.has(path)) saved.set(path, { by: i.author, at: i.at });
  }
  return saved;
}

/** How long after the last key a person still counts as writing on the page. */
const WRITING_MS = 20000;

/** The board's "… is editing this page": somebody else has typed into this page a moment ago. */
function EditingNotice({ idea, lastTyped }: { idea: Idea; lastTyped: () => number }) {
  const open = idea.stage !== 'shipped' && idea.stage !== 'archived';
  const { data: editors, isError } = usePageEditors(idea.id, () => Date.now() - lastTyped() < WRITING_MS, open);
  // a server that stopped answering leaves the last names behind: they may be long gone
  if (!open || isError || !editors?.length) return null;
  // the board's own user has no name to show
  const names = editors.map((who) => (who === 'user' ? 'Someone else' : who));
  const who = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];
  return (
    <div style={{ marginBottom: 10 }}>
      <StateCard
        icon="people"
        title={`${who} ${names.length > 1 ? 'are' : 'is'} editing this page`}
        testId="page-editors"
      >
        You can keep reading. Saving will ask which version to keep if both of you change the same text.
      </StateCard>
    </div>
  );
}

/** The page itself: the Docs editor on the idea's markdown body, saved as you type. */
function PageTab({
  idea,
  projects,
  readOnly,
  onOpenTicket,
  ticketProject,
  onStatus,
}: {
  idea: Idea;
  projects: Project[];
  readOnly: boolean;
  onOpenTicket: (id: string) => void;
  ticketProject: (key: string) => string | undefined;
  /** "Saved", "Saving…" or the error, shown in the page header. */
  onStatus: (s: SaveState | null) => void;
}) {
  const editor = useRef<DocsEditorHandle>(null);
  const projectId = idea.projectId ?? projects[0]?.id ?? '';
  const tree = useDocsTree(projectId);
  // AI in the page text: the project of the idea; an idea with no project is asked from a project of the person
  const aiStatus = useIdeaAiStatus(idea.projectId).data;
  const aiOn = !!aiStatus && aiStatus.state !== 'off';
  const askScope = useScopeState(aiOn && !idea.projectId ? { kind: 'idea', id: idea.id } : null);
  const aiProjectId = aiOn ? (idea.projectId ?? askScope.data?.scope.projectId) : undefined;
  const page = usePageSave(idea, () => editor.current?.flush());
  // leaving within the editor's report delay: its last keys are taken first (this runs before the editor is gone)
  useLayoutEffect(() => () => void editor.current?.flush(), []);

  useEffect(() => {
    // a save refused because the idea closed or the role changed must not hide behind "Read only"
    const held = page.status === 'error' ? 'refused' : 'readonly';
    onStatus(readOnly ? held : page.status);
  }, [onStatus, readOnly, page.status]);
  useEffect(() => () => onStatus(null), [onStatus]);

  if (!projectId) {
    return <div className="is-empty">Create a project first: the page editor needs one to resolve references.</div>;
  }

  return (
    <div className="is-editor" data-testid="idea-editor">
      <EditingNotice idea={idea} lastTyped={page.lastTyped} />
      {page.offer && (
        <PageDraftOffer
          draft={page.offer}
          pageChanged={page.offer.base !== idea.body}
          readOnly={readOnly}
          onUse={page.takeOffer}
          onDiscard={page.discardOffer}
        />
      )}
      {page.status === 'error' && (
        <div className="is-banner is-banner-warn" style={{ marginBottom: 10 }} data-testid="page-save-failed">
          <div style={{ flex: 1 }}>
            <b>Could not save.</b> Your text is kept here.
          </div>
          {!readOnly && (
            <button type="button" className="is-btn is-btn-sm" onClick={() => void page.retryNow()}>
              Try again
            </button>
          )}
        </div>
      )}
      {page.clash && (
        <PageClashDialog
          clash={page.clash}
          mine={page.value}
          readOnly={readOnly}
          taking={page.taking}
          lastTyped={page.lastTyped}
          onKeepMine={page.keepMine}
          onTakeTheirs={readOnly ? page.showTheirs : page.takeTheirs}
        />
      )}
      <DocsEditor
        ref={editor}
        projectId={projectId}
        markdown={page.value}
        nodes={tree.data ?? []}
        currentPageId={idea.id}
        sketchOwnerKind="idea"
        inlineAi={{ surface: 'idea', projectId: aiProjectId }}
        pageTitle={idea.title}
        toc={null}
        bare
        // typing waits until the left-over text is used or dropped, so neither can replace the other unseen
        readOnly={readOnly || !!page.offer || page.taking}
        onOpenTicket={onOpenTicket}
        ticketProject={ticketProject}
        onChange={page.change}
        onTyping={page.typing}
      />
    </div>
  );
}

function IdeaWorkspaceTab({
  idea,
  closed,
  viewer,
  onOpenSettings,
}: {
  idea: Idea;
  closed: boolean;
  viewer: boolean;
  /** Settings › Storage, where the workspace feature is switched on. */
  onOpenSettings?: () => void;
}) {
  const edit = useEditIdeaPage();
  const activity = useIdeaActivity(idea.id, 'ai');
  return (
    <div data-testid="workspace-tab">
      <h3 className="is-sr">Workspace of {idea.id}</h3>
      {closed && (
        <div className="is-tool-state">
          <StateCard icon="archive" title="This idea is closed">
            The log, workspace and activity stay readable. Adding entries and files is turned off; reopening the idea
            turns them back on.
          </StateCard>
        </div>
      )}
      {viewer && !closed && (
        <div className="is-tool-state">
          <StateCard icon="lock" title="You can read, not write">
            {VIEWER_WRITE_NOTE}
          </StateCard>
        </div>
      )}
      <WorkspaceSection
        ticketId={idea.id}
        readOnly={closed || viewer}
        viewOnly={viewer}
        idea={{
          retention: {
            value: idea.workspaceRetention,
            onChange: (workspaceRetention) => edit.mutate({ id: idea.id, workspaceRetention }),
          },
          writtenByAi: savedByAi(activity.data?.items ?? []),
          onOpenSettings,
        }}
      />
    </div>
  );
}
