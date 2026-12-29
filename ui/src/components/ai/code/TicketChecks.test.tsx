// @vitest-environment jsdom
/** One test for each state and move of design/detail/states.json for `checks.panel` and `checks.row`. */
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import camelcaseKeys from 'camelcase-keys';
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Check, CheckFolder, CheckKind, CheckReason } from '../../../types/aiChecks';

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('../../../api/client', () => ({ client: http }));

import { applyAiEvent } from '../../../api/aiRunCache';
import { OPEN_SETTINGS_EVENT } from '../../aiteam/settingsLink';
import { TicketChecks } from './TicketChecks';
import { clockWords, durationWords, namesWords } from './checksLogic';

const COMMANDS: Record<CheckKind, string> = { test: 'npm test', lint: 'npm run lint', build: 'npm run build' };
const HEAD = '1a2b3c4';

const folder = (over: Partial<CheckFolder> = {}): CheckFolder => ({
  available: true,
  folder: 'ready',
  head: HEAD,
  uncommitted: 0,
  blocked: null,
  waits: null,
  handoverWaits: false,
  wordsWait: [],
  commands: COMMANDS,
  off: [],
  minutes: 30,
  canRun: true,
  ...over,
});

const at = (secondsAgo: number) => new Date(Date.now() - secondsAgo * 1000).toISOString();

/** A finished row that took `took` seconds, unless the fields say otherwise. */
function row(kind: CheckKind, over: Partial<Check> & { took?: number } = {}): Check {
  const { took = 130, ...fields } = over;
  const state = fields.state ?? 'passed';
  const started = state === 'queued' || state === 'skipped' ? null : at(600);
  const ended = state === 'queued' || state === 'running' || !started ? null : at(600 - took);
  return {
    id: `c-${kind}`,
    ticketId: 'KAN-1',
    kind,
    command: COMMANDS[kind],
    state,
    exitCode: state === 'passed' ? 0 : null,
    commit: HEAD,
    tail: state === 'passed' ? ' ✓ all good\n\n Tests  214 passed' : '',
    startedAt: started,
    endedAt: ended,
    askedAt: at(600),
    askedBy: 'user',
    cut: false,
    reason: null,
    ...fields,
  };
}

const PASSED = () => [row('test'), row('lint', { took: 18 }), row('build', { took: 41 })];
const all = (over: Partial<Check>) => [row('test', over), row('lint', over), row('build', over)];
const FAIL_OUT = ' ✓ bar.test.ts\n ✗ fromAddress.test.ts\n   expected 9, got 7\n Tests  1 failed, 213 passed';
const failed = (over: Partial<Check> & { took?: number } = {}) =>
  row('test', { state: 'failed', exitCode: 1, tail: FAIL_OUT, ...over });

interface Board {
  rows: Check[];
  folder: CheckFolder;
  runs: unknown[];
}
let board: Board;

function serve(over: Partial<Board> = {}) {
  board = { rows: [], folder: folder(), runs: [], ...over };
  http.get.mockImplementation(async (url: string) => {
    if (url === '/tickets/KAN-1/checks') return { data: board.rows };
    if (url === '/tickets/KAN-1/checks/folder') return { data: board.folder };
    return { data: board.runs };
  });
}

let client: QueryClient;
function show(over: Partial<Board> = {}) {
  serve(over);
  client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <TicketChecks ticketId="KAN-1" />
    </QueryClientProvider>,
  );
}

const section = () => screen.getByTestId('ticket-checks');
const words = () => section().textContent ?? '';
const shows = async (...texts: (string | RegExp)[]) => {
  await waitFor(() => {
    for (const text of texts) {
      if (typeof text === 'string') expect(words()).toContain(text);
      else expect(words()).toMatch(text);
    }
  });
};
const runButton = () => screen.getByRole('button', { name: 'Run the checks' });
const stopButton = () => screen.getByRole('button', { name: 'Stop' });
const isOff = (button: HTMLElement) => button.getAttribute('aria-disabled') === 'true';
const output = () => screen.queryByLabelText('End of the output');
const event = (state: string) => applyAiEvent(client, JSON.stringify({ type: 'ai.check', ticket_id: 'KAN-1', state }));

beforeEach(() => {
  http.post.mockResolvedValue({ data: { commit: HEAD, checks: all({ state: 'queued' }) } });
});

