// @vitest-environment jsdom
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { AssumptionImpact, AssumptionState, IdeaActivityEntry, IdeaReadiness } from '../../types/idea';
import { activityParts } from './IdeaDiscussion';
import {
  archivedBy,
  ReadinessBadge,
  longAge,
  openSentence,
  readySentence,
  sourceLine,
  statusLabel,
} from './ideaShared';
import { sourceName } from './ideaSource';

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

  const some = (...states: [AssumptionState, AssumptionImpact][]) =>
    states.map(([state, impact]) => ({ state, impact }));

  it('counts the high-impact assumptions when there are any open, and says how far they are', () => {
    expect(
      openSentence(
        readiness({ total: 3, highOpen: 2 }),
        some(['testing', 'high'], ['untested', 'high'], ['untested', 'low']),
      ),
    ).toBe('2 high-impact assumptions are not validated yet: one is being tested, one is untested.');
    expect(openSentence(readiness({ total: 1, highOpen: 1 }), some(['testing', 'high']))).toBe(
      '1 high-impact assumption is not validated yet: it is being tested.',
    );
  });

  it('counts every open assumption when none is of high impact, without the words high-impact', () => {
    expect(openSentence(readiness({ total: 2 }), some(['untested', 'low'], ['untested', 'medium']))).toBe(
      '2 assumptions are not validated yet: both are untested.',
    );
    expect(
      openSentence(readiness({ total: 3 }), some(['untested', 'low'], ['untested', 'low'], ['untested', 'low'])),
    ).toBe('3 assumptions are not validated yet: all are untested.');
  });

  it('names the disproved one that is left when everything that matters is validated', () => {
    expect(openSentence(readiness({ total: 2, disproved: 1 }), some(['validated', 'low'], ['disproved', 'low']))).toBe(
      '1 assumption was disproved. Change or remove it before this counts as ready.',
    );
  });

  it('gives the same reason in the tooltip of the badge', () => {
    const tip = (r: Partial<IdeaReadiness>) =>
      renderToStaticMarkup(<ReadinessBadge readiness={readiness(r)} />).match(/title="([^"]*)"/)![1];
    expect(tip({ total: 2, highOpen: 1 })).toBe('High-impact assumptions are still open.');
    expect(tip({ total: 2 })).toBe('Some assumptions are not validated yet.');
    expect(tip({ total: 2, disproved: 1 })).toBe('An assumption was disproved.');
    expect(tip({ state: 'ready', total: 2, validated: 2 })).toBe('Every assumption is validated.');
  });
});

describe('longAge (Last touched)', () => {
  it('writes hours and minutes out', () => {
    const ago = (minutes: number) => new Date(Date.now() - minutes * 60000).toISOString();
    expect([longAge(ago(5)), longAge(ago(61)), longAge(ago(130))]).toEqual([
      '5 minutes ago',
      '1 hour ago',
      '2 hours ago',
    ]);
  });
});

describe('the words of the rail and the promoted card', () => {
  const readiness = (r: Partial<IdeaReadiness>) => ({ highOpen: 0, total: 0, validated: 0, disproved: 0, ...r });

  it('names a disproved assumption before the open ones', () => {
    expect(
      openSentence(readiness({ total: 3, disproved: 1 }) as IdeaReadiness, [
        { state: 'untested', impact: 'low' },
        { state: 'disproved', impact: 'low' },
      ]),
    ).toBe('1 assumption was disproved. Change or remove it before this counts as ready.');
  });

  it('does not speak of high-impact assumptions when a ready idea has none', () => {
    expect(readySentence([{ impact: 'low' }, { impact: 'medium' }])).toBe('Every assumption is validated.');
    expect(readySentence([{ impact: 'low' }, { impact: 'high' }])).toBe(
      'Every high-impact assumption is validated and none is disproved.',
    );
  });

  it('says a ticket status as the board does', () => {
    expect([statusLabel('todo'), statusLabel('in-progress'), statusLabel('done'), statusLabel('wont_do')]).toEqual([
      'To do',
      'In progress',
      'Done',
      "Won't do",
    ]);
  });
});

describe('a source sent without a label', () => {
  it('is named by what it is, not by the id of a page', () => {
    const doc = { source: 'doc' as const, sourceRef: { id: '17ea6368-17c2-4203-9b86-f76d5436c4dd' } };
    expect(sourceName(doc)).toBe('A Doc');
    expect(sourceLine({ ...doc, createdBy: null })).toBe('from a Doc');
    expect(sourceName({ source: 'comment', sourceRef: { id: doc.sourceRef.id, place: 'doc' } })).toBe(
      'A comment in a Doc',
    );
    expect(sourceName({ source: 'ticket', sourceRef: { id: 'KAN-6' } })).toBe('KAN-6');
    expect(sourceName({ source: 'doc', sourceRef: { id: doc.sourceRef.id, label: doc.sourceRef.id } })).toBe('A Doc');
  });
});

describe('what the board did by itself (gh-428)', () => {
  it('says why in the words of the stages, not as a person who "shipped"', () => {
    const parts = activityParts(
      entry({
        kind: 'stage',
        author: 'system',
        label: 'ALP-3 is Done: shipped',
        meta: { from: 'building', to: 'shipped' },
      }),
    );
    expect(parts.subject).toBe('ALP-3 is Done');
  });

  it('shows the words of a comment or a log entry, not its Markdown', () => {
    for (const kind of ['comment', 'assumption', 'log'])
      expect(activityParts(entry({ kind, label: 'Added: **bold** [text](https://a.com)' })).subject).toBe(
        'Added: bold text',
      );
  });
});

describe('what Activity and an archived idea say (gh-390, K6 and K12)', () => {
  it('names a changed impact and an outcome answer for what they are', () => {
    const impact = activityParts(
      entry({
        kind: 'assumption',
        label: 'Assumption edited',
        meta: { assumptionText: 'They pay', impactFrom: 'low', impactTo: 'high' },
      }),
    );
    expect(impact).toEqual({ subject: 'impact of “They pay”', from: 'low', to: 'high' });
    const answer = activityParts(
      entry({ kind: 'stage', label: 'Outcome after shipping: partly', meta: { outcome: 'partly' } }),
    );
    expect(answer).toEqual({ subject: 'after shipping', to: 'Partly' });
  });

  it('knows who archived an idea last, and says nothing when the trail does not', () => {
    const archive = (author: string) => entry({ kind: 'stage', author, meta: { from: 'inbox', to: 'archived' } });
    expect(archivedBy({ activityTrail: [archive('An'), archive('Mia')] })).toBe('Mia');
    expect(archivedBy({ activityTrail: [archive('user')] })).toBe('you');
    // a named person reads "you" for their own only, never for what somebody without a name did
    localStorage.setItem('kanbanActor', 'Mia');
    expect(archivedBy({ activityTrail: [archive('mia')] })).toBe('you');
    expect(archivedBy({ activityTrail: [archive('user')] })).toBe('someone else');
    localStorage.removeItem('kanbanActor');
    expect(archivedBy({ activityTrail: [entry({ kind: 'merge', author: 'Mia' })] })).toBeNull();
    expect(archivedBy({ activityTrail: [] })).toBeNull();
  });
});
