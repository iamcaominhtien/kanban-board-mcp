// @vitest-environment jsdom
import { QueryClient, QueryClientProvider, focusManager } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() }));
vi.mock('../../api/client', async (original) => ({
  ...(await original<typeof import('../../api/client')>()),
  client: http,
}));

import type { Idea, IdeaActivityEntry } from '../../types/idea';
import { ToastProvider } from '../Toast';
import { Triage } from './Triage';
import { inboxAge, inboxSince, parkedBefore } from './ideaShared';
import { MERGE_UNDO_MS } from './ideaUndo';

const DAY = 86400000;
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();
type Row = { id: string; title: string; stage: string; body: string; stageChangedAt: string };

const make = (id: string, title: string, days: number, over: object = {}) => ({
  id,
  projectId: 'p1',
  title,
  description: '',
  body: `${title} text`,
  stage: 'inbox',
  source: 'manual',
  sourceRef: {},
  tags: [],
  voters: [],
  votes: 0,
  assumptions: [],
  activityTrail: [],
  readiness: { state: 'not_started', total: 0, validated: 0, testing: 0, untested: 0, disproved: 0 },
  createdBy: 'user',
  canEdit: true,
  createdAt: ago(days),
  stageChangedAt: ago(days),
  updatedAt: ago(days),
  ...over,
});

let ideas: Row[] = [];
/** What the next undo answers with instead of doing it. */
let refuse: { status: number; data: unknown; only?: string } | null = null;
const find = (id: string) => ideas.find((i) => i.id === id)!;
const calls = (part: string) => http.post.mock.calls.filter(([url]) => String(url).includes(part));

/** A small server: it moves, merges and takes back like the real one. */
function serve() {
  const before = new Map<string, string>();
  let clock = 0;
  const move = (id: string, to: string) => {
    before.set(id, find(id).stageChangedAt);
    Object.assign(find(id), { stage: to, stageChangedAt: new Date(Date.now() + ++clock).toISOString() });
    return { ...find(id) };
  };
  http.get.mockImplementation(
    async (url: string, o?: { params?: { q?: string; stage?: string[]; kinds?: string[] } }) => {
      if (url.endsWith('/space')) {
        const { q, stage } = o?.params ?? {};
        return {
          data: ideas
            .filter((i) => (stage ? stage.includes(i.stage) : i.title.toLowerCase().includes((q ?? '').toLowerCase())))
            .map((i) => ({ ...i })),
        };
      }
      if (url === '/projects') return { data: [{ id: 'p1', name: 'Kanban Board', prefix: 'KAN', color: '#ac2' }] };
      return { data: url.endsWith('/similar') || url.endsWith('/tag-suggestions') ? [] : undefined };
    },
  );
  http.post.mockImplementation(async (url: string, body: { to: string; ids: string[]; intoId: string }, o) => {
    const [, id, what] = /idea-tickets\/(?:([^/]+)\/)?([^/]+)$/.exec(url)!;
    if (what.startsWith('undo') && refuse && (refuse.only ?? id) === id) {
      const response = refuse;
      throw Object.assign(new Error('refused'), { response });
    }
    if (what === 'stage') return { data: move(id, body.to) };
    if (what === 'park-many') return { data: body.ids.map((i) => move(i, 'parked')) };
    if (what === 'merge') {
      move(id, 'archived');
      return { data: { ...find(body.intoId) } };
    }
    const undone = what === 'undo-merge' ? o.params.source : id;
    Object.assign(find(undone), { stage: 'inbox', stageChangedAt: before.get(undone) });
    return { data: { ...find(id) } };
  });
}

const visit = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ToastProvider>
        <Triage scope="all" onOpenIdea={vi.fn()} onOpenTicket={vi.fn()} onPromote={vi.fn()} onBack={vi.fn()} />
      </ToastProvider>
    </QueryClientProvider>,
  );
const press = (key: string) =>
  act(async () => void fireEvent.keyDown(document.activeElement ?? document.body, { key }));
const cardOf = (title: string) => screen.findByRole('heading', { name: title });
// where the focus is, as a browser does it: Enter clicks a button unless its key was handled
const pressEnter = (repeat = false) =>
  act(async () => {
    const at = document.activeElement ?? document.body;
    if (fireEvent.keyDown(at, { key: 'Enter', repeat }) && at instanceof HTMLButtonElement) fireEvent.click(at);
  });
