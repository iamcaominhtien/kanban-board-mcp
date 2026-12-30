// @vitest-environment jsdom
/** One test for each state and move of design/detail/states.json for `go.*`, on the section a release has. */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BeforeGo as Data, GoPicture } from '../../../types/aiReleases';

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('../../../api/client', () => ({ client: http }));

import { releaseKeys } from '../../../api/aiReleases';
import { BeforeGo } from './BeforeGo';
import { beforeGo, lines } from './beforeGoFixtures';

const RUNNING = { text: '3 at work, 1 set aside' };
const PR = { number: 812, url: 'https://github.com/acme/app/pull/812' };
const picture = (n: number, seen = false): GoPicture => ({
  ticket: `KAN-${200 + n}`,
  title: `Step ${n}`,
  url: `/uploads/${n}.png`,
  seen,
});
const SHOTS = [picture(1), picture(2), picture(3)];
/** A ready release with everything ticked. */
const ready = (over: Partial<Data> = {}) =>
  beforeGo({
    ok: true,
    state: 'ready',
    lines: lines({}, true),
    pictures: SHOTS.map((p) => ({ ...p, seen: true })),
    afterPass: true,
    ...over,
  });
const open = (marks: Parameters<typeof lines>[0]) => beforeGo({ lines: lines(marks) });

const board: { now: Data; down: boolean } = { now: beforeGo(), down: false };
const opened = vi.fn();
let client: QueryClient;

const refuse = (detail: string) => ({ response: { status: 409, data: { detail } } });
function show(now: Data) {
  board.now = now;
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <div className="rl">
        <BeforeGo releaseKey="KAN-200" onOpenTicket={opened} />
      </div>
    </QueryClientProvider>,
  );
}
const words = () => (document.body.textContent ?? '').replace(/\s+/g, ' ');
const shows = (...texts: string[]) =>
  waitFor(() => {
    for (const text of texts) expect(words()).toContain(text);
  });
const button = (name: string | RegExp) => screen.getByRole('button', { name }) as HTMLButtonElement;
const isOff = (el: HTMLElement) => el.getAttribute('aria-disabled') === 'true';
const press = (name: string | RegExp) => {
  const el = button(name);
  el.focus();
  fireEvent.click(el);
};
const line = (key: string) => document.querySelector<HTMLElement>(`[data-line="${key}"]`)!;
const posted = (path: string) => http.post.mock.calls.filter(([url]) => url === `/releases/KAN-200/${path}`);
const GO = 'Go, release 5.12';

beforeEach(() => {
  board.down = false;
  http.get.mockImplementation(async () => {
    if (board.down) throw new Error('down');
    return { data: board.now };
  });
  http.post.mockImplementation(async () => ({ data: board.now }));
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.useRealTimers();
});

