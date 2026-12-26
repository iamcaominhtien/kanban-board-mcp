#!/usr/bin/env node
// Screenshots of the Idea Space screens with the data the design boards draw, to compare the two side by side.
// See README.md beside this file.
//   node server/e2e/design-check/run.mjs [--only list,matrix] [--out <folder>] [--theme color|bw] [--size 1024x700]
// Exit codes: 0 every state shot, 1 a state (or the set-up) failed, 2 wrong arguments or nothing built.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { stripVTControlCharacters } from 'node:util';
import { startServer, stopAll, rustBinary, REPO } from '../lib/servers.mjs';
import { seed } from './seed.mjs';
import { STATES, VIEWPORT, AI_ANSWERS } from './states.mjs';

const THEMES = ['color', 'bw'];

function usage(message) {
  if (message) console.error(message);
  console.error('usage: node server/e2e/design-check/run.mjs [--only a,b] [--out <folder>] [--theme color|bw] [--size WxH]');
  console.error('states: ' + STATES.map((s) => s.name).join(', '));
  process.exit(message ? 2 : 0);
}

const args = process.argv.slice(2);
const opts = { only: null, out: path.join(os.tmpdir(), 'idea-shots'), theme: 'color', size: VIEWPORT };
for (let i = 0; i < args.length; i++) {
  const [flag, value] = [args[i], args[i + 1]];
  if (flag === '--help' || flag === '-h') usage();
  if (!['--only', '--out', '--theme', '--size'].includes(flag)) usage(`unknown argument: ${flag}`);
  if (value === undefined || value === '' || value.startsWith('--')) usage(`${flag} needs a value`);
  if (flag === '--only') opts.only = value.split(',').filter(Boolean);
  if (flag === '--out') opts.out = path.resolve(value);
  if (flag === '--theme') opts.theme = value;
  if (flag === '--size') {
    const [, width, height] = /^(\d{3,4})x(\d{3,4})$/.exec(value) ?? usage(`--size is WIDTHxHEIGHT, not ${value}`);
    opts.size = { width: Number(width), height: Number(height) };
  }
  i++;
}
if (!THEMES.includes(opts.theme)) usage(`unknown theme: ${opts.theme} (the app has ${THEMES.join(' and ')})`);
if (opts.only) {
  const unknown = opts.only.filter((n) => !STATES.some((s) => s.name === n));
  if (unknown.length || !opts.only.length) usage(`unknown state: ${unknown.join(', ') || '(none given)'}`);
}

const require = createRequire(import.meta.url);
let chromium;
for (const from of ['playwright', ...(process.env.NODE_PATH || '').split(path.delimiter).concat('/usr/lib/node_modules', '/usr/local/lib/node_modules').filter(Boolean).map((d) => path.join(d, 'playwright'))]) {
  try { ({ chromium } = require(from)); break; } catch {}
}
if (!chromium) usage('playwright is not resolvable; install it globally or set NODE_PATH');
if (!fs.existsSync(path.join(process.env.E2E_UI_DIST || path.join(REPO, 'ui/dist'), 'index.html'))) usage('ui/dist is missing: cd ui && npm ci && npm run build');
const fake = (process.env.FAKE_CLAUDE_BIN || '').trim() || path.join(REPO, 'server/target/debug/fake-claude');
if (!fs.existsSync(rustBinary()) || !fs.existsSync(fake)) usage(`server or fake-claude binary missing (cd server && cargo build -p kanban-server -p fake-claude)`);
if (spawnSync('python3', ['-c', 'import sqlite3']).status !== 0) usage('python3 with sqlite3 is needed to set the dates of the seed');

// Read-only states first: the ones that ask the AI leave advice and a digest behind.
const chosen = STATES.filter((s) => !opts.only || opts.only.includes(s.name)).sort((a, b) => Number(!!a.writes) - Number(!!b.writes));
try {
  fs.mkdirSync(opts.out, { recursive: true });
} catch (e) {
  usage(`--out must be a folder that can be written: ${e.message}`);
}
// An old picture of a state asked for now must not be mistaken for this run's.
const pictures = chosen.map((s) => path.join(opts.out, `${s.name}.png`));
const odd = pictures.find((file) => fs.existsSync(file) && !fs.statSync(file).isFile());
if (odd) usage(`--out holds something that is not a file: ${odd}`);
for (const file of pictures) fs.rmSync(file, { force: true });

