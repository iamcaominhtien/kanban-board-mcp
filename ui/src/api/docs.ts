import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';
import camelcaseKeys from 'camelcase-keys';
import { client } from './client';
import { sendKeyed } from './requestKey';
import { SEND_NOW } from './sendNow';
import type {
  DocsBacklinks,
  DocsDeletedEntry,
  DocsDiff,
  DocsErrorDetail,
  DocsLinkTargets,
  DocsPage,
  DocsRefRequest,
  DocsRefResult,
  DocsTemplate,
  DocsTicketDoc,
  DocsTreeNode,
  DocsVersionDetail,
  DocsVersionSummary,
  RichDoc,
} from '../types/docs';

/** Request keys that hold rich JSON: sent as they are (the client snake_cases every other key). */
const RAW_CONTENT = { rawKeys: ['content'] } as const;

/** The `{code, message, ...}` body of a failed docs request, if there is one. */
export function docsErrorDetail(err: unknown): (DocsErrorDetail & { status?: number }) | null {
  const e = err as { response?: { status?: number; data?: { detail?: unknown } } };
  const detail = e?.response?.data?.detail;
  if (detail && typeof detail === 'object' && 'code' in detail) {
    // error bodies skip the client's response interceptor, so camelCase them here
    return { ...camelcaseKeys(detail as Record<string, unknown>), status: e.response?.status } as DocsErrorDetail & {
      status?: number;
    };
  }
  return null;
}

export const docsKeys = {
  tree: (projectId: string) => ['docs', 'tree', projectId] as const,
  page: (pageId: string) => ['docs', 'page', pageId] as const,
  seen: (pageId: string) => ['docs', 'seen', pageId] as const,
  versions: (pageId: string) => ['docs', 'versions', pageId] as const,
  diff: (pageId: string, a: number, b: number) => ['docs', 'diff', pageId, a, b] as const,
  backlinks: (pageId: string) => ['docs', 'backlinks', pageId] as const,
  recycle: (projectId: string) => ['docs', 'recycle', projectId] as const,
  templates: ['docs', 'templates'] as const,
  ticketDocs: (ticketId: string) => ['docs', 'ticket', ticketId] as const,
  resolve: (projectId: string, refs: DocsRefRequest[], fromTicket = false) =>
    ['docs', 'resolve', projectId, refs, fromTicket] as const,
};

/** Query a project's page tree. */
export function useDocsTree(projectId: string) {
  return useQuery({
    queryKey: docsKeys.tree(projectId),
    queryFn: async () => (await client.get<DocsTreeNode[]>(`/projects/${projectId}/docs/tree`)).data,
    enabled: !!projectId,
  });
}

/** Query what a link can point at in a page: its headings and the blocks worth linking (disabled while null). */
export function useDocsLinkTargets(pageId: string | null) {
  return useQuery({
    queryKey: ['docs', 'link-targets', pageId ?? ''] as const,
    queryFn: async () => (await client.get<DocsLinkTargets>(`/docs/pages/${pageId}/link-targets`)).data,
    enabled: !!pageId,
    staleTime: 30_000,
  });
}

/** Query one page (disabled while `pageId` is null). */
export function useDocsPage(pageId: string | null) {
  return useQuery({
    queryKey: docsKeys.page(pageId ?? ''),
    queryFn: async () => (await client.get<DocsPage>(`/docs/pages/${pageId}`)).data,
    // a page this window just deleted is not asked for again: a view that mounts in the moment before the page closes
    // would only get 410 (or 404 once it is deleted forever)
    enabled: !!pageId && !goneHere.has(pageId),
    retry: (count, err) => (docsErrorDetail(err) ? false : count < 2),
  });
}

/**
 * Pages deleted in this window (with their sub-pages), until one is restored: their queries are not run again.
 * Exported for the tests.
 */
export const goneHere = new Set<string>();

/** Query the page templates. */
export function useDocsTemplates() {
  return useQuery({
    queryKey: docsKeys.templates,
    queryFn: async () => (await client.get<DocsTemplate[]>('/docs/templates')).data,
    staleTime: Infinity,
  });
}

/** Query who follows a project's Docs space (not counting you). */
export function useDocsFollowers(projectId: string) {
  return useQuery({
    queryKey: ['docs', 'followers', projectId] as const,
    queryFn: async () =>
      (
        await client.get<{ following: boolean; count: number; names: string[] }>(
          `/projects/${projectId}/docs/followers`,
        )
      ).data,
    enabled: !!projectId,
  });
}

/** Query the version of a page you last viewed (`null` = never). */
export function useDocsSeen(pageId: string | null) {
  return useQuery({
    queryKey: docsKeys.seen(pageId ?? ''),
    queryFn: async () => (await client.get<{ version: number | null }>(`/docs/pages/${pageId}/seen`)).data.version,
    enabled: !!pageId,
    staleTime: Infinity,
  });
}

