import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { client } from './client';
import { resolveOrigin } from './resolveOrigin';
import { SEND_NOW } from './sendNow';
import type {
  BranchGraphData,
  DebugAttachment,
  CommitDetail,
  FindingState,
  IssueType,
  Priority,
  RelationType,
  ReviewFinding,
  Status,
  TestCase,
  TestCaseRunRole,
  TestCaseRunStatus,
  Ticket,
  TicketBranch,
  TicketLink,
  TicketWorkspaceInfo,
  WorkLogEntry,
  WorkLogRole,
  WorkspaceFilePreview,
  WorkspaceSettings,
  WorkspaceSweepResult,
} from '../types/ticket';

export interface DescriptionImageUpload {
  url: string;
  markdown: string;
  filename: string;
  contentType: string;
  size: number;
}

/**
 * Fetch a project's tickets with optional filters.
 * @param projectId - Project to list tickets of.
 * @param params - Optional server-side filters: status, priority, and free-text search `q`.
 */
export async function listTickets(
  projectId: string,
  params?: { status?: string; priority?: string; q?: string },
): Promise<Ticket[]> {
  const res = await client.get<Ticket[]>(`/projects/${projectId}/tickets`, { params, timeout: 15000 });
  return res.data;
}

/**
 * Create a ticket in a project.
 * @param projectId - Project the ticket is created in.
 * @param data - Ticket fields; only `title` is required, dates are ISO strings, `parentId` makes it a child ticket.
 */
export async function createTicket(
  projectId: string,
  data: {
    title: string;
    description?: string;
    type?: IssueType;
    priority?: Priority;
    status?: Status;
    estimate?: number | null;
    dueDate?: string | null;
    startDate?: string | null;
    tags?: string[];
    parentId?: string | null;
    /** Names this create (`requestKey.ts`): sent again with it, the server answers with the ticket it made. */
    requestKey?: string;
  },
): Promise<Ticket> {
  // a server that never answers must not leave the form waiting for ever
  const res = await client.post<Ticket>(`/projects/${projectId}/tickets`, data, { timeout: CREATE_TIMEOUT_MS });
  return res.data;
}

/** After this long with no answer, creating a ticket is given up (and may or may not have been done). */
const CREATE_TIMEOUT_MS = 120_000;

/** Fetch one ticket. */
export async function getTicket(ticketId: string): Promise<Ticket> {
  const res = await client.get<Ticket>(`/tickets/${ticketId}`);
  return res.data;
}

/**
 * Update ticket fields.
 * @param ticketId - Ticket to update.
 * @param data - Fields to change; omitted fields stay as is, `null` clears nullable fields.
 */
export async function updateTicket(
  ticketId: string,
  data: {
    title?: string;
    description?: string;
    type?: IssueType;
    status?: Status;
    priority?: Priority;
    estimate?: number | null;
    dueDate?: string | null;
    startDate?: string | null;
    tags?: string[];
    parentId?: string | null;
    wontDoReason?: string | null;
    assignee?: string | null;
    blockDoneIfAcsIncomplete?: boolean;
    blockDoneIfTcsIncomplete?: boolean;
    blockDoneIfTesterIncomplete?: boolean;
    repoPath?: string | null;
    /** A sub-ticket's execution wave pinned by hand; null computes it from Blocked by again (TDP-1). */
    wavePin?: number | null;
    /** Member whose review the ticket waits for; null clears it (issue #269). */
    reviewRequestedFrom?: string | null;
  },
  /** start: false gives the ticket to an AI team without starting its lead (it starts when someone runs it). */
  opts?: { start?: boolean },
): Promise<Ticket> {
  const res = await client.patch<Ticket>(
    `/tickets/${ticketId}`,
    data,
    opts?.start === false ? { params: { start: false } } : undefined,
  );
  return res.data;
}

/**
 * Move a ticket to another status.
 * @param ticketId - Ticket to move.
 * @param status - Target status column.
 */
export async function updateTicketStatus(ticketId: string, status: Status): Promise<Ticket> {
  const res = await client.patch<Ticket>(`/tickets/${ticketId}/status`, { status });
  return res.data;
}

/**
 * Reopen a ticket that was Done or Won't Do, moving it to To Do.
 */
export async function reopenTicket(
  ticketId: string,
  data: {
    reason?: string;
    resetAc?: boolean;
    resetTests?: boolean;
    unassign?: boolean;
    reopenParent?: boolean;
    actor?: string;
  },
): Promise<Ticket> {
  const res = await client.post<Ticket>(`/tickets/${ticketId}/reopen`, data);
  return res.data;
}

/** Undo the latest reopen (the toast's Undo). */
export async function undoReopenTicket(ticketId: string): Promise<Ticket> {
  const res = await client.post<Ticket>(`/tickets/${ticketId}/reopen/undo`);
  return res.data;
}

/**
 * Flag a ticket as Pending.
 */
export async function setTicketPending(
  ticketId: string,
  data: {
    reasonType: 'ticket' | 'person' | 'party';
    ticketId?: string;
    memberId?: string;
    party?: string;
    note?: string;
    addBlockedBy?: boolean;
    actor?: string;
  },
): Promise<Ticket> {
  const res = await client.put<Ticket>(`/tickets/${ticketId}/pending`, data);
  return res.data;
}

/**
 * Resume a pending ticket.
 */
export async function resumeTicket(
  ticketId: string,
  data?: {
    reason?: string;
    addComment?: boolean;
    actor?: string;
  },
): Promise<Ticket> {
  const res = await client.post<Ticket>(`/tickets/${ticketId}/resume`, data ?? {});
  return res.data;
}

/** Delete a ticket. */
export async function deleteTicket(ticketId: string): Promise<void> {
  await client.delete(`/tickets/${ticketId}`);
}

export interface AttachmentUpload {
  id: string;
  url: string;
  name: string;
  size: number;
  type: string;
  markdown: string;
}

/** Upload an image for Markdown text and return its URL. */
export async function uploadDescriptionImage(file: File): Promise<DescriptionImageUpload> {
  const formData = new FormData();
  formData.append('file', file);
  const res = await client.post<DescriptionImageUpload>('/uploads/images', formData);
  return res.data;
}

