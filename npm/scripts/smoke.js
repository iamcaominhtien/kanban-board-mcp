#!/usr/bin/env node
'use strict';
/**
 * Smoke test of the installed packages: starts `kanban-board-mcp serve` from a folder where the main package and
 * the platform package were installed from their tarballs, checks `/health` and the UI, then starts `mcp-stdio` and
 * checks that `initialize` is answered. Own temporary data folders: it never touches the developer's board.
 *
 *   node npm/scripts/smoke.js <folder with node_modules>
 */
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const install = path.resolve(process.argv[2] || '.');
const cli = path.join(install, 'node_modules', '@iamcaominhtien1905', 'kanban-board-mcp', 'bin', 'cli.js');
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'kanban-npm-smoke-'));
const env = {
  ...process.env,
  KANBAN_CONFIG_DIR: path.join(data, 'config'),
  KANBAN_DB_PATH: path.join(data, 'smoke.db'),
  KANBAN_LOG_DIR: path.join(data, 'logs'),
  KANBAN_WORKSPACE_ROOT: path.join(data, 'workspace'),
  KANBAN_UPLOADS_DIR: path.join(data, 'uploads'),
};
for (const dir of ['config', 'logs', 'workspace', 'uploads']) fs.mkdirSync(path.join(data, dir), { recursive: true });

/** Stops a program and what it started: on Windows `kill` ends only the launcher, not the server under it. */
function stop(child) {
  if (process.platform === 'win32' && child.pid) {
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    child.kill();
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Rejects when `promise` takes longer than `ms`. The timer is cleared: a pending one keeps Node running until it ends. */
function withTimeout(promise, ms, what) {
  let timer;
  const late = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Timed out: ${what}`)), ms);
  });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

async function checkServe() {
  const child = spawn(process.execPath, [cli, 'serve'], { env, stdio: ['ignore', 'pipe', 'inherit'] });
  try {
    const port = await withTimeout(
      new Promise((resolve, reject) => {
        let seen = '';
        child.stdout.on('data', (chunk) => {
          seen += chunk;
          const m = /READY port=(\d+)/.exec(seen);
          if (m) resolve(m[1]);
        });
        child.on('exit', (code) => reject(new Error(`serve exited early (${code})\n${seen}`)));
      }),
      60000,
      'READY line',
    );
    const health = await fetch(`http://127.0.0.1:${port}/health`);
    if (!health.ok) throw new Error(`/health answered ${health.status}`);
    const page = await fetch(`http://127.0.0.1:${port}/`);
    if (!page.ok || !(await page.text()).includes('<div id="root"')) throw new Error('The UI page is not served');
    console.log(`  serve ok (port ${port}): /health and the UI answer`);
  } finally {
    stop(child);
  }
}

async function checkStdio() {
  const child = spawn(process.execPath, [cli, 'mcp-stdio'], { env, stdio: ['pipe', 'pipe', 'inherit'] });
  try {
    const reply = await withTimeout(
      new Promise((resolve, reject) => {
        let seen = '';
        child.stdout.on('data', (chunk) => {
          seen += chunk;
          if (seen.includes('\n')) resolve(seen.split('\n')[0]);
        });
        child.on('exit', (code) => reject(new Error(`mcp-stdio exited early (${code})`)));
        child.stdin.write(
          `${JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            method: 'initialize',
            params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'smoke', version: '0' } },
          })}\n`,
        );
      }),
      60000,
      'initialize reply',
    );
    if (!JSON.parse(reply).result) throw new Error(`initialize failed: ${reply}`);
    console.log('  mcp-stdio ok: initialize answered');
  } finally {
    stop(child);
  }
}

(async () => {
  try {
    await checkServe();
    await checkStdio();
  } catch (err) {
    console.error(`SMOKE FAILED: ${err.message}`);
    process.exitCode = 1;
  } finally {
    // the temporary data is not worth a failed run: a file the OS still holds is left for the runner to clean
    try {
      await sleep(500);
      fs.rmSync(data, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
    } catch {
      // ignore
    }
  }
})();
