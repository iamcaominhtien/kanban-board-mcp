import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useHasOutsideAi } from '../api/outsideAis';
import { useOpenQuestions } from '../api/questions';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  defaultDropAnimationSideEffects,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import type { DragEndEvent, DragStartEvent, DropAnimation } from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import type { Column as ColumnType, IssueType, Member, Priority, Status, Ticket } from '../types';
import type { ActivityFilterState, TicketActivityRecency } from '../utils/activityFilter';
import { Column } from './Column';
import { FilterBar } from './FilterBar';
import { ListView } from './ListView';
import { TimelineView } from './TimelineView';
import { DocsSpace } from './docs/DocsSpace';
import { CanvasesDirectory } from './workspace/CanvasesDirectory';
import { openInNewWindow } from './workspace/workspaceWindow';
import { useCanvas } from './canvas/CanvasContext';
import { DocsPoppedOut } from './docs/DocsPoppedOut';
import { PopOutIcon } from './docs/DocsWindowIcons';
import { useDocsWindowHost } from './docs/useDocsWindow';
import { useToast } from './Toast';
import { AiTeamView } from './aiteam/AiTeamView';
import { useAiOverview } from '../api/ai';
import { SchedulesTab } from './schedules/SchedulesTab';
import { CalendarIcon } from './schedules/schedulesUi';
import { useScheduleList } from '../api/schedules';
import { TicketCard } from './TicketCard';
import { ParentGroupLinks } from './ParentGroupLinks';
import { StoryLanes, readGroupByStory, statusOfDropId, writeGroupByStory } from './StoryLanes';
import styles from './Board.module.css';
import { DOCS_PHONE_BELOW, useNarrowWindow } from '../hooks/useDocsLayout';
import loadingStyles from './AppLoading.module.css';

const COLUMNS: ColumnType[] = [
  { id: 'backlog', label: 'Backlog', accentColor: 'var(--color-backlog)' },
  { id: 'todo', label: 'To Do', accentColor: 'var(--color-todo)' },
  { id: 'in-progress', label: 'In Progress', accentColor: 'var(--color-inprogress)' },
  { id: 'review', label: 'Review', accentColor: 'var(--color-review)' },
  { id: 'testing', label: 'Testing', accentColor: 'var(--color-testing)' },
  { id: 'done', label: 'Done', accentColor: 'var(--color-done)' },
];