/** Upload any file (doc, sheet, presentation, pdf, json, text, code, archive, image…) */
export async function uploadAnyFile(file: File): Promise<AttachmentUpload> {
  const formData = new FormData();
  formData.append('file', file);
  const res = await client.post<AttachmentUpload>('/uploads/files', formData);
  return res.data;
}

/** Backwards-compatible alias for debug/entry attachments */
export async function uploadAttachment(file: File): Promise<DebugAttachment> {
  return uploadAnyFile(file);
}

/**
 * Absolute URL for a stored upload (the UI may be served from another origin).
 * @param url - Stored upload path; must start with `/uploads/`.
 * @param downloadName - File name suggested to the browser (`name` query param).
 * @param download - Force a download (attachment) instead of in-browser display.
 * @param inline - Force inline display.
 * @returns Absolute URL, or an empty string when `url` is empty or not an upload path.
 */
export function uploadUrl(url?: string | null, downloadName?: string, download?: boolean, inline?: boolean): string {
  if (!url || typeof url !== 'string' || !url.startsWith('/uploads/')) return '';
  const base = `${resolveOrigin()}${url}`;
  const params = new URLSearchParams();
  if (downloadName) params.set('name', downloadName);
  if (download) params.set('download', '1');
  if (inline) params.set('inline', '1');
  const qs = params.toString();
  return qs ? `${base}?${qs}` : base;
}

/** Fetch a project's "Won't do" tickets. */
export async function listWontDoTickets(projectId: string): Promise<Ticket[]> {
  const res = await client.get<Ticket[]>(`/projects/${projectId}/tickets`, {
    params: { include_wont_do: true, status: 'wont_do' },
  });
  return res.data;
}

// Comments
/**
 * Add a comment to a ticket.
 * @param ticketId - Ticket to comment on.
 * @param text - Comment body (Markdown).
 * @param author - Display name of the author.
 * @param aiIntent - `'work'` when the caller hands the text to a team itself, so the board does not pass it on too.
 */
export async function addComment(ticketId: string, text: string, author = 'user', aiIntent?: 'work'): Promise<Ticket> {
  const res = await client.post<Ticket>(`/tickets/${ticketId}/comments`, { text, author, aiIntent });
  return res.data;
}

/**
 * Edit a comment.
 * @param ticketId - Ticket owning the comment.
 * @param commentId - Comment to edit.
 * @param text - New comment body.
 */
export async function updateComment(ticketId: string, commentId: string, text: string): Promise<Ticket> {
  const res = await client.patch<Ticket>(`/tickets/${ticketId}/comments/${commentId}`, { text });
  return res.data;
}

/**
 * Delete a comment (restorable).
 * @param ticketId - Ticket owning the comment.
 * @param commentId - Comment to delete.
 */
export async function deleteComment(ticketId: string, commentId: string): Promise<Ticket> {
  const res = await client.delete<Ticket>(`/tickets/${ticketId}/comments/${commentId}`);
  return res.data;
}

/**
 * Restore a deleted comment.
 * @param ticketId - Ticket owning the comment.
 * @param commentId - Previously deleted comment to restore.
 */
export async function restoreComment(ticketId: string, commentId: string): Promise<Ticket> {
  const res = await client.post<Ticket>(`/tickets/${ticketId}/comments/${commentId}/restore`);
  return res.data;
}

// Acceptance criteria
/**
 * Add an acceptance criterion.
 * @param ticketId - Ticket to add the criterion to.
 * @param text - Criterion text.
 */
export async function addAcceptanceCriterion(ticketId: string, text: string, check?: string): Promise<Ticket> {
  const res = await client.post<Ticket>(`/tickets/${ticketId}/acceptance-criteria`, { text, check });
  return res.data;
}

/**
 * Change the words or the check of a criterion. A change takes its result and tick away.
 * @param ticketId - Ticket owning the criterion.
 * @param criterionId - Criterion to change.
 * @param change - Only what changes: text, check (empty removes it) or the tick.
 */
export async function updateAcceptanceCriterion(
  ticketId: string,
  criterionId: string,
  change: { text?: string; check?: string; done?: boolean },
): Promise<Ticket> {
  const res = await client.patch<Ticket>(`/tickets/${ticketId}/acceptance-criteria/${criterionId}`, change);
  return res.data;
}

/** Whether a criterion's result is still about the newest commit of the ticket's branch. */
export type Freshness = 'fresh' | 'older' | 'none';

/**
 * How old each criterion's result is, by criterion id. Fails when git cannot say.
 * @param ticketId - Ticket whose branch is asked.
 */
export async function getCriteriaState(ticketId: string): Promise<Record<string, Freshness>> {
  // the keys are criterion ids: they stay as sent
  const res = await client.get<Record<string, Freshness>>(`/tickets/${ticketId}/criteria-state`, { keepKeys: true });
  return res.data;
}

/**
 * The review findings of a ticket, open ones first.
 * @param ticketId - Ticket to list the findings of.
 */
export async function getFindings(ticketId: string): Promise<ReviewFinding[]> {
  const res = await client.get<ReviewFinding[]>(`/tickets/${ticketId}/findings`);
  return res.data;
}

/**
 * Mark a finding as fixed, declined or open again.
 * @param ticketId - Ticket owning the finding.
 * @param findingId - Finding to change.
 * @param state - Where it stands now.
 */
export async function setFindingState(
  ticketId: string,
  findingId: string,
  state: FindingState,
): Promise<ReviewFinding> {
  const res = await client.patch<ReviewFinding>(`/tickets/${ticketId}/findings/${findingId}`, { state });
  return res.data;
}

/**
 * Toggle an acceptance criterion.
 * @param ticketId - Ticket owning the criterion.
 * @param criterionId - Criterion whose done state is flipped.
 */
export async function toggleAcceptanceCriterion(ticketId: string, criterionId: string): Promise<Ticket> {
  const res = await client.patch<Ticket>(`/tickets/${ticketId}/acceptance-criteria/${criterionId}/toggle`);
  return res.data;
}

/**
 * Delete an acceptance criterion.
 * @param ticketId - Ticket owning the criterion.
 * @param criterionId - Criterion to delete.
 */
