import { ensureProject, createTicket } from '../lib/ui.mjs';

// The characters on Home (gh-513): who moves, the three "Movement" choices, battery, and a resting team on the shelf.
// Twenty runs at once come from the page of states (`?cast=1&state=…`), which is Home itself on sample readings, so that
// no AI run is started.
export default {
  name: 'Home: the characters on the cards, six that move, and Movement',
  viewport: { width: 1600, height: 1000 },
  async run(s) {
    const p = s.page;
    const api = async (method, path, data) => {
      const res = await p.request[method](`${s.server.base}${path}`, { data });
      if (!res.ok()) throw new Error(`${method} ${path}: ${res.status()}`);
      return res.json();
    };
    const state = (id) => p.goto(`${s.server.base}/?home=1&cast=1&state=${id}`);
    const movement = async (value) => {
      await p.goto(`${s.server.base}/?home=1&cast=1`);
      await p.evaluate(
        (v) => localStorage.setItem('kb.home.v1', JSON.stringify({ version: 1, project: null, days: 7, movement: v })),
        value,
      );
    };
    // the characters whose own picture or body an animation moves now
    const moving = () =>
      p.evaluate(() => {
        const moved = document
          .getAnimations()
          .filter((a) => a.playState === 'running')
          .map((a) => a.effect.target.closest('.cast, .face'))
          .filter(Boolean);
        return new Set(moved).size;
      });
    // watches for `ms`: the most that moved at once, and for how long anything did
    const watch = async (ms) => {
      let most = 0;
      let first = null;
      let last = null;
      const from = Date.now();
      while (Date.now() - from < ms) {
        const n = await moving();
        most = Math.max(most, n);
        if (n) {
          first ??= Date.now();
          last = Date.now();
        }
        await p.waitForTimeout(100);
      }
      return { most, lasted: first === null ? 0 : last - first };
    };
    const expect = (ok, words) => {
      if (!ok) throw new Error(words);
    };
    const pictures = (n) =>
      p.waitForFunction((want) => [...document.querySelectorAll('img.cast-strip')].filter((i) => i.complete).length >= want, n);

    await s.step('twenty tickets at work: six characters move, the rest hold', async () => {
      await movement('full');
      await state('cast.card.too_many');
      await pictures(6);
      await p.waitForTimeout(1500);
      expect((await moving()) === 6, `${await moving()} characters move`);
      await s.shot('twenty');
    });
    await s.step('the step line stands at the foot of a whole card', async () => {
      const under = await p.locator('.tk-whole.tk-cast').first().evaluate((card) => {
        const line = card.querySelector('.tl').getBoundingClientRect();
        return card.getBoundingClientRect().bottom - line.bottom;
      });
      expect(under < 24, `the line ends ${under} px above the foot`);
    });
    await s.step('the page of every character shows, without the splash of the app', async () => {
      await p.goto(`${s.server.base}/?home=1&cast=1`);
      await pictures(75);
      expect((await p.locator('#kb-splash').count()) === 0, 'the splash covers the page');
    });
    await s.step('a click on a character of a widget is a click on the widget', async () => {
      await state('cast.road.walking');
      await pictures(1);
      const hit = await p.locator('.cast-lead').evaluate((lead) => {
        const box = lead.getBoundingClientRect();
        const at = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
        return Boolean(at.closest('button.cast-hit'));
      });
      expect(hit, 'nothing takes the click');
      const [tab] = await Promise.all([s.context.waitForEvent('page'), p.locator('.cast-lead').click()]);
      await tab.close();
    });
    await s.step('"Calm" with nothing happening moves nothing for 10 s', async () => {
      await movement('calm');
      await state('cast.card.work');
      await pictures(1);
      const seen = await watch(10_000);
      expect(seen.most === 0, `${seen.most} moved`);
    });
    await s.step('"Calm": a run that ends moves its character for 3.5 to 5 s, back to the first picture', async () => {
      await state('cast.card.done');
      await pictures(1);
      const seen = await watch(14_000);
      expect(seen.most === 1, `${seen.most} moved`);
      expect(seen.lasted >= 3300 && seen.lasted <= 5200, `it moved for ${seen.lasted} ms`);
      const at = await p.locator('.tk[data-key="KAN-145"] img.cast-strip').evaluate((img) => new DOMMatrix(getComputedStyle(img).transform).m41);
      expect(at === 0, `the strip ends at ${at}`);
    });
    await s.step('"Still" moves nothing, also when a run ends', async () => {
      await movement('still');
      await state('cast.card.done');
      await pictures(1);
      const seen = await watch(9000);
      expect(seen.most === 0, `${seen.most} moved`);
    });
    await s.step('on battery "Full" moves nothing', async () => {
      await movement('full');
      await p.addInitScript(() => {
        const battery = Object.assign(new EventTarget(), { charging: false });
        navigator.getBattery = () => Promise.resolve(battery);
      });
      await state('cast.card.too_many');
      await pictures(6);
      const seen = await watch(2000);
      expect((await moving()) === 0, `${seen.most} moved`);
    });
    await s.step('a team with no run rests on the widgets, and its lead opens the project', async () => {
      await ensureProject(s);
      await createTicket(s, { title: 'Draw the board' });
      const [alpha] = (await api('get', '/projects')).filter((x) => x.name === 'Alpha');
      await api('patch', '/tickets/ALP-1', { status: 'todo' });
      await api('post', `/projects/${alpha.id}/ai/teams`, { name: 'Docs team', color: '#B8327A' });
      // the page of states keeps no project of its samples
      expect((await p.evaluate(() => JSON.parse(localStorage.getItem('kb.home.v1')))).project === null, 'a sample project is kept');
      await p.goto(`${s.server.base}/?home=1`);
      const lead = p.getByRole('button', { name: 'Docs team: open its project' });
      await lead.waitFor();
      await pictures(1);
      await s.shot('resting');
      const [tab] = await Promise.all([s.context.waitForEvent('page'), lead.click()]);
      await tab.getByRole('heading', { name: 'Alpha', level: 1 }).waitFor({ timeout: 20000 });
      await tab.close();
    });
  },
};