afterEach(() => {
  cleanup();
  // react-query keeps what a lost connection told it
  onlineManager.setOnline(true);
  localStorage.clear();
  vi.restoreAllMocks();
  http.get.mockReset();
  http.post.mockReset();
});

describe('before the first check', () => {
  it('never_run: three rows not run yet and the button', async () => {
    show();
    await shows('Checks', 'Run the checks', 'Tests', 'Lint', 'Build', 'npm test');
    expect(words().match(/Not run yet/g)).toHaveLength(3);
    expect(words()).not.toContain('On ');
    expect(isOff(runButton())).toBe(false);
  });

  it('never_run_some: a kind without a command or switched off says Skipped, with one link to the commands', async () => {
    const opened = vi.fn();
    window.addEventListener(OPEN_SETTINGS_EVENT, (e) => opened((e as CustomEvent).detail), { once: true });
    show({ folder: folder({ commands: { ...COMMANDS, lint: '', build: 'npm run build' }, off: ['build'] }) });
    await shows('No command set', 'Skipped', 'Known to fail already, so it is off.', 'Not run yet');
    fireEvent.click(screen.getByRole('button', { name: 'Open the commands' }));
    expect(opened).toHaveBeenCalledWith({ page: 'ai', setting: 'ai-repos' });
  });

  it('loading: grey bars while nothing is known', () => {
    show();
    expect(screen.getByTestId('checks-loading').getAttribute('aria-busy')).toBe('true');
    expect(words()).toContain('Loading');
  });

  it('load_failed: says so, with Try again focused, which reads once more', async () => {
    serve();
    http.get.mockRejectedValue(new Error('down'));
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <TicketChecks ticketId="KAN-1" />
      </QueryClientProvider>,
    );
    await shows("Couldn't load the checks.");
    const retry = screen.getByRole('button', { name: 'Try again' });
    expect(document.activeElement).toBe(retry);
    serve();
    fireEvent.click(retry);
    await shows('Not run yet');
  });

  it('shows nothing for a project without an AI team or a repository', async () => {
    show({ folder: folder({ available: false }) });
    await waitFor(() => expect(screen.queryByTestId('ticket-checks')).toBeNull());
  });
});

describe('the button', () => {
  it('button_focus, button_hover, button_pressed: a plain button the keyboard reaches', async () => {
    show();
    await shows('Not run yet');
    runButton().focus();
    expect(document.activeElement).toBe(runButton());
    expect(runButton().className).toContain('ck-btn-primary');
  });

  it('starting: keeps the focus and does nothing while it waits, then queued with Stop on the same button', async () => {
    let answer: (v: unknown) => void = () => undefined;
    http.post.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    show();
    await shows('Not run yet');
    const button = runButton();
    button.focus();
    fireEvent.click(button);
    await waitFor(() => expect(button.getAttribute('aria-busy')).toBe('true'));
    fireEvent.click(button);
    expect(http.post).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(button);
    board.rows = all({ state: 'queued' });
    await act(async () => answer({ data: { commit: HEAD, checks: board.rows } }));
    await shows('Queued', 'Stop', `On ${HEAD}`);
    expect(document.activeElement).toBe(stopButton());
  });

  it('start_failed: the rows of before stay, with the error and Try again', async () => {
    http.post.mockRejectedValue({ response: { status: 500 } });
    show();
    await shows('Not run yet');
    fireEvent.click(runButton());
    await shows("Couldn't start. Nothing ran.", 'Not run yet');
    const retry = screen.getByRole('button', { name: 'Try again' });
    expect(document.activeElement).toBe(retry);
    fireEvent.click(retry);
    await waitFor(() => expect(http.post).toHaveBeenCalledTimes(2));
  });

  it('uncommitted: a refused start reads the folder again and names the files', async () => {
    http.post.mockRejectedValue({ response: { status: 409 } });
    show();
    await shows('Not run yet');
    board.folder = folder({ uncommitted: 2 });
    runButton().focus();
    fireEvent.click(runButton());
    await shows('The folder has changes that are not in a commit: 2 files. Commit them first.');
    expect(words()).not.toContain("Couldn't start");
    expect(isOff(runButton())).toBe(false);
    expect(document.activeElement).toBe(runButton());
  });

  it('older_uncommitted: both lines, what stops the button first', async () => {
    show({ rows: PASSED(), folder: folder({ head: '5d6e7f8', uncommitted: 1 }) });
    await shows(/1 file\. Commit them first\..*For an older version\. The branch is now at 5d6e7f8\./);
  });
});