export async function deleteAcceptanceCriterion(ticketId: string, criterionId: string): Promise<Ticket> {
  const res = await client.delete<Ticket>(`/tickets/${ticketId}/acceptance-criteria/${criterionId}`);
  return res.data;
}

// Sub-tasks (checklist items)
/**
 * Add a sub-task.
 * @param ticketId - Ticket to add the sub-task to.
 * @param text - Sub-task text.
 */
export async function addSubTask(ticketId: string, text: string): Promise<Ticket> {
  const res = await client.post<Ticket>(`/tickets/${ticketId}/sub-tasks`, { text });
  return res.data;
}

/**
 * Toggle a sub-task.
 * @param ticketId - Ticket owning the sub-task.
 * @param subTaskId - Sub-task whose done state is flipped.
 */
export async function toggleSubTask(ticketId: string, subTaskId: string): Promise<Ticket> {
  const res = await client.patch<Ticket>(`/tickets/${ticketId}/sub-tasks/${subTaskId}/toggle`);
  return res.data;
}

/**
 * Delete a sub-task.
 * @param ticketId - Ticket owning the sub-task.
 * @param subTaskId - Sub-task to delete.
 */
export async function deleteSubTask(ticketId: string, subTaskId: string): Promise<Ticket> {
  const res = await client.delete<Ticket>(`/tickets/${ticketId}/sub-tasks/${subTaskId}`);
  return res.data;
}

// Work log
/**
 * Add a work-log entry.
 * @param ticketId - Ticket to log work on.
 * @param data - Entry fields; `author`, `role` and `note` are required.
 */
export async function addWorkLog(
  ticketId: string,
  data: { author: string; role: WorkLogRole | string; note: string } & Partial<WorkLogEntry>,
): Promise<Ticket> {
  const res = await client.post<Ticket>(`/tickets/${ticketId}/work-log`, data);
  return res.data;
}

/**
 * Edit a work-log entry.
 * @param ticketId - Ticket owning the entry.
 * @param entryId - Work-log entry to edit.
 * @param data - Fields to change.
 */
export async function updateWorkLog(ticketId: string, entryId: string, data: Partial<WorkLogEntry>): Promise<Ticket> {
  const res = await client.patch<Ticket>(`/tickets/${ticketId}/work-log/${entryId}`, data);
  return res.data;
}

/**
 * Delete a work-log entry.
 * @param ticketId - Ticket owning the entry.
 * @param entryId - Work-log entry to delete.
 */
export async function deleteWorkLog(ticketId: string, entryId: string): Promise<Ticket> {
  const res = await client.delete<Ticket>(`/tickets/${ticketId}/work-log/${entryId}`);
  return res.data;
}

// Test cases
/**
 * Add a test case.
 * @param ticketId - Ticket to add the test case to.
 * @param title - Test case title.
 * @param extra - Additional test case fields merged into the request.
 */
export async function addTestCase(ticketId: string, title: string, extra?: Partial<TestCase>): Promise<Ticket> {
  const res = await client.post<Ticket>(`/tickets/${ticketId}/test-cases`, { title, ...extra });
  return res.data;
}

/**
 * Update a test case.
 * @param ticketId - Ticket owning the test case.
 * @param testCaseId - Test case to edit.
 * @param data - Fields to change.
 */
export async function updateTestCase(ticketId: string, testCaseId: string, data: Partial<TestCase>): Promise<Ticket> {
  const res = await client.patch<Ticket>(`/tickets/${ticketId}/test-cases/${testCaseId}`, data);
  return res.data;
}

/**
 * Record an independent executor or tester run result on a test case.
 * @param ticketId - Ticket owning the test case.
 * @param testCaseId - Test case id or code.
 * @param data - Run role, pass/fail status, optional Markdown proof and runner name.
 */
export async function recordTestCaseRun(
  ticketId: string,
  testCaseId: string,
  data: { role: TestCaseRunRole; status: TestCaseRunStatus; proof?: string | null; by?: string | null },
): Promise<Ticket> {
  const res = await client.post<Ticket>(`/tickets/${ticketId}/test-cases/${testCaseId}/runs`, data);
  return res.data;
}

/**
 * Delete a test case.
 * @param ticketId - Ticket owning the test case.
 * @param testCaseId - Test case to delete.
 */
export async function deleteTestCase(ticketId: string, testCaseId: string): Promise<Ticket> {
  const res = await client.delete<Ticket>(`/tickets/${ticketId}/test-cases/${testCaseId}`);
  return res.data;
}

// Links
/**
 * Link two tickets with a relation type.
 * @param ticketId - Source ticket.
 * @param targetId - Ticket being linked to.
 * @param relationType - Kind of relation between the two tickets.
 */
export async function addTicketLink(
  ticketId: string,
  targetId: string,
  relationType: RelationType,
): Promise<TicketLink> {
  const res = await client.post<TicketLink>(`/tickets/${ticketId}/links`, {
    target_id: targetId,
    relation_type: relationType,
  });
  return res.data;
}

/**
 * Remove a ticket link.
 * @param ticketId - Ticket owning the link.
 * @param linkId - Link to remove.
 */
export async function removeTicketLink(ticketId: string, linkId: string): Promise<void> {
  await client.delete(`/tickets/${ticketId}/links/${linkId}`);
}

// Branches
/** Fetch a ticket's branches. */
export async function listBranches(ticketId: string): Promise<TicketBranch[]> {
  const res = await client.get<TicketBranch[]>(`/tickets/${ticketId}/branches`);
  return res.data;
}

/** The branch a new branch of this ticket starts from by default (main, else master, else the checked-out one). */
export async function getDefaultBase(ticketId: string): Promise<string | null> {
  const res = await client.get<{ base: string | null }>(`/tickets/${ticketId}/branches/base`);
  return res.data.base;
}

/**
 * Add a branch to a ticket.
 * @param ticketId - Ticket the branch is recorded on.
 * @param data - Branch fields; `name` is required, `create_worktree` also creates a git worktree.
 */
