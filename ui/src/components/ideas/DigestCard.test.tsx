// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const http = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() }));
vi.mock('../../api/client', () => ({ client: http }));

import type { DigestItem, IdeaAiStatus, IdeaDigest } from '../../api/ideaAi';
import { ToastProvider } from '../Toast';
import { DigestCard } from './DigestCard';

const ok = (data: unknown) => Promise.resolve({ data });

const idea = (id: string, title: string) => ({ type: 'idea' as const, id, title });
const STALE: DigestItem = {
  kind: 'stale',
  ideaIds: ['IDEA-7', 'IDEA-8'],
  text: '2 ideas are stale (no change for 30 days or more): Weekly digest of stale tickets, Gamified onboarding.',
  targets: [idea('IDEA-7', 'Weekly digest of stale tickets'), idea('IDEA-8', 'Gamified onboarding')],
};
const TEST: DigestItem = {
  kind: 'tests',
  ideaIds: [],
  text: '1 test has no owner: KAN-243.',
  targets: [{ type: 'ticket', id: 'KAN-243', title: 'Ask five users' }],
};
const PARKED: DigestItem = {
  kind: 'parked',
  ideaIds: ['IDEA-9'],
  text: '1 parked idea is due: Voice notes on tickets.',
  targets: [idea('IDEA-9', 'Voice notes on tickets')],
};

const written = (over: Partial<IdeaDigest> = {}): IdeaDigest => ({
  id: 'd1',
  projectId: 'p1',
  text: '**Weekly digest** · read 14 ideas\n\n- 2 ideas are stale\n- 1 test',
  items: [STALE, TEST, PARKED],
  ai: false,
  cost: 0,
  ideasRead: 14,
  createdAt: new Date().toISOString(),
  ...over,
});

let state: IdeaAiStatus['state'];
let grooming: boolean;
let digest: IdeaDigest | null;
let role: 'admin' | 'member' | 'viewer';
const open = { inbox: vi.fn(), idea: vi.fn(), ticket: vi.fn() };

const status = () => ({ state, message: '', settings: { enabled: state !== 'off', weeklyGrooming: grooming } });

function show(place: 'home' | 'inbox' = 'home') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <DigestCard
          projectId="p1"
          place={place}
          onOpenInbox={open.inbox}
          onOpenIdea={open.idea}
          onOpenTicket={open.ticket}
        />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

/** The card stays away once what it needs is loaded. */
async function noCard() {
  await waitFor(() => expect(http.get.mock.calls.map((c) => c[0])).toContain('/api/idea-ai/digest'));
  await new Promise((r) => setTimeout(r, 20));
  expect(screen.queryByTestId('digest-card')).toBeNull();
}

beforeEach(() => {
  state = 'on';
  grooming = true;
  digest = written();
  role = 'admin';
  localStorage.setItem('kanbanActor', 'An Nguyen');
  http.get.mockImplementation((url: string) => {
    if (url === '/api/idea-ai/status') return ok(status());
    if (url === '/api/idea-ai/digest') return ok(digest);
    return ok([{ id: 'm1', name: 'An Nguyen', role, kind: 'human' }]);
  });
  http.put.mockImplementation((_url: string, patch: { weeklyGrooming: boolean }) => {
    grooming = patch.weeklyGrooming;
    return ok(status());
  });
  http.post.mockImplementation(() => ok(written({ id: 'd2', ideasRead: 15 })));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.resetAllMocks();
});

