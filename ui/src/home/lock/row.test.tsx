// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { boxOf } from '../layout';
import { SettingsPanel } from '../settings/SettingsPanel';
import { DEFAULTS } from '../settings';

afterEach(cleanup);

describe('the "Lock screen" row in Home\'s settings', () => {
  it('says the look chosen, opens the lock screen settings and takes the focus back after them', () => {
    render(
      <SettingsPanel
        settings={{ ...DEFAULTS, lock: { show: 'numbers' } }}
        change={() => true}
        projects={[]}
        loading={false}
        unreadable={false}
        onRead={() => undefined}
        lock={{ box: boxOf(1600, 1000), snapshot: null, now: 0, off: false }}
        onDone={() => undefined}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Lock screen: Numbers' }));
    expect(screen.getByRole('dialog', { name: 'Lock screen' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Lock screen: Numbers' }));
  });
});