export async function createBranch(
  ticketId: string,
  data: {
    name: string;
    branch_from?: string;
    status?: string;
    pr_url?: string | null;
    commit_hash?: string | null;
    linked_ticket_id?: string | null;
    ahead_count?: number;
    behind_count?: number;
    create_worktree?: boolean;
    worktree_path?: string | null;
  },
): Promise<Ticket> {
  const res = await client.post<Ticket>(`/tickets/${ticketId}/branches`, data);
  return res.data;
}

/**
 * Update a branch.
 * @param ticketId - Ticket owning the branch.
 * @param branchId - Branch to update.
 * @param data - Fields to change; `remove_worktree` detaches the worktree.
 */
export async function updateBranch(
  ticketId: string,
  branchId: string,
  data: Partial<TicketBranch> & { remove_worktree?: boolean; worktree_path?: string | null },
): Promise<Ticket> {
  const res = await client.patch<Ticket>(`/tickets/${ticketId}/branches/${branchId}`, data);
  return res.data;
}

/**
 * Delete a branch record.
 * @param ticketId - Ticket owning the branch.
 * @param branchId - Branch to delete.
 * @param opts.removeWorktree - Also remove the branch's git worktree.
 * @param opts.deleteGitBranch - Also delete the git branch itself.
 * @param opts.force - Delete even if the branch has unmerged work.
 */
export async function deleteBranch(
  ticketId: string,
  branchId: string,
  opts: { removeWorktree?: boolean; deleteGitBranch?: boolean; force?: boolean } = {},
): Promise<Ticket> {
  const params: Record<string, boolean> = {};
  if (opts.removeWorktree) params.remove_worktree = true;
  if (opts.deleteGitBranch) params.delete_git_branch = true;
  if (opts.force) params.force = true;
  const res = await client.delete<Ticket>(`/tickets/${ticketId}/branches/${branchId}`, { params });
  return res.data;
}

/**
 * Fetch the commit graph of the ticket's repo.
 * @param ticketId - Ticket whose repository graph is fetched.
 * @param limit - Maximum number of commits returned.
 */
export async function getBranchGraph(ticketId: string, limit: number): Promise<BranchGraphData> {
  const res = await client.get<BranchGraphData>(`/tickets/${ticketId}/graph`, { params: { limit } });
  return res.data;
}

/**
 * Fetch details of one commit.
 * @param ticketId - Ticket whose repository is queried.
 * @param rev - Commit hash or revision to inspect.
 */
export async function getCommitDetail(ticketId: string, rev: string): Promise<CommitDetail> {
  const res = await client.get<CommitDetail>(`/tickets/${ticketId}/commits/${rev}`);
  return res.data;
}

/**
 * Check out a ticket's branch in the linked repo.
 * @param ticketId - Ticket owning the branch.
 * @param branchId - Branch to check out.
 */
export async function checkoutBranch(ticketId: string, branchId: string): Promise<Ticket> {
  const res = await client.post<Ticket>(`/tickets/${ticketId}/branches/${branchId}/checkout`);
  return res.data;
}

// Workspace
/** Fetch the workspace settings. */
export async function getWorkspaceSettings(): Promise<WorkspaceSettings> {
  const res = await client.get<WorkspaceSettings>('/workspace/settings');
  return res.data;
}

/** Update the workspace settings. */
export async function updateWorkspaceSettings(data: Partial<WorkspaceSettings>): Promise<WorkspaceSettings> {
  const res = await client.patch<WorkspaceSettings>('/workspace/settings', data);
  return res.data;
}

/** Fetch a ticket's workspace folder and entries. */
export async function getTicketWorkspace(ticketId: string): Promise<TicketWorkspaceInfo> {
  const res = await client.get<TicketWorkspaceInfo>(`/tickets/${ticketId}/workspace`);
  return res.data;
}

/**
 * Set a ticket's workspace retention override.
 * @param ticketId - Ticket whose workspace is configured.
 * @param retentionDays - Days to keep workspace files, or `null` for the default.
 */
export async function setTicketWorkspaceRetention(ticketId: string, retentionDays: number | null): Promise<Ticket> {
  const res = await client.patch<Ticket>(`/tickets/${ticketId}/workspace/retention`, { retention_days: retentionDays });
  return res.data;
}

/** Create a ticket's workspace folder. */
export async function initTicketWorkspace(ticketId: string): Promise<void> {
  await client.post(`/tickets/${ticketId}/workspace/init`);
}

/**
 * Move (or copy) a ticket's workspace folder to another ticket of the same project.
 * @param ticketId - Ticket whose workspace moves.
 * @param toTicketId - Ticket that receives it.
 * @param mode - `move` (the default) or `copy`.
 */
export async function moveTicketWorkspace(
  ticketId: string,
  toTicketId: string,
  mode: 'move' | 'copy' = 'move',
): Promise<{ result: string; path: string; to: string }> {
  const res = await client.post<{ result: string; path: string; to: string }>(`/tickets/${ticketId}/workspace/move`, {
    to_ticket_id: toTicketId,
    mode,
  });
  return res.data;
}

/** Open a ticket's workspace in the file manager. */
export async function openTicketWorkspace(ticketId: string): Promise<void> {
  await client.post(`/tickets/${ticketId}/workspace/open`);
}

/**
 * Create a folder in a ticket's workspace.
 * @param ticketId - Ticket owning the workspace.
 * @param path - Folder path relative to the workspace root.
 */
export async function createWorkspaceFolder(ticketId: string, path: string): Promise<void> {
  await client.post(`/tickets/${ticketId}/workspace/folders`, { path });
}

/**
 * Upload a file to a ticket's workspace.
 * @param ticketId - Ticket owning the workspace.
 * @param file - File to upload.
 * @param directory - Target folder relative to the workspace root (root by default).
 */
export async function uploadWorkspaceFile(ticketId: string, file: File, directory = ''): Promise<void> {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('directory', directory);
  await client.post(`/tickets/${ticketId}/workspace/files`, formData);
}

/**
 * Delete a file or folder from a ticket's workspace.
 * @param ticketId - Ticket owning the workspace.
 * @param path - File or folder path relative to the workspace root.
 */
export async function deleteWorkspaceEntry(ticketId: string, path: string): Promise<void> {
  await client.delete(`/tickets/${ticketId}/workspace/entry`, { params: { path } });
}

