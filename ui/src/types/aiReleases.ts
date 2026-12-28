/** A release and its tickets (issue #494), as the API gives them with its keys camel-cased. */

export type ReleaseState = 'draft' | 'running' | 'paused' | 'ready' | 'handed_over' | 'released' | 'closed';

export type ReleaseTicketState = 'waiting' | 'at_work' | 'checking' | 'in' | 'set_aside' | 'moved_out';

/** Why a release is paused or closed. */
export interface PauseReason {
  code: 'paused' | 'stopped' | 'goal' | 'team' | 'could_not_run' | 'branch' | 'nothing_left' | 'closed';
  /** Who did it; empty when the board did. */
  by: string;
  /** The sentence, where the code does not say all of it. */
  text: string;
}

/** What happened to a ticket last. */
export interface TicketReason {
  code: 'missing' | 'conflict' | 'run_failed' | 'stopped' | 'refused' | 'accepted' | 'accept_conflict';
  by: string;
  text: string;
}

/** One ticket of a release. */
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
  /** The files both branches change. */
  files: string[];
  /** The word of a person that takes it as it is, until it has joined. */
  accepted: { by: string; text: string } | null;
  waits: 'answer' | 'limit' | null;
  limitUntil: string | null;
  /** A run on it has not ended. */
  working: boolean;
  runId: string | null;
  /** The board works on its join now. */
  joining: boolean;
  joinedCommit: string | null;
  joinedAt: string | null;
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
  answer: { key: string | null; text: string; by: string; at: string; line: string } | null;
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
}

/** An open release of a project, with the keys of the tickets that are in it. */
export interface OpenRelease {
  key: string;
  version: string;
  state: ReleaseState;
  tickets: string[];
}

/** The open release a ticket is in. */
export interface ReleaseOfTicket {
  key: string;
  version: string;
  state: ReleaseState;
  ticketState: ReleaseTicketState;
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