const enter = async (name: string) => {
  await screen.findByRole('dialog', { name });
  await pressEnter();
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
};
const mergeInto = async (title: string) => {
  await press('m');
  fireEvent.change(await screen.findByRole('textbox', { name: 'Search ideas' }), { target: { value: title } });
  await screen.findByRole('radio', { name: new RegExp(title), checked: true });
  await enter('Merge into another idea');
};
const titles = () =>
  within(screen.getByRole('complementary', { name: 'Inbox' }))
    .getAllByText(/^(One|Two|Three|Four)$/)
    .map((e) => /^\w+/.exec(e.textContent ?? '')?.[0]);

beforeEach(() => {
  localStorage.clear();
  Element.prototype.scrollIntoView = vi.fn();
  refuse = null;
  ideas = [
    make('IDEA-1', 'One', 0.1),
    make('IDEA-2', 'Two', 1),
    make('IDEA-3', 'Three', 2),
    make('IDEA-9', 'Target in work', 3, { stage: 'building' }),
  ];
  serve();
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.useRealTimers();
});

describe('Triage: every decision can be undone (gh-401)', () => {
  it('takes back the decisions of the visit newest first, a merge too, and counts along', async () => {
    visit();
    await cardOf('One');
    await press('k');
    await enter('Keep this idea');
    await cardOf('Two');
    await mergeInto('Target');
    await cardOf('Three');
    await press('x');
    await enter('Archive this idea');
    expect(await screen.findByText('Inbox is empty')).toBeTruthy();
    expect(screen.getByText('3 of 3 sorted')).toBeTruthy();
    const [archived, kept] = ['IDEA-3', 'IDEA-1'].map((id) => find(id).stageChangedAt);

    // two quick presses are two decisions
    await press('z');
    await press('z');
    await waitFor(() => expect(screen.getByText('1 of 3 sorted')).toBeTruthy());
    await press('z');
    await waitFor(() => expect(screen.getByText('0 of 3 sorted')).toBeTruthy());
    // each undo names the very move or merge it takes back
    expect(calls('/undo').map(([url, , o]) => [url.split('idea-tickets/')[1], o.params])).toEqual([
      ['IDEA-3/undo', { at: archived }],
      ['IDEA-9/undo-merge', { source: 'IDEA-2' }],
      ['IDEA-1/undo', { at: kept }],
    ]);
    await press('z');
    expect(calls('/undo')).toHaveLength(3);
    expect(titles()).toEqual(['One', 'Two', 'Three']);
  });

  it('says so when an undo is refused, and leaves the count alone', async () => {
    visit();
    await cardOf('One');
    await press('k');
    await enter('Keep this idea');
    refuse = {
      status: 409,
      data: { detail: { code: 'nothing_to_undo', message: 'The idea has been moved again since' } },
    };
    await press('z');
    expect(await screen.findByText('Could not undo')).toBeTruthy();
    expect(screen.getByText('“One”: The idea has been moved again since')).toBeTruthy();
    expect(screen.getByText('1 of 3 sorted')).toBeTruthy();
    // refused for good: Z does not offer it again
    refuse = null;
    await press('z');
    expect(calls('/undo')).toHaveLength(1);
  });

  it('keeps a decision to undo when the server did not answer', async () => {
    visit();
    await cardOf('One');
    await press('k');
    await enter('Keep this idea');
    refuse = { status: 500, data: {} };
    await press('z');
    expect(await screen.findByText('Could not undo')).toBeTruthy();
    refuse = null;
    await press('z');
    expect(await screen.findByText('0 of 3 sorted')).toBeTruthy();
  });

  it('asks again only for the ideas that did not come back', async () => {
    ideas = [make('IDEA-1', 'One', 1), make('IDEA-2', 'Two', 15), make('IDEA-3', 'Three', 40)];
    visit();
    fireEvent.click(await screen.findByRole('button', { name: 'Park all for a month' }));
    await screen.findByText('2 of 3 sorted');
    refuse = { status: 500, data: {}, only: 'IDEA-3' };
    await press('z');
    expect(await screen.findByText('Not all of them could be undone')).toBeTruthy();
    expect(screen.getByText('1 of 3 sorted')).toBeTruthy();
    refuse = null;
    await press('z');
    expect(await screen.findByText('0 of 3 sorted')).toBeTruthy();
    expect(calls('/undo').map(([url]) => url.split('/').at(-2))).toEqual(['IDEA-2', 'IDEA-3', 'IDEA-3']);
  });

  it('does not offer a merge that the database at this address never saw', async () => {
    const { rememberMerge, forgetMerge } = await import('./ideaUndo');
    const made = [
      ['IDEA-2', 'Merged here'],
      ['IDEA-1', 'Merged in another database'],
    ].map(([id, message]) => ({
      kind: 'merge' as const,
      did: 'Merge' as const,
      message,
      targetId: 'IDEA-9',
      ideas: [{ id, title: id, at: null }],
      when: Date.now(),
    }));
    made.forEach(rememberMerge);
    const served = http.get.getMockImplementation()!;
    http.get.mockImplementation(async (url: string, o?: object) => {
      if (url === '/api/idea-tickets/IDEA-2') return { data: { ...find('IDEA-2'), mergedIntoId: 'IDEA-9' } };
      if (url === '/api/idea-tickets/IDEA-1') return { data: { ...find('IDEA-1'), mergedIntoId: null } };
      return served(url, o);
    });
    visit();
    expect(await screen.findByText('Merged here')).toBeTruthy();
    await waitFor(() => expect(screen.queryByText('Merged in another database')).toBeNull());
    made.forEach(forgetMerge);
  });

  it('offers Undo merge for ten minutes, also after leaving Triage', async () => {
    const first = visit();
    await cardOf('One');
    await mergeInto('Target');
    first.unmount();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    visit();
    expect(await screen.findByRole('button', { name: 'Undo merge' })).toBeTruthy();
    expect(screen.getByText('Merged “One” into “Target in work”')).toBeTruthy();
    // it is kept in the browser: a reload starts with it
    vi.resetModules();
    const { renderHook } = await import('@testing-library/react');
    const again = renderHook((await import('./ideaUndo')).useRecentMerges).result.current;
    expect(again).toMatchObject([{ targetId: 'IDEA-9', ideas: [{ id: 'IDEA-1' }] }]);
    // another person at this browser is not offered it
    localStorage.setItem('kanbanActor', 'Tuan Vo');
    expect(renderHook((await import('./ideaUndo')).useRecentMerges).result.current).toEqual([]);
    localStorage.removeItem('kanbanActor');
    // Z is for this visit's decisions
    await press('z');
    expect(calls('/undo')).toHaveLength(0);
    act(() => void vi.advanceTimersByTime(MERGE_UNDO_MS + 1000));
    expect(screen.queryByRole('button', { name: 'Undo merge' })).toBeNull();
  });

  it('follows a merge of another window, and leaves out what it cannot read', async () => {
    visit();
    await cardOf('One');
    const merge = {
      kind: 'merge',
      did: 'Merge',
      message: 'Merged “Two” into “Target in work”',
      ideas: [{ id: 'IDEA-2', title: 'Two', at: null }],
      targetId: 'IDEA-9',
      when: Date.now(),
      by: 'user',
    };
    const write = async (value: unknown) => {
      localStorage.setItem('kanbanRecentMerges', JSON.stringify(value));
      await act(async () => void window.dispatchEvent(new StorageEvent('storage', { key: 'kanbanRecentMerges' })));
    };
    await write([null, { ...merge, message: { a: 1 } }, merge]);
    expect(screen.getAllByRole('button', { name: 'Undo merge' })).toHaveLength(1);
    expect(screen.getByText(merge.message)).toBeTruthy();
    await write([]);
    expect(screen.queryByRole('button', { name: 'Undo merge' })).toBeNull();
  });

  it('says so when the merged text was changed and stays, however the editor wrote its heading', async () => {
    visit();
    await cardOf('One');
    await mergeInto('Target');
    const activityTrail = [
      {
        id: 'a1',
        at: ago(0),
        author: 'user',
        kind: 'merge',
        label: 'Undid the merge of IDEA-1; its text was changed here, so it stays',
        meta: { undo: true, source: 'IDEA-1' },
      },
    ];
    Object.assign(find('IDEA-9'), { activityTrail });
    await press('z');
    const said = await screen.findByText(/was changed in “Target in work” since the merge, so it stays there too/);
    // room for the whole sentence, also with long names
    expect(said.getAttribute('style')).toContain('line-clamp: 8');
  });

  it('parks all that wait too long in one step, and takes all of them back in one', async () => {
    ideas = [make('IDEA-1', 'One', 1), make('IDEA-2', 'Two', 15), make('IDEA-3', 'Three', 40)];
    ideas.push(make('IDEA-4', 'Four', 50, { canEdit: false }) as Row);
    visit();
    const banner = await screen.findByTestId('waiting-banner');
    expect(banner.textContent).toContain('2 ideas have been waiting more than 14 days');
    fireEvent.click(within(banner).getByRole('button', { name: 'Triage now' }));
    await cardOf('Three');
    fireEvent.click(within(banner).getByRole('button', { name: 'Park all for a month' }));
    expect(await screen.findByText('Parked 2 ideas for a month')).toBeTruthy();
    expect(screen.getByText('2 of 4 sorted')).toBeTruthy();
    await press('z');
    expect(await screen.findByText('0 of 4 sorted')).toBeTruthy();
    expect(calls('/undo').map(([url]) => url.split('/').at(-2))).toEqual(['IDEA-2', 'IDEA-3']);
  });
});

