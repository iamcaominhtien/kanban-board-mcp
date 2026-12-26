import { ensureProject, openDocs, newDocPage, publishDoc, toIdeaList } from '../lib/ui.mjs';

// What a person wrote is still there: a word typed just before a reload (ticket description, unsent comment, Docs
// page) is kept or offered back, HTML comments in a page made from Markdown stay, numbered tasks are boxes, a comment
// left open and a bullet that holds code lose nothing and save, and a window that was offline sends nothing over a
// draft saved meanwhile.
export default {
  name: 'Text kept: reload right after typing, comments in Markdown, numbered tasks',
  async run(s) {
    const p = s.page;
    const base = s.server.base;
    const api = async (method, path, data) => {
      const r = await p.request.fetch(`${base}${path}`, { method, data });
      if (!r.ok()) throw new Error(`${method} ${path} answered ${r.status()} ${await r.text()}`);
      return r.json();
    };
    const ids = {};
    const ticket = () => p.getByRole('dialog', { name: /^Ticket ALP-/ });
    const openIt = async () => {
      // the address keeps the open ticket, so it may come back by itself after a reload
      const back = await ticket().waitFor({ timeout: 2500 }).then(() => true, () => false);
      if (!back) await p.getByText('Keep my words').first().click();
      await ticket().getByText('Sub-tasks').first().waitFor();
    };
    const typing = () => p.waitForFunction(() => document.activeElement?.isContentEditable);

    await s.step('set up: a ticket with numbered tasks, and a Docs page made from Markdown with comments', async () => {
      await ensureProject(s);
      ids.project = (await api('GET', '/projects')).find((x) => x.name === 'Alpha').id;
      const t = await api('POST', `/projects/${ids.project}/tickets`, {
        title: 'Keep my words',
        description: 'saved words\n\n1. [ ] alpha\n2. [ ] beta',
      });
      ids.ticket = t.id;
      const page = await api('POST', `/projects/${ids.project}/docs/pages`, {
        title: 'Kept',
        markdown: 'Type <!-- column --> to start.\n\n1. [ ] one\n2. [x] two\n\nlast words',
      });
      ids.page = page.id;
      const md = (await api('GET', `/docs/pages/${ids.page}`)).draft.markdown;
      if (!md.includes('Type <!-- column --> to start.')) throw new Error(`the comment was dropped: ${md}`);
    });

    await s.step('a numbered task of a ticket is ticked, and keeps its number', async () => {
      await p.reload();
      await openIt();
      await ticket().getByText('saved words').click();
      await typing();
      await ticket().locator('ol > li input[type="checkbox"]').nth(1).click();
      await ticket().getByText('Sub-tasks').first().click();
      await s.settle(2000);
      const d = (await api('GET', `/tickets/${ids.ticket}`)).description;
      if (!d.includes('2. [x] beta')) throw new Error(`not ticked: ${d}`);
    });

    await s.step('a tick that could not be saved leaves no error once the retry works', async () => {
      const url = `**/tickets/${ids.ticket}`;
      const fail = (route) =>
        route.request().method() === 'PATCH'
          ? route.fulfill({ status: 500, contentType: 'application/json', body: '{"detail":"boom"}' })
          : route.continue();
      await p.route(url, fail);
      const box = ticket().locator('ol > li input[type="checkbox"]').first();
      const told = p.getByText("Couldn't save changes");
      await box.click();
      await told.first().waitFor();
      await p.waitForFunction(() => !document.querySelector('ol > li input[type="checkbox"]')?.checked);
      await p.unroute(url, fail);
      await box.click();
      await told.first().waitFor({ state: 'detached', timeout: 2000 });
      const d = (await api('GET', `/tickets/${ids.ticket}`)).description;
      if (!d.includes('1. [x] alpha')) throw new Error(`not ticked: ${d}`);
    }, { expectConsole: true });

    await s.step('a word typed in the description just before a reload is offered back', async () => {
      await ticket().getByText('saved words').click();
      await typing();
      await p.keyboard.press('End');
      await p.keyboard.type(' last-word');
      await p.reload();
      await openIt();
      const offer = ticket().getByTestId('page-draft');
      await offer.getByText('last-word').waitFor();
      await offer.getByRole('button', { name: 'Use my text' }).click();
      await s.settle(1500);
      const d = (await api('GET', `/tickets/${ids.ticket}`)).description;
      if (!d.includes('saved words last-word')) throw new Error(`not saved: ${d}`);
    });

    await s.step('an unsent comment shows on the closed box after a reload, and is not sent', async () => {
      await ticket().getByTestId('comment-collapsed').first().click();
      await ticket().getByTestId('comment-textarea').pressSequentially('unsent-word');
      await p.reload();
      await openIt();
      await ticket().getByTestId('comment-collapsed').first().getByText('unsent-word').waitFor();
      const c = (await api('GET', `/tickets/${ids.ticket}`)).comments ?? [];
      if (c.length) throw new Error('the comment was posted by itself');
      await ticket().getByRole('button', { name: 'Close', exact: true }).first().click();
    });

    await s.step('the Docs page shows its numbered tasks as boxes, ticked ones ticked', async () => {
      await openDocs(s);
      await p.getByRole('tree').getByRole('treeitem', { name: /Kept/ }).first().click();
      const boxes = p.locator('ol > li [role="checkbox"]');
      await boxes.nth(1).waitFor();
      if ((await boxes.nth(1).getAttribute('aria-checked')) !== 'true') throw new Error('two is not ticked');
      const size = await boxes.first().boundingBox();
      if (size.width < 14) throw new Error(`the empty box is ${size.width}px wide`);
    });

    const draft = async () => (await api('GET', `/docs/pages/${ids.other}`)).draft.markdown;
    const editor = p.getByTestId('docs-editor-surface');

    await s.step('a page with a comment left open and code in bullets keeps every word, and saves', async () => {
      const markdown = '<!--\nafter the comment\n\n- ```\n  first code\n  ```\n- \n  ```\n  second code\n  ```\n\nEnd.';
      ids.other = (await api('POST', `/projects/${ids.project}/docs/pages`, { title: 'Open ended', markdown })).id;
      await p.reload();
      await openDocs(s);
      await p.getByRole('tree').getByRole('treeitem', { name: /Open ended/ }).first().click();
      await p.getByRole('button', { name: /^(Edit|Continue editing)$/ }).first().click();
      for (const words of ['after the comment', 'first code', 'second code']) await editor.getByText(words).waitFor();
      await editor.getByText('End.').click();
      await p.keyboard.press('End');
      const saved = p.waitForResponse((r) => r.request().method() === 'PUT' && r.url().endsWith('/draft'));
      await p.keyboard.type(' typed');
      const status = (await saved).status();
      if (status !== 200) throw new Error(`the save answered ${status}`);
    });

    await s.step('back online, a draft saved meanwhile is not written over', async () => {
      await p.getByText(/^Saved/).waitFor();
      await p.context().setOffline(true);
      await editor.getByText('End. typed').click();
      await p.keyboard.press('End');
      await p.keyboard.type(' offline-words');
      await s.settle(2500);
      // another window saves the same draft (the request context is not the page's, which has no network)
      await api('PUT', `/docs/pages/${ids.other}/draft`, { markdown: 'saved by the other window' });
      await p.context().setOffline(false);
      await p.getByTestId('draft-elsewhere-bar').waitFor();
      if ((await draft()).trim() !== 'saved by the other window') throw new Error(`written over: ${await draft()}`);
      await p.getByTestId('draft-elsewhere-bar').getByRole('button', { name: 'Keep the saved draft' }).click();
      await p.getByTestId('page-draft').getByText('offline-words').waitFor();
      if ((await draft()).trim() !== 'saved by the other window') throw new Error(`written over: ${await draft()}`);
    });

    await s.step('online, a draft saved by another window is not written over', async () => {
      await p.reload();
      await openDocs(s);
      await p.getByRole('tree').getByRole('treeitem', { name: /Open ended/ }).first().click();
      await p.getByRole('button', { name: /^(Edit|Continue editing)$/ }).first().click();
      await editor.getByText('saved by the other window').click();
      await p.keyboard.press('End');
      // another window saves the same draft while this one stays online
      await api('PUT', `/docs/pages/${ids.other}/draft`, { markdown: 'saved by a second window' });
      await p.keyboard.type(' first-window-words');
      await p.getByTestId('draft-elsewhere-bar').waitFor();
      if ((await draft()).trim() !== 'saved by a second window') throw new Error(`written over: ${await draft()}`);
      // the person's choice is what sends it
      await p.getByTestId('draft-elsewhere-bar').getByRole('button', { name: 'Replace it with mine' }).click();
      await p.getByTestId('draft-elsewhere-bar').waitFor({ state: 'detached' });
      await p.getByText(/^Saved/).waitFor();
      if (!(await draft()).includes('first-window-words')) throw new Error(`not saved: ${await draft()}`);
    }, { expectConsole: true }); // the refused save answers 409

    // gh-390: a linked picture keeps its address, a list with a picture stays plain Markdown and `x<y` stays typed
    const pictures =
      'see [![badge](/logo.svg)](https://example.com/wiki/A_(b)) here\n\n- item ![pic](/logo.svg)\n\n'
      + '[![\u1ea2nh](/logo.svg)](https://example.com/g)\n\nend words';
    const stillThere = (md) => {
      for (const part of ['](https://example.com/wiki/A_(b))', '](https://example.com/g)', 'if x<y', '- item', '![pic](/logo.svg)'])
        if (!md.includes(part)) throw new Error(`${part} is gone: ${md}`);
      if (md.includes('<!-- block') || md.includes('&lt;')) throw new Error(`not plain Markdown: ${md}`);
    };
    const typeAtEnd = async (save) => {
      await editor.getByText('end words').click();
      await p.keyboard.press('End');
      const saved = p.waitForResponse(save);
      await p.keyboard.type(' if x<y');
      const status = (await saved).status();
      if (status !== 200) throw new Error(`the save answered ${status}`);
      await s.settle(1500);
    };

    await s.step('a Docs page with linked pictures is edited: every address stays, in plain Markdown', async () => {
      const made = await api('POST', `/projects/${ids.project}/docs/pages`, { title: 'Linked pictures', markdown: pictures });
      await p.reload();
      await openDocs(s);
      await p.getByRole('tree').getByRole('treeitem', { name: /Linked pictures/ }).first().click();
      await p.getByRole('button', { name: /^(Edit|Continue editing)$/ }).first().click();
      await typeAtEnd((r) => r.request().method() === 'PUT' && r.url().endsWith('/draft'));
      stillThere((await api('GET', `/docs/pages/${made.id}`)).draft.markdown);
    });

    await s.step('an idea page with linked pictures is edited: every address stays, in plain Markdown', async () => {
      const made = await api('POST', '/api/idea-tickets', { title: 'Pictured idea', project_id: ids.project });
      await api('POST', `/api/idea-tickets/${made.id}/stage`, { to: 'exploring' });
      await api('PATCH', `/api/idea-tickets/${made.id}/page`, { body: pictures });
      await p.reload();
      await p.getByRole('button', { name: 'Idea Space' }).click();
      await p.getByText('Pictured idea', { exact: true }).first().click();
      await p.getByRole('textbox', { name: 'Idea title' }).waitFor();
      await typeAtEnd((r) => r.request().method() === 'PATCH' && r.url().endsWith('/page'));
      stillThere((await api('GET', `/api/idea-tickets/${made.id}`)).body);
    });

    await s.step('a totals line over a row of dashes stays whole: pasted into a Docs page and on an idea page', async () => {
      const md = 'Before words.\n\nTổng cộng tháng này | Đã chi | Còn lại |\n| - | - |\n\nTotals | a | b |\n| - | - |\n\nend words';
      const whole = (raw) => {
        // an idea page keeps such a block's exact form in a hidden comment above it, which is not text
        const text = raw.split(/<!--[\s\S]*?-->/).join('');
        for (const w of ['Before words.', 'Tổng cộng tháng này', 'Đã chi', 'Còn lại', 'Totals | a | b |', 'end words'])
          if (text.split(w).length !== 2) throw new Error(`not there once and whole: ${w} in ${JSON.stringify(raw)}`);
      };
      await p.context().grantPermissions(['clipboard-read', 'clipboard-write']);
      // a reload comes back to the idea that was open: leave it for the board first
      await toIdeaList(p);
      await p.getByTestId('sidebar-idea-space').click();
      await openDocs(s);
      await newDocPage(s, 'Month end');
      const box = p.getByRole('textbox', { name: 'Page content' });
      await box.click();
      await p.evaluate((t) => navigator.clipboard.writeText(t), md);
      const saved = p.waitForResponse((r) => r.request().method() === 'PUT' && r.url().endsWith('/draft'));
      await p.keyboard.press('Control+v');
      await saved;
      await s.settle(1500);
      whole(await box.innerText());
      await publishDoc(s);
      await p.reload();
      await openDocs(s);
      await p.getByRole('tree').getByRole('treeitem', { name: /Month end/ }).first().click();
      await p.getByText('end words').first().waitFor();
      whole(await p.locator('body').innerText());

      // the same words through the API, which the server reads itself
      const sent = await api('POST', `/projects/${ids.project}/docs/pages`, { title: 'Month sent', markdown: md });
      whole((await api('GET', `/docs/pages/${sent.id}`)).draft.markdown);

      const made = await api('POST', '/api/idea-tickets', { title: 'Month idea', project_id: ids.project });
      await api('POST', `/api/idea-tickets/${made.id}/stage`, { to: 'exploring' });
      await api('PATCH', `/api/idea-tickets/${made.id}/page`, { body: md });
      await p.reload();
      await p.getByRole('button', { name: 'Idea Space' }).click();
      await p.getByText('Month idea', { exact: true }).first().click();
      await p.getByText('end words').first().waitFor();
      whole(await p.locator('body').innerText());
      await typeAtEnd((r) => r.request().method() === 'PATCH' && r.url().endsWith('/page'));
      whole((await api('GET', `/api/idea-tickets/${made.id}`)).body);
    });

    await s.step('a lettered list in a quote with an unquoted line under it can be pasted into Docs', async () => {
      await p.context().grantPermissions(['clipboard-read', 'clipboard-write']);
      await toIdeaList(p);
      await p.getByTestId('sidebar-idea-space').click();
      await openDocs(s);
      await newDocPage(s, 'Quoted letters');
      const box = p.getByRole('textbox', { name: 'Page content' });
      await box.click();
      await p.evaluate((t) => navigator.clipboard.writeText(t), '> a) first point\nand why it matters\n\nafter the quote');
      const saved = p.waitForResponse((r) => r.request().method() === 'PUT' && r.url().endsWith('/draft'));
      await p.keyboard.press('Control+v');
      await saved;
      await s.settle(1500);
      const seen = await box.innerText();
      for (const words of ['first point', 'and why it matters', 'after the quote']) {
        if (!seen.includes(words)) throw new Error(`not pasted: ${words} in ${JSON.stringify(seen)}`);
      }
      if (seen.includes('> a)')) throw new Error(`pasted as raw text: ${JSON.stringify(seen)}`);
    });

    await s.step('a comment over two lines of a task stays a comment: sent to Docs, and on an idea page', async () => {
      const md = '- [ ] ship it <!-- ask Lan\n  before Friday --> today\n- [ ] next one\n\nend words';
      const hidden = (raw) => {
        const comment = /<!--\s*ask Lan\s+before Friday\s*-->/.test(raw);
        if (!comment || raw.includes('&lt;') || !raw.includes('end words')) throw new Error(JSON.stringify(raw));
      };
      const sent = await api('POST', `/projects/${ids.project}/docs/pages`, { title: 'Task note', markdown: md });
      hidden((await api('GET', `/docs/pages/${sent.id}`)).draft.markdown);

      const made = await api('POST', '/api/idea-tickets', { title: 'Task idea', project_id: ids.project });
      await api('POST', `/api/idea-tickets/${made.id}/stage`, { to: 'exploring' });
      await api('PATCH', `/api/idea-tickets/${made.id}/page`, { body: md });
      await p.reload();
      await p.getByRole('button', { name: 'Idea Space' }).click();
      await toIdeaList(p);
      await p.getByText('Task idea', { exact: true }).first().click();
      await p.getByText('end words').first().waitFor();
      await typeAtEnd((r) => r.request().method() === 'PATCH' && r.url().endsWith('/page'));
      hidden((await api('GET', `/api/idea-tickets/${made.id}`)).body);
    });
  },
};
