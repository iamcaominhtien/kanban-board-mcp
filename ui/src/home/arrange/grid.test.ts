import { describe, expect, it } from 'vitest';
import { keyOf, type Place, type WidgetSize } from '../layout';
import { carried, narrowed } from '../places';
import { add, inside, merged, nudge, overlaps, resize, settle, tidy, without, type Direction, type Grid } from './grid';

const place = (id: string, size: WidgetSize, col: number, row: number): Place => ({ id, size, col, row });

/** The same numbers on every run. */
function random(seed: number) {
  let state = seed;
  return (below: number) => {
    state = (state * 48271) % 2147483647;
    return state % below;
  };
}

const SIZES: WidgetSize[] = ['1x1', '2x1', '2x2', '4x1'];
const WAYS: Direction[] = ['left', 'right', 'up', 'down'];

function faults(grid: Grid, places: Place[]): string[] {
  const found = places.filter((p) => !inside(grid, p)).map((p) => `${keyOf(p)} is outside`);
  places.forEach((a, i) => {
    places.slice(i + 1).forEach((b) => {
      if (overlaps(a, b)) found.push(`${keyOf(a)} lies under ${keyOf(b)}`);
    });
  });
  return found;
}

describe('the squares of the shelf', () => {
  it('keep every widget inside and none under another, over 1,000 random steps', () => {
    for (const grid of [
      { cols: 10, rows: 3 },
      { cols: 6, rows: 4 },
    ]) {
      const next = random(511);
      let places: Place[] = [];
      let changed = 0;
      for (let i = 0; i < 1000; i++) {
        const one = places.length ? places[next(places.length)] : null;
        const size = SIZES[next(SIZES.length)];
        const step = one ? next(5) : 0;
        let after: Place[] | null = null;
        if (step === 0) after = add(grid, places, { id: `w${i}`, size });
        else if (step === 1)
          after = settle(grid, places, { ...one!, col: next(12), row: next(5) }, one)?.places ?? null;
        else if (step === 2) after = nudge(grid, places, keyOf(one!), WAYS[next(4)])?.places ?? null;
        else if (step === 3) after = resize(grid, places, keyOf(one!), size);
        else after = without(places, keyOf(one!));
        if (after) changed += 1;
        places = after ?? places;
        expect(faults(grid, places), `step ${i}`).toEqual([]);
      }
      // the steps did something: a test of nothing but refusals would pass too
      expect(changed).toBeGreaterThan(500);
    }
  });

  it('adds row by row from the bottom left, and says when there is no room', () => {
    const grid = { cols: 4, rows: 2 };
    const one = add(grid, [place('a', '2x1', 0, 0)], { id: 'b', size: '2x1' })!;
    expect(one[1]).toMatchObject({ col: 2, row: 0 });
    expect(add(grid, one, { id: 'c', size: '1x1' })![2]).toMatchObject({ col: 0, row: 1 });
    expect(add(grid, one, { id: 'c', size: '4x1' })![2]).toMatchObject({ col: 0, row: 1 });
    expect(add(grid, [place('a', '2x2', 0, 0), place('b', '2x2', 2, 0)], { id: 'c', size: '1x1' })).toBeNull();
  });

  it('lets two widgets change places, by a drop and by an arrow', () => {
    const grid = { cols: 4, rows: 2 };
    const places = [place('a', '2x1', 0, 0), place('b', '1x1', 2, 0)];
    const dropped = settle(grid, places, { ...places[0], col: 2 }, places[0])!;
    expect(dropped.swapped).toEqual(['b']);
    expect(dropped.places.map((p) => [p.id, p.col, p.row])).toEqual([
      ['a', 2, 0],
      ['b', 0, 0],
    ]);
    const nudged = nudge(grid, places, 'a', 'right')!;
    expect(nudged.places.map((p) => [p.id, p.col])).toEqual([
      ['a', 1],
      ['b', 0],
    ]);
  });

  it('keeps the bottom left corner of a widget that changes its size, else takes the first free place', () => {
    const grid = { cols: 4, rows: 2 };
    expect(resize(grid, [place('a', '1x1', 1, 0)], 'a', '2x1')![0]).toMatchObject({ col: 1, row: 0, size: '2x1' });
    const full = [place('a', '1x1', 3, 0), place('b', '1x1', 2, 0)];
    expect(resize(grid, full, 'a', '2x1')![0]).toMatchObject({ col: 0, row: 0 });
    expect(resize(grid, full, 'a', '4x1')![0]).toMatchObject({ col: 0, row: 1 });
  });

  it('drops a second of the same widget and one that lies under another', () => {
    const places = [place('a', '2x1', 0, 0), place('a', '1x1', 3, 0), place('b', '1x1', 1, 0), place('c', '1x1', 2, 0)];
    expect(tidy(places).map((p) => p.id)).toEqual(['a', 'c']);
  });
});

