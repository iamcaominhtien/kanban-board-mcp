// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const lock = vi.hoisted(() => ({ on: false }));
vi.mock('../lock/keyGate', () => ({ isLocked: () => lock.on }));
vi.mock('../Toast', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock('../assist/AssistContext', () => ({ useAssist: () => null }));

import { DesktopMenuHost } from './DesktopMenuHost';

describe('desktop menu under the lock screen', () => {
  afterEach(() => {
    cleanup();
    delete (window as unknown as { electronAPI?: unknown }).electronAPI;
  });

  it('does nothing while locked, and works again after', () => {
    let send: (msg: object) => void = () => undefined;
    (window as unknown as { electronAPI: unknown }).electronAPI = {
      onAppCommand: (f: (msg: object) => void) => {
        send = f;
        return () => undefined;
      },
    };
    const onNewTicket = vi.fn();
    const onView = vi.fn();
    render(<DesktopMenuHost view="board" onSettings={vi.fn()} onNewTicket={onNewTicket} onView={onView} />);
    lock.on = true;
    send({ command: 'new-ticket' });
    send({ command: 'view', view: 'docs' });
    expect(onNewTicket).not.toHaveBeenCalled();
    expect(onView).not.toHaveBeenCalled();
    lock.on = false;
    send({ command: 'new-ticket' });
    expect(onNewTicket).toHaveBeenCalledTimes(1);
  });
});
