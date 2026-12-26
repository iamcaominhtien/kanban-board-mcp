// ─── Idea Space ───────────────────────────────────────────────────────────────

export type IdeaStage = 'inbox' | 'exploring' | 'ready' | 'building' | 'parked' | 'shipped' | 'archived';
export type IdeaScope = 'project' | 'all' | 'none';
export type AssumptionImpact = 'low' | 'medium' | 'high';
export type AssumptionState = 'untested' | 'testing' | 'validated' | 'disproved';
export type EvidenceKind = 'comment' | 'file' | 'link' | 'ticket' | 'sketch' | 'diagram' | 'note';
export type ArchiveReason = 'already_exists' | 'too_big' | 'not_now' | 'wrong_direction' | 'other';
export type LogKind = 'note' | 'research' | 'interview' | 'experiment' | 'finding' | 'decision';
export type ReadinessState = 'not_started' | 'growing' | 'ready' | 'at_risk';
export type IdeaSource = 'manual' | 'selection' | 'doc' | 'comment' | 'ticket' | 'picture' | 'ai' | 'import';

export const IDEA_STAGES: IdeaStage[] = ['inbox', 'exploring', 'ready', 'building', 'parked', 'shipped', 'archived'];

export interface IdeaEvidence {
  id: string;
  kind: EvidenceKind;
  title: string;
  ref: string;
  createdBy?: string | null;
  createdAt: string;
}

export interface IdeaAssumption {
  id: string;
  text: string;
  /** What the old board understood: untested | validated | invalidated. */
  status: string;
  state: AssumptionState;
  impact: AssumptionImpact;
  testTicketId?: string | null;
  /** Added from the AI chat: keeps the purple chip until a person edits it. */
  ai: boolean;
  evidence: IdeaEvidence[];
  at: string;
}

export interface IdeaReadiness {
  state: ReadinessState;
  total: number;
  validated: number;
  testing: number;
  untested: number;
  disproved: number;
  highOpen: number;
  highDisproved: number;
  nextId: string | null;
}

export interface IdeaSourceRef {
  kind?: string;
  id?: string;
  label?: string;
  quote?: string;
  url?: string;
  /** "doc" for a comment on a Docs page; absent for one on a ticket. */
  place?: 'doc';
  /** `comment-<id>`: the comment or thread the text is in. */
  anchor?: string;
  /** The comment is in the side panel of its Doc. */
  panel?: boolean;
  by?: string;
  why?: string;
}

export interface IdeaActivityEntry {
  id: string;
  label: string;
  at: string;
  author?: string | null;
  kind?: string;
  ai?: boolean;
  meta?: Record<string, unknown>;
}

export interface IdeaTicketLink {
  id: string;
  /** Absent for someone outside the ticket's project, like the status and the assignee. */
  title?: string;
  status?: string;
  projectId: string;
  assignee?: string | null;
  /** The assignee's name; null when nobody is assigned or the member is gone. */
  assigneeName?: string | null;
}

export interface Idea {
  id: string;
  projectId: string | null;
  title: string;
  description: string;
  stage: IdeaStage;
  parkUntil: string | null;
  archiveReason: ArchiveReason | null;
  parkNote: string | null;
  archiveNote: string | null;
  source: IdeaSource;
  sourceRef: IdeaSourceRef;
  body: string;
  details: string;
  tags: string[];
  votes: number;
  voters: string[];
  createdBy: string | null;
  owner: string | null;
  stageChangedAt: string | null;
  mergedIntoId: string | null;
  mergedAt: string | null;
  shippedAt: string | null;
  outcome: 'worked' | 'partly' | 'no' | null;
  outcomeNote: string | null;
  effortGuess: string | null;
  workspaceRetention: 'open_then_30' | '30_days' | 'forever';
  /** The version of `body`, raised by every write of it. */
  bodyRev: number;
  formerTicketId: string | null;
  /** What became of `formerTicketId` (Won't do, or gone); absent while the idea has a ticket or never lost one. */
  formerTicket?: 'dropped' | 'deleted';
  /** Assumptions whose test ticket was closed and that still wait for what it showed; absent when there are none. */
  closedTests?: { assumptionId: string; ticketId: string }[];
  commentCount: number;
  logCount: number;
  evidenceCount: number;
  readiness: IdeaReadiness;
  assumptions: IdeaAssumption[];
  problemStatement: string | null;
  activityTrail: IdeaActivityEntry[];
  promotedToTicketId: string | null;
  promotedAt: string | null;
  ticket: IdeaTicketLink | null;
  /** False for viewers: they can add ideas, vote and comment, not move or edit. */
  canEdit: boolean;
  /** True for someone who may edit the idea but not change its Owner: only a project admin or the Owner may. */
  ownerLocked?: boolean;
  createdAt: string;
  updatedAt: string;
}

/** A row of the Idea Space list: the idea with what the row warns about. */
export interface IdeaRow extends Idea {
  /** stale:<days>, waiting:<days> or at_risk */
  warnings: string[];
  /** Another idea looks the same; only when the list was asked for it. */
  similar?: boolean;
}

