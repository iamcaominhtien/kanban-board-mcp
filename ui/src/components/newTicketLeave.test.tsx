// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TicketModal } from './TicketModal';
import { ToastProvider } from './Toast';

afterEach(cleanup);

function open(onTyped?: (typed: boolean) => void) {
  const onClose = vi.fn();
  const onSave = vi.fn();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, enabled: false } } });
  render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <TicketModal mode="create" onSave={onSave} onClose={onClose} onTyped={onTyped} />
      </ToastProvider>
    </QueryClientProvider>,
  );
  const title = screen.getByPlaceholderText('Ticket title…');
  const escape = (from: Element = title) => fireEvent.keyDown(from, { key: 'Escape' });
  // the modal closes after its fade-out
  const closed = async () => {
    await new Promise((done) => setTimeout(done, 200));
    return onClose.mock.calls.length > 0;
  };
  return { title, escape, closed, onSave };
}

const asking = () => screen.queryByText(/What you wrote is not kept/);

describe('leaving the New Ticket form', () => {
  it('closes at once on Escape when nothing is typed', async () => {
    const form = open();
    form.escape();
    expect(await form.closed()).toBe(true);
  });

  it('tells whoever holds it whether it has typed words', () => {
    const onTyped = vi.fn();
    const form = open(onTyped);
    expect(onTyped).toHaveBeenLastCalledWith(false);
    fireEvent.change(form.title, { target: { value: 'Fix login' } });
    expect(onTyped).toHaveBeenLastCalledWith(true);
    fireEvent.change(form.title, { target: { value: '  ' } });
    expect(onTyped).toHaveBeenLastCalledWith(false);
    fireEvent.change(form.title, { target: { value: 'Again' } });
    cleanup();
    expect(onTyped).toHaveBeenLastCalledWith(false);
  });

  it('asks on Escape before dropping a typed title, and Escape again goes back to writing', async () => {
    const form = open();
    fireEvent.change(form.title, { target: { value: 'Fix login' } });
    form.escape();
    expect(asking()).toBeTruthy();
    expect(await form.closed()).toBe(false);
    form.escape(screen.getByRole('button', { name: 'Keep writing' }));
    expect(asking()).toBeNull();
    expect((form.title as HTMLInputElement).value).toBe('Fix login');
  });

  it('closes on Escape from a tick box, which is no field', async () => {
    const form = open();
    const box = document.body.appendChild(Object.assign(document.createElement('input'), { type: 'checkbox' }));
    box.focus();
    form.escape(box);
    expect(await form.closed()).toBe(true);
    box.remove();
  });

  it('creates nothing when Keep writing is clicked', () => {
    const form = open();
    fireEvent.change(form.title, { target: { value: 'Fix login' } });
    form.escape();
    const keep = screen.getByRole('button', { name: 'Keep writing' });
    fireEvent.click(keep);
    // a browser sends the form if the clicked button itself turns into the submit button (jsdom does not)
    expect(screen.getByRole('button', { name: 'Create Ticket' })).not.toBe(keep);
    expect(form.onSave).not.toHaveBeenCalled();
  });

  it('asks on a click outside, and Leave closes', async () => {
    const form = open();
    fireEvent.change(form.title, { target: { value: 'Fix login' } });
    fireEvent.click(screen.getByRole('dialog').previousElementSibling!);
    fireEvent.click(screen.getByRole('button', { name: 'Leave' }));
    expect(await form.closed()).toBe(true);
  });

  it('takes Cancel at its word', async () => {
    const form = open();
    fireEvent.change(form.title, { target: { value: 'Fix login' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(await form.closed()).toBe(true);
  });
});
