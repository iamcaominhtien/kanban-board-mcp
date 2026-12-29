import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Board } from './components/Board';
import { IdeaSpace, carryScope } from './components/ideas/IdeaSpace';
import { IdeaCaptureProvider } from './components/ideas/IdeaCapture';
import { IdeaLinksProvider } from './components/ideas/ideaLinks';
import { LEFT_ASK_EVENT } from './components/ideas/askMemory';
import { BackToAsk } from './components/ideas/BackToAsk';
import { OPEN_SOURCE_EVENT, revealSource } from './components/ideas/ideaSource';
import { useIdeaCounts } from './api/ideas';
import { MembersPanel } from './components/MembersPanel';
import { ProjectSidebar } from './components/ProjectSidebar';
import { SettingsPage, type SettingsTarget } from './components/settings/SettingsPage';
import { isSettingsPageId, type SettingsPageId } from './components/settings/settingsIndex';
import { TicketModal } from './components/TicketModal';
import { USE_GO } from './components/ai/release/releaseLogic';
import { releaseApi, releaseKeys } from './api/aiReleases';
import { OPEN_NEEDS_YOU_EVENT, OPEN_RUN_EVENT } from './components/aiteam/runLink';
import { OPEN_TIMELINE_EVENT } from './components/aiteam/timelineLink';
import { OPEN_SETTINGS_EVENT } from './components/aiteam/settingsLink';
import { RecycleBin } from './components/RecycleBin';
import { useProjects, useCreateProject, useDeleteProject, useUpdateProject } from './api/projects';
import { useMembers } from './api/members';
import {
  useFreshTicket,
  useTickets,
  useLaneCounts,
  getTicket,
  useCreateTicket,
  useDeleteTicket,
  useUpdateTicketStatus,
  useWontDoTickets,
  useRestoreTicket,
} from './api/tickets';
import { ReopenDialog } from './components/ReopenDialog';
import { SetPendingDialog } from './components/SetPendingDialog';
import { ResumeDialog } from './components/ResumeDialog';
import { ReopenDropPopover } from './components/ReopenDropPopover';
import { PendingCloseConfirm } from './components/PendingCloseConfirm';
import { pendingTarget, STATUS_NAMES, useMarkerActions } from './hooks/useMarkerActions';
import { useSSEInvalidation } from './hooks/useSSEInvalidation';
import { useBackendStatus } from './hooks/useBackendStatus';
import { useTheme } from './hooks/useTheme';
import { DOCS_SIDEBAR_DRAWER_BELOW, useNarrowWindow } from './hooks/useDocsLayout';
import { extractError } from './api/extractError';
import { useToast } from './components/Toast';
import { LoadingPill } from './components/LoadingPill';
import { LoadError } from './components/LoadError';
import { FirstRun } from './components/FirstRun';
import { useLoadingPill } from './hooks/useLoadingPill';
import { Splash } from './components/Splash';
import {
  getTicketActivityRecency,
  matchesActivityFilter,
  readActivityFilter,
  writeActivityFilter,
  type ActivityFilterState,
} from './utils/activityFilter';
import { UpdateNotice } from './components/UpdateNotice';
import { DesktopMenuHost, type MenuView } from './components/desktop/DesktopMenuHost';
import { showColumn, takeAsked, type HomeAction } from './home/actions';
import { doFromHome, openCard } from './home/fromHome';
import { emitAppCommand } from './utils/appCommands';
import { HomeBoardAi } from './components/assist/HomeBoardAi';
import { aiKeys, useAiBoard, useAiSettings, useAiTeams, aiApi, type AiBoardData } from './api/ai';
import { AiBoardContext, type AiBoardState } from './components/ai/aiUi';
import { AiMembersPage } from './components/ai/AiMembersPage';
import { OPEN_DOC_EVENT } from './utils/openDoc';
import { AiPausedBanner, PauseAllButton } from './components/ai/AiDialogs';
import { DragConfirm } from './components/ai/DragConfirm';
import { AiHoverHost } from './components/ai/MentionPill';
import type { BoardRun } from './types/ai';
import type { DocsPage } from './types/docs';
import type { IdeaSourceRef } from './types/idea';
import { openIdeaBefore } from './components/ideas/openIdeaMemory';
import { client } from './api/client';
import { AssistProvider, useAssist, useAssistShortcut } from './components/assist/AssistContext';
import { AssistDock } from './components/assist/AssistDock';
import { AskAiButton, BoardHealthChip } from './components/assist/AssistEntry';
import { KeepAwakeChip } from './components/ai/power/KeepAwakeChip';
import { BoardHealthPanel, BoardHealthToast, InsightChipsProvider } from './components/assist/BoardHealth';
import { useAssistState, useInsightChips } from './api/assist';
import {
  NotificationBellButton,
  NotificationsHost,
  requestOpenNotifications,
  NotificationsPageView,
} from './components/notifications/NotificationsHost';
import { notificationsApi, useNotificationCounts } from './api/notifications';
import { SchedulesProvider } from './components/schedules/SchedulesContext';
import type { IssueType, Priority, Status, Ticket, Project, Member } from './types';
import { LineIcon } from './components/ui/LineIcon';

const EMPTY_PROJECTS: Project[] = [];
const EMPTY_TICKETS: Ticket[] = [];
const EMPTY_MEMBERS: Member[] = [];

/** ⌘J, the Board health panel and its toast (they read the dock's shared state). */
function AssistOverlays() {
  const ctx = useAssist();
  useAssistShortcut(true);
  if (!ctx?.projectId) return null;
  return (
    <>
      {ctx.healthOpen && <BoardHealthPanel onClose={() => ctx.setHealthOpen(false)} />}
      <BoardHealthToast />
    </>
  );
}

/** Sidebar "Ask AI" with the unseen-insight badge; hidden when chat is turned off. */
function useAskAiNav(projectId: string | null) {
  const ctx = useAssist();
  const st = useAssistState(projectId);
  // When the state cannot load the entry stays, so the dock can say what went wrong instead of AI just vanishing
  if (!ctx || (!st.data && !st.isError)) return null;
  const chat = st.data?.features.find((f) => f.key === 'chat');
  if (chat && !chat.on) return null;
  return { onClick: ctx.toggle, unseen: st.data?.unseenInsights ?? 0, active: ctx.open };
}

/** The sidebar, given the Ask AI entry from the dock's state. */
function SidebarWithAssist(props: Omit<Parameters<typeof ProjectSidebar>[0], 'askAi'> & { projectId: string | null }) {
  const { projectId, ...rest } = props;
  const askAi = useAskAiNav(projectId);
  const counts = useNotificationCounts();
  const notifications = { onClick: () => requestOpenNotifications('page'), needs: counts.data?.needs ?? 0 };
  return <ProjectSidebar {...rest} askAi={askAi} notifications={notifications} />;
}

/**
 * The AI state and the schedule layers (editor, detail) for everything under them. The runs of the board are read
 * here, not in App: a running AI moves them every few seconds, and only what reads them should render again, not the
 * whole app (typing a comment lagged while an AI ran).
 */
function BoardProviders({
  ai,
  schedules,
  ideas,
  children,
}: {
  ai: Omit<AiBoardState, 'runsByTicket'>;
  schedules: Omit<Parameters<typeof SchedulesProvider>[0], 'children'>;
  /** Idea Space: Quick add (Alt+N, "Make idea") and the links from tickets to their idea. */
  ideas: {
    projectId: string | null;
    openIdea: (id: string, tab?: string) => void;
    openTicket: (ticketId: string) => void;
  };
  children: ReactNode;
}) {
  const aiBoard = useAiBoard(ai.projectId);
  const value = useMemo<AiBoardState>(
    () => ({ ...ai, runsByTicket: new Map(Object.entries(aiBoard.data?.tickets ?? {})) }),
    [ai, aiBoard.data],
  );
  return (
    <AiBoardContext.Provider value={value}>
      <SchedulesProvider {...schedules}>
        <IdeaLinksProvider value={{ openIdea: ideas.openIdea, openTicket: ideas.openTicket }}>
          <IdeaCaptureProvider projectId={ideas.projectId} onOpenIdea={ideas.openIdea}>
            {children}
          </IdeaCaptureProvider>
        </IdeaLinksProvider>
      </SchedulesProvider>
    </AiBoardContext.Provider>
  );
}

/** The project the source of an idea is in, and whether the comment it names is gone. */
async function locateSource(id: string, onDoc: boolean, anchor?: string | null) {
  if (onDoc) return { project: (await client.get<DocsPage>(`/docs/pages/${id}`)).data.projectId, commentGone: false };
  const ticket = await getTicket(id);
  const commentGone = !!anchor && !(ticket.comments ?? []).some((c) => `comment-${c.id}` === anchor);
  return { project: ticket.projectId, commentGone };
}

