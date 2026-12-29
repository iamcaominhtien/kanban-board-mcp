// The call pages played by clicking, as the table “What a click does to each question” of call.md says: on Home, and in
// the window over another app.
//   node --test design/detail/call.test.mjs
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const { chromium } = createRequire(import.meta.url)('playwright');
let browser;
before(async () => { browser = await chromium.launch({ args: ['--allow-file-access-from-files'] }); });
after(async () => { await browser.close(); });

/** A group of tests that closes the pages it opened: left open they go on moving, and slow the groups after it down. */
function group(title, options, tests) {
  describe(title, options, () => {
    after(async () => { await Promise.all(browser.contexts().map((c) => c.close())); });
    tests();
  });
}

/**
 * Opens a state of a page and returns what a test does with it. The clocks of the page stand still, so that a slow machine
 * changes nothing; with a `rate` they run, that much faster, and with
 * `live` the clock of the state itself too, as after a move that led to it.
 */
async function open(state, rate = 0, live = false) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  const file = pathToFileURL(path.join(HERE, `${state.split('.')[0]}.html`)).href;
  const clocks = rate ? `rate=${rate}` : 'still=1';
  await page.goto(`${file}?bar=0&${clocks}&state=${state}${live ? '&live=1' : ''}`);
  const read = () => page.evaluate(() => {
    const words = (css) => [...document.querySelectorAll(css)].map((n) => n.textContent);
    return {
      state: document.querySelector('.stage').dataset.state,
      front: words('.ask .ask-head b')[0]?.split(',')[0] ?? '',
      row: [...document.querySelectorAll('.waiter')].map((n) => n.getAttribute('aria-label').split(',')[0]),
      lines: words('.toast-call, .take-rows .take-row').map((w) => w.split(/[,:]/)[0]),
      said: words('.calm-chip'),
      tab: words('.call-badge')[0] ?? '',
    };
  });
  // waits for the state, not for a time, however slow the machine is
  const at = async (wanted) => {
    await page.waitForFunction((id) => document.querySelector('.stage').dataset.state === id, wanted, { timeout: 15_000 });
    return read();
  };
  const click = async (control, wanted) => {
    const before = await page.evaluateHandle(() => document.querySelector('.stage').firstElementChild);
    await page.locator(`[data-el="${control}"]`).click();
    // also when it leads to the same state, the stage is drawn anew
    await page.waitForFunction((node) => !node.isConnected, before, { timeout: 15_000 });
    return at(wanted);
  };
  return { page, read, at, click };
}

group('Later', { concurrency: 3 }, () => {
  it('goes on to the next question each time, the news last, and sends nothing', async () => {
    const call = await open('call.caller.asking');
    let seen = await call.click('later', 'call.caller.put_off');
    assert.deepEqual([seen.front, seen.said, seen.lines], ['Security', ['1 waits for later'], []]);
    seen = await call.click('later', 'call.caller.later_two');
    assert.deepEqual([seen.front, seen.said, seen.lines], ['Reviewer', ['2 wait for later'], []]);
    seen = await call.click('later', 'call.caller.news');
    assert.deepEqual([seen.front, seen.said, seen.lines], ['Your Claude Code', ['3 wait for later'], []]);
    seen = await call.click('opt-no', 'call.caller.calm');
    assert.deepEqual([seen.front, seen.said, seen.lines], ['', ['3 wait for later'], []]);
    seen = await call.click('again', 'call.caller.turn');
    assert.deepEqual([seen.front, seen.row, seen.said], ['PM', ['Security', 'Reviewer'], []]);
  });
  it('is remembered while the others are answered', async () => {
    const call = await open('call.caller.put_off', 1);
    await call.click('opt-yes', 'call.caller.answered');
    const seen = await call.at('call.caller.third_later');
    assert.deepEqual([seen.front, seen.lines, seen.said], ['Reviewer', ['Security'], ['1 waits for later']]);
  });
});

