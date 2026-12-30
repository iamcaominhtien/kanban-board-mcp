import { createTicket, ensureProject } from '../lib/ui.mjs';

// Home (gh-512): the ready layouts, a wish to AI and the settings, as three journeys: change to Side, change something
// and come back; ask with a wish, look, and put it back; change the period in Settings and see Home follow.

export default {
  name: 'Home: ready layouts, a wish to AI, and settings',
  viewport: { width: 1600, height: 1000 },
  async run(s) {
    const p = s.page;
    const home = async () => {
      await p.goto(`${s.server.base}/?home=1`);
      await button('Layouts').waitFor();
      await p.locator('.place > .wg').first().waitFor();
    };
    const button = (name) => p.getByRole('button', { name, exact: true });
    const menu = p.getByRole('dialog', { name: 'Layouts' });
    const tile = (name) => menu.getByRole('button', { name: new RegExp(`^${name}\\.`) });
    const choose = async (name) => {
      await button('Layouts').click();
      await tile(name).click();
      await menu.waitFor({ state: 'hidden' });
    };
    const line = (words) => p.getByText(words, { exact: true }).waitFor();
    /** Every widget with where it stands, once nothing moves. */
    const places = async () => {
      await p.waitForFunction(() => document.getAnimations().every((a) => 'animationName' in a || a.playState !== 'running'));
      return p
        .locator('.place[data-key]')
        .evaluateAll((all) => all.map((w) => `${w.dataset.key} ${w.dataset.size} ${w.dataset.x},${w.dataset.y}`).sort().join('; '));
    };
    const same = (got, expected, what) => {
      if (got !== expected) throw new Error(`${what}: ${got}, expected ${expected}`);
    };
    const columns = () => p.locator('[aria-label^="To do, "]').first();
    const stored = () => p.evaluate(() => JSON.parse(localStorage.getItem('kb.home.v1') ?? 'null'));
    const ask = async (words) => {
      await button('Layouts').click();
      await menu.getByLabel('Or say what you want to see').fill(words);
      await button('Ask AI').click();
    };

    await s.step('a project with a ticket', async () => {
      await ensureProject(s);
      await createTicket(s, { title: 'Draw the layouts' });
      s.server.signIn();
    });

    let before;
    await s.step('journey: Side, one widget taken off, and back to "Board and shelf" as it was', async () => {
      await home();
      await columns().waitFor();
      before = await places();
      await choose('Side');
      await columns().waitFor({ state: 'hidden' });
      await s.shot('side');
      await button('Layouts').click();
      await button('Arrange widgets').click();
      await button('Take off Review').click();
      await button('Done').click();
      await choose('Board and shelf');
      await columns().waitFor();
      same(await places(), before, 'Board and shelf after Side');
      await choose('Side');
      if ((await places()).includes('review ')) throw new Error('Side forgot that Review was taken off');
    });
    await s.step('"Reset" asks first, and gives Side its first places again', async () => {
      await button('Layouts').click();
      await menu.getByRole('button', { name: 'Reset', exact: true }).click();
      await p.getByRole('dialog', { name: 'Reset Side?' }).getByRole('button', { name: 'Reset', exact: true }).click();
      await line('Side is as it was at first.');
      await p.keyboard.press('Escape');
      if (!(await places()).includes('review ')) throw new Error('Review did not come back');
      await choose('Board and shelf');
    });
    await s.step('the other layouts open from the menu', async () => {
      for (const name of ['Board', 'Shelf', 'Your turn', 'Picture']) {
        await choose(name);
        await s.shot(name.toLowerCase().replace(' ', '-'));
      }
      await choose('Board and shelf');
      same(await places(), before, 'Board and shelf after the other layouts');
    });

    const answer = { widgets: [{ id: 'tokens', size: '2x1', col: 0, row: 0 }], note: 'Tokens are on top.' };
    await s.step('journey: a wish, a look at what Claude proposes, and "Put back"', async () => {
      s.server.fake({ FAKE_CLAUDE_MODE: 'assistant', FAKE_CLAUDE_ASSISTANT_BY_SKILL: JSON.stringify({ 'home-layout': answer }) });
      await ask('I want to see my tokens');
      await p.getByRole('status').getByText('Tokens are on top.').waitFor();
      await s.shot('preview');
      same(await places(), 'tokens 2x1 37,774', 'the preview, at the left of the lowest row');
      if ((await stored())?.own?.['board-shelf']) throw new Error('a preview was stored');
      await button('Put back').click();
      same(await places(), before, 'after Put back');
      await p.locator('[data-focus="layouts"]:focus').waitFor();
    });
    await s.step('"Keep" stores it, and "Put back" after it gives the old layout again', async () => {
      await ask('I want to see my tokens');
      await button('Keep').click();
      await p.getByText('Kept as your own layout').waitFor();
      same((await stored()).own['board-shelf']['16:10'].map((w) => w.id).join(), 'tokens', 'what was stored');
      await button('Put back').click();
      same(await places(), before, 'after Put back');
    });
    await s.step('a wish for what Home does not have changes nothing and says why', async () => {
      const calendar = { widgets: [{ id: 'calendar', size: '2x1', col: 0, row: 0 }], note: '' };
      s.server.fake({ FAKE_CLAUDE_MODE: 'assistant', FAKE_CLAUDE_ASSISTANT_BY_SKILL: JSON.stringify({ 'home-layout': calendar }) });
      await ask('Show my calendar');
      await line('Home has no calendar widget. Nothing changed.');
      await p.keyboard.press('Escape');
      same(await places(), before, 'after a refused wish');
    });

    await s.step('journey: another period in Settings, and Home follows', async () => {
      await button('Settings, Home and lock screen').click();
      const settings = p.getByRole('dialog', { name: 'Settings, Home & lock screen' });
      await settings.getByRole('button', { name: 'Show changes from: 7 days' }).click();
      await p.getByRole('option', { name: '30 days' }).click();
      await s.shot('settings');
      await settings.getByRole('button', { name: 'Done' }).click();
      await p.getByText('last 30 days').waitFor();
      await home();
      await p.getByText('last 30 days').waitFor();
    });
    await s.step('"Start with" opens Home in that layout after a reload', async () => {
      await button('Settings, Home and lock screen').click();
      const settings = p.getByRole('dialog', { name: 'Settings, Home & lock screen' });
      const start = settings.getByRole('button', { name: 'Start with: Board and shelf' });
      await start.click();
      const [row, list] = [await start.boundingBox(), await p.getByRole('listbox').boundingBox()];
      if (list.y > row.y + row.height || list.y + list.height < row.y) throw new Error('the list is not beside its row');
      await p.getByRole('option', { name: 'Shelf', exact: true }).click();
      await settings.getByRole('button', { name: 'Done' }).click();
      await home();
      await columns().waitFor({ state: 'hidden' });
    });
    await s.step('a website on another computer cannot ask a wish', async () => {
      const wish = { wish: 'tokens', grid: { cols: 6, rows: 2 }, widgets: [] };
      const refused = await p.request.post(`${s.server.base}/api/home/wish`, {
        headers: { origin: 'http://evil.example' },
        data: wish,
      });
      same(String(refused.status()), '403', 'a foreign origin');
      const framed = await p.request.post(`${s.server.base}/api/home/wish`, { headers: { origin: 'null' }, data: wish });
      same(String(framed.status()), '403', 'a sandboxed frame, with no secret to tell it from the app');
    });
    await s.step('without a Claude account the field is off and says why', async () => {
      s.server.fake({ FAKE_CLAUDE_MODE: 'logged_out', FAKE_CLAUDE_ACCOUNTS: '0' });
      await button('Layouts').click();
      await line('No Claude account on this computer. Sign in with claude to ask.');
      if (!(await menu.getByLabel('Or say what you want to see').isDisabled())) throw new Error('the field is not off');
      await s.shot('no-account');
    });
  },
};