describe('a change on a narrow shelf', () => {
  it('goes into the whole list: the rest keeps its place, and nothing is lost under what was added', () => {
    const grid = { cols: 10, rows: 3 };
    const whole = [place('a', '1x1', 0, 0), place('new_ticket', '1x1', 9, 1), place('hidden', '2x1', 4, 0)];
    const before = [place('a', '1x1', 0, 0), place('new_ticket', '1x1', 5, 1)];
    const after = [place('new_ticket', '1x1', 5, 1), place('b', '2x1', 4, 0)];
    const next = merged(grid, whole, before, after);
    expect(next).toEqual([place('new_ticket', '1x1', 9, 1), place('hidden', '2x1', 0, 0), place('b', '2x1', 4, 0)]);
    expect(faults(grid, next)).toEqual([]);
  });

  it('is the change itself where nothing was narrowed', () => {
    const grid = { cols: 10, rows: 3 };
    const whole = [place('a', '1x1', 0, 0), place('b', '1x1', 1, 0)];
    const after = [place('a', '1x1', 1, 0), place('b', '1x1', 0, 0)];
    expect(merged(grid, whole, whole, after)).toEqual(after);
  });
});

describe('what a narrow window shows of a layout', () => {
  /** A size of the widget: the two the window keeps have their own, as the registry lists them. */
  const sizeOf = (id: string, next: (n: number) => number): WidgetSize => {
    if (id === 'new_ticket') return '1x1';
    return id === 'open_board' ? SIZES[next(2)] : SIZES[next(SIZES.length)];
  };

  it('has no widget under another, over 2,000 random layouts and every width', () => {
    const next = random(512);
    const grid = { cols: 16, rows: 3 };
    const ids = ['new_ticket', 'open_board', 'a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
    for (let i = 0; i < 2000; i++) {
      let places: Place[] = [];
      for (const id of ids) {
        const size = sizeOf(id, next);
        const one = place(id, size, next(grid.cols), next(grid.rows));
        if (inside(grid, one) && !places.some((p) => overlaps(p, one))) places = [...places, one];
      }
      for (let cols = 6; cols <= grid.cols; cols++) {
        const drawn = narrowed(places, cols).filter((p) => inside({ cols, rows: 3 }, p));
        expect(faults({ cols, rows: 3 }, drawn)).toEqual([]);
      }
    }
  });

  const design = { cols: 16, rows: 3 };

  it('keeps a widget put where New ticket was drawn, though Open board would slide onto it', () => {
    const whole = [place('new_ticket', '1x1', 5, 0), place('open_board', '2x1', 8, 0), place('a', '1x1', 0, 1)];
    const before = narrowed(whole, 6);
    const after = [place('new_ticket', '1x1', 0, 0), before[1], place('a', '1x1', 5, 0)];
    const drawn = narrowed(carried(design, whole, before, after, 6), 6);
    for (const one of after) expect(drawn).toContainEqual(one);
  });

  it('draws every widget where a step left it, over 2,000 random steps and every width', () => {
    const next = random(513);
    const ids = ['new_ticket', 'open_board', 'a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
    const ways: Direction[] = ['left', 'right', 'up', 'down'];
    let whole: Place[] = [];
    for (let i = 0; i < 2000; i++) {
      const cols = 6 + next(11);
      const window = { cols, rows: 3 };
      const before = narrowed(whole, cols).filter((p) => inside(window, p));
      const one = before[next(before.length || 1)];
      const id = ids[next(ids.length)];
      const fresh = whole.some((p) => p.id === id) ? null : add(window, before, { id, size: sizeOf(id, next) });
      const after =
        [
          fresh,
          one && nudge(window, before, keyOf(one), ways[next(4)])?.places,
          one && resize(window, before, keyOf(one), sizeOf(one.id, next)),
          one && without(before, keyOf(one)),
        ][next(4)] ?? fresh;
      if (!after) continue;
      whole = carried(design, whole, before, after, cols);
      const drawn = narrowed(whole, cols);
      for (const p of after) expect(drawn).toContainEqual(p);
      // a layout that has grown past the rows of the design starts again
      if (whole.some((p) => !inside(design, p))) whole = [];
    }
  });
});