/** Returns a function that records the latest version of a page you have seen (also after your own publish). */
export function useMarkDocsSeen() {
  const qc = useQueryClient();
  return (pageId: string, version: number) => {
    qc.setQueryData(docsKeys.seen(pageId), version);
    client.put(`/docs/pages/${pageId}/seen`, { version }).catch(() => undefined);
  };
}

/**
 * Query the diff of each given version against the one before it, in the same order.
 * @param pageId - Page the versions belong to.
 * @param versions - Version numbers (1 and up) to diff against their predecessor.
 */
export function useDocsStepDiffs(pageId: string | null, versions: number[]) {
  return useQueries({
    queries: versions.map((v) => ({
      queryKey: docsKeys.diff(pageId ?? '', v - 1, v),
      queryFn: async () => (await client.get<DocsDiff>(`/docs/pages/${pageId}/versions/${v - 1}/diff/${v}`)).data,
      enabled: !!pageId && v > 1,
    })),
  });
}

/** Query a page's versions. */
export function useDocsVersions(pageId: string | null) {
  return useQuery({
    queryKey: docsKeys.versions(pageId ?? ''),
    queryFn: async () => (await client.get<DocsVersionSummary[]>(`/docs/pages/${pageId}/versions`)).data,
    enabled: !!pageId,
  });
}

/**
 * Query one version of a page.
 * @param pageId - Page to load; disabled while `null`.
 * @param version - Version number; disabled while `null`.
 */
export function useDocsVersion(pageId: string | null, version: number | null) {
  return useQuery({
    queryKey: ['docs', 'version', pageId, version] as const,
    queryFn: async () => (await client.get<DocsVersionDetail>(`/docs/pages/${pageId}/versions/${version}`)).data,
    enabled: !!pageId && version != null,
  });
}

/**
 * Query the diff between two versions.
 * @param pageId - Page to load; disabled while `null`.
 * @param a - Base version number.
 * @param b - Compared version number.
 */
export function useDocsDiff(pageId: string | null, a: number | null, b: number | null) {
  return useQuery({
    queryKey: docsKeys.diff(pageId ?? '', a ?? 0, b ?? 0),
    queryFn: async () => (await client.get<DocsDiff>(`/docs/pages/${pageId}/versions/${a}/diff/${b}`)).data,
    enabled: !!pageId && a != null && b != null,
  });
}

/** Query the pages and tickets that reference a page. */
export function useDocsBacklinks(pageId: string | null) {
  return useQuery({
    queryKey: docsKeys.backlinks(pageId ?? ''),
    queryFn: async () => (await client.get<DocsBacklinks>(`/docs/pages/${pageId}/backlinks`)).data,
    enabled: !!pageId,
  });
}

/** Query a project's Recycle Bin. */
export function useDocsRecycleBin(projectId: string) {
  return useQuery({
    queryKey: docsKeys.recycle(projectId),
    queryFn: async () => (await client.get<DocsDeletedEntry[]>(`/projects/${projectId}/docs/recycle-bin`)).data,
    enabled: !!projectId,
  });
}

/** Query the pages a ticket references or is linked to. */
export function useTicketDocs(ticketId: string) {
  return useQuery({
    queryKey: docsKeys.ticketDocs(ticketId),
    // rows of rich pages name the heading or block they point at (RichDocsLinks H 47)
    queryFn: async () =>
      (await client.get<DocsTicketDoc[]>(`/tickets/${ticketId}/docs`, { params: { blocks: true } })).data,
    enabled: !!ticketId,
  });
}

/**
 * Resolve [[page]] and ticket references from rendered markdown (chips, broken-link state).
 * @param projectId - Project the references belong to.
 * @param refs - References to resolve; disabled while empty.
 * @param fromTicket - The text sits in a ticket, which links by page id: a renamed page's old title still resolves.
 */
export function useResolveRefs(projectId: string, refs: DocsRefRequest[], fromTicket = false) {
  return useQuery({
    queryKey: docsKeys.resolve(projectId, refs, fromTicket),
    queryFn: async () =>
      (await client.post<DocsRefResult[]>(`/projects/${projectId}/docs/resolve`, { refs, fromTicket })).data,
    enabled: !!projectId && refs.length > 0,
  });
}

/** True when a call failed because the project has Docs turned off. */
export function isDocsOff(e: unknown): boolean {
  const detail = (e as { response?: { data?: { detail?: { code?: string } } } } | null)?.response?.data?.detail;
  return detail?.code === 'docs_disabled';
}

/**
 * Finds which keys are tickets, one by one, for a project whose Docs are off and so cannot resolve references. Keys of
 * no ticket are left out. Only the key is returned: unlike a resolved reference, reading a ticket does not ask whether
 * the person belongs to its project, so its title and status are not shown here.
 */