describe('Triage: keys and dialogs (gh-401)', () => {
  it('decides nothing while a dialog or a field has the keys', async () => {
    visit();
    await cardOf('One');
    await press('p');
    const dialog = await screen.findByRole('dialog', { name: 'Park this idea' });
    expect(within(dialog).getByRole('button', { name: 'In a month' }).getAttribute('aria-pressed')).toBe('true');
    within(dialog).getByRole('textbox', { name: 'Note (optional)' }).focus();
    for (const key of ['k', 'm', 'x', 'z', 'ArrowDown']) await press(key);
    within(dialog).getByRole('button', { name: 'Next week' }).focus();
    for (const key of ['k', 'm', 'x', 'z', 'ArrowDown']) await press(key);
    expect(screen.getAllByRole('dialog')).toEqual([dialog]);
    expect(http.post).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('heading', { name: 'One' })).toBeTruthy();
  });

  it('moves between the reasons to archive with the arrows', async () => {
    visit();
    await cardOf('One');
    await press('x');
    const dialog = await screen.findByRole('dialog', { name: 'Archive this idea' });
    within(dialog).getByRole('radio', { name: 'Already exists' }).focus();
    await press('ArrowRight');
    expect(document.activeElement).toBe(within(dialog).getByRole('radio', { name: 'Too big', checked: true }));
    await press('ArrowLeft');
    await press('ArrowLeft');
    expect(document.activeElement).toBe(within(dialog).getByRole('radio', { name: 'Other', checked: true }));
  });

  it('decides nothing with an Enter that is still held down from opening the dialog', async () => {
    visit();
    await cardOf('One');
    await press('x');
    const dialog = await screen.findByRole('dialog', { name: 'Archive this idea' });
    await pressEnter(true);
    within(dialog).getByRole('radio', { checked: true }).focus();
    await pressEnter(true);
    expect(calls('/stage')).toHaveLength(0);
    await enter('Archive this idea');
    expect(calls('/stage')).toHaveLength(1);
  });

  it('keeps an idea without a project when "No project" is picked, and says where it was decided', async () => {
    visit();
    await cardOf('One');
    await press('k');
    fireEvent.change(await screen.findByRole('combobox', { name: 'Project' }), { target: { value: '' } });
    await enter('Keep this idea');
    expect(calls('/stage')[0][1]).toMatchObject({ from: 'inbox', to: 'exploring', clearProject: true });
  });

  it.each([
    ['k', 'Keep this idea', 'button', 'Keep'],
    ['p', 'Park this idea', 'button', 'Park'],
    ['m', 'Merge into another idea', 'textbox', 'Search ideas'],
    ['x', 'Archive this idea', 'button', 'Archive'],
  ])('opens %s ready for Enter', async (key, name, role, focused) => {
    visit();
    await cardOf('One');
    await press(key);
    const dialog = await screen.findByRole('dialog', { name });
    expect(document.activeElement).toBe(within(dialog).getByRole(role, { name: focused }));
  });

  it('lists the newest in the Inbox first: one that returned from Parked is new again', async () => {
    const trail = [
      {
        id: 'a',
        label: 'Stage: inbox → parked',
        at: ago(30),
        author: 'Linh',
        kind: 'stage',
        meta: { from: 'inbox', to: 'parked' },
      },
      { id: 'b', label: 'Back in the Inbox: the park-until date has come', at: ago(0.01), author: 'system' },
    ];
    ideas[2] = make('IDEA-3', 'Three', 40, { activityTrail: trail, parkNote: 'wait for v2' }) as Row;
    visit();
    await cardOf('Three');
    expect(titles()).toEqual(['Three', 'One', 'Two']);
    expect(screen.queryByTestId('waiting-banner')).toBeNull();
    const card = screen.getByTestId('back-from-parked');
    expect(card.textContent).toMatch(/Linh parked this on \d+ \w+( \d+)?\. Their note then: “wait for v2”\./);
    fireEvent.click(within(card).getByRole('button', { name: 'Park again' }));
    expect(await screen.findByRole('dialog', { name: 'Park this idea' })).toBeTruthy();
  });
});

