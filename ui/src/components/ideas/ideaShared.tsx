import type { ReactNode } from 'react';
import type { Idea, IdeaAssumption, IdeaReadiness, IdeaStage, ReadinessState } from '../../types/idea';
import { READINESS_LABELS, STAGE_LABELS } from '../../types/idea';
import { Avatar } from '../docs/docsShared';
import { IdeaIcon, STAGE_ICONS, type IdeaIconName } from './ideaIcons';
import './ideas.css';

/** Pill with the stage's icon and name, coloured by stage. */
export function StagePill({ stage }: { stage: IdeaStage }) {
  return (
    <span className={`is-stage is-stage-${stage}`}>
      <IdeaIcon name={STAGE_ICONS[stage]} size={12} strokeWidth={2} />
      {STAGE_LABELS[stage]}
    </span>
  );
}

/** The purple chip that marks what an AI member wrote, until a person edits it. */
export function AiChip({ title }: { title?: string }) {
  return (
    <span className="is-ai-chip" title={title ?? 'Written by an AI team'}>
      AI
    </span>
  );
}

/**
 * The readiness bar: green for the validated share, red for the disproved share, grey for what is still open (an
 * assumption being tested is not tested yet). In Black & white the disproved share is hatched.
 * @param props.idea - The idea whose assumptions are drawn; without any the bar is empty and says so.
 */
export function ReadinessBar({ idea }: { idea: Pick<Idea, 'readiness'> }) {
  const { total, validated, disproved } = idea.readiness;
  const pct = (n: number) => `${total ? (n / total) * 100 : 0}%`;
  return (
    <span
      className="is-readiness"
      title={
        total
          ? `${validated} of ${total} assumptions validated${disproved ? `, ${disproved} disproved` : ''}`
          : 'No assumptions written yet'
      }
    >
      <span className="is-bar" aria-hidden="true">
        <i className="is-seg-validated" style={{ width: pct(validated) }} />
        <i className="is-seg-disproved" style={{ width: pct(disproved) }} />
      </span>
      {total ? (
        <span className="is-readiness-n">
          {validated} of {total}
        </span>
      ) : (
        <span className="is-muted is-nowrap">No assumptions</span>
      )}
    </span>
  );
}

const READINESS_HELP: Record<ReadinessState, string> = {
  not_started: 'No assumptions written yet.',
  growing: 'Some assumptions are tested. High-impact ones are still open.',
  ready: 'Every high-impact assumption is validated and none is disproved.',
  at_risk: 'A high-impact assumption was disproved. Rethink before promoting.',
};

/** "Ready", "Growing", "At risk" or "Not started" with the reason in the tooltip. */
export function ReadinessBadge({ readiness }: { readiness: IdeaReadiness }) {
  return (
    <span className={`is-rbadge is-rbadge-${readiness.state}`} title={READINESS_HELP[readiness.state]}>
      {READINESS_LABELS[readiness.state]}
    </span>
  );
}

/** Round avatars of the people who want an idea, "+n" for the rest. */
export function Demand({
  voters,
  max = 3,
  size = 20,
  title,
}: {
  voters: string[];
  max?: number;
  /** Diameter of an avatar in px. */
  size?: number;
  title?: string;
}) {
  if (voters.length === 0) return <span className="is-muted">—</span>;
  return (
    <span
      className="is-demand"
      title={title ?? `${voters.length} ${voters.length === 1 ? 'person wants' : 'people want'} this`}
    >
      {voters.slice(0, max).map((v) => (
        <Avatar key={v} name={v} size={size} />
      ))}
      {voters.length > max && <span className="is-more">+{voters.length - max}</span>}
    </span>
  );
}

/** Where an idea came from, as one short line ("from Doc “AI limits”", "Suggested by Claude Code"). */
export function sourceLine(idea: Pick<Idea, 'source' | 'sourceRef' | 'createdBy'>): string | null {
  const ref = idea.sourceRef ?? {};
  switch (idea.source) {
    case 'ai':
      return `Suggested by ${ref.by ?? idea.createdBy ?? 'an AI team'}${ref.id ? ` on ${ref.id}` : ''}`;
    case 'doc':
      return `from Doc “${ref.label ?? ref.id ?? ''}”`;
    case 'comment':
      return `from a comment${ref.label ? ` in ${ref.label}` : ''}`;
    case 'ticket':
      return `from ${ref.label ?? ref.id ?? 'a ticket'}`;
    case 'selection':
      return ref.label ? `from “${ref.label}”` : 'from highlighted text';
    case 'picture':
      return 'from a picture';
    case 'import':
      return 'imported';
    default:
      return null;
  }
}

/** Why an idea counts as ready, for the side rail: with no high-impact assumption, all of them had to be validated. */
export function readySentence(assumptions: Pick<IdeaAssumption, 'impact'>[]): string {
  return assumptions.some((a) => a.impact === 'high')
    ? 'Every high-impact assumption is validated and none is disproved.'
    : 'Every assumption is validated.';
}

