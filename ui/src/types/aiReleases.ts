/** A release and its tickets (issue #494), as the API gives them with its keys camel-cased. */

export type ReleaseState = 'draft' | 'running' | 'paused' | 'ready' | 'handed_over' | 'released' | 'closed';

export type ReleaseTicketState = 'waiting' | 'at_work' | 'checking' | 'in' | 'set_aside' | 'moved_out';

/** Why a release is paused or closed. */
export interface PauseReason {
  code:
    | 'paused'
    | 'stopped'
    | 'goal'
    /** The team of a ticket is not there any more. */
    | 'team'
    /** A ticket has no AI team. */
    | 'no_team'
    /** The team cannot start: signed out, paused, or its AI tool is missing. */
    | 'team_unwell'
    | 'could_not_run'
    | 'branch'
    | 'nothing_left'
    | 'closed';
  /** Who did it; empty when the board did. */
  by: string;
  /** The sentence, where the code does not say all of it. */
  text: string;
}

/** What happened to a ticket last. */
export interface TicketReason {
  code: 'missing' | 'conflict' | 'run_failed' | 'stopped' | 'refused' | 'accepted' | 'accept_conflict' | 'no_note';
  by: string;
  text: string;
}

/** One ticket of a release. */
/** One answered question of a release or of one of its tickets. */
export interface ReleaseAnswer {
  id: string;
  question: string;
  answer: string;
  ticket: string | null;
}

export interface ReleaseTicket {
  key: string;
  title: string;
  status: string | null;
  deleted: boolean;
  position: number;
  state: ReleaseTicketState;
  /** The work attempts so far, the one that runs included; more than three when a person asked for one more. */
  attempts: number;
  reason: TicketReason | null;
  /** What was missing when it was sent back. */
  missing: string[];
  /** Every file the row names as holding the ticket back, also those its sentence only counts. */
  heldFiles?: string[];
  /** Stands for that list with what the files hold; an accept sends it back. */
  heldMark?: string;
  /** The files both branches change. */
  files: string[];
  /** The word of a person that takes it as it is, until it has joined. */
  accepted: { by: string; text: string } | null;
  waits: 'answer' | 'limit' | null;
  limitUntil: string | null;
  /** When the board starts it again after the usage limit. */
  resumeAt?: string | null;
  /** The tickets it is blocked by that have not joined and are not done. */
  waitsFor?: string[];
  /** Why its queued run does not start yet, as the AI panel says it. */
  queuedWhy?: string | null;
  /** A run on it has not ended. */
  working: boolean;
  runId: string | null;
  /** The board works on its join now. */
  joining: boolean;
  joinedCommit: string | null;
  joinedAt: string | null;
  /** When the owner first opened its picture. */
  shownAt?: string | null;
  /** The run at work on it; `role` is null when no run is. */
  work?: { role: string | null; glyph?: string | null; reviewRound: number; subtasksDone: number; subtasks: number };
  /** The newest picture among its test cases. */
  picture?: string | null;
  /** How the ticket stands before it starts; only on a ticket that waits. */
  ready?: Readiness;
}

/** What the board's check and the reader say about a waiting ticket (issue #496). */
export interface Readiness {
  /** Nothing is missing and the reader has read it without a question left, or its BA answered. */
  ready: boolean;
  /** The sentences of the board's own check. */
  missing: string[];
  /** The reader's questions that are still open. */
  reader: string[];
  /** The reader has read what is there now. */
  read: boolean;
  /** The reader is on it. */
  reading: boolean;
  /** The BA is writing the answers into it. */
  fixing: boolean;
  /** The BA asks the owner. */
  asks: boolean;
  /** The run that asks; null unless `asks`. */
  answerRunId: string | null;
  /** The BA answered the reader's questions; the reader does not read a second time. */
  answered: boolean;
  /** A person takes it as it is. */
  accepted: boolean;
}

/** Where the plan of a release stands. */
export interface PlanStanding {
  state: 'planning' | 'checking' | 'answering' | 'failed' | 'idle';
  /** A planning run was started at least once. */
  planned: boolean;
  /** The plan is being changed, not written for the first time. */
  again: boolean;
  runId: string | null;
  /** The team of the run the state is about. */
  team: string | null;
  /** Why the run that was asked waits, or why the newest one could not start. */
  why: string | null;
  /** The planning or reader run that asks the owner something; null when none does. */
  asksRunId: string | null;
  /** A reader was put on a waiting ticket and ended without a word on it. */
  readFailed: boolean;
}

/** What stands in the way of Approve, as far as it is known before the click. */
export interface ReleaseBlocked {
  code: 'no_tickets' | 'no_folder' | 'no_repository';
  text: string;
}

/** The parts of the goal page (issue #495). The lists hold one entry per line. */
export interface ReleaseGoal {
  goal: string;
  forWhom: string;
  example: string;
  doneWhen: string[];
  notThisTime: string[];
  rejectIf: string[];
  mustNotBreak: string[];
}

/** One line of "Done when". The id stays with the line as long as it is there, whatever it says. */
export interface GoalLine {
  id: string;
  text: string;
}

export interface PointOption {
  key: string;
  label: string;
  cost: string;
  suggested: boolean;
  /** The line that goes into "Done when" while this is the answer. */
  line: string;
}

