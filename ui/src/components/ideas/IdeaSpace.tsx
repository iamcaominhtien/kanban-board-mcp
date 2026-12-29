import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { NotificationBellButton } from '../notifications/NotificationsHost';
import { useIdeaCounts, useIdeaList, type IdeaListParams } from '../../api/ideas';
import type { Project } from '../../types';
import { STAGE_LABELS } from '../../types/idea';
import type { IdeaBucketCounts, IdeaRow, IdeaScope, IdeaSource, IdeaStage } from '../../types/idea';
import { useIdeaCapture } from './captureContext';
import { useAppCommand } from '../../utils/appCommands';
import { IdeaList, NoMatch, ReadinessLegend, StageChips, type StageFilter } from './IdeaList';
import { IdeaMatrix } from './IdeaMatrix';
import { IdeaPage } from './IdeaPage';
import { IdeaStages } from './IdeaStages';
import { DigestCard } from './DigestCard';
import { awayFromAsk, backAtAsk } from './askMemory';
import { keepOpenIdea } from './openIdeaMemory';
import { AskPanel } from './IdeaAiExtras';
import { useIdeaAiStatus } from '../../api/ideaAi';
import { Kbd, BulbIcon, countLine } from './ideaShared';
import { IdeaIcon, type IdeaIconName } from './ideaIcons';
import { PromoteDialog } from './PromoteDialog';
import { Triage } from './Triage';
import { WaitingBanner } from './WaitingBanner';
import { useIdeaMoves } from './useIdeaMoves';
import './ideas.css';
import { ascendingText } from '../../utils/sorted';
import { LineIcon } from '../ui/LineIcon';
import { ROLE_DIALOG } from '../../utils/openDialogs';

type View = 'list' | 'stages' | 'matrix';
interface ScopeState {
  scope: IdeaScope;
  projectId?: string;
}

const STORAGE_KEY = 'ideaSpaceScope';
const SCOPES: readonly IdeaScope[] = ['project', 'all', 'none'];

/** Remembers the scope and the project it was chosen in; only a scope the app knows is stored. */
function keepScope(scope: IdeaScope, at: string): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ scope: SCOPES.find((s) => s === scope), at }));
  } catch {
    /* storage unavailable */
  }
}

/**
 * Where Idea Space opens: on the project you are in. "All projects" and "No project" are remembered, until you go to
 * another project.
 */
export function loadScope(currentProjectId: string): ScopeState {
  // with no project at all there are only the ideas of no project
  if (!currentProjectId) return { scope: 'none' };
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as { scope?: IdeaScope; at?: string } | null;
    if (raw?.at === currentProjectId && (raw.scope === 'all' || raw.scope === 'none')) return { scope: raw.scope };
  } catch {
    /* no saved scope */
  }
  return { scope: 'project', projectId: currentProjectId };
}

/** Opening a ticket of another project from here is no visit to it: "All projects" and "No project" stay. */
export function carryScope(from: string, to: string): void {
  const { scope } = loadScope(from);
  if (scope !== 'project') keepScope(scope, to);
}

const VIEWS: { id: View; label: string; icon: IdeaIconName }[] = [
  { id: 'list', label: 'List', icon: 'list' },
  { id: 'stages', label: 'Stages', icon: 'columns' },
  { id: 'matrix', label: 'Matrix', icon: 'target' },
];

const SOURCES: [IdeaSource, string][] = [
  ['manual', 'Manual'],
  ['doc', 'Doc'],
  ['comment', 'Comment'],
  ['ticket', 'Ticket'],
  ['picture', 'Picture'],
  ['ai', 'AI suggested'],
  ['import', 'Import'],
];

/** What the matrix can be narrowed to: every stage but Archived. */
const MATRIX_STAGES: IdeaStage[] = ['inbox', 'exploring', 'ready', 'building', 'parked', 'shipped'];

