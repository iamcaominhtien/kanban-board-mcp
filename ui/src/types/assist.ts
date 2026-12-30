import type { AiProvider, AiStatus } from './ai';
import type { AnswerOffer, AnswerSource, ChatBlocked } from './boardAnswer';

export type AssistScope = 'ticket' | 'project' | 'all' | 'doc' | 'idea';
export type FeatureKey = 'chat' | 'drafting' | 'health' | 'docs' | 'sketch';

export interface AssistFeature {
  key: FeatureKey;
  label: string;
  description: string;
  on: boolean;
}

export interface HealthConfig {
  /** False after "Not here". */
  on?: boolean;
  /** Whether Board AI asks a team that is quiet. */
  askTeams: boolean;
  time: string;
  days: number[];
  stuckDays: number;
  wipLimit: number;
  maxInsights: number;
  returnIfWorse: boolean;
  weekend: boolean;
  badgeToast: boolean;
  /** Minutes between two looks at the board; 0 turns the looks off. */
  everyMinutes: number;
  /** Whether AI helps with the full round. */
  ai: boolean;
  model: 'haiku' | 'sonnet' | 'opus';
  effort: 'low' | 'medium' | 'high';
  /** What Board AI may do with each kind of change. */
  may: Record<MayKey, MayChoice>;
  /** The kind that went back to "Asks me" because it was undone often, and when; null while none did. */
  learned: { kind: BoardActionKind; at: string } | null;
}

export type BoardActionKind =
  | 'tag'
  | 'link'
  | 'comment'
  | 'priority'
  | 'due_date'
  | 'assign'
  | 'status'
  | 'criteria'
  | 'duplicate'
  | 'start'
  // what a check-in of a team asks of the owner
  | 'answer'
  | 'restart';

export type MayChoice = 'does' | 'asks' | 'leaves';

/** A kind as `may` is keyed: the client writes every key of an answer in camel case. */
export type MayKey = Exclude<BoardActionKind, 'due_date'> | 'dueDate';

/** The change of one row; which fields are set hangs on the kind. */
export interface BoardChange {
  field?: string;
  old?: string | null;
  new?: string;
  tag?: string;
  link?: { ticketId: string; type: string };
  comment?: string;
  criteria?: string[];
  duplicateOf?: string;
  oldStatus?: string;
  runId?: string;
  undoneBy?: string;
  /** The team a check-in asked, and what it said or how far it was. */
  team?: string;
  answer?: string;
  askedAt?: string;
  answeredAt?: string;
  lastStepAt?: string | null;
  done?: number | null;
  total?: number | null;
  of?: string | null;
}

/** One thing Board AI changed, or suggests to change. */
export interface BoardAction {
  id: string;
  projectId: string;
  kind: BoardActionKind;
  ticketId: string;
  ticketTitle: string | null;
  change: BoardChange;
  reason: string;
  by: 'rule' | 'ai';
  /** The tickets the reason counts, with one line each. */
  evidence: { ticketId: string; title: string; line: string }[];
  state: 'suggested' | 'done' | 'undone' | 'refused' | 'gone';
  /** Who said yes or no; null for what Board AI did by itself. */
  decidedBy: string | null;
  createdAt: string;
  decidedAt: string | null;
  undoneAt: string | null;
  /** The last full round made it, or somebody answered or undid it since then. */
  recent: boolean;
  toMember: { id: string; name: string; kind: string } | null;
  fromMember: { id: string; name: string; kind: string } | null;
  runActive: boolean;
  runSince: string | null;
  /** The tags, or the linked tickets, the ticket has now; only for those two kinds. */
  had: string[];
  /** The ticket's status now; null once it is deleted. */
  ticketStatus?: string | null;
  /** The value the ticket has now in the field the kind changes: a priority, a date or a status. */
  now?: string | null;
  /** Who has the ticket now. */
  holder?: string | null;
}

export interface BoardActions {
  total: number;
  items: BoardAction[];
  /** Whether the person may answer, undo and say what Board AI may do. */
  canChange: boolean;
}

/** One look or full round of Board AI, newest first in the panel. */
export interface BoardRound {
  id: string;
  kind: 'look' | 'full';
  startedAt: string;
  endedAt: string | null;
  found: number;
  new: number;
  resolved: number;
  /** What became of the AI part. */
  ai: 'used' | 'off' | 'nothing_new' | 'not_ready' | 'limit';
  runId: string | null;
  error: string | null;
}

