import { relativeTime } from '../../utils/relativeTime';
import type { ReactNode } from 'react';
import type { Idea, IdeaActivityEntry, IdeaAssumption, IdeaReadiness, IdeaStage, SimilarItem } from '../../types/idea';
import { ARCHIVE_REASON_LABELS, READINESS_LABELS, STAGE_LABELS } from '../../types/idea';
import { currentActor } from '../notifications/notificationUi';
import { Avatar } from '../docs/docsShared';
import { IdeaIcon, STAGE_ICONS, type IdeaIconName } from './ideaIcons';
import './ideas.css';

/**
 * Who archived an idea, as the one looking reads it ("you" only for their own); null when the trail does not say (a
 * merge, or an old idea).
 */
export function archivedBy(idea: Pick<Idea, 'activityTrail'>): string | null {
  const entry = [...(idea.activityTrail ?? [])]
    .reverse()
    .find((e) => e.kind === 'stage' && e.meta?.to === 'archived' && !e.meta.undo);
  if (!entry?.author) return null;
  if (entry.author.toLowerCase() === currentActor().toLowerCase()) return 'you';
  if (entry.author === 'user') return 'someone else';
  return entry.author === 'agent' ? 'an AI agent' : entry.author;
}

/** Pill with the stage's icon and name, coloured by stage. */
export function StagePill({ stage, icon = STAGE_ICONS[stage] }: { stage: IdeaStage; icon?: IdeaIconName }) {
  return (
    <span className={`is-stage is-stage-${stage}`}>
      <IdeaIcon name={icon} size={12} strokeWidth={2} />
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
  const against = disproved ? `, ${disproved} disproved` : '';
  const counts = total ? `${validated} of ${total} assumptions validated${against}` : 'No assumptions written yet';
  return (
    <span className="is-readiness" title={counts}>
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

/** Why the readiness is what it is, in one sentence. High impact is named only when the idea has such an assumption. */
function readinessHelp({ state, total, validated, disproved, highOpen }: IdeaReadiness): string {
  switch (state) {
    case 'not_started':
      return 'No assumptions written yet.';
    case 'at_risk':
      return 'A high-impact assumption was disproved. Rethink before promoting.';
    case 'ready':
      return validated === total
        ? 'Every assumption is validated.'
        : 'Every high-impact assumption is validated and none is disproved.';
    default:
      if (highOpen > 0) return 'High-impact assumptions are still open.';
      return disproved > 0 ? 'An assumption was disproved.' : 'Some assumptions are not validated yet.';
  }
}

/** "Ready", "Growing", "At risk" or "Not started" with the reason in the tooltip. */
export function ReadinessBadge({ readiness }: { readiness: IdeaReadiness }) {
  return (
    <span className={`is-rbadge is-rbadge-${readiness.state}`} title={readinessHelp(readiness)}>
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
      return ref.label && ref.label !== ref.id ? `from Doc “${ref.label}”` : 'from a Doc';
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

/** "Exploring · 2 of 4 assumptions tested · 4 people want it": what a similar idea has gathered so far. */
export function demandLine(match: SimilarItem): string {
  const { stage, assumptionsTotal: total, assumptionsTested: tested, votes } = match;
  const wanting = votes === 1 ? '1 person wants it' : `${votes} people want it`;
  return [
    stage && STAGE_LABELS[stage],
    total ? `${tested ?? 0} of ${total} assumptions tested` : '',
    votes ? wanting : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

/** "Archived: Not now. “wait for v5”": why a similar idea was put away. */
export function archivedLine(match: SimilarItem): string {
  const reason = match.archiveReason ? ARCHIVE_REASON_LABELS[match.archiveReason] : null;
  const why = reason ? `: ${reason}` : '';
  const note = match.archiveNote ? ` “${match.archiveNote}”` : '';
  return `Archived${why}.${note}`;
}

/** Why an idea counts as ready, for the side rail: with no high-impact assumption, all of them had to be validated. */
export function readySentence(assumptions: Pick<IdeaAssumption, 'impact'>[]): string {
  return assumptions.some((a) => a.impact === 'high')
    ? 'Every high-impact assumption is validated and none is disproved.'
    : 'Every assumption is validated.';
}

const SMALL = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];

/** "one is being tested, two are untested"; "both are untested" when they are all alike. */
function openParts(open: Pick<IdeaAssumption, 'state'>[]): string {
  const testing = open.filter((a) => a.state === 'testing').length;
  const untested = open.length - testing;
  if (testing === 0 || untested === 0) {
    let who = 'all are';
    if (open.length === 1) who = 'it is';
    else if (open.length === 2) who = 'both are';
    return `${who} ${testing ? 'being tested' : 'untested'}`;
  }
  const some = (n: number, what: string) => `${SMALL[n] ?? n} ${n === 1 ? 'is' : 'are'} ${what}`;
  return `${some(testing, 'being tested')}, ${some(untested, 'untested')}`;
}

/**
 * What still keeps an idea that is being tested from Ready, as one sentence for the side rail.
 * @param readiness - The idea's readiness.
 * @param assumptions - Its assumptions, to say how far the open ones are.
 */
export function openSentence(
  { highOpen, disproved }: Pick<IdeaReadiness, 'highOpen' | 'disproved'>,
  assumptions: Pick<IdeaAssumption, 'state' | 'impact'>[],
): string {
  const open = assumptions.filter(
    (a) => (a.state === 'untested' || a.state === 'testing') && (highOpen === 0 || a.impact === 'high'),
  );
  // a disproved one keeps the idea from Ready whatever becomes of the others
  if (highOpen === 0 && disproved > 0) {
    const [were, them] = disproved === 1 ? ['assumption was', 'it'] : ['assumptions were', 'them'];
    return `${disproved} ${were} disproved. Change or remove ${them} before this counts as ready.`;
  }
  const kind = highOpen > 0 ? 'high-impact ' : '';
  const are = open.length === 1 ? 'assumption is' : 'assumptions are';
  return `${open.length} ${kind}${are} not validated yet: ${openParts(open)}.`;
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

/** `ageLabel` with the unit written out, for a line with room: "2 hours ago". */
export function longAge(iso: string): string {
  const m = /^(\d+)([mh]) ago$/.exec(ageLabel(iso));
  if (!m) return ageLabel(iso);
  return `${m[1]} ${m[2] === 'h' ? 'hour' : 'minute'}${m[1] === '1' ? '' : 's'} ago`;
}

/** The time in an Inbox row, as short as it gets: "12 min", "2h", "Yesterday", "3 days". */
export function inboxAge(iso: string): string {
  return ageLabel(iso)
    .replace(/ ago$/, '')
    .replace(/^(\d+)m$/, '$1 min')
    .replace('just now', 'Now');
}

/** `inboxAge` in a sentence: "12 min ago", "yesterday". */
export function inboxAgo(iso: string): string {
  const age = inboxAge(iso);
  if (/^\d/.test(age)) return `${age} ago`;
  return age === 'Now' ? 'just now' : age.toLowerCase();
}

/**
 * When an idea came into the Inbox: the day it was added, or the day it came back. An idea that came back by its date
 * used to keep the day it was parked; its activity has the day it returned.
 */
export function inboxSince(idea: Pick<Idea, 'activityTrail' | 'createdAt' | 'stageChangedAt'>): string {
  const returned = [...idea.activityTrail].reverse().find((e) => e.label.startsWith(BACK));
  const [at, changed] = [returned?.at ?? '', idea.stageChangedAt ?? ''];
  return (Date.parse(at) || 0) > (Date.parse(changed) || 0) ? at : changed || idea.createdAt;
}

const BACK = 'Back in the Inbox';

/**
 * The park an Inbox idea has just come back from by its date, or null when it is there for another reason.
 * @returns The activity entry of that park: who, and when.
 */
export function parkedBefore(idea: Pick<Idea, 'activityTrail' | 'stage'>): IdeaActivityEntry | null {
  if (idea.stage !== 'inbox') return null;
  let parked: IdeaActivityEntry | null = null;
  let back: IdeaActivityEntry | null = null;
  // a decision taken back leaves the idea as it was before it
  let undone: IdeaActivityEntry | null = null;
  for (const e of idea.activityTrail) {
    const merged = e.kind === 'merge' && !!e.meta?.target;
    if (e.label.startsWith(BACK)) back = parked;
    else if (e.kind !== 'stage' && !merged) continue;
    else if (e.meta?.undo) back = undone;
    else {
      undone = back;
      back = null;
      if (e.meta?.to === 'parked') parked = e;
    }
  }
  return back;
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

/** How long ago something happened, as the log and the workspace tell it: "3h ago", "yesterday", "2 days ago". */
export function storyTime(iso: string): string {
  const then = new Date(iso);
  if (Date.now() - then.getTime() < 86400000) return relativeTime(iso);
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - then.setHours(0, 0, 0, 0)) / 86400000);
  if (days <= 1) return 'yesterday';
  return days < 7 ? `${days} days ago` : relativeTime(iso);
}

/** Bars where a list is about to be, so that a list still loading never reads as an empty one. */
export function Skeleton({ label }: { label: string }) {
  return (
    <output className="is-block is-skeleton" aria-label={label}>
      <span />
      <span />
      <span />
    </output>
  );
}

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
  let t = status.replace(/[_-]/g, ' ');
  if (status === 'todo') t = 'to do';
  else if (status === 'wont_do') t = "won't do";
  return t ? t[0].toUpperCase() + t.slice(1) : t;
}
