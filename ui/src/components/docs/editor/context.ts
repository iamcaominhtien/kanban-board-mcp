import { createContext, useContext } from 'react';
import type { DocsRefRequest, DocsRefResult } from '../../../types/docs';
import { client } from '../../../api/client';
import { isDocsOff, readTickets } from '../../../api/docs';

export interface TicketLite {
  id: string;
  title: string;
  status: string;
}

export interface EditorEnv {
  projectId: string;
  currentPageId: string;
  resolver: RefResolver;
  onOpenPage?: (pageId: string, anchor?: string | null) => void;
  onOpenTicket?: (ticketId: string) => void;
  /** The text alone on the page it sits in: a drawing's Edit button names its tool. */
  bare?: boolean;
  /** Where a drawing edited here is saved, as its editor's header names it. */
  saveTo?: string;
}

/** Editor environment: reference resolver and open callbacks. */
export const EditorEnvContext = createContext<EditorEnv | null>(null);
/** Return the editor environment, or null outside an editor. */
export const useEditorEnv = () => useContext(EditorEnvContext);

/** Return a stable cache key for a reference request. */
export const refKey = (r: DocsRefRequest) =>
  r.kind === 'page'
    ? `p:${r.title}#${r.anchor ?? ''}${r.pageId ? `@${r.pageId}/${r.blockId ?? ''}` : ''}`
    : `t:${r.key}`;

/** Batches [[page]] / ticket-key resolution for all chips of one editor into single requests. */
export class RefResolver {
  private cache = new Map<string, DocsRefResult | null>();
  private pending = new Map<string, DocsRefRequest>();
  private listeners = new Set<() => void>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private version = 0;

  /**
   * @param projectId - The project references are looked up in.
   * @param ticketProject - The project of a ticket key, for a text that may name tickets of other projects; `projectId`
   *   where it does not know.
   */
  constructor(
    private projectId: string,
    private ticketProject?: (key: string) => string | undefined,
  ) {}

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };

  getVersion = () => this.version;

  get(ref: DocsRefRequest): DocsRefResult | null | undefined {
    const key = refKey(ref);
    if (this.cache.has(key)) return this.cache.get(key);
    if (!this.pending.has(key)) {
      this.pending.set(key, ref);
      if (!this.timer) this.timer = setTimeout(() => void this.flush(), 30);
    }
    return undefined;
  }

  /** Forget everything (e.g. after the page list changed) so chips resolve again. */
  invalidate() {
    this.cache.clear();
    this.version += 1;
    this.listeners.forEach((l) => l());
  }

  private async flush() {
    this.timer = null;
    const refs = [...this.pending.values()];
    this.pending.clear();
    if (!refs.length) return;
    const byProject = new Map<string, DocsRefRequest[]>();
    for (const r of refs) {
      const id = (r.kind === 'ticket' && this.ticketProject?.(r.key)) || this.projectId;
      byProject.set(id, [...(byProject.get(id) ?? []), r]);
    }
    await Promise.all(
      [...byProject].map(async ([id, some]) => {
        try {
          const res = await client.post<DocsRefResult[]>(`/projects/${id}/docs/resolve`, { refs: some });
          some.forEach((r, i) => this.cache.set(refKey(r), res.data[i] ?? null));
        } catch (e) {
          some.forEach((r) => this.cache.set(refKey(r), null));
          if (!this.ticketProject || !isDocsOff(e)) return;
          const keys = some.flatMap((r) => (r.kind === 'ticket' ? [r.key] : []));
          for (const t of await readTickets(id, keys)) this.cache.set(refKey({ kind: 'ticket', key: t.key! }), t);
        }
      }),
    );
    this.version += 1;
    this.listeners.forEach((l) => l());
  }
}
