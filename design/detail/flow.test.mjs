// The table "What a click does to each question" of call.md, checked on its code (flow.js), without a browser.
//   node --test design/detail/flow.test.mjs
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const read = (name) => fs.readFileSync(path.join(HERE, name), 'utf8');
/** flow.js with what it reads, as a page loads them. */
function load() {
  const page = vm.createContext({ addEventListener: () => {}, URLSearchParams, location: { search: '' } });
  page.window = page;
  for (const name of ['states.js', 'parts.js', 'snapshot.js', 'art.js', 'desk.js', 'cast.js', 'flow.js']) vm.runInContext(read(name), page, { filename: name });
  return page.FLOW;
}
const FLOW = load();
/** A moment as plain values, to compare. */
const plain = (m) => JSON.parse(JSON.stringify(m));
const START = { front: 'pm', row: ['sec', 'rev', 'cc'] };
const at = (o) => FLOW.moment(o);
const line = (q, a = 0) => ({ q, a, s: 10 });

describe('a click in front', () => {
  it('on an answer: that question is answered and nothing else changes', () => {
    assert.deepEqual(plain(FLOW.answer(at(START), 1)), { front: null, row: ['sec', 'rev', 'cc'], lines: [line('pm', 1)], later: [] });
  });
  it('on Later: that question is put off, no answer is sent', () => {
    assert.deepEqual(plain(FLOW.next(FLOW.putOff(at(START)))), { front: 'sec', row: ['rev', 'cc'], lines: [], later: ['pm'] });
  });
  it('on news: it is over and leaves no line', () => {
    assert.deepEqual(plain(FLOW.answer(at({ front: 'cc', later: ['pm'] }), 0)), { front: null, row: [], lines: [], later: ['pm'] });
  });
});

describe('a click on one of the row', () => {
  it('brings it in front, and the one in front takes its place in the row', () => {
    assert.deepEqual(plain(FLOW.bring(at(START), 'rev')), { front: 'rev', row: ['pm', 'sec', 'cc'], lines: [], later: [] });
  });
});

describe('Undo', () => {
  const lines = [line('sec'), line('pm')];
  it('brings its question in front when nobody is there', () => {
    assert.deepEqual(plain(FLOW.undo(at({ row: ['cc'], lines }), 'pm')), { front: 'pm', row: ['cc'], lines: [line('sec')], later: [] });
  });
  it('puts its question in the row, at its place, when somebody is in front', () => {
    assert.deepEqual(plain(FLOW.undo(at({ front: 'rev', row: ['cc'], lines }), 'sec')), { front: 'rev', row: ['sec', 'cc'], lines: [line('pm')], later: [] });
  });
  it('does the same while news is in front', () => {
    assert.equal(FLOW.undo(at({ front: 'cc', lines }), 'pm').front, 'cc');
  });
});

describe('Take all', () => {
  it('sends the suggestions of the front and the row, and leaves news and those put off', () => {
    assert.deepEqual(plain(FLOW.takeAll(at({ ...START, front: 'sec', row: ['rev', 'cc'], later: ['pm'] }))), { front: null, row: ['cc'], lines: [line('sec'), line('rev')], later: ['pm'] });
  });
  it('leaves a question without a suggestion in front', () => {
    const m = FLOW.takeAll(at({ ...START, front: 'pm_none' }));
    assert.equal(m.front, 'pm_none');
    assert.deepEqual(plain(m.lines).map((l) => l.q), ['sec', 'rev']);
  });
});

describe('the next one', () => {
  it('is the first of the row, news last', () => {
    assert.equal(FLOW.next(at({ row: ['cc', 'rev', 'sec'] })).front, 'sec');
    assert.equal(FLOW.next(at({ row: ['cc'] })).front, 'cc');
  });
  it('does not take the place of the one in front', () => assert.equal(FLOW.next(at(START)).front, 'pm'));
  it('comes from those put off only after “Show again”', () => {
    assert.equal(FLOW.next(at({ later: ['sec', 'pm'] })).front, null);
    assert.deepEqual(plain(FLOW.again(at({ later: ['sec', 'pm'] }))), { front: 'pm', row: ['sec'], lines: [], later: [] });
  });
});

describe('any clicks, in any order', () => {
  it('keep each question in one place, and end only the news that is read', () => {
    let seed = 503;
    const roll = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
    const places = (m) => [m.front, ...m.row, ...m.lines.map((l) => l.q), ...m.later].filter(Boolean);
    for (let walk = 0; walk < 200; walk += 1) {
      let m = at(START);
      let read_ = 0;
      for (let step = 0; step < 40; step += 1) {
        const can = [() => FLOW.next(m), () => FLOW.takeAll(m), () => FLOW.again(m)];
        if (m.front) can.push(() => { read_ += FLOW.news(m.front) ? 1 : 0; return FLOW.answer(m, 0); });
        if (m.front && !FLOW.news(m.front)) can.push(() => FLOW.putOff(m));
        if (m.row.length) can.push(() => FLOW.bring(m, m.row[roll(m.row.length)]));
        if (m.lines.length) can.push(() => FLOW.undo(m, m.lines[roll(m.lines.length)].q));
        m = can[roll(can.length)]();
        const all = places(m);
        assert.equal(new Set(all).size, all.length, JSON.stringify(m));
        assert.equal(all.length, 4 - read_, JSON.stringify(m));
      }
    }
  });
});

describe('call.md', () => {
  it('has a row for each place a question can be in', () => {
    const table = read('call.md').split('## What a click does to each question')[1].split('\n## ')[0];
    const rows = [...table.matchAll(/^\| ([^|]+) \|/gm)].map((m) => m[1]).filter((name) => !/^-+$/.test(name));
    assert.deepEqual(rows, ['The question is', 'in front', 'in the row', 'being sent', 'answered', 'put off', 'answered elsewhere, by the clock, or withdrawn']);
  });
});
