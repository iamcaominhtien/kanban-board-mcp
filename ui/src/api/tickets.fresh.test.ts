import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import type { Ticket } from '../types';
import { putTicketInLists, ticketKeys } from './tickets';

const ticket = (id: string, description: string, updatedAt: string) =>
  ({ id, projectId: 'p1', description, updatedAt }) as Ticket;

describe('a ticket put into the board’s cached lists', () => {
  const lists = () => {
    const client = new QueryClient();
    const held = [ticket('A-1', 'old', '2026-01-01T00:00:00'), ticket('A-2', 'other', '2026-01-01T00:00:00')];
    client.setQueryData([...ticketKeys.all('p1'), undefined], held);
    client.setQueryData([...ticketKeys.all('p1'), { q: 'o' }], held);
    client.setQueryData([...ticketKeys.all('p2'), undefined], held);
    return client;
  };
  const read = (client: QueryClient, project: string, params?: object) =>
    client.getQueryData<Ticket[]>([...ticketKeys.all(project), params])!.map((t) => t.description);

  it('takes the place of the older one in every list of its project', () => {
    const client = lists();
    putTicketInLists(client, ticket('A-1', 'new', '2026-01-02T00:00:00'));
    expect(read(client, 'p1')).toEqual(['new', 'other']);
    expect(read(client, 'p1', { q: 'o' })).toEqual(['new', 'other']);
    expect(read(client, 'p2')).toEqual(['old', 'other']);
  });

  it('leaves a list that holds a newer one, and one that holds none', () => {
    const client = lists();
    putTicketInLists(client, ticket('A-1', 'stale', '2025-12-31T00:00:00'));
    putTicketInLists(client, ticket('A-9', 'unknown', '2026-02-01T00:00:00'));
    expect(read(client, 'p1')).toEqual(['old', 'other']);
  });
});
