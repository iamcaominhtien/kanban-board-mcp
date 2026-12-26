import { useEffect, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { useCreatePage, useDocsTree, useRestorePage } from '../../../api/docs';
import { extractError } from '../../../api/extractError';
import { useToast } from '../../Toast';
import { BrokenGroupsWithFixes } from '../links/BrokenGroups';
import { OverlapBlocks } from '../links/OverlapBlocks';
import { docsAiError } from '../../../api/docsAi';
import {
  healthItemId,
  useDismissHealth,
  useDocsHealth,
  useLinkTicketToPage,
  useRunHealth,
  type DocsHealth,
  type HealthBroken,
  type HealthOutOfDate,
} from '../../../api/docsAiCare';
import {
  checkedLabel,
  defaultHealthTab,
  DISMISS_LEVELS,
  healthTabs,
  missingHeading,
  type DismissLevel,
  type HealthTab,
} from '../../../utils/careRules';
import { relativeTime } from '../../../utils/relativeTime';
import { Icon } from '../Icon';
import { typeName } from '../suggestions/describe';
import '../docs.css';
import { LineIcon } from '../../ui/LineIcon';
import { useDocsLayout } from '../../../hooks/useDocsLayout';
import '../links/links.css';
import { PageIcon } from '../tree/treeParts';
import type { DocsTreeNode } from '../../../types/docs';

type Kind = 'out_of_date' | 'missing' | 'broken' | 'overlaps';

const th: CSSProperties = {
  textAlign: 'left',
  fontSize: 10.5,
  letterSpacing: '0.06em',
  textTransform: 'uppercase',
  color: '#5B6B60',
  fontWeight: 700,
  padding: '9px 14px',
};
const td: CSSProperties = {
  padding: '11px 14px',
  fontSize: 12.5,
  lineHeight: 1.45,
  color: '#1E2A22',
  verticalAlign: 'middle',
  borderTop: '1px solid #E3E8E5',
};
// the board's 26 px buttons (RichDocsAi2 frame 47): plain, and the purple Review
const btn: CSSProperties = {
  font: 'inherit',
  fontSize: 12,
  fontWeight: 600,
  height: 26,
  padding: '0 10px',
  boxSizing: 'border-box',
  borderRadius: 7,
  border: '1px solid #D5DDD8',
  background: '#fff',
  color: '#1E2A22',
  cursor: 'pointer',
  whiteSpace: 'nowrap',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 5,
};
const accent: CSSProperties = { ...btn, color: '#5B3AA6', borderColor: '#D9CCF7', background: '#EFE8FB' };

function DismissMenu({
  onPick,
  disabled,
  label = 'Dismiss',
  card = false,
}: {
  onPick: (l: DismissLevel) => void;
  disabled: boolean;
  label?: string;
  /** The touch card's look (RichDocsLinks J 60, 62): a 44 px button that shares the card's width. */
  card?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <span style={{ position: 'relative', display: card ? 'flex' : 'inline-block', flex: card ? 1 : undefined }}>
      <button
        type="button"
        className={card ? 'st-btn dh-card-btn' : undefined}
        style={card ? undefined : btn}
        disabled={disabled}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        {label}
      </button>
      {open && (
        <span
          role="menu"
          style={{
            position: 'absolute',
            right: 0,
            top: '100%',
            marginTop: 4,
            zIndex: 5,
            background: '#fff',
            border: '1px solid #E3E8E5',
            borderRadius: 8,
            boxShadow: '0 8px 24px rgba(30,42,34,0.16)',
            padding: 4,
            display: 'flex',
            flexDirection: 'column',
            minWidth: 140,
          }}
        >
          {DISMISS_LEVELS.map((l) => (
            <button
              key={l.id}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onPick(l.id);
              }}
              style={{
                font: 'inherit',
                fontSize: 12.5,
                textAlign: 'left',
                border: 'none',
                background: 'none',
                padding: card ? '0 12px' : '6px 10px',
                minHeight: card ? 44 : undefined,
                cursor: 'pointer',
                borderRadius: 6,
              }}
            >
              {l.label}
            </button>
          ))}
        </span>
      )}
    </span>
  );
}

function TicketKey({ id, onOpen }: { id: string; onOpen: (id: string) => void }) {
  return (
    <button
      type="button"
      onClick={() => onOpen(id)}
      style={{
        font: 'ui-monospace, monospace',
        fontSize: 12,
        background: '#fff',
        border: '1px solid #E3E8E5',
        borderRadius: 5,
        padding: '1px 6px',
        cursor: 'pointer',
        marginRight: 8,
      }}
    >
      {id}
    </button>
  );
}

