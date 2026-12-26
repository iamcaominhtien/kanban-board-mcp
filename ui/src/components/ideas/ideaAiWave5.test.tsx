// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const http = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() }));
vi.mock('../../api/client', () => ({ client: http }));

import { keptKey, type IdeaAdvice, type IdeaAiStatus } from '../../api/ideaAi';
import type { Idea } from '../../types/idea';
import { ToastProvider } from '../Toast';
import { AdviceBar, AdviceCard, AdviceCount, AskPanel, RowAdvice } from './IdeaAiExtras';
import { awayFromAsk, forgetAsks, LEFT_ASK_EVENT } from './askMemory';
import { AiRailCard, failureText, ShapePanel } from './IdeaAiPanel';

import { IdeaSpaceSettings } from './IdeaSpaceSettings';
import { KeepDialog, MergeDialog } from './TriageDialogs';

const ok = (data: unknown) => Promise.resolve({ data });

const status = (state: IdeaAiStatus['state'] = 'on'): IdeaAiStatus => ({
  state,
  message: '',
  settings: {
    enabled: state !== 'off',
    triageAdvice: true,
    weeklyGrooming: false,
    ask: true,
    readDocs: true,
    readRepo: false,
    dailyCap: 1,
  },
  member: 'Claude Code',
  spentToday: 0,
  cap: 1,
  limited: false,
  hints: { advice: 0.002, shape: 0.01, exists: 0.01, grooming: 0.01, ask: 0.01, ticket: 0.01 },
});

const idea = (over: Partial<Idea> = {}): Idea =>
  ({
    id: 'IDEA-1',
    projectId: 'p1',
    title: 'Show cost on the run card',
    description: '',
    stage: 'inbox',
    body: '',
    tags: [],
    assumptions: [],
    commentCount: 0,
    ...over,
  }) as Idea;

const advice = (over: Partial<IdeaAdvice>): IdeaAdvice => ({
  id: `adv-${over.ideaId}`,
  ideaId: 'IDEA-1',
  action: 'keep',
  reason: 'Clear and small',
  confidence: 'high',
  targetId: null,
  targetTitle: null,
  archiveReason: null,
  parkDays: null,
  cost: 0.001,
  createdAt: '2026-11-02T00:00:00Z',
  stale: false,
  ...over,
});

let aiState: IdeaAiStatus['state'] = 'on';
let adviceRows: IdeaAdvice[] = [];

function wrap(node: ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ToastProvider>{node}</ToastProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  aiState = 'on';
  adviceRows = [];
  for (const f of Object.values(http)) f.mockReset();
  http.get.mockImplementation((url: string) => {
    if (url.endsWith('/status')) return ok(status(aiState));
    if (url.endsWith('/advice')) return ok(adviceRows);
    if (url === '/projects') return ok([{ id: 'p1', name: 'Kanban Board', prefix: 'KAN', color: '#2E6F40' }]);
    return ok([]);
  });
});
// the Ask panel keeps what a source was opened from until Idea Space is back, which no test here mounts
afterEach(forgetAsks);
afterEach(cleanup);

describe('Keep: ask an AI member for a problem statement and assumptions (ICT-5)', () => {
  it('is hidden while AI help is off', async () => {
    aiState = 'off';
    wrap(<KeepDialog idea={idea()} onClose={() => {}} onDone={() => {}} />);
    await waitFor(() => expect(http.get).toHaveBeenCalledWith('/api/idea-ai/status', expect.anything()));
    expect(screen.queryByTestId('keep-suggest')).toBeNull();
  });

  it('is off by default: Keep moves the idea and asks nothing', async () => {
    http.post.mockImplementation(() => ok(idea({ stage: 'exploring' })));
    const done = vi.fn();
    wrap(<KeepDialog idea={idea()} onClose={() => {}} onDone={done} />);
    const sw = (await screen.findByTestId('keep-suggest')) as HTMLInputElement;
    expect(sw.checked).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Keep' }));
    await waitFor(() => expect(done).toHaveBeenCalled());
    expect(http.post.mock.calls.map((c) => c[0])).toEqual(['/api/idea-tickets/IDEA-1/stage']);
  });

  it('when on, Keep starts the same Shape requests as Shape with AI', async () => {
    http.post.mockImplementation((url: string, body: { kind?: string }) =>
      url.endsWith('/shape')
        ? ok({ kind: body.kind, ai: true, member: 'Claude Code', memberId: 'm', cost: 0.01, problem: 'P', idea: 'I' })
        : ok(idea({ stage: 'exploring' })),
    );
    wrap(<KeepDialog idea={idea()} onClose={() => {}} onDone={() => {}} />);
    fireEvent.click(await screen.findByTestId('keep-suggest'));
    fireEvent.click(screen.getByRole('button', { name: 'Keep' }));
    await waitFor(() => expect(http.post.mock.calls.filter((c) => c[0].endsWith('/shape'))).toHaveLength(2));
    const kinds = http.post.mock.calls.filter((c) => c[0] === '/api/idea-ai/shape').map((c) => c[1].kind);
    expect(kinds).toEqual(['problem', 'assumptions']);
    expect(await screen.findByText(/Suggestions ready/)).toBeTruthy();
  });

  it('says so when the suggestion could not be made, and the idea stays kept', async () => {
    http.post.mockImplementation((url: string) =>
      url.endsWith('/shape')
        ? Promise.reject({ response: { status: 409, data: { detail: { code: 'failed', message: 'No answer' } } } })
        : ok(idea({ stage: 'exploring' })),
    );
    wrap(<KeepDialog idea={idea()} onClose={() => {}} onDone={() => {}} />);
    fireEvent.click(await screen.findByTestId('keep-suggest'));
    fireEvent.click(screen.getByRole('button', { name: 'Keep' }));
    expect(await screen.findByText('Idea AI did not answer')).toBeTruthy();
    expect(screen.getByText(/kept as Exploring without a suggestion/)).toBeTruthy();
  });
});

