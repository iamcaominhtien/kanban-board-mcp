import { textAttachments } from '../utils/ticketAttachments';
import { useDialogFocus } from '../hooks/useDialogFocus';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { IdeaBulb, TestsAssumption, useIdeaLinks } from './ideas/ideaLinks';
import { IdeaRail } from './ideas/IdeaRail';
import { TicketCommentEvidence } from './ideas/UseAsEvidence';
import { ideaPlace } from './ideas/ideaSource';
import { useResolveAssumption } from '../api/ideas';
import type { IssueType, Member, Priority, Status, Ticket, TicketBranch } from '../types';
import {
  useUpdateTicket,
  useUpdateTicketStatus,
  useAddComment,
  useUpdateComment,
  useDeleteComment,
  useRestoreComment,
  useAddSubTask,
  useToggleSubTask,
  useDeleteSubTask,
  useAddWorkLog,
  useUpdateWorkLog,
  useDeleteWorkLog,
  uploadAnyFile,
  useLinkBlock,
  useUnlinkBlock,
  useAddTicketLink,
  useRemoveTicketLink,
  useAddTestCase,
  useUpdateTestCase,
  useRecordTestCaseRun,
  useDeleteTestCase,
  useTicketBranches,
  useDefaultBase,
  useWorkspaceSettings,
  useTicketWorkspace,
  uploadUrl,
} from '../api/tickets';
import { useIsViewer } from './ideas/ideaRights';
import { formatBytes } from '../utils/workspaceTree';
import { PageDraftOffer } from './ideas/PageClash';
import { useDescriptionDraft } from './useDescriptionDraft';
import { untick } from '../utils/taskBoxes';
import './ideas/ideas.css';
import { extractError } from '../api/extractError';
import { keyUsed, sendKeyed } from '../api/requestKey';
import { resolveOrigin } from '../api/resolveOrigin';
import { ActivitySection } from './ActivitySection';
import { CommentsSection } from './CommentsSection';
import { MarkdownEditor } from './MarkdownEditor';
import { itemFromUpload, usePreview } from './preview/PreviewContext';
import { SketchOwnerContext } from './sketch/SketchContext';
import { CanvasOwnerContext } from './canvas/CanvasContext';
import { FileCategoryIcon, getFileTypeMeta, formatFileSize } from '../utils/fileIcons';
import { CriteriaPanel } from './criteria/CriteriaPanel';
import { RelationsSection } from './RelationsSection';
import { TicketDocsSection } from './docs/TicketDocsSection';
import { TicketDocsHost } from './docs/TicketDocsHost';
import { TestCasesSection } from './TestCasesSection';
import { DebugSpaceSection } from './DebugSpaceSection';
import { WorkspaceSection } from './WorkspaceSection';
import { AssigneePicker } from './ai/AssigneePicker';
import { useAnswerRequest } from './ai/answerFocus';
import { usePeopleAndAiSuggest } from './ai/useMentionList';
import { AiHoverHost } from './ai/MentionPill';
import {
  ASK_AI_EVENT,
  ASSIGN_AI_EVENT,
  AiTicketContext,
  fireAiEvent,
  type AiTicketActions,
} from './ai/AiTicketContext';
import { aiApi } from '../api/ai';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ScheduleTicketBlock } from './schedules/ScheduleTicketBlock';
import { RunHeaderButton, RunHeaderChip } from './ai/RunPanel';
import { AiActivity, AiRunPanel } from './ai/activity/AiActivity';
import { openTimeline } from './aiteam/timelineLink';
import { TicketAiMenu } from './assist/TicketAi';
import { TicketChat } from './assist/TicketChat';
import { AiCompletedBadge, useAiBoardState } from './ai/aiUi';
import { BranchesSection } from './BranchesSection';
import { CreateBranchModal } from './CreateBranchModal';
import { useProject } from '../api/projects';
import { SubTicketsSection } from './SubTicketsSection';
import { SubTasksSection } from './SubTasksSection';
import { TicketTypeIcon, PriorityMark } from './icons';
import { StatusMenu, STATUS_OPTIONS } from './StatusMenu';
import { TagPill } from './TagPill';
import { TagPicker } from './TagPicker';
import { MemberAvatar } from './MemberAvatar';
import { MenuSelect } from './ui/MenuSelect';
import { useToast } from './Toast';
import { Icon } from './docs/Icon';
import { FollowBell } from './notifications-follow/FollowBell';
import { WontDoDialog } from './WontDoDialog';
import { ReopenDialog } from './ReopenDialog';
import { PendingCloseConfirm } from './PendingCloseConfirm';
import { useMarkerActions } from '../hooks/useMarkerActions';
import { useOnline } from '../hooks/useOnline';
import { SetPendingDialog } from './SetPendingDialog';
import { ResumeDialog } from './ResumeDialog';
import styles from './TicketModal.module.css';
import { LineIcon } from './ui/LineIcon';
import { StoryPage } from './StoryPage';
import { USE_GO, VERSION_OK } from './ai/release/releaseLogic';
import { Note } from './ai/release/releaseParts';
import { ReleaseScreens } from './release/ReleaseScreens';
import { TicketRelease } from './ai/release/TicketRelease';
import { ChosenForYou } from './ai/rules/ChosenForYou';
import { Fold } from './ai/code/checksMotion';
import { useUnsavedTitle } from './unsavedTitles';
import { OPEN_DIALOG } from '../utils/openDialogs';

const ESTIMATE_NUMBERS = [1, 2, 3, 5, 8, 13] as const;

/** The priority dot colours used everywhere else (New Ticket 1). */
const PRIORITY_DOT: Record<Priority, string> = {
  low: '#9BB3A4',
  medium: '#E8B93A',
  high: '#E2793D',
  critical: '#D64545',
};

/** "ui, dnd, ui" -> ["ui", "dnd"]: the tags typed in the New Ticket field. */
function parseTagList(text: string): string[] {
  return Array.from(
    new Set(
      text
        .split(',')
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean),
    ),
  );
}

const TYPE_CONFIG: Record<IssueType, { label: string }> = {
  bug: { label: 'Bug' },
  feature: { label: 'Feature' },
  task: { label: 'Task' },
  chore: { label: 'Chore' },
  story: { label: 'Story' },
  release: { label: 'Release' },
};

const STATUS_LABELS: Record<string, string> = {
  backlog: 'Backlog',
  todo: 'To Do',
  'in-progress': 'In Progress',
  review: 'Review',
  testing: 'Testing',
  done: 'Done',
  wont_do: "Won't Do",
};

/** 'user' / 'agent' are not names: show how the activity feed words them. */
function fmtActor(actor?: string | null): string | null {
  if (!actor) return null;
  return actor === 'user' ? 'You' : actor === 'agent' ? 'AI agent' : actor;
}

