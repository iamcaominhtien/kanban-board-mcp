/**
 * What "Ask about ideas" holds while its panel is not on screen (closed, or left for one of its sources): the
 * conversation and the question not yet sent, per scope, until the page is reloaded.
 */
export const LEFT_ASK_EVENT = 'ideas:left-ask';

let away = false;
const kept = new Map<string, { turns: unknown[]; q: string }>();

/** Keeps the conversation of a scope and the question not yet sent. */
export function keepAsk(key: string, turns: unknown[], q: string) {
  kept.set(key, { turns, q });
}

/** What {@link keepAsk} holds for the scope. */
export function keptAsk<T>(key: string): { turns: T[]; q: string } {
  return (kept.get(key) as { turns: T[]; q: string } | undefined) ?? { turns: [], q: '' };
}

/** A source of an answer was opened: the app offers the way back. */
export function leaveAsk() {
  away = true;
  window.dispatchEvent(new CustomEvent(LEFT_ASK_EVENT));
}

/** Whether the person left from Ask and has not been back. */
export function awayFromAsk(): boolean {
  return away;
}

/** They are back. */
export function backAtAsk() {
  away = false;
}

/** Forgets every conversation (between tests). */
export function forgetAsks() {
  away = false;
  kept.clear();
}