/** What still keeps an idea that is being tested from Ready, as one sentence for the side rail. */
export function openSentence({ highOpen, total, validated, disproved }: IdeaReadiness): string {
  const are = (n: number) => (n === 1 ? 'assumption is' : 'assumptions are');
  if (highOpen > 0) return `${highOpen} high-impact ${are(highOpen)} not validated yet.`;
  // a disproved one keeps the idea from Ready whatever becomes of the others
  if (disproved > 0) {
    const [were, them] = disproved === 1 ? ['assumption was', 'it'] : ['assumptions were', 'them'];
    return `${disproved} ${were} disproved. Change or remove ${them} before this counts as ready.`;
  }
  const untested = total - validated;
  return `${untested} ${are(untested)} not validated yet.`;
}

/** "stale:38" → "Stale 38 days"; the warnings a list row shows. */
export function warningLabel(w: string): { text: string; tone: 'warn' | 'risk' } {
  const [kind, n] = w.split(':');
  if (kind === 'stale') return { text: `Stale ${n} days`, tone: 'warn' };
  if (kind === 'waiting') return { text: `Waiting ${n} days`, tone: 'warn' };
  return { text: 'At risk', tone: 'risk' };
}

/** The ticket link of a promoted idea: "Building · KAN-251 in Mobile App". */
export function ticketLabel(idea: Idea): ReactNode {
  return idea.ticket ? idea.ticket.id : '—';
}

/** "2026-12-01" → "1 Dec" (with the year when it is not this year). */
export function shortDate(iso: string): string {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: sameYear ? undefined : 'numeric' });
}

/**
 * How long ago an idea was touched, in the words of the list: "2h ago", "Yesterday", "3 weeks ago". Weeks end where
 * "Stale" begins, so "38 days ago" reads the same as the "Stale 38 days" beside it.
 */
export function ageLabel(iso: string, now: Date = new Date()): string {
  const then = new Date(iso);
  const mins = Math.floor((now.getTime() - then.getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  if (mins < 24 * 60) return `${Math.floor(mins / 60)}h ago`;
  const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  // rounded, because a day of a clock change has 23 or 25 hours
  const days = Math.round((midnight(now) - midnight(then)) / 86400000);
  const ago = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'} ago`;
  if (days <= 1) return 'Yesterday';
  if (days < 7) return ago(days, 'day');
  if (days < 28) return ago(Math.floor(days / 7), 'week');
  if (days < 90) return ago(days, 'day');
  if (days < 365) return ago(Math.floor(days / 30), 'month');
  return ago(Math.floor(days / 365), 'year');
}

/** The line under the list: how many ideas are active, and that the Inbox is not among them. */
export function countLine(active: number, inbox: number): string {
  const ideas = `${active} active ${active === 1 ? 'idea' : 'ideas'}`;
  if (inbox === 0) return ideas;
  return `${ideas} · the ${inbox} in the Inbox ${inbox === 1 ? 'is' : 'are'} not counted`;
}

/** The day a parked idea comes back: "13 Jan", with the year only when it is most of a year away. */
export function backDate(iso: string): string {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00`);
  if (Math.abs(d.getTime() - Date.now()) > 330 * 86400000) return shortDate(iso);
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

/** Local date as YYYY-MM-DD, `days` from today. */
export function dateIn(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** The lightbulb of the Idea Space. */
export function BulbIcon({ size = 16 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ flexShrink: 0 }}
    >
      <path d="M9 18h6" />
      <path d="M10 22h4" />
      <path d="M12 2a7 7 0 0 0-4 12.7V17a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1v-2.3A7 7 0 0 0 12 2z" />
    </svg>
  );
}

/** What a viewer is told where the log and the workspace take writes. */
export const VIEWER_WRITE_NOTE =
  'Only members can add to the log or put files in the workspace. Everyone who can see the idea can read the log and activity.';

/** Keyboard key cap. */
export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="is-kbd">{children}</kbd>;
}

/**
 * A state card: an icon, a coloured title line, the body, then the actions below (the design's banners on the idea
 * page, Promote and triage).
 */
export function StateCard({
  tone = 'info',
  icon,
  title,
  children,
  actions,
  role = 'status',
  testId,
}: {
  tone?: 'info' | 'warn' | 'risk' | 'ok';
  icon: IdeaIconName;
  title: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
  role?: 'status' | 'alert';
  testId?: string;
}) {
  return (
    <div className={`is-scard is-scard-${tone}`} role={role} data-testid={testId}>
      <span className="is-scard-icon">
        <IdeaIcon name={icon} size={16} />
      </span>
      <div className="is-scard-main">
        <span className="is-scard-title">{title}</span>
        {children && <div className="is-scard-body">{children}</div>}
        {actions && <div className="is-scard-actions">{actions}</div>}
      </div>
    </div>
  );
}

/** A ticket's status in words: "To do", "In progress". */
export function statusLabel(status: string): string {
  const t = status === 'todo' ? 'to do' : status.replace(/[_-]/g, ' ');
  return t ? t[0].toUpperCase() + t.slice(1) : t;
}
