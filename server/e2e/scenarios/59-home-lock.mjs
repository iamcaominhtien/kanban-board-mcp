import { createTicket, ensureProject } from '../lib/ui.mjs';

// Home (gh-515): the lock screen, as two journeys: see the board on the locked page; hide the titles and check that
// neither the page nor the saved picture has them.

const TITLE = 'Secret plan for the lock screen';
const QUESTION = `Ship "${TITLE}" today?`;

export default {
  name: 'Home: the lock screen page and its settings',
  viewport: { width: 1600, height: 1000 },
  async run(s) {
    const p = s.page;
    const button = (name) => p.getByRole('button', { name, exact: true });
    const dialog = p.getByRole('dialog', { name: 'Lock screen', exact: true });
    const settings = async () => {
      await p.goto(`${s.server.base}/?home=1`);
      // the question calls on Home and covers the settings button, so it is put off first
      const later = button('Later, remind me in 10 min');
      await later.or(p.getByText('1 waits for later', { exact: true })).waitFor({ timeout: 20000 });
      if (await later.isVisible()) {
        // for a moment after it comes, the card takes no click
        await p.locator('section.call-ask:not([aria-busy])').waitFor();
        await later.click();
      }
      await later.waitFor({ state: 'hidden' });
      await button('Settings, Home and lock screen').click();
      await p
        .getByRole('dialog', { name: 'Settings, Home & lock screen' })
        .getByRole('button', { name: /^Lock screen: / })
        .click();
      await dialog.waitFor();
    };
    const lock = async () => {
      await p.goto(`${s.server.base}/?lock=1`);
      await p.locator('.lock-board .tk').first().waitFor();
    };
    const source = () => p.evaluate(() => document.documentElement.outerHTML);
    /** The picture of the lock screen, with its real size, and whether the page had the title while it was drawn. */
    const picture = () =>
      p.evaluate(async (title) => {
        let held = false;
        const seen = new MutationObserver(() => {
          held ||= document.documentElement.outerHTML.includes(title);
        });
        seen.observe(document.documentElement, {
          childList: true,
          subtree: true,
          characterData: true,
          attributes: true,
        });
        const file = await window.renderLockImage(2560, 1080);
        seen.disconnect();
        const image = await createImageBitmap(file);
        const bytes = new TextDecoder('latin1').decode(await file.arrayBuffer());
        return {
          name: file.name,
          type: file.type,
          width: image.width,
          height: image.height,
          held,
          named: bytes.includes(title),
        };
      }, TITLE);
    const must = (ok, what) => {
      if (!ok) throw new Error(what);
    };

    await s.step('a project with a ticket that a question waits on', async () => {
      await ensureProject(s);
      await createTicket(s, { title: TITLE });
      s.server.signIn();
      // a new ticket is in the backlog, which this width does not show
      const moved = await p.request.patch(`${s.server.base}/tickets/ALP-1`, { data: { status: 'in-progress' } });
      const asked = await p.request.post(`${s.server.base}/mcp/`, {
        headers: {
          accept: 'application/json, text/event-stream',
          'x-kanban-client': 'home',
          'x-kanban-client-name': 'claude-code',
        },
        data: {
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: { name: 'ask_person', arguments: { question: QUESTION, ticket_id: 'ALP-1' } },
        },
      });
      must(moved.ok() && asked.ok() && !(await asked.text()).includes('"isError":true'), 'the board was not set up');
    });
    await s.step('journey: the locked page shows the clock and the board, and takes no input', async () => {
      await lock();
      await p.locator('.tk', { hasText: TITLE }).waitFor();
      await p.getByText(QUESTION, { exact: true }).waitFor();
      await p.getByText('Unlock to answer. Home opens on it.').waitFor();
      await p.getByText('Password, drawn by the system').waitFor();
      const focusable = await p.locator('a[href], button, input, select, textarea, [tabindex]').count();
      must(focusable === 0, `${focusable} elements can take focus`);
      await s.shot('lock-board');
    });
    await s.step('the picture has the size asked for, and the title while titles are shown', async () => {
      const made = await picture();
      must(made.name === 'lock-2560x1080.png' && made.type === 'image/png', `the file is ${made.name}, ${made.type}`);
      must(made.width === 2560 && made.height === 1080, `the picture is ${made.width} by ${made.height}`);
      must(made.held, 'the picture was drawn without the title');
    });
    await s.step('journey: titles hidden in the settings are in neither the page nor the picture', async () => {
      await settings();
      await s.shot('lock-settings');
      await dialog.getByRole('radio', { name: 'Hidden' }).click();
      await dialog.getByRole('button', { name: 'Done', exact: true }).click();
      await dialog.waitFor({ state: 'hidden' });
      await lock();
      must(!(await source()).includes(TITLE), 'the page holds the title');
      await s.shot('lock-hidden');
      must(!(await source()).includes('Ship '), 'the page holds the question');
      const made = await picture();
      must(!made.held && !made.named, 'the picture holds the title');
    });
    await s.step('the look "Picture" shows no board', async () => {
      await settings();
      await dialog.getByRole('radio', { name: 'Picture' }).click();
      await dialog.getByRole('button', { name: 'Done', exact: true }).click();
      await p.goto(`${s.server.base}/?lock=1`);
      await p.getByText('Password, drawn by the system').waitFor();
      must((await p.locator('.tk, .lock-board').count()) === 0, 'a board is drawn');
    });
  },
};
