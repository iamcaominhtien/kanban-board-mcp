// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const http = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() }));
vi.mock('../../api/client', () => ({ client: http }));

import { keptKey, type IdeaAdvice, type IdeaAiStatus } from '../../api/ideaAi';
import type { Idea } from '../../types/idea';
import { ToastProvider } from '../Toast';
import { AdviceBar, AskPanel, RowAdvice } from './IdeaAiExtras';
import { failureText, ShapePanel } from './IdeaAiPanel';

import { IdeaSpaceSettings } from './IdeaSpaceSettings';
import { KeepDialog } from './TriageDialogs';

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
    wrap(
      <AdviceBar
        projectId="p1"
        ideaIds={['IDEA-1', 'IDEA-2', 'IDEA-3', 'IDEA-4']}
        titles={{ 'IDEA-1': 'Cost on the card', 'IDEA-2': 'Voice notes' }}
      />,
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
    wrap(<AskPanel projectId="p1" scope="project" onClose={() => {}} onOpenIdea={onOpenIdea} />);
    fireEvent.click(await screen.findByRole('button', { name: 'What should we test next?' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Open the idea' }));
    expect(onOpenIdea).toHaveBeenCalledWith('IDEA-1');
    fireEvent.click(screen.getByRole('button', { name: 'Create test ticket' }));
    const dialog = screen.getByRole('dialog', { name: 'Create a test ticket' });
    expect((within(dialog).getByLabelText('Title') as HTMLInputElement).value).toBe('Test: price table');
    expect(http.post.mock.calls.some((c) => String(c[0]).includes('test-ticket'))).toBe(false);
    fireEvent.click(within(dialog).getByTestId('create-test-confirm'));
    await waitFor(() =>
      expect(http.post).toHaveBeenCalledWith('/api/idea-tickets/IDEA-1/assumption-records/as1/test-ticket', {
        title: 'Test: price table',
        assignee: undefined,
      }),
    );
  });

  it('an answer from before has no action buttons', async () => {
    http.post.mockImplementation(() =>
      ok({ answer: 'Nothing to add.', sources: [], ideasRead: 1, member: 'Claude Code', cost: 0 }),
    );
    wrap(<AskPanel projectId="p1" scope="project" onClose={() => {}} onOpenIdea={() => {}} />);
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
    expect(screen.getByTestId('shape-reading').textContent).toContain('related Docs and tickets');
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
    expect(screen.getByTestId('shape-reading').textContent).not.toContain('related Docs and tickets');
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
    await screen.findByText('Idea AI did not answer.');
    await ask('second');
    await screen.findByText('answer to second');
    // trying the first one again does not send what was said after it
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByText('answer to first');
    expect(sent()[2]).toEqual([]);

    docs = false;
    await qc.invalidateQueries();
    await waitFor(() => expect(screen.getByTestId('shape-reading').textContent).not.toContain('Docs and tickets'));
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