export interface AssistState {
  boardAi: {
    state: 'ready' | 'not_configured' | 'unavailable';
    id: string | null;
    name: string | null;
    provider: AiProvider | null;
    providerLabel: string | null;
    connection: 'local' | 'api_key' | 'inbox' | null;
    metered: boolean;
    status: AiStatus | null;
    /** Why the chat cannot be asked at all; absent while it can. */
    blocked?: ChatBlocked;
  };
  features: AssistFeature[];
  language: string;
  tone: 'neutral' | 'friendly' | 'concise';
  styleGuide: string;
  styleGuideMax: number;
  health: HealthConfig;
  sent: Record<string, boolean>;
  unseenInsights: number;
  lastCheck: string | null;
  ticketCount: number;
}

export interface AssistErrorBody {
  detail: string;
  code: string;
  [key: string]: unknown;
}

/** One change the Board AI made, as its receipt lists it. */
export interface ReceiptChange {
  op: string;
  ticket: string;
  before?: unknown;
  after?: unknown;
  /** The comment's id, for a comment. */
  ref?: string;
  /** The new ticket's id and its type, for a created ticket. */
  created?: string;
  type?: string;
  title?: string;
  /** Whether the board can put this change back. */
  undo: boolean;
  /** A sub-task, criterion, branch or link, in words (the server says what happened to it). */
  words?: string;
}

export interface Receipt {
  applied: ReceiptChange[];
  count: number;
  status: 'done' | 'undone';
  /** After "Undo all": how many were put back and what was left as someone else set it. */
  undo?: { undone: number; putBack: number[]; skipped: string[]; kept: string[] };
}

export interface ContextSummary {
  label: string;
  tickets: number;
  docs: number;
  comments: number;
  items: { kind: 'ticket' | 'doc'; id: string; title: string }[];
  truncated: { sent: number; total: number; dropped: string[]; note: string } | null;
  injections: { source: string; ticketId?: string; docId?: string; author?: string; quote: string }[];
  privateSkipped: { id: string; title: string }[];
  tokens: number;
  scope?: AssistScope;
  /** What the answer changed on tickets, and what "Undo all" did (design/screens/ai-board-wave3.md, B and G). */
  receipt?: Receipt;
  /** The answer hit its length limit; Continue goes on from where it stopped. */
  cutShort?: boolean;
  /** Claude Code only: tokens the chat's CLI session holds after this answer, and the model's context window. */
  contextWindow?: { used: number; size: number };
  /** The name of the AI team a message went to: its lead answers in the chat (a ticket with a team). */
  team?: string;
  /** Set once the answer was posted as a comment. */
  posted?: { commentId: string; at: string; by: string };
  /** Board AI's chat: what the answer was written from, and the button under it (issue #541). */
  sources?: AnswerSource[];
  offer?: AnswerOffer;
}

export type MessageState = 'queued' | 'thinking' | 'streaming' | 'done' | 'stopped' | 'error' | 'rate_limited';

export interface ChatMessage {
  /** The asker's thumbs up / down on an answer, kept on the server. */
  feedback?: { thumb: 'up' | 'down'; reason: string; at: string } | null;
  id: string;
  chatId: string;
  /** `note` is a divider the server adds when a chat changes what it is about ("Now about KAN-12"). */
  role: 'user' | 'ai' | 'note';
  text: string;
  state: MessageState;
  steps: { text: string; at: string }[];
  context: Partial<ContextSummary>;
  actions: { label: string; request: string }[];
  draftId: string | null;
  draft?: AssistDraft | null;
  error: {
    code?: string;
    message?: string;
    status?: number;
    provider?: string;
    problems?: string[];
    [k: string]: unknown;
  };
  retryAt: string | null;
  memberId: string | null;
  model: string | null;
  cost: number;
  tokensIn: number;
  tokensOut: number;
  metered: boolean;
  createdAt: string;
  finishedAt: string | null;
  elapsedS?: number;
}