/** The stages the ideas are asked for; undefined for every stage. Only the list has a stage filter of its own. */
function stagesAsked(view: View, stage: StageFilter): IdeaStage[] | undefined {
  if (view === 'matrix') return MATRIX_STAGES;
  return view === 'list' && stage !== 'active' ? [stage] : undefined;
}

/** What stands under the header: one of the three views, or why it has nothing to draw. */
type Body = 'error' | 'loading' | 'list' | 'no-stage' | 'stages' | 'no-dot' | 'matrix';

/**
 * @param noneFound - a search is typed and the view has no idea to show for it. The list says so itself; the stages
 * and the matrix each have their own way back.
 */
function bodyOf(list: { isError: boolean; isPending: boolean }, view: View, noneFound: boolean): Body {
  if (list.isError) return 'error';
  if (list.isPending) return 'loading';
  if (view === 'list') return 'list';
  if (view === 'stages') return noneFound ? 'no-stage' : 'stages';
  return noneFound ? 'no-dot' : 'matrix';
}

/**
 * The matrix dot whose test ticket was opened. The ticket opens on its board, so Idea Space is gone by then; the next
 * time it opens on that project, it is where you left it.
 */
let leftFrom: { dot: string; projectId: string | null } | null = null;

/** The counts of a project with no ideas at all: the server leaves it out. */
const NO_IDEAS: IdeaBucketCounts = {
  stages: { inbox: 0, exploring: 0, ready: 0, building: 0, parked: 0, shipped: 0, archived: 0 },
  active: 0,
  total: 0,
};

/** One dropdown of the list: its name, then a button that shows the value picked. */
function FilterSelect({
  label,
  icon,
  value,
  onChange,
  options,
}: {
  label: string;
  icon?: IdeaIconName;
  value: string;
  onChange: (v: string) => void;
  options: [value: string, text: string][];
}) {
  return (
    <span className="is-fsel">
      <span aria-hidden="true">{label}</span>
      <span className="is-fsel-box">
        {icon && <IdeaIcon name={icon} size={13} />}
        <select
          className={icon ? 'is-fsel-icon' : ''}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-label={label}
        >
          {options.map(([v, text]) => (
            <option key={v} value={v}>
              {text}
            </option>
          ))}
        </select>
      </span>
    </span>
  );
}

interface Props {
  projects: Project[];
  /** The project you were last in: the space opens on it. */
  currentProjectId: string;
  /** Open this idea's page (a link from a ticket, a toast, a mention). */
  requestedIdea?: { id: string; tab?: string } | null;
  onRequestHandled?: () => void;
  onOpenTicket: (ticketId: string) => void;
  /** Open Settings › Idea Space (from the AI states). */
  onOpenSettings?: () => void;
  /** Open Settings › Storage, where the workspace feature is switched on. */
  onOpenWorkspaceSettings?: () => void;
}

