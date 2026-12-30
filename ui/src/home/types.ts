/** The answer of `GET /api/home`, as far as Home reads it (keys camel-cased by the API client). */
import type { Question } from '../types/questions';

/** How far back the board looks: days, or every ticket. */
export type Period = 1 | 7 | 14 | 30 | 'all';

/** A team or an outside AI on a card. */
export interface HomeWorker {
  kind: 'team' | 'outside';
  name: string;
  color: string | null;
  role: string;
  state: 'ask' | 'work' | 'stuck' | 'done' | 'rest';
}

/** One ticket of a column. */
export interface HomeTicket {
  key: string;
  title: string;
  status: string;
  priority: string;
  parent: string | null;
  why: 'waits' | 'running' | 'quiet' | 'failed' | 'review' | 'changed';
  updatedAt: string | null;
  tasksDone: number;
  tasksTotal: number;
  person: { name: string; initials: string } | null;
  worker: HomeWorker | null;
  note: string | null;
  runId: string | null;
  startedAt: string | null;
  lastStepAt: string | null;
}

/** The statuses of the board's columns. */
export type Status = 'backlog' | 'todo' | 'in-progress' | 'review' | 'testing' | 'done';

export interface HomeColumn {
  status: Status;
  name: string;
  /** Tickets of the column in the period, shown or not. */
  total: number;
  tickets: HomeTicket[];
}

export interface HomeProject {
  id: string;
  name: string;
  prefix: string;
  open: number;
  /** Things of the project that wait for the person. */
  waits: number;
}

export interface HomeSnapshot {
  /** When the server made the answer. */
  at: string;
  project: { id: string; name: string; prefix: string } | null;
  projects: HomeProject[];
  days: number | 'all';
  columns: HomeColumn[];
  /** The tickets that wait for the person's review, the newest request first. */
  reviews: { key: string; title: string; by: string; since: string | null }[];
  /** The open questions, as `GET /questions` gives them. */
  questions?: Question[];
  /** Set while the board holds an answer it may still give back. */
  answering?: Question[];
  /** The person's open tickets whose due date has passed, the oldest date first. */
  overdue?: { key: string; title: string; due: string }[];
  readyToClose?: ReadyTicket[];
  /** Tickets of other people that did not change for a day, the longest wait first; five at most. */
  waitingOn?: { key: string; title: string; person: string; since: string }[];
  /** Set only when more are waited on than are listed. */
  waitingOnTotal?: number;
  pulls?: { number: number; key: string; state: 'passed' | 'failed' | 'running' }[];
  usage?: HomeUsage[];
  /** Today last; at least the last seven days. */
  tokensByDay?: { day: string; tokens: number }[];
  /** How many tickets went to Done today. */
  doneToday?: number;
  nextUp?: NextTicket | null;
  /** The work that starts by itself later. */
  queue?: { key: string; title: string; reason: 'limit' | 'after'; after: string | null; at: string | null }[];
  /** What happened last, the newest first. */
  recent?: { at: string; kind: string; text: string; key: string }[];
  /** The other people of the project and the ticket each is at. */
  people?: { name: string; initials: string; key: string; since: string }[];
  /** Today: for each team, when it worked and when it waited. */
  day?: { from: string; rows: { name: string; spans: DaySpan[] }[] };
  /** How full each running team's context is, in percent. */
  context?: { key: string; percent: number }[];
  release?: HomeRelease | null;
  /** The project's teams that have no run, by name. */
  restingTeams?: { id: string; name: string; color: string | null }[];
  /** What changed since the time Home asked about; `null` when it asked about none. */
  away?: { since: string; moved: number; questions: number; failedRuns: number } | null;
  boardAi?: { ready: boolean; account: string | null };
}

export interface DaySpan {
  from: string;
  to: string;
  kind: 'work' | 'waited' | 'failed';
}

/** The ticket to start next and the team a run of it would go to; `null` when there is none to pick. */
export interface NextTicket {
  key: string;
  title: string;
  priority: string;
  due: string | null;
  team?: { id: string; name: string; paused?: boolean } | null;
  /** How many teams the ticket's project has. */
  teams?: number;
  /** The project it is in: the board's next one may not be in the project Home shows. */
  projectId?: string;
  /** Another person the ticket is on: a run takes it off them. */
  assignee?: string | null;
}

export type Stone = 'in' | 'at_work' | 'waiting' | 'set_aside';

/** The release that goes on and was changed last. */
export interface HomeRelease {
  key: string;
  version: string;
  name: string;
  state: string;
  in: number;
  atWork: number;
  setAside: number;
  waiting: number;
  total: number;
  stones: Stone[];
  team: string | null;
  teamColor: string | null;
  /** The other releases that go on, when there are any. */
  also?: string[];
}

export interface ReadyTicket {
  key: string;
  title: string;
  criteriaDone: number;
  criteriaTotal: number;
  testsPass: boolean;
}

/** How much of one of an account's windows is used: percent, and when it opens again. */
export interface UsageWindow {
  used: number;
  resetsAt: string | null;
}

export interface HomeUsage {
  account: string;
  fiveHour: UsageWindow | null;
  sevenDay: UsageWindow | null;
  readAt: string;
  /** When the 5 hours opened again, once they have. */
  openedAt?: string;
}
