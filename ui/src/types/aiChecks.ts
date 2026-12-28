/** The checks the board runs itself (issue #493), as the API gives them with its keys camel-cased. */

export type CheckKind = 'test' | 'lint' | 'build';

export type CheckState = 'queued' | 'running' | 'passed' | 'failed' | 'could_not_run' | 'skipped' | 'cancelled';

/** Why a row is skipped, cancelled or failed beyond its exit code. */
export interface CheckReason {
  code?:
    | 'no_command'
    | 'switched_off'
    | 'stopped'
    | 'closed'
    | 'moved'
    | 'new_commit'
    | 'uncommitted'
    | 'switched_branch'
    | 'unfinished'
    | 'blocked'
    | 'team_started'
    | 'changed_files'
    | 'timeout'
    | 'error';
  by?: string;
  /** The first 100 names of the files a command changed. */
  files?: string[];
  /** How many files it changed, when `files` does not name them all. */
  count?: number;
  restored?: boolean;
  /** The git ref that holds a copy of the changed files. */
  kept?: string;
  /** The commit that appeared while a command ran, as short id and subject. */
  newHead?: string;
  /** `switched_branch`: the branch of the ticket, and where the folder is now. */
  branch?: string;
  now?: string;
  /** `unfinished`: what was opened in the folder while the command ran: a merge, a rebase and the like. */
  what?: string;
  /** `blocked`: the whole sentence that says why nothing could run in the folder. */
  text?: string;
  minutes?: number;
}

/** One command of one check of a ticket. */
export interface Check {
  id: string;
  ticketId: string;
  kind: CheckKind;
  command: string;
  state: CheckState;
  exitCode: number | null;
  /** The first seven letters; null while the check waits for a run of the team. */
  commit: string | null;
  tail: string;
  /** The output is only the end of what the command printed. */
  cut: boolean;
  startedAt: string | null;
  endedAt: string | null;
  askedAt: string;
  askedBy: string;
  reason: CheckReason | null;
}

/** `GET /tickets/{id}/checks/folder`: what stops a check, and what a check would run. */
export interface CheckFolder {
  /** False when the project has no AI team or no repository: the ticket then shows no checks. */
  available: boolean;
  folder: 'off' | 'none' | 'gone' | 'ready';
  head: string | null;
  uncommitted: number;
  /** Why no check can start on the folder as it is (an open merge, another branch), as a sentence. */
  blocked: string | null;
  waits: 'run' | 'computer' | null;
  /** A hand-over that a move of the ticket asked for waits until the check has ended. */
  handoverWaits: boolean;
  /** The runs that ask something and for which words were sent: they get them when the check has ended. */
  wordsWait: string[];
  commands: Record<CheckKind, string>;
  off: string[];
  minutes: number;
  canRun: boolean;
}

export interface CheckStart {
  commit: string | null;
  checks: Check[];
}
