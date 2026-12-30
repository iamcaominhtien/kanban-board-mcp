import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { ensureProject, createTicket } from '../lib/ui.mjs';

// Home (gh-508, gh-509): the painting, the board and its widgets, at `?home=1`. In a browser every click opens the app in
// a new tab; the desktop app's own window is checked in desktop/e2e.
export default {
  name: 'Home: the board on the painting, what a click opens, what it remembers',
  viewport: { width: 1600, height: 1000 },
  async run(s) {
    const p = s.page;
    const api = async (method, path, data) => {
      const res = await p.request[method](`${s.server.base}${path}`, { data });
      if (!res.ok()) throw new Error(`${method} ${path}: ${res.status()}`);
      return res.json();
    };
    const home = () => p.goto(`${s.server.base}/?home=1`);
    const column = (name) => p.getByRole('region', { name, exact: true });
    const card = (scope, key) => scope.getByRole('button', { name: new RegExp(`^${key}, `) });
    const chip = (words) => p.getByRole('button', { name: new RegExp(`^${words}`) });
    // the tab a click on Home opens: the app, asked through its address
    const newTab = async (click, check) => {
      const [tab] = await Promise.all([s.context.waitForEvent('page'), click()]);
      try {
        await check(tab);
      } finally {
        await tab.close();
      }
    };

    await s.step('two projects with tickets', async () => {
      await ensureProject(s);
      await createTicket(s, { title: 'Draw the board' });
      await createTicket(s, { title: 'Write the guide' });
      await api('patch', '/tickets/ALP-1', { status: 'in-progress' });
      // a new ticket is in the backlog, which this width does not show
      await api('patch', '/tickets/ALP-2', { status: 'todo' });
      await api('post', '/projects', { name: 'Beta', prefix: 'BET', color: '#3b82f6' });
    });
    await s.step('Home draws the board of the first project over the painting', async () => {
      await home();
      await chip('Alpha last 7 days').waitFor();
      await card(column('In progress'), 'ALP-1').waitFor();
      await card(column('To do'), 'ALP-2').waitFor();
      await p.getByRole('button', { name: 'Open board' }).waitFor();
      await p.getByRole('button', { name: 'New ticket' }).waitFor();
      const painting = await p.locator('img.desk-paint').evaluate((img) => img.naturalWidth);
      if (!painting) throw new Error('the painting did not load');
      // a widget's words stand at its foot, under the drawing
      for (const name of ['Open board', 'New ticket']) {
        const widget = await p.locator(`section[aria-label="${name}"]`).boundingBox();
        const words = await p.locator(`section[aria-label="${name}"] .wg-p > :last-child`).boundingBox();
        const under = widget.y + widget.height - (words.y + words.height);
        if (under > 30) throw new Error(`the words of "${name}" end ${under} px above its foot`);
      }
      // the letters are as wide as on the design pages, which load the font without its optical sizes
      const sizing = await chip('Alpha last').evaluate((button) => getComputedStyle(button).fontOpticalSizing);
      if (sizing !== 'none') throw new Error(`optical sizing is ${sizing}`);
      await s.shot('board');
    });
    await s.step('a click on a card opens that ticket in the app', async () => {
      await newTab(
        () => card(p, 'ALP-1').click(),
        (tab) => tab.getByRole('dialog', { name: 'Ticket ALP-1' }).waitFor({ timeout: 20000 }),
      );
      await p.getByText('ALP-1 opens in the app').waitFor();
    });
    await s.step('"New ticket" opens the app with its new-ticket form', async () => {
      await newTab(
        () => p.getByRole('button', { name: 'New ticket' }).click(),
        (tab) => tab.getByPlaceholder('Ticket title…').waitFor({ timeout: 20000 }),
      );
    });
    await s.step('a long project name is cut, and the line beside it does not lie over it', async () => {
      const [alpha] = (await api('get', '/projects')).filter((x) => x.name === 'Alpha');
      await api('patch', `/projects/${alpha.id}`, { name: 'Alpha, the shop of the whole family on the old harbour street' });
      await chip('Alpha, the shop').waitFor();
      await newTab(
        () => p.getByRole('button', { name: 'Open board' }).click(),
        (tab) => tab.getByRole('heading', { name: /^Alpha, the shop/, level: 1 }).waitFor({ timeout: 20000 }),
      );
      const name = await chip('Alpha, the shop').boundingBox();
      const line = await p.getByText('The board opens in the app').boundingBox();
      if (line.x < name.x + name.width) throw new Error(`the line starts at ${line.x}, the chip ends at ${name.x + name.width}`);
      if (name.width > 560) throw new Error(`the chip is ${name.width} wide`);
      await s.shot('long');
      await api('patch', `/projects/${alpha.id}`, { name: 'Alpha' });
      await chip('Alpha last').waitFor();
    });
    await s.step('the period and the project are remembered', async () => {
      await chip('Alpha last 7 days').click();
      await p.getByRole('menuitem', { name: 'Show changes from: 7 days' }).click();
      await p.getByRole('menuitemradio', { name: '30 days' }).click();
      await chip('Alpha last 30 days').click();
      await p.getByRole('menuitemradio', { name: 'Beta' }).click();
      await chip('Beta last 30 days').waitFor();
      await p.getByRole('heading', { name: 'No ticket yet.' }).waitFor();
      await s.shot('empty');
      await p.reload();
      await chip('Beta last 30 days').waitFor();
      await chip('Beta last 30 days').click();
      await p.getByRole('menuitemradio', { name: 'Alpha' }).click();
      await chip('Alpha last 30 days').waitFor();
    });
    await s.step('a ticket finished elsewhere moves to Done within two seconds', async () => {
      await card(column('In progress'), 'ALP-1').waitFor();
      await api('patch', '/tickets/ALP-1', { status: 'done' });
      await card(column('Done'), 'ALP-1').waitFor({ timeout: 2000 });
      // the card has travelled: it ends under the head of Done
      await p.waitForFunction(() => document.getAnimations().every((a) => 'animationName' in a || a.playState !== 'running'));
      const head = await p.getByRole('button', { name: 'Done, 1' }).boundingBox();
      const done = await card(column('Done'), 'ALP-1').boundingBox();
      if (Math.round(head.x) !== Math.round(done.x)) throw new Error(`the card is at ${done.x}, the column at ${head.x}`);
      await s.shot('moved');
    });
    await s.step('an address for something that is not there says so and opens nothing in its place', async () => {
      const [alpha] = (await api('get', '/projects')).filter((x) => x.name === 'Alpha');
      const tab = await s.context.newPage();
      try {
        await tab.goto(`${s.server.base}/?proj=${alpha.id}&ticket=ALP-999&from=home`);
        await tab.getByText('ALP-999 could not be opened').waitFor({ timeout: 20000 });
        await tab.goto(`${s.server.base}/?proj=nope&new=ticket`);
        await tab.getByText('That project is not there any more').waitFor({ timeout: 20000 });
        if (await tab.getByPlaceholder('Ticket title…').count()) throw new Error('a new ticket form opened in another project');
        // an id the address made up is not the one the app keeps
        const kept = await tab.evaluate(() => localStorage.getItem('activeProjectId'));
        if (!(await api('get', '/projects')).some((x) => x.id === kept)) throw new Error(`the app keeps the project ${kept}`);
        // the column asked for stays in sight in a narrow window, also while the board fills
        await tab.setViewportSize({ width: 1280, height: 800 });
        await tab.goto(`${s.server.base}/?proj=${alpha.id}&column=done`);
        await tab.locator('[data-column-id="done"]').getByText('Draw the board').waitFor({ timeout: 20000 });
        await tab.waitForFunction(() => document.querySelector('[data-column-id="done"]').getBoundingClientRect().right <= window.innerWidth + 1);
      } finally {
        await tab.close();
      }
    });
    await s.step('a click beside the menu closes it and leaves the focus on its button; a page instead of the data keeps the board', async () => {
      await chip('Alpha last 30 days').click();
      await p.getByRole('menu').waitFor();
      await p.mouse.click(1500, 500);
      await p.getByRole('menu').waitFor({ state: 'detached' });
      const focused = await p.evaluate(() => document.activeElement?.className);
      if (!focused?.includes('dchip-proj')) throw new Error(`the focus is on ${focused}`);
      // what a sign-in page of a network would answer
      await p.route('**/api/home*', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html>' }));
      await p.getByText('Not connected since').waitFor({ timeout: 15000 });
      await card(column('Done'), 'ALP-1').waitFor();
      await p.unroute('**/api/home*');
      await p.getByText('Not connected since').waitFor({ state: 'detached', timeout: 15000 });
    });
    await s.step('a project whose only ticket is in Backlog is not called empty, and the menu leads to it', async () => {
      const gamma = await api('post', '/projects', { name: 'Gamma', prefix: 'GAM', color: '#22c55e' });
      await api('post', `/projects/${gamma.id}/tickets`, { title: 'Someday' });
      await chip('Alpha last 30 days').click();
      await p.getByRole('menuitemradio', { name: 'Gamma' }).click();
      await chip('Gamma last 30 days').waitFor();
      await p.getByRole('button', { name: 'To do, 0' }).waitFor();
      if (await p.getByRole('heading', { name: /Nothing changed|No ticket/ }).count()) throw new Error('called empty');
      await chip('Gamma last 30 days').click();
      await newTab(
        () => p.getByRole('menuitem', { name: 'Backlog, 1 ticket' }).click(),
        (tab) => tab.getByText('Someday').first().waitFor({ timeout: 20000 }),
      );
    });
    const widget = (name) => p.locator(`section[aria-label="${name}"]`);
    await s.step('a question is answered on Home, taken back with Undo, and answered again', async () => {
      const res = await p.request.post(`${s.server.base}/mcp/`, {
        headers: {
          accept: 'application/json, text/event-stream',
          'x-kanban-client': 'home',
          'x-kanban-client-name': 'claude-code',
        },
        data: {
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: {
            name: 'ask_person',
            arguments: {
              question: 'Take the picture from staging?',
              ticket_id: 'ALP-2',
              // one that can wait: Home does not call for it, so it is answered in "Your turn" (58 covers the call)
              level: 'can_wait',
              options: [
                { key: 'yes', label: 'Yes, staging', suggested: true },
                { key: 'no', label: 'No, wait' },
              ],
            },
          },
        },
      });
      if (!res.ok() || (await res.text()).includes('"isError":true')) throw new Error('the question was not asked');
      await home();
      const turn = widget('Your turn');
      await turn.getByText('Take the picture from staging?').waitFor({ timeout: 15000 });
      // held at its first frame: a button of a content that is still fading in takes the click itself
      await turn.getByRole('button', { name: 'Yes, staging' }).waitFor();
      const under = await turn.evaluate((section) => {
        const button = [...section.querySelectorAll('button')].find((b) => b.textContent === 'Yes, staging');
        const content = section.querySelector('.wg-p');
        content.classList.add('wg-new');
        for (const animation of content.getAnimations()) {
          animation.pause();
          animation.currentTime = 0;
        }
        const box = button.getBoundingClientRect();
        const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
        const moving = content.getAnimations().length;
        for (const animation of content.getAnimations()) animation.finish();
        return { moving, onButton: button.contains(hit) };
      });
      if (!under.moving || !under.onButton) throw new Error(JSON.stringify(under));
      await turn.getByRole('button', { name: 'Yes, staging' }).click();
      await turn.getByText('Yes, staging: sent in 10 s').waitFor();
      await turn.getByRole('button', { name: 'Undo' }).click();
      await turn.getByRole('button', { name: 'No, wait' }).click();
      await turn.getByText('Answered.', { exact: false }).waitFor({ timeout: 30000 });
      const projects = await api('get', '/projects');
      const [alpha] = projects.filter((x) => x.name === 'Alpha');
      const [asked] = await api('get', `/projects/${alpha.id}/questions?ticket=ALP-2`);
      if (asked.state !== 'answered' || asked.answer.key !== 'no') throw new Error(JSON.stringify(asked));
      await turn.getByRole('button', { name: 'Show the next question' }).click();
      await turn.getByText('to answer').waitFor();
      await s.shot('answered');
    });
    await s.step('Home shows what the last AI run said about the limits', async () => {
      await widget('Claude usage').getByText('No reading yet. It comes with the next AI run.').waitFor();
      // what a run would have stored: no real AI is started
      const sql = `
now = datetime.datetime.now(datetime.timezone.utc)
at = lambda **d: (now + datetime.timedelta(**d)).isoformat()
c = sqlite3.connect(sys.argv[1])
c.execute("insert into ai_account (id, name, cli, folder, status, created_at, updated_at) values ('acct_home', 'main', 'claude', '/nowhere', 'signed_in', ?, ?)", (at(), at()))
c.execute("insert into ai_account_state (key, max_parallel, move_urgent, keep_five_hour, keep_week, five_hour_used, five_hour_resets_at, seven_day_used, seven_day_resets_at, updated_at) values ('acct_home', 1, 0, 25, 10, 0.62, ?, 0.41, ?, ?)", (at(hours=2), at(days=3), at()))
c.commit()`;
      const db = path.join(s.server.dirs.root, 'data/kanban.db');
      execFileSync('python3', ['-I', '-c', `import datetime,sqlite3,sys${sql}`, db]);
      await home();
      await widget('Claude usage').getByText('62%').waitFor({ timeout: 15000 });
      await widget('Claude usage').getByText('week 41%', { exact: false }).waitFor();
    });
    await s.step('a finished ticket is closed from Home after a question', async () => {
      const [alpha] = (await api('get', '/projects')).filter((x) => x.name === 'Alpha');
      const made = await api('post', `/projects/${alpha.id}/tickets`, { title: 'Ready for Done' });
      await api('post', `/tickets/${made.id}/acceptance-criteria`, { text: 'It works' });
      const [criterion] = (await api('get', `/tickets/${made.id}`)).acceptance_criteria;
      await api('patch', `/tickets/${made.id}/acceptance-criteria/${criterion.id}/toggle`);
      await home();
      const close = widget('Ready to close');
      await close.getByText('Ready for Done').waitFor({ timeout: 15000 });
      await close.getByRole('button', { name: 'Close the ticket' }).click();
      await close.getByRole('button', { name: 'Keep' }).click();
      await close.getByRole('button', { name: 'Close the ticket' }).click();
      await close.getByRole('button', { name: 'Close', exact: true }).click();
      await close.getByText(`${made.id} is closed.`).waitFor();
      const status = (await api('get', `/tickets/${made.id}`)).status;
      if (status !== 'done') throw new Error(`the ticket is ${status}`);
      await s.shot('closed');
    });
    await s.step('the next ticket is started from Home, only after "Start"', async () => {
      s.server.signIn();
      s.server.fake({ FAKE_CLAUDE_MODE: 'v2' });
      const [alpha] = (await api('get', '/projects')).filter((x) => x.name === 'Alpha');
      await api('post', `/projects/${alpha.id}/ai/teams`, {
        name: 'Frontend team',
        working_dir: s.server.dirs.repo,
      });
      // ALP-2 has a session from outside on it, so it is nobody's to start: a fresh one is next
      const free = await api('post', `/projects/${alpha.id}/tickets`, { title: 'Ship the page', priority: 'high' });
      await api('patch', `/tickets/${free.id}`, { status: 'todo' });
      await p.setViewportSize({ width: 1920, height: 1080 });
      await home();
      const next = widget('Next up');
      await next.getByText('Ship the page').waitFor({ timeout: 15000 });
      // what makes it next stands at the foot of the widget, not under the title
      const foot = await next.boundingBox();
      const meta = await next.locator('.wg-s.low').boundingBox();
      const gap = foot.y + foot.height - (meta.y + meta.height);
      if (gap > 24) throw new Error(`the line of Next up stands ${Math.round(gap)}px above the foot`);
      const runs = async () => {
        const list = await api('get', `/tickets/${free.id}/ai/runs`);
        return (Array.isArray(list) ? list : list.runs).length;
      };
      await next.getByRole('button', { name: 'Start the next ticket' }).click();
      await next.getByText('Start with Frontend team?').waitFor();
      await next.getByRole('button', { name: 'Not now' }).click();
      if (await runs()) throw new Error('a run was started without "Start"');
      await next.getByRole('button', { name: 'Start the next ticket' }).click();
      await s.shot('confirm');
      await next.getByRole('button', { name: 'Start', exact: true }).click();
      await next.getByText('Frontend team started.').waitFor();
      if ((await runs()) !== 1) throw new Error(`${await runs()} runs`);
      await s.shot('started');
    });
    await s.step('every widget keeps its words inside its box, with sample, long and empty data', async () => {
      const read = (name) => JSON.parse(readFileSync(new URL(`../../../design/home/${name}`, import.meta.url)));
      const sample = read('home-snapshot.json');
      const long = 'Giữ trạng thái bộ lọc khi người dùng tải lại trang hoặc đổi dự án và cả khi mất mạng giữa chừng';
      // every string a person wrote gets long; keys, states and times stay what the widgets read
      const written = new Set(['title', 'name', 'text', 'note', 'by', 'person', 'account']);
      const stretch = (value, key) => {
        // the columns' names are the board's own, not the person's
        if (key === 'columns') return value.map((c) => ({ ...stretch(c, ''), name: c.name }));
        if (Array.isArray(value)) return value.map((v) => stretch(v, key));
        if (value && typeof value === 'object')
          return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, stretch(v, k)]));
        if (typeof value === 'string' && written.has(key)) return long;
        return value;
      };
      const empty = {
        ...sample,
        columns: sample.columns.map((c) => ({ ...c, total: 0, tickets: [] })),
        reviews: [],
        questions: [],
        overdue: [],
        ready_to_close: [],
        waiting_on: [],
        pulls: [],
        usage: [],
        tokens_by_day: [],
        next_up: null,
        away: null,
        release: null,
        queue: [],
        recent: [],
        people: [],
        context: [],
        done_today: 0,
        day: { ...sample.day, rows: [] },
        board_ai: { ready: false, account: null },
      };
      const batches = [
        ['your_turn:3x1', 'next_up:2x1', 'away:2x1', 'ticket:2x1', 'at_work:2x2', 'board:6x2', 'release:6x1'],
        [
          'waiting_to_start:2x1',
          'just_now:2x1',
          'day_so_far:4x1',
          'context:2x1',
          'one_column:2x2',
          'people:2x1',
          'board_ai:2x1',
          'done_today:1x1',
        ],
        ['your_turn:1x1', 'review:2x1', 'claude_usage:1x1', 'at_work:2x1', 'apps:2x1', 'open_board:1x1'],
      ];
      await p.setViewportSize({ width: 2560, height: 1080 });
      let body = sample;
      await p.route('**/api/home*', (route) => route.fulfill({ json: body }));
      // Board AI with a day of the board and something that needs a yes: the fullest it gets
      const day = { day: { text: long }, needs_yes: { total: 2 } };
      await p.route('**/api/projects/*/board-ai', (route) => route.fulfill({ json: day }));
      try {
        for (const [name, data] of [
          ['sample', sample],
          ['long', stretch(sample, '')],
          ['empty', empty],
        ]) {
          body = data;
          for (const [i, batch] of batches.entries()) {
            await p.goto(`${s.server.base}/?home=1&widgets=${batch.join(',')}`);
            await p.locator('section.wg .wg-p > *').first().waitFor();
            await p.waitForFunction(() => !document.querySelector('.wg-skel'));
            const drawn = await p.locator('section.wg').count();
            if (drawn !== batch.length) throw new Error(`${name} ${i}: ${drawn} of ${batch.length} widgets are drawn`);
            const out = await p.evaluate(() => {
              const found = [];
              for (const section of document.querySelectorAll('section.wg')) {
                const box = section.getBoundingClientRect();
                for (const el of section.querySelectorAll('.wg-p *:not(svg, svg *, .sr)')) {
                  if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
                  if (el.closest('.sr')) continue;
                  const r = el.getBoundingClientRect();
                  if (
                    r.right > box.right + 1 ||
                    r.bottom > box.bottom + 1 ||
                    r.left < box.left - 1 ||
                    r.top < box.top - 1
                  ) {
                    found.push(`${section.getAttribute('aria-label')}: "${el.textContent.slice(0, 40)}"`);
                  }
                }
              }
              // a time of a 12-hour clock ("4:40 PM") stays on one line
              for (const at of document.querySelectorAll('.wg-queue em')) {
                if (
                  at.getClientRects().length &&
                  at.getBoundingClientRect().height > 1.6 * parseFloat(getComputedStyle(at).fontSize)
                ) {
                  found.push(`Waiting to start: "${at.textContent}" wraps`);
                }
              }
              return found;
            });
            // the picture is taken once the widgets have faded in
            await p.waitForFunction(() =>
              document
                .getAnimations()
                .every((a) => a.playState !== 'running' || a.effect.getTiming().iterations === Infinity),
            );
            await s.shot(`${name}-${i}`);
            if (out.length) throw new Error(`${name}: words outside the box: ${out.join('; ')}`);
          }
        }
      } finally {
        await p.unroute('**/api/home*');
        await p.unroute('**/api/projects/*/board-ai');
        await p.setViewportSize({ width: 1600, height: 1000 });
      }
    });

    await s.step('each painting of "Background" is loaded when chosen, and kept', async () => {
      await home();
      const desk = p.locator('main.desk');
      const still = p.locator('img.desk-paint');
      let before = 'The Starry Night';
      for (const [name, id, file] of [
        ['Impression, Sunrise', 'sunrise', 'sunrise'],
        ['Water Lilies', 'lilies', 'water-lilies'],
        ['The Magpie', 'magpie', 'magpie'],
        ['Sunflowers', 'flowers', 'sunflowers'],
        ['Snowy city', 'city', 'snowy-city'],
        ['Woman in the Garden', 'garden', 'garden'],
      ]) {
        await p.getByRole('button', { name: 'Settings, Home and lock screen' }).click();
        await p.getByRole('button', { name: `Background: ${before}` }).click();
        await p.getByRole('option', { name }).click();
        await p.getByRole('button', { name: 'Done', exact: true }).click();
        await p.waitForFunction(
          ([want, part]) => {
            const img = document.querySelector('img.desk-paint');
            return (
              document.querySelector('main.desk').dataset.painting === want &&
              img.src.includes(part) &&
              img.complete &&
              img.naturalWidth > 0
            );
          },
          [id, file],
          { timeout: 5000 },
        );
        await s.shot(`painting-${id}`);
        before = name;
      }
      await home();
      await desk.waitFor();
      if ((await desk.getAttribute('data-painting')) !== 'garden') throw new Error('the painting was not kept');
      if (!(await still.getAttribute('src')).includes('garden')) throw new Error('the still is not the kept one');
    });
  },
};
