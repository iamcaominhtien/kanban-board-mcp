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
const open = new Set<{ key: string; hear: (turn: { id: number }) => void }>();

/** Keeps the conversation of a scope and the question not yet sent. */
export function keepAsk(key: string, turns: unknown[], q: string, made: Record<string, string>) {
  kept.set(key, { turns, q, made });
}

/** What {@link keepAsk} holds for the scope. */
export function keptAsk<T>(key: string): { turns: T[]; q: string; made: Record<string, string> } {
  return (kept.get(key) as (Kept & { turns: T[] }) | undefined) ?? { turns: [], q: '', made: {} };
}

/**
 * An answer takes the place of its waiting question, also when the panel that asked has been closed: the memory
 * holds it, and a panel of the scope that was opened in the meantime hears it.
 */
export function answerKept(key: string, turn: { id: number }) {
  const at = kept.get(key);
  if (at) at.turns = at.turns.map((t) => ((t as { id: number }).id === turn.id ? turn : t));
  open.forEach((panel) => panel.key === key && panel.hear(turn));
}

/** Calls `hear` for every {@link answerKept} of the scope until the returned function is called. */
export function hearAnswers<T>(key: string, hear: (turn: T) => void): () => void {
  const panel = { key, hear: hear as (turn: { id: number }) => void };
  open.add(panel);
  return () => void open.delete(panel);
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