function Table({ head, children }: { head: ReactNode; children: ReactNode }) {
  return (
    <div style={{ border: '1px solid #E3E8E5', borderRadius: 10, background: '#fff', overflow: 'hidden' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        {head && (
          <thead>
            <tr>{head}</tr>
          </thead>
        )}
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

function AddToPage({ ticketId, projectId }: { ticketId: string; projectId: string }) {
  const tree = useDocsTree(projectId);
  const link = useLinkTicketToPage(projectId);
  const [open, setOpen] = useState(false);
  const [pageId, setPageId] = useState('');
  if (!open) {
    return (
      <button type="button" style={btn} onClick={() => setOpen(true)}>
        Add to a page
      </button>
    );
  }
  return (
    <span style={{ display: 'inline-flex', gap: 6 }}>
      <select
        aria-label={`Page to link ${ticketId} to`}
        value={pageId}
        onChange={(e) => setPageId(e.target.value)}
        style={{
          font: 'inherit',
          fontSize: 12.5,
          borderRadius: 7,
          border: '1px solid #E3E8E5',
          padding: '4px 6px',
          maxWidth: 160,
        }}
      >
        <option value="">Pick a page…</option>
        {(tree.data ?? [])
          .filter((n) => n.version > 0)
          .map((n) => (
            <option key={n.id} value={n.id}>
              {n.title}
            </option>
          ))}
      </select>
      <button
        type="button"
        style={accent}
        disabled={!pageId || link.isPending}
        onClick={() => link.mutate({ ticketId, pageId }, { onSuccess: () => setOpen(false) })}
      >
        Link
      </button>
    </span>
  );
}

function Lists({
  data,
  tab,
  projectId,
  onOpenPage,
  onOpenTicket,
  onWritePage,
  dismiss,
  touch,
}: {
  data: DocsHealth;
  tab: HealthTab;
  /** A tablet or a phone: Out of date is one card per page (RichDocsLinks J 60, 62), not a table. */
  touch: boolean;
  projectId: string;
  onOpenPage: (id: string, anchor?: string) => void;
  onOpenTicket: (id: string) => void;
  onWritePage?: (ticketId: string) => void;
  dismiss: (kind: Kind, item: unknown, level: DismissLevel) => void;
}) {
  const busy = false;
  const toast = useToast();
  const tree = useDocsTree(projectId);
  const createPage = useCreatePage(projectId);
  const restorePage = useRestorePage(projectId);
  const run = useRunHealth(projectId);
  if (tab === 'outOfDate') {
    if (!data.outOfDate.length) return <Empty text="No page looks out of date." />;
    if (touch) {
      return (
        <div className="dh-cards">
          {data.outOfDate.map((r) => (
            <OutOfDateCard
              key={r.pageId}
              row={r}
              node={tree.data?.find((n) => n.id === r.pageId)}
              onReview={(blockId) => onOpenPage(r.pageId, blockId)}
              onDismiss={(l) => dismiss('out_of_date', r, l)}
            />
          ))}
        </div>
      );
    }
    return (
      <Table
        head={
          <>
            <th style={th}>PAGE</th>
            <th style={th}>WHY IT MAY BE OUT OF DATE</th>
            <th style={th}>LAST EDITED</th>
            <th style={th} />
          </>
        }
      >
        {data.outOfDate.map((r) => (
          <tr key={r.pageId} data-testid="health-out-of-date">
            <td style={{ ...td, width: '22%' }}>
              <b style={{ fontSize: 13 }}>{r.title}</b>
              {r.parent && <div style={{ fontSize: 11.5, color: '#5B6B60' }}>{r.parent}</div>}
            </td>
            <td style={td}>
              {r.reasons.map((x) => (
                <div key={x.key} style={{ marginBottom: 4 }}>
                  {x.text}
                  <div style={{ fontSize: 11.5, color: '#9AA8A0' }}>
                    Compared: {x.compared ?? x.source ?? 'text in the page'}
                    {(x.blockLabel || x.blockType) && (
                      <>
                        {' '}
                        · on the page:{' '}
                        <b style={{ color: '#5B6B60' }}>
                          {[x.blockType ? typeName({ type: x.blockType }) : null, x.blockLabel]
                            .filter(Boolean)
                            .join(' · ')}
                        </b>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </td>
            <td style={{ ...td, fontSize: 11.5, color: '#5B6B60', whiteSpace: 'nowrap' }}>
              {r.editedAt ? relativeTime(r.editedAt) : ''}
            </td>
            <td style={{ ...td, whiteSpace: 'nowrap', textAlign: 'right' }}>
              <span style={{ display: 'inline-flex', gap: 6 }}>
                <button
                  type="button"
                  style={accent}
                  onClick={() => onOpenPage(r.pageId, r.reasons.find((x) => x.blockId)?.blockId ?? undefined)}
                >
                  Review
                </button>
                <DismissMenu disabled={busy} onPick={(l) => dismiss('out_of_date', r, l)} />
              </span>
            </td>
          </tr>
        ))}
      </Table>
    );
  }
  if (tab === 'missing') {
    if (!data.missing.length) return <Empty text="Every Done ticket from the last 30 days has a page." />;
    return (
      <div>
        <div
          style={{
            fontSize: 11,
            letterSpacing: '0.06em',
            textTransform: 'uppercase',
            fontWeight: 700,
            color: '#5B6B60',
            margin: '0 0 8px',
          }}
        >
          Missing docs · {missingHeading(data.missing.length)}
        </div>
        <Table head={null}>
          {data.missing.map((r) => (
            <tr key={r.ticketId} data-testid="health-missing">
              <td style={{ ...td, width: '34%' }}>
                <TicketKey id={r.ticketId} onOpen={onOpenTicket} />
                <b>{r.title}</b>
              </td>
              <td style={{ ...td, fontSize: 12, color: '#5B6B60' }}>{r.note}</td>
              <td style={{ ...td, textAlign: 'right' }}>
                <span style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                  {onWritePage && (
                    <button type="button" style={accent} onClick={() => onWritePage(r.ticketId)}>
                      <LineIcon name="sparkle" size={12} /> Write a page
                    </button>
                  )}
                  <AddToPage ticketId={r.ticketId} projectId={projectId} />
                  <button type="button" style={btn} onClick={() => dismiss('missing', r, 'never')}>
                    Not needed
                  </button>
                </span>
              </td>
            </tr>
          ))}
        </Table>
      </div>
    );
  }
  if (tab === 'broken') {
    if (!data.broken.length) return <Empty text="Every link and section resolves." />;
    // links grouped by what they point at (RichDocsLinks G 40): one fix can mend them all; pictures, videos and
    // files whose upload is gone are rows of their own (RichDocsAi2 H 47)
    const links = data.broken.filter((r) => !isBrokenMedia(r));
    const media = data.broken.filter(isBrokenMedia);
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {links.length > 0 && (
          <BrokenGroupsWithFixes
            projectId={projectId}
            onFixed={() => run.mutate()}
            items={links}
            onOpenPage={onOpenPage}
            onCreate={(title) =>
              void createPage
                .mutateAsync({ title })
                .then(() => run.mutate())
                .catch((err) => toast.error("Couldn't create the page", extractError(err)))
            }
            onRestore={(id) => void restorePage.mutateAsync(id).then(() => run.mutate())}
            dismiss={(r) => <DismissMenu disabled={busy} onPick={(l) => dismiss('broken', r, l)} />}
          />
        )}
        {media.length > 0 && (
          <Table
            head={
              <>
                <th style={th}>PAGE</th>
                <th style={th}>WHAT IS BROKEN</th>
                <th style={th}>IN</th>
                <th style={th}>EDITED</th>
                <th style={th} />
              </>
            }
          >
            {media.map((r) => (
              <tr key={healthItemId('broken', r)} data-testid="health-broken-media" data-status={r.status}>
                <td style={{ ...td, width: '24%' }}>
                  <b style={{ fontSize: 13 }}>{r.title}</b>
                </td>
                <td style={td}>{brokenMediaText(r)}</td>
                <td style={{ ...td, fontSize: 12, color: '#5B6B60', whiteSpace: 'nowrap' }}>
                  {typeName({ type: r.blockType ?? 'image' })}
                </td>
                <td style={{ ...td, fontSize: 11.5, color: '#5B6B60', whiteSpace: 'nowrap' }}>
                  {r.editedAt ? relativeTime(r.editedAt) : ''}
                </td>
                <td style={{ ...td, whiteSpace: 'nowrap', textAlign: 'right' }}>
                  <span style={{ display: 'inline-flex', gap: 6 }}>
                    <button type="button" style={accent} onClick={() => onOpenPage(r.pageId, r.blockId ?? undefined)}>
                      Review
                    </button>
                    <DismissMenu disabled={busy} onPick={(l) => dismiss('broken', r, l)} />
                  </span>
                </td>
              </tr>
            ))}
          </Table>
        )}
      </div>
    );
  }
  if (!data.overlaps.length) return <Empty text="No pages overlap." />;
  return (
    <Table
      head={
        <>
          <th style={th}>PAGES</th>
          <th style={th}>WHY</th>
          <th style={th} />
        </>
      }
    >
      {data.overlaps.map((r) => (
        <tr key={healthItemId('overlaps', r)} data-testid="health-overlap">
          <td style={{ ...td, width: '34%' }}>
            {r.pages.map((p) => (
              <div key={p.pageId}>
                <button
                  type="button"
                  onClick={() => onOpenPage(p.pageId)}
                  style={{
                    font: 'inherit',
                    fontWeight: 700,
                    border: 'none',
                    background: 'none',
                    padding: 0,
                    cursor: 'pointer',
                    color: '#1E2A22',
                  }}
                >
                  {p.title}
                </button>
              </div>
            ))}
          </td>
          <td style={{ ...td, color: '#5B6B60' }}>
            {r.why}
            {r.blocks && r.blocks.length > 0 && (
              <OverlapBlocks pages={r.pages} blocks={r.blocks} onOpenPage={onOpenPage} />
            )}
          </td>
          <td style={{ ...td, textAlign: 'right' }}>
            <DismissMenu disabled={busy} onPick={(l) => dismiss('overlaps', r, l)} />
          </td>
        </tr>
      ))}
    </Table>
  );
}

/**
 * One page of Out of date on a tablet or a phone (RichDocsLinks J 60, 62): the page's tile, title and where it is,
 * each reason with the block it compared as a chip, and Review block and Dismiss as 44 px buttons sharing the width.
 * @param props.row - The page and its reasons.
 * @param props.node - The page in the tree (its icon), when it is there.
 * @param props.onReview - Opens the page, at the block of its first reason that names one.
 * @param props.onDismiss - Dismisses the page's reasons for this time, 30 days or for good.
 */
function OutOfDateCard({
  row,
  node,
  onReview,
  onDismiss,
}: {
  row: HealthOutOfDate;
  node?: DocsTreeNode;
  onReview: (blockId?: string) => void;
  onDismiss: (l: DismissLevel) => void;
}) {
  const blockId = row.reasons.find((x) => x.blockId)?.blockId ?? undefined;
  const sub = [row.parent ?? 'Top level', row.editedAt ? relativeTime(row.editedAt) : null].filter(Boolean).join(' · ');
  return (
    <div className="dh-card" data-testid="health-out-of-date">
      <div className="dh-card-head">
        <span className="dh-card-tile" aria-hidden="true">
          <PageIcon icon={node?.icon ?? null} kind={node?.kind} size={18} />
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="dh-card-title">{row.title}</div>
          <div className="dh-card-sub">{sub}</div>
        </div>
      </div>
      {row.reasons.map((x) => (
        <div key={x.key}>
          <div className="dh-card-why">{x.text}</div>
          {x.blockType || x.blockLabel ? (
            <div style={{ marginTop: 8 }}>
              <span className="dh-card-block">
                {x.blockType && <span className="dh-card-kind">{typeName({ type: x.blockType })}</span>}
                {x.blockLabel}
              </span>
            </div>
          ) : (
            <div className="dh-card-compared">Compared: {x.compared ?? x.source ?? 'text in the page'}</div>
          )}
        </div>
      ))}
      <div className="dh-card-acts">
        <button type="button" className="st-btn st-btn-primary dh-card-btn" onClick={() => onReview(blockId)}>
          {blockId ? 'Review block' : 'Review'}
        </button>
        <DismissMenu card disabled={false} onPick={onDismiss} />
      </div>
    </div>
  );
}

/** A broken picture, video or file (its upload is gone), not a link. */

function isBrokenMedia(r: HealthBroken): boolean {
  return r.status === 'image_missing' || r.status === 'video_missing' || r.status === 'file_missing';
}

/** What is broken, in words (H 47): "Video “Board tour.mp4” is not in Project files any more". */
export function brokenMediaText(r: HealthBroken): string {
  const name = r.name || r.ref;
  if (r.status === 'video_missing') return `Video “${name}” is not in Project files any more`;
  if (r.status === 'file_missing') return `File “${name}” is not in Project files any more`;
  return `The image file was deleted: “${name}”`;
}

function Empty({ text }: { text: string }) {
  return (
    <div
      style={{
        border: '1px dashed #E3E8E5',
        borderRadius: 12,
        padding: '28px 16px',
        textAlign: 'center',
        color: '#5B6B60',
        fontSize: 13.5,
      }}
    >
      {text}
    </div>
  );
}

/**
 * Docs health (docs-ai-care A3): pages that may no longer match the board, missing docs, broken links and overlaps for
 * the whole space. Nothing here changes a page.
 */
export function DocsHealthView({
  projectId,
  onOpenPage,
  onOpenTicket,
  onClose,
  onWritePage,
}: {
  projectId: string;
  onOpenPage: (id: string, anchor?: string) => void;
  onOpenTicket: (id: string) => void;
  onClose: () => void;
  /** "Write a page" on a Done ticket that no page mentions (opens the new-page dialog from that ticket). */
  onWritePage?: (ticketId: string) => void;
}) {
  const q = useDocsHealth(projectId);
  // RichDocsLinks J 41-42: on a tablet and a phone the tabs are 44 px pills and every button is 44 px
  const layout = useDocsLayout(null);
  const run = useRunHealth(projectId);
  const dismiss = useDismissHealth(projectId);
  const [tab, setTab] = useState<HealthTab | null>(null);
  const data = q.data;
  const active = tab ?? (data ? defaultHealthTab(data.counts) : 'outOfDate');
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const err = [q.error, run.error, dismiss.error]
    .map((e) => (e ? (docsAiError(e)?.detail ?? 'Something went wrong.') : null))
    .find(Boolean);
  return (
    <div
      data-testid="docs-health"
      className="docs-root dh-root"
      data-layout={layout}
      style={{ padding: '22px 32px', overflow: 'auto', height: '100%', boxSizing: 'border-box' }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 260 }}>
          <h1 style={{ margin: 0, fontSize: 24, fontWeight: 800, color: '#1E2A22' }}>Docs health</h1>
          <p style={{ margin: '4px 0 0', fontSize: 13, lineHeight: 1.5, color: '#5B6B60' }}>
            Pages that may no longer match the board. Nothing here changes a page.
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={{ fontSize: 12, color: '#5B6B60' }}>
            {data ? checkedLabel(data.checkedAt).replace('Checked', 'Last checked') : ''}
            {data?.digest.on ? ` · Digest every ${data.digest.schedule}` : ' · Digest off'}
          </span>
          <button
            type="button"
            style={btn}
            disabled={run.isPending}
            onClick={() => run.mutate()}
            data-testid="health-run"
          >
            <Icon name="refresh" size={14} strokeWidth={1.7} />
            {run.isPending ? 'Checking…' : 'Run now'}
          </button>
        </div>
      </div>
      {err && (
        <div role="alert" style={{ marginTop: 12, fontSize: 13, color: '#C4432A' }}>
          {err}
        </div>
      )}
      {!data && !err && <p style={{ color: '#5B6B60', marginTop: 20 }}>Loading…</p>}
      {data && (
        <>
          <div
            role="tablist"
            className="dh-tabs"
            style={{
              display: 'flex',
              gap: 22,
              margin: '16px 0 12px',
              padding: '0 4px',
              borderBottom: '1px solid #E3E8E5',
            }}
          >
            {healthTabs(data.counts).map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active === t.id}
                onClick={() => setTab(t.id)}
                style={{
                  font: 'inherit',
                  fontSize: 13,
                  fontWeight: 600,
                  color: active === t.id ? '#1E2A22' : '#5B6B60',
                  background: 'none',
                  border: 'none',
                  borderBottom: `2px solid ${active === t.id ? '#2E6F40' : 'transparent'}`,
                  padding: '9px 0 7px',
                  cursor: 'pointer',
                  marginBottom: -1,
                }}
              >
                {t.label} <b style={{ fontWeight: 700 }}>{t.count}</b>
              </button>
            ))}
          </div>
          <Lists
            data={data}
            tab={active}
            projectId={projectId}
            onOpenPage={onOpenPage}
            onOpenTicket={onOpenTicket}
            onWritePage={onWritePage}
            dismiss={(kind, item, level) => dismiss.mutate({ kind, id: healthItemId(kind, item), level })}
            touch={layout !== 'desktop'}
          />
        </>
      )}
    </div>
  );
}
