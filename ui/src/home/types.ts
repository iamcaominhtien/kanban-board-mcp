/** The answer of `GET /api/home`, as far as Home reads it (keys camel-cased by the API client). */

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
  reviews: { key: string }[];
}