group('Undo', { concurrency: 3 }, () => {
  for (const [control, back, left] of [['undo', 'PM', ['Security', 'Reviewer']], ['undo-b', 'Security', ['PM', 'Reviewer']], ['undo-c', 'Reviewer', ['PM', 'Security']]]) {
    it(`of ${back} after Take all brings ${back} in front and no other`, async () => {
      const call = await open('call.take_all.sent');
      const seen = await call.click(control, 'call.take_all.undo_one');
      assert.deepEqual([seen.front, seen.lines], [back, left]);
    });
  }
  it('of a second one puts it in the row: the one in front stays', async () => {
    const call = await open('call.take_all.sent');
    await call.click('undo', 'call.take_all.undo_one');
    const seen = await call.click('undo', 'call.row.joined');
    assert.deepEqual([seen.front, seen.row, seen.lines], ['PM', ['Security', 'Your Claude Code'], ['Reviewer']]);
  });
  it('of one of many takes that one out of the box', async () => {
    const call = await open('call.take_all.sent_many');
    const sent = await call.read();
    const seen = await call.click('undo-2', 'call.take_all.undo_one');
    assert.equal(seen.front, 'Reviewer');
    assert.equal(seen.lines.length, sent.lines.length - 1);
  });
  it('of an older line leaves the newer answer sent', async () => {
    const call = await open('call.caller.third');
    const seen = await call.click('undo-b', 'call.row.joined');
    assert.deepEqual([seen.front, seen.row, seen.lines], ['Reviewer', ['PM', 'Your Claude Code'], ['Security']]);
  });
  it('and answering again keeps the lines of the others', async () => {
    const call = await open('call.take_all.sent');
    await call.click('undo', 'call.take_all.undo_one');
    const seen = await call.click('opt-no', 'call.caller.answered');
    assert.deepEqual(seen.lines, ['PM', 'Security', 'Reviewer']);
  });
  it('takes a click while the next question comes in', async () => {
    const call = await open('call.caller.locked');
    const seen = await call.click('undo', 'call.row.joined');
    assert.deepEqual([seen.front, seen.row], ['Security', ['PM', 'Reviewer', 'Your Claude Code']]);
  });
});

