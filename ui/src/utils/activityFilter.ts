import type { Ticket } from '../types';

export type ActivityUnit = 'week' | 'day';

export interface ActivityFilterState {
  enabled: boolean;
  unit: ActivityUnit;
  amount: number;
}

export type ActivityRecencyTier = 'fresh' | 'recent' | 'moderate' | 'aging' | 'fading';

export interface TicketActivityRecency {
  tier: ActivityRecencyTier;
  /** 0 = just active, 1 = right at the edge of the active filter window. */
  ratio: number;
  ageMs: number;
  activityAt: number;
  /** Compact relative age for card badges, e.g. "Now", "3h", "5d". */
  shortLabel: string;
  /** Full human-readable description for tooltips. */
  detailLabel: string;
}

export const DAY_MS = 24 * 60 * 60 * 1000;
export const WEEK_MS = 7 * DAY_MS;

export const DEFAULT_ACTIVITY_FILTER: ActivityFilterState = {
  enabled: true,
  unit: 'week',
  amount: 2,
};

export const ACTIVITY_WEEK_PRESETS = [1, 2, 3, 4, 8] as const;
export const ACTIVITY_DAY_PRESETS = [1, 3, 7, 14, 30] as const;

export const MAX_ACTIVITY_AMOUNT: Record<ActivityUnit, number> = {
  week: 52,
  day: 365,
};

const STORAGE_KEY = 'kb.activityFilter';

/** Clamps a week or day count to the valid range for the given unit. */
export function clampActivityAmount(unit: ActivityUnit, amount: number): number {
  const n = Math.round(Number.isFinite(amount) ? amount : DEFAULT_ACTIVITY_FILTER.amount);
  return Math.max(1, Math.min(MAX_ACTIVITY_AMOUNT[unit], n));
}

/** Reads the persisted activity filter from localStorage, defaulting to last 2 weeks enabled. */
export function readActivityFilter(): ActivityFilterState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_ACTIVITY_FILTER;
    const parsed = JSON.parse(raw) as Partial<ActivityFilterState>;
    const unit: ActivityUnit = parsed.unit === 'day' || parsed.unit === 'week' ? parsed.unit : 'week';
    const enabled = typeof parsed.enabled === 'boolean' ? parsed.enabled : true;
    const amount = clampActivityAmount(unit, typeof parsed.amount === 'number' ? parsed.amount : 2);
    return { enabled, unit, amount };
  } catch {
    return DEFAULT_ACTIVITY_FILTER;
  }
}

/** Persists the activity filter state to localStorage. */
export function writeActivityFilter(state: ActivityFilterState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage errors (private browsing / quota).
  }
}

/** Returns the duration of the activity window in milliseconds. */
export function getActivityWindowMs(filter: Pick<ActivityFilterState, 'unit' | 'amount'>): number {
  const amount = clampActivityAmount(filter.unit, filter.amount);
  return amount * (filter.unit === 'week' ? WEEK_MS : DAY_MS);
}

/**
 * Returns the latest activity timestamp (epoch ms) for a ticket across updatedAt,
 * createdAt, activityLog, comments, and workLog.
 */
export function getTicketActivityTime(ticket: Ticket): number {
  let latest = 0;
  const consider = (iso?: string | null) => {
    if (!iso) return;
    const ms = Date.parse(iso);
    if (!Number.isNaN(ms) && ms > latest) {
      latest = ms;
    }
  };

  consider(ticket.updatedAt);
  consider(ticket.createdAt);

  for (const entry of ticket.activityLog ?? []) {
    consider(entry.at);
  }
  for (const comment of ticket.comments ?? []) {
    consider(comment.at);
    consider(comment.editedAt);
  }
  for (const log of ticket.workLog ?? []) {
    consider(log.at);
    consider(log.updatedAt);
  }

  return latest;
}

/** Returns true if the ticket falls within the active activity window (or if the filter is off). */
export function matchesActivityFilter(
  ticket: Ticket,
  filter: ActivityFilterState,
  nowMs: number = Date.now(),
): boolean {
  if (!filter.enabled) return true;
  const activityAt = getTicketActivityTime(ticket);
  if (activityAt <= 0) return false;
  const windowMs = getActivityWindowMs(filter);
  const ageMs = Math.max(0, nowMs - activityAt);
  return ageMs <= windowMs;
}

/** Formats an age in milliseconds into a compact relative badge label such as "Now", "3h", or "5d". */
export function formatRelativeAgeShort(ageMs: number): string {
  const safeMs = Math.max(0, ageMs);
  const mins = Math.floor(safeMs / 60_000);
  if (mins < 1) return 'Now';
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 28) return `${days}d`;
  const weeks = Math.floor(days / 7);
  return `${weeks}w`;
}

/** Formats an age in milliseconds into a readable relative phrase such as "2 hours ago". */
export function formatRelativeAgeLong(ageMs: number): string {
  const safeMs = Math.max(0, ageMs);
  const mins = Math.floor(safeMs / 60_000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} ${mins === 1 ? 'min' : 'mins'} ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} ${hours === 1 ? 'hour' : 'hours'} ago`;
  const days = Math.floor(hours / 24);
  return `${days} ${days === 1 ? 'day' : 'days'} ago`;
}

const TIER_DESCRIPTIONS: Record<ActivityRecencyTier, string> = {
  fresh: 'Very recent',
  recent: 'Recent',
  moderate: 'Mid-range',
  aging: 'Getting older',
  fading: 'Near cutoff',
};

/** Maps a normalized age ratio (0 = fresh, 1 = cutoff edge) to a recency tier. */
export function tierForRatio(ratio: number): ActivityRecencyTier {
  if (ratio <= 0.15) return 'fresh';
  if (ratio <= 0.4) return 'recent';
  if (ratio <= 0.65) return 'moderate';
  if (ratio <= 0.85) return 'aging';
  return 'fading';
}

/** Computes recency tier and display labels for a ticket when the activity filter is enabled, or null when off. */
export function getTicketActivityRecency(
  ticket: Ticket,
  filter: ActivityFilterState,
  nowMs: number = Date.now(),
): TicketActivityRecency | null {
  if (!filter.enabled) return null;
  const activityAt = getTicketActivityTime(ticket);
  if (activityAt <= 0) return null;
  const windowMs = getActivityWindowMs(filter);
  const ageMs = Math.max(0, nowMs - activityAt);
  const ratio = Math.min(1, Math.max(0, ageMs / windowMs));
  const tier = tierForRatio(ratio);
  const shortLabel = formatRelativeAgeShort(ageMs);
  const detailLabel = `Active ${formatRelativeAgeLong(ageMs)} · ${TIER_DESCRIPTIONS[tier]}`;
  return {
    tier,
    ratio,
    ageMs,
    activityAt,
    shortLabel,
    detailLabel,
  };
}

/** Formats the activity filter state into a compact chip label ("Last 2w", "Last 5d", or "Off"). */
export function formatActivityFilterShort(filter: ActivityFilterState): string {
  if (!filter.enabled) return 'Off';
  const unitChar = filter.unit === 'week' ? 'w' : 'd';
  return `Last ${filter.amount}${unitChar}`;
}

/** Formats the activity filter state into a full description ("Last 2 weeks", "Last 1 day", or "Off (showing all)"). */
export function formatActivityFilterLong(filter: ActivityFilterState): string {
  if (!filter.enabled) return 'Off (showing all)';
  const unitWord =
    filter.unit === 'week' ? (filter.amount === 1 ? 'week' : 'weeks') : filter.amount === 1 ? 'day' : 'days';
  return `Last ${filter.amount} ${unitWord}`;
}
