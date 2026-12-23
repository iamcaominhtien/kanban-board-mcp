'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const SMOKE = path.join(__dirname, '..', 'scripts', 'smoke.js');

// A stand-in for the installed package: `serve` answers /health and the page, `mcp-stdio` answers one message
const CLI = `
if (process.argv[2] === 'serve') {
  const server = require('node:http').createServer((req, res) => res.end('<div id="root"></div>'));
  server.listen(0, '127.0.0.1', () => console.log('READY port=' + server.address().port));
} else {
  process.stdin.once('data', () => console.log('{"jsonrpc":"2.0","id":1,"result":{}}'));
}
`;

test('the smoke test ends as soon as its checks pass', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-smoke-'));
  const bin = path.join(dir, 'node_modules', '@iamcaominhtien1905', 'kanban-board-mcp', 'bin');
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, 'cli.js'), CLI);
  // a timer left pending kept it running for a full minute after the last check
  const r = spawnSync(process.execPath, [SMOKE, dir], { encoding: 'utf8', timeout: 30000 });
  fs.rmSync(dir, { recursive: true, force: true });
  assert.strictEqual(r.status, 0, `status ${r.status}, signal ${r.signal}\n${r.stdout}${r.stderr}`);
  assert.match(r.stdout, /mcp-stdio ok/);
});
