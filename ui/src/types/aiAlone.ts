/** Settings → AI, "When the team works alone" (issue #497), as the API gives it with its keys camel-cased. */
import type { UsageRest } from './aiReleases';

/** One window of a Claude account. */
export interface UsageWindow {
  /** Whole percent. */
  used: number;
  resetsAt: string | null;
}

/** A Claude account: what a person keeps of it, and what is used. */
export interface AloneAccount {
  /** `local` for the login of this computer. */
  key: string;
  name: string;
  signedIn: boolean;
  keepFiveHour: number;
  keepWeek: number;
  usage: { fiveHour: UsageWindow | null; sevenDay: UsageWindow | null; readAt: string | null };
  /** The reading is new enough to go by. */
  fresh: boolean;
  /** Why no new ticket starts on it now. */
  rests: UsageRest | null;
}

export interface AloneSettings {
  accounts: AloneAccount[];
  questionWaitMinutes: number;
  maxTickets: number;
  canChange: boolean;
  /** The two lists a person writes of what the team may decide, and the board's own sentences. */
  mayDecide: MayDecide;
  mayDecideDefaults: MayDecide;
  /** `HH:MM` of the morning note; empty: none is sent. */
  morningNote: string;
  /** The branch a release is joined into. */
  baseBranch: string;
}

/** What the team decides and tells, and what it takes a default for and marks. */
export interface MayDecide {
  decides: string[];
  defaults: string[];
}

/** What is saved: only the values that were typed. */
export interface AloneChange {
  accounts?: { key: string; keepFiveHour?: number; keepWeek?: number }[];
  questionWaitMinutes?: number;
  maxTickets?: number;
  mayDecide?: MayDecide;
  morningNote?: string;
}
