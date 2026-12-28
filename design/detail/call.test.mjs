// The call pages played by clicking, as the table “What a click does to each question” of call.md says: on Home, and in
// the window over another app.
//   node --test design/detail/call.test.mjs
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const { chromium } = createRequire(import.meta.url)('playwright');
let browser;
before(async () => { browser = await chromium.launch({ args: ['--allow-file-access-from-files'] }); });
after(async () => { await browser.close(); });

/**
 * Opens a state of a page and returns what a test does with it. The clocks of the page stand still, so that a slow machine
 * changes nothing; with a `rate` they run, that much faster.
 */
async function open(state, rate = 0) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  const file = pathToFileURL(path.join(HERE, `${state.split('.')[0]}.html`)).href;
  const clocks = rate ? `rate=${rate}` : 'still=1';
  await page.goto(`${file}?bar=0&${clocks}&state=${state}`);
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

describe('Later', { concurrency: 3 }, () => {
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

describe('Undo', { concurrency: 3 }, () => {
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

describe('an answer', { concurrency: 3 }, () => {
  it('is followed by the next question without another click', async () => {
    const call = await open('call.caller.asking', 1);
    await call.click('opt-yes', 'call.caller.answered');
    const seen = await call.at('call.caller.next');
    assert.deepEqual([seen.front, seen.lines], ['Security', ['PM']]);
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

describe('the list of all who wait', { concurrency: 3 }, () => {
  it('brings forward the one that was chosen, and the others go on waiting', async () => {
    const call = await open('call.row.all');
    const seen = await call.click('pick-2', 'call.row.switched');
    assert.deepEqual([seen.front, seen.row], ['Reviewer', ['PM', 'Security']]);
    assert.equal(await call.page.locator('.more-tile').textContent(), '+5 more');
  });
});

describe('the window over another app', { concurrency: 3 }, () => {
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
  it('takes the line away after its 10 s', async () => {
    const call = await open('corner.window.shown', 8);
    await call.click('opt-yes', 'corner.window.answered');
    const seen = await call.at('corner.tab.two');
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
