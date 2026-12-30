/** The one line of the Layouts menu that suggests a layout: by rules only, so it costs nothing and moves nothing. */
import type { Layout } from '../settings';
import type { HomeSnapshot } from '../types';

export interface Suggestion {
  layout: Layout;
  why: string;
}

/** From this hour on the day is over. */
const EVENING = 19;

function counted(n: number, one: string): string {
  const noun = n === 1 ? one : `${one}s`;
  return `${n.toLocaleString('en-US')} ${noun}`;
}

/** The tickets a team or an outside AI works on now. */
export function atWork(snapshot: HomeSnapshot): number {
  return snapshot.columns.flatMap((c) => c.tickets).filter((t) => t.worker?.state === 'work').length;
}

/** "3 questions and 2 reviews wait for you." */
function waitWords(questions: number, reviews: number): string {
  const rest = reviews ? ` and ${counted(reviews, 'review')}` : '';
  return `${counted(questions, 'question')}${rest} wait for you.`;
}

/**
 * What to suggest now; `null` when no rule applies.
 * @param hour - The local hour, 0 to 23.
 * @param shared - The desktop app says the screen is shared.
 */
export function suggestionOf(snapshot: HomeSnapshot | null, hour: number, shared: boolean): Suggestion | null {
  if (!snapshot) return null;
  const questions = snapshot.questions?.length ?? 0;
  const reviews = snapshot.reviews?.length ?? 0;
  if (questions > 2) return { layout: 'turn', why: waitWords(questions, reviews) };
  const working = atWork(snapshot);
  const busy = counted(working, 'ticket');
  if (working >= 3) return { layout: 'board', why: `${busy} are being worked on.` };
  if (shared) return { layout: 'picture', why: 'The screen is shared.' };
  if (hour >= EVENING) return { layout: 'picture', why: 'It is after 19:00.' };
  if (!questions && !reviews) return { layout: 'picture', why: 'Nothing is waiting for your answer.' };
  return null;
}

/** No line for the layout that is on screen already. */
export const otherThan = (current: Layout, suggestion: Suggestion | null): Suggestion | null =>
  suggestion?.layout === current ? null : suggestion;
