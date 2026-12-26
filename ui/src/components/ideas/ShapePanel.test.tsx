// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const http = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() }));
vi.mock('../../api/client', () => ({ client: http }));

import { type IdeaAiStatus, type ShapeResult, writeShapeTurns } from '../../api/ideaAi';
import type { Idea } from '../../types/idea';
import { OPEN_SOURCE_EVENT } from './ideaSource';
import { ToastProvider } from '../Toast';
import { ShapePanel } from './IdeaAiPanel';
import { IdeaProjectDialog } from './TriageDialogs';

const ok = (data: unknown) => Promise.resolve({ data });
const by = { ai: true as const, member: 'Idea AI', memberId: '', cost: 0 };

const status = (over: Partial<IdeaAiStatus> = {}): IdeaAiStatus => ({
  state: 'on',
  message: '',
  settings: {
    enabled: true,
    triageAdvice: true,
    weeklyGrooming: false,
    ask: true,
    readDocs: true,
    readRepo: true,
    dailyCap: 1,
  },
  member: 'Idea AI',
  runner: 'Claude Code · Backend',
  spentToday: 0,
  cap: 1,
  limited: false,
  hints: { advice: 0.02, shape: 0.03, exists: 0.05, grooming: 0.05, ask: 0.03, ticket: 0.04 },
  ...over,
});

const idea = (over: Partial<Idea> = {}): Idea =>
  ({
    id: 'IDEA-1',
    projectId: 'p1',
    title: 'Show cost on the run card',
    description: '',
    stage: 'exploring',
    body: '',
    bodyRev: 1,
    tags: [],
    assumptions: [],
    commentCount: 3,
    ...over,
  }) as Idea;

const drafted: ShapeResult = {
  ...by,
  kind: 'assumptions',
  assumptions: [
    { text: 'People choose a model by price', impact: 'high', cheapestTest: 'Ask three' },
    { text: 'The price table stays current', impact: 'high', cheapestTest: '' },
    { text: 'Estimates are close enough', impact: 'medium', cheapestTest: '' },
  ],
};

let aiStatus = status();
let shaped: ShapeResult | null = drafted;