describe('while the checks are on their way', () => {
  it('queued', async () => {
    show({ rows: all({ state: 'queued' }) });
    await shows('Stop', `On ${HEAD}`);
    expect(words().match(/Queued/g)).toHaveLength(3);
  });

  it('waits_run: names no commit and says what it waits for', async () => {
    show({ rows: all({ state: 'queued', commit: null }), folder: folder({ waits: 'run', uncommitted: 3 }) });
    await shows('The team is at work in this folder. The checks start when its run has ended.', 'Queued');
    expect(words()).not.toContain('On ');
    expect(words()).not.toContain('Commit them first');
  });

  it('waits_computer', async () => {
    show({ rows: all({ state: 'queued' }), folder: folder({ waits: 'computer' }) });
    await shows('Two other checks run on this computer. This one waits its turn.');
  });

  it('started_by_other: who asked and when, only when it was not you', async () => {
    const rows = all({ state: 'queued', askedBy: 'Ha Nguyen', askedAt: new Date(2026, 0, 5, 14, 33).toISOString() });
    show({ rows });
    await shows('Ha Nguyen started this, 14:33');
    cleanup();
    localStorage.setItem('kanbanActor', 'Ha Nguyen');
    show({ rows });
    await shows('Queued');
    expect(words()).not.toContain('started this');
  });

  it('running: a clock beside the row that runs', async () => {
    const rows = [row('test', { state: 'running', startedAt: at(42) }), ...all({ state: 'queued' }).slice(1)];
    show({ rows });
    await shows(/Running, 0:4[23]/, 'Stop');
  });

  it('running_second: the tests keep their result', async () => {
    const rows = [row('test'), row('lint', { state: 'running', startedAt: at(8) }), row('build', { state: 'queued' })];
    show({ rows });
    await shows('Passed', '2 min 10 s', /Running, 0:0[89]/, 'Queued', 'Show output');
  });

  it('failed_running: the red output is open while the next command runs', async () => {
    show({ rows: [failed(), row('lint', { state: 'running' }), row('build', { state: 'queued' })] });
    await shows('Failed', 'exit code 1', 'Hide output');
    expect(output()?.querySelector('em')?.textContent).toContain('✗ fromAddress.test.ts');
  });

  it('cancelling: stops the waiting rows first, and Stop keeps the focus and says it is being stopped', async () => {
    const rows = [row('test', { state: 'running' }), ...all({ state: 'queued' }).slice(1)];
    http.post.mockResolvedValue({ data: rows[0] });
    show({ rows });
    await shows('Stop');
    stopButton().focus();
    fireEvent.click(stopButton());
    await shows('Stopping');
    expect(isOff(stopButton())).toBe(true);
    expect(stopButton().title).toBe('It is being stopped');
    expect(document.activeElement).toBe(stopButton());
    await waitFor(() =>
      expect(http.post.mock.calls.map((c) => c[0])).toEqual([
        '/checks/c-lint/cancel',
        '/checks/c-build/cancel',
        '/checks/c-test/cancel',
      ]),
    );
  });

  it('stop_failed: the checks go on, with Try again', async () => {
    http.post.mockRejectedValue(new Error('offline'));
    show({ rows: all({ state: 'queued' }) });
    await shows('Stop');
    fireEvent.click(stopButton());
    await shows("Couldn't stop. The checks go on.");
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Try again' }));
  });

  it('a check that ended by itself meanwhile is no failure to stop', async () => {
    http.post.mockRejectedValue({ response: { status: 409 } });
    show({ rows: all({ state: 'queued' }) });
    await shows('Stop');
    fireEvent.click(stopButton());
    await waitFor(() => expect(http.post).toHaveBeenCalledTimes(3));
    expect(words()).not.toContain("Couldn't stop");
  });

  it('an ai.check event reads the rows again', async () => {
    show({ rows: all({ state: 'queued' }) });
    await shows('Queued');
    board.rows = PASSED();
    event('passed');
    await shows('Passed', 'Run the checks');
  });
});

