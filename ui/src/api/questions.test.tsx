// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Question } from '../types/questions';
import { applyAiEvent } from './aiRunCache';
import { client } from './client';
import { questionsApi, useTicketQuestions } from './questions';

const EVENT = '{"type": "ai.question", "ticket_id": "KAN-1"}';
const row = { id: 'q1', text: 'Leave it?' } as Question;

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('the end of Undo', () => {
  it('is counted from the moment of asking, so a slow answer does not offer it too long', async () => {
    vi.useFakeTimers();
    try {
      const askedAt = Date.now();
      vi.spyOn(client, 'post').mockImplementation(
        () => new Promise((done) => setTimeout(() => done({ data: { ...row, undoLeftMs: 9900 } } as never), 3000)),
      );
      const given = questionsApi.answer('q1', { key: 'leave' });
      await vi.advanceTimersByTimeAsync(3000);
      expect((await given).undoEndsAt).toBe(askedAt + 9900);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('the questions of a ticket', () => {
  it('shows a question asked while the first read is still on its way', async () => {
    const answers: ((rows: Question[]) => void)[] = [];
    vi.spyOn(client, 'get').mockImplementation(
      () => new Promise((done) => answers.push((data) => done({ data } as never))),
    );
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={qc}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useTicketQuestions('p1', 'KAN-1'), { wrapper });
    await waitFor(() => expect(answers).toHaveLength(1));

    // the server read its list before the question was asked; the event is faster than that answer
    act(() => void applyAiEvent(qc, EVENT));
    await act(async () => answers[0]([]));
    await waitFor(() => expect(answers).toHaveLength(2));
    await act(async () => answers[1]([row]));
    await waitFor(() => expect(result.current.data).toEqual([row]));
  });
});
