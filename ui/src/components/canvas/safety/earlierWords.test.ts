import { expect, test } from 'vitest';
import type { EarlierEntry } from '../../../api/canvases';
import { entryCaption, entryLine, entryTitle, lookAlike } from './earlierWords';
import { savedSpan, savedWhen } from './when';

// local times, so the words do not depend on the machine's time zone
const at = (day: number, h: number, m: number, month = 11, year = 2026) =>
  new Date(year, month, day, h, m).toISOString();
const NOW = new Date(2026, 11, 22, 12, 0).getTime();

const entry = (over: Partial<EarlierEntry>): EarlierEntry => ({
  rev: 1,
  kind: 'edits',
  why: 'edit',
  by: 'user',
  ai: false,
  at: at(22, 10, 18),
  from: at(22, 10, 2),
  changes: 14,
  entry: 'index.html',
  ...over,
});

test('when a version was saved', () => {
  expect(savedWhen(at(22, 10, 40), NOW)).toBe('today 10:40');
  expect(savedWhen(at(21, 16, 30), NOW)).toBe('yesterday 16:30');
  expect(savedWhen(at(19, 9, 10), NOW)).toBe('19 Dec, 09:10');
  expect(savedWhen(at(19, 9, 10, 11, 2025), NOW)).toBe('19 Dec 2025, 09:10');
  expect(savedSpan(at(19, 9, 10), at(19, 9, 25), NOW)).toBe('19 Dec, 09:10 to 09:25');
  expect(savedSpan(at(22, 10, 2), at(22, 10, 2), NOW)).toBe('Today 10:02');
  expect(savedSpan(at(21, 23, 58), at(22, 0, 3), NOW)).toBe('Yesterday 23:58 to today 00:03');
});

test('what each line is called', () => {
  expect(entryTitle(entry({}), 'user')).toBe('Your edits');
  expect(entryTitle(entry({ by: 'Hoa Mai' }), 'user')).toBe("Hoa Mai's edits");
  expect(entryTitle(entry({ by: '' }), 'user')).toBe('Earlier edits');
  expect(entryTitle(entry({ kind: 'before_hand_edit' }), 'user')).toBe('Before you edited by hand');
  expect(entryTitle(entry({ kind: 'before_hand_edit', by: 'Hoa Mai' }), 'user')).toBe('Before Hoa Mai edited by hand');
  expect(entryTitle(entry({ kind: 'ai', ai: true }), 'user')).toBe('Changed by AI');
  expect(entryTitle(entry({ kind: 'added' }), 'user')).toBe('Added');
});

test('the second line', () => {
  expect(entryLine(entry({}), 'user', NOW)).toBe('Today 10:02 to 10:18 · 14 changes');
  expect(entryLine(entry({ changes: 1, from: at(22, 10, 18) }), 'user', NOW)).toBe('Today 10:18');
  const now = { kind: 'now', changes: 1 } as const;
  expect(entryLine(entry({ ...now, ai: true }), 'user', NOW)).toBe('Changed by AI · today 10:18');
  expect(entryLine(entry({ ...now, ai: true, why: 'add' }), 'user', NOW)).toBe('Added by AI · today 10:18');
  expect(entryLine(entry({ ...now, why: 'bring_back' }), 'user', NOW)).toBe('Brought back · today 10:18');
  expect(entryLine(entry({ ...now }), 'user', NOW)).toBe('Your edits · today 10:18');
  expect(entryLine(entry({ ...now, by: '' }), 'user', NOW)).toBe('Today 10:18');
  expect(entryCaption(entry({}), 'user', NOW)).toBe('Your edits · today 10:18');
});

test('two versions of one minute are told apart by the seconds', () => {
  const one = entry({ rev: 1, from: at(22, 10, 18), changes: 1 });
  const two = entry({ rev: 2, from: at(22, 10, 18), changes: 1, at: new Date(2026, 11, 22, 10, 18, 40).toISOString() });
  const other = entry({ rev: 3, from: at(22, 9, 0), at: at(22, 9, 0), changes: 1 });
  expect([...lookAlike([one, two, other], 'user', NOW)]).toEqual([1, 2]);
  expect(entryLine(one, 'user', NOW, true)).toBe('Today 10:18:00');
  expect(entryLine({ ...two, from: two.at }, 'user', NOW, true)).toBe('Today 10:18:40');
});
