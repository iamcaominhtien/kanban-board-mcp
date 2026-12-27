import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { home, ensureProject, createTicket } from '../lib/ui.mjs';

// The checks the board runs itself (issue #493), the three journeys of an owner before accepting a ticket: run them
// and see them pass on the shown commit; break a test, commit and run again, with the failing line visible; commit after
// a pass and see the old result marked as older. The ticket's folder is made by a run of the stand-in CLI
// (server/crates/fake-claude); the commands are plain shell lines that read a file of the repository.
export default {
  name: 'Release checks: pass on a commit, fail with the line visible, older after a new commit',
  group: 'ai',
  soft: !!process.env.E2E_SOFT,
  async run(s) {
    const p = s.page;
    const TEAM = 'Backend team';
    const repo = s.server.dirs.repo;
    const until = async (fn, what, ms = 20000) => {
      const t0 = Date.now();
      for (;;) {
        try { const v = await fn(); if (v) return v; } catch { /* look again */ }
        if (Date.now() - t0 > ms) throw new Error(`timed out waiting for ${what}`);
        await p.waitForTimeout(150);
      }
    };
    const api = async (method, url, body) => {
      const res = await fetch(`${s.server.base}${url}`, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
      const text = await res.text();
      let json = null;
      try { json = JSON.parse(text); } catch { /* not JSON */ }
      return { status: res.status, json, text };
    };
    const env = { ...process.env, GIT_AUTHOR_NAME: 'E2E', GIT_AUTHOR_EMAIL: 'e2e@example.com', GIT_COMMITTER_NAME: 'E2E', GIT_COMMITTER_EMAIL: 'e2e@example.com' };
    const git = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', env }).trim();
    let folder = '';
    const commit = (result) => {
      fs.writeFileSync(path.join(folder, 'result.txt'), result);
      git(folder, 'add', '-A');
      git(folder, 'commit', '-q', '-m', 'change the result');
      return git(folder, 'rev-parse', '--short=7', 'HEAD');
    };
    const openCard = async () => {
      await p.getByRole('button', { name: /ALP-1 / }).first().getByText('Fix add', { exact: true }).click();
      const d = p.getByRole('dialog', { name: 'Ticket ALP-1' });
      await d.waitFor();
      return d;
    };
    const checks = async () => {
      await home(s);
      const d = await openCard();
      await d.getByRole('tab', { name: 'AI activity' }).click();
      const section = d.getByTestId('ticket-checks');
      await section.waitFor();
      return { d, section };
    };
    const state = (section, kind, words) => section.getByTestId(`check-${kind}`).getByText(words, { exact: true }).waitFor({ timeout: 20000 });
    const shotDir = process.env.E2E_SHOTS || null;
    const shot = async (locator, name) => {
      if (!shotDir) return;
      fs.mkdirSync(shotDir, { recursive: true });
      await locator.screenshot({ path: path.join(shotDir, `${name}.png`) }).catch(() => {});
    };

    await s.step('set up: a ticket an AI worked on in a folder of its own, and the commands of the project', async () => {
      s.server.signIn();
      await ensureProject(s);
      await createTicket(s, { title: 'Fix add' });
      const projects = (await api('GET', '/projects')).json;
      const project = (Array.isArray(projects) ? projects : projects.projects)[0].id;
      await p.getByRole('button', { name: /^Members/ }).first().click();
      await p.getByRole('button', { name: /^AI( \d+)?$/ }).click();
      await p.getByRole('button', { name: /Add AI team/ }).first().click();
      const add = p.getByRole('dialog', { name: 'Add AI team' });
      await add.getByRole('textbox', { name: 'Name' }).fill(TEAM);
      await add.getByRole('textbox', { name: /Working folder/ }).fill(repo);
      await add.getByRole('button', { name: 'Add team' }).click();
      await p.getByRole('heading', { name: TEAM, level: 1 }).waitFor();
      const settings = await api('PATCH', `/projects/${project}/ai/settings`, {
        ops: {
          worktrees: { on: true, repo, handover: 'local', base_branch: 'main' },
          commands: { test: 'cat result.txt; grep -q ok result.txt', lint: 'true', build: '' },
        },
      });
      if (settings.status !== 200) throw new Error(`settings: ${settings.status} ${settings.text}`);
      s.server.fake({ FAKE_CLAUDE_MODE: 'v2' });
      await home(s);
      const d = await openCard();
      await d.getByRole('button', { name: 'Unassigned' }).click();
      await p.getByRole('button', { name: new RegExp(`^${TEAM}`) }).click();
      await p.getByRole('button', { name: 'Assign & start' }).click();
      await d.getByRole('button', { name: new RegExp(`^${TEAM}`) }).waitFor();
      await d.getByRole('button', { name: 'Close', exact: true }).click();
      await d.waitFor({ state: 'detached' });
      await p.getByRole('button', { name: /ALP-1 Fix add Finished/ }).waitFor({ timeout: 60000 });
      folder = (await until(async () => (await api('GET', '/tickets/ALP-1/ai/worktree')).json?.path, 'the folder')).toString();
      commit('ok: add() returns the sum\n');
    });

    await s.step('journey 1: run the checks and see them pass on the shown commit', async () => {
      const head = git(folder, 'rev-parse', '--short=7', 'HEAD');
      const { d, section } = await checks();
      await state(section, 'test', 'Not run yet');
      await section.getByRole('button', { name: 'Run the checks' }).click();
      await state(section, 'test', 'Passed');
      await state(section, 'lint', 'Passed');
      await state(section, 'build', 'Skipped');
      await section.getByText('No command set', { exact: true }).waitFor();
      await section.getByText(`On ${head}`).waitFor();
      await section.getByRole('button', { name: 'Show output of Tests' }).click();
      await section.getByLabel('End of the output').getByText('ok: add() returns the sum').waitFor();
      await shot(section, 'checks-passed');
      await d.getByRole('button', { name: 'Close', exact: true }).click();
    });

    await s.step('journey 2: break a test, commit, run again: failed, with the failing line visible', async () => {
      const head = commit('✗ add() returns the difference\n');
      const { d, section } = await checks();
      await section.getByText(`For an older version. The branch is now at ${head}.`).waitFor();
      await section.getByRole('button', { name: 'Run the checks' }).click();
      await state(section, 'test', 'Failed');
      await section.getByTestId('check-test').getByText(/exit code 1$/).waitFor();
      await section.getByLabel('End of the output').locator('em').getByText('✗ add() returns the difference').waitFor();
      await section.getByText(`On ${head}`).waitFor();
      await shot(section, 'checks-failed');
      await d.getByRole('button', { name: 'Close', exact: true }).click();
    });

    await s.step('journey 3: a commit after a pass marks the old result as older', async () => {
      const passed = commit('ok: add() returns the sum again\n');
      let view = await checks();
      await view.section.getByRole('button', { name: 'Run the checks' }).click();
      await state(view.section, 'test', 'Passed');
      await view.d.getByRole('button', { name: 'Close', exact: true }).click();
      const newer = commit('ok: one more change\n');
      view = await checks();
      await state(view.section, 'test', `Passed on ${passed}`);
      await view.section.getByText(`For an older version. The branch is now at ${newer}.`).waitFor();
      if (await view.section.getByText(`On ${passed}`, { exact: true }).count()) throw new Error('an old commit is named as the current one');
      await shot(view.section, 'checks-older');
      await view.d.getByRole('button', { name: 'Close', exact: true }).click();
    });
  },
};