describe('after the checks', () => {
  it('cancelled: only the row that ran says who stopped it', async () => {
    const stopped = { state: 'cancelled' as const, reason: { code: 'stopped' as const, by: 'user' } };
    show({ rows: [row('test', { ...stopped, took: 51 }), ...all({ ...stopped, startedAt: null }).slice(1)] });
    await shows('Cancelled', '51 s', 'Stopped by you', 'Run the checks');
    expect(words().match(/Stopped by/g)).toHaveLength(1);
  });

  it('cancelled_second: the tests had passed, and another person stopped lint', async () => {
    const stopped = { state: 'cancelled' as const, reason: { code: 'stopped' as const, by: 'Ha Nguyen' } };
    show({ rows: [row('test'), row('lint', { ...stopped, took: 8 }), row('build', { ...stopped, startedAt: null })] });
    await shows('Passed', '8 s', 'Stopped by Ha Nguyen');
  });

  it('cancelled_closed: the board was closed, and what was printed can be opened', async () => {
    const closed = { state: 'cancelled' as const, reason: { code: 'closed' as const } };
    show({ rows: [row('test', { ...closed, tail: 'half' }), ...all({ ...closed, startedAt: null }).slice(1)] });
    await shows('The board was closed while this ran.', 'Show output');
    expect(output()).toBeNull();
  });

  it('passed: the commit once, the durations, and no output until asked', async () => {
    show({ rows: PASSED() });
    await shows(`On ${HEAD}`, '2 min 10 s', '18 s', '41 s', 'Run the checks');
    expect(words().match(/Passed/g)).toHaveLength(3);
    expect(words()).not.toContain('exit code');
    expect(output()).toBeNull();
  });

  it('failed, row closed and output: the output is open, can be hidden and opened again', async () => {
    show({ rows: [failed(), ...PASSED().slice(1)] });
    await shows('Failed', '2 min 10 s, exit code 1');
    const pre = output() as HTMLElement;
    expect(pre.hasAttribute('tabindex')).toBe(false);
    // the browser gives the keyboard to a box that scrolls and holds nothing to press: e2e 49 presses the keys
    expect(pre.querySelector('button, a, [tabindex]')).toBeNull();
    expect([...pre.querySelectorAll('em')].map((e) => e.textContent)).toEqual([' ✗ fromAddress.test.ts']);
    const hide = screen.getByRole('button', { name: 'Hide output of Tests' });
    expect(hide.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(hide);
    expect(output()).toBeNull();
    const open = screen.getByRole('button', { name: 'Show output of Tests' });
    open.focus();
    fireEvent.click(open);
    expect(output()).not.toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Hide output of Tests' }));
  });

  it('could_not_run: what the system said, and one link to the commands', async () => {
    const could = { state: 'could_not_run' as const, exitCode: 127, tail: 'sh: 1\nnpm: command not found' };
    show({ rows: all(could) });
    await shows('Could not run', 'npm: command not found');
    expect(screen.getAllByRole('button', { name: 'Open the commands' })).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /output of/ })).toBeNull();
  });

  it('changed_files: the names, that they were put back, and the output closed', async () => {
    const files = ['ui/bar.css', 'ui/bar.tsx'];
    const tail = 'ran\nThe command changed files: ui/bar.css, ui/bar.tsx\nThey were put back.';
    show({ rows: [failed({ exitCode: 0, tail, reason: { code: 'changed_files', files, restored: true } })] });
    await shows('The command changed files: ui/bar.css, ui/bar.tsx. They were put back.', 'Show output');
    expect(words()).not.toContain('exit code');
    fireEvent.click(screen.getByRole('button', { name: 'Show output of Tests' }));
    expect(output()?.textContent?.trim()).toBe('ran');
  });

  it('changed_files: where the board kept a copy stays in the output', async () => {
    const tail =
      'ran\nThe board kept a copy of the changed files: git show refs/kanban/checks/c1\nThe command changed files: a.py\nIt was put back.';
    show({ rows: [failed({ exitCode: 0, tail, reason: { code: 'changed_files', files: ['a.py'], restored: true } })] });
    await shows('The command changed files: a.py. It was put back.', 'Show output');
    fireEvent.click(screen.getByRole('button', { name: 'Show output of Tests' }));
    expect(output()?.textContent).toContain('git show refs/kanban/checks/c1');
    expect(output()?.textContent).not.toContain('It was put back.');
  });

  it.each([
    ['new_commit', 'The branch got a new commit while this ran. Nothing was put back.'],
    ['moved', 'Not run: the branch has a new commit.'],
    ['uncommitted', 'Not run: the folder has changes that are not in a commit.'],
  ] as const)('cancelled with %s says why', async (code, words) => {
    show({ rows: [failed({ state: 'cancelled', exitCode: null, tail: '', reason: { code } })] });
    await shows(words);
  });

  it('changed_many: five names and how many more, closed even with an exit code', async () => {
    // the board sends the first 100 names and how many there were
    const files = Array.from({ length: 100 }, (_, i) => `f${i}`);
    show({ rows: [failed({ reason: { code: 'changed_files', files, count: 302, restored: true } })] });
    await shows('The command changed files: f0, f1, f2, f3, f4 and 297 more. They were put back.', 'exit code 1');
    expect(output()).toBeNull();
  });

  it('timed_out: the limit of the project, the end of the output open and marked as cut', async () => {
    const tail = 'waiting for a server\nStopped after 30 minutes.';
    show({ rows: [failed({ exitCode: null, took: 1800, tail, cut: true, reason: { code: 'timeout', minutes: 30 } })] });
    await shows('30 min', 'Stopped after 30 minutes. The limit is a setting of the project.', 'last 200 lines');
    expect(output()?.textContent).not.toContain('Stopped after');
  });

  it('skipped: says why, never passed', async () => {
    const skipped = { state: 'skipped' as const };
    show({
      rows: [
        row('test'),
        row('lint', { ...skipped, command: '', reason: { code: 'no_command' } }),
        row('build', { ...skipped, reason: { code: 'switched_off' } }),
      ],
    });
    await shows('No command set', 'Known to fail already, so it is off.', 'Open the commands');
    expect(words().match(/Skipped/g)).toHaveLength(2);
  });

  it('older: grey results with their commit and where the branch is now', async () => {
    show({ rows: [row('test'), failed({ kind: 'lint', id: 'c-lint' })], folder: folder({ head: '5d6e7f8' }) });
    await shows(
      `Passed on ${HEAD}`,
      `Failed on ${HEAD}`,
      'For an older version. The branch is now at 5d6e7f8.',
      'Show output',
    );
    expect(words()).not.toContain(`On ${HEAD}`);
    expect(output()).toBeNull();
    expect(section().querySelector('.ck-row-bad')).toBeNull();
  });

  it('older_mixed: could not run, skipped and cancelled are dated the same way', async () => {
    show({
      rows: [
        row('test', { state: 'could_not_run', tail: 'npm: command not found' }),
        row('lint', { state: 'skipped', command: '', reason: { code: 'no_command' } }),
        row('build', { state: 'cancelled', reason: { code: 'stopped', by: 'user' }, took: 8 }),
      ],
      folder: folder({ head: '5d6e7f8' }),
    });
    await shows(`Could not run on ${HEAD}`, `Skipped on ${HEAD}`, `Cancelled on ${HEAD}`, 'Stopped by you');
  });
});

