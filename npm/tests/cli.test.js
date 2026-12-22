'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const CLI = path.join(__dirname, '..', 'main', 'bin', 'cli.js');
const skip = process.platform === 'win32' ? 'uses shell-script stand-ins' : false;

/** A platform folder whose programs print what they were given. */
function fakePlatform() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-cli-'));
  fs.mkdirSync(path.join(dir, 'bin'));
  const script = (name, body) => {
    const file = path.join(dir, 'bin', name);
    fs.writeFileSync(file, `#!/bin/sh\n${body}\n`);
    fs.chmodSync(file, 0o755);
  };
  script('kanban-server', 'echo "READY port=4321"; echo "args=$*"; echo "ui=$KANBAN_UI_DIST"; echo "drawio=$KANBAN_DRAWIO_DIR"; exit 3');
  script('kanban-mcp-stdio', 'echo "stdio args=$*"');
  return dir;
}

function cli(args, env = {}) {
  return spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8', env: { ...process.env, ...env } });
}

test('--version prints the package version', () => {
  const r = cli(['--version']);
  assert.strictEqual(r.status, 0);
  assert.match(r.stdout.trim(), /^\d+\.\d+\.\d+/);
});

test('--help lists the commands', () => {
  const r = cli(['--help']);
  assert.match(r.stdout, /mcp-stdio/);
  assert.match(r.stdout, /mcp-config/);
});

test('mcp-config prints a client entry that runs mcp-stdio through npx', () => {
  const entry = JSON.parse(cli(['mcp-config']).stdout).mcpServers.kanban;
  assert.strictEqual(entry.command, 'npx');
  assert.deepStrictEqual(entry.args.slice(-1), ['mcp-stdio']);
});

test('serve starts the server with the UI and draw.io folders, prints the address, keeps its exit code', { skip }, () => {
  const dir = fakePlatform();
  const r = cli(['serve', '--port', '9000'], { KANBAN_NPM_PLATFORM_DIR: dir });
  assert.strictEqual(r.status, 3);
  assert.match(r.stdout, /Kanban Board is running at http:\/\/127\.0\.0\.1:4321/);
  assert.match(r.stdout, /args=--port 9000/);
  assert.match(r.stdout, new RegExp(`ui=${path.join(dir, 'ui')}`));
  assert.match(r.stdout, new RegExp(`drawio=${path.join(dir, 'drawio')}`));
});

test('no command means serve, and --open is not passed to the server', { skip }, () => {
  const dir = fakePlatform();
  const r = cli(['--open'], { KANBAN_NPM_PLATFORM_DIR: dir, PATH: '/nonexistent' });
  assert.match(r.stdout, /args=\n/);
});

test('mcp-stdio runs the stdio program', { skip }, () => {
  const r = cli(['mcp-stdio', '--x'], { KANBAN_NPM_PLATFORM_DIR: fakePlatform() });
  assert.match(r.stdout, /stdio args=--x/);
});

test('a missing platform package is reported with a fix, not a stack trace', () => {
  const r = cli(['serve'], { KANBAN_NPM_PLATFORM_DIR: '' });
  assert.notStrictEqual(r.status, 0);
  assert.match(r.stderr, /is not installed|no prebuilt/);
  assert.doesNotMatch(r.stderr, /at Object\./);
});

test('desktop says how to open the desktop app from npm', () => {
  const r = cli(['desktop']);
  assert.strictEqual(r.status, 0);
  assert.match(r.stdout, /npx @iamcaominhtien1905\/kanban-board-desktop/);
});
