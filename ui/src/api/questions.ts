import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { AnswerBody, Question } from '../types/questions';
import { client } from './client';

export const questionKeys = {
  all: ['ai', 'questions'] as const,
  open: (projectId: string) => ['ai', 'questions', 'open', projectId] as const,
  ticket: (projectId: string, ticketId: string) => ['ai', 'questions', 'ticket', projectId, ticketId] as const,
};

/**
 * Asks the server for rows and puts the end of "Undo" on this computer's clock. It counts from the moment of asking, so
 * a slow connection never offers an Undo the server no longer takes.
 */
async function rowsOf<T extends Question | Question[]>(ask: Promise<{ data: T }>): Promise<T> {
  const askedAt = Date.now();
  const { data } = await ask;
  const timed = (row: Question): Question =>
    typeof row.undoLeftMs === 'number' ? { ...row, undoEndsAt: askedAt + row.undoLeftMs } : row;
  return (Array.isArray(data) ? data.map(timed) : timed(data)) as T;
}

/** The open questions of a project, the most blocking first. */
export function useOpenQuestions(projectId: string) {
  return useQuery({
    queryKey: questionKeys.open(projectId),
    queryFn: () => rowsOf(client.get<Question[]>(`/projects/${projectId}/questions`)),
    enabled: !!projectId,
  });
}

/**
 * How many open questions wait without a run behind them: the board's own and those of an AI from outside. The count of
 * runs that wait for an answer does not hold them.
 */
export function useAskedWithoutRun(projectId: string): number {
  const { data } = useOpenQuestions(projectId);
  return Array.isArray(data) ? data.filter((q) => !q.runId && q.state === 'open').length : 0;
}

/** Every question of a ticket, in any state: for its comments, its chat and its runs. */
export function useTicketQuestions(projectId: string | null | undefined, ticketId: string | null | undefined) {
  return useQuery({
    queryKey: questionKeys.ticket(projectId ?? '', ticketId ?? ''),
    queryFn: () => rowsOf(client.get<Question[]>(`/projects/${projectId}/questions`, { params: { ticket: ticketId } })),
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
  answer: (id: string, body: AnswerBody) => rowsOf(client.post<Question>(`/questions/${id}/answer`, body)),
  undo: (id: string) => rowsOf(client.post<Question>(`/questions/${id}/undo`)),
  later: (id: string) => rowsOf(client.post<Question>(`/questions/${id}/later`)),
};

/** Keep a returned row and read the runs and tickets again. */
export function useQuestionRows() {
  const qc = useQueryClient();
  return {
    keep: (row: Question) => keepRow(qc, row),
    refresh: () => void readQuestionsAgain(qc),
  };
}
