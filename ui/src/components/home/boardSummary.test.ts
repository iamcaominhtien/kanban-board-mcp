import { describe, expect, it } from 'vitest';
import type { BoardRun } from '../../types/ai';
import type { Member, Ticket } from '../../types';
import { boardSummary, localDay } from './boardSummary';

const NOW = new Date(2026, 11, 24, 10, 0);
const YESTERDAY = '2026-12-23';
const TODAY = '2026-12-24';

const ticket = (id: string, extra: Partial<Ticket> = {}) =>
  ({ id, title: id, status: 'todo', priority: 'medium', dueDate: null, blockedBy: [], ...extra }) as Ticket;
const run = (state: BoardRun['state']) => ({ state }) as BoardRun;
const ids = (rows: { ticket: Ticket }[]) => rows.map((r) => r.ticket.id);

describe('boardSummary', () => {
  it('sorts the example of the plan into the three groups and counts the scene', () => {
    const tickets = [
      ticket('A-1', { status: 'review' }),
      ticket('A-2', { status: 'in-progress' }),
      ticket('A-3', { priority: 'high', dueDate: YESTERDAY }),
      ticket('A-4', { status: 'in-progress', blockedBy: ['A-2'] }),
      ticket('A-5', { status: 'done', completedAt: new Date(2026, 11, 24, 0, 5).toISOString() }),
    ];
    const s = boardSummary(tickets, { 'A-2': run('running') }, [], NOW);
    expect(s.waiting.map((r) => [r.ticket.id, r.reason])).toEqual([
      ['A-3', 'Overdue'],
      ['A-1', 'Waiting for review'],
    ]);
    expect(ids(s.inProgress)).toEqual(['A-2']);
    expect(ids(s.blocked)).toEqual(['A-4']);
    expect([s.doneToday, s.aiWorking, s.inReview]).toEqual([1, 1, 1]);
  });

  it('shows the first reason that applies, and puts a waiting ticket in no other group', () => {
    const t = ticket('A-1', { status: 'review', dueDate: YESTERDAY, pending: true });
    expect(boardSummary([t], { 'A-1': run('needs_input') }, [], NOW).waiting[0].reason).toBe('AI is asking');
    expect(boardSummary([t], { 'A-1': run('failed') }, [], NOW).waiting[0].reason).toBe('AI run failed');
    expect(boardSummary([t], { 'A-1': run('timed_out') }, [], NOW).waiting[0].reason).toBe('AI run failed');
    const s = boardSummary([t], undefined, [], NOW);
    expect(s.waiting[0].reason).toBe('Waiting for review');
    expect(s.blocked).toEqual([]);
  });

  it('counts a review by an AI member as in progress, not as waiting on the person', () => {
    const members = [{ id: 'bot', kind: 'ai' } as Member];
    const s = boardSummary([ticket('A-1', { status: 'review', reviewRequestedFrom: 'bot' })], {}, members, NOW);
    expect(s.waiting).toEqual([]);
    expect(ids(s.inProgress)).toEqual(['A-1']);
    expect(s.inReview).toBe(1);
  });

  it('waits on the person when the AI reviewer was removed', () => {
    const members = [{ id: 'gone', kind: 'ai_removed' } as Member];
    const s = boardSummary([ticket('A-1', { status: 'review', reviewRequestedFrom: 'gone' })], {}, members, NOW);
    expect(s.waiting.map((r) => r.reason)).toEqual(['Waiting for review']);
  });

  it('reads due dates by their day, also when they carry a time', () => {
    const s = boardSummary(
      [ticket('A-1', { dueDate: `${TODAY}T23:59:00Z` }), ticket('A-2', { dueDate: '2026-12-25' })],
      {},
      [],
      NOW,
    );
    expect(s.waiting.map((r) => r.reason)).toEqual(['Due today']);
  });

  it('counts a ticket finished today by the local day of its time stamp', () => {
    const late = new Date(2026, 11, 23, 23, 59);
    const early = new Date(2026, 11, 24, 0, 1);
    const s = boardSummary(
      [
        ticket('A-1', { status: 'done', completedAt: late.toISOString() }),
        ticket('A-2', { status: 'done', completedAt: early.toISOString() }),
        ticket('A-3', { status: 'done' }),
      ],
      {},
      [],
      NOW,
    );
    expect(s.doneToday).toBe(1);
    expect(localDay(early)).toBe(TODAY);
  });

  it('is not blocked by a ticket that is closed or gone, and leaves closed tickets out', () => {
    const s = boardSummary(
      [
        ticket('A-1', { status: 'done' }),
        ticket('A-2', { status: 'wont_do', dueDate: YESTERDAY }),
        ticket('A-3', { status: 'in-progress', blockedBy: ['A-1', 'A-2', 'gone'] }),
        ticket('A-4', { pending: true }),
        ticket('A-5'),
      ],
      {},
      [],
      NOW,
    );
    expect(ids(s.inProgress)).toEqual(['A-3']);
    expect(ids(s.blocked)).toEqual(['A-4']);
    expect(s.waiting).toEqual([]);
  });

  it('orders by priority, then the earliest due date, then the number', () => {
    const s = boardSummary(
      [
        ticket('A-10', { status: 'in-progress' }),
        ticket('A-9', { status: 'in-progress' }),
        ticket('A-3', { status: 'in-progress', dueDate: '2027-01-02' }),
        ticket('A-4', { status: 'in-progress', priority: 'critical' }),
        ticket('A-5', { status: 'testing', priority: 'low' }),
      ],
      {},
      [],
      NOW,
    );
    expect(ids(s.inProgress)).toEqual(['A-4', 'A-3', 'A-9', 'A-10', 'A-5']);
  });

  it('keeps every row and the true number on a large board with long, non-Latin titles', () => {
    const title = 'Việc dài 漢字 '.repeat(30);
    const tickets = Array.from({ length: 500 }, (_, i) =>
      ticket(`A-${i}`, i < 100 ? { status: 'done', completedAt: NOW.toISOString() } : { status: 'review', title }),
    );
    const s = boardSummary(tickets, {}, [], NOW);
    expect([s.doneToday, s.inReview, s.waiting.length]).toEqual([100, 400, 400]);
  });
});
