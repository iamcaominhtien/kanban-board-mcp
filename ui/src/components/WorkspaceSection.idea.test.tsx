// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { TicketWorkspaceInfo } from '../types/ticket';
import { PreviewProvider } from './preview/PreviewContext';
import { WorkspaceSection } from './WorkspaceSection';

const state = vi.hoisted(() => ({ ws: null as unknown }));
vi.mock('../api/tickets', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/tickets')>()),
  openTicketWorkspace: () =>
    Promise.reject({
      response: { data: { detail: 'No file manager available on this machine; copy the path instead' } },
    }),
  useTicketWorkspace: () => ({ data: state.ws, isLoading: false, isFetching: false, refetch: vi.fn() }),
}));

afterEach(cleanup);

const AT = new Date(Date.now() - 3 * 3600_000).toISOString();
const file = (name: string, size = 0, isDir = false) => ({ name, size, isDir, modifiedAt: AT });

function show(over: Partial<TicketWorkspaceInfo>, onOpenSettings = vi.fn()) {
  state.ws = {
    enabled: true,
    path: '/home/u/kanban-workspace/IDEA-14',
    exists: true,
    made: true,
    retentionDays: 30,
    retentionOverride: null,
    sweepEligible: false,
    expiresAt: null,
    files: [],
    fileCount: 0,
    totalBytes: 0,
    truncated: false,
    ...over,
  };
  render(
    <QueryClientProvider client={new QueryClient()}>
      <PreviewProvider>
        <WorkspaceSection
          ticketId="IDEA-14"
          idea={{
            retention: { value: 'open_then_30', onChange: vi.fn() },
            writtenByAi: new Map([['research/prior-art.md', { by: 'Claude Code', at: new Date().toISOString() }]]),
            onOpenSettings,
          }}
        />
      </PreviewProvider>
    </QueryClientProvider>,
  );
  return { onOpenSettings };
}

describe('the workspace of an idea', () => {
  it('lists the folder with its totals and says which files an AI wrote', () => {
    show({
      files: [file('research', 0, true), file('research/prior-art.md', 3072), file('research/notes.md', 5120)],
      fileCount: 2,
      totalBytes: 234496,
    });
    expect(screen.getByText('1 folder · 2 files · 229 KB')).toBeTruthy();
    expect(screen.getByText('by Claude Code')).toBeTruthy();
    expect(screen.getAllByText(/by Claude Code/)).toHaveLength(1);
    expect(screen.getByText('Keeps while the idea is open')).toBeTruthy();
    expect(screen.getByText(/This panel only lists it/)).toBeTruthy();
  });

  it('says the path was copied once when there is no file manager', async () => {
    Object.assign(navigator, { clipboard: { writeText: () => Promise.resolve() } });
    show({});
    fireEvent.click(screen.getByRole('button', { name: 'Open folder' }));
    const said = await screen.findByText(/path copied instead/);
    expect(said.textContent).toBe('No file manager available on this machine — path copied instead.');
  });

  it('says where to switch it on when it is off', () => {
    const { onOpenSettings } = show({ enabled: false, exists: false });
    expect(screen.getByText('Workspace is not set up yet')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Open Settings' }));
    expect(onOpenSettings).toHaveBeenCalled();
  });

  it('tells a removed folder from one that was never made', () => {
    show({ exists: false, made: true });
    expect(screen.getByText('The folder is gone')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Create it again' })).toBeTruthy();
    cleanup();
    show({ exists: false, made: false });
    expect(screen.queryByText('The folder is gone')).toBeNull();
    expect(screen.getByRole('button', { name: 'Create folder' })).toBeTruthy();
  });

  it('says an empty folder is empty and where files come from', () => {
    show({});
    expect(screen.getByText('Empty. The folder exists; nothing has been put in it yet.')).toBeTruthy();
    expect(screen.getByText('Save to workspace')).toBeTruthy();
  });
});
