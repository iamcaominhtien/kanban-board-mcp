// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../api/client', () => ({ client: { get: vi.fn(), post: vi.fn() } }));

import { hhmm } from '../aiUi';
import { question } from './fixtures';
import { isCardedNote, ThreadQuestion } from './ThreadQuestion';

afterEach(cleanup);

describe('a question among the comments', () => {
  it('is an entry of its own: who, AI, the time and the card', () => {
    const q = question();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ThreadQuestion question={q} readAt={0} />
      </QueryClientProvider>,
    );
    const entry = screen.getByTestId('comment-question');
    expect(entry.textContent).toContain('Frontend team');
    expect(entry.textContent).toContain('AI');
    expect(entry.textContent).toContain(hhmm(q.askedAt));
    expect(screen.getByRole('article', { name: 'PM, Frontend team asks' })).toBeTruthy();
  });

  it('shows an AI from outside as it looks everywhere else: its own avatar and badge', () => {
    const q = question({ asker: { kind: 'outside', label: 'Claude Code 2' }, runId: null });
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ThreadQuestion question={q} readAt={0} />
      </QueryClientProvider>,
    );
    const entry = screen.getByTestId('comment-question');
    // one avatar in the entry's head, one in the card's, both of the outside kind
    expect(entry.querySelectorAll('[data-testid="outside-avatar"]')).toHaveLength(2);
    expect(entry.textContent).toContain('Claude Code 2');
  });

  it('takes the place of the board’s note of it, and only of that note', () => {
    const rows = [question()];
    // as the API gives the note: `kind` and `run_id` on the comment itself
    const note = (at: string, runId = 'r1', kind = 'question') => ({ at, kind, runId });
    expect(isCardedNote(note('2026-11-05T14:18:02Z'), rows)).toBe(true);
    // an earlier note of the same run is from before questions had rows
    expect(isCardedNote(note('2026-11-05T09:00:00Z'), rows)).toBe(false);
    expect(isCardedNote(note('2026-11-05T14:18:02Z', 'r2'), rows)).toBe(false);
    expect(isCardedNote(note('2026-11-05T14:18:02Z', 'r1', 'summary'), rows)).toBe(false);
    expect(isCardedNote({ at: '2026-11-05T14:18:02Z' }, rows)).toBe(false);
  });
});