/**
 * Fetch a text preview of a workspace file.
 * @param ticketId - Ticket owning the workspace.
 * @param path - File path relative to the workspace root.
 */
export async function getWorkspacePreview(ticketId: string, path: string): Promise<WorkspaceFilePreview> {
  const res = await client.get<WorkspaceFilePreview>(`/tickets/${ticketId}/workspace/file`, {
    params: { path },
  });
  return res.data;
}

/**
 * URL of a workspace file, usable in <img src> or as a download link.
 * @param ticketId - Ticket owning the workspace.
 * @param path - File path relative to the workspace root.
 * @param download - Request the file as a download instead of inline.
 * @returns Absolute URL of the workspace file endpoint.
 */
export function workspaceFileUrl(ticketId: string, path: string, download = false): string {
  const qs = new URLSearchParams({ path });
  if (download) qs.set('download', 'true');
  return `${resolveOrigin()}/tickets/${encodeURIComponent(ticketId)}/workspace/file?${qs}`;
}

/** Delete (or with `dryRun`, list) expired workspaces. */
export async function sweepWorkspaces(dryRun: boolean): Promise<WorkspaceSweepResult> {
  const res = await client.post<WorkspaceSweepResult>('/workspace/sweep', { dry_run: dryRun });
  return res.data;
}

// ---------------------------------------------------------------------------
// Query key factory
// ---------------------------------------------------------------------------

export const ticketKeys = {
  all: (projectId: string) => ['tickets', projectId] as const,
  detail: (ticketId: string) => ['ticket', ticketId] as const,
};

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

/**
 * The lane counts (tickets by status, without pending and Won't do ones): one cheap grouped query, shown on the lane
 * headers while the tickets themselves load (AL-1).
 * @param projectId - Project to count.
 * @param enabled - Only while the tickets load.
 */
export function useLaneCounts(projectId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['ticket-lane-counts', projectId] as const,
    queryFn: async () => {
      const { lanes } = (
        await client.get<{ lanes: { status: string; count: number }[] }>(`/projects/${projectId}/tickets/counts`)
      ).data;
      return Object.fromEntries(lanes.map((l) => [l.status, l.count])) as Record<string, number>;
    },
    enabled: !!projectId && enabled,
    retry: false,
    staleTime: 0,
  });
}

/**
 * Query a project's tickets.
 * @param projectId - Project to load; the query is disabled while empty.
 * @param params - Optional filters; part of the query key, previous results stay while a new filter loads.
 */
export function useTickets(projectId: string, params?: { status?: string; priority?: string; q?: string }) {
  return useQuery({
    queryKey: [...ticketKeys.all(projectId), params],
    queryFn: () => listTickets(projectId, params),
    enabled: !!projectId,
    retry: false,
    // `q` changes on every search keystroke (debounced), which changes the
    // query key — keep showing the previous results while the new query
    // fetches instead of flashing a loading state / unmounting the board.
    // Only within the same project: another project's cards must never show under this one's name, and a project
    // not loaded yet shows its loading skeleton.
    placeholderData: (previous, previousQuery) =>
      previousQuery?.queryKey[0] === 'tickets' && previousQuery.queryKey[1] === projectId ? previous : undefined,
  });
}

/**
 * Puts a ticket the server just answered with into the board's cached lists, unless they hold a newer one: a ticket
 * opened from a list that has not loaded again yet would fill its editor with old text, and save over the newer one.
 */
export function putTicketInLists(queryClient: QueryClient, ticket: Ticket) {
  queryClient.setQueriesData<Ticket[]>({ queryKey: ticketKeys.all(ticket.projectId) }, (list) =>
    list?.map((held) => (held.id === ticket.id && held.updatedAt < ticket.updatedAt ? ticket : held)),
  );
}

/** Query one ticket. */
export function useTicket(ticketId: string) {
  return useQuery({
    queryKey: ticketKeys.detail(ticketId),
    queryFn: () => getTicket(ticketId),
    enabled: !!ticketId,
    // a ticket that is gone, or not for this person, stays so: say it at once
    retry: (failures, error) =>
      failures < 3 && ![403, 404].includes((error as { response?: { status?: number } }).response?.status ?? 0),
  });
}

/** While a ticket is open: reads it from the server once more, so its list is not older than it. */
export function useFreshTicket(ticketId: string) {
  const queryClient = useQueryClient();
  const { data } = useTicket(ticketId);
  useEffect(() => {
    if (data) putTicketInLists(queryClient, data);
  }, [data, queryClient]);
}

// ---------------------------------------------------------------------------
// Mutations
// ---------------------------------------------------------------------------

/** Mutation: create a ticket. */
export function useCreateTicket(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    ...SEND_NOW,
    mutationFn: (data: Parameters<typeof createTicket>[1]) => createTicket(projectId, data),
    // also after a failure: a create whose answer was lost, or one refused for its key, has a ticket to show
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ticketKeys.all(projectId) });
    },
  });
}

/** Mutation: update a ticket. */
export function useUpdateTicket(inTurn?: string) {
  const queryClient = useQueryClient();
  return useMutation({
    // mutations of one scope are sent one after the other
    scope: inTurn ? { id: inTurn } : undefined,
    mutationFn: ({
      ticketId,
      data,
      start,
    }: {
      ticketId: string;
      data: Parameters<typeof updateTicket>[1];
      start?: boolean;
    }) => updateTicket(ticketId, data, { start }),
    onSuccess: (ticket) => {
      putTicketInLists(queryClient, ticket);
      queryClient.invalidateQueries({ queryKey: ticketKeys.all(ticket.projectId) });
      queryClient.invalidateQueries({ queryKey: ['wont_do_tickets', ticket.projectId] });
      queryClient.setQueryData(ticketKeys.detail(ticket.id), ticket);
    },
  });
}

/** Mutation: change a ticket's status (optimistic). */
export function useUpdateTicketStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ ticketId, status }: { ticketId: string; status: Status }) => updateTicketStatus(ticketId, status),
    onSuccess: (ticket) => {
      queryClient.setQueryData(ticketKeys.detail(ticket.id), ticket);
      queryClient.invalidateQueries({ queryKey: ticketKeys.all(ticket.projectId) });
    },
  });
}