describe('go.list: the six lines', () => {
  const PASS_WORKS = { state: 'work' as const, text: 'QA and User tester are trying the whole app' };
  const done = { ok: true, state: 'done' as const };
  const states: [string, Data, string[]][] = [
    ['zero', beforeGo(), ['Before it goes out, 0 of 6']],
    ['checks_ok', open({ checks: done, tickets: RUNNING }), ['1 of 6', '3 at work, 1 set aside']],
    ['findings_ok', open({ checks: done, findings: done, tickets: RUNNING }), ['2 of 6']],
    ['notes_ok', open({ checks: done, notes: done, findings: done, tickets: RUNNING }), ['3 of 6']],
    ['tickets_ok', open({ checks: done, tickets: done, notes: done, last_pass: PASS_WORKS }), [PASS_WORKS.text]],
    [
      'pass_ok',
      open({ checks: done, pictures: { text: 'Open each picture, or press “Seen”.' } }),
      ['Open each picture, or press “Seen”.'],
    ],
    ['ready', ready(), ['Before it goes out, 6 of 6']],
    [
      'pass_limit',
      open({ last_pass: { text: 'The usage limit is reached. The last pass goes on by itself shortly after 16:00.' } }),
      ['goes on by itself shortly after 16:00.'],
    ],
    [
      'skipped',
      ready({ lines: lines({ checks: { text: 'No check set for build, so it was not checked.' } }, true) }),
      ['so it was not checked.', '6 of 6'],
    ],
    ['left', open({ last_pass: { ...done, text: '2 bugs are left for the next release.' } }), ['2 bugs are left']],
    [
      'stale',
      open({
        checks: {
          state: 'work',
          text: 'main has 4 new commits',
          more: 'They are merged into the release branch and the checks run again.',
        },
      }),
      ['main has 4 new commits', 'checks run again.'],
    ],
    [
      'vietnamese',
      open({ checks: { state: 'failed', text: 'Kiểm thử thất bại trên 1a2b3c4.', fix: true } }),
      ['Kiểm thử thất bại trên 1a2b3c4.'],
    ],
    [
      'long',
      open({ checks: { state: 'failed', text: `Tests failed on 1a2b3c4: ${'x'.repeat(200)}`, fix: true } }),
      ['Make a ticket for it'],
    ],
  ];
  it.each(states)('%s', async (_name, data, texts) => {
    show(data);
    await shows(...texts);
    expect(isOff(button(GO))).toBe(!data.ok);
  });

  it('says only what was checked when a kind has no command', async () => {
    const skipped = {
      text: 'No check set for lint and build, so it was not checked.',
      head: 'Tests pass on the release branch',
    };
    show(ready({ lines: lines({ checks: skipped }, true) }));
    await shows('Tests pass on the release branch', 'so it was not checked.');
    expect(words()).not.toContain('Tests, lint and build pass');
  });

  it('says of each line whether it is done, failed, at work or open', async () => {
    show(open({ checks: { state: 'failed' }, tickets: { ok: true, state: 'done' }, last_pass: { state: 'work' } }));
    await shows('Release notes are written: open');
    expect(line('checks').textContent).toContain(': failed');
    expect(line('tickets').textContent).toContain(': done');
    expect(line('last_pass').textContent).toContain(': at work');
    expect(isOff(button('Not yet'))).toBe(false);
  });

  it.each([
    ['check_failed', 'checks', 'Tests failed on 1a2b3c4.'],
    ['stale_failed', 'checks', 'Tests failed after main was merged in.'],
    ['finding_open', 'findings', '1 open must-fix finding on KAN-207'],
  ] as const)('%s: a ticket can be made for it', async (_name, key, text) => {
    show(open({ [key]: { state: 'failed', text, fix: true } }));
    await shows(text);
    press('Make a ticket for it');
    await waitFor(() => expect(posted('fix')).toEqual([['/releases/KAN-200/fix', { line: key }]]));
  });

  it.each([
    ['ticket_made', 'checks', 'is in 5.12 to fix it'],
    ['finding_made', 'findings', 'is in 5.12 to fix it'],
    ['bug', 'last_pass', 'The filter is lost on a phone'],
    ['conflict', 'checks', 'Bring in main: conflict in ui/src/filters/bar.tsx'],
  ] as const)('%s: the line names the ticket as a link', async (_name, key, title) => {
    show(open({ [key]: { state: 'failed', ticket: { key: 'KAN-212', title } } }));
    await shows(title);
    press(`KAN-212 ${title}`);
    expect(opened).toHaveBeenCalledWith('KAN-212');
  });

  it('pass_failed: Try again asks for a new pass', async () => {
    show(open({ last_pass: { state: 'failed', text: 'The last pass did not finish.', retry: true } }));
    await shows('The last pass did not finish.');
    press('Try again');
    await waitFor(() => expect(posted('last-pass')).toHaveLength(1));
  });

  it.each([
    ['Build them', 'build'],
    ['Leave them for the next release', 'leave'],
  ])('bugs_ask: the focus is on Build them, and “%s” answers', async (name, choice) => {
    show(beforeGo({ bugs: ['The filter is lost on a phone', 'The bar hides the last filter'] }));
    await shows('Two last runs found bugs. What now?', 'The bar hides the last filter');
    expect(document.activeElement).toBe(button('Build them'));
    press(name);
    await waitFor(() => expect(posted('bugs')).toEqual([['/releases/KAN-200/bugs', { choice }]]));
  });

  it('loading: six grey lines under the heading', () => {
    http.get.mockImplementation(() => new Promise(() => undefined));
    show(beforeGo());
    expect(words()).toContain('Before it goes out');
    expect(document.querySelectorAll('.ck-skel')).toHaveLength(6);
  });

  it('load_failed: Try again has the focus and loads', async () => {
    board.down = true;
    show(beforeGo());
    await shows('Couldn’t load the list.'.replace('’', "'"));
    expect(document.activeElement).toBe(button('Try again'));
    board.down = false;
    press('Try again');
    await shows('Before it goes out, 0 of 6');
  });

  it('offline: Go and Not yet are off and say so', async () => {
    show(ready());
    await shows('6 of 6');
    act(() => void window.dispatchEvent(new Event('offline')));
    await shows('Not connected. Try again when the board answers.');
    expect(isOff(button(GO))).toBe(true);
    expect(isOff(button('Not yet'))).toBe(true);
    act(() => void window.dispatchEvent(new Event('online')));
  });

  it('changed: says so for ten seconds when the list changes by itself', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    show(beforeGo());
    await shows('0 of 6');
    expect(words()).not.toContain('Changed just now');
    board.now = open({ checks: { ok: true, state: 'done' } });
    await act(() => client.invalidateQueries({ queryKey: releaseKeys.all }));
    await shows('Changed just now', '1 of 6');
    await act(() => vi.advanceTimersByTimeAsync(11_000));
    expect(words()).not.toContain('Changed just now');
  });
});

