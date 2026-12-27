// Shows that check.mjs finds each kind of fault: every test changes a copy and expects the message.
//   node --test design/detail/check.test.mjs
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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
  change({ edit, rows });
  return run(dir, args);
}
const LISTS = ['--lists'];
const PAGE = ['--screen', 'outside'];
const finds = (name, args, change, expected) => test(name, { concurrency: true }, async () => {
  const { code, text } = await check(change, args);
  assert.equal(code, 1, text);
  assert.match(text, expected);
});
const passes = (name, args, change) => test(name, { concurrency: true }, async () => {
  const { code, text } = await check(change, args);
  assert.equal(code, 0, text);
});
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
finds('a size without a name', LISTS, ({ edit }) => edit('outside.html', '<body>', '<body style="padding:13px">'), /outside\.html:\d+: 13px/);
finds('a time without a name', LISTS, ({ edit }) => edit('outside.html', '</head>', '<style>.x { transition: opacity 333ms; }</style></head>'), /outside\.html:\d+: 333ms/);
finds('a colour without a name in a shared file', LISTS, ({ edit }) => edit('parts.css', 'color: var(--muted);', 'color: #ff00ff;'), /parts\.css:\d+: #ff00ff/);
finds('a colour without a name in a script', LISTS, ({ edit }) => edit('player.js', "'use strict';", "'use strict';\nconst C = '#ff00ff';"), /player\.js:\d+: #ff00ff/);

finds('a state that the page cannot draw', PAGE, ({ rows }) => rows((l, r) => { l.push({ ...r(ID), id: 'outside.list.lost', state: 'lost', opens: true }); }), /outside\.list\.lost: has no picture/);
finds('a word that is not on the page', PAGE, ({ edit }) => edit('outside.html', 'No ticket yet', 'No ticket'), /outside\.list\.no_ticket .*“No ticket yet” are not on the page/);
finds('a text outside its box', PAGE, line('width:var(--t-w);white-space:nowrap'), /outside\.list\.none .*outside its box/);
finds('a text outside its box at 390 px only', PAGE, line('width:var(--t-wide)', 'A line of text that fills a box of 380 px and so stands beside the window of a small telephone'), /outside\.list\.none \(390 px, light\).*outside its box/);
finds('small text at 4.48:1', PAGE, line('color:var(--t-colour)'), /outside\.list\.none .*contrast.* 4\.47:1/);
finds('large text under 3:1', PAGE, line('color:var(--t-pale);font-size:var(--t-size)'), /outside\.list\.none .*contrast.* 2\.61:1, it needs 3:1/);
finds('a contrast that is too low in the dark look only', PAGE, ({ edit }) => { const css = fs.readFileSync(path.join(HERE, 'tokens.css'), 'utf8'); const dark = css.slice(css.indexOf("[data-look='dark'] {")); const muted = /--muted: [^;]+;/.exec(dark)[0]; edit('tokens.css', dark, dark.replace(muted, '--muted: #444444;')); }, /, dark\).*contrast/);
finds('a contrast that is too low while the pointer is over a row', PAGE, ({ edit }) => edit('parts.css', '.link-title.is-hover { color: var(--ink);', '.link-title.is-hover { color: var(--line);'), /outside\.list\.hover .*contrast/);
finds('a table that is not that of the page', PAGE, ({ edit }) => edit('parts.css', '.badge {\n  display: inline-flex;\n  align-items: center;\n  height: var(--size-16);', '.badge {\n  display: inline-flex;\n  align-items: center;\n  height: var(--size-20);'), /outside\.md: its tables are not those of the page/);

// the two sides of the limit; on the dark look the same greys are checked too, so these stand on white
const onWhite = (style) => ({ edit }) => {
  line(`${style};background-color:var(--t-white)`)({ edit });
  edit('tokens.css', '--t-ok: #767676;', '--t-ok: #767676;\n  --t-white: #ffffff;');
};
passes('small text at 4.54:1', PAGE, onWhite('color:var(--t-ok)'));
passes('large text at 3.45:1', PAGE, onWhite('color:var(--t-large-ok);font-size:var(--t-size)'));
