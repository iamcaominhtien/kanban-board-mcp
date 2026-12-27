// Tests of check.mjs on a copy of the design folder. Run: node --test design/home/check.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, truncateSync, writeFileSync, appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, test } from 'node:test';
import { BOARDS } from './boards.mjs';

const design = fileURLToPath(new URL('..', import.meta.url));
const made = [];

function copy() {
  const root = mkdtempSync(join(tmpdir(), 'kk-home-'));
  made.push(root);
  // A folder name with letters outside ASCII and a space, as a developer's checkout may have.
  const to = join(root, 'thiết kế 设计');
  for (const path of ['home/check.mjs', 'home/boards.mjs', 'MANIFEST.json', 'source', 'images/home']) {
    cpSync(design + path, join(to, path), { recursive: true });
  }
  return to;
}

function run(dir, args = [], cwd = tmpdir()) {
  const result = spawnSync(process.execPath, [join(dir, 'home/check.mjs'), ...args], { cwd, encoding: 'utf8' });
  return { code: result.status, out: result.stdout + result.stderr };
}

after(() => made.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

test('the folder as committed passes, from another directory', () => {
  const result = run(copy());
  assert.equal(result.code, 0, result.out);
  assert.match(result.out, /70 boards/);
});

test('there are 70 boards and each row has both hashes', () => {
  const manifest = JSON.parse(readFileSync(design + 'MANIFEST.json', 'utf8'));
  assert.equal(BOARDS.length, 70);
  for (const name of BOARDS) {
    const row = manifest.files[`${name}.dc.html`];
    assert.match(row.sha256, /^[0-9a-f]{64}$/, name);
    assert.match(row.image_sha256, /^[0-9a-f]{64}$/, name);
    assert.equal(row.canvas_version, '1798314564-acae', name);
  }
});

const breaks = [
  ['a missing source', (dir) => rmSync(join(dir, 'source/HaFull.dc.html')), /source\/HaFull\.dc\.html: missing/],
  ['a missing picture', (dir) => rmSync(join(dir, 'images/home/WgAll.webp')), /images\/home\/WgAll\.webp: missing/],
  ['a changed source', (dir) => appendFileSync(join(dir, 'source/HaFull.dc.html'), ' '), /HaFull\.dc\.html: sha256 differs/],
  ['a changed picture', (dir) => appendFileSync(join(dir, 'images/home/HaFull.webp'), ' '), /HaFull\.webp: sha256 differs/],
  [
    'a picture of another size',
    (dir) => cpSync(join(dir, 'images/home/CastMeet.webp'), join(dir, 'images/home/HaFull.webp')),
    /HaFull\.webp: is \d+ x \d+, not 2 x 1600 x 1000/,
  ],
  [
    'a missing row',
    (dir) => {
      const path = join(dir, 'MANIFEST.json');
      const manifest = JSON.parse(readFileSync(path, 'utf8'));
      delete manifest.files['Ha60.dc.html'];
      writeFileSync(path, JSON.stringify(manifest));
    },
    /Ha60\.dc\.html: no row/,
  ],
  ['a stray picture', (dir) => cpSync(join(dir, 'images/home/Ha60.webp'), join(dir, 'images/home/Stray.webp')), /Stray\.webp: no board/],
  ['an empty still frame', (dir) => writeFileSync(join(dir, 'images/home/art/starry-169.webp'), ''), /art\/starry-169\.webp: not a WebP/],
  [
    'a board picture that support.js does not know',
    (dir) => appendFileSync(join(dir, 'source/HaFull.dc.html'), '<img src="/_blob/00000000000000000000000000000000">'),
    /no picture for \/_blob\/0{32}/,
  ],
  [
    'a support.js with no still frame',
    (dir) => writeFileSync(join(dir, 'source/support.js'), '// empty'),
    /lists no still frame/,
  ],
  [
    'a row on the wrong page',
    (dir) => {
      const path = join(dir, 'MANIFEST.json');
      const manifest = JSON.parse(readFileSync(path, 'utf8'));
      manifest.files['HaFull.dc.html'].page = 'home_add';
      writeFileSync(path, JSON.stringify(manifest));
    },
    /HaFull\.dc\.html: the row says page home_add/,
  ],
  ['a stray file that is not a picture', (dir) => writeFileSync(join(dir, 'images/home/Stray.png'), ''), /Stray\.png: no board/],
  ['a stray still frame', (dir) => writeFileSync(join(dir, 'images/home/art/stray.webp'), ''), /art\/stray\.webp: support/],
  ['a broken manifest', (dir) => writeFileSync(join(dir, 'MANIFEST.json'), '{'), /MANIFEST\.json cannot be read/],
  ['a missing still frame', (dir) => rmSync(join(dir, 'images/home/art/starry-169.webp')), /art\/starry-169\.webp: missing/],
];

for (const [name, breakIt, expected] of breaks) {
  test(`fails on ${name}`, () => {
    const dir = copy();
    breakIt(dir);
    const result = run(dir);
    assert.equal(result.code, 1, result.out);
    assert.match(result.out, expected);
  });
}

test('--write repairs the hashes and leaves the other rows alone', () => {
  const dir = copy();
  appendFileSync(join(dir, 'source/HaFull.dc.html'), ' ');
  const path = join(dir, 'MANIFEST.json');
  const before = JSON.parse(readFileSync(path, 'utf8'));
  const result = run(dir, ['--write']);
  assert.equal(result.code, 0, result.out);
  assert.match(result.out, /the source changed but its picture did not/);
  const after_ = JSON.parse(readFileSync(path, 'utf8'));
  assert.notEqual(after_.files['HaFull.dc.html'].sha256, before.files['HaFull.dc.html'].sha256);
  assert.deepEqual(after_.files['MainBoard.dc.html'], before.files['MainBoard.dc.html']);
});

test('--write on an unchanged folder changes no byte', () => {
  const dir = copy();
  const before = readFileSync(join(dir, 'MANIFEST.json'));
  assert.equal(run(dir, ['--write']).code, 0);
  assert.ok(before.equals(readFileSync(join(dir, 'MANIFEST.json'))));
});

test('--write does not hide a missing picture', () => {
  const dir = copy();
  rmSync(join(dir, 'images/home/HaFull.webp'));
  const before = readFileSync(join(dir, 'MANIFEST.json'));
  const result = run(dir, ['--write']);
  assert.equal(result.code, 1, result.out);
  assert.match(result.out, /HaFull\.webp: missing/);
  assert.ok(before.equals(readFileSync(join(dir, 'MANIFEST.json'))));
});

const damage = [
  ['an empty source', 'source/HaFull.dc.html', 0, /HaFull\.dc\.html: empty or cut off/],
  ['a source cut off', 'source/HaFull.dc.html', 100000, /HaFull\.dc\.html: empty or cut off/],
  ['a picture cut off', 'images/home/HaFull.webp', 200, /HaFull\.webp: is not a WebP/],
  ['an empty picture', 'images/home/HaFull.webp', 0, /HaFull\.webp: is not a WebP/],
];

for (const [name, path, length, expected] of damage) {
  test(`--write does not accept ${name}`, () => {
    const dir = copy();
    truncateSync(join(dir, path), length);
    const before = readFileSync(join(dir, 'MANIFEST.json'));
    const result = run(dir, ['--write']);
    assert.equal(result.code, 1, result.out);
    assert.match(result.out, expected);
    assert.ok(before.equals(readFileSync(join(dir, 'MANIFEST.json'))));
  });
}

test('two broken boards are both named', () => {
  const dir = copy();
  rmSync(join(dir, 'images/home/HaFull.webp'));
  appendFileSync(join(dir, 'source/AutoHome.dc.html'), ' ');
  const result = run(dir);
  assert.match(result.out, /HaFull\.webp: missing/);
  assert.match(result.out, /AutoHome\.dc\.html: sha256/);
});

test('both sample answers are JSON', () => {
  for (const file of ['home-snapshot.json', 'home-snapshot-60.json']) {
    assert.doesNotThrow(() => JSON.parse(readFileSync(design + 'home/' + file, 'utf8')), file);
  }
});
