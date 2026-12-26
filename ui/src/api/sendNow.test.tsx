// @vitest-environment jsdom
import { QueryClient, QueryClientProvider, onlineManager, useMutation } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { client } from './client';
import { useCreatePage, useDuplicatePage } from './docs';
import { useCreateTickets } from './docsAiCare';
import {
  useCreateIdea,
  useCreateTestTicket,
  useMergeIdea,
  useMoveIdea,
  useParkMany,
  usePromoteIdea,
  useSetIdeaProject,
} from './ideas';
import { useAddMember } from './members';
import { useCreateProject } from './projects';
import { useCreateTicket } from './tickets';

/** Every create, and every action of a dialog that has a Cancel, as [name, hook, what it is given]. */
const HOOKS: [string, () => ReturnType<typeof useMutation<unknown, Error, never>>, unknown][] = [
  ['ticket', () => useCreateTicket('p1') as never, { title: 'A' }],
  ['project', () => useCreateProject() as never, { name: 'A', prefix: 'A', color: '#000000' }],
  ['member', () => useAddMember('p1') as never, { name: 'A' }],
  ['docs page', () => useCreatePage('p1') as never, { title: 'A' }],
  ['copy of a page', () => useDuplicatePage('p1') as never, { pageId: 'pg', includeChildren: false }],
  ['test ticket', () => useCreateTestTicket() as never, { id: 'i', assumptionId: 'a' }],
  ['tickets from a page', () => useCreateTickets('pg') as never, { drafts: [], replaceText: false, link: false }],
  ['idea', () => useCreateIdea() as never, { title: 'A' }],
  ['idea stage', () => useMoveIdea() as never, { id: 'i', to: 'parked' }],
  ['park many', () => useParkMany() as never, { ids: ['i'], parkUntil: '2027-01-01' }],
  ['merge', () => useMergeIdea() as never, { id: 'i', intoId: 'j' }],
  ['idea project', () => useSetIdeaProject() as never, { id: 'i', projectId: null }],
  ['promote', () => usePromoteIdea() as never, { id: 'i' }],
];

describe('a create or a dialog action while the browser says it is offline', () => {
  beforeEach(() => onlineManager.setOnline(false));
  afterEach(() => {
    onlineManager.setOnline(true);
    vi.restoreAllMocks();
  });

  it.each(HOOKS)('%s is sent at once and never again on reconnect', async (_name, hook, input) => {
    const sent = vi.fn().mockRejectedValue(new Error('Network Error'));
    vi.spyOn(client, 'post').mockImplementation(sent);
    vi.spyOn(client, 'put').mockImplementation(sent);
    const qc = new QueryClient();
    qc.mount();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={qc}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(hook, { wrapper });

    await act(async () => {
      await expect(result.current.mutateAsync(input as never)).rejects.toThrow('Network Error');
    });
    expect(sent).toHaveBeenCalledTimes(1);

    await act(async () => {
      onlineManager.setOnline(true);
      await qc.resumePausedMutations();
    });
    expect(sent).toHaveBeenCalledTimes(1);
    qc.unmount();
  });
});
