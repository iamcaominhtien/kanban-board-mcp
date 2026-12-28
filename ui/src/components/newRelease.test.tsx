// @vitest-environment jsdom
/** New Ticket with the type Release (design/detail/states.json, `release.new.*`) and a release set to Done by hand. */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const http = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() }));
vi.mock('../api/client', () => ({ client: http }));

import { TicketModal } from './TicketModal';
import { ToastProvider } from './Toast';

type Save = (data: { type: string; version?: string }) => Promise<void>;

beforeEach(() => {
  http.get.mockResolvedValue({ data: [] });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function open(onSave: Save = vi.fn().mockResolvedValue(undefined)) {
  const onClose = vi.fn();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <TicketModal mode="create" onSave={onSave as never} onClose={onClose} />
      </ToastProvider>
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: /Release$/ }));
  const title = screen.getByPlaceholderText('Ticket title…');
  const version = screen.getByLabelText('Version') as HTMLInputElement;
  const type = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });
  const create = () => fireEvent.click(screen.getByRole('button', { name: 'Create Ticket' }));
  return { title, version, type, create, onSave, onClose };
}

describe('release.new', () => {
  it('form: only a release has a version, and it says what comes from it', () => {
    const form = open();
    expect(screen.getByRole('button', { name: /Release$/ }).getAttribute('aria-pressed')).toBe('true');
    expect(form.version.placeholder).toBe('5.12');
    expect(screen.getByText('The branch gets its name from it: release/<version>')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Task$/ }));
    expect(screen.queryByLabelText('Version')).toBeNull();
  });

  it('filled: names the branch, and sends the version', async () => {
    const form = open();
    form.type(form.title, 'Filters that stay');
    form.type(form.version, '5.12');
    expect(screen.getByText('Branch: release/5.12')).toBeTruthy();
    form.create();
    await waitFor(() => expect(form.onSave).toHaveBeenCalledTimes(1));
    expect(form.onSave).toHaveBeenCalledWith(expect.objectContaining({ type: 'release', version: '5.12' }));
    await waitFor(() => expect(form.onClose).toHaveBeenCalled());
  });

  it('wrong: the first empty field is named and has the focus', () => {
    const form = open();
    form.type(form.version, '5.12');
    form.create();
    expect(screen.getByRole('alert').textContent).toBe('Write a title first');
    expect(document.activeElement).toBe(form.title);
    expect(form.title.getAttribute('aria-invalid')).toBe('true');
    form.type(form.title, 'Filters that stay');
    expect(screen.queryByRole('alert')).toBeNull();
    form.type(form.version, ' ');
    form.create();
    expect(screen.getByRole('alert').textContent).toBe('Write a version first');
    expect(document.activeElement).toBe(form.version);
    expect(form.onSave).not.toHaveBeenCalled();
  });

  it('wrong_name: says which letters a version can have', () => {
    const form = open();
    form.type(form.title, 'Filters that stay');
    form.type(form.version, '5.12 beta?');
    form.create();
    expect(screen.getByRole('alert').textContent).toBe(
      'A version can have letters, digits, “.”, “-” and “_”, and no spaces.',
    );
    expect(form.version.getAttribute('aria-invalid')).toBe('true');
    expect(form.onSave).not.toHaveBeenCalled();
  });

  it('taken: the words of the server, with the version to correct and everything typed still there', async () => {
    const detail = 'There is an open release 5.12 already: KAN-200. Give this one another version.';
    const form = open(vi.fn().mockRejectedValue({ response: { status: 409, data: { detail } } }));
    form.type(form.title, 'Filters that stay');
    form.type(form.version, '5.12');
    form.create();
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe(detail));
    expect(document.activeElement).toBe(form.version);
    expect(form.version.value).toBe('5.12');
    expect(form.onClose).not.toHaveBeenCalled();
  });

  it('a refusal about something else does not blame the version', async () => {
    const detail = 'The title is too long.';
    const form = open(vi.fn().mockRejectedValue({ response: { status: 422, data: { detail } } }));
    form.type(form.title, 'Filters that stay');
    form.type(form.version, '5.12');
    form.create();
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe(detail));
    expect(form.version.getAttribute('aria-invalid')).toBeNull();
  });

  it('a server that does not answer blames no field', async () => {
    const form = open(vi.fn().mockRejectedValue(Object.assign(new Error('Network Error'), { request: {} })));
    form.type(form.title, 'Filters that stay');
    form.type(form.version, '5.12');
    form.create();
    await screen.findByText(/It will not be made twice/);
    expect(form.version.getAttribute('aria-invalid')).toBeNull();
  });

  it('asks before a typed version is dropped', () => {
    const form = open();
    form.type(form.version, '5.12');
    fireEvent.keyDown(form.version, { key: 'Escape' });
    expect(screen.getByText(/What you wrote is not kept/)).toBeTruthy();
  });
});