describe('Shape with AI: Stop (IP-16)', () => {
  it('a request can be stopped; nothing is drafted and it can be tried again', async () => {
    let fail: (e: unknown) => void = () => {};
    http.post.mockImplementation((url: string) => {
      if (url.endsWith('/stop')) {
        fail({
          response: {
            status: 409,
            data: { detail: { code: 'stopped', message: 'Stopped. Nothing was drafted or changed.' } },
          },
        });
        return ok({ stopped: true });
      }
      return new Promise((_r, reject) => (fail = reject));
    });
    wrap(
      <ShapePanel
        idea={idea({ stage: 'exploring' })}
        onClose={() => {}}
        onOpenIdea={() => {}}
        onOpenTicket={() => {}}
      />,
    );
    fireEvent.click(await screen.findByRole('button', { name: /Draft the problem and the idea/ }));
    await waitFor(() => expect(http.post.mock.calls.some((c) => c[0] === '/api/idea-ai/shape')).toBe(true));
    const shapeCall = http.post.mock.calls.find((c) => c[0] === '/api/idea-ai/shape');
    const requestId = shapeCall?.[1].requestId as string;
    expect(requestId).toMatch(/^shape-/);
    fireEvent.click(await screen.findByTestId('shape-stop'));
    await waitFor(() => expect(http.post).toHaveBeenCalledWith(`/api/idea-ai/shape/${requestId}/stop`));
    expect((await screen.findByTestId('shape-stopped')).textContent).toContain('Stopped');
    expect(within(screen.getByTestId('shape-stopped')).getByRole('button', { name: 'Try again' })).toBeTruthy();
  });
});

describe('Triage advice (IAI-1)', () => {
  it('shows "No suggestion: not sure" for an idea the AI was not sure about', async () => {
    adviceRows = [advice({ ideaId: 'IDEA-2', action: 'none', reason: 'Too little to go on', confidence: 'low' })];
    wrap(<RowAdvice projectId="p1" ideaId="IDEA-2" ideaIds={['IDEA-2']} onAccept={() => {}} />);
    expect((await screen.findByTestId('row-not-sure-IDEA-2')).textContent).toBe('No suggestion: not sure');
    expect(screen.queryByRole('button', { name: /Accept/ })).toBeNull();
    const get = http.get.mock.calls.find((c) => c[0] === '/api/idea-ai/advice');
    expect(get?.[1].params.include_none).toBe(true);
  });

  it('"Accept Merge and Park" lists every move in one confirmation, then makes each', async () => {
    adviceRows = [
      advice({ ideaId: 'IDEA-1', action: 'merge', targetId: 'IDEA-9', targetTitle: 'Show cost on every run card' }),
      advice({ ideaId: 'IDEA-2', action: 'park', parkDays: 30 }),
      advice({ ideaId: 'IDEA-3', action: 'archive', archiveReason: 'already_exists' }),
      advice({ ideaId: 'IDEA-4', action: 'none' }),
    ];
    http.post.mockImplementation(() => ok(idea()));
    const ids = ['IDEA-1', 'IDEA-2', 'IDEA-3', 'IDEA-4'];
    wrap(
      <>
        <AdviceCount projectId="p1" ideaIds={ids} fallback="newest first" />
        <AdviceBar projectId="p1" ideaIds={ids} titles={{ 'IDEA-1': 'Cost on the card', 'IDEA-2': 'Voice notes' }} />
      </>,
    );
    const bulk = await screen.findByTestId('bulk-accept');
    expect(bulk.textContent).toContain('Accept Merge and Park');
    expect(screen.getByText(/3 suggestions/)).toBeTruthy();
    fireEvent.click(bulk);
    const moves = screen.getByTestId('bulk-accept-moves');
    expect(moves.textContent).toContain('Merge “Cost on the card” into “Show cost on every run card”');
    expect(moves.textContent).toContain('Park “Voice notes” until');
    expect(moves.textContent).not.toContain('IDEA-3'); // archive is one by one
    expect(http.post).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('bulk-accept-confirm'));
    await waitFor(() =>
      expect(http.post).toHaveBeenCalledWith('/api/idea-tickets/IDEA-1/merge', { from: 'inbox', intoId: 'IDEA-9' }),
    );
    await waitFor(() =>
      expect(http.post).toHaveBeenCalledWith(
        '/api/idea-tickets/IDEA-2/stage',
        expect.objectContaining({ from: 'inbox', to: 'parked', via: 'Park' }),
      ),
    );
  });

  it('tells what a bulk accept did, so that it can be undone', async () => {
    adviceRows = [advice({ ideaId: 'IDEA-1', action: 'park' }), advice({ id: 'a2', ideaId: 'IDEA-2', action: 'keep' })];
    http.post.mockImplementation(() => ok(idea({ stageChangedAt: '2026-01-01T00:00:00Z' })));
    const decided = vi.fn();
    wrap(<AdviceBar projectId="p1" ideaIds={['IDEA-1', 'IDEA-2']} onDecided={decided} />);
    fireEvent.click(await screen.findByTestId('bulk-accept'));
    fireEvent.click(screen.getByTestId('bulk-accept-confirm'));
    await waitFor(() => expect(decided).toHaveBeenCalledTimes(1));
    expect(decided.mock.calls[0][0]).toMatchObject({
      kind: 'move',
      message: 'Accepted 2 suggestions',
      ideas: [{ id: 'IDEA-1' }, { id: 'IDEA-2' }],
    });
  });
});

