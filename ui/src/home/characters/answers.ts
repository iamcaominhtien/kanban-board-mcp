/**
 * Says when the board answered "not changed": such an answer draws nothing, yet it is a reading for what waits for one
 * (a sheet that failed, the first reading after Home stood still).
 */
export class Answers {
  private readonly waiting = new Set<() => void>();

  /** Calls `tell` at every such answer until the returned function is called. */
  subscribe = (tell: () => void): (() => void) => {
    this.waiting.add(tell);
    return () => this.waiting.delete(tell);
  };

  /** An answer said "not changed". */
  unchanged(): void {
    for (const tell of new Set(this.waiting)) tell();
  }
}
