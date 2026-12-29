import { useQuery } from '@tanstack/react-query';
import type { Choices } from '../types/aiChosen';
import { client } from './client';

/** Where the choices a ticket is built on are kept. */
export const chosenKey = (ticketId: string) => ['ai', 'chosen', ticketId] as const;

/** The choices the board took by default that a ticket is built on. */
export function useChosen(ticketId: string) {
  return useQuery({
    queryKey: chosenKey(ticketId),
    queryFn: async () => (await client.get<Choices>(`/tickets/${ticketId}/chosen`)).data.choices,
    retry: 1,
  });
}

/** Changes a choice whose ticket has joined its release: a new ticket joins the release. */
export const changeJoined = async (questionId: string, key: string) =>
  (await client.post<{ changeTicket: string }>(`/questions/${questionId}/change-joined`, { key })).data;
