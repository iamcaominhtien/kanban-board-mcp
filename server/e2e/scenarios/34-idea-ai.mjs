import fs from 'node:fs';
import path from 'node:path';
import { home, ensureProject, openMembers } from '../lib/ui.mjs';

// Idea Space AI helpers: triage advice in the Inbox (get, ask again, accept, ignore, bulk accept), "Shape with AI" on
// an idea page (the starters, a question, Stop, applying the drafts) and "Prepare the ticket" in the Promote dialog.
// The stand-in AI answers by skill (FAKE_CLAUDE_ASSISTANT_BY_SKILL: idea-triage, idea-shape, idea-prepare-ticket).
export default {
  name: 'Idea Space AI: triage advice, Shape with AI, prepare a ticket',
  group: 'ai',
  async run(s) {
    const p = s.page;
    const base = s.server.base;
    const api = async (path) => (await p.request.get(`${base}${path}`)).json();
    const view = (name) => p.getByRole('tablist', { name: 'View' }).getByRole('tab', { name });
    const answers = (by, extra = {}) => s.server.fake({ FAKE_CLAUDE_MODE: 'assistant', FAKE_CLAUDE_ASSISTANT_BY_SKILL: JSON.stringify(by), ...extra });
    const ideaIds = {};
    const openInbox = async () => {
      await p.getByRole('button', { name: /^Inbox/ }).click();
      await p.getByRole('heading', { name: 'Triage' }).waitFor();
    };
    const row = (title) => p.locator('.is-inbox-row').filter({ hasText: title });

    await s.step('set up: a project with an AI team and three ideas in the Inbox', async () => {
      s.server.signIn();
      answers({});
      await ensureProject(s);
      await openMembers(s);
      await p.getByTestId('members-tab-ai').click();
      await p.getByRole('button', { name: /Add AI team/ }).first().click();
      const d = p.getByRole('dialog', { name: 'Add AI team' });
      await d.getByTestId('team-name').fill('Idea helper');
      await d.getByTestId('team-working-dir').fill(s.server.dirs.repo);
      await d.getByTestId('add-team-submit').click();
      await p.getByRole('button', { name: 'Pause', exact: true }).waitFor();
      await home(s);
      await p.getByRole('button', { name: 'Idea Space' }).click();
      await p.getByRole('heading', { name: 'No ideas here yet' }).waitFor();
      for (const [n, title] of [[1, 'Offline mode'], [2, 'Night theme'], [3, 'Dark theme']]) {
        await p.getByRole('button', { name: 'New idea' }).first().click();
        await p.getByRole('textbox', { name: 'Idea title' }).fill(title);
        await p.getByRole('button', { name: 'Add to Inbox' }).click();
        await p.getByText(`Added IDEA-${n} to the Inbox`).waitFor();
      }
      Object.assign(ideaIds, { 'Offline mode': 'IDEA-1', 'Night theme': 'IDEA-2', 'Dark theme': 'IDEA-3' });
      s.note('ideas', ideaIds);
    });
    await s.step('Inbox: the advice bar offers "Get advice" and the switch is on', async () => {
      await openInbox();
      const bar = p.getByTestId('advice-bar');
      await bar.getByRole('button', { name: 'Get advice' }).waitFor();
      await bar.getByText(/can read the 3 new ideas and suggest Keep, Park, Merge or Archive/).waitFor();
      const sw = p.getByRole('switch', { name: 'AI advice in triage' });
      if (!(await sw.isChecked())) throw new Error('triage advice should be on by default');
      const st = await api('/api/idea-ai/status');
      s.note('status', st);
    });
    const PARK = { action: 'park', reason: 'Not a priority this quarter.', confidence: 'medium', park_days: 14 };
    const KEEP = { action: 'keep', reason: 'Worth exploring now.', confidence: 'high' };
    const NONE = { action: 'none', reason: 'Too vague to judge.', confidence: 'low' };
    const adviceOf = async (...ids) => api('/api/idea-ai/advice?' + ids.map((i) => `idea_ids=${i}`).join('&') + '&include_none=true');

    await s.step('Get advice: every Inbox idea gets a Park suggestion, nothing is applied', async () => {
      answers({ 'idea-triage': PARK });
      const bar = p.getByTestId('advice-bar');
      const posted = p.waitForResponse((r) => r.url().endsWith('/api/idea-ai/advice') && r.request().method() === 'POST');
      await bar.getByRole('button', { name: 'Get advice' }).click();
      const res = await posted;
      if (res.status() !== 200) throw new Error('advice POST ' + res.status());
      await p.getByText('3 suggestions', { exact: true }).first().waitFor();
      await bar.getByText(/Idea AI read the 3 new ideas\. You decide/).waitFor();
      await bar.getByRole('button', { name: 'Ask again' }).waitFor();
      await bar.getByTestId('bulk-accept').getByText('Accept Park').waitFor();
      for (const t of ['Offline mode', 'Night theme', 'Dark theme']) {
        const r = row(t);
        await r.getByText('Not a priority this quarter.').waitFor();
        await r.getByText('Confidence:').waitFor();
        await r.getByRole('button', { name: 'Accept' }).waitFor();
        await r.getByRole('button', { name: 'Ignore' }).waitFor();
      }
      const adv = await adviceOf('IDEA-1', 'IDEA-2', 'IDEA-3');
      if (adv.length !== 3 || adv.some((a) => a.action !== 'park' || a.parkDays !== 14 && a.park_days !== 14)) throw new Error('advice ' + JSON.stringify(adv));
      const inbox = await api('/api/idea-ai/status');
      s.note('spent', inbox.spentToday);
      // the ideas are untouched
      await p.getByText('3 to sort').waitFor();
    });
    await s.step('Ignore the advice of one row: it goes, and the server marks it ignored', async () => {
      const before = await adviceOf('IDEA-3');
      if (before.length !== 1) throw new Error('expected one advice: ' + JSON.stringify(before));
      await row('Dark theme').getByRole('button', { name: 'Ignore' }).click();
      await row('Dark theme').getByText('Not a priority this quarter.').waitFor({ state: 'detached' });
      await p.getByText('2 suggestions', { exact: true }).first().waitFor().catch(() => {});
      const after = await adviceOf('IDEA-3');
      if (after.length) throw new Error('ignored advice still listed: ' + JSON.stringify(after));
    });
    await s.step('Accept the Park advice of a row: the Park dialog opens, the idea is parked', async () => {
      await row('Offline mode').getByRole('button', { name: 'Accept' }).click();
      const d = p.getByRole('dialog', { name: /Park/ });
      await d.waitFor();
      s.note('park dialog', (await d.innerText()).slice(0, 300));
      // the dialog opens on the advice's 14 days, not on its own "Next week" (it used to drop the advice)
      const in14 = new Date(Date.now() + 14 * 864e5);
      const want = `${in14.getFullYear()}-${String(in14.getMonth() + 1).padStart(2, '0')}-${String(in14.getDate()).padStart(2, '0')}`;
      if (await d.getByRole('button', { name: 'Next week' }).getAttribute('aria-pressed') === 'true') throw new Error('Park opened on Next week');
      const accepted = p.waitForRequest((r) => /\/api\/idea-ai\/advice\/[^/]+\/state$/.test(r.url()) && (r.postData() || '').includes('accepted'));
      await d.getByRole('button', { name: /^Park/ }).last().click();
      await d.waitFor({ state: 'detached' });
      await p.getByText('2 to sort').waitFor();
      const idea = await api('/api/idea-tickets/IDEA-1');
      if (idea.stage !== 'parked') throw new Error('stage ' + idea.stage);
      const until = idea.parkUntil ?? idea.park_until ?? '';
      if (!String(until).startsWith(want)) throw new Error(`parked until ${until}, advice said ${want}`);
      // once the move is done the advice is marked accepted (it used to stay open)
      await accepted;
    });
    await s.step('Ask again with a different answer: the advice is replaced', async () => {
      answers({ 'idea-triage': KEEP });
      const bar = p.getByTestId('advice-bar');
      await bar.getByRole('button', { name: /Ask again|Get advice/ }).click();
      await row('Night theme').getByText('Worth exploring now.').waitFor();
      await row('Dark theme').getByText('Worth exploring now.').waitFor();
      await row('Night theme').getByText('Not a priority this quarter.').waitFor({ state: 'detached' });
      await bar.getByTestId('bulk-accept').getByText('Accept Keep').waitFor();
    });
    await s.step('the idea in focus shows the advice card: why, and what was read', async () => {
      const card = p.getByTestId('advice-card');
      await card.waitFor();
      await card.getByText(/^Why .* suggests Keep$/).waitFor();
      await card.getByRole('listitem').filter({ hasText: 'Worth exploring now.' }).waitFor();
      await card.getByText(/Read \d+ ideas?.* · (just now|\d+. ago)/).waitFor();
    });
    await s.step('an idea edited after the advice makes it stale: no Accept, Ask again on the card', async () => {
      const r = await p.request.patch(`${base}/api/idea-tickets/IDEA-3/page`, { data: { body: 'Edited after the AI read it.' } });
      if (!r.ok()) throw new Error('patch ' + r.status() + await r.text());
      await p.reload();
      await p.getByRole('button', { name: 'Idea Space' }).click();
      await openInbox();
      await row('Dark theme').getByText('Worth exploring now.').waitFor();
      await row('Dark theme').getByRole('button', { name: 'Accept' }).waitFor({ state: 'detached' });
      // the bulk button takes only the fresh one
      await p.getByTestId('bulk-accept').getByText('Accept Keep').waitFor();
    });
    await s.step('stale advice on the focus card: Ask again with "not sure" leaves the idea to you', async () => {
      await p.getByRole('button', { name: /^Dark theme/ }).first().click();
      const card = p.getByTestId('advice-card');
      await card.getByText('This idea changed since the advice.').waitFor();
      if (await card.getByRole('button', { name: 'Accept' }).count()) throw new Error('stale advice must not be acceptable');
      answers({ 'idea-triage': NONE });
      const posted = p.waitForResponse((r) => r.url().endsWith('/api/idea-ai/advice') && r.request().method() === 'POST');
      await card.getByRole('button', { name: 'Ask again' }).click();
      await posted;
      await p.getByTestId('row-not-sure-IDEA-3').waitFor();
      await card.waitFor({ state: 'detached' });
      const t = await p.getByTestId('row-not-sure-IDEA-3').getAttribute('title');
      if (t !== 'Too vague to judge.') throw new Error('title ' + t);
      const adv = await adviceOf('IDEA-3');
      if (adv.length !== 1 || adv[0].action !== 'none') throw new Error(JSON.stringify(adv));
      // the advice "none" is listed only on request
      const quiet = await api('/api/idea-ai/advice?idea_ids=IDEA-3');
      if (quiet.length) throw new Error('none advice listed without include_none');
    });
    await s.step('Merge into it opens the dialog with the advised idea chosen, also when the words differ', async () => {
      const advise = async () => {
        const r = await p.request.post(`${base}/api/idea-ai/advice`, { data: { idea_ids: ['IDEA-3'] } });
        if (!r.ok()) throw new Error('advice ' + r.status() + await r.text());
        await p.reload();
        await p.getByRole('button', { name: 'Idea Space' }).click();
        await openInbox();
        await p.getByRole('button', { name: /^Dark theme/ }).first().click();
      };
      answers({ 'idea-triage': { action: 'merge', target_id: 'IDEA-1', confidence: 'high', reason: 'Same goal.' } });
      await advise();
      await p.getByTestId('advice-card').getByRole('button', { name: 'Merge into it' }).click();
      const d = p.getByRole('dialog', { name: 'Merge into another idea' });
      await d.getByRole('radio', { name: /Offline mode/, checked: true }).waitFor();
      await p.keyboard.press('Escape');
      await d.waitFor({ state: 'detached' });
      // leave the idea as the step before left it
      answers({ 'idea-triage': NONE });
      await advise();
      await p.getByTestId('row-not-sure-IDEA-3').waitFor();
    });
    await s.step('Accept Keep: one confirmation lists the move, then the idea is Exploring', async () => {
      const bar = p.getByTestId('advice-bar');
      await bar.getByTestId('bulk-accept').click();
      const d = p.getByRole('dialog', { name: 'Accept these suggestions' });
      await d.getByText('Accept Keep?', { exact: true }).waitFor();
      await d.getByTestId('bulk-accept-moves').getByText('Keep “Night theme”: it moves to Exploring').waitFor();
      await d.getByTestId('bulk-accept-confirm').getByText('Accept 1 move').waitFor();
      await d.getByTestId('bulk-accept-confirm').click();
      await p.getByText('Accepted 1 suggestion').waitFor();
      await d.waitFor({ state: 'detached' });
      const idea = await api('/api/idea-tickets/IDEA-2');
      if (idea.stage !== 'exploring') throw new Error('stage ' + idea.stage);
      await p.getByText('1 to sort').waitFor();
      await bar.getByTestId('bulk-accept').waitFor({ state: 'detached' });
    });
    await s.step('"AI advice in triage" switch off hides the bar and the rows, on brings them back', async () => {
      const sw = p.getByRole('switch', { name: 'AI advice in triage' });
      await sw.click();
      await p.getByText('AI advice is off for this project').waitFor();
      await p.getByTestId('advice-bar').waitFor({ state: 'detached' });
      const pid = (await api('/projects'))[0].id;
      await p.waitForFunction(async ([u]) => (await (await fetch(u)).json()).settings.triage_advice === false, [`${base}/api/idea-ai/status?project_id=${pid}`]);
      await sw.click();
      await p.getByText('AI advice is on for this project').waitFor();
      await p.getByTestId('advice-bar').getByRole('button', { name: /Get advice|Ask again/ }).waitFor();
    });

    await s.step('an answer that cannot be used is said with Try again, never as "0 suggestions" or as raw text', async () => {
      answers({}, { FAKE_CLAUDE_ASSISTANT_TEXT: 'Sorry, I cannot do that.' });
      const bar = p.getByTestId('advice-bar');
      await bar.getByRole('button', { name: /Get advice|Ask again/ }).click();
      const failed = p.getByTestId('no-answer');
      await failed.getByText('Idea AI did not answer').waitFor();
      await failed.getByText(/Nothing was changed\./).waitFor();
      if (await p.getByText('0 suggestions').count()) throw new Error('a failure read as 0 suggestions');
      if (await p.getByText('Sorry, I cannot do that.').count()) throw new Error('the model text is on screen');
      answers({ 'idea-triage': KEEP });
      await failed.getByRole('button', { name: 'Try again' }).click();
      await failed.waitFor({ state: 'detached' });
      await row('Dark theme').getByText('Worth exploring now.').waitFor();
    });
    await s.step('at the daily cap the advice already made stays, and nothing can start a paid turn', async () => {
      const pid = (await api('/projects'))[0].id;
      const cap = async (value) => {
        const r = await p.request.put(`${base}/api/idea-ai/settings?project_id=${pid}`, { data: { daily_cap: value } });
        if (!r.ok()) throw new Error('cap ' + r.status() + await r.text());
      };
      await cap(0.01);
      await p.getByTestId('ai-unavailable').getByText(/daily cap, which starts again at midnight UTC/).waitFor();
      await row('Dark theme').getByText('Worth exploring now.').waitFor();
      await p.getByTestId('advice-card').waitFor();
      if (await p.getByRole('button', { name: /Get advice|Ask again/ }).count()) throw new Error('a paid turn can be started at the cap');
      await cap(100);
      await p.getByTestId('ai-unavailable').waitFor({ state: 'detached' });
    });

    // ---- Ask about ideas
    await s.step('Ask: a failed answer says nothing was changed; Try again lists the sources; a ticket is made only on Create', async () => {
      const text = 'Conflicts are rare';
      const added = await p.request.post(`${base}/api/idea-tickets/IDEA-3/assumption-records`, { data: { text, impact: 'high' } });
      if (!added.ok()) throw new Error('assumption ' + added.status() + await added.text());
      const assumption = async () => {
        const idea = await api('/api/idea-tickets/IDEA-3');
        return (idea.assumption_records ?? idea.assumptions).find((a) => a.text === text);
      };
      const { id } = await assumption();
      await p.getByTestId('triage-back').click();
      await p.getByTestId('ask-button').click();
      const panel = p.getByTestId('ask-panel');
      answers({}, { FAKE_CLAUDE_ASSISTANT_TEXT: 'Just some words.' });
      await panel.getByRole('button', { name: 'What should we test next?' }).click();
      await panel.getByTestId('no-answer').getByText('Idea AI did not answer').waitFor();
      answers({ 'idea-ask': { answer: 'Test the conflicts next.', sources: [{ id: 'IDEA-3' }], actions: [{ kind: 'create_test_ticket', assumption_id: id }] } });
      await panel.getByTestId('no-answer').getByRole('button', { name: 'Try again' }).click();
      const answer = panel.getByTestId('ask-answer');
      await answer.getByText('Test the conflicts next.').waitFor();
      await answer.getByRole('button', { name: 'Dark theme' }).waitFor();
      await answer.getByText(/Read \d+ ideas, 1 assumption/).waitFor();
      await answer.getByRole('button', { name: 'Open the idea' }).waitFor();
      // the other starters stay above the box
      await panel.getByRole('button', { name: 'Which ideas are stale?' }).waitFor();
      await answer.getByRole('button', { name: 'Create test ticket' }).click();
      const dialog = p.getByRole('dialog', { name: 'Create a test ticket' });
      await dialog.getByLabel('Title').waitFor();
      if ((await assumption()).test_ticket_id) throw new Error('a ticket was made without Create');
      await dialog.getByTestId('create-test-confirm').click();
      await answer.getByRole('button', { name: /^Created / }).waitFor();
      if (!(await assumption()).test_ticket_id) throw new Error('the assumption has no test ticket');
      // give the ticket an owner: the digest step further down counts test tickets that have none
      const ticket = (await assumption()).test_ticket_id;
      const pid = (await api('/projects'))[0].id;
      const member = (await api(`/projects/${pid}/members`)).find((m) => m.kind !== 'ai') ?? (await api(`/projects/${pid}/members`))[0];
      const owned = await p.request.patch(`${base}/tickets/${ticket}`, { data: { assignee: member.id } });
      if (!owned.ok()) throw new Error('assignee ' + owned.status() + await owned.text());
      await panel.getByRole('button', { name: 'Close' }).click();
      await panel.waitFor({ state: 'detached' });
    });

    // ---- Shape with AI on the idea page
    const SHAPE = {
      problem: 'Commuters lose drafts when the signal drops.',
      idea: 'Queue the edits on the device and sync them later.',
      assumptions: [
        { text: 'People edit on trains', impact: 'high', cheapest_test: 'Ask five commuters' },
        { text: 'Sync conflicts are rare', impact: 'low', cheapest_test: 'Count conflicts in the edit logs' },
      ],
      effort: 'M',
      why: 'It touches the sync layer and the editor.',
      files: ['server/sync.rs'],
      summary: 'One similar idea exists.',
      items: [{ kind: 'idea', id: 'IDEA-3', title: 'Dark theme', score: 0.42, why: 'Also a switch in the settings.' }],
      answer: 'Start with the commuter interviews.',
    };
    const panel = p.getByTestId('shape-panel');
    const openIdea = async (title) => {
      if (await p.getByTestId('triage-back').count()) await p.getByTestId('triage-back').click();
      else await p.getByRole('button', { name: 'Back to Idea Space' }).click().catch(() => {});
      await view('List').click();
      await p.getByRole('button', { name: 'Exploring' }).click();
      await p.getByText(title, { exact: true }).first().click();
      await p.getByRole('textbox', { name: 'Idea title' }).waitFor();
    };
    const openPanel = async () => {
      if (await panel.count()) return;
      await p.getByTestId('shape-button').click();
      await panel.waitFor();
    };
    const closePanel = async () => {
      await panel.getByRole('button', { name: 'Close', exact: true }).click();
      await panel.waitFor({ state: 'detached' });
    };
    const starter = (name) => panel.getByRole('button', { name, exact: true });
    // POST /shape: the body that was sent and the status that came back
    const shapeCall = (go) => Promise.all([
      p.waitForResponse((r) => /\/api\/idea-ai\/shape$/.test(r.url()) && r.request().method() === 'POST'),
      go(),
    ]).then(([r]) => ({ status: r.status(), body: r.request().postDataJSON() }));
    // how many stand-in AI processes of THIS server are alive (found by the folder in their environment)
    const aiProcesses = () => {
      const marker = path.join(path.dirname(s.server.dirs.uploads), 'fake.env');
      let n = 0;
      for (const pid of fs.readdirSync('/proc').filter((x) => /^\d+$/.test(x))) {
        try {
          if (fs.readFileSync(`/proc/${pid}/comm`, 'utf8').trim() === 'fake-claude' && fs.readFileSync(`/proc/${pid}/environ`, 'utf8').includes(marker)) n += 1;
        } catch {}
      }
      return n;
    };
    const idea2 = () => api('/api/idea-tickets/IDEA-2');

    await s.step('the idea page offers Shape with AI: the panel says what it reads and lists the starters', async () => {
      answers({ 'idea-shape': SHAPE });
      await openIdea('Night theme');
      await p.getByTestId('ai-rail-card').getByRole('button', { name: 'Open chat' }).waitFor();
      await p.getByTestId('shape-button').click();
      await panel.waitFor();
      await panel.getByTestId('shape-runner').getByText(/· local runner$/).waitFor();
      await panel.getByTestId('shape-reading').getByText('This idea').waitFor();
      await panel.getByTestId('shape-empty').getByText(/^Shape this idea with /).waitFor();
      await panel.getByTestId('shape-empty').getByText(/^It reads the idea/).waitFor();
      for (const l of ['Draft the problem and the idea', 'Suggest assumptions and cheapest tests', 'Check what already exists', 'Guess the effort from the code']) await starter(l).waitFor();
      // no assumption yet: no "Cheapest test" starter
      if (await starter('Cheapest test for each').count()) throw new Error('tests starter without assumptions');
      for (const chip of ['Draft the problem', 'Suggest assumptions', 'Anything like this already?']) await starter(chip).waitFor();
      if ((await panel.textContent()).includes('About $')) throw new Error('a price was guessed');
      // beside the page, under its header: the header buttons stay clickable
      const box = await panel.boundingBox();
      const head = await p.locator('.is-page-head').boundingBox();
      if (box.y < head.y + head.height - 1) throw new Error('the panel covers the page header ' + JSON.stringify([box, head]));
      const col = await p.locator('.is-page-col').boundingBox();
      if (col.x + col.width > box.x + 1) throw new Error('the panel covers the page ' + JSON.stringify([col, box]));
      await p.locator('.is-rail').waitFor({ state: 'hidden' });
      await panel.getByRole('button', { name: 'Send' }).isDisabled().then((d) => { if (!d) throw new Error('Send should be disabled while empty'); });
    });
    await s.step('a narrow window: the panel lies over the page with its Close, and no header button is cut off', async () => {
      const size = p.viewportSize();
      for (const width of [1000, 700]) {
        await p.setViewportSize({ width, height: size.height });
        for (const inside of [p.getByTestId('shape-button'), panel.getByRole('button', { name: 'Close', exact: true })]) {
          const box = await inside.boundingBox();
          if (!box || box.x < 0 || box.x + box.width > width + 1) throw new Error(`cut off at ${width}: ${JSON.stringify(box)}`);
        }
        // the header is not under the panel: the button that opened it still takes a click
        await p.getByTestId('shape-button').click({ trial: true });
      }
      await p.setViewportSize(size);
    });
    await s.step('Draft the problem: a draft comes back and "Add to the page" writes it into the idea', async () => {
      const call = await shapeCall(() => starter('Draft the problem and the idea').click());
      if (call.status !== 200 || call.body.kind !== 'problem' || call.body.idea_id !== 'IDEA-2' || !/^shape-/.test(call.body.request_id || '')) throw new Error('shape call ' + JSON.stringify(call));
      await panel.getByText('Draft · problem and idea').waitFor();
      await panel.getByText(SHAPE.problem).waitFor();
      await panel.getByText(SHAPE.idea).waitFor();
      await panel.getByText('suggestions are drafts').waitFor();
      // nothing was written yet
      if ((await idea2()).body?.includes('## Problem')) throw new Error('written before Add');
      await panel.getByRole('button', { name: 'Add to the page' }).click();
      await panel.getByRole('button', { name: 'Added', exact: true }).waitFor();
      const body = (await idea2()).body;
      if (!body.includes('## Problem') || !body.includes(SHAPE.problem) || !body.includes('## Idea')) throw new Error('body ' + body);
      // the chips stay once the chat has a turn
      await starter('Anything like this already?').waitFor();
    });
    await s.step('the page text the AI wrote has the AI chip until a person edits it', async () => {
      await p.getByTestId('page-ai-chip').getByText('Added from AI chat').waitFor();
    });
    await s.step('Suggest assumptions: add one, then "Add all" skips it', async () => {
      await closePanel();
      await openPanel();
      const call = await shapeCall(() => starter('Suggest assumptions').click());
      if (call.body.kind !== 'assumptions') throw new Error('kind ' + call.body.kind);
      await panel.getByText('2 things have to be true for this to work. Add the ones you agree with:').waitFor();
      await panel.getByText('Cheapest test: Ask five commuters').waitFor();
      await panel.getByText('Cheapest test: Count conflicts in the edit logs').waitFor();
      const card = (text) => panel.getByTestId('draft-assumption').filter({ hasText: text });
      await card('People edit on trains').getByRole('button', { name: 'Add', exact: true }).dblclick();
      await card('People edit on trains').getByText('Added', { exact: true }).waitFor();
      let a = (await idea2()).assumptions;
      if (a.length !== 1 || a[0].text !== 'People edit on trains' || a[0].impact !== 'high') throw new Error('after one ' + JSON.stringify(a));
      // the edited words are what gets added, and closing the panel loses neither them nor what was added
      await panel.getByRole('button', { name: 'Edit', exact: true }).last().click();
      await panel.getByRole('textbox', { name: 'Assumption 2' }).fill('Sync conflicts are rare in practice');
      await closePanel();
      await openPanel();
      if ((await panel.getByRole('textbox', { name: 'Assumption 2' }).inputValue()) !== 'Sync conflicts are rare in practice') throw new Error('the edit was lost');
      await card('People edit on trains').getByText('Added', { exact: true }).waitFor();
      await panel.getByRole('button', { name: 'Done', exact: true }).click();
      await panel.getByRole('button', { name: 'Add the other 1' }).click();
      await card('Sync conflicts are rare in practice').getByText('Added', { exact: true }).waitFor();
      a = (await idea2()).assumptions;
      if (a.length !== 2) throw new Error('Add all duplicated or missed: ' + JSON.stringify(a.map((x) => x.text)));
      if (a.some((x) => x.ai !== true)) throw new Error('assumptions added from a draft should carry the AI mark: ' + JSON.stringify(a.map((x) => x.ai)));
      if (a[1].text !== 'Sync conflicts are rare in practice') throw new Error('not the edited words ' + a[1].text);
      // the price of an answer stands under the box once a run has told it
      await panel.getByText(/About \$\d+\.\d+ per answer · suggestions are drafts/).waitFor();
      await closePanel();
      await p.getByRole('tab', { name: /^Assumptions/ }).click();
      await p.getByText('An assumption added from the chat keeps a purple AI chip until you edit it. Then it is yours.').waitFor();
      await p.getByRole('tab', { name: 'Page' }).click();
      await openPanel();
    });
    await s.step('Cheapest test for each assumption: create a test ticket and post one to the comments', async () => {
      const a = (await idea2()).assumptions;
      const byText = Object.fromEntries(a.map((x) => [x.text, x.id]));
      answers({ 'idea-shape': { ...SHAPE, tests: [
        { assumption_id: byText['People edit on trains'], test: 'Interview five commuters about editing offline' },
        { assumption_id: byText['Sync conflicts are rare in practice'], test: 'Count the conflicts in last month\'s edit logs' },
      ] } });
      await closePanel();
      await openPanel();
      const call = await shapeCall(() => starter('Cheapest test for each').click());
      if (call.body.kind !== 'tests') throw new Error('kind ' + call.body.kind);
      await panel.getByText('Draft · cheapest test for each').waitFor();
      const one = panel.locator('.is-draft-item').filter({ hasText: 'Interview five commuters' });
      await one.getByText('People edit on trains').waitFor();
      await one.getByRole('button', { name: 'Create test ticket' }).click();
      await p.getByText(/^Created ALP-\d+$/).first().waitFor();
      await one.getByRole('button', { name: 'Created', exact: true }).waitFor();
      const after = (await idea2()).assumptions.find((x) => x.id === byText['People edit on trains']);
      if (after.state !== 'testing' || !/^ALP-\d+$/.test(after.test_ticket_id || '')) throw new Error('assumption after the test ticket ' + JSON.stringify(after));
      const two = panel.locator('.is-draft-item').filter({ hasText: 'Count the conflicts' });
      await two.getByRole('button', { name: 'Post to comments' }).click();
      await p.getByText('Posted to comments').first().waitFor();
      const comments = await api('/api/idea-tickets/IDEA-2/comments');
      if (!comments.some((c) => c.body.includes('Cheapest test for “Sync conflicts are rare in practice”'))) throw new Error('comment missing ' + JSON.stringify(comments));
    });
    const turns = path.join(s.server.dirs.repo, '..', 'idea-turns.jsonl');
    const lastTurn = () => JSON.parse(fs.readFileSync(turns, 'utf8').trim().split('\n').pop());
    const flag = (turn, name) => turn.args[turn.args.indexOf(name) + 1];
    await s.step('Guess the effort: "Use as effort guess" saves it on the idea', async () => {
      answers({ 'idea-shape': SHAPE }, { FAKE_CLAUDE_PROMPTS: turns });
      await closePanel();
      await openPanel();
      const call = await shapeCall(() => starter('Effort guess').click());
      if (call.body.kind !== 'effort') throw new Error('kind ' + call.body.kind);
      await panel.getByText('Draft · effort guess').waitFor();
      await panel.getByText('(AI estimate)').first().waitFor();
      await panel.getByText('It touches the sync layer and the editor.').waitFor();
      await panel.getByText('Based on: server/sync.rs').waitFor();
      await panel.getByRole('button', { name: 'Use as effort guess' }).click();
      await panel.getByRole('button', { name: 'Saved', exact: true }).waitFor();
      const i = await idea2();
      const guess = i.effort_guess ?? i.effortGuess;
      if (guess !== 'M (AI estimate)') throw new Error('effort guess ' + guess);
    });
    await s.step('the Idea AI only reads: no MCP server, only Glob for the effort guess, the idea is in the prompt', async () => {
      const turn = lastTurn();
      if (flag(turn, '--tools') !== 'Glob') throw new Error('--tools ' + flag(turn, '--tools'));
      if (flag(turn, '--permission-mode') !== 'dontAsk') throw new Error('mode ' + flag(turn, '--permission-mode'));
      if (flag(turn, '--mcp-config') !== '{"mcpServers":{}}' && flag(turn, '--mcp-config') !== '{"mcpServers": {}}') throw new Error('mcp ' + flag(turn, '--mcp-config'));
      if (turn.args.includes('--plugin-dir')) throw new Error('an idea turn got plugins');
      if (!turn.prompt.includes('Night theme')) throw new Error('the prompt does not carry the idea: ' + turn.prompt.slice(0, 300));
    });
    await s.step('"Read the linked repository" off: no effort guess, and the panel says why', async () => {
      const pid = (await api('/projects'))[0].id;
      const put = (read_repo) => p.request.put(`${base}/api/idea-ai/settings?project_id=${pid}`, { data: { read_repo } });
      await put(false);
      const reload = async () => {
        await p.reload();
        await p.getByRole('button', { name: 'Idea Space' }).click();
        await openIdea('Night theme');
      };
      await reload();
      await openPanel();
      await panel.getByText(/No effort guess: .Read the linked repository. is off/).waitFor();
      if (await starter('Effort guess').count()) throw new Error('the effort starter is still there');
      const before = fs.readFileSync(turns, 'utf8');
      const refused = await p.request.post(`${base}/api/idea-ai/shape`, { data: { idea_id: 'IDEA-2', kind: 'effort' } });
      const detail = (await refused.json()).detail;
      if (refused.status() !== 409 || detail.code !== 'no_repo') throw new Error('effort with the switch off: ' + refused.status() + ' ' + JSON.stringify(detail));
      if (fs.readFileSync(turns, 'utf8') !== before) throw new Error('a refused effort guess started the CLI');
      await put(true);
      await reload();
      await openPanel();
    });
    await s.step('Check what already exists: the similar idea is listed and opens', async () => {
      await closePanel();
      await openPanel();
      const call = await shapeCall(() => starter('Anything like this already?').click());
      if (call.body.kind !== 'exists') throw new Error('kind ' + call.body.kind);
      await panel.getByText('What already exists').waitFor();
      await panel.getByText('One similar idea exists.').waitFor();
      await panel.getByText('Also a switch in the settings.').waitFor();
      const item = panel.locator('.is-draft-item').filter({ hasText: 'Also a switch in the settings.' });
      await item.getByText('Idea', { exact: true }).waitFor();
      await item.getByText('IDEA-3').waitFor();
      if (/NaN|similar\b|%/.test(await item.textContent())) throw new Error('a score is shown: ' + await item.textContent());
      await panel.getByRole('button', { name: 'Dark theme' }).click();
      await p.waitForFunction(() => document.querySelector('[aria-label="Idea title"]')?.value === 'Dark theme');
    });
    await s.step('what already exists: a Docs page in the list opens in Docs', async () => {
      const pid = (await api('/projects'))[0].id;
      const made = await p.request.post(`${base}/projects/${pid}/docs/pages`, { data: { title: 'Sync notes', markdown: 'How sync works.\n' } });
      if (!made.ok()) throw new Error('doc ' + made.status() + await made.text());
      answers({ 'idea-shape': { summary: 'A page is about this.', items: [{ id: (await made.json()).id, title: 'x', why: 'About syncing.' }] } });
      await openIdea('Night theme');
      await openPanel();
      await starter('Anything like this already?').click();
      const item = panel.locator('.is-draft-item').filter({ hasText: 'About syncing.' });
      await item.getByText('Docs page', { exact: true }).waitFor();
      await item.getByRole('button', { name: 'Sync notes' }).click();
      await p.getByText('How sync works.').waitFor();
      await p.getByRole('button', { name: 'Idea Space' }).click();
      answers({ 'idea-shape': SHAPE });
    });
    await s.step('ask a question: the answer is posted to the comments and saved to the log', async () => {
      await openIdea('Night theme');
      await openPanel();
      const input = panel.getByRole('textbox', { name: 'Ask about this idea' });
      await input.fill('What should I do first?');
      const call = await shapeCall(() => input.press('Enter'));
      if (call.body.kind !== 'ask' || call.body.question !== 'What should I do first?') throw new Error('call ' + JSON.stringify(call));
      await panel.locator('.is-turn-you').filter({ hasText: 'What should I do first?' }).waitFor();
      await panel.getByText(SHAPE.answer).waitFor();
      if ((await input.inputValue()) !== '') throw new Error('the question box was not cleared');
      await panel.getByRole('button', { name: 'Post to comments' }).click();
      await p.getByText('Posted to comments').first().waitFor();
      await panel.getByRole('button', { name: 'Save to log' }).click();
      await panel.getByRole('button', { name: 'Research', exact: true }).click();
      await panel.getByRole('button', { name: 'Saved to the log' }).waitFor();
      const comments = await api('/api/idea-tickets/IDEA-2/comments');
      if (!comments.some((c) => c.body === SHAPE.answer)) throw new Error('answer comment missing');
      const log = await api('/api/idea-tickets/IDEA-2/log');
      const entry = log.find((l) => l.body === SHAPE.answer);
      if (!entry || entry.kind !== 'research') throw new Error('log entry ' + JSON.stringify(log));
      if (!entry.ai || entry.author === 'user') throw new Error("the entry is not in the AI's name " + JSON.stringify(entry));
    });
    await s.step("the answer is saved into the idea's folder, and the file says which AI wrote it", async () => {
      const name = panel.getByRole('textbox', { name: "File name in the idea's folder" });
      await name.fill('../outside.md');
      await panel.getByRole('button', { name: 'Save to workspace' }).click();
      await panel.getByTestId('ai-save').getByRole('alert').waitFor();
      await name.fill('research/first-step.md');
      await panel.getByRole('button', { name: 'Save to workspace' }).click();
      await panel.getByRole('button', { name: 'Saved to workspace' }).waitFor();
      const ws = await api('/tickets/IDEA-2/workspace');
      const files = ws.files.filter((f) => !f.is_dir).map((f) => f.name);
      if (files.join() !== 'research/first-step.md') throw new Error('files ' + files);
      await p.getByTestId('tab-workspace').click();
      await p.getByTestId('workspace-tab').getByText(/^by /).waitFor();
    });
    await s.step('Stop ends a running request: the turn says it was stopped and Try again works', async () => {
      answers({ 'idea-shape': SHAPE }, { FAKE_CLAUDE_ASSISTANT_WAIT: '60' });
      const input = panel.getByRole('textbox', { name: 'Ask about this idea' });
      await input.fill('A slow question');
      const sent = p.waitForRequest((r) => /\/api\/idea-ai\/shape$/.test(r.url()));
      await input.press('Enter');
      const req = (await sent).postDataJSON();
      await panel.getByText(/Reading the idea/).waitFor();
      const stop = panel.getByTestId('shape-stop');
      // the request is running a stand-in AI process (it waits 60 s): this also proves the process check below can see it
      for (let i = 0; i < 40 && aiProcesses() === 0; i++) await p.waitForTimeout(100);
      if (aiProcesses() < 1) throw new Error('the running request has no AI process');
      const stopped = p.waitForResponse((r) => r.url().endsWith(`/api/idea-ai/shape/${req.request_id}/stop`));
      await stop.click();
      const res = await stopped;
      const body = await res.json();
      if (res.status() !== 200 || body.stopped !== true) throw new Error('stop answered ' + res.status() + JSON.stringify(body));
      const gone = panel.getByTestId('shape-stopped');
      await gone.waitFor();
      for (let i = 0; i < 50 && aiProcesses() > 0; i++) await p.waitForTimeout(100);
      // the process of the stopped request must not go on (and be paid for) after Stop
      if (aiProcesses() !== 0) throw new Error('Stop left the AI process running (' + aiProcesses() + ')');
      await gone.getByText('Stopped.').waitFor();
      // stopping again: nothing is running any more
      const again = await p.request.post(`${base}/api/idea-ai/shape/${req.request_id}/stop`);
      if ((await again.json()).stopped !== false) throw new Error('second stop should say false');
      answers({ 'idea-shape': SHAPE });
      const retry = await shapeCall(() => gone.getByRole('button', { name: 'Try again' }).click());
      if (retry.status !== 200 || retry.body.question !== 'A slow question') throw new Error('retry ' + JSON.stringify(retry));
      await panel.getByText(SHAPE.answer).last().waitFor();
      await gone.waitFor({ state: 'detached' });
    });
    await s.step('an idea that left the open stages offers no Shape with AI: nothing could be added to it', async () => {
      await openPanel();
      const move = async (to, more = {}) => {
        const r = await p.request.post(`${base}/api/idea-tickets/IDEA-2/stage`, { data: { to, ...more } });
        if (!r.ok()) throw new Error(`stage ${to} ${r.status()} ${await r.text()}`);
      };
      await move('archived', { archive_reason: 'too_big' });
      await panel.waitFor({ state: 'detached' });
      if (await p.getByTestId('shape-button').count()) throw new Error('the header still offers Shape with AI');
      if (await p.getByTestId('ai-rail-card').count()) throw new Error('the card still offers the chat');
      await move('exploring');
      await p.getByTestId('shape-button').waitFor();
      await openPanel();
    });
    await s.step('an answer that cannot be used shows the error with Try again', async () => {
      s.server.fake({ FAKE_CLAUDE_MODE: 'assistant', FAKE_CLAUDE_ASSISTANT_BY_SKILL: JSON.stringify({ 'idea-shape': null }), FAKE_CLAUDE_ASSISTANT_TEXT: '' });
      const input = panel.getByRole('textbox', { name: 'Ask about this idea' });
      await input.fill('Will this fail?');
      await input.press('Enter');
      const banner = panel.getByRole('alert');
      await banner.getByText(/could not answer$/).waitFor();
      await banner.getByText(/Nothing was changed/).waitFor();
      await banner.getByRole('button', { name: 'Open AI settings' }).waitFor();
      answers({ 'idea-shape': { answer: 'Now it works.' } });
      await banner.getByRole('button', { name: 'Try again' }).click();
      await panel.getByText('Now it works.').waitFor();
      await banner.waitFor({ state: 'detached' });
    });

    // ---- Prepare the ticket in the Promote dialog, and the digest's "Open Inbox"
    await s.step('with the cap used up, the idea page\'s AI bar says why and offers nothing to press', async () => {
      const pid = (await api('/projects'))[0].id;
      const cap = (daily_cap) => p.request.put(`${base}/api/idea-ai/settings?project_id=${pid}`, { data: { daily_cap } });
      const showBar = async () => {
        await p.reload();
        await p.getByRole('button', { name: 'Idea Space' }).click();
        await openIdea('Night theme');
        await p.getByTestId('idea-editor').getByRole('paragraph').filter({ hasText: SHAPE.problem }).click({ clickCount: 3 });
        await p.getByRole('button', { name: 'AI on the selection' }).click();
        const bar = p.getByRole('toolbar', { name: 'AI on the selection' });
        await bar.waitFor();
        return bar;
      };
      await cap(0.01);
      let bar = await showBar();
      await bar.getByRole('status').getByText(/AI budget for these ideas is used up/).waitFor();
      for (const a of ['improve', 'shorten', 'fix_spelling', 'explain', 'ask']) {
        if (!(await bar.getByTestId(`ea-bar-${a}`).isDisabled())) throw new Error(a + ' can still be pressed');
      }
      await cap(1);
      bar = await showBar();
      if (await bar.getByTestId('ea-bar-improve').isDisabled()) throw new Error('improve stays disabled under the cap');
      if (await bar.getByRole('status').count()) throw new Error('a reason is shown under the cap');
      await openPanel();
    });
    await s.step('Promote > Draft with AI fills the title, description with criteria, and a split into sub-tickets', async () => {
      answers({ 'idea-prepare-ticket': {
        title: 'Edit offline and sync later',
        description: 'Queue edits on the device while there is no signal.',
        acceptance_criteria: ['Edits survive a restart', 'Edits sync when the signal is back'],
        sub_tickets: ['Local edit queue', 'Sync on reconnect'],
      } });
      await closePanel();
      await p.getByTestId('promote').click();
      const d = p.getByTestId('promote-dialog');
      await d.waitFor();
      await d.getByRole('textbox', { name: 'Ticket title' }).waitFor();
      const posted = p.waitForResponse((r) => r.url().endsWith('/api/idea-ai/prepare-ticket') && r.request().method() === 'POST');
      await d.getByTestId('draft-with-ai').click();
      const res = await posted;
      if (res.status() !== 200 || res.request().postDataJSON().idea_id !== 'IDEA-2') throw new Error('prepare call ' + res.status() + res.request().postData());
      await d.getByText('Drafted by Idea AI. Edit what you want before Create.').waitFor();
      if ((await d.getByRole('textbox', { name: 'Ticket title' }).inputValue()) !== 'Edit offline and sync later') throw new Error('title not filled');
      await d.getByText('Queue edits on the device while there is no signal.').first().waitFor();
      await d.getByText('Edits survive a restart').first().waitFor();
      await d.getByRole('textbox', { name: 'Sub-ticket 1' }).waitFor();
      if ((await d.getByRole('textbox', { name: 'Sub-ticket 1' }).inputValue()) !== 'Local edit queue') throw new Error('sub-ticket 1');
      if ((await d.getByRole('textbox', { name: 'Sub-ticket 2' }).inputValue()) !== 'Sync on reconnect') throw new Error('sub-ticket 2');
      // nothing is created until Create
      if ((await idea2()).stage === 'building') throw new Error('promoted by Draft with AI');
    });
    await s.step('Create ticket from the draft: the ticket and its sub-tickets exist', async () => {
      const d = p.getByTestId('promote-dialog');
      // a high-impact assumption is still open: promoting anyway needs the tick
      await d.getByRole('checkbox', { name: 'I understand, promote anyway' }).check();
      await d.getByTestId('create-ticket').click();
      await p.getByText(/^Created ALP-\d+$/).first().waitFor();
      await d.waitFor({ state: 'detached' });
      const i = await idea2();
      if (i.stage !== 'building' || !i.ticket) throw new Error('idea ' + i.stage + ' ' + JSON.stringify(i.ticket));
      const tk = await api('/tickets/' + i.ticket.id);
      if (tk.title !== 'Edit offline and sync later') throw new Error('ticket title ' + tk.title);
      if (!/Edits survive a restart/.test(tk.description || '')) throw new Error('criteria missing from the ticket');
    });
    await s.step('Draft with AI that cannot be used says so and changes nothing', async () => {
      // Dark theme is still in the Inbox: open its page from Triage
      await p.getByRole('button', { name: 'Back to Idea Space' }).click().catch(() => {});
      await p.getByRole('button', { name: /^Inbox/ }).click();
      await p.getByRole('region', { name: 'Idea in focus' }).getByRole('button', { name: 'Open the page' }).click();
      await p.getByRole('textbox', { name: 'Idea title' }).waitFor();
      answers({ 'idea-prepare-ticket': { description: 'no title' } });
      await p.getByTestId('promote').click();
      const d = p.getByTestId('promote-dialog');
      await d.waitFor();
      await d.getByTestId('draft-with-ai').click();
      await d.getByText(/Nothing was changed/).waitFor();
      if ((await d.getByRole('textbox', { name: 'Ticket title' }).inputValue()) !== 'Dark theme') throw new Error('title changed');
      await d.getByRole('button', { name: 'Cancel' }).click();
      await d.waitFor({ state: 'detached' });
    });
    await s.step('the weekly digest is off: the list says nothing, the Inbox offers to turn it on', async () => {
      await p.getByRole('button', { name: 'Back to Idea Space' }).click().catch(() => {});
      const nav = p.getByRole('complementary', { name: 'Project navigation' }).getByRole('button', { name: /^Idea Space/ });
      if ((await nav.getAttribute('aria-pressed')) !== 'true') await nav.click();
      await nav.and(p.locator('[aria-pressed="true"]')).waitFor();
      await p.getByRole('button', { name: /^Inbox/ }).waitFor();
      if (await p.getByTestId('digest-card').count()) throw new Error('a digest card on the list before any digest');
      await openInbox();
      const card = p.getByTestId('digest-card');
      await card.getByText('Weekly grooming is off.').waitFor();
      await card.getByRole('button', { name: 'Turn on' }).click();
      await card.getByText('Weekly grooming is on.').waitFor();
    });
    await s.step('Write it now: the finding is counted by the board, the AI adds its sentence, Review opens the test', async () => {
      answers({ 'idea-digest': { text: 'Give the test an owner first.' } });
      const card = p.getByTestId('digest-card');
      const posted = p.waitForResponse((r) => r.url().endsWith('/api/idea-ai/digest/run') && r.request().method() === 'POST');
      await card.getByRole('button', { name: 'Write it now' }).click();
      const res = await posted;
      if (res.status() !== 201) throw new Error('digest/run ' + res.status());
      const tests = card.locator('[data-kind="tests"]');
      await tests.getByText('1 test').waitFor();
      await tests.getByText(/has no owner/).waitFor();
      await card.getByText('Give the test an owner first.').waitFor();
      await card.getByText(/read \d+ ideas?/).waitFor();
      await tests.getByRole('button', { name: 'Review' }).click();
      const ticket = p.getByRole('dialog').first();
      await ticket.waitFor();
      await ticket.getByRole('button', { name: 'Close', exact: true }).first().click();
      await ticket.waitFor({ state: 'detached' });
    });
    await s.step('the digest is on the list too, Hide closes it for good, and with AI help off there is no card', async () => {
      // a ticket opens over its board, so the way back is the sidebar
      await p.getByRole('complementary', { name: 'Project navigation' }).getByRole('button', { name: /^Idea Space/ }).click();
      const card = p.getByTestId('digest-card');
      await card.getByText('Give the test an owner first.').waitFor();
      await card.getByRole('button', { name: 'Hide' }).click();
      await card.waitFor({ state: 'detached' });
      await openInbox();
      await card.getByText('Weekly grooming is on.').waitFor();
      const pid = (await api('/projects'))[0].id;
      const res = await p.request.put(`${base}/api/idea-ai/settings?project_id=${pid}`, { data: { enabled: false } });
      if (!res.ok()) throw new Error('settings ' + res.status());
      await p.getByTestId('triage-back').click();
      await openInbox();
      await card.waitFor({ state: 'detached' });
    });
  },
};
