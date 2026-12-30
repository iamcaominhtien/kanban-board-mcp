// @vitest-environment jsdom
/** The states of design/detail/states.json for `rules.note.*`: a row of the bell. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { NotificationRow as Row } from '../../types/notifications';
import { NotificationRow } from './NotificationRow';

afterEach(cleanup);

const note = {
  id: 'n1',
  kind: 'morning_note',
  kindLabel: 'The morning note of a release',
  needs: false,
  projectId: 'p',
  title: 'Tuesday, 8:00, Frontend team',
  body: 'Release 5.12: 3 tickets joined last night.\nRelease 2.4: 1 ticket joined last night.',
  ticketId: 'KAN-1',
  targetKind: 'ticket',
  targetId: 'KAN-1',
  count: 1,
  items: [],
  actions: [],
  data: {
    late: true,
    blocks: [
      { release: 'KAN-1', team: 'Frontend team', lines: ['Release 5.12: 3 tickets joined last night.'] },
      { release: 'KAN-9', team: 'Backend team', lines: ['Release 2.4: 1 ticket joined last night.'] },
    ],
  },
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
} as unknown as Row;

it('two, late: one part for each release, the second under its team; a click opens the release', () => {
  const onAction = vi.fn().mockResolvedValue(true);
  render(<NotificationRow row={note} projects={new Map()} onAction={onAction} />);
  expect(screen.getByText('Tuesday, 8:00, Frontend team')).toBeTruthy();
  expect(screen.getByText('Written when the computer was started.')).toBeTruthy();
  expect(screen.getByText('Backend team')).toBeTruthy();
  fireEvent.click(screen.getByText('Release 2.4: 1 ticket joined last night.'));
  expect(onAction).toHaveBeenCalledWith(note, 'open', undefined);
});