export interface IdeaBucketCounts {
  stages: Record<IdeaStage, number>;
  active: number;
  total: number;
}

export interface IdeaCounts {
  all: IdeaBucketCounts;
  none: IdeaBucketCounts;
  projects: (IdeaBucketCounts & { projectId: string })[];
  totalInbox: number;
}

export interface IdeaComment {
  id: string;
  ideaId: string;
  author: string | null;
  body: string;
  ai: boolean;
  runId: string | null;
  createdAt: string;
  editedAt: string | null;
}

export interface IdeaLogEntry {
  id: string;
  ideaId: string;
  kind: LogKind;
  body: string;
  author: string | null;
  ai: boolean;
  pinned: boolean;
  assumptionId: string | null;
  attachments: { name: string; url: string }[];
  ticketId: string | null;
  createdAt: string;
}

export interface IdeaEvidenceItem {
  kind: EvidenceKind;
  ref: string;
  title: string;
  createdBy?: string | null;
  createdAt: string;
  ids: string[];
  assumptions: { id: string; text: string }[];
}

export interface IdeaActivity {
  items: IdeaActivityEntry[];
  counts: Record<string, number>;
}

export interface SimilarItem {
  kind: 'idea' | 'ticket' | 'doc';
  id: string;
  title: string;
  score: number;
  stage?: IdeaStage;
  status?: string;
  projectId?: string | null;
  votes?: number;
  /** Ideas only: how many assumptions it has, and how many were validated or disproved. */
  assumptionsTotal?: number;
  assumptionsTested?: number;
  /** Archived ideas only. */
  archiveReason?: ArchiveReason | null;
  archiveNote?: string | null;
}

export interface PromotePreview {
  canPromote: boolean;
  blockers: string[];
  alreadyPromotedTicket: { id: string; status: string } | null;
  notReady: IdeaReadiness | null;
  readiness: IdeaReadiness;
  projectId: string | null;
  draft: {
    title: string;
    type: string;
    priority: string;
    status: string;
    description: string;
    checklist: { assumptionId: string; text: string; testTicketId: string | null; status: string }[];
    confirmed: string[];
    attachments: IdeaEvidenceItem[];
    demand: string | null;
    splitSuggestion: string[];
  };
  carried: {
    openAssumptions: number;
    validatedAssumptions: number;
    disprovedAssumptions: number;
    evidence: number;
    votes: number;
    logEntries: number;
  };
}

/** What a ticket page shows about the idea it started as, and the assumption it tests. */
/** One assumption to check before a promoted ticket is closed. */
export interface IdeaToCheck {
  assumptionId: string;
  text: string;
  status: AssumptionState;
  /** The item of the ticket's checklist that stands for it; null when it has none. */
  checklistItemId: string | null;
  /** The ticket that tests it; null when there is none, or it was deleted. */
  test: { id: string; status: string; projectId: string } | null;
}

/** A drawing or picture of the idea a ticket was made from. */
export interface IdeaAttachment {
  kind: 'sketch' | 'diagram' | 'canvas' | 'picture';
  title: string;
  /** `sketch:sk_…`, `diagram:dg_…`, `canvas:cv_…[#b_…]`, or the address of the picture. */
  ref: string;
}

export interface IdeaForTicket {
  fromIdea: {
    id: string;
    title: string;
    stage: IdeaStage;
    demand: string | null;
    assumptionsTotal: number;
    assumptionsChecked: number;
    confirmed: string[];
    logCount: number;
    outcome: string | null;
    open: { id: string; text: string; testTicketId: string | null }[];
    /** How many people voted for the idea. */
    votes: number;
    /** Whether the person looking may change the idea (create a test ticket for it). */
    canEdit: boolean;
    /** Assumptions validated before the ticket was made. */
    checkedFirst: number;
    /** What to check before closing: the items Promote wrote and what the idea opened since. */
    toCheck: IdeaToCheck[];
    /** The drawings and pictures the idea holds. */
    attachments: IdeaAttachment[];
  } | null;
  tests: {
    ideaId: string;
    assumptionId: string;
    text: string;
    status: AssumptionState;
    impact: AssumptionImpact;
  } | null;
}

export const STAGE_LABELS: Record<IdeaStage, string> = {
  inbox: 'Inbox',
  exploring: 'Exploring',
  ready: 'Ready',
  building: 'Building',
  parked: 'Parked',
  shipped: 'Shipped',
  archived: 'Archived',
};

export const READINESS_LABELS: Record<ReadinessState, string> = {
  not_started: 'Not started',
  growing: 'Growing',
  ready: 'Ready',
  at_risk: 'At risk',
};

export const ARCHIVE_REASON_LABELS: Record<ArchiveReason, string> = {
  already_exists: 'Already exists',
  too_big: 'Too big',
  not_now: 'Not now',
  wrong_direction: 'Wrong direction',
  other: 'Other',
};

export const LOG_KIND_LABELS: Record<LogKind, string> = {
  note: 'Note',
  research: 'Research',
  interview: 'Interview',
  experiment: 'Experiment',
  finding: 'Finding',
  decision: 'Decision',
};
