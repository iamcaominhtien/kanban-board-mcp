import { createTicket, ensureProject } from '../lib/ui.mjs';

// Home (gh-517): an AI that is stopped by a question steps forward and calls. Four journeys: three answer with three
// clicks; one is put off and reminded; "Take all" sends the suggestions and one is taken back; a page that is ready to
// read is told after the questions. The questions are asked over MCP by clients from outside.

export default {
  name: 'Home: an AI steps forward and calls you',
  viewport: { width: 1600, height: 1000 },
  clock: true,
  async run(s) {
    const p = s.page;
    let rpc = 0;
    let client = 0;
    const api = async (method, path, data) => {
      const res = await p.request[method](`${s.server.base}${path}`, { data });
      if (!res.ok()) throw new Error(`${method} ${path}: ${res.status()}`);
      return res.json();
    };
    /** A question from a client of its own, so each one is another asker. */
    const ask = async (ticket, question, yes, no) => {
      const res = await p.request.post(`${s.server.base}/mcp/`, {
        headers: {
          accept: 'application/json, text/event-stream',
          'x-kanban-client': `call-${++client}`,
          'x-kanban-client-name': 'claude-code',
        },
        data: {
          jsonrpc: '2.0',
          id: ++rpc,
          method: 'tools/call',
          params: {
            name: 'ask_person',
            arguments: {
              question,
              ticket_id: ticket,
              // without a first answer it is answered in own words
              options: yes && [
                { key: 'yes', label: yes, suggested: true },
                { key: 'no', label: no },
              ],
            },
          },
        },
      });
      const text = await res.text();
      if (!res.ok() || text.includes('"isError":true')) throw new Error(`the question was not asked: ${text}`);
    };
    const card = p.getByRole('region', { name: / asks$/ });
    const asks = (words) => card.getByText(words, { exact: true }).waitFor({ timeout: 20000 });
    /** A card that has just changed takes no click for a moment: a person cannot be that fast, this can. */
    const press = async (name) => {
      await p.locator('section.call-ask:not([aria-busy])').waitFor();
      await card.getByRole('button', { name }).click();
    };
    const pick = (label) => press(new RegExp(`^${label}`));
    const projectId = async () => (await api('get', '/projects'))[0].id;
    const questions = async (state) => api('get', `/projects/${await projectId()}/questions?state=${state}`);
    /** Waits until the board has this many answered questions: it holds each answer for 10 s first. */
    const answered = async (count) => {
      const until = Date.now() + 25000;
      let got = [];
      while (Date.now() < until) {
        got = await questions('answered');
        if (got.length === count) return got;
        await p.waitForTimeout(500);
      }
      throw new Error(`${got.length} answered, expected ${count}`);
    };
    const home = async () => {
      await p.goto(`${s.server.base}/?home=1`);
      await p.getByRole('button', { name: 'Open board' }).waitFor();
    };
    /** A picture of a call waits for its card to stand still and its caller to be drawn. */
    const shot = async (name) => {
      // what pops in has landed; the loops of the characters go on
      await p.evaluate(() =>
        Promise.all(
          document
            .getAnimations()
            .filter((a) => a.effect.getTiming().iterations !== Infinity)
            .map((a) => a.finished.catch(() => {})),
        ),
      );
      if (await card.count()) {
        await p.locator('section.call-ask:not([aria-busy])').waitFor();
        await p.locator('figure.call-caller img').first().waitFor();
        await p.waitForLoadState('networkidle');
      }
      await s.shot(name);
    };
    /** A click near the edge must not move Home under the person. */
    const unscrolled = async () => {
      const at = await p.locator('.desk').first().evaluate((desk) => `${desk.scrollLeft},${desk.scrollTop}`);
      if (at !== '0,0') throw new Error(`Home was scrolled to ${at}`);
    };
    /** A ticket card is lifted when pointed at, and never over the question. */
    const staysOnTop = async () => {
      const spot = await p.evaluate(() => {
        for (const el of document.querySelectorAll('.tk-cast, .tk-face')) {
          const box = el.getBoundingClientRect();
          const at = { key: el.dataset.key, x: box.left + 6, y: box.top + 6 };
          if (el.contains(document.elementFromPoint(at.x, at.y))) return at;
        }
        return null;
      });
      if (!spot) throw new Error('no card with a character can be pointed at');
      await p.mouse.move(spot.x, spot.y);
      const [lifted, asking] = await p.evaluate(
        (key) =>
          [`.tk[data-key="${key}"]`, 'section.call-ask'].map((selector) =>
            Number(getComputedStyle(document.querySelector(selector)).zIndex),
          ),
        spot.key,
      );
      if (!(lifted < asking)) throw new Error(`${spot.key} is drawn at ${lifted}, the question at ${asking}`);
      await p.mouse.move(0, 0);
    };
    const nothingBlocks = async () => {
      await card.waitFor({ state: 'detached' });
      // the chip and the other widgets take a click again
      await p.getByRole('button', { name: /^Alpha last/ }).click({ trial: true });
    };

    await s.step('a project with three tickets in progress', async () => {
      await ensureProject(s);
      for (const [i, title] of ['Guide page for filters', 'Old links still open', 'A link keeps the filters'].entries()) {
        await createTicket(s, { title });
        await api('patch', `/tickets/ALP-${i + 1}`, { status: 'in-progress' });
      }
    });

    await s.step('journey: three AIs stop, the first calls, three clicks answer them all', async () => {
      await ask('ALP-1', 'Take the picture from staging?', 'Yes, staging', 'No, wait');
      await ask('ALP-2', 'Keep only the filters the board knows?', 'Only known ones', 'Keep everything');
      await ask('ALP-3', 'Use a code in place of the name?', 'Use a code', 'Keep the name');
      await home();
      await asks('Take the picture from staging?');
      const started = Date.now();
      await p.getByRole('button', { name: 'Take all 3 suggestions' }).waitFor();
      // the caller stands large, the two others wait at the lower right
      await p.locator('figure.call-caller .cast-460').waitFor();
      if ((await p.locator('button.call-waiter').count()) !== 2) throw new Error('two should wait');
      await p.locator('p[aria-live="polite"]').filter({ hasText: / asks: ALP-1/ }).waitFor({ state: 'attached' });
      await shot('asking');
      await pick('Yes, staging');
      await p.getByText('sent in', { exact: false }).first().waitFor();
      await asks('Keep only the filters the board knows?');
      await shot('next');
      await staysOnTop();
      await pick('Only known ones');
      await asks('Use a code in place of the name?');
      await pick('Use a code');
      await card.waitFor({ state: 'detached', timeout: 5000 });
      const seconds = (Date.now() - started) / 1000;
      if (seconds > 20) throw new Error(`three answers took ${seconds} s`);
      // said once the last Undo has run out, and only for a moment
      await p.locator('.call-chip', { hasText: 'Nothing waits for you' }).waitFor({ timeout: 20000 });
      const got = await answered(3);
      const keys = got.map((q) => q.answer?.key).join();
      if (keys !== 'yes,yes,yes') throw new Error(`answered ${keys}`);
      await nothingBlocks();
      await shot('done');
    });

    await s.step('journey: put off, it rests on its card; reminded, it only waits; "Show again" brings it', async () => {
      await ask('ALP-1', 'Keep the old name of the setting?', 'Keep it', 'Rename now');
      await asks('Keep the old name of the setting?');
      await press('Later, remind me in 10 min');
      // it goes back to its card from where it stands, not from off the screen
      const way = await p.waitForFunction(() => {
        const moves = document.querySelector('.call-caller[inert]')?.getAnimations();
        return moves?.length && moves.map((a) => `${a.animationName ?? ''} ${a.effect.getKeyframes().at(-1).transform}`);
      });
      const moves = await way.jsonValue();
      if (moves.length !== 1 || !moves[0].includes('scale(0.45)')) throw new Error(`it left as ${moves}`);
      await p.getByText('1 waits for later', { exact: true }).waitFor();
      await p.getByRole('button', { name: /^ALP-1, .*Waits for later/ }).waitFor();
      await nothingBlocks();
      await shot('later');
      // a reload keeps it put off: nobody calls
      await home();
      await p.getByText('1 waits for later', { exact: true }).waitFor({ timeout: 20000 });
      if (await card.count()) throw new Error('it calls again after a reload');
      await s.clock.forward(11 / 60);
      await home();
      await p.getByRole('button', { name: 'Show again' }).waitFor({ timeout: 20000 });
      if (await card.count()) throw new Error('the reminder should not open the card');
      await p.getByRole('button', { name: 'Show again' }).click();
      await asks('Keep the old name of the setting?');
      await pick('Keep it');
      await answered(4);
    });

    await s.step('journey: "Take all" shows what goes out, sends it, and one answer is taken back', async () => {
      await ask('ALP-1', 'Add the screenshot to the guide?', 'Add it', 'Leave it out');
      await ask('ALP-2', 'Skip a part the board does not know?', 'Skip it', 'Say so');
      await ask('ALP-3', 'Copy the link from the bar?', 'Copy it', 'Not yet');
      const all = p.getByRole('button', { name: 'Take all 3 suggestions' });
      await all.click({ timeout: 20000 });
      const list = p.getByRole('dialog', { name: 'Take all suggestions' });
      await list.getByText('These three answers go out').waitFor();
      // the list stands alone, as the design has it
      if (await p.locator('section.call-ask').isVisible()) throw new Error('the card shows behind the list');
      await shot('take-all');
      await list.getByRole('button', { name: 'Send all 3' }).click();
      const lines = p.locator('.call-toast').filter({ has: p.getByRole('button', { name: 'Undo' }) });
      await lines.nth(2).waitFor();
      await unscrolled();
      await shot('sent');
      await lines.filter({ hasText: 'Skip it' }).getByRole('button', { name: 'Undo' }).click();
      await asks('Skip a part the board does not know?');
      await unscrolled();
      await answered(6);
      const open = await questions('open');
      if (open.length !== 1 || open[0].ticket_id !== 'ALP-2') throw new Error(`${open.length} still open`);
      await pick('Say so');
      await answered(7);
    });

    await s.step('journey: a page gets ready while one asks: a tag on its card, and it is told after the question', async () => {
      await card.waitFor({ state: 'detached' });
      await ask('ALP-1', 'Link the guide from the filter bar?', 'Link it', 'Not yet');
      await asks('Link the guide from the filter bar?');
      await api('patch', '/tickets/ALP-3', { status: 'review' });
      await p.getByRole('button', { name: /^ALP-3, .*Ready to read/ }).waitFor({ timeout: 20000 });
      await p.getByRole('button', { name: /ready to read$/ }).waitFor();
      await pick('Link it');
      await asks('A link keeps the filters is ready to read.');
      await shot('news');
      await pick('Not now');
      await nothingBlocks();
    });
    await s.step('news with nobody asking calls nobody', async () => {
      await api('patch', '/tickets/ALP-2', { status: 'review' });
      await p.getByRole('button', { name: /^ALP-2, .*Ready to read/ }).waitFor({ timeout: 20000 });
      await p.waitForTimeout(1500);
      if (await card.count()) throw new Error('news alone should not call');
    });

    await s.step('journey: words typed in "Your turn" go out with the mouse while a call waits', async () => {
      // a question the board itself asked calls nobody, and without first answers "Your turn" draws a field for it
      const own = 'What should the note say?';
      await p.route('**/api/home*', async (route) => {
        const response = await route.fetch();
        const text = await response.text();
        // an answer without a body, as for a reading that has not changed, has nothing to rewrite
        if (!text) return route.fulfill({ response });
        const json = JSON.parse(text);
        for (const q of json.questions ?? []) if (q.text === own) q.asker = { ...q.asker, kind: 'board' };
        await route.fulfill({ response, json });
      });
      await p.goto(`${s.server.base}/?home=1&widgets=your_turn:3x1`);
      await ask('ALP-1', own);
      const tile = p.locator('.wg-k-your_turn');
      const field = tile.getByRole('textbox', { name: 'Your answer' });
      // the widget may still be telling of the answer before this one
      const next = tile.getByRole('button', { name: 'Show the next question' });
      await next.or(field).waitFor();
      if (await next.isVisible()) {
        await next.click();
        // for half a second after another question comes, the widget takes no answer
        await p.waitForTimeout(600);
      }
      await field.fill('Say it plainly');
      const read = p.waitForResponse(async (r) => r.url().includes('/api/home') && (await r.text()).includes('Stop now?'));
      await ask('ALP-3', 'Stop now?', 'Stop', 'Go on');
      await read;
      // the call waits for the typing: the press must not let it in before the click lands
      const sent = p.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/answer'), { timeout: 5000 });
      await tile.getByRole('button', { name: 'Send' }).click({ delay: 150 });
      await sent;
      await asks('Stop now?');
      await pick('Stop');
      await card.waitFor({ state: 'detached' });
      await p.unroute('**/api/home*');
    });
    await s.step('a call that arrives leaves the keyboard where it was', async () => {
      await home();
      const held = p.getByRole('button', { name: 'Open board' });
      await held.focus();
      await ask('ALP-1', 'Still there?', 'Yes', 'No');
      await asks('Still there?');
      // and a second one, which joins the row
      await ask('ALP-2', 'And now?', 'Yes', 'No');
      await p.locator('button.call-waiter').waitFor();
      if (!(await held.evaluate((el) => el === document.activeElement))) throw new Error('the call moved the focus');
    });
    await s.step('Enter pressed twice answers once and takes nothing back', async () => {
      await p.locator('section.call-ask:not([aria-busy])').waitFor();
      await card.getByRole('button', { name: /^Yes/ }).focus();
      await p.keyboard.press('Enter');
      // the focus goes to the Undo of this answer
      await p.waitForFunction(() => document.activeElement?.matches('button[data-undo]'), null, { timeout: 5000 });
      await p.waitForTimeout(100);
      await p.keyboard.press('Enter');
      await p.keyboard.press('Space');
      // held by the board for 10 s, then it counts as answered: an Undo would have opened it again
      const until = Date.now() + 25000;
      while (!(await questions('answered')).some((q) => q.text === 'Still there?')) {
        if (Date.now() > until) throw new Error('the answer was taken back');
        await p.waitForTimeout(500);
      }
    });

    await s.step('the focus ring of the first row of "Who waits" is drawn whole', async () => {
      for (const [ticket, text] of [['ALP-1', 'One?'], ['ALP-3', 'Two?'], ['ALP-1', 'Three?'], ['ALP-3', 'Four?']]) {
        await ask(ticket, text, 'Yes', 'No');
      }
      await p.getByRole('button', { name: /^\+\d+ more$/ }).focus();
      await p.keyboard.press('Enter');
      const first = p.getByRole('dialog', { name: 'Who waits' }).locator('.call-pick').first();
      await first.and(p.locator(':focus-visible')).waitFor();
      await shot('who-waits');
      // the list scrolls, so it cuts whatever stands outside its own box
      const cut = await first.evaluate((row) => {
        const { outlineStyle, outlineOffset, outlineWidth } = getComputedStyle(row);
        const at = row.getBoundingClientRect();
        const box = row.closest('.call-rows').getBoundingClientRect();
        const ring = (parseFloat(outlineOffset) + parseFloat(outlineWidth)) * (at.width / row.offsetWidth);
        const room = Math.min(at.top - box.top, at.left - box.left, box.right - at.right);
        return outlineStyle === 'none' || room + 0.5 < ring;
      });
      if (cut) throw new Error('the focus ring is cut');
      await p.keyboard.press('Escape');
    });
  },
};
