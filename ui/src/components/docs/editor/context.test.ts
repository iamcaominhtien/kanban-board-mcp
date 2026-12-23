import { beforeEach, describe, expect, it, vi } from 'vitest';

const { post, get } = vi.hoisted(() => ({ post: vi.fn(), get: vi.fn() }));
vi.mock('../../../api/client', () => ({ client: { post, get } }));

import { RefResolver } from './context';

beforeEach(() => {
  post.mockReset();
  post.mockImplementation((url: string, { refs }: { refs: unknown[] }) =>
    url.includes('/gone/') ? Promise.reject(new Error('403')) : Promise.resolve({ data: refs.map(() => ({ url })) }),
  );
});

const ticket = (key: string) => ({ kind: 'ticket' as const, key });

describe('RefResolver', () => {
  it('asks the project of the text about everything', async () => {
    const r = new RefResolver('p1');
    r.get(ticket('KAN-1'));
    r.get(ticket('MOB-1'));
    await vi.waitFor(() => expect(r.get(ticket('MOB-1'))).toEqual({ url: '/projects/p1/docs/resolve' }));
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('asks the project a ticket key belongs to when it is told which; one that refuses does not stop the others', async () => {
    const r = new RefResolver('p1', (key) => ({ MOB: 'p2', OLD: 'gone' })[key.slice(0, 3)]);
    for (const key of ['KAN-1', 'MOB-1', 'OLD-1']) r.get(ticket(key));
    await vi.waitFor(() => expect(r.get(ticket('KAN-1'))).toEqual({ url: '/projects/p1/docs/resolve' }));
    expect(r.get(ticket('MOB-1'))).toEqual({ url: '/projects/p2/docs/resolve' });
    expect(r.get(ticket('OLD-1'))).toBeNull();
    expect(get).not.toHaveBeenCalled();
  });

  it('reads the tickets themselves when their project has Docs turned off', async () => {
    post.mockRejectedValue({ response: { status: 403, data: { detail: { code: 'docs_disabled' } } } });
    get.mockImplementation((url: string) =>
      url === '/tickets/KAN-1'
        ? Promise.resolve({ data: { id: 'KAN-1', title: 'Tokens', status: 'done' } })
        : Promise.reject(new Error('404')),
    );
    const r = new RefResolver('p1', () => 'p1');
    r.get(ticket('KAN-1'));
    r.get(ticket('UTF-8'));
    await vi.waitFor(() =>
      expect(r.get(ticket('KAN-1'))).toEqual({
        kind: 'ticket',
        status: 'ok',
        key: 'KAN-1',
        title: 'Tokens',
        ticketStatus: 'done',
      }),
    );
    expect(r.get(ticket('UTF-8'))).toBeNull();
  });
});
