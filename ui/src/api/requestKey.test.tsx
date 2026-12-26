// @vitest-environment jsdom
import { QueryClient, QueryClientProvider, type useMutation } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { client } from './client';
import { useDuplicatePage } from './docs';
import { useCreateTickets } from './docsAiCare';
import { useCreateTestTicket } from './ideas';
import { keyUsed, newRequestKey, sendKeyed, type KeyHolder } from './requestKey';

/** No answer at all: the create may have been made. */
const lost = () => Object.assign(new Error('Network Error'), { request: {} });
const refusal = (data: object) => Object.assign(new Error('409'), { response: { status: 409, data } });

afterEach(() => vi.restoreAllMocks());

describe('sendKeyed', () => {
  it('keeps the key until the server answers, then takes a new one', async () => {
    const holder: KeyHolder = { current: null };
    const keys: string[] = [];
    const send = (fail: boolean) =>
      sendKeyed(holder, async (key) => {
        keys.push(key);
        if (fail) throw lost();
      });
    await expect(send(true)).rejects.toThrow('Network Error');
    await expect(send(true)).rejects.toThrow('Network Error');
    await send(false);
    await send(false);
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).toBe(keys[0]);
    expect(keys[3]).not.toBe(keys[0]);
  });

  it('takes a new key once the server says this one made something else', async () => {
    const holder: KeyHolder = { current: null };
    const used = refusal({ detail: { code: 'request_key_used', ticket_id: 'KAN-9' } });
    await expect(sendKeyed(holder, () => Promise.reject(used))).rejects.toBe(used);
    expect(holder.current).toBeNull();
  });

  it('keeps the key while the first create is still running', async () => {
    const holder: KeyHolder = { current: null };
    const running = refusal({ detail: 'still being created', code: 'request_in_progress' });
    await expect(sendKeyed(holder, () => Promise.reject(running))).rejects.toBe(running);
    expect(holder.current).not.toBeNull();
  });

  it('reads the refusal in both shapes the server uses', () => {
    expect(keyUsed(refusal({ detail: { code: 'request_key_used', ticket_id: 'KAN-9' } }))?.ticket_id).toBe('KAN-9');
    expect(keyUsed(refusal({ detail: 'made before', code: 'request_key_used' }))).not.toBeNull();
    expect(keyUsed(refusal({ detail: 'already has a test' }))).toBeNull();
    expect(keyUsed(lost())).toBeNull();
  });

  it('draws keys that differ', () => {
    expect(newRequestKey()).toMatch(/^[0-9a-f]{32}$/);
    expect(newRequestKey()).not.toBe(newRequestKey());
  });
});

/** The creates behind a button that stays after a failure, as [name, hook, what it is given]. */
const HOOKS: [string, () => ReturnType<typeof useMutation<unknown, Error, never>>, unknown][] = [
  ['copy of a page', () => useDuplicatePage('p1') as never, { pageId: 'pg', includeChildren: false }],
  ['test ticket', () => useCreateTestTicket() as never, { id: 'i', assumptionId: 'a' }],
  ['tickets from a page', () => useCreateTickets('pg') as never, { drafts: [], replaceText: false, link: false }],
];

describe.each(HOOKS)('%s', (_name, hook, input) => {
  it('is sent again under the same key after a lost answer, and under a new one after an answer', async () => {
    const post = vi.spyOn(client, 'post').mockRejectedValueOnce(lost()).mockResolvedValue({ data: {} });
    const qc = new QueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={qc}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(hook, { wrapper });
    const press = () => result.current.mutateAsync(input as never);

    // a rejection that leaves act() leaves React's act scope open for the next test
    await act(async () => {
      await expect(press()).rejects.toThrow('Network Error');
    });
    await act(async () => {
      await press();
    });
    await act(async () => {
      await press();
    });

    const keys = post.mock.calls.map((call) => (call[1] as { requestKey?: string }).requestKey);
    expect(keys[0]).toBeTruthy();
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
  });
});
