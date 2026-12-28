// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UpdateNotice } from './UpdateNotice';
import { UpdateSettingsSection } from './UpdateSettingsSection';

const info = { version: '9.9.9', notes: '', releaseUrl: 'https://example.test/r', assetName: 'a', assetSize: 1 };

function desktop(platform: string, linkOnly: boolean) {
  const api = {
    platform,
    getUpdateInfo: vi.fn(async () => ({ ...info, linkOnly })),
    getUpdateStatus: vi.fn(async () => ({ currentVersion: '1.0.0', lastCheck: null, info: { ...info, linkOnly } })),
    checkForUpdate: vi.fn(),
    onUpdateAvailable: vi.fn(() => () => {}),
    openReleasesPage: vi.fn(async () => {}),
    openExternal: vi.fn(async () => {}),
  };
  window.electronAPI = api as unknown as typeof window.electronAPI;
  return api;
}

afterEach(() => {
  cleanup();
  window.electronAPI = undefined;
});

describe('updates on Linux (link only)', () => {
  it('the notice opens the releases page and offers no download', async () => {
    const api = desktop('linux', true);
    render(<UpdateNotice />);
    fireEvent.click(await screen.findByRole('button', { name: 'Open releases page' }));
    expect(api.openReleasesPage).toHaveBeenCalledOnce();
    expect(screen.queryByRole('button', { name: 'Download' })).toBeNull();
    expect(screen.queryByRole('button', { name: "What's new" })).toBeNull();
    for (const name of ['Later', 'Skip this version']) expect(screen.getByRole('button', { name })).toBeTruthy();
  });

  it('Settings says to get it from the releases page', async () => {
    desktop('linux', true);
    render(<UpdateSettingsSection />);
    expect(await screen.findByText('Download it from the releases page.', { exact: false })).toBeTruthy();
    expect(screen.getByText(/On Linux, get new versions from the releases page/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Open releases page' })).toBeTruthy();
  });
});

describe('updates on Windows', () => {
  it('the notice still offers the download', async () => {
    desktop('win32', false);
    render(<UpdateNotice />);
    expect(await screen.findByRole('button', { name: 'Download' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Open releases page' })).toBeNull();
  });

  it('Settings still points at the corner notice', async () => {
    desktop('win32', false);
    render(<UpdateSettingsSection />);
    expect(await screen.findByText('Download it from the notice in the corner.', { exact: false })).toBeTruthy();
  });
});
