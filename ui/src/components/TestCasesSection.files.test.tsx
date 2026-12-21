// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from './Toast';
import { TestCasesSection } from './TestCasesSection';
import type { TestCase } from '../types';

vi.mock('../api/members', () => ({ useMembers: () => ({ data: [] }) }));
vi.mock('./ai/aiUi', () => ({ useAiBoardState: () => ({ projectId: 'proj-1' }) }));
vi.mock('./docs/DocsRefsContext', () => ({ useDocsRefs: () => ({ projectId: 'proj-1' }) }));
vi.mock('./ai/useMentionList', () => ({ usePeopleAndAiSuggest: () => [] }));

afterEach(() => cleanup());

/** A case as the board returns it after `ticket_items` attached files to it (KBM-43). */
const CASE: TestCase = {
  id: 'tc-files',
  code: 'TC-1',
  title: 'Shows evidence',
  status: 'pass',
  notesFiles: [
    { id: 'a1', name: 'login 画面.png', url: '/uploads/login-a1.png', size: 2048, type: 'image/png' },
    { id: 'b2', name: 'run-output.log', url: '/uploads/run-b2.log', size: 22, type: 'text/plain' },
  ],
  testDataFiles: [{ id: 'c3', name: 'users.csv', url: '/uploads/users-c3.csv', size: 12, type: 'text/csv' }],
  expectedFiles: [],
};

describe('TestCasesSection files from MCP (KBM-43)', () => {
  it('shows each stored file as a link that downloads it', () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ToastProvider>
          <TestCasesSection ticketId="KBM-43" testCases={[CASE]} onChange={vi.fn()} />
        </ToastProvider>
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getAllByRole('button', { name: 'Expand details' })[0]);

    const png = screen.getByRole('link', { name: /login 画面\.png/ });
    expect(png.getAttribute('href')).toContain('/uploads/login-a1.png');
    expect(png.getAttribute('download')).toBe('login 画面.png');
    expect(screen.getByRole('link', { name: /run-output\.log/ }).getAttribute('href')).toContain('/uploads/run-b2.log');
    expect(screen.getByRole('link', { name: /users\.csv/ })).toBeTruthy();
    expect(screen.getByText('2 KB')).toBeTruthy();
  });
});
