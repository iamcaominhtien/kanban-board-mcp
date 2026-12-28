// The sample day of Home: no two things are ever in the same place, and playing it animates only transform and opacity.
//   node --test design/detail/home.test.mjs
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { blinks, knownField } from './rules.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { frame, EVENTS, SECONDS } = require('./day.js');
const WIDTH = 294; // a column is 308 px and the gap 14 px
const TIMES = Array.from({ length: SECONDS * 50 + 1 }, (_, i) => i / 50);

describe('the sample data of the pages', () => {
  it('is design/home/home-snapshot.json, with nothing added or changed', () => {
    const window = {};
    new Function('window', fs.readFileSync(path.join(HERE, 'snapshot.js'), 'utf8'))(window);
    assert.deepEqual(window.SNAPSHOT, JSON.parse(fs.readFileSync(path.join(HERE, '..', 'home', 'home-snapshot.json'), 'utf8')));
  });
});

describe('the sample day', () => {
  it('has cards that arrive, move, change size, finish and leave', () => {
    const kinds = new Set(EVENTS.map(([, what]) => what));
    assert.deepEqual([...kinds].sort(), ['come', 'go', 'grow', 'leave', 'shrink']);
    assert.ok(EVENTS.some(([, what, , column]) => what === 'go' && column === 4), 'no card is finished');
  });
  it('plays with the curve of --curve-move', () => {
    const [, points] = /--curve-move: cubic-bezier\(([^)]*)\)/.exec(fs.readFileSync(path.join(HERE, 'tokens.css'), 'utf8'));
    const [, mine] = /CURVE = \[([^\]]*)\]/.exec(fs.readFileSync(path.join(HERE, 'day.js'), 'utf8'));
    assert.deepEqual(mine.split(',').map(Number), points.split(',').map(Number));
  });

  it('never has two cards in the same place', () => {
    for (const second of TIMES) {
      const seen = frame(second).filter((card) => card.opacity > 0.01);
      for (const [i, a] of seen.entries()) for (const b of seen.slice(i + 1)) {
        const across = Math.min(a.x, b.x) + WIDTH - Math.max(a.x, b.x);
        const down = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
        assert.ok(across <= 1 || down <= 1, `at ${second} s the cards ${a.key} and ${b.key} overlap`);
      }
    }
  });
  it('keeps every card above the shelf of 1600 px × 1000', () => {
    const floor = 1000 - 86 - 140 - 154 - 14;
    for (const second of TIMES) for (const card of frame(second)) assert.ok(card.y + card.h <= floor + 14, `at ${second} s the card ${card.key} reaches the shelf`);
  });
});

describe('playing Home in a browser', () => {
  it('animates only transform and opacity, and never a background', async () => {
    const { chromium } = require('playwright');
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
      await page.goto(`${pathToFileURL(path.join(HERE, 'home.html'))}?state=home.day.playing&bar=0`);
      const seen = await page.evaluate(async () => {
        const styles = new Set(), animated = new Set();
        const watch = new MutationObserver((list) => {
          for (const { target, oldValue } of list) {
            const before = document.createElement('i');
            before.setAttribute('style', oldValue ?? '');
            for (const name of new Set([...before.style, ...target.style])) if (before.style.getPropertyValue(name) !== target.style.getPropertyValue(name)) styles.add(name);
          }
        });
        watch.observe(document.querySelector('.stage'), { subtree: true, attributes: true, attributeFilter: ['style'], attributeOldValue: true });
        const read = () => document.getAnimations().forEach((a) => a.effect.getKeyframes().forEach((k) => Object.keys(k).filter((n) => !['offset', 'easing', 'composite', 'computedOffset'].includes(n)).forEach((n) => animated.add(n))));
        for (let second = 0; second <= 60; second += 0.1) {
          window.DAY.at(second);
          read();
          await new Promise((done) => requestAnimationFrame(done));
        }
        watch.disconnect();
        const strip = document.querySelector('.strip img');
        return { styles: [...styles], animated: [...animated], timing: strip && getComputedStyle(strip).animationTimingFunction, clipped: strip && getComputedStyle(strip.parentElement).overflow };
      });
      assert.deepEqual(seen.styles.filter((n) => !['transform', 'opacity'].includes(n)), []);
      assert.deepEqual(seen.animated.filter((n) => !['transform', 'opacity'].includes(n)), []);
      assert.ok(seen.styles.includes('transform') && seen.styles.includes('opacity'), 'the day did not play');
      assert.match(seen.timing, /^steps\(16/);
      assert.equal(seen.clipped, 'hidden');
    } finally {
      await browser.close();
    }
  });
});

describe('the rules of Home that need no browser', () => {
  const data = JSON.parse(fs.readFileSync(path.join(HERE, '..', 'home', 'home-snapshot.json'), 'utf8'));
  const move = (start, part, property) => ({ moves: [{ start, to: 'x', changes: [{ part, property }] }] });

  it('refuses a fade of the whole screen, and a fade under the pointer or the keyboard', () => {
    assert.equal(blinks(move('click Done', 'desk', 'opacity')).length, 1);
    assert.equal(blinks(move('the pointer is over a category', 'cat-you', 'opacity')).length, 1);
    assert.equal(blinks(move('Tab reaches a choice', 'sel-movement', 'opacity')).length, 1);
    assert.deepEqual(blinks(move('the pointer is over a category', 'cat-you', 'background')), []);
    assert.deepEqual(blinks(move('click Done', 'panel', 'opacity')), []);
  });

  it('knows a field of the sample data by the name a page gives it, and no other', () => {
    for (const field of ['project.name', 'columns[].total', 'ticket.worker.name', 'usage[].five_hour.used', 'C5:needs_yes.total', 'apps[]']) assert.ok(knownField(field, data), field);
    for (const field of ['project.title', 'columns[].count', 'ticket.owner', 'weather']) assert.ok(!knownField(field, data), field);
  });
});

describe('the states of Home', () => {
  const list = JSON.parse(fs.readFileSync(path.join(HERE, 'states.json'), 'utf8'));
  const home = list.filter((r) => ['home', 'widgets', 'gallery', 'layouts', 'desktop', 'apps', 'screens'].includes(r.screen));
  it('have a move for Esc wherever their keyboard says what Esc does', () => {
    const without = home.filter((r) => /\bEsc\b/.test(r.keyboard) && !r.moves.some((m) => /\bEsc\b/.test(m.start))).map((r) => r.id);
    assert.deepEqual(without, []);
  });
  it('have a long text for every widget', () => {
    const parts = new Set(home.filter((r) => r.screen === 'widgets').map((r) => r.part));
    assert.deepEqual([...parts].filter((p) => !home.some((r) => r.id === `widgets.${p}.long`)), []);
  });
});