process.on('SIGHUP', () => process.exit(129));
let failed = 0;
let browser;
try {
  const server = await startServer('rust');
  server.signIn();
  server.fake({ FAKE_CLAUDE_MODE: 'assistant', FAKE_CLAUDE_ASSISTANT_BY_SKILL: JSON.stringify(AI_ANSWERS) });
  browser = await chromium.launch();
  const data = await seed(server, { picture: await runCardPicture(browser) });
  // the states that ask the stand-in AI change what it answers
  data.server = server;

  for (const state of chosen) {
    const context = await browser.newContext({ viewport: opts.size, timezoneId: 'UTC', locale: 'en-US' });
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    try {
      await openIdeaSpace(page, server, data);
      await state.go(page, data);
      // the sidebar opens on hover: leave the pointer in the bottom right corner so it is at rest in every picture
      await page.mouse.move(opts.size.width - 1, opts.size.height - 1);
      await settle(page);
      // a click can scroll a row that does not fit sideways: every picture starts at the left edge
      await page.evaluate(() => document.querySelectorAll('*').forEach((e) => e.scrollLeft && (e.scrollLeft = 0)));
      if (errors.length) throw new Error('page error: ' + errors[0]);
      await page.screenshot({ path: path.join(opts.out, `${state.name}.png`) });
      console.log(`ok    ${state.name}  (design/images/${state.board})`);
    } catch (e) {
      failed += 1;
      const expected = e.message.split('\n').find((line) => line.includes('waiting for'));
      console.log(`FAIL  ${state.name}: ${e.message.split('\n')[0]}${expected ? ` (${stripVTControlCharacters(expected).replace(/^[\s-]+/, '')})` : ''}`);
    }
    await context.close();
  }
  console.log(`${chosen.length - failed} of ${chosen.length} states written to ${opts.out}`);
} catch (e) {
  failed += 1;
  console.error(`the set-up failed: ${e.message}`);
} finally {
  await browser?.close().catch(() => {});
  stopAll();
}
process.exit(failed ? 1 : 0);

/** A fresh window on the Idea Space of the Kanban Board project, in the chosen theme. */
async function openIdeaSpace(page, server, data) {
  await page.addInitScript(
    ([project, theme]) => {
      localStorage.setItem('activeProjectId', project);
      if (theme === 'bw') localStorage.setItem('theme', 'bw');
    },
    [data.projects.KAN.id, opts.theme],
  );
  await page.goto(server.base);
  await page.getByRole('button', { name: /Kanban Board KAN/ }).first().click();
  await page.getByRole('button', { name: 'Idea Space' }).click();
  await page.getByTestId('idea-space').waitFor();
  // the sidebar stays open while it holds the focus: let it go, as if the person clicked into the page
  await page.evaluate(() => document.activeElement?.blur());
  await page.getByText('Keyboard-only triage mode', { exact: true }).first().waitFor();
}

/** Waits until fonts, pictures and running requests are done, so two runs give the same picture. */
async function settle(page) {
  await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].filter((i) => !i.complete).map((i) => new Promise((r) => { i.onload = i.onerror = r; })));
  });
  await page.waitForTimeout(400);
}

/** The picture of a run card the run-cost idea embeds as its sketch. */
async function runCardPicture(browser) {
  const page = await browser.newPage({ viewport: { width: 420, height: 150 } });
  await page.setContent(`<body style="margin:0;font:14px sans-serif;background:#fff">
    <div style="margin:16px;border:2px solid #2e6e3e;border-radius:10px;padding:14px">
      <b>Run #42</b> &middot; Fix the login redirect
      <div style="margin-top:12px;display:flex;gap:12px">
        <span style="border:1px solid #888;border-radius:6px;padding:4px 10px">Estimate: $0.40</span>
        <span style="border:1px solid #888;border-radius:6px;padding:4px 10px">Real cost: $0.37</span>
      </div>
    </div></body>`);
  const picture = await page.screenshot();
  await page.close();
  return picture;
}
