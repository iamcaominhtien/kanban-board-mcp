// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() }));
vi.mock('../../api/client', async (original) => ({
  ...(await original<typeof import('../../api/client')>()),
  client: http,
}));

import type { SimilarItem } from '../../types/idea';
import { ToastProvider } from '../Toast';
import { Triage } from './Triage';

const row = (over: object = {}) => ({
  id: 'IDEA-1',
  projectId: 'p1',
  title: 'Cost before the run',
  description: '> Every run stops at the cap.',
  body: '> Every run stops at the cap.',
  stage: 'inbox',
  source: 'doc',
  sourceRef: { id: 'd1', label: 'AI limits', quote: 'Every run stops at the cap.' },
  tags: [],
  voters: [],
  votes: 0,
  assumptions: [],
  activityTrail: [],
  readiness: { state: 'not_started', total: 0, validated: 0, testing: 0, untested: 0, disproved: 0 },
  createdBy: 'An',
  canEdit: true,
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
  ...over,
});

function show(similar: Partial<SimilarItem>[], over: object = {}) {
  http.get.mockImplementation(async (url: string, o?: { params?: { kinds?: string[] } }) => {
    if (url.endsWith('/space')) return { data: [row(over)] };
    if (url.endsWith('/similar')) return { data: similar.filter((m) => o?.params?.kinds?.includes(m.kind!)) };
    if (url === '/projects') return { data: [{ id: 'p1', name: 'Kanban Board', prefix: 'KAN' }] };
    return { data: url.endsWith('/tag-suggestions') ? [] : undefined };
  });
  const none = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ToastProvider>
        <Triage
          scope="all"
          projectId={undefined}
          onOpenIdea={none}
          onOpenTicket={none}
          onPromote={none}
          onBack={none}
          onOpenSettings={none}
          switcher={null}
        />
      </ToastProvider>
    </QueryClientProvider>,
  );
}
const button = (name: string) => screen.findByRole('button', { name });

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  http.post.mockResolvedValue({ data: row({ stage: 'exploring' }) });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('Triage: where the text is from and what already exists (gh-400)', () => {
  it('leads back to the place in the Doc and marks the idea that looks like another one', async () => {
    const asked = vi.fn();
    window.addEventListener('kanban:open-idea-source', asked);
    show([], { similar: true });
    fireEvent.click(await button('Go to the place in the Doc'));
    window.removeEventListener('kanban:open-idea-source', asked);
    expect(asked).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Similar')).toBeTruthy();
    expect(http.get.mock.calls.find(([url]) => url.endsWith('/space'))?.[1].params).toMatchObject({ similar: true });
  });

  it('shows a picture, not its Markdown', async () => {
    show([], { source: 'picture', sourceRef: {}, body: 'Broken.\n\n![shot.png](/uploads/a.png)' });
    expect(await screen.findByAltText('shot.png')).toBeTruthy();
    expect(screen.queryByText(/!\[/)).toBeNull();
  });

  it('shows a formatted page as text, without the marks it is stored with', async () => {
    show([], { source: 'you', sourceRef: {}, body: '<!-- align=center -->\nWater is H<sub>2</sub>O' });
    expect((await screen.findByText('2')).tagName).toBe('SUB');
    expect(screen.getByTestId('focus-body').textContent?.trim()).toBe('Water is H2O');
  });

  it('hides a comment and nothing of the words beside it', async () => {
    show([], { source: 'you', sourceRef: {}, body: '<!-- first --> then <u>text</u> <!-- last --> end' });
    const body = await screen.findByTestId('focus-body');
    expect(body.textContent?.replace(/\s+/g, ' ').trim()).toBe('then text end');
  });

  it('hides a comment that runs over several lines', async () => {
    show([], { source: 'you', sourceRef: {}, body: 'Visible one\n\n<!-- secret1\nsecret2 -->\n\nVisible two' });
    const body = await screen.findByTestId('focus-body');
    expect(body.textContent).toContain('Visible two');
    for (const hidden of ['secret', '<!--', '-->']) expect(body.textContent).not.toContain(hidden);
  });

  it('reads a long text of comments in no time', async () => {
    const started = Date.now();
    show([], { source: 'you', sourceRef: {}, body: '<!-- a\n'.repeat(20000) });
    await screen.findByTestId('focus-body');
    expect(Date.now() - started).toBeLessThan(3000);
  });

  it('draws a callout and formulas, not the signs they are stored with', async () => {
    show([], {
      source: 'you',
      sourceRef: {},
      body: '> [!INFO] Watch out\n>\n> Budget is capped\n\nArea $x^2$\n\n$$\ny\n$$',
    });
    const body = await screen.findByTestId('focus-body');
    expect(body.textContent).toContain('Watch out');
    expect(body.textContent).toContain('Budget is capped');
    expect(body.textContent).not.toMatch(/\[!INFO\]|\$/);
    await waitFor(() => expect(body.querySelectorAll('.katex').length).toBeGreaterThan(1));
  });

  it('draws no link that runs a script', async () => {
    show([], { source: 'you', sourceRef: {}, body: '<u>a</u> [x](javascript:alert(1)) [y](https://a.com)' });
    const links = [...(await screen.findByTestId('focus-body')).querySelectorAll('a')].map((a) => a.href);
    expect(links).toEqual(['https://a.com/']);
  });

  it('shows an embed whose title is not text', async () => {
    const body =
      '&nbsp;\n\n<!-- block lines=1 hash=811c9dc5 {"type":"htmlEmbed","attrs":{"title":{"toString":1}}} -->\n\n<!-- /block -->';
    show([], { source: 'you', sourceRef: {}, body });
    expect((await screen.findByTestId('focus-body')).textContent).toBe('HTML embed (open the page to see it)');
  });

  it.each([
    '<!-- unclosed note\ncode text',
    'if a </b> then <title> x',
    'costs $5 or $10',
    'Path is $HOME/$USER and costs $5',
    '<span data-'.repeat(20000),
  ])('shows typed text as it is: %s', async (body) => {
    show([], { source: 'you', sourceRef: {}, body });
    expect(await screen.findByText((_, el) => el?.tagName === 'P' && el.textContent === body)).toBeTruthy();
  });

  it.each(['> ', ''])('shows what was added to a highlight, and the highlight once (%s)', async (mark) => {
    show([], { body: mark + 'Every run stops at the cap.\n\nAlso weekly.\n\n![shot.png](/uploads/a.png)' });
    expect(await screen.findByAltText('shot.png')).toBeTruthy();
    expect(screen.getByText('Also weekly.')).toBeTruthy();
    expect(screen.getAllByText(/Every run stops at the cap/)).toHaveLength(1);
  });

  it('shows how far the likely duplicate is, and the related Doc but not its own', async () => {
    show([
      {
        kind: 'idea',
        id: 'IDEA-6',
        title: 'Cost card',
        score: 0.83,
        stage: 'exploring',
        projectId: 'p1',
        votes: 4,
        assumptionsTotal: 4,
        assumptionsTested: 2,
      },
      { kind: 'doc', id: 'd1', title: 'AI limits', score: 0.9 },
      { kind: 'doc', id: 'd2', title: 'Token prices', score: 0.5 },
    ]);
    expect(await screen.findByText('Exploring · 2 of 4 assumptions tested · 4 people want it')).toBeTruthy();
    const doc = await screen.findByTestId('duplicate-doc');
    expect(doc.textContent).toContain('Token pricesDoc · 50% similar');
    expect(screen.queryByText('AI limits')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Merge into it' })).toBeNull();
  });

  it('offers to restore an archived match, not to merge into it', async () => {
    show([
      {
        kind: 'idea',
        id: 'IDEA-7',
        title: 'Cost card',
        score: 0.9,
        stage: 'archived',
        projectId: 'p1',
        archiveReason: 'not_now',
        archiveNote: 'wait for v5',
      },
    ]);
    expect(await screen.findByText('Archived: Not now. “wait for v5”')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Merge into it' })).toBeNull();
    fireEvent.click(await button('Restore it'));
    await waitFor(() => expect(http.post.mock.calls[0][0]).toMatch(/IDEA-7\/stage$/));
    expect(http.post.mock.calls[0][1]).toMatchObject({ to: 'exploring' });
  });
});
