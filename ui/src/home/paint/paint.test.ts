// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { LockView } from '../lock/LockView';
import { boxOf } from '../layout';
import { createElement } from 'react';
import table from './colours.json';
import { DRAWINGS } from './drawings';
import { aboutIn, ITEMS, matching } from '../arrange/catalog';
import { brush } from '../widgets/moreArt';
import { Rest } from '../lock/Widgets';
import type { HomeSnapshot } from '../types';
import { Card } from '../Card';
import type { CardView } from '../cards';
import { PaintingContext } from './context';
import { Painting } from '../Painting';
import { offered, paintingOf, previewOf, type PaintingId } from './paintings';
import { installPaintings, paintingCss, variablesOf } from './styles';

const colour = (painting: string, name: string) =>
  table.colours.find((row) => row.name === name)!.values[table.paintings.indexOf(painting)];

describe('the table of colours', () => {
  it('has thirty colours, one column for each painting', () => {
    expect(table.colours).toHaveLength(30);
    expect(table.colours.every((row) => row.values.length === table.paintings.length)).toBe(true);
  });

  it('gives The Starry Night the colours of the tokens', () => {
    const tokens = readFileSync(join(process.cwd(), 'src/home/tokens.css'), 'utf8');
    for (const row of table.colours) expect(tokens).toContain(`${row.token}: ${row.values[0]};`);
    expect(variablesOf('starry')).toEqual({});
    expect(paintingCss()).not.toContain("data-painting='starry'");
  });

  it('gives no two meanings the same colour in one painting', () => {
    const meanings = ['needs you', 'work', 'done', 'review', 'own AI', 'overdue', 'red'];
    for (const painting of table.paintings) {
      const used = meanings.map((name) => colour(painting, name));
      expect(new Set(used).size, painting).toBe(meanings.length);
    }
  });

  it('keeps "needs you" warm, and gives the Snowy city its small corners', () => {
    expect(variablesOf('flowers')['--orange']).toBe('#f0803a');
    expect(variablesOf('city')['--radius-24']).toBe('6px');
    expect(variablesOf('lilies')['--radius-24']).toBeUndefined();
  });

  it('puts the rules into the page once', () => {
    installPaintings();
    installPaintings();
    expect(document.querySelectorAll('#home-paintings')).toHaveLength(1);
    expect(document.getElementById('home-paintings')?.textContent).toContain(".desk[data-painting='flowers']");
  });
});

describe('the chosen painting', () => {
  afterEach(() => localStorage.clear());

  it('is The Starry Night for a name this version does not know', () => {
    for (const value of ['rothko', '', undefined, 7, null]) expect(paintingOf(value)).toBe('starry');
  });

  it('offers only paintings that have their files and their small picture', () => {
    expect(offered()[0]).toBe('starry');
    for (const id of offered()) expect(previewOf(id), id).toBeDefined();
  });

  it('is worn by the lock screen', () => {
    const box = boxOf(1600, 1000);
    render(
      createElement(LockView, {
        preview: true,
        background: 'rothko',
        box,
        data: null,
        state: 'ready',
        since: null,
        now: 0,
        prefs: { show: 'picture', titles: 'shown' },
      }),
    );
    expect(document.querySelector('.desk')?.getAttribute('data-painting')).toBe('starry');
    expect(screen.queryByRole('main')).toBeNull();
  });
});

describe('the drawings', () => {
  it('are there for every painting but The Starry Night, and draw all six', () => {
    expect(offered().filter((id) => id !== 'starry' && !DRAWINGS[id])).toEqual([]);
    expect(Object.keys(DRAWINGS)).toEqual(['sunrise', 'lilies', 'magpie', 'flowers', 'city', 'garden']);
    for (const d of Object.values(DRAWINGS)) {
      const { container, unmount } = render(
        createElement(
          'svg',
          null,
          d.big(100, 60, 64, 'warm'),
          d.big(100, 60, 63, 'work'),
          d.big(100, 60, 31, 'help'),
          d.small(84, 38, 15),
          d.tip(120, 110, true),
          d.tip(160, 110, false),
          d.usage(232, 72, 30, 0.62),
          d.day(18, 118, 30, 60, 'highest'),
          d.day(56, 118, 30, 40, 'today'),
          d.check('var(--green)', 'var(--paint-roof-bad)', createElement('path', { d: 'M27 41l10 10' })),
        ),
      );
      expect(container.querySelectorAll('circle, path, rect, ellipse').length).toBeGreaterThan(20);
      expect(container.innerHTML).not.toContain('NaN');
      unmount();
    }
  });

  it("marks the steps of a whole card with the painting's own small drawing", () => {
    const card = { key: 'KAN-1', team: 'Team', title: 'T', line: '', done: 2, total: 4, tone: 'running' } as CardView;
    const mark = (painting: PaintingId) => {
      const { container, unmount } = render(
        createElement(
          PaintingContext.Provider,
          { value: painting },
          createElement(Card, { card, whole: true, x: 0, y: 0, now: 0, off: false, onOpen: () => undefined }),
        ),
      );
      const html = container.querySelector('.tk-star')?.innerHTML;
      unmount();
      return html;
    };
    expect(new Set(offered().map(mark)).size).toBe(offered().length);
  });

  it('draws a whole pad, sun or tree for a window nothing is used of, and none of it for one used up', () => {
    const at = (id: keyof typeof DRAWINGS, used: number) => {
      const { container, unmount } = render(createElement('svg', null, DRAWINGS[id]!.usage(232, 72, 30, used)));
      const html = container.innerHTML;
      unmount();
      return html;
    };
    // the green pad of Water Lilies is what is left
    expect(at('lilies', 0)).toContain('#5DAE74');
    expect(at('lilies', 0)).toMatch(/<circle[^>]*fill="#5DAE74"/);
    expect(at('lilies', 1)).not.toMatch(/<circle[^>]*fill="#5DAE74"/);
    for (const id of offered().filter((i) => i !== 'starry')) {
      const paint = id as keyof typeof DRAWINGS;
      expect(at(paint, 0), id).not.toBe(at(paint, 1));
      expect(at(paint, 1), id).not.toContain('NaN');
    }
  });
});

