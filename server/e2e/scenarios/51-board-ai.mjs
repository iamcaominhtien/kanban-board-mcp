import path from 'node:path';
import { boardAskSteps } from '../lib/boardAsk.mjs';
import { closeTicket, ensureProject, openTicket } from '../lib/ui.mjs';

// Board AI makes its round by itself: before the first round the panel says when it comes; the full round is set to
// two minutes from now, the server's clock passes it, and without a click the panel lists what was found, when the
// round was and when the next look and round come. No AI is asked: the project never turned it on.
// Then Board AI tidies: the owner lets it do three small things and turns the AI's help on, a round does them, one is
// undone and stays away, and a Yes raises a priority.
// Last it asks its teams: off until the owner turns it on; a quiet team is asked once and answers on the ticket, a
// team that is blocked becomes one suggestion with its own words, and "Ask the team" asks at once.
// The Log looks after itself: a check, a yes before old texts are emptied, and a changed entry that is named.
export default {
  name: 'Board AI: the round by itself, what it tidies, Undo and Yes',
  group: 'ai',
  clock: true,
  async run(s) {
    const p = s.page;
    const base = s.server.base;
    const api = async (method, path, data) => {
      const r = await p.request.fetch(`${base}${path}`, { method, data });
      if (!r.ok()) throw new Error(`${method} ${path} answered ${r.status()} ${await r.text()}`);
      return r.json();
    };
    const ids = {};
    const health = () => p.getByRole('dialog', { name: 'Board AI' });
    const openSettings = async () => {
      await health().getByRole('button', { name: 'Settings', exact: true }).click();
      await health().getByTestId('health-settings').waitFor();
    };

    await s.step('the first look: three choices, nothing else, until somebody chose "Only tell me"', async () => {
      await ensureProject(s);
      ids.project = (await api('GET', '/projects')).find((x) => x.name === 'Alpha').id;
      // the board looks at a new project at once, and finds nothing while it is empty
      // asked from here: waitForFunction does not await what its function returns, so it would not wait
      for (let i = 0; !(await api('GET', `/projects/${ids.project}/board-ai/rounds`)).length; i += 1) {
        if (i === 300) throw new Error('no first look in 30 s');
        await p.waitForTimeout(100);
      }
      await p.getByTestId('board-health-chip').click();
      const d = health();
      const first = d.getByTestId('first-look');
      await first.getByText('Board AI can look after this board').waitFor();
      await first.getByTestId('card-help').getByText('Suggested').waitFor();
      await first.getByText(/Uses your Claude plan once a day/).waitFor();
      if (await d.getByLabel('Ask Board AI').count()) throw new Error('the page is behind the first look');
      await first.getByRole('button', { name: 'Choose: Only tell me' }).click();
      await first.waitFor({ state: 'detached' });
      const { schedule } = await api('GET', `/projects/${ids.project}/ai/assist/health`);
      if (schedule.ai || schedule.ask_teams || schedule.may.comment !== 'leaves' || !schedule.chosen)
        throw new Error('the choice: ' + JSON.stringify(schedule));
      await d.getByTestId('desk-day').getByText('Board AI looks after this board now.').waitFor();
      await d.getByTestId('teams-say').getByText('This project has no AI team, so there is nobody to ask.').waitFor();
    });

    await s.step('before the first round the page says when it comes', async () => {
      const d = health();
      await d.getByText(/Not checked yet · Board AI · Alpha/).waitFor();
      await d.getByText(/No round yet\. The first is (today|tomorrow|on \w+) at \d\d:\d\d \(08:00 on the server\)\./).waitFor();
      await d.getByText('Nothing to show yet').waitFor();
      await d.getByText('Press “Check the board now” when you do not want to wait.').waitFor();
      await d.getByRole('button', { name: 'Close' }).click();
      await d.waitFor({ state: 'detached' });
    });

    await s.step('an urgent ticket nobody has, and one that was due yesterday', async () => {
      const urgent = await api('POST', `/projects/${ids.project}/tickets`, { title: 'Renew the certificate', priority: 'critical' });
      await api('PATCH', `/tickets/${urgent.id}/status`, { status: 'todo' });
      const yesterday = new Date(Date.now() - 36 * 3600 * 1000).toISOString().slice(0, 10);
      await api('POST', `/projects/${ids.project}/tickets`, { title: 'Send the report', due_date: yesterday });
      await p.getByTestId('board-health-chip').click();
      await health().waitFor();
    });

    await s.step('the full round is set to two minutes from now, on weekends too', async () => {
      const d = health();
      await openSettings();
      await d.getByRole('button', { name: 'Look at the board: Every hour' }).waitFor();
      // the server's clock is not this browser's: the settings say what 08:00 there is here
      await d.getByText(/08:00 on the server is \d\d:\d\d for you\./).waitFor();
      await d.getByRole('switch', { name: 'Let AI help with the round', checked: false }).waitFor();
      await d.getByRole('switch', { name: 'On weekends too' }).click();
      await d.getByRole('switch', { name: 'On weekends too', checked: true }).waitFor();
      // the server reads the time in its own zone: the next full round, told in UTC, says what that zone is
      const { next_full: next } = await api('GET', `/projects/${ids.project}/ai/assist/health`);
      const minutes = (date) => date.getUTCHours() * 60 + date.getUTCMinutes();
      const east = (8 * 60 - minutes(new Date(next)) + 36 * 60) % (24 * 60) - 12 * 60;
      const soon = (minutes(new Date()) + east + 2 + 24 * 60) % (24 * 60);
      ids.time = [Math.floor(soon / 60), soon % 60].map((n) => String(n).padStart(2, '0')).join(':');
      await d.getByRole('button', { name: 'Full round: Weekdays at 08:00' }).click();
      await d.getByLabel('Time').fill(ids.time);
      await d.getByRole('button', { name: 'Save' }).click();
      await d.getByRole('button', { name: `Full round: Weekdays at ${ids.time}` }).waitFor();
      await d.getByRole('button', { name: 'Settings', exact: true }).click();
      await d.getByTestId('health-settings').waitFor({ state: 'detached' });
      await d.getByText(/No round yet\. The first is today at \d\d:\d\d \(\d\d:\d\d on the server\)\./).waitFor();
    });

    await s.step('the time passes: the round is made by itself and the open panel shows it', async () => {
      await s.clock.forward(3 / 60);
      const d = health();
      await d.getByText(/Last round (today|yesterday) at \d\d:\d\d, without AI: AI help is off\./).waitFor({ timeout: 60000 });
      await d.getByText(/Next look (tomorrow )?at \d\d:\d\d, next round tomorrow at \d\d:\d\d \(\d\d:\d\d on the server\)\./).waitFor();
      await d.getByTestId('insight-unassigned').getByText('Renew the certificate').waitFor();
      await d.getByTestId('insight-at_risk').getByText('Send the report').waitFor();
      await d.getByTestId('found-count').getByText(/^2$/).waitFor();
      const rounds = await api('GET', `/projects/${ids.project}/board-ai/rounds`);
      const full = rounds.filter((r) => r.kind === 'full');
      s.note('rounds', rounds.map((r) => [r.kind, r.found, r.new, r.ai]));
      if (full.length !== 1) throw new Error('expected one full round: ' + JSON.stringify(rounds));
      const [one] = full;
      if (one.found !== 2 || one.new !== 2 || one.ai !== 'off' || one.run_id !== null || one.error !== null || !one.ended_at)
        throw new Error('the round: ' + JSON.stringify(one));
    });

    await s.step('a ticket opened from a finding is shown: the panel closes first', async () => {
      const key = health().getByTestId('insight-unassigned').getByRole('button', { name: /^[A-Z0-9]+-\d+$/ });
      const name = await key.innerText();
      await key.click();
      await health().waitFor({ state: 'detached' });
      await p.getByRole('dialog', { name: `Ticket ${name}` }).waitFor();
    });

    const tickets = async () => {
      const all = await api('GET', `/projects/${ids.project}/tickets`);
      return all.tickets ?? all;
    };
    const ticket = async (id) => (await tickets()).find((t) => t.id === id);
    const actions = async () => (await api('GET', `/projects/${ids.project}/board-ai/actions`)).items;
    // a press on "Check the board now" is over when one more round has its end
    const checkNow = async () => {
      const ended = async () =>
        (await api('GET', `/projects/${ids.project}/board-ai/rounds`)).filter((r) => r.kind === 'full' && r.ended_at).length;
      const before = await ended();
      await health().getByRole('button', { name: 'Check the board now' }).click();
      for (let i = 0; (await ended()) === before; i += 1) {
        if (i === 600) throw new Error('the round did not end in 60 s');
        await p.waitForTimeout(100);
      }
    };

    await s.step('the owner lets it add tags, link and comment by itself, and turns the AI on', async () => {
      await closeTicket(s);
      const create = (data) => api('POST', `/projects/${ids.project}/tickets`, data);
      ids.untagged = (await create({ title: 'Import old boards' })).id;
      await create({ title: 'Export to CSV', tags: ['import'] });
      ids.shared = (await create({ title: 'Shared importer' })).id;
      ids.names = (await create({ title: 'Read the old format', description: `see ${ids.shared}` })).id;
      ids.urgent = (await create({ title: 'Rotate the API key', priority: 'high' })).id;
      await api('PATCH', `/tickets/${ids.urgent}/status`, { status: 'todo' });
      s.server.signIn();
      const answer = {
        order: [],
        insights: [],
        summary: 'Two things to tidy.',
        actions: [
          { kind: 'tag', ticket_id: ids.untagged, new: 'import', reason: 'It is about the import.' },
          { kind: 'link', ticket_id: ids.names, new: ids.shared, reason: 'The description names it.' },
        ],
      };
      s.server.fake({ FAKE_CLAUDE_MODE: 'assistant', FAKE_CLAUDE_ASSISTANT_JSON: JSON.stringify(answer) });

      // the header button counts what needs action, and a toast offers "Open Board AI" too
      await p.getByTestId('board-health-chip').click();
      const d = health();
      await openSettings();
      const may = d.getByTestId('may-settings');
      const stored = async () => (await api('GET', `/projects/${ids.project}/ai/assist/health`)).schedule.may;
      for (const [name, key] of [['Add a tag', 'tag'], ['Link two tickets', 'link'], ['Comment on what is missing', 'comment']]) {
        const group = may.getByRole('group', { name, exact: true });
        // "Only tell me" left the comments out
        await group.getByRole('radio', { name: key === 'comment' ? 'Leaves it' : 'Asks me', checked: true }).waitFor();
        await group.getByRole('radio', { name: 'Does it' }).check();
        for (let i = 0; (await stored())?.[key] !== 'does'; i += 1) {
          if (i === 100) throw new Error(`"${name}" was not saved: ` + JSON.stringify(await stored()));
          await p.waitForTimeout(100);
        }
        await group.getByRole('radio', { name: 'Does it', checked: true }).waitFor();
      }
      // a change of priority can be asked or done; a date can only be asked
      await may.getByRole('group', { name: 'Set or move a date' }).getByRole('radio', { name: /Does it/, disabled: true }).waitFor();
      await d.getByRole('switch', { name: 'Let AI help with the round' }).click();
      await d.getByRole('switch', { name: 'Let AI help with the round', checked: true }).waitFor();
      await d.getByRole('button', { name: 'Settings', exact: true }).click();
      await d.getByTestId('health-settings').waitFor({ state: 'detached' });
    });

    await s.step('a round tidies: done for you, and a priority waits for a yes', async () => {
      // a ticket a person changed in the last 30 minutes is changed only with a yes
      await s.clock.forward(1);
      await checkNow();
      const done = health().getByTestId('done-for-you');
      await done.getByText(/^Since (yesterday|today) at \d\d:\d\d\.$/).waitFor();
      await done.getByRole('link', { name: 'See all in the log' }).waitFor();
      // from the heading of the page the arrow lands on the Yes of the first suggestion
      await health().getByRole('heading', { name: 'Board AI' }).focus();
      await p.keyboard.press('ArrowDown');
      const onYes = await p.evaluate(() => document.activeElement?.getAttribute('data-key'));
      if (onYes !== 'y') throw new Error('the arrow did not reach a Yes: ' + onYes);
      await done.getByTestId('done-tag').getByText('Added the tag “import”').waitFor();
      await done.getByTestId('done-link').getByText(`Linked to ${ids.shared}`).waitFor();
      await done.getByTestId('done-comment').getByText(ids.urgent).waitFor();
      const asks = health().getByTestId('needs-yes');
      await asks.getByTestId('suggestion-priority').waitFor();
      const tagged = await ticket(ids.untagged);
      if (JSON.stringify(tagged.tags) !== '["import"]') throw new Error('tags: ' + JSON.stringify(tagged.tags));
      s.note('actions', (await actions()).map((a) => [a.kind, a.state, a.by]));
    });

    await s.step('Undo takes the tag back, and another round does not add it again', async () => {
      const row = health().getByTestId('done-for-you').getByTestId('done-tag');
      // U answers the row that has the focus
      await row.getByRole('button', { name: `Undo: Added the tag “import”, ${ids.untagged}` }).focus();
      await p.keyboard.press('u');
      await row.getByText(/^Put back: /).waitFor();
      if ((await ticket(ids.untagged)).tags.length) throw new Error('the tag is still there');
      await api('POST', `/projects/${ids.project}/tickets`, { title: 'Something new to look at' });
      await s.clock.forward(24);
      await checkNow();
      if ((await ticket(ids.untagged)).tags.length) throw new Error('the tag came back');
      const tags = (await actions()).filter((a) => a.kind === 'tag');
      if (tags.length !== 1 || tags[0].state !== 'undone') throw new Error('tag actions: ' + JSON.stringify(tags));
    });

    await s.step('Why, then yes: the priority is high and the ticket says who decided', async () => {
      const d = health();
      const row = d.getByTestId('suggestion-priority').first();
      await row.getByRole('button', { name: /^Why: Give / }).click();
      const open = d.getByTestId('suggestion-open');
      await open.getByText('Nothing has changed yet.').waitFor();
      const [, key] = /Give (\S+) a higher priority\?/.exec(await open.getByRole('heading', { level: 3 }).innerText());
      const before = await ticket(key);
      await open.getByRole('button', { name: 'Yes, make it high' }).click();
      await open.getByRole('heading', { name: `${key} is High now` }).waitFor();
      await open.getByText(/You said yes at \d\d:\d\d\. The activity of the ticket says so, suggested by Board AI\./).waitFor();
      const after = await ticket(key);
      if (before.priority !== 'medium' || after.priority !== 'high') throw new Error(`${before.priority} -> ${after.priority}`);
      await open.getByRole('button', { name: 'Back to the list' }).click();
      await d.getByRole('button', { name: 'Close' }).click();
      await d.waitFor({ state: 'detached' });
      const modal = await openTicket(s, key);
      await modal.getByRole('tab', { name: /Activity/ }).or(modal.getByRole('button', { name: /^Activity/ })).first().click();
      await modal.getByText(/, suggested by Board AI: the priority is High, it was Medium/).waitFor();
      await modal.getByText(after.activity_log.findLast((e) => e.field === 'priority').reason).first().waitFor();
    });

    await s.step('the Activity says what Board AI did and what was put back', async () => {
      await closeTicket(s);
      const modal = await openTicket(s, ids.untagged);
      await modal.getByRole('tab', { name: /Activity/ }).or(modal.getByRole('button', { name: /^Activity/ })).first().click();
      await modal.getByText('Board AI added the tag “import”').waitFor();
      await modal.getByText(/ put it back: the tag “import” is gone/).waitFor();
    });

    const NEXT = 'Filters are kept in the address. Next: the share link.';
    const NEEDS = 'We need to know which tickets are in 5.12 before the notes can be written.';
    const checkins = async (ticketId) => api('GET', `/projects/${ids.project}/board-ai/checkins?ticket=${ticketId}`);
    const runsOf = async (ticketId) => api('GET', `/tickets/${ticketId}/ai/runs`);
    // waits for what the server says, polled from here
    const until = async (what, holds) => {
      for (let i = 0; !(await holds()); i += 1) {
        if (i === 300) throw new Error(`${what}: not in 30 s`);
        await p.waitForTimeout(100);
      }
    };
    const howItGoes = (modal) => modal.getByTestId('how-it-goes');
    const activity = async (modal) =>
      modal.getByRole('tab', { name: /Activity/ }).or(modal.getByRole('button', { name: /^Activity/ })).first().click();

    const teamStarts = async (name, ticketId) => {
      const team = await api('POST', `/projects/${ids.project}/ai/teams`, { name, working_dir: s.server.dirs.repo });
      await api('PATCH', `/tickets/${ticketId}`, { assignee: team.id });
      await until(`a run on ${ticketId}`, async () => (await runsOf(ticketId)).some((r) => r.state === 'running' && r.steps_count));
    };
    const answered = async (ticketId) =>
      until(`an answer on ${ticketId}`, async () => (await checkins(ticketId))[0]?.state === 'answered');
    const teamSwitch = (checked) => health().getByRole('switch', { name: 'Ask teams that are quiet', checked });

    await s.step('asking a team is off: a quiet team is left alone, and its ticket says what it did last', async () => {
      await closeTicket(s);
      const create = (title) => api('POST', `/projects/${ids.project}/tickets`, { title, status: 'todo' });
      ids.filters = (await create('Keep the filters in the address')).id;
      ids.notes = (await create('Write the release notes')).id;
      s.server.fake({
        FAKE_CLAUDE_MODE: 'quiet',
        FAKE_CLAUDE_CHECKIN: JSON.stringify({
          [ids.filters]: { answer: NEXT, blocked: false },
          [ids.notes]: { answer: NEEDS, blocked: true },
        }),
      });
      await p.getByTestId('board-health-chip').click();
      await openSettings();
      // the rounds that follow need no AI
      await health().getByRole('switch', { name: 'Let AI help with the round' }).click();
      await health().getByRole('switch', { name: 'Let AI help with the round', checked: false }).waitFor();
      const teams = health().getByTestId('team-settings');
      await teams.getByText('After 25 minutes, one question. Each is one more turn for the team.').waitFor();
      await teams.getByText('Uses your Claude plan').waitFor();
      await teamSwitch(false).waitFor();
      await health().getByRole('button', { name: 'Settings', exact: true }).click();
      await teamStarts('Frontend team', ids.filters);
      await s.clock.forward(26 / 60);
      await checkNow();
      if ((await checkins(ids.filters)).length) throw new Error('asked while the switch is off');
      await health().getByRole('button', { name: 'Close' }).click();
      await health().waitFor({ state: 'detached' });
      const modal = await openTicket(s, ids.filters);
      await howItGoes(modal).getByText('Working on it.').waitFor();
      await howItGoes(modal).getByRole('button', { name: 'Ask the team' }).waitFor();
      await howItGoes(modal).getByText('Uses your Claude plan').waitFor();
      await closeTicket(s);
    });

    await s.step('once it is on, a team is asked after 25 quiet minutes, once, and no run is started for it', async () => {
      await p.getByTestId('board-health-chip').click();
      await openSettings();
      await teamSwitch(false).click();
      await teamSwitch(true).waitFor();
      await health().getByRole('button', { name: 'Settings', exact: true }).click();
      await teamStarts('Docs team', ids.notes);
      // the first team is quiet for long enough already, the second one has only just started
      await checkNow();
      await answered(ids.filters);
      await s.clock.forward(24 / 60);
      await checkNow();
      if ((await checkins(ids.notes)).length) throw new Error('asked before 25 minutes');
      await s.clock.forward(2 / 60);
      await checkNow();
      await answered(ids.notes);
      await checkNow();
      for (const ticketId of [ids.filters, ids.notes]) {
        const [rows, runs] = [await checkins(ticketId), await runsOf(ticketId)];
        if (rows.length !== 1 || runs.length !== 1 || runs[0].state !== 'running')
          throw new Error('asked once, with no new run: ' + JSON.stringify({ rows, runs }));
      }
    });

    await s.step('the team that is blocked waits under "Needs your yes" with its own words', async () => {
      const d = health();
      const row = d.getByTestId('needs-yes').getByTestId('suggestion-answer');
      await row.getByText(`The Docs team cannot go on with ${ids.notes}`).waitFor();
      await row.getByText(`“${NEEDS}”`).waitFor();
      if ((await d.getByTestId('suggestion-answer').count()) !== 1) throw new Error('only the blocked team asks for a person');
      await row.getByRole('button', { name: /^Answer on the ticket: / }).click();
      await d.waitFor({ state: 'detached' });
      const modal = p.getByRole('dialog', { name: `Ticket ${ids.notes}` });
      await howItGoes(modal).getByText(NEEDS).waitFor();
      await howItGoes(modal).getByText('The team waits for an answer. Write it in a comment below.').waitFor();
      await howItGoes(modal).getByText('The team already waits for your answer.').waitFor();
      await modal.getByRole('button', { name: 'Add a comment…' }).click();
      await p.getByPlaceholder('Add a comment…').fill('Take the tickets closed since Monday.');
      await p.keyboard.press('Control+Enter');
      await until('the suggestion goes', async () => !(await actions()).some((a) => a.kind === 'answer' && a.state === 'suggested'));
      // and the words are in the conversation of the run that waited for them
      const [run] = await runsOf(ids.notes);
      const heard = (await api('GET', `/ai/runs/${run.id}/messages`)).filter((m) => m.text === 'Take the tickets closed since Monday.');
      if (heard.length !== 1 || heard[0].direction !== 'in') throw new Error('the team heard: ' + JSON.stringify(heard));
    });

    await s.step('the quiet team\'s answer is on its ticket, and "Ask the team" asks again', async () => {
      await closeTicket(s);
      const modal = await openTicket(s, ids.filters);
      const line = howItGoes(modal);
      await line.getByText(NEXT).waitFor();
      await line.getByText('Uses your Claude plan').waitFor();
      // the choice is kept
      if (!(await api('GET', `/projects/${ids.project}/ai/assist/health`)).schedule.ask_teams) throw new Error('not saved');
      await line.getByRole('button', { name: 'Ask the team' }).click();
      await until('the second answer', async () => (await checkins(ids.filters)).filter((r) => r.state === 'answered').length === 2);
      await activity(modal);
      for (const words of [
        'Board AI asked the Frontend team how it goes',
        'The Frontend team answered Board AI',
        'You asked the Frontend team how it goes',
        'The Frontend team answered you',
      ]) {
        await modal.getByText(words).waitFor();
      }
      const runs = await runsOf(ids.filters);
      if (runs.length !== 1) throw new Error('asking must not start a run: ' + JSON.stringify(runs));
    });

    await s.step('closing a suggestion gives the focus back, and a paused project says that it is paused', async () => {
      await closeTicket(s);
      await p.getByTestId('board-health-chip').click();
      const d = health();
      const why = d.getByTestId('needs-yes').getByRole('button', { name: /^Why: / }).first();
      await why.click();
      await d.getByTestId('suggestion-open').waitFor();
      await p.keyboard.press('Escape');
      await d.getByTestId('needs-yes').waitFor();
      if (!(await why.evaluate((e) => e === document.activeElement))) throw new Error('the focus did not come back to Why?');
      // N says no to the row that has the focus
      const asked = d.getByTestId('needs-yes').locator('[data-row="ask"]');
      const before = await asked.count();
      await p.keyboard.press('n');
      for (let i = 0; (await asked.count()) !== before - 1; i += 1) {
        if (i === 100) throw new Error('N did not answer the suggestion');
        await p.waitForTimeout(100);
      }
      await d.getByRole('button', { name: 'Close' }).click();
      await d.waitFor({ state: 'detached' });
      await api('POST', `/projects/${ids.project}/ai/pause-all`, {});
      await p.getByTestId('board-health-chip').click();
      await health().getByText('This project is paused. I look, and I change nothing by myself until it goes on.').waitFor();
    });

    await s.step('the Log says what Board AI did and what was taken back, and keeps the filter on its address', async () => {
      await p.goto(`${base}/?proj=${ids.project}&aiteam=log`);
      // the start screen makes the app inert: what is typed under it is lost
      await p.waitForFunction(() => !document.querySelector('#kb-splash, [inert]'));
      const log = p.getByTestId('at-log');
      await log.getByRole('combobox', { name: 'Who' }).selectOption('board-ai');
      await log.getByRole('textbox', { name: 'Ticket' }).fill(ids.untagged);
      const tagged = log.getByTestId('log-line').filter({ hasText: `Board AI added the tag “import” to ${ids.untagged}` });
      await tagged.getByText('Undone').waitFor();
      await p.reload();
      await tagged.click();
      const entry = log.getByTestId('log-entry');
      await entry.getByText('It is about the import.').waitFor();
      await entry.getByText('Tags: added import').waitFor();
      if (await entry.getByRole('button', { name: 'Undo' }).count()) throw new Error('Undo is offered twice');
      await p.keyboard.press('Escape');
      await entry.waitFor({ state: 'detached' });
    });

    await s.step('the Log: one ticket and one day, a finished run, and from its entry to the run and back', async () => {
      await api('POST', `/projects/${ids.project}/ai/resume-all`, {});
      s.server.fake({ FAKE_CLAUDE_MODE: 'v2', FAKE_CLAUDE_JSON_RESULT: 'Done.' });
      const team = await api('POST', `/projects/${ids.project}/ai/teams`, { name: 'Night team', working_dir: s.server.dirs.repo });
      await api('POST', `/tickets/${ids.shared}/ai/run`, { team_id: team.id });
      let finished;
      for (let i = 0; !finished; i += 1) {
        if (i === 400) throw new Error('the run did not finish in 40 s');
        const { entries } = await api('GET', `/projects/${ids.project}/ai/log?ticket=${ids.shared}&action=runs`);
        finished = entries.find((e) => e.action === 'run_finished');
        if (!finished) await p.waitForTimeout(100);
      }
      await p.goto(`${base}/?proj=${ids.project}&aiteam=log`);
      // the start screen makes the app inert: what is typed under it is lost
      await p.waitForFunction(() => !document.querySelector('#kb-splash, [inert]'));
      const log = p.getByTestId('at-log');
      await log.getByTestId('log-line').first().waitFor();
      // the day of the run by the browser's clock: the server's clock was moved forward above
      const day = await p.evaluate((at) => new Date(at).toLocaleDateString('en-CA'), finished.created_at);
      await log.getByRole('combobox', { name: 'Which days' }).selectOption('one');
      await log.getByLabel('Day', { exact: true }).fill(day);
      await log.getByRole('textbox', { name: 'Ticket' }).fill(ids.shared);
      const line = log.getByTestId('log-line').filter({ hasText: `Night team finished a run on ${ids.shared}` });
      await line.click();
      const entry = log.getByTestId('log-entry');
      await entry.getByText('Around it').waitFor();
      await entry.getByRole('button', { name: 'Open the run' }).click();
      await p.getByRole('tab', { name: /^Run history/, selected: true }).waitFor();
      await p.getByRole('tab', { name: 'Log' }).click();
      await entry.getByText('Around it').waitFor();
      const kept = await log.getByRole('textbox', { name: 'Ticket' }).inputValue();
      if (kept !== ids.shared) throw new Error('the filter is gone: ' + JSON.stringify([kept, ids.shared, p.url()]));
    });

    const logCheck = () => api('GET', `/projects/${ids.project}/ai/log/check`);
    const openLog = async () => {
      await p.goto(`${base}/?proj=${ids.project}&aiteam=log`);
      // the start screen makes the app inert: what is typed under it is lost
      await p.waitForFunction(() => !document.querySelector('#kb-splash, [inert]'));
      return p.getByTestId('at-log');
    };

    await s.step('the Log: the check finds all in order, and old texts go only after a yes', async () => {
      const log = await openLog();
      const check = log.getByTestId('log-check');
      await check.getByRole('heading', { name: 'Can you trust this log?' }).waitFor();
      await check.getByRole('button', { name: 'Check the log now' }).click();
      await check.getByText(/^Checked just now, \d\d:\d\d$/).waitFor();
      await check.getByText(/[\d,]+ entries in all projects, all in order\./).waitFor();
      const keep = log.getByTestId('log-keep');
      await keep.getByRole('heading', { name: 'Nothing is deleted. Keep for 90 days?' }).waitFor();
      const yes = keep.getByRole('button', { name: 'Empty after 90 days' });
      await yes.click();
      const ask = p.getByRole('dialog', { name: 'Empty old texts after 90 days?' });
      await ask.getByText('No text is older than 90 days now, so nothing is emptied today.').waitFor();
      await p.keyboard.press('Escape');
      await ask.waitFor({ state: 'detached' });
      if ((await logCheck()).keep.days !== null) throw new Error('"Not now" decided something');
      await yes.click();
      await ask.getByRole('button', { name: 'Empty after 90 days' }).click();
      await keep.getByRole('heading', { name: 'Texts are kept for 90 days' }).waitFor();
      await keep.getByText(/^You said yes on \d+ \w+\./).waitFor();
      // longer keeps more, so nothing is asked
      await keep.getByRole('button', { name: 'How long texts are kept: 90 days' }).click();
      await keep.getByRole('menuitemradio', { name: '180 days' }).click();
      await keep.getByText('Saved. What is emptied already does not come back.').waitFor();
      if ((await logCheck()).keep.days !== 180) throw new Error('not saved: ' + JSON.stringify((await logCheck()).keep));
    });

    await s.step('the Log: an entry changed in the database is named, shown, told to the admin, and fine once restored', async () => {
      const { DatabaseSync } = await import('node:sqlite');
      // somebody changes the database beside the app
      const sql = (text, ...values) => {
        const db = new DatabaseSync(path.join(s.server.dirs.root, 'data/kanban.db'));
        db.exec('PRAGMA busy_timeout=10000');
        const rows = db.prepare(text).all(...values);
        db.close();
        return rows;
      };
      const [one] = sql("SELECT id, seq, detail FROM ai_audit WHERE project_id=? AND action='run_finished' ORDER BY seq LIMIT 1", ids.project);
      const number = one.seq.toLocaleString('en-US');
      // an AI from outside writes more than one page of the list, all of it newer than the entry that is changed
      const headers = { accept: 'application/json, text/event-stream', 'x-kanban-client': 'c1', 'x-kanban-client-name': 'claude-code' };
      for (let i = 1; i <= 60; i += 1) {
        const change = { action: 'update', ticket_id: ids.shared, description: `note ${i}` };
        const data = { jsonrpc: '2.0', id: i, method: 'tools/call', params: { name: 'manage_ticket', arguments: change } };
        const answer = await p.request.post(`${base}/mcp/`, { headers, data });
        if (!answer.ok()) throw new Error(`the write of the AI answered ${answer.status()} ${await answer.text()}`);
      }
      sql('UPDATE ai_audit SET detail=? WHERE id=?', '{"note":"not what was written"}', one.id);

      let log = await openLog();
      await log.getByTestId('log-check').getByRole('button', { name: 'Check the log now' }).click();
      const broken = log.getByTestId('log-broken');
      await broken.getByRole('heading', { name: 'One entry was changed' }).waitFor();
      await broken.getByText(new RegExp(`Entry ${number} of .* was changed after it was written\\.`)).waitFor();
      await broken.getByRole('button', { name: 'Show it' }).click();
      // in the list, between its neighbours, not on its own above the newest entries
      const shown = log.locator('.lg-lines').getByTestId('log-entry');
      await shown.getByText('It is not the one that was written. Somebody changed the database.').waitFor();

      await p.goto(`${base}/?proj=${ids.project}`);
      await p.waitForFunction(() => !document.querySelector('#kb-splash, [inert]'));
      await p.getByTestId('board-health-chip').click();
      await health().getByText(/The log is not in order: /).waitFor();
      await openSettings();
      const settings = health().getByTestId('log-settings');
      await settings.getByText(/was changed after it was written\./).waitFor();
      await settings.getByRole('link', { name: 'Open the log' }).waitFor();
      await health().getByRole('button', { name: 'Close' }).click();
      await health().waitFor({ state: 'detached' });

      const told = (await api('GET', '/notifications')).items.filter((n) => n.kind === 'log_broken');
      if (told.length !== 1) throw new Error('told: ' + JSON.stringify(told));
      await p.getByRole('button', { name: /^Notifications/ }).first().click();
      // the page of all notifications: the row of the log is the only one that waits for a person
      await p.getByText(`Entry ${number} of the log was changed after it was written`).waitFor();
      await p.getByRole('button', { name: 'Open', exact: true }).click();
      log = p.getByTestId('at-log');
      await log.getByTestId('log-broken').waitFor();

      sql('UPDATE ai_audit SET detail=? WHERE id=?', one.detail, one.id);
      await log.getByTestId('log-broken').getByRole('button', { name: 'Check the log now' }).click();
      await log.getByTestId('log-check').getByText(/entries in all projects, all in order\./).waitFor();
      // the steps that follow count what needs a person
      await api('POST', `/notifications/${told[0].id}/dismiss`);
    });

    await s.step('the morning note has a line of Board AI and leads to its page', async () => {
      const notes = async () =>
        (await api('GET', '/notifications')).items.filter((n) => n.kind === 'morning_note' && n.data.board);
      // the server's day has moved on since the choice; the note of a day is written by the loop
      await s.clock.forward(24);
      await until('the morning note', async () => (await notes()).length > 0);
      await p.goto(`${base}/?proj=${ids.project}`);
      await p.waitForFunction(() => !document.querySelector('#kb-splash, [inert]'));
      await p.getByRole('button', { name: /^Notifications/ }).first().click();
      const centre = p.getByRole('dialog', { name: 'Notifications' });
      await centre.getByRole('tab', { name: /^Updates/ }).click();
      await centre.getByText(/your yes\.|I tidied|late\.|stuck/).first().click();
      await health().waitFor();
    });

    await s.step('Settings › Board assistant has the same choices, and "Not here" greys what is below', async () => {
      await health().getByRole('button', { name: 'Close' }).click();
      await health().waitFor({ state: 'detached' });
      await p.getByRole('button', { name: 'Settings', exact: true }).click();
      await p.getByRole('navigation', { name: 'Settings pages' }).getByRole('button', { name: 'Board assistant', exact: true }).click();
      const block = p.getByTestId('board-ai-settings');
      await block.getByRole('radio', { name: 'Not here' }).check();
      await block.getByRole('radio', { name: 'Not here', checked: true }).waitFor();
      await block.getByRole('switch', { name: 'Ask teams that are quiet', disabled: true }).waitFor();
      // the page of a board that is off: nothing is asked, and it says who chose that
      await p.getByRole('button', { name: 'Back to board' }).click();
      await p.getByTestId('board-health-chip').click();
      await health().getByTestId('chose-off').getByText(/chose “Not here”/).waitFor();
      await health().getByTestId('needs-yes').waitFor({ state: 'detached' });
      await health().getByRole('button', { name: 'Close' }).click();
      await health().waitFor({ state: 'detached' });
      await p.getByRole('button', { name: 'Settings', exact: true }).click();
      await p.getByRole('navigation', { name: 'Settings pages' }).getByRole('button', { name: 'Board assistant', exact: true }).click();
      await block.getByRole('radio', { name: 'Only tell me' }).check();
      await block.getByRole('radio', { name: 'Only tell me', checked: true }).waitFor();
      // the radio shows what was pressed before the server has it
      await until('the board is on again', async () => (await api('GET', `/projects/${ids.project}/ai/assist/health`)).schedule.on !== false);
    });

    await boardAskSteps(s, { ids, api, base });
  },
};