/** Clicks at the middle of a control as a hand does it, whatever the page draws there meanwhile. */
async function hand(page, control, gaps) {
  const box = await page.locator(`[data-el="${control}"]`).boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  for (const gap of gaps) {
    await page.waitForTimeout(gap);
    await page.mouse.down();
    await page.mouse.up();
  }
}
group('a click that comes too early', { concurrency: 2 }, () => {
  // a click that got through moves the page on a second time, so it is looked at when all is over
  const settled = async (call) => {
    // nothing on the stage has changed or moved for 1.5 s, but for the figures, which never stop
    await call.page.evaluate(async () => {
      let since = performance.now(), was = '';
      while (performance.now() - since < 1500) {
        await new Promise((done) => { setTimeout(done, 50); });
        const stage = document.querySelector('.stage');
        const now = stage.dataset.state + window.KB.picked();
        const moves = [...stage.querySelectorAll('.ask, .caller')].some((n) => Number(getComputedStyle(n).opacity) < 1 || n.getAnimations().some((a) => a.playState === 'running'));
        if (now !== was || moves) since = performance.now();
        was = now;
      }
    });
    return call.read();
  };
  for (const pause of [0, 90, 200, 350]) {
    it(`does not put off the next question too: Later twice, ${pause} ms apart`, async () => {
      for (const [state, front, waits] of [['call.caller.asking', 'Security', '1 waits for later'], ['call.caller.put_off', 'Reviewer', '2 wait for later']]) {
        const call = await open(state, 1);
        await hand(call.page, 'later', [500, pause]);
        const seen = await settled(call);
        assert.deepEqual([seen.front, seen.said, seen.lines], [front, [waits], []]);
      }
    });
  }
  it('does not answer the next question right after Later', async () => {
    for (const state of ['call.caller.standing', 'call.row.switched']) {
      const call = await open(state, 1);
      const at = await call.page.locator('[data-el="opt-yes"]').boundingBox();
      await hand(call.page, 'later', [500]);
      await call.page.waitForTimeout(150);
      await call.page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
      const seen = await settled(call);
      assert.deepEqual([seen.said, seen.lines], [['1 waits for later'], []]);
    }
  });
  it('does not answer the next question, by pointer or key, until its card has stood 400 ms', async () => {
    const call = await open('call.caller.standing', 1);
    await hand(call.page, 'later', [500]);
    await call.page.waitForFunction(() => /^Security/.test(document.querySelector('.stage .ask .ask-head b')?.textContent));
    // every 30 ms, from when it is drawn: only the one that comes after the 400 ms counts
    const stood = await call.page.evaluate(async () => {
      let since = 0;
      for (;;) {
        await new Promise((done) => { setTimeout(done, 30); });
        const card = document.querySelector('.stage .ask');
        const moves = !card || Number(getComputedStyle(card).opacity) < 1 || card.getAnimations().some((a) => a.playState === 'running');
        if (moves) since = 0; else since ||= performance.now();
        document.querySelector('.stage .ask [data-el="opt-yes"]')?.click();
        await Promise.resolve();
        if (window.KB.picked() && JSON.parse(window.KB.picked()).lines.length) return since ? performance.now() - since : 0;
      }
    });
    // 400 ms, less what a loaded machine takes to see that the card stands
    assert.ok(stood >= 300, `it took a click after ${stood} ms`);
    const seen = await call.at('call.caller.answered');
    assert.deepEqual(seen.lines, ['Security']);
  });
  it('on the tab over another app does not answer what comes in under the pointer', async () => {
    const corner = await open('corner.tab.three', 1);
    await hand(corner.page, 'tab', [0, 0, 60, 200, 300]);
    const seen = await corner.at('corner.window.shown');
    assert.deepEqual([seen.front, seen.lines], ['Security', []]);
  });
});

group('an answer', { concurrency: 3 }, () => {
  it('is followed by the next question without another click', async () => {
    const call = await open('call.caller.asking', 1);
    await call.click('opt-yes', 'call.caller.answered');
    const seen = await call.at('call.caller.next');
    assert.deepEqual([seen.front, seen.lines], ['Security', ['PM']]);
  });
  it('that is sent again is the one that was chosen', async () => {
    for (const [state, sending, done] of [['call.caller.failed', 'call.caller.sending', 'call.caller.answered'], ['corner.window.failed', 'corner.window.sending', 'corner.window.answered']]) {
      const page = await open(state);
      const words = (await page.page.locator('[data-el="opt-no"] b, [data-el="opt-no"]').first().textContent()).trim();
      await page.click('opt-no', sending);
      await page.page.evaluate(() => window.KB.over());
      await page.at(done);
      const line = await page.page.locator('.toast-call b').textContent();
      assert.ok(words.startsWith(line.split(': ')[1]), `${line} was sent, ${words} was chosen`);
    }
  });
  it('that was typed is what is sent', async () => {
    const call = await open('call.caller.no_options');
    await call.page.locator('[data-el="field"]').click();
    await call.at('call.caller.typing');
    await call.page.waitForFunction(() => document.activeElement?.dataset.el === 'field', null, { timeout: 15_000 });
    await call.page.locator('[data-el="field"]').fill('Quick filters');
    await call.page.locator('[data-el="send"]').click();
    await call.at('call.caller.answered');
    assert.match(await call.page.locator('.toast-call').textContent(), /PM, Frontend: Quick filters/);
  });
});