describe('go.list: after a press', () => {
  it('a press that changes no line leaves the next change told', async () => {
    show(open({ checks: { state: 'failed', text: 'The checks failed.', retry: true } }));
    await shows('The checks failed.');
    await act(async () => press('Try again'));
    await waitFor(() => expect(posted('last-pass')).toHaveLength(1));
    expect(words()).not.toContain('Changed just now');
    board.now = open({ checks: { ok: true, state: 'done' } });
    await act(() => client.invalidateQueries({ queryKey: releaseKeys.all }));
    await shows('Changed just now', '1 of 6');
  });

  it('says a bug once when two tickets for it have one title', async () => {
    show(beforeGo({ bugs: ['The filter is lost', 'The filter is lost'] }));
    await shows('Two last runs found bugs.');
    expect(screen.getAllByText('The filter is lost')).toHaveLength(1);
  });
});

describe('go.send: Go and what follows', () => {
  const PUSH = 'It pushes release/5.12 and opens a pull request to main. Until that is merged, main does not change.';
  const LOCAL = 'It merges release/5.12 into main on this computer, once. Until then main does not change.';

  it.each([
    ['ready', ready(), PUSH, 'release/5.12 is pushed, and a pull request to main is opened.'],
    [
      'local',
      ready({ handover: 'local' }),
      LOCAL,
      'release/5.12 is merged into main on this computer. Nothing is pushed.',
    ],
    [
      'confirm_again',
      ready({ pr: PR }),
      'It pushes release/5.12 to pull request #812.',
      'Pull request #812 is still open. release/5.12 is pushed to it, and nothing else is opened.',
    ],
  ])('%s: one window names the branches, with the focus on Cancel', async (_name, data, under, asked) => {
    show(data);
    await shows(under);
    press(GO);
    const window_ = screen.getByRole('dialog', { name: 'Go, release 5.12?' });
    expect(window_.textContent).toContain(asked);
    expect(document.activeElement).toBe(within(window_).getByRole('button', { name: 'Cancel' }));
    fireEvent.click(within(window_).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(posted('go')).toHaveLength(0);
  });

  it.each([
    ['pushing', ready(), 'Pushing release/5.12', 'It is being sent'],
    ['merging', ready({ handover: 'local' }), 'Merging release/5.12 into main', 'It is being merged'],
  ])('%s: Go is busy and keeps the focus, Not yet is off', async (_name, data, under, why) => {
    http.post.mockImplementation(() => new Promise(() => undefined));
    show(data);
    await shows('6 of 6');
    press(GO);
    press('Go');
    await shows(under);
    await waitFor(() => expect(document.activeElement).toBe(button(GO)));
    expect(button(GO).getAttribute('aria-busy')).toBe('true');
    expect(button('Not yet').title).toBe(why);
  });

  it('handed_over: main does not have it yet, with the pull request', async () => {
    http.post.mockImplementation(async () => {
      board.now = ready({ ok: false, state: 'handed_over', pr: PR });
      return { data: board.now };
    });
    show(ready());
    await shows('6 of 6');
    press(GO);
    press('Go');
    await shows('Pull request #812 to main is open. main does not have 5.12 yet.');
    expect(screen.getByRole('link', { name: 'Pull request #812' }).getAttribute('href')).toBe(PR.url);
    expect(screen.queryByRole('button', { name: GO })).toBeNull();
  });

  it('second: says who pressed Go, for ten seconds', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    http.post.mockImplementation(async () => {
      board.now = ready({ ok: false, state: 'handed_over', pr: PR });
      return { data: { ...board.now, already: 'Ha Nguyen' } };
    });
    show(ready());
    await shows('6 of 6');
    press(GO);
    press('Go');
    await shows('Ha Nguyen pressed Go just now.', 'Pull request #812');
    expect(words()).not.toContain('does not have 5.12 yet');
    await act(() => vi.advanceTimersByTimeAsync(11_000));
    expect(words()).not.toContain('pressed Go just now');
    expect(words()).toContain('main does not have 5.12 yet.');
  });

  it('refused: the server says why and the list is read again', async () => {
    http.post.mockImplementation(async () => {
      board.now = open({ checks: { state: 'work', text: 'main has 4 new commits' } });
      throw refuse('Not sent: main has 4 new commits. The list was read again.');
    });
    show(ready());
    await shows('6 of 6');
    press(GO);
    press('Go');
    await shows('Not sent: main has 4 new commits. The list was read again.', '0 of 6');
    expect(isOff(button(GO))).toBe(true);
    // the merge is made: the list is ticked again and the note leaves
    board.now = ready();
    await act(() => client.invalidateQueries({ queryKey: releaseKeys.all }));
    await shows('6 of 6');
    expect(words()).not.toContain('Not sent:');
  });

  const UNKNOWN = 'No answer from the board, so it is not known whether that was done. The list was read again.';

  it('no answer: says it is not known, reads the list again, and leaves when it turns out sent', async () => {
    http.post.mockRejectedValue(new Error('timeout'));
    show(ready());
    await shows('6 of 6');
    press(GO);
    press('Go');
    await shows(UNKNOWN);
    expect(words()).not.toContain('Nothing was changed');
    expect(http.get.mock.calls.length).toBeGreaterThan(1);
    board.now = ready({ state: 'handed_over', pr: PR });
    await act(() => client.invalidateQueries({ queryKey: releaseKeys.all }));
    await shows('does not have 5.12 yet');
    expect(words()).not.toContain(UNKNOWN);
  });

  it('no answer, and the list shows it sent: nothing more is said', async () => {
    http.post.mockImplementation(async () => {
      board.now = ready({ state: 'handed_over', pr: PR });
      throw { response: { status: 502 } };
    });
    show(ready());
    await shows('6 of 6');
    press(GO);
    press('Go');
    await shows('does not have 5.12 yet');
    expect(words()).not.toContain('No answer from the board');
    expect(words()).not.toContain("Couldn't send");
  });

  it.each([
    ['push_failed', 'push_failed', "Couldn't push. The release is still ready.", 'remote: Permission denied'],
    ['pr_failed', 'pr_failed', 'release/5.12 is pushed, but the pull request could not be opened.', 'gh: HTTP 502'],
    ['merge_failed', 'merge_failed', "Couldn't merge. Nothing was changed.", 'git: unable to write new index file'],
    [
      'dirty',
      'dirty',
      "Couldn't merge: main has changes that are not committed. Nothing was changed.",
      'ui/src/app.tsx, README.md',
    ],
  ] as const)('%s: says what did not work, and Go can be pressed again', async (_name, kind, head, detail) => {
    show(ready({ failed: { kind, detail } }));
    await shows(head, detail, 'press Go again');
    // said beside the Go button, where the person is, not at the top of the list
    expect(screen.getByRole('alert').closest('.go-bar')).not.toBeNull();
    expect(screen.getByRole('alert').textContent).toContain(head);
    expect(isOff(button(GO))).toBe(false);
  });

  const pressGo = () => {
    press(GO);
    press('Go');
  };

  it('a refused Go is said above the button, not at the top of the list', async () => {
    const text = 'Not sent: main has 2 new commits. The list was read again.';
    http.post.mockImplementation(async () => {
      // the list the refusal is about is no longer ticked
      board.now = ready({ ok: false });
      throw refuse(text);
    });
    show(ready());
    await shows('6 of 6');
    pressGo();
    await shows(text);
    expect(screen.getByText(text).closest('.go-bar')).not.toBeNull();
  });

  it('a failure the server refused with is said once, also when the list tells it a moment later', async () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    http.post.mockRejectedValue(refuse("Couldn't push. The release is still ready. remote: no entry"));
    show(ready());
    await shows('6 of 6');
    pressGo();
    await shows('remote: no entry');
    const before = scroll.mock.calls.length;
    board.now = ready({ failed: { kind: 'push_failed', detail: 'remote: no entry' } });
    await act(() => client.invalidateQueries({ queryKey: releaseKeys.all }));
    await shows('press Go again');
    expect(words().split('remote: no entry')).toHaveLength(2);
    // and it is brought into view, with the button, also when it comes after the press was answered
    expect(scroll.mock.calls.length).toBeGreaterThan(before);
  });

  it.each([
    ['origin is not on GitHub, so no pull request can be opened from here.', 'set “Hand over finished code by” to'],
    ['gh is not signed in to GitHub on this computer.', 'Run “gh auth login” in a terminal on this computer'],
    ["gh, GitHub's command line tool, is not installed on this computer.", 'Install gh from cli.github.com'],
  ])('pr_failed, %s: says what to do about that', async (detail, next) => {
    show(ready({ failed: { kind: 'pr_failed', detail } }));
    await shows(detail, next, 'press Go again');
    expect(words()).not.toContain('Open the pull request yourself');
  });

  it('a failure whose Go is off says no "press Go again"', async () => {
    show(ready({ ok: false, failed: { kind: 'dirty', detail: 'README.md' } }));
    await shows('README.md');
    expect(words()).not.toContain('press Go again');
  });

  it('red_ci: says which check fails and starts no run', async () => {
    show(ready({ ok: false, state: 'handed_over', pr: PR, ci: ['test'] }));
    await shows('CI fails on pull request #812: test. No run starts by itself.');
    expect(screen.getByRole('link', { name: 'Open the run' }).getAttribute('href')).toBe(PR.url);
  });

  it('closed_pr: the release is ready again', async () => {
    show(ready({ closedPr: 812 }));
    await shows('Pull request #812 was closed without merging. The release is ready again.');
    expect(isOff(button(GO))).toBe(false);
  });

  it('released: it is in main and nothing was published', async () => {
    show(ready({ ok: false, state: 'released' }));
    await shows('Release 5.12 is in main. Nothing was published.');
    expect(screen.queryByRole('button', { name: GO })).toBeNull();
  });

  it('no_right: Go and Not yet are off', async () => {
    show(ready({ canChange: false }));
    await shows('You can read this project, not change it.');
    expect(isOff(button(GO))).toBe(true);
    expect(isOff(button('Not yet'))).toBe(true);
  });

  it('a branch-only hand-over keeps Go off and says why', async () => {
    show(ready({ handover: 'branch' }));
    await shows('This project hands over a branch only.');
    expect(isOff(button(GO))).toBe(true);
  });
});

