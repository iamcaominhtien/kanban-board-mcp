#!/usr/bin/env node
'use strict';
/**
 * Starts the desktop app from an install of the packed packages and waits for its `SMOKE_OK` line, then checks the
 * database is where the installed app keeps it. Own HOME / APPDATA: never the developer's board.
 *
 *   node npm/scripts/desktop-smoke.js <folder with node_modules>     (on Linux, run it under xvfb-run)
 */
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const install = path.resolve(process.argv[2] || '.');
const cli = path.join(install, 'node_modules', '@iamcaominhtien1905', 'kanban-board-desktop', 'bin', 'cli.js');
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'kanban-desktop-smoke-'));
const env = {
  ...process.env,
  HOME: home,
  USERPROFILE: home,
  APPDATA: path.join(home, 'AppData', 'Roaming'),
  XDG_CONFIG_HOME: path.join(home, '.config'),
  KANBAN_CONFIG_DIR: path.join(home, 'kanban-config'),
};
fs.mkdirSync(env.APPDATA, { recursive: true });

const flags = ['--smoke'];
if (process.platform === 'linux') flags.push('--no-sandbox'); // a CI runner has no setuid sandbox helper

const child = spawn(process.execPath, [cli, ...flags], { env, stdio: ['ignore', 'pipe', 'pipe'] });
let out = '';
child.stdout.on('data', (d) => (out += d));
child.stderr.on('data', (d) => (out += d));

const timer = setTimeout(() => finish(`timed out after 180 s\n${out}`), 180000);

child.on('exit', (code) => {
  const line = out.split('\n').find((l) => l.startsWith('SMOKE_OK '));
  if (code !== 0 || !line) return finish(`exit ${code}, no SMOKE_OK line\n${out}`);
  const info = JSON.parse(line.slice('SMOKE_OK '.length));
  const expected = path.basename(info.userData);
  if (expected !== 'Kanban Board') return finish(`the data folder is "${info.userData}", not the installed app's "Kanban Board"`);
  if (!info.npm) return finish('the app did not start in npm mode');
  if (!info.databaseExists) return finish('kanban.db was not created in the data folder');
  if (!fs.existsSync(path.join(info.userData, 'kanban.db'))) return finish('kanban.db is not in the data folder');
  console.log(`  desktop ok: ${info.page}, data in ${info.userData}`);
  finish(null);
});

function finish(problem) {
  clearTimeout(timer);
  child.kill();
  try {
    fs.rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
  } catch {
    // the OS may still hold a file; the runner is thrown away anyway
  }
  if (problem) {
    console.error(`DESKTOP SMOKE FAILED: ${problem}`);
    process.exit(1);
  }
  process.exit(0);
}