interface BoardProps {
  tickets: Ticket[];
  allTickets: Ticket[];
  onDragEnd: (ticketId: string, newStatus: Status) => void;
  onNewTicket: () => void;
  onCardClick: (ticket: Ticket) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  activeType?: IssueType | 'all';
  onTypeChange?: (t: IssueType | 'all') => void;
  activePriority: Priority | 'all';
  onPriorityChange: (p: Priority | 'all') => void;
  projectName: string;
  projectId?: string;
  viewMode: 'board' | 'list' | 'timeline' | 'docs' | 'canvases' | 'schedules' | 'ai_team';
  onViewModeChange: (v: 'board' | 'list' | 'timeline' | 'docs' | 'canvases' | 'schedules' | 'ai_team') => void;
  /** AI Team view: open an AI member's page (fix its connection) and a Docs page. */
  onOpenAiMember?: (memberId: string) => void;
  onOpenDocsPage?: (pageId: string) => void;
  /** Called with true while a Docs page reads in focus (no app chrome: the app hides its sidebar too). */
  onDocsFocusChange?: (on: boolean) => void;
  /** Docs view: a page to open (from a ticket's linked docs or a ?docs= link). */
  docsRequestedPageId?: string | null;
  onDocsRequestHandled?: () => void;
  /** Docs view: opens the project sidebar where the app hides it (narrow windows); no menu button without it. */
  onOpenSidebar?: () => void;
  /** Docs view: opens Settings (Docs turned off). */
  onOpenSettings?: () => void;
  members?: Member[];
  activeAssignee?: string | 'all';
  onAssigneeChange?: (id: string | 'all') => void;
  activityFilter?: ActivityFilterState;
  onActivityFilterChange?: (next: ActivityFilterState) => void;
  hiddenByActivityCount?: number;
  getActivityRecency?: (ticket: Ticket) => TicketActivityRecency | null;
  /** Lane count changes shown beside the count pill for a few seconds (a reopen: +1 / −1 was N). */
  countDeltas?: Partial<Record<Status, number>>;
  /** 'projects': project list still loading (placeholders); 'tickets': real shell, skeleton cards. */
  loadState?: 'projects' | 'tickets';
  /** While tickets load: the lane counts by status, shown on the lane headers in place of the skeleton pill (AL-1). */
  loadingCounts?: Record<string, number>;
  /** Replaces the lanes (e.g. the "couldn't load" panel). */
  lanesOverride?: ReactNode;
  /** Content of the reserved status row at the top right (the loading pill). */
  statusSlot?: ReactNode;
  /** A notice shown over the board under the filter bar (the blocked-drag confirmation, Main Board 4). */
  boardNotice?: ReactNode;
  /** Extra controls at the left of the view switcher (Board health, Ask AI, the bell). */
  headerExtra?: ReactNode;
  /** Controls in the right action group, next to New Ticket (“Pause all AI” / “AI paused | Resume…”). */
  headerActions?: ReactNode;
  /** A banner under the top bar that pushes the page down (the AI paused banner). */
  topBanner?: ReactNode;
  filterReopened?: boolean;
  onFilterReopenedChange?: (val: boolean) => void;
  filterPending?: boolean;
  onFilterPendingChange?: (val: boolean) => void;
  hidePending?: boolean;
  onHidePendingChange?: (val: boolean) => void;
  reopenedCount?: number;
  pendingCount?: number;
  totalReopens30d?: number;
  waitingOnTicketsCount?: number;
  waitingOnPersonsCount?: number;
  fromIdeaCount?: number;
  filterFromIdea?: boolean;
  onFilterFromIdeaChange?: (val: boolean) => void;
  onReopen?: (ticket: Ticket) => void;
  onPending?: (ticket: Ticket) => void;
  onResume?: (ticket: Ticket) => void;
  onDelete?: (ticket: Ticket) => void;
}

const SKELETON_COUNTS = [2, 2, 1, 1, 1, 1];

/** Drop: a small overshoot (105 %), then the card eases to rest in 220 ms (Drag & Drop 1, "Dropped"). */
const DROP_ANIMATION: DropAnimation = {
  duration: 220,
  easing: 'cubic-bezier(.4,0,.2,1)',
  keyframes: ({ transform: { initial, final } }) => [
    { transform: CSS.Transform.toString(initial) },
    { transform: CSS.Transform.toString({ ...final, scaleX: 1.05, scaleY: 1.05 }), offset: 0.55 },
    { transform: CSS.Transform.toString(final) },
  ],
  sideEffects: defaultDropAnimationSideEffects({ styles: { active: { opacity: '0.75' } } }),
};

const VALID_STATUSES = new Set<string>(['backlog', 'todo', 'in-progress', 'review', 'testing', 'done']);

/**
 * Kanban board with drag-and-drop columns.
 */
