// Shows that check.mjs finds each kind of fault: every test changes a copy and expects the message.
//   node --test design/detail/check.test.mjs
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
let root;
before(() => { root = fs.mkdtempSync(path.join(os.tmpdir(), 'detail-')); });
after(() => fs.rmSync(root, { recursive: true, force: true }));

const run = (dir, args) => new Promise((done) => {
  execFile(process.execPath, [path.join(dir, 'check.mjs'), ...args], { maxBuffer: 1e8, timeout: 120_000 }, (error, out, err) => done({ code: error ? (error.code ?? 'killed') : 0, text: out + err }));
});
/** A copy of this folder, changed by `change(tools)`, then checked. */
async function check(change, args) {
  const dir = fs.mkdtempSync(path.join(root, 'copy-'));
  fs.cpSync(HERE, dir, { recursive: true, filter: (f) => path.basename(f) !== 'shots' });
  const edit = (name, from, to) => {
    const text = fs.readFileSync(path.join(dir, name), 'utf8');
    assert.ok(text.includes(from), `${name} has no “${from}”`);
    fs.writeFileSync(path.join(dir, name), text.replace(from, () => to));
  };
  const rows = (f) => {
    const list = JSON.parse(fs.readFileSync(path.join(dir, 'states.json'), 'utf8'));
    f(list, (id) => list.find((r) => r.id === id));
    fs.writeFileSync(path.join(dir, 'states.json'), JSON.stringify(list));
  };
  change({ edit, rows, dir });
  return run(dir, args);
}
// each test has a copy of its own, so four of them run side by side
const tests = [];
const LISTS = ['--lists'];
const PAGE = ['--screen', 'outside'];
const finds = (name, args, change, expected) => tests.push([name, async () => {
  const { code, text } = await check(change, args);
  assert.equal(code, 1, text);
  assert.match(text, expected);
}]);
const passes = (name, args, change) => tests.push([name, async () => {
  const { code, text } = await check(change, args);
  assert.equal(code, 0, text);
}]);
/** One more line of text on the page of the AIs from outside, in the state `none`. */
const line = (style, text = 'Some words') => ({ edit }) => {
  edit('tokens.css', '--size-6: 6px;', '--size-6: 6px;\n  --t-colour: #777777;\n  --t-pale: #a0a0a0;\n  --t-ok: #767676;\n  --t-large-ok: #8a8a8a;\n  --t-size: 24px;\n  --t-w: 20px;\n  --t-wide: 380px;');
  edit('outside.html', "<p>None in the last 24 hours.", `<p style="${style}">${text}</p><p>None in the last 24 hours.`);
};
const ID = 'outside.list.one';

passes('the lists as they are', LISTS, () => {});
passes('a page as it is', PAGE, () => {});

