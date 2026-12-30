// Scenario 51, Board AI's chat (issue #541): what it asks to start with, the line and the buttons under an answer, and
// what the window says when nothing can be asked. The stand-in CLI reads the board through the real board_ai tool.

export async function boardAskSteps(s, { ids, api, base }) {
  const p = s.page;
  const dock = () => p.getByTestId('assist-dock');
  /** The design's values (design/detail/answer.html), read from the page; an answer may still be fading in. */
  const drawn = async (what, locator, want) => {
    const names = Object.keys(want);
    let got;
    for (let i = 0; i < 40; i += 1) {
      got = await locator.evaluate((el, keys) => keys.map((k) => getComputedStyle(el)[k]), names);
      if (names.every((k, at) => got[at] === want[k])) return;
      await p.waitForTimeout(100);
    }
    throw new Error(`${what} is not drawn as designed: ${names.map((k, at) => k + '=' + got[at])}`);
  };
  const answer = () => dock().getByTestId('answer-done').last();
  const field = () => dock().getByRole('textbox', { name: 'Ask the Board AI' });
  const ask = async (question) => {
    await field().fill(question);
    await field().press('Enter');
  };
  const NIGHT = 'What did the teams do last night?';
  const FIRST = 'What should I do first today?';

  await s.step('Board AI chat: it says what it can be asked, and offers two questions', async () => {
    const actions = (await api('GET', `/projects/${ids.project}/board-ai/actions`)).items;
    const done = actions.find((a) => a.kind === 'priority' && a.state === 'done');
    if (!done) throw new Error('no change to take back: ' + JSON.stringify(actions.map((a) => [a.kind, a.state])));
    // a team that works and says nothing: only such a ticket has somebody to ask
    s.server.fake({ FAKE_CLAUDE_MODE: 'quiet' });
    ids.busy = (await api('POST', `/projects/${ids.project}/tickets`, { title: 'Page through the log', status: 'todo' })).id;
    const team = await api('POST', `/projects/${ids.project}/ai/teams`, { name: 'Web team', working_dir: s.server.dirs.repo });
    await api('PATCH', `/tickets/${ids.busy}`, { assignee: team.id });
    for (let i = 0; !(await api('GET', `/tickets/${ids.busy}/ai/runs`)).some((r) => r.state === 'running' && r.steps_count); i += 1) {
      if (i === 300) throw new Error('no run on the ticket in 30 s');
      await p.waitForTimeout(100);
    }
    const due = [1, 2, 3, 4, 5, 6, 7].map((n) => `- ${ids.shared} part ${n}`).join('\n');
    s.server.fake({
      FAKE_CLAUDE_MODE: 'assistant',
      FAKE_CLAUDE_BOARD_ASK: JSON.stringify([
        { when: FIRST, calls: [{ action: 'today' }], text: `Give ${ids.untagged} to somebody. Nobody has it.` },
        { when: NIGHT, calls: [{ action: 'log' }], text: `The teams did this:\n\n${due}` },
        {
          when: 'How is it going?',
          calls: [{ action: 'checkins', ticket_id: ids.busy }],
          text: `The Web team works on ${ids.busy}.\n\n[[offer: ask_team ${ids.busy}]]`,
        },
        {
          when: 'Why is it high?',
          calls: [{ action: 'actions', ticket_id: done.ticket_id }],
          text: `Board AI raised ${done.ticket_id}.\n\n[[offer: undo ${done.id}]]`,
        },
      ]),
    });
    await p.goto(`${base}/?proj=${ids.project}`);
    await p.waitForFunction(() => !document.querySelector('#kb-splash, [inert]'));
    await p.getByRole('button', { name: /^Ask AI/ }).first().click();
    await dock().locator('button[title="New chat"]').click();
    const welcome = dock().getByTestId('assist-welcome');
    await welcome.getByText('Ask what happened, what to do first, or why something changed.').waitFor();
    await welcome.getByRole('button', { name: NIGHT }).waitFor();
    const start = welcome.getByRole('button', { name: NIGHT });
    await drawn('a question to start with', start, {
      backgroundColor: 'rgb(255, 255, 255)',
      borderTopColor: 'rgb(227, 232, 229)',
      fontSize: '13px',
      fontWeight: '600',
    });
    if (await start.locator('svg').count()) throw new Error('a question to start with has an icon');
    await field().fill(FIRST);
    if (await dock().getByRole('button', { name: 'Send' }).isDisabled())
      throw new Error('a typed question cannot be sent');
    await field().fill('');
  });

  await s.step('a question is answered from the board, with where it comes from under it', async () => {
    // what leaves is there for 120 ms only, so it is noted the moment it starts to leave
    await p.evaluate(() => {
      window.kbLeft = [];
      const note = () => {
        for (const away of document.querySelectorAll('.as-ai-body > .as-away > div')) {
          const down = away.getBoundingClientRect().top - away.closest('.as-ai-body').getBoundingClientRect().top;
          window.kbLeft.push({ words: away.textContent, down: Math.round(down) });
        }
      };
      new MutationObserver(note).observe(document.body, { subtree: true, childList: true, attributes: true });
    });
    await dock().getByRole('button', { name: FIRST }).click();
    await answer().getByText(/^From the look at \d\d:\d\d\.$/).waitFor({ timeout: 40000 });
    const left = await p.evaluate(() => window.kbLeft);
    if (!left.some((one) => one.words.startsWith('Reading what happened') && one.down === 0))
      throw new Error('the wait does not fade where it stood: ' + JSON.stringify(left.slice(0, 3)));
    await drawn('the text of an answer', answer().locator('.as-quotable p').first(), {
      color: 'rgb(30, 42, 34)',
      fontSize: '13px',
    });
    const key = answer().getByTestId(`ref-ticket-${ids.untagged}`);
    await key.hover();
    await drawn('a key under the pointer', key, { color: 'rgb(39, 94, 55)' });
    await field().focus();
    await p.keyboard.press('Shift+Tab');
    await key.focus();
    await drawn('a key with the focus', key, { outlineStyle: 'solid', outlineWidth: '2px' });
    // the key opens the ticket over the chat, and the chat stays
    await answer().getByTestId(`ref-ticket-${ids.untagged}`).click();
    const modal = p.getByRole('dialog', { name: `Ticket ${ids.untagged}` });
    await modal.getByRole('button', { name: 'Close', exact: true }).click();
    await modal.waitFor({ state: 'detached' });
    await answer().waitFor();
    // a browser made narrow has no room beside the chat: the ticket window takes the whole width again
    const room = () => p.evaluate(() => document.documentElement.style.getPropertyValue('--as-chat-w'));
    const size = p.viewportSize();
    await p.setViewportSize({ width: 700, height: size.height });
    for (let i = 0; (await room()) !== '0px'; i += 1) {
      if (i === 50) throw new Error('the ticket window is still squeezed: ' + (await room()));
      await p.waitForTimeout(100);
    }
    await p.setViewportSize(size);
  });

  await s.step('a long list shows five, then all of them', async () => {
    await ask(NIGHT);
    await dock().getByRole('button', { name: 'Show all 7' }).waitFor({ timeout: 40000 });
    if ((await answer().getByRole('listitem').count()) !== 5) throw new Error('not five items');
    // the times are by the browser's clock, and the server's runs ahead in this scenario
    const line = answer().locator('p', { has: p.getByRole('button', { name: 'the log' }) });
    await line.getByText(/^From the log, .+ to now\.$/).waitFor();
    await dock().getByRole('button', { name: 'Show all 7' }).click();
    if ((await answer().getByRole('listitem').count()) !== 7) throw new Error('not all items');
    // the keys are linked a moment later: the focus waits for the first new one
    const onKey = () => document.activeElement?.classList.contains('is-ticket-text');
    for (let i = 0; !(await p.evaluate(onKey)); i += 1) {
      if (i === 50) throw new Error('the focus is not on a key of the longer list');
      await p.waitForTimeout(100);
    }
    const style = await answer().locator('.is-ticket-text').first().evaluate((el) => getComputedStyle(el).textDecorationLine);
    if (style !== 'underline') throw new Error('a key does not look like a link: ' + style);
  });

  await s.step('"Ask the team" under an answer asks at once, and the chat says when', async () => {
    await ask('How is it going?');
    await dock().getByRole('button', { name: 'Ask the team' }).click({ timeout: 40000 });
    const said = dock().getByText(/^Asked at \d\d:\d\d\. The answer comes on the ticket\.$/);
    await said.waitFor();
    await drawn('the line after asking', said, { fontWeight: '700', fontSize: '13px' });
  });

  await s.step('without a connection the field says why it cannot be used', async () => {
    await p.context().setOffline(true);
    await dock().getByText('Not connected. You can ask when the connection is back.').waitFor();
    if (!(await field().isDisabled())) throw new Error('the field can be used offline');
    await p.context().setOffline(false);
    await dock().getByText('Not connected. You can ask when the connection is back.').waitFor({ state: 'detached' });
  });

  await s.step('the page Today stands beside the open chat', async () => {
    await p.getByTestId('board-health-chip').click();
    const today = p.getByTestId('board-health');
    await today.waitFor();
    const [page, chat] = [await today.boundingBox(), await dock().boundingBox()];
    if (page.x + page.width > chat.x) throw new Error('the page Today lies under the chat: ' + JSON.stringify([page, chat]));
    await today.getByRole('button', { name: 'Close', exact: true }).click();
    await today.waitFor({ state: 'detached' });
  });

  await s.step('"Undo it in the log" opens the entry of the change in the Log', async () => {
    await ask('Why is it high?');
    await dock().getByRole('button', { name: 'Undo it in the log' }).click({ timeout: 40000 });
    const card = p.getByTestId('at-log').getByTestId('log-entry');
    await card.waitFor();
    // the chat stays open beside what its link opened
    await dock().getByRole('button', { name: 'Undo it in the log' }).waitFor();
    // the entry lies down the list: the page brings the person to it
    const inView = (el) => el.getBoundingClientRect().top < window.innerHeight && el.getBoundingClientRect().bottom > 0;
    for (let i = 0; !(await card.evaluate(inView)); i += 1) {
      if (i === 50) throw new Error('the entry to undo is not on the screen');
      await p.waitForTimeout(100);
    }
    // only the list scrolled: the heading and the tabs stayed where they were
    const moved = await card.evaluate((el) => {
      const out = [];
      for (let at = el.parentElement; at; at = at.parentElement) {
        if (at.scrollTop && !/auto|scroll/.test(getComputedStyle(at).overflowY)) out.push(at.className || at.tagName);
      }
      return out;
    });
    if (moved.length) throw new Error('the page around the log moved: ' + moved.join(', '));
  });

  await s.step('"Try again" on a failed answer shows the wait at once', async () => {
    s.server.fake({ FAKE_CLAUDE_MODE: 'fail' });
    await ask('What is late?');
    const failed = dock().getByTestId('answer-error').last();
    await failed.waitFor({ timeout: 40000 });
    // slow enough that the wait is still there when it is looked for
    s.server.fake({ FAKE_CLAUDE_MODE: 'assistant', FAKE_CLAUDE_ASSISTANT_WAIT: '3' });
    await failed.getByRole('button', { name: 'Try again' }).click();
    await dock().getByTestId('answer-thinking').waitFor({ timeout: 2000 });
    await dock().getByTestId('answer-thinking').waitFor({ state: 'detached', timeout: 40000 });
  });
}
