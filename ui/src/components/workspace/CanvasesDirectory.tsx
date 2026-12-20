import { useMemo, useState } from 'react';
import { useBrowseCanvases, type BrowseCanvasItem } from '../../api/canvases';
import { useProjects } from '../../api/projects';
import { relativeTime } from '../../utils/relativeTime';
import { openInNewWindow, openInWorkspaceTab } from './workspaceWindow';
import styles from './WorkspaceDirectory.module.css';

export type CanvasGroupBy = 'project' | 'type' | 'ticket' | 'doc' | 'recent';

interface Props {
  /** Pre-selected project filter (empty = All projects). */
  initialProjectId?: string;
  /** Primary click handler: open canvas in-place (editor or active workspace tab). */
  onOpenCanvas: (item: BrowseCanvasItem) => void;
  /** Optional custom "open in tab" handler when embedded inside a WorkspaceWindowApp. */
  onOpenInTab?: (item: BrowseCanvasItem) => void;
  /** Compact mode when shown inside the Workspace window "+" New Tab picker. */
  compact?: boolean;
}

const OWNER_KIND_LABEL: Record<string, string> = {
  doc: 'Doc',
  page: 'Doc',
  ticket: 'Ticket',
  comment: 'Ticket',
  idea: 'Idea',
};

function ownerBadgeClass(kind: string): string {
  if (kind === 'doc' || kind === 'page') return `${styles.badge} ${styles.badgeDoc}`;
  if (kind === 'ticket' || kind === 'comment') return `${styles.badge} ${styles.badgeTicket}`;
  if (kind === 'idea') return `${styles.badge} ${styles.badgeIdea}`;
  return styles.badge;
}

/**
 * Browsable directory of all Canvases, with search, project filter, grouping by Project / Type / Ticket / Doc / Recent,
 * and quick actions to open in-place, as a tab in a Workspace window, or in a brand-new independent window.
 */
export function CanvasesDirectory({ initialProjectId = '', onOpenCanvas, onOpenInTab, compact = false }: Props) {
  const [projectFilter, setProjectFilter] = useState(initialProjectId);
  const [groupBy, setGroupBy] = useState<CanvasGroupBy>('project');
  const [q, setQ] = useState('');

  const projectsQ = useProjects();
  const projects = projectsQ.data ?? [];
  const canvasesQ = useBrowseCanvases(projectFilter || undefined);
  const items = useMemo(() => canvasesQ.data ?? [], [canvasesQ.data]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return items.filter((item) => {
      if (groupBy === 'ticket' && item.ownerKind !== 'ticket' && item.ownerKind !== 'comment') return false;
      if (groupBy === 'doc' && item.ownerKind !== 'doc' && item.ownerKind !== 'page') return false;
      if (!needle) return true;
      return (
        item.title.toLowerCase().includes(needle) ||
        item.ownerLabel.toLowerCase().includes(needle) ||
        (item.projectName ?? '').toLowerCase().includes(needle) ||
        (item.projectPrefix ?? '').toLowerCase().includes(needle)
      );
    });
  }, [items, q, groupBy]);

  const groups = useMemo(() => {
    if (groupBy === 'recent') {
      return [{ key: 'recent', label: 'Recently updated', color: undefined as string | undefined, items: filtered }];
    }
    const map = new Map<string, { key: string; label: string; color?: string; items: BrowseCanvasItem[] }>();
    for (const item of filtered) {
      let key = '';
      let label = '';
      let color: string | undefined;
      if (groupBy === 'project') {
        key = item.projectId ?? 'none';
        label = item.projectName
          ? `${item.projectPrefix ? `${item.projectPrefix} · ` : ''}${item.projectName}`
          : 'Unassigned';
        color = item.projectColor ?? '#2e6f40';
      } else if (groupBy === 'type') {
        const t = OWNER_KIND_LABEL[item.ownerKind] ?? 'Other';
        key = t;
        label = t === 'Doc' ? 'Docs' : t === 'Ticket' ? 'Tickets' : t === 'Idea' ? 'Ideas' : t;
      } else if (groupBy === 'ticket') {
        key = item.ownerId;
        label = item.ownerLabel || item.ownerId;
      } else {
        key = item.ownerId;
        label = item.ownerLabel || item.ownerId;
      }
      const existing = map.get(key);
      if (existing) existing.items.push(item);
      else map.set(key, { key, label, color, items: [item] });
    }
    return [...map.values()];
  }, [filtered, groupBy]);

  const handleOpenTab = (item: BrowseCanvasItem) => {
    if (onOpenInTab) {
      onOpenInTab(item);
      return;
    }
    void openInWorkspaceTab({ kind: 'canvas', canvasId: item.id, title: item.title });
  };

  return (
    <div className={styles.root} data-testid="canvases-directory">
      <div className={styles.bar}>
        {!compact && (
          <h2 className={styles.heading}>
            Canvases
            <span className={styles.countPill}>{filtered.length}</span>
          </h2>
        )}
        <input
          type="search"
          className={styles.search}
          placeholder="Search canvases, tickets, docs…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <select
          className={styles.select}
          aria-label="Filter by project"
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
        <div className={styles.groupBar} role="group" aria-label="Group canvases by">
          {(
            [
              ['project', 'Project'],
              ['type', 'Type'],
              ['ticket', 'Ticket'],
              ['doc', 'Doc'],
              ['recent', 'Recent'],
            ] as [CanvasGroupBy, string][]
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
        {canvasesQ.isLoading ? (
          <div className={styles.empty}>Loading canvases…</div>
        ) : !filtered.length ? (
          <div className={styles.empty}>
            <b>No canvases found</b>
            {q ? 'Try a different search term or group filter.' : 'Create a canvas from a Doc page, Ticket, or Idea.'}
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
                    <div className={styles.cardTop} onClick={() => onOpenCanvas(item)}>
                      <div className={styles.cardTitle}>{item.title}</div>
                    </div>
                    <div className={styles.meta}>
                      {item.projectPrefix && (
                        <span className={styles.badge}>
                          {item.projectColor && (
                            <span
                              className={styles.projDot}
                              style={{ background: item.projectColor, width: 7, height: 7 }}
                            />
                          )}
                          {item.projectPrefix}
                        </span>
                      )}
                      <span className={ownerBadgeClass(item.ownerKind)}>
                        {OWNER_KIND_LABEL[item.ownerKind] ?? item.ownerKind}
                      </span>
                      <span className={styles.ownerLabel} title={item.ownerLabel}>
                        {item.ownerLabel}
                      </span>
                    </div>
                    <div className={styles.meta}>
                      <span>
                        {item.boardCount} {item.boardCount === 1 ? 'frame' : 'frames'}
                      </span>
                      <span>·</span>
                      <span>{relativeTime(item.updatedAt)}</span>
                    </div>
                    <div className={styles.actions}>
                      <button
                        type="button"
                        className={`${styles.actBtn} ${styles.actPrimary}`}
                        onClick={() => onOpenCanvas(item)}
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
                        onClick={() => openInNewWindow({ kind: 'canvas', canvasId: item.id, title: item.title })}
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
