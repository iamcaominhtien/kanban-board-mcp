import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { IdeaEvidence, IdeaReadiness } from '../../types/idea';
import { evidenceSummary } from './ideaCards';
import { evidenceStrength, spreadDots } from './IdeaMatrix';
import { ReadinessBar, StagePill, ageLabel, countLine, shortDate } from './ideaShared';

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

describe('spreadDots (matrix labels)', () => {
  const PLOT = { width: 900, height: 600 };
  const dot = (x: number, y: number, label = 'People use it') => ({ x, y, label });

  it('moves dots of one place apart, inside their quarter, each with its label', () => {
    const out = spreadDots(
      Array.from({ length: 8 }, () => dot(0.6, 0.82)),
      PLOT,
    );
    const rows = out.map((d) => [d.y * PLOT.height, d.labelLeft, d.x] as const);
    rows.forEach(([y, left], i) =>
      rows.slice(i + 1).forEach(([y2, left2]) => left === left2 && expect(Math.abs(y - y2)).toBeGreaterThanOrEqual(20)),
    );
    out.forEach((d) => {
      expect(d.y).toBeGreaterThan(0.5);
      expect(d.x).toBeGreaterThan(0.5);
      expect(d.crowded).toBe(false);
    });
  });

  it('leaves dots that are far apart where they are', () => {
    const out = spreadDots([dot(0.1, 0.8), dot(0.6, 0.8)], PLOT);
    expect(out.map((d) => [d.x, d.y])).toEqual([
      [0.1, 0.8],
      [0.6, 0.8],
    ]);
  });

  it('puts the label on the left where it would leave the plot', () => {
    expect(spreadDots([dot(0.95, 0.8, 'x'.repeat(200))], PLOT)[0].labelLeft).toBe(true);
  });

  it('keeps every dot of a crowded board in its quarter and hides the labels that have no room', () => {
    const many = Array.from({ length: 800 }, (_, i) =>
      dot(i % 2 ? 0.46 : 0.6, i % 3 ? 0.82 : 0.22, 'Something that must be true for this to work'),
    );
    const out = spreadDots(many, PLOT);
    expect(out).toHaveLength(800);
    expect(out.filter((d) => d.x < 0.5)).toHaveLength(400);
    expect(out.filter((d) => d.y < 0.5)).toHaveLength(many.filter((d) => d.y < 0.5).length);
    expect(out.some((d) => d.crowded)).toBe(true);
  });

  it('keeps the label of what is settled on the settled side, or hides it', () => {
    const out = spreadDots(
      Array.from({ length: 40 }, (_, i) => dot(0.58 + (i % 9) / 100, 0.82, 'People know the budget up front')),
      PLOT,
    );
    const width = 'People know the budget up front'.length * 6.6 + 12;
    const left = out.filter((d) => d.labelLeft && !d.crowded);
    left.forEach((d) => expect(d.x * PLOT.width - 13 - width).toBeGreaterThanOrEqual(PLOT.width / 2));
    expect(out.filter((d) => !d.crowded).length).toBeGreaterThan(8);
  });

  it('labels a dot of a free quarter although the quarter beside it is full', () => {
    const open = Array.from({ length: 200 }, () => dot(0.1, 0.82, 'Something that must be true for this'));
    const out = spreadDots([...open, dot(0.6, 0.82, 'Settled')], PLOT);
    expect(out.find((d) => d.label === 'Settled')?.crowded).toBe(false);
  });

  it('finds room first for the label that must show', () => {
    const many = Array.from({ length: 60 }, () => dot(0.6, 0.82, 'People know the budget up front'));
    const out = spreadDots([...many, { ...dot(0.6, 0.8, 'It pays off (disproved)'), first: true }], PLOT);
    expect(out.find((d) => d.label.endsWith('(disproved)'))?.crowded).toBe(false);
  });

  it('never leaves a dot on a label that shows', () => {
    const out = spreadDots(
      Array.from({ length: 160 }, (_, i) => dot(0.1 + (i % 9) / 100, 0.82, `Extra idea ${i}`)),
      PLOT,
    );
    expect(out.some((d) => d.crowded)).toBe(true);
    // a label that shows is not covered by any dot: its first 40 px, next to its own dot, are free
    for (const d of out.filter((o) => !o.crowded))
      for (const other of out.filter((o) => o !== d && Math.abs(o.y - d.y) * PLOT.height < 16)) {
        const px = (other.x - d.x) * PLOT.width * (d.labelLeft ? -1 : 1);
        expect(px > 8 && px < 50).toBe(false);
      }
  });
});

