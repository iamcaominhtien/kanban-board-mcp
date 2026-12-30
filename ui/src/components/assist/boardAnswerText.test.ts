import { describe, expect, it } from 'vitest';
import type { AnswerSource } from '../../types/boardAnswer';
import { clipList, logFilters, sourceLine, withoutMarker } from './boardAnswerText';

const NOW = new Date(2026, 2, 10, 9, 0);
const at = (day: number, hour: number, minute = 0) => new Date(2026, 2, day, hour, minute).toISOString();
const read = (from: AnswerSource['from'], since: string | null, over: Partial<AnswerSource> = {}): AnswerSource => ({
  from,
  since,
  until: null,
  counted: false,
  ...over,
});
const items = (n: number) => Array.from({ length: n }, (_, i) => `- KAN-${i + 1} thing`).join('\n');

describe('the cut of a long list', () => {
  it('keeps five items and what follows the list, and counts them all', () => {
    const cut = clipList(`14 are due:\n\n${items(14)}\n\nThat is all.`);
    expect(cut?.total).toBe(14);
    expect(cut?.text).toBe(`14 are due:\n\n${items(5)}\n\nThat is all.`);
  });

  it('leaves a list of five and a text without a list as they are', () => {
    expect(clipList(items(5))).toBeNull();
    expect(clipList('One line.\n2026. A year.')).toBeNull();
  });

  it('counts an item with its own lines once, in numbered and spaced lists too', () => {
    const list = [1, 2, 3, 4, 5, 6].map((n) => `${n}. KAN-${n}\n   more about it`).join('\n\n');
    const cut = clipList(list);
    expect(cut?.total).toBe(6);
    expect(cut?.text).toContain('5. KAN-5');
    expect(cut?.text).not.toContain('6. KAN-6');
  });

  it('does not take the lines of a code block for a list', () => {
    expect(clipList('```\n' + items(8) + '\n```')).toBeNull();
  });
});

describe('the line under an answer', () => {
  it('says from when the log was read', () => {
    const line = sourceLine([read('log', at(9, 18))], 'What did the teams do?', NOW);
    expect(line).toBe('From the log, yesterday 18:00 to now.');
  });

  it('says when the board was last looked at for the page of today', () => {
    expect(sourceLine([read('today', at(10, 8))], 'What first?', NOW)).toBe('From the look at 08:00.');
  });

  it('is Vietnamese when the question is', () => {
    const line = sourceLine([read('log', at(9, 18))], 'Tối qua các team làm được gì?', NOW);
    expect(line).toBe('Từ nhật ký, 18:00 hôm qua đến giờ.');
  });

  it('names a day alone when the read starts at midnight, and the end when there is one', () => {
    const month = read('log', at(1, 0), { until: at(9, 12) });
    expect(sourceLine([month], 'What happened?', NOW)).toBe('From the log, 1 March to yesterday 12:00.');
  });

  it('is left out for other reads, for a read without a start and for numbers', () => {
    expect(sourceLine([read('checkins', at(9, 18))], 'How is it going?', NOW)).toBeNull();
    expect(sourceLine([read('log', null)], 'Why?', NOW)).toBeNull();
    expect(sourceLine([read('log', at(1, 0), { counted: true })], 'List all', NOW)).toBeNull();
    expect(sourceLine([], 'Anything?', NOW)).toBeNull();
  });
});

describe('the marked line while an answer is written', () => {
  it('is left out, however much of it has come', () => {
    for (const end of ['[[', '[[off', '[[offer: undo a1]]', '`[[offer: ask_team KAN-1]]`']) {
      expect(withoutMarker(`Done.\n${end}`)).toBe('Done.');
    }
  });

  it('is left out when a new line has already come after it', () => {
    expect(withoutMarker('Done.\n[[offer: undo a1]]\n\n')).toBe('Done.');
    expect(withoutMarker('Still writing\n')).toBe('Still writing\n');
  });

  it('keeps a text that only has a bracket', () => {
    expect(withoutMarker('See [1]\n[')).toBe('See [1]\n[');
    expect(withoutMarker('[[offer: x]] is the marker.\nMore.')).toBe('[[offer: x]] is the marker.\nMore.');
  });
});

describe('the filters of a read', () => {
  it('leaves out what the read did not have', () => {
    const source = read('log', at(9, 18), { ticket: null });
    expect(logFilters(source)).toEqual({ since: at(9, 18), until: undefined, ticket: undefined });
  });
});

describe('the end of the line of a log read', () => {
  it('says it ends today when it started on another day', () => {
    const source = read('log', at(7, 19), { until: at(10, 7) });
    expect(sourceLine([source], 'What happened?', NOW)).toBe('From the log, 7 March 19:00 to today 07:00.');
  });
});