describe('DigestCard', () => {
  it('shows each finding with its count in bold and says it cost nothing', async () => {
    show();
    const card = await screen.findByTestId('digest-card');
    expect(card.textContent).toMatch(/Weekly digest\S*\w+day \d{1,2}:\d\d · no AI cost · read 14 ideas/);
    expect([...card.querySelectorAll('.is-digest-row b')].map((b) => b.textContent)).toEqual([
      '2 ideas',
      '1 test',
      '1 parked idea',
    ]);
    expect(card.textContent).toContain('Hide closes it; Write it now makes a new one.');
  });

  it('opens the one thing a finding is about, or the list of several', async () => {
    show();
    const [stale, test] = await screen.findAllByRole('button', { name: 'Review' });
    fireEvent.click(test);
    expect(open.ticket).toHaveBeenCalledWith('KAN-243');
    fireEvent.click(stale);
    expect(open.idea).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Gamified onboarding' }));
    expect(open.idea).toHaveBeenCalledWith('IDEA-8');
    fireEvent.click(screen.getByRole('button', { name: 'Open Inbox' }));
    expect(open.inbox).toHaveBeenCalledWith('IDEA-9');
  });

  it('keeps a list unfolded after going away and back', async () => {
    const first = show();
    const [stale] = await screen.findAllByRole('button', { name: 'Review' });
    // another test of this file may have left it unfolded
    if (!screen.queryByRole('button', { name: 'Gamified onboarding' })) fireEvent.click(stale);
    expect(screen.getByRole('button', { name: 'Gamified onboarding' })).toBeTruthy();
    first.unmount();
    show();
    expect(await screen.findByRole('button', { name: 'Gamified onboarding' })).toBeTruthy();
  });

  it('shows the sentence the AI added, marked, with what it cost', async () => {
    digest = written({ ai: true, cost: 0.02, text: `${written().text}\n\nMerge the two cost ideas first.` });
    show();
    await screen.findByText('Merge the two cost ideas first.');
    expect(screen.getByTestId('digest-card').textContent).toContain('$0.02');
  });

  it('stays closed after Hide, also when the page is loaded again', async () => {
    const first = show();
    fireEvent.click(await screen.findByRole('button', { name: 'Hide' }));
    expect(screen.queryByTestId('digest-card')).toBeNull();
    first.unmount();
    show('inbox');
    await screen.findByText('Weekly grooming is on.');
    expect(screen.queryByText(/ideas are stale/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Write it now' }));
    await screen.findByText(/read 15 ideas/);
  });

  it('offers to turn weekly grooming on in the Inbox and shows nothing on the list', async () => {
    grooming = false;
    digest = null;
    const home = show('home');
    await noCard();
    home.unmount();
    show('inbox');
    await screen.findByText('Weekly grooming is off.');
    fireEvent.click(screen.getByRole('button', { name: 'Turn on' }));
    await screen.findByText('Weekly grooming is on.');
    expect(http.put.mock.calls[0][1]).toEqual({ weeklyGrooming: true });
    // the keyboard goes on from the button in its place
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Write it now' }));
  });

  it('does not offer it to somebody who may not change the settings', async () => {
    grooming = false;
    digest = null;
    role = 'member';
    show('inbox');
    await noCard();
  });

  it('is not there when AI help is off', async () => {
    state = 'off';
    show('inbox');
    await noCard();
  });

  it('still shows the findings when AI help is at its cap or not set up', async () => {
    state = 'cap';
    show();
    expect(await screen.findByText(/no AI cost/)).toBeTruthy();
  });

  it('says that a new one is being written', async () => {
    http.post.mockImplementation(() => new Promise(() => undefined));
    show();
    const write = await screen.findByRole('button', { name: 'Write it now' });
    write.focus();
    fireEvent.click(write);
    await waitFor(() =>
      expect(screen.getByTestId('digest-card').textContent).toContain('closes it; a new one is being written.'),
    );
    // the keyboard stays on it, and a second press writes no second one
    expect(document.activeElement).toBe(write);
    fireEvent.click(write);
    expect(http.post).toHaveBeenCalledTimes(1);
  });

  it('says when nothing needs attention, and leaves out an old digest', async () => {
    digest = written({ items: [], ideasRead: 0 });
    const now = show();
    await screen.findByText('Nothing needs attention this week.');
    expect(screen.getByTestId('digest-card').textContent).not.toContain('0 ideas');
    now.unmount();
    digest = written({ createdAt: new Date(Date.now() - 9 * 86400000).toISOString() });
    show();
    await noCard();
  });
});
