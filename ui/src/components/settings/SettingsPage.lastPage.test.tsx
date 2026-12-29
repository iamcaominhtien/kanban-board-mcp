// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../Toast';
import { SettingsPage } from './SettingsPage';

vi.mock('../../api/client', () => ({ client: { get: vi.fn(() => new Promise(() => undefined)) } }));

afterEach(() => {
  cleanup();
  localStorage.clear();
});

// jsdom scrolls nothing
Element.prototype.scrollTo = vi.fn();

describe('the page Settings was left on', () => {
  it('is remembered', () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ToastProvider>
          <SettingsPage onClose={vi.fn()} theme="default" onToggleTheme={vi.fn()} />
        </ToastProvider>
      </QueryClientProvider>,
    );
    fireEvent.change(screen.getByLabelText('Settings page'), { target: { value: 'appearance' } });
    expect(localStorage.getItem('settingsLastPage')).toBe('appearance');
  });
});
