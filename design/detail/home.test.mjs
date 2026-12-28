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

describe('what the second reviews found', () => {
  const list = JSON.parse(fs.readFileSync(path.join(HERE, 'states.json'), 'utf8'));
  const WINDOW = /^(gallery|layouts\.menu|layouts\.settings|apps\.tray|apps\.choose|apps\.gather|screens\.list|desktop\.switch|desktop\.tray)\./;

  it('closes every window on Esc, in every state it can be in', () => {
    const open = list.filter((r) => WINDOW.test(r.id) && r.id !== 'apps.tray.opened');
    assert.ok(open.length > 80);
    assert.deepEqual(open.filter((r) => !r.moves.some((m) => /\bEsc\b/.test(m.start))).map((r) => r.id), []);
  });

  it('keeps the pages, their words and their focus to what the rules say', async () => {
    const { chromium } = require('playwright');
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
      const open = (id) => page.goto(`${pathToFileURL(path.join(HERE, `${id.split('.')[0]}.html`))}?state=${id}&bar=0&still=1&motion=reduced`);
      const texts = (selector) => page.locator(selector).allInnerTexts();
      const focused = () => page.evaluate(() => (document.activeElement.getAttribute('aria-label') ?? document.activeElement.textContent).trim());

      // a question that stops the work says when the suggestion is taken
      await open('widgets.your_turn_2x2.normal');
      assert.match((await texts('.wg-k-your_turn'))[0], /At 14:40 it goes on with “In the URL”\./);
      await open('widgets.your_turn_3x1.normal');
      assert.match((await texts('.wg-k-your_turn'))[0], /At 14:40: In the URL/);

      // a card that grows stays the same ticket, and a half card that waits says so in words
      await open('home.card.rest');
      const before = await texts('[data-el="card-KAN-158"] .tt');
      await open('home.card.grown');
      assert.deepEqual(await texts('[data-el="card-KAN-158"] .tt'), before);
      assert.equal(await page.locator('[data-el="card-KAN-158"].tk-whole').count(), 1);

      // a card whose size changes in a move fades out and in: it never jumps from one size to the other
      const states = JSON.parse(fs.readFileSync(path.join(HERE, 'states.json'), 'utf8'));
      const heights = async (id) => {
        await open(id);
        return Object.fromEntries(await page.locator('[data-el^="card-"]').evaluateAll((all) => all.map((n) => [n.dataset.el, { height: n.offsetHeight, place: `${n.offsetLeft},${n.offsetTop}` }])));
      };
      for (const state of states.filter((s) => /^home\.(card|board)\./.test(s.id))) {
        const from = await heights(state.id);
        for (const move of (state.moves ?? []).filter((m) => m.to.startsWith('home.') && !m.changes.some((c) => c.part === 'content'))) {
          const to = await heights(move.to);
          for (const part of Object.keys(from).filter((p) => p in to)) {
            const own = move.changes.filter((c) => c.part === part);
            const faded = own.filter((c) => c.property === 'opacity').map((c) => c.on).sort();
            if (to[part].height !== from[part].height) assert.deepEqual(faded, ['from', 'to'], `${state.id} → ${move.to}: ${part} changes size without fading`);
            // and none takes another place in one frame
            else if (to[part].place !== from[part].place) assert.ok(own.length > 0, `${state.id} → ${move.to}: ${part} jumps to another place`);
          }
        }
      }

      // a move that redraws the content fades only what differs: the rest of the screen stays
      for (const [id, to, stays, fades] of [
        ['home.board.normal', 'home.board.long', '[data-el="w-checks"]', '[data-el="card-KAN-1400"]'],
        ['desktop.layer.on', 'desktop.layer.icons_hidden', '[data-el="card-KAN-140"]', null],
        ['gallery.arrange.drag', 'gallery.arrange.drag_change', '.tk-moving, [data-el="w-checks"]', null],
      ]) {
        await page.goto(`${pathToFileURL(path.join(HERE, `${id.split('.')[0]}.html`))}?state=${id}&bar=0&still=1&rate=0.01`);
        await page.evaluate((goal) => { window.KB.go(goal); }, to);
        await page.waitForFunction((goal) => document.querySelector('[data-state]').dataset.state === goal, to);
        const opacity = (selector) => page.locator(selector).first().evaluate((node) => {
          let all = 1;
          for (let n = node; n; n = n.parentElement) all *= Number(getComputedStyle(n).opacity);
          return all;
        });
        assert.ok(await opacity(stays) > 0.99, `${id} → ${to}: ${stays} blinks`);
        if (fades) assert.ok(await opacity(fades) < 0.5, `${id} → ${to}: ${fades} does not fade in`);
      }

      // a third row of widgets changes three cards: the rest of Home does not blink
      for (const [id, to] of [['home.board.normal', 'home.board.third_row'], ['home.board.third_row', 'home.board.normal']]) {
        const move = states.find((s) => s.id === id).moves.find((m) => m.to === to);
        assert.deepEqual(move.changes.filter((c) => c.part === 'content'), [], `${id} → ${to} fades the whole of Home`);
      }

      // a move that says "click Done" or "click Close" has that button on its page
      for (const state of states) {
        for (const move of (state.moves ?? []).filter((m) => /click (Done|Close) or press Esc/.test(m.start))) {
          await open(state.id);
          const [, name] = move.start.match(/click (Done|Close) or/);
          assert.equal(await page.locator(`button[data-to="${move.to}"]`, { hasText: name }).count() > 0, true, `${state.id}: ${name} does not lead to ${move.to}`);
        }
      }
      await open('home.board.third_row');
      for (const half of await page.locator('.tk-waits:not(.tk-whole)').all()) {
        assert.match(await half.innerText(), /Waits for your answer/);
        assert.match(await half.getAttribute('aria-label'), /Waits for your answer/);
      }

      // with no project there is no number and no widget, and the desktop says the same
      for (const id of ['home.board.no_project', 'desktop.layer.empty']) {
        await open(id);
        assert.equal(await page.locator('.wg, .tk, .dchip-proj').count(), 0, id);
        assert.deepEqual(await texts('.empty-card h2'), ['No project yet'], id);
      }

      // Home holds three rows of widgets on this screen: dragging offers no fourth
      await open('gallery.arrange.drag');
      const rows = await page.evaluate(() => new Set([...document.querySelectorAll('.free, [data-el="arranged"] .wg')].map((n) => n.style.top)).size);
      assert.ok(rows <= 3, `${rows} rows`);

      // the gallery ends above the widget it says it has added
      for (const state of ['added', 'added_ticket', 'added_column', 'save_failed']) {
        await open(`gallery.open.${state}`);
        const [panel, third] = await page.evaluate(() => {
          const widgets = [...document.querySelectorAll('[data-el="content"] > .wg')];
          return [document.querySelector('.gallery').getBoundingClientRect().bottom, Math.min(...widgets.map((n) => n.getBoundingClientRect().top))];
        });
        assert.ok(panel <= third, `${state}: the gallery ends at ${panel}, the widget starts at ${third}`);
      }

      // one size is pressed: that item changes, and the shelf with it
      await open('gallery.open.size');
      assert.equal(await page.locator('.gal-item [aria-pressed="true"]', { hasText: '1 × 1' }).count(), 1);
      assert.equal(await page.locator('[data-el="content"] > .wg-1x1.wg-k-claude_usage').count(), 1);

      // Tab starts in an open menu or the gallery, and closing the Reset question gives its button the focus back
      for (const id of ['layouts.menu.open', 'gallery.open.results', 'home.menu.project']) {
        await open(id);
        await page.keyboard.press('Tab');
        assert.ok(await page.evaluate(() => Boolean(document.activeElement.closest('[data-modal]'))), `${id}: ${await focused()}`);
      }
      await open('layouts.menu.open');
      await page.getByRole('button', { name: 'Reset', exact: true }).click();
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => document.activeElement.textContent === 'Reset', null, { timeout: 2000 }).catch(() => {});
      assert.equal(await focused(), 'Reset');

      // Done and Close do what they say where a window failed
      for (const [id, name] of [['layouts.settings.failed', 'Done'], ['gallery.open.failed', 'Done'], ['gallery.open.no_match', 'Done'], ['apps.tray.failed', 'Close'], ['screens.list.failed', 'Done']]) {
        await open(id);
        await page.getByRole('button', { name, exact: true }).click();
        await page.waitForURL(/state=home\.board\.normal/, { timeout: 5000 }).catch(() => assert.fail(`${name} does nothing in ${id}`));
      }
    } finally {
      await browser.close();
    }
  });
});