/** Puts `hash` in the address without a step in the history. */
function setUrlHash(hash: string) {
  const url = new URL(window.location.href);
  url.hash = hash;
  window.history.replaceState({}, '', url.toString());
}

/** Application shell: project sidebar, board / list / timeline / Docs views and modals. */
export default function App() {
  useSSEInvalidation();
  const { status: backendStatus, errorMessage: backendError, retry: retryBackend } = useBackendStatus();
  const projectsQuery = useProjects();
  const { data: apiProjects = EMPTY_PROJECTS, isLoading: projectsLoading } = projectsQuery;
  const createProjectMutation = useCreateProject();
  const deleteProjectMutation = useDeleteProject();
  const updateProjectMutation = useUpdateProject();

  const { theme, toggleTheme } = useTheme();
  const [selectedProjectId, setCurrentProjectId] = useState<string>(
    () => new URLSearchParams(window.location.search).get('proj') ?? localStorage.getItem('activeProjectId') ?? '',
  );
  // The project the board shows. Nothing asks for a project's data before the list is loaded, and an id from the URL
  // or localStorage that is not in the list (the project was deleted) gives way to the first project, or to none:
  // otherwise every query of the board would ask for a project that no longer exists. The id is the list's own, so
  // nothing the URL holds is stored or asked for.
  const projectsLoaded = projectsQuery.data !== undefined;
  const currentProjectId = !projectsLoaded
    ? ''
    : (apiProjects.find((p) => p.id === selectedProjectId)?.id ?? apiProjects[0]?.id ?? '');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeType, setActiveType] = useState<IssueType | 'all'>('all');
  const [activePriority, setActivePriority] = useState<Priority | 'all'>('all');
  const [viewMode, setViewMode] = useState<
    'board' | 'list' | 'timeline' | 'docs' | 'canvases' | 'schedules' | 'ai_team'
  >(() => {
    const params = new URLSearchParams(window.location.search);
    // a link to Flow (`?aiteam=flow` or the old `?aiteam=timeline`) opens the AI Team page
    return params.has('docs') ? 'docs' : params.has('aiteam') ? 'ai_team' : 'board';
  });
  const [docsRequest, setDocsRequest] = useState<string | null>(() =>
    new URLSearchParams(window.location.search).get('docs'),
  );
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [recycleBinOpen, setRecycleBinOpen] = useState(false);
  // the Recycle Bin row under the Docs page tree (DocsView's OPEN_RECYCLE_BIN_EVENT)
  useEffect(() => {
    const open = () => setRecycleBinOpen(true);
    window.addEventListener('kb:open-recycle-bin', open);
    return () => window.removeEventListener('kb:open-recycle-bin', open);
  }, []);
  const [membersPanelOpen, setMembersPanelOpen] = useState(false);
  // Settings page (null = closed); `?settings=<page>` opens it on that page
  const [settingsTarget, setSettingsTarget] = useState<SettingsTarget | null>(() => {
    const page = new URLSearchParams(window.location.search).get('settings');
    return page === '' || isSettingsPageId(page) ? { page: page || undefined } : null;
  });
  const openSettings = useCallback(() => setSettingsTarget({}), []);
  const [activeAssignee, setActiveAssignee] = useState<string | 'all'>('all');
  const [blockedDragPending, setBlockedDragPending] = useState<{ ticketId: string; newStatus: Status } | null>(null);
  // a reload with an idea open comes back to it
  const [reopen] = useState(() => {
    const query = new URLSearchParams(window.location.search);
    // an address that asks for a page of its own wins
    if (query.has('docs') || query.has('aiteam') || query.has('settings')) return null;
    return openIdeaBefore(query.get('proj') ?? localStorage.getItem('activeProjectId') ?? '');
  });
  const [activeBoard, setActiveBoard] = useState<'main' | 'idea'>(reopen ? 'idea' : 'main');
  // a source of an Ask answer was opened: the way back stays on screen until it is taken or Idea Space is shown
  const [leftAsk, setLeftAsk] = useState(false);
  useEffect(() => {
    const left = () => setLeftAsk(true);
    window.addEventListener(LEFT_ASK_EVENT, left);
    return () => window.removeEventListener(LEFT_ASK_EVENT, left);
  }, []);
  useEffect(() => {
    if (activeBoard === 'idea') setLeftAsk(false);
  }, [activeBoard]);
  // An idea to open on its page (a link from a ticket or a toast)
  const [ideaRequest, setIdeaRequest] = useState<{ id: string; tab?: string } | null>(reopen ? { id: reopen } : null);
  const ideaInbox = useIdeaCounts().data?.totalInbox ?? 0;
  // The card of an AI's ticket was dropped on another column: a dialog asks before its run is cancelled
  const [dragConfirm, setDragConfirm] = useState<{
    run: BoardRun;
    to: string;
    resolve: (move: boolean) => void;
  } | null>(null);

  const { data: members = EMPTY_MEMBERS } = useMembers(currentProjectId ?? '');
  const toast = useToast();
  // AI members page (null = the board); opened from the Members modal, Settings or a ticket
  const [aiPage, setAiPage] = useState<{
    memberId?: string | null;
    add?: boolean;
    tab?: 'accounts';
    key: number;
  } | null>(null);
  const aiTeams = useAiTeams(currentProjectId ?? '');
  const aiSettings = useAiSettings(currentProjectId ?? '');
  const queryClient = useQueryClient();
  const aiState = useMemo<Omit<AiBoardState, 'runsByTicket'>>(
    () => ({
      projectId: currentProjectId ?? '',
      members: new Map((aiTeams.data ?? []).map((m) => [m.id, m])),
      settings: aiSettings.data ?? null,
      openAiPage: (memberId?: string) => setAiPage({ memberId, key: Date.now() }),
      openAiTab: (tab) => setAiPage({ tab: tab === 'accounts' ? 'accounts' : undefined, key: Date.now() }),
    }),
    [currentProjectId, aiTeams.data, aiSettings.data],
  );
  // All notifications page (a view of its own, like Settings)
  const [notifPage, setNotifPage] = useState(false);

  useEffect(() => {
    if (!globalError) return;
    const timer = setTimeout(() => setGlobalError(null), 5000);
    return () => clearTimeout(timer);
  }, [globalError]);

  // Debounce search input before sending it to the server (fuzzy match happens there)
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearchQuery(searchQuery.trim()), 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  useEffect(() => {
    if (!projectsLoaded) return;
    if (currentProjectId) {
      localStorage.setItem('activeProjectId', currentProjectId);
    } else {
      localStorage.removeItem('activeProjectId');
    }
    if (currentProjectId !== selectedProjectId) setCurrentProjectId(currentProjectId);
  }, [projectsLoaded, currentProjectId, selectedProjectId]);

  const currentProject = apiProjects.find((p) => p.id === currentProjectId);

  const ticketQueryParams = useMemo(
    () => (debouncedSearchQuery ? { q: debouncedSearchQuery } : undefined),
    [debouncedSearchQuery],
  );

  const ticketsQuery = useTickets(currentProjectId ?? '', ticketQueryParams);
  const { data: tickets = EMPTY_TICKETS, isLoading: ticketsLoading } = ticketsQuery;
  const { data: wontDoTickets = EMPTY_TICKETS } = useWontDoTickets(currentProjectId ?? '');
  const createTicketMutation = useCreateTicket(currentProjectId ?? '');
  const deleteTicketMutation = useDeleteTicket(currentProjectId ?? '');
  const updateStatusMutation = useUpdateTicketStatus();
  const restoreTicketMutation = useRestoreTicket(currentProjectId ?? '');

  // Local state for instant drag-and-drop updates (prevents snap-back)
  const [localTickets, setLocalTickets] = useState<Ticket[]>(tickets);

  // Sync local state with server state
  useEffect(() => {
    setLocalTickets(tickets);
  }, [tickets]);

  const [filterReopened, setFilterReopened] = useState(false);
  const [filterPending, setFilterPending] = useState(false);
  const [filterFromIdea, setFilterFromIdea] = useState(false);
  const [hidePending, setHidePending] = useState(false);
  const [activityFilter, setActivityFilter] = useState<ActivityFilterState>(readActivityFilter);
  const handleActivityFilterChange = useCallback((next: ActivityFilterState) => {
    setActivityFilter(next);
    writeActivityFilter(next);
  }, []);

  const [reopenTargetTicket, setReopenTargetTicket] = useState<Ticket | null>(null);
  const [pendingTargetTicket, setPendingTargetTicket] = useState<Ticket | null>(null);
  const [resumeTargetTicket, setResumeTargetTicket] = useState<Ticket | null>(null);

  const markers = useMarkerActions(members);
  const [markerBusy, setMarkerBusy] = useState(false);
  const [reopenError, setReopenError] = useState<string | null>(null);
  const [pendingError, setPendingError] = useState<string | null>(null);
  const [resumeError, setResumeError] = useState<string | null>(null);
  // After a reopen, the lane counts show +1 / −1 (was N) until the Undo toast closes (Ticket Reopen C1)
  const [reopenDelta, setReopenDelta] = useState<{ id: string; from: Status; to: Status } | null>(null);
  const [lastReopenPayload, setLastReopenPayload] = useState<Parameters<typeof markers.reopen>[1] | null>(null);
  // Card dropped out of Done / Won't Do: the move waits for a confirm at the drop point (TicketReopen A3)
  const [dropReopen, setDropReopen] = useState<{
    ticket: Ticket;
    x: number;
    y: number;
    anchored?: boolean;
    reason: string;
  } | null>(null);
  // Moving a pending ticket to Done: confirm first (TicketPending E2)
  const [closeConfirm, setCloseConfirm] = useState<{ ticketId: string; newStatus: Status } | null>(null);
  const lastPointer = useRef({ x: 400, y: 300 });
  const hoveredTicketId = useRef<string | null>(null);
  useEffect(() => {
    const track = (e: PointerEvent) => {
      lastPointer.current = { x: e.clientX, y: e.clientY };
    };
    window.addEventListener('pointermove', track);
    window.addEventListener('pointerup', track);
    return () => {
      window.removeEventListener('pointermove', track);
      window.removeEventListener('pointerup', track);
    };
  }, []);

  const fromIdeaCount = useMemo(
    () => localTickets.filter((t) => t.fromIdeaId && t.status !== 'wont_do').length,
    [localTickets],
  );
  const reopenedCount = useMemo(
    () => localTickets.filter((t) => t.status !== 'wont_do' && t.status !== 'done' && (t.reopenCount ?? 0) > 0).length,
    [localTickets],
  );
  const pendingCount = useMemo(
    () => localTickets.filter((t) => t.status !== 'wont_do' && t.pending).length,
    [localTickets],
  );
  const totalReopens30d = useMemo(() => {
    const since = Date.now() - 30 * 24 * 60 * 60 * 1000;
    return localTickets.reduce(
      (acc, t) => acc + (t.reopenHistory ?? []).filter((h) => new Date(h.at).getTime() >= since).length,
      0,
    );
  }, [localTickets]);
  const waitingOnTicketsCount = useMemo(
    () => localTickets.filter((t) => t.status !== 'wont_do' && t.pending && t.pendingReasonType === 'ticket').length,
    [localTickets],
  );
  const waitingOnPersonsCount = useMemo(
    () => localTickets.filter((t) => t.status !== 'wont_do' && t.pending && t.pendingReasonType !== 'ticket').length,
    [localTickets],
  );

  // Search is applied server-side via `q`; only chip filters remain here
  const baseFilteredTickets = localTickets
    .filter((t) => t.status !== 'wont_do')
    .filter((t) => {
      const matchesType = activeType === 'all' || t.type === activeType;
      const matchesPriority = activePriority === 'all' || t.priority === activePriority;
      const matchesAssignee =
        activeAssignee === 'all' || (activeAssignee === 'unassigned' ? !t.assignee : t.assignee === activeAssignee);
      const matchesReopened =
        !filterReopened || ((t.reopenCount ?? 0) > 0 && t.status !== 'done' && t.status !== 'wont_do');
      const matchesPending = !filterPending || Boolean(t.pending);
      const matchesFromIdea = !filterFromIdea || Boolean(t.fromIdeaId);
      const matchesHidePending = !hidePending || !t.pending;
      return (
        matchesType &&
        matchesPriority &&
        matchesAssignee &&
        matchesReopened &&
        matchesPending &&
        matchesFromIdea &&
        matchesHidePending
      );
    });

  const activityNowMs = Date.now();
  const filteredTickets = activityFilter.enabled
    ? baseFilteredTickets.filter((t) => matchesActivityFilter(t, activityFilter, activityNowMs))
    : baseFilteredTickets;
  const hiddenByActivityCount = activityFilter.enabled ? baseFilteredTickets.length - filteredTickets.length : 0;
  const getActivityRecency = useCallback((t: Ticket) => getTicketActivityRecency(t, activityFilter), [activityFilter]);

  useEffect(() => {
    if (!reopenDelta) return;
    const timer = window.setTimeout(() => setReopenDelta(null), 8000);
    return () => window.clearTimeout(timer);
  }, [reopenDelta]);

  /** Lane count changes of a reopen in the last 8 s, while the ticket is out of the lane it came from (Undo clears it). */
  const countDeltas = useMemo<Partial<Record<Status, number>>>(() => {
    if (!reopenDelta) return {};
    const t = localTickets.find((x) => x.id === reopenDelta.id);
    if (!t || t.status === reopenDelta.from) return {};
    return { [reopenDelta.from]: -1, [t.status]: 1 };
  }, [reopenDelta, localTickets]);

  async function handleConfirmReopen(payload: Parameters<typeof markers.reopen>[1]) {
    const target = reopenTargetTicket ?? dropReopen?.ticket;
    if (!target) return;
    setMarkerBusy(true);
    setReopenError(null);
    setLastReopenPayload(payload);
    try {
      await markers.reopen(target, payload);
      setReopenDelta({ id: target.id, from: target.status, to: 'todo' });
      setReopenTargetTicket(null);
      setDropReopen(null);
    } catch (err) {
      setReopenError(extractError(err));
    } finally {
      setMarkerBusy(false);
    }
  }

  async function handleConfirmPending(payload: Parameters<typeof markers.setPending>[1]) {
    if (!pendingTargetTicket) return;
    setMarkerBusy(true);
    setPendingError(null);
    try {
      await markers.setPending(pendingTargetTicket, payload);
      setPendingTargetTicket(null);
    } catch (err) {
      setPendingError(extractError(err));
    } finally {
      setMarkerBusy(false);
    }
  }

  async function handleConfirmResume(payload: { reason?: string; addComment?: boolean }) {
    if (!resumeTargetTicket) return;
    setMarkerBusy(true);
    setResumeError(null);
    try {
      await markers.resume(resumeTargetTicket, payload);
      setResumeTargetTicket(null);
    } catch (err) {
      setResumeError(extractError(err));
    } finally {
      setMarkerBusy(false);
    }
  }

  const [modalState, setModalState] = useState<{ mode: 'create' } | { mode: 'view'; ticketId: string } | null>(null);
  // the New Ticket form holds typed words: a click on Home must not take it away
  const draftTyped = useRef(false);
  const noteDraft = useCallback((typed: boolean) => {
    draftTyped.current = typed;
  }, []);

  // R / P on the hovered card (TicketReopen A4, TicketPending A3); the ticket modal has its own handler
  useEffect(() => {
    const over = (e: MouseEvent) => {
      hoveredTicketId.current =
        (e.target as HTMLElement | null)?.closest?.('[data-ticket-id]')?.getAttribute('data-ticket-id') ?? null;
    };
    const key = (e: KeyboardEvent) => {
      if (modalState || reopenTargetTicket || pendingTargetTicket || resumeTargetTicket || dropReopen || closeConfirm)
        return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = (document.activeElement?.tagName || '').toLowerCase();
      if (
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        (document.activeElement as HTMLElement)?.isContentEditable
      )
        return;
      const k = e.key.toLowerCase();
      if (k !== 'r' && k !== 'p') return;
      const t = localTickets.find((x) => x.id === hoveredTicketId.current);
      if (!t) return;
      const closed = t.status === 'done' || t.status === 'wont_do';
      if (k === 'r' && closed) {
        e.preventDefault();
        setReopenTargetTicket(t);
      } else if (k === 'p' && !closed) {
        e.preventDefault();
        if (t.pending) setResumeTargetTicket(t);
        else setPendingTargetTicket(t);
      }
      // R on an open ticket and P on a closed one are ignored (no toast)
    };
    window.addEventListener('mouseover', over);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('mouseover', over);
      window.removeEventListener('keydown', key);
    };
  }, [modalState, reopenTargetTicket, pendingTargetTicket, resumeTargetTicket, dropReopen, closeConfirm, localTickets]);

  const allAvailableTickets = useMemo(() => {
    const wontDoIds = new Set(wontDoTickets.map((t) => t.id));
    return [...tickets.filter((t) => !wontDoIds.has(t.id)), ...wontDoTickets];
  }, [tickets, wontDoTickets]);

  const deepLinkHandled = useRef(false);
  useEffect(() => {
    if (deepLinkHandled.current || allAvailableTickets.length === 0) return;
    const params = new URLSearchParams(window.location.search);
    const ticketId = params.get('ticket');
    if (ticketId) {
      const found = allAvailableTickets.find((t) => t.id.toLowerCase() === ticketId.toLowerCase());
      if (found) {
        deepLinkHandled.current = true;
        setModalState({ mode: 'view', ticketId: found.id }); // URL already has the param — openTicketModal would double-replaceState
      }
    }
  }, [allAvailableTickets]);

  function openDocsPage(pageId: string) {
    void notificationsApi.opened('page', pageId).catch(() => undefined);
    setViewMode('docs');
    setDocsRequest(pageId);
    closeModal();
  }

  /** Open an idea's page in the Idea Space. */
  function openIdea(ideaId: string, tab?: string) {
    closeModal();
    setActiveBoard('idea');
    setIdeaRequest({ id: ideaId, tab });
  }

  /** Show a ticket on the board of its project; without a project, on the board that is there. */
  function showTicket(ticketId: string, projectId?: string) {
    if (projectId && projectId !== currentProjectId) {
      if (activeBoard === 'idea') carryScope(currentProjectId, projectId);
      setCurrentProjectId(projectId);
    }
    setActiveBoard('main');
    setViewMode('board');
    openTicketModal(ticketId);
  }

  /** Open a ticket from the Idea Space: switch to its project and the board first when needed. */
  async function openTicketFromIdeas(ticketId: string) {
    let projectId: string | undefined;
    try {
      projectId = (await getTicket(ticketId)).projectId;
    } catch {
      /* the modal then shows nothing: the ticket is gone */
    }
    showTicket(ticketId, projectId);
  }

  /** Show a ticket from a notification: over whatever is open, switching project when it lives elsewhere. */
  /** A notification of another project opens there: the panel and the page list every project. */
  function switchToProject(projectId?: string | null) {
    if (projectId && projectId !== currentProjectId) setCurrentProjectId(projectId);
  }

  /** Close what stands over the board. */
  function leavePages() {
    setSettingsTarget(null);
    setAiPage(null);
    setNotifPage(false);
    comeBackTo.current = null;
  }

  function openTicketFromNotification(ticketId: string) {
    leavePages();
    void openTicketFromIdeas(ticketId);
  }

  // "Review on page" in the Approvals list asks for a Docs page from outside the Docs view
  const openDocsPageRef = useRef(openDocsPage);
  openDocsPageRef.current = openDocsPage;
  useEffect(() => {
    const open = (e: Event) => {
      const pageId = (e as CustomEvent<{ pageId?: string }>).detail?.pageId;
      if (!pageId) return;
      setAiPage(null);
      openDocsPageRef.current(pageId);
    };
    window.addEventListener(OPEN_DOC_EVENT, open);
    return () => window.removeEventListener(OPEN_DOC_EVENT, open);
  }, []);

  /** Say why the source could not be read. */
  function warnSourceUnread(err: unknown, what: string) {
    const status = (err as { response?: { status?: number } }).response?.status;
    if (status === 404 || status === 410)
      toast.warning(
        'The source was deleted',
        `${what} is not there any more. The idea keeps the text you highlighted.`,
      );
    else toast.error('Could not open the source', extractError(err));
  }

  /** Bring up the Doc or the ticket the source is in. */
  async function openSourcePlace(id: string, onDoc: boolean, project: string) {
    if (!onDoc) return openTicketFromIdeas(id);
    // as for a test ticket: going to a source is no visit to its project, so "All projects" and Ask stay
    if (activeBoard === 'idea' && project && project !== currentProjectId) carryScope(currentProjectId, project);
    switchToProject(project);
    setActiveBoard('main');
    openDocsPage(id);
  }

  /** Say what is no longer where the idea was made from. */
  function warnSourceChanged(found: Awaited<ReturnType<typeof revealSource>>, ref: IdeaSourceRef) {
    if (found === 'none' && ref.kind === 'comment')
      toast.warning('That comment was deleted', 'The idea keeps the text you highlighted.');
    else if (found === 'place' && ref.quote)
      toast.warning(
        'The text has changed since',
        ref.anchor
          ? 'This is where it was. The idea keeps the text you highlighted.'
          : 'It is open, but the text you highlighted is no longer in it. The idea keeps that text.',
      );
  }

  /** Show the place an idea was made from: its Doc, ticket or comment, at the text that was highlighted. */
  async function showIdeaSource(ref: IdeaSourceRef) {
    if (!ref.id) return;
    const onDoc = ref.kind === 'doc' || ref.place === 'doc';
    let source: Awaited<ReturnType<typeof locateSource>>;
    try {
      source = await locateSource(ref.id, onDoc, ref.anchor);
    } catch (err) {
      warnSourceUnread(err, onDoc ? `The Doc “${ref.label ?? ref.id}”` : `The ticket ${ref.id}`);
      return;
    }
    const { project, commentGone } = source;
    // the ticket's comments and the Doc's comment panel open the comment the address names
    const wantsHash = !!ref.anchor && (!onDoc || ref.panel) && !commentGone;
    if (wantsHash) setUrlHash(ref.anchor!);
    await openSourcePlace(ref.id, onDoc, project);
    const found = commentGone ? 'none' : await revealSource(ref, 5000);
    if (wantsHash && window.location.hash === `#${ref.anchor}`) setUrlHash('');
    warnSourceChanged(found, ref);
  }
  const showIdeaSourceRef = useRef(showIdeaSource);
  showIdeaSourceRef.current = showIdeaSource;
  useEffect(() => {
    const open = (e: Event) => void showIdeaSourceRef.current((e as CustomEvent<IdeaSourceRef>).detail);
    window.addEventListener(OPEN_SOURCE_EVENT, open);
    return () => window.removeEventListener(OPEN_SOURCE_EVENT, open);
  }, []);

  function openTicketModal(ticketId: string) {
    setModalState({ mode: 'view', ticketId });
    // Its notifications are read now (reading is not resolving)
    void notificationsApi.opened('ticket', ticketId).catch(() => undefined);
    const url = new URL(window.location.href);
    url.searchParams.set('ticket', ticketId);
    window.history.replaceState({}, '', url.toString());
  }

  /** Show the Schedules tab (a ticket's "View schedules" closes the ticket first). */
  function showSchedulesTab() {
    setAiPage(null);
    setViewMode('schedules');
    closeModal();
  }

  // A link to one run (AI Team › Run history), or to what waits for the person: show the AI Team view, over whatever is open
  useEffect(() => {
    const open = () => {
      setSettingsTarget(null);
      setAiPage(null);
      setActiveBoard('main');
      setViewMode('ai_team');
      comeBackTo.current = null;
      setModalState(null);
      const url = new URL(window.location.href);
      url.searchParams.delete('ticket');
      window.history.replaceState({}, '', url.toString());
    };
    const links = [OPEN_RUN_EVENT, OPEN_TIMELINE_EVENT, OPEN_NEEDS_YOU_EVENT];
    for (const link of links) window.addEventListener(link, open);
    return () => {
      for (const link of links) window.removeEventListener(link, open);
    };
  }, []);

  // A link to one setting (AI Team › Health: "Open Memory of one run"): the settings page opens on it
  useEffect(() => {
    const open = (e: Event) => {
      const d = (e as CustomEvent<{ page?: string; setting?: string }>).detail ?? {};
      setSettingsTarget({
        page: isSettingsPageId(d.page ?? null) ? (d.page as SettingsPageId) : undefined,
        setting: d.setting,
      });
    };
    window.addEventListener(OPEN_SETTINGS_EVENT, open);
    return () => window.removeEventListener(OPEN_SETTINGS_EVENT, open);
  }, []);

  /** The release whose page a ticket was opened from: closing that ticket's window comes back to it. */
  const comeBackTo = useRef<string | null>(null);

  /** Takes the window away, to go somewhere else. */
  function closeModal() {
    comeBackTo.current = null;
    setModalState(null);
    const url = new URL(window.location.href);
    url.searchParams.delete('ticket');
    window.history.replaceState({}, '', url.toString());
  }

  /** The person closes the ticket's window. */
  function closeWindow() {
    const back = comeBackTo.current;
    if (back && modalState?.mode === 'view' && modalState.ticketId !== back) {
      comeBackTo.current = null;
      openTicketModal(back);
      return;
    }
    closeModal();
  }

  useFreshTicket(modalState && modalState.mode !== 'create' ? modalState.ticketId : '');
  const modalTicket =
    modalState && modalState.mode !== 'create'
      ? allAvailableTickets.find((t) => t.id === modalState.ticketId)
      : undefined;

  async function handleDragEnd(ticketId: string, newStatus: Status, confirmed = false) {
    const dragged = localTickets.find((t) => t.id === ticketId);
    if (dragged && (dragged.status === 'done' || dragged.status === 'wont_do')) {
      // Not applied until confirmed: the card snaps back and a popover opens under the drop slot of the column it was
      // dropped on (TicketReopen A3, board RO-3); at the drop point when that column cannot be found
      setDropReopen({ ticket: dragged, ...dropSlotPoint(newStatus, lastPointer.current), reason: '' });
      return;
    }

    if (dragged?.type === 'release' && newStatus === 'done') {
      toast.warning(...USE_GO);
      return;
    }

    const heldBy = queryClient.getQueryData<AiBoardData>(aiKeys.board(currentProjectId ?? ''))?.tickets[ticketId];
    if (
      heldBy &&
      ['queued', 'starting', 'running', 'needs_input'].includes(heldBy.state) &&
      dragged?.status !== newStatus &&
      !confirmed
    ) {
      // Dragging a card an AI holds asks first (AI work on tickets, A4)
      const move = await new Promise<boolean>((resolve) => setDragConfirm({ run: heldBy, to: newStatus, resolve }));
      if (!move) return;
      try {
        await aiApi.cancel(heldBy.runId);
      } catch {
        /* it ended meanwhile */
      }
    }

    if (dragged?.pending && newStatus === 'done' && !confirmed) {
      setCloseConfirm({ ticketId, newStatus });
      return;
    }

    if (newStatus === 'in-progress') {
      if (dragged && (dragged.blockedBy ?? []).length > 0) {
        setBlockedDragPending({ ticketId, newStatus });
        return;
      }
    }

    // Update local state synchronously to prevent snap-back
    setLocalTickets((prev) =>
      prev.map((t) =>
        t.id === ticketId
          ? {
              ...t,
              status: newStatus,
              // If moved to done, backend clears pending
              pending: newStatus === 'done' ? false : t.pending,
            }
          : t,
      ),
    );

    try {
      await updateStatusMutation.mutateAsync({ ticketId, status: newStatus });
      if (newStatus === 'done' && dragged) {
        toast.success('Moved to Done', `${dragged.id} · ${dragged.title}`);
      } else if (dragged?.pending) {
        toast.success(
          `${dragged.id} moved to ${STATUS_NAMES[newStatus] ?? newStatus}`,
          `Still pending - waiting on ${pendingTarget(dragged, members)}`,
          8000,
          {
            label: 'Undo',
            onClick: () => updateStatusMutation.mutate({ ticketId, status: dragged.status }),
          },
        );
      }
    } catch (err) {
      // Rollback local state on error
      setLocalTickets(tickets);
      // One message for a failed move: the toast (Toast 1, comp-1 TS-3); the red banner is for errors with no toast
      toast.error("Couldn't save changes", extractError(err));
    }
  }

  async function proceedBlockedDrag() {
    if (!blockedDragPending) return;
    const { ticketId, newStatus } = blockedDragPending;
    const dragged = localTickets.find((t) => t.id === ticketId);
    setBlockedDragPending(null);

    // Update local state synchronously to prevent snap-back
    setLocalTickets((prev) => prev.map((t) => (t.id === ticketId ? { ...t, status: newStatus } : t)));

    try {
      await updateStatusMutation.mutateAsync({ ticketId, status: newStatus });
      if (newStatus === 'done' && dragged) {
        toast.success('Moved to Done', `${dragged.id} · ${dragged.title}`);
      }
    } catch (err) {
      // Rollback local state on error
      setLocalTickets(tickets);
      // One message for a failed move: the toast (Toast 1, comp-1 TS-3); the red banner is for errors with no toast
      toast.error("Couldn't save changes", extractError(err));
    }
  }

  // a release that was just made opens: its tickets come next
  const madeRelease = useRef<string | null>(null);
  function closeCreateForm() {
    const made = madeRelease.current;
    madeRelease.current = null;
    if (made) openTicketModal(made);
    else closeModal();
  }

  async function handleCreateTicket(
    data: Omit<
      Ticket,
      | 'id'
      | 'projectId'
      | 'createdAt'
      | 'updatedAt'
      | 'comments'
      | 'acceptanceCriteria'
      | 'subTasks'
      | 'activityLog'
      | 'workLog'
      | 'testCases'
      | 'wontDoReason'
      | 'blocks'
      | 'blockedBy'
      | 'blockDoneIfAcsIncomplete'
      | 'blockDoneIfTcsIncomplete'
      | 'blockDoneIfTesterIncomplete'
      | 'links'
    > & { requestKey?: string; version?: string },
  ) {
    if (!currentProjectId) return;
    if (data.type === 'release') {
      try {
        const made = await releaseApi.create({ ...data, projectId: currentProjectId, version: data.version ?? '' });
        madeRelease.current = made.key;
      } finally {
        void queryClient.invalidateQueries({ queryKey: ['tickets'] });
        void queryClient.invalidateQueries({ queryKey: releaseKeys.all });
      }
      return;
    }
    // the form stays up with what was typed when this fails, and closes itself when it works
    await createTicketMutation.mutateAsync(data);
  }

  async function handleDeleteTicket(id: string) {
    try {
      await deleteTicketMutation.mutateAsync(id);
      closeWindow();
    } catch (err) {
      console.error('Failed to delete ticket:', err);
      setGlobalError(`Delete ticket failed: ${extractError(err)}`);
    }
  }

  function handleSelectProject(id: string) {
    setCurrentProjectId(id);
    // a project in the sidebar is its board: leave the Idea Space, which is not inside any project
    setActiveBoard('main');
    setAiPage(null);
    setNotifPage(false);
    setSearchQuery('');
    setActiveType('all');
    setActivePriority('all');
    setActiveAssignee('all');
    closeModal();
  }

  async function handleCreateProject(data: { name: string; prefix: string; color: string }) {
    try {
      const newProject = await createProjectMutation.mutateAsync(data);
      setCurrentProjectId(newProject.id);
    } catch (err) {
      setGlobalError(`Create project failed: ${extractError(err)}`);
    }
  }

  /** Saves a project's name and colour; an error goes back to the sidebar's form. */
  async function handleUpdateProject(id: string, data: { name: string; color: string }) {
    await updateProjectMutation.mutateAsync({ id, ...data });
  }

  async function handleDeleteProject(id: string) {
    try {
      await deleteProjectMutation.mutateAsync(id);
      // useEffect handles selecting the next project when apiProjects updates
    } catch (err) {
      console.error('Failed to delete project:', err);
      setGlobalError(`Delete project failed: ${extractError(err)}`);
    }
  }

  function handleOpenCreate() {
    madeRelease.current = null;
    setModalState({ mode: 'create' });
    const url = new URL(window.location.href);
    url.searchParams.delete('ticket');
    window.history.replaceState({}, '', url.toString());
  }

  // Desktop menu: a view or New Ticket must show even when Settings, the AI members page or the Idea Space is on top
  function showMenuView(next: MenuView) {
    setNotifPage(false);
    setSettingsTarget(null);
    setAiPage(null);
    if (next === 'ideas') {
      setActiveBoard('idea');
    } else {
      setActiveBoard('main');
      setViewMode(next);
    }
  }

  function handleMenuNewTicket() {
    showMenuView(activeBoard === 'idea' ? 'board' : viewMode === 'canvases' ? 'docs' : viewMode);
    handleOpenCreate();
  }

  const homeClicks = useRef(0);
  // a click that came before the projects were read: the desktop app opens its window for it
  const heldFromHome = useRef<HomeAction | null>(null);

  /** What a click on Home asks for: in the desktop app through the menu's channel, in a browser by the address. */
  function openFromHome(action: HomeAction) {
    const click = ++homeClicks.current;
    if (!projectsLoaded) {
      heldFromHome.current = action;
      return;
    }
    const keepDraft = () => {
      showMenuView('board');
      toast.warning('A new ticket is not finished', 'Create it or close it, then click on Home again.');
    };
    doFromHome(action, {
      draft: draftTyped.current,
      keepDraft,
      addProject: () => emitAppCommand({ ...action }),
      // the app's own way says nothing about a ticket that is not there
      openTicket: (ticket) =>
        void openCard(ticket, {
          read: getTicket,
          latest: () => click === homeClicks.current,
          draft: () => draftTyped.current,
          keepDraft,
          show: (project) => {
            leavePages();
            showTicket(ticket, project);
          },
          say: (title, words) => toast.warning(title, words),
        }),
      hasProject: (project) => apiProjects.some((p) => p.id === project),
      projectGone: () => {
        showMenuView('board');
        toast.warning('That project is not there any more', 'Nothing was opened.');
      },
      closeTicket: () => {
        if (modalState) closeModal();
      },
      showBoard: (project) => {
        switchToProject(project);
        showMenuView('board');
      },
      newTicket: handleOpenCreate,
      // the board of another project has to be drawn first
      showColumn: (status) => setTimeout(() => showColumn(status), 200),
      boardAi: (project, text) => emitAppCommand({ command: 'home-board-ai', project, text }),
    });
  }

  // A tab Home opened says in its address what to do; the board has to be on screen first
  const openFromHomeRef = useRef(openFromHome);
  openFromHomeRef.current = openFromHome;
  useEffect(() => {
    if (!projectsLoaded) return;
    const url = new URL(window.location.href);
    const fromAddress = takeAsked(url);
    if (fromAddress) window.history.replaceState({}, '', url.toString());
    const asked = heldFromHome.current ?? fromAddress;
    heldFromHome.current = null;
    if (asked) setTimeout(() => openFromHomeRef.current(asked), 100);
  }, [projectsLoaded]);

  function handleMenuSettings(target: { page?: string; setting?: string }) {
    setSettingsTarget({
      page: isSettingsPageId(target.page ?? null) ? (target.page as SettingsPageId) : undefined,
      setting: target.setting,
    });
  }

  function handleOpenView(ticket: Ticket) {
    openTicketModal(ticket.id);
  }

  // ── Loading phases (see design/screens/app-loading.md) ──
  const projectsPhase = projectsLoading && apiProjects.length === 0;
  const projectsError = projectsQuery.isError && apiProjects.length === 0;
  const noProjects = projectsQuery.isSuccess && apiProjects.length === 0;
  const projectsOk = !projectsPhase && !projectsError && !noProjects;
  const ticketsPhase = projectsOk && ticketsLoading;
  // only when no list was ever read: a server that went away keeps what is on the screen, an empty board's Docs editor too
  const ticketsError = projectsOk && ticketsQuery.isError && ticketsQuery.data === undefined && !ticketsLoading;
  const pillPhase = projectsPhase ? 'projects' : ticketsPhase && activeBoard === 'main' ? 'tickets' : null;
  const pillState = useLoadingPill(pillPhase);
  const boardLoadState: 'projects' | 'tickets' | undefined =
    projectsPhase || projectsError ? 'projects' : ticketsPhase || ticketsError ? 'tickets' : undefined;
  // While the tickets load, the lane headers show their counts from one cheap query (AL-1), only when no filter or
  // search is on: then they are the counts the lanes will show
  const noBoardFilter =
    !debouncedSearchQuery &&
    activeType === 'all' &&
    activePriority === 'all' &&
    activeAssignee === 'all' &&
    !filterReopened &&
    !filterPending &&
    !filterFromIdea &&
    !activityFilter.enabled;
  const laneCountsQuery = useLaneCounts(currentProjectId ?? '', ticketsPhase && noBoardFilter);
  const loadingLaneCounts = ticketsPhase && noBoardFilter ? laneCountsQuery.data : undefined;
  const lanesOverride = projectsError ? (
    <LoadError
      title="Couldn't load your projects"
      onRetry={() => void projectsQuery.refetch()}
      lastAttempt={projectsQuery.errorUpdatedAt ? new Date(projectsQuery.errorUpdatedAt) : null}
    />
  ) : ticketsError ? (
    <LoadError
      title="Couldn't load your tickets"
      onRetry={() => void ticketsQuery.refetch()}
      lastAttempt={ticketsQuery.errorUpdatedAt ? new Date(ticketsQuery.errorUpdatedAt) : null}
    />
  ) : undefined;
  const loadingPill = (
    <LoadingPill
      state={pillState}
      what={pillPhase ?? 'projects'}
      onRetry={() => void (projectsPhase ? projectsQuery.refetch() : ticketsQuery.refetch())}
    />
  );

  const aiMemberCount = aiTeams.data?.length ?? 0;
  const insightChips = useInsightChips(currentProjectId);
  const humanMembers = members.filter((m) => (m.kind ?? 'human') === 'human');

  let overlayPage: React.ReactNode = null;
  if (settingsTarget) {
    overlayPage = (
      <SettingsPage
        onClose={() => setSettingsTarget(null)}
        theme={theme}
        onToggleTheme={toggleTheme}
        projectId={currentProjectId}
        target={settingsTarget}
        onManageAi={() => {
          setSettingsTarget(null);
          setAiPage({ key: Date.now() });
        }}
        onManageAccounts={() => {
          setSettingsTarget(null);
          setAiPage({ tab: 'accounts', key: Date.now() });
        }}
      />
    );
  } else if (notifPage) {
    overlayPage = (
      <NotificationsPageView
        onBack={() => setNotifPage(false)}
        onOpenSettings={() => {
          setNotifPage(false);
          setSettingsTarget({ page: 'notifications' });
        }}
      />
    );
  }
  // the AI paused banner (ai-2 AP-2): under the top bar. The board has its top bar inside, so it draws the banner
  const pausedBanner = aiState.settings?.pausedAll ? <AiPausedBanner settings={aiState.settings} /> : null;
  const boardShown =
    !overlayPage &&
    !(aiPage && currentProjectId && !noProjects) &&
    !noProjects &&
    !(activeBoard === 'idea' && !boardLoadState);
  // Docs on a narrow window (tablet, phone): the project sidebar hides behind a menu button and opens as a drawer
  const narrowWindow = useNarrowWindow(DOCS_SIDEBAR_DRAWER_BELOW);
  const sidebarAsDrawer = narrowWindow && boardShown && viewMode === 'docs';
  const [sidebarDrawer, setSidebarDrawer] = useState(false);
  // a Docs page reading in focus has no app chrome: the sidebar steps aside too (Reader 1, 4)
  const [docsFocus, setDocsFocus] = useState(false);
  useEffect(() => {
    if (!sidebarAsDrawer) setSidebarDrawer(false);
  }, [sidebarAsDrawer]);
  useEffect(() => {
    if (!sidebarDrawer) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSidebarDrawer(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sidebarDrawer]);

  const closeSidebarThen = (then: () => void) => {
    setSidebarDrawer(false);
    then();
  };
  const sidebarProps: Parameters<typeof SidebarWithAssist>[0] = {
    projectId: currentProjectId,
    projects: apiProjects,
    currentProjectId,
    onSelectProject: handleSelectProject,
    onCreateProject: handleCreateProject,
    onDeleteProject: handleDeleteProject,
    onUpdateProject: handleUpdateProject,
    onOpenRecycleBin: () => setRecycleBinOpen(true),
    onOpenMembers: () => setMembersPanelOpen(true),
    memberCounts: { humans: humanMembers.length, ai: aiMemberCount },
    ideaInbox,
    onOpenSettings: () => openSettings(),
    wontDoCount: wontDoTickets.length,
    activeBoard,
    // with Settings, notifications or the AI members page on top, the entry brings the Idea Space forward
    onBoardChange: (board: 'main' | 'idea') => {
      const covered = !!overlayPage || !!aiPage;
      setNotifPage(false);
      setSettingsTarget(null);
      setAiPage(null);
      setActiveBoard(covered ? 'idea' : board);
    },
    loadState: projectsPhase ? 'loading' : projectsError ? 'error' : noProjects ? 'empty' : undefined,
    onRetryProjects: () => void projectsQuery.refetch(),
  };

  /** The first run or the Idea Space, when one of them is the page to show and the AI members page is not. */
  function startPage() {
    if (aiPage && currentProjectId && !noProjects) return null;
    if (noProjects && activeBoard !== 'idea')
      return (
        <FirstRun
          onCreate={async (data) => {
            const created = await createProjectMutation.mutateAsync(data);
            setCurrentProjectId(created.id);
          }}
        />
      );
    if (activeBoard === 'idea' && (!boardLoadState || noProjects))
      return (
        <IdeaSpace
          projects={apiProjects}
          currentProjectId={currentProjectId ?? ''}
          requestedIdea={ideaRequest}
          onRequestHandled={() => setIdeaRequest(null)}
          onOpenTicket={(id) => void openTicketFromIdeas(id)}
          onOpenSettings={() => setSettingsTarget({ page: 'ideas' })}
          onOpenWorkspaceSettings={() => setSettingsTarget({ page: 'storage', setting: 'workspace' })}
        />
      );
    return null;
  }

  return (
    <BoardProviders
      ai={aiState}
      schedules={{
        projectId: currentProjectId,
        tickets: allAvailableTickets,
        onOpenTicket: openTicketModal,
        onShowTab: showSchedulesTab,
      }}
      ideas={{ projectId: currentProjectId || null, openIdea, openTicket: openTicketFromNotification }}
    >
      <AssistProvider
        projectId={currentProjectId}
        projectName={currentProject?.name ?? ''}
        filters={{
          assignee: activeAssignee === 'all' ? null : activeAssignee,
          type: activeType === 'all' ? null : activeType,
          priority: activePriority === 'all' ? null : activePriority,
          q: searchQuery || null,
        }}
        currentTicketId={modalTicket?.id ?? null}
        onOpenTicket={openTicketModal}
        onOpenSettings={() => openSettings()}
        onOpenAiMembers={() => setAiPage({ key: Date.now() })}
        onOpenDoc={(pageId) => openDocsPage(pageId)}
      >
        <InsightChipsProvider chips={insightChips.data ?? []}>
          <NotificationsHost
            onOpenTicket={openTicketFromNotification}
            onOpenDoc={(pageId, projectId) => {
              setSettingsTarget(null);
              setAiPage(null);
              setNotifPage(false);
              setActiveBoard('main');
              switchToProject(projectId);
              openDocsPage(pageId);
            }}
            onOpenAiTab={(tab, projectId) => {
              setSettingsTarget(null);
              setNotifPage(false);
              switchToProject(projectId);
              setAiPage({ tab: tab === 'accounts' ? 'accounts' : undefined, key: Date.now() });
            }}
            onOpenAiMember={(memberId, projectId) => {
              setSettingsTarget(null);
              setNotifPage(false);
              switchToProject(projectId);
              setAiPage({ memberId, key: Date.now() });
            }}
            onOpenPage={() => {
              setSettingsTarget(null);
              setAiPage(null);
              setNotifPage(true);
            }}
            onOpenSettings={() => {
              setNotifPage(false);
              setSettingsTarget({ page: 'notifications' });
            }}
          >
            <div style={{ display: 'flex', height: '100vh', overflow: 'hidden' }}>
              <Splash status={backendStatus} errorMessage={backendError} onRetryBackend={retryBackend} />
              <UpdateNotice />
              <DesktopMenuHost
                view={activeBoard === 'idea' ? 'ideas' : viewMode === 'canvases' ? 'docs' : viewMode}
                onSettings={handleMenuSettings}
                onNewTicket={handleMenuNewTicket}
                onHome={openFromHome}
                onView={showMenuView}
              />
              <HomeBoardAi />
              <AssistOverlays />
              {!sidebarAsDrawer && !(docsFocus && boardShown && viewMode === 'docs') && (
                <SidebarWithAssist {...sidebarProps} />
              )}
              {sidebarAsDrawer && sidebarDrawer && (
                <div className="kb-sidebar-drawer" data-testid="sidebar-drawer">
                  <div className="kb-sidebar-scrim" aria-hidden="true" onClick={() => setSidebarDrawer(false)} />
                  <div role="dialog" aria-modal="true" aria-label="Projects" className="kb-sidebar-panel">
                    <SidebarWithAssist
                      {...sidebarProps}
                      // whatever the sidebar opens, the drawer closes over it
                      onSelectProject={(id) => closeSidebarThen(() => handleSelectProject(id))}
                      onOpenRecycleBin={() => closeSidebarThen(() => setRecycleBinOpen(true))}
                      onOpenMembers={() => closeSidebarThen(() => setMembersPanelOpen(true))}
                      onOpenSettings={() => closeSidebarThen(() => openSettings())}
                      onBoardChange={(b) => closeSidebarThen(() => setActiveBoard(b))}
                    />
                  </div>
                </div>
              )}
              {/* The Board AI dock sits on the right edge; the page leaves its width free so nothing hides under it */}
              <div
                role="main"
                style={{
                  flex: 1,
                  minWidth: 0,
                  overflow: 'hidden',
                  display: 'flex',
                  flexDirection: 'column',
                  height: '100vh',
                  paddingRight: 'var(--as-dock-w, 0px)',
                  boxSizing: 'border-box',
                  position: 'relative',
                }}
              >
                {globalError && (
                  <div
                    role="alert"
                    style={{
                      // Rendered over the page, not in the layout flow, so it does not push the board down (Main Board 4)
                      position: 'absolute',
                      top: 8,
                      left: 8,
                      right: 'calc(8px + var(--as-dock-w, 0px))',
                      zIndex: 1000,
                      background: '#C4432A',
                      color: '#FFFFFF',
                      fontSize: 13,
                      padding: '10px 14px',
                      borderRadius: 8,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                    }}
                  >
                    <span>{globalError}</span>
                    <button
                      type="button"
                      onClick={() => setGlobalError(null)}
                      aria-label="Dismiss"
                      style={{
                        background: 'none',
                        border: 'none',
                        color: 'white',
                        cursor: 'pointer',
                        fontSize: '1rem',
                        lineHeight: 1,
                        padding: '0 4px',
                      }}
                    >
                      <LineIcon name="close" size={14} />
                    </button>
                  </div>
                )}
                {/* the board draws the banner under its own top bar (ai-2 AP-2); other pages keep it here */}
                {pausedBanner && !boardShown && pausedBanner}
                <div style={{ flex: 1, minHeight: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                  {overlayPage ??
                    startPage() ??
                    (aiPage && currentProjectId && !noProjects ? (
                      <AiMembersPage
                        key={aiPage.key}
                        projectId={currentProjectId}
                        projectName={currentProject?.name ?? ''}
                        humans={humanMembers}
                        initialMemberId={aiPage.memberId}
                        initialAdd={aiPage.add}
                        initialTab={aiPage.tab}
                        onBack={() => setAiPage(null)}
                        onOpenTicket={(id) => {
                          setAiPage(null);
                          openTicketModal(id);
                        }}
                        onOpenMembersModal={() => setMembersPanelOpen(true)}
                        onOpenSettings={() => openSettings()}
                        onViewOnBoard={(id) => {
                          setAiPage(null);
                          setActiveAssignee(id);
                        }}
                      />
                    ) : (
                      <>
                        <Board
                          tickets={filteredTickets}
                          allTickets={allAvailableTickets}
                          onDragEnd={handleDragEnd}
                          onNewTicket={handleOpenCreate}
                          onCardClick={handleOpenView}
                          searchQuery={searchQuery}
                          onSearchChange={setSearchQuery}
                          activeType={activeType}
                          onTypeChange={setActiveType}
                          activePriority={activePriority}
                          onPriorityChange={setActivePriority}
                          projectName={currentProject?.name ?? ''}
                          projectId={currentProjectId ?? ''}
                          viewMode={viewMode}
                          onViewModeChange={setViewMode}
                          docsRequestedPageId={docsRequest}
                          onDocsRequestHandled={() => setDocsRequest(null)}
                          onOpenSidebar={sidebarAsDrawer ? () => setSidebarDrawer(true) : undefined}
                          onOpenSettings={() => setSettingsTarget({ page: 'docs' })}
                          onOpenAiMember={(id) => setAiPage({ memberId: id, key: Date.now() })}
                          onOpenDocsPage={openDocsPage}
                          onDocsFocusChange={setDocsFocus}
                          members={members}
                          activeAssignee={activeAssignee}
                          onAssigneeChange={setActiveAssignee}
                          activityFilter={activityFilter}
                          onActivityFilterChange={handleActivityFilterChange}
                          hiddenByActivityCount={hiddenByActivityCount}
                          getActivityRecency={getActivityRecency}
                          countDeltas={countDeltas}
                          loadState={boardLoadState}
                          loadingCounts={loadingLaneCounts}
                          lanesOverride={lanesOverride}
                          statusSlot={loadingPill}
                          boardNotice={
                            blockedDragPending ? (
                              <BlockedDragNotice
                                onMoveAnyway={proceedBlockedDrag}
                                onCancel={() => setBlockedDragPending(null)}
                              />
                            ) : null
                          }
                          topBanner={pausedBanner}
                          headerActions={
                            aiState.settings && currentProjectId ? (
                              <PauseAllButton
                                projectId={currentProjectId}
                                settings={aiState.settings}
                                members={aiTeams.data ?? []}
                              />
                            ) : null
                          }
                          headerExtra={
                            <>
                              {/* the Docs header is the design's: the title, the views and New Ticket, with Ask AI and
                                  the bell carried over; Board health belongs to the board */}
                              {viewMode !== 'docs' && <BoardHealthChip />}
                              <KeepAwakeChip />
                              <AskAiButton />
                              <NotificationBellButton />
                            </>
                          }
                          filterReopened={filterReopened}
                          onFilterReopenedChange={setFilterReopened}
                          filterPending={filterPending}
                          onFilterPendingChange={setFilterPending}
                          hidePending={hidePending}
                          onHidePendingChange={setHidePending}
                          reopenedCount={reopenedCount}
                          fromIdeaCount={fromIdeaCount}
                          filterFromIdea={filterFromIdea}
                          onFilterFromIdeaChange={setFilterFromIdea}
                          pendingCount={pendingCount}
                          totalReopens30d={totalReopens30d}
                          waitingOnTicketsCount={waitingOnTicketsCount}
                          waitingOnPersonsCount={waitingOnPersonsCount}
                          onReopen={setReopenTargetTicket}
                          onPending={setPendingTargetTicket}
                          onResume={setResumeTargetTicket}
                          onDelete={(t) => handleDeleteTicket(t.id)}
                        />
                        {!boardLoadState &&
                          modalState &&
                          (modalState.mode === 'create' ? (
                            <TicketModal
                              key="create"
                              mode="create"
                              onSave={handleCreateTicket}
                              onTyped={noteDraft}
                              onClose={closeCreateForm}
                              allTickets={allAvailableTickets}
                              onOpenTicket={(t) => openTicketModal(t.id)}
                              members={members}
                            />
                          ) : modalTicket ? (
                            <TicketModal
                              key={modalTicket.id}
                              mode="view"
                              ticket={modalTicket}
                              onComeBackTo={(key) => (comeBackTo.current = key)}
                              onDelete={handleDeleteTicket}
                              onClose={closeWindow}
                              onOpenDocsPage={openDocsPage}
                              onOpenSettings={() => {
                                closeModal();
                                setSettingsTarget({ page: 'storage', setting: 'workspace' });
                              }}
                              allTickets={allAvailableTickets}
                              onOpenTicket={(t) => openTicketModal(t.id)}
                              members={members}
                            />
                          ) : null)}

                        {/* Standalone Dialogs opened from Card menus */}
                        {reopenTargetTicket && (
                          <ReopenDialog
                            ticket={reopenTargetTicket}
                            allTickets={allAvailableTickets}
                            members={members}
                            onClose={() => {
                              setReopenTargetTicket(null);
                              setReopenError(null);
                            }}
                            onConfirm={handleConfirmReopen}
                            isSubmitting={markerBusy}
                            error={reopenError}
                            onRetry={() => lastReopenPayload && handleConfirmReopen(lastReopenPayload)}
                            onViewTicket={() => {
                              const t = reopenTargetTicket;
                              setReopenTargetTicket(null);
                              setReopenError(null);
                              openTicketModal(t.id);
                            }}
                            initialReason={dropReopen?.reason}
                          />
                        )}
                        {dropReopen && !reopenTargetTicket && (
                          <ReopenDropPopover
                            ticket={dropReopen.ticket}
                            x={dropReopen.x}
                            y={dropReopen.y}
                            anchored={dropReopen.anchored}
                            isSubmitting={markerBusy}
                            onCancel={() => setDropReopen(null)}
                            onMoreOptions={(reason) => {
                              setReopenTargetTicket(dropReopen.ticket);
                              setDropReopen({ ...dropReopen, reason });
                            }}
                            onConfirm={(reason) => handleConfirmReopen({ reason: reason || undefined })}
                          />
                        )}
                        {pendingTargetTicket && (
                          <SetPendingDialog
                            ticket={pendingTargetTicket}
                            allTickets={allAvailableTickets}
                            members={members}
                            onClose={() => {
                              setPendingTargetTicket(null);
                              setPendingError(null);
                            }}
                            onConfirm={handleConfirmPending}
                            onResumeClick={() => {
                              const t = pendingTargetTicket;
                              setPendingTargetTicket(null);
                              setResumeTargetTicket(t);
                            }}
                            isSubmitting={markerBusy}
                            error={pendingError}
                          />
                        )}
                        {resumeTargetTicket && (
                          <ResumeDialog
                            ticket={resumeTargetTicket}
                            members={members}
                            onClose={() => {
                              setResumeTargetTicket(null);
                              setResumeError(null);
                            }}
                            onConfirm={handleConfirmResume}
                            isSubmitting={markerBusy}
                            error={resumeError}
                          />
                        )}
                        {closeConfirm &&
                          (() => {
                            const t = localTickets.find((x) => x.id === closeConfirm.ticketId);
                            if (!t) return null;
                            return (
                              <PendingCloseConfirm
                                ticket={t}
                                targetStatus="done"
                                allTickets={allAvailableTickets}
                                members={members}
                                onCancel={() => setCloseConfirm(null)}
                                onResumeFirst={() => {
                                  setCloseConfirm(null);
                                  setResumeTargetTicket(t);
                                }}
                                onProceed={() => {
                                  const c = closeConfirm;
                                  setCloseConfirm(null);
                                  void handleDragEnd(c.ticketId, c.newStatus, true);
                                }}
                              />
                            );
                          })()}
                      </>
                    ))}
                  {recycleBinOpen && (
                    <RecycleBin
                      tickets={wontDoTickets}
                      projectId={currentProjectId}
                      onRestore={(id) => restoreTicketMutation.mutate(id)}
                      onClose={() => setRecycleBinOpen(false)}
                    />
                  )}
                  {membersPanelOpen && currentProjectId && (
                    <MembersPanel
                      projectId={currentProjectId}
                      members={members}
                      onClose={() => setMembersPanelOpen(false)}
                      onOpenAiPage={(opts) => {
                        setMembersPanelOpen(false);
                        setAiPage({ memberId: opts?.memberId, add: opts?.add, key: Date.now() });
                      }}
                    />
                  )}
                </div>
              </div>
              <AssistDock />
              {leftAsk && activeBoard !== 'idea' && (
                <BackToAsk
                  onBack={() => {
                    closeModal();
                    setActiveBoard('idea');
                    setLeftAsk(false);
                  }}
                />
              )}
              {!modalState && <AiHoverHost />}
              {dragConfirm && (
                <DragConfirm
                  run={dragConfirm.run}
                  to={dragConfirm.to}
                  onCancel={() => {
                    dragConfirm.resolve(false);
                    setDragConfirm(null);
                  }}
                  onConfirm={() => {
                    dragConfirm.resolve(true);
                    setDragConfirm(null);
                  }}
                />
              )}
            </div>
          </NotificationsHost>
        </InsightChipsProvider>
      </AssistProvider>
    </BoardProviders>
  );
}

/**
 * "This ticket is blocked. Move to In Progress anyway?" — the card of Main Board 4: a 16 px line warning triangle,
 * a 1.5 px #E8B93A border, radius 10, Move Anyway filled #E8B93A, Cancel outlined (board MB-5). It is shown over the
 * board under the filter bar, so the header controls stay reachable.
 */
function BlockedDragNotice({ onMoveAnyway, onCancel }: Readonly<{ onMoveAnyway: () => void; onCancel: () => void }>) {
  const btn: React.CSSProperties = {
    padding: '6px 14px',
    borderRadius: 8,
    fontFamily: 'inherit',
    fontSize: 12.5,
    fontWeight: 600,
    color: '#1E2A22',
    cursor: 'pointer',
    whiteSpace: 'nowrap',
  };
  return (
    <div
      role="alertdialog"
      aria-label="Blocked ticket"
      data-testid="blocked-drag-notice"
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        padding: '12px 16px',
        borderRadius: 10,
        background: '#FEF3C7',
        border: '1.5px solid #E8B93A',
        boxShadow: '0 4px 16px rgba(30,42,34,0.12)',
      }}
    >
      <LineIcon name="warning" size={16} color="#B4791E" strokeWidth={2} />
      <span style={{ fontSize: 13, color: '#1E2A22', flexGrow: 1 }}>
        This ticket is blocked. Move to In Progress anyway?
      </span>
      <button type="button" onClick={onMoveAnyway} style={{ ...btn, border: 'none', background: '#E8B93A' }}>
        Move Anyway
      </button>
      <button type="button" onClick={onCancel} style={{ ...btn, border: '1.5px solid #E8B93A', background: 'none' }}>
        Cancel
      </button>
    </div>
  );
}

/** Where the reopen popover hangs: under the last card of the column `status` (its drop slot), else at `fallback`. */
function dropSlotPoint(
  status: Status,
  fallback: { x: number; y: number },
): { x: number; y: number; anchored?: boolean } {
  const col = document.querySelector<HTMLElement>(`[data-column-id="${status}"]`);
  if (!col) return fallback;
  const cards = col.querySelectorAll<HTMLElement>('[data-ticket-id]');
  const last = cards[cards.length - 1];
  const colRect = col.getBoundingClientRect();
  const y = last ? last.getBoundingClientRect().bottom + 8 : colRect.top + 40;
  return { x: colRect.left + 6, y, anchored: true };
}
