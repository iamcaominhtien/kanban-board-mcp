/** The answers to "Which ticket?" and "Which column?": those that are not on Home yet. */
import type { Place } from '../layout';
import type { HomeSnapshot } from '../types';
import { COLUMN_CHOICES } from './catalog';

/** How many tickets "Which ticket?" offers at most. */
const TICKETS_ASKED = 5;

export interface Choice {
  words: string;
  about: Pick<Place, 'ticket' | 'column' | 'columnName'>;
}

/** The tickets or columns that can still be asked for; empty when every one is on Home. */
export function choicesFor(
  id: 'ticket' | 'one_column',
  snapshot: HomeSnapshot | null,
  places: readonly Place[],
): Choice[] {
  const taken = new Set(places.filter((p) => p.id === id).map((p) => p.ticket ?? p.column));
  if (id === 'ticket') {
    const inProgress = snapshot?.columns.find((c) => c.status === 'in-progress')?.tickets ?? [];
    return inProgress
      .filter((t) => !taken.has(t.key))
      .slice(0, TICKETS_ASKED)
      .map((t) => ({ words: `${t.key} ${t.title}`, about: { ticket: t.key } }));
  }
  return COLUMN_CHOICES.filter(([status]) => !taken.has(status)).map(([status, name]) => ({
    words: name,
    about: { column: status, columnName: name },
  }));
}