describe('the marker at the tip of a ticket', () => {
  const marked = (state: 'working' | 'own', d: (typeof DRAWINGS)[keyof typeof DRAWINGS]) => {
    const { container, unmount } = render(createElement('svg', null, brush(0.5, state, d)));
    // the two states differ in the colour of their stroke only
    const html = container.innerHTML.replace(/var\(--paint-indigo\)|var\(--blue\)/g, 'stroke');
    unmount();
    return html;
  };

  it('is the painting own marker on the ticket of your Claude Code too', () => {
    for (const d of Object.values(DRAWINGS)) {
      expect(marked('own', d)).toBe(marked('working', d));
    }
  });
});

describe('the quiet night on the lock screen', () => {
  const rings = (painting: PaintingId) => {
    const snapshot = { reviews: [], doneToday: 3 } as unknown as HomeSnapshot;
    const rest = createElement(Rest, { box: boxOf(1600, 1000), snapshot, now: 0 });
    const { container, unmount } = render(createElement(PaintingContext.Provider, { value: painting }, rest));
    const found = container.querySelectorAll('.t-cypress circle[stroke-dasharray="4 7"]').length;
    unmount();
    return found;
  };

  it('draws the stars of The Starry Night in that painting only', () => {
    expect(rings('starry')).toBe(5);
    for (const painting of Object.keys(DRAWINGS) as PaintingId[]) expect(rings(painting)).toBe(0);
  });
});

describe('the clock of Woman in the Garden', () => {
  const left = (background: string, width: number, height: number) => {
    const { container, unmount } = render(
      createElement(LockView, {
        background,
        box: boxOf(width, height),
        data: null,
        state: 'ready',
        since: null,
        now: 0,
        prefs: { show: 'board', titles: 'shown' },
      }),
    );
    const box = boxOf(width, height);
    const at = Number.parseInt(container.querySelector<HTMLElement>('.lock-time')!.style.left, 10);
    unmount();
    return (at + 170) / box.width;
  };

  it('stands clear of the white roses on wide screens, and in the middle everywhere else', () => {
    for (const [w, h] of [
      [1920, 1080],
      [2560, 1080],
    ])
      expect(left('garden', w, h)).toBeCloseTo(0.22, 1);
    for (const [w, h] of [
      [1600, 1000],
      [1080, 1920],
    ])
      expect(left('garden', w, h)).toBeCloseTo(0.5, 1);
    expect(left('sunrise', 1920, 1080)).toBeCloseTo(0.5, 1);
  });
});

describe('what the gallery says of a widget', () => {
  it('names no cypress and no star on a painting that draws none', () => {
    const item = (id: string) => ITEMS.find((i) => i.id === id)!;
    expect(aboutIn(item('tokens'), 'starry')).toBe('One cypress for each day.');
    expect(aboutIn(item('tokens'), 'magpie')).toBe('One mark for each day.');
    expect(aboutIn(item('done_today'), 'garden')).toBe('One mark for each ticket.');
    expect(aboutIn(item('people'), 'garden')).toBe(item('people').about);
    // the search finds the words on screen
    const found = (query: string, painting: PaintingId) => matching(query, (id) => id, painting).map((i) => i.id);
    expect(found('mark for each', 'magpie')).toEqual(['tokens', 'done_today']);
    expect(found('cypress', 'magpie')).toEqual([]);
    expect(found('cypress', 'starry')).toEqual(['tokens']);
  });
});

describe('the moving parts', () => {
  it('stay the same elements when the window changes its size within a ratio, so they keep one beat', () => {
    for (const id of ['starry', 'lilies'] as const) {
      const at = (width: number, height: number) =>
        createElement(PaintingContext.Provider, { value: id }, createElement(Painting, { box: boxOf(width, height) }));
      const { container, rerender, unmount } = render(at(1920, 1080));
      const before = [...container.querySelectorAll('.strip img')];
      expect(before.length).toBeGreaterThan(3);
      for (const [width, height] of [
        [1919, 1080],
        [1920, 1040],
      ]) {
        rerender(at(width, height));
        expect(
          [...container.querySelectorAll('.strip img')].every((img, i) => img === before[i]),
          id,
        ).toBe(true);
      }
      unmount();
    }
  });
});