describe('go.notyet: one sentence becomes a ticket', () => {
  const WHAT = 'On a phone the filter is gone after a reload.';
  const field = () => screen.getByRole('textbox', { name: 'What is missing?' }) as HTMLTextAreaElement;
  const type = async () => {
    show(ready());
    await shows('6 of 6');
    press('Not yet');
    fireEvent.change(field(), { target: { value: WHAT } });
  };

  it('field: has the focus, and Make a ticket waits for words', async () => {
    show(ready());
    await shows('6 of 6');
    press('Not yet');
    expect(document.activeElement).toBe(field());
    expect(button('Make a ticket').title).toBe('Write what is missing first');
    fireEvent.click(button('Cancel'));
    await waitFor(() => expect(document.activeElement).toBe(button('Not yet')));
  });

  it('typed and sending: the words stay while the ticket is made', async () => {
    http.post.mockImplementation(() => new Promise(() => undefined));
    await type();
    expect(isOff(button('Make a ticket'))).toBe(false);
    press('Make a ticket');
    await waitFor(() => expect(field().readOnly).toBe(true));
    expect(button('Cancel').title).toBe('The ticket is being made');
    expect(posted('not-yet')[0][1]).toMatchObject({ text: WHAT });
  });

  it('made: names the ticket, which has the focus', async () => {
    http.post.mockImplementation(async () => {
      board.now = open({ tickets: { text: '1 waiting' } });
      return { data: { ticket: 'KAN-212' } };
    });
    await type();
    press('Make a ticket');
    await shows('KAN-212 is in release 5.12. The release runs again.');
    expect(document.activeElement).toBe(button(WHAT));
    // the bar stays under it: Go greyed, Not yet ready for the next thing missing
    expect(isOff(button('Go, release 5.12'))).toBe(true);
    expect(isOff(button('Not yet'))).toBe(false);
  });

  it('failed: keeps the words, and Try again sends the same key', async () => {
    http.post.mockRejectedValue(new Error('down'));
    await type();
    press('Make a ticket');
    await shows("Couldn't make the ticket. Your words are kept.");
    expect(field().value).toBe(WHAT);
    expect(document.activeElement).toBe(button('Try again'));
    press('Try again');
    await waitFor(() => expect(posted('not-yet')).toHaveLength(2));
    expect(posted('not-yet')[1][1]).toEqual(posted('not-yet')[0][1]);
  });
});

