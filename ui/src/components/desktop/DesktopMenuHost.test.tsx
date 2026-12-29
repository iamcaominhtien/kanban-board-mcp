// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AppCommand } from '../../utils/appCommands';
import { DesktopMenuHost, type MenuView } from './DesktopMenuHost';

vi.mock('../Toast', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock('../assist/AssistContext', () => ({ useAssist: () => null }));

afterEach(() => {
  cleanup();
  delete window.electronAPI;
});

/** The window as the desktop app gives it: returns what sends a command to the page. */
function inDesktop() {
  let send: (msg: AppCommand) => void = () => undefined;
  const appCommandsReady = vi.fn();
  window.electronAPI = {
    onAppCommand: (cb: (msg: AppCommand) => void) => {
      send = cb;
      return () => undefined;
    },
    appCommandsReady,
  } as unknown as Window['electronAPI'];
  return { send: (msg: AppCommand) => send(msg), appCommandsReady };
}

function show(view: MenuView = 'board') {
  const on = { onSettings: vi.fn(), onNewTicket: vi.fn(), onHome: vi.fn(), onView: vi.fn() };
  render(<DesktopMenuHost view={view} {...on} />);
  return on;
}

describe('what Home asks of the app window', () => {
  it('says it listens, so that what waited for the window is sent', () => {
    const desktop = inDesktop();
    show();
    expect(desktop.appCommandsReady).toHaveBeenCalledTimes(1);
  });

  it.each([
    { command: 'open-ticket', project: 'p1', ticket: 'KAN-1' },
    { command: 'open-board', project: 'p1' },
    { command: 'open-column', project: 'p1', status: 'review' },
    { command: 'new-ticket', project: 'p1' },
  ])('hands $command over with its project', (asked) => {
    const desktop = inDesktop();
    const on = show();
    desktop.send(asked as AppCommand);
    expect(on.onHome).toHaveBeenCalledWith(asked);
    expect(on.onNewTicket).not.toHaveBeenCalled();
  });

  it('keeps "New Ticket" of the menu in the project on screen', () => {
    const desktop = inDesktop();
    const on = show();
    desktop.send({ command: 'new-ticket' });
    expect(on.onNewTicket).toHaveBeenCalledTimes(1);
    expect(on.onHome).not.toHaveBeenCalled();
  });
});

describe('the view a screen command is answered on', () => {
  it.each<[MenuView, string, MenuView]>([
    ['docs', 'find-board', 'board'],
    ['schedules', 'find-board', 'board'],
    ['timeline', 'find-board', 'timeline'],
    ['docs', 'new-project', 'docs'],
    ['board', 'new-doc', 'docs'],
  ])('from %s, %s shows %s', (from, command, to) => {
    const desktop = inDesktop();
    const on = show(from);
    desktop.send({ command });
    expect(on.onView).toHaveBeenCalledWith(to);
  });
});
