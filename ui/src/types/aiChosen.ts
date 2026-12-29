/** "Chosen for you" (issue #498), as the API gives it with its keys camel-cased. */
export interface Choice {
  questionId: string;
  question: string;
  /** The choice taken, in its words. */
  choice: string;
  chosenKey: string;
  options: { key: string; label: string }[];
  /** The ticket the question was asked on, and the tickets that wait for it. */
  on: string;
  builders: string[];
  /** The ticket that is in its release already: the question's own, or one built on it. */
  joinedOn?: string | null;
  /** Its ticket, or one built on it, is in its release, so a change makes a new ticket. */
  joined: boolean;
  /** The release is released: nothing changes it any more. */
  final: boolean;
  canChange: boolean;
  version: string | null;
  /** The pull request of a release that was handed over. */
  prNumber: number | null;
  changeTicket: string | null;
}

export interface Choices {
  choices: Choice[];
}