describe('when the button is off', () => {
  const off = async (why: string) => {
    await waitFor(() => expect(isOff(runButton())).toBe(true));
    expect(runButton().title).toBe(why);
    runButton().focus();
    expect(document.activeElement).toBe(runButton());
    fireEvent.click(runButton());
    expect(http.post).not.toHaveBeenCalled();
  };

  it('no_commands', async () => {
    show({ folder: folder({ commands: { test: '', lint: '', build: '' } }) });
    await shows('Set the commands first. The board runs the ones of the project: tests, lint and build.');
    await off('Set the commands first');
    expect(screen.getAllByRole('button', { name: 'Open the commands' })).toHaveLength(1);
  });

  it('no_folder', async () => {
    show({ folder: folder({ folder: 'off', head: null }) });
    await shows('Turn on a folder per ticket first', 'Open the setting');
    await off('Turn on a folder per ticket first');
  });

  it('no_worktree', async () => {
    show({ folder: folder({ folder: 'none', head: null }) });
    await shows('There is no work on this ticket yet. Its folder comes with the first run.');
    await off('There is no work on this ticket yet');
  });

  it('folder_gone: the old results stay and their output can still be opened', async () => {
    show({ rows: PASSED(), folder: folder({ folder: 'gone', head: null }) });
    await shows('The folder of this ticket is gone, so nothing can be checked again.', `Passed on ${HEAD}`);
    expect(words()).not.toContain('For an older version');
    await off('The folder of this ticket is gone');
    fireEvent.click(screen.getByRole('button', { name: 'Show output of Tests' }));
    expect(output()).not.toBeNull();
  });

  it('no_right: reads, does not run, and is offered no settings', async () => {
    show({ rows: [row('test', { state: 'could_not_run' })], folder: folder({ canRun: false }) });
    await shows('You can read this project, not run its commands.');
    await off('You can read this project, not run its commands.');
    expect(screen.queryByRole('button', { name: 'Open the commands' })).toBeNull();
  });

  it('no_right_running: Stop is off too', async () => {
    show({ rows: all({ state: 'queued' }), folder: folder({ canRun: false }) });
    await shows('You can read this project, not run its commands.', 'Stop');
    expect(isOff(stopButton())).toBe(true);
  });
});

