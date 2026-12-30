// Tests of `check.mjs --assets` on a copy of the files. Run: node --test design/home/assets.test.mjs
// Needs Playwright on NODE_PATH.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, test } from 'node:test';

const repo = fileURLToPath(new URL('../..', import.meta.url));
const root = mkdtempSync(join(tmpdir(), 'kk-assets-'));
// A folder name with letters outside ASCII and a space, as a developer's checkout may have.
const copy = join(root, 'thiết kế 设计');
for (const path of ['design/home/check.mjs', 'design/home/boards.mjs', 'design/home/assets.mjs', 'design/home/characters/roles.json', 'ui/src/home/assets']) {
  cpSync(join(repo, path), join(copy, path), { recursive: true });
}
const assets = join(copy, 'ui/src/home/assets');
const characters = join(assets, 'characters');
after(() => rmSync(root, { recursive: true, force: true }));

function run() {
  const result = spawnSync(process.execPath, [join(copy, 'design/home/check.mjs'), '--assets'], { cwd: tmpdir(), encoding: 'utf8' });
  return { code: result.status, out: result.stdout + result.stderr };
}

function editJson(path, change) {
  const data = JSON.parse(readFileSync(path, 'utf8'));
  change(data);
  writeFileSync(path, JSON.stringify(data));
}

/** Runs the check with `file` changed by `change`, then puts the file back. */
function broken(file, change) {
  const path = join(assets, file);
  const kept = join(root, 'kept');
  copyFileSync(path, kept);
  change(path);
  const result = run();
  copyFileSync(kept, path);
  return result;
}

test('the files as committed pass, and the contrast of each team colour is printed', () => {
  const result = run();
  assert.equal(result.code, 0, result.out);
  assert.match(result.out, /75 character pairs, paintings in 4 ratios/);
  for (const colour of ['#1B7A45', '#4F46C8', '#B8327A', '#4A5878']) {
    assert.match(result.out, new RegExp(`white letters on ${colour}: \\d`));
  }
});

const breaks = [
  ['a missing sheet', 'characters/pm_ask_mask.webp', (path) => rmSync(path), /pm_ask_mask\.webp: missing/],
  ['8 frames where 16 belong', 'characters/dev_work_art.webp', (path) => copyFileSync(join(characters, 'dev_rest_art.webp'), path), /dev_work_art\.webp: is 2560 x 320, not 5120 x 320/],
  ['16 frames where 8 belong', 'characters/qa_rest_art.webp', (path) => copyFileSync(join(characters, 'qa_work_art.webp'), path), /qa_rest_art\.webp: is 5120 x 320, not 2560 x 320/],
  ['a picture of another ratio', 'paintings/starry-night-16x9.webp', (path) => copyFileSync(join(assets, 'paintings/starry-night-16x10.webp'), path), /16x9\.webp: is 2880 x 1800, not 3840 x 2160/],
  ['a text file as a sheet', 'characters/ba_done_art.webp', (path) => writeFileSync(path, 'not a picture'), /ba_done_art\.webp: is not a picture/],
  ['assets that are too heavy', 'fonts/fonts.css', (path) => writeFileSync(path, Buffer.alloc(44_000_000)), /over the 44000000 allowed/],
  ['a mask that paints the whole frame', 'characters/ux_rest_mask.webp', (path) => copyFileSync(join(characters, 'ux_rest_art.webp'), path), /ux_rest: frame \d/],
  ['a place off the still', 'paintings/starry-night.json', (path) => editJson(path, (data) => (data.ratios['16x9'].places[0].x = 9000)), /16x9 places .* off the still/],
  ['an unknown strip', 'paintings/starry-night.json', (path) => editJson(path, (data) => (data.ratios['21x9'].places[0].strip = 'comet')), /21x9 places an unknown strip comet/],
  ['a json without strips', 'paintings/starry-night.json', (path) => writeFileSync(path, '{}'), /needs loop\.frames, loop\.ms, strips and ratios/],
  ['a json without the time of a frame', 'paintings/starry-night.json', (path) => editJson(path, (data) => delete data.loop.ms), /needs loop\.frames, loop\.ms/],
  ['places that are not a list', 'paintings/starry-night.json', (path) => editJson(path, (data) => (data.ratios['16x9'].places = 7)), /not the shape the app reads/],
  ['a lead that wears the colour on the board only', 'characters/lead_work_mask.webp', (path) => copyFileSync(join(characters, 'dev_work_mask.webp'), path), /lead_work: no part of the mask has alpha 189/],
  ['a lead that wears it on the board only in another state', 'characters/lead_done_mask.webp', (path) => copyFileSync(join(characters, 'dev_done_mask.webp'), path), /lead_done: no part of the mask has alpha 189/],
];

test('the preview page lists the roles and letters of roles.json', () => {
  const read = (file) => readFileSync(join(repo, 'design/home/characters', file), 'utf8');
  const listed = /const ROLES = (\{[^}]*\});/.exec(read('preview.html'))[1];
  const shown = JSON.parse(listed.replace(/(\w+):/g, '"$1":'));
  const wanted = Object.entries(JSON.parse(read('roles.json'))).map(([name, role]) => [name, role.letters]);
  assert.deepEqual(Object.entries(shown), wanted);
});

for (const [name, file, change, message] of breaks) {
  test(`${name} fails and is named`, () => {
    const result = broken(file, change);
    assert.equal(result.code, 1, result.out);
    assert.match(result.out, message);
    assert.doesNotMatch(result.out, /\n\s+at /);
  });
}