export async function readTickets(projectId: string, keys: string[]): Promise<DocsRefResult[]> {
  // several keys are looked up in one list of the project; only those it lacks are asked one by one
  let listed = new Set<string>();
  if (keys.length > 1) {
    try {
      listed = new Set((await client.get<{ id: string }[]>(`/projects/${projectId}/tickets`)).data.map((t) => t.id));
    } catch {
      // the list may be refused: each key is still asked for
    }
  }
  const found = await Promise.allSettled(
    keys.map(async (key) => (listed.has(key) ? key : (await client.get<{ id: string }>(`/tickets/${key}`)).data.id)),
  );
  return found.flatMap((r) => (r.status === 'fulfilled' ? [{ kind: 'ticket', status: 'ok', key: r.value }] : []));
}

/**
 * Query: the tickets behind some keys that may be of several projects, in the order given; keys of no ticket are left
 * out.
 * @param groups - The keys to look up in each project.
 */
export function useResolveTickets(groups: { projectId: string; keys: string[] }[]): DocsRefResult[] {
  return useQueries({
    queries: groups.map(({ projectId, keys }) => {
      const refs = keys.map((key) => ({ kind: 'ticket' as const, key }));
      return {
        queryKey: docsKeys.resolve(projectId, refs, false),
        queryFn: async () => {
          try {
            return (
              await client.post<DocsRefResult[]>(`/projects/${projectId}/docs/resolve`, { refs, fromTicket: false })
            ).data;
          } catch (e) {
            if (isDocsOff(e)) return readTickets(projectId, keys);
            throw e;
          }
        },
      };
    }),
    combine: (results) =>
      results.flatMap((r) => r.data ?? []).filter((r) => r.kind === 'ticket' && r.status === 'ok' && !!r.key),
  });
}

function useDocsMutation<TVars, TData = unknown>(
  fn: (vars: TVars) => Promise<TData>,
  projectId: string,
  options?: typeof SEND_NOW,
) {
  const qc = useQueryClient();
  return useMutation({
    ...options,
    mutationFn: fn,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['docs'] });
      void qc.invalidateQueries({ queryKey: docsKeys.tree(projectId) });
    },
  });
}

/** Mutation: create a page. */
export function useCreatePage(projectId: string) {
  return useDocsMutation(
    async (v: { title: string; parentId?: string | null; template?: string; markdown?: string }) =>
      (await client.post<DocsPage>(`/projects/${projectId}/docs/pages`, v)).data,
    projectId,
    SEND_NOW,
  );
}

/** Mutation: rename a page. */
export function useRenamePage(projectId: string) {
  return useDocsMutation(
    async (v: { pageId: string; title: string }) =>
      (await client.patch<DocsPage>(`/docs/pages/${v.pageId}`, { title: v.title })).data,
    projectId,
  );
}

/** Mutation: move a page. */
export function useMovePage(projectId: string) {
  return useDocsMutation(
    async (v: { pageId: string; parentId: string | null; beforeId?: string | null; afterId?: string | null }) =>
      (
        await client.post<DocsPage>(`/docs/pages/${v.pageId}/move`, {
          parentId: v.parentId,
          beforeId: v.beforeId ?? null,
          afterId: v.afterId ?? null,
        })
      ).data,
    projectId,
  );
}

/** Mutation: duplicate a page. */
export function useDuplicatePage(projectId: string) {
  // the dialog's own: a press after a lost answer gets the copy that was made, not a second one
  const key = useRef<string | null>(null);
  return useDocsMutation(
    (v: { pageId: string; title?: string; parentId?: string | null; includeChildren: boolean }) =>
      sendKeyed(key, async (requestKey) => {
        const body: Record<string, unknown> = { title: v.title, includeChildren: v.includeChildren, requestKey };
        if (v.parentId !== undefined) body.parentId = v.parentId;
        return (await client.post<DocsPage>(`/docs/pages/${v.pageId}/duplicate`, body)).data;
      }),
    projectId,
    SEND_NOW,
  );
}

/**
 * A page and every page under it in the tree, by id.
 * @param nodes - The project's page tree (flat, each with its parent).
 * @param pageId - The page.
 */
export function withSubPages(nodes: DocsTreeNode[], pageId: string): string[] {
  const out = [pageId];
  for (let i = 0; i < out.length; i++) for (const n of nodes) if (n.parentId === out[i]) out.push(n.id);
  return out;
}

