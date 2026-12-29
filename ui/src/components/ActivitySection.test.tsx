// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ActivitySection } from './ActivitySection';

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
    expect(document.body.textContent).toContain('(suggested by Board AI)');
  });
});
