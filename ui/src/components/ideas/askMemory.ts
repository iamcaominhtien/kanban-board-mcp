/**
 * The Ask conversation that was left by opening one of its sources, kept until the person is back, so that they find
 * the answers where they were.
 */
export const LEFT_ASK_EVENT = 'ideas:left-ask';

let left: { key: string; turns: unknown[] } | null = null;

/** A source of an answer was opened: keep the conversation of this scope, and the app offers the way back. */
export function leaveAsk(key: string, turns: unknown[]) {
  left = { key, turns };
  window.dispatchEvent(new CustomEvent(LEFT_ASK_EVENT));
}

/** What the conversation of this scope held when it was left. */
export function rememberedTurns<T>(key: string): T[] {
  return left?.key === key ? (left.turns as T[]) : [];
}

/** Whether the person left from Ask and has not been back. */
export function awayFromAsk(): boolean {
  return left !== null;
}

/** They are back. */
export function backAtAsk() {
  left = null;
}
