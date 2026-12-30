// @vitest-environment jsdom
/** "The log" in the settings of Board AI (`aisettings.log.*`) and the red line of its page (`desk.page.log_broken`). */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn() }));
vi.mock('../../api/client', () => ({ client: http }));

import type { Broken, Fault, Keep, LogCare } from '../../api/aiLog';
import { LogBrokenLine } from './LogBrokenLine';
import { LogSettings } from './LogSettings';

const at = (day: number, hour: number) => new Date(2026, 9, day, hour).toISOString();

const keep = (patch: Partial<Keep> = {}): Keep => ({
  days: null,
  suggested: 90,
  confirmedBy: null,
  confirmedAt: null,
  wouldEmpty: 0,
  firstAt: new Date(2026, 11, 30).toISOString(),
  ...patch,
});

const care = (patch: Partial<LogCare> = {}): LogCare => ({
  state: 'ok',
  checkedAt: at(14, 8),
  entries: 4812,
  nextAt: at(15, 8),
  failedAt: null,
  broken: null,
  keep: keep(),
  canChange: true,
  you: 'user',
  ...patch,
});

const broken = (fault: Fault): Broken => ({
  seq: 4310,
  projectId: 'p1',
  at: at(2, 2),
  until: null,
  endedWith: null,
  since: null,
  fault,
  open: true,
  entryId: 'aud_4310',
});

function mount(state: LogCare, node: ReactNode) {
  http.get.mockImplementation((url: string) =>
    Promise.resolve({ data: url.endsWith('/retention') ? { wouldEmpty: 0, firstAt: state.keep.firstAt } : state }),
  );
  const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={queries}>{node}</QueryClientProvider>);
}

const settings = async (state: LogCare) => {
  mount(state, <LogSettings projectId="p1" />);
  return screen.findByTestId('log-settings');
};
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const off = (el: HTMLElement) => el.getAttribute('aria-disabled') === 'true';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 9, 14, 9, 0));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe('the log in the settings of Board AI', () => {
  it('has the days and the check', async () => {
    const part = await settings(care());
    expect(within(part).getByRole('heading').textContent).toBe('The log');
    expect(part.textContent).toContain('Keep the text of entries for');
    expect(part.textContent).toContain('Nothing is deleted yet. After your yes, older text is gone for good.');
    expect(button('How long texts are kept: 90 days')).toBeTruthy();
    expect(button('Empty after 90 days')).toBeTruthy();
    expect(part.textContent).toContain('Checked today at 08:00');
    expect(part.textContent).toContain('4,812 entries in all projects, all in order.');
    expect(part.textContent).not.toContain('The next check');
  });

  it('asks the same question as the log, and Escape closes the question alone', async () => {
    const under = vi.fn();
    document.addEventListener('keydown', under);
    await settings(care());
    fireEvent.click(button('Empty after 90 days'));
    const question = await screen.findByRole('dialog');
    expect(question.textContent).toContain('The first is emptied on 30 December.');
    fireEvent.keyDown(within(question).getByRole('button', { name: 'Not now' }), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(under).not.toHaveBeenCalled();
    document.removeEventListener('keydown', under);
  });

  it('saves the yes', async () => {
    const said = keep({ days: 90, confirmedBy: 'user', confirmedAt: at(14, 9) });
    http.patch.mockResolvedValue({ data: care({ keep: said }) });
    const part = await settings(care());
    fireEvent.click(button('Empty after 90 days'));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Empty after 90 days' }));
    await waitFor(() => expect(part.textContent).toContain('You said yes on 14 October.'));
    expect(part.textContent).toContain('Saved.');
    expect(screen.queryByRole('button', { name: 'Empty after 90 days' })).toBeNull();
    expect(http.patch).toHaveBeenCalledWith('/projects/p1/ai/log/retention', { days: 90, wouldEmpty: 0 });
  });

  it('starts a check', async () => {
    http.post.mockResolvedValue({ data: care({ state: 'running' }) });
    await settings(care());
    fireEvent.click(button('Check the log now'));
    await waitFor(() => expect(off(button('Checking the log'))).toBe(true));
    expect(screen.getByTestId('log-settings').textContent).toContain('Checking 4,812 entries');
    expect(http.post).toHaveBeenCalledWith('/projects/p1/ai/log/check');
  });

  it('says what is wrong, with the way to the log', async () => {
    const part = await settings(care({ state: 'broken', broken: broken('changed') }));
    const said = within(part).getByRole('alert').textContent;
    expect(said).toMatch(/^One entry was changed\. Entry [\d,]+ .*was changed after it was written\.$/);
    expect(within(part).getByRole('link', { name: 'Open the log' }).getAttribute('href')).toContain('aiteam=log');
  });

  it('is for an admin to change', async () => {
    const part = await settings(care({ canChange: false }));
    for (const name of ['How long texts are kept: 90 days', 'Empty after 90 days', 'Check the log now'])
      expect(off(button(name))).toBe(true);
    expect(button('Check the log now').getAttribute('title')).toBe('Only an admin of this project can change this');
    expect(part.textContent).toContain('Only an admin of this project can change these two.');
  });
});

describe('the line of the page', () => {
  it.each([
    ['changed', 'one entry was changed after it was written.'],
    ['missing', 'one entry is missing.'],
    ['swapped', 'two entries changed places.'],
    ['end', 'the last entries are missing.'],
  ] as const)('says which: %s', async (fault, said) => {
    mount(care({ state: 'broken', broken: broken(fault) }), <LogBrokenLine projectId="p1" className="x" />);
    const line = await screen.findByTestId('log-broken-line');
    expect(line.textContent).toBe(`The log is not in order: ${said} Open the log`);
    expect(document.activeElement).toBe(within(line).getByRole('link', { name: 'Open the log' }));
  });

  it('leaves the focus where a person writes', async () => {
    mount(
      care({ state: 'broken', broken: broken('end') }),
      <>
        <input aria-label="Ask" autoFocus />
        <LogBrokenLine projectId="p1" className="x" />
      </>,
    );
    await screen.findByTestId('log-broken-line');
    expect(document.activeElement).toBe(screen.getByLabelText('Ask'));
  });

  it('is not there while the log is in order', async () => {
    mount(care(), <LogBrokenLine projectId="p1" className="x" />);
    await waitFor(() => expect(http.get).toHaveBeenCalled());
    expect(screen.queryByTestId('log-broken-line')).toBeNull();
  });
});
