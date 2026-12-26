// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { client } from './client';
import { useSimilar } from './ideas';

afterEach(() => vi.restoreAllMocks());

describe('useSimilar', () => {
  it('searches for a title of three letters, such as a Doc called "Log"', async () => {
    const get = vi.spyOn(client, 'get').mockResolvedValue({ data: [] } as never);
    const cache = new QueryClient();
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client: cache }, children);
    renderHook(() => useSimilar('Lo'), { wrapper });
    renderHook(() => useSimilar('Log'), { wrapper });
    await waitFor(() => expect(get).toHaveBeenCalled());
    expect(get.mock.calls.map((c) => (c[1] as { params: { text: string } }).params.text)).toEqual(['Log']);
  });
});