export function Board({
  tickets,
  allTickets,
  onDragEnd,
  onNewTicket,
  onCardClick,
  searchQuery,
  onSearchChange,
  activeType = 'all',
  onTypeChange,
  activePriority,
  onPriorityChange,
  projectName,
  projectId,
  viewMode,
  onViewModeChange,
  docsRequestedPageId,
  onDocsRequestHandled,
  onOpenSidebar,
  onOpenSettings,
  onOpenAiMember,
  onOpenDocsPage,
  onDocsFocusChange,
  members = [],
  activeAssignee = 'all',
  onAssigneeChange,
  activityFilter,
  onActivityFilterChange,
  hiddenByActivityCount,
  getActivityRecency,
  loadState,
  loadingCounts,
  countDeltas,
  lanesOverride,
  statusSlot,
  boardNotice,
  headerExtra,
  headerActions,
  topBanner,
  filterReopened,
  onFilterReopenedChange,
  filterPending,
  onFilterPendingChange,
  hidePending,
  onHidePendingChange,
  reopenedCount,
  pendingCount,
  fromIdeaCount,
  filterFromIdea,
  onFilterFromIdeaChange,
  totalReopens30d,
  waitingOnTicketsCount,
  waitingOnPersonsCount,
  onReopen,
  onPending,
  onResume,
  onDelete,
}: BoardProps) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }));
  const toast = useToast();
  const canvasApi = useCanvas();
  const openTicketById = (id: string) => {
    const t = allTickets.find((x) => x.id === id);
    if (t) onCardClick(t);
  };
  // Docs in a window of its own (#268): the board knows it is out, takes it back, and sends it pages to show
  const docsWindow = useDocsWindowHost(
    projectId ?? '',
    (pageId) => (pageId ? onOpenDocsPage?.(pageId) : onViewModeChange('docs')),
    openTicketById,
  );
  const { popped: docsPopped, openPage: showInDocsWindow } = docsWindow;
  useEffect(() => {
    // a page opened from a ticket or a link while Docs is in its own window goes to that window
    if (docsPopped && docsRequestedPageId) {
      showInDocsWindow(docsRequestedPageId);
      onDocsRequestHandled?.();
    }
  }, [docsPopped, docsRequestedPageId, showInDocsWindow, onDocsRequestHandled]);
  // editing a page on a tablet or a phone: the app bar and the view tabs hide so the page gets the screen
  const [docsImmersive, setDocsImmersive] = useState(false);
  // a Docs page reading in focus (Reader 1, 4 and the phone frames) has no app chrome at all
  const [docsFocus, setDocsFocus] = useState(false);
  const focusRef = useRef(onDocsFocusChange);
  focusRef.current = onDocsFocusChange;
  const docsFocusOn = viewMode === 'docs' && docsFocus;
  useEffect(() => {
    focusRef.current?.(docsFocusOn);
  }, [docsFocusOn]);
  const hideBar = viewMode === 'docs' && (docsImmersive || docsFocus);
  // Docs on a phone-sized window: the app's header folds to the boards' 52 px bar and the tabs to a strip
  const docsPhone = useNarrowWindow(DOCS_PHONE_BELOW) && viewMode === 'docs';
  const [activeTicketId, setActiveTicketId] = useState<string | null>(null);
  // The lifted card keeps the footprint of the card it was picked from (Drag & Drop 1, comp-1 DD-1)
  const [activeWidth, setActiveWidth] = useState<number | null>(null);
  // The target slot takes the lifted card's height, as the source ghost does (Drag & Drop 2)
  const [activeHeight, setActiveHeight] = useState<number | null>(null);
  // Group by Story: off until someone turns it on, remembered per person
  const [groupByStory, setGroupByStory] = useState(readGroupByStory);
  const toggleGroupByStory = (on: boolean) => {
    setGroupByStory(on);
    writeGroupByStory(on);
  };
  const activeTicket = allTickets.find((t) => t.id === activeTicketId) ?? null;
  const dragKind: 'reopen' | 'pending' | null = !activeTicket
    ? null
    : activeTicket.status === 'done' || activeTicket.status === 'wont_do'
      ? 'reopen'
      : activeTicket.pending
        ? 'pending'
        : null;
  const memberMap = new Map(members.map((m) => [m.id, m]));

  // Sub-task Grouping 1 (comp-1 BG-1): pointing at a parent (or focusing it) shows its group: a ring on it and its
  // sub-tickets, and connectors to them. A click still opens the ticket at once, as it always did.
  const columnsRef = useRef<HTMLDivElement>(null);
  const [selectedParentId, setSelectedParentId] = useState<string | null>(null);
  const childrenOf = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const t of allTickets) {
      if (!t.parentId) continue;
      map.set(t.parentId, [...(map.get(t.parentId) ?? []), t.id]);
    }
    return map;
  }, [allTickets]);
  const selectedChildIds = useMemo(
    () =>
      selectedParentId ? (childrenOf.get(selectedParentId) ?? []).filter((id) => tickets.some((t) => t.id === id)) : [],
    [selectedParentId, childrenOf, tickets],
  );
  const selectedGroup = useMemo(
    () => (selectedParentId && selectedChildIds.length ? new Set([selectedParentId, ...selectedChildIds]) : null),
    [selectedParentId, selectedChildIds],
  );
  /** The parent card under the pointer or the focus, if any (a story card is not a group). */
  function showGroupFor(target: EventTarget | null) {
    if (activeTicketId) return setSelectedParentId(null);
    const id = (target as HTMLElement | null)?.closest?.('[data-ticket-id]')?.getAttribute('data-ticket-id') ?? null;
    const t = id ? tickets.find((x) => x.id === id) : undefined;
    const isParent = !!t && t.type !== 'story' && (childrenOf.get(t.id)?.length ?? 0) > 0;
    setSelectedParentId(isParent ? t!.id : null);
  }
  function handleBoardCardClick(t: Ticket) {
    setSelectedParentId(null);
    onCardClick(t);
  }
  function handleBoardCardOpen(t: Ticket) {
    setSelectedParentId(null);
    onCardClick(t);
  }
  // Schedules that will run in the next 24 hours (badge on the tab)
  const { data: scheduleList } = useScheduleList(projectId ?? '');
  // The AI Team view exists for a project with AI members; its badge counts what waits for a person
  const hasAiTeam = members.some((m) => m.kind === 'ai');
  const teamOverview = useAiOverview(hasAiTeam ? (projectId ?? '') : '');
  // a project with no team still has the page once an AI from outside has called: it lists it
  const hasOutsideAi = useHasOutsideAi(projectId ?? '');
  // its open questions have no run, so they are counted here; the page stays reachable while one is open
  const openQuestions = useOpenQuestions(projectId ?? '').data;
  const askedFromOutside = Array.isArray(openQuestions)
    ? openQuestions.filter((q) => q.asker.kind === 'outside' && q.state === 'open').length
    : 0;
  const waitingForYou = (teamOverview.data?.runs.needsInput ?? 0) + askedFromOutside;

  function handleDragStart(event: DragStartEvent) {
    setSelectedParentId(null);
    setActiveTicketId(event.active.id as string);
    setActiveWidth(event.active.rect.current.initial?.width ?? null);
    setActiveHeight(event.active.rect.current.initial?.height ?? null);
  }

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    // A lane cell of the board grouped by Story is `lane:<lane>:<status>`
    const status = over ? statusOfDropId(String(over.id)) : '';
    if (!over || !VALID_STATUSES.has(status)) {
      setActiveTicketId(null);
      return;
    }
    setActiveTicketId(null);
    onDragEnd(active.id as string, status as Status);
  }

  const viewTabs = (
    <div className={styles.viewSwitcher}>
      <button
        type="button"
        className={`${styles.viewBtn} ${viewMode === 'board' ? styles.viewBtnActive : ''}`}
        onClick={() => onViewModeChange('board')}
      >
        Board
      </button>
      <button
        type="button"
        className={`${styles.viewBtn} ${viewMode === 'list' ? styles.viewBtnActive : ''}`}
        onClick={() => onViewModeChange('list')}
      >
        List
      </button>
      <button
        type="button"
        className={`${styles.viewBtn} ${viewMode === 'timeline' ? styles.viewBtnActive : ''}`}
        onClick={() => onViewModeChange('timeline')}
      >
        Timeline
      </button>
      <button
        type="button"
        className={`${styles.viewBtn} ${viewMode === 'docs' ? styles.viewBtnActive : ''}`}
        onClick={() => onViewModeChange('docs')}
        data-testid="view-docs"
        title={docsWindow.popped ? 'Docs is open in its own window' : undefined}
        style={docsWindow.popped ? { display: 'inline-flex', alignItems: 'center', gap: 6 } : undefined}
      >
        Docs
        {docsWindow.popped && <PopOutIcon size={12} />}
      </button>
      <button
        type="button"
        className={`${styles.viewBtn} ${viewMode === 'canvases' ? styles.viewBtnActive : ''}`}
        onClick={() => onViewModeChange('canvases')}
        data-testid="view-canvases"
      >
        Canvases
      </button>
      {(hasAiTeam || hasOutsideAi || askedFromOutside > 0) && (
        <button
          type="button"
          className={`${styles.viewBtn} ${viewMode === 'ai_team' ? styles.viewBtnActive : ''}`}
          onClick={() => onViewModeChange('ai_team')}
          data-testid="view-ai-team"
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
        >
          <svg
            width="13"
            height="13"
            viewBox="0 0 24 24"
            fill="none"
            stroke="#7C5CD6"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" />
          </svg>
          AI Team
          {waitingForYou > 0 && (
            <span
              data-testid="ai-team-badge"
              title="Things waiting for you"
              style={{
                fontFamily: "'JetBrains Mono', monospace",
                fontSize: 10.5,
                fontWeight: 700,
                color: '#253D2C',
                background: '#E8B93A',
                padding: '0 5px',
                borderRadius: 999,
              }}
            >
              {waitingForYou}
            </span>
          )}
        </button>
      )}
      <button
        type="button"
        className={`${styles.viewBtn} ${viewMode === 'schedules' ? styles.viewBtnActive : ''}`}
        onClick={() => onViewModeChange('schedules')}
        data-testid="view-schedules"
        title="Count = schedules that will run in the next 24 hours"
        style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
      >
        <CalendarIcon size={13} />
        Schedules
        {scheduleList && (
          <span
            data-testid="schedules-badge"
            style={{
              fontFamily: "'JetBrains Mono', monospace",
              fontSize: 10,
              fontWeight: 700,
              color: '#2E6F40',
              background: '#DCEEE1',
              padding: '1px 6px',
              borderRadius: 999,
            }}
          >
            {scheduleList.next24H}
          </span>
        )}
      </button>
    </div>
  );

  return (
    <DndContext sensors={sensors} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
      <div
        className={`${styles.board}${docsPhone ? ` ${styles.boardDocsPhone}` : viewMode === 'docs' ? ` ${styles.boardDocs}` : ''}`}
        aria-busy={loadState ? true : undefined}
      >
        {docsPhone && !hideBar && (
          // Docs on a phone (Shell A 3): one 52 px bar (menu, project, search, +) over a 44 px strip of the view tabs
          <>
            <div className={styles.phoneBar} data-testid="docs-phone-bar">
              {onOpenSidebar && (
                <button
                  type="button"
                  className={styles.phoneBarBtn}
                  aria-label="Open the project sidebar"
                  onClick={onOpenSidebar}
                >
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    aria-hidden="true"
                  >
                    <path d="M4 7h16M4 12h16M4 17h16" />
                  </svg>
                </button>
              )}
              <h1 className={styles.phoneBarTitle} title={projectName}>
                {projectName}
              </h1>
              <button
                type="button"
                className={styles.phoneBarBtn}
                aria-label="Search pages"
                onClick={() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }))}
              >
                <svg
                  width="19"
                  height="19"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <circle cx="11" cy="11" r="6" />
                  <path d="M20 20l-4-4" />
                </svg>
              </button>
              <button
                type="button"
                className={`${styles.phoneBarBtn} ${styles.phoneBarNew}`}
                aria-label="New Ticket"
                onClick={onNewTicket}
                disabled={!!loadState}
              >
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M12 5v14M5 12h14" />
                </svg>
              </button>
            </div>
            <div className={styles.phoneTabs}>{viewTabs}</div>
          </>
        )}
        <div className={styles.statusRow} style={hideBar || docsPhone ? { display: 'none' } : undefined}>
          {statusSlot}
        </div>
        <div className={styles.topBar} style={hideBar || docsPhone ? { display: 'none' } : undefined}>
          {loadState === 'projects' ? (
            <h1 className={styles.title} aria-label="Loading project">
              <span
                className={`${loadingStyles.skel} ${loadingStyles.skelTitle}`}
                style={{ display: 'block' }}
                aria-hidden="true"
              />
            </h1>
          ) : (
            <h1 className={styles.title} title={projectName}>
              {projectName}
            </h1>
          )}
          <div className={styles.topBarRight}>
            {headerExtra}
            {!docsPhone && viewTabs}
            {headerActions}
            <button type="button" className={styles.newButton} onClick={onNewTicket} disabled={!!loadState}>
              <svg
                width="12"
                height="12"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
                style={{ display: 'block', flexShrink: 0 }}
              >
                <path d="M12 5v14M5 12h14" />
              </svg>
              <span>New Ticket</span>
            </button>
          </div>
        </div>

        {topBanner}

        {/* AL-1: dimmed while the tickets load, as drawn; still usable, so a search can be typed during the load */}
        <div style={loadState === 'projects' || loadState === 'tickets' ? { opacity: 0.55 } : undefined}>
          {viewMode !== 'docs' && viewMode !== 'schedules' && viewMode !== 'ai_team' && (
            <FilterBar
              searchQuery={searchQuery}
              onSearchChange={onSearchChange}
              activeType={activeType}
              onTypeChange={onTypeChange}
              activePriority={activePriority}
              onPriorityChange={onPriorityChange}
              members={members}
              activeAssignee={activeAssignee}
              onAssigneeChange={onAssigneeChange ?? (() => {})}
              activityFilter={activityFilter}
              onActivityFilterChange={onActivityFilterChange}
              hiddenByActivityCount={hiddenByActivityCount}
              filterReopened={filterReopened}
              onFilterReopenedChange={onFilterReopenedChange}
              filterPending={filterPending}
              onFilterPendingChange={onFilterPendingChange}
              hidePending={hidePending}
              onHidePendingChange={onHidePendingChange}
              reopenedCount={reopenedCount}
              pendingCount={pendingCount}
              totalReopens30d={totalReopens30d}
              waitingOnTicketsCount={waitingOnTicketsCount}
              waitingOnPersonsCount={waitingOnPersonsCount}
              fromIdeaCount={fromIdeaCount}
              filterFromIdea={filterFromIdea}
              onFilterFromIdeaChange={onFilterFromIdeaChange}
              groupByStory={viewMode === 'board' ? groupByStory : undefined}
              onGroupByStoryChange={toggleGroupByStory}
            />
          )}
        </div>

        {boardNotice && (
          <div className={styles.noticeAnchor}>
            <div className={styles.notice}>{boardNotice}</div>
          </div>
        )}

        {viewMode === 'docs' && projectId && !loadState && docsWindow.popped ? (
          <DocsPoppedOut
            projectId={projectId}
            projectName={projectName}
            pageId={docsWindow.popped.pageId}
            onFocus={docsWindow.focus}
            onDockBack={docsWindow.dockBack}
          />
        ) : viewMode === 'docs' && projectId && !loadState ? (
          <DocsSpace
            projectId={projectId}
            projectName={projectName}
            requestedPageId={docsRequestedPageId}
            onRequestHandled={onDocsRequestHandled}
            onOpenSettings={onOpenSettings}
            onBack={() => onViewModeChange('board')}
            onOpenTicket={openTicketById}
            onOpenSidebar={onOpenSidebar}
            onImmersiveChange={setDocsImmersive}
            onFocusChange={setDocsFocus}
            onPopOut={(pageId) => {
              if (!openInNewWindow({ kind: 'doc', projectId, pageId, title: projectName })) {
                toast.error('The window was blocked', 'Allow pop-ups for the board, then try again.');
              }
            }}
          />
        ) : viewMode === 'canvases' && !loadState ? (
          <CanvasesDirectory
            initialProjectId={projectId}
            onOpenCanvas={(item) =>
              void canvasApi.openCanvas({
                ownerKind: item.ownerKind,
                ownerId: item.ownerId,
                canvasId: item.id,
                title: item.title,
              })
            }
          />
        ) : viewMode === 'ai_team' && projectId && !loadState ? (
          <AiTeamView
            projectId={projectId}
            projectName={projectName}
            onOpenTicket={(id) => {
              const t = allTickets.find((x) => x.id === id);
              if (t) onCardClick(t);
            }}
            onOpenMember={(id) => onOpenAiMember?.(id)}
          />
        ) : viewMode === 'schedules' && projectId && !loadState ? (
          <SchedulesTab projectId={projectId} tickets={allTickets} />
        ) : lanesOverride ? (
          <div className={styles.columns}>{lanesOverride}</div>
        ) : loadState === 'projects' ? (
          <div className={styles.columns} aria-hidden="true">
            {COLUMNS.map((col) => (
              <div key={col.id} className={loadingStyles.ghostLane} />
            ))}
          </div>
        ) : loadState === 'tickets' ? (
          <div className={styles.columns}>
            {COLUMNS.map((col, i) => (
              <Column
                key={col.id}
                column={col}
                tickets={[]}
                onCardClick={onCardClick}
                memberMap={memberMap}
                skeletonCards={SKELETON_COUNTS[i]}
                loadingCount={loadingCounts ? (loadingCounts[col.id] ?? 0) : undefined}
              />
            ))}
          </div>
        ) : viewMode === 'list' ? (
          <ListView
            tickets={tickets}
            members={members}
            onCardClick={onCardClick}
            getActivityRecency={getActivityRecency}
          />
        ) : viewMode === 'timeline' ? (
          <TimelineView tickets={tickets} projectId={projectId ?? ''} onCardClick={onCardClick} members={members} />
        ) : groupByStory ? (
          <StoryLanes
            columns={COLUMNS}
            tickets={tickets}
            allTickets={allTickets}
            onCardClick={onCardClick}
            memberMap={memberMap}
            onReopen={onReopen}
            onPending={onPending}
            onResume={onResume}
            onDelete={onDelete}
            getActivityRecency={getActivityRecency}
          />
        ) : (
          <div
            ref={columnsRef}
            className={styles.columns}
            onMouseOver={(e) => showGroupFor(e.target)}
            onMouseLeave={() => setSelectedParentId(null)}
            onFocus={(e) => showGroupFor(e.target)}
            onBlur={() => setSelectedParentId(null)}
          >
            {selectedGroup && selectedParentId && (
              <ParentGroupLinks
                containerRef={columnsRef}
                parentId={selectedParentId}
                childIds={selectedChildIds}
                version={tickets}
              />
            )}
            {COLUMNS.map((col) => {
              const colTickets = tickets.filter((t) => t.status === col.id);
              return (
                <Column
                  key={col.id}
                  column={col}
                  tickets={colTickets}
                  allTickets={allTickets}
                  onCardClick={handleBoardCardClick}
                  onCardOpen={handleBoardCardOpen}
                  selectedGroup={selectedGroup}
                  memberMap={memberMap}
                  onReopen={onReopen}
                  onPending={onPending}
                  onResume={onResume}
                  onDelete={onDelete}
                  dragKind={dragKind}
                  dropSlotHeight={activeHeight}
                  countDelta={countDeltas?.[col.id as Status]}
                  getActivityRecency={getActivityRecency}
                />
              );
            })}
          </div>
        )}
      </div>

      <DragOverlay dropAnimation={DROP_ANIMATION}>
        {activeTicket ? (
          <div style={{ pointerEvents: 'none', width: activeWidth ?? 188, position: 'relative' }}>
            {dragKind && (
              <span className={dragKind === 'reopen' ? styles.dragLabelReopen : styles.dragLabelPending}>
                {dragKind === 'reopen' ? 'Reopen' : 'Still pending'}
              </span>
            )}
            <TicketCard
              ticket={activeTicket}
              memberMap={memberMap}
              isDragging={true}
              activityRecency={getActivityRecency?.(activeTicket)}
            />
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
