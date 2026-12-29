import { ensureProject } from '../lib/ui.mjs';

// Board AI makes its round by itself: before the first round the panel says when it comes; the full round is set to
// two minutes from now, the server's clock passes it, and without a click the panel lists what was found, when the
// round was and when the next look and round come. No AI is asked: the project never turned it on.
export default {
  name: 'Board AI: the round by itself (the panel before and after, its settings, one round)',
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
    const health = () => p.getByRole('dialog', { name: 'Board health' });
    const openSettings = async () => {
      await health().getByRole('button', { name: 'Settings' }).click();
      await health().getByTestId('health-settings').waitFor();
    };

    await s.step('before the first round the panel says when it comes', async () => {
      await ensureProject(s);
      ids.project = (await api('GET', '/projects')).find((x) => x.name === 'Alpha').id;
      // the board looks at a new project at once, and finds nothing while it is empty
      // asked from here: waitForFunction does not await what its function returns, so it would not wait
      for (let i = 0; !(await api('GET', `/projects/${ids.project}/board-ai/rounds`)).length; i += 1) {
        if (i === 300) throw new Error('no first look in 30 s');
        await p.waitForTimeout(100);
      }
      await p.getByRole('button', { name: 'Board health' }).click();
      const d = health();
      await d.getByText(/Not checked yet · Board AI · Alpha/).waitFor();
      await d.getByText(/No round yet\. The first is (tomorrow|on \w+) at \d\d:\d\d \(08:00 on the server\)\./).waitFor();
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
      await p.getByRole('button', { name: 'Board health' }).click();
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
      await d.getByRole('button', { name: 'Settings' }).click();
      await d.getByTestId('health-settings').waitFor({ state: 'detached' });
      await d.getByText(/No round yet\. The first is today at \d\d:\d\d \(\d\d:\d\d on the server\)\./).waitFor();
    });

    await s.step('the time passes: the round is made by itself and the open panel shows it', async () => {
      await s.clock.forward(3 / 60);
      const d = health();
      await d.getByText(/Last round (today|yesterday) at \d\d:\d\d, without AI: AI help is off\./).waitFor({ timeout: 60000 });
      await d.getByText(/Next look at \d\d:\d\d, next round tomorrow at \d\d:\d\d \(\d\d:\d\d on the server\)\./).waitFor();
      await d.getByTestId('insight-unassigned').getByText('Renew the certificate').waitFor();
      await d.getByTestId('insight-at_risk').getByText('Send the report').waitFor();
      await d.getByRole('button', { name: 'Needs action 2' }).waitFor();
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
  },
};
