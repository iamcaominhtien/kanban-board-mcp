import { describe, expect, it } from 'vitest';
import type { Place } from '../layout';
import type { HomeSnapshot } from '../types';
import { choicesFor } from './choices';

const tickets = [1, 2, 3, 4, 5, 6, 7].map((n) => ({ key: `KAN-${n}`, title: 't' }));
const snapshot = { columns: [{ status: 'in-progress', tickets }] } as unknown as HomeSnapshot;
const taken: Place[] = [1, 2, 3, 4, 5].map((n) => ({ id: 'ticket', size: '2x1', col: 0, row: 0, ticket: `KAN-${n}` }));

describe('the answers to "Which ticket?"', () => {
  it('are five tickets in progress that are not on Home yet', () => {
    expect(choicesFor('ticket', snapshot, []).map((c) => c.about.ticket)).toEqual(
      tickets.slice(0, 5).map((t) => t.key),
    );
    expect(choicesFor('ticket', snapshot, taken).map((c) => c.about.ticket)).toEqual(['KAN-6', 'KAN-7']);
  });
});
