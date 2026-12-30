// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ActivitySection } from './ActivitySection';
import type { Member } from '../types';

afterEach(cleanup);

describe('a change Board AI made or suggested', () => {
  it('says who suggested it and why', () => {
    render(
      <ActivitySection
        ticketId="KAN-162"
        entries={[
          {
            at: new Date().toISOString(),
            field: 'priority',
            from: 'medium',
            to: 'high',
            actor: 'An Nguyen',
            suggestedBy: 'Board AI',
            reason: 'It is due on Friday and two tickets wait for it.',
          },
        ]}
      />,
    );
    expect(screen.getByText('It is due on Friday and two tickets wait for it.')).toBeTruthy();
    expect(document.body.textContent).toContain(
      'An Nguyen, suggested by Board AI: the priority is High, it was Medium',
    );
    expect(document.body.textContent).not.toContain('(suggested by Board AI)');
  });

  const reason = 'Nobody had started it.';
  const why = { reason, suggestedBy: 'Board AI' };
  it.each([
    [
      { field: 'due_date', from: '2026-10-12', to: '2026-10-16', ...why },
      'You, suggested by Board AI: due on 16 October, it was 12 October',
    ],
    [
      { field: 'due_date', from: null, to: '2026-10-16', ...why },
      'You, suggested by Board AI: due on 16 October, it had no date',
    ],
    [
      { field: 'status', from: 'backlog', to: 'todo', ...why },
      'You, suggested by Board AI: the status is To do, it was Backlog',
    ],
    [
      { field: 'assignee', from: null, to: 'm1', ...why },
      'You, suggested by Board AI: it is with Ha My, it was with nobody',
    ],
    [{ field: 'tags', from: null, to: ['export'], reason, actor: 'Board AI' }, 'Board AI added the tag “export”'],
    [
      { field: 'priority', from: 'medium', to: 'high', reason, actor: 'Board AI' },
      'Board AI made the priority High, it was Medium',
    ],
    [
      { field: 'priority', from: 'high', to: 'medium', putBack: true },
      'You put it back: the priority is Medium again, not High',
    ],
    [
      { field: 'due_date', from: '2026-10-16', to: '2026-10-12', putBack: true },
      'You put it back: due on 12 October again, not 16 October',
    ],
    [
      { field: 'status', from: 'todo', to: 'backlog', putBack: true },
      'You put it back: the status is Backlog again, not To do',
    ],
    [{ field: 'assignee', from: 'm1', to: null, putBack: true }, 'You put it back: it is with nobody again, not Ha My'],
    [
      { field: 'tags', from: ['server', 'export'], to: ['server'], putBack: true },
      'You put it back: the tag “export” is gone',
    ],
    [{ field: 'comment', from: 'Who takes it?', to: null, putBack: true }, 'You put it back: the comment is gone'],
    [{ field: 'link', from: 'relates_to KAN-2', to: null, putBack: true }, 'You put it back: the link is gone'],
    [
      { field: 'acceptance_criterion', from: 'Select several tickets.', to: null, putBack: true },
      'You put it back: the criterion “Select several tickets.” is gone',
    ],
  ])('writes %o as a sentence', (entry, sentence) => {
    const members = [{ id: 'm1', name: 'Ha My' }] as unknown as Member[];
    render(
      <ActivitySection
        ticketId="KAN-162"
        members={members}
        entries={[{ at: new Date().toISOString(), actor: 'user', ...entry }]}
      />,
    );
    expect(document.body.textContent).toContain(sentence);
  });
});

describe('the lines of a check-in', () => {
  const show = (to: string, actor: string) =>
    render(
      <ActivitySection
        ticketId="KAN-162"
        entries={[
          { at: new Date().toISOString(), field: 'checkin', from: 'Frontend team', to, ref: 'bc_0123abcd', actor },
        ]}
      />,
    );

  it.each([
    ['asked', 'Board AI', 'Board AI asked the Frontend team how it goes'],
    ['asked', 'An Nguyen', 'An Nguyen asked the Frontend team how it goes'],
    ['asked', 'user', 'You asked the Frontend team how it goes'],
    ['answered', 'Frontend team', 'The Frontend team answered Board AI'],
    ['answered_person', 'Frontend team', 'The Frontend team answered you'],
    ['no_answer', 'Board AI', 'The Frontend team did not answer for 15 minutes'],
    ['status', 'Frontend team', 'The Frontend team wrote how it goes'],
    ['restarted', 'An Nguyen', 'An Nguyen said yes: the Frontend team goes on'],
    ['restarted', 'user', 'You said yes: the Frontend team goes on'],
  ])('says %s by %s as a sentence, without the id of the check-in', (to, actor, words) => {
    show(to, actor);
    expect(document.body.textContent).toContain(words);
    expect(document.body.textContent).not.toContain('bc_0123abcd');
  });
});