group('what a person sees once', { concurrency: 2 }, () => {
  it('is the one who cheers going, and the card of the next question coming: neither blinks', async () => {
    const call = await open('call.caller.asking', 1);
    await call.click('opt-yes', 'call.caller.answered');
    // how often something fades that has not all gone: the one who cheers, then the card of the next one
    const seen = await call.page.evaluate(async () => {
      const cheer = [], next = [];
      for (const end = performance.now() + 4000; performance.now() < end;) {
        await new Promise(requestAnimationFrame);
        const card = document.querySelector('.stage .ask');
        const caller = document.querySelector('.stage .caller');
        if (card && /^Security/.test(card.textContent)) next.push(Number(getComputedStyle(card).opacity));
        else if (caller?.classList.contains('is-done')) cheer.push(Number(getComputedStyle(caller).opacity));
      }
      const turns = (list, way) => list.filter((v, i) => i && way * (v - list[i - 1]) > 0.05).length;
      return { back: turns(cheer, 1), blinks: turns(next, -1), last: next.at(-1) };
    });
    assert.deepEqual(seen, { back: 0, blinks: 0, last: 1 });
    await call.at('call.caller.next');
  });
  for (const [state, next] of [['call.caller.reminded', 'call.caller.calm'], ['corner.tab.reminder', 'corner.tab.three']]) {
    it(`is the wave of a reminder: ${state}`, async () => {
      const { page, at } = await open(state, 1, true);
      const loops = await page.evaluate(() => document.querySelector('.is-once .cast-strip').getAnimations()[0].effect.getTiming().iterations);
      assert.equal(loops, 1);
      await at(next);
    });
  }
});

group('a question that is over without your answer', { concurrency: 3 }, () => {
  for (const [state, says] of [['elsewhere', 'Answered by Ha My.'], ['by_clock', 'Answered by the clock.'], ['withdrawn', 'The question was withdrawn.']]) {
    it(`keeps its card, off, for 3 s, then the next one comes: ${state}`, async () => {
      const { page, at } = await open(`call.caller.${state}`, 4, true);
      assert.equal(await page.locator('.ask .ask-note').textContent(), says);
      assert.equal(await page.locator('.ask button:not([aria-disabled="true"])').count(), 0);
      const seen = await at('call.caller.turn');
      assert.deepEqual([seen.front, seen.row], ['Security', ['Reviewer', 'Your Claude Code']]);
    });
  }
  it('leaves nothing when it was the last one', async () => {
    const { page, at } = await open('call.caller.withdrawn_last', 4, true);
    assert.equal((await at('call.caller.all_done')).front, '');
  });
  it('takes the window over another app away', async () => {
    const { page, at } = await open('corner.window.leaving', 1, true);
    await at('corner.window.away');
  });
});

