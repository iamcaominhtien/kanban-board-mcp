/** An AI from outside the board's teams, as `/api/projects/{id}/outside-ais` gives it. */
export interface OutsideAi {
  id: string;
  label: string;
  clientName: string;
  ticketId: string | null;
  ticketTitle: string | null;
  ticketDeleted: boolean;
  /** The kind of the last thing it did to a ticket; null while it has only read. */
  lastAction: string | null;
  firstSeen: string;
  lastSeen: string;
  /** It called in the last ten minutes. */
  atWork: boolean;
  /** Its open question. */
  questionId: string | null;
}
