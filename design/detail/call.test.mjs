// The call pages played by clicking: Later goes on to the next question, and each Undo takes back its own answer.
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

/** Opens a state of a page and returns what a test does with it. */
async function open(state) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  await page.goto(`${pathToFileURL(path.join(HERE, `${state.split('.')[0]}.html`)).href}?bar=0&state=${state}`);
  const read = () => page.evaluate(() => ({
    state: document.querySelector('.stage').dataset.state,
    front: document.querySelector('.caller')?.getAttribute('aria-label') ?? '',
    lines: [...document.querySelectorAll('.toast-call, .take-rows .take-row')].map((n) => n.textContent),
    said: [...document.querySelectorAll('.calm-chip')].map((n) => n.textContent),
  }));
  const at = async (wanted) => {
    await page.waitForFunction((id) => document.querySelector('.stage').dataset.state === id, wanted, { timeout: 5000 });
    return read();
  };
  const click = async (control, wanted) => {
    await page.locator(`[data-el="${control}"]`).click();
    // a move to the same state: give its way out the time it takes
    await page.waitForTimeout(600);
    return at(wanted);
  };
  return { page, read, at, click };
}
const linesOf = (seen) => seen.lines.map((l) => l.split(/[,:]/)[0]);

describe('Later', () => {
  it('goes on to the next question each time and sends nothing', async () => {
    const call = await open('call.caller.asking');
    let seen = await call.click('later', 'call.caller.put_off');
    assert.deepEqual([seen.front.split(',')[0], seen.said, seen.lines], ['Security', ['1 waits for later'], []]);
    seen = await call.click('later', 'call.caller.later_two');
    assert.deepEqual([seen.front.split(',')[0], seen.said, seen.lines], ['Reviewer', ['2 wait for later'], []]);
    seen = await call.click('later', 'call.caller.calm');
    assert.deepEqual([seen.front, seen.said, seen.lines], ['', ['3 wait for later'], []]);
  });
  it('leaves the answers of the second question working', async () => {
    const call = await open('call.caller.put_off');
    const seen = await call.click('opt-yes', 'call.caller.third_later');
    assert.deepEqual(linesOf(seen), ['Security']);
  });
});

describe('Undo', () => {
  for (const [control, back, left] of [['undo', 'PM', ['Security', 'Reviewer']], ['undo-b', 'Security', ['PM', 'Reviewer']], ['undo-c', 'Reviewer', ['PM', 'Security']]]) {
    it(`of ${back} after Take all brings ${back} back and no other`, async () => {
      const call = await open('call.take_all.sent');
      const seen = await call.click(control, 'call.take_all.undo_one');
      assert.equal(seen.front.split(',')[0], back);
      assert.deepEqual(linesOf(seen), left);
    });
  }
  it('of one of many takes that one out of the box', async () => {
    const call = await open('call.take_all.sent_many');
    const sent = await call.read();
    const seen = await call.click('undo-2', 'call.take_all.undo_one');
    assert.equal(seen.front.split(',')[0], 'Reviewer');
    assert.equal(seen.lines.length, sent.lines.length - 1);
    assert.ok(!seen.lines.some((l) => l.includes('Use a code')), seen.lines.join(' / '));
  });
  it('of an older line leaves the newer answer sent', async () => {
    const call = await open('call.caller.third');
    const seen = await call.click('undo-b', 'call.take_all.undo_one');
    assert.equal(seen.front.split(',')[0], 'PM');
    assert.deepEqual(linesOf(seen), ['Security']);
  });
});

describe('an answer', () => {
  it('is followed by the next question without another click', async () => {
    const call = await open('call.caller.asking');
    await call.click('opt-yes', 'call.caller.answered');
    const seen = await call.at('call.caller.next');
    assert.equal(seen.front.split(',')[0], 'Security');
  });
});

describe('the list of all who wait', () => {
  it('brings forward the one that was chosen', async () => {
    const call = await open('call.row.all');
    await call.page.locator('.take-pick').nth(2).click();
    const seen = await call.at('call.row.switched');
    assert.equal(seen.front.split(',')[0], 'Reviewer');
  });
});