/** The value of a name of tokens.css, such as `--at-card-x`, in px. */
const TOKENS = fs.readFileSync(path.join(HERE, 'tokens.css'), 'utf8');
const px = (name) => Number(new RegExp(`${name}: (\\d+)px`).exec(TOKENS)[1]);
group('where things stand', { concurrency: 3 }, () => {
  /** Where the parts are that `css` names, in px of the design size: left, top, right, foot. */
  const boxes = (page, css) => page.evaluate((all) => Object.fromEntries(Object.entries(all).map(([k, one]) => { const b = document.querySelector(`.stage ${one}`).getBoundingClientRect(); return [k, [b.left, b.top, b.right, b.bottom].map(Math.round)]; })), css);
  it('is what the table in call.md says', async () => {
    const { page } = await open('call.caller.asking');
    const table = fs.readFileSync(path.join(HERE, 'call.md'), 'utf8').matchAll(/^\| ([^|]+) \| `(--at-[\w-]+)`, `(--at-[\w-]+)` \|/gm);
    const told = Object.fromEntries([...table].map(([, name, x, y]) => [name, [px(x), px(y)]]));
    const at = await page.evaluate(() => window.CAST.places(window.D.size()));
    assert.deepEqual(told, { 'The one in front': at.caller, 'Its card': at.card, 'Those who wait': at.row, 'Take all': at.take, 'The first line with Undo': at.line, 'The lists': at.list });
    assert.equal(px('--at-tall-foot'), at.foot);
  });
  it('is what call.md says of an upright screen', async () => {
    const { page } = await open('call.caller.asking');
    const box = { W: 1080, H: 1920, head: 400 };
    const at = await page.evaluate((b) => window.CAST.places(b), box);
    const middle = (wide) => Math.round((box.W - wide) / 2);
    const row = middle(4 * px('--at-row-step'));
    assert.deepEqual(at, {
      caller: [px('--at-up-caller-x'), box.H - px('--at-up-caller')], card: [middle(620), box.H - px('--at-up-card')], foot: px('--at-up-tall-foot'),
      row: [row, box.H - px('--at-up-row')], take: [row, box.H - px('--at-up-take')], line: [middle(560), box.head - px('--at-up-line')], list: [middle(640), box.H - px('--at-up-list')],
    });
  });
  it('is what cast.md says of a character on a card and on the shelf', async () => {
    const b = await boxes((await open('cast.card.face')).page, { whole: '.tk-cast', figure: '.tk-cast > .cast', half: '.tk-face', face: '.tk-face > .face' });
    assert.deepEqual([b.whole[2] - b.figure[2], b.whole[3] - b.figure[3]], [px('--at-cast-right'), 0]);
    assert.deepEqual([b.half[2] - b.face[2], b.face[1] - b.half[1]], [px('--at-face-right'), px('--at-face-top')]);
    const { page } = await open('cast.shelf.resting');
    const shelf = await page.evaluate(() => { const box = window.D.size(); const top = (css) => Number.parseFloat(document.querySelector(`.stage ${css}`).style.top); const widgets = [...document.querySelectorAll('.stage .wg')].map((n) => Number.parseFloat(n.style.top)); return [box.right - Number.parseFloat(document.querySelector('.stage .cast-free').style.left), Math.min(...widgets) - top('.cast-free')]; });
    assert.deepEqual(shelf, [px('--at-shelf-right'), px('--at-shelf-up')]);
  });
  it('is the padding that the tables give a card with a character, whole or half', async () => {
    const { page } = await open('cast.card.face');
    for (const name of ['Card, whole, with a character', 'Card, half, with a character']) {
      const told = fs.readFileSync(path.join(HERE, 'cast.md'), 'utf8').split('\n').find((l) => l.startsWith(`| ${name} |`)).split(' | ')[2];
      const drawn = await page.locator(`.stage [data-v="${name}"]`).first().evaluate((n) => { const s = getComputedStyle(n); return [s.paddingTop, s.paddingRight, s.paddingBottom, s.paddingLeft].map(Number.parseFloat); });
      assert.deepEqual(told.split(' ').map((t) => Number(t.replace('--space-', ''))), drawn, name);
    }
  });
  it('is what corner.md says of the window and the tab', async () => {
    const shown = await open('corner.window.after');
    const w = await boxes(shown.page, { win: '.corner-win', card: '.ask', caller: '.caller', line: '.toast-call' });
    assert.deepEqual([w.win[2], 1000 - w.win[3]], [1600, px('--at-window-foot')]);
    assert.deepEqual([w.caller[0] - w.win[0], w.caller[1] - w.win[1]], [px('--at-window-caller-x'), px('--at-window-caller-y')]);
    assert.deepEqual([w.card[0] - w.win[0], w.win[3] - w.card[3]], [px('--at-window-card-x'), px('--at-window-card-foot')]);
    assert.equal(w.line[1] - w.win[1], px('--at-window-line-next'));
    const closed = await open('corner.tab.three');
    const t = await boxes(closed.page, { tab: '.call-tab', badge: '.call-badge' });
    assert.deepEqual([t.tab[2], 1000 - t.tab[3]], [1600, px('--at-tab-foot')]);
    assert.deepEqual([t.tab[0] - t.badge[0], t.tab[1] - t.badge[1]], [px('--at-badge-out'), px('--at-badge-up')]);
  });
  it('is what lock.md says of the lock screen', async () => {
    const board = await boxes((await open('lock.page.board')).page, { clock: '.lock-time', column: '.col-head', widget: '.wg', pass: '.lock-pass' });
    assert.deepEqual([board.clock[1], ...['column', 'widget', 'pass'].map((k) => 1000 - board[k][1])], ['--at-clock-y', '--at-lock-columns', '--at-lock-widgets', '--at-lock-password'].map(px));
    const asks = await boxes((await open('lock.page.asks')).page, { column: '.col-head', banner: '.lock-asks' });
    assert.deepEqual(['column', 'banner'].map((k) => 1000 - asks[k][1]), ['--at-lock-columns-asks', '--at-lock-banner'].map(px));
  });
});