/** Something the PM cannot decide. */
export interface GoalPoint {
  id: string;
  text: string;
  options: PointOption[];
  answer: { key: string | null; text: string; by: string; at: string } | null;
}

/** A usage of a Claude account that is above what the person keeps: no new ticket starts until it opens again. */
export interface UsageRest {
  window: 'five_hour' | 'seven_day';
  /** Whole percent. */
  used: number;
  keep: number;
  until: string | null;
}

export interface Release {
  goal: ReleaseGoal;
  /** `goal.doneWhen` with the id of each line: what a change of one line is sent with. */
  lines: GoalLine[];
  /** The goal in the PM's own words. */
  said: string;
  points: GoalPoint[];
  /** Whether the PM is reading the goal now, or its last run failed. */
  asking: 'idle' | 'asking' | 'waiting' | 'failed';
  /** Why the run that was asked waits; null unless `asking` is `waiting`. */
  askingWhy: string | null;
  askedTeam: string | null;
  /** The teams of the project that have a PM. */
  pmTeams: { id: string; name: string }[];
  key: string;
  title: string;
  projectId: string;
  version: string;
  branch: string;
  baseBranch: string;
  state: ReleaseState;
  pauseReason: PauseReason | null;
  approvedBy: string | null;
  approvedAt: string | null;
  prNumber: number | null;
  prUrl: string | null;
  tickets: ReleaseTicket[];
  blocked: ReleaseBlocked | null;
  /** No check of the project has a command. */
  noChecks: boolean;
  canChange: boolean;
  planning: PlanStanding;
  /** Who changed the list of tickets last, and when; null when nobody has since the board started. */
  changed: { by: string; at: string } | null;
  /** The usage that holds back every ticket that could start next. */
  rest?: UsageRest | null;
  /** No Claude account of the teams at it has a reading of its usage. */
  noReading?: boolean;
  /** How many questions stop something here and wait for a person. */
  questions?: number;
  /** The questions answered by a person since the release was approved. */
  asked?: ReleaseAnswer[];
  /** The questions for which the board took a choice because nobody answered. */
  chose?: ReleaseAnswer[];
  /** The last pass over the whole app is not over. */
  looking?: boolean;
}

/** An open release of a project, with the keys of the tickets that are in it. */
export interface OpenRelease {
  key: string;
  version: string;
  state: ReleaseState;
  tickets: string[];
  /** A draft with a plan to show: its page opens on the plan. */
  planned: boolean;
}

/** A ticket another one waits for; `here`: it is in the same release and has to join it. */
export interface TicketBlocker {
  key: string;
  here: boolean;
}

/** The open release a ticket is in. */
export interface ReleaseOfTicket {
  key: string;
  version: string;
  state: ReleaseState;
  ticketState: ReleaseTicketState;
  /** What the ticket waits for; null while the release is not at work. */
  waitsFor?: TicketBlocker[] | null;
}

/** What a new release is made from. */
export interface NewRelease {
  projectId: string;
  title: string;
  version: string;
  description?: string;
  priority?: string;
  estimate?: number | null;
  dueDate?: string | null;
  startDate?: string | null;
  tags?: string[];
  assignee?: string | null;
  requestKey?: string;
}

/** One of the six lines before Go (`GET /releases/{key}/before-go`). */
export interface BeforeGoLine {
  key: 'checks' | 'tickets' | 'last_pass' | 'notes' | 'findings' | 'pictures';
  ok: boolean;
  state: 'done' | 'failed' | 'work' | 'open';
  text?: string;
  /** A ticket the line names: its key, and what is said after it. */
  ticket?: { key: string; title: string };
  /** It offers "Make a ticket for it". */
  fix?: boolean;
  /** It offers "Try again". */
  retry?: boolean;
  until?: string;
  /** A second sentence: what the board does about it. */
  more?: string;
  /** What the line is about, when its usual words would claim more than was done. */
  head?: string;
}

/** One picture for the demo; `url` is null for a ticket that has none. */
export interface GoPicture {
  ticket: string;
  title: string;
  url: string | null;
  seen: boolean;
}

export interface GoFailure {
  kind: 'push_failed' | 'pr_failed' | 'merge_failed' | 'dirty';
  /** The words of git or gh, or the files. */
  detail: string;
}

export interface BeforeGo {
  /** All six lines are ticked and the release is ready: Go may be pressed. */
  ok: boolean;
  state: ReleaseState;
  lines: BeforeGoLine[];
  /** What Go does, by the project's hand-over setting. */
  handover: 'pr' | 'local' | 'branch';
  version: string;
  branch: string;
  baseBranch: string;
  pr: { number: number; url: string | null } | null;
  /** The titles of the bugs the owner is asked about. */
  bugs: string[];
  pictures: GoPicture[];
  /** The pictures are those of the last pass. */
  afterPass: boolean;
  failed: GoFailure | null;
  /** The files the last Go was held back for, in the board's sentence, while a person can accept them. */
  held?: string | null;
  /** Every one of those files. */
  heldFiles?: string[];
  /** Stands for that list with what the files hold; an accept sends it back. */
  heldMark?: string;
  /** The pull request that was closed without a merge. */
  closedPr: number | null;
  /** The names of the checks that fail on the pull request. */
  ci: string[];
  sent: { by: string; at: string } | null;
  canChange: boolean;
  /** Who else pressed Go a moment before. */
  already?: string;
}