/** The project switcher: one project, all projects, or ideas that belong to none. */
function Switcher({
  projects,
  value,
  counts,
  onChange,
}: {
  projects: Project[];
  value: ScopeState;
  counts?: { all: IdeaBucketCounts; none: IdeaBucketCounts; projects: (IdeaBucketCounts & { projectId: string })[] };
  onChange: (s: ScopeState) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', away);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  const project = projects.find((p) => p.id === value.projectId);
  const label =
    value.scope === 'all' ? 'All projects' : value.scope === 'none' ? 'No project' : (project?.name ?? 'Project');
  // the same number the "Active" filter of that scope shows
  const active = (b?: IdeaBucketCounts) => b?.active ?? 0;
  const pick = (s: ScopeState) => {
    onChange(s);
    setOpen(false);
  };

  return (
    <div className="is-switch" ref={ref}>
      <button
        type="button"
        className="is-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        data-testid="idea-switcher"
      >
        {value.scope !== 'project' ? (
          <IdeaIcon name="inbox" size={14} />
        ) : (
          project && <span className="is-dot" style={{ background: project.color }} />
        )}
        <b className="is-switch-name" title={label}>
          {label}
        </b>
        <LineIcon name="chevronDown" size={13} />
      </button>
      {open && (
        <div className="is-switch-menu" role="menu">
          {projects.map((p) => (
            <button
              key={p.id}
              type="button"
              role="menuitemradio"
              aria-checked={value.scope === 'project' && value.projectId === p.id}
              className="is-switch-item"
              onClick={() => pick({ scope: 'project', projectId: p.id })}
            >
              <span className="is-dot" style={{ background: p.color }} />
              <span className="is-grow">{p.name}</span>
              <span className="is-muted">{active(counts?.projects.find((c) => c.projectId === p.id))}</span>
              {value.scope === 'project' && value.projectId === p.id && <IdeaIcon name="check" size={14} />}
            </button>
          ))}
          <div className="is-sep" />
          <button
            type="button"
            role="menuitemradio"
            aria-checked={value.scope === 'all'}
            className="is-switch-item"
            onClick={() => pick({ scope: 'all' })}
          >
            <IdeaIcon name="grid" size={15} />
            <span className="is-grow">All projects</span>
            <span className="is-muted">{active(counts?.all)}</span>
            {value.scope === 'all' && <IdeaIcon name="check" size={14} />}
          </button>
          <button
            type="button"
            role="menuitemradio"
            aria-checked={value.scope === 'none'}
            className="is-switch-item"
            onClick={() => pick({ scope: 'none' })}
          >
            <IdeaIcon name="inbox" size={15} />
            <span className="is-grow">No project</span>
            <span className="is-muted">{active(counts?.none)}</span>
            {value.scope === 'none' && <IdeaIcon name="check" size={14} />}
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * Idea Space at the workspace level: a place for rough ideas that can become tickets.
 * Three ways to look at the same ideas (list, stages, matrix), the Inbox with its triage, and the idea page.
 */
export function IdeaSpace({
  projects,
  currentProjectId,
  requestedIdea,
  onRequestHandled,
  onOpenTicket,
  onOpenSettings,
  onOpenWorkspaceSettings,
}: Props) {
  const capture = useIdeaCapture();
  const [scope, setScope] = useState<ScopeState>(() => loadScope(currentProjectId));
  const [view, setView] = useState<View>(() => (leftFrom?.projectId === currentProjectId ? 'matrix' : 'list'));
  const [initialDot] = useState(() => leftFrom?.dot ?? null);
  useEffect(() => {
    leftFrom = null;
  }, []);
  // each view has its own filters, shown only there, so nothing is narrowed by a control that cannot be seen
  const [stage, setStage] = useState<StageFilter>('active');
  const [showArchived, setShowArchived] = useState(false);
  const [matrixStage, setMatrixStage] = useState<IdeaStage | ''>('');
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [source, setSource] = useState<IdeaSource | ''>('');
  const [tag, setTag] = useState('');
  const [sort, setSort] = useState<NonNullable<IdeaListParams['sort']>>('readiness');
  const [triage, setTriage] = useState(false);
  // the idea Triage starts with, when a banner or a digest named one
  const [triageFrom, setTriageFrom] = useState<string>();
  const [openId, setOpenId] = useState<string | null>(null);
  // the tab a link asked for (the idea log from a ticket)
  const [openTab, setOpenTab] = useState<string | null>(null);
  // "Test them first" of the Promote dialog: the idea whose assumptions to show, until its page has done so
  const [testFirst, setTestFirst] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [promoting, setPromoting] = useState<IdeaRow | null>(null);
  // back from a source of an answer: the panel is open again, with what it said
  const [askOpen, setAskOpen] = useState(awayFromAsk);
  useEffect(backAtAsk, []);
  const searchRef = useRef<HTMLInputElement>(null);
  // Desktop menu: Edit › Find in Board
  useAppCommand('find-board', () => searchRef.current?.focus());

  useEffect(() => keepScope(scope.scope, currentProjectId), [scope, currentProjectId]);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 250);
    return () => clearTimeout(t);
  }, [query]);
  // leaving Idea Space forgets it; a reload runs no cleanup, so it is still there afterwards
  useEffect(() => {
    keepOpenIdea(openId, currentProjectId);
    return () => keepOpenIdea(null, currentProjectId);
  }, [openId, currentProjectId]);
  useEffect(() => {
    if (requestedIdea) {
      setOpenId(requestedIdea.id);
      setOpenTab(requestedIdea.tab ?? null);
      setTriage(false);
      onRequestHandled?.();
    }
  }, [requestedIdea, onRequestHandled]);
  // the app went to another project while this stayed open (one was just made in the sidebar)
  useEffect(() => {
    setScope((s) =>
      s.scope === 'project' && currentProjectId ? { scope: 'project', projectId: currentProjectId } : s,
    );
  }, [currentProjectId]);
  // a project that no longer exists falls back to the one you are in
  useEffect(() => {
    if (scope.scope === 'project' && !projects.some((p) => p.id === scope.projectId))
      setScope({ scope: 'project', projectId: currentProjectId });
  }, [projects, scope, currentProjectId]);

  const counts = useIdeaCounts().data;
  const aiStatus = useIdeaAiStatus(scope.scope === 'project' ? (scope.projectId ?? null) : null).data;
  // "Ask" shows while AI help is on and its Ask switch is on; with AI off nothing is drawn
  const askAvailable = !!aiStatus && aiStatus.state !== 'off' && aiStatus.settings.ask;
  const bucket: IdeaBucketCounts | undefined =
    scope.scope === 'all'
      ? counts?.all
      : scope.scope === 'none'
        ? counts?.none
        : counts && (counts.projects.find((p) => p.projectId === scope.projectId) ?? NO_IDEAS);
  const inboxHere = bucket?.stages.inbox ?? 0;

  const inList = view === 'list';
  const params: IdeaListParams = {
    scope: scope.scope,
    projectId: scope.projectId,
    stages: stagesAsked(view, stage),
    active: inList && stage === 'active' ? true : undefined,
    q: debounced,
    source: (inList && source) || undefined,
    tag: (inList && tag) || undefined,
    sort: inList ? sort : 'readiness',
  };
  const list = useIdeaList(params, !openId && !triage);
  const ideas = useMemo(() => {
    const rows = list.data ?? [];
    // the stages view shows every stage but the Inbox (it has its own place) and Archived (a filter)
    return view === 'stages'
      ? rows.filter((r) => r.stage !== 'inbox' && (showArchived || r.stage !== 'archived'))
      : rows;
  }, [list.data, view, showArchived]);
  // the tag picked stays in the menu when no idea has it any more: the control must say what is filtered
  // the Inbox, only to say when ideas have waited too long in it
  const atHome = inList && !openId && !triage;
  const inbox = useIdeaList(
    { scope: scope.scope, projectId: scope.projectId, stages: ['inbox'], sort: 'created' },
    atHome && inboxHere > 0,
  );
  const archivedShown = ideas.filter((r) => r.stage === 'archived').length;
  const body = bodyOf(list, view, !!debounced && ideas.length === 0);
  // the matrix asks for no archived or Inbox idea, so a search that finds none says what it finds there
  const elsewhere = useIdeaList(
    { scope: scope.scope, projectId: scope.projectId, stages: ['archived', 'inbox'], q: debounced, sort: 'created' },
    view === 'matrix' && !openId && !triage && !!debounced && list.isSuccess && ideas.length === 0,
  );
  const allTags = useMemo(
    () => ascendingText(new Set([...(list.data ?? []).flatMap((i) => i.tags), ...(tag ? [tag] : [])])),
    [list.data, tag],
  );
  const clearFilters = () => {
    setQuery('');
    setDebounced('');
    setStage('active');
    setSource('');
    setTag('');
    setMatrixStage('');
  };

  const moves = useIdeaMoves({ onPromote: (i) => setPromoting(i as IdeaRow) });
  const newIdea = useCallback(
    () =>
      capture.open({
        projectId: scope.scope === 'none' ? null : scope.scope === 'project' ? scope.projectId : undefined,
      }),
    [capture, scope],
  );

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement | null;
      if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return;
      if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector(ROLE_DIALOG)) return;
      if (e.key === 'c' && !openId) {
        e.preventDefault();
        newIdea();
      } else if (e.key === '/' && !openId && !triage) {
        e.preventDefault();
        searchRef.current?.focus();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [newIdea, openId, triage]);

  if (openId) {
    return (
      <div className="is-root" data-testid="idea-space">
        <IdeaPage
          ideaId={openId}
          initialTab={openTab ?? undefined}
          showAssumptions={testFirst === openId}
          onAssumptionsShown={() => setTestFirst(null)}
          projects={projects}
          onBack={() => setOpenId(null)}
          onOpenIdea={setOpenId}
          onOpenTicket={onOpenTicket}
          onPromote={(i) => setPromoting(i as IdeaRow)}
          onOpenSettings={onOpenSettings}
          onOpenWorkspaceSettings={onOpenWorkspaceSettings}
        />
        {promoting && (
          <PromoteDialog
            idea={promoting}
            projects={projects}
            onClose={() => setPromoting(null)}
            onOpenTicket={onOpenTicket}
            onPromoted={() => setPromoting(null)}
            onTestFirst={() => {
              setPromoting(null);
              setTestFirst(promoting.id);
            }}
          />
        )}
      </div>
    );
  }

  const switcher = <Switcher projects={projects} value={scope} counts={counts} onChange={(s) => setScope(s)} />;
  const askButton = askAvailable && (
    <button
      type="button"
      className="is-btn"
      aria-pressed={askOpen}
      title="Ask about ideas"
      onClick={() => setAskOpen(!askOpen)}
      data-testid="ask-button"
    >
      <LineIcon name="sparkle" size={14} />
      <span className="is-hd-opt">Ask</span>
    </button>
  );
  const newIdeaButton = (
    <button type="button" className="is-btn is-btn-primary" onClick={newIdea} data-testid="new-idea">
      <LineIcon name="plus" size={14} />
      New idea{' '}
      <span className="is-hd-kbd">
        <Kbd>C</Kbd>
      </span>
    </button>
  );

  const viewTabs = (
    <div className="is-tabs" role="tablist" aria-label="View">
      {VIEWS.map((v) => (
        <button
          key={v.id}
          type="button"
          role="tab"
          className="is-tab"
          aria-selected={view === v.id}
          title={v.label}
          onClick={() => setView(v.id)}
        >
          <IdeaIcon name={v.icon} size={14} />
          <span className="is-tab-t">{v.label}</span>
        </button>
      ))}
    </div>
  );

  return (
    <div className="is-root" data-testid="idea-space">
      {!triage && (
        <div className={`is-head is-head-${view}`}>
          <h1 className="is-head-bulb" title="Idea Space">
            <BulbIcon size={18} />
            <span className="is-sr">Idea Space</span>
          </h1>
          {switcher}
          {viewTabs}
          <span className="is-grow" />
          <div className="is-search">
            <IdeaIcon name="search" size={15} />
            <input
              ref={searchRef}
              className="is-input"
              placeholder="Search ideas"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search ideas"
            />
            <Kbd>/</Kbd>
          </div>
          {view === 'stages' && (
            <button
              type="button"
              className="is-btn is-btn-toggle"
              aria-pressed={showArchived}
              title={showArchived ? 'Hide the Archived column' : 'Show the Archived column'}
              onClick={() => setShowArchived(!showArchived)}
              data-testid="stages-archived"
            >
              <IdeaIcon name="archive" size={14} />
              <span className="is-hd-opt2">Archived</span>{' '}
              <span className="is-hd-n">{bucket?.stages.archived ?? 0}</span>
            </button>
          )}
          {view === 'matrix' && (
            <span className="is-fsel-box is-fsel-head">
              <IdeaIcon name="filter" size={14} />
              <select
                className="is-fsel-icon"
                value={matrixStage}
                onChange={(e) => setMatrixStage(e.target.value as IdeaStage | '')}
                aria-label="Ideas in the matrix"
              >
                <option value="">All open ideas</option>
                {MATRIX_STAGES.map((st) => (
                  <option key={st} value={st}>
                    {STAGE_LABELS[st]} ideas
                  </option>
                ))}
              </select>
            </span>
          )}
          {askButton}
          <button
            type="button"
            className="is-btn"
            title="Sort the new ideas"
            onClick={() => {
              setTriageFrom(undefined);
              setTriage(true);
            }}
            data-testid="inbox-button"
          >
            <IdeaIcon name="inbox" size={15} />
            <span className="is-hd-opt2">Inbox</span>{' '}
            {inboxHere > 0 && <span className="is-badge-amber">{inboxHere}</span>}
          </button>
          {newIdeaButton}
          <NotificationBellButton />
        </div>
      )}

      <div className="is-main-row">
        {triage ? (
          <Triage
            // another project is another visit: its own count, and Z takes back only what was decided there
            key={`${scope.scope} ${scope.projectId ?? ''}`}
            startWith={triageFrom}
            scope={scope.scope}
            projectId={scope.projectId}
            onOpenIdea={(id) => {
              setTriage(false);
              setOpenId(id);
            }}
            onOpenTicket={onOpenTicket}
            onPromote={(i) => setPromoting(i)}
            onBack={() => setTriage(false)}
            onOpenSettings={onOpenSettings}
            switcher={switcher}
          />
        ) : (
          <div className={`is-body is-body-${view}`}>
            {inList && scope.scope !== 'all' && (
              <DigestCard
                key={scope.projectId ?? ''}
                place="home"
                projectId={scope.scope === 'project' ? (scope.projectId ?? null) : null}
                onOpenInbox={(id) => {
                  setTriageFrom(id);
                  setTriage(true);
                }}
                onOpenIdea={setOpenId}
                onOpenTicket={onOpenTicket}
              />
            )}
            {inList && inboxHere > 0 && (
              <WaitingBanner
                inbox={inbox.data ?? []}
                busy={moves.parking}
                onTriage={(i) => {
                  setTriageFrom(i.id);
                  setTriage(true);
                }}
                onParkAll={(waiting) => void moves.parkAll(waiting)}
              />
            )}
            {inList && (
              <div className="is-filters">
                <StageChips value={stage} onChange={setStage} counts={bucket} />
                <div className="is-filter-group">
                  <FilterSelect
                    label="Source"
                    icon="filter"
                    value={source}
                    onChange={(v) => setSource(v as IdeaSource | '')}
                    options={[['', 'All'], ...SOURCES]}
                  />
                  <FilterSelect
                    label="Tag"
                    icon="tag"
                    value={tag}
                    onChange={setTag}
                    options={[['', 'All'], ...allTags.map((t): [string, string] => [t, t])]}
                  />
                  <FilterSelect
                    label="Sort"
                    value={sort}
                    onChange={(v) => setSort(v as typeof sort)}
                    options={[
                      ['readiness', 'Readiness'],
                      ['updated', 'Updated'],
                      ['created', 'Newest'],
                      ['votes', 'Demand'],
                      ['title', 'Title'],
                    ]}
                  />
                </div>
              </div>
            )}
            {body === 'error' && (
              <div className="is-empty">
                <h3>Could not load the ideas</h3>
                <button type="button" className="is-btn" onClick={() => list.refetch()}>
                  Try again
                </button>
              </div>
            )}
            {body === 'loading' && <div className="is-empty">Loading the ideas…</div>}
            {body === 'list' && (
              <IdeaList
                ideas={ideas}
                scope={scope.scope}
                projects={projects}
                selectedId={selectedId}
                onSelect={setSelectedId}
                onOpen={setOpenId}
                onOpenTicket={onOpenTicket}
                filtered={!!debounced || !!source || !!tag || stage !== 'active'}
                onClear={clearFilters}
                waiting={inboxHere}
                onTriage={() => setTriage(true)}
                archived={bucket?.stages.archived ?? 0}
                onShowArchived={() => setStage('archived')}
                emptyAction={
                  <button type="button" className="is-btn is-btn-primary" onClick={newIdea}>
                    New idea
                  </button>
                }
              />
            )}
            {body === 'no-stage' && (
              <NoMatch
                onClear={clearFilters}
                archived={(list.data ?? []).filter((r) => r.stage === 'archived').length}
                onShowArchived={() => setShowArchived(true)}
                waiting={(list.data ?? []).filter((r) => r.stage === 'inbox').length}
                onTriage={() => setTriage(true)}
              />
            )}
            {body === 'stages' && (
              <>
                {ideas.length === 0 && inboxHere > 0 && (
                  <div className="is-stages-waiting">
                    {inboxHere === 1 ? '1 idea is' : `${inboxHere} ideas are`} waiting in Triage.{' '}
                    <button type="button" className="is-link" onClick={() => setTriage(true)}>
                      Open Triage
                    </button>
                  </div>
                )}
                <IdeaStages
                  ideas={ideas}
                  showArchived={showArchived}
                  onOpen={setOpenId}
                  onMove={(i, to) => moves.request(i, to)}
                />
              </>
            )}
            {body === 'no-dot' && (
              <NoMatch
                onClear={clearFilters}
                archived={(elsewhere.data ?? []).filter((r) => r.stage === 'archived').length}
                onShowArchived={() => {
                  setSource('');
                  setTag('');
                  setStage('archived');
                  setView('list');
                }}
                waiting={(elsewhere.data ?? []).filter((r) => r.stage === 'inbox').length}
                onTriage={() => setTriage(true)}
              />
            )}
            {body === 'matrix' && (
              <IdeaMatrix
                ideas={ideas}
                stage={matrixStage || null}
                initialDot={initialDot}
                filtered={!!debounced || !!matrixStage}
                onClear={clearFilters}
                onOpen={setOpenId}
                onOpenTicket={(id, dot) => {
                  const idea = ideas.find((i) => dot.startsWith(`${i.id}/`));
                  leftFrom = { dot, projectId: idea?.projectId ?? null };
                  onOpenTicket(id);
                }}
              />
            )}
            {inList && bucket && (
              <div className="is-foot">
                {ideas.length > 0 && <ReadinessLegend />}
                <span className="is-grow" />
                <span>
                  {stage === 'archived' ? `${bucket.stages.archived} archived` : countLine(bucket.active, inboxHere)}
                  {/* a search of the active ideas also lists archived ones, which are not among those counted */}
                  {stage === 'active' && archivedShown > 0 && ` · ${archivedShown} archived in these results`}
                </span>
              </div>
            )}
          </div>
        )}
        {askOpen && (
          <AskPanel
            // a new scope starts a new conversation: answers of one project do not sit under another
            key={scope.scope === 'project' ? scope.projectId : scope.scope}
            projectId={scope.scope === 'project' ? scope.projectId : undefined}
            scope={scope.scope}
            onClose={() => {
              setAskOpen(false);
              // the focus goes back to the button that opened the panel
              document.querySelector<HTMLElement>('[data-testid="ask-button"]')?.focus();
            }}
            onOpenTicket={onOpenTicket}
            onOpenIdea={(id) => {
              setAskOpen(false);
              setOpenId(id);
            }}
            onOpenSettings={onOpenSettings}
          />
        )}
      </div>
      {moves.dialogs}
      {promoting && (
        <PromoteDialog
          idea={promoting}
          projects={projects}
          onClose={() => setPromoting(null)}
          onOpenTicket={onOpenTicket}
          onPromoted={() => setPromoting(null)}
          onTestFirst={() => {
            setPromoting(null);
            setTestFirst(promoting.id);
            setOpenId(promoting.id);
          }}
        />
      )}
    </div>
  );
}
