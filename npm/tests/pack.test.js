'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { packPlatform, packMain, defaultVersion } = require('../scripts/pack');

function fixture(ext) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-pack-'));
  const bins = path.join(dir, 'bins');
  const ui = path.join(dir, 'ui');
  const drawio = path.join(dir, 'drawio');
  for (const d of [bins, ui, drawio]) fs.mkdirSync(d);
  fs.writeFileSync(path.join(bins, `kanban-server${ext}`), 'x');
  fs.writeFileSync(path.join(bins, `kanban-mcp-stdio${ext}`), 'x');
  fs.writeFileSync(path.join(ui, 'index.html'), '<div id="root"></div>');
  fs.writeFileSync(path.join(ui, 'app.js.map'), '{}');
  fs.writeFileSync(path.join(drawio, 'index.html'), 'x');
  return { dir, bins, ui, drawio, out: path.join(dir, 'out') };
}

test('packPlatform lays out programs, UI and draw.io, without source maps', () => {
  const f = fixture('');
  const dest = packPlatform({ key: 'darwin', serverDir: f.bins, ui: f.ui, drawio: f.drawio, version: '1.2.3', out: f.out });
  const manifest = JSON.parse(fs.readFileSync(path.join(dest, 'package.json'), 'utf8'));
  assert.strictEqual(manifest.name, '@iamcaominhtien1905/kanban-board-mcp-darwin');
  assert.strictEqual(manifest.version, '1.2.3');
  assert.deepStrictEqual(manifest.os, ['darwin']);
  assert.deepStrictEqual(manifest.cpu, ['arm64', 'x64']);
  assert.ok(fs.existsSync(path.join(dest, 'bin', 'kanban-server')));
  assert.ok(fs.existsSync(path.join(dest, 'ui', 'index.html')));
  assert.ok(!fs.existsSync(path.join(dest, 'ui', 'app.js.map')));
  assert.ok(fs.existsSync(path.join(dest, 'drawio', 'index.html')));
  assert.ok(fs.existsSync(path.join(dest, 'LICENSE')));
  if (process.platform !== 'win32') assert.ok(fs.statSync(path.join(dest, 'bin', 'kanban-server')).mode & 0o111);
});

test('packPlatform for Windows wants .exe programs', () => {
  const f = fixture('');
  assert.throws(
    () => packPlatform({ key: 'win32-x64', serverDir: f.bins, ui: f.ui, drawio: f.drawio, version: '1.2.3', out: f.out }),
    /kanban-server\.exe not found/,
  );
  const w = fixture('.exe');
  const dest = packPlatform({ key: 'win32-x64', serverDir: w.bins, ui: w.ui, drawio: w.drawio, version: '1.2.3', out: w.out });
  assert.ok(fs.existsSync(path.join(dest, 'bin', 'kanban-mcp-stdio.exe')));
});

test('packPlatform for Linux says it needs glibc', () => {
  const f = fixture('');
  const dest = packPlatform({ key: 'linux-x64', serverDir: f.bins, ui: f.ui, drawio: f.drawio, version: '1.2.3', out: f.out });
  const manifest = JSON.parse(fs.readFileSync(path.join(dest, 'package.json'), 'utf8'));
  assert.deepStrictEqual(manifest.os, ['linux']);
  assert.deepStrictEqual(manifest.libc, ['glibc']);
});

test('packPlatform refuses a missing UI, an unknown key and a bad version', () => {
  const f = fixture('');
  fs.rmSync(path.join(f.ui, 'index.html'));
  const base = { serverDir: f.bins, ui: f.ui, drawio: f.drawio, version: '1.2.3', out: f.out };
  assert.throws(() => packPlatform({ ...base, key: 'darwin' }), /built UI/);
  assert.throws(() => packPlatform({ ...base, key: 'plan9' }), /Unknown platform/);
  assert.throws(() => packPlatform({ ...base, key: 'darwin', version: 'v1' }), /not a version/);
});

test('packMain pins every platform package to its own version', () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-main-'));
  const dest = packMain({ version: '9.8.7', out });
  const manifest = JSON.parse(fs.readFileSync(path.join(dest, 'package.json'), 'utf8'));
  assert.strictEqual(manifest.version, '9.8.7');
  assert.deepStrictEqual(manifest.optionalDependencies, {
    '@iamcaominhtien1905/kanban-board-mcp-darwin': '9.8.7',
    '@iamcaominhtien1905/kanban-board-mcp-win32-x64': '9.8.7',
    '@iamcaominhtien1905/kanban-board-mcp-linux-x64': '9.8.7',
  });
  assert.ok(fs.existsSync(path.join(dest, 'bin', 'cli.js')));
  assert.ok(fs.existsSync(path.join(dest, 'LICENSE')));
});

test('defaultVersion is the desktop version the release reads', () => {
  assert.match(defaultVersion(), /^\d+\.\d+\.\d+/);
});

test('packDesktop ships the app files, pins electron and depends on the main package', () => {
  const { packDesktop } = require('../scripts/pack');
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-desktop-'));
  const dest = packDesktop({ version: '9.8.7', out });
  const manifest = JSON.parse(fs.readFileSync(path.join(dest, 'package.json'), 'utf8'));
  assert.strictEqual(manifest.name, '@iamcaominhtien1905/kanban-board-desktop');
  assert.strictEqual(manifest.version, '9.8.7');
  assert.strictEqual(manifest.dependencies['@iamcaominhtien1905/kanban-board-mcp'], '9.8.7');
  assert.match(manifest.dependencies.electron, /^\d+\.\d+\.\d+$/);
  for (const file of ['main.js', 'main-helpers.js', 'preload.js', 'build/icon.png', 'package.json']) {
    assert.ok(fs.existsSync(path.join(dest, 'app', file)), `app/${file}`);
  }
  const app = JSON.parse(fs.readFileSync(path.join(dest, 'app', 'package.json'), 'utf8'));
  assert.strictEqual(app.main, 'main.js');
  assert.strictEqual(app.productName, 'Kanban Board');
  assert.ok(fs.existsSync(path.join(dest, 'bin', 'cli.js')));
});
