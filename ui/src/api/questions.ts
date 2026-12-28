import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { AnswerBody, Question } from '../types/questions';
import { client } from './client';

export const questionKeys = {
  all: ['ai', 'questions'] as const,
  open: (projectId: string) => ['ai', 'questions', 'open', projectId] as const,
  ticket: (projectId: string, ticketId: string) => ['ai', 'questions', 'ticket', projectId, ticketId] as const,
};

/** The open questions of a project, the most blocking first. */
export function useOpenQuestions(projectId: string) {
  return useQuery({
    queryKey: questionKeys.open(projectId),
    queryFn: async () => (await client.get<Question[]>(`/projects/${projectId}/questions`)).data,
    enabled: !!projectId,
  });
}

/** Every question of a ticket, in any state: for its comments, its chat and its runs. */
export function useTicketQuestions(projectId: string | null | undefined, ticketId: string | null | undefined) {
  return useQuery({
    queryKey: questionKeys.ticket(projectId ?? '', ticketId ?? ''),
    queryFn: async () =>
      (await client.get<Question[]>(`/projects/${projectId}/questions`, { params: { ticket: ticketId } })).data,
    enabled: !!projectId && !!ticketId,
  });
}

/** Put a row the server answered with into every list that holds it, so it shows before the refetch. */
export function keepRow(qc: QueryClient, row: Question) {
  qc.setQueriesData<Question[]>({ queryKey: questionKeys.all }, (old) =>
    Array.isArray(old) ? old.map((q) => (q.id === row.id ? row : q)) : old,
  );
}

/**
 * Reads every list of questions again. A list whose first read is still on its way starts over: an invalidation alone
 * waits for that read, which may have left the server before the question was asked, and takes its answer as fresh.
 */
export async function readQuestionsAgain(qc: QueryClient) {
  await qc.cancelQueries({ queryKey: questionKeys.all, predicate: (q) => q.state.data === undefined });
  await qc.invalidateQueries({ queryKey: questionKeys.all });
}

export const questionsApi = {
  answer: async (id: string, body: AnswerBody) => (await client.post<Question>(`/questions/${id}/answer`, body)).data,
  undo: async (id: string) => (await client.post<Question>(`/questions/${id}/undo`)).data,
  later: async (id: string) => (await client.post<Question>(`/questions/${id}/later`)).data,
};

/** Keep a returned row and read the runs and tickets again. */
export function useQuestionRows() {
  const qc = useQueryClient();
  return {
    keep: (row: Question) => keepRow(qc, row),
    refresh: () => void readQuestionsAgain(qc),
  };
}
