import { ensureProject, openDocs, newDocPage } from '../lib/ui.mjs';

// The Home screen and the lock screen: the groups on Home, a row opening its ticket while the board is searched, the
// way in and out from Idea Space, Settings and a narrow Docs view, locking by Alt+L, the button and idling, that the
// unlocking key reaches nothing underneath, that typed text stays, and the three settings.
export default {
  name: 'Home and lock screen',
  group: 'core',
  async run(s) {
    const p = s.page;
    const base = s.server.base;
    const expect = (ok, what) => {
      if (!ok) throw new Error(`expected ${what}`);
    };
    const api = async (method, path, body) => {
      const r = await fetch(`${base}${path}`, {
        method,
        headers: { 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const text = await r.text();
      if (!r.ok) throw new Error(`${method} ${path} ${r.status} ${text}`);
      return text ? JSON.parse(text) : null;
    };
    const day = (n) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
    const lockScreen = () => p.getByRole('dialog', { name: 'Lock screen' });
    const home = () => p.getByTestId('home-view');
    const goHome = async () => {
      await p.getByTestId('sidebar-home').click();
      await home().waitFor();
    };
    const region = (name) => home().getByRole('region', { name });
    const rows = async (name) => (await region(name).getByRole('listitem').allInnerTexts()).map((t) => t.replace(/\s+/g, ' '));
    const until = async (ready, what, ms = 10000) => {
      const start = Date.now();
      while (!(await ready())) expect(Date.now() - start < ms, what);
    };
    const TITLES = ['A1 review me', 'A2 build it', 'A3 late', 'A4 waits', 'A5 shipped'];

    await s.step('set up: a project with the five tickets of the example', async () => {
      await ensureProject(s);
      const project = (await api('GET', '/projects'))[0];
      const make = (title, extra = {}) => api('POST', `/projects/${project.id}/tickets`, { title, ...extra });
      const status = (t, value) => api('PATCH', `/tickets/${t.id}/status`, { status: value });
      const a1 = await make(TITLES[0]);
      const a2 = await make(TITLES[1]);
      await make(TITLES[2], { priority: 'high', due_date: day(-1) });
      const a4 = await make(TITLES[3]);
      const a5 = await make(TITLES[4]);
      await status(a1, 'review');
      await status(a2, 'in-progress');
      await status(a4, 'in-progress');
      await api('POST', `/tickets/${a2.id}/blocks/${a4.id}`);
      await status(a5, 'done');
      await p.getByRole('button', { name: /ALP-5 / }).first().waitFor();
    });

    await s.step('Home: greeting, the three groups with their reasons, the legend and the scene', async () => {
      await goHome();
      await region('Waiting on you').getByText('A1 review me').waitFor();
      const waiting = await rows('Waiting on you');
      expect(waiting.length === 2, `two rows waiting, got ${waiting}`);
      expect(/ALP-3 A3 late Overdue/.test(waiting[0]), `ALP-3 first, got ${waiting[0]}`);
      expect(/ALP-1 A1 review me Waiting for review/.test(waiting[1]), `ALP-1 second, got ${waiting[1]}`);
      expect((await rows('In progress')).join() === 'ALP-2 A2 build it', 'ALP-2 in progress');
      expect((await rows('Blocked')).join() === 'ALP-4 A4 waits', 'ALP-4 blocked');
      const legend = (await home().locator('p').filter({ hasText: /^Lanterns/ }).innerText()).replace(/\s+/g, ' ');
      expect(
        legend === 'Lanterns: done today (1) · Fireflies: AI working (0) · Lit windows: in review (1)',
        `the legend, got ${legend}`,
      );
      const lake = home().getByTestId('night-lake');
      expect((await lake.getAttribute('data-lanterns')) === '1', 'one lantern');
      expect((await lake.getAttribute('data-windows')) === '1', 'one lit window');
      expect(/Good (morning|afternoon|evening)/.test(await home().innerText()), 'a greeting');
      await s.shot('home');
    });

    await s.step('a row opens its ticket although the board search matches nothing; Home again returns', async () => {
      await p.getByTestId('sidebar-home').click();
      await home().waitFor({ state: 'detached' });
      await p.getByRole('button', { name: 'List', exact: true }).click();
      await p.getByPlaceholder(/Search tickets/).fill('qwzxv');
      await p.waitForTimeout(600);
      await goHome();
      await region('Waiting on you').getByText('A3 late').click();
      const dialog = p.getByRole('dialog', { name: 'Ticket ALP-3' });
      await dialog.waitFor();
      await dialog.getByRole('button', { name: 'Close', exact: true }).click();
      await dialog.waitFor({ state: 'detached' });
      await home().waitFor();
      await p.getByTestId('sidebar-home').click();
      await home().waitFor({ state: 'detached' });
      expect((await p.getByPlaceholder(/Search tickets/).inputValue()) === 'qwzxv', 'the List view with its search');
      await p.getByPlaceholder(/Search tickets/).fill('');
      await p.getByRole('button', { name: 'Board', exact: true }).click();
    });

    await s.step('Home from Idea Space and from Settings, and back', async () => {
      await p.getByTestId('sidebar-idea-space').click();
      await goHome();
      await p.getByTestId('sidebar-idea-space').click();
      await home().waitFor({ state: 'detached' });
      await p.getByRole('button', { name: 'Settings' }).first().click();
      await goHome();
      await p.getByTestId('sidebar-home').click();
      await p.getByRole('button', { name: /ALP-1 / }).first().waitFor();
    });

    await s.step('at 375px after Docs, Home can be reached and left', async () => {
      await openDocs(s);
      await p.setViewportSize({ width: 375, height: 812 });
      // Docs hides the sidebar behind a menu button at this width
      await p.getByRole('button', { name: /Projects|menu|sidebar/i }).first().click();
      await p.getByTestId('sidebar-home').click();
      await home().waitFor();
      const overflow = await home().evaluate((el) => el.scrollWidth > el.clientWidth);
      expect(!overflow, 'no sideways scroll on Home');
      await p.mouse.click(300, 790);
      await until(async () => (await home().evaluate((el) => el.clientWidth)) >= 300, 'Home to keep its width');
      await s.shot('home-phone');
      await p.getByTestId('sidebar-home').click();
      await home().waitFor({ state: 'detached' });
      await p.setViewportSize({ width: 1440, height: 900 });
      await p.getByRole('button', { name: 'Board', exact: true }).click();
    });

    await s.step('Alt+L locks: counts, no titles; a click returns', async () => {
      await goHome();
      await p.keyboard.press('Alt+l');
      await lockScreen().waitFor();
      const text = await lockScreen().innerText();
      expect(text.includes('2 waiting on you · 1 in progress · 1 blocked · 1 done today'), `the counts, got ${text}`);
      expect(![...TITLES, 'ALP-'].some((t) => text.includes(t)), 'no title or key on the lock screen');
      await s.shot('lock');
      await lockScreen().click();
      await lockScreen().waitFor({ state: 'detached' });
      await p.getByTestId('sidebar-home').click();
    });

    await s.step('a double click unlocks without opening what was underneath', async () => {
      const card = await p.getByRole('button', { name: /ALP-1 / }).first().boundingBox();
      await p.keyboard.press('Alt+l');
      await lockScreen().waitFor();
      await p.mouse.dblclick(card.x + 20, card.y + 20);
      await lockScreen().waitFor({ state: 'detached' });
      await p.waitForTimeout(400);
      expect((await p.getByRole('dialog').count()) === 0, 'no ticket opened by the second click');
    });

    await s.step('the unlocking key reaches nothing underneath: R on a done ticket, Alt+N, Ctrl+J', async () => {
      await p.getByRole('button', { name: /ALP-5 / }).first().click();
      const dialog = p.getByRole('dialog', { name: 'Ticket ALP-5' });
      await dialog.waitFor();
      for (const keys of ['r', 'Alt+n', 'Escape']) {
        await p.keyboard.press('Alt+l');
        await lockScreen().waitFor();
        await p.keyboard.press('Control+j');
        expect(await lockScreen().isVisible(), 'still locked after Ctrl+J');
        await p.keyboard.press(keys);
        await lockScreen().waitFor({ state: 'detached' });
        await p.waitForTimeout(300);
        expect(await dialog.isVisible(), `the ticket still open after ${keys}`);
        expect((await p.getByRole('dialog').count()) === 1, `no other dialog after ${keys}`);
      }
      await dialog.getByRole('button', { name: 'Close', exact: true }).click();
      await dialog.waitFor({ state: 'detached' });
    });

    // an editor that captured the pointer (sketch, canvas) must see the release, or it goes on drawing after unlocking
    await s.step('a drag held while locking is released to whoever held it', async () => {
      await p.evaluate(() => {
        const pad = document.body.appendChild(document.createElement('div'));
        pad.id = 'drag-pad';
        pad.style.cssText = 'position:fixed;left:300px;top:300px;width:200px;height:200px;z-index:100000';
        window.dragLog = [];
        pad.addEventListener('pointerdown', (e) => pad.setPointerCapture(e.pointerId));
        for (const type of ['pointerdown', 'pointerup', 'lostpointercapture']) {
          pad.addEventListener(type, () => window.dragLog.push(type));
        }
      });
      await p.mouse.move(350, 350);
      await p.mouse.down();
      await p.keyboard.press('Alt+l');
      await lockScreen().waitFor();
      await p.mouse.up();
      await p.waitForTimeout(100);
      const log = await p.evaluate(() => window.dragLog.join());
      expect(log === 'pointerdown,pointerup,lostpointercapture', `the release at the drag's owner, got ${log}`);
      expect(await lockScreen().isVisible(), 'releasing does not unlock');
      await p.keyboard.press('a');
      await lockScreen().waitFor({ state: 'detached' });
      await p.evaluate(() => document.getElementById('drag-pad').remove());
    });

    await s.step('typed Docs text and the caret survive locking with the button; nothing is pasted or saved', async () => {
      await openDocs(s);
      await newDocPage(s, 'Lock test');
      const editor = p.locator('.ProseMirror[contenteditable="true"]').last();
      await editor.click();
      await p.keyboard.type('alpha omega');
      // let the new page finish its first save, then put the caret after "alpha" and make sure it is there
      await p.waitForTimeout(2000);
      const caret = () => p.evaluate(() => window.getSelection().anchorOffset);
      await until(async () => {
        await p.keyboard.press('Home');
        let moved = 0;
        while (moved++ < 'alpha'.length) await p.keyboard.press('ArrowRight');
        await p.waitForTimeout(300);
        return (await caret()) === 'alpha'.length;
      }, 'the caret after "alpha"');
      await p.evaluate(() => navigator.clipboard.writeText('PASTED'));
      const writes = [];
      const note = (req) => req.method() !== 'GET' && writes.push(`${req.method()} ${new URL(req.url()).pathname}`);
      p.on('request', note);
      await p.getByTestId('sidebar-lock').click();
      await lockScreen().waitFor();
      await p.keyboard.press('Control+v');
      await p.keyboard.press('x');
      await lockScreen().waitFor({ state: 'detached' });
      await p.waitForTimeout(500);
      p.off('request', note);
      expect(!writes.some((w) => /docs|pages/.test(w)), `no save while locked, got ${writes}`);
      await p.keyboard.type('Z');
      const text = await editor.innerText();
      expect(text.includes('alphaZ omega'), `the next letter at the old caret, got ${text}`);
      expect(!/PASTED|x/.test(text), `nothing typed or pasted, got ${text}`);
    });

    await s.step('idle: locks after the chosen minute, not before, and stays unlocked after', async () => {
      // the clock belongs to a browser context, so this page gets a context of its own
      const context = await s.browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US', timezoneId: 'UTC' });
      try {
        await context.addInitScript(() => localStorage.setItem('kb.lock.idleMinutes', '1'));
        const q = await context.newPage();
        await q.clock.install();
        await q.goto(base);
        await q.getByRole('button', { name: /ALP-1 / }).first().click();
        const dialog = q.getByRole('dialog', { name: 'Ticket ALP-1' });
        await dialog.waitFor();
        await dialog.getByText('A1 review me').first().click();
        await q.keyboard.press('End');
        await q.keyboard.type(' half typed');
        const lock = q.getByRole('dialog', { name: 'Lock screen' });
        await q.clock.runFor(58_000);
        expect((await lock.count()) === 0, 'not locked before the minute');
        await q.clock.runFor(3_000);
        await lock.waitFor();
        await q.keyboard.press('x');
        await lock.waitFor({ state: 'detached' });
        await q.clock.runFor(5_000);
        expect((await lock.count()) === 0, 'still unlocked after unlocking');
        await q.keyboard.type('!');
        const typed = await q.evaluate(() => document.activeElement.value ?? document.activeElement.textContent);
        expect(typed === 'A1 review me half typed!', `the title and caret kept, got ${typed}`);
      } finally {
        await context.close();
      }
    });

    await s.step('settings: start on Home and show titles survive a reload; a ticket link wins', async () => {
      await p.getByRole('button', { name: 'Settings' }).first().click();
      await p.getByRole('button', { name: 'Appearance' }).click();
      await p.getByRole('switch', { name: 'Open the app on Home' }).click();
      await p.getByRole('switch', { name: 'Show ticket titles on the lock screen' }).click();
      await p.getByRole('combobox', { name: 'Lock after idle' }).selectOption('15');
      await p.getByRole('button', { name: 'Back to board' }).click();
      await p.goto(base);
      await home().waitFor();
      await p.getByTestId('sidebar-lock').click();
      await lockScreen().waitFor();
      expect((await lockScreen().innerText()).includes('A3 late'), 'titles on the lock screen');
      await s.shot('lock-titles');
      await lockScreen().click();
      await p.goto(`${base}/?ticket=ALP-1`);
      await p.getByRole('dialog', { name: 'Ticket ALP-1' }).waitFor();
      expect((await home().count()) === 0, 'the link wins over Home');
      await p.goto(`${base}/?settings=appearance`);
      await p.getByRole('switch', { name: 'Open the app on Home' }).waitFor();
      expect((await p.getByRole('switch', { name: 'Open the app on Home' }).getAttribute('aria-checked')) === 'true', 'on');
      expect((await p.getByRole('combobox', { name: 'Lock after idle' }).inputValue()) === '15', '15 minutes kept');
    });
  },
};