export interface Chat {
  id: string;
  projectId: string;
  owner: string;
  title: string;
  scope: AssistScope;
  /** The thing a scoped chat is about (ticket id, page id, idea id…). */
  scopeId?: string | null;
  /** The AI member that answers; null means the Board AI. */
  memberId?: string | null;
  ticketId: string | null;
  docId: string | null;
  includeDocs: string[];
  cost: number;
  tokens: number;
  applied: boolean;
  /** Rolling summary of the older messages; `compactions` counts how often it was refreshed. */
  summary?: string;
  compactions?: number;
  createdAt: string;
  updatedAt: string;
}

export interface ChatDetail extends Chat {
  messages: ChatMessage[];
  drafts: AssistDraft[];
}

export type DraftKind =
  | 'changes'
  | 'ai_members'
  | 'ticket'
  | 'description'
  | 'split'
  | 'test_cases'
  | 'doc_summary'
  | 'doc_section'
  | 'doc_links'
  | 'doc_text'
  | 'nudge'
  | 'assignee'
  | 'editor'
  | 'editor_doc'
  | 'sketch';

export interface DraftChange {
  /** The board's own kinds, or a kind that another scope adds (an idea's, for example). */
  op:
    | 'status'
    | 'priority'
    | 'tags'
    | 'assignee'
    | 'due_date'
    | 'estimate'
    | 'title'
    | 'comment'
    | 'add_criteria'
    | (string & {});
  ticket: string;
  from?: unknown;
  to?: unknown;
  text?: string;
  /** add_criteria: the criteria to add. */
  items?: string[];
  /** create: a new ticket (it has no `ticket` yet). */
  title?: string;
  /** create: bug, feature, task, chore or story (a Story starts as a Draft for the PM to plan). */
  type?: string;
  description?: string;
  parent?: string | null;
  criteria?: string[];
  workflow?: string | null;
  /** Set when the change belongs to a scope's own kind (e.g. "idea"). */
  scope?: string;
  /** idea_assumption: how much the idea depends on it. */
  impact?: 'low' | 'medium' | 'high';
  fromName?: string | null;
  toName?: string | null;
  /** The schedule_* kinds: the schedule's id, the fields to set, and the AI member's name. */
  schedule?: string;
  fields?: Record<string, unknown>;
  memberName?: string;
  /** Setting up the AI team: the change in words, with the command it runs for an MCP server or a hook. */
  label?: string;
  runs?: string;
}

export interface SimilarTicket {
  id: string;
  title: string;
  status: string;
  statusLabel: string;
  match: number;
  why: string[];
}

export interface AssigneeSuggestion {
  memberId: string;
  name: string;
  color: string;
  kind: 'human' | 'ai';
  provider?: AiProvider;
  score: number;
  reasons: string;
  best?: boolean;
  open?: number;
}

export interface DraftField<T = unknown> {
  value: T;
  note: string;
  new?: string[];
}

export interface SplitItem {
  n: number;
  title: string;
  estimate: number | null;
  estimateError: string | null;
  blockedBy: number[];
  description: string;
  selected: boolean;
}

export interface CaseItem {
  n: number;
  title: string;
  steps: string[];
  expected: string;
  criterionId: string | null;
  criterionIndex: number | null;
  selected: boolean;
}

export interface CoverageRow {
  index: number;
  id: string;
  text: string;
  cases: string[];
}

export interface Hunk {
  id: string;
  removed: string[];
  added: string[];
  note: string;
}

/** One AI member the Board AI proposes (edited in the card before it is created). */
export interface ProposedMember {
  name: string;
  description: string;
  persona: string;
  template: 'developer' | 'reviewer' | 'read_only';
  ceiling: 'none' | 'backlog' | 'todo' | 'in-progress' | 'review';
  maxParallel: number;
  maxRunsPerDay: number;
  readOnlyCli: boolean;
  model: string;
  why: string;
}