beforeEach(() => {
  aiStatus = status();
  shaped = drafted;
  for (const f of Object.values(http)) f.mockReset();
  http.get.mockImplementation((url: string) => {
    if (url.endsWith('/status')) return ok(aiStatus);
    if (url.includes('/reading/')) return ok({ docs: 2, tickets: 1, repo: 'kanban-board-mcp' });
    if (url.endsWith('/progress')) return ok({ steps: ['Searched **/*'], cost: null });
    return ok([]);
  });
  http.post.mockImplementation((url: string) => (url.endsWith('/shape') ? ok(shaped) : ok(idea())));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

interface Opts {
  onOpenSettings?: () => void;
  onChooseProject?: () => void;
  onOpenIdea?: (id: string) => void;
  onOpenTicket?: (id: string) => void;
}

/** The panel with a switch to close and open it, and a way to hand it a changed idea. */
function show(over: Partial<Idea> = {}, opts: Opts = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  function Host({ of }: { of: Idea }) {
    const [open, setOpen] = useState(true);
    return (
      <>
        <button type="button" onClick={() => setOpen((v) => !v)}>
          toggle
        </button>
        {open && (
          <ShapePanel
            idea={of}
            onClose={() => setOpen(false)}
            onOpenIdea={opts.onOpenIdea ?? (() => {})}
            onOpenTicket={opts.onOpenTicket ?? (() => {})}
            onOpenSettings={opts.onOpenSettings}
            onChooseProject={opts.onChooseProject}
          />
        )}
      </>
    );
  }
  const tree = (of: Idea) => (
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <Host of={of} />
      </ToastProvider>
    </QueryClientProvider>
  );
  const view = render(tree(idea(over)));
  return { change: (next: Partial<Idea>) => view.rerender(tree(idea({ ...over, ...next }))) };
}

const button = (name: string | RegExp) => screen.getByRole('button', { name });
const toggle = () => fireEvent.click(button('toggle'));
const added = () =>
  http.post.mock.calls.filter((c) => String(c[0]).endsWith('/assumption-records')).map((c) => c[1] as { text: string });
const draftAll = async () => {
  fireEvent.click(await screen.findByRole('button', { name: 'Suggest assumptions and cheapest tests' }));
  await screen.findByRole('button', { name: 'Add all 3' });
};

describe('Shape with AI: the panel as the design draws it', () => {
  it('names who answers, says what it reads and offers four described starting points', async () => {
    show();
    await screen.findByText('Claude Code · Backend · local runner');
    const reading = await screen.findByTestId('shape-reading');
    for (const chip of ['This idea', '3 comments', '2 related Docs', '1 related ticket', 'repo kanban-board-mcp']) {
      await within(reading).findByText(new RegExp(chip));
    }
    const empty = screen.getByTestId('shape-empty');
    within(empty).getByText('Shape this idea with Claude Code · Backend');
    within(empty).getByText('It reads the idea, related Docs and tickets, and the repository (read only).');
    expect(within(empty).getAllByRole('button')).toHaveLength(4);
    expect(screen.getByTestId('shape-panel').textContent).not.toMatch(/About \$|\$0/);
    expect(button('New chat')).toHaveProperty('disabled', true);
  });

  it('says what an answer costs once a run has told it (gh-408)', async () => {
    shaped = { ...drafted, cost: 0.02 };
    show();
    await draftAll();
    screen.getByText('About $0.02 per answer · suggestions are drafts');
    // the newest reported cost is the one shown
    shaped = { ...drafted, cost: 0.05 };
    fireEvent.click(button('Suggest assumptions'));
    expect(await screen.findByText('About $0.05 per answer · suggestions are drafts')).toBeTruthy();
  });

  it('keeps the starter chips after an answer', async () => {
    show();
    await draftAll();
    for (const chip of ['Draft the problem', 'Suggest assumptions', 'Effort guess', 'Anything like this already?']) {
      expect(button(chip)).toBeTruthy();
    }
  });

  it('shows what is being done while it works, with Stop and no guessed cost', async () => {
    http.post.mockImplementation(() => new Promise(() => {}));
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Draft the problem' }));
    await screen.findByText('Reading the idea…');
    screen.getByText(/Read the idea and 3 comments/);
    await screen.findByText(/Searched/);
    screen.getByTestId('shape-stop');
    expect(screen.getByTestId('shape-panel').textContent).not.toContain('$');
    // the same request is not sent twice, and the chat cannot be emptied under it
    expect(button('Draft the problem')).toHaveProperty('disabled', true);
    expect(button('New chat')).toHaveProperty('disabled', true);
  });

  it('says who could not answer and leads to the AI settings', async () => {
    http.post.mockImplementation(() =>
      Promise.reject({
        response: { status: 409, data: { detail: { code: 'failed', message: 'The AI is not signed in.' } } },
      }),
    );
    const settings = vi.fn();
    show({}, { onOpenSettings: settings });
    fireEvent.click(await screen.findByRole('button', { name: 'Draft the problem' }));
    await screen.findByText('Claude Code · Backend could not answer');
    screen.getByText('The AI is not signed in. Nothing was changed.');
    fireEvent.click(button('Open AI settings'));
    expect(settings).toHaveBeenCalled();
    button('Try again');
  });

  it('offers to choose a project for an idea with none', async () => {
    aiStatus = status({ limited: true });
    const choose = vi.fn();
    show({ projectId: null }, { onChooseProject: choose });
    await screen.findByText('This idea is not in a project');
    fireEvent.click(button('Choose a project'));
    expect(choose).toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Effort guess' })).toBeNull();
  });
});

describe('Shape with AI: what it says it reads', () => {
  it('names no Docs or tickets when there are none', async () => {
    http.get.mockImplementation((url: string) => {
      if (url.endsWith('/status')) return ok(aiStatus);
      if (url.includes('/reading/')) return ok({ docs: 0, tickets: 0, repo: null });
      return ok([]);
    });
    show();
    expect(await screen.findByText('It reads the idea.')).toBeTruthy();
  });

  it('names only the kind it found', async () => {
    http.get.mockImplementation((url: string) => {
      if (url.endsWith('/status')) return ok(aiStatus);
      if (url.includes('/reading/')) return ok({ docs: 0, tickets: 2, repo: 'r' });
      return ok([]);
    });
    show();
    expect(await screen.findByText('It reads the idea, related tickets, and the repository (read only).')).toBeTruthy();
  });
});

describe('Shape with AI: drafts', () => {
  it('adds one, then the others, each once, with the purple AI mark', async () => {
    show();
    await draftAll();
    expect(screen.queryByText(/1 ASSUMPTIONS|1 assumptions/i)).toBeNull();
    const add = screen.getAllByRole('button', { name: /^Add$/ })[0];
    fireEvent.click(add);
    fireEvent.click(add);
    await screen.findByRole('button', { name: 'Add the other 2' });
    fireEvent.click(button('Add the other 2'));
    await waitFor(() => expect(screen.getAllByText('Added')).toHaveLength(3));
    expect(added().map((a) => a.text)).toEqual([
      'People choose a model by price',
      'The price table stays current',
      'Estimates are close enough',
    ]);
    expect(http.post.mock.calls.find((c) => String(c[0]).endsWith('/assumption-records'))![1]).toMatchObject({
      ai: true,
    });
    expect(screen.queryByRole('button', { name: /^Add/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
  });

  it('adds the words as the person edited them, and keeps them when the panel is closed and opened', async () => {
    show();
    await draftAll();
    fireEvent.click(button('Edit'));
    await screen.findByLabelText('Assumption 2');
    const mine = 'Người dùng chọn theo giá 価格で選ぶ';
    fireEvent.change(screen.getByLabelText('Assumption 2'), { target: { value: mine } });
    fireEvent.change(screen.getByLabelText('Impact of assumption 2'), { target: { value: 'low' } });
    fireEvent.change(screen.getByLabelText('Ask about this idea'), { target: { value: 'half typed' } });
    toggle();
    toggle();
    expect(screen.getByLabelText('Assumption 2')).toHaveProperty('value', mine);
    expect(screen.getByLabelText('Ask about this idea')).toHaveProperty('value', 'half typed');
    fireEvent.click(button('Done'));
    await screen.findByRole('button', { name: 'Edit' });
    fireEvent.click(button('Add all 3'));
    await waitFor(() => expect(added()).toHaveLength(3));
    expect(added()[1]).toMatchObject({ text: mine, impact: 'low' });
    // added stays added after closing
    toggle();
    toggle();
    await waitFor(() => expect(screen.getAllByText('Added')).toHaveLength(3));
  });

  it('asks before emptying a chat that holds edited drafts', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    show();
    await draftAll();
    fireEvent.click(button('Edit'));
    fireEvent.change(await screen.findByLabelText('Assumption 1'), { target: { value: 'mine' } });
    await screen.findByRole('button', { name: 'Done' });
    fireEvent.click(button('New chat'));
    expect(confirm).toHaveBeenCalled();
    screen.getByLabelText('Assumption 1');
    confirm.mockReturnValue(true);
    fireEvent.click(button('New chat'));
    expect(await screen.findByTestId('shape-empty')).toBeTruthy();
  });

  it('shows an assumption already on the idea as added', async () => {
    show({
      assumptions: [{ id: 'a1', text: 'We believe  people choose a model by price', state: 'untested' } as never],
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Suggest assumptions and cheapest tests' }));
    await screen.findByRole('button', { name: 'Add the other 2' });
    expect(screen.getAllByText('Added')).toHaveLength(1);
  });

  it('can be added again after the server refused it', async () => {
    http.post.mockImplementation((url: string) =>
      url.endsWith('/shape') ? ok(shaped) : Promise.reject({ response: { status: 500 } }),
    );
    show();
    await draftAll();
    fireEvent.click(screen.getAllByRole('button', { name: /^Add$/ })[0]);
    await screen.findByText('Could not add');
    expect(screen.queryByText('Added')).toBeNull();
    button('Add all 3');
  });

  it('drafts made for a project the idea has left go, and those of a first project stay', async () => {
    const view = show({ projectId: null });
    await draftAll();
    view.change({ projectId: 'p1' });
    button('Add all 3');
    cleanup();

    const moved = show();
    await draftAll();
    moved.change({ projectId: 'p2' });
    expect(await screen.findByTestId('shape-empty')).toBeTruthy();
  });

  it('keeps an answer that arrives while the panel is closed', async () => {
    let answer: (v: unknown) => void = () => {};
    http.post.mockImplementation(() => new Promise((r) => (answer = r)));
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Suggest assumptions' }));
    toggle();
    answer({ data: drafted });
    toggle();
    expect(await screen.findByRole('button', { name: 'Add all 3' })).toBeTruthy();
  });
});

describe('Shape with AI: nothing is lost or sent twice', () => {
  const believed = (id: string, text: string) => ({ id, text, state: 'untested' }) as never;

  it('leaves an assumption the idea already has marked Added while the others are edited', async () => {
    show({ assumptions: [believed('a1', 'People choose a model by price')] });
    fireEvent.click(await screen.findByRole('button', { name: 'Suggest assumptions and cheapest tests' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    await screen.findByLabelText('Assumption 2');
    expect(screen.queryByLabelText('Assumption 1')).toBeNull();
    expect(screen.getAllByText('Added')).toHaveLength(1);
  });

  it('keeps a field while what is typed reads like an assumption the idea has', async () => {
    show({ assumptions: [believed('a1', 'Cost matters')] });
    await draftAll();
    fireEvent.click(button('Edit'));
    fireEvent.change(await screen.findByLabelText('Assumption 2'), { target: { value: 'Cost matters' } });
    await waitFor(() => expect(screen.getByLabelText('Assumption 2')).toHaveProperty('value', 'Cost matters'));
    fireEvent.change(screen.getByLabelText('Assumption 2'), { target: { value: 'Cost matters a lot' } });
    screen.getByLabelText('Assumption 2');
    expect(screen.queryByText('Added')).toBeNull();
  });

  it('asks before emptying a chat where one draft was added and another edited', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    show();
    await draftAll();
    fireEvent.click(screen.getAllByRole('button', { name: /^Add$/ })[0]);
    await screen.findByRole('button', { name: 'Add the other 2' });
    fireEvent.click(button('Edit'));
    fireEvent.change(await screen.findByLabelText('Assumption 2'), { target: { value: 'mine' } });
    await screen.findByDisplayValue('mine');
    fireEvent.click(button('New chat'));
    expect(confirm).toHaveBeenCalled();
    screen.getByLabelText('Assumption 2');
  });

  it('adds two drafts with the same words once', async () => {
    shaped = {
      ...by,
      kind: 'assumptions',
      assumptions: [
        { text: 'Cost matters', impact: 'high', cheapestTest: '' },
        { text: 'We believe  cost matters', impact: 'low', cheapestTest: '' },
      ],
    };
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Suggest assumptions and cheapest tests' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Add all 2' }));
    await waitFor(() => expect(screen.getAllByText('Added')).toHaveLength(1));
    expect(added()).toHaveLength(1);
  });

  it('keeps an edited test with its assumption when another one is deleted', async () => {
    shaped = {
      ...by,
      kind: 'tests',
      tests: [
        { assumptionId: 'a1', test: 'first test' },
        { assumptionId: 'a2', test: 'second test' },
      ],
    };
    const two = [believed('a1', 'One'), believed('a2', 'Two')];
    const view = show({ assumptions: two });
    fireEvent.click(await screen.findByRole('button', { name: 'Cheapest test for each' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    fireEvent.change(await screen.findByLabelText('Test 2'), { target: { value: 'my second test' } });
    await screen.findByDisplayValue('my second test');
    fireEvent.click(button('Done'));
    await screen.findByRole('button', { name: 'Edit' });
    view.change({ assumptions: [two[1]] });
    screen.getByText('my second test');
    expect(screen.queryByText('first test')).toBeNull();
  });

  it('does not post an answer twice after the panel is closed and opened', async () => {
    shaped = { ...by, kind: 'ask', answer: 'Ask three members.' };
    show();
    fireEvent.change(await screen.findByLabelText('Ask about this idea'), { target: { value: 'how?' } });
    fireEvent.click(button('Send'));
    fireEvent.click(await screen.findByRole('button', { name: 'Post to comments' }));
    await screen.findByRole('button', { name: 'Posted to comments' });
    toggle();
    toggle();
    expect(button('Posted to comments')).toHaveProperty('disabled', true);
    expect(http.post.mock.calls.filter((c) => String(c[0]).endsWith('/comments'))).toHaveLength(1);
  });

  it('shows a page draft the page already says as added, and adds only what is missing', async () => {
    shaped = { ...by, kind: 'problem', problem: 'Cost is unknown.', idea: 'Show it on the card.' };
    const view = show({ body: '## Problem\n\nCost  is unknown.\n\n## Idea\n\nShow it on the card.' });
    fireEvent.click(await screen.findByRole('button', { name: 'Draft the problem and the idea' }));
    expect(await screen.findByRole('button', { name: 'Added' })).toHaveProperty('disabled', true);
    view.change({ body: '## Problem\n\nCost is unknown.' });
    fireEvent.click(await screen.findByRole('button', { name: 'Add to the page' }));
    await waitFor(() => expect(http.patch).toHaveBeenCalled());
    const sent = (http.patch.mock.calls[0][1] as { body: string }).body;
    expect(sent.match(/Cost is unknown/g)).toHaveLength(1);
    expect(sent).toContain('Show it on the card.');
  });

  it('says so when the words the person typed are on the page already', async () => {
    shaped = { ...by, kind: 'problem', problem: 'Cost is unknown.', idea: '' };
    show({ body: '## Problem\n\nPeople do not see the cost.' });
    fireEvent.click(await screen.findByRole('button', { name: 'Draft the problem and the idea' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    fireEvent.change(await screen.findByLabelText('Problem'), { target: { value: 'People do not see the cost.' } });
    // the conversation hands the edit back to the panel a moment later
    await act(() => new Promise((r) => setTimeout(r, 20)));
    fireEvent.click(button('Add to the page'));
    expect(await screen.findByText(/Already on the page/)).toBeTruthy();
    expect(http.patch).not.toHaveBeenCalled();
  });

  it('makes no second test ticket for an assumption that has one', async () => {
    shaped = { ...by, kind: 'tests', tests: [{ assumptionId: 'a1', test: 'ask' }] };
    show({ assumptions: [{ id: 'a1', text: 'One', state: 'testing', testTicketId: 'KAN-9' } as never] });
    fireEvent.click(await screen.findByRole('button', { name: 'Cheapest test for each' }));
    expect(await screen.findByRole('button', { name: 'Created' })).toHaveProperty('disabled', true);
  });

  it('leaves the keyboard where the person went while an Add was being saved', async () => {
    let saved: (v: unknown) => void = () => {};
    http.post.mockImplementation((url: string) =>
      url.endsWith('/shape') ? ok(shaped) : new Promise((r) => (saved = r)),
    );
    show();
    await draftAll();
    fireEvent.click(screen.getAllByRole('button', { name: /^Add$/ })[0]);
    await waitFor(() => expect(http.post).toHaveBeenCalledTimes(2));
    button('toggle').focus();
    saved({ data: idea() });
    await screen.findByRole('button', { name: 'Add the other 2' });
    expect(document.activeElement).toBe(button('toggle'));
  });

  it('leaves the keyboard in the draft field the person is typing in when an Add is saved', async () => {
    let saved: (v: unknown) => void = () => {};
    http.post.mockImplementation((url: string) =>
      url.endsWith('/shape') ? ok(shaped) : new Promise((r) => (saved = r)),
    );
    show();
    await draftAll();
    fireEvent.click(button('Edit'));
    const second = await screen.findByLabelText('Assumption 2');
    fireEvent.click(screen.getAllByRole('button', { name: /^Add$/ })[0]);
    await waitFor(() => expect(http.post).toHaveBeenCalledTimes(2));
    second.focus();
    saved({ data: idea() });
    await screen.findByRole('button', { name: 'Add the other 2' });
    expect(document.activeElement).toBe(screen.getByLabelText('Assumption 2'));
  });

  it('keeps the effort choice open while it passes over the size the idea has', async () => {
    shaped = { ...by, kind: 'effort', effort: 'L', why: 'w', files: [] };
    show({ effortGuess: 'M (AI estimate)' });
    fireEvent.click(await screen.findByRole('button', { name: 'Guess the effort from the code' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    fireEvent.change(await screen.findByLabelText('Effort'), { target: { value: 'M' } });
    await screen.findByDisplayValue('M');
    fireEvent.change(screen.getByLabelText('Effort'), { target: { value: 'S' } });
    await screen.findByDisplayValue('S');
    expect(button('Use as effort guess')).toBeTruthy();
  });

  it('keeps the keyboard in the panel after a question is started and after Add', async () => {
    show();
    await draftAll();
    const input = screen.getByLabelText('Ask about this idea');
    expect(document.activeElement).toBe(input);
    const add = screen.getAllByRole('button', { name: /^Add$/ })[0];
    add.focus();
    fireEvent.click(add);
    await screen.findByRole('button', { name: 'Add the other 2' });
    await waitFor(() => expect(document.activeElement).toBe(input));
  });

  it('warns that moving the idea clears edited drafts', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    writeShapeTurns(qc, 'IDEA-1', () => [
      {
        id: 1,
        kind: 'assumptions',
        title: 't',
        result: drafted,
        edit: { assumptions: [{ text: 'mine', impact: 'high' }] },
      },
    ]);
    const dialog = (
      <QueryClientProvider client={qc}>
        <IdeaProjectDialog idea={idea()} to="p2" onClose={() => {}} />
      </QueryClientProvider>
    );
    render(dialog);
    expect(await screen.findByText(/add the ones you edited first, or they are lost/)).toBeTruthy();
  });
});

describe('Shape with AI: what already exists (B-54)', () => {
  it('says what each item is, opens it, and shows no score', async () => {
    shaped = {
      ...by,
      kind: 'exists',
      summary: 'Four things.',
      items: [
        { kind: 'idea', id: 'IDEA-2', title: 'Run cost', why: 'same' },
        { kind: 'ticket', id: 'KAN-1', title: 'Cost column', why: 'near' },
        { kind: 'doc', id: 'page-1', title: 'AI limits', why: 'says so' },
        { kind: 'repo', id: 'src/runCost.ts', title: 'src/runCost.ts', why: 'by name' },
      ],
    };
    const openIdea = vi.fn();
    const openTicket = vi.fn();
    const openDoc = vi.fn();
    window.addEventListener(OPEN_SOURCE_EVENT, openDoc);
    show({}, { onOpenIdea: openIdea, onOpenTicket: openTicket });
    fireEvent.click(await screen.findByRole('button', { name: 'Check what already exists' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Run cost' }));
    fireEvent.click(button('Cost column'));
    fireEvent.click(button('AI limits'));
    expect(openIdea).toHaveBeenCalledWith('IDEA-2');
    expect(openTicket).toHaveBeenCalledWith('KAN-1');
    expect((openDoc.mock.calls[0][0] as CustomEvent).detail).toEqual({ kind: 'doc', id: 'page-1', label: 'AI limits' });
    for (const kind of ['Idea', 'Ticket', 'Docs page', 'File in the repository']) screen.getByText(kind);
    expect(screen.queryByRole('button', { name: 'src/runCost.ts' })).toBeNull();
    expect(screen.getByTestId('shape-panel').textContent).not.toMatch(/NaN|similar/);
    window.removeEventListener(OPEN_SOURCE_EVENT, openDoc);
  });

  it('says so when a move by somebody else clears drafts that were edited', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    writeShapeTurns(qc, 'IDEA-1', () => [
      {
        id: 1,
        kind: 'assumptions',
        title: 't',
        projectId: 'p1',
        result: drafted,
        edit: { assumptions: [{ text: 'my own words', impact: 'high' }] },
      },
    ]);
    render(
      <QueryClientProvider client={qc}>
        <ToastProvider>
          <ShapePanel
            idea={idea({ projectId: 'p2' })}
            onClose={() => {}}
            onOpenIdea={() => {}}
            onOpenTicket={() => {}}
          />
        </ToastProvider>
      </QueryClientProvider>,
    );
    expect(await screen.findByText(/The idea moved to another project/)).toBeTruthy();
  });
});
