import fs from 'node:fs';
import path from 'node:path';
import { ensureProject, createTicket, openTicket, closeTicket, addMember, highlight, makeIdea, openIdeaAndGoBack } from '../lib/ui.mjs';

export default {
  name: 'Ticket items: criteria, sub-tasks, test cases, work log, links, activity',
  async run(s) {
    const p = s.page;
    const dlg = () => p.getByRole('dialog', { name: /^Ticket / });
    const back = async (key) => {
      await dlg().getByRole('button', { name: key, exact: true }).click();
      await dlg().getByRole('heading', { level: 2 }).waitFor();
    };

    await s.step('set up: project, member, three tickets', async () => {
      await ensureProject(s);
      await addMember(s, 'Ada Lovelace');
      await createTicket(s, { title: 'Release checklist' });
      await createTicket(s, { title: 'Blocking work' });
      await createTicket(s, { title: 'Related work' });
      await openTicket(s, 'ALP-1');
    });

    // ---- acceptance criteria
    await s.step('add three acceptance criteria', async () => {
      await dlg().getByRole('button', { name: 'Add criterion' }).click();
      for (const t of ['Notes written', 'Version tagged', 'Docs updated']) {
        await dlg().getByRole('textbox', { name: 'What must be true' }).fill(t);
        await p.keyboard.press('Enter');
        await dlg().getByText(t, { exact: true }).waitFor();
      }
      await p.keyboard.press('Escape');
    });
    await s.step('edit a criterion', async () => {
      await dlg().getByRole('button', { name: 'Edit criterion' }).nth(1).click({ force: true });
      const input = dlg().getByRole('textbox', { name: 'What must be true' });
      await input.fill('Version tagged v2');
      await input.press('Enter');
      await dlg().getByText('Version tagged v2', { exact: true }).waitFor();
      await dlg().getByText('Version tagged', { exact: true }).waitFor({ state: 'detached' });
    });
    await s.step('cancel an edit and tick a criterion', async () => {
      await dlg().getByRole('button', { name: 'Edit criterion' }).first().click({ force: true });
      await dlg().getByRole('button', { name: 'Cancel', exact: true }).click();
      await dlg().getByText('Notes written', { exact: true }).waitFor();
      await dlg().getByRole('checkbox', { name: 'Notes written' }).click();
      await dlg().getByRole('checkbox', { name: 'Notes written' }).and(p.locator('[aria-checked="true"]')).waitFor();
      await dlg().getByText('Ticked without a check').waitFor();
    });
    await s.step('delete a criterion', async () => {
      // an edit keeps the criterion in its place, so 'Docs updated' is third
      await dlg().getByRole('button', { name: 'Delete criterion' }).nth(2).click({ force: true });
      await dlg().getByText('Docs updated', { exact: true }).waitFor({ state: 'detached' });
      await dlg().getByText('Version tagged v2', { exact: true }).waitFor();
    });

    // ---- sub-tasks
    await s.step('add sub-tasks, tick one, delete one', async () => {
      await dlg().getByRole('button', { name: 'Add sub-task' }).click();
      for (const t of ['Write changelog', 'Bump version']) {
        await p.getByPlaceholder('New sub-task…').fill(t);
        await p.keyboard.press('Enter');
        await dlg().getByText(t, { exact: true }).waitFor();
      }
      await p.keyboard.press('Escape');
      await dlg().getByRole('button', { name: 'Mark complete' }).last().click();
      await dlg().getByRole('button', { name: 'Mark incomplete' }).waitFor();
      await dlg().getByRole('button', { name: 'Delete sub-task' }).first().click({ force: true });
      await dlg().getByText('Write changelog', { exact: true }).waitFor({ state: 'detached' });
      await dlg().getByText('Bump version', { exact: true }).waitFor();
    });

    // ---- test cases
    await s.step('add test cases', async () => {
      await dlg().getByRole('button', { name: 'Test Cases' }).click();
      for (const t of ['Builds on a clean machine', 'Upgrade keeps data']) {
        await dlg().getByRole('button', { name: 'Add test case' }).click();
        await p.getByPlaceholder('Test case title…').fill(t);
        await p.getByRole('button', { name: 'Add', exact: true }).click();
        await dlg().getByText(t, { exact: true }).waitFor();
      }
    });
    const ORDER = ['pending', 'running', 'pass', 'fail'];
    const tcBtn = (i) => dlg().getByRole('button', { name: /^Status: / }).nth(i);
    const tcState = async (i) => /^Status: (\w+)/.exec(await tcBtn(i).getAttribute('aria-label'))[1];
    // one click moves a test case to the next status of ORDER; wait for it to show before the next click
    const cycleTo = async (i, want) => {
      let cur = await tcState(i);
      for (let k = 0; k < ORDER.length && cur !== want; k++) {
        const next = ORDER[(ORDER.indexOf(cur) + 1) % ORDER.length];
        await tcBtn(i).click();
        await dlg().getByRole('button', { name: new RegExp(`^Status: ${next}`) }).nth(0).waitFor();
        await p.waitForFunction(([idx, n]) => [...document.querySelectorAll('[aria-label^="Status: "]')][idx]?.getAttribute('aria-label').startsWith('Status: ' + n), [i, next]);
        cur = next;
      }
    };
    await s.step('cycle a test case through every status', async () => {
      for (const want of ['running', 'pass', 'fail', 'pending']) await cycleTo(0, want);
    });
    await s.step('set a test case to pass and another to fail', async () => {
      await cycleTo(0, 'pass');
      await cycleTo(1, 'fail');
      await dlg().getByRole('button', { name: 'Status: pass. Click to cycle.' }).waitFor();
      await dlg().getByRole('button', { name: 'Status: fail. Click to cycle.' }).waitFor();
      await dlg().getByRole('button', { name: 'Pass (1)' }).waitFor();
      await dlg().getByRole('button', { name: 'Fail (1)' }).waitFor();
    });
    // KBM-43: evidence files attached through the MCP tool show in the Test Cases tab and open
    await s.step('files attached through MCP show on the test case and download', async () => {
      const dir = path.join(s.server.dirs.root, 'kbm43');
      fs.mkdirSync(dir, { recursive: true });
      const shot = path.join(dir, 'evidence-shot.png');
      const log = path.join(dir, 'run-output.log');
      fs.writeFileSync(shot, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M/wHwAEBgIApD5fRAAAAABJRU5ErkJggg==', 'base64'));
      fs.writeFileSync(log, 'cargo test: 54 passed\n');
      const base = new URL(s.server.base).origin;
      const tool = async (args) => {
        const r = await p.request.fetch(`${base}/mcp/`, {
          method: 'POST',
          headers: { accept: 'application/json, text/event-stream', 'content-type': 'application/json' },
          data: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'ticket_items', arguments: { ticket_id: 'ALP-1', item: 'test_case', item_id: 'TC-1', ...args } } },
        });
        const text = await r.text();
        if (!r.ok() || /"isError":\s*true/.test(text)) throw new Error('MCP ticket_items: ' + r.status() + ' ' + text.slice(0, 300));
      };
      await tool({ action: 'update', notes_files: [shot] });
      await tool({ action: 'record_run', role: 'tester', status: 'pass', proof: 'screen checked', files: [log] });
      // the tab refreshes on its own (live sync); open the first case's details
      await dlg().getByRole('button', { name: 'Expand details' }).first().click();
      const shotChip = dlg().getByRole('link', { name: /evidence-shot\.png/ });
      // a file recorded with a run shows under that run and in the case's notes
      const logChip = dlg().getByRole('link', { name: /run-output\.log/ }).first();
      await shotChip.waitFor();
      await logChip.waitFor();
      for (const [chip, want] of [[shotChip, shot], [logChip, log]]) {
        const href = await chip.getAttribute('href');
        const r = await p.request.fetch(new URL(href, base).toString());
        if (!r.ok() || !(await r.body()).equals(fs.readFileSync(want))) throw new Error(`${href} did not download as the file that was attached`);
      }
      await s.shot('kbm43-test-case-files');
      await dlg().getByRole('button', { name: 'Collapse details' }).first().click();
    });
    await s.step('expand a test case and delete it', async () => {
      await dlg().getByRole('button', { name: 'Expand details' }).first().click();
      await dlg().getByText('Expected result').first().waitFor();
      await dlg().getByRole('button', { name: 'Collapse details' }).first().click();
      await dlg().getByRole('button', { name: 'Delete test case' }).last().click();
      await dlg().getByText('Upgrade keeps data', { exact: true }).waitFor({ state: 'detached' });
      await dlg().getByText('Builds on a clean machine', { exact: true }).waitFor();
    });

    // ---- work log (Debug Space)
    await s.step('log work entries of several kinds', async () => {
      await dlg().getByRole('button', { name: 'Debug Space' }).click();
      const entries = [['Root cause', 'The cache key ignores the locale'], ['Fix attempt', 'Tried adding the locale to the key'], ['Blocked', 'Waiting for the staging data'], ['Resolved', 'Key fixed in the cache layer']];
      for (const [kind, note] of entries) {
        await dlg().getByRole('button', { name: 'Log entry' }).first().click();
        await p.getByRole('button', { name: kind, exact: true }).last().click();
        await p.getByLabel('Author').fill('Ada Lovelace');
        await p.getByLabel('Note').fill(note);
        await p.getByRole('button', { name: 'Log entry' }).last().click();
        await dlg().getByText(note).waitFor();
      }
    });
    await s.step('filter the work log by kind', async () => {
      await dlg().getByRole('button', { name: /^Blocked \(1\)/ }).click();
      await dlg().getByText('Waiting for the staging data').waitFor();
      await dlg().getByText('The cache key ignores the locale').waitFor({ state: 'detached' });
      await dlg().getByRole('button', { name: /^All/ }).click();
      await dlg().getByText('The cache key ignores the locale').waitFor();
    });
    await s.step('edit a work-log entry', async () => {
      const entry = dlg().getByTestId('debug-entry').filter({ hasText: 'Waiting for the staging data' }).last();
      await entry.hover();
      await entry.getByRole('button', { name: 'Edit entry' }).click({ force: true });
      await p.getByLabel('Note').fill('Waiting for the staging data (ETA Friday)');
      await p.getByRole('button', { name: 'Save changes' }).click();
      await dlg().getByText('Waiting for the staging data (ETA Friday)').waitFor();
    });
    await s.step('pin a work-log entry', async () => {
      const entry = dlg().getByTestId('debug-entry').filter({ hasText: 'Key fixed in the cache layer' }).last();
      await entry.hover();
      await entry.getByRole('button', { name: 'Pin entry' }).click({ force: true });
      await dlg().getByRole('button', { name: 'Unpin entry' }).first().waitFor({ state: 'attached' });
    });
    await s.step('delete a work-log entry', async () => {
      const entry = dlg().getByTestId('debug-entry').filter({ hasText: 'Tried adding the locale to the key' }).last();
      await entry.hover();
      await entry.getByRole('button', { name: 'Delete entry' }).click({ force: true });
      const c = p.getByRole('dialog', { name: 'Confirm delete' });
      await c.getByText('Delete this entry?').waitFor();
      await c.getByRole('button', { name: /^Delete/ }).click();
      await c.waitFor({ state: 'detached' });
      await dlg().getByText('Tried adding the locale to the key').waitFor({ state: 'detached' });
    });
    await s.step('back to the ticket', async () => { await back('ALP-1'); });

    // ---- links
    await s.step('add a Blocks link and a Blocked by link', async () => {
      await dlg().getByRole('button', { name: 'Add link' }).click();
      await dlg().locator('select[class*="typeSelect"]').selectOption({ label: 'Blocked by' });
      await p.getByPlaceholder('Search tickets to link…').fill('Blocking');
      await dlg().getByRole('button', { name: /Blocking work/ }).click();
      await dlg().getByText('Blocking work').first().waitFor();
      await dlg().getByRole('button', { name: 'Add link' }).click();
      await dlg().locator('select[class*="typeSelect"]').selectOption({ label: 'Relates to' });
      await p.getByPlaceholder('Search tickets to link…').fill('Related');
      await dlg().getByRole('button', { name: /Related work/ }).click();
      await dlg().getByText('Related work').first().waitFor();
    });
    await s.step('remove the blocked-by', async () => {
      await dlg().getByRole('button', { name: 'Remove relation' }).first().click({ force: true });
      await dlg().getByRole('button', { name: 'Remove relation' }).nth(1).waitFor({ state: 'detached' });
      await dlg().getByText('Blocking work').waitFor({ state: 'detached' });
    });
    await s.step('remove the relates-to link', async () => {
      await dlg().getByText('Related work').first().waitFor();
      await dlg().getByRole('button', { name: 'Remove relation' }).first().click({ force: true });
      await dlg().getByText('No links').waitFor();
    });

    // ---- activity
    await s.step('read the ticket activity', async () => {
      await dlg().getByRole('button', { name: /^Activity/ }).click();
      await dlg().getByRole('button', { name: /^All \(\d+\)/ }).waitFor();
      // the newest changes come first; older ones sit behind "Show N earlier changes"
      const act = (re) => dlg().locator('[class*="acMain"]').filter({ hasText: re }).first();
      await act(/Link\s*removed/).waitFor();
      await act(/Blocked by\s*removed/).waitFor();
      await act(/Debug · Developer\s*added/).waitFor();
      await act(/Test case · TC-1/).waitFor();
      await dlg().getByRole('button', { name: /^Show \d+ earlier changes/ }).click();
      await act(/Ticket created/).waitFor();
      await act(/Sub-task\s*added/).waitFor();
      // a filter narrows the list to the entries of that kind
      await dlg().getByRole('button', { name: /^Comments \(\d+\)/ }).click();
      await dlg().locator('[class*="acMain"]').filter({ hasText: /Ticket created/ }).waitFor({ state: 'detached' });
    });
    await s.step('filter the activity back to all', async () => {
      await dlg().getByRole('button', { name: /^All \(/ }).click();
      await dlg().locator('[class*="acMain"]').filter({ hasText: /Link\s*removed/ }).first().waitFor();
    });
    await s.step('back and close', async () => {
      await back('ALP-1');
      await closeTicket(s);
    });

    // ---- Make idea on highlighted text
    const call = async (method, path, data) => {
      const res = await p.request.fetch(new URL(path, p.url()).href, { method, data });
      if (!res.ok()) throw new Error(`${method} ${path}: ${res.status()}`);
      return res.json();
    };
    const must = (cond, msg) => { if (!cond) throw new Error(msg); };
    const api = async (path, opts) => (await p.request.fetch(`${s.server.base}${path}`, opts)).json();

    await s.step('a failed create keeps the typed ticket; a tick that cannot be saved is unticked (gh-390)', async () => {
      const broken = (route) =>
        ['POST', 'PATCH'].includes(route.request().method()) ? route.fulfill({ status: 500, body: '{}' }) : route.continue();
      await p.route(/\/tickets(\/|\?|$)/, broken);
      await p.getByRole('button', { name: 'New Ticket' }).click();
      const title = p.getByPlaceholder('Ticket title…');
      await title.fill('Kept when the server fails');
      await p.getByRole('button', { name: 'Create Ticket' }).click();
      await p.getByRole('alert').first().waitFor();
      await p.getByRole('button', { name: 'Create Ticket', disabled: false }).waitFor();
      must((await title.inputValue()) === 'Kept when the server fails', 'the form keeps the title');
      await p.unroute(/\/tickets(\/|\?|$)/, broken);
      await p.getByRole('button', { name: 'Create Ticket' }).click();
      await title.waitFor({ state: 'detached' });

      const [project] = await api('/projects');
      const made = await api(`/projects/${project.id}/tickets`, {
        method: 'POST',
        data: { title: 'Tick me', type: 'task', description: '- [ ] one\n- [ ] two' },
      });
      const d = await openTicket(s, made.id);
      const boxes = d.getByRole('checkbox', { name: 'Task done' });
      await p.route(/\/tickets\//, broken);
      await boxes.first().click();
      await p.getByRole('alert').first().waitFor();
      await d.getByRole('checkbox', { name: 'Task done', checked: true }).waitFor({ state: 'detached' });
      await p.unroute(/\/tickets\//, broken);
      // the box shows ticked before the answer: the save is waited for, not the box
      await Promise.all([
        p.waitForResponse((r) => r.request().method() === 'PATCH' && r.ok()),
        boxes.nth(1).click(),
      ]);
      await d.getByRole('checkbox', { name: 'Task done', checked: true }).waitFor();
      await closeTicket(s);
      const stored = await api(`/tickets/${made.id}`);
      must(stored.description === '- [ ] one\n- [x] two', `only the saved tick is stored: ${stored.description}`);
    });

    await s.step('highlight a sentence in the description: "Make idea" quotes it, and its source leads back there', async () => {
      const text = 'Guests cannot see why a board is locked.';
      await call('PATCH', '/tickets/ALP-2', { description: `First paragraph.\n\n${text}\n\n${'More to read.\n\n'.repeat(30)}` });
      await openTicket(s, 'ALP-2');
      const id = await makeIdea(p, dlg().getByText(text));
      const made = await call('GET', `/api/idea-tickets/${id}`);
      if (made.description !== `> ${text}` || made.source !== 'ticket' || made.source_ref.id !== 'ALP-2') throw new Error(`idea of the description: ${JSON.stringify([made.description, made.source, made.source_ref])}`);
      await openIdeaAndGoBack(p, text);
      await p.getByRole('dialog', { name: 'Ticket ALP-2' }).waitFor();
      // the highlight did not open the description for editing
      if (await dlg().locator('[contenteditable="true"]').filter({ hasText: text }).count()) throw new Error('the description opened for editing');
    });
    await s.step('an idea of an old comment leads back to that comment, although older ones are folded', async () => {
      const text = 'The lock icon should say who locked it.';
      await call('POST', '/tickets/ALP-2/comments', { author: 'user', text: 'The first comment.' });
      await call('POST', '/tickets/ALP-2/comments', { author: 'user', text });
      for (let i = 0; i < 9; i += 1) await call('POST', '/tickets/ALP-2/comments', { author: 'user', text: `Later comment ${i}` });
      await closeTicket(s);
      await openTicket(s, 'ALP-2');
      await dlg().getByTestId('comments-show-older').click();
      const id = await makeIdea(p, dlg().getByText(text));
      const ref = (await call('GET', `/api/idea-tickets/${id}`)).source_ref;
      if (!/^comment-/.test(ref.anchor ?? '')) throw new Error(`the idea does not know its comment: ${JSON.stringify(ref)}`);
      await openIdeaAndGoBack(p, text);
    });
    await s.step('Tab goes to "Make idea" once, then on through the page', async () => {
      await highlight(p, dlg().getByText('The lock icon should say who locked it.'));
      const make = p.getByTestId('make-idea');
      await make.waitFor();
      const onButton = () => make.evaluate((el) => el === document.activeElement);
      await p.keyboard.press('Tab');
      if (!(await onButton())) throw new Error('Tab did not go to "Make idea"');
      for (let i = 0; i < 4; i += 1) {
        await p.keyboard.press('Tab');
        if ((await make.count()) && (await onButton())) throw new Error(`Tab ${i + 2} came back to "Make idea"`);
      }
    });
    await s.step('Alt+N leaves an editor alone, also with some of its text highlighted', async () => {
      await dlg().getByText('First paragraph.').click();
      const box = dlg().locator('[contenteditable="true"]').filter({ hasText: 'First paragraph.' });
      await box.waitFor();
      await box.getByText('First paragraph.').click();
      await p.waitForFunction(() => document.activeElement?.isContentEditable);
      await p.keyboard.press('Home');
      await p.keyboard.press('Shift+End');
      await p.keyboard.press('Alt+n');
      await p.waitForTimeout(300);
      if (await p.getByTestId('quick-add').count()) throw new Error('Quick add opened over the description');
      const kept = await p.evaluate(() => getSelection().toString());
      if (kept !== 'First paragraph.') throw new Error(`the highlight changed: ${JSON.stringify(kept)}`);
    });
  },
};
