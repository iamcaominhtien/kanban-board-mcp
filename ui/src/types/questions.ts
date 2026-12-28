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

export interface Question {
  id: string;
  projectId: string;
  ticketId: string | null;
  runId: string | null;
  asker: QuestionAsker;
  action: { kind?: string; release?: string; missing?: string[] } | null;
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
}