describe('when an idea came into the Inbox', () => {
  const e = (label: string, kind?: string, meta?: object) =>
    ({ id: label, label, kind, meta, at: ago(1) }) as IdeaActivityEntry;
  const park = e('Stage: inbox → parked', 'stage', { from: 'inbox', to: 'parked' });
  const back = e('Back in the Inbox: the park-until date has come');
  const keep = e('Stage: inbox → exploring', 'stage', { from: 'inbox', to: 'exploring' });
  const undo = e('Undid the move', 'stage', { from: 'exploring', to: 'inbox', undo: true });
  const restore = e('Stage: exploring → inbox', 'stage', { from: 'archived', to: 'inbox' });
  it.each([
    [[park, back], park],
    [[park], null],
    [[park, back, keep, undo], park],
    [[park, back, keep, restore], null],
    [[park, undo], null],
    [[], null],
  ])('knows the park it came back from (%#)', (activityTrail, want) => {
    expect(parkedBefore({ activityTrail, stage: 'inbox' })).toBe(want);
  });

  it('is the later of its last move and its return', () => {
    const idea = { createdAt: ago(9), stageChangedAt: ago(5), activityTrail: [back] } as Pick<
      Idea,
      'activityTrail' | 'createdAt' | 'stageChangedAt'
    >;
    expect(inboxSince(idea)).toBe(back.at);
    expect(inboxSince({ ...idea, activityTrail: [] })).toBe(idea.stageChangedAt);
    expect(inboxSince({ ...idea, activityTrail: [], stageChangedAt: null })).toBe(idea.createdAt);
    expect(inboxAge(new Date(Date.now() - 12 * 60000).toISOString())).toBe('12 min');
  });
});

