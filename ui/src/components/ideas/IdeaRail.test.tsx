// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { IdeaForTicket } from '../../types/idea';
import { ToastProvider } from '../Toast';
import { IdeaLinksProvider } from './ideaLinks';
import { IdeaRail } from './IdeaRail';

const state = vi.hoisted(() => ({
  idea: null as unknown,
  create: vi.fn(async () => ({ ticket: { id: 'KAN-9' } })),
}));

vi.mock('../../api/ideas', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../api/ideas')>()),
  useIdeaForTicket: () => ({ data: { fromIdea: state.idea, tests: null } }),
  useCreateTestTicket: () => ({ mutateAsync: state.create, isPending: false }),
}));

afterEach(() => {
  cleanup();
  state.create.mockClear();
});

type FromIdea = NonNullable<IdeaForTicket['fromIdea']>;

const FULL: FromIdea = {
  id: 'IDEA-14',
  title: 'Show cost on every AI run card',
  stage: 'building',
  demand: '4 people want this',
  votes: 4,
  canEdit: true,
  assumptionsTotal: 4,
  assumptionsChecked: 2,
  checkedFirst: 2,
  confirmed: [],
  logCount: 4,
  outcome: null,
  open: [],
  toCheck: [
    {
      assumptionId: 'a1',
      text: 'People choose a model by price',
      status: 'testing',
      checklistItemId: 's1',
      test: { id: 'KANB-41', status: 'in-progress', projectId: 'p2' },
    },
    { assumptionId: 'a2', text: 'The price table stays', status: 'untested', checklistItemId: 's2', test: null },
  ],
  attachments: [
    { kind: 'sketch', title: 'Run card with cost', ref: 'sketch:sk_0a1b2c3d' },
    { kind: 'picture', title: 'run-cost-sheet.png', ref: '/uploads/sheet.png' },
  ],
};

function renderRail(idea: FromIdea, done: boolean[] = [false, false]) {
  state.idea = idea;
  const links = { openIdea: vi.fn(), openTicket: vi.fn() };
  const toggle = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ToastProvider>
        <IdeaLinksProvider value={links}>
          <IdeaRail
            ticket={{
              id: 'KAN-251',
              fromIdeaId: 'IDEA-14',
              subTasks: done.map((d, i) => ({ id: `s${i + 1}`, text: '', done: d })),
            }}
            onToggle={toggle}
          />
        </IdeaLinksProvider>
      </ToastProvider>
    </QueryClientProvider>,
  );
  return { ...links, toggle };
}

describe('IdeaRail', () => {
  it('says where the ticket came from and links into the idea', () => {
    const { openIdea } = renderRail(FULL);
    const card = screen.getByTestId('started-as-idea');
    expect(card.textContent).toContain('4 people wanted this · 2 of 4 assumptions checked first');
    fireEvent.click(within(card).getByRole('button', { name: 'Open the idea' }));
    fireEvent.click(within(card).getByRole('button', { name: 'Idea log (4)' }));
    fireEvent.click(within(card).getByRole('button', { name: 'Idea activity' }));
    expect(openIdea.mock.calls).toEqual([
      ['IDEA-14', undefined],
      ['IDEA-14', 'log'],
      ['IDEA-14', 'activity'],
    ]);
  });

  it('says what is checked now once more is checked than when the ticket was made', () => {
    renderRail({ ...FULL, assumptionsChecked: 3 });
    const card = screen.getByTestId('started-as-idea');
    expect(card.textContent).toContain('3 of 4 assumptions checked');
    expect(card.textContent).not.toContain('checked first');
  });

  it('counts the ticked checklist items, ticks one and opens a test of another project', () => {
    const { toggle, openTicket } = renderRail(FULL, [true, false]);
    const card = screen.getByTestId('to-check');
    expect(card.textContent).toContain('1 of 2');
    expect(card.textContent).toContain('Test KANB-41 · In progress');
    fireEvent.click(within(card).getByRole('checkbox', { name: 'The price table stays' }));
    expect(toggle).toHaveBeenCalledWith('s2');
    fireEvent.click(within(card).getByRole('button', { name: 'KANB-41' }));
    expect(openTicket).toHaveBeenCalledWith('KANB-41');
  });

  it('creates the missing test ticket once, and not for someone who may only read', async () => {
    renderRail(FULL);
    const create = screen.getByRole('button', { name: 'Create a test ticket' });
    fireEvent.click(create);
    fireEvent.click(create);
    await waitFor(() => expect(screen.getByText('Created KAN-9')).toBeTruthy());
    expect(state.create.mock.calls).toEqual([[{ id: 'IDEA-14', assumptionId: 'a2' }]]);

    cleanup();
    renderRail({ ...FULL, canEdit: false });
    expect(screen.queryByRole('button', { name: 'Create a test ticket' })).toBeNull();
  });

  it('lists the drawings and pictures with their kind', () => {
    renderRail(FULL);
    const card = screen.getByTestId('idea-attachments');
    expect(
      within(card)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Run card with costSketch', 'run-cost-sheet.pngPicture']);
  });

  it('leaves out a card with nothing to say', () => {
    renderRail({ ...FULL, votes: 0, assumptionsTotal: 0, toCheck: [], attachments: [] });
    expect(screen.getByTestId('started-as-idea').textContent).not.toContain('0 of 0');
    expect(screen.queryByTestId('to-check')).toBeNull();
    expect(screen.queryByTestId('idea-attachments')).toBeNull();
  });
});