describe('long, Vietnamese and lost', () => {
  it('long: the command and the output are whole', async () => {
    const command = 'npm run test:all -- --reporter=verbose --coverage --project=chromium --shard=1/1';
    const tail = Array.from({ length: 200 }, (_, i) => ` ✓ file-${i}.test.ts`).join('\n');
    show({ rows: [failed({ command, tail, took: 1684 })] });
    await shows(command, '28 min 4 s', 'file-199.test.ts');
  });

  it('vietnamese: letters and the replacement mark as they are, the failing line red', async () => {
    const tail = ' ✗ Không tìm thấy bộ lọc “giao diện”\n � một ký tự hỏng';
    show({ rows: [failed({ tail })] });
    await shows('Không tìm thấy bộ lọc “giao diện”', '� một ký tự hỏng');
  });

  const loseConnection = () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    act(() => void window.dispatchEvent(new Event('offline')));
  };

  it('offline: the last answer stays, with the time of it', async () => {
    show({ rows: PASSED() });
    await shows('Passed');
    loseConnection();
    await shows(/Not connected\. This is what the board last said, at \d\d:\d\d\./, 'Passed', `On ${HEAD}`);
    expect(isOff(runButton())).toBe(true);
    expect(runButton().title).toBe('Not connected');
  });

  it('offline_running: nothing turns and Stop is off', async () => {
    show({ rows: [row('test', { state: 'running', startedAt: at(42) })] });
    await shows(/Running, 0:4\d/);
    loseConnection();
    await shows('Not connected.');
    expect(section().querySelector('.ck-spin')).toBeNull();
    expect(isOff(stopButton())).toBe(true);
  });
});

describe('words', () => {
  it('durations, the clock and the names of files', () => {
    expect([0, 18_000, 130_000, 1_800_000, 3_840_000, 7_200_000].map(durationWords)).toEqual([
      'under 1 s',
      '18 s',
      '2 min 10 s',
      '30 min',
      '1 h 4 min',
      '2 h',
    ]);
    expect([42_000, 3_605_000, -5].map(clockWords)).toEqual(['0:42', '1:00:05', '0:00']);
    expect(namesWords(['a', 'b'])).toBe('a, b');
  });
});

