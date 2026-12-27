const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { Result } = require('../lib/result');

const about = (id = 'KDE, x11') => ({ app: 'Home Trial', version: '1.0.0', system: { id, name: id } });

function folder(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'home-trial-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

const onDisk = (dir) => JSON.parse(fs.readFileSync(path.join(dir, 'trial-result.json'), 'utf8'));

test('every answer and note is on disk when the call returns', (t) => {
  const dir = folder(t);
  const result = new Result(path.join(dir, 'new', 'folder'), about());
  result.answer('desktop', 'own', 'icons', 'yes');
  assert.equal(onDisk(path.join(dir, 'new', 'folder')).steps.desktop.own.answers.icons, 'yes');
  const note = `Tiếng Việt có dấu 日本語 ${'x'.repeat(5000)}`;
  result.note('desktop', 'own', note);
  assert.equal(onDisk(path.join(dir, 'new', 'folder')).steps.desktop.own.note, note);
});

test('a second start goes on with the same file', (t) => {
  const dir = folder(t);
  new Result(dir, about()).answer('finish', 'back', 'icons', 'yes');
  const again = new Result(dir, about());
  assert.equal(again.notice, '');
  assert.equal(onDisk(dir).starts, 2);
  assert.equal(onDisk(dir).steps.finish.back.answers.icons, 'yes');
});

test('a broken file is kept beside a new one, and the person is told', (t) => {
  const dir = folder(t);
  for (const broken of ['{"steps": {"desk', '', 'null', '[]']) fs.writeFileSync(path.join(dir, 'trial-result.json'), broken) || new Result(dir, about());
  const kept = fs.readdirSync(dir).filter((name) => name.includes('broken')).sort();
  assert.deepEqual(kept, [1, 2, 3, 4].map((n) => `trial-result.broken-${n}.json`));
  assert.equal(fs.readFileSync(path.join(dir, kept[0]), 'utf8'), '{"steps": {"desk');
  assert.equal(onDisk(dir).starts, 1);
});

test('results of two systems are not mixed', (t) => {
  const dir = folder(t);
  new Result(dir, about()).answer('desktop', 'own', 'icons', 'no');
  const other = new Result(dir, about('KDE, wayland'));
  assert.match(other.notice, /another system.*trial-result\.earlier-1\.json/);
  assert.deepEqual(onDisk(dir).steps, {});
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'trial-result.earlier-1.json'))).steps.desktop.own.answers.icons, 'no');
});

test('a write that was cut off leaves the last whole file', (t) => {
  const dir = folder(t);
  new Result(dir, about()).answer('desktop', 'own', 'icons', 'yes');
  fs.writeFileSync(path.join(dir, 'trial-result.json.new'), '{"half');
  assert.equal(new Result(dir, about()).data.steps.desktop.own.answers.icons, 'yes');
});

test('only the last 200 signals stay', (t) => {
  const result = new Result(folder(t), about());
  for (let i = 0; i < 205; i += 1) result.signal(`s${i}`);
  assert.equal(result.data.signals.length, 200);
  assert.equal(result.data.signals[0].name, 's5');
});
