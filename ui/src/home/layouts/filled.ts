/** The tickets the Ticket widgets of a ready layout show: picked when drawn, never stored. */
import { listed } from '../widgets/cardsOf';
import type { Place } from '../layout';
import type { HomeSnapshot } from '../types';

/** Those a team or an outside AI is at come first. */
function ticketKeys(snapshot: HomeSnapshot | null): string[] {
  const all = listed(snapshot, 'in-progress', 'review');
  const worked = all.filter(({ ticket }) => ticket.worker);
  return [...worked, ...all.filter(({ ticket }) => !ticket.worker)].map(({ card }) => card.key);
}

/** The places with each automatic Ticket given the ticket of now; one there is none for stays, empty. */
export function filled(places: readonly Place[], snapshot: HomeSnapshot | null): Place[] {
  const keys = ticketKeys(snapshot);
  return places.map((place) => (place.auto === undefined ? place : { ...place, ticket: keys[place.auto] ?? '' }));
}