describe('the moves (design/detail/states.json)', () => {
  /** A browser that animates, with reduced motion on or off. */
  function animating(reduced = false) {
    Object.assign(document, { getAnimations: () => [] });
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: reduced && query.includes('reduce') }));
  }
  const chip = (kind: CheckKind) => screen.getByTestId(`check-${kind}`).querySelector('.ck-chip')!;
  const fold = () => output()?.closest('.ck-fold');
  const toggle = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
  // jsdom has no AnimationEvent, so React listens under the old name
  const moved = (el: Element) => fireEvent(el, new Event('webkitAnimationEnd', { bubbles: true }));

  afterEach(() => {
    Reflect.deleteProperty(document, 'getAnimations');
    vi.unstubAllGlobals();
  });

  it('what a ticket opens with does not move', async () => {
    animating();
    show({ rows: [failed()] });
    await shows('Failed');
    expect(chip('test').className).not.toContain('ck-chip-in');
    expect(fold()?.className).not.toContain('ck-fold-in');
    // only the rows appear, after the skeleton they replace
    expect(section().querySelectorAll('.ck-row-new')).toHaveLength(1);
  });

  it('the output opens, and stays until it has closed', async () => {
    animating();
    show({ rows: PASSED() });
    await shows('Passed');
    toggle('Show output of Tests');
    expect(fold()?.className).toContain('ck-fold-in');
    toggle('Hide output of Tests');
    expect(fold()?.className).toContain('ck-fold-out');
    expect(fold()?.getAttribute('aria-hidden')).toBe('true');
    moved(fold()!);
    expect(output()).toBeNull();
  });

  it('with reduced motion the new state is there at once', async () => {
    animating(true);
    show({ rows: PASSED() });
    await shows('Passed');
    toggle('Show output of Tests');
    toggle('Hide output of Tests');
    expect(output()).toBeNull();
  });

  it('new rows appear, and a result comes to rest while a waiting state only appears', async () => {
    animating();
    show();
    await shows('Not run yet');
    board.rows = all({ state: 'queued' });
    fireEvent.click(runButton());
    await shows('Queued');
    expect(section().querySelectorAll('.ck-row-new')).toHaveLength(3);
    expect(section().querySelector('.ck-face-in')).not.toBeNull();
    board.rows = [
      row('test', { state: 'running' }),
      row('lint', { state: 'queued' }),
      row('build', { state: 'queued' }),
    ];
    await act(async () => event('running'));
    await shows('Running');
    expect(chip('test').className).toContain('ck-chip-in');
    expect(chip('test').className).not.toContain('ck-chip-settle');
    board.rows = PASSED();
    await act(async () => event('done'));
    await shows('Passed');
    expect(chip('test').className).toContain('ck-chip-settle');
  });

  it('a note opens and the skeleton leaves over the rows', async () => {
    animating();
    show({ rows: PASSED() });
    await shows('Passed');
    expect(section().querySelector('.ck-leaving')).not.toBeNull();
    moved(section().querySelector('.ck-leaving')!);
    expect(section().querySelector('.ck-leaving')).toBeNull();
    board.folder = folder({ head: '5d6e7f8' });
    await act(async () => event('done'));
    await shows('For an older version');
    expect(screen.getByText(/For an older version/).closest('.ck-fold')?.className).toContain('ck-fold-in');
  });

  it('asking again after a load error shows the skeleton, and the error leaves over it', async () => {
    animating();
    serve();
    http.get.mockRejectedValue(new Error('down'));
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <TicketChecks ticketId="KAN-1" />
      </QueryClientProvider>,
    );
    await shows("Couldn't load the checks.");
    http.get.mockReturnValue(new Promise(() => {}));
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.getByTestId('checks-loading').className).toContain('ck-again');
    expect(section().querySelector('.ck-leaving')?.textContent).toContain("Couldn't load the checks.");
  });
});

