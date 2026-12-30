/** A question an AI (or the board) asks a person, as `/api/questions` gives it. */
export type QuestionState = 'open' | 'answering' | 'answered' | 'defaulted' | 'withdrawn';

export interface QuestionOption {
  key: string;
  label: string;
  cost: string;
  suggested: boolean;
  /** Only the board's questions: the person has to say why. */
  needsReason: boolean;
}

export interface QuestionAsker {
  kind: 'team' | 'outside' | 'board';
  team?: string;
  role?: string;
  memberId?: string;
  /** An AI from outside: its name. */
  label?: string;
}

export interface QuestionAnswer {
  key?: string;
  label?: string;
  text?: string;
  /** It replaces the suggestion the board had taken. */
  change?: boolean;
}

/** What a question of the board is about, and what came of its answer. */
export interface BoardAction {
  /** `release_ticket`: a ticket that was set aside; `release_blocked`: nothing is left that can start. */
  kind?: string;
  /** The key of the release, and its version. */
  release?: string;
  version?: string;
  ticket?: string;
  missing?: string[];
  /** Why the ticket was set aside; `held` are the files that hold it back as being of a kind not to push. */
  why?: { held?: { files: string[]; mark: string; said: string } | null } | null;
  /** What the board did with the answer, as a sentence. */
  result?: string;
  /** The board could not do it. */
  failed?: boolean;
  /** The answer to the question before this one that could not be carried out. */
  unmet?: string;
  /** The release is ready: the answer cannot be changed any more. */
  closed?: boolean;
}

export interface Question {
  id: string;
  projectId: string;
  ticketId: string | null;
  runId: string | null;
  asker: QuestionAsker;
  action: BoardAction | null;
  level: 'stops' | 'can_wait';
  reversible: boolean;
  text: string;
  options: QuestionOption[];
  /** Open tickets that wait for this one, through any number of steps. */
  blocks: number;
  state: QuestionState;
  changed: boolean;
  answer: QuestionAnswer | null;
  askedAt: string;
  defaultAt: string | null;
  remindAt: string | null;
  answeredAt: string | null;
  answeredBy: string | null;
  undoUntil: string | null;
  /** What was left to take the answer back when the server gave this row; `null`: nothing to take back. */
  undoLeftMs: number | null;
  /** The end of that time on this computer's clock, which may differ from the server's. Set when the row arrives. */
  undoEndsAt?: number;
  waitsForOther: boolean;
  /** The answer is given; the run goes on when a check in its folder has ended. */
  waitsForCheck: boolean;
  ticketDeleted?: boolean;
  /** The AI from outside that asked was gone when the answer went out: the answer is a comment on the ticket. */
  askerGone?: boolean;
}

/** What a person sends: an option's `key`, own words, or both when the option needs a reason. */
export interface AnswerBody {
  key?: string;
  text?: string;
  /** For "Accept anyway" on a ticket that holds files: the mark of the list the person saw. */
  heldMark?: string;
}