/** 'Oct 21' (design date format) */
function fmtShortDate(iso?: string | null): string {
  if (!iso) return 'recently';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? 'recently' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function formatDueDate(iso?: string | null): string {
  if (!iso) return 'Set date';
  try {
    const parts = iso.split('T')[0].split('-');
    if (parts.length === 3) {
      const year = Number.parseInt(parts[0], 10);
      const month = Number.parseInt(parts[1], 10) - 1;
      const day = Number.parseInt(parts[2], 10);
      const d = new Date(year, month, day);
      return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    }
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  } catch {
    return iso;
  }
}

function formatRelativeTime(iso?: string | null): string {
  if (!iso) return 'recently';
  try {
    const now = Date.now();
    const then = new Date(iso).getTime();
    if (Number.isNaN(then)) return 'recently';
    const diffMs = now - then;
    const diffSec = Math.floor(diffMs / 1000);
    const diffMin = Math.floor(diffSec / 60);
    const diffHour = Math.floor(diffMin / 60);
    const diffDay = Math.floor(diffHour / 24);

    if (diffDay > 30) {
      return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    }
    if (diffDay > 0) return `${diffDay} ${diffDay === 1 ? 'day' : 'days'} ago`;
    if (diffHour > 0) return `${diffHour} ${diffHour === 1 ? 'hour' : 'hours'} ago`;
    if (diffMin > 0) return `${diffMin} ${diffMin === 1 ? 'minute' : 'minutes'} ago`;
    return 'just now';
  } catch {
    return 'recently';
  }
}

type CreateTicketData = {
  title: string;
  description: string;
  type: IssueType;
  priority: Priority;
  status: Status;
  tags: string[];
  dueDate: string | null;
  startDate: string | null;
  estimate: number | null;
  parentId: string | null;
  wontDoReason?: string | null;
  assignee: string | null;
  createdBy: string | null;
  /** Names this create, so that a second press of Create after a lost answer makes no second ticket. */
  requestKey?: string;
  /** Of a release: what it is called, and its branch with it. */
  version?: string;
};

type TicketModalProps =
  | {
      mode: 'create';
      ticket?: undefined;
      onSave: (data: CreateTicketData) => Promise<void> | void;
      /** Told whether the form holds typed words that closing it would throw away. */
      onTyped?: (typed: boolean) => void;
      onDelete?: undefined;
      onClose: () => void;
      allTickets?: Ticket[];
      onOpenTicket?: (t: Ticket) => void;
      onOpenDocsPage?: (pageId: string) => void;
      onOpenSettings?: () => void;
      members?: Member[];
    }
  | {
      mode: 'view' | 'edit';
      ticket: Ticket;
      onSave?: undefined;
      onTyped?: undefined;
      onDelete?: (id: string) => void;
      onClose: () => void;
      allTickets?: Ticket[];
      onOpenTicket?: (t: Ticket) => void;
      /** A ticket is opened from the page of a release: closing its window comes back to that page. */
      onComeBackTo?: (releaseKey: string) => void;
      onOpenDocsPage?: (pageId: string) => void;
      /** Opens Settings on the workspace (the Workspace tab when the workspace is off). */
      onOpenSettings?: () => void;
      members?: Member[];
    };

/** What keeps a new release from being made, and the field to correct. */
interface CreateProblem {
  field: 'title' | 'version' | null;
  text: string;
}

function releaseProblem(title: string, version: string): CreateProblem | null {
  if (!title.trim()) return { field: 'title', text: 'Write a title first' };
  if (!version.trim()) return { field: 'version', text: 'Write a version first' };
  if (!VERSION_OK.test(version.trim()))
    return { field: 'version', text: 'A version can have letters, digits, “.”, “-” and “_”, and no spaces.' };
  return null;
}

/** The server says no to the version (one that is taken, a name no branch can have): that is the field to correct. */
const isAboutVersion = (err: unknown) =>
  [400, 409, 422].includes((err as { response?: { status?: number } } | null)?.response?.status ?? 0) &&
  !keyUsed(err) &&
  /\bversion\b/i.test(extractError(err) ?? '');

/**
 * Why a ticket was not made. With no answer at all it may be there: while the form is open, Create sends the same
 * request key and makes no second one; a form that is closed cannot.
 */
function createFailure(err: unknown, offline: boolean, formOpen: boolean): string {
  const used = keyUsed(err);
  if (used) {
    return `${used.ticket_id} was already created from this form, before your last change. Open it to check, or press Create Ticket again to make another one.`;
  }
  const lost = !!err && typeof err === 'object' && 'request' in err && !('response' in err && err.response);
  if (!lost) return extractError(err) || 'Failed to create ticket. Please try again.';
  if (offline) return 'You are offline. The ticket was not created: try again once you are back.';
  if (formOpen) {
    return 'The server did not answer. The ticket may have been created: check that the server is running, then press Create Ticket again. It will not be made twice.';
  }
  return 'The server did not answer. The ticket may or may not have been created: check that the server is running, and look before trying again.';
}

/** The "add as evidence" action under each comment of a ticket that belongs to an idea. */
function evidenceAction(ticketId: string) {
  return (c: { id: string; text: string }, author: string) => (
    <TicketCommentEvidence comment={{ id: c.id, body: c.text, author, ticketId }} />
  );
}

function TicketModalInner({
  mode: initialMode,
  ticket,
  onSave,
  onDelete,
  onClose,
  onTyped,
  allTickets = [],
  onOpenTicket,
  onOpenDocsPage,
  onOpenSettings,
  members = [],
}: TicketModalProps) {
  const localMode = initialMode;
  const [activeTab, setActiveTab] = useState<
    'main' | 'test_cases' | 'debug_space' | 'workspace' | 'branches' | 'activity' | 'ai'
  >('main');
  // The ticket and the AI's work on it take turns on the main tab (a tall report no longer hides the ticket)
  const [mainView, setMainView] = useState<'ticket' | 'ai'>('ticket');
  const [hasAiPane, setHasAiPane] = useState(false);
  const [aiNeedsYou, setAiNeedsYou] = useState(false);
  const aiPaneRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = aiPaneRef.current;
    if (!el) {
      setHasAiPane(false);
      return;
    }
    const read = () => {
      setHasAiPane(el.childElementCount > 0);
      // the lead asked a question and waits for the answer
      setAiNeedsYou(!!el.querySelector('[data-testid="active-run-card"][data-state="needs_input"]'));
    };
    read();
    const watch = new MutationObserver(read);
    watch.observe(el, { childList: true, subtree: true });
    return () => watch.disconnect();
  }, [activeTab, ticket?.id]);
  useEffect(() => setMainView('ticket'), [ticket?.id]);
  // the notice's Answer on a question of this ticket: the card is in the thread, on the main tab
  useAnswerRequest(ticket?.id, () => {
    setActiveTab('main');
    setMainView('ticket');
  });
  // Which run the AI tab shows (set by the run links of the thread and the hover cards)
  const queryClient = useQueryClient();
  const mentionList = usePeopleAndAiSuggest(members);
  const [aiRunId, setAiRunId] = useState<string | null>(null);
  const openTicketId = ticket?.id ?? null;
  const aiTicketActions = useMemo<AiTicketActions>(
    () => ({
      ticketId: openTicketId,
      ask: (memberId) => {
        setActiveTab('main');
        window.setTimeout(() => openTicketId && fireAiEvent(ASK_AI_EVENT, openTicketId, memberId), 60);
      },
      assign: (memberId) => {
        setActiveTab('main');
        window.setTimeout(() => openTicketId && fireAiEvent(ASSIGN_AI_EVENT, openTicketId, memberId), 60);
      },
      // the run itself is on the ticket's AI tab (the AI activity shows its card and opens it there)
      openRun: (runId) => {
        setAiRunId(runId);
        setMainView('ticket');
        setActiveTab('ai');
      },
    }),
    [openTicketId],
  );
  // The AI chat docked in the ticket page (design/screens/ai-where-you-work.md, B); Ctrl+J opens and closes it
  const { members: aiMembers } = useAiBoardState();
  const [chatOpen, setChatOpen] = useState(false);
  const aiChatAvailable = aiMembers.size > 0;
  const toggleChat = useCallback((open?: boolean) => setChatOpen((v) => open ?? !v), []);
  useEffect(() => {
    if (!openTicketId || !aiChatAvailable) return undefined;
    // capture phase: this runs before the board-wide Ctrl+J; inside an editor Ctrl+J belongs to its /ai menu
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'j') return;
      if ((e.target as Element | null)?.closest?.('[data-ai-editor]')) return;
      e.preventDefault();
      e.stopPropagation();
      setChatOpen((v) => !v);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [openTicketId, aiChatAvailable]);
  const { data: workspaceSettings } = useWorkspaceSettings();
  const workspaceEnabled = workspaceSettings?.enabled !== false;
  // Header tooltip "Workspace — 6 files · 12.4 MB" (comp-2 WS-2), from the same query the Workspace tab reads
  const { data: wsInfo } = useTicketWorkspace(workspaceEnabled && ticket ? ticket.id : '');
  const wsTooltip =
    wsInfo?.exists && wsInfo.fileCount > 0
      ? `Workspace — ${wsInfo.fileCount} ${wsInfo.fileCount === 1 ? 'file' : 'files'} · ${formatBytes(wsInfo.totalBytes)}`
      : 'Workspace';

  const [title, setTitle] = useState(ticket?.title ?? '');
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const titleEditingRef = useRef(isEditingTitle);
  titleEditingRef.current = isEditingTitle;
  // the words of a title that is not saved yet: they stay on screen while the save fails or waits for the network
  const [unsaved, holdTitle] = useUnsavedTitle(ticket?.id);
  const titleHeadingRef = useRef<HTMLHeadingElement>(null);
  const titleFocusBack = useRef(false);
  useEffect(() => {
    if (!isEditingTitle && titleFocusBack.current) {
      titleFocusBack.current = false;
      titleHeadingRef.current?.focus();
    }
  }, [isEditingTitle]);
  const resolveAssumption = useResolveAssumption();
  const [description, setDescription] = useState(ticket?.description ?? '');
  const [status, setStatus] = useState<Status>(ticket?.status ?? 'backlog');
  const [priority, setPriority] = useState<Priority>(ticket?.priority ?? 'medium');
  const [tags, setTags] = useState<string[]>(ticket?.tags ?? []);
  // New Ticket: the Tags field as typed ("ui, dnd"); `tags` is what it parses to
  const [tagsText, setTagsText] = useState('');
  const [type, setType] = useState<IssueType>(ticket?.type ?? 'task');
  const [dueDate, setDueDate] = useState<string | null>(ticket?.dueDate ?? null);
  const [startDate, setStartDate] = useState<string | null>(ticket?.startDate ?? null);
  const [blockAcs, setBlockAcs] = useState(ticket?.blockDoneIfAcsIncomplete ?? false);
  const [blockTcs, setBlockTcs] = useState(ticket?.blockDoneIfTcsIncomplete ?? false);
  const [blockTester, setBlockTester] = useState(ticket?.blockDoneIfTesterIncomplete ?? false);
  const [estimate, setEstimate] = useState<number | null>(ticket?.estimate ?? null);
  const [assignee, setAssignee] = useState<string | null>(ticket?.assignee ?? null);
  const [wontDoReason, setWontDoReason] = useState<string | null>(ticket?.wontDoReason ?? null);
  const [isWontDoOpen, setIsWontDoOpen] = useState(false);
  const [isSubmittingWontDo, setIsSubmittingWontDo] = useState(false);

  const [isReopenOpen, setIsReopenOpen] = useState(false);
  const [isSubmittingReopen, setIsSubmittingReopen] = useState(false);

  const [isPendingOpen, setIsPendingOpen] = useState(false);
  const [isSubmittingPending, setIsSubmittingPending] = useState(false);

  const [isResumeOpen, setIsResumeOpen] = useState(false);
  const [isSubmittingResume, setIsSubmittingResume] = useState(false);

  // The expanded / collapsed choice of the Reopen history is remembered per browser (TicketReopen D4)
  const [showReopenHistory, setShowReopenHistoryRaw] = useState<boolean>(() => {
    try {
      return localStorage.getItem('kanban.reopenHistoryOpen') !== '0';
    } catch {
      return true;
    }
  });
  const setShowReopenHistory = (v: boolean | ((prev: boolean) => boolean)) =>
    setShowReopenHistoryRaw((prev) => {
      const next = typeof v === 'function' ? v(prev) : v;
      try {
        localStorage.setItem('kanban.reopenHistoryOpen', next ? '1' : '0');
      } catch {
        /* storage unavailable: the choice just is not remembered */
      }
      return next;
    });
  const [dismissPrompt, setDismissPrompt] = useState(false);
  const reopenHistoryRef = useRef<HTMLDivElement>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const openRelease = useOpenByKey(allTickets, onOpenTicket);
  // a new release: its version, and what has to be corrected
  const [version, setVersion] = useState('');
  const [problem, setProblem] = useState<CreateProblem | null>(null);
  const versionInputRef = useRef<HTMLInputElement>(null);
  const showSaveError = useCallback((el: HTMLDivElement | null) => el?.scrollIntoView?.({ block: 'nearest' }), []);
  const [creating, setCreating] = useState(false);
  // false once the dialog is gone: a late answer to Create must not close whatever is open by then
  const shownRef = useRef(true);
  useEffect(() => {
    shownRef.current = true;
    return () => {
      shownRef.current = false;
    };
  }, []);

  const toast = useToast();
  const updateTicketMutation = useUpdateTicket();
  // title saves of their own: sent one after the other, so the words typed last are the ones kept
  const updateTitleMutation = useUpdateTicket('ticket-title');
  // a viewer of the board ticks nothing
  const viewer = useIsViewer(ticket?.projectId ?? null);
  const addCommentMutation = useAddComment();
  const updateCommentMutation = useUpdateComment();
  const deleteCommentMutation = useDeleteComment();
  const restoreCommentMutation = useRestoreComment();
  const [focusCommentId, setFocusCommentId] = useState<string | null>(null);
  const updateTicketStatusMutation = useUpdateTicketStatus();
  const addSubTaskMutation = useAddSubTask();
  const toggleSubTaskMutation = useToggleSubTask();
  const deleteSubTaskMutation = useDeleteSubTask();
  const addWorkLogMutation = useAddWorkLog();
  const updateWorkLogMutation = useUpdateWorkLog();
  const deleteWorkLogMutation = useDeleteWorkLog();
  const addTestCaseMutation = useAddTestCase();
  const updateTestCaseMutation = useUpdateTestCase();
  const recordTestCaseRunMutation = useRecordTestCaseRun();
  const deleteTestCaseMutation = useDeleteTestCase();
  const linkBlockMutation = useLinkBlock();
  const unlinkBlockMutation = useUnlinkBlock();
  const addTicketLinkMutation = useAddTicketLink(ticket?.projectId ?? '');
  const removeTicketLinkMutation = useRemoveTicketLink(ticket?.projectId ?? '');

  const { data: ticketBranches = [] } = useTicketBranches(ticket?.id ?? '');
  // the repository's own default branch (main, else master…), shown as the baseline instead of a hard-coded main
  const baseName = useDefaultBase(ticket?.id ?? '').data ?? 'main';
  const { data: project } = useProject(ticket?.projectId ?? '');
  const [repoPathDraft, setRepoPathDraft] = useState('');
  const [isEditingRepo, setIsEditingRepo] = useState(false);
  const effectiveRepoPath = ticket?.repoPath || project?.repoPath || null;

  async function saveTicketRepo(path: string) {
    if (!ticket) return;
    try {
      await updateTicketMutation.mutateAsync({
        ticketId: ticket.id,
        data: { repoPath: path.trim() ? path : null },
      });
      setIsEditingRepo(false);
      toast.success(path.trim() ? 'Ticket repository set' : 'Using project repository');
    } catch (err) {
      toast.error("Couldn't set repository", extractError(err));
    }
  }

  const [isBranchPopoverOpen, setIsBranchPopoverOpen] = useState(false);
  const preview = usePreview();
  const attFileInputRef = useRef<HTMLInputElement>(null);

  async function handleDirectAttachmentUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !ticket) return;
    try {
      const res = await uploadAnyFile(file);
      const currentDesc = description || '';
      const separator = currentDesc.trim() ? '\n\n' : '';
      const nextDesc = `${currentDesc}${separator}${res.markdown}`;
      setDescription(nextDesc);
      updateTicketMutation.mutate({
        ticketId: ticket.id,
        data: { description: nextDesc },
      });
      toast.success('Attached file', file.name);
    } catch (err) {
      toast.error("Couldn't attach file", extractError(err));
    } finally {
      if (attFileInputRef.current) attFileInputRef.current.value = '';
    }
  }
  const [selectedBranchName, setSelectedBranchName] = useState<string | null>(null);
  const [isCreateBranchModalOpen, setIsCreateBranchModalOpen] = useState(false);
  const branchContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (branchContainerRef.current && !branchContainerRef.current.contains(e.target as Node)) {
        setIsBranchPopoverOpen(false);
      }
    }
    if (isBranchPopoverOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isBranchPopoverOpen]);

  const [visible, setVisible] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const dateInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    requestAnimationFrame(() => setVisible(true));
  }, []);

  // Copy server state into the local form state (also used to roll back a rejected edit)
  function applyTicket(ticket: Ticket) {
    // Don't write over a title being typed: a save of another field, or someone else's change, can answer meanwhile
    if (!titleEditingRef.current) setTitle(ticket.title);
    // Don't clobber a description that is still waiting to be saved
    if (pendingDescRef.current?.ticketId !== ticket.id) setDescription(ticket.description);
    setStatus(ticket.status);
    setPriority(ticket.priority);
    setTags(ticket.tags);
    setType(ticket.type);
    setDueDate(ticket.dueDate ?? null);
    setStartDate(ticket.startDate ?? null);
    setEstimate(ticket.estimate ?? null);
    setAssignee(ticket.assignee ?? null);
    setWontDoReason(ticket.wontDoReason ?? null);
    setBlockAcs(ticket.blockDoneIfAcsIncomplete);
    setBlockTcs(ticket.blockDoneIfTcsIncomplete);
    setBlockTester(ticket.blockDoneIfTesterIncomplete ?? false);
  }

  // Keep in sync if ticket changes
  useEffect(() => {
    if (ticket) {
      applyTicket(ticket);
      setIsFullscreen(false);
    }
  }, [ticket]);

  function handleClose() {
    setVisible(false);
    setIsFullscreen(false);
    setTimeout(onClose, 150);
  }
  // New Ticket: Esc or a click outside is easily a slip, so typed words are not thrown away without asking. Cancel and
  // the close button say it outright
  const [askLeave, setAskLeave] = useState(false);
  const typed = !ticket && [title, description, tagsText, version].some((words) => words.trim() !== '');
  const asking = askLeave && typed;
  useEffect(() => {
    onTyped?.(typed);
    return () => onTyped?.(false);
  }, [typed, onTyped]);
  function keepWriting() {
    setAskLeave(false);
    titleInputRef.current?.focus();
  }
  function closeBySlip() {
    if (!typed) handleClose();
    else if (!askLeave) setAskLeave(true);
    else keepWriting();
  }
  // a reload, or Back out of the app, asks as well
  useEffect(() => {
    if (!typed) return undefined;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [typed]);
  const createFormRef = useRef(!ticket);
  createFormRef.current = !ticket;
  const closeBySlipRef = useRef(closeBySlip);
  closeBySlipRef.current = closeBySlip;
  // focus goes into the dialog on open and back to the card (or button) that opened it on close; in the New Ticket form
  // Esc closes from a field too (the window listener below leaves fields alone)
  const panelRef = useRef<HTMLDivElement>(null);
  useDialogFocus(
    panelRef,
    () => {
      if (localMode === 'create' || !ticket) closeBySlipRef.current();
    },
    // the card may have moved to another column (a new element) while the ticket was open
    () =>
      ticket
        ? (document
            .querySelector<HTMLElement>(`[data-ticket-id="${ticket.id}"]`)
            ?.closest<HTMLElement>('[role="button"]') ?? null)
        : null,
  );

  // Esc closes the ticket unless something inside is using it (a field, the doc side panel, another dialog)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const el = document.activeElement as HTMLElement | null;
      // a tick box is a control, not a field: nothing is typed into it
      const field =
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(el?.tagName ?? '') && !el?.matches('input[type="checkbox"]');
      if (el && (el.isContentEditable || field)) return;
      if (document.querySelectorAll(OPEN_DIALOG).length > 1) return;
      // the New Ticket form hears Escape from inside itself: one press must not count twice
      if (el && panelRef.current?.contains(el) && createFormRef.current) return;
      closeBySlipRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Description edits are debounced (one PATCH per pause, not per keystroke) and flushed on blur/close/switch
  const pendingDescRef = useRef<{ ticketId: string; value: string } | null>(null);
  const descTimerRef = useRef<number | null>(null);
  const flushDescRef = useRef<(failed?: () => void) => void>(() => {});
  const descDraft = useDescriptionDraft(ticket?.id, ticket?.description ?? '');
  flushDescRef.current = (failed) => {
    if (descTimerRef.current !== null) {
      window.clearTimeout(descTimerRef.current);
      descTimerRef.current = null;
    }
    const pending = pendingDescRef.current;
    pendingDescRef.current = null;
    if (!pending) return;
    descDraft
      .track(pending.ticketId, pending.value, () =>
        updateTicketMutation.mutateAsync({ ticketId: pending.ticketId, data: { description: pending.value } }),
      )
      .then(() => {
        // saved after all: the message about the save that failed goes
        const told = descFailedToast.current;
        if (told?.ticketId !== pending.ticketId) return;
        toast.removeToast(told.id);
        descFailedToast.current = null;
      })
      .catch((err) => {
        if (descFailedToast.current) toast.removeToast(descFailedToast.current.id);
        const id = toast.error("Couldn't save changes", extractError(err));
        descFailedToast.current = { ticketId: pending.ticketId, id };
        failed?.();
      });
  };
  const descFailedToast = useRef<{ ticketId: string; id: string } | null>(null);
  // what the server holds now, for a save that answers long after it was sent
  const savedDescRef = useRef('');
  savedDescRef.current = ticket?.description ?? '';
  /** A tick is saved at once, and one the server did not take is not left showing. */
  function tickDescription(next: string, before: string, box: number) {
    if (!ticket) return;
    const id = ticket.id;
    setDescription(next);
    scheduleDescriptionSave(next);
    flushDescRef.current(() => {
      // words typed since are waiting to be sent: they carry the tick with them
      if (!shownRef.current || shownTicketRef.current !== id || pendingDescRef.current) return;
      setDescription((shown) => {
        const truth = untick(shown, savedDescRef.current, before, box);
        descDraft.keep(id, truth);
        return truth;
      });
    });
  }
  const shownTicketRef = useRef(ticket?.id);
  shownTicketRef.current = ticket?.id;
  function scheduleDescriptionSave(value: string) {
    if (!ticket) return;
    pendingDescRef.current = { ticketId: ticket.id, value };
    descDraft.keep(ticket.id, value);
    if (descTimerRef.current !== null) window.clearTimeout(descTimerRef.current);
    descTimerRef.current = window.setTimeout(() => flushDescRef.current(), 800);
  }
  const currentTicketId = ticket?.id;
  useEffect(() => {
    return () => flushDescRef.current();
  }, [currentTicketId]);

  // Fast inline update for properties in View mode
  function autoSaveField<K extends keyof Ticket>(field: K, val: Ticket[K], opts?: { start?: boolean }) {
    if (!ticket) return;
    updateTicketMutation.mutate(
      { ticketId: ticket.id, data: { [field]: val }, start: opts?.start },
      {
        onError: (err) => {
          toast.error("Couldn't save changes", extractError(err));
          applyTicket(ticket); // the server refused the edit: show what is really saved
        },
      },
    );
  }

  function saveTitle(value: string) {
    if (!ticket) return;
    const ticketId = ticket.id;
    holdTitle(ticketId, { value, failed: false });
    // awaited, not callbacks of `mutate`: a save of another field sent meanwhile would silence those
    updateTitleMutation
      .mutateAsync({ ticketId, data: { title: value } })
      // only the latest words are followed: an older save that ends later must not clear or restore them
      .then(() => holdTitle(ticketId, null, value))
      .catch((err) => {
        toast.error("Couldn't save changes", extractError(err));
        holdTitle(ticketId, { value, failed: true }, value);
      });
  }

  const titleOpenedRef = useRef('');
  function startTitleEdit() {
    titleOpenedRef.current = unsaved?.value ?? ticket?.title ?? '';
    setTitle(titleOpenedRef.current);
    setIsEditingTitle(true);
  }

  function handleTitleBlur() {
    setIsEditingTitle(false);
    const words = title.trim();
    const waiting = !!unsaved && !unsaved.failed;
    // nothing typed sends nothing; words that failed to save are sent again
    if (!words || (words === titleOpenedRef.current && !unsaved?.failed)) return;
    // the saved title typed back is sent too while another is on its way, or that one would land on top of it
    if (words !== ticket?.title || waiting) saveTitle(words);
    else if (ticket) holdTitle(ticket.id, null);
  }

  const [closeConfirmStatus, setCloseConfirmStatus] = useState<'done' | 'wont_do' | null>(null);

  function handleStatusChange(newStatus: Status, confirmed = false) {
    if (ticket?.type === 'release' && newStatus === 'done') {
      toast.warning(...USE_GO);
      return;
    }
    // A pending ticket that is closed loses its flag: confirm first (TicketPending E2)
    if (ticket?.pending && (newStatus === 'done' || newStatus === 'wont_do') && !confirmed) {
      setCloseConfirmStatus(newStatus);
      return;
    }
    if (newStatus === 'wont_do') {
      setIsWontDoOpen(true);
      return;
    }
    const prevStatus = status;
    setStatus(newStatus);
    if (!ticket) return;

    if (prevStatus === 'wont_do') {
      setWontDoReason(null);
      updateTicketMutation.mutate(
        { ticketId: ticket.id, data: { status: newStatus, wontDoReason: null } },
        {
          onSuccess: () => toast.success('Ticket restored', `${ticket.id} moved to ${newStatus}`),
          onError: (err) => {
            toast.error("Couldn't save changes", extractError(err));
            applyTicket(ticket);
          },
        },
      );
    } else if (newStatus === 'done') {
      // the board can refuse Done (open criteria or test cases, a ticket that still blocks this one): say so only
      // once it is saved
      updateTicketMutation.mutate(
        { ticketId: ticket.id, data: { status: 'done' } },
        {
          onSuccess: () => toast.success('Moved to Done', `${ticket.id} · ${ticket.title}`),
          onError: (err) => {
            toast.error("Couldn't move to Done", extractError(err));
            applyTicket(ticket);
          },
        },
      );
    } else {
      autoSaveField('status', newStatus);
    }
  }

  async function handleConfirmWontDo(reason: string) {
    if (!ticket) return;
    setIsSubmittingWontDo(true);
    try {
      await updateTicketMutation.mutateAsync({
        ticketId: ticket.id,
        data: { status: 'wont_do', wontDoReason: reason.trim() },
      });
      setStatus('wont_do');
      setWontDoReason(reason.trim());
      setIsWontDoOpen(false);
      toast.success("Marked as Won't Do", `${ticket.id} moved to Recycle Bin`);
    } catch (err) {
      toast.error("Couldn't mark as Won't Do", extractError(err));
    } finally {
      setIsSubmittingWontDo(false);
    }
  }

  async function handleRestoreFromWontDo() {
    if (!ticket) return;
    try {
      await updateTicketMutation.mutateAsync({
        ticketId: ticket.id,
        data: { status: 'backlog', wontDoReason: null },
      });
      setStatus('backlog');
      setWontDoReason(null);
      toast.success('Ticket restored', `${ticket.id} moved back to Backlog`);
    } catch (err) {
      toast.error("Couldn't restore ticket", extractError(err));
    }
  }

  const markers = useMarkerActions(members);
  const online = useOnline();
  const [reopenError, setReopenError] = useState<string | null>(null);
  const [pendingError, setPendingError] = useState<string | null>(null);
  const [resumeError, setResumeError] = useState<string | null>(null);
  const [lastReopenPayload, setLastReopenPayload] = useState<Parameters<typeof markers.reopen>[1] | null>(null);

  async function handleConfirmReopen(payload: Parameters<typeof markers.reopen>[1]) {
    if (!ticket) return;
    setIsSubmittingReopen(true);
    setReopenError(null);
    setLastReopenPayload(payload);
    try {
      await markers.reopen(ticket, payload);
      setStatus('todo');
      setIsReopenOpen(false);
    } catch (err) {
      setReopenError(extractError(err));
    } finally {
      setIsSubmittingReopen(false);
    }
  }

  async function handleConfirmPending(payload: Parameters<typeof markers.setPending>[1]) {
    if (!ticket) return;
    setIsSubmittingPending(true);
    setPendingError(null);
    try {
      await markers.setPending(ticket, payload);
      setIsPendingOpen(false);
    } catch (err) {
      setPendingError(extractError(err));
    } finally {
      setIsSubmittingPending(false);
    }
  }

  async function handleConfirmResume(payload: { reason?: string; addComment?: boolean }) {
    if (!ticket) return;
    setIsSubmittingResume(true);
    setResumeError(null);
    try {
      await markers.resume(ticket, payload);
      setIsResumeOpen(false);
    } catch (err) {
      setResumeError(extractError(err));
    } finally {
      setIsSubmittingResume(false);
    }
  }

  useEffect(() => {
    function handleGlobalKeyDown(e: KeyboardEvent) {
      const activeTag = (document.activeElement?.tagName || '').toLowerCase();
      if (
        activeTag === 'input' ||
        activeTag === 'textarea' ||
        (document.activeElement as HTMLElement)?.isContentEditable
      ) {
        return;
      }
      if (isReopenOpen || isPendingOpen || isResumeOpen || isWontDoOpen) {
        return;
      }
      // an editor or viewer opened from this ticket (canvas, sketch, draw.io, AI) is on top: its keys are its own
      // (P is Present on a canvas)
      if (document.querySelector('[data-canvas-layer], [data-sketch-layer], [data-diagram-layer], [data-ai-layer]')) {
        return;
      }
      if (e.key === 'r' || e.key === 'R') {
        if (status === 'done' || status === 'wont_do') {
          e.preventDefault();
          setIsReopenOpen(true);
        }
      } else if (e.key === 'p' || e.key === 'P') {
        if (status !== 'done' && status !== 'wont_do') {
          e.preventDefault();
          if (ticket?.pending) {
            setIsResumeOpen(true);
          } else {
            setIsPendingOpen(true);
          }
        }
      }
    }
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [status, ticket?.pending, isReopenOpen, isPendingOpen, isResumeOpen, isWontDoOpen]);

  function handlePriorityChange(newPriority: Priority) {
    setPriority(newPriority);
    autoSaveField('priority', newPriority);
  }

  function handleTypeChange(newType: IssueType) {
    setType(newType);
    autoSaveField('type', newType);
  }

  /** `start: false`: an AI team gets the ticket without its lead starting. */
  function handleAssigneeChange(newAssignee: string | null, start = true) {
    setAssignee(newAssignee);
    autoSaveField('assignee', newAssignee, { start });
  }

  function handleEstimateChange(newEst: number | null) {
    setEstimate(newEst);
    autoSaveField('estimate', newEst);
  }

  function handleRemoveTag(tagToRemove: string) {
    const nextTags = tags.filter((t) => t !== tagToRemove);
    setTags(nextTags);
    autoSaveField('tags', nextTags);
  }

  function handleAddTag(tag: string) {
    const trimmed = tag.trim().toLowerCase();
    if (!trimmed || tags.includes(trimmed)) return;
    const nextTags = [...tags, trimmed];
    setTags(nextTags);
    if (ticket) autoSaveField('tags', nextTags);
  }

  function handleCopyId() {
    if (!ticket) return;
    void navigator.clipboard.writeText(ticket.id);
    toast.info('Copied ticket ID', ticket.id);
  }

  // this form's create, until the server answers: a new form is a new ticket
  const createKey = useRef<string | null>(null);

  function showProblem(found: CreateProblem) {
    setProblem(found);
    if (found.field) (found.field === 'title' ? titleInputRef : versionInputRef).current?.focus();
  }

  /** What the form of a new ticket sends. */
  function createData(): CreateTicketData {
    return {
      title: title.trim(),
      description,
      type,
      status: 'backlog',
      priority,
      tags,
      dueDate: dueDate || null,
      startDate: startDate || null,
      estimate,
      parentId: null,
      assignee,
      createdBy: null,
      ...(type === 'release' ? { version: version.trim() } : {}),
    };
  }

  async function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (creating) return;
    const isRelease = type === 'release';
    const wrong = isRelease ? releaseProblem(title, version) : null;
    if (wrong) {
      showProblem(wrong);
      return;
    }
    if (!title.trim()) return;
    setSaveError(null);
    setProblem(null);
    setCreating(true);
    // asked before sending: a network that drops with the request on its way says nothing about what arrived
    const offline = !navigator.onLine;

    try {
      if (onSave) {
        const data = createData();
        await sendKeyed(createKey, async (requestKey) => onSave({ ...data, requestKey }));
      }
      if (shownRef.current) handleClose();
    } catch (err) {
      const why = createFailure(err, offline, shownRef.current);
      if (shownRef.current && isRelease) showProblem({ field: isAboutVersion(err) ? 'version' : null, text: why });
      else if (shownRef.current) setSaveError(why);
      else toast.error(`Couldn't create “${title.trim()}”`, why);
    } finally {
      setCreating(false);
    }
  }

  const assigneeMember = members.find((m) => m.id === assignee);
  const childTickets = ticket ? allTickets.filter((t) => t.parentId === ticket.id) : [];
  const childEstimates = childTickets.map((t) => t.estimate).filter((e): e is number => e != null);
  const rolledUpEstimate = childEstimates.length > 0 ? childEstimates.reduce((a, b) => a + b, 0) : null;
  // Files on their way up from the description: the Attachments zone shows them while they upload (comp-2 ATT-3)
  const [uploadingFiles, setUploadingFiles] = useState<{ id: number; name: string; image: boolean }[]>([]);
  const uploadSeq = useRef(0);
  const trackedUpload = useCallback(async (file: File) => {
    const id = ++uploadSeq.current;
    setUploadingFiles((prev) => [...prev, { id, name: file.name, image: file.type.startsWith('image/') }]);
    try {
      return await uploadAnyFile(file);
    } finally {
      setUploadingFiles((prev) => prev.filter((f) => f.id !== id));
    }
  }, []);
  // Every tag used in the project, for the tag picker's suggestions
  const projectTags = useMemo(() => Array.from(new Set(allTickets.flatMap((t) => t.tags ?? []))), [allTickets]);
  const parentTicket = ticket?.parentId ? allTickets.find((t) => t.id === ticket.parentId) : undefined;
  const grandparentTicket = parentTicket?.parentId ? allTickets.find((t) => t.id === parentTicket.parentId) : undefined;
  // A ticket holds sub-tickets one level deep; a Story's tickets can hold them too (Story > ticket > sub-ticket)
  const canHaveSubTickets = !ticket?.parentId || parentTicket?.type === 'story' || childTickets.length > 0;
  const pendingBlockerTicket = ticket?.pendingTicketId
    ? allTickets.find((t) => t.id === ticket.pendingTicketId)
    : undefined;

  // View switchers tooltips & status dots
  const allRelevantTestCases = [...(ticket?.testCases ?? []), ...childTickets.flatMap((ct) => ct.testCases ?? [])];
  const passCount = allRelevantTestCases.filter((tc) => tc.status === 'pass').length;
  const failCount = allRelevantTestCases.filter((tc) => tc.status === 'fail').length;
  const runningCount = allRelevantTestCases.filter((tc) => tc.status === 'running').length;
  const pendingCount = allRelevantTestCases.filter((tc) => tc.status === 'pending').length;
  const disagreeCount = allRelevantTestCases.filter((tc) => tc.disagreement).length;
  const tcDotColor =
    disagreeCount > 0
      ? '#D9822B'
      : failCount > 0
        ? '#C4432A'
        : runningCount > 0
          ? '#2F6FB0'
          : passCount > 0
            ? '#2E6F40'
            : undefined;
  const tcParts: string[] = [];
  if (passCount > 0) tcParts.push(`${passCount} pass`);
  if (failCount > 0) tcParts.push(`${failCount} fail`);
  if (runningCount > 0) tcParts.push(`${runningCount} running`);
  if (pendingCount > 0) tcParts.push(`${pendingCount} pending`);
  if (disagreeCount > 0) tcParts.push(`${disagreeCount} disagree`);
  const tcTooltip = tcParts.length > 0 ? `Test — ${tcParts.join(' · ')}` : 'Test Cases';

  const wlList = ticket?.workLog ?? [];
  // A "blocked" entry stops counting once a later "resolved" entry exists
  const latestResolvedAt = wlList
    .filter((w) => w.kind === 'resolved')
    .reduce((max, w) => Math.max(max, new Date(w.at).getTime()), 0);
  const blockedCount = wlList.filter((w) => w.kind === 'blocked' && new Date(w.at).getTime() > latestResolvedAt).length;
  const wlDotColor = blockedCount > 0 ? '#C4432A' : wlList.length > 0 ? '#2E6F40' : undefined;
  const wlTooltip =
    wlList.length > 0
      ? `Debug — ${wlList.length} ${wlList.length === 1 ? 'entry' : 'entries'}${blockedCount > 0 ? ` · ${blockedCount} blocked` : ''}`
      : 'Debug Space';

  // ══════════════════════════════════════════════════════════════
  // RENDER: CREATE MODE (New Ticket)
  // ══════════════════════════════════════════════════════════════
  if (localMode === 'create' || !ticket) {
    return (
      <div className={`${styles.overlay} ${visible ? styles.overlayVisible : ''}`}>
        {/* the page round the dialog: a click on it is easily a slip; the focus stays where the person was typing */}
        <button
          type="button"
          className={styles.backdrop}
          tabIndex={-1}
          aria-hidden="true"
          onMouseDown={(e) => e.preventDefault()}
          onClick={closeBySlip}
        />
        <div
          role="dialog"
          aria-modal="true"
          aria-label="New ticket"
          ref={panelRef}
          tabIndex={-1}
          className={`${styles.panel} ${styles.panelNew} ${visible ? styles.panelVisible : ''}`}
          onClick={(e) => e.stopPropagation()}
        >
          <div className={styles.newModalHeader}>
            <span className={styles.newModalTitle}>New Ticket</span>
            <button type="button" aria-label="Close" className={styles.closeBtn} onClick={handleClose}>
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
              >
                <path d="M6 6L18 18" />
                <path d="M18 6L6 18" />
              </svg>
            </button>
          </div>

          <form onSubmit={handleCreateSubmit}>
            <div className={styles.newModalBody}>
              {saveError && (
                <div
                  role="alert"
                  // the form may be scrolled down when the answer comes: the reason must not stay out of view
                  ref={showSaveError}
                  style={{
                    color: '#C4432A',
                    fontSize: 13,
                    background: '#FBE7E4',
                    padding: '8px 12px',
                    borderRadius: 6,
                  }}
                >
                  {saveError}
                </div>
              )}

              <Fold show={!!problem}>
                <Note tone="bad">{problem?.text}</Note>
              </Fold>

              <div className={styles.ntField}>
                <span className={styles.ntLabel}>Title</span>
                <input
                  ref={titleInputRef}
                  className={styles.ntInput}
                  placeholder="Ticket title…"
                  value={title}
                  aria-label="Title"
                  aria-invalid={(type === 'release' && problem?.field === 'title') || undefined}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    setProblem(null);
                  }}
                  autoFocus
                />
              </div>

              <div className={styles.ntField}>
                <span className={styles.ntLabel}>Type</span>
                <div className={styles.typeButtonsGrid}>
                  {(['task', 'bug', 'feature', 'chore', 'story', 'release'] as IssueType[]).map((t) => (
                    <button
                      key={t}
                      type="button"
                      className={`${styles.ntTypeBtn} ${type === t ? styles.ntTypeBtnActive : ''}`}
                      aria-pressed={type === t}
                      onClick={() => {
                        setType(t);
                        setProblem(null);
                      }}
                    >
                      <TicketTypeIcon type={t} size={13} />
                      {TYPE_CONFIG[t].label}
                    </button>
                  ))}
                </div>
              </div>

              {type === 'release' && (
                <div className={styles.ntField}>
                  <label className={styles.ntLabel} htmlFor="new-ticket-version">
                    Version
                  </label>
                  <input
                    ref={versionInputRef}
                    id="new-ticket-version"
                    className={`${styles.ntInput} ${styles.ntInputPlain}`}
                    placeholder="5.12"
                    maxLength={60}
                    autoComplete="off"
                    aria-describedby="new-ticket-version-hint"
                    aria-invalid={problem?.field === 'version' || undefined}
                    value={version}
                    onChange={(e) => {
                      setVersion(e.target.value);
                      setProblem(null);
                    }}
                  />
                  <span id="new-ticket-version-hint" className={styles.ntHint}>
                    {VERSION_OK.test(version.trim())
                      ? `Branch: release/${version.trim()}`
                      : 'The branch gets its name from it: release/<version>'}
                  </span>
                </div>
              )}

              <div className={styles.ntField}>
                <span className={styles.ntLabel}>Description</span>
                {/* The boxed editor with its compact toolbar shows at rest (New Ticket 1, comp-2 NT-4) */}
                <MarkdownEditor
                  value={description}
                  onChange={setDescription}
                  startInEditMode
                  focusOnMount={false}
                  disableClickOutside
                  compact
                  onUploadFile={uploadAnyFile}
                  onUploadImage={uploadAnyFile}
                />
              </div>

              {/* Priority dot chips Low…Critical on their own line, Assignee dropdown on the right (comp-2 NT-1, NT-3) */}
              <div style={{ display: 'flex', gap: 20, alignItems: 'flex-start' }}>
                <div className={styles.ntField} style={{ flex: 1 }}>
                  <span className={styles.ntLabel}>Priority</span>
                  <div className={styles.priorityChips} role="radiogroup" aria-label="Priority">
                    {(['low', 'medium', 'high', 'critical'] as Priority[]).map((p) => (
                      <button
                        key={p}
                        type="button"
                        role="radio"
                        aria-checked={priority === p}
                        className={`${styles.ntPriorityChip} ${priority === p ? styles.ntPriorityChipActive : ''}`}
                        onClick={() => setPriority(p)}
                      >
                        <span
                          aria-hidden="true"
                          style={{ width: 6, height: 6, borderRadius: '50%', background: PRIORITY_DOT[p] }}
                        />
                        <span style={{ textTransform: 'capitalize' }}>{p}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className={styles.ntField}>
                  <span className={styles.ntLabel}>Assignee</span>
                  <MenuSelect<string>
                    variant="button"
                    label="Assignee"
                    testId="new-ticket-assignee"
                    // the trigger carries the chosen avatar, or the dashed one for Unassigned, in the Filter bar's
                    // dropdown size (New Ticket 1)
                    icon={(() => {
                      const m = assignee ? members.find((x) => x.id === assignee) : undefined;
                      return m ? (
                        <MemberAvatar member={m} size={15} />
                      ) : (
                        <span
                          style={{
                            display: 'block',
                            width: 15,
                            height: 15,
                            borderRadius: '50%',
                            border: '1.4px dashed #C7D2CB',
                            boxSizing: 'border-box',
                          }}
                        />
                      );
                    })()}
                    style={{ padding: '7px 11px', borderColor: '#E3E8E5', gap: 6 }}
                    value={assignee ?? ''}
                    onChange={(v) => setAssignee(v || null)}
                    menuWidth={220}
                    options={[
                      {
                        value: '',
                        label: 'Unassigned',
                        icon: (
                          <span
                            style={{
                              display: 'block',
                              width: 15,
                              height: 15,
                              borderRadius: '50%',
                              border: '1.4px dashed #C7D2CB',
                              boxSizing: 'border-box',
                            }}
                          />
                        ),
                      },
                      ...members.map((m) => ({
                        value: m.id,
                        label: m.name,
                        icon: <MemberAvatar member={m} size={18} />,
                      })),
                    ]}
                  />
                </div>
              </div>

              <div className={styles.ntField}>
                <span className={styles.ntLabel}>Estimate</span>
                <div className={styles.estimateRow}>
                  {/* "—" is no estimate (comp-2 NT-5) */}
                  <button
                    type="button"
                    aria-label="No estimate"
                    className={`${styles.ntEstBtn} ${estimate === null ? styles.ntEstBtnActive : ''}`}
                    onClick={() => setEstimate(null)}
                  >
                    —
                  </button>
                  {ESTIMATE_NUMBERS.map((sp) => (
                    <button
                      key={sp}
                      type="button"
                      className={`${styles.ntEstBtn} ${estimate === sp ? styles.ntEstBtnActive : ''}`}
                      onClick={() => setEstimate(estimate === sp ? null : sp)}
                    >
                      {sp}
                    </button>
                  ))}
                </div>
              </div>

              {/* Tags with a pill preview, and Start date beside Due date (New Ticket 1, comp-2 NT-2) */}
              <div className={styles.ntField}>
                <label className={styles.ntLabel} htmlFor="new-ticket-tags">
                  Tags
                </label>
                <input
                  id="new-ticket-tags"
                  className={`${styles.ntInput} ${styles.ntInputPlain}`}
                  placeholder="frontend, bug, phase-2…"
                  value={tagsText}
                  onChange={(e) => {
                    setTagsText(e.target.value);
                    setTags(parseTagList(e.target.value));
                  }}
                />
                {tags.length > 0 && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    {tags.map((t) => (
                      <TagPill key={t} tag={t} size="small" />
                    ))}
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', gap: 16 }}>
                <div className={styles.ntField} style={{ flex: 1 }}>
                  <label className={styles.ntLabel} htmlFor="new-ticket-start">
                    Start Date
                  </label>
                  <input
                    id="new-ticket-start"
                    type="date"
                    className={`${styles.ntInput} ${styles.ntInputPlain}`}
                    value={startDate ?? ''}
                    max={dueDate ?? undefined}
                    onChange={(e) => setStartDate(e.target.value || null)}
                  />
                </div>

                <div className={styles.ntField} style={{ flex: 1 }}>
                  <label className={styles.ntLabel} htmlFor="new-ticket-due">
                    Due Date
                  </label>
                  <input
                    id="new-ticket-due"
                    type="date"
                    className={`${styles.ntInput} ${styles.ntInputPlain}`}
                    value={dueDate ?? ''}
                    min={startDate ?? undefined}
                    onChange={(e) => setDueDate(e.target.value || null)}
                  />
                </div>
              </div>
            </div>

            {asking ? (
              // keyed apart: React must not turn the clicked "Keep writing" button into the submit button, which would
              // send the form on that very click
              <div key="ask" className={styles.newModalFooter} role="alert">
                <span className={styles.newModalAsk}>Close without creating? What you wrote is not kept.</span>
                <button type="button" className={styles.btnCancel} autoFocus onClick={keepWriting}>
                  Keep writing
                </button>
                <button type="button" className={styles.btnCancel} onClick={handleClose}>
                  Leave
                </button>
              </div>
            ) : (
              <div key="actions" className={styles.newModalFooter}>
                <button type="button" className={styles.btnCancel} onClick={handleClose}>
                  Cancel
                </button>
                <button type="submit" className={styles.btnSubmit} disabled={creating}>
                  {creating ? 'Creating…' : 'Create Ticket'}
                </button>
              </div>
            )}
          </form>
        </div>
      </div>
    );
  }

  // ══════════════════════════════════════════════════════════════
  // RENDER: VIEW MODE (Ticket Detail Panel)
  // ══════════════════════════════════════════════════════════════
  const rawBranches: TicketBranch[] =
    ticketBranches.length > 0 ? ticketBranches : ticket?.branches && ticket.branches.length > 0 ? ticket.branches : [];

  const branchesList: TicketBranch[] = [
    ...(!rawBranches.some((b) => b.name === baseName || b.status === 'baseline')
      ? [
          {
            id: 'baseline-main',
            name: baseName,
            status: 'baseline' as const,
            branchFrom: '',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
        ]
      : []),
    ...rawBranches,
  ];

  // Use the live list (git-refreshed) rather than ticket.branches, whose counts are stale
  const defaultBranch = branchesList.find((b) => b.status !== 'baseline') || branchesList[0];
  const activeBranch = branchesList.find((b) => b.name === selectedBranchName) || defaultBranch;
  const activeBranchName = activeBranch?.name ?? baseName;
  const activeBranchSubtext = activeBranch
    ? activeBranch.status === 'baseline'
      ? 'baseline'
      : `from ${activeBranch.branchFrom || baseName}${
          activeBranch.aheadCount !== undefined
            ? ` · ${activeBranch.aheadCount} ahead${activeBranch.behindCount ? `, ${activeBranch.behindCount} behind` : ''}`
            : ''
        }`
    : 'from main';

  return (
    <AiTicketContext.Provider value={aiTicketActions}>
      <AiHoverHost />
      <div
        className={`${styles.overlay} ${visible ? styles.overlayVisible : ''} ${isFullscreen ? styles.overlayFullscreen : ''}`}
        onClick={handleClose}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Ticket ${ticket.id}`}
          ref={panelRef}
          tabIndex={-1}
          className={`${styles.panel} ${styles.panelDetail} ${chatOpen && aiChatAvailable ? styles.panelWithChat : ''} ${visible ? styles.panelVisible : ''} ${isFullscreen ? styles.panelFullscreen : ''}`}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className={styles.header}>
            <div className={styles.headerLeft}>
              <div
                className={styles.typeContainer}
                style={{ position: 'relative', cursor: 'pointer' }}
                title="Change ticket type"
              >
                <TicketTypeIcon type={ticket.type} size={16} />
                <span>{TYPE_CONFIG[ticket.type].label}</span>
                <select
                  className={styles.sidebarSelect}
                  aria-label="Ticket type"
                  value={ticket.type}
                  onChange={(e) => handleTypeChange(e.target.value as IssueType)}
                >
                  <option value="task" disabled={ticket.type === 'release'}>
                    Task
                  </option>
                  <option value="bug" disabled={ticket.type === 'release'}>
                    Bug
                  </option>
                  <option value="feature" disabled={ticket.type === 'release'}>
                    Feature
                  </option>
                  <option value="chore" disabled={ticket.type === 'release'}>
                    Chore
                  </option>
                  {/* A Story is made as one (New Ticket › Story); a ticket does not become a Story later */}
                  <option value="story" disabled={ticket.type !== 'story'}>
                    Story
                  </option>
                  <option value="release" disabled={ticket.type !== 'release'}>
                    Release
                  </option>
                </select>
              </div>

              <span className={styles.headerDivider} />

              {grandparentTicket && (
                <>
                  <button
                    type="button"
                    className={styles.parentBtn}
                    onClick={() => onOpenTicket?.(grandparentTicket)}
                    title={`Story: ${grandparentTicket.title}`}
                  >
                    <svg
                      width="10"
                      height="10"
                      viewBox="0 0 14 14"
                      fill="none"
                      stroke="#9AA8A0"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M3.5 2.5V8A2.5 2.5 0 0 0 6 10.5H9.5" />
                      <path d="M7.5 8.5L10 11L7.5 13.5" />
                    </svg>
                    {grandparentTicket.id}
                  </button>
                  <span className={styles.slashSep}>/</span>
                </>
              )}
              {parentTicket && (
                <>
                  <button
                    type="button"
                    className={styles.parentBtn}
                    onClick={() => onOpenTicket?.(parentTicket)}
                    title={`Parent: ${parentTicket.title}`}
                  >
                    <svg
                      width="10"
                      height="10"
                      viewBox="0 0 14 14"
                      fill="none"
                      stroke="#9AA8A0"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M3.5 2.5V8A2.5 2.5 0 0 0 6 10.5H9.5" />
                      <path d="M7.5 8.5L10 11L7.5 13.5" />
                    </svg>
                    {parentTicket.id}
                  </button>
                  <span className={styles.slashSep}>/</span>
                </>
              )}

              <button
                type="button"
                className={styles.idBtn}
                onClick={activeTab !== 'main' ? () => setActiveTab('main') : handleCopyId}
                title={activeTab !== 'main' ? 'Back to Details' : 'Click to copy ID'}
              >
                {ticket.id}
              </button>
              {ticket.fromIdeaId && <IdeaBulb ticketId={ticket.id} ideaId={ticket.fromIdeaId} />}

              {/* Reopened Header Badge */}
              {(ticket.reopenCount ?? 0) > 0 && status !== 'done' && status !== 'wont_do' && (
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    background: '#FFF1D6',
                    border: '1px solid #F0C77A',
                    color: '#8A4B00',
                    fontSize: 11,
                    fontWeight: 700,
                    lineHeight: 1.3,
                    whiteSpace: 'nowrap',
                    padding: '2px 7px 2px 5px',
                    borderRadius: 999,
                    marginLeft: 6,
                  }}
                >
                  <svg
                    width="11"
                    height="11"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="#C77700"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                    <path d="M3 3v5h5" />
                  </svg>
                  Reopened
                  {(ticket.reopenCount ?? 0) > 1 && (
                    <span
                      style={{
                        fontFamily: "'JetBrains Mono', monospace",
                        fontSize: 11,
                        background: 'rgba(199,119,0,0.16)',
                        padding: '0 4px',
                        borderRadius: 999,
                        fontWeight: 700,
                        marginLeft: 1,
                      }}
                    >
                      x{ticket.reopenCount}
                    </span>
                  )}
                </span>
              )}

              {/* Pending Header Badge */}
              {ticket.pending && (
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    background: '#E8EDF3',
                    border: '1px solid #B8C4D2',
                    color: '#34455A',
                    fontSize: 11,
                    fontWeight: 700,
                    lineHeight: 1.3,
                    whiteSpace: 'nowrap',
                    padding: '2px 7px 2px 5px',
                    borderRadius: 999,
                    marginLeft: 6,
                  }}
                >
                  <svg width="10" height="10" viewBox="0 0 24 24" fill="#5B6F86">
                    <rect x="5" y="4" width="4.5" height="16" rx="1.5" />
                    <rect x="14.5" y="4" width="4.5" height="16" rx="1.5" />
                  </svg>
                  Pending
                </span>
              )}
              <span style={{ marginLeft: 6, display: 'inline-flex' }}>
                <RunHeaderChip ticket={ticket} />
                <AiCompletedBadge ticket={ticket} />
              </span>
            </div>

            {/* View switcher tabs */}
            <div className={styles.headerViews}>
              <button
                type="button"
                className={`${styles.viewBtn} ${activeTab === 'test_cases' ? styles.viewBtnActive : ''}`}
                onClick={() => setActiveTab(activeTab === 'test_cases' ? 'main' : 'test_cases')}
                aria-label="Test Cases"
              >
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M9 11L12 14L22 4" />
                  <path d="M21 12V19A2 2 0 0 1 19 21H5A2 2 0 0 1 3 19V5A2 2 0 0 1 5 3H16" />
                </svg>
                {tcDotColor && <span className={styles.viewDot} style={{ background: tcDotColor }} />}
                <span className={styles.viewTooltip}>{tcTooltip}</span>
              </button>

              <button
                type="button"
                className={`${styles.viewBtn} ${activeTab === 'debug_space' ? styles.viewBtnActive : ''}`}
                onClick={() => setActiveTab(activeTab === 'debug_space' ? 'main' : 'debug_space')}
                aria-label="Debug Space"
              >
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <rect x="3" y="4" width="18" height="16" rx="2" />
                  <path d="M7 9L10 12L7 15" />
                  <path d="M12 15H17" />
                </svg>
                {wlDotColor && <span className={styles.viewDot} style={{ background: wlDotColor }} />}
                <span className={styles.viewTooltip}>{wlTooltip}</span>
              </button>

              {/* The Workspace tab stays when the workspace is off: it then says how to turn it on (comp-2 WS-3) */}
              <button
                type="button"
                className={`${styles.viewBtn} ${activeTab === 'workspace' ? styles.viewBtnActive : ''}`}
                onClick={() => setActiveTab(activeTab === 'workspace' ? 'main' : 'workspace')}
                aria-label="Workspace"
              >
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M3 7C3 5.9 3.9 5 5 5H9.2L11.2 7.5H19C20.1 7.5 21 8.4 21 9.5V17C21 18.1 20.1 19 19 19H5C3.9 19 3 18.1 3 17V7Z" />
                </svg>
                <span className={styles.viewTooltip}>{workspaceEnabled ? wsTooltip : 'Workspace — not set up'}</span>
              </button>

              <button
                type="button"
                className={`${styles.viewBtn} ${activeTab === 'branches' ? styles.viewBtnActive : ''}`}
                onClick={() => setActiveTab(activeTab === 'branches' ? 'main' : 'branches')}
                aria-label="Branches"
              >
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="6" cy="6" r="2.5" />
                  <circle cx="6" cy="18" r="2.5" />
                  <circle cx="18" cy="6" r="2.5" />
                  <path d="M6 8.5V15.5" />
                  <path d="M8.5 6H13A5 5 0 0 1 18 11V15.5" />
                </svg>
                <span className={styles.viewTooltip}>Branches</span>
              </button>

              <button
                type="button"
                className={`${styles.viewBtn} ${activeTab === 'activity' ? styles.viewBtnActive : ''}`}
                onClick={() => setActiveTab(activeTab === 'activity' ? 'main' : 'activity')}
                aria-label="Activity"
              >
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="12" cy="12" r="9" />
                  <path d="M12 7V12L15 14" />
                </svg>
                <span className={styles.viewTooltip}>Activity — {ticket?.activityLog?.length ?? 0} changes</span>
              </button>
              <RunHeaderButton
                ticket={ticket}
                active={activeTab === 'ai'}
                onClick={() => setActiveTab(activeTab === 'ai' ? 'main' : 'ai')}
              />
              <TicketAiMenu
                ticket={ticket}
                chatOpen={chatOpen && aiChatAvailable}
                onToggleChat={aiChatAvailable ? toggleChat : undefined}
              />
            </div>

            <div className={styles.headerRight}>
              <FollowBell scope="ticket" scopeId={ticket.id} projectId={ticket.projectId} />
              <button
                type="button"
                className={styles.fullscreenBtn}
                aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                onClick={() => setIsFullscreen((prev) => !prev)}
              >
                {isFullscreen ? (
                  <svg
                    width="15"
                    height="15"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M4 14h6m0 0v6m0-6L3 21m17-7h-6m0 0v6m0-6l7 7M14 4h6m0 0v6m0-6l-7 7M4 10h6m0 0V4m0 6L3 3" />
                  </svg>
                ) : (
                  <svg
                    width="15"
                    height="15"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3" />
                  </svg>
                )}
              </button>

              {onDelete && (
                <button
                  type="button"
                  className={styles.deleteHeaderBtn}
                  aria-label="Delete ticket"
                  title="Delete ticket"
                  onClick={() => {
                    if (window.confirm(`Delete ${ticket.id}?`)) {
                      onDelete(ticket.id);
                      handleClose();
                    }
                  }}
                >
                  <svg
                    width="15"
                    height="15"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M3 6h18" />
                    <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
                    <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
                    <line x1="10" y1="11" x2="10" y2="17" />
                    <line x1="14" y1="11" x2="14" y2="17" />
                  </svg>
                </button>
              )}

              <button type="button" aria-label="Close" className={styles.closeBtn} onClick={handleClose}>
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                >
                  <path d="M6 6L18 18" />
                  <path d="M18 6L6 18" />
                </svg>
              </button>
            </div>
          </div>

          {/* Body, with the AI chat docked on the right when it is open */}
          <div className={styles.bodyRow}>
            <div className={styles.bodyCol}>
              {activeTab === 'main' ? (
                <div key="main" className={styles.mainTabWrap}>
                  {/* Banners sit full width under the header (TicketReopen D1 / TicketPending D1) */}
                  <div className={styles.bannerStack}>
                    {status === 'wont_do' && (
                      <div className={styles.wontDoBanner} role="status">
                        <div className={styles.wontDoBannerContent}>
                          <span className={styles.wontDoBannerIcon}>
                            <Icon name="i14" size={16} />
                          </span>
                          <div className={styles.wontDoBannerText}>
                            <span className={styles.wontDoBannerTitle}>This ticket is marked as Won't Do</span>
                            <span className={styles.wontDoBannerReason}>
                              <strong>Reason:</strong> {wontDoReason || ticket.wontDoReason || 'No reason provided'}
                            </span>
                          </div>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <button
                            type="button"
                            style={{
                              flexShrink: 0,
                              fontSize: 12,
                              fontWeight: 600,
                              padding: '5px 11px',
                              borderRadius: 6,
                              border: '1px solid #F0C77A',
                              background: '#FFF1D6',
                              color: '#8A4B00',
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                            }}
                            onClick={() => setIsReopenOpen(true)}
                            title="Reopen ticket to To Do (R)"
                          >
                            <svg
                              width="12"
                              height="12"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="#C77700"
                              strokeWidth="2.2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            >
                              <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                              <path d="M3 3v5h5" />
                            </svg>
                            <span>Reopen</span>
                            <span style={{ fontSize: 10, opacity: 0.8 }}>R</span>
                          </button>
                          <button
                            type="button"
                            className={styles.wontDoRestoreBtn}
                            onClick={handleRestoreFromWontDo}
                            title="Restore ticket to Backlog"
                          >
                            Restore to Backlog
                          </button>
                        </div>
                      </div>
                    )}

                    {/* E1 Auto Prompt Banner: Blocker is Done */}
                    {ticket &&
                      ticket.pending &&
                      pendingBlockerTicket &&
                      pendingBlockerTicket.status === 'done' &&
                      !dismissPrompt && (
                        <div className={styles.promptBannerDone} role="alert">
                          <div className={styles.promptBannerDoneContent}>
                            <span style={{ color: '#2E6F40', display: 'flex', flexShrink: 0 }}>
                              <svg
                                width="18"
                                height="18"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="#2E6F40"
                                strokeWidth="2.4"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              >
                                <circle cx="12" cy="12" r="10" />
                                <polyline points="9 11 12 14 22 4" />
                              </svg>
                            </span>
                            <div className={styles.promptBannerDoneText}>
                              <div className={styles.promptBannerDoneTitle}>
                                <strong>{pendingBlockerTicket.id}</strong> is done. Resume <strong>{ticket.id}</strong>?
                              </div>
                              <div className={styles.promptBannerDoneSubtitle}>
                                Pending since {ticket.pendingSince ? fmtShortDate(ticket.pendingSince) : 'recent'} ·
                                waiting on {pendingBlockerTicket.id} (Done)
                              </div>
                            </div>
                          </div>
                          <div className={styles.promptBannerActions}>
                            <button
                              type="button"
                              className={styles.promptResumeBtn}
                              onClick={() => setIsResumeOpen(true)}
                              title="Resume ticket"
                            >
                              Resume
                            </button>
                            <button
                              type="button"
                              className={styles.promptDismissBtn}
                              onClick={() => setDismissPrompt(true)}
                              title="Keep pending"
                            >
                              Keep pending
                            </button>
                          </div>
                        </div>
                      )}

                    {/* E3 Auto Prompt Banner: Blocker is Won't Do */}
                    {ticket &&
                      ticket.pending &&
                      pendingBlockerTicket &&
                      pendingBlockerTicket.status === 'wont_do' &&
                      !dismissPrompt && (
                        <div
                          className={styles.reopenBanner}
                          style={{ borderLeft: '3px solid #C77700', marginBottom: 16 }}
                          role="alert"
                        >
                          <div className={styles.reopenBannerHeader}>
                            <div className={styles.reopenBannerContent}>
                              <span className={styles.reopenBannerIcon}>
                                <svg
                                  width="16"
                                  height="16"
                                  viewBox="0 0 24 24"
                                  fill="none"
                                  stroke="#C77700"
                                  strokeWidth="2.4"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                >
                                  <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                                  <line x1="12" y1="9" x2="12" y2="13" />
                                  <line x1="12" y1="17" x2="12.01" y2="17" />
                                </svg>
                              </span>
                              <div className={styles.reopenBannerText}>
                                <span className={styles.reopenBannerTitle}>Blocker removed</span>
                                <span className={styles.reopenBannerReason}>
                                  <strong>{pendingBlockerTicket.id}</strong> was moved to Won't Do. This ticket is still
                                  pending on it.
                                </span>
                              </div>
                            </div>
                            <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                              <button
                                type="button"
                                className={styles.pendingBannerBtn}
                                onClick={() => setIsPendingOpen(true)}
                              >
                                Change reason
                              </button>
                              <button
                                type="button"
                                className={`${styles.pendingBannerBtn} ${styles.pendingBannerBtnPrimary}`}
                                onClick={() => setIsResumeOpen(true)}
                              >
                                Resume
                              </button>
                            </div>
                          </div>
                        </div>
                      )}

                    {/* Normal Pending Banner (D1/D2) */}
                    {ticket &&
                      ticket.pending &&
                      (!pendingBlockerTicket ||
                        (pendingBlockerTicket.status !== 'done' && pendingBlockerTicket.status !== 'wont_do') ||
                        dismissPrompt) && (
                        <div className={styles.pendingBanner} role="status">
                          <div className={styles.pendingBannerContent}>
                            <span className={styles.pendingBannerIcon}>
                              <svg width="16" height="16" viewBox="0 0 24 24" fill="#5B6F86">
                                <rect x="5" y="4" width="4.5" height="16" rx="1.5" />
                                <rect x="14.5" y="4" width="4.5" height="16" rx="1.5" />
                              </svg>
                            </span>
                            <div className={styles.pendingBannerText}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                <span className={styles.pendingBannerTitle}>
                                  Pending since {ticket.pendingSince ? fmtShortDate(ticket.pendingSince) : 'recent'}
                                  {ticket.pendingBy && (
                                    <span className={styles.pendingBannerBy}>
                                      {` - set by ${fmtActor(ticket.pendingBy)}`}
                                    </span>
                                  )}
                                </span>
                              </div>
                              <div className={styles.pendingBannerDetail}>
                                Waiting on{' '}
                                {ticket.pendingReasonType === 'ticket' ? (
                                  <span>
                                    <strong style={{ fontFamily: "'JetBrains Mono', monospace" }}>
                                      {ticket.pendingTicketId}
                                    </strong>
                                    {pendingBlockerTicket && (
                                      <>
                                        <span className={styles.pendingBannerSep}> · </span>
                                        <span>{pendingBlockerTicket.title}</span>
                                        {/* The blocker's live status: a white pill with the status's own dot (TicketPending D1) */}
                                        <span className={styles.pendingBannerStatus}>
                                          <span
                                            className={styles.pendingBannerStatusDot}
                                            style={{
                                              background:
                                                STATUS_OPTIONS.find((o) => o.status === pendingBlockerTicket.status)
                                                  ?.dotColor ?? '#9AA8A0',
                                            }}
                                          />
                                          {STATUS_LABELS[pendingBlockerTicket.status] ?? pendingBlockerTicket.status}
                                        </span>
                                      </>
                                    )}
                                  </span>
                                ) : (
                                  <span>
                                    <strong>
                                      {ticket.pendingParty ||
                                        (ticket.pendingMemberId &&
                                          members.find((m) => m.id === ticket.pendingMemberId)?.name) ||
                                        ticket.pendingMemberId ||
                                        'Person / Party'}
                                    </strong>
                                  </span>
                                )}
                                {ticket.pendingNote && <span> · {ticket.pendingNote}</span>}
                              </div>
                            </div>
                          </div>
                          <div className={styles.pendingBannerActions}>
                            <button
                              type="button"
                              className={styles.pendingBannerBtn}
                              onClick={() => setIsPendingOpen(true)}
                              title="Change pending reason"
                            >
                              <svg
                                width="12"
                                height="12"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              >
                                <path d="M12 20h9" />
                                <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
                              </svg>
                              Change reason
                            </button>
                            <button
                              type="button"
                              className={`${styles.pendingBannerBtn} ${styles.pendingBannerBtnPrimary}`}
                              onClick={() => setIsResumeOpen(true)}
                              title="Resume ticket (P)"
                            >
                              <svg
                                width="12"
                                height="12"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2.2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              >
                                <polygon points="6 4 20 12 6 20 6 4" />
                              </svg>
                              Resume
                            </button>
                          </div>
                        </div>
                      )}

                    {/* Reopen Banner (D1/D2) */}
                    {ticket && (ticket.reopenCount ?? 0) > 0 && status !== 'done' && status !== 'wont_do' && (
                      <div className={styles.reopenBanner} role="status">
                        <div className={styles.reopenBannerHeader}>
                          <div className={styles.reopenBannerContent}>
                            <span className={styles.reopenBannerIcon}>
                              <svg
                                width="16"
                                height="16"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="#C77700"
                                strokeWidth="2.4"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              >
                                <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                                <path d="M3 3v5h5" />
                              </svg>
                            </span>
                            <div className={styles.reopenBannerText}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                <span style={{ fontSize: 13, color: '#5C3200' }}>
                                  Reopened by <strong>{fmtActor(ticket.lastReopenedBy) || 'Team'}</strong>
                                  {ticket.lastReopenedAt && <> on {fmtShortDate(ticket.lastReopenedAt)}</>}
                                  {ticket.lastReopenReason && <> - "{ticket.lastReopenReason}"</>}
                                </span>
                              </div>
                            </div>
                          </div>
                          {ticket.reopenHistory && ticket.reopenHistory.length > 0 && (
                            <button
                              type="button"
                              className={styles.reopenHistoryToggle}
                              onClick={() => {
                                setShowReopenHistory(true);
                                reopenHistoryRef.current?.scrollIntoView({ behavior: 'smooth' });
                              }}
                            >
                              View history
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                  {/* The ticket's schedule sits under the header in both views (design E1), not inside the AI view */}
                  <ScheduleTicketBlock ticket={ticket} />
                  {/* The AI's work on this ticket (summary, plan, run limit, who woke whom) has a view of its own: the
                      ticket and the AI take turns, each with the whole modal, so neither hides the other */}
                  {hasAiPane && (
                    <div className={styles.viewSwitch} role="tablist" aria-label="Ticket or AI activity">
                      <button
                        type="button"
                        role="tab"
                        aria-selected={mainView === 'ticket'}
                        onClick={() => setMainView('ticket')}
                        data-testid="view-ticket"
                      >
                        Ticket
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={mainView === 'ai'}
                        onClick={() => setMainView('ai')}
                        data-testid="view-ai"
                      >
                        AI activity
                        {aiNeedsYou && <span className={styles.attnDot} title="Waiting for your decision" />}
                      </button>
                    </div>
                  )}
                  <div ref={aiPaneRef} className={styles.aiPane} hidden={!hasAiPane || mainView !== 'ai'}>
                    {/* the ticket's AI activity: its run, notices, Resources, the hand-over of its code, the Timeline */}
                    <AiActivity
                      ticket={ticket}
                      ticketId={ticket.id}
                      projectId={ticket.projectId}
                      shown={hasAiPane && mainView === 'ai'}
                      onOpenTimeline={() => openTimeline({ scope: ticket.id })}
                      onOpenRun={() => {
                        setMainView('ticket');
                        setActiveTab('ai');
                      }}
                    />
                  </div>
                  <div
                    className={`${styles.detailBody} ${styles.tabFadeSlide}`}
                    hidden={hasAiPane && mainView === 'ai'}
                  >
                    {/* Main Column */}
                    <div className={styles.mainCol}>
                      <>
                        {/* Title & Tags */}
                        <div className={styles.titleArea}>
                          {isEditingTitle ? (
                            <input
                              className={styles.titleInputEdit}
                              value={title}
                              onChange={(e) => setTitle(e.target.value)}
                              onBlur={handleTitleBlur}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleTitleBlur();
                                if (e.key === 'Escape') {
                                  e.preventDefault(); // used here: the ticket stays open (see the Esc handler)
                                  setTitle(ticket.title);
                                  setIsEditingTitle(false);
                                }
                              }}
                              autoFocus
                            />
                          ) : (
                            <h2
                              ref={titleHeadingRef}
                              className={styles.titleText}
                              onClick={startTitleEdit}
                              // keyboard: Enter or F2 edits the title (focus returns here when the edit ends)
                              tabIndex={0}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === 'F2') {
                                  e.preventDefault();
                                  titleFocusBack.current = true;
                                  startTitleEdit();
                                }
                              }}
                              title="Click to edit"
                            >
                              {ticket.title}
                            </h2>
                          )}

                          {unsaved && !isEditingTitle && (unsaved.failed || !online) && (
                            <output className={styles.unsavedTitle}>
                              <span>
                                {unsaved.failed
                                  ? `New title not saved: ${unsaved.value}`
                                  : `New title is saved when you're back online: ${unsaved.value}`}
                              </span>
                              {unsaved.failed && (
                                <>
                                  <button type="button" onClick={() => saveTitle(unsaved.value)}>
                                    Save again
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      holdTitle(ticket.id, null);
                                      setTitle(ticket.title);
                                    }}
                                  >
                                    Discard
                                  </button>
                                </>
                              )}
                            </output>
                          )}

                          <div className={styles.tagsRow}>
                            {/* Removable pills 12/600 lowercase (Tags 2, comp-1 TG-1); "+ Add tag" opens the picker
                                popover with the project's tags and a Create row (Tags 4, comp-1 TG-2) */}
                            {tags.map((tag) => (
                              <TagPill key={tag} tag={tag} size="large" onRemove={() => handleRemoveTag(tag)} />
                            ))}
                            <TagPicker projectTags={projectTags} currentTags={tags} onAdd={handleAddTag} />
                          </div>
                        </div>

                        <TicketRelease ticket={ticket} onOpen={openRelease} />
                        <ChosenForYou key={ticket.id} ticketId={ticket.id} onOpen={openRelease} />

                        {/* Description */}
                        <div
                          className={styles.descSection}
                          {...ideaPlace({
                            source: 'ticket',
                            id: ticket.id,
                            label: ticket.id,
                            projectId: ticket.projectId,
                          })}
                        >
                          <div className={styles.sectionLabel}>Description</div>
                          {descDraft.offer && (
                            <PageDraftOffer
                              draft={descDraft.offer}
                              pageChanged={![descDraft.offer.base, descDraft.offer.also].includes(description)}
                              readOnly={false}
                              words={
                                [descDraft.offer.base, descDraft.offer.also].includes(description)
                                  ? { hint: 'Use it or discard it.', use: 'Use my text' }
                                  : {
                                      hint: 'The description has changed since, so your text is added under it.',
                                      use: 'Add my text under it',
                                    }
                              }
                              onUse={() => {
                                const { text, base, also } = descDraft.offer!;
                                // never over newer words: they stay, and the left-over text goes under them
                                const same = base === description || also === description;
                                const next = same || !description.trim() ? text : `${description}\n\n${text}`;
                                setDescription(next);
                                descDraft.settle();
                                scheduleDescriptionSave(next);
                                flushDescRef.current();
                              }}
                              onDiscard={descDraft.settle}
                            />
                          )}
                          <MarkdownEditor
                            value={description}
                            onChange={(nextDesc) => {
                              setDescription(nextDesc);
                              scheduleDescriptionSave(nextDesc);
                            }}
                            onBlur={() => flushDescRef.current()}
                            tickTasks={!viewer}
                            onTickTask={tickDescription}
                            onUploadFile={trackedUpload}
                            onUploadImage={trackedUpload}
                            docsProjectId={ticket.projectId}
                            mentionMembers={mentionList}
                            diagramProjectId={ticket.projectId}
                            diagramSaveTo={`${ticket.id} description`}
                            diagramItem={{ kind: 'ticket', id: ticket.id }}
                            ai={{ surface: 'ticket_description', projectId: ticket.projectId, ticketId: ticket.id }}
                          />
                        </div>

                        {/* Idea Space: the assumption this ticket tests */}
                        {ticket.testsAssumptionId && (
                          <div style={{ marginTop: 14 }}>
                            <TestsAssumption
                              ticketId={ticket.id}
                              testsAssumptionId={ticket.testsAssumptionId}
                              closed={status === 'done' || status === 'wont_do'}
                              onAnswer={async (ideaId, assumptionId, outcome) => {
                                await resolveAssumption.mutateAsync({ id: ideaId, assumptionId, outcome });
                              }}
                            />
                          </div>
                        )}

                        {/* D1 / D4 REOPEN HISTORY Section */}
                        {ticket && (ticket.reopenCount ?? 0) > 0 && (
                          <div
                            ref={reopenHistoryRef}
                            style={{
                              border: '1px solid #E3E8E5',
                              borderRadius: 8,
                              padding: '12px 14px',
                              background: '#FBFCFB',
                              marginTop: 18,
                            }}
                            role="region"
                            aria-label="Reopen History"
                          >
                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 6,
                                cursor: 'pointer',
                                userSelect: 'none',
                              }}
                              onClick={() => setShowReopenHistory((prev) => !prev)}
                            >
                              <svg
                                width="12"
                                height="12"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="#5B6B60"
                                strokeWidth="2.2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                style={{
                                  flexShrink: 0,
                                  transform: showReopenHistory ? 'rotate(0deg)' : 'rotate(-90deg)',
                                  transition: 'transform 0.15s ease',
                                }}
                              >
                                <path d="M6 9L12 15L18 9" />
                              </svg>
                              <span
                                style={{
                                  fontSize: 11,
                                  fontWeight: 700,
                                  letterSpacing: '0.06em',
                                  textTransform: 'uppercase',
                                  color: '#9AA8A0',
                                }}
                              >
                                REOPEN HISTORY
                              </span>
                              <span
                                style={{
                                  fontFamily: "'JetBrains Mono', monospace",
                                  fontSize: 11,
                                  fontWeight: 700,
                                  color: '#8A4B00',
                                  background: '#FFF1D6',
                                  padding: '0 6px',
                                  borderRadius: 999,
                                }}
                              >
                                {ticket.reopenCount || ticket.reopenHistory?.length || 1}
                              </span>
                            </div>

                            {showReopenHistory && (
                              <div style={{ borderTop: '1px solid #EEF3EF', marginTop: 10 }}>
                                {(ticket.reopenHistory ?? []).map((entry, idx, arr) => {
                                  const initials = (entry.actor || 'U')
                                    .split(' ')
                                    .map((p) => p[0])
                                    .join('')
                                    .slice(0, 2)
                                    .toUpperCase();
                                  const isLast = idx === arr.length - 1;
                                  const count =
                                    entry.reopenCount ?? (ticket.reopenCount ? ticket.reopenCount - idx : 1);

                                  return (
                                    <div
                                      key={entry.id || idx}
                                      style={{
                                        display: 'flex',
                                        gap: 12,
                                        padding: '12px 0',
                                        borderBottom: isLast ? 'none' : '1px solid #EEF3EF',
                                      }}
                                    >
                                      <div
                                        title={entry.actor || 'User'}
                                        style={{
                                          width: 26,
                                          height: 26,
                                          borderRadius: '50%',
                                          background: '#FBE4E9',
                                          color: '#B0446E',
                                          fontSize: 11,
                                          fontWeight: 700,
                                          display: 'flex',
                                          alignItems: 'center',
                                          justifyContent: 'center',
                                          flexShrink: 0,
                                        }}
                                      >
                                        {initials}
                                      </div>
                                      <div
                                        style={{
                                          display: 'flex',
                                          flexDirection: 'column',
                                          gap: 5,
                                          flex: 1,
                                          minWidth: 0,
                                        }}
                                      >
                                        <div
                                          style={{
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: 8,
                                            flexWrap: 'wrap',
                                          }}
                                        >
                                          <span
                                            style={{
                                              fontSize: 13,
                                              fontWeight: 600,
                                              color: '#1E2A22',
                                            }}
                                          >
                                            {fmtActor(entry.actor) || 'Team member'}
                                          </span>
                                          <span style={{ fontSize: 12, color: '#9AA8A0' }}>
                                            {entry.at
                                              ? new Date(entry.at).toLocaleString('en-US', {
                                                  month: 'short',
                                                  day: 'numeric',
                                                  hour: '2-digit',
                                                  minute: '2-digit',
                                                  hour12: false,
                                                })
                                              : 'recently'}
                                          </span>
                                          <span style={{ flexGrow: 1 }} />
                                          <span
                                            style={{
                                              fontFamily: "'JetBrains Mono', monospace",
                                              fontSize: 11,
                                              fontWeight: 700,
                                              color: '#8A4B00',
                                              background: '#FFF1D6',
                                              border: '1px solid #F0C77A',
                                              padding: '1px 6px',
                                              borderRadius: 999,
                                            }}
                                          >
                                            Reopen #{count}
                                          </span>
                                        </div>

                                        {entry.reason && (
                                          <div
                                            style={{
                                              fontSize: 13,
                                              color: '#3A4A3E',
                                              lineHeight: 1.45,
                                            }}
                                          >
                                            "{entry.reason}"
                                          </div>
                                        )}

                                        <div
                                          style={{
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: 6,
                                            fontSize: 12,
                                            color: '#5B6B60',
                                          }}
                                        >
                                          <svg
                                            width="12"
                                            height="12"
                                            viewBox="0 0 24 24"
                                            fill="none"
                                            stroke="#2E6F40"
                                            strokeWidth="2.4"
                                            strokeLinecap="round"
                                            strokeLinejoin="round"
                                            style={{ flexShrink: 0 }}
                                          >
                                            <path d="M5 12.5L10 17.5L19 7" />
                                          </svg>
                                          <span>
                                            {entry.fromStatus === 'wont_do'
                                              ? "Previously marked Won't Do"
                                              : 'Previously completed'}
                                            {entry.previousCompletedAt
                                              ? ` ${fmtShortDate(entry.previousCompletedAt)}`
                                              : ''}
                                            {entry.sideEffects && entry.sideEffects.length > 0
                                              ? ` · ${entry.sideEffects.join(', ')}`
                                              : ''}
                                          </span>
                                        </div>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        )}

                        {/* Sub-tasks (checklist) */}
                        <SubTasksSection
                          subTasks={ticket.subTasks ?? []}
                          onAdd={(text) => addSubTaskMutation.mutate({ ticketId: ticket.id, text })}
                          onToggle={(id) => toggleSubTaskMutation.mutate({ ticketId: ticket.id, subTaskId: id })}
                          onDelete={(id) => deleteSubTaskMutation.mutate({ ticketId: ticket.id, subTaskId: id })}
                        />

                        {/* Sub-tickets (child tickets) */}
                        {canHaveSubTickets && (
                          <SubTicketsSection
                            members={members}
                            childTickets={childTickets}
                            allTickets={allTickets}
                            currentTicketId={ticket.id}
                            projectId={ticket.projectId}
                            onOpenTicket={(child) => onOpenTicket?.(child)}
                            onLinkChild={(childId) => {
                              updateTicketMutation.mutate({
                                ticketId: childId,
                                data: { parentId: ticket.id },
                              });
                            }}
                            onUnlinkChild={(childId) => {
                              updateTicketMutation.mutate({
                                ticketId: childId,
                                data: { parentId: null },
                              });
                            }}
                          />
                        )}

                        {/* Acceptance Criteria */}
                        <CriteriaPanel ticket={ticket} onOpenRun={aiTicketActions.openRun} />

                        {/* Relations */}
                        <RelationsSection
                          ticket={ticket}
                          allTickets={allTickets}
                          onLinkBlock={(blockerId, blockedId) => {
                            linkBlockMutation.mutate({ blockerId, blockedId });
                          }}
                          onUnlinkBlock={(blockerId, blockedId) => {
                            unlinkBlockMutation.mutate({ blockerId, blockedId });
                          }}
                          onAddLink={(ticketId, targetId, relType) => {
                            addTicketLinkMutation.mutate({ ticketId, targetId, relationType: relType });
                          }}
                          onRemoveLink={(ticketId, linkId) => {
                            removeTicketLinkMutation.mutate({ ticketId, linkId });
                          }}
                          onOpenTicket={(relT) => onOpenTicket?.(relT)}
                          onMarkPending={(blockerId) =>
                            markers
                              .setPending(ticket, {
                                reasonType: 'ticket',
                                pendingTicketId: blockerId,
                                alsoAddBlockedBy: false,
                              })
                              .catch((err) => toast.error("Couldn't mark as pending", extractError(err)))
                          }
                          onChangeStatus={(ticketId, nextStatus) =>
                            updateTicketStatusMutation.mutate(
                              { ticketId, status: nextStatus },
                              {
                                onError: (err) => toast.error("Couldn't change status", extractError(err)),
                              },
                            )
                          }
                        />

                        <TicketDocsSection
                          ticketId={ticket.id}
                          projectId={ticket.projectId}
                          onOpenPage={(pageId) => onOpenDocsPage?.(pageId)}
                        />

                        {/* Consolidated Attachments Zone (matching Attachments.dc.html - placed after Comments) */}
                        {(() => {
                          const allAttachments = [
                            ...textAttachments(ticket.description || '', 'in Description'),
                            ...(ticket.comments || []).flatMap((c) =>
                              textAttachments(c.text || '', `in comment · ${c.author || 'user'}`),
                            ),
                          ];

                          if (allAttachments.length === 0 && uploadingFiles.length === 0) return null;

                          // Next and previous in the viewer walk through the ticket's attachments
                          const attItems = allAttachments.map((att) =>
                            itemFromUpload(att.src, att.name, att.size, { usedIn: [`${ticket.id} ${att.origin}`] }),
                          );

                          return (
                            <div className={styles.attachmentsZone}>
                              <div className={styles.attachmentsLabel}>ATTACHMENTS · {allAttachments.length}</div>
                              <div className={styles.attachmentsList}>
                                {allAttachments.map((att, i) => {
                                  const resolvedSrc = att.src.startsWith('/uploads/')
                                    ? `${resolveOrigin()}${att.src}`
                                    : att.src;
                                  if (att.type === 'image') {
                                    return (
                                      <div key={`att-${i}`} className={styles.attThumbBox}>
                                        <div
                                          className={styles.attThumb}
                                          onClick={() => preview.open(attItems, i)}
                                          title={`Click to view ${att.name}`}
                                        >
                                          <img src={resolvedSrc} alt={att.name} />
                                        </div>
                                        <span className={styles.attMetaText}>{att.origin}</span>
                                      </div>
                                    );
                                  }

                                  const meta = getFileTypeMeta(att.name);
                                  const downloadHref = uploadUrl(att.src, att.name, true);

                                  return (
                                    <div key={`att-${i}`} className={styles.attThumbBox}>
                                      <div
                                        className={styles.attFileChip}
                                        onClick={() => preview.open(attItems, i)}
                                        title={`Click to preview ${att.name}`}
                                      >
                                        <div className={styles.attFileIcon} style={{ backgroundColor: meta.bgColor }}>
                                          <FileCategoryIcon category={meta.category} size={14} color={meta.color} />
                                        </div>
                                        <div className={styles.attFileInfo}>
                                          <span className={styles.attFileName} title={att.name}>
                                            {att.name}
                                          </span>
                                          <span className={styles.attFileSize}>
                                            {att.size ? (
                                              formatFileSize(att.size)
                                            ) : (
                                              <UploadSize src={att.src} fallback={meta.badge} />
                                            )}
                                          </span>
                                        </div>
                                        <a
                                          href={downloadHref}
                                          download={att.name}
                                          className={styles.attDownloadBtn}
                                          onClick={(e) => e.stopPropagation()}
                                          title="Download"
                                        >
                                          <svg
                                            width="13"
                                            height="13"
                                            viewBox="0 0 24 24"
                                            fill="none"
                                            stroke="currentColor"
                                            strokeWidth="1.8"
                                            strokeLinecap="round"
                                            strokeLinejoin="round"
                                          >
                                            <path d="M12 4V15" />
                                            <path d="M7 10L12 15L17 10" />
                                            <path d="M5 19H19" />
                                          </svg>
                                        </a>
                                      </div>
                                      <span className={styles.attMetaText}>{att.origin}</span>
                                    </div>
                                  );
                                })}
                                {uploadingFiles.map((f) =>
                                  f.image ? (
                                    <div key={`up-${f.id}`} className={styles.attThumbBox} data-testid="att-uploading">
                                      <div
                                        className={`${styles.attThumb} ${styles.attPulseBox}`}
                                        title={`Uploading ${f.name}`}
                                      >
                                        <svg
                                          className={styles.attPulseIcon}
                                          width="26"
                                          height="26"
                                          viewBox="0 0 24 24"
                                          fill="none"
                                          stroke="#5B6B60"
                                          strokeWidth="1.8"
                                          strokeLinecap="round"
                                          strokeLinejoin="round"
                                          aria-hidden="true"
                                        >
                                          <rect x="3" y="4" width="18" height="16" rx="2" />
                                          <circle cx="8.5" cy="9.5" r="1.5" />
                                          <path d="M21 15L16 10L5 21" />
                                        </svg>
                                      </div>
                                      <span className={styles.attMetaText}>Uploading…</span>
                                    </div>
                                  ) : (
                                    <div key={`up-${f.id}`} className={styles.attThumbBox} data-testid="att-uploading">
                                      <div className={styles.attFileChip} title={`Uploading ${f.name}`}>
                                        <div className={styles.attFileIcon} style={{ backgroundColor: '#F6FAF7' }}>
                                          <LineIcon name="page" size={14} color="#9AA8A0" />
                                        </div>
                                        <div className={styles.attFileInfo}>
                                          <span className={styles.attFileName}>{f.name}</span>
                                          <span
                                            className={styles.attProgress}
                                            role="progressbar"
                                            aria-label={`Uploading ${f.name}`}
                                          >
                                            <span />
                                          </span>
                                        </div>
                                      </div>
                                      <span className={styles.attMetaText}>Uploading…</span>
                                    </div>
                                  ),
                                )}

                                {/* Dashed Add Attachment tile matching design */}
                                <button
                                  type="button"
                                  className={styles.attAddBtn}
                                  onClick={() => attFileInputRef.current?.click()}
                                  aria-label="Add attachment"
                                  title="Add attachment"
                                >
                                  <svg
                                    width="18"
                                    height="18"
                                    viewBox="0 0 24 24"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth="2"
                                    strokeLinecap="round"
                                  >
                                    <path d="M12 5V19" />
                                    <path d="M5 12H19" />
                                  </svg>
                                </button>
                                <input
                                  ref={attFileInputRef}
                                  type="file"
                                  accept="*/*"
                                  style={{ display: 'none' }}
                                  onChange={handleDirectAttachmentUpload}
                                />
                              </div>
                            </div>
                          );
                        })()}

                        {/* Comments: the last section of Details */}
                        <CommentsSection
                          ticketId={ticket.id}
                          projectId={ticket.projectId}
                          comments={ticket.comments ?? []}
                          members={members}
                          currentMember={
                            assigneeMember && (assigneeMember.kind ?? 'human') === 'human' ? assigneeMember : undefined
                          }
                          reporterId={ticket.createdBy}
                          assigneeId={ticket.assignee}
                          focusCommentId={focusCommentId}
                          onFocusHandled={() => setFocusCommentId(null)}
                          onAdd={async (t, opts) => {
                            // "Send to team": the comment is saved like any other, then the team's lead gets its text
                            // (a lead already working hears it at once; otherwise a run starts with it)
                            if (opts?.askMemberId) {
                              const saved = await addCommentMutation.mutateAsync({
                                ticketId: ticket.id,
                                text: t,
                                author:
                                  assigneeMember && (assigneeMember.kind ?? 'human') === 'human'
                                    ? assigneeMember.name
                                    : 'user',
                              });
                              try {
                                await aiApi.run(ticket.id, { teamId: opts.askMemberId, instruction: t });
                              } catch (err) {
                                toast.error('The comment is saved, but the team did not get it', extractError(err));
                              }
                              void queryClient.invalidateQueries({ queryKey: ['ai'] });
                              return saved;
                            }
                            return addCommentMutation.mutateAsync({
                              ticketId: ticket.id,
                              text: t,
                              author:
                                assigneeMember && (assigneeMember.kind ?? 'human') === 'human'
                                  ? assigneeMember.name
                                  : 'user',
                            });
                          }}
                          onEdit={(cId, t) =>
                            updateCommentMutation.mutateAsync({ ticketId: ticket.id, commentId: cId, text: t })
                          }
                          onDelete={(cId) => deleteCommentMutation.mutateAsync({ ticketId: ticket.id, commentId: cId })}
                          extraAction={
                            ticket.fromIdeaId || ticket.testsAssumptionId ? evidenceAction(ticket.id) : undefined
                          }
                          onRestore={(cId) =>
                            restoreCommentMutation.mutateAsync({ ticketId: ticket.id, commentId: cId })
                          }
                        />
                      </>
                    </div>

                    {/* Right Meta Sidebar matching ticket-detail-4-sidebar.png */}
                    <aside className={`${styles.sidebarCol} ${ticket.fromIdeaId ? styles.sidebarColIdea : ''}`}>
                      <IdeaRail
                        ticket={ticket}
                        onToggle={(id) => toggleSubTaskMutation.mutate({ ticketId: ticket.id, subTaskId: id })}
                      />
                      {/* 1. Status */}
                      <div className={styles.sidebarRow}>
                        <span className={styles.sidebarLabel}>Status</span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, width: '100%', flexWrap: 'wrap' }}>
                          <StatusMenu
                            value={status}
                            onChange={handleStatusChange}
                            allowWontDo={!ticket?.parentId}
                            onReopen={() => setIsReopenOpen(true)}
                          />
                          {(status === 'done' || status === 'wont_do') && (
                            <button
                              type="button"
                              onClick={() => setIsReopenOpen(true)}
                              disabled={!online}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 4,
                                padding: '4px 8px',
                                borderRadius: 6,
                                background: '#fff',
                                border: '1px solid #F0C77A',
                                color: '#8A4B00',
                                fontSize: 12,
                                fontWeight: 600,
                                cursor: online ? 'pointer' : 'not-allowed',
                                opacity: online ? 1 : 0.5,
                                flexShrink: 0,
                              }}
                              title={online ? 'Reopen ticket (R)' : 'You are offline - reconnect to reopen'}
                            >
                              <svg
                                width="12"
                                height="12"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="#C77700"
                                strokeWidth="2.2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              >
                                <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                                <path d="M3 3v5h5" />
                              </svg>
                              <span>Reopen</span>
                              <kbd
                                style={{
                                  fontSize: 10,
                                  fontFamily: 'inherit',
                                  border: '1px solid #F0C77A',
                                  borderRadius: 4,
                                  padding: '0 4px',
                                  background: '#FFFAF0',
                                }}
                              >
                                R
                              </kbd>
                            </button>
                          )}
                          {status !== 'done' && status !== 'wont_do' && (
                            <button
                              type="button"
                              onClick={() => {
                                if (ticket?.pending) {
                                  setIsResumeOpen(true);
                                } else {
                                  setIsPendingOpen(true);
                                }
                              }}
                              disabled={!online}
                              style={{
                                opacity: online ? 1 : 0.5,
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 4,
                                padding: '4px 8px',
                                borderRadius: 6,
                                background: ticket?.pending ? '#E8EDF3' : '#fff',
                                border: ticket?.pending ? '1px solid #B8C4D2' : '1px solid #CBD5E1',
                                color: ticket?.pending ? '#34455A' : '#5B6B60',
                                fontSize: 12,
                                fontWeight: 600,
                                cursor: 'pointer',
                                flexShrink: 0,
                              }}
                              title={
                                !online
                                  ? 'You are offline - reconnect to change this'
                                  : ticket?.pending
                                    ? 'Pending (click to resume - P)'
                                    : 'Mark as pending (P)'
                              }
                            >
                              <svg
                                width="12"
                                height="12"
                                viewBox="0 0 24 24"
                                fill={ticket?.pending ? '#34455A' : '#5B6F86'}
                              >
                                <rect x="5" y="4" width="4.5" height="16" rx="1.5" />
                                <rect x="14.5" y="4" width="4.5" height="16" rx="1.5" />
                              </svg>
                              <span>Pending</span>
                              <kbd
                                style={{
                                  fontSize: 10,
                                  fontFamily: 'inherit',
                                  border: '1px solid #B8C4D2',
                                  borderRadius: 4,
                                  padding: '0 4px',
                                  background: '#fff',
                                }}
                              >
                                P
                              </kbd>
                            </button>
                          )}
                          {(ticket.reopenCount ?? 0) > 0 && status !== 'done' && status !== 'wont_do' && (
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 4,
                                padding: '2px 8px 2px 6px',
                                borderRadius: 999,
                                background: '#FFF1D6',
                                border: '1px solid #F0C77A',
                                color: '#8A4B00',
                                fontSize: 11.5,
                                fontWeight: 700,
                                whiteSpace: 'nowrap',
                              }}
                            >
                              <svg
                                width="11"
                                height="11"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="#C77700"
                                strokeWidth="2.4"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              >
                                <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                                <path d="M3 3v5h5" />
                              </svg>
                              Reopened
                              {(ticket.reopenCount ?? 0) > 1 && (
                                <span
                                  style={{
                                    fontFamily: "'JetBrains Mono', monospace",
                                    background: 'rgba(199,119,0,0.16)',
                                    padding: '0 4px',
                                    borderRadius: 999,
                                  }}
                                >
                                  x{ticket.reopenCount}
                                </span>
                              )}
                            </span>
                          )}
                        </div>
                        {(status === 'done' || status === 'wont_do') && ticket.completedAt && (
                          <div style={{ fontSize: 11.5, color: '#8A99A8', marginTop: 6 }}>
                            {status === 'done' ? 'Completed' : "Marked Won't Do"} {fmtShortDate(ticket.completedAt)}
                            {ticket.completedBy ? ` by ${fmtActor(ticket.completedBy)}` : ''}
                          </div>
                        )}
                        {status !== 'done' &&
                          status !== 'wont_do' &&
                          (ticket.reopenCount ?? 0) > 0 &&
                          !ticket.pending && (
                            <div style={{ fontSize: 11.5, color: '#8A99A8', marginTop: 6 }}>
                              Completion date cleared
                            </div>
                          )}
                        {ticket.pending && (
                          <div style={{ fontSize: 11.5, color: '#8A99A8', marginTop: 6, lineHeight: 1.4 }}>
                            Pending does not change the status. Click or press P to resume.
                          </div>
                        )}
                      </div>

                      {/* Reopens meta row (D1) */}
                      {(ticket.reopenCount ?? 0) > 0 && (
                        <div className={styles.sidebarRow}>
                          <span className={styles.sidebarLabel}>Reopens</span>
                          <div style={{ fontSize: 12, color: '#2C3A30' }}>
                            <span
                              style={{
                                fontWeight: 700,
                                color: '#8A4B00',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 5,
                              }}
                            >
                              <svg
                                width="12"
                                height="12"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="#C77700"
                                strokeWidth="2.4"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              >
                                <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                                <path d="M3 3v5h5" />
                              </svg>
                              Reopened {ticket.reopenCount}×
                            </span>
                            {ticket.lastReopenedAt && (
                              <div style={{ fontSize: 11.5, color: '#6A7870', marginTop: 2, paddingLeft: 17 }}>
                                Last {fmtShortDate(ticket.lastReopenedAt)}
                                {ticket.lastReopenedBy ? ` by ${fmtActor(ticket.lastReopenedBy)}` : ''}
                              </div>
                            )}
                          </div>
                        </div>
                      )}

                      {/* 2. Branch */}
                      <div className={styles.sidebarRow}>
                        <span className={styles.sidebarLabel}>Branch</span>
                        <div ref={branchContainerRef} style={{ position: 'relative', width: '100%' }}>
                          <button
                            type="button"
                            className={`${styles.branchBtn} ${isBranchPopoverOpen ? styles.branchBtnActive : ''}`}
                            onClick={() => setIsBranchPopoverOpen((prev) => !prev)}
                            title={activeBranchName ? `Branch: ${activeBranchName}` : 'Branch: main'}
                          >
                            <svg
                              width="12"
                              height="12"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="#6D5DD3"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              style={{ flexShrink: 0 }}
                            >
                              <circle cx="6" cy="6" r="2.5" />
                              <circle cx="6" cy="18" r="2.5" />
                              <circle cx="18" cy="6" r="2.5" />
                              <path d="M6 8.5V15.5" />
                              <path d="M8.5 6H13A5 5 0 0 1 18 11V15.5" />
                            </svg>
                            <span className={styles.branchText}>{activeBranchName}</span>
                            <svg
                              width="10"
                              height="10"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="#9AA8A0"
                              strokeWidth="2.2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              style={{ flexShrink: 0 }}
                            >
                              <path d={isBranchPopoverOpen ? 'M6 15L12 9L18 15' : 'M6 9L12 15L18 9'} />
                            </svg>
                          </button>

                          {/* Branch Switcher Popover */}
                          {isBranchPopoverOpen && (
                            <div className={styles.branchPopover}>
                              <div className={styles.branchPopoverHeader}>Branches of {ticket.id}</div>

                              <div className={styles.branchList}>
                                {branchesList.map((b) => {
                                  const isActive = b.name === activeBranchName;
                                  const dotColor =
                                    b.status === 'baseline'
                                      ? '#2E6F40'
                                      : b.status === 'merged'
                                        ? '#2F6FB0'
                                        : b.status === 'stale' || b.status === 'archived'
                                          ? '#C4432A'
                                          : '#6D5DD3';

                                  const badgeClass =
                                    b.status === 'baseline'
                                      ? styles.branchBadgeBaseline
                                      : b.status === 'merged'
                                        ? styles.branchBadgeMerged
                                        : b.status === 'stale' || b.status === 'archived'
                                          ? styles.branchBadgeStale
                                          : '';

                                  return (
                                    <button
                                      key={b.id || b.name}
                                      type="button"
                                      className={`${styles.branchRow} ${isActive ? styles.branchRowActive : ''}`}
                                      onClick={() => {
                                        setSelectedBranchName(b.name);
                                        setIsBranchPopoverOpen(false);
                                        if (b.linkedTicketId && allTickets) {
                                          const found = allTickets.find((t) => t.id === b.linkedTicketId);
                                          if (found) onOpenTicket?.(found);
                                        }
                                      }}
                                    >
                                      <span className={styles.branchDot} style={{ background: dotColor }} />
                                      <span
                                        className={`${styles.branchRowName} ${isActive ? styles.branchRowNameActive : ''}`}
                                      >
                                        {b.name}
                                      </span>
                                      {b.worktreePath && (
                                        <span
                                          className={styles.branchWorktreePill}
                                          title={`Worktree: ${b.worktreePath}`}
                                        >
                                          <LineIcon name="branch" size={12} />
                                        </span>
                                      )}
                                      {isActive ? (
                                        <svg
                                          width="13"
                                          height="13"
                                          viewBox="0 0 14 14"
                                          fill="none"
                                          style={{ flexShrink: 0 }}
                                        >
                                          <circle cx="7" cy="7" r="6" stroke="#2E6F40" strokeWidth="1.4" />
                                          <path
                                            d="M4.3 7.2L6.1 9L9.8 5"
                                            stroke="#2E6F40"
                                            strokeWidth="1.4"
                                            strokeLinecap="round"
                                            strokeLinejoin="round"
                                          />
                                        </svg>
                                      ) : (
                                        b.status !== 'open' && (
                                          <span className={`${styles.branchBadge} ${badgeClass}`}>
                                            {b.status.charAt(0).toUpperCase() + b.status.slice(1)}
                                          </span>
                                        )
                                      )}
                                    </button>
                                  );
                                })}
                              </div>

                              <div className={styles.repoConfigBox}>
                                <div className={styles.repoConfigHeader}>
                                  <div className={styles.repoConfigTitle}>
                                    <svg
                                      width="13"
                                      height="13"
                                      viewBox="0 0 24 24"
                                      fill="none"
                                      stroke="currentColor"
                                      strokeWidth="2"
                                      strokeLinecap="round"
                                      strokeLinejoin="round"
                                      className={styles.repoIcon}
                                    >
                                      <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
                                    </svg>
                                    <span>Local Git repo</span>
                                    <span
                                      className={effectiveRepoPath ? styles.repoBadgeConnected : styles.repoBadgeEmpty}
                                    >
                                      {ticket.repoPath ? 'override' : project?.repoPath ? 'project' : 'not linked'}
                                    </span>
                                  </div>
                                  {!isEditingRepo && (
                                    <button
                                      type="button"
                                      className={styles.repoActionBtn}
                                      onClick={() => {
                                        setRepoPathDraft(ticket.repoPath ?? project?.repoPath ?? '');
                                        setIsEditingRepo(true);
                                      }}
                                    >
                                      {effectiveRepoPath ? 'Change' : 'Set'}
                                    </button>
                                  )}
                                </div>

                                {isEditingRepo ? (
                                  <form
                                    className={styles.repoEditForm}
                                    onSubmit={(e) => {
                                      e.preventDefault();
                                      void saveTicketRepo(
                                        repoPathDraft.trim() === (project?.repoPath ?? '') ? '' : repoPathDraft,
                                      );
                                    }}
                                  >
                                    <input
                                      type="text"
                                      className={styles.repoInput}
                                      placeholder="/absolute/path/to/local/git-repo"
                                      value={repoPathDraft}
                                      onChange={(e) => setRepoPathDraft(e.target.value)}
                                      autoFocus
                                    />
                                    <div className={styles.repoFormActions}>
                                      {ticket.repoPath && (
                                        <button
                                          type="button"
                                          className={styles.repoBtnSecondary}
                                          onClick={() => saveTicketRepo('')}
                                        >
                                          Reset to project
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        className={styles.repoBtnSecondary}
                                        onClick={() => setIsEditingRepo(false)}
                                      >
                                        Cancel
                                      </button>
                                      <button
                                        type="submit"
                                        className={styles.repoBtnPrimary}
                                        disabled={updateTicketMutation.isPending || !repoPathDraft.trim()}
                                      >
                                        Save
                                      </button>
                                    </div>
                                  </form>
                                ) : (
                                  <div className={styles.repoStatusBody}>
                                    {effectiveRepoPath ? (
                                      <span className={styles.repoPathMono} title={effectiveRepoPath}>
                                        {effectiveRepoPath}
                                      </span>
                                    ) : (
                                      <span className={styles.repoEmptyDesc}>
                                        Branches only exist on this board until a local repository is linked.
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>

                              <div className={styles.branchPopoverFooter}>
                                <button
                                  type="button"
                                  className={styles.branchFooterBtn}
                                  onClick={() => {
                                    setIsBranchPopoverOpen(false);
                                    setIsCreateBranchModalOpen(true);
                                  }}
                                >
                                  <svg
                                    width="12"
                                    height="12"
                                    viewBox="0 0 24 24"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth="2"
                                    strokeLinecap="round"
                                  >
                                    <path d="M12 5V19" />
                                    <path d="M5 12H19" />
                                  </svg>
                                  Create branch
                                </button>
                                <button
                                  type="button"
                                  className={`${styles.branchFooterBtn} ${styles.branchFooterBtnGraph}`}
                                  onClick={() => {
                                    setIsBranchPopoverOpen(false);
                                    setActiveTab('branches');
                                  }}
                                >
                                  <svg
                                    width="12"
                                    height="12"
                                    viewBox="0 0 24 24"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth="2"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                  >
                                    <rect x="3" y="3" width="7" height="7" rx="1.5" />
                                    <rect x="14" y="3" width="7" height="7" rx="1.5" />
                                    <rect x="3" y="14" width="7" height="7" rx="1.5" />
                                    <rect x="14" y="14" width="7" height="7" rx="1.5" />
                                  </svg>
                                  View full graph →
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                        <span className={styles.branchSubtext}>{activeBranchSubtext}</span>
                      </div>

                      {/* 3. Assignee: people and AI members (picking an AI asks how to start) */}
                      <div className={styles.sidebarRow}>
                        <span className={styles.sidebarLabel}>Assignee</span>
                        <AssigneePicker
                          ticket={ticket}
                          members={members}
                          value={assignee}
                          onPickPerson={(id, start) => handleAssigneeChange(id, start)}
                          onAssignedAi={(id) => setAssignee(id)}
                        />
                      </div>

                      {/* Whose review it waits for: shown on the Review card ("Review requested — Name", Main Board 1);
                          the board fills it from the workflow's reviewer when the ticket enters Review (issue #269) */}
                      {(status === 'review' || ticket.reviewRequestedFrom) && (
                        <div className={styles.sidebarRow} data-testid="review-requested-row">
                          <span className={styles.sidebarLabel}>Review by</span>
                          <div className={styles.sidebarItemInteractive} title="Who reviews this ticket">
                            {(() => {
                              const who = members.find((m) => m.id === ticket.reviewRequestedFrom);
                              return who ? (
                                <>
                                  <MemberAvatar member={who} size={18} />
                                  <span>{who.name}</span>
                                </>
                              ) : (
                                <span style={{ color: 'var(--color-text-ter, #9AA8A0)' }}>Nobody asked yet</span>
                              );
                            })()}
                            <select
                              className={styles.sidebarSelect}
                              aria-label="Review by"
                              value={ticket.reviewRequestedFrom ?? ''}
                              onChange={(e) => autoSaveField('reviewRequestedFrom', e.target.value || null)}
                            >
                              <option value="">Nobody</option>
                              {members
                                .filter((m) => m.kind !== 'ai_removed')
                                .map((m) => (
                                  <option key={m.id} value={m.id}>
                                    {m.name}
                                  </option>
                                ))}
                            </select>
                          </div>
                        </div>
                      )}

                      {/* 4. Priority */}
                      <div className={styles.sidebarRow}>
                        <span className={styles.sidebarLabel}>Priority</span>
                        <div className={styles.sidebarItemInteractive} title="Click to change priority">
                          <PriorityMark priority={priority} width={16} height={15} />
                          <span style={{ textTransform: 'capitalize' }}>{priority}</span>
                          <select
                            className={styles.sidebarSelect}
                            aria-label="Priority"
                            value={priority}
                            onChange={(e) => handlePriorityChange(e.target.value as Priority)}
                          >
                            <option value="critical">Critical</option>
                            <option value="high">High</option>
                            <option value="medium">Medium</option>
                            <option value="low">Low</option>
                          </select>
                        </div>
                      </div>

                      {/* 5. Due Date */}
                      <div className={styles.sidebarRow}>
                        <span className={styles.sidebarLabel}>Due Date</span>
                        <div
                          className={styles.sidebarItemInteractive}
                          title="Click to set due date"
                          onClick={() => {
                            try {
                              dateInputRef.current?.showPicker?.();
                            } catch {
                              dateInputRef.current?.focus();
                            }
                          }}
                        >
                          <svg
                            width="14"
                            height="14"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="#5B6B60"
                            strokeWidth="1.8"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          >
                            <rect x="3.5" y="5.5" width="17" height="15" rx="2.5" />
                            <path d="M3.5 10H20.5" />
                            <path d="M8 3V6.5" />
                            <path d="M16 3V6.5" />
                          </svg>
                          <span
                            className={styles.sidebarValuePlain}
                            style={!dueDate ? { color: '#9AA8A0' } : undefined}
                          >
                            {dueDate ? formatDueDate(dueDate) : '–'}
                          </span>
                          <input
                            ref={dateInputRef}
                            type="date"
                            className={styles.invisibleDateInput}
                            aria-label="Due date"
                            value={dueDate ?? ''}
                            onChange={(e) => {
                              const next = e.target.value || null;
                              setDueDate(next);
                              autoSaveField('dueDate', next);
                            }}
                          />
                        </div>
                      </div>

                      {/* 6. Estimate */}
                      <div className={styles.sidebarRow}>
                        <span className={styles.sidebarLabel}>Estimate</span>
                        <div className={styles.sidebarItemInteractive} title="Click to change estimate">
                          {/* A parent with no estimate of its own shows the sum of its sub-tickets' (comp-2 TDP-2) */}
                          <span
                            className={styles.sidebarValuePlain}
                            style={estimate === null && rolledUpEstimate === null ? { color: '#9AA8A0' } : undefined}
                            data-testid="sidebar-estimate"
                          >
                            {estimate !== null ? (
                              `${estimate} pt`
                            ) : rolledUpEstimate !== null ? (
                              <>
                                {rolledUpEstimate} pt <span style={{ color: '#9AA8A0' }}>(rolled up)</span>
                              </>
                            ) : (
                              '–'
                            )}
                          </span>
                          <select
                            className={styles.sidebarSelect}
                            aria-label="Estimate"
                            value={estimate ?? ''}
                            onChange={(e) => handleEstimateChange(e.target.value ? Number(e.target.value) : null)}
                          >
                            <option value="">–</option>
                            <option value="1">1 pt</option>
                            <option value="2">2 pt</option>
                            <option value="3">3 pt</option>
                            <option value="5">5 pt</option>
                            <option value="8">8 pt</option>
                            <option value="13">13 pt</option>
                          </select>
                        </div>
                      </div>

                      {/* 6b. Done guards */}
                      <div className={styles.sidebarRow}>
                        <span className={styles.sidebarLabel}>Done requires</span>
                        <div className={styles.doneGuards}>
                          <label
                            className={styles.guardOption}
                            title="Block moving to Done until every acceptance criterion is checked"
                          >
                            <input
                              type="checkbox"
                              checked={blockAcs}
                              onChange={(e) => {
                                setBlockAcs(e.target.checked);
                                autoSaveField('blockDoneIfAcsIncomplete', e.target.checked);
                              }}
                            />
                            All acceptance criteria met
                          </label>
                          <label
                            className={styles.guardOption}
                            title="Block moving to Done until every test case passes"
                          >
                            <input
                              type="checkbox"
                              checked={blockTcs}
                              onChange={(e) => {
                                setBlockTcs(e.target.checked);
                                autoSaveField('blockDoneIfTcsIncomplete', e.target.checked);
                              }}
                            />
                            All test cases passed
                          </label>
                          <label
                            className={styles.guardOption}
                            title="Block moving to Done until every test case has a passing independent tester result"
                          >
                            <input
                              type="checkbox"
                              checked={blockTester}
                              onChange={(e) => {
                                setBlockTester(e.target.checked);
                                autoSaveField('blockDoneIfTesterIncomplete', e.target.checked);
                              }}
                            />
                            All test cases passed by tester
                          </label>
                        </div>
                      </div>

                      {/* 7. Divider */}
                      <div className={styles.sidebarDivider} />

                      {/* 8. Audit Metadata */}
                      <div className={styles.auditMeta}>
                        <div>
                          Created {formatRelativeTime(ticket.createdAt)}
                          {(() => {
                            const creator = members.find((m) => m.id === ticket.createdBy)?.name;
                            return creator ? (
                              <>
                                {' '}
                                by <span style={{ color: '#5B6B60', fontWeight: 500 }}>{creator}</span>
                              </>
                            ) : null;
                          })()}
                        </div>
                        <div>Updated {formatRelativeTime(ticket.updatedAt)}</div>
                      </div>
                    </aside>
                  </div>
                </div>
              ) : (
                <div key={activeTab} className={`${styles.fullWidthBody} ${styles.tabFadeSlide}`}>
                  {activeTab === 'test_cases' && (
                    <TestCasesSection
                      ticketId={ticket.id}
                      testCases={ticket.testCases ?? []}
                      criteria={ticket.acceptanceCriteria ?? []}
                      requireTesterPass={blockTester}
                      onRecordRun={(testCaseId, data) =>
                        recordTestCaseRunMutation.mutateAsync({ ticketId: ticket.id, testCaseId, data }).then(() => {})
                      }
                      childTestCaseSources={childTickets.map((st) => ({
                        ticketId: st.id,
                        ticketTitle: st.title,
                        testCases: st.testCases ?? [],
                      }))}
                      // a field edit saves on every keystroke: locking the editors while it is pending dropped focus
                      disabled={addTestCaseMutation.isPending || deleteTestCaseMutation.isPending}
                      onAdd={(tTitle, tDesc) =>
                        new Promise<void>((resolve, reject) =>
                          addTestCaseMutation.mutate(
                            { ticketId: ticket.id, title: tTitle, description: tDesc },
                            {
                              onSuccess: () => resolve(),
                              onError: (err: unknown) => reject(err),
                            },
                          ),
                        )
                      }
                      onChange={(updated) => {
                        const old = ticket.testCases ?? [];
                        const deletedIds = old.filter((o) => !updated.some((u) => u.id === o.id)).map((o) => o.id);
                        const changedItems = updated.filter((u) => {
                          const o = old.find((item) => item.id === u.id);
                          return o && JSON.stringify(o) !== JSON.stringify(u);
                        });
                        deletedIds.forEach((id) =>
                          deleteTestCaseMutation.mutate({ ticketId: ticket.id, testCaseId: id }),
                        );
                        changedItems.forEach((tc) =>
                          updateTestCaseMutation.mutate({
                            ticketId: ticket.id,
                            testCaseId: tc.id,
                            data: {
                              title: tc.title,
                              status: tc.status,
                              description: tc.description,
                              expectedResult: tc.expectedResult,
                              notes: tc.notes,
                              startedAt: tc.startedAt,
                              assignee: tc.assignee,
                              testDataFiles: tc.testDataFiles,
                              expectedFiles: tc.expectedFiles,
                              notesFiles: tc.notesFiles,
                              proof: tc.proof ?? null,
                              note: tc.note ?? null,
                            },
                          }),
                        );
                      }}
                    />
                  )}
                  {activeTab === 'debug_space' && (
                    <DebugSpaceSection
                      ticketId={ticket.id}
                      entries={ticket.workLog ?? []}
                      branchNames={rawBranches.map((b) => b.name)}
                      testCases={(ticket.testCases ?? [])
                        .filter((t) => t.code)
                        .map((t) => ({ code: t.code as string, title: t.title }))}
                      memberNames={members.map((m) => m.name)}
                      onAdd={async (entry) => {
                        await addWorkLogMutation.mutateAsync({
                          ticketId: ticket.id,
                          data: entry,
                        });
                      }}
                      onUpdate={async (entryId, data) => {
                        await updateWorkLogMutation.mutateAsync({
                          ticketId: ticket.id,
                          entryId,
                          data,
                        });
                      }}
                      onDelete={async (entryId) => {
                        await deleteWorkLogMutation.mutateAsync({
                          ticketId: ticket.id,
                          entryId,
                        });
                      }}
                      onOpenBranch={() => setActiveTab('branches')}
                      onOpenTestCase={() => setActiveTab('test_cases')}
                    />
                  )}
                  {activeTab === 'workspace' &&
                    (workspaceEnabled ? (
                      <WorkspaceSection ticketId={ticket.id} />
                    ) : (
                      <WorkspaceNotSetUp onOpenSettings={onOpenSettings} />
                    ))}
                  {activeTab === 'branches' && <BranchesSection ticketId={ticket.id} />}
                  {activeTab === 'ai' && <AiRunPanel ticket={ticket} runId={aiRunId} />}
                  {activeTab === 'activity' && (
                    <ActivitySection
                      ticketId={ticket.id}
                      entries={ticket.activityLog ?? []}
                      members={members}
                      onViewComment={(commentId) => {
                        setActiveTab('main');
                        setTimeout(() => setFocusCommentId(commentId), 60);
                      }}
                    />
                  )}
                </div>
              )}
            </div>
            {chatOpen && aiChatAvailable && (
              <TicketChat
                ticket={ticket}
                onClose={() => setChatOpen(false)}
                onOpenRun={(runId) => aiTicketActions.openRun(runId)}
              />
            )}
          </div>

          <CreateBranchModal
            isOpen={isCreateBranchModalOpen}
            onClose={() => setIsCreateBranchModalOpen(false)}
            ticketId={ticket.id}
            branches={branchesList}
            initialBranchFrom={activeBranch?.inRepo === false ? undefined : activeBranchName || undefined}
            defaultWorktreeTemplate={project?.worktreeTemplate}
            defaultWorktreeEnabled={project?.worktreeByDefault}
            projectPrefix={project?.prefix}
            hasRepoLinked={Boolean(effectiveRepoPath)}
            onSuccess={(newBranch) => {
              setSelectedBranchName(newBranch);
            }}
          />

          <WontDoDialog
            isOpen={isWontDoOpen}
            ticketId={ticket.id}
            ticketTitle={ticket.title}
            isSubmitting={isSubmittingWontDo}
            onConfirm={handleConfirmWontDo}
            onClose={() => setIsWontDoOpen(false)}
          />

          <ReopenDialog
            isOpen={isReopenOpen}
            ticket={ticket}
            allTickets={allTickets}
            parentTicket={parentTicket}
            members={members}
            isSubmitting={isSubmittingReopen}
            error={reopenError}
            onRetry={() => lastReopenPayload && handleConfirmReopen(lastReopenPayload)}
            onViewTicket={() => setIsReopenOpen(false)}
            onClose={() => {
              setIsReopenOpen(false);
              setReopenError(null);
            }}
            onConfirm={handleConfirmReopen}
          />

          <SetPendingDialog
            isOpen={isPendingOpen}
            ticket={ticket}
            allTickets={allTickets}
            members={members}
            isSubmitting={isSubmittingPending}
            error={pendingError}
            onClose={() => {
              setIsPendingOpen(false);
              setPendingError(null);
            }}
            onConfirm={handleConfirmPending}
            onResume={() => {
              setIsPendingOpen(false);
              setIsResumeOpen(true);
            }}
          />

          {closeConfirmStatus && ticket && (
            <PendingCloseConfirm
              ticket={ticket}
              targetStatus={closeConfirmStatus}
              allTickets={allTickets}
              members={members}
              onCancel={() => setCloseConfirmStatus(null)}
              onResumeFirst={() => {
                setCloseConfirmStatus(null);
                setIsResumeOpen(true);
              }}
              onProceed={() => {
                const target = closeConfirmStatus;
                setCloseConfirmStatus(null);
                handleStatusChange(target, true);
              }}
            />
          )}

          <ResumeDialog
            isOpen={isResumeOpen}
            ticket={ticket}
            isSubmitting={isSubmittingResume}
            error={resumeError}
            onClose={() => {
              setIsResumeOpen(false);
              setResumeError(null);
            }}
            onConfirm={handleConfirmResume}
          />
        </div>
      </div>
    </AiTicketContext.Provider>
  );
}

/** Opens a ticket by its key: in this window when the list has it, through the app when it is of another project. */
function useOpenByKey(allTickets: Ticket[], onOpenTicket?: (ticket: Ticket) => void) {
  const { openTicket } = useIdeaLinks();
  return (id: string) => {
    const next = allTickets.find((t) => t.id.toLowerCase() === id.toLowerCase());
    if (next) onOpenTicket?.(next);
    else openTicket(id);
  };
}

/** The ticket modal, with doc and ticket pills wired to the side panel and navigation. */
export function TicketModal(props: TicketModalProps) {
  const { ticket, allTickets = [], onOpenTicket, onOpenDocsPage } = props;
  const toast = useToast();
  const updateTicket = useUpdateTicket();
  const openByKey = useOpenByKey(allTickets, onOpenTicket);
  const latestTicket = useRef(ticket);
  latestTicket.current = ticket; // a drawing can take minutes: add it to the description as it is by then
  // A Story opens as the Story page, a release as its own; the menu can still show it as a ticket (the choice holds for that one only)
  const [asTicketId, setAsTicketId] = useState<string | null>(null);
  if (!ticket) return <TicketModalInner {...props} />;
  if (ticket.type === 'story' && asTicketId !== ticket.id) {
    return (
      <StoryPage
        ticket={ticket}
        allTickets={allTickets}
        onClose={props.onClose}
        onOpenTicket={onOpenTicket}
        onOpenAsTicket={() => setAsTicketId(ticket.id)}
      />
    );
  }
  if (ticket.type === 'release' && asTicketId !== ticket.id) {
    return (
      <ReleaseScreens
        key={ticket.id}
        ticket={ticket}
        allTickets={allTickets}
        onClose={props.onClose}
        onOpenTicket={(key) => {
          props.onComeBackTo?.(ticket.id);
          openByKey(key);
        }}
        onOpenAsTicket={() => setAsTicketId(ticket.id)}
      />
    );
  }
  // "Draw on it" in the file viewer saves the drawing to this ticket and adds it to the description, as an attachment is
  const sketchOwner = {
    ownerKind: 'ticket' as const,
    ownerId: ticket.id,
    projectId: ticket.projectId,
    ownerLabel: ticket.id,
    onSaved: (r: { markdown: string; title: string }) => {
      const current = latestTicket.current?.description ?? '';
      const next = `${current}${current.trim() ? '\n\n' : ''}${r.markdown}`;
      updateTicket.mutate({ ticketId: ticket.id, data: { description: next } });
      toast.success('Saved a copy', `“${r.title}” is attached to ${ticket.id}.`);
    },
  };
  const canvasOwner = {
    ownerKind: 'ticket' as const,
    ownerId: ticket.id,
    projectId: ticket.projectId,
    ownerLabel: ticket.id,
    onCreated: (markdown: string, title: string) => {
      const current = latestTicket.current?.description ?? '';
      updateTicket.mutate({
        ticketId: ticket.id,
        data: { description: `${current}${current.trim() ? '\n\n' : ''}${markdown}` },
      });
      toast.success('Canvas added', `“${title}” is in the description of ${ticket.id}.`);
    },
  };
  return (
    <SketchOwnerContext.Provider value={sketchOwner}>
      <CanvasOwnerContext.Provider value={canvasOwner}>
        <TicketDocsHost
          projectId={ticket.projectId}
          ticketId={ticket.id}
          onOpenDocsPage={(pageId) => onOpenDocsPage?.(pageId)}
          onOpenTicket={openByKey}
        >
          <TicketModalInner {...props} />
        </TicketDocsHost>
      </CanvasOwnerContext.Provider>
    </SketchOwnerContext.Provider>
  );
}

/** The size of a stored file, asked of the server (`/upload-info`), for a file linked from Markdown (comp-2 ATT-1). */
function UploadSize({ src, fallback }: Readonly<{ src: string; fallback: string }>) {
  const stored = src.includes('/uploads/') ? src.slice(src.indexOf('/uploads/') + '/uploads/'.length) : null;
  const { data } = useQuery({
    queryKey: ['upload-info', stored],
    queryFn: async () => {
      const res = await fetch(`${resolveOrigin()}/upload-info/${stored}`);
      if (!res.ok) return null;
      const body = (await res.json()) as { size?: number };
      return typeof body.size === 'number' ? body.size : null;
    },
    enabled: !!stored,
    staleTime: Infinity,
  });
  return <>{data ? formatFileSize(data) : fallback}</>;
}

/** The Workspace tab while the workspace is off in Settings (Workspace 2, comp-2 WS-3). */
function WorkspaceNotSetUp({ onOpenSettings }: Readonly<{ onOpenSettings?: () => void }>) {
  return (
    <div
      data-testid="workspace-not-set-up"
      style={{
        border: '1px solid #E3E8E5',
        borderRadius: 12,
        padding: '40px 32px',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 14,
        textAlign: 'center',
      }}
    >
      <div
        style={{
          width: 52,
          height: 52,
          borderRadius: 14,
          background: '#F6FAF7',
          border: '1px solid #E3E8E5',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <LineIcon name="folder" size={24} color="#9AA8A0" />
      </div>
      <div style={{ fontSize: 14, fontWeight: 700, color: '#1E2A22' }}>Workspace isn&apos;t set up yet</div>
      <div style={{ fontSize: 12.5, color: '#5B6B60', lineHeight: 1.5, maxWidth: 440 }}>
        Turn it on in Settings and point it at a folder on this machine — every task then gets its own subfolder there
        automatically, this panel just shows what&apos;s in it.
      </div>
      {onOpenSettings && (
        <button
          type="button"
          onClick={onOpenSettings}
          style={{
            border: 'none',
            borderRadius: 7,
            background: '#2E6F40',
            color: '#FFFFFF',
            padding: '7px 14px',
            fontFamily: 'inherit',
            fontSize: 12.5,
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          Open Settings
        </button>
      )}
    </div>
  );
}
