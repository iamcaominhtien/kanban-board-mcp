import { useMemo, useState } from 'react';
import { useQueries } from '@tanstack/react-query';
import { client } from '../../api/client';
import { docsKeys } from '../../api/docs';
import { useProjects } from '../../api/projects';
import type { DocsTreeNode } from '../../types/docs';
import { relativeTime } from '../../utils/relativeTime';
import { openInNewWindow, openInWorkspaceTab } from './workspaceWindow';
import styles from './WorkspaceDirectory.module.css';

export type DocsGroupBy = 'project' | 'status' | 'recent';

export interface DocDirectoryItem {
  id: string;
  title: string;
  status: string;
  updatedAt: string;
  projectId: string;
  projectName: string;
  projectPrefix: string;
  projectColor: string;
  parentTitle?: string;
}

interface Props {
  initialProjectId?: string;
  onOpenDoc: (item: DocDirectoryItem) => void;
  onOpenInTab?: (item: DocDirectoryItem) => void;
  compact?: boolean;
}

function flattenTree(
  nodes: DocsTreeNode[],
  proj: { id: string; name: string; prefix: string; color: string },
): DocDirectoryItem[] {
  const byId = new Map(nodes.map((n) => [n.id, n.title]));
  return nodes.map((n) => ({
    id: n.id,
    title: n.title,
    status: n.status,
    updatedAt: n.updatedAt,
    projectId: proj.id,
    projectName: proj.name,
    projectPrefix: proj.prefix,
    projectColor: proj.color,
    parentTitle: n.parentId ? byId.get(n.parentId) : undefined,
  }));
}

/**
 * Browsable directory of Docs across all projects (or one project), with search, grouping by Project / Status / Recent,
 * and quick actions to open in-place, as a tab in a Workspace window, or in a brand-new independent window.
 */
