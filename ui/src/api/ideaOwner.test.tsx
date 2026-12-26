// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { client } from './client';
import { ideaKeys, useEditIdeaPage } from './ideas';

const refusal = (code: string) => ({ response: { status: 403, data: { detail: { code, message: 'no' } } } });

describe('a refused change of an idea page', () => {
  afterEach(() => vi.restoreAllMocks());

  async function refusedWith(code: string) {
    vi.spyOn(client, 'patch').mockRejectedValue(refusal(code));
    const qc = new QueryClient();
    const invalidate = vi.spyOn(qc, 'invalidateQueries');
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={qc}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useEditIdeaPage(), { wrapper });
    await act(() => result.current.mutateAsync({ id: 'IDEA-1', owner: 'Mia' }).catch(() => {}));
    return invalidate;
  }

  it('reads the ideas again when the Owner was not this person’s to change, so the field goes off', async () => {
    expect(await refusedWith('owner_only')).toHaveBeenCalledWith({ queryKey: ideaKeys.all });
  });

  it('leaves them as they are for another refusal', async () => {
    expect(await refusedWith('read_only')).not.toHaveBeenCalled();
  });
});
