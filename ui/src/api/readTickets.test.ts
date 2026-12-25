import { afterEach, describe, expect, it, vi } from 'vitest';
import { client } from './client';
import { readTickets } from './docs';

afterEach(() => vi.restoreAllMocks());

describe('readTickets', () => {
  it('asks for the list of the project once, and by key only for what it lacks', async () => {
    const get = vi.spyOn(client, 'get').mockImplementation((async (url: string) => {
      if (url === '/projects/p1/tickets') return { data: [{ id: 'KAN-1' }, { id: 'KAN-2' }] };
      throw new Error('404');
    }) as never);
    const found = await readTickets('p1', ['KAN-1', 'KAN-2', 'KAN-99']);
    expect(found.map((t) => t.key)).toEqual(['KAN-1', 'KAN-2']);
    expect(get.mock.calls.map((c) => c[0])).toEqual(['/projects/p1/tickets', '/tickets/KAN-99']);
  });
});