describe('go.seen: the pictures', () => {
  const unseen = (pictures = SHOTS) =>
    beforeGo({ state: 'ready', lines: lines({ pictures: { text: 'x' } }), pictures, afterPass: true });
  const tile = (n: number) => button(`Picture: Step ${n}`);

  it('unseen, hover, pressed and focus: each picture is a button, with Seen under them', async () => {
    show(unseen());
    await shows('Pictures for the demo', 'Picture: Step 1');
    tile(1).focus();
    expect(document.activeElement).toBe(tile(1));
    expect(tile(1).className).toBe('go-shot');
    press('Seen');
    await waitFor(() => expect(posted('seen')).toEqual([['/releases/KAN-200/seen', {}]]));
  });

  it('open and last: one picture at a time, with the arrows and the focus on what is next', async () => {
    show(unseen());
    await shows('Picture: Step 1');
    press(/Picture: Step 1/);
    const window_ = () => screen.getByRole('dialog');
    expect(window_().textContent).toContain('Picture 1 of 3: Step 1');
    expect(document.activeElement?.textContent).toBe('Next picture');
    await waitFor(() =>
      expect(posted('seen')[0]).toEqual(['/releases/KAN-200/seen', { pictures: ['/uploads/1.png'] }]),
    );
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(window_().textContent).toContain('Picture 3 of 3: Step 3');
    expect(document.activeElement?.textContent).toBe('Close');
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(window_().textContent).toContain('Picture 2 of 3');
    press('Previous picture');
    press('Close');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect((document.activeElement as HTMLElement).dataset.shot).toBe('KAN-201');
  });

  it('some: says how many were opened', async () => {
    show(unseen([picture(1, true), picture(2), picture(3)]));
    await shows('1 of 3 opened', 'Opened');
    expect(tile(2).className).toBe('go-shot');
  });

  it('seen: all opened, said in place of the button', async () => {
    show(ready());
    await shows('You have seen the pictures.');
    expect(screen.queryByRole('button', { name: 'Seen' })).toBeNull();
  });

  it('missing: a ticket without a picture has a place and no button', async () => {
    show(unseen([picture(1), picture(2), { ticket: 'KAN-210', title: 'Same speed', url: null, seen: false }]));
    await shows('No picture: Same speed', '0 of 2 opened');
    expect(screen.queryByRole('button', { name: /Same speed/ })).toBeNull();
  });

  it('many: the heading counts them', async () => {
    show(unseen(Array.from({ length: 11 }, (_, i) => picture(i + 1))));
    await shows('11 pictures');
  });

  it('before the last pass: they are taken again, and a look is noted but does not tick the line', async () => {
    show(beforeGo({ pictures: [picture(1)] }));
    await shows('The last pass takes them again.');
    press(/Picture: Step 1/);
    await waitFor(() => expect(posted('seen')).toEqual([['/releases/KAN-200/seen', { pictures: ['/uploads/1.png'] }]]));
    expect(words()).not.toContain('You have seen the pictures.');
  });

  it('none yet: says when the first comes', async () => {
    show(beforeGo());
    await shows('No picture yet. The first comes when a ticket joins.');
  });
});

