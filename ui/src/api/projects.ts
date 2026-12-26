import { useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { client } from './client';
import { SEND_NOW } from './sendNow';
import type { DocsEditPolicy, Project } from '../types/ticket';

/** A first-load request that takes longer than this is abandoned and the error state is shown. */
export const LIST_TIMEOUT_MS = 15000;

/** Fetch all projects. */
export async function listProjects(): Promise<Project[]> {
  const res = await client.get<Project[]>('/projects', { timeout: LIST_TIMEOUT_MS });
  return res.data;
}

/** Fetch one project. */
export async function getProject(id: string): Promise<Project> {
  const res = await client.get<Project>(`/projects/${id}`);
  return res.data;
}

/** Create a project. */
export async function createProject(data: { name: string; prefix: string; color: string }): Promise<Project> {
  const res = await client.post<Project>('/projects', data);
  return res.data;
}

/**
 * Update a project.
 * @param id - Project to update.
 * @param data - Fields to change; omitted fields stay as is, nullable fields accept `null` to clear.
 */
export async function updateProject(
  id: string,
  data: {
    name?: string;
    color?: string;
    repo_path?: string | null;
    worktree_template?: string | null;
    worktree_by_default?: boolean;
    docs_enabled?: boolean;
    docs_edit_policy?: DocsEditPolicy;
  },
): Promise<Project> {
  const res = await client.patch<Project>(`/projects/${id}`, data);
  return res.data;
}

/** Delete a project. */
export async function deleteProject(id: string): Promise<void> {
  await client.delete(`/projects/${id}`);
}

export const projectKeys = {
  all: ['projects'] as const,
  detail: (id: string) => ['projects', id] as const,
};

/** Query all projects. */
export function useProjects() {
  return useQuery({
    queryKey: projectKeys.all,
    queryFn: listProjects,
    retry: false, // a failure is shown (with Try again) instead of retrying silently for a long time
  });
}

/**
 * The id of the project of every ticket prefix (`KAN`, `MH`…), or undefined until the projects are loaded.
 * @param enabled - False to leave the projects unasked; the result stays undefined.
 */
export function useProjectsByPrefix(enabled = true): ReadonlyMap<string, string> | undefined {
  const { data } = useQuery({ queryKey: projectKeys.all, queryFn: listProjects, retry: false, enabled });
  return useMemo(() => (data ? new Map(data.map((p) => [p.prefix, p.id])) : undefined), [data]);
}

/**
 * The ticket prefix of every project (`KAN`, `MH`…), or undefined until the projects are loaded.
 * @param enabled - False to leave the projects unasked (a view that may not call the server); the result stays undefined.
 */
export function useProjectPrefixes(enabled = true): ReadonlySet<string> | undefined {
  const { data } = useQuery({ queryKey: projectKeys.all, queryFn: listProjects, retry: false, enabled });
  return useMemo(() => (data ? new Set(data.map((p) => p.prefix)) : undefined), [data]);
}

/** Query one project. */
export function useProject(id: string) {
  return useQuery({
    queryKey: projectKeys.detail(id),
    queryFn: () => getProject(id),
    enabled: !!id,
  });
}

/** Mutation: create a project. */
export function useCreateProject() {
  const queryClient = useQueryClient();
  return useMutation({
    ...SEND_NOW,
    mutationFn: createProject,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: projectKeys.all });
    },
  });
}

/** Mutation: update a project. */
export function useUpdateProject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...data }: { id: string } & Parameters<typeof updateProject>[1]) => updateProject(id, data),
    onSuccess: (_, { id }) => {
      queryClient.invalidateQueries({ queryKey: projectKeys.all });
      queryClient.invalidateQueries({ queryKey: projectKeys.detail(id) });
    },
  });
}

/** Mutation: delete a project. */
export function useDeleteProject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteProject(id),
    onSuccess: (_, id) => {
      queryClient.invalidateQueries({ queryKey: projectKeys.all });
      queryClient.removeQueries({ queryKey: projectKeys.detail(id) });
    },
  });
}
