import { dragCard, columnOf, ensureProject, createTicket, openTicket, closeTicket, addMember, card } from '../lib/ui.mjs';

export default {
  name: 'Tickets: create, edit, parts, relations, move, filter, delete',
  async run(s) {
    const p = s.page;
    const dlg = () => p.getByRole('dialog', { name: /^Ticket / });

    await s.step('set up: project and a member', async () => {
      await ensureProject(s);
      await addMember(s, 'Ada Lovelace');
    });
    await s.step('create tickets of every type', async () => {
      await createTicket(s, { title: 'Plan the release', type: 'Task', description: 'First **draft** of the plan', priority: 'High', tags: 'release, planning' });
      await createTicket(s, { title: 'Login button broken', type: 'Bug', priority: 'Critical', due: '2030-01-15' });
      await createTicket(s, { title: 'Dark mode', type: 'Feature', priority: 'Low' });
      await createTicket(s, { title: 'Tidy the repo', type: 'Chore' });
      for (const k of ['ALP-1', 'ALP-2', 'ALP-3', 'ALP-4']) await card(p, k).waitFor();
    });
    await s.step('a New Ticket cancelled while offline is never sent', async () => {
      await p.getByRole('button', { name: 'New Ticket' }).click();
      await p.getByPlaceholder('Ticket title…').fill('Offline ghost');
      await p.context().setOffline(true);
      await p.getByRole('button', { name: 'Create Ticket' }).click();
      await p.getByText('You are offline. The ticket was not created').waitFor();
      // the message must not push the buttons out of a short window
      const frame = await p.getByRole('dialog', { name: 'New ticket' }).boundingBox();
      const create = await p.getByRole('button', { name: 'Create Ticket' }).boundingBox();
      if (create.y + create.height > frame.y + frame.height) throw new Error('Create Ticket is cut off');
      await s.settle(1000);
      await p.getByRole('button', { name: 'Cancel', exact: true }).click();
      await p.getByRole('button', { name: 'Create Ticket' }).waitFor({ state: 'detached' });
      await p.context().setOffline(false);
      await s.settle(3000);
      if (await p.getByText('Offline ghost').count()) throw new Error('the cancelled ticket was created');
    }, { expectConsole: true });
    await s.step('New Ticket asks before Escape or a click outside throws typed words away', async () => {
      await p.getByRole('button', { name: 'New Ticket' }).click();
      const form = p.getByRole('dialog', { name: 'New ticket' });
      const title = form.getByPlaceholder('Ticket title…');
      await title.fill('Half written');
      await p.keyboard.press('Escape');
      await form.getByText('What you wrote is not kept.').waitFor();
      await form.getByRole('button', { name: 'Keep writing' }).click();
      if ((await title.inputValue()) !== 'Half written') throw new Error('the typed title was lost');
      await p.mouse.click(5, 5);
      await form.getByRole('button', { name: 'Leave' }).click();
      await form.waitFor({ state: 'detached' });
      await s.settle(1000);
      if (await p.getByText('Half written').count()) throw new Error('a ticket was created without Create being pressed');
    });
    await s.step('open ticket ALP-1', async () => {
      await openTicket(s, 'ALP-1');
      await dlg().getByRole('heading', { name: 'Plan the release', level: 2 }).waitFor();
    });
    await s.step('edit the title', async () => {
      await dlg().getByRole('heading', { name: 'Plan the release', level: 2 }).click();
      const input = dlg().locator('input[class*="titleInputEdit"]');
      await input.fill('Plan the 2030 release');
      await input.press('Enter');
      await dlg().getByRole('heading', { name: 'Plan the 2030 release', level: 2 }).waitFor();
    });
    await s.step('a title whose save fails stays on screen and can be saved again', async () => {
      const fail = (route) =>
        route.request().method() === 'PATCH' || route.request().method() === 'PUT'
          ? route.fulfill({ status: 500, contentType: 'application/json', body: '{"detail":"boom"}' })
          : route.continue();
      await p.route('**/tickets/ALP-1*', fail);
      await dlg().getByRole('heading', { name: 'Plan the 2030 release', level: 2 }).click();
      const input = dlg().locator('input[class*="titleInputEdit"]');
      await input.fill('New words QA');
      await input.press('Enter');
      await dlg().getByText('New title not saved: New words QA').waitFor();
      // closing the dialog over it loses nothing: the words and the offer are there again
      await closeTicket(s);
      await openTicket(s, 'ALP-1');
      await dlg().getByText('New title not saved: New words QA').waitFor();
      await p.unroute('**/tickets/ALP-1*', fail);
      await dlg().getByRole('button', { name: 'Save again' }).click();
      await dlg().getByRole('heading', { name: 'New words QA', level: 2 }).waitFor();
      await dlg().getByText('New title not saved').waitFor({ state: 'detached' });
      await dlg().getByRole('heading', { name: 'New words QA', level: 2 }).click();
      await input.fill('Plan the 2030 release');
      await input.press('Enter');
      await dlg().getByRole('heading', { name: 'Plan the 2030 release', level: 2 }).waitFor();
      // another field saved before the title's answer comes does not hide that the title was not saved
      const late = async (route) => {
        if (!route.request().postData()?.includes('"title"')) return route.continue();
        await new Promise((done) => setTimeout(done, 1000));
        return route.fulfill({ status: 500, contentType: 'application/json', body: '{"detail":"boom"}' });
      };
      await p.route('**/tickets/ALP-1*', late);
      await dlg().getByRole('heading', { name: 'Plan the 2030 release', level: 2 }).click();
      await input.fill('Words that fail late');
      await input.press('Enter');
      await dlg().getByRole('combobox').filter({ has: p.getByRole('option', { name: 'Critical' }) }).selectOption({ label: 'High' });
      await dlg().getByText('New title not saved: Words that fail late').waitFor();
      await p.unroute('**/tickets/ALP-1*', late);
      await dlg().getByRole('button', { name: 'Discard' }).click();
      await dlg().getByRole('heading', { name: 'Plan the 2030 release', level: 2 }).waitFor();
    }, { expectConsole: true });
    await s.step('a title being typed is not written over when the ticket changes elsewhere', async () => {
      await dlg().getByRole('heading', { name: 'Plan the 2030 release', level: 2 }).click();
      const input = dlg().locator('input[class*="titleInputEdit"]');
      await input.fill('Plan the 2031 release');
      // someone else changes another field while the words are in the box
      await p.request.patch(`${s.server.base}/tickets/ALP-1`, { data: { priority: 'low' } });
      await dlg().getByText('low', { exact: true }).waitFor();
      if ((await input.inputValue()) !== 'Plan the 2031 release') throw new Error('the typed title was written over');
      await input.press('Enter');
      await dlg().getByRole('heading', { name: 'Plan the 2031 release', level: 2 }).waitFor();
      await dlg().getByRole('heading', { name: 'Plan the 2031 release', level: 2 }).click();
      await input.fill('Plan the 2030 release');
      await input.press('Enter');
      await dlg().getByRole('heading', { name: 'Plan the 2030 release', level: 2 }).waitFor();
    });
    await s.step('edit the description in Markdown', async () => {
      await dlg().getByRole('button', { name: 'Edit description' }).click();
      const ed = dlg().locator('[contenteditable="true"]').first();
      await ed.click();
      await p.keyboard.press('Control+A');
      await p.keyboard.type('## Goals');
      await p.keyboard.press('Enter');
      await p.keyboard.type('- ship it');
      await p.keyboard.press('Enter');
      await p.keyboard.type('- celebrate');
      await p.keyboard.press('Enter');
      await p.keyboard.press('Enter');
      await p.keyboard.type('Visit https://example.com for **details**.');
      // leave the editor so the description is saved
      await dlg().getByRole('heading', { name: 'Plan the 2030 release' }).click();
      await s.settle(2500);
      await dlg().getByRole('heading', { name: 'Goals', level: 2 }).waitFor();
    });
    await s.step('two pictures pasted one right after the other are both stored as files', async () => {
      await p.context().grantPermissions(['clipboard-read', 'clipboard-write']);
      const read = async () => (await (await p.request.get(`${s.server.base}/tickets/ALP-1`)).json()).description;
      const before = await read();
      await dlg().getByRole('button', { name: 'Edit description' }).click();
      const editor = dlg().locator('[contenteditable="true"]').first();
      await editor.click();
      await p.keyboard.press('Control+End');
      await p.evaluate(async () => {
        const canvas = document.createElement('canvas');
        canvas.width = 40;
        canvas.height = 30;
        canvas.getContext('2d').fillRect(0, 0, 40, 30);
        const blob = await new Promise((done) => canvas.toBlob(done, 'image/png'));
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      });
      await p.keyboard.press('Control+v');
      await p.keyboard.press('Control+v');
      await editor.locator('img').nth(1).waitFor();
      await dlg().getByRole('heading', { name: 'Plan the 2030 release' }).click();
      await s.settle(2500);
      const after = await read();
      if ((after.match(/\/uploads\//g) ?? []).length !== 2) throw new Error(`two uploads expected: ${after.slice(0, 300)}`);
      if (after.includes('data:')) throw new Error('a picture was written into the text');
      await p.request.patch(`${s.server.base}/tickets/ALP-1`, { data: { description: before } });
      await dlg().locator('img').first().waitFor({ state: 'detached' });
    });
    await s.step('change the priority', async () => {
      await dlg().getByRole('combobox').filter({ has: p.getByRole('option', { name: 'Critical' }) }).selectOption({ label: 'Critical' });
      await dlg().getByText('critical', { exact: true }).waitFor();
    });
    await s.step('assign to Ada', async () => {
      await dlg().getByRole('button', { name: 'Unassigned' }).click();
      await p.getByRole('menu').getByRole('button', { name: /Ada Lovelace/ }).click();
      await dlg().getByText('Ada Lovelace').first().waitFor();
    });
    await s.step('add and remove tags', async () => {
      await dlg().getByRole('button', { name: 'Add tag' }).click();
      await p.getByLabel('Tag name').fill('urgent');
      await p.keyboard.press('Enter');
      await dlg().getByText('urgent', { exact: true }).waitFor();
      await dlg().getByRole('button', { name: 'Remove tag planning' }).click();
      await dlg().getByText('planning', { exact: true }).waitFor({ state: 'detached' });
    });
    await s.step('set the due date and the estimate', async () => {
      await dlg().locator('input[type="date"]').fill('2030-06-30');
      await dlg().locator('input[type="date"]').blur();
      await dlg().getByRole('combobox').filter({ has: p.getByRole('option', { name: '5 pt' }) }).selectOption({ label: '5 pt' });
      await s.settle();
    });
    await s.step('add acceptance criteria and tick one', async () => {
      await dlg().getByRole('button', { name: 'Add criterion' }).click();
      await dlg().getByRole('textbox', { name: 'What must be true' }).fill('Release notes are written');
      await p.keyboard.press('Enter');
      await dlg().getByText('Release notes are written').waitFor();
      await dlg().getByRole('textbox', { name: 'What must be true' }).fill('Version is tagged');
      await p.keyboard.press('Enter');
      await dlg().getByText('Version is tagged').waitFor();
      await p.keyboard.press('Escape');
      await dlg().getByRole('checkbox', { name: 'Release notes are written' }).click();
      await dlg().getByRole('checkbox', { name: 'Release notes are written' }).and(p.locator('[aria-checked="true"]')).waitFor();
    });
    await s.step('add sub-tasks and tick one', async () => {
      await dlg().getByRole('button', { name: 'Add sub-task' }).click();
      await p.getByPlaceholder('New sub-task…').fill('Write changelog');
      await p.keyboard.press('Enter');
      await dlg().getByText('Write changelog').waitFor();
      await p.getByPlaceholder('New sub-task…').fill('Bump version');
      await p.keyboard.press('Enter');
      await dlg().getByText('Bump version').waitFor();
      await p.keyboard.press('Escape');
      await dlg().getByRole('button', { name: 'Mark complete' }).last().click();
      await s.settle();
    });
    await s.step('add a comment', async () => {
      await dlg().getByRole('button', { name: 'Add a comment…' }).click();
      await p.getByPlaceholder('Add a comment…').fill('Looks good to me');
      await p.keyboard.press('Control+Enter');
      await dlg().getByText('Looks good to me').first().waitFor();
    });
    await s.step('log a debug-space entry (work log)', async () => {
      await dlg().getByRole('button', { name: 'Debug Space' }).click();
      await dlg().getByRole('button', { name: 'Log entry' }).click();
      await p.getByRole('button', { name: 'Investigation', exact: true }).last().click();
      await p.getByLabel('Author').fill('Ada Lovelace');
      await p.getByLabel('Note').fill('Checked the build, all green');
      await p.getByRole('button', { name: 'Log entry' }).last().click();
      // the list can show the entry before the form closes (it closes once the save returns): wait for both
      await dlg().getByTestId('debug-form-add').waitFor({ state: 'detached' });
      await dlg().getByText('Checked the build, all green').waitFor();
    });
    await s.step('add a test case', async () => {
      await dlg().getByRole('button', { name: 'Test Cases' }).click();
      await dlg().getByRole('button', { name: 'Add test case' }).click();
      await p.getByPlaceholder('Test case title…').fill('Release builds on a clean machine');
      await p.getByRole('button', { name: 'Add', exact: true }).click();
      await dlg().getByText('Release builds on a clean machine').waitFor();
    });
    await s.step('back to the ticket', async () => {
      await dlg().getByRole('button', { name: 'ALP-1', exact: true }).click();
      await dlg().getByRole('heading', { name: 'Plan the 2030 release', level: 2 }).waitFor();
    });
    await s.step('block ALP-1 by ALP-2', async () => {
      await dlg().getByRole('button', { name: 'Add link' }).click();
      await dlg().locator('select[class*="typeSelect"]').selectOption({ label: 'Blocked by' });
      await p.getByPlaceholder('Search tickets to link…').fill('Login');
      await dlg().getByRole('button', { name: /Login button broken/ }).click();
      await dlg().getByText('Login button broken').first().waitFor();
    });
    await s.step('link ALP-1 to ALP-3 (relates to)', async () => {
      await dlg().getByRole('button', { name: 'Add link' }).click();
      await dlg().locator('select[class*="typeSelect"]').selectOption({ label: 'Relates to' });
      await p.getByPlaceholder('Search tickets to link…').fill('Dark');
      await dlg().getByRole('button', { name: /Dark mode/ }).click();
      await dlg().getByText('Dark mode').first().waitFor();
    });
    await s.step('a narrow window keeps Close on screen and wraps a long line', async () => {
      const size = p.viewportSize();
      await p.setViewportSize({ width: 480, height: 720 });
      await dlg().getByRole('button', { name: 'Add a comment…' }).click();
      await p.getByPlaceholder('Add a comment…').fill(`link ${'x'.repeat(300)}`);
      await p.keyboard.press('Control+Enter');
      // the rendered block is measured, not the paragraph: the paragraph grows with its own long word
      const block = dlg().getByTestId('comment').filter({ hasText: 'x'.repeat(300) }).locator('[class*="markdown"]');
      await block.waitFor();
      const spill = await block.evaluate((e) => e.scrollWidth - e.clientWidth);
      if (spill > 0) throw new Error(`the long line runs ${spill}px out of its comment`);
      const box = await dlg().getByRole('button', { name: 'Close', exact: true }).boundingBox();
      if (!box || box.x + box.width > 480) throw new Error(`Close ends at ${box && box.x + box.width}px of 480`);
      await p.setViewportSize(size);
    });
    await s.step('close the ticket and see the card', async () => {
      await closeTicket(s);
      await card(p, 'ALP-1').waitFor();
    });
    await s.step('drag ALP-3 from Backlog to To Do', async () => {
      await dragCard(p, 'ALP-3', 'To Do');
      await p.waitForTimeout(600);
      const col = columnOf(p, 'To Do');
      await col.getByRole('button', { name: /ALP-3/ }).waitFor();
    });
    await s.step('drag ALP-3 on to In Progress', async () => {
      await dragCard(p, 'ALP-3', 'In Progress');
      await columnOf(p, 'In Progress').getByRole('button', { name: /ALP-3/ }).waitFor();
    });
    await s.step('moving a blocked ticket asks for confirmation', async () => {
      await dragCard(p, 'ALP-1', 'In Progress');
      await p.getByRole('alertdialog', { name: 'Blocked ticket' }).waitFor();
    });
    await s.step('cancel the blocked move', async () => {
      await p.getByRole('alertdialog', { name: 'Blocked ticket' }).getByRole('button', { name: /Cancel|Keep|Close/ }).first().click();
      await p.getByRole('alertdialog', { name: 'Blocked ticket' }).waitFor({ state: 'detached' });
    });
    await s.step('change a status from the ticket', async () => {
      await openTicket(s, 'ALP-4');
      await dlg().getByRole('button', { name: 'Backlog' }).click();
      await p.getByRole('menuitem', { name: /To Do/ }).or(p.getByRole('option', { name: /To Do/ })).or(p.getByRole('button', { name: /^To Do/ })).first().click();
      await dlg().getByRole('button', { name: 'To Do' }).first().waitFor();
      await closeTicket(s);
    });
    await s.step('search the board', async () => {
      await p.getByPlaceholder('Search tickets…').fill('dark');
      await card(p, 'ALP-3').waitFor();
      await card(p, 'ALP-1').waitFor({ state: 'hidden' });
    });
    await s.step('clear the search, filter by type Bug', async () => {
      await p.getByPlaceholder('Search tickets…').fill('');
      await p.getByRole('button', { name: /^Type:/ }).click();
      await p.getByText('Bug', { exact: true }).last().click();
      await p.keyboard.press('Escape');
      await card(p, 'ALP-2').waitFor();
      await card(p, 'ALP-3').waitFor({ state: 'hidden' });
    });
    await s.step('filter by priority Critical on top', async () => {
      await p.getByRole('button', { name: /^Type:/ }).click();
      await p.getByText('All', { exact: true }).last().click();
      await p.keyboard.press('Escape');
      await p.getByRole('button', { name: /^Priority:/ }).click();
      await p.getByText('Critical', { exact: true }).last().click();
      await p.keyboard.press('Escape');
      await card(p, 'ALP-1').waitFor();
    });
    await s.step('delete ticket ALP-4', async () => {
      await p.getByRole('button', { name: /^Priority:/ }).click();
      await p.getByText('All', { exact: true }).last().click();
      await p.keyboard.press('Escape');
      await openTicket(s, 'ALP-4');
      p.once('dialog', (d) => d.accept());
      await dlg().getByRole('button', { name: 'Delete ticket' }).click();
      await card(p, 'ALP-4').waitFor({ state: 'detached' });
    }, { expectConsole: true }); // the open ticket is fetched once more after it is gone (404)
    await s.step('New Ticket pressed again after a lost answer makes one ticket', async () => {
      // the server takes the first create; its answer never reaches the page
      let lost = false;
      const creates = /\/projects\/[^/]+\/tickets$/;
      const drop = async (route) => {
        if (lost || route.request().method() !== 'POST') return route.continue();
        lost = true;
        await route.fetch();
        return route.abort('connectionfailed');
      };
      await p.route(creates, drop);
      await p.getByRole('button', { name: 'New Ticket' }).click();
      await p.getByPlaceholder('Ticket title…').fill('Answer lost');
      await p.getByRole('button', { name: 'Create Ticket' }).click();
      await p.getByText('The server did not answer.').waitFor();
      await p.getByRole('button', { name: 'Create Ticket' }).click();
      await p.getByRole('button', { name: 'Create Ticket' }).waitFor({ state: 'detached' });
      await p.unroute(creates, drop);
      const get = async (path) => (await p.request.get(`${s.server.base}${path}`)).json();
      const project = (await get('/projects')).find((x) => x.name === 'Alpha');
      const made = (await get(`/projects/${project.id}/tickets`)).filter((t) => t.title === 'Answer lost');
      if (made.length !== 1) throw new Error(`${made.length} tickets were made`);
    }, { expectConsole: true });
  },
};