/** Mutation: move a page to the Recycle Bin. */
export function useDeletePage(projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (pageId: string) => {
      // its sub-pages go to the bin with it: read them from the tree before it changes
      const gone = withSubPages(qc.getQueryData<DocsTreeNode[]>(docsKeys.tree(projectId)) ?? [], pageId);
      const out = (await client.delete<{ id: string; deletedPages: number }>(`/docs/pages/${pageId}`)).data;
      for (const id of gone) goneHere.add(id);
      return { ...out, gone };
    },
    // Refresh Docs, except the deleted pages' own queries (sub-pages too): fetched again they only answer 410 (the
    // open page's view and the dialog close right after)
    onSuccess: ({ gone }) => {
      void qc.invalidateQueries({ queryKey: ['docs'], predicate: (q) => !gone.some((id) => q.queryKey.includes(id)) });
      void qc.invalidateQueries({ queryKey: docsKeys.tree(projectId) });
    },
  });
}

/** Mutation: restore a page from the Recycle Bin. */
export function useRestorePage(projectId: string) {
  return useDocsMutation(async (pageId: string) => {
    const out = (
      await client.post<{ id: string; restoredPages: number; movedToTopLevel: boolean }>(
        `/docs/pages/${pageId}/restore`,
      )
    ).data;
    // its sub-pages come back with it: forget every page this window deleted, they are asked for as usual again
    goneHere.clear();
    return out;
  }, projectId);
}

/** Mutation: permanently delete a page. */
export function usePurgePage(projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (pageId: string) => {
      await client.delete(`/docs/pages/${pageId}/purge`);
      goneHere.add(pageId);
    },
    // as after a delete: the page's own queries are not fetched again (they could only answer 404)
    onSuccess: (_, pageId) => {
      void qc.invalidateQueries({ queryKey: ['docs'], predicate: (q) => !q.queryKey.includes(pageId) });
      void qc.invalidateQueries({ queryKey: docsKeys.tree(projectId) });
    },
  });
}

/**
 * Mutation: save your draft. `content` (the rich JSON) is what the editor sends; `markdown` is still taken by the
 * server for a caller that only has Markdown. Give one of them.
 */
export function useSaveDraft(projectId: string) {
  return useDocsMutation(
    async (v: {
      pageId: string;
      content?: RichDoc;
      markdown?: string;
      title?: string;
      baseVersion?: number;
      /** The `updatedAt` of the draft this save is made on top of (null: none known): an older one is refused. */
      baseDraftAt?: string | null;
    }) =>
      (
        await client.put<DocsPage>(
          `/docs/pages/${v.pageId}/draft`,
          {
            ...(v.content !== undefined ? { content: v.content } : { markdown: v.markdown }),
            title: v.title,
            baseVersion: v.baseVersion,
            baseDraftAt: v.baseDraftAt,
          },
          RAW_CONTENT,
        )
      ).data,
    projectId,
  );
}

/** Mutation: discard your draft. */
export function useDiscardDraft(projectId: string) {
  return useDocsMutation(
    async (pageId: string) => (await client.delete<DocsPage>(`/docs/pages/${pageId}/draft`)).data,
    projectId,
  );
}

/**
 * Mutation: publish the draft as a new version. With `content` (rich JSON) or `markdown` the page is published with
 * that text (`content` wins); with neither, the saved draft is.
 */
export function usePublishPage(projectId: string) {
  return useDocsMutation(
    async (v: {
      pageId: string;
      baseVersion: number;
      note?: string;
      content?: RichDoc;
      markdown?: string;
      title?: string;
      notify?: boolean;
      /** As for a draft save: publishing deletes the draft, so it must be the one the caller saw. */
      baseDraftAt?: string | null;
    }) =>
      (
        await client.post<DocsPage>(
          `/docs/pages/${v.pageId}/publish`,
          {
            notify: v.notify ?? false,
            baseVersion: v.baseVersion,
            baseDraftAt: v.baseDraftAt,
            note: v.note,
            ...(v.content !== undefined ? { content: v.content } : { markdown: v.markdown }),
            title: v.title,
          },
          RAW_CONTENT,
        )
      ).data,
    projectId,
  );
}

/**
 * Sends a change of page settings (`PATCH /docs/pages/:id/settings`): the keys are merged into the stored ones and
 * a `null` value removes a key (back to its default). Keys stay camelCase, as the contract names them.
 * @param pageId - The page.
 * @param settings - Keys to change.
 * @returns The page as GET /docs/pages/:id returns it.
 */
export async function patchPageSettings(pageId: string, settings: Record<string, unknown>): Promise<DocsPage> {
  return (await client.patch<DocsPage>(`/docs/pages/${pageId}/settings`, { settings }, { rawKeys: ['settings'] })).data;
}

/** Mutation: restore an old version as a new one. */
export function useRestoreVersion(projectId: string) {
  return useDocsMutation(
    async (v: { pageId: string; version: number; note?: string }) =>
      (
        await client.post<DocsPage>(`/docs/pages/${v.pageId}/versions/${v.version}/restore`, {
          note: v.note,
        })
      ).data,
    projectId,
  );
}
