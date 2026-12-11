// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from './Toast';
import { TestCasesSection } from './TestCasesSection';
import type { TestCase } from '../types';

vi.mock('../api/members', () => ({
  useMembers: () => ({ data: [] }),
}));

vi.mock('./ai/aiUi', () => ({
  useAiBoardState: () => ({ projectId: 'proj-1' }),
}));

vi.mock('./docs/DocsRefsContext', () => ({
  useDocsRefs: () => ({ projectId: 'proj-1' }),
}));

vi.mock('./ai/useMentionList', () => ({
  usePeopleAndAiSuggest: () => [],
}));

afterEach(() => {
  cleanup();
});

function renderSection(props: Parameters<typeof TestCasesSection>[0]) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <TestCasesSection {...props} />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

const DISAGREE_TC: TestCase = {
  id: 'tc-1',
  code: 'TC-1',
  title: 'Login succeeds with valid token',
  status: 'fail',
  runs: [
    {
      id: 'r-1',
      role: 'executor',
      status: 'pass',
      by: 'Dev Agent',
      proof: 'Passed locally',
      at: '2026-12-11T10:00:00+00:00',
    },
    {
      id: 'r-2',
      role: 'tester',
      status: 'fail',
      by: 'QA Agent',
      proof: 'Failed with trailing space',
      at: '2026-12-11T10:15:00+00:00',
    },
  ],
  executorResult: {
    id: 'r-1',
    role: 'executor',
    status: 'pass',
    by: 'Dev Agent',
    proof: 'Passed locally',
    at: '2026-12-11T10:00:00+00:00',
  },
  testerResult: {
    id: 'r-2',
    role: 'tester',
    status: 'fail',
    by: 'QA Agent',
    proof: 'Failed with trailing space',
    at: '2026-12-11T10:15:00+00:00',
  },
  disagreement: true,
};

const PASS_TC: TestCase = {
  id: 'tc-2',
  code: 'TC-2',
  title: 'Logout clears session',
  status: 'pass',
  runs: [
    {
      id: 'r-3',
      role: 'executor',
      status: 'pass',
      by: 'Dev Agent',
      proof: 'Verified',
      at: '2026-12-11T10:05:00+00:00',
    },
    {
      id: 'r-4',
      role: 'tester',
      status: 'pass',
      by: 'QA Agent',
      proof: 'Confirmed',
      at: '2026-12-11T10:20:00+00:00',
    },
  ],
  executorResult: {
    id: 'r-3',
    role: 'executor',
    status: 'pass',
    by: 'Dev Agent',
    proof: 'Verified',
    at: '2026-12-11T10:05:00+00:00',
  },
  testerResult: {
    id: 'r-4',
    role: 'tester',
    status: 'pass',
    by: 'QA Agent',
    proof: 'Confirmed',
    at: '2026-12-11T10:20:00+00:00',
  },
  disagreement: false,
};

describe('TestCasesSection executor/tester runs (KBM-40)', () => {
  it('shows dual role pills, disagreement badge, banner, and filters disagreements', () => {
    renderSection({
      ticketId: 'KBM-40',
      testCases: [DISAGREE_TC, PASS_TC],
      onChange: vi.fn(),
    });

    expect(screen.getByTestId('tc-disagreement-banner')).toBeTruthy();
    expect(screen.getAllByTestId('tc-disagreement')).toHaveLength(1);
    expect(screen.getByText('Login succeeds with valid token')).toBeTruthy();
    expect(screen.getByText('Logout clears session')).toBeTruthy();

    // Clicking "Show disagreements" narrows the list to only the disagreeing case
    fireEvent.click(screen.getByText('Show disagreements'));
    expect(screen.getByText('Login succeeds with valid token')).toBeTruthy();
    expect(screen.queryByText('Logout clears session')).toBeNull();
  });

  it('shows side-by-side Executor and Tester cards, run history, and submits inline Record run', async () => {
    const onRecordRun = vi.fn().mockResolvedValue(undefined);
    renderSection({
      ticketId: 'KBM-40',
      testCases: [DISAGREE_TC],
      onChange: vi.fn(),
      onRecordRun,
      requireTesterPass: true,
    });

    // Expand TC-1
    fireEvent.click(screen.getByLabelText('Expand details'));

    expect(screen.getByTestId('tc-result-executor').textContent).toContain('Passed locally');
    expect(screen.getByTestId('tc-result-tester').textContent).toContain('Failed with trailing space');

    // Toggle run history
    fireEvent.click(screen.getByText('Run history (2)'));
    expect(screen.getByTestId('tc-run-history').textContent).toContain('Dev Agent');
    expect(screen.getByTestId('tc-run-history').textContent).toContain('QA Agent');

    // Open inline Record run form, select Tester + Pass, enter runner name, submit
    fireEvent.click(screen.getByText('+ Record run'));
    const form = screen.getByTestId('record-run-form');
    const testerBtn = Array.from(form.querySelectorAll('button')).find((b) => b.textContent === 'Tester')!;
    fireEvent.click(testerBtn);
    const runnerInput = screen.getByPlaceholderText('Runner name (optional)');
    fireEvent.change(runnerInput, { target: { value: 'Independent QA' } });
    fireEvent.click(screen.getByText('Save run'));

    await waitFor(() => {
      expect(onRecordRun).toHaveBeenCalledWith('tc-1', {
        role: 'tester',
        status: 'pass',
        proof: null,
        by: 'Independent QA',
      });
    });
  });
});
