// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../Toast';
import { IdeaSpaceSettings } from './IdeaSpaceSettings';

const http = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() }));
vi.mock('../../api/client', () => ({ client: http }));

afterEach(cleanup);

describe('Settings › Idea Space', () => {
  it('promises no team limit that nothing enforces', async () => {
    http.get.mockImplementation((url: string) =>
      Promise.resolve({
        data: String(url).includes('status')
          ? {
              state: 'on',
              settings: { enabled: true, triageAdvice: true, weeklyGrooming: false, shapePanel: true, dailyCap: 2 },
              teamId: 't1',
              teamName: 'Core',
              member: 'Idea AI',
              spentToday: 0,
              cap: 2,
            }
          : [],
      }),
    );
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <ToastProvider>
          <IdeaSpaceSettings projectId="p1" onManageAi={() => {}} />
        </ToastProvider>
      </QueryClientProvider>,
    );
    expect(await screen.findByText('The first team of this project that is not paused.')).toBeTruthy();
    expect(screen.queryByText(/own limits/)).toBeNull();
  });
});
