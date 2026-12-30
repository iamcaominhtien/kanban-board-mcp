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
import { audit, twice } from './check-page.mjs';
import { faults, lost, wander } from './check.mjs';
import { groundFaults } from './rules.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
let root;
before(() => { root = fs.mkdtempSync(path.join(os.tmpdir(), 'detail-')); });
after(() => fs.rmSync(root, { recursive: true, force: true }));

const run = (dir, args) => new Promise((done) => {
  execFile(process.execPath, [path.join(dir, 'check.mjs'), ...args], { maxBuffer: 1e8, timeout: 120_000 }, (error, out, err) => done({ code: error ? (error.code ?? 'killed') : 0, text: out + err }));
});
/** A copy of this folder, changed by `change(tools)`, then checked. */
async function check(change, args) {
  const top = fs.mkdtempSync(path.join(root, 'copy-'));
  const dir = path.join(top, 'design', 'detail');
  fs.cpSync(HERE, dir, { recursive: true, filter: (f) => path.basename(f) !== 'shots' });
  // the pages of Home draw with the pictures of the app, and their data is checked against the sample beside this folder
  fs.symlinkSync(path.join(HERE, '..', '..', 'ui'), path.join(top, 'ui'), 'dir');
  fs.symlinkSync(path.join(HERE, '..', 'home'), path.join(top, 'design', 'home'), 'dir');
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
passes('pale text in a part that is inert, the way a dimmed board is drawn', PAGE, ({ edit }) => { line('color:var(--t-colour)')({ edit }); edit('outside.html', '<p style="color:var(--t-colour)">Some words</p>', '<p style="color:var(--t-colour)" inert>Some words</p>'); });
passes('the big number of a screen, a window of its own, over the words', PAGE, ({ edit }) => edit('outside.html', '<p>None in the last 24 hours.', '<span class="screen-num" style="position:absolute">2</span><p>None in the last 24 hours.'));
finds('a text straight on the painting of Home, with no ground of its own', PAGE, ({ edit }) => edit('outside.html', '<p>None in the last 24 hours.', '<div class="desk"><p>Some words</p></div><p>None in the last 24 hours.'), /outside\.list\.none .*stands straight on the painting/);
finds('a text of a box that scrolls, under the text after it', PAGE, ({ edit }) => edit('outside.html', '<p>None in the last 24 hours.', '<div style="height:var(--size-48);overflow:auto"><p>Some words</p></div><p style="margin-top:calc(var(--size-48) * -1)">Other words</p><p>None in the last 24 hours.'), /outside\.list\.none .*is on /);
finds('a line of Home that runs off the foot of the window', PAGE, ({ edit }) => edit('outside.html', '<p>None in the last 24 hours.', '<div class="desk"><p style="position:fixed;top:100%">Some words</p></div><p>None in the last 24 hours.'), /outside\.list\.none .*runs off the foot/);
finds('a text that a script had nothing to put in', PAGE, line('', 'KAN-12, undefined'), /outside\.list\.none .*says what no person wrote/);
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

tests.push(['Done says how many of its tickets are drawn', () => onPage('home.html?state=home.board.many&bar=0', async (page) => {
  assert.equal(await page.textContent('[data-el="head-done"] span'), '3 of 22');
})]);
tests.push(['the Apps widget keeps the room around its words while it loads', () => onPage('widgets.html?state=widgets.apps_2x1.loading&bar=0', async (page) => {
  assert.notEqual(await page.$eval('.wg-k-apps .wg-p', (el) => getComputedStyle(el).paddingLeft), '0px');
})]);
tests.push(['a release shows one frame of the one who works on it, not the whole strip', () => onPage('widgets.html?state=widgets.release_6x1.normal&bar=0', async (page) => {
  assert.equal(await page.getAttribute('svg.svg-lead', 'viewBox'), '0 0 320 320');
  assert.equal(await page.getAttribute('svg.svg-lead', 'width'), '72');
  assert.notEqual(await page.$eval('.desk', (el) => getComputedStyle(el).getPropertyValue('--road-band').trim()), '');
})]);

const run_ = { part: 'dim', on: 'to', property: 'opacity', from: 1, to: 0, ms: 200, delay: 0, curve: 'even', repeat: true };
finds('a sound on a move that brings no call in', LISTS, ({ rows }) => rows((_, r) => { r('call.caller.hover').moves[0].sound = 'one soft sound'; }), /call\.caller\.hover: .*has a sound, but no call comes in/);
finds('a second sound for the same call', LISTS, ({ rows }) => rows((_, r) => { const m = r('call.caller.coming').moves[0]; m.sound = 'one soft sound'; m.changes.push({ ...r('call.caller.quiet').moves[0].changes[0] }); }), /call\.caller\.coming: .*sounds again/);
finds('a call that arrives without a sound', LISTS, ({ rows }) => rows((_, r) => { delete r('call.caller.quiet').moves[0].sound; }), /call\.caller\.quiet: .*a call arrives and has no sound/);
finds('a screen of calls that never sounds', LISTS, ({ rows }) => rows((l) => { for (const r of l.filter((x) => x.screen === 'corner')) for (const m of r.moves) delete m.sound; }), /corner: no move of this screen has a sound/);
finds('a sound that keeps running', LISTS, ({ rows }) => rows((_, r) => { r('call.caller.answered').runs[0].sound = 'one soft sound'; }), /call\.caller\.answered: something that keeps running has a sound/);
finds('a part of Home that flashes', LISTS, ({ rows }) => rows((_, r) => { r('call.caller.asking').runs = [run_]; }), /call\.caller\.asking: “dim” repeats its opacity every 200 ms: more than three times a second/);
finds('a card that fades in once more after it has come', LISTS, ({ rows }) => rows((_, r) => { Object.assign(r('call.caller.locked').runs[0], { property: 'opacity', from: 0, to: 1 }); }), /call\.caller\.locked: “ask” fades in once more/);
finds('a character that has gone and is back to run off', LISTS, ({ rows }) => rows((_, r) => { Object.assign(r('call.caller.answered').runs[1], { property: 'opacity', from: 1, to: 0 }); }), /call\.caller\.answered: “caller” has faded out and is there again/);
finds('a next question that waits twice', LISTS, ({ rows }) => rows((_, r) => { for (const c of r('call.caller.asking').moves.find((m) => m.to === 'call.caller.put_off').changes) if (c.on === 'to') c.delay += 420; }), /call\.caller\.asking: click Later → call\.caller\.put_off: nothing moves for 420 ms/);
finds('a character that stands off its ground point', ['--screen', 'cast'], ({ edit }) => edit('tokens.css', '--foot-sit: -1.5625% -2.5%;', '--foot-sit: 0% 0%;'), /pm_rest: the ground point is 2\.5 px across and 7 px down from that of pm_work/);

finds('sitting characters that no page moves to the ground point', ['--screen', 'cast'], ({ edit }) => edit('cast.css', 'translate: var(--foot-sit)', 'translate: none'), /cast\.css does not move the sitting sheets by --foot-sit/);

/** The points of one role: every sheet stands at (100, 300), but for what `other` says. */
const sheets = (other) => ({ pm: { ...Object.fromEntries(['work', 'ask', 'done', 'rest', 'stuck'].map((s) => [s, { first: { x: 100, y: 300 }, last: { x: 100, y: 300 } }])), ...other } });
const NO_SHIFT = { x: 0, y: 0 };

describe('the ground point', () => {
  it('passes when every state stands on one point', () => assert.deepEqual(groundFaults(sheets({}), NO_SHIFT), []));
  it('compares every pair of states, the last frame of one with the first of the other', () => {
    const moved = sheets({ ask: { first: { x: 103, y: 300 }, last: { x: 103, y: 300 } }, done: { first: { x: 97, y: 300 }, last: { x: 97, y: 300 } } });
    assert.match(groundFaults(moved, NO_SHIFT).join('\n'), /pm_done: the ground point is -6 px across and 0 px down from that of pm_ask/);
    const late = sheets({ work: { first: { x: 100, y: 300 }, last: { x: 100, y: 290 } } });
    assert.match(groundFaults(late, NO_SHIFT).join('\n'), /pm_ask: the ground point is 0 px across and 10 px down from that of pm_work/);
  });
  it('says which sheet is empty and which is not there', () => {
    const empty = { x: NaN, y: NaN };
    assert.match(groundFaults(sheets({ done: { first: empty, last: empty } }), NO_SHIFT).join('\n'), /pm_done: a frame is empty/);
    const points = sheets({});
    delete points.pm.stuck;
    assert.deepEqual(groundFaults(points, NO_SHIFT), ['pm_stuck: there is no sheet']);
  });
});

describe('what stands in front of Home', () => {
  const { chromium } = createRequire(import.meta.url)('playwright');
  let browser;
  before(async () => { browser = await chromium.launch({ args: ['--allow-file-access-from-files'] }); });
  after(() => browser.close());
  /** The page of `state`, its clocks still. */
  async function open(state, width = 1080, height = 1920) {
    const page = await browser.newPage({ viewport: { width, height } });
    const file = pathToFileURL(path.join(HERE, `${state.split('.')[0]}.html`)).href;
    await page.goto(`${file}?bar=0&still=1&state=${state}`);
    await page.evaluate(() => document.fonts.ready);
    return page;
  }
  const audited = async (page, css, width = 1080) => {
    if (css) await page.addStyleTag({ content: css });
    return (await page.evaluate(audit, { width, words: [], touch: false })).faults.join('\n');
  };
  /** What clicking about finds on the call page once `change` was run in it. */
  async function walked(change) {
    const page = await open('call.caller.asking', 1600, 1000);
    await page.evaluate(change);
    faults.length = 0;
    await wander(page, 'call', { width: 1600, height: 1000 }, 25);
    return faults.splice(0).join('\n');
  }
  it('finds an answer under one who waits', async () => {
    const page = await open('call.caller.options');
    assert.equal(await audited(page, ''), '');
    assert.match(await audited(page, '.stage .ask { translate: 0 176px; }'), /the control “Answer, the other one” .* is partly under/);
  });
  it('finds an answer under the figure of one who waits, which lets clicks through', async () => {
    const page = await open('call.caller.options', 1600, 1000);
    assert.equal(await audited(page, '', 1600), '');
    assert.match(await audited(page, '.stage .waiter > .cast { translate: -300px -120px; }', 1600), /stands on the control “Answer/);
  });
  it('finds a line of a panel that is scrolled out of sight', async () => {
    const page = await open('lock.settings.failed');
    assert.equal(await audited(page, ''), '');
    await page.evaluate(() => { document.querySelector('.stage .lock-scroll').append(document.querySelector('.stage .panel .line')); });
    assert.match(await audited(page, ''), /“Line, failed”.* is below what can be seen/);
  });
  it('lets an open list lie over what is under it, and nothing else', async () => {
    const page = await open('layouts.settings.choosing', 1600, 1000);
    assert.equal(await audited(page, '', 1600), '');
    await page.evaluate(() => document.querySelector('.stage [role="listbox"]').removeAttribute('role'));
    assert.match(await audited(page, '', 1600), /is partly under “Entry of a list”/);
  });
  it('finds a card that a clock fades in although it stands there', async () => {
    const page = await open('call.caller.locked', 1600, 1000);
    assert.deepEqual(await page.evaluate(twice), []);
    await page.evaluate(() => { Object.assign(window.STATES.find((r) => r.id === 'call.caller.locked').moves[0].changes[0], { property: 'opacity', from: 0, to: 1 }); });
    assert.deepEqual(await page.evaluate(twice), ['call.caller.locked → call.caller.next: “ask”']);
  });
  it('finds a question that covers a widget of the lock screen', async () => {
    const page = await open('lock.page.asks_numbers');
    assert.equal(await audited(page, ''), '');
    assert.match(await audited(page, '.lock-asks { translate: 0 -150px; }'), /“Question on the lock screen”.* covers /);
  });
  it('finds a click that loses a question', async () => {
    assert.match(await walked(() => { const { putOff } = window.FLOW; window.FLOW.putOff = (m) => ({ ...putOff(m), later: [] }); }), /\d were on the page and \d are after “Later/);
  });
  it('finds a control that does nothing', async () => {
    assert.match(await walked(() => { const row = window.STATES.find((r) => r.id === 'call.row.switched'); row.moves = row.moves.filter((m) => !m.to.startsWith('call.take_all')); }), /“Take all \d suggestions” does nothing in call\.row\.switched/);
  });
  it('knows what may go: news that was read, and answers whose 10 s are over', () => {
    const seen = { state: 'call.caller.news', listed: false, front: 'x', news: true, row: 0, lines: 1, later: 1 };
    assert.equal(lost(seen, { ...seen, front: '', news: false }, { el: 'opt-yes', words: 'Open the page' }), null);
    assert.match(lost(seen, { ...seen, front: '', later: 0 }, { el: 'opt-yes', words: 'Open the page' }), /3 were on the page and 1 are after/);
    const sent = { ...seen, state: 'call.take_all.sent', front: '', news: false, lines: 3 };
    assert.equal(lost(sent, { ...sent, lines: 0 }, { el: 'clock', words: 'the time passes' }), null);
  });
});

describe('check.mjs', { concurrency: 4 }, () => { for (const [name, body] of tests) it(name, body); });
