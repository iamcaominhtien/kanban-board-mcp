import { describe, expect, it } from 'vitest';
import type { IdeaActivityEntry, IdeaReadiness } from '../../types/idea';
import { activityParts } from './IdeaDiscussion';
import { openSentence, readySentence, statusLabel } from './ideaShared';

const entry = (e: Partial<IdeaActivityEntry>): IdeaActivityEntry => ({
  id: '1',
  label: '',
  at: '2026-12-01T00:00:00',
  ...e,
});

describe('activity entries of stage and readiness rules', () => {
  it('shows a change of readiness with the words of the badge', () => {
    const parts = activityParts(
      entry({
        kind: 'readiness',
        label: 'Readiness: Not started → Growing',
        meta: { from: 'not_started', to: 'growing' },
      }),
    );
    expect(parts).toEqual({ subject: '', from: 'Not started', to: 'Growing' });
  });

  it('keeps project names with spaces whole', () => {
    const parts = activityParts(
      entry({
        kind: 'project',
        label: 'Project: No project → Kanban Board',
        meta: { from: 'No project', to: 'Kanban Board' },
      }),
    );
    expect(parts).toEqual({ subject: '', from: 'No project', to: 'Kanban Board' });
  });

  it('names where a new idea came from', () => {
    const parts = activityParts(entry({ kind: 'created', label: 'Created: From Doc “AI limits”, as a quick idea' }));
    expect(parts).toEqual({ subject: 'From Doc “AI limits”, as a quick idea' });
  });

  it('says when the board moved the stage by itself', () => {
    const parts = activityParts(
      entry({
        kind: 'stage',
        label: 'Stage: exploring → ready (by readiness)',
        meta: { from: 'exploring', to: 'ready', via: 'readiness' },
      }),
    );
    expect(parts).toEqual({ subject: '(by readiness)', from: 'exploring', to: 'ready' });
  });
});

describe('openSentence (what keeps an idea from Ready)', () => {
  const readiness = (r: Partial<IdeaReadiness>): IdeaReadiness => ({
    state: 'growing',
    total: 0,
    validated: 0,
    testing: 0,
    untested: 0,
    disproved: 0,
    highOpen: 0,
    highDisproved: 0,
    nextId: null,
    ...r,
  });

  it('counts the high-impact assumptions when there are any open', () => {
    expect(openSentence(readiness({ total: 3, highOpen: 1 }))).toBe('1 high-impact assumption is not validated yet.');
  });

  it('counts every open assumption when none is of high impact', () => {
    expect(openSentence(readiness({ total: 2, untested: 2 }))).toBe('2 assumptions are not validated yet.');
  });

  it('names the disproved one that is left when everything that matters is validated', () => {
    expect(openSentence(readiness({ total: 2, validated: 1, disproved: 1 }))).toBe(
      '1 assumption was disproved. Change or remove it before this counts as ready.',
    );
  });
});

describe('the words of the rail and the promoted card', () => {
  const readiness = (r: Partial<IdeaReadiness>) => ({ highOpen: 0, total: 0, validated: 0, disproved: 0, ...r });

  it('names a disproved assumption before the open ones', () => {
    expect(openSentence(readiness({ total: 3, validated: 1, untested: 1, disproved: 1 }) as IdeaReadiness)).toBe(
      '1 assumption was disproved. Change or remove it before this counts as ready.',
    );
  });

  it('does not speak of high-impact assumptions when a ready idea has none', () => {
    expect(readySentence([{ impact: 'low' }, { impact: 'medium' }])).toBe('Every assumption is validated.');
    expect(readySentence([{ impact: 'low' }, { impact: 'high' }])).toBe(
      'Every high-impact assumption is validated and none is disproved.',
    );
  });

  it('says a ticket status as the board does', () => {
    expect([statusLabel('todo'), statusLabel('in-progress'), statusLabel('done')]).toEqual([
      'To do',
      'In progress',
      'Done',
    ]);
  });
});