group('the list of all who wait', { concurrency: 3 }, () => {
  it('brings forward the one that was chosen, and the others go on waiting', async () => {
    const call = await open('call.row.all');
    const seen = await call.click('pick-2', 'call.row.switched');
    assert.deepEqual([seen.front, seen.row], ['Reviewer', ['PM', 'Security']]);
    assert.equal(await call.page.locator('.more-tile').textContent(), '+5 more');
  });
});

group('the window over another app', { concurrency: 3 }, () => {
  it('keeps the Undo of an answer beside the tab, which counts the others', async () => {
    const call = await open('corner.window.shown', 1);
    await call.click('opt-yes', 'corner.window.answered');
    const seen = await call.at('corner.tab.sent');
    assert.deepEqual([seen.tab, seen.lines], ['2', ['Security']]);
    const back = await call.click('undo', 'corner.window.shown');
    assert.deepEqual([back.front, back.lines], ['Security', []]);
  });
  it('shows the next one with the line when the tab is clicked', async () => {
    const call = await open('corner.tab.sent');
    const seen = await call.click('tab', 'corner.window.after');
    assert.deepEqual([seen.front, seen.lines], ['Reviewer', ['Security']]);
  });
  it('goes back to the tab with more than three behind it too', async () => {
    const corner = await open('corner.tab.nine');
    let seen = await corner.click('tab', 'corner.window.shown');
    seen = await corner.click('later', 'corner.tab.nine');
    assert.equal(seen.tab, '8');
    const played = await open('corner.tab.nine', 20);
    await played.click('tab', 'corner.window.shown');
    await played.page.waitForTimeout(100);
    await played.page.locator('[data-el="opt-yes"]').click();
    seen = await played.at('corner.tab.nine');
    assert.deepEqual([seen.tab, seen.lines], ['8', []]);
  });
  it('takes the line away after its 10 s', async () => {
    const call = await open('corner.window.shown', 8);
    await call.click('opt-yes', 'corner.window.answered');
    const seen = await call.at('corner.tab.two');
    assert.deepEqual([seen.tab, seen.lines], ['2', []]);
  });
  it('goes on when the 10 s ended while the tab was still coming, as on a slow machine', async () => {
    const corner = await open('corner.window.shown', 1);
    await corner.click('opt-yes', 'corner.window.answered');
    // as a machine does that stands still for 10 s
    await corner.page.evaluate(() => { const real = performance.now.bind(performance); let jump = 0; performance.now = () => real() + jump; const go = setInterval(() => { if (document.querySelector('.stage').dataset.state === 'corner.window.answered' && document.querySelector('.stage').getAnimations({ subtree: true }).some((a) => a.effect.target.dataset.el === 'caller')) { jump = 11_000; clearInterval(go); } }, 10); });
    const seen = await corner.at('corner.tab.two');
    assert.deepEqual([seen.tab, seen.lines], ['2', []]);
  });
  it('leaves with Later when nobody else waits', async () => {
    const call = await open('corner.window.shown');
    await call.click('later', 'corner.tab.two');
    await call.click('tab', 'corner.window.shown');
    const seen = await call.click('later', 'corner.tab.one');
    assert.equal(seen.tab, '1');
    await call.click('tab', 'corner.window.shown');
    await call.click('later', 'corner.window.leaving');
  });
});
