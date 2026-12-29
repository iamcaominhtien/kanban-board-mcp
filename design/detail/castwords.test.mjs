// The words the test of the characters opens each state with are the design's (ui/ holds its own copy of them).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (file) => JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8'));

test('the board behind the cast samples in ui/ is the one of the design', () => {
  assert.deepEqual(read('../../ui/src/home/characters/board.json'), read('../home/home-snapshot.json'));
});

test('the copy of the cast words in ui/ is the one of states.json', () => {
  const design = read('./states.json').filter((state) => state.id.startsWith('cast.'));
  assert.deepEqual(
    read('../../ui/src/home/characters/states.words.json'),
    Object.fromEntries(design.map((state) => [state.id, state.words])),
  );
});
