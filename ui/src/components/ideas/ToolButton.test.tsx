// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Idea } from '../../types/idea';
import { ToolButton } from './ToolButton';

const http = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('../../api/client', () => ({ client: http }));

afterEach(cleanup);

describe('the Workspace button of an idea', () => {
  it.each([
    [false, 'Workspace — no folder yet'],
    [true, 'Workspace — the folder is gone'],
  ])('tells a folder never made from one removed by hand (made: %s)', async (made, says) => {
    http.get.mockResolvedValue({ data: { enabled: true, exists: false, made, files: [] } });
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <ToolButton idea={{ id: 'IDEA-1' } as Idea} tool="workspace" pressed={false} onClick={() => {}} />
      </QueryClientProvider>,
    );
    fireEvent.mouseEnter(screen.getByTestId('tab-workspace').parentElement!);
    await waitFor(() => expect(screen.getByRole('tooltip').textContent).toBe(says));
  });
});