finds('an id that is there twice', LISTS, ({ rows }) => rows((l) => { l[1].id = l[0].id; }), /criteria\.list\.normal: this id is there twice/);
finds('a state without a ticket', LISTS, ({ rows }) => rows((_, r) => { r(ID).tickets = []; }), /outside\.list\.one: tickets is empty/);
finds('a state that nothing leads to', LISTS, ({ rows }) => rows((l) => { for (const r of l) r.moves = r.moves.filter((m) => m.to !== 'outside.list.quiet'); }), /outside\.list\.quiet: cannot be reached/);
finds('two states that only lead to each other', LISTS, ({ rows }) => rows((l, r) => { const a = r('question.list.ten'); a.opens = false; for (const x of l) if (x.id !== 'question.list.unfolded') x.moves = x.moves.filter((m) => m.to !== a.id); }), /question\.list\.ten: cannot be reached: the moves that lead to it start in states/);
finds('a state that only leads to itself', LISTS, ({ rows }) => rows((_, r) => { const x = r(ID); x.moves = [{ ...x.moves[0], to: ID }]; x.leaves_by = [`${x.moves[0].start} → one`]; }), /outside\.list\.one: cannot be left: its moves lead back to itself/);
finds('a way out that names another state', LISTS, ({ rows }) => rows((_, r) => { r(ID).leaves_by[0] = 'a call → many'; }), /outside\.list\.one: leaves_by does not have one entry for each move/);
finds('a change that ends where it starts', LISTS, ({ rows }) => rows((_, r) => { const c = r(ID).moves[0].changes[0]; c.to = c.from; }), /outside\.list\.one → .* ends where it starts/);
finds('a state that nothing leaves', LISTS, ({ rows }) => rows((_, r) => { r(ID).moves = []; r(ID).leaves_by = []; }), /outside\.list\.one: cannot be left/);
finds('a last state without its rule', LISTS, ({ rows }) => rows((_, r) => { r('release.head.closed').leaves_by = []; }), /release\.head\.closed: cannot be left/);
finds('a move without a start', LISTS, ({ rows }) => rows((_, r) => { delete r(ID).moves[0].start; }), /outside\.list\.one → .*: the move has no start/);
finds('a move without an end', LISTS, ({ rows }) => rows((_, r) => { delete r(ID).moves[0].to; }), /outside\.list\.one → \?: the move has no end/);
finds('a change without its last value', LISTS, ({ rows }) => rows((_, r) => { delete r(ID).moves[0].changes[0].to; }), /outside\.list\.one → .* has no end value/);
finds('a move without a time', LISTS, ({ rows }) => rows((_, r) => { delete r(ID).moves[0].changes[0].ms; }), /outside\.list\.one → .* has no time/);
finds('a move without a reduced form', LISTS, ({ rows }) => rows((_, r) => { r(ID).moves[0].reduced = ''; }), /outside\.list\.one → .*: the move has no reduced form/);
finds('a state of the release that A6 does not have', LISTS, ({ rows }) => rows((l, r) => { l.push({ ...r('release.head.closed'), id: 'release.head.frozen', state: 'frozen', opens: true }); }), /release\.head\.frozen: this state is not in the table of A6/);
finds('a change of state that A6 does not have', LISTS, ({ rows }) => rows((_, r) => { r('release.ticket.waiting').moves[0].to = 'release.ticket.in'; }), /is not a row of the table in A6/);
finds('a row of A6 without a move', LISTS, ({ rows }) => rows((_, r) => { const x = r('release.head.ready'); x.moves = x.moves.filter((m) => m.event !== 'Go, local merge'); }), /no move for the row “ready \| Go, local merge \| released”/);
finds('a colour without a name in a page', LISTS, ({ edit }) => edit('outside.html', '<body>', '<body style="color:#ff00ff">'), /outside\.html:\d+: #ff00ff/);
finds('a colour by its word', LISTS, ({ edit }) => edit('parts.css', 'color: var(--muted);', 'color: red;'), /parts\.css:\d+: red/);
finds('a rare colour by its word', LISTS, ({ edit }) => edit('parts.css', 'color: var(--muted);', 'color: rebeccapurple;'), /parts\.css:\d+: rebeccapurple/);
finds('a size by a word', LISTS, ({ edit }) => edit('outside.html', '</head>', '<style>.x { font-size: larger; }</style></head>'), /outside\.html:\d+: larger/);
finds('a weight by a word', LISTS, ({ edit }) => edit('outside.html', '</head>', '<style>.x { font-weight: bold; }</style></head>'), /outside\.html:\d+: bold/);
finds('a size that follows the window', LISTS, ({ edit }) => edit('outside.html', '</head>', '<style>.x { height: 37svh; }</style></head>'), /outside\.html:\d+: 37svh/);
finds('a colour of the system', LISTS, ({ edit }) => edit('parts.css', 'color: var(--muted);', 'color: Highlight;'), /parts\.css:\d+: Highlight/);
finds('a drawing with a bare size', LISTS, ({ edit }) => edit('outside.html', '</body>', '<svg viewBox="0 0 9 9" width="37" height="37"></svg></body>'), /outside\.html:\d+: the size 37/);
finds('a move that loses the focus', PAGE, ({ edit }) => edit('player.js', 'node?.focus();', ''), /nothing on the page has the focus/);
finds('a focus that only the text names', PAGE, ({ rows }) => rows((_, r) => { r('outside.list.two').keyboard = 'the first ticket has the focus'; }), /outside\.list\.two, by its text/);
passes('a name that is also the word of a colour', LISTS, ({ edit }) => edit('outside.html', '</head>', '<style>.x { grid-area: field; }</style></head>'));
finds('a time as a bare number', LISTS, ({ edit }) => edit('player.js', "'use strict';", "'use strict';\nconst F = (n) => n.animate([], 333);"), /player\.js:\d+: 333 ms/);
finds('an icon in a size without a name', LISTS, ({ edit }) => edit('parts.js', 'icon(o.icon, 11)', "icon('check', 17)"), /parts\.js:\d+: the size 17 of an icon/);
finds('a size without a name', LISTS, ({ edit }) => edit('outside.html', '<body>', '<body style="padding:13px">'), /outside\.html:\d+: 13px/);
finds('a time without a name', LISTS, ({ edit }) => edit('outside.html', '</head>', '<style>.x { transition: opacity 333ms; }</style></head>'), /outside\.html:\d+: 333ms/);
finds('a colour without a name in a shared file', LISTS, ({ edit }) => edit('parts.css', 'color: var(--muted);', 'color: #ff00ff;'), /parts\.css:\d+: #ff00ff/);
finds('a colour without a name in a script', LISTS, ({ edit }) => edit('player.js', "'use strict';", "'use strict';\nconst C = '#ff00ff';"), /player\.js:\d+: #ff00ff/);

for (const [what, css, said] of [
  ['a size in flex', 'flex: 0 0 213px', '213px'], ['a colour of an underline', 'text-decoration-color: #ff00ff', '#ff00ff'], ['a colour word of a tick', 'accent-color: red', 'red'], ['a size in a filter', 'filter: drop-shadow(0 13px 7px var(--ink))', '13px'],
  ['a size in the rows of a grid', 'grid-template-rows: 13px 1fr', '13px'], ['a colour as the second value of a name', 'color: var(--ink, #ff00ff)', 'var\\(--ink, #ff00ff\\)'], ['a size as the second value of a name', 'padding: var(--space-4, 13px)', 'var\\(--space-4, 13px\\)'], ['a size that is a name times a number', 'width: calc(var(--space-4) * 3.7)', '\\* 3\\.7'],
]) finds(what, LISTS, ({ edit }) => edit('parts.css', 'color: var(--muted);', `color: var(--muted); ${css};`), new RegExp(`parts\\.css:\\d+: .*${said}`));

finds('a ring that the list does not name', PAGE, ({ edit }) => edit('outside.html', '<p>None in the last 24 hours.', '<span class="spin" data-el="spin"></span><p>None in the last 24 hours.'), /outside\.list\.none: a ring is drawn that turns/);
passes('a long text that shows its first three lines only', PAGE, line('width:var(--t-wide);display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden', 'A goal that somebody wrote in many words. '.repeat(20)));
finds('a sentence cut to nothing', PAGE, line('width:var(--t-w);overflow:hidden;text-overflow:ellipsis;white-space:nowrap'), /outside\.list\.none .*is cut to 20 px/);
finds('a sentence that scrolls in a box nobody can read', PAGE, line('height:var(--t-w);width:var(--size-84);overflow:auto', 'Some words that need three lines here'), /outside\.list\.none .*scrolls in a box of 20 px/);
finds('a word that is broken in the middle', PAGE, line('width:var(--t-w);overflow-wrap:anywhere'), /outside\.list\.none .*the word “Some” .*is broken in the middle/);
finds('a word that is there but cannot be seen', PAGE, ({ edit }) => edit('outside.html', "'<span class=\"muted\">No ticket yet</span>'", "'<span class=\"muted\" style=\"visibility:hidden\">No ticket yet</span> .'"), /outside\.list\.no_ticket .*“No ticket yet” are not on the page/);
finds('a state that the page cannot draw', PAGE, ({ rows }) => rows((l, r) => { l.push({ ...r(ID), id: 'outside.list.lost', state: 'lost', opens: true }); }), /outside\.list\.lost: has no picture/);
finds('a word that is not on the page', PAGE, ({ edit }) => edit('outside.html', 'No ticket yet', 'No ticket'), /outside\.list\.no_ticket .*“No ticket yet” are not on the page/);
finds('a text outside its box', PAGE, line('width:var(--t-w);white-space:nowrap'), /outside\.list\.none .*outside its box/);
finds('a text outside its box at 390 px only', PAGE, line('width:var(--t-wide)', 'A line of text that fills a box of 380 px and so stands beside the window of a small telephone'), /outside\.list\.none \(390 px, light\).*outside its box/);
finds('small text at 4.48:1', PAGE, line('color:var(--t-colour)'), /outside\.list\.none .*contrast.* 4\.47:1/);
finds('large text under 3:1', PAGE, line('color:var(--t-pale);font-size:var(--t-size)'), /outside\.list\.none .*contrast.* 2\.61:1, it needs 3:1/);
finds('a contrast that is too low in the dark look only', PAGE, ({ edit }) => { const css = fs.readFileSync(path.join(HERE, 'tokens.css'), 'utf8'); const dark = css.slice(css.indexOf("[data-look='dark'] {")); const muted = /--muted: [^;]+;/.exec(dark)[0]; edit('tokens.css', dark, dark.replace(muted, '--muted: #444444;')); }, /, dark\).*contrast/);
finds('a contrast that is too low while the pointer is over a row', PAGE, ({ edit }) => edit('parts.css', '.link-title.is-hover { color: var(--ink);', '.link-title.is-hover { color: var(--line);'), /outside\.list\.hover .*contrast/);
finds('a table that is not that of the page', PAGE, ({ edit }) => edit('parts.css', '.badge {\n  display: inline-flex;\n  align-items: center;\n  height: var(--size-16);', '.badge {\n  display: inline-flex;\n  align-items: center;\n  height: var(--size-20);'), /outside\.md: its tables are not those of the page/);

tests.push(['a backslash and a “|” in a text keep the table whole', async () => {
  let doc;
  const { code, text } = await check(({ rows, dir }) => {
    doc = path.join(dir, 'outside.md');
    rows((_, r) => { r('outside.list.none').data = String.raw`a\|b, c\d`; });
  }, ['--write', ...PAGE]);
  assert.equal(code, 0, text);
  // each of the two signs has a backslash of its own, so Markdown shows both and the column goes on
  assert.ok(fs.readFileSync(doc, 'utf8').includes(String.raw`| a\\\|b, c\\d |`), 'the table does not escape the backslash');
}]);

// the two sides of the limit; on the dark look the same greys are checked too, so these stand on white
const onWhite = (style) => ({ edit }) => {
  line(`${style};background-color:var(--t-white)`)({ edit });
  edit('tokens.css', '--t-ok: #767676;', '--t-ok: #767676;\n  --t-white: #ffffff;');
};
passes('small text at 4.54:1', PAGE, onWhite('color:var(--t-ok)'));
passes('large text at 3.45:1', PAGE, onWhite('color:var(--t-large-ok);font-size:var(--t-size)'));

passes('a rule for a longer name with a comma, which changes no value of the shorter one', PAGE, ({ edit }) => edit('parts.css', '.row {', "[data-v^='Comment, big'] { min-height: var(--size-56); }\n.row {"));

finds('a text of a new screen in the browser’s own type size', ['--screen', 'goal'], ({ edit }) => edit('parts.css', '.goal-edit:not(.goal-text) { font-size: var(--text-15);', '.goal-edit:not(.goal-text) {'), /goal\.page\..*is drawn in the browser’s own type size/);
finds('Go turning on in a move that does not say how', ['--screen', 'go'], ({ rows }) => rows((_, r) => { const m = r('go.list.pass_ok').moves.find((x) => x.to === 'go.list.ready'); m.changes = m.changes.filter((c) => c.part !== 'go'); }), /go\.list\.pass_ok → go\.list\.ready: Go turns on/);

finds('an icon with no size', ['--screen', 'releasepage'], ({ edit }) => edit('parts.css', '.i-28 { width: var(--size-28); height: var(--size-28); }', ''), /releasepage\.page\..*has no size, so nobody sees it/);
finds('a state whose rule is the word undefined', ['--screen', 'go'], ({ rows }) => rows((_, r) => { const row = r('go.list.zero'); row.moves = []; row.leaves_by = ['none: undefined']; }), /go\.list\.zero: leaves_by has no text where one was meant/);

/** Opens a page of this folder in a browser and hands it to `use`. */
async function onPage(address, use) {
  const require = createRequire(import.meta.url);
  const browser = await require('playwright').chromium.launch({ args: ['--allow-file-access-from-files'] });
  try {
    const page = await browser.newPage();
    await page.goto(`${pathToFileURL(path.join(HERE, address.split('?')[0]))}?${address.split('?')[1]}`);
    await use(page);
  } finally {
    await browser.close();
  }
}
tests.push(['the settings of the bar go along to the page of another screen', () => onPage('releasepage.html?state=releasepage.page.ready&rate=0.1&motion=reduced&theme=dark', async (page) => {
  await page.click('[data-to="go.send.confirm"]');
  await page.waitForURL(/go\.html/);
  const q = new URL(page.url()).searchParams;
  assert.deepEqual([q.get('state'), q.get('rate'), q.get('motion'), q.get('theme')], ['go.send.confirm', '0.1', 'reduced', 'dark']);
  assert.match(await page.textContent('.kb-info'), /Came fromreleasepage\.page\.ready/);
})]);
tests.push(['“Before” of the driver shows the ticket for the states of its Run button', () => onPage('drive.html?state=drive.start.asks&before=1', async (page) => {
  assert.match(await page.textContent('.stage'), /Today “Run” starts at once/);
})]);
// a control that is drawn in a state, but not in the list of that state, still answers
tests.push(['a control that the state does not list plays as in the state that lists it, and the bar says so', () => onPage('requests.html?state=requests.list.ten&motion=reduced', async (page) => {
  await page.locator('.stage').getByRole('button', { name: /^Change/ }).first().click();
  await page.waitForSelector('.stage[data-state="requests.card.changing"]');
  assert.match(await page.textContent('.kb-info'), /is not in the list of requests\.list\.ten\. It plays as in requests\.list\.normal/);
})]);
tests.push(['a tab that the state does not list opens the page of the other screen', () => onPage('desk.html?state=desk.page.offline&motion=reduced', async (page) => {
  await page.locator('.ai-nav').getByText('Log', { exact: true }).click();
  await page.waitForURL(/log\.html/);
  assert.equal(new URL(page.url()).searchParams.get('state'), 'log.page.normal');
})]);
tests.push(['a heading with a ticket key stays on one line at 1280', async () => {
  for (const [address, heading] of [['suggestion.html?state=suggestion.open.priority', /^Give KAN-162/], ['log.html?state=log.entry.open', /^Board AI linked KAN-163/]]) {
    await onPage(address, async (page) => {
      await page.setViewportSize({ width: 1280, height: 900 });
      const [height, line] = await page.locator('.stage :is(h2, h3)', { hasText: heading }).first().evaluate((e) => [e.getBoundingClientRect().height, parseFloat(getComputedStyle(e).lineHeight)]);
      assert.ok(height < line * 1.5, `${address}: the heading is ${height} px high`);
    });
  }
}]);
// the harmless words must never stand where texts are about to be emptied
tests.push(['with older texts, every click on the days leads to the words for older texts, or keeps everything', () => {
  const list = JSON.parse(fs.readFileSync(path.join(HERE, 'states.json'), 'utf8'));
  const days = /^(log\.check|aisettings\.log)\.\w+_old(_open)?$/;
  const rows = list.filter((row) => days.test(row.id));
  assert.ok(rows.length >= 14, `${rows.length} states with older texts`);
  for (const row of rows) {
    for (const move of row.moves.filter((m) => /click|Enter/.test(m.start))) {
      assert.ok(days.test(move.to) || /\.(normal|saving|kept_all)$/.test(move.to), `${row.id}: ${move.start} leads to ${move.to}`);
    }
  }
}]);
tests.push(['the ways into older texts are there: after the save, after a failed one and from “Keep everything”', () => {
  const list = JSON.parse(fs.readFileSync(path.join(HERE, 'states.json'), 'utf8'));
  const to = (id) => list.find((row) => row.id === id).moves.map((move) => move.to);
  for (const part of ['log.check', 'aisettings.log']) {
    for (const [from, end] of [['saving', 'kept_old'], ['save_failed', 'confirm_old'], ['kept_all_open', 'confirm_all_old']]) assert.ok(to(`${part}.${from}`).includes(`${part}.${end}`), `${part}.${from} has no way to ${end}`);
  }
}]);
tests.push(['the list of the days, pressed in the page, stays with the words for older texts', async () => {
  for (const part of ['log.check', 'aisettings.log']) {
    for (const [control, end] of [['30 days', 'shorter_old'], ['180 days', 'longer_old'], ['Keep everything', 'kept_all'], ['', 'kept_old']]) {
      await onPage(`${part.split('.')[0]}.html?state=${part}.kept_old_open&motion=reduced`, async (page) => {
        const list = page.locator('.stage .ai-pick', { has: page.locator('[role="menu"]') });
        await (control ? list.getByRole('menuitemradio', { name: control }) : list.locator('button.ai-list')).click();
        await page.waitForSelector(`.stage[data-state="${part}.${end}"]`, { timeout: 5000 });
      });
    }
  }
}]);
tests.push(['a control that nothing plays says so', () => onPage('desk.html?state=desk.panel.suggestion&motion=reduced', async (page) => {
  await page.locator('.stage').getByRole('button', { name: /^Dismissed/ }).click();
  assert.match(await page.textContent('.kb-info'), /is drawn here and not played/);
})]);

describe('check.mjs', { concurrency: 4 }, () => { for (const [name, body] of tests) it(name, body); });
