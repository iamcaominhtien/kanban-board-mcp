import { useEffect, useRef, useState } from 'react';
import { useAssist } from '../assist/AssistContext';
import { useToast } from '../Toast';
import type { HomeAction } from '../../home/actions';
import { DesktopQuestion } from '../../home/desktop/DesktopQuestion';
import { emitAppCommand, useAppCommand, type AppCommand } from '../../utils/appCommands';
import { AboutWindow, KeyboardShortcutsWindow, ReportIssueWindow, WhatsNewWindow } from './DesktopWindows';

export type MenuView = 'board' | 'list' | 'timeline' | 'docs' | 'schedules' | 'ai_team' | 'ideas';

interface Props {
  /** The view on screen, reported to the menu for its check mark. */
  view: MenuView;
  onSettings: (target: { page?: string; setting?: string }) => void;
  onNewTicket: () => void;
  /** Something a click on Home asks for: a ticket, a board, a column or a new ticket of one project. */
  onHome: (action: HomeAction) => void;
  /** Shows a view and closes anything above it (Settings, the AI members page). */
  onView: (view: MenuView) => void;
}

type Window = 'shortcuts' | 'whats-new' | 'report-issue' | 'about';
const WINDOWS: Window[] = ['shortcuts', 'whats-new', 'report-issue', 'about'];
// Commands a single screen answers: the view to show first ('current' keeps the view on screen)
const SCREEN_FOR: Record<string, MenuView | 'current'> = {
  'new-doc': 'docs',
  'new-project': 'current',
  'find-board': 'current',
};

/** The view a screen's command is answered on. Search tickets is not on Docs or Schedules: Find in Board goes on to the Board. */
function viewFor(target: MenuView | 'current', view: MenuView, key: string): MenuView {
  if (target !== 'current') return target;
  return key === 'find-board' && ['docs', 'schedules'].includes(view) ? 'board' : view;
}

/**
 * Receives the commands of the desktop menu (Electron's `app-command` message) and runs them with the app's own
 * routes: Settings pages, New Ticket, view switches, the four small windows, toasts. Anything a single screen owns
 * (new project, new idea, new Docs page, Find in Board, Ask AI) is sent on as an app command that screen listens for.
 * Renders nothing in the browser version.
 */
export function DesktopMenuHost({ view, onSettings, onNewTicket, onHome, onView }: Props) {
  const api = window.electronAPI;
  const toast = useToast();
  const assist = useAssist();
  const [open, setOpen] = useState<Window | null>(null);
  // the page shown before Home goes behind the desktop for the first time (View › Home on the desktop)
  const [first, setFirst] = useState<'closed' | 'asking' | 'turning'>('closed');
  const latest = useRef({ view, onSettings, onNewTicket, onHome, onView, toast });
  latest.current = { view, onSettings, onNewTicket, onHome, onView, toast };

  useEffect(() => api?.setAppState?.({ view }), [api, view]);

  useEffect(() => {
    if (!api?.onAppCommand) return undefined;
    const stop = api.onAppCommand((msg: AppCommand) => {
      const l = latest.current;
      switch (msg.command) {
        case 'settings':
          return l.onSettings({ page: msg.page as string | undefined, setting: msg.setting as string | undefined });
        case 'new-ticket':
          // from the menu: in the project on screen; from Home: in the one Home shows
          return msg.project ? l.onHome(msg as unknown as HomeAction) : l.onNewTicket();
        case 'open-ticket':
        case 'open-board':
        case 'open-column':
        case 'ask-board-ai':
        case 'open-board-ai':
          return l.onHome(msg as unknown as HomeAction);
        case 'view':
          return l.onView(msg.view as MenuView);
        case 'toast': {
          const action = msg.action as { label: string; command: string } | undefined;
          return void l.toast.showToast({
            variant: (msg.variant as 'success' | 'error' | 'warning' | 'info') ?? 'info',
            title: String(msg.title ?? ''),
            message: msg.message ? String(msg.message) : undefined,
            action: action && {
              label: action.label,
              onClick: () => action.command === 'open-releases' && void api.openReleasesPage?.(),
            },
          });
        }
        case 'home-desktop-first':
          return setFirst('asking');
        default: {
          const key = String(msg.command);
          if (WINDOWS.includes(key as Window)) return setOpen(key as Window);
          // These live on one screen: show it (closing Settings or the AI members page on top) and send the command
          // on once it is on screen.
          const target = SCREEN_FOR[key];
          if (target) {
            l.onView(viewFor(target, l.view, key));
            return void setTimeout(() => emitAppCommand(msg), 80);
          }
          return emitAppCommand(msg);
        }
      }
    });
    api.appCommandsReady?.();
    return stop;
  }, [api]);

  useAppCommand('ask-ai', () => {
    if (assist && !assist.open) assist.toggle();
  });

  if (!api || (!open && first === 'closed')) return null;
  const close = () => setOpen(null);
  const turnOn = () => {
    setFirst('turning');
    void api.homeDesktop?.set({ on: true }).finally(() => setFirst('closed'));
  };
  return (
    <>
      {first !== 'closed' && (
        <DesktopQuestion saved busy={first === 'turning'} onYes={turnOn} onNo={() => setFirst('closed')} />
      )}
      {open === 'shortcuts' && <KeyboardShortcutsWindow onClose={close} />}
      {open === 'whats-new' && <WhatsNewWindow onClose={close} />}
      {open === 'report-issue' && <ReportIssueWindow onClose={close} />}
      {open === 'about' && <AboutWindow onClose={close} />}
    </>
  );
}
