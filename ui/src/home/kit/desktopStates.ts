/**
 * Every state of `design/detail/desktop.html` that has a page, by the design's name: what Home, the first page or the
 * Settings card is opened with to show it on the kit page.
 */
import type { Question } from '../desktop/DesktopQuestion';
import type { DesktopScene, DesktopView } from '../desktop/view';

type State =
  { settings: DesktopView } | { scene: DesktopScene; question: Question } | { scene: DesktopScene; noProject?: true };

const view: DesktopView = {
  supported: true,
  on: false,
  displays: 'main',
  startWithComputer: false,
  introduced: false,
  paused: false,
  status: 'off',
  done: false,
  windowNews: false,
  otherWallpaper: false,
};
const on: DesktopView = { ...view, on: true, introduced: true, startWithComputer: true, status: 'on' };
const settings = (part: DesktopView): State => ({ settings: part });
const main = (part: Omit<DesktopScene, 'role'> = {}): State => ({ scene: { role: 'main', ...part } });
const asked = (question: Question): State => ({ scene: { role: 'main' }, question });

export const DESKTOP_STATES: Record<string, State> = {
  'desktop.switch.off': settings(view),
  'desktop.switch.on': settings(on),
  'desktop.switch.hover': settings(view),
  'desktop.switch.focus': settings(view),
  'desktop.switch.hidden': settings({ ...view, supported: false }),
  'desktop.switch.other_wallpaper': settings({ ...on, otherWallpaper: true }),
  'desktop.switch.click_note': settings({ ...on, clickNote: true }),
  'desktop.first.page': asked('page'),
  'desktop.first.permission': asked('permission'),
  'desktop.first.denied': asked('denied'),
  'desktop.first.starting': main({ view: { status: 'starting' } }),
  'desktop.first.done': main({ view: { done: true } }),
  'desktop.layer.on': main(),
  'desktop.layer.icons_hidden': main(),
  'desktop.layer.other_display': { scene: { role: 'painting' } },
  'desktop.layer.paused': main({ view: { paused: true } }),
  'desktop.layer.remote': main({ state: { sharing: true } }),
  'desktop.layer.reconnecting': main({ link: 'lost' }),
  'desktop.layer.offline': main({ link: 'offline' }),
  'desktop.layer.window': { scene: { role: 'window', view: { status: 'window', windowNews: true } } },
  'desktop.layer.empty': { scene: { role: 'main' }, noProject: true },
};