describe('what a command did to the folder', () => {
  const KEPT = 'refs/kanban/checks/c-test';

  it('names the copy of the changed files in the row', async () => {
    const reason = { code: 'changed_files' as const, files: ['a.py'], restored: true, kept: KEPT };
    show({ rows: [failed({ exitCode: 0, tail: '', reason })] });
    await shows(`The command changed files: a.py. It was put back. A copy is kept in ${KEPT}.`);
  });

  it('keeps the lines about the copy in the output after a time limit, and what only looks like a note', async () => {
    const tail = [
      'Stopped after all, said the command',
      `The board kept a copy of the changed files: git show ${KEPT}`,
      'These could not be put back: b.py',
      'Stopped after 30 minutes.',
      'The command changed files: a.py, b.py',
    ].join('\n');
    const reason = { code: 'timeout' as const, minutes: 30, files: ['a.py', 'b.py'], restored: false };
    show({ rows: [failed({ exitCode: null, tail, reason })] });
    await shows('These could not be put back: b.py');
    const text = output()?.textContent ?? '';
    expect(text).toContain('Stopped after all, said the command');
    expect(text).toContain(`git show ${KEPT}`);
    expect(text).not.toContain('Stopped after 30 minutes.');
  });

  it('a command that only prints the words of a note keeps its output', async () => {
    show({ rows: [failed({ tail: 'Stopped after 3 tries\nThe command changed files: none' })] });
    await shows('Stopped after 3 tries', 'The command changed files: none');
  });

  it.each([
    [
      { code: 'switched_branch', branch: 'ai/kan-1', now: 'side' },
      'The folder left its branch ai/kan-1 while this ran and is now on side. Nothing was put back.',
    ],
    [{ code: 'unfinished', what: 'merge' }, 'A merge was opened in this folder while this ran. Nothing was put back.'],
    [
      { code: 'blocked', text: 'A merge is open in this folder. Finish or abort it first.' },
      'Not run. A merge is open in this folder. Finish or abort it first.',
    ],
    [
      { code: 'new_commit', new_head: '9f8e7d6 “by the command”' },
      'The branch got a new commit while this ran: 9f8e7d6 “by the command”. Nothing was put back.',
    ],
  ])('cancelled with %o says what happened', async (sent, words) => {
    // as the board sends it, through the same step as every answer of the API
    const reason = camelcaseKeys(sent, { deep: true }) as CheckReason;
    show({ rows: [failed({ state: 'cancelled', exitCode: null, tail: '', reason })] });
    await shows(words);
  });

  it.each([
    ['one without a command after them', [row('build', { state: 'skipped', reason: { code: 'no_command' } })]],
    ['a row before them that passed', []],
  ])('says why rows did not start, with %s', async (_, skipped) => {
    const reason = { code: 'blocked' as const, text: 'A merge is open in this folder. Finish or abort it first.' };
    const kinds = skipped.length ? (['test', 'lint'] as const) : (['lint', 'build'] as const);
    const waited = kinds.map((kind) => row(kind, { state: 'cancelled', startedAt: null, endedAt: null, reason }));
    show({ rows: [...(skipped.length ? [] : [row('test')]), ...waited, ...skipped] });
    await shows('Not run. A merge is open in this folder.');
    expect(words().match(/Not run\./g)).toHaveLength(1);
  });

  it('a row that waited when the board was closed does not say that it ran', async () => {
    const reason = { code: 'closed' as const };
    const waited = row('lint', { state: 'cancelled', startedAt: null, endedAt: null, reason });
    show({ rows: [row('test'), waited, row('build', { state: 'skipped', reason: { code: 'no_command' } })] });
    await shows('Not run: the board was closed.');
    expect(words()).not.toContain('while this ran');
  });

  it('says while the checks run that the hand-over waits for them', async () => {
    const rows = [row('test', { state: 'running', took: undefined, endedAt: null }), ...PASSED().slice(1)];
    show({ rows, folder: folder({ handoverWaits: true }) });
    await shows('The hand-over of this ticket waits until the checks have ended.');
    board.rows = PASSED();
    board.folder = folder();
    await act(async () => event('passed'));
    await waitFor(() => expect(words()).not.toContain('The hand-over of this ticket'));
  });

  it('with the folder on another branch says so, and not that the ticket has a newer commit', async () => {
    const blocked = "The folder is on side, not on the ticket's branch ai/kan-1. Go back to it first.";
    show({ rows: PASSED(), folder: folder({ blocked, head: '5d6e7f8' }) });
    await shows(blocked);
    expect(words()).not.toContain('The branch is now at');
  });

  it('could_not_run has no time, and an older one sends nobody to the commands', async () => {
    const couldNot = { state: 'could_not_run' as const, exitCode: 127, tail: 'npm: command not found' };
    show({ rows: all(couldNot), folder: folder({ head: '5d6e7f8' }) });
    await shows('For an older version', 'npm: command not found');
    expect(words()).not.toContain('2 min 10 s');
    expect(screen.queryByRole('button', { name: 'Open the commands' })).toBeNull();
  });

  it('warns not to edit the folder while a command runs, and only then', async () => {
    show({
      rows: [row('test', { state: 'running' }), row('lint', { state: 'queued' }), row('build', { state: 'queued' })],
    });
    await shows('Do not edit this folder while the checks run: what changes in it is put back.');
    board.rows = PASSED();
    await act(async () => event('done'));
    await shows('Passed');
    expect(words()).not.toContain('Do not edit this folder');
  });

  it('says why nothing can start with an open merge, and the button can be pressed again', async () => {
    const blocked = 'A merge is open in this folder. Finish or abort it first.';
    show({ rows: PASSED(), folder: folder({ blocked }) });
    await shows(blocked);
    expect(isOff(runButton())).toBe(false);
    board.folder = folder();
    await act(async () => event('done'));
    await waitFor(() => expect(words()).not.toContain(blocked));
  });

  it('keeps the warning in the moment between two commands', async () => {
    show({ rows: [row('test'), row('lint', { state: 'queued' }), row('build', { state: 'queued' })] });
    await shows('Do not edit this folder');
  });
});
