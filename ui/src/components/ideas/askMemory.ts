/**
 * What "Ask about ideas" holds while its panel is not on screen (closed, or left for one of its sources): the
 * conversation and the question not yet sent, per scope, until the page is reloaded.
 */
export const LEFT_ASK_EVENT = 'ideas:left-ask';

let away = false;
interface Kept {
  turns: unknown[];
  q: string;
  /** The test tickets made from the answers, by assumption. */
  made: Record<string, string>;
}

const kept = new Map<string, Kept>();

/** Keeps the conversation of a scope and the question not yet sent. */
export function keepAsk(key: string, turns: unknown[], q: string, made: Record<string, string>) {
  kept.set(key, { turns, q, made });
}

/** What {@link keepAsk} holds for the scope. */
export function keptAsk<T>(key: string): { turns: T[]; q: string; made: Record<string, string> } {
  return (kept.get(key) as (Kept & { turns: T[] }) | undefined) ?? { turns: [], q: '', made: {} };
}

/** An answer that came after its panel was closed takes the place of the question that was left waiting. */
export function answerKept(key: string, turn: { id: number }) {
  const at = kept.get(key);
  if (at) at.turns = at.turns.map((t) => ((t as { id: number }).id === turn.id ? turn : t));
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