/** Mutation: delete a ticket. */
export function useDeleteTicket(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (ticketId: string) => deleteTicket(ticketId),
    onSuccess: (_, ticketId) => {
      queryClient.invalidateQueries({ queryKey: ticketKeys.all(projectId) });
      queryClient.removeQueries({ queryKey: ticketKeys.detail(ticketId) });
    },
  });
}

/** Mutation: reopen a ticket. */
export function useReopenTicket() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ ticketId, data }: { ticketId: string; data: Parameters<typeof reopenTicket>[1] }) =>
      reopenTicket(ticketId, data),
    onSuccess: (ticket) => {
      queryClient.setQueryData(ticketKeys.detail(ticket.id), ticket);
      queryClient.invalidateQueries({ queryKey: ticketKeys.all(ticket.projectId) });
      queryClient.invalidateQueries({ queryKey: ['wont_do_tickets', ticket.projectId] });
    },
  });
}

/** Mutation: undo the latest reopen. */
export function useUndoReopen() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (ticketId: string) => undoReopenTicket(ticketId),
    onSuccess: (ticket) => {
      queryClient.setQueryData(ticketKeys.detail(ticket.id), ticket);
      queryClient.invalidateQueries({ queryKey: ticketKeys.all(ticket.projectId) });
      queryClient.invalidateQueries({ queryKey: ['wont_do_tickets', ticket.projectId] });
    },
  });
}

/** Mutation: mark a ticket as pending. */
export function useSetPending() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ ticketId, data }: { ticketId: string; data: Parameters<typeof setTicketPending>[1] }) =>
      setTicketPending(ticketId, data),
    onSuccess: (ticket) => {
      queryClient.setQueryData(ticketKeys.detail(ticket.id), ticket);
      queryClient.invalidateQueries({ queryKey: ticketKeys.all(ticket.projectId) });
    },
  });
}

/** Mutation: resume a pending ticket. */
export function useResumeTicket() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ ticketId, data }: { ticketId: string; data?: Parameters<typeof resumeTicket>[1] }) =>
      resumeTicket(ticketId, data),
    onSuccess: (ticket) => {
      queryClient.setQueryData(ticketKeys.detail(ticket.id), ticket);
      queryClient.invalidateQueries({ queryKey: ticketKeys.all(ticket.projectId) });
    },
  });
}

// ---------------------------------------------------------------------------
// Sub-entity mutations (all return updated ticket, update cache)
// ---------------------------------------------------------------------------

function useTicketSubMutation<T>(mutationFn: (arg: T) => Promise<Ticket>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: (ticket) => {
      // The open ticket shows what the project's list holds: put the server's answer there at once, so a new comment
      // shows as soon as it is saved instead of after the whole list came back (a second on a slow machine)
      for (const key of [ticketKeys.all(ticket.projectId), ['wont_do_tickets', ticket.projectId]]) {
        queryClient.setQueriesData<Ticket[]>({ queryKey: key }, (old) =>
          Array.isArray(old) && old.some((t) => t.id === ticket.id)
            ? old.map((t) => (t.id === ticket.id ? ticket : t))
            : old,
        );
      }
      queryClient.invalidateQueries({ queryKey: ticketKeys.all(ticket.projectId) });
      queryClient.setQueryData(ticketKeys.detail(ticket.id), ticket);
    },
  });
}

/** Mutation: add a comment. */
export function useAddComment() {
  return useTicketSubMutation(
    ({ ticketId, text, author, aiIntent }: { ticketId: string; text: string; author?: string; aiIntent?: 'work' }) =>
      addComment(ticketId, text, author, aiIntent),
  );
}

/** Mutation: edit a comment. */
export function useUpdateComment() {
  return useTicketSubMutation(({ ticketId, commentId, text }: { ticketId: string; commentId: string; text: string }) =>
    updateComment(ticketId, commentId, text),
  );
}

/** Mutation: restore a deleted comment. */
export function useRestoreComment() {
  return useTicketSubMutation(({ ticketId, commentId }: { ticketId: string; commentId: string }) =>
    restoreComment(ticketId, commentId),
  );
}

/** Mutation: delete a comment. */
export function useDeleteComment() {
  return useTicketSubMutation(({ ticketId, commentId }: { ticketId: string; commentId: string }) =>
    deleteComment(ticketId, commentId),
  );
}

/** Mutation: add an acceptance criterion. */
export function useAddAcceptanceCriterion() {
  return useTicketSubMutation(({ ticketId, text, check }: { ticketId: string; text: string; check?: string }) =>
    addAcceptanceCriterion(ticketId, text, check),
  );
}

/** Mutation: change the words or the check of an acceptance criterion. */
export function useUpdateAcceptanceCriterion() {
  return useTicketSubMutation(
    ({
      ticketId,
      criterionId,
      ...change
    }: {
      ticketId: string;
      criterionId: string;
      text?: string;
      check?: string;
      done?: boolean;
    }) => updateAcceptanceCriterion(ticketId, criterionId, change),
  );
}

/** Mutation: toggle an acceptance criterion. */
export function useToggleAcceptanceCriterion() {
  return useTicketSubMutation(({ ticketId, criterionId }: { ticketId: string; criterionId: string }) =>
    toggleAcceptanceCriterion(ticketId, criterionId),
  );
}

/** Mutation: delete an acceptance criterion. */
export function useDeleteAcceptanceCriterion() {
  return useTicketSubMutation(({ ticketId, criterionId }: { ticketId: string; criterionId: string }) =>
    deleteAcceptanceCriterion(ticketId, criterionId),
  );
}

/** Mutation: add a sub-task. */
export function useAddSubTask() {
  return useTicketSubMutation(({ ticketId, text }: { ticketId: string; text: string }) => addSubTask(ticketId, text));
}

/** Mutation: toggle a sub-task. */
export function useToggleSubTask() {
  return useTicketSubMutation(({ ticketId, subTaskId }: { ticketId: string; subTaskId: string }) =>
    toggleSubTask(ticketId, subTaskId),
  );
}

