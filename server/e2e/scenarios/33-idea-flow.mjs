import { ensureProject, createTicket, card as card_, toIdeaList } from '../lib/ui.mjs';

// Idea Space flows beyond 08 and 21: Quick idea (details, picture, sketch, canvas, duplicate), Triage with every
// dialog and Undo, merge and undo-merge, park-many, Assign, Choose a project, the Stages board (drag), the Evidence
// tab (ticket, note, sketch), Promote (split, edits), the idea seen from its ticket, and the outcome of a shipped idea.
export default {
  name: 'Idea flow: quick idea, triage, merge, undo, park many, assign, stages, evidence, promote, outcome',
  group: 'core',
  async run(s) {
    const p = s.page;
    const nav = () => p.getByRole('complementary', { name: 'Project navigation' });
    const view = (name) => p.getByRole('tablist', { name: 'View' }).getByRole('tab', { name });
    const sections = () => p.getByRole('tablist', { name: 'Idea sections' });
    const quick = () => p.getByTestId('quick-add');
    // One call to the REST API from the page, as the UI itself does.
    const api = (method, path, body) => p.evaluate(async ([m, u, b]) => {
      const r = await fetch(u, { method: m, headers: { 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined });
      return { status: r.status, body: await r.json().catch(() => null) };
    }, [method, path, body]);
    const idea = async (id) => (await api('GET', `/api/idea-tickets/${id}`)).body;
    // a real diagram, made by the ticket step and used again by the last one
    let flow = null;
    const fail = (m) => { throw new Error(m); };
    const must = (cond, m) => { if (!cond) fail(m); };
    const mk = async (title, extra = {}) => {
      const r = await api('POST', '/api/idea-tickets', { title, project_id: await projectId('ALP'), ...extra });
      must(r.status < 300, `create ${title}: ${r.status}`);
      return r.body;
    };
    // the shortcuts work when no field has the focus; a click on "empty" space may land on a row of the list
    const blur = () => p.evaluate(() => document.activeElement?.blur());
    const toastClose = async () => {
      // a toast covers footers and stops its own timer while the pointer is over it: close every one that is open
      for (const b of await p.getByRole('button', { name: 'Close notification' }).all()) await b.click().catch(() => {});
    };
    const openSpace = async (scope) => {
      if (!(await p.getByTestId('idea-space').count())) await p.getByRole('button', { name: 'Idea Space' }).click();
      await p.getByTestId('idea-space').waitFor();
      if (await p.getByTestId('triage').count()) await p.getByTestId('triage-back').click();
      if (await p.getByTestId('idea-page').count()) await p.getByRole('button', { name: 'Back to Idea Space' }).click();
      await view('List').click();
      if (scope) {
        await p.getByTestId('idea-switcher').click();
        await p.getByRole('menuitemradio', { name: new RegExp(`^${scope}`) }).click();
      }
    };
    const filter = async (name) => { await p.getByRole('button', { name: new RegExp(`^${name}`) }).first().click(); };
    const dateIn = (days) => { const d = new Date(); d.setDate(d.getDate() + days); return d.toISOString().slice(0, 10); };
    // the day as the app writes it: "31 Dec", with the year when it is another one
    const shown = (days) => {
      const d = new Date(`${dateIn(days)}T00:00:00Z`);
      const year = d.getUTCFullYear() === new Date().getUTCFullYear() ? undefined : 'numeric';
      return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year, timeZone: 'UTC' });
    };
    const inbox = () => p.getByRole('complementary', { name: 'Inbox' });
    const focus = () => p.getByRole('region', { name: 'Idea in focus' });
    const pick = async (title) => {
      await inbox().getByRole('button', { name: new RegExp(`^${title}\\s+(?:Similar\\s+)?(?:No project\\s+)?(You|from|just|\\d)`) }).click();
      await focus().getByRole('heading', { name: title, exact: true }).waitFor();
    };
    const dialog = (name) => p.getByRole('dialog', { name });
    const projectId = async (prefix) => (await api('GET', '/projects')).body.find((x) => x.prefix === prefix).id;
    const reload = async () => {
      await p.reload();
      await p.getByRole('complementary', { name: 'Project navigation' }).waitFor({ timeout: 20000 });
      await toIdeaList(p);
    };
    const col = (stage) => p.getByTestId(`stage-col-${stage}`);
    const card = (id) => p.getByTestId(`idea-card-${id}`);
    const drag = async (id, stage) => { await card(id).dragTo(col(stage)); };
    const stageOf = async (id) => (await idea(id)).stage;
    const waitStage = (id, stage) => p.waitForFunction(async ([i, st]) => (await (await fetch(`/api/idea-tickets/${i}`)).json()).stage === st, [id, stage]);
    const row = (id) => p.getByTestId(`idea-row-${id}`);

    await s.step('set up: projects Alpha and Beta, the Idea Space is empty', async () => {
      await ensureProject(s);
      await nav().getByRole('button', { name: 'New Project' }).click();
      await p.getByPlaceholder('Project name').fill('Beta Project');
      await p.getByPlaceholder('Prefix (e.g. PROJ)').fill('bet');
      await p.getByRole('button', { name: 'Create', exact: true }).click();
      await nav().getByRole('button', { name: 'Beta Project BET' }).waitFor();
      await nav().getByRole('button', { name: 'Alpha ALP' }).click();
      await p.getByRole('heading', { name: 'Alpha', level: 1 }).waitFor();
      await p.getByRole('button', { name: 'Idea Space' }).click();
      await p.getByRole('heading', { name: 'No ideas here yet' }).waitFor();
    });

    // ---- Quick idea
    await s.step('Quick idea: "Details" opens a field with the Markdown hint; the idea keeps its details', async () => {
      await p.getByTestId('new-idea').click();
      await quick().waitFor();
      must(!(await quick().getByRole('textbox', { name: 'Details' }).count()) && !(await quick().locator('textarea').count()), 'details should start closed');
      await quick().getByRole('textbox', { name: 'Idea title' }).fill('Offline mode for the board');
      await quick().getByRole('button', { name: 'Paste a picture' }).click();
      await quick().getByRole('button', { name: 'Details', exact: true }).click();
      const box = quick().locator('textarea');
      await box.waitFor();
      must((await box.getAttribute('placeholder')) === 'Markdown. Paste a screenshot with Ctrl+V.', 'the Markdown hint is missing');
      await quick().getByRole('button', { name: 'Details', exact: true }).waitFor({ state: 'detached' });
      await box.fill('Work on a train without signal.\n\n- queue edits\n- sync later');
      await quick().getByRole('button', { name: 'Add to Inbox' }).click();
      await p.getByText('Added IDEA-1 to the Inbox').waitFor();
      const i = await idea('IDEA-1');
      must(i.stage === 'inbox' && /queue edits/.test(i.description || i.body), 'details not saved: ' + JSON.stringify(i.description));
      must(i.project_id, 'the idea should start in the project you are in: ' + JSON.stringify(i));
      await toastClose();
    });
    await s.step('Quick idea: a similar idea shows "Add to it instead", which adds a comment and a +1', async () => {
      await p.getByTestId('new-idea').click();
      await quick().waitFor();
      await quick().getByRole('textbox', { name: 'Idea title' }).fill('Offline mode for the board');
      const hint = quick().getByRole('status');
      await hint.getByText(/Looks like/).waitFor();
      await hint.getByText(/Offline mode for the board/).waitFor();
      await hint.getByRole('button', { name: 'Add to it instead' }).click();
      await p.getByText('Added to IDEA-1').waitFor();
      await quick().waitFor({ state: 'detached' });
      const c = (await api('GET', '/api/idea-tickets/IDEA-1/comments')).body;
      must(c.length === 1 && /Offline mode for the board/.test(c[0].body), 'the text should be a comment: ' + JSON.stringify(c));
      must((await idea('IDEA-1')).voters.length === 1, 'the +1 is missing');
      must((await api('GET', '/api/idea-tickets/space?scope=all')).body.length === 1, 'no second idea may be created');
      await toastClose();
    });

    await s.step('Quick idea: "Start a sketch" draws in the editor and shows the sketch; the idea owns it and its source is a picture', async () => {
      await p.getByTestId('new-idea').click();
      await quick().getByRole('textbox', { name: 'Idea title' }).fill('Sketch of the sync screen');
      await quick().getByRole('button', { name: 'Start a sketch' }).click();
      await p.getByRole('button', { name: 'Start drawing' }).click();
      const cv = p.locator('[data-testid="sketch-editor"] canvas').first();
      await cv.waitFor();
      const bb = await cv.boundingBox();
      await p.mouse.move(bb.x + 120, bb.y + 140);
      await p.mouse.down();
      await p.mouse.move(bb.x + 320, bb.y + 240, { steps: 10 });
      await p.mouse.move(bb.x + 220, bb.y + 340, { steps: 10 });
      await p.mouse.up();
      const ed = p.getByTestId('sketch-editor');
      await ed.getByRole('textbox', { name: 'Name of the sketch' }).fill('Sync screen');
      await ed.getByRole('button', { name: 'Done' }).click();
      await ed.waitFor({ state: 'detached' });
      await quick().getByRole('img', { name: 'Sync screen' }).waitFor();
      await quick().getByRole('button', { name: 'Add to Inbox' }).click();
      await p.getByText(/Added IDEA-2 to the Inbox/).waitFor();
      const i = await idea('IDEA-2');
      must(i.source === 'picture', 'source should be picture, got ' + i.source);
      const sk = /sketch:(sk_[0-9a-f]{8})/.exec(i.description)?.[1];
      must(sk, 'the sketch is not in the idea');
      const owned = (await api('GET', `/sketches/${sk}`)).body;
      must(JSON.stringify(owned).includes('IDEA-2'), 'the sketch should belong to IDEA-2: ' + JSON.stringify(owned).slice(0, 300));
      await toastClose();
    });
    await s.step('Quick idea: "Canvas" makes a board that comes with the idea', async () => {
      await p.getByTestId('new-idea').click();
      await quick().getByRole('textbox', { name: 'Idea title' }).fill('Canvas of the sharing flow');
      await quick().getByRole('button', { name: 'Paste a picture' }).click();
      await quick().getByTestId('quick-add-canvas').click();
      await p.getByPlaceholder('Login redesign').fill('Share flow');
      await p.getByRole('button', { name: 'Create canvas' }).click();
      const cv = p.getByRole('dialog', { name: 'Canvas Share flow' });
      await cv.waitFor();
      await cv.getByRole('button', { name: 'Done' }).click();
      await cv.waitFor({ state: 'detached' });
      await quick().getByTestId('quick-add-preview').getByText('Canvas: Share flow').waitFor();
      await quick().getByRole('button', { name: 'Add to Inbox' }).click();
      await p.getByText(/Added IDEA-3 to the Inbox/).waitFor();
      const i = await idea('IDEA-3');
      must(i.source === 'picture' && /canvas:cv_/.test(i.description), 'canvas idea: ' + i.source);
      await toastClose();
    });
    await s.step('Quick idea: a pasted picture shows, and is stored with the idea', async () => {
      await p.getByTestId('new-idea').click();
      await quick().getByRole('textbox', { name: 'Idea title' }).fill('Screenshot of the slow board');
      const box = quick().getByRole('textbox', { name: 'Idea title' });
      await box.evaluate(async (el) => {
        const c = document.createElement('canvas');
        c.width = 8; c.height = 8;
        const g = c.getContext('2d'); g.fillStyle = '#c33'; g.fillRect(0, 0, 8, 8);
        const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
        const dt = new DataTransfer();
        dt.items.add(new File([blob], 'slow.png', { type: 'image/png' }));
        el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
      });
      await quick().getByRole('img', { name: 'slow.png' }).waitFor();
      await quick().getByRole('button', { name: 'Add to Inbox' }).click();
      await p.getByText(/Added IDEA-4 to the Inbox/).waitFor();
      const i = await idea('IDEA-4');
      must(i.source === 'picture' && /!\[/.test(i.description), 'picture idea: ' + i.source + ' ' + i.description);
      await toastClose();
    });

    // ---- Triage
    await s.step('more ideas for the Inbox: one without a project, one close to the first', async () => {
      await mk('Dark theme for the editor', { project_id: null });
      await mk('Weekly digest email of what changed');
      await mk('Offline mode for the board app');
      // ideas made by a direct call are not announced to this page: reload to read them
      await reload();
      await openSpace('All projects');
      await p.getByTestId('inbox-button').click();
      await p.getByRole('heading', { name: 'Triage' }).waitFor();
      await inbox().getByText('7 to sort').waitFor();
    });
    await s.step('Triage: all of a drawing shows, not only its top', async () => {
      await p.getByRole('complementary', { name: 'Inbox' }).getByText('Sketch of the sync screen').click();
      const img = p.getByTestId('focus-body').getByRole('img', { name: 'Sync screen' });
      await img.evaluate((el) => el.complete || new Promise((r) => el.addEventListener('load', r, { once: true })));
      // a short window too: the column scrolls, the card does not shrink
      const size = p.viewportSize();
      await p.setViewportSize({ width: size.width, height: 560 });
      const cut = await img.evaluate((el) => {
        const box = el.closest('[data-testid="focus-body"]');
        return box.scrollHeight - box.clientHeight;
      });
      await p.setViewportSize(size);
      must(cut <= 0, `${cut} px of the drawing's card are cut off`);
    });
    await s.step('Triage: a possible duplicate is named; the merge dialog finds the target by search', async () => {
      await pick('Offline mode for the board app');
      // two ideas carry this title (IDEA-1 and the new IDEA-7): the focus is the newest
      const dup = p.getByTestId('duplicate');
      await dup.getByText(/Possible duplicate · \d+% similar/).waitFor();
      await p.getByTestId('decide-merge').click();
      const d = dialog('Merge into another idea');
      await d.waitFor();
      await d.getByRole('textbox', { name: 'Search ideas' }).fill('nothing is called this');
      await d.getByText('No idea found.').waitFor();
      must(await d.getByRole('button', { name: 'Merge', exact: true }).isDisabled(), 'Merge needs a target');
      await d.getByRole('textbox', { name: 'Search ideas' }).fill('Offline');
      const choices = d.getByRole('radiogroup', { name: 'Idea to merge into' }).getByRole('radio');
      await choices.first().waitFor();
      await choices.filter({ hasText: /Offline mode for the board(?! app)/ }).first().click();
      await d.getByRole('button', { name: 'Merge', exact: true }).click();
      await p.getByText('Merged “Offline mode for the board app” into “Offline mode for the board”').waitFor();
      const merged = (await api('GET', '/api/idea-tickets/IDEA-7')).body;
      must(merged.stage === 'archived' && merged.merged_into_id === 'IDEA-1', 'IDEA-7 should be merged into IDEA-1: ' + merged.stage + ' ' + merged.merged_into_id);
    });
    await s.step('Undo merge undoes the merge: the idea is back in the Inbox', async () => {
      await p.getByTestId('undo-strips').getByRole('button', { name: 'Undo merge' }).click();
      await inbox().getByText(/\d+ to sort/).waitFor();
      await p.waitForFunction(async () => (await (await fetch('/api/idea-tickets/IDEA-7')).json()).stage === 'inbox');
      const back = await idea('IDEA-7');
      must(!back.merged_into_id, 'merged_into_id should be cleared');
      await toastClose();
    });
    await s.step('Triage: Archive IDEA-7 as "Already exists", with a note; Z undoes it', async () => {
      await pick('Offline mode for the board app');
      await p.getByTestId('decide-archive').click();
      const d = dialog('Archive this idea');
      must(await d.getByRole('radio', { name: 'Already exists' }).isChecked(), 'the first reason is picked');
      await d.getByRole('textbox').fill('Same as IDEA-1');
      await d.getByRole('button', { name: 'Archive', exact: true }).click();
      await p.getByText('Archived “Offline mode for the board app”').waitFor();
      let i = await idea('IDEA-7');
      must(i.stage === 'archived' && i.archive_reason === 'already_exists' && i.archive_note === 'Same as IDEA-1', 'archive: ' + JSON.stringify([i.stage, i.archive_reason, i.archive_note]));
      await toastClose();
      await p.getByRole('region', { name: 'Idea in focus' }).click({ position: { x: 5, y: 5 } });
      await p.keyboard.press('z');
      await p.getByText('Archive undone: “Offline mode for the board app” is back').waitFor();
      await p.waitForFunction(async () => (await (await fetch('/api/idea-tickets/IDEA-7')).json()).stage === 'inbox');
      i = await idea('IDEA-7');
      must(!i.archive_reason, 'the reason should be cleared after undo');
      await toastClose();
    });
    await s.step('Triage: Park with "Next week", then Undo under the list; park again with a picked date', async () => {
      await pick('Weekly digest email of what changed');
      await p.getByTestId('decide-park').click();
      let d = dialog('Park this idea');
      await d.getByRole('button', { name: 'Next week' }).click();
      await d.getByRole('textbox', { name: 'Note (optional)' }).fill('After the release');
      await d.getByRole('button', { name: 'Park', exact: true }).click();
      await p.getByText(`Parked “Weekly digest email of what changed” until ${shown(7)}`).waitFor();
      let i = await idea('IDEA-6');
      must(i.stage === 'parked' && String(i.park_until).startsWith(dateIn(7)), 'park: ' + i.stage + ' ' + i.park_until);
      await p.getByTestId('undo-strips').getByRole('button', { name: 'Undo', exact: true }).click();
      await p.waitForFunction(async () => (await (await fetch('/api/idea-tickets/IDEA-6')).json()).stage === 'inbox');
      await toastClose();
      await pick('Weekly digest email of what changed');
      await p.getByTestId('decide-park').click();
      d = dialog('Park this idea');
      await d.getByTestId('park-pick-date').click();
      await d.getByLabel('Pick a date').fill(dateIn(45));
      await d.getByRole('button', { name: 'Park', exact: true }).click();
      await p.getByText(`Parked “Weekly digest email of what changed” until ${shown(45)}`).waitFor();
      i = await idea('IDEA-6');
      must(i.stage === 'parked' && String(i.park_until).startsWith(dateIn(45)), 'park: ' + i.stage + ' ' + i.park_until);
      await toastClose();
    });
    await s.step('Triage: Keep with another project and a tag; the idea moves to Exploring there', async () => {
      await pick('Sketch of the sync screen');
      await p.getByTestId('decide-keep').click();
      const d = dialog('Keep this idea');
      await d.getByLabel('Project', { exact: true }).selectOption({ label: 'Beta Project' });
      await d.getByRole('button', { name: '+ tag' }).click();
      await d.getByRole('textbox', { name: 'Add a tag' }).fill('sync');
      await d.getByRole('textbox', { name: 'Add a tag' }).press('Enter');
      await d.getByRole('button', { name: 'Keep', exact: true }).click();
      await p.getByText(/^Kept “Sketch of the sync screen”/).waitFor();
      const i = await idea('IDEA-2');
      must(i.stage === 'exploring' && i.project_id === (await projectId('BET')) && i.tags.includes('sync'), 'keep: ' + JSON.stringify([i.stage, i.project_id, i.tags]));
      await toastClose();
    });
    await s.step('Triage: keep the rest by the K key; the two without a project stay without one', async () => {
      for (const title of ['Dark theme for the editor', 'Canvas of the sharing flow', 'Screenshot of the slow board', 'Offline mode for the board app', 'Offline mode for the board']) {
        await pick(title);
        await p.getByRole('heading', { name: 'Triage' }).click();
        await p.keyboard.press('k');
        const d = dialog('Keep this idea');
        await d.waitFor();
        await d.getByRole('button', { name: 'Keep', exact: true }).click();
        await d.waitFor({ state: 'detached' });
        await toastClose();
      }
      await p.getByTestId('inbox-empty').waitFor();
      await p.getByTestId('inbox-empty').getByText(/You sorted \d+ ideas this week: .*kept/).waitFor();
      const all = (await api('GET', '/api/idea-tickets/space?scope=all')).body;
      must(all.filter((x) => x.stage === 'exploring').length === 6, 'six ideas should be exploring: ' + all.map((x) => x.id + x.stage));
    });

    await s.step('Triage: ideas waiting more than 14 days: "Park all for a month" parks them in one call', async () => {
      await mk('Old idea about export');
      await mk('Old idea about import');
      // the page runs 20 days ahead of the server, so what was just made has been waiting for three weeks
      // (the clock belongs to a browser context, so this page gets a context of its own)
      const ctx = await s.browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US', timezoneId: 'UTC' });
      ctx.setDefaultTimeout(8000);
      const q = await ctx.newPage();
      try {
        await q.clock.setFixedTime(new Date(Date.now() + 20 * 86400000));
        await q.goto(s.server.base);
        await q.getByRole('button', { name: 'Idea Space' }).click();
        await q.getByTestId('idea-space').waitFor();
        await q.getByTestId('inbox-button').click();
        const banner = q.getByRole('status').filter({ hasText: /have been waiting more than 14 days/ });
        await banner.getByText('2 ideas').waitFor();
        const calls = [];
        q.on('request', (r) => { if (/park-many/.test(r.url())) calls.push(r.postData()); });
        await banner.getByRole('button', { name: 'Park all for a month' }).click();
        await q.getByText('Parked 2 ideas for a month').waitFor();
        must(calls.length === 1 && /Old idea|IDEA-/.test(calls[0] || '') && /park_until/.test(calls[0]), 'one park-many call expected: ' + JSON.stringify(calls));
        await q.getByTestId('inbox-empty').waitFor();
      } finally { await ctx.close(); }
      const all = (await api('GET', '/api/idea-tickets/space?scope=all&stage=parked')).body;
      const old = all.filter((x) => /^Old idea/.test(x.title));
      must(old.length === 2 && old.every((x) => x.stage === 'parked' && x.park_until), 'both old ideas should be parked: ' + JSON.stringify(old.map((x) => [x.id, x.stage, x.park_until])));
    });

    // ---- the list, the idea page
    await s.step('List, All projects: "Assign" puts an idea without a project into one', async () => {
      const i = await mk('Billing by seat', { project_id: null });
      must((await api('POST', `/api/idea-tickets/${i.id}/stage`, { to: 'exploring', via: 'Keep' })).status < 300, 'move to Exploring');
      await reload();
      await openSpace('All projects');
      await filter('Exploring');
      const r = row(i.id);
      await r.waitFor();
      await r.getByRole('button', { name: 'Assign' }).click();
      // the arrow keys only look for a project: nothing moves before Enter or Move
      const menu = r.getByLabel('Project', { exact: true });
      await menu.press('ArrowDown');
      await r.getByRole('button', { name: 'Move', exact: true }).waitFor();
      must((await idea(i.id)).project_id === null, 'an arrow key must not move the idea');
      await menu.press('Escape');
      await r.getByRole('button', { name: 'Assign' }).click();
      await r.getByLabel('Project', { exact: true }).selectOption({ label: 'Beta Project (BET)' });
      await r.getByText('Beta Project', { exact: true }).waitFor();
      await r.getByRole('button', { name: 'Assign' }).waitFor({ state: 'detached' });
      must((await idea(i.id)).project_id === (await projectId('BET')), 'the idea should be in Beta now');
      // the one that is already in a project has no Assign
      await row('IDEA-1').getByText('Alpha', { exact: true }).waitFor();
      must(!(await row('IDEA-1').getByRole('button', { name: 'Assign' }).count()), 'Assign only for ideas without a project');
      // the other one without a project still offers it
      await row('IDEA-5').getByRole('button', { name: 'Assign' }).waitFor();
      // and so does the list of the ideas without a project
      await openSpace('No project');
      await row('IDEA-5').getByText('No project', { exact: true }).waitFor();
      await row('IDEA-5').getByRole('button', { name: 'Assign' }).waitFor();
      await openSpace('All projects');
    });
    await s.step('a project in the sidebar leaves the Idea Space, which opens again on that project', async () => {
      const project = (prefix) => nav().getByTitle(new RegExp(`\\(${prefix}\\)$`));
      const scope = p.getByTestId('idea-switcher');
      await project('BET').click();
      await p.getByTestId('idea-space').waitFor({ state: 'detached' });
      await p.getByRole('button', { name: 'Idea Space' }).click();
      await scope.getByText('Beta Project', { exact: true }).waitFor();
      await openSpace('Alpha');
      await project('BET').click();
      await p.getByTestId('idea-space').waitFor({ state: 'detached' });
      await p.getByRole('button', { name: 'Idea Space' }).click();
      await scope.getByText('Beta Project', { exact: true }).waitFor();
      await project('ALP').click();
      await p.getByRole('button', { name: 'Idea Space' }).click();
      await scope.getByText('Alpha', { exact: true }).waitFor();
      await openSpace('All projects');
    });
    await s.step('idea page: "Choose a project" for an idea that is in none', async () => {
      await openSpace('No project');
      await filter('Exploring');
      await row('IDEA-5').click();
      await p.getByRole('textbox', { name: 'Idea title' }).waitFor();
      await p.getByText('This idea is not in a project').waitFor();
      await p.getByText('Choose a project, then promote.').waitFor();
      await p.getByRole('button', { name: 'Choose a project', exact: true }).click();
      const d = dialog('Choose a project');
      await d.getByRole('combobox', { name: 'Project' }).selectOption({ label: 'Alpha (ALP)' });
      must((await idea('IDEA-5')).project_id === null, 'nothing is assigned before Choose');
      await d.getByRole('button', { name: 'Choose', exact: true }).click();
      await d.waitFor({ state: 'detached' });
      await p.getByText('This idea is not in a project').waitFor({ state: 'detached' });
      must((await idea('IDEA-5')).project_id === (await projectId('ALP')), 'IDEA-5 should be in Alpha');
      await p.getByText(/Promote creates one in Alpha/).waitFor();
    });
    await s.step('idea page: "Merge into another idea…" from More actions, then Undo from the toast', async () => {
      await p.getByRole('button', { name: 'Back to Idea Space' }).click();
      await openSpace('Alpha');
      await filter('Exploring');
      await row('IDEA-7').click();
      await p.getByRole('textbox', { name: 'Idea title' }).waitFor();
      await p.getByRole('button', { name: 'More actions' }).click();
      await p.getByRole('menuitem', { name: 'Merge into another idea…' }).click();
      const d = dialog('Merge into another idea');
      await d.getByRole('textbox', { name: 'Search ideas' }).fill('Offline');
      const choices = d.getByRole('radiogroup', { name: 'Idea to merge into' }).getByRole('radio');
      await choices.filter({ hasText: /Offline mode for the board(?! app)/ }).first().click();
      await d.getByRole('button', { name: 'Merge', exact: true }).click();
      await p.getByText('Merged “Offline mode for the board app” into “Offline mode for the board”').waitFor();
      let i = await idea('IDEA-7');
      must(i.stage === 'archived' && i.merged_into_id === 'IDEA-1', 'merge from the page: ' + i.stage + ' ' + i.merged_into_id);
      await p.getByText('merged into', { exact: true }).waitFor();
      must((await idea('IDEA-1')).voters.length >= 1, 'merging counts as a +1');
      await p.getByRole('alert').filter({ hasText: /^Merged/ }).getByRole('button', { name: 'Undo' }).click();
      await p.waitForFunction(async () => (await (await fetch('/api/idea-tickets/IDEA-7')).json()).stage === 'exploring');
      i = await idea('IDEA-7');
      must(!i.merged_into_id, 'undo-merge clears merged_into_id');
      await p.getByText('merged into', { exact: true }).waitFor({ state: 'detached' });
      await toastClose();
    });

    // ---- the Stages board
    await s.step('Stages: the columns hold the ideas by stage; drag to Parked opens the Park dialog, Undo brings it back', async () => {
      await p.getByRole('button', { name: 'Back to Idea Space' }).click().catch(() => {});
      await openSpace('Alpha');
      await view('Stages').click();
      await p.getByRole('list', { name: 'Stages' }).waitFor();
      await col('exploring').getByTestId('idea-card-IDEA-3').waitFor();
      await col('parked').getByTestId('idea-card-IDEA-6').waitFor();
      await col('building').getByText('Promoted. Follows the ticket.').waitFor();
      must(!(await col('building').getByText('Drop an idea here').count()), 'Building cannot take a dropped idea by hand');
      await drag('IDEA-3', 'parked');
      const d = dialog('Park this idea');
      await d.waitFor();
      await d.getByRole('button', { name: 'In a month' }).click();
      await d.getByRole('button', { name: 'Park', exact: true }).click();
      await col('parked').getByTestId('idea-card-IDEA-3').waitFor();
      { const pu = String((await idea('IDEA-3')).park_until); must(pu.startsWith(dateIn(30)), 'parked for a month: ' + pu + ' vs ' + dateIn(30)); }
      await col('parked').getByTestId('idea-card-IDEA-3').getByText(/^Back /).waitFor();
      await p.getByRole('alert').filter({ hasText: /^Parked/ }).getByRole('button', { name: 'Undo' }).click();
      await col('exploring').getByTestId('idea-card-IDEA-3').waitFor();
      must((await stageOf('IDEA-3')) === 'exploring', 'Undo moves it back');
      await toastClose();
    });
    await s.step('Stages: Building and Shipped refuse a drop; Shipped says why', async () => {
      await drag('IDEA-3', 'shipped');
      await p.getByText('Shipped follows the ticket').waitFor();
      must((await stageOf('IDEA-3')) === 'exploring', 'still exploring');
      await toastClose();
      // Building is reached by Promote: the dialog opens, nothing is created until Create
      await drag('IDEA-3', 'building');
      const d = dialog('Promote to ticket');
      await d.waitFor();
      await d.getByRole('button', { name: 'Cancel' }).click();
      await d.waitFor({ state: 'detached' });
      must((await stageOf('IDEA-3')) === 'exploring', 'Cancel keeps it');
    });
    await s.step('Stages: a parked idea dropped on Exploring comes back at once', async () => {
      await drag('IDEA-6', 'exploring');
      await col('exploring').getByTestId('idea-card-IDEA-6').waitFor();
      must((await stageOf('IDEA-6')) === 'exploring', 'IDEA-6 exploring');
      await p.getByText('Moved “Weekly digest email of what changed” to Exploring').waitFor();
      await toastClose();
    });
    await s.step('Stages: a move to Ready with an open high-impact assumption asks first; Cancel, then Move anyway, then Undo', async () => {
      const a = await api('POST', '/api/idea-tickets/IDEA-4/assumption-records', { text: 'The picture really is slow', impact: 'high' });
      must(a.status < 300, 'assumption: ' + a.status);
      await reload();
      await openSpace('Alpha');
      await view('Stages').click();
      await card('IDEA-4').waitFor();
      await drag('IDEA-4', 'ready');
      const d = dialog('Move without the checks');
      await d.getByText(/Not every high-impact assumption/).waitFor();
      await d.getByRole('button', { name: 'Cancel' }).click();
      await d.waitFor({ state: 'detached' });
      must((await stageOf('IDEA-4')) === 'exploring', 'Cancel keeps it exploring');
      await drag('IDEA-4', 'ready');
      await d.getByRole('button', { name: 'Move anyway' }).click();
      await col('ready').getByTestId('idea-card-IDEA-4').waitFor();
      must((await stageOf('IDEA-4')) === 'ready', 'forced to ready');
      const log = (await api('GET', '/api/idea-tickets/IDEA-4/activity')).body;
      must(JSON.stringify(log).includes('exploring → ready without the checks'), 'the move is recorded in the history: ' + JSON.stringify(log).slice(0, 600));
      await p.getByRole('alert').filter({ hasText: /to Ready/ }).getByRole('button', { name: 'Undo' }).click();
      await col('exploring').getByTestId('idea-card-IDEA-4').waitFor();
      must((await stageOf('IDEA-4')) === 'exploring', 'Undo of a move');
      await toastClose();
    }, { expectConsole: true }); // the first move is refused (409): the idea has an open high-impact assumption

    // ---- evidence
    await s.step('Evidence: a ticket as evidence for an assumption', async () => {
      // the Idea Space entry of the sidebar toggles: a second click goes back to the board
      await p.getByRole('button', { name: 'Idea Space' }).click();
      await p.getByRole('heading', { name: 'Alpha', level: 1 }).waitFor();
      await createTicket(s, { title: 'Measure the board load time' });
      await p.getByRole('button', { name: 'Idea Space' }).click();
      await p.getByTestId('idea-space').waitFor();
      if (await p.getByTestId('idea-page').count()) await p.getByRole('button', { name: 'Back to Idea Space' }).click();
      await view('List').click();
      await filter('Exploring');
      await row('IDEA-4').click();
      await p.getByRole('textbox', { name: 'Idea title' }).waitFor();
      await sections().getByRole('tab', { name: /^Evidence/ }).click();
      const tab = p.getByTestId('evidence-tab');
      // the screenshot pasted in Quick idea is evidence already, although no assumption uses it
      await tab.getByRole('link', { name: 'slow.png' }).waitFor();
      await tab.getByText(/not used by an assumption yet/).waitFor();
      await tab.getByRole('button', { name: 'Add comment, file, link or sketch' }).click();
      const form = tab.getByTestId('evidence-form');
      // one assumption only: it is chosen for you, there are no checkboxes
      must(!(await form.getByRole('checkbox').count()), 'a single assumption needs no checkbox');
      await form.getByRole('button', { name: 'Ticket', exact: true }).click();
      await form.getByRole('searchbox', { name: 'Find a ticket' }).fill('board load');
      await form.getByRole('button', { name: /ALP-1/ }).click();
      const item = tab.getByRole('list', { name: 'Evidence' }).getByRole('listitem').filter({ hasText: 'ALP-1 Measure the board load time' });
      await item.getByText(/Ticket · used by 1 assumption/).waitFor();
      await item.getByRole('button', { name: 'used by 1 assumption' }).click();
      await item.getByText('Supports: the picture really is slow').waitFor();
      const ev = (await api('GET', '/api/idea-tickets/IDEA-4/evidence')).body;
      must(ev.length === 1 && ev[0].kind === 'ticket' && ev[0].ref === 'ALP-1', 'ticket evidence: ' + JSON.stringify(ev));
      await sections().getByRole('tab', { name: /^Evidence 2/ }).waitFor();
    });
    await s.step('Evidence: a note, then "Draw a sketch" adds a sketch as evidence; the picture of the page is used with one click', async () => {
      const tab = p.getByTestId('evidence-tab');
      const form = tab.getByTestId('evidence-form');
      const add = tab.getByRole('button', { name: 'Add comment, file, link or sketch' });
      await add.click();
      await form.getByRole('button', { name: 'Note', exact: true }).click();
      must(!(await form.getByRole('button', { name: 'Draw a sketch' }).count()), 'Draw a sketch is for the Sketch kind');
      await form.getByRole('textbox', { name: 'Note' }).fill('Support says the board takes ten seconds');
      await form.getByRole('button', { name: 'Add', exact: true }).click();
      await tab.getByRole('listitem').filter({ hasText: 'Support says the board takes ten seconds' }).getByText(/Note · used by 1 assumption/).waitFor();
      await add.click();
      await form.getByRole('button', { name: 'Sketch', exact: true }).click();
      await form.getByRole('button', { name: 'Draw a sketch' }).click();
      await p.getByRole('button', { name: 'Start drawing' }).click();
      const cv = p.locator('[data-testid="sketch-editor"] canvas').first();
      await cv.waitFor();
      const bb = await cv.boundingBox();
      await p.mouse.move(bb.x + 100, bb.y + 120);
      await p.mouse.down();
      await p.mouse.move(bb.x + 300, bb.y + 200, { steps: 10 });
      await p.mouse.up();
      const ed = p.getByTestId('sketch-editor');
      await ed.getByRole('textbox', { name: 'Name of the sketch' }).fill('Slow board timeline');
      await ed.getByRole('button', { name: 'Done' }).click();
      await ed.waitFor({ state: 'detached' });
      const drawn = tab.getByRole('listitem').filter({ hasText: 'Slow board timeline' });
      await drawn.getByText(/Sketch · used by 1 assumption/).waitFor();
      // its name opens the drawing
      await drawn.getByRole('button', { name: 'Slow board timeline', exact: true }).click();
      // the keys work once the drawing is loaded, which its tools show
      await ed.getByTestId('sketch-done').waitFor();
      await p.keyboard.press('Escape');
      await ed.waitFor({ state: 'detached' });
      const ev = (await api('GET', '/api/idea-tickets/IDEA-4/evidence')).body;
      must(ev.length === 3 && ev.some((e) => e.kind === 'sketch' && /sketch:sk_/.test(e.ref)), 'sketch evidence: ' + JSON.stringify(ev.map((e) => e.kind)));
      await sections().getByRole('tab', { name: /^Evidence 4/ }).waitFor();
      const shot = tab.getByRole('listitem').filter({ hasText: 'slow.png' });
      await shot.getByRole('button', { name: 'Use as evidence' }).click();
      await p.getByRole('option', { name: 'the picture really is slow' }).click();
      await shot.getByText(/Picture · used by 1 assumption/).waitFor();
      await sections().getByRole('tab', { name: /^Evidence 4/ }).waitFor();
    });

    // ---- Promote
    await s.step('Promote from the idea page: carried items, the not-fully-tested check, one ticket with two sub-tickets', async () => {
      await p.getByRole('tab', { name: 'Page', exact: true }).click().catch(() => {});
      // the AI of this step is a stand-in answer; 34 drives the real route with the fake CLI
      await p.route('**/api/idea-ai/status*', s.guard(async (r) => {
        const res = await r.fetch();
        await r.fulfill({ response: res, json: { ...(await res.json()), state: 'on', member: 'Idea AI' } });
      }));
      await p.route('**/api/idea-ai/prepare-ticket', (r) => r.fulfill({ json: {
        title: '', description: '', acceptance_criteria: [], sub_tickets: ['Profile the board', 'Cache the images'], member: 'Idea AI',
      } }));
      // a file of the idea's workspace as evidence, by the address the app serves it at (as the API or MCP adds one)
      await p.request.post(`${s.server.base}/tickets/IDEA-4/workspace/files`, {
        multipart: { file: { name: 'notes-ALP-9.md', mimeType: 'text/markdown', buffer: Buffer.from('notes') } },
      });
      const kept = await api('POST', '/api/idea-tickets/IDEA-4/evidence', { assumption_ids: [(await idea('IDEA-4')).assumptions[0].id],
        kind: 'file', ref: '/tickets/IDEA-4/workspace/file?path=notes-ALP-9.md', title: 'Notes' });
      must(kept.status === 201, 'workspace evidence: ' + kept.status);
      await p.getByTestId('promote').click();
      const d = dialog('Promote to ticket');
      await d.waitFor();
      await d.getByText('What comes with it').waitFor();
      await d.getByText('Evidence: files, links, pictures').waitFor();
      await d.getByText('Attachments and links').waitFor();
      // what is still to check is part of the preview
      await d.getByTestId('description-preview').getByTestId('still-to-check').getByText('The picture really is slow').waitFor();
      // not fully tested: Create stays off until the box is ticked
      const create = d.getByTestId('create-ticket');
      await d.getByTestId('not-ready').getByText('Not fully tested').waitFor();
      await d.getByTestId('not-ready').getByText(/1 high-impact assumption is not validated yet \(1 testing\)|1 high-impact assumption is not validated yet \(1 untested\)/).waitFor();
      // "Test them first" goes to the assumptions, and nothing is created
      await d.getByRole('button', { name: 'Test them first' }).click();
      await d.waitFor({ state: 'detached' });
      await sections().getByRole('tab', { name: /^Assumptions/, selected: true }).waitFor();
      await p.getByRole('tab', { name: 'Page', exact: true }).click();
      await p.getByTestId('promote').click();
      await d.waitFor();
      must(await create.isDisabled(), 'Create ticket should wait for the acknowledgement');
      await d.getByText('Tick this to turn on Create ticket.').waitFor();
      await d.getByRole('button', { name: 'Ticket with sub-tickets' }).click();
      must(await create.isDisabled(), 'a split needs a sub-ticket title');
      // one empty row until the AI suggests a split
      must((await d.getByRole('textbox', { name: /^Sub-ticket \d/ }).count()) === 1, 'one empty row');
      await d.getByTestId('draft-with-ai').click();
      await d.getByText('Drafted by Idea AI. Edit what you want before Create.').waitFor();
      must((await d.getByRole('textbox', { name: 'Sub-ticket 1' }).inputValue()) === 'Profile the board', 'suggested split 1');
      must((await d.getByRole('textbox', { name: 'Sub-ticket 2' }).inputValue()) === 'Cache the images', 'suggested split 2');
      // a removed row leaves the keyboard in the dialog
      await d.getByRole('button', { name: '+ Add a sub-ticket' }).click();
      await d.getByRole('button', { name: 'Remove sub-ticket 3' }).press('Enter');
      await p.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Sub-ticket 2');
      await d.getByRole('textbox', { name: 'Ticket title' }).fill('Make the board fast');
      await d.locator('.is-promote-row select').nth(0).selectOption('bug');
      await d.locator('.is-promote-row select').nth(1).selectOption('high');
      await d.locator('.is-promote-row select').nth(2).selectOption('todo');
      // the box opens the editor from its edge and from its words; the keyboard reaches it too
      const desc = d.getByRole('textbox', { name: 'Ticket description' });
      // the words let the pointer through to the button under them, so the click is the mouse's, not the element's
      const words = await d.getByTestId('description-preview').getByText('The picture really is slow').boundingBox();
      await p.mouse.click(words.x + words.width / 2, words.y + words.height / 2);
      await desc.waitFor();
      await d.getByTestId('description-done').click();
      await d.getByRole('button', { name: 'Ticket description: click to edit' }).press('Enter');
      await desc.waitFor();
      await d.getByTestId('description-done').click();
      await s.shot('promote-preview');
      await d.getByTestId('description-preview').click({ position: { x: 4, y: 4 } });
      await desc.press('Control+End');
      await desc.pressSequentially('\n\nAcceptance: under two seconds.');
      await d.getByTestId('description-done').click();
      await d.getByTestId('description-preview').getByText('Acceptance: under two seconds.').waitFor();
      await d.getByRole('checkbox', { name: 'I understand, promote anyway' }).check();
      must(!(await create.isDisabled()), 'Create ticket should be on');
      await d.getByText('Creates a ticket in Alpha · To do').waitFor();
      // the server breaks once: the dialog says so, keeps the edits and tries again
      await p.route('**/api/idea-tickets/IDEA-4/promote', (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{"detail":"e2e"}' }), { times: 1 });
      await create.click();
      const failed = d.getByTestId('promote-failed');
      await failed.getByText('Could not create the ticket').waitFor();
      await failed.getByText(/Nothing was changed\. Your edits in the dialog are kept\./).waitFor();
      must((await d.getByRole('textbox', { name: 'Sub-ticket 2' }).inputValue()) === 'Cache the images', 'the edits are kept');
      // the keyboard is on the way to try again, not behind the dialog
      await p.waitForFunction(() => document.activeElement?.textContent?.trim() === 'Try again');
      await p.keyboard.press('Enter');
      await p.getByText('Created ALP-2').waitFor();
      await d.waitFor({ state: 'detached' });
      const t = (await api('GET', '/tickets/ALP-2')).body;
      must(t.title === 'Make the board fast' && t.type === 'bug' && t.priority === 'high' && t.status === 'todo', 'ticket: ' + JSON.stringify([t.title, t.type, t.priority, t.status]));
      must(/Acceptance: under two seconds\./.test(t.description), 'the edited description is used');
      must(/!\[slow\.png\]\(\/uploads\//.test(t.description), 'the picture of the evidence is on the ticket: ' + t.description);
      must((await api('GET', '/tickets/ALP-3')).body.title === 'Profile the board' && (await api('GET', '/tickets/ALP-4')).body.title === 'Cache the images', 'sub-tickets exist');
      const i = await idea('IDEA-4');
      must(i.stage === 'building', 'the idea is Building: ' + i.stage);
      await toastClose();
      await p.getByTestId('promoted-card').getByText('ALP-2', { exact: true }).waitFor();
      await p.unroute('**/api/idea-ai/status*');
      await p.unroute('**/api/idea-ai/prepare-ticket');
    }, { expectConsole: true }); // the 500 answered on purpose
    await s.step('the idea is shown on its ticket: "Started as an idea" in the modal, and the bulb on the card', async () => {
      await p.getByTestId('promoted-card').getByRole('button', { name: 'Open ticket' }).click();
      const m = p.getByRole('dialog', { name: 'Ticket ALP-2' });
      await m.waitFor();
      const box = m.getByTestId('started-as-idea');
      await box.waitFor();
      await box.getByText('IDEA-4', { exact: true }).waitFor();
      await box.getByRole('button', { name: 'Open the idea' }).waitFor();
      // the cards are in the ticket's right column: what to check, with the checklist's own tick
      const check = m.getByTestId('to-check');
      await check.getByText('To check before closing').waitFor();
      await check.getByText('0 of 1').waitFor();
      await check.getByText(/No test yet/).waitFor();
      await check.getByRole('checkbox', { name: 'The picture really is slow' }).click(); // ticked when the server answers
      await check.getByText('1 of 1').waitFor();
      await check.getByRole('checkbox', { name: 'The picture really is slow' }).click();
      await check.getByText('0 of 1').waitFor();
      must((await m.locator('.is-bulb').count()) === 1, 'the bulb beside the key at the top of the ticket');
      const byTicket = (await api('GET', '/api/idea-tickets/by-ticket/ALP-2')).body;
      must(byTicket.from_idea && byTicket.from_idea.id === 'IDEA-4', 'by-ticket: ' + JSON.stringify(byTicket).slice(0, 300));
      // the workspace file followed to the ticket, and its link survives two edits of the description
      const linkOf = async () => (await api('GET', '/tickets/ALP-2')).body.description.match(/\[Notes\]\((\S+?)\)/)?.[1];
      const link = await linkOf();
      must(link === '/tickets/ALP%2D2/workspace/file?path=notes%2DALP%2D9.md&download=1', 'the link of the file: ' + link);
      for (const word of ['Once', 'Twice']) {
        // a corner of the text: its middle holds a drawing, which would open instead
        await m.getByRole('button', { name: 'Edit description' }).click({ position: { x: 4, y: 4 } });
        const editor = m.locator('[contenteditable="true"]').first();
        await editor.click();
        await p.keyboard.press('Control+Home');
        await p.keyboard.type(`${word} `);
        await box.getByText('Started as an idea').click();
        await p.waitForFunction(async (w) => (await (await fetch('/tickets/ALP-2')).json()).description.includes(w), word);
        must((await linkOf()) === link, 'the link after an edit: ' + (await linkOf()));
      }
      const file = await p.request.get(s.server.base + link);
      must(file.status() === 200 && (await file.text()) === 'notes', 'the file opens from the ticket: ' + file.status());
      // a click on a link in the text is for the link; a double click selects nothing in the editor it opens
      const view = m.getByRole('button', { name: 'Edit description' });
      const [popup] = await Promise.all([p.waitForEvent('popup'), view.getByRole('link', { name: 'Notes' }).click()]);
      await popup.close();
      must((await m.locator('[contenteditable="true"]').count()) === 0, 'a link click leaves the text as it is');
      await view.getByText(/Once/).first().dblclick();
      await m.locator('[contenteditable="true"]').first().waitFor();
      must((await p.evaluate(() => String(window.getSelection()))) === '', 'a double click selects nothing');
      // drawings in a list or a sentence survive an edit
      const alphaId = (await api('GET', '/projects')).body.find((x) => x.name === 'Alpha').id;
      flow = (await api('POST', `/projects/${alphaId}/diagrams`, { label: 'Load flow',
        source: '<mxfile><diagram name="Page-1"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/></root></mxGraphModel></diagram></mxfile>',
        svg: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>' })).body.id;
      const shot = /sketch:(sk_[0-9a-f]{8})/.exec((await idea('IDEA-2')).description)[1];
      const refs = [`[Flow](diagram:${flow})`, `![Shot](sketch:${shot})`];
      const drawn = (await api('GET', '/tickets/ALP-2')).body.description + `\n\n- ${refs[0]}\n\nSee ${refs[1]} first.`;
      await box.getByText('Started as an idea').click();
      await api('PATCH', '/tickets/ALP-2', { description: drawn });
      await view.getByText('first.').waitFor();
      await view.click({ position: { x: 4, y: 4 } });
      const editor = m.locator('[contenteditable="true"]').first();
      await editor.click();
      await p.keyboard.press('Control+Home');
      await p.keyboard.type('Thrice ');
      await box.getByText('Started as an idea').click();
      await p.waitForFunction(async () => (await (await fetch('/tickets/ALP-2')).json()).description.includes('Thrice'));
      const kept = (await api('GET', '/tickets/ALP-2')).body.description;
      for (const ref of refs) must(kept.includes(ref), 'kept ' + ref + ': ' + kept);
      await box.getByRole('button', { name: /^Idea log/ }).click();
      await p.getByTestId('idea-page').waitFor();
      await p.getByTestId('tab-log').waitFor();
      await p.getByRole('tab', { name: 'Page', exact: true }).waitFor();
    });
    await s.step('the lightbulb on a board card says where the ticket came from and opens the idea', async () => {
      await nav().getByRole('button', { name: 'Idea Space' }).click();
      await p.getByRole('heading', { name: 'Alpha', level: 1 }).waitFor();
      const c = p.getByRole('button', { name: /ALP-2 / }).first();
      await c.waitFor();
      const bulb = c.getByTestId('idea-bulb');
      // a hovered card makes room for its "..." button (the ID slides 28 px left, over 0.15 s): hover the card first,
      // and the bulb only once it has stopped moving, as a person does
      await c.hover({ position: { x: 20, y: 40 } });
      await p.waitForFunction(() => {
        const r = document.querySelector('[data-testid="idea-bulb"]').getBoundingClientRect();
        const k = `${r.x},${r.y}`;
        const same = window.__bulb === k;
        window.__bulb = k;
        return same;
      }, null, { polling: 100 });
      await bulb.hover();
      const tip = p.getByRole('tooltip').filter({ hasText: 'Started as an idea' });
      await tip.waitFor();
      await tip.getByText(/0 of 1 assumptions checked/).waitFor();
      await tip.getByRole('button', { name: 'Open the idea' }).click();
      await p.getByRole('textbox', { name: 'Idea title' }).waitFor();
      must((await p.getByRole('textbox', { name: 'Idea title' }).inputValue()) === 'Screenshot of the slow board', 'IDEA-4 should open');
    });

    await s.step('Stages: Promote on a Ready card makes one ticket; the card moves to Building with the ticket on it', async () => {
      await p.getByRole('button', { name: 'Back to Idea Space' }).click();
      await openSpace('Alpha');
      await view('Stages').click();
      await card('IDEA-3').waitFor();
      await drag('IDEA-3', 'ready');
      // an idea without any assumption is not "tested" either: the move asks first
      await dialog('Move without the checks').getByRole('button', { name: 'Move anyway' }).click();
      await col('ready').getByTestId('idea-card-IDEA-3').waitFor();
      await toastClose();
      await p.getByTestId('stage-promote-IDEA-3').click();
      const d = dialog('Promote to ticket');
      await d.waitFor();
      await d.getByRole('textbox', { name: 'Ticket title' }).waitFor();
      must((await d.getByRole('textbox', { name: 'Ticket title' }).inputValue()) === 'Canvas of the sharing flow', 'the title starts as the idea title');
      await d.getByText('Open assumptions', { exact: true }).waitFor();
      await d.getByRole('button', { name: 'One ticket' }).click();
      const create = d.getByTestId('create-ticket');
      await d.getByText(/No assumptions were written/).waitFor();
      must(await create.isDisabled(), 'no assumptions: Create waits for the acknowledgement');
      await d.getByRole('checkbox', { name: 'I understand, promote anyway' }).check();
      await toastClose();
      await create.scrollIntoViewIfNeeded();
      await create.click();
      await p.getByText('Created ALP-5').waitFor();
      await d.waitFor({ state: 'detached' });
      await col('building').getByTestId('idea-card-IDEA-3').getByText('ALP-5', { exact: true }).waitFor();
      must((await stageOf('IDEA-3')) === 'building', 'IDEA-3 is Building');
      // a Building idea cannot be dragged away by hand
      await drag('IDEA-3', 'parked');
      await p.getByText('Not allowed while the ticket is open').waitFor();
      must((await stageOf('IDEA-3')) === 'building', 'still Building');
      await toastClose();
    }, { expectConsole: true }); // the move to Ready is refused first (409): nothing was tested
    await s.step('closing the ticket ships the idea; "Did it work as expected?" records an outcome', async () => {
      // an assumption still open when the idea ships is asked about on the shipped card
      await api('POST', '/api/idea-tickets/IDEA-3/assumption-records', { text: 'People share a canvas', impact: 'medium' });
      await nav().getByRole('button', { name: 'Idea Space' }).click();
      await p.getByRole('heading', { name: 'Alpha', level: 1 }).waitFor();
      await card_(p, 'ALP-5').click();
      const m = p.getByRole('dialog', { name: 'Ticket ALP-5' });
      await m.waitFor();
      await m.getByRole('complementary').getByRole('button', { name: 'To Do', exact: true }).or(m.getByRole('complementary').getByRole('button', { name: 'Backlog', exact: true })).first().click();
      await p.getByRole('listbox').getByText('Done', { exact: true }).click();
      await m.getByRole('button', { name: 'Done', exact: true }).first().waitFor();
      await p.waitForFunction(async () => (await (await fetch('/api/idea-tickets/IDEA-3')).json()).stage === 'shipped');
      await m.getByRole('button', { name: 'Close', exact: true }).click();
      await m.waitFor({ state: 'detached' });
      await nav().getByRole('button', { name: 'Idea Space' }).click();
      await p.getByTestId('idea-space').waitFor();
      if (await p.getByTestId('idea-page').count()) await p.getByRole('button', { name: 'Back to Idea Space' }).click();
      await view('List').click();
      await filter('Shipped');
      await row('IDEA-3').click();
      await p.getByRole('textbox', { name: 'Idea title' }).waitFor();
      must(/Shipped as\s*ALP-5/.test(await p.getByTestId('shipped-card').innerText()), 'the card names the ticket');
      await p.getByText('Did it work as expected?').waitFor();
      await p.getByRole('button', { name: 'Partly', exact: true }).click();
      await p.getByText('Outcome: partly').waitFor();
      await p.getByText('Did it work as expected?').waitFor({ state: 'detached' });
      const open = p.getByTestId('shipped-assumptions');
      await open.getByRole('group', { name: 'People share a canvas' }).getByRole('button', { name: 'Validated', exact: true }).click();
      await open.waitFor({ state: 'detached' });
      await p.getByText(/Validated: People share a canvas/).waitFor();
      must((await idea('IDEA-3')).assumptions[0].state === 'validated', 'the answer updated the assumption');
      const i = await idea('IDEA-3');
      must(i.outcome === 'partly', 'outcome: ' + i.outcome);
    });

    await s.step('Promote an idea that is in no project: a project is asked for first, and choosing one assigns the idea to it', async () => {
      const i = await mk('Spike: export a board to PDF', { project_id: null });
      must((await api('POST', `/api/idea-tickets/${i.id}/stage`, { to: 'exploring', via: 'Keep' })).status < 300, 'to Exploring');
      await reload();
      await openSpace('No project');
      await filter('Exploring');
      await row(i.id).click();
      await p.getByRole('textbox', { name: 'Idea title' }).waitFor();
      await p.getByTestId('promote').click();
      // board 12: an idea with no project is asked for one first, in a small dialog
      const ask = dialog('Choose a project to promote');
      await ask.getByText(/does not belong to a project yet/).waitFor();
      must(await ask.getByRole('button', { name: 'Continue' }).isDisabled(), 'Continue needs a project');
      must((await dialog('Promote to ticket').count()) === 0, 'the preview opens before a project is chosen');
      await ask.getByLabel('Project', { exact: true }).selectOption({ label: 'Beta Project' });
      await ask.getByRole('button', { name: 'Continue' }).click();
      const d = dialog('Promote to ticket');
      const create = d.getByTestId('create-ticket');
      await d.getByRole('checkbox', { name: 'I understand, promote anyway' }).check();
      await d.getByText('Creates a ticket in Beta Project · Backlog').waitFor();
      await create.scrollIntoViewIfNeeded();
      await create.click();
      await p.getByText('Created BET-1').waitFor();
      await d.waitFor({ state: 'detached' });
      const got = await idea(i.id);
      must(got.stage === 'building' && got.project_id === (await projectId('BET')), 'promoted into Beta: ' + got.stage + ' ' + got.project_id);
      await toastClose();
    });

    // ---- the Idea Space itself
    await s.step('Idea Space: "/" searches, the stage chips, source and tag filters narrow the list; "No idea matches" says so', async () => {
      await p.getByRole('button', { name: 'Back to Idea Space' }).click().catch(() => {});
      await openSpace('All projects');
      await filter('Active');
      await row('IDEA-1').waitFor();
      await blur();
      await p.keyboard.press('/');
      await p.getByRole('textbox', { name: 'Search ideas' }).waitFor();
      must(await p.getByRole('textbox', { name: 'Search ideas' }).evaluate((e) => e === document.activeElement), '/ focuses the search');
      await p.keyboard.type('Offline');
      await row('IDEA-1').waitFor();
      await row('IDEA-7').waitFor();
      await row('IDEA-5').waitFor({ state: 'detached' });
      await p.keyboard.press('Control+a');
      await p.keyboard.type('zzzz-nothing');
      await p.getByRole('heading', { name: 'No idea matches' }).waitFor();
      await p.getByRole('textbox', { name: 'Search ideas' }).fill('');
      await row('IDEA-5').waitFor();
      await filter('Exploring');
      await p.getByLabel('Source', { exact: true }).selectOption({ label: 'Picture' });
      await row('IDEA-2').waitFor();
      await row('IDEA-1').waitFor({ state: 'detached' });
      await p.getByLabel('Source', { exact: true }).selectOption({ label: 'All' });
      await p.getByLabel('Tag', { exact: true }).selectOption('sync');
      await row('IDEA-2').waitFor();
      await row('IDEA-7').waitFor({ state: 'detached' });
      await p.getByLabel('Tag', { exact: true }).selectOption({ label: 'All' });
      await filter('Parked');
      await row('IDEA-8').waitFor();
      await row('IDEA-8').getByText(/^Back /).waitFor();
      // the filters of the list stay in the list: Stages is not narrowed by a chip it does not show
      await view('Stages').click();
      await col('exploring').getByTestId('idea-card-IDEA-2').waitFor();
      must(!(await p.getByRole('button', { name: /^(Active|Parked) \d/ }).count()), 'no stage chips over Stages');
      must(!(await p.getByLabel('Source', { exact: true }).count()), 'no source filter over Stages');
      await view('List').click();
      await filter('Building');
      await row('IDEA-4').getByRole('button', { name: 'ALP-2' }).waitFor();
      await row('IDEA-4').getByRole('button', { name: 'ALP-2' }).click();
      await p.getByRole('dialog', { name: 'Ticket ALP-2' }).waitFor();
      await p.getByRole('dialog', { name: 'Ticket ALP-2' }).getByRole('button', { name: 'Close', exact: true }).click();
    });
    await s.step('Idea Space: sort by title, J and Enter pick and open a row, C and Alt+N open Quick idea', async () => {
      await p.getByRole('dialog', { name: 'Ticket ALP-2' }).waitFor({ state: 'detached' });
      // opening a ticket leaves the Idea Space for the board: go back
      await openSpace();
      await filter('Exploring');
      await p.getByLabel('Sort', { exact: true }).selectOption({ label: 'Title' });
      await p.waitForFunction(() => {
        const titles = [...document.querySelectorAll('table[aria-label="Ideas"] .is-row-title > span:first-child')].map((e) => e.textContent);
        return titles.length >= 3 && JSON.stringify(titles) === JSON.stringify([...titles].sort((a, b) => a.localeCompare(b)));
      });
      const titles = await p.getByRole('table', { name: 'Ideas' }).locator('.is-row-title > span:first-child').allInnerTexts();
      must(titles.length >= 3 && JSON.stringify(titles) === JSON.stringify([...titles].sort((a, b) => a.localeCompare(b))), 'sorted by title: ' + titles.join(' | '));
      await blur();
      await p.keyboard.press('j');
      await p.keyboard.press('j');
      const selected = p.getByRole('row', { selected: true });
      await selected.waitFor();
      const key = await selected.getAttribute('data-testid');
      await p.keyboard.press('Enter');
      await p.getByRole('textbox', { name: 'Idea title' }).waitFor();
      await p.getByText(key.replace('idea-row-', ''), { exact: true }).first().waitFor();
      await p.getByRole('button', { name: 'Back to Idea Space' }).click();
      await blur();
      await p.keyboard.press('c');
      await quick().waitFor();
      await quick().getByRole('button', { name: 'Cancel' }).click();
      await quick().waitFor({ state: 'detached' });
      await p.keyboard.press('Alt+n');
      await quick().waitFor();
      await p.keyboard.press('Escape');
      await quick().waitFor({ state: 'detached' });
    });

    await s.step('List: a ticket chip on a row cut off by the window opens the ticket, not the idea', async () => {
      await openSpace('All projects');
      await filter('Building');
      const chip = p.locator('[data-testid^="idea-row-"] .is-chip-btn').first();
      await chip.waitFor();
      const before = p.viewportSize();
      // the window ends just under the middle of the chip
      const box = await chip.boundingBox();
      await p.setViewportSize({ width: before.width, height: Math.ceil(box.y + box.height / 2 + 3) });
      const now = await chip.boundingBox();
      await p.mouse.click(now.x + now.width / 2, now.y + now.height / 2);
      await p.getByRole('dialog', { name: /^Ticket / }).waitFor();
      await p.setViewportSize(before);
      await p.getByRole('dialog', { name: /^Ticket / }).getByRole('button', { name: 'Close', exact: true }).click();
      await p.getByRole('dialog', { name: /^Ticket / }).waitFor({ state: 'detached' });
      await openSpace();
    });
    await s.step('Triage: arrow keys move between ideas, "Open" and "Open the page" leave Triage, M merges into a suggested idea', async () => {
      await mk('Measure how long the board takes to load');
      await mk('Measure how long the board takes to load on slow networks');
      await reload();
      await openSpace('Alpha');
      await p.getByTestId('inbox-button').click();
      await focus().getByRole('heading', { name: 'Measure how long the board takes to load on slow networks', exact: true }).waitFor();
      const dup = p.getByTestId('duplicate');
      await dup.getByText('Measure how long the board takes to load', { exact: true }).waitFor();
      await dup.getByRole('button', { name: 'Open', exact: true }).click();
      await p.getByRole('textbox', { name: 'Idea title' }).waitFor();
      must((await p.getByRole('textbox', { name: 'Idea title' }).inputValue()) === 'Measure how long the board takes to load', 'Open shows the other idea');
      await p.getByRole('button', { name: 'Back to Idea Space' }).click();
      await p.getByTestId('inbox-button').click();
      await focus().waitFor();
      await p.getByRole('heading', { name: 'Triage' }).click();
      await p.keyboard.press('ArrowDown');
      await focus().getByRole('heading', { name: 'Measure how long the board takes to load', exact: true }).waitFor();
      await p.keyboard.press('ArrowUp');
      await focus().getByRole('heading', { name: 'Measure how long the board takes to load on slow networks', exact: true }).waitFor();
      await focus().getByRole('button', { name: 'Open the page' }).click();
      await p.getByRole('textbox', { name: 'Idea title' }).waitFor();
      must((await p.getByRole('textbox', { name: 'Idea title' }).inputValue()).endsWith('slow networks'), 'Open the page');
      await p.getByRole('button', { name: 'Back to Idea Space' }).click();
      await p.getByTestId('inbox-button').click();
      await p.getByRole('heading', { name: 'Triage' }).click();
      await p.keyboard.press('m');
      const d = dialog('Merge into another idea');
      const choice = d.getByRole('radiogroup', { name: 'Idea to merge into' }).getByRole('radio', { name: /Measure how long the board takes to load\s*Inbox · \d+% similar/ });
      await choice.waitFor();
      await choice.click();
      await d.getByRole('button', { name: 'Merge', exact: true }).click();
      await p.getByText('Merged “Measure how long the board takes to load on slow networks” into “Measure how long the board takes to load”').waitFor();
      await toastClose();
    });
    await s.step('Triage: a related ticket is offered as a link and opens; X archives with a reason; the empty Inbox counts the pass', async () => {
      // the idea left in the Inbox is close to the ticket ALP-1
      await focus().getByRole('heading', { name: 'Measure how long the board takes to load', exact: true }).waitFor();
      await focus().getByRole('button', { name: 'ALP-1', exact: true }).click();
      const m = p.getByRole('dialog', { name: 'Ticket ALP-1' });
      await m.waitFor();
      await m.getByRole('button', { name: 'Close', exact: true }).click();
      await m.waitFor({ state: 'detached' });
      await openSpace();
      await p.getByTestId('inbox-button').click();
      await focus().waitFor();
      await p.getByRole('heading', { name: 'Triage' }).click();
      await p.keyboard.press('x');
      const d = dialog('Archive this idea');
      await d.getByRole('radio', { name: 'Too big' }).click();
      await d.getByRole('button', { name: 'Archive', exact: true }).click();
      await p.getByTestId('inbox-empty').waitFor();
      await p.getByTestId('inbox-empty').getByText(/You sorted \d+ ideas? this week: .*archived/).waitFor();
      await p.getByTestId('triage-back').click();
      await filter('Archived');
      const r = row((await api('GET', '/api/idea-tickets/space?scope=all&stage=archived')).body.find((x) => /^Measure how long the board takes to load$/.test(x.title)).id);
      await r.getByText('too big').waitFor();
      await toastClose();
    });

    await s.step('Stages: with the Archived filter the board has an Archived column; a drop asks for a reason, Reopen brings it back', async () => {
      await p.getByRole('button', { name: 'Back to Idea Space' }).click().catch(() => {});
      await openSpace();
      await view('Stages').click();
      await p.getByRole('list', { name: 'Stages' }).waitFor();
      await col('exploring').waitFor();
      must(!(await col('archived').count()), 'no Archived column unless the filter is on');
      await p.getByTestId('stages-archived').click();
      await col('archived').getByText('Kept with their reason.').waitFor();
      await card('IDEA-5').waitFor();
      // six columns do not fit: the source and the target cannot both be on screen, so the drag is sent as events
      const dt = await p.evaluateHandle(() => new DataTransfer());
      await card('IDEA-5').dispatchEvent('dragstart', { dataTransfer: dt });
      await col('archived').dispatchEvent('dragover', { dataTransfer: dt });
      await col('archived').dispatchEvent('drop', { dataTransfer: dt });
      const d = dialog('Archive this idea');
      await d.getByRole('radio', { name: 'Not now' }).click();
      await d.getByRole('textbox').fill('After the redesign');
      await d.getByRole('button', { name: 'Archive', exact: true }).click();
      await col('archived').getByTestId('idea-card-IDEA-5').waitFor();
      const i = await idea('IDEA-5');
      must(i.stage === 'archived' && i.archive_reason === 'not_now', 'archived: ' + i.stage + ' ' + i.archive_reason);
      await toastClose();
      await card('IDEA-5').click();
      await p.getByText('This idea is archived (not now)').waitFor();
      await p.getByRole('button', { name: 'Reopen', exact: true }).click();
      await p.getByText('This idea is archived (not now)').waitFor({ state: 'detached' });
      must((await stageOf('IDEA-5')) === 'exploring', 'Reopen goes to Exploring');
      await toastClose();
    });

    // ---- the rules of stage, readiness, lists, search and activity
    await s.step('validating the last high-impact assumption moves the idea to Ready by itself, and Activity says so', async () => {
      const made = await mk('Readiness decides the stage');
      await api('POST', `/api/idea-tickets/${made.id}/stage`, { to: 'exploring' });
      await api('POST', `/api/idea-tickets/${made.id}/assumption-records`, { text: 'Members want this', impact: 'high' });
      await reload();
      await openSpace('Alpha');
      await row(made.id).click();
      await p.getByTestId('idea-page').waitFor();
      await sections().getByRole('tab', { name: /^Assumptions/ }).click();
      await p.getByTestId('assumptions-tab').getByRole('button', { name: 'Status' }).click();
      await p.getByRole('option', { name: 'Validated' }).click();
      await waitStage(made.id, 'ready');
      await p.getByTestId('idea-page').getByText('Every high-impact assumption is validated and none is disproved.').waitFor();
      // Activity is one of the tools beside the header, not one of the tabs
      await p.getByRole('button', { name: /^Activity/ }).click();
      const log = p.getByTestId('activity-tab');
      await log.getByText('(by readiness)').waitFor();
      await log.locator('.is-activity-row').filter({ hasText: 'Readiness' }).filter({ hasText: 'Growing' }).first().waitFor();
    });

    await s.step('Active holds parked ideas; a search finds an archived idea by the reason, marked Archived', async () => {
      const live = await mk('Waiting for the platform work');
      await api('POST', `/api/idea-tickets/${live.id}/stage`, { to: 'exploring' });
      await api('POST', `/api/idea-tickets/${live.id}/stage`, { to: 'parked', park_until: dateIn(30) });
      const gone = await mk('Animated card covers');
      await api('POST', `/api/idea-tickets/${gone.id}/stage`, { to: 'archived', archive_reason: 'too_big', archive_note: 'Đã thử rồi: khách không cần' });
      await reload();
      await openSpace('Alpha');
      await filter('Active');
      await row(live.id).waitFor();
      must(!(await row(gone.id).count()), 'an archived idea is not listed without a search');
      const counts = (await api('GET', '/api/idea-tickets/counts')).body.projects.find((x) => x.project_id === live.project_id);
      await p.getByText(`${counts.active} active idea`).waitFor();
      await p.getByPlaceholder(/Search/).fill('khách không cần');
      await row(gone.id).getByText('Archived', { exact: true }).waitFor();
      await p.getByPlaceholder(/Search/).fill('too big');
      await row(gone.id).waitFor();
      await p.getByPlaceholder(/Search/).fill('');
      await row(gone.id).waitFor({ state: 'detached' });
    });

    // ---- the idea page: layout, rail and the cards of its states
    const openPage = async (id, scope = 'Alpha', stage = 'Exploring') => {
      await reload();
      await openSpace(scope);
      await filter(stage);
      await row(id).click();
      await p.getByRole('textbox', { name: 'Idea title' }).waitFor();
    };
    const sheet = () => p.getByTestId('idea-editor').locator('.ProseMirror');
    let page;
    await s.step('idea page: a clean page without a toolbar; "/" inserts, the selection bar formats, related tickets are listed', async () => {
      page = (await mk('A page to write on')).id;
      await api('POST', `/api/idea-tickets/${page}/stage`, { to: 'exploring' });
      await openPage(page);
      must(!(await p.getByTestId('idea-editor').getByRole('toolbar').count()), 'the page has no toolbar');
      await sheet().click();
      await p.keyboard.type('Read ALP-1 first');
      await p.keyboard.press('Enter');
      await p.keyboard.type('/h2');
      await p.getByRole('option', { name: /Heading 2/ }).first().click();
      await p.keyboard.type('Why now');
      await sheet().getByRole('heading', { name: 'Why now', level: 2 }).waitFor();
      await sheet().locator('p').first().dblclick({ position: { x: 12, y: 12 } });
      await p.getByTestId('bubble-toolbar').getByRole('button', { name: 'Bold', exact: true }).click();
      await sheet().locator('strong').first().waitFor();
      await p.waitForFunction(async (i) => /\*\*Read\*\*[\s\S]*ALP-1[\s\S]*## Why now/.test((await (await fetch(`/api/idea-tickets/${i}`)).json()).body), page);
      const linked = p.getByRole('complementary', { name: 'Decide' });
      await linked.locator('.is-linked-row').filter({ hasText: 'ALP-1' }).getByText('related').waitFor();
    });
    await s.step('idea page: a sketch from the "/" menu stays when the typing goes on', async () => {
      await sheet().getByRole('heading', { name: 'Why now' }).click();
      await p.keyboard.press('End');
      await p.keyboard.press('Enter');
      await p.keyboard.type('/sketch');
      await p.getByRole('listbox', { name: 'Insert block' }).getByRole('option', { name: /^Sketch/ }).click();
      const ed = p.getByTestId('sketch-editor');
      const cv = ed.locator('canvas').first();
      await p.getByRole('button', { name: 'Start drawing' }).click();
      await cv.waitFor();
      const bb = await cv.boundingBox();
      await p.mouse.move(bb.x + 120, bb.y + 140);
      await p.mouse.down();
      await p.mouse.move(bb.x + 320, bb.y + 240, { steps: 10 });
      await p.mouse.up();
      await ed.getByRole('button', { name: 'Done' }).click();
      await ed.waitFor({ state: 'detached' });
      await sheet().getByTestId('sketch-embed').waitFor();
      await p.keyboard.type('And on it goes');
      await p.waitForFunction(async (i) => /sketch:sk_[\s\S]*And on it goes/.test((await (await fetch(`/api/idea-tickets/${i}`)).json()).body), page);
      const drawing = sheet().getByTestId('sketch-embed');
      await drawing.waitFor();
      // how to edit it shows without the pointer on it
      await p.mouse.move(2, 2);
      const opacity = () => drawing.getByRole('toolbar').evaluate((e) => getComputedStyle(e).opacity);
      must((await opacity()) === '1' && (await drawing.getByRole('button', { name: 'Edit sketch' }).isVisible()), 'Edit sketch is always there');
    });
    await s.step('idea page: "Numbered list options" in the selection bar changes where a list starts', async () => {
      // the caret is still after "And on it goes"
      await p.keyboard.press('Enter');
      await p.keyboard.type('1. Opening');
      await sheet().locator('ol').getByText('Opening').waitFor();
      await p.keyboard.press('Shift+Home');
      await p.getByTestId('bubble-toolbar').getByRole('button', { name: 'More formatting' }).click();
      await p.getByRole('menuitem', { name: 'Numbered list options' }).click();
      await p.getByRole('textbox', { name: 'Start at' }).fill('5');
      await p.keyboard.press('Enter');
      await p.waitForFunction(async (i) => /5\. Opening/.test((await (await fetch(`/api/idea-tickets/${i}`)).json()).body), page);
    });
    await s.step('idea page: no assumptions yet: "Add an assumption" goes to the field; "Go to it" opens the one to test first', async () => {
      await p.getByRole('button', { name: 'Add an assumption' }).click();
      await p.waitForFunction(() => document.activeElement?.getAttribute('placeholder') === 'We believe …');
      await p.keyboard.type('Readers finish the page');
      await p.keyboard.press('Enter');
      await p.getByTestId('assumptions-tab').getByText('Readers finish the page').waitFor();
      await p.getByRole('tab', { name: 'Page', exact: true }).click();
      await p.getByTestId('readiness-card').getByText('1 assumption is not validated yet: it is untested.').waitFor();
      await p.getByRole('button', { name: 'Go to it' }).click();
      await p.getByTestId('assumptions-tab').locator('.is-row-target').filter({ hasText: 'Readers finish the page' }).waitFor();
    });
    await s.step('idea page: a closed test asks what it showed; "No, disproved" is written on the assumption', async () => {
      const a = (await idea(page)).assumptions[0];
      const t = await api('POST', `/api/idea-tickets/${page}/assumption-records/${a.id}/test-ticket`, { title: 'Watch five readers' });
      must(t.status < 300, 'test ticket: ' + t.status);
      const id = (await idea(page)).assumptions[0].test_ticket_id;
      await api('PATCH', `/tickets/${id}`, { status: 'done' });
      await openPage(page);
      const card_ = p.getByTestId('test-result');
      await card_.getByText('Readers finish the page').waitFor();
      must((await card_.innerText()).includes(id), 'the card names the ticket');
      await card_.getByRole('button', { name: 'No, disproved' }).click();
      await card_.waitFor({ state: 'detached' });
      must((await idea(page)).assumptions[0].state === 'disproved', 'disproved');
      await p.waitForFunction(() => document.activeElement?.getAttribute('role') === 'tab');
      await toastClose();
    });
    await s.step('idea page: another project in Details asks first; Cancel leaves the idea, "Move idea" moves it', async () => {
      const pill = p.getByTestId('project-pill');
      const d = dialog('Move this idea');
      await pill.click();
      await p.getByRole('option', { name: /Beta Project/ }).click();
      await d.getByText(/AI suggestions and drafts made for the old project are cleared/).waitFor();
      await d.getByRole('button', { name: 'Cancel' }).click();
      await d.waitFor({ state: 'detached' });
      must((await idea(page)).project_id === (await projectId('ALP')), 'still in Alpha');
      await pill.click();
      await p.getByRole('option', { name: /Beta Project/ }).click();
      await d.getByRole('button', { name: 'Move idea' }).click();
      await d.waitFor({ state: 'detached' });
      must((await idea(page)).project_id === (await projectId('BET')), 'now in Beta');
    });
    await s.step('idea page: a ticket set to Won\'t do, then a deleted one, say so and offer the way on', async () => {
      const promote = async () => {
        const r = await api('POST', `/api/idea-tickets/${page}/promote`, { acknowledge_not_ready: true, second_ticket: true });
        must(r.status < 300, 'promote: ' + JSON.stringify(r));
        return (await idea(page)).promoted_to_ticket_id;
      };
      const first = await promote();
      must((await api('PATCH', `/tickets/${first}`, { status: 'wont_do', wont_do_reason: 'no time' })).status < 300, 'dropped');
      await openPage(page, 'Beta');
      const lost = p.getByTestId('ticket-lost');
      await lost.getByText(`${first} was dropped`).waitFor();
      await lost.getByRole('button', { name: 'Try again' }).click();
      await dialog('Promote to ticket').waitFor();
      await p.keyboard.press('Escape');
      const second = await promote();
      must((await api('DELETE', `/tickets/${second}`)).status < 300, 'deleted');
      await openPage(page, 'Beta', 'Ready');
      await lost.getByText(`${second} was deleted`).waitFor();
      await lost.getByRole('button', { name: 'Promote again' }).waitFor();
    });
    await s.step('idea page: formatted text, columns, a pull quote, a callout and a formula are there after a reload', async () => {
      const r = await api('POST', '/api/idea-tickets', { title: 'Formatted page', project_id: await projectId('ALP') });
      const id = r.body.id;
      must((await api('POST', `/api/idea-tickets/${id}/stage`, { to: 'exploring' })).status < 300, 'exploring');
      await openPage(id);
      // the text is selected in the editor itself: arrow keys can be pressed faster than it follows them
      const select = (word, at = 0) => sheet().evaluate((e, [w, n]) => {
        const from = e.editor.state.doc.textContent.indexOf(w) + 1 + n;
        e.editor.chain().focus().setTextSelection({ from, to: n ? from + 1 : from + w.length }).run();
      }, [word, at]);
      const slash = async (query, option) => {
        await sheet().evaluate((e) => e.editor.commands.focus('end'));
        await p.keyboard.press('Enter');
        await p.keyboard.type(`/${query}`);
        await p.getByRole('option', { name: option }).first().click();
      };
      await sheet().click();
      await p.keyboard.type('H2O and x2 underlined');
      await select('H2O', 1);
      await p.getByRole('button', { name: 'More formatting' }).click();
      await p.getByRole('menuitem', { name: 'Subscript' }).click();
      await select('x2', 1);
      await p.getByRole('button', { name: 'More formatting' }).click();
      await p.getByRole('menuitem', { name: 'Superscript' }).click();
      await select('underlined');
      await p.keyboard.press('Control+u');
      await p.keyboard.press('Control+Shift+E');
      await slash('pull', /Pull quote/);
      await p.keyboard.type('Ship small');
      await slash('custom', /Callout: Custom/);
      await p.keyboard.type('Budget is capped');
      await p.keyboard.press('Enter');
      await p.keyboard.press('Enter');
      await p.keyboard.type('/formula');
      await p.getByRole('option', { name: /Formula/ }).first().click();
      const latex = p.getByRole('textbox', { name: 'LaTeX formula' });
      await latex.fill('\\frac{a}{b}');
      await latex.press('Control+Enter');
      await sheet().locator('> p').last().click();
      await slash('columns', /Two side by side/);
      await p.keyboard.type('left text');
      let saved = '';
      for (let n = 0; n < 40 && !(saved.includes('left text') && saved.includes('frac')); n += 1) {
        await p.waitForTimeout(250);
        saved = (await idea(id)).body;
      }
      must(saved.includes('H<sub>2</sub>O and x<sup>2</sup> <u>underlined</u>'), 'readable: ' + JSON.stringify(saved));
      await reload();
      await openPage(id);
      const seen = await sheet().evaluate((e) => ({
        sub: e.querySelector('sub')?.textContent,
        sup: e.querySelector('sup')?.textContent,
        u: e.querySelector('u')?.textContent,
        align: getComputedStyle(e.querySelector('sub').closest('p')).textAlign,
        text: e.innerText,
        nodes: e.editor.getJSON().content.map((n) => n.type),
        latex: e.editor.getJSON().content.find((n) => n.type === 'mathBlock')?.attrs.latex,
        kind: e.editor.getJSON().content.find((n) => n.type === 'callout')?.attrs.kind,
      }));
      must(seen.sub === '2' && seen.sup === '2' && seen.u === 'underlined' && seen.align === 'center', JSON.stringify(seen));
      must(['pullQuote', 'callout', 'mathBlock', 'columns'].every((t) => seen.nodes.includes(t)), JSON.stringify(seen));
      must(seen.latex === '\\frac{a}{b}' && seen.kind === 'custom', JSON.stringify(seen));
      must(['Ship small', 'Budget is capped', 'left text'].every((t) => seen.text.includes(t)), JSON.stringify(seen));
      must((await idea(id)).body === saved, 'opening the page does not change it');
    });
    // last: it takes a ticket number, which the steps above count on
    await s.step('the ticket page: the missing test ticket is made from the card, the idea\'s drawings are listed', async () => {
      await p.goto(s.server.base);
      await p.evaluate(() => localStorage.clear());
      await p.reload();
      await p.getByRole('button', { name: 'New Ticket' }).waitFor();
      const projects = (await api('GET', '/projects')).body;
      const alpha = projects.find((x) => x.name === 'Alpha');
      // a diagram of the idea: the ticket page lists it
      const assumption = (await idea('IDEA-4')).assumptions[0].id;
      await api('POST', '/api/idea-tickets/IDEA-4/evidence', { assumption_ids: [assumption], kind: 'diagram',
        ref: `[Load flow](diagram:${flow})`, title: 'Load flow' });
      await nav().getByTitle(new RegExp(`\\(${alpha.prefix}\\)$`)).click();
      await p.locator('[data-ticket-id="ALP-2"]').click();
      const m = p.getByRole('dialog', { name: 'Ticket ALP-2' });
      const check = m.getByTestId('to-check');
      await check.getByRole('button', { name: 'Create a test ticket' }).click();
      await check.getByText(/Test ALP-\d+ · Backlog/).waitFor();
      await m.getByTestId('idea-attachments').getByRole('button', { name: /Load flow.*Diagram/ }).waitFor();
    });
    await s.step('a reload comes back to the open idea, not to a closed one; an empty page says how to start (gh-428)', async () => {
      const made = await mk('Nothing written yet');
      must((await api('POST', `/api/idea-tickets/${made.id}/stage`, { to: 'exploring', via: 'Keep' })).status < 300, 'to Exploring');
      await p.goto(s.server.base);
      await toIdeaList(p);
      await view('List').click();
      await row(made.id).click();
      const title = p.getByRole('textbox', { name: 'Idea title' });
      await title.waitFor();
      await p.getByRole('tab', { name: 'Page' }).click();
      const hint = () => p.locator('.is-editor .ProseMirror > p').first()
        .evaluate((el) => getComputedStyle(el, '::before').content);
      await p.locator('.is-editor .ProseMirror').waitFor();
      must((await hint()).includes('Nothing written yet. Click here and type'), `the empty page shows ${await hint()}`);
      await p.reload();
      await title.waitFor();
      must((await title.inputValue()) === 'Nothing written yet', 'the reload should come back to the same idea');
      await p.getByRole('button', { name: 'Back to Idea Space' }).click();
      await p.getByTestId('idea-space').waitFor();
      await p.reload();
      await p.getByRole('complementary', { name: 'Project navigation' }).waitFor();
      await p.waitForLoadState('networkidle').catch(() => {});
      must((await title.count()) === 0, 'a closed idea is not opened again');
    });
  },
};
