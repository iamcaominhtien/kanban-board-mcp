// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DocsRefRequest } from '../types/docs';

vi.mock('../api/docs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/docs')>()),
  useResolveRefs: (_projectId: string, list: DocsRefRequest[]) => ({
    data: list.map((r) => {
      if (r.kind !== 'ticket') return { kind: 'page', status: 'missing' };
      return r.key.startsWith('MH-') || r.key === 'KAN-999'
        ? { kind: 'ticket', status: 'missing', key: r.key }
        : { kind: 'ticket', status: 'ok', key: r.key, title: `Ticket ${r.key}`, ticketStatus: 'todo' };
    }),
  }),
  useResolveTickets: (groups: { projectId: string; keys: string[] }[]) => elsewhere(groups),
}));

// what each other project answers: only the keys it really has
const elsewhere = vi.fn((groups: { projectId: string; keys: string[] }[]) =>
  groups.flatMap((g) =>
    g.keys.filter((k) => k !== 'KANB-999').map((key) => ({ kind: 'ticket', status: 'ok', key, title: key })),
  ),
);

vi.mock('../api/projects', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/projects')>()),
  useProjectPrefixes: () => new Set(['KAN']),
  useProjectsByPrefix: () =>
    new Map([
      ['KAN', 'p1'],
      ['KANB', 'p2'],
    ]),
}));

import { DocsRefsProvider } from './docs/DocsRefsContext';
import { MarkdownRenderer } from './MarkdownRenderer';
import { ToastProvider } from './Toast';

afterEach(cleanup);

describe('MarkdownRenderer: ticket keys in text', () => {
  // Bug: a screen id like MH-005 has the shape of a ticket key and was drawn as a red "not found" chip.
  it('chips a real ticket, flags a missing one with a project prefix and leaves any other key as text', () => {
    const { container } = render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <ToastProvider>
          <MarkdownRenderer docs={{ projectId: 'p1' }}>
            {'Dialog MH-005 is shown by KAN-7 and KAN-999.'}
          </MarkdownRenderer>
        </ToastProvider>
      </QueryClientProvider>,
    );
    expect(container.textContent).toContain('MH-005');
    expect(container.querySelectorAll('.dk-chip-missing')).toHaveLength(1);
    expect(container.querySelector('.dk-chip-missing')?.textContent).toContain('KAN-999');
    expect(container.querySelector('[data-testid="ref-ticket-KAN-7"]')).toBeTruthy();
    expect(container.querySelector('[data-testid="ref-ticket-MH-005"]')).toBeNull();
  });

  it('writes a ticket in an AI answer as words that open it (O9)', () => {
    const onOpenTicket = vi.fn();
    const { container } = render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <ToastProvider>
          <MarkdownRenderer docs={{ projectId: 'p1', onOpenTicket, ticketsAsText: true }}>
            {'Tested in KAN-7 (due Friday), not KAN-999.'}
          </MarkdownRenderer>
        </ToastProvider>
      </QueryClientProvider>,
    );
    expect(container.textContent).toBe('Tested in KAN-7 (due Friday), not KAN-999.');
    expect(container.querySelector('.dk-chip')).toBeNull();
    fireEvent.click(container.querySelector('[data-testid="ref-ticket-KAN-7"]')!);
    expect(onOpenTicket).toHaveBeenCalledWith('KAN-7');
  });

  // Bug: a ticket made in another project showed the idea project's keys as "not found" chips
  it('looks a key of another project up in that project, on a ticket', () => {
    const refs = { projectId: 'p1', ticketId: 'KAN-1', peek: vi.fn(), openInDocs: vi.fn(), openTicket: vi.fn() };
    const { container } = render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <ToastProvider>
          <DocsRefsProvider value={refs}>
            <MarkdownRenderer>{'Tested by KANB-4, not KANB-999.'}</MarkdownRenderer>
          </DocsRefsProvider>
        </ToastProvider>
      </QueryClientProvider>,
    );
    expect(elsewhere).toHaveBeenLastCalledWith([{ projectId: 'p2', keys: ['KANB-4', 'KANB-999'] }]);
    expect(container.querySelector('[data-testid="ref-ticket-KANB-4"]')).toBeTruthy();
    expect(container.querySelectorAll('.dk-chip-missing')).toHaveLength(0);
    expect(container.textContent).toContain('KANB-999');
  });

  it('draws a confirmed line with its tick as the only mark', () => {
    const { container } = render(
      <QueryClientProvider client={new QueryClient()}>
        <ToastProvider>
          <MarkdownRenderer>{'✓ It fits\n\n- ✓ An older one\n- plain'}</MarkdownRenderer>
        </ToastProvider>
      </QueryClientProvider>,
    );
    expect(container.querySelector('p')!.className).toContain('ticked');
    const [ticked, plain] = container.querySelectorAll('li');
    expect(ticked.className).toContain('tickedItem');
    expect(plain.className).not.toContain('tickedItem');
  });
});
