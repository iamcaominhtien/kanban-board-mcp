import { ensureProject, createTicket, openTicket, closeTicket, home, pick } from '../lib/ui.mjs';

// An AI from outside (gh-492): it has a name, the AI Team page lists it, it asks a question, the person answers it
// with one click, and an asker that is gone gets the answer as a comment. It calls the board over MCP itself.
export default {
  name: 'Outside AI: a name, a question, an answer',
  clock: true,
  async run(s) {
    const p = s.page;
    let call = 0;
    const mcp = async (id, tool, args) => {
      const res = await fetch(`${s.server.base}/mcp/`, {
        method: 'POST',
        headers: {
          accept: 'application/json, text/event-stream',
          'content-type': 'application/json',
          'x-kanban-client': id,
          'x-kanban-client-name': 'claude-code',
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: ++call, method: 'tools/call', params: { name: tool, arguments: args } }),
      });
      const text = await res.text();
      const data = text.startsWith('{') ? text : text.split('\n').filter((l) => l.startsWith('data:')).pop().slice(5);
      const result = JSON.parse(data).result;
      if (result.isError) throw new Error(result.content[0].text);
      return result.structuredContent ?? JSON.parse(result.content[0].text);
    };
    const comment = (id, ticket, text) =>
      mcp(id, 'ticket_items', { ticket_id: ticket, item: 'comment', action: 'add', text, author: 'Claude' });
    const ask = (id, more) =>
      mcp(id, 'ask_person', {
        question: 'The guide page needs a screenshot. Take it from staging?',
        ticket_id: 'ALP-1',
        ...more,
        options: [
          { key: 'yes', label: 'Yes, staging', suggested: true },
          { key: 'no', label: 'No, wait', cost: 'The page stays without a picture' },
        ],
      });
    const openAiTeam = async () => {
      await home(s);
      await p.getByRole('button', { name: /^AI Team/ }).click();
      await p.getByRole('heading', { name: 'AI Team', level: 1 }).waitFor();
    };
    const list = () => p.getByTestId('outside-list');

    await s.step('a project with two tickets', async () => {
      await ensureProject(s);
      await createTicket(s, { title: 'Guide page for filters' });
      await createTicket(s, { title: 'Pictures for the guide' });
    });
    await s.step('two sessions of one program are listed as two, each on its ticket', async () => {
      await comment('first', 'ALP-1', 'The page is written. I need a picture of the filter bar.');
      await comment('second', 'ALP-2', 'I added two pictures to ALP-2.');
      await openAiTeam();
      await list().getByTestId('outside-row').nth(1).waitFor({ timeout: 30000 });
      await list().getByRole('button', { name: 'Claude Code 2' }).waitFor();
      await list().getByRole('button', { name: 'ALP-2 Pictures for the guide' }).waitFor();
      await s.shot('two');
    });
    await s.step('the name on a comment says what it is', async () => {
      await list().getByRole('button', { name: 'ALP-1 Guide page for filters' }).click();
      const d = p.getByRole('dialog', { name: 'Ticket ALP-1' });
      const name = d.getByTestId('comment').getByRole('button', { name: 'Claude Code', exact: true });
      await name.hover();
      await d.getByRole('tooltip').getByText('An AI from outside, over MCP').waitFor();
      await d.getByRole('tooltip').scrollIntoViewIfNeeded();
      await s.shot('comment-tip');
      await closeTicket(s);
    });
    let asked;
    await s.step('it asks, and the list and Needs you show it', async () => {
      asked = await ask('first');
      await list().getByText('Waits for your answer').waitFor({ timeout: 30000 });
      await s.shot('asks');
      await list().getByRole('button', { name: 'Answer' }).click();
      await p.getByRole('button', { name: /Yes, staging/ }).waitFor();
      await s.shot('card');
    });
    await s.step('one click answers it, and the asker reads it', async () => {
      await pick(p.getByRole('button', { name: /Yes, staging/ }));
      await p.getByText(/Sent in \d+ s/).waitFor();
      await s.shot('sending');
      await s.clock.forward(11 / 3600);
      const found = await mcp('first', 'ask_person', { action: 'check', id: asked.id, wait_seconds: 20 });
      if (found.state !== 'answered' || found.answer.key !== 'yes') throw new Error(JSON.stringify(found));
    });
    await s.step('an asker that is gone gets the answer as a comment', async () => {
      // not reversible, so it takes no suggestion by itself while the minutes pass
      await ask('second', { reversible: false });
      await s.clock.forward(11 / 60);
      // the card of the first question leaves after its "Sent"; this is the one of the second
      const second = p.getByRole('article').filter({ hasText: 'Claude Code 2' });
      await pick(second.getByRole('button', { name: /Yes, staging/ }));
      await second.getByText(/^Sent in \d+ s$/).waitFor();
      await s.clock.forward(11 / 3600);
      await list().getByText('Quiet').first().waitFor({ timeout: 30000 });
      const d = await openTicket(s, 'ALP-1').catch(async () => {
        await p.getByRole('button', { name: /^Board/ }).first().click();
        return openTicket(s, 'ALP-1');
      });
      const gone = d.getByText('Claude Code 2 is gone. Your answer is a comment on ALP-1.');
      await gone.waitFor({ timeout: 30000 });
      await gone.scrollIntoViewIfNeeded();
      await s.shot('gone');
      await closeTicket(s);
    });
    // Story journey 3 (issue #484): a team of the board works on another ticket at the same time.
    await s.step('a team asks on another ticket meanwhile: two cards, each under its own name', async () => {
      const api = async (method, url, body) => {
        const res = await fetch(`${s.server.base}${url}`, {
          method,
          headers: body ? { 'content-type': 'application/json' } : {},
          body: body ? JSON.stringify(body) : undefined,
        });
        if (!res.ok) throw new Error(`${method} ${url}: ${res.status} ${await res.text()}`);
        return res.json();
      };
      s.server.signIn();
      s.server.fake({
        FAKE_CLAUDE_MODE: 'v2',
        FAKE_CLAUDE_V2_ASKS: JSON.stringify([
          { text: 'Round the total to the nearest 5 cents?', reversible: false, options: [{ label: 'Yes, round' }, { label: 'No' }] },
        ]),
      });
      const [project] = await api('GET', '/projects');
      const team = await api('POST', `/projects/${project.id}/ai/teams`, { name: 'Order team', working_dir: s.server.dirs.repo });
      await createTicket(s, { title: 'Round the total on the receipt' });
      await api('PATCH', '/tickets/ALP-3', { assignee: team.id });
      await ask('third', { reversible: false });
      await openAiTeam();
      const theirs = p.getByRole('article', { name: 'Order team asks' });
      const outside = p.getByRole('article').filter({ hasText: 'Claude Code 3' });
      await theirs.getByText('Round the total to the nearest 5 cents?').waitFor({ timeout: 40000 });
      await outside.getByRole('button', { name: /Yes, staging/ }).waitFor();
      await s.shot('both');
    });
  },
};
