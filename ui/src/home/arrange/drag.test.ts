import { describe, expect, it } from 'vitest';
import { boxOf, PITCH, slot } from '../layout';
import { squareAt } from './drag';

const box = boxOf(1600, 1000);
const grid = { cols: 10, rows: 3 };
const [left, top] = slot(box, { id: 'a', size: '1x1', col: 0, row: 0 });
const on = (dx: number, dy = 0) =>
  squareAt(box, grid, 2, '1x1', { left: left + dx, top: top + dy, pointerY: top + dy + 70 });

describe('where a carried widget lands', () => {
  it('takes the nearest square, also a little outside the shelf', () => {
    expect(on(2 * PITCH + 20)).toEqual({ col: 2, row: 0 });
    expect(on(-60)).toEqual({ col: 0, row: 0 });
    expect(on(9 * PITCH + 60)).toEqual({ col: 9, row: 0 });
    expect(on(0, 60)).toEqual({ col: 0, row: 0 });
  });

  it('cancels when it is let go well beside or below the shelf', () => {
    expect(on(-PITCH)).toBeNull();
    expect(on(10 * PITCH)).toBeNull();
    expect(on(0, 2 * PITCH)).toBeNull();
  });
});
