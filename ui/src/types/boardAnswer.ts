/** What the board itself writes under an answer of Board AI's chat (issue #541), in the message's context. */

/** One read of the board that an answer was written from. */
export interface AnswerSource {
  from: 'today' | 'log' | 'rounds' | 'actions' | 'checkins';
  /** From which moment the answer speaks (ISO 8601); null when the read had no start. */
  since: string | null;
  /** Until which moment; null: until now. */
  until: string | null;
  /** There were too many entries to list, so the answer gives numbers. */
  counted: boolean;
  /** The one ticket the read was about. */
  ticket?: string | null;
  /** The project whose log holds what was counted. */
  projectId?: string | null;
  /** The read was of more than one project: no one log holds all of it. */
  several?: boolean;
}

/** The button under an answer: ask a team how a ticket goes, or take a change of Board AI back in the log. */
export interface AnswerOffer {
  askTeam?: string;
  undo?: string;
  entryId?: string;
  projectId: string;
  /** Why this person cannot press it. */
  refused?: string;
}

/** Why the chat cannot be asked at all. */
export interface ChatBlocked {
  why: 'limit' | 'no_account';
  /** For a limit: when it opens again (ISO 8601). */
  until?: string | null;
}