/** Mutation: delete a sub-task. */
export function useDeleteSubTask() {
  return useTicketSubMutation(({ ticketId, subTaskId }: { ticketId: string; subTaskId: string }) =>
    deleteSubTask(ticketId, subTaskId),
  );
}

/** Mutation: add a work-log entry. */
export function useAddWorkLog() {
  return useTicketSubMutation(({ ticketId, data }: { ticketId: string; data: Parameters<typeof addWorkLog>[1] }) =>
    addWorkLog(ticketId, data),
  );
}

/** Mutation: edit a work-log entry. */
export function useUpdateWorkLog() {
  return useTicketSubMutation(
    ({ ticketId, entryId, data }: { ticketId: string; entryId: string; data: Parameters<typeof updateWorkLog>[2] }) =>
      updateWorkLog(ticketId, entryId, data),
  );
}

/** Mutation: delete a work-log entry. */
export function useDeleteWorkLog() {
  return useTicketSubMutation(({ ticketId, entryId }: { ticketId: string; entryId: string }) =>
    deleteWorkLog(ticketId, entryId),
  );
}

/** Mutation: add a test case. */
export function useAddTestCase() {
  return useTicketSubMutation(
    ({ ticketId, title, ...extra }: { ticketId: string; title: string } & Partial<TestCase>) =>
      addTestCase(ticketId, title, extra),
  );
}

/** Mutation: update a test case. */
export function useUpdateTestCase() {
  return useTicketSubMutation(
    ({
      ticketId,
      testCaseId,
      data,
    }: {
      ticketId: string;
      testCaseId: string;
      data: Parameters<typeof updateTestCase>[2];
    }) => updateTestCase(ticketId, testCaseId, data),
  );
}

/** Mutation: record an executor or tester run on a test case. */
export function useRecordTestCaseRun() {
  return useTicketSubMutation(
    ({
      ticketId,
      testCaseId,
      data,
    }: {
      ticketId: string;
      testCaseId: string;
      data: Parameters<typeof recordTestCaseRun>[2];
    }) => recordTestCaseRun(ticketId, testCaseId, data),
  );
}

/** Mutation: delete a test case. */
export function useDeleteTestCase() {
  return useTicketSubMutation(({ ticketId, testCaseId }: { ticketId: string; testCaseId: string }) =>
    deleteTestCase(ticketId, testCaseId),
  );
}

/** Query a project's "Won't do" tickets. */
export function useWontDoTickets(projectId: string) {
  return useQuery({
    queryKey: ['wont_do_tickets', projectId],
    queryFn: () => listWontDoTickets(projectId),
    enabled: !!projectId,
  });
}

/** Mutation: restore a "Won't do" ticket. */
export function useRestoreTicket(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (ticketId: string) => updateTicket(ticketId, { status: 'backlog', wontDoReason: null }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ticketKeys.all(projectId) });
      queryClient.invalidateQueries({ queryKey: ['wont_do_tickets', projectId] });
    },
  });
}

// Block / Blocked-by relationships

/**
 * Mark a ticket as blocking another.
 * @param ticketId - Ticket that blocks.
 * @param targetId - Ticket that becomes blocked.
 * @returns Both updated tickets.
 */
export async function linkBlock(ticketId: string, targetId: string): Promise<{ blocker: Ticket; blocked: Ticket }> {
  const res = await client.post<{ blocker: Ticket; blocked: Ticket }>(`/tickets/${ticketId}/blocks/${targetId}`);
  return res.data;
}

/**
 * Remove a blocks relation.
 * @param ticketId - Ticket that blocks.
 * @param targetId - Ticket to unblock.
 * @returns Both updated tickets.
 */
export async function unlinkBlock(ticketId: string, targetId: string): Promise<{ blocker: Ticket; blocked: Ticket }> {
  const res = await client.delete<{ blocker: Ticket; blocked: Ticket }>(`/tickets/${ticketId}/blocks/${targetId}`);
  return res.data;
}

/** Mutation: mark a ticket as blocking another. */
export function useLinkBlock() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ blockerId, blockedId }: { blockerId: string; blockedId: string }) => linkBlock(blockerId, blockedId),
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ticketKeys.all(data.blocker.projectId) });
      if (data.blocked.projectId !== data.blocker.projectId) {
        queryClient.invalidateQueries({ queryKey: ticketKeys.all(data.blocked.projectId) });
      }
      queryClient.setQueryData(ticketKeys.detail(data.blocker.id), data.blocker);
      queryClient.setQueryData(ticketKeys.detail(data.blocked.id), data.blocked);
    },
  });
}

/** Mutation: remove a blocks relation. */
export function useUnlinkBlock() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ blockerId, blockedId }: { blockerId: string; blockedId: string }) =>
      unlinkBlock(blockerId, blockedId),
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ticketKeys.all(data.blocker.projectId) });
      if (data.blocked.projectId !== data.blocker.projectId) {
        queryClient.invalidateQueries({ queryKey: ticketKeys.all(data.blocked.projectId) });
      }
      queryClient.setQueryData(ticketKeys.detail(data.blocker.id), data.blocker);
      queryClient.setQueryData(ticketKeys.detail(data.blocked.id), data.blocked);
    },
  });
}

// ---------------------------------------------------------------------------
// Project activities (for event timeline)
// ---------------------------------------------------------------------------

export interface ActivityEvent {
  ticketId: string;
  ticketTitle: string;
  eventType: string;
  at: string;
  detail: string | null;
}

/** Fetch a project's recent activity. */
export async function listProjectActivities(projectId: string): Promise<ActivityEvent[]> {
  const res = await client.get<ActivityEvent[]>(`/projects/${projectId}/activities`);
  return res.data;
}

/** Query a project's recent activity. */
export function useProjectActivities(projectId: string) {
  return useQuery({
    queryKey: ['project_activities', projectId],
    queryFn: () => listProjectActivities(projectId),
    enabled: !!projectId,
  });
}

/** Mutation: link two tickets. */
export function useAddTicketLink(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      ticketId,
      targetId,
      relationType,
    }: {
      ticketId: string;
      targetId: string;
      relationType: RelationType;
    }) => addTicketLink(ticketId, targetId, relationType),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ticketKeys.all(projectId) });
    },
  });
}

