import { describe, expect, test } from 'vitest';
import { readTextStyle, sayTextStyle, writeTextStyle } from '../textStyle';
import { besidePin } from './BesidePin';
import { MAP, mapBox, mapScale } from './MiniMap';
import { composing, matches, moveBefore, orderedPages } from './names';
import { TRADE_WORDS, plainWords } from './plainWords';
import { dropAt } from './useRowDrag';

describe('names', () => {
  test('a frame is found without accents, capitals or đ', () => {
    expect(matches('Hoá đơn điện tử', 'hoa don')).toBe(true);
    expect(matches('Hoá đơn điện tử', 'HOÁ ĐƠN')).toBe(true);
    expect(matches('Wrong password', 'PASS')).toBe(true);
    expect(matches('Sign in', 'pass')).toBe(false);
  });
  test('pages keep the order a person gave them, the others their place', () => {
    const page = (id: string, order?: number) => ({ id, name: id, order });
    expect(orderedPages([page('a'), page('b'), page('c')]).map((p) => p.id)).toEqual(['a', 'b', 'c']);
    expect(orderedPages([page('a', 2), page('b', 0), page('c', 1)]).map((p) => p.id)).toEqual(['b', 'c', 'a']);
  });
  test('one row moves before another, or to the end', () => {
    expect(moveBefore(['a', 'b', 'c'], 'c', 'a')).toEqual(['c', 'a', 'b']);
    expect(moveBefore(['a', 'b', 'c'], 'a', null)).toEqual(['b', 'c', 'a']);
    expect(moveBefore(['a', 'b', 'c'], 'b', 'b')).toEqual(['a', 'b', 'c']);
    expect([dropAt([10, 30, 50], 5), dropAt([10, 30, 50], 31), dropAt([10, 30, 50], 80)]).toEqual([0, 2, 3]);
  });
  test('Enter and Escape belong to an input method that is still building a word', () => {
    expect(composing({ isComposing: true })).toBe(true);
    expect(composing({ keyCode: 229 })).toBe(true);
    expect(composing({ keyCode: 13 })).toBe(false);
  });
});

describe('where things stand', () => {
  test('the map box is whole inside the map, whatever is on screen', () => {
    const m = mapScale([{ x: 0, y: 0, w: 1000, h: 600 }])!;
    for (const seen of [
      { x: 0, y: 0, w: 500, h: 300 },
      { x: -9000, y: -9000, w: 500, h: 300 },
      { x: 9000, y: 9000, w: 500, h: 300 },
      { x: -5000, y: -5000, w: 20000, h: 20000 },
    ]) {
      const b = mapBox(seen, m);
      expect(b.left).toBeGreaterThanOrEqual(0);
      expect(b.top).toBeGreaterThanOrEqual(0);
      expect(b.left + b.width).toBeLessThanOrEqual(MAP.w);
      expect(b.top + b.height).toBeLessThanOrEqual(MAP.h);
      expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(8);
    }
    expect(mapScale([])).toBeNull();
  });
  test('the card of a pin stands right of it, left when there is no room, and whole on the plane', () => {
    const card = { w: 288, h: 300 };
    const room = { w: 1000, h: 700 };
    expect(besidePin({ left: 100, top: 100, right: 128 }, card, room)).toEqual({ left: 138, top: 100 });
    expect(besidePin({ left: 900, top: 650, right: 928 }, card, room)).toEqual({ left: 602, top: 392 });
    expect(besidePin({ left: 100, top: -50, right: 128 }, card, { w: 300, h: 700 }).left).toBe(8);
  });
});

test('a text style is read, said in words and written back the same', () => {
  const kept = "800 25px/1.2 'Plus Jakarta Sans', sans-serif";
  expect(writeTextStyle(readTextStyle(kept))).toBe(kept);
  expect(sayTextStyle(kept)).toBe('Plus Jakarta Sans · 25 · Extra bold');
  expect(sayTextStyle('Inter, sans-serif')).toBe('Inter');
});

test('a refused request is said in plain words, with no code of the trade', () => {
  const fail = (status: number, detail: unknown) => ({ response: { status, data: { detail } } });
  const said = [
    fail(423, { code: 'board_locked', message: 'The board is locked by Ada.' }),
    fail(500, 'Internal Server Error'),
    fail(422, { code: 'invalid_canvas', message: 'boards[3].w must be 320 to 1920' }),
    fail(413, 'too large'),
    fail(403, 'forbidden'),
  ].map(plainWords);
  for (const s of said) expect(s).not.toMatch(TRADE_WORDS);
  expect(said[0]).toBe('Someone is editing a frame. Try again when they finish.');
  expect(plainWords(fail(422, { code: 'too_many', message: 'A canvas holds at most 60 frames.' }))).toBe(
    'A canvas holds at most 60 frames.',
  );
});
