const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { loadNative } = require('../lib/native');
const { stepsFor } = require('../lib/steps');
const { distribution, nameOf } = require('../lib/system');

const read = (...parts) => fs.readFileSync(path.join(__dirname, '..', ...parts), 'utf8');

test('both systems have the five steps in the same order', () => {
  for (const platform of ['darwin', 'linux']) {
    assert.deepEqual(stepsFor(platform).map(({ id }) => id), ['desktop', 'corner', 'lock', 'cost', 'finish']);
  }
});

test('every try has questions with ids that are used once', () => {
  for (const step of [...stepsFor('darwin'), ...stepsFor('linux')]) {
    for (const { id, questions } of step.tries) {
      const ids = questions.map((question) => question.id);
      assert.ok(ids.length > 0, `${step.id}/${id}`);
      assert.equal(new Set(ids).size, ids.length, `${step.id}/${id}`);
    }
  }
});

test('Linux has nothing to start on the lock screen and says why', () => {
  const lock = stepsFor('linux').find(({ id }) => id === 'lock');
  assert.deepEqual(lock.tries, []);
  assert.match(lock.look[0], /limit of the system/);
});

test('a missing addon is a sentence, not a crash', () => {
  assert.match(loadNative({ packaged: false, platform: 'linux', arch: 'none' }).error, /npm run build:native/);
});

test('the row of a system has the names of the ticket', () => {
  assert.equal(nameOf({ platform: 'darwin', version: '26.2', chip: 'Apple M3' }), 'macOS 26.2, Apple M3');
  assert.equal(nameOf({ platform: 'linux', desktop: 'KDE', session: 'wayland' }), 'KDE, wayland');
});

test('the name of a Linux system comes from its own file', (context) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'home-trial-'));
  context.after(() => fs.rmSync(folder, { recursive: true }));
  const file = path.join(folder, 'os-release');
  fs.writeFileSync(file, 'NAME="Ubuntu"\nPRETTY_NAME="Ubuntu 24.04.1 LTS"\n');
  assert.equal(distribution(file), 'Ubuntu 24.04.1 LTS');
  assert.equal(distribution(path.join(folder, 'none')), '');
});

test('the installers of the real app hold nothing of the trial', () => {
  const { build, dependencies = {} } = JSON.parse(read('..', 'package.json'));
  assert.ok(build.files.every((file) => !/trial|native|\*/.test(file)), 'files are named one by one');
  assert.ok(!('electron-as-wallpaper' in dependencies));
});

test('the page on the lock screen goes before the clock ends the app, and both within 10 seconds', () => {
  const lock = read('lib', 'lock.js');
  const soft = Number(/SHOW_MS = (\d+)/.exec(lock)[1]);
  const hard = Number(/CLOCK_S = (\d+)/.exec(lock)[1]) * 1000;
  assert.ok(soft < hard && hard <= 10_000);
});