export function DocsDirectory({ initialProjectId = '', onOpenDoc, onOpenInTab, compact = false }: Props) {
  const [projectFilter, setProjectFilter] = useState(initialProjectId);
  const [groupBy, setGroupBy] = useState<DocsGroupBy>('project');
  const [q, setQ] = useState('');

  const projectsQ = useProjects();
  const projects = useMemo(() => projectsQ.data ?? [], [projectsQ.data]);
  const targetProjects = useMemo(
    () => (projectFilter ? projects.filter((p) => p.id === projectFilter) : projects),
    [projects, projectFilter],
  );

  const treeQueries = useQueries({
    queries: targetProjects.map((p) => ({
      queryKey: docsKeys.tree(p.id),
      queryFn: async () => (await client.get<DocsTreeNode[]>(`/projects/${p.id}/docs/tree`)).data,
    })),
  });

  const isLoading = projectsQ.isLoading || treeQueries.some((tq) => tq.isLoading);

  const allDocs = useMemo(() => {
    const out: DocDirectoryItem[] = [];
    targetProjects.forEach((p, idx) => {
      const nodes = treeQueries[idx]?.data;
      if (nodes?.length) out.push(...flattenTree(nodes, p));
    });
    out.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
    return out;
  }, [targetProjects, treeQueries]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return allDocs;
    return allDocs.filter(
      (d) =>
        d.title.toLowerCase().includes(needle) ||
        d.projectName.toLowerCase().includes(needle) ||
        d.projectPrefix.toLowerCase().includes(needle) ||
        (d.parentTitle ?? '').toLowerCase().includes(needle),
    );
  }, [allDocs, q]);

  const groups = useMemo(() => {
    if (groupBy === 'recent') {
      return [{ key: 'recent', label: 'Recently updated', color: undefined as string | undefined, items: filtered }];
    }
    const map = new Map<string, { key: string; label: string; color?: string; items: DocDirectoryItem[] }>();
    for (const d of filtered) {
      const key = groupBy === 'project' ? d.projectId : d.status;
      const label =
        groupBy === 'project'
          ? `${d.projectPrefix} · ${d.projectName}`
          : d.status === 'published'
            ? 'Published'
            : 'Drafts';
      const color = groupBy === 'project' ? d.projectColor : undefined;
      const existing = map.get(key);
      if (existing) existing.items.push(d);
      else map.set(key, { key, label, color, items: [d] });
    }
    return [...map.values()];
  }, [filtered, groupBy]);

  const handleOpenTab = (item: DocDirectoryItem) => {
    if (onOpenInTab) {
      onOpenInTab(item);
      return;
    }
    void openInWorkspaceTab({ kind: 'doc', projectId: item.projectId, pageId: item.id, title: item.title });
  };

  return (
    <div className={styles.root} data-testid="docs-directory">
      <div className={styles.bar}>
        {!compact && (
          <h2 className={styles.heading}>
            Docs
            <span className={styles.countPill}>{filtered.length}</span>
          </h2>
        )}
        <input
          type="search"
          className={styles.search}
          placeholder="Search docs pages…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <select
          className={styles.select}
          aria-label="Filter docs by project"
          value={projectFilter}
          onChange={(e) => setProjectFilter(e.target.value)}
        >
          <option value="">All projects</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.prefix} · {p.name}
            </option>
          ))}
        </select>
        <div className={styles.groupBar} role="group" aria-label="Group docs by">
          {(
            [
              ['project', 'Project'],
              ['status', 'Status'],
              ['recent', 'Recent'],
            ] as [DocsGroupBy, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`${styles.groupBtn} ${groupBy === id ? styles.groupBtnOn : ''}`}
              aria-pressed={groupBy === id}
              onClick={() => setGroupBy(id)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className={styles.body}>
        {isLoading ? (
          <div className={styles.empty}>Loading docs…</div>
        ) : !filtered.length ? (
          <div className={styles.empty}>
            <b>No docs pages found</b>
            {q ? 'Try a different search term.' : 'Create a page in Docs to see it here.'}
          </div>
        ) : (
          groups.map((g) => (
            <section key={g.key} className={styles.group}>
              <div className={styles.groupHead}>
                {g.color && <span className={styles.projDot} style={{ background: g.color }} />}
                <span>{g.label}</span>
                <span className={styles.countPill}>{g.items.length}</span>
              </div>
              <div className={styles.grid}>
                {g.items.map((item) => (
                  <article key={item.id} className={styles.card}>
                    <div className={styles.cardTop} onClick={() => onOpenDoc(item)}>
                      <div className={styles.cardTitle}>{item.title}</div>
                    </div>
                    <div className={styles.meta}>
                      <span className={styles.badge}>
                        <span
                          className={styles.projDot}
                          style={{ background: item.projectColor, width: 7, height: 7 }}
                        />
                        {item.projectPrefix}
                      </span>
                      <span className={`${styles.badge} ${styles.badgeDoc}`}>{item.status}</span>
                      {item.parentTitle && (
                        <span className={styles.ownerLabel} title={item.parentTitle}>
                          in {item.parentTitle}
                        </span>
                      )}
                    </div>
                    <div className={styles.meta}>
                      <span>{relativeTime(item.updatedAt)}</span>
                    </div>
                    <div className={styles.actions}>
                      <button
                        type="button"
                        className={`${styles.actBtn} ${styles.actPrimary}`}
                        onClick={() => onOpenDoc(item)}
                      >
                        Open
                      </button>
                      <button
                        type="button"
                        className={styles.actBtn}
                        onClick={() => handleOpenTab(item)}
                        title="Open as a tab in a Workspace window"
                      >
                        + Tab
                      </button>
                      <button
                        type="button"
                        className={styles.actBtn}
                        onClick={() =>
                          openInNewWindow({
                            kind: 'doc',
                            projectId: item.projectId,
                            pageId: item.id,
                            title: item.title,
                          })
                        }
                        title="Open in a separate window"
                      >
                        ↗ Window
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          ))
        )}
      </div>
    </div>
  );
}