describe('the words of "Not yet"', () => {
  it('stay in the field when Esc or "Cancel" puts it away', async () => {
    show(beforeGo());
    await shows('Before it goes out, 0 of 6');
    press('Not yet');
    const field = () => screen.getByRole('textbox') as HTMLTextAreaElement;
    fireEvent.change(field(), { target: { value: 'The filter is gone on a phone.' } });
    fireEvent.keyDown(field(), { key: 'Escape' });
    expect(screen.queryByRole('textbox')).toBeNull();
    press('Not yet');
    expect(field().value).toBe('The filter is gone on a phone.');
  });
});

describe('a Go that is held back for its files', () => {
  const held = 'Commits of this branch hold files that must not be pushed: `.env` (a secret or a login).';

  it('lists every file in the window when the line only counts some', async () => {
    const heldFiles = Array.from({ length: 10 }, (_, n) => `s${n}/.env`);
    show(ready({ held: `${held.slice(0, -1)} and 2 more.`, heldFiles }));
    await shows('and 2 more.');
    press('Accept anyway');
    const window = screen.getByRole('dialog', { name: 'Accept these files anyway?' }).textContent;
    expect(window).toContain('See all 10 files');
    expect(window).toContain('s9/.env');
    expect(window).toContain('you looked at all 10 files and they are fine to push.');
  });

  it('names them by the Go button, and a person accepts them in a window that says what that means', async () => {
    show(ready({ held }));
    await shows(`Not sent. ${held}`);
    press('Accept anyway');
    expect(screen.getByRole('dialog', { name: 'Accept these files anyway?' }).textContent).toContain(
      'Accepting also says you looked at these files and they are fine to push.',
    );
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Accept anyway' }));
    await waitFor(() => expect(posted('go/files-fine')).toHaveLength(1));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await shows('Accepted. Press Go to send it.');
  });

  it('keeps the window over the new list, and says why, when a held file changed while it was open', async () => {
    const words = 'The held files changed since they were listed. Look at the list again, then accept.';
    const changed =
      'Commits of this branch hold files that must not be pushed: `.env`, `key.pem` (a secret or a login).';
    show(ready({ held, heldFiles: ['.env'], heldMark: 'm1' }));
    await shows(`Not sent. ${held}`);
    press('Accept anyway');
    const accept = () =>
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Accept anyway' }));
    http.post.mockImplementationOnce(async () => {
      board.now = ready({ held: changed, heldFiles: ['.env', 'key.pem'], heldMark: 'm2' });
      throw { response: { status: 409, data: { detail: words } } };
    });
    accept();
    await shows(words);
    await waitFor(() => expect(screen.getByRole('dialog').textContent).toContain('key.pem'));
    expect(posted('go/files-fine')[0][1]).toEqual({ heldMark: 'm1' });
    accept();
    await waitFor(() => expect(posted('go/files-fine')).toHaveLength(2));
    expect(posted('go/files-fine')[1][1]).toEqual({ heldMark: 'm2' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('closes the window and says why when nothing is held any more at the click', async () => {
    const words = 'The held files changed since they were listed. Look at the list again, then accept.';
    show(ready({ held, heldFiles: ['.env'], heldMark: 'm1' }));
    await shows(`Not sent. ${held}`);
    press('Accept anyway');
    http.post.mockImplementationOnce(async () => {
      board.now = ready();
      throw { response: { status: 409, data: { detail: words } } };
    });
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Accept anyway' }));
    await shows(words);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('offers nothing to a person who may only read', async () => {
    show(ready({ held, canChange: false }));
    await shows(`Not sent. ${held}`);
    expect(screen.queryByRole('button', { name: 'Accept anyway' })).toBeNull();
  });
});
