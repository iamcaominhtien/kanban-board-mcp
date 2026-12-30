/** Who of those that would move does: the six that changed last, over all of Home (`cast.md`). */
import { MOVERS } from './cast';

export interface Wish {
  changedAt: number;
  /** The ticket's number: among equals the lowest goes first. */
  order: number;
}

/** The characters that would move, and which of them have one of the six places. */
export class Movers {
  private readonly wishes = new Map<string, Wish>();
  private allowed: ReadonlySet<string> = new Set();
  private readonly listeners = new Set<() => void>();

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  has(id: string): boolean {
    return this.allowed.has(id);
  }

  /** `id` would move; the returned function takes the wish back. */
  wish(id: string, wish: Wish): () => void {
    this.wishes.set(id, wish);
    this.pick();
    return () => {
      this.wishes.delete(id);
      this.pick();
    };
  }

  private pick() {
    const first = [...this.wishes]
      .sort(([a, x], [b, y]) => y.changedAt - x.changedAt || x.order - y.order || a.localeCompare(b))
      .slice(0, MOVERS)
      .map(([id]) => id);
    if (first.length === this.allowed.size && first.every((id) => this.allowed.has(id))) return;
    this.allowed = new Set(first);
    for (const listener of this.listeners) listener();
  }
}
