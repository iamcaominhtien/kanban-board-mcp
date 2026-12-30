import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { contrast, unreadable } from './contrast.mjs';

const table = JSON.parse(readFileSync(new URL('../../ui/src/home/paint/colours.json', import.meta.url), 'utf8'));

test('black on white is 21:1', () => assert.equal(Math.round(contrast('#000000', '#ffffff')), 21));

test('the table of the app can be read in every painting', () => assert.deepEqual(unreadable(table), []));

test('a pair that cannot be read is named', () => {
  const pale = structuredClone(table);
  pale.colours.find((row) => row.name === 'night').values[1] = '#fff6dc';
  assert.deepEqual(unreadable(pale)[0], 'sunrise: cream on night is 1.00:1');
});
