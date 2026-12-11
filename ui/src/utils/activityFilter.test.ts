// @vitest-environment jsdom
import { describe, expect, it, beforeEach } from 'vitest';
import type { Ticket } from '../types';
import {
  DAY_MS,
  DEFAULT_ACTIVITY_FILTER,
  WEEK_MS,
  formatActivityFilterLong,
  formatActivityFilterShort,
  getActivityWindowMs,
  getTicketActivityRecency,
  getTicketActivityTime,
  matchesActivityFilter,
  readActivityFilter,
  writeActivityFilter,
} from './activityFilter';

const NOW = Date.parse('2026-12-05T12:00:00.000Z');

function makeTicket(overrides: Partial<Ticket> = {}): Ticket {
  return {
    id: 'KB-1',
    projectId: 'p1',
    title: 'Sample ticket',
    description: '',
    type: 'task',
    status: 'todo',
    priority: 'medium',
    estimate: null,
    dueDate: null,
    startDate: null,
    tags: [],
    parentId: null,
    comments: [],
    acceptanceCriteria: [],
    subTasks: [],
    activityLog: [],
    workLog: [],
    testCases: [],
    wontDoReason: null,
    createdBy: null,
    assignee: null,
    blocks: [],
    blockedBy: [],
    blockDoneIfAcsIncomplete: false,
    blockDoneIfTcsIncomplete: false,
    links: [],
    createdAt: new Date(NOW - 30 * DAY_MS).toISOString(),
    updatedAt: new Date(NOW - 2 * DAY_MS).toISOString(),
    ...overrides,
  };
}

describe('activityFilter', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('defaults to enabled last 2 weeks', () => {
    expect(DEFAULT_ACTIVITY_FILTER).toEqual({ enabled: true, unit: 'week', amount: 2 });
    expect(readActivityFilter()).toEqual({ enabled: true, unit: 'week', amount: 2 });
    expect(getActivityWindowMs(DEFAULT_ACTIVITY_FILTER)).toBe(2 * WEEK_MS);
    expect(formatActivityFilterShort(DEFAULT_ACTIVITY_FILTER)).toBe('Last 2w');
    expect(formatActivityFilterLong(DEFAULT_ACTIVITY_FILTER)).toBe('Last 2 weeks');
  });

  it('persists and reads custom week/day filter state', () => {
    writeActivityFilter({ enabled: true, unit: 'day', amount: 5 });
    expect(readActivityFilter()).toEqual({ enabled: true, unit: 'day', amount: 5 });

    writeActivityFilter({ enabled: false, unit: 'week', amount: 4 });
    expect(readActivityFilter()).toEqual({ enabled: false, unit: 'week', amount: 4 });
    expect(formatActivityFilterShort({ enabled: false, unit: 'week', amount: 4 })).toBe('Off');
  });

  it('computes latest activity time across updatedAt, comments, activityLog, and workLog', () => {
    const commentIso = new Date(NOW - 3 * 60 * 60 * 1000).toISOString();
    const ticket = makeTicket({
      updatedAt: new Date(NOW - 10 * DAY_MS).toISOString(),
      comments: [{ id: 'c1', text: 'Ping', author: 'user', at: commentIso }],
    });
    expect(getTicketActivityTime(ticket)).toBe(Date.parse(commentIso));
  });

  it('filters tickets inside vs outside the active week/day window and passes all when disabled', () => {
    const inside = makeTicket({ updatedAt: new Date(NOW - 10 * DAY_MS).toISOString() });
    const outside = makeTicket({ updatedAt: new Date(NOW - 16 * DAY_MS).toISOString() });

    expect(matchesActivityFilter(inside, DEFAULT_ACTIVITY_FILTER, NOW)).toBe(true);
    expect(matchesActivityFilter(outside, DEFAULT_ACTIVITY_FILTER, NOW)).toBe(false);

    // Day range: 3 days
    const dayFilter = { enabled: true, unit: 'day' as const, amount: 3 };
    const twoDaysAgo = makeTicket({ updatedAt: new Date(NOW - 2 * DAY_MS).toISOString() });
    const fourDaysAgo = makeTicket({ updatedAt: new Date(NOW - 4 * DAY_MS).toISOString() });
    expect(matchesActivityFilter(twoDaysAgo, dayFilter, NOW)).toBe(true);
    expect(matchesActivityFilter(fourDaysAgo, dayFilter, NOW)).toBe(false);

    // Disabled filter lets everything through
    const offFilter = { ...DEFAULT_ACTIVITY_FILTER, enabled: false };
    expect(matchesActivityFilter(outside, offFilter, NOW)).toBe(true);
  });

  it('assigns recency tiers from fresh to fading and returns null when disabled', () => {
    const filter = DEFAULT_ACTIVITY_FILTER; // 14 days
    const fresh = makeTicket({ updatedAt: new Date(NOW - 4 * 60 * 60 * 1000).toISOString() });
    const recent = makeTicket({ updatedAt: new Date(NOW - 4 * DAY_MS).toISOString() });
    const moderate = makeTicket({ updatedAt: new Date(NOW - 7 * DAY_MS).toISOString() });
    const aging = makeTicket({ updatedAt: new Date(NOW - 11 * DAY_MS).toISOString() });
    const fading = makeTicket({ updatedAt: new Date(NOW - 13 * DAY_MS).toISOString() });

    expect(getTicketActivityRecency(fresh, filter, NOW)?.tier).toBe('fresh');
    expect(getTicketActivityRecency(recent, filter, NOW)?.tier).toBe('recent');
    expect(getTicketActivityRecency(moderate, filter, NOW)?.tier).toBe('moderate');
    expect(getTicketActivityRecency(aging, filter, NOW)?.tier).toBe('aging');
    expect(getTicketActivityRecency(fading, filter, NOW)?.tier).toBe('fading');

    expect(getTicketActivityRecency(fresh, { ...filter, enabled: false }, NOW)).toBeNull();
  });
});