describe('Triage: after a decision (gh-428)', () => {
  it('leaves the keyboard on Triage once a merge is confirmed', async () => {
    visit();
    await cardOf('One');
    await mergeInto('Target');
    await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId('triage')));
  });

  it('does not count a merge somebody else undid as sorted', async () => {
    visit();
    await cardOf('One');
    await mergeInto('Target');
    await screen.findByText('1 of 3 sorted');
    Object.assign(find('IDEA-1'), { stage: 'inbox' });
    act(() => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });
    await screen.findByText('0 of 3 sorted');
    focusManager.setFocused(undefined);
  });

  it('says that the text of an undone merge stays in a title that is not cut', async () => {
    visit();
    await cardOf('One');
    await mergeInto('Target');
    const post = http.post.getMockImplementation()!;
    http.post.mockImplementation(async (url: string, ...rest: unknown[]) => {
      const answer = await post(url, ...rest);
      const trail = [
        { label: 'Merge undone; the text was changed since, so it stays', meta: { undo: true, source: 'IDEA-1' } },
      ];
      return url.endsWith('undo-merge') ? { data: { ...answer.data, activityTrail: trail } } : answer;
    });
    // newest first: a merge of an earlier test may still be on offer
    fireEvent.click((await screen.findAllByRole('button', { name: 'Undo merge' }))[0]);
    expect(await screen.findByText('Merge undone, but its text stays')).toBeTruthy();
  });
});