export interface DraftPayload {
  input?: Record<string, unknown>;
  // ai_members
  members?: ProposedMember[];
  refusal?: string | null;
  // changes
  changes?: DraftChange[];
  problems?: string[];
  intro?: string;
  // ticket
  fields?: Record<string, DraftField>;
  errors?: Record<string, { message: string; raw: unknown }>;
  similar?: SimilarTicket[];
  assignee?: AssigneeSuggestion[];
  reads?: string;
  counts?: { tags: number; members: number; tickets: number };
  partial?: { missing: string[]; cap: number | null; continueCost: number; metered: boolean };
  // description
  old?: string;
  new?: string;
  segments?: ({ keep: string[] } | { hunk: string })[];
  hunks?: Hunk[];
  context?: ContextSummary;
  // split
  parent?: { id: string; title: string; estimate: number | null };
  items?: SplitItem[];
  criteria?: number;
  // test cases
  cases?: CaseItem[];
  coverage?: CoverageRow[];
  covered?: number;
  total?: number;
  uncovered?: number;
  fromDescription?: boolean;
  existing?: { code: string; title: string; criterionId: string | null; assignee: string | null }[];
  // docs
  text?: string;
  heading?: string;
  title?: string;
  sections?: number;
  ticket?: { id: string; title: string };
  links?: {
    n: number;
    phrase: string;
    kind: 'doc' | 'ticket';
    target: string;
    anchor: string | null;
    ref: string;
    title?: string;
  }[];
  action?: string;
  selected?: string;
}

export interface AssistDraft {
  id: string;
  projectId: string;
  kind: DraftKind;
  owner: string;
  memberId: string | null;
  memberName: string;
  ticketId: string | null;
  docId: string | null;
  chatMessageId: string | null;
  insightId: string | null;
  status: 'pending' | 'open' | 'applied' | 'discarded' | 'expired' | 'undone' | 'failed' | 'cancelled';
  payload: DraftPayload;
  result: {
    error?: { code: string; message: string; retryAfter?: number | null };
    count?: number;
    applied?: { i: number; op: string; ticket: string }[];
    errors?: { i: number; ticket: string; message: string }[];
    created?: (string | { id: string; name: string })[];
    failed?: { name: string; message: string }[];
    ticketId?: string;
    undo?: { by: string; at: string; undone: number; skipped: string[] };
    [k: string]: unknown;
  };
  raw: string;
  cost: number;
  tokens: number;
  createdAt: string;
  expiresAt: string | null;
  appliedAt: string | null;
  appliedBy: string | null;
  conflicts?: { ticket: string; message: string }[];
  viewer?: boolean;
  lead?: string | null;
}

