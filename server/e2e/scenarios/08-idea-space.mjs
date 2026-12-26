import { ensureProject, toIdeaList } from '../lib/ui.mjs';

export default {
  name: 'Idea Space: capture, triage, stages, assumption, promote',
  async run(s) {
    const p = s.page;
    await s.step('set up and open the Idea Space (empty)', async () => {
      await ensureProject(s);
      await p.getByRole('button', { name: 'Idea Space' }).click();
      await p.getByRole('heading', { name: 'No ideas here yet' }).waitFor();
    });
    await s.step('capture an idea from the Quick idea dialog', async () => {
      await p.getByRole('button', { name: 'New idea' }).first().click();
      await p.getByRole('textbox', { name: 'Idea title' }).fill('Offline mode for the board');
      await p.getByRole('button', { name: 'Add to Inbox' }).click();
      await p.getByText('Added IDEA-1 to the Inbox').waitFor();
    });
    await s.step('capture a second idea', async () => {
      await p.getByRole('button', { name: 'New idea' }).first().click();
      await p.getByRole('textbox', { name: 'Idea title' }).fill('Keyboard shortcuts cheat sheet');
      await p.keyboard.press('Enter');
      await p.getByText('Added IDEA-2 to the Inbox').waitFor();
    });
    await s.step('open the Inbox (triage)', async () => {
      await p.getByRole('button', { name: /^Inbox/ }).click();
      await p.getByRole('heading', { name: 'Triage' }).waitFor();
      await p.getByRole('region', { name: 'Idea in focus' }).waitFor();
    });
    await s.step('merge by mistake, undo it with Z, and after leaving Triage with Undo merge: later text stays', async () => {
      const get = async (id) => (await p.request.get(new URL(`/api/idea-tickets/${id}`, p.url()).href)).json();
      const inbox = p.getByRole('complementary', { name: 'Inbox' });
      const merge = async () => {
        await inbox.getByRole('button', { name: /Keyboard shortcuts cheat sheet/ }).click();
        await p.keyboard.press('m');
        const dialog = p.getByRole('dialog', { name: 'Merge into another idea' });
        await dialog.getByRole('textbox', { name: 'Search ideas' }).fill('Offline');
        await dialog.getByRole('radio', { name: /Offline mode for the board/, checked: true }).waitFor();
        await p.keyboard.press('Enter');
        await p.getByRole('button', { name: 'Undo merge' }).waitFor();
        await inbox.getByRole('button', { name: /Keyboard shortcuts cheat sheet/ }).waitFor({ state: 'detached' });
      };
      const before = [await get('IDEA-1'), await get('IDEA-2')];
      await merge();
      await p.getByText('1 of 2 sorted').waitFor();
      await p.keyboard.press('z');
      await p.getByText('0 of 2 sorted').waitFor();
      const after = [await get('IDEA-1'), await get('IDEA-2')];
      for (const [i, idea] of before.entries()) for (const field of ['stage', 'body', 'votes', 'merged_into_id', 'stage_changed_at']) {
        if (after[i][field] !== idea[field]) throw new Error(`${idea.id} ${field}: ${after[i][field]} is not ${idea[field]}`);
      }
      await merge();
      const body = `${(await get('IDEA-1')).body}\n\nWritten after the merge`;
      await p.request.patch(new URL('/api/idea-tickets/IDEA-1/page', p.url()).href, { data: { body } });
      await p.getByTestId('triage-back').click();
      await p.reload();
      await toIdeaList(p);
      await p.getByRole('button', { name: /^Inbox/ }).click();
      await p.getByText('Merged “Keyboard shortcuts cheat sheet” into “Offline mode for the board”').waitFor();
      await p.getByRole('button', { name: 'Undo merge' }).click();
      await inbox.getByRole('button', { name: /Keyboard shortcuts cheat sheet/ }).waitFor();
      await p.getByRole('button', { name: 'Undo merge' }).waitFor({ state: 'detached' });
      const kept = (await get('IDEA-1')).body;
      if (!kept.endsWith('Written after the merge') || kept.includes('Merged from')) throw new Error(`the page reads: ${kept}`);
    });
    await s.step('letters typed in a dialog decide nothing', async () => {
      await p.keyboard.press('p');
      const note = p.getByRole('dialog', { name: 'Park this idea' }).getByRole('textbox', { name: 'Note (optional)' });
      await note.pressSequentially('kpmxz');
      if ((await note.inputValue()) !== 'kpmxz') throw new Error('the note lost letters');
      if ((await p.getByRole('dialog').count()) !== 1) throw new Error('a letter opened another dialog');
      // a typed note is not dropped without a question
      await p.keyboard.press('Escape');
      await p.getByText('Close without deciding? What you wrote is not kept.').waitFor();
      await p.getByRole('button', { name: 'Keep writing' }).click();
      if ((await note.inputValue()) !== 'kpmxz') throw new Error('keeping on writing lost the note');
      await p.keyboard.press('Escape');
      await p.getByRole('button', { name: 'Leave', exact: true }).click();
      await p.getByRole('dialog').waitFor({ state: 'detached' });
      await p.getByText('0 of 2 sorted').waitFor();
    });
    await s.step('keep the first idea: it moves to Exploring', async () => {
      await p.getByRole('complementary', { name: 'Inbox' }).getByRole('button', { name: /Offline mode for the board/ }).click();
      await p.getByRole('region', { name: 'Idea in focus' }).getByRole('heading', { name: 'Offline mode for the board' }).waitFor();
      await p.getByRole('button', { name: /^Keep/ }).click();
      await p.getByRole('dialog', { name: 'Keep this idea' }).getByRole('button', { name: 'Keep', exact: true }).click();
      await p.getByText(/^Kept “/).first().waitFor();
    });
    await s.step('archive the second idea with a reason', async () => {
      await p.getByRole('button', { name: /^Archive/ }).click();
      const d = p.getByRole('dialog', { name: 'Archive this idea' });
      await d.getByRole('radio', { name: 'Not now' }).click();
      await d.getByRole('textbox').first().fill('Maybe next quarter');
      await d.getByRole('button', { name: 'Archive', exact: true }).click();
      await p.getByText(/Archived|sorted/).first().waitFor();
    });
    await s.step('back to the list: the kept idea is under Exploring', async () => {
      await p.getByTestId('triage-back').click();
      await p.getByRole('button', { name: 'Exploring' }).click();
      await p.getByText('Offline mode for the board').first().waitFor();
    });
    await s.step('Quick add names an archived idea that is the same, with the reason, and restores it instead of making a second one', async () => {
      await p.getByTestId('new-idea').click();
      const box = p.getByTestId('quick-add');
      await box.getByRole('textbox', { name: 'Idea title' }).fill('Keyboard shortcuts cheat sheet');
      await box.getByText('Archived: Not now. “Maybe next quarter”').waitFor();
      if (await box.getByRole('button', { name: 'Add to it instead' }).count()) throw new Error('an archived idea takes no text before it is restored');
      await box.getByRole('button', { name: 'Restore it instead' }).click();
      await p.getByText('Restored IDEA-2 to Exploring').waitFor();
      const get = async (path) => (await p.request.get(new URL(path, p.url()).href)).json();
      if ((await get('/api/idea-tickets/IDEA-2')).stage !== 'exploring') throw new Error('IDEA-2 should be back in Exploring');
      if ((await get('/api/idea-tickets/IDEA-2/comments')).length !== 1) throw new Error('the typed text should be a comment on IDEA-2');
      if ((await get('/api/idea-tickets/space?scope=all')).length !== 2) throw new Error('restoring must not make a second idea');
      await p.getByRole('button', { name: 'Close notification' }).first().click();
    });
    await s.step('Stages view shows the idea in a column', async () => {
      await p.getByRole('tab', { name: 'Stages' }).click();
      await p.getByText('Offline mode for the board').first().waitFor();
      await p.getByRole('tab', { name: 'List' }).click();
    });
    await s.step('open the idea page', async () => {
      await p.getByText('Offline mode for the board').first().click();
      await p.getByRole('textbox', { name: 'Idea title' }).waitFor();
    });
    await s.step('write in the idea page', async () => {
      await p.getByRole('textbox', { name: 'Page content' }).click();
      await p.keyboard.type('Users lose work when the network drops.');
      await p.getByText('Saved').first().waitFor();
      await p.waitForTimeout(2000);
    });
    await s.step('add an assumption', async () => {
      await p.getByRole('tab', { name: 'Assumptions' }).click();
      const tab = p.getByTestId('assumptions-tab');
      await tab.getByRole('button', { name: 'Add an assumption' }).click();
      await tab.getByRole('textbox', { name: 'New assumption' }).fill('We believe people work on trains without signal');
      await p.keyboard.press('Enter');
      // the row says "We believe" once, also when it was typed
      await tab.getByRole('row').getByText('We believe people work on trains without signal', { exact: true }).waitFor();
      await tab.getByRole('button', { name: 'Impact if wrong' }).click();
      await p.getByRole('option', { name: 'High' }).click();
      await tab.locator('.is-impact-high').waitFor();
    });
    await s.step('say "I want this" (demand)', async () => {
      await p.getByRole('button', { name: 'I want this' }).click();
      await s.settle();
    });
    await s.step('move the idea to Ready from More actions', async () => {
      await p.getByRole('button', { name: 'More actions' }).click();
      await p.getByRole('menuitem', { name: 'Move to Ready' }).click();
      await p.getByRole('dialog', { name: 'Move without the checks' }).getByRole('button', { name: 'Move anyway' }).click();
      await p.getByRole('complementary', { name: 'Decide' }).getByText('Ready', { exact: true }).waitFor();
      // the "Moved to Ready / Undo" toast covers the promote dialog's footer, and a pointer over it stops its timer:
      // a fast server reaches the next click while it is still there
      const toast = p.getByRole('alert').filter({ hasText: 'to Ready' });
      await toast.first().getByRole('button', { name: 'Close notification' }).click();
      await toast.first().waitFor({ state: 'detached' });
    }, { expectConsole: true }); // the first move is refused (409) because of the open assumption
    await s.step('promote the idea to a ticket', async () => {
      await p.getByRole('button', { name: 'Promote' }).click();
      const d = p.getByRole('dialog').last();
      await d.waitFor();
      await d.getByRole('checkbox', { name: 'I understand, promote anyway' }).check();
      await d.getByTestId('create-ticket').scrollIntoViewIfNeeded();
      await p.waitForTimeout(400);
      await d.getByTestId('create-ticket').click();
      await s.settle(2500);
    });
    await s.step('the ticket exists on the board of the project', async () => {
      await p.getByRole('button', { name: 'Alpha ALP' }).click();
      await p.getByText('Offline mode for the board').first().waitFor();
    });
    await s.step('drop the ticket: promoting the idea again asks first', async () => {
      const dropped = await p.request.patch(new URL('/tickets/ALP-1', p.url()).href, { data: { status: 'wont_do', wont_do_reason: 'later' } });
      if (!dropped.ok()) throw new Error(`ALP-1 set to Won't do: ${dropped.status()}`);
      await toIdeaList(p);
      await p.getByTestId('idea-space').getByText('Offline mode for the board').first().click();
      await p.getByRole('button', { name: 'Promote' }).click();
      const d = p.getByRole('dialog').last();
      await d.getByRole('checkbox', { name: 'I understand, promote anyway' }).check();
      await d.getByTestId('create-ticket').click();
      await d.getByText('ALP-1 can still be restored. Create a second ticket anyway?').waitFor();
      await d.getByRole('button', { name: 'Create second ticket' }).waitFor();
      await d.getByRole('button', { name: 'Cancel' }).click();
      await d.getByRole('button', { name: 'Create ticket' }).waitFor();
      await d.getByRole('button', { name: 'Cancel' }).click();
    }, { expectConsole: true }); // the refused promote is a 409
    await s.step('restoring the ticket from the Recycle Bin links the idea again', async () => {
      await p.getByRole('button', { name: 'Recycle Bin' }).click();
      await p.getByRole('button', { name: 'Restore' }).first().click();
      await p.getByText('The Recycle Bin is empty.').waitFor();
      await p.keyboard.press('Escape');
      await p.getByTestId('promoted-card').getByText('ALP-1', { exact: true }).waitFor();
    });
    await s.step('a refused delete shows the reason', async () => {
      const why = 'ALP-1 was not deleted: its files could not be copied to idea IDEA-1. Fix that first.';
      await p.route('**/tickets/ALP-1', (route) => (route.request().method() === 'DELETE'
        ? route.fulfill({ status: 400, json: { detail: why } }) : route.fallback()));
      await p.getByTestId('promoted-card').getByRole('button', { name: 'Open ticket' }).click();
      p.once('dialog', (dialog) => dialog.accept());
      await p.getByRole('button', { name: 'Delete ticket' }).click();
      await p.getByText(`Delete ticket failed: ${why}`).waitFor();
      await p.unroute('**/tickets/ALP-1');
      await p.keyboard.press('Escape');
    }, { expectConsole: true }); // the refused delete
    await s.step('a viewer reads, votes and comments, and is offered no edit', async () => {
      const api = async (method, path, data) => {
        const res = await p.request.fetch(new URL(path, p.url()).href, { method, data });
        if (!res.ok()) throw new Error(`${method} ${path}: ${res.status()}`);
        return res.json();
      };
      const project = (await api('GET', '/projects')).find((x) => x.name === 'Alpha');
      const viewer = await api('POST', `/projects/${project.id}/members`, { name: 'Vic Viewer' });
      await api('PATCH', `/projects/${project.id}/members/${viewer.id}`, { role: 'viewer' });
      const seen = await api('POST', '/api/idea-tickets', { title: 'Seen by a viewer', project_id: project.id });
      await api('POST', `/api/idea-tickets/${seen.id}/assumption-records`, { text: 'somebody wants it' });
      await p.evaluate(() => localStorage.setItem('kanbanActor', 'Vic Viewer'));
      await p.reload();
      await toIdeaList(p);
      await p.getByRole('button', { name: /^Inbox/ }).click();
      await p.getByTestId('view-only').getByText('Only owners and members can move ideas.').waitFor();
      for (const name of ['keep', 'park', 'merge', 'archive']) {
        if (await p.getByTestId(`decide-${name}`).isEnabled()) throw new Error(`triage ${name} is on for a viewer`);
      }
      await p.keyboard.press('k');
      if (await p.getByRole('dialog').count()) throw new Error('the K key opened a dialog for a viewer');
      await p.getByRole('button', { name: 'Open the page' }).click();
      await p.getByTestId('view-only').getByText('Only members can promote').waitFor();
      for (const gone of [p.getByTestId('promote'), p.getByRole('button', { name: 'More actions' })]) {
        if (await gone.count()) throw new Error('a viewer is offered Promote or More actions');
      }
      if (await p.getByRole('textbox', { name: 'Idea title' }).isEditable()) throw new Error('a viewer can type in the title');
      await p.getByRole('button', { name: 'I want this' }).click();
      await p.getByRole('button', { name: 'You want this' }).waitFor();
      await p.getByTestId('tab-log').click();
      await p.getByText('You can read, not write').waitFor();
      // the Matrix offers no status change, and quick add no drawing the server would refuse
      await p.reload();
      await toIdeaList(p);
      await p.getByRole('tab', { name: 'Matrix' }).click();
      await p.getByRole('button', { name: /^somebody wants it/ }).click();
      await p.getByRole('button', { name: 'Open the idea' }).waitFor();
      if (await p.getByRole('button', { name: 'Mark validated' }).count()) throw new Error('a viewer is offered Mark validated');
      await p.getByTestId('new-idea').click();
      await p.getByRole('dialog').waitFor();
      await p.getByRole('button', { name: 'Paste a picture' }).click();
      await p.getByRole('button', { name: 'Details', exact: true }).waitFor();
      for (const tool of ['quick-add-sketch', 'quick-add-canvas']) {
        if (await p.getByTestId(tool).count()) throw new Error(`a viewer is offered ${tool}`);
      }
      await p.keyboard.press('Escape');
      await p.evaluate(() => localStorage.removeItem('kanbanActor'));
      await p.reload();
    });
    await s.step('a member cannot take an idea: no Owner field, and no move that hands them what others wrote', async () => {
      const api = async (method, path, data, actor) => {
        const headers = actor ? { 'X-Actor': actor } : {};
        const res = await p.request.fetch(new URL(path, p.url()).href, { method, data, headers });
        if (!res.ok()) throw new Error(`${method} ${path}: ${res.status()}`);
        return res.json();
      };
      const project = (await api('GET', '/projects')).find((x) => x.name === 'Alpha');
      const side = await api('POST', '/projects', { name: 'Side', prefix: 'SID', color: '#123456' });
      await api('POST', `/projects/${project.id}/members`, { name: 'Ada Admin', role: 'admin' });
      await api('POST', `/projects/${project.id}/members`, { name: 'Max Member', role: 'member' });
      await api('POST', `/projects/${side.id}/members`, { name: 'Max Member', role: 'admin' });
      const idea = await api('POST', '/api/idea-tickets', { title: 'Who owns this', project_id: project.id });
      await api('POST', `/api/idea-tickets/${idea.id}/stage`, { to: 'exploring' });
      await api('POST', `/api/idea-tickets/${idea.id}/comments`, { body: 'Ada wrote this' }, 'Ada Admin');
      const openAs = async (actor) => {
        await p.evaluate((name) => {
          localStorage.setItem('kanbanActor', name);
          // a reload would open the last page again, and race with the way back to the list
          sessionStorage.removeItem('ideas:open');
        }, actor);
        await p.reload();
        await toIdeaList(p);
        await p.getByRole('tab', { name: 'List' }).click();
        await p.getByRole('button', { name: 'Exploring' }).click();
        await p.getByText('Who owns this').first().click();
        await p.getByRole('textbox', { name: 'Idea title' }).waitFor();
      };
      const owner = p.getByRole('button', { name: /^Owner:/ });
      const why = p.getByText('Only a project admin or the Owner can change this.');

      await openAs('Max Member');
      await why.waitFor();
      if (await owner.isEnabled()) throw new Error('a member is offered the Owner field');
      await p.getByTestId('project-pill').click();
      await p.getByRole('option', { name: /Side/ }).click();
      const dialog = p.getByRole('dialog', { name: 'Move this idea' });
      await dialog.getByRole('button', { name: 'Move idea' }).click();
      await dialog.getByText(/would let you change comments or log entries/).waitFor();
      await dialog.getByRole('button', { name: 'Cancel' }).click();
      if ((await api('GET', `/api/idea-tickets/${idea.id}`)).project_id !== project.id) throw new Error('the idea was moved');

      await openAs('Ada Admin');
      await owner.click();
      await p.getByRole('textbox', { name: 'Owner' }).fill('Max Member');
      await p.keyboard.press('Enter');
      await p.getByRole('button', { name: 'Owner: Max Member. Change' }).waitFor();
      if ((await api('GET', `/api/idea-tickets/${idea.id}`)).owner !== 'Max Member') throw new Error('the Owner was not saved');
      // the Owner may hand the idea on
      await openAs('Max Member');
      if (!(await owner.isEnabled())) throw new Error('the Owner is not offered the Owner field');
      if (await why.count()) throw new Error('the Owner is told they cannot change it');
      await p.evaluate(() => localStorage.removeItem('kanbanActor'));
      await p.reload();
    }, { expectConsole: true }); // the refused move
  },
};