/** Mutation: remove a ticket link. */
export function useRemoveTicketLink(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ ticketId, linkId }: { ticketId: string; linkId: string }) => removeTicketLink(ticketId, linkId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ticketKeys.all(projectId) });
    },
  });
}

/** Query a ticket's workspace. */
export function useTicketWorkspace(ticketId: string, enabled = true) {
  return useQuery({
    queryKey: ['ticket_workspace', ticketId],
    queryFn: () => getTicketWorkspace(ticketId),
    enabled: enabled && !!ticketId,
  });
}

/**
 * Query a text preview of a workspace file.
 * @param ticketId - Ticket owning the workspace.
 * @param path - File path relative to the workspace root.
 * @param enabled - Set false to skip fetching.
 */
export function useWorkspacePreview(ticketId: string, path: string, enabled = true) {
  return useQuery({
    queryKey: ['ticket_workspace', ticketId, 'preview', path],
    queryFn: () => getWorkspacePreview(ticketId, path),
    enabled,
  });
}

/** Query the workspace settings. */
export function useWorkspaceSettings() {
  return useQuery({ queryKey: ['workspace_settings'], queryFn: getWorkspaceSettings });
}

/** Mutation: update the workspace settings. */
export function useUpdateWorkspaceSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<WorkspaceSettings>) => updateWorkspaceSettings(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['workspace_settings'] });
      queryClient.invalidateQueries({ queryKey: ['ticket_workspace'] });
    },
  });
}

/**
 * Run a workspace mutation and refresh that ticket's file listing afterwards.
 * @param ticketId - Ticket whose workspace queries are invalidated after the action settles.
 * @param fn - Workspace operation to run as the mutation.
 */
export function useWorkspaceAction<TVars>(ticketId: string, fn: (vars: TVars) => Promise<void>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['ticket_workspace', ticketId] });
    },
  });
}

/** Mutation: set a ticket's workspace retention. */
export function useSetTicketWorkspaceRetention() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ ticketId, retentionDays }: { ticketId: string; retentionDays: number | null }) =>
      setTicketWorkspaceRetention(ticketId, retentionDays),
    onSuccess: (_, { ticketId }) => {
      queryClient.invalidateQueries({ queryKey: ['ticket_workspace', ticketId] });
      queryClient.invalidateQueries({ queryKey: ticketKeys.detail(ticketId) });
    },
  });
}

/** Query a ticket's branches. */
export function useTicketBranches(ticketId: string) {
  return useQuery({
    queryKey: ['ticket_branches', ticketId],
    queryFn: () => listBranches(ticketId),
    enabled: !!ticketId,
  });
}

/** Query the repository's default base branch for a ticket (null with no linked repository). */
export function useDefaultBase(ticketId: string, enabled = true) {
  return useQuery({
    queryKey: ['ticket_branch_base', ticketId],
    queryFn: () => getDefaultBase(ticketId),
    enabled: !!ticketId && enabled,
    staleTime: 60_000,
  });
}

/**
 * Query the commit graph of the ticket's repo.
 * @param ticketId - Ticket whose graph is loaded; disabled while empty.
 * @param limit - Maximum number of commits.
 */
export function useBranchGraph(ticketId: string, limit: number) {
  return useQuery({
    // shares the ['ticket_branches', ticketId] prefix so branch mutations refresh it too
    queryKey: ['ticket_branches', ticketId, 'graph', limit],
    queryFn: () => getBranchGraph(ticketId, limit),
    enabled: !!ticketId,
    // the previous graph while "Show more" loads, never another ticket's graph
    placeholderData: (previous, previousQuery) => (previousQuery?.queryKey[1] === ticketId ? previous : undefined),
  });
}

/**
 * Query details of one commit (disabled while `rev` is null).
 * @param ticketId - Ticket whose repository is queried.
 * @param rev - Commit to load; the query is disabled while `null`.
 */
export function useCommitDetail(ticketId: string, rev: string | null) {
  return useQuery({
    queryKey: ['ticket_branches', ticketId, 'commit', rev],
    queryFn: () => getCommitDetail(ticketId, rev as string),
    enabled: !!ticketId && !!rev,
    staleTime: Infinity, // a commit never changes
  });
}

/** Mutation: add a branch. */
export function useCreateBranch() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ ticketId, data }: { ticketId: string; data: Parameters<typeof createBranch>[1] }) =>
      createBranch(ticketId, data),
    onSuccess: (_, { ticketId }) => {
      queryClient.invalidateQueries({ queryKey: ['ticket_branches', ticketId] });
      queryClient.invalidateQueries({ queryKey: ticketKeys.detail(ticketId) });
    },
  });
}

/** Mutation: update a branch. */
export function useUpdateBranch() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      ticketId,
      branchId,
      data,
    }: {
      ticketId: string;
      branchId: string;
      data: Parameters<typeof updateBranch>[2];
    }) => updateBranch(ticketId, branchId, data),
    onSuccess: (_, { ticketId }) => {
      queryClient.invalidateQueries({ queryKey: ['ticket_branches', ticketId] });
      queryClient.invalidateQueries({ queryKey: ticketKeys.detail(ticketId) });
    },
  });
}

/** Mutation: check out a branch. */
export function useCheckoutBranch() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ ticketId, branchId }: { ticketId: string; branchId: string }) => checkoutBranch(ticketId, branchId),
    onSuccess: (_, { ticketId }) => {
      queryClient.invalidateQueries({ queryKey: ['ticket_branches', ticketId] });
      queryClient.invalidateQueries({ queryKey: ticketKeys.detail(ticketId) });
    },
  });
}

/** Mutation: delete a branch record. */
export function useDeleteBranch() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      ticketId,
      branchId,
      ...opts
    }: {
      ticketId: string;
      branchId: string;
      removeWorktree?: boolean;
      deleteGitBranch?: boolean;
      force?: boolean;
    }) => deleteBranch(ticketId, branchId, opts),
    onSuccess: (_, { ticketId }) => {
      queryClient.invalidateQueries({ queryKey: ['ticket_branches', ticketId] });
      queryClient.invalidateQueries({ queryKey: ticketKeys.detail(ticketId) });
    },
  });
}