describe('Ask about ideas: answer actions (IAI-3)', () => {
  it('"Create test ticket" opens the create dialog filled in, and creates only on Create', async () => {
    const onOpenIdea = vi.fn();
    http.post.mockImplementation((url: string) => {
      if (url === '/api/idea-ai/ask')
        return ok({
          answer: 'Test the price table next.',
          sources: [],
          ideasRead: 3,
          member: 'Claude Code',
          cost: 0.01,
          actions: [
            {
              kind: 'create_test_ticket',
              ideaId: 'IDEA-1',
              ideaTitle: 'Show cost',
              assumptionId: 'as1',
              assumptionText: 'The price table can be kept up to date',
              title: 'Test: price table',
            },
            { kind: 'open_idea', ideaId: 'IDEA-1', ideaTitle: 'Show cost' },
          ],
        });
      return ok({ idea: idea(), ticket: { id: 'KAN-9' } });
    });
    wrap(
      <AskPanel projectId="p1" scope="project" onClose={() => {}} onOpenIdea={onOpenIdea} onOpenTicket={() => {}} />,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'What should we test next?' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Open the idea' }));
    expect(onOpenIdea).toHaveBeenCalledWith('IDEA-1');
    fireEvent.click(screen.getByRole('button', { name: 'Create test ticket' }));
    const dialog = screen.getByRole('dialog', { name: 'Create a test ticket' });
    expect((within(dialog).getByLabelText('Title') as HTMLInputElement).value).toBe('Test: price table');
    expect(http.post.mock.calls.some((c) => String(c[0]).includes('test-ticket'))).toBe(false);
    fireEvent.click(within(dialog).getByTestId('create-test-confirm'));
    await waitFor(() =>
      expect(http.post).toHaveBeenCalledWith(
        '/api/idea-tickets/IDEA-1/assumption-records/as1/test-ticket',
        {
          title: 'Test: price table',
          assignee: undefined,
          // a second press after a lost answer is the same create
          requestKey: expect.any(String),
        },
        { timeout: 120_000 },
      ),
    );
  });

  it('a ticket that is still being made cannot be asked for again (gh-428)', async () => {
    let answer = (_v: unknown) => {};
    http.post.mockImplementation((url: string) => {
      if (url === '/api/idea-ai/ask')
        return ok({
          answer: 'Test it.',
          sources: [],
          ideasRead: 1,
          member: 'Claude Code',
          cost: 0,
          actions: [
            {
              kind: 'create_test_ticket',
              ideaId: 'IDEA-1',
              ideaTitle: 'Cost',
              assumptionId: 'as9',
              assumptionText: 'A',
            },
          ],
        });
      return new Promise((resolve) => (answer = resolve));
    });
    wrap(<AskPanel projectId="p9" scope="project" onClose={() => {}} onOpenIdea={() => {}} onOpenTicket={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: 'What should we test next?' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Create test ticket' }));
    fireEvent.click(screen.getByTestId('create-test-confirm'));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect((screen.getByRole('button', { name: 'Creating…' }) as HTMLButtonElement).disabled).toBe(true);
    // the request leaves a moment after the press
    await waitFor(() => expect(http.post).toHaveBeenCalledTimes(2));
    answer({ data: { idea: idea(), ticket: { id: 'KAN-9' } } });
    expect(await screen.findByRole('button', { name: 'Created KAN-9' })).toBeTruthy();
  });

  it('an answer from before has no action buttons', async () => {
    http.post.mockImplementation(() =>
      ok({ answer: 'Nothing to add.', sources: [], ideasRead: 1, member: 'Claude Code', cost: 0 }),
    );
    wrap(<AskPanel projectId="p1" scope="project" onClose={() => {}} onOpenIdea={() => {}} onOpenTicket={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: 'What should we test next?' }));
    expect(await screen.findByText('Nothing to add.')).toBeTruthy();
    expect(screen.queryByTestId('ask-actions')).toBeNull();
  });
});

describe('Shape with AI: the panel says only what the AI is given (gh-395)', () => {
  const panel = () =>
    wrap(
      <ShapePanel
        idea={idea({ stage: 'exploring' })}
        onClose={() => {}}
        onOpenIdea={() => {}}
        onOpenTicket={() => {}}
      />,
    );
  const settings = (readDocs: boolean, readRepo: boolean) =>
    http.get.mockImplementation((url: string) =>
      url.endsWith('/status') ? ok({ ...status(), settings: { ...status().settings, readDocs, readRepo } }) : ok([]),
    );

  it('with the repository switch off it says why there is no effort guess', async () => {
    settings(true, false);
    panel();
    expect(await screen.findByText(/No effort guess: “Read the linked repository” is off/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Guess the effort from the code' })).toBeNull();
    expect(await screen.findByText(/It reads the idea and related Docs and tickets\./)).toBeTruthy();
  });

  it('with both switches on it offers the effort guess and no explanation', async () => {
    settings(true, true);
    panel();
    expect(await screen.findByRole('button', { name: 'Guess the effort from the code' })).toBeTruthy();
    expect(screen.queryByText(/No effort guess/)).toBeNull();
  });

  it('with both read switches off it does not offer to check what exists', async () => {
    settings(false, false);
    panel();
    await screen.findByRole('button', { name: 'Draft the problem and the idea' });
    expect(screen.queryByRole('button', { name: 'Check what already exists' })).toBeNull();
  });

  it('an idea with no project has no repository: with Docs and tickets off there is nothing to check against', async () => {
    http.get.mockImplementation((url: string) =>
      url.endsWith('/status')
        ? ok({ ...status(), limited: true, settings: { ...status().settings, readDocs: false, readRepo: true } })
        : ok([]),
    );
    panel();
    await screen.findByRole('button', { name: 'Draft the problem and the idea' });
    expect(screen.queryByRole('button', { name: 'Check what already exists' })).toBeNull();
  });

  it('with Docs and tickets off it does not say they are read', async () => {
    settings(false, true);
    panel();
    await screen.findByRole('button', { name: 'Guess the effort from the code' });
    expect(screen.getByTestId('shape-empty').textContent).not.toContain('Docs and tickets');
    expect(screen.getByTestId('shape-empty').textContent).toContain('the repository (read only)');
  });
});

describe('Shape with AI: a follow-up question', () => {
  it('carries what was asked and answered before it', async () => {
    http.post.mockImplementation((_url: string, body: { question?: string }) =>
      ok({ kind: 'ask', ai: true, member: 'An', cost: 0, model: 'm', answer: `answer to ${body.question}` }),
    );
    wrap(
      <ShapePanel
        idea={idea({ stage: 'exploring' })}
        onClose={() => {}}
        onOpenIdea={() => {}}
        onOpenTicket={() => {}}
      />,
    );
    const ask = async (text: string) => {
      fireEvent.change(await screen.findByLabelText('Ask about this idea'), { target: { value: text } });
      fireEvent.click(screen.getByRole('button', { name: 'Send' }));
      await screen.findByText(`answer to ${text}`);
    };

    await ask('What is riskiest?');
    await ask('How would I test that?');

    const sent = http.post.mock.calls.filter((c) => c[0] === '/api/idea-ai/shape').map((c) => c[1].earlier);
    expect(sent).toEqual([[], [{ question: 'What is riskiest?', answer: 'answer to What is riskiest?' }]]);
  });
});

describe('Shape with AI: what is sent again', () => {
  it('leaves out answers that may rest on something switched off since, and later turns on a retry', async () => {
    let docs = true;
    http.get.mockImplementation((url: string) =>
      url.endsWith('/status') ? ok({ ...status(), settings: { ...status().settings, readDocs: docs } }) : ok([]),
    );
    let n = 0;
    http.post.mockImplementation((_url: string, body: { question?: string }) => {
      n += 1;
      return n === 1
        ? Promise.reject(new Error('down'))
        : ok({ kind: 'ask', ai: true, member: 'An', cost: 0, model: 'm', answer: `answer to ${body.question}` });
    });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <ToastProvider>
          <ShapePanel
            idea={idea({ stage: 'exploring' })}
            onClose={() => {}}
            onOpenIdea={() => {}}
            onOpenTicket={() => {}}
          />
        </ToastProvider>
      </QueryClientProvider>,
    );
    const ask = async (text: string) => {
      fireEvent.change(await screen.findByLabelText('Ask about this idea'), { target: { value: text } });
      fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    };
    const sent = () => http.post.mock.calls.filter((c) => c[0] === '/api/idea-ai/shape').map((c) => c[1].earlier);

    await ask('first');
    await screen.findByText('Claude Code could not answer');
    await ask('second');
    await screen.findByText('answer to second');
    // trying the first one again does not send what was said after it
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByText('answer to first');
    expect(sent()[2]).toEqual([]);

    docs = false;
    await qc.invalidateQueries();
    await waitFor(() => expect(http.get.mock.calls.some((c) => String(c[0]).includes('/reading/'))).toBe(true));
    // the settings have been read again when the chips are asked for again with the switch off
    await waitFor(() => expect(qc.getQueryCache().findAll({ queryKey: ['ideas', 'ai', 'reading'] })).toHaveLength(2));
    await ask('third');
    await screen.findByText('answer to third');
    expect(sent()[3]).toEqual([]);
  });
});

describe('Shape with AI: asked before the settings had loaded', () => {
  it('that answer may rest on anything, so it is not sent again once a switch is off', async () => {
    let load: (v: unknown) => void = () => {};
    const loading = new Promise((r) => (load = r));
    http.get.mockImplementation((url: string) => (url.endsWith('/status') ? loading : ok([])));
    http.post.mockImplementation((_url: string, body: { question?: string }) =>
      ok({ kind: 'ask', ai: true, member: 'An', cost: 0, model: 'm', answer: `answer to ${body.question}` }),
    );
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    // left from "Keep": it can be tried again while the panel is still loading
    qc.setQueryData(keptKey('IDEA-1'), [{ id: 1, kind: 'ask', title: 'kept question', error: 'The model is busy.' }]);
    render(
      <QueryClientProvider client={qc}>
        <ToastProvider>
          <ShapePanel
            idea={idea({ stage: 'exploring' })}
            onClose={() => {}}
            onOpenIdea={() => {}}
            onOpenTicket={() => {}}
          />
        </ToastProvider>
      </QueryClientProvider>,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    load({ data: { ...status(), settings: { ...status().settings, readDocs: false, readRepo: false } } });
    await screen.findByText('answer to undefined');
    fireEvent.change(await screen.findByLabelText('Ask about this idea'), { target: { value: 'and now?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await screen.findByText('answer to and now?');
    const sent = http.post.mock.calls.filter((c) => c[0] === '/api/idea-ai/shape').map((c) => c[1].earlier);
    expect(sent[1]).toEqual([]);
  });
});

describe('A failed helper', () => {
  it('does not repeat what the server already said', () => {
    expect(failureText('The model is busy.')).toBe(
      'The model is busy. Nothing was changed. Try again, or sort by hand.',
    );
    expect(failureText('A team is paused. Resume it, then try again.')).toBe(
      'A team is paused. Resume it, then try again. Nothing was changed.',
    );
    const old = 'It does not accept --tools, so nothing was run. Update Claude Code and try again.';
    expect(failureText(old)).toBe(old);
  });
});

describe('Settings › Idea Space: ideas with no project', () => {
  it('shows their own cap and saves it with no project', async () => {
    http.get.mockImplementation((url: string, cfg?: { params?: { project_id?: string } }) =>
      url.endsWith('/status') ? ok({ ...status(), cap: cfg?.params?.project_id ? 1 : 0.01 }) : ok([]),
    );
    http.put.mockImplementation(() => ok(status()));
    wrap(<IdeaSpaceSettings projectId="p1" />);
    const cap = await screen.findByLabelText('Cap for ideas with no project');
    fireEvent.change(cap, { target: { value: '2.5' } });
    fireEvent.blur(cap);
    await waitFor(() => expect(http.put).toHaveBeenCalled());
    expect(http.put.mock.calls[0][1]).toEqual({ dailyCap: 2.5 });
    expect(http.put.mock.calls[0][2].params.project_id).toBeUndefined();
  });
});

const refuse = (code: string, message: string) =>
  Promise.reject({ response: { status: 409, data: { detail: { code, message } } } });

const posted = (end: string) => http.post.mock.calls.filter((c) => String(c[0]).endsWith(end)).map((c) => c[1]);

describe('Triage advice: failures, many ideas and the cap (gh-406)', () => {
  const ids = (n: number) => Array.from({ length: n }, (_, i) => `IDEA-${i + 1}`);

  it('a signed-out CLI is named as that, without what it printed, and leads to the AI settings', async () => {
    http.post.mockImplementation(() => refuse('signed_out', 'Claude Code is signed out. Sign it in: exit 1'));
    const openSettings = vi.fn();
    wrap(<AdviceBar projectId="p1" ideaIds={ids(2)} onOpenSettings={openSettings} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Get advice' }));
    const banner = await screen.findByTestId('no-answer');
    expect(banner.textContent).toContain('Claude Code is signed out. Sign it in, then try again.');
    expect(banner.textContent).not.toContain('exit 1');
    fireEvent.click(screen.getByRole('button', { name: 'Open AI settings' }));
    expect(openSettings).toHaveBeenCalled();
  });

  it('a bad answer is said with Try again, not as "0 suggestions", and only the failed ideas are asked again', async () => {
    http.post.mockImplementation(() =>
      ok({ advice: [], none: [], errors: [{ ideaId: 'IDEA-2', code: 'bad_answer', message: 'raw words' }] }),
    );
    wrap(<AdviceBar projectId="p1" ideaIds={ids(2)} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Get advice' }));
    const banner = await screen.findByTestId('no-answer');
    expect(banner.textContent).toContain('did not answer');
    expect(banner.textContent).toContain('1 of 2 ideas got no advice. Nothing was changed.');
    expect(banner.textContent).not.toContain('raw words');
    expect(screen.queryByText('0 suggestions')).toBeNull();
    fireEvent.click(within(banner).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(posted('/advice')).toHaveLength(2));
    expect(posted('/advice')[1]).toEqual({ ideaIds: ['IDEA-2'] });
  });

  it('sends more than 30 ideas in chunks; a refused chunk keeps what came and leaves the rest', async () => {
    let n = 0;
    http.post.mockImplementation(() => {
      n += 1;
      return n === 2 ? refuse('cap', 'The budget is used up.') : ok({ advice: [], none: ['IDEA-1'], errors: [] });
    });
    wrap(<AdviceBar projectId="p1" ideaIds={ids(65)} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Get advice' }));
    const banner = await screen.findByTestId('no-answer');
    expect(posted('/advice').map((b) => b.ideaIds.length)).toEqual([30, 30]);
    expect(banner.textContent).toContain('The budget is used up.');
    expect(banner.textContent).toContain('stopped part way');
    expect(banner.textContent).toContain('35 of 65 ideas got no new advice.');
  });

  it('when the server stops part way, what was read counts and only the unread ideas are asked again', async () => {
    http.post.mockImplementation(() =>
      ok({
        advice: [advice({ action: 'park', parkDays: 30 })],
        none: [],
        errors: [],
        stopped: { code: 'limit', message: 'The limit is reached.' },
        unread: ['IDEA-2', 'IDEA-3'],
      }),
    );
    wrap(<AdviceBar projectId="p1" ideaIds={ids(3)} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Get advice' }));
    const banner = await screen.findByTestId('no-answer');
    expect(banner.textContent).toContain('The limit is reached.');
    expect(banner.textContent).toContain('2 of 3 ideas got no new advice.');
    fireEvent.click(within(banner).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(posted('/advice')).toHaveLength(2));
    expect(posted('/advice')[1]).toEqual({ ideaIds: ['IDEA-2', 'IDEA-3'] });
  });

  it('Try again after a dropped connection shows what was read and asks only for the rest', async () => {
    // the server read the first idea and saved its advice before the connection went
    http.post.mockImplementation(() => {
      adviceRows = [advice({ ideaId: 'IDEA-1', action: 'park', parkDays: 30 })];
      return Promise.reject(new Error('Network Error'));
    });
    wrap(<AdviceBar projectId="p1" ideaIds={ids(2)} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Get advice' }));
    const banner = await screen.findByTestId('no-answer');
    fireEvent.click(within(banner).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(posted('/advice')).toHaveLength(2));
    expect(posted('/advice')[1]).toEqual({ ideaIds: ['IDEA-2'] });
  });

  it('Try again leaves out an idea that was sorted meanwhile', async () => {
    http.post.mockImplementation(() =>
      ok({
        advice: [],
        none: [],
        errors: ids(2).map((ideaId) => ({ ideaId, code: 'failed', message: 'x' })),
      }),
    );
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const view = (left: string[]) => (
      <QueryClientProvider client={client}>
        <ToastProvider>
          <AdviceBar projectId="p1" ideaIds={left} />
        </ToastProvider>
      </QueryClientProvider>
    );
    const { rerender } = render(view(ids(2)));
    fireEvent.click(await screen.findByRole('button', { name: 'Get advice' }));
    await screen.findByTestId('no-answer');
    rerender(view(['IDEA-2']));
    fireEvent.click(within(screen.getByTestId('no-answer')).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(posted('/advice')).toHaveLength(2));
    expect(posted('/advice')[1]).toEqual({ ideaIds: ['IDEA-2'] });
  });

  it('at the cap the advice already made stays, with nothing that would start a paid turn', async () => {
    aiState = 'cap';
    adviceRows = [advice({ action: 'park', parkDays: 30 })];
    const accept = vi.fn();
    wrap(
      <>
        <AdviceBar projectId="p1" ideaIds={['IDEA-1']} />
        <RowAdvice projectId="p1" ideaId="IDEA-1" ideaIds={['IDEA-1']} onAccept={accept} />
      </>,
    );
    const banner = await screen.findByTestId('ai-unavailable');
    expect(banner.textContent).toContain('This project used its $1.00 daily cap');
    expect(banner.textContent).toContain('midnight UTC');
    expect(await screen.findByText('Clear and small')).toBeTruthy();
    expect(screen.getByTestId('bulk-accept').textContent).toContain('Accept Park');
    expect(screen.queryByRole('button', { name: /Get advice|Ask again/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Accept' }));
    expect(accept).toHaveBeenCalled();
  });

  it('the card gives the reasons, the idea to merge into and what was read', async () => {
    adviceRows = [
      advice({
        action: 'merge',
        targetId: 'IDEA-9',
        targetTitle: 'Show cost on every run card',
        targetStage: 'exploring',
        targetVotes: 4,
        similarity: 0.82,
        reasons: ['Same goal.', 'Same source.'],
        ideasRead: 14,
        docsRead: 3,
      }),
    ];
    const open = vi.fn();
    wrap(<AdviceCard projectId="p1" ideaId="IDEA-1" onAccept={() => {}} onOpenIdea={open} />);
    const card = await screen.findByTestId('advice-card');
    expect(card.textContent).toContain('Why Claude Code suggests Merge');
    expect(
      within(card)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['Same goal.', 'Same source.']);
    expect(card.textContent).toContain('Exploring · 4 people want it');
    expect(card.textContent).toContain('Read 14 ideas and 3 Docs · ');
    expect(within(card).getByRole('button', { name: 'Merge into it' })).toBeTruthy();
    fireEvent.click(within(card).getByRole('button', { name: 'Open' }));
    expect(open).toHaveBeenCalledWith('IDEA-9');
  });

  it('the card says why its reasons are missing and why it is out of date', async () => {
    adviceRows = [
      advice({
        action: 'merge',
        targetId: 'IDEA-9',
        reason: '',
        reasons: [],
        hidden: true,
        stale: true,
        targetGone: true,
      }),
    ];
    wrap(<AdviceCard projectId="p1" ideaId="IDEA-1" onAccept={() => {}} onOpenIdea={() => {}} />);
    const card = await screen.findByTestId('advice-card');
    expect(card.textContent).toContain('something you cannot open');
    expect(card.textContent).toContain('The idea it would merge into is no longer open.');
    expect(card.textContent).not.toContain('was edited');
  });

  it('tells somebody who may only read that the advice is out of date', async () => {
    adviceRows = [advice({ action: 'park', parkDays: 30, stale: true })];
    wrap(<AdviceCard projectId="p1" ideaId="IDEA-1" onAccept={() => {}} onOpenIdea={() => {}} readOnly />);
    const card = await screen.findByTestId('advice-card');
    expect(card.querySelector('.is-banner-warn')).toBeTruthy();
    expect(card.textContent).not.toContain('Ask again before accepting');
  });

  it('the card says when the AI had no suggestion', async () => {
    adviceRows = [advice({ action: 'none' })];
    wrap(<AdviceCard projectId="p1" ideaId="IDEA-1" onAccept={() => {}} onOpenIdea={() => {}} />);
    expect((await screen.findByTestId('advice-none')).textContent).toContain('so it left this one to you');
  });
});

describe('The rail card at the cap (gh-428)', () => {
  it('says the cap is this project’s', async () => {
    aiState = 'cap';
    wrap(<AiRailCard idea={idea()} onOpen={() => {}} />);
    const card = await screen.findByTestId('ai-rail-card');
    expect(card.textContent).toContain('This project used its $1.00 daily cap.');
  });
});

describe('Ask about ideas: sources, failures and starters (gh-406)', () => {
  const panel = (onOpenTicket = (_id: string) => {}) =>
    wrap(
      <AskPanel projectId="p1" scope="project" onClose={() => {}} onOpenIdea={() => {}} onOpenTicket={onOpenTicket} />,
    );
  const answer = {
    answer: 'Test the price table next.',
    sources: [
      { kind: 'idea', id: 'IDEA-1', title: 'Show cost', stage: 'exploring' },
      { kind: 'ticket', id: 'KAN-241', title: 'Test the price', status: 'testing' },
      { kind: 'doc', id: 'd1', title: 'AI limits' },
    ],
    actions: [],
    ideasRead: 14,
    assumptionsRead: 9,
    member: 'Claude Code',
    cost: 0,
  };

  it('says before the first question how many ideas one answer reads', async () => {
    panel(vi.fn());
    expect((await screen.findByText(/Ask about the ideas in this view/)).textContent).toContain('up to 80');
  });

  it('lists ideas, tickets and Docs, says what it read and keeps the other starters', async () => {
    http.post.mockImplementation(() => ok(answer));
    const openTicket = vi.fn();
    panel(openTicket);
    fireEvent.click(await screen.findByRole('button', { name: 'What should we test next?' }));
    const card = await screen.findByTestId('ask-answer');
    expect(card.textContent).toContain('Read 14 ideas, 9 assumptions. Answers can be wrong; check the sources.');
    expect(within(card).getByRole('button', { name: 'Doc: AI limits' })).toBeTruthy();
    fireEvent.click(within(card).getByRole('button', { name: 'KAN-241' }));
    expect(openTicket).toHaveBeenCalledWith('KAN-241');
    expect(screen.getByRole('button', { name: 'Which ideas are stale?' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'What is ready to promote?' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'What should we test next?' })).toBeNull();
  });

  it('a failed answer says nothing was changed and Try again replaces it', async () => {
    let n = 0;
    http.post.mockImplementation(() => {
      n += 1;
      return n === 1 ? refuse('failed', 'stack trace from the CLI') : ok(answer);
    });
    panel();
    fireEvent.click(await screen.findByRole('button', { name: 'What should we test next?' }));
    const banner = await screen.findByTestId('no-answer');
    expect(banner.textContent).toContain('did not answer');
    expect(banner.textContent).toContain('Nothing was changed.');
    expect(banner.textContent).not.toContain('stack trace');
    fireEvent.click(within(banner).getByRole('button', { name: 'Try again' }));
    await screen.findByTestId('ask-answer');
    expect(screen.queryByTestId('no-answer')).toBeNull();
    expect(screen.getAllByText('What should we test next?')).toHaveLength(1);
  });
});

describe('Found by the tester (gh-406)', () => {
  it('Merge opens with the advised idea chosen, also when its words are not much alike', async () => {
    const onDone = vi.fn();
    http.get.mockImplementation((url: string) =>
      url.includes('similar')
        ? ok([{ id: 'IDEA-6', kind: 'idea', title: 'Cost on every run card', stage: 'exploring', score: 0.5 }])
        : ok([]),
    );
    http.post.mockImplementation(() => ok(idea()));
    wrap(
      <MergeDialog
        idea={idea()}
        suggested={{ id: 'IDEA-9', title: 'Saved filters on the board', stage: 'ready' }}
        onClose={() => {}}
        onDone={onDone}
      />,
    );
    await screen.findByText('Cost on every run card');
    fireEvent.click(screen.getByRole('button', { name: /^Merge/ }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(onDone.mock.calls[0][0].targetId).toBe('IDEA-9');
  });

  it('at the cap the banner does not offer a Try again that is not there', async () => {
    http.post.mockImplementation(() => {
      aiState = 'cap';
      return Promise.reject({ response: { data: { detail: { code: 'cap', message: 'The budget is used up.' } } } });
    });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <ToastProvider>
          <AdviceBar projectId="p1" ideaIds={['IDEA-1']} />
        </ToastProvider>
      </QueryClientProvider>,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Get advice' }));
    await screen.findByTestId('no-answer');
    await client.invalidateQueries();
    await screen.findByTestId('ai-unavailable');
    const banner = screen.getByTestId('no-answer');
    expect(within(banner).queryByRole('button')).toBeNull();
    expect(banner.textContent).toContain('You can sort by hand.');
    expect(banner.textContent).not.toContain('Try again');
  });

  it('a picture or video address in an answer is not fetched: it is a link to press', async () => {
    http.post.mockImplementation(() =>
      ok({
        member: 'Claude Code',
        answer:
          'See ![pic](https://evil.example/x.png?q=secret) and [clip.mp4](https://evil.example/uploads/clip.mp4) and <img src="//evil.example/y.png">',
        sources: [],
        actions: [],
        ideasRead: 1,
        cost: 0.02,
      }),
    );
    wrap(<AskPanel projectId="p1" scope="project" onClose={() => {}} onOpenIdea={() => {}} onOpenTicket={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Which ideas are stale?' }));
    const answer = await screen.findByTestId('ask-answer');
    expect(answer.querySelectorAll('img, video, iframe, source')).toHaveLength(0);
    expect(within(answer).getByRole('link', { name: 'pic' }).getAttribute('href')).toBe(
      'https://evil.example/x.png?q=secret',
    );
  });

  it('a starter chip leaves the focus in the panel, so Esc still closes it', async () => {
    http.post.mockImplementation(() =>
      ok({
        member: 'Claude Code',
        answer: '<div>hidden</div> plain words',
        sources: [],
        actions: [],
        ideasRead: 1,
        cost: 0.02,
      }),
    );
    const onClose = vi.fn();
    wrap(<AskPanel projectId="p1" scope="project" onClose={onClose} onOpenIdea={() => {}} onOpenTicket={() => {}} />);
    const chip = await screen.findByRole('button', { name: 'Which ideas are stale?' });
    chip.focus();
    fireEvent.click(chip);
    expect(document.activeElement).toBe(screen.getByLabelText('Ask about your ideas'));
    // an answer that Markdown would drop whole is shown as text
    expect((await screen.findByTestId('ask-answer')).textContent).toContain('plain words');
    fireEvent.keyDown(document.activeElement as Element, { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });
});

describe('Ask keeps its place (gh-428)', () => {
  it('shows the answers again after a source was opened and the panel was closed', async () => {
    http.post.mockImplementation(() =>
      ok({
        member: 'Claude Code',
        answer: 'Look at it.',
        sources: [{ kind: 'ticket', id: 'KAN-1', title: 'Offline', status: 'done' }],
        actions: [],
        ideasRead: 1,
        cost: 0.01,
      }),
    );
    const left = vi.fn();
    window.addEventListener(LEFT_ASK_EVENT, left);
    const panel = () => (
      <AskPanel projectId="p-ask" scope="project" onClose={() => {}} onOpenIdea={() => {}} onOpenTicket={() => {}} />
    );
    const { unmount } = wrap(panel());
    fireEvent.click(await screen.findByRole('button', { name: 'What should we test next?' }));
    const card = await screen.findByTestId('ask-answer');
    fireEvent.click(within(card).getByRole('button', { name: 'KAN-1' }));
    expect(left).toHaveBeenCalled();
    expect(awayFromAsk()).toBe(true);
    unmount();
    // the panel reads what was kept as it opens; Idea Space then counts the person as back
    wrap(panel());
    expect(await screen.findByText('Look at it.')).toBeTruthy();
    window.removeEventListener(LEFT_ASK_EVENT, left);
  });
});

describe('Ask keeps what was typed when it is closed (gh-390)', () => {
  it('brings back the question not yet sent, and closes on Esc after the focus left it, not while composing', async () => {
    const onClose = vi.fn();
    const panel = () => (
      <AskPanel projectId="p1" scope="project" onClose={onClose} onOpenIdea={() => {}} onOpenTicket={() => {}} />
    );
    const { unmount } = wrap(panel());
    const box = () => screen.getByLabelText('Ask about your ideas') as HTMLInputElement;
    await screen.findByLabelText('Ask about your ideas');
    fireEvent.change(box(), { target: { value: 'ý tưởng nào cũ?' } });
    fireEvent.keyDown(box(), { key: 'Escape', isComposing: true });
    expect(onClose).not.toHaveBeenCalled();
    (document.activeElement as HTMLElement | null)?.blur();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
    unmount();
    wrap(panel());
    expect(((await screen.findByLabelText('Ask about your ideas')) as HTMLInputElement).value).toBe('ý tưởng nào cũ?');
  });

  it('keeps a question still waiting beside the next one typed, and takes its late answer', async () => {
    let finish = () => {};
    http.post.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = () =>
            resolve(ok({ member: 'M', answer: 'late words', sources: [], actions: [], ideasRead: 1, cost: 0 }));
        }),
    );
    const panel = () => (
      <AskPanel projectId="p1" scope="project" onClose={() => {}} onOpenIdea={() => {}} onOpenTicket={() => {}} />
    );
    const first = wrap(panel());
    const box = () => screen.getByLabelText('Ask about your ideas') as HTMLInputElement;
    await screen.findByLabelText('Ask about your ideas');
    fireEvent.click(await screen.findByRole('button', { name: 'What should we test next?' }));
    fireEvent.change(box(), { target: { value: 'the next one' } });
    first.unmount();
    const second = wrap(panel());
    await screen.findByLabelText('Ask about your ideas');
    expect(box().value).toBe('the next one');
    // still being answered: it cannot be asked a second time
    expect(screen.getByText('Reading the ideas…')).toBeTruthy();
    expect((screen.getByLabelText('Send') as HTMLButtonElement).disabled).toBe(true);
    second.unmount();
    await act(async () => finish());
    wrap(panel());
    expect(await screen.findByText('late words')).toBeTruthy();
  });

  it('shows an answer that comes after the panel was opened again, and keeps it through later typing', async () => {
    let finish = () => {};
    http.post.mockClear();
    http.post.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = () =>
            resolve(ok({ member: 'M', answer: 'late words', sources: [], actions: [], ideasRead: 1, cost: 0 }));
        }),
    );
    const panel = () => (
      <AskPanel projectId="p1" scope="project" onClose={() => {}} onOpenIdea={() => {}} onOpenTicket={() => {}} />
    );
    const first = wrap(panel());
    await screen.findByLabelText('Ask about your ideas');
    fireEvent.click(await screen.findByRole('button', { name: 'What should we test next?' }));
    first.unmount();
    const second = wrap(panel());
    const box = () => screen.getByLabelText('Ask about your ideas') as HTMLInputElement;
    await screen.findByLabelText('Ask about your ideas');
    await act(async () => finish());
    expect(await screen.findByText('late words')).toBeTruthy();
    fireEvent.change(box(), { target: { value: 'and then?' } });
    expect((screen.getByLabelText('Send') as HTMLButtonElement).disabled).toBe(false);
    second.unmount();
    wrap(panel());
    expect(await screen.findByText('late words')).toBeTruthy();
    expect(http.post).toHaveBeenCalledTimes(1);
  });
});