export interface Insight {
  id: string;
  projectId: string;
  kind: 'stuck' | 'wip' | 'chain' | 'unassigned' | 'at_risk' | 'priority' | 'ended' | 'question' | 'no_criteria';
  ticketId: string | null;
  title: string;
  detail: string;
  data: { action?: string; chip?: string; chain?: string[]; tickets?: string[]; [k: string]: unknown };
  score: number;
  state: 'open' | 'snoozed' | 'dismissed' | 'acted' | 'resolved';
  snoozedUntil: string | null;
  seen: boolean;
  draftId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface HealthPanel {
  digest: {
    id: string;
    day: string;
    createdAt: string;
    cost: number;
    tokens: number;
    done: string[];
    inProgress: string[];
    blocked: string[];
    text: string;
    tickets: number;
    /** Docs pages that may be out of date; absent on a digest made before 5.13. */
    stalePages?: number;
  } | null;
  needsAction: Insight[];
  snoozed: Insight[];
  dismissed: Insight[];
  unseen: number;
  drafts: AssistDraft[];
  /** How many findings there are, when the panel shows fewer. */
  foundTotal?: number;
  /** Why the AI part of the last full round had nobody to ask. */
  notReady?: { why: string; account: boolean };
  /** A round of this project would ask the AI now, on the person's Claude plan. */
  usesPlan?: boolean;
  /** Everything AI of the project is paused. */
  paused?: boolean;
  schedule: HealthConfig;
  rounds: BoardRound[];
  nextLook: string | null;
  nextFull: string | null;
  boardAi: string | null;
  enabled: boolean;
}

export interface InsightChip {
  ticketId: string;
  label: string;
  why: string;
  insightId: string;
  kind: Insight['kind'];
}

// ---------------------------------------------------------------------------
// Chat about one thing (design/screens/ai-where-you-work.md, B)
// ---------------------------------------------------------------------------

/** What a chat is about. `kind` is a registered scope; the ticket page uses "ticket", the idea page "idea". */
export interface ChatScope {
  kind: 'ticket' | 'doc' | 'idea' | (string & {});
  id: string;
}

/** One chip of the "Reading" line: what the AI reads for this thing. */
export interface ReadingChip {
  kind: string;
  label: string;
  count?: number;
  /** Left out (a private Doc): shown struck through. */
  skipped?: boolean;
}

/** A button of the empty chat: one click sends `request`. */
export interface StartingPoint {
  label: string;
  request: string;
  /** The answer is a draft to apply (criteria, an idea note…), not just text. */
  draft?: boolean;
  /** The request is the start of a sentence: put it in the box for the person to finish instead of sending it. */
  prefill?: boolean;
}

export interface ChatScopeInfo {
  kind: string;
  id: string;
  projectId: string;
  title: string;
  reading: ReadingChip[];
  startingPoints: StartingPoint[];
  placeholder: string;
  /** "Do the work" can start a run from here (tickets). */
  work: boolean;
  /** Extra draft kinds this scope understands. */
  draftKinds: string[];
}

export interface CostEstimate {
  metered: boolean;
  usd: number | null;
  tokensIn: number;
  tokensOut: number;
}

export type AvailabilityCode =
  'ok' | 'ai_off' | 'viewer' | 'not_configured' | 'unavailable' | 'feature_off' | 'not_shared' | 'forbidden';

/** Whether the person may ask now, and if not why (the states of design E). */
export interface Availability {
  code: AvailabilityCode;
  message?: string;
  member?: string;
  resets?: string;
  status?: AiStatus | null;
}

export interface ScopeMember {
  id: string;
  name: string;
  boardAi: boolean;
  provider: AiProvider;
  connection: 'local' | 'api_key' | 'inbox';
  metered: boolean;
  ready: boolean;
  statusCode: string | null;
  /** The state in words, e.g. "Claude Code · online". */
  status: string;
}

export interface ScopeState {
  scope: ChatScopeInfo;
  availability: Availability;
  /** The Board AI that answers when the thing has no team: the project's first team, run by Claude Code. */
  boardAi?: { name: string; providerLabel: string; ready: boolean; label: string };
  members: ScopeMember[];
  memberId: string | null;
  estimate: CostEstimate | null;
  work: { allowed: boolean; estimate: CostEstimate | null };
  chatId: string | null;
}

/** One look of Board AI at a team, as `board_checkin` keeps it. */
export interface Checkin {
  id: string;
  askedBy: string | null;
  askedAt: string;
  answeredAt: string | null;
  answer: string | null;
  blocked: boolean | null;
  reason: 'command' | 'question' | 'paused' | 'ended' | 'not_live' | null;
  state: 'asked' | 'answered' | 'no_answer' | 'not_needed';
  known: { command: { name: string; since: string } | null };
}

/** What a ticket's "How it goes" shows. */
export interface CheckinLine {
  ticketId: string;
  team: string | null;
  checkin: Checkin | null;
  answered: Checkin | null;
  run: { id: string; state: string; endedAt: string | null } | null;
  lastStep: { text: string; at: string } | null;
  tasks: string | null;
  tasksOf: string | null;
  outside: { label: string; lastSeen: string } | null;
  limitUntil: string | null;
  /** Why "Ask the team" cannot be pressed. */
  off: 'outside' | 'no_run' | 'not_started' | 'waits' | 'limit' | 'no_right' | null;
  /** What makes a question needless now. */
  explains: 'command' | 'question' | 'paused' | 'ended' | null;
  /** Since when the command that still runs has run; null when none does. */
  commandSince: string | null;
  /** The run has done something since the newest question, or was started anew. */
  moved: boolean;
}

/** What Board AI does in a project: the three choices of the first look. */
export type BoardMode = 'tell' | 'help' | 'off';

/** One answer of a team, under "What the teams say". */
export interface DeskTeam {
  id: string;
  ticketId: string;
  team: string;
  at: string;
  answer: string;
  blocked: boolean;
  /** What Board AI asked; empty when nobody had to be asked. */
  question: string;
}

/** What the desk of Board AI adds to the findings and the suggestions: today, the teams and the choice. */
export interface Desk {
  day: {
    text: string[];
    greet: boolean;
    byAi: boolean;
    at: string | null;
    nextLook: string | null;
    nextFull: string | null;
  };
  done: { total: number; since: string };
  teams: DeskTeam[];
  mode: BoardMode | null;
  /** When the choice of the first look was made; null before. */
  chosen: string | null;
  chosenBy: string | null;
  canChange: boolean;
  noTeam: boolean;
  /** Whether the AI helps with the round. */
  aiOn?: boolean;
  /** The one line of what there is to say, as the morning note has it; null with nothing. */
  line?: string | null;
}
