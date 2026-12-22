'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { platformKey, platformPackageName, locate, DIR_ENV, PLATFORMS } = require('../main/lib/platform');

test('platformKey maps the supported machines', () => {
  assert.strictEqual(platformKey('darwin', 'arm64'), 'darwin');
  assert.strictEqual(platformKey('darwin', 'x64'), 'darwin');
  assert.strictEqual(platformKey('win32', 'x64'), 'win32-x64');
  assert.strictEqual(platformKey('linux', 'x64'), 'linux-x64');
});

test('platformKey is null where there is no build', () => {
  assert.strictEqual(platformKey('linux', 'arm64'), null);
  assert.strictEqual(platformKey('win32', 'arm64'), null);
});

test('platformPackageName is scoped', () => {
  assert.strictEqual(platformPackageName('darwin'), '@iamcaominhtien1905/kanban-board-mcp-darwin');
});

test('locate explains an unsupported machine', () => {
  assert.throws(() => locate({ platform: 'linux', arch: 'arm64', env: {} }), /no prebuilt Kanban Board for linux-arm64/);
});

test('locate explains a missing platform package', () => {
  assert.throws(() => locate({ platform: 'darwin', arch: 'arm64', env: {} }), /is not installed/);
});

test('locate reads the folder named by the environment', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-npm-'));
  fs.mkdirSync(path.join(dir, 'bin'));
  fs.writeFileSync(path.join(dir, 'bin', 'kanban-server'), '');
  const found = locate({ platform: 'darwin', arch: 'arm64', env: { [DIR_ENV]: dir } });
  assert.strictEqual(found.server, path.join(dir, 'bin', 'kanban-server'));
  assert.strictEqual(found.stdio, path.join(dir, 'bin', 'kanban-mcp-stdio'));
  assert.strictEqual(found.uiDist, path.join(dir, 'ui'));
  assert.strictEqual(found.drawio, path.join(dir, 'drawio'));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('every platform has os and cpu lists', () => {
  for (const spec of Object.values(PLATFORMS)) {
    assert.ok(spec.os.length && spec.cpu.length);
  }
});
