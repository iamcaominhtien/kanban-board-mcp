/** How the screens are named and where they stand on the map of Settings. */
import type { ScreenSetup } from '../../desktop/screens';

/** The room of the map: its width inside the panel, its highest, and the narrowest screen on it. */
const MAP = { width: 624, height: 154, narrowest: 94, lowest: 86, gap: 10 };
/** How large a usual screen is drawn: the laptop's is 136 px wide. */
const USUAL = 136 / 1512;

/** Orders screens from left to right, and from top to bottom where two stand above each other. */
export const leftToRight = (a: ScreenSetup, b: ScreenSetup) => a.rect.x - b.rect.x || a.rect.y - b.rect.y;

/** The screens the map draws: the connected ones and those with a setup that are not, but no mirrored copy. */
export const onMap = (screens: ScreenSetup[]) =>
  screens.filter((s) => !s.copy && (s.connected || s.set_up)).sort(leftToRight);

const look = (s: ScreenSetup) => `${s.match.internal}/${s.match.label}/${s.match.w}x${s.match.h}`;

/** The screens that look like `screen`, itself included: the same name and size, and a name from the system. */
export const alike = (screen: ScreenSetup, screens: ScreenSetup[]): ScreenSetup[] =>
  screen.match.label ? screens.filter((s) => s.connected && look(s) === look(screen)).sort(leftToRight) : [screen];

/** The name of a screen; two that look alike are told apart by where they stand, more by a number. */
export function nameOf(screen: ScreenSetup, screens: ScreenSetup[]): string {
  const same = screen.connected ? alike(screen, screens) : [screen];
  if (same.length < 2) return screen.name;
  const at = same.findIndex((s) => s.key === screen.key);
  if (same.length > 2) return `${screen.name}, ${at + 1}`;
  const beside = same[0].rect.x !== same[1].rect.x;
  const words = beside ? ['left', 'right'] : ['top', 'bottom'];
  return `${screen.name}, ${words[at]}`;
}

export interface Placed {
  screen: ScreenSetup;
  left: number;
  top: number;
  width: number;
  height: number;
}

interface Drawn {
  list: Placed[];
  width: number;
  height: number;
}

/** Whether two screens of the desk share some height: then they stand beside each other, else one is above. */
const beside = (a: Placed, b: Placed) =>
  a.screen.rect.y < b.screen.rect.y + b.screen.rect.height && b.screen.rect.y < a.screen.rect.y + a.screen.rect.height;

/**
 * Moves apart the boxes that their least size pushed over one another: to the right where the screens stand beside
 * each other, downwards where one stands above the other. `list` is ordered from left to right.
 */
function apart(list: Placed[]): void {
  list.forEach((one, i) => {
    for (const before of list.slice(0, i).filter((b) => beside(one, b))) {
      one.left = Math.max(one.left, before.left + before.width + MAP.gap);
    }
  });
  const downwards = [...list].sort((a, b) => a.screen.rect.y - b.screen.rect.y);
  downwards.forEach((one, i) => {
    for (const above of downwards.slice(0, i).filter((b) => !beside(one, b))) {
      const under = one.left < above.left + above.width && above.left < one.left + one.width;
      if (under) one.top = Math.max(one.top, above.top + above.height + MAP.gap);
    }
  });
}

/** The screens at `scale`, none smaller than the least box. */
function drawn(screens: ScreenSetup[], scale: number): Drawn {
  const minX = Math.min(...screens.map((s) => s.rect.x));
  const minY = Math.min(...screens.map((s) => s.rect.y));
  const list = screens.map((screen) => ({
    screen,
    left: Math.round((screen.rect.x - minX) * scale),
    top: Math.round((screen.rect.y - minY) * scale),
    width: Math.max(MAP.narrowest, Math.round(screen.rect.width * scale) - MAP.gap),
    height: Math.max(MAP.lowest, Math.round(screen.rect.height * scale) - MAP.gap),
  }));
  apart(list);
  return {
    list,
    width: Math.max(...list.map((p) => p.left + p.width)),
    height: Math.max(...list.map((p) => p.top + p.height)),
  };
}

/** True places and proportions, scaled into the panel, no screen too small to be read and pressed. */
export function placed(screens: ScreenSetup[]): Drawn {
  const span = (from: (s: ScreenSetup) => number, to: (s: ScreenSetup) => number) =>
    Math.max(...screens.map(to)) - Math.min(...screens.map(from));
  const spanX = span(
    (s) => s.rect.x,
    (s) => s.rect.x + s.rect.width,
  );
  const spanY = span(
    (s) => s.rect.y,
    (s) => s.rect.y + s.rect.height,
  );
  let scale = Math.min(USUAL, MAP.width / spanX, MAP.height / spanY);
  let map = drawn(screens, scale);
  // screens held at their least size push the others past the room: then the whole map is drawn smaller
  for (let tries = 0; tries < 40 && map.width > MAP.width; tries += 1) {
    scale *= 0.9;
    map = drawn(screens, scale);
  }
  return map;
}