describe('evidenceStrength (left or right of the middle)', () => {
  it('keeps what is still open on the left, however much evidence it has', () => {
    for (const state of ['untested', 'testing'] as const)
      for (const n of [0, 3, 50]) expect(evidenceStrength(state, n, 0.08)).toBeLessThan(0.5);
  });

  it('puts what is settled on the right, even without evidence', () => {
    for (const state of ['validated', 'disproved'] as const) expect(evidenceStrength(state, 0)).toBeGreaterThan(0.5);
  });

  it('moves right with evidence', () => {
    expect(evidenceStrength('untested', 2)).toBeGreaterThan(evidenceStrength('untested', 0));
  });
});

describe('evidenceSummary', () => {
  const ev = (kind: IdeaEvidence['kind'], ref = 'r', title = 't') => ({ kind, ref, title });

  it('counts by kind; a file that is an image is a picture', () => {
    expect(evidenceSummary([ev('file', 'mockups/a.PNG'), ev('comment'), ev('comment')])).toBe('2 comments, 1 picture');
    expect(evidenceSummary([ev('file', '/files/7?name=a', 'shot.webp'), ev('file', 'notes.md')])).toBe(
      '1 picture, 1 file',
    );
    expect(evidenceSummary([ev('sketch'), ev('sketch'), ev('ticket')])).toBe('1 ticket, 2 sketches');
  });

  it('is empty without evidence', () => {
    expect(evidenceSummary([])).toBe('');
  });
});

describe('ageLabel (the Updated column)', () => {
  const now = new Date(2026, 11, 23, 10, 0);
  const ago = (ms: number) => ageLabel(new Date(now.getTime() - ms).toISOString(), now);
  const H = 36e5;
  const D = 24 * H;

  it('says how long ago in words, never as a date', () => {
    expect([ago(20e3), ago(5 * 60e3), ago(2 * H), ago(23 * H), ago(D), ago(3 * D)]).toEqual([
      'just now',
      '5m ago',
      '2h ago',
      '23h ago',
      'Yesterday',
      '3 days ago',
    ]);
    expect([ago(7 * D), ago(21 * D), ago(38 * D), ago(100 * D), ago(800 * D)]).toEqual([
      '1 week ago',
      '3 weeks ago',
      '38 days ago',
      '3 months ago',
      '2 years ago',
    ]);
  });

  it('counts days by the calendar: 40 hours before ten in the morning is two days ago', () => {
    expect(ago(40 * H)).toBe('2 days ago');
  });
});

describe('countLine', () => {
  it('agrees with the numbers', () => {
    expect(countLine(14, 4)).toBe('14 active ideas · the 4 in the Inbox are not counted');
    expect(countLine(1, 1)).toBe('1 active idea · the 1 in the Inbox is not counted');
    expect(countLine(0, 0)).toBe('0 active ideas');
  });
});

describe('ReadinessBar', () => {
  it('draws the validated and disproved shares; what is being tested stays grey', () => {
    const html = renderToStaticMarkup(
      <ReadinessBar idea={{ readiness: readiness({ total: 4, validated: 2, disproved: 1, testing: 1 }) }} />,
    );
    expect(html).toContain('is-seg-validated" style="width:50%');
    expect(html).toContain('is-seg-disproved" style="width:25%');
    expect(html).not.toContain('testing');
    expect(html).toContain('2 of 4');
  });

  it('draws an empty bar without assumptions', () => {
    const html = renderToStaticMarkup(<ReadinessBar idea={{ readiness: readiness({}) }} />);
    expect(html).toContain('is-bar');
    expect(html).toContain('No assumptions');
    expect(html).not.toContain('NaN');
  });
});

describe('StagePill and shortDate', () => {
  it('shows the stage name with its icon', () => {
    const html = renderToStaticMarkup(<StagePill stage="exploring" />);
    expect(html).toContain('<svg');
    expect(html).toContain('Exploring');
  });

  it('formats a park date as a short date', () => {
    expect(shortDate(`${new Date().getFullYear()}-12-01`)).toBe('1 Dec');
  });
});
