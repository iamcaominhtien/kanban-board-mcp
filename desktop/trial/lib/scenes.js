// The test windows on the desktop: one for each display, put there by our own code or by the library, paused while
// nobody can see them, and made again when a display comes or goes.

const { screen } = require('electron');
const { PAINTING } = require('./kwin');
const { bareWindow, page } = require('./window');

const LOOK_EVERY_MS = 500;
/** From this share on a window counts as covered: rounding at the edges leaves a sliver. */
const COVERED = 0.98;
/** Up to this share a painting still counts as seen whole. */
const IN_VIEW = 0.1;
/** How often a second the characters move, as in a hand-drawn film. */
const STEPS_PER_SECOND = 12;

const WAYS = {
  own: { place: 'overIcons', label: 'Our own code, over the icons' },
  ownBehind: { place: 'behindIcons', label: 'Our own code, under the icons' },
  ownOver: { place: 'overIcons', label: 'Our own code, over the icons' },
  library: { label: `The library electron-as-wallpaper${process.platform === 'linux' ? ', over the icons' : ''}` },
};

/** Turns a rectangle of Electron into the unit of our addon and the library's window list: points on macOS, else pixels. */
function systemRect(rect) {
  if (process.platform === 'darwin') return rect;
  const { scaleFactor } = screen.getPrimaryDisplay(); // X11 has one scale for all displays
  return {
    x: Math.round(rect.x * scaleFactor),
    y: Math.round(rect.y * scaleFactor),
    width: Math.round(rect.width * scaleFactor),
    height: Math.round(rect.height * scaleFactor),
  };
}

/** Returns the displays as the library counts them: the main one first, then from left to right. */
function displaysInOrder() {
  const main = screen.getPrimaryDisplay().id;
  const rank = (display) => (display.id === main ? -Infinity : display.bounds.x);
  return screen.getAllDisplays().sort((a, b) => rank(a) - rank(b));
}

/** Tells two sets of displays apart. A Dock or a panel that grows changes only the free space, and is left out. */
function outline() {
  return JSON.stringify(displaysInOrder().map(({ id, bounds, scaleFactor }) => [id, bounds, scaleFactor]));
}

class Scenes {
  list = [];
  /** The way that is shown, a key of WAYS; null when no window is open.
   *  @type {string | null} */
  way = null;
  /** Reasons why nobody can see any window, whatever covers it: locked, asleep. */
  away = new Set();
  usage = null;
  /** Counts up each time the windows are made. */
  made = 0;

  /**
   * @param {{native: object, kwin?: object, onGone: (reason: string) => void, onDisplays: () => void}} parts `onGone` is told when a
   *   window's page crashed, `onDisplays` when the windows were made again for other displays; `kwin` is there in a
   *   Wayland session of KDE
   */
  constructor({ native, kwin, onGone, onDisplays }) {
    this.kwin = kwin;
    this.native = native;
    this.onGone = onGone;
    this.onDisplays = onDisplays;
    this.again = this.again.bind(this);
  }

  /** Opens the windows. `onlyMain` leaves out every display but the main one, `steps` is how often a second the characters
   *  move (0: at every refresh of the screen), `note` is one more line on the painting. Resolves with what the system did. */
  async open(way, { onlyMain = false, steps = STEPS_PER_SECOND, note = '' } = {}) {
    this.close();
    this.way = way;
    this.made += 1;
    this.options = { onlyMain, steps, note };
    this.outline = outline();
    const displays = displaysInOrder().slice(0, onlyMain ? 1 : undefined);
    const attached = [];
    for (const [index, display] of displays.entries()) {
      attached.push(await this.openOn(display, index));
    }
    this.watch();
    return attached[0];
  }

  async openOn(display, index) {
    const win = bareWindow({
      ...display.bounds,
      enableLargerThanScreen: true,
      acceptFirstMouse: true,
      // on Linux this would take the window away from the window manager, which has to place it on the desktop
      ...(process.platform === 'darwin' && { focusable: false }),
      title: PAINTING,
      backgroundColor: '#22334a',
    });
    const scene = { win, display, paused: false };
    this.list.push(scene);
    win.webContents.on('render-process-gone', (_event, { reason }) => {
      if (this.list.includes(scene)) this.onGone(reason);
    });
    await win.loadFile(page('scene.html'));
    if (win.isDestroyed()) throw new Error('the test window was closed while it opened');
    this.tell(scene);
    win.showInactive();
    return this.attach(scene, index);
  }

  /** Tells a window's page what to draw, and where the panel leaves space for it. */
  tell({ win, display }) {
    const { steps, note } = this.options;
    win.webContents.send('scene', { label: WAYS[this.way].label, steps, note, workArea: this.inWindow(display) });
  }

  /** The part of a window that neither the panel nor the menu bar hides, in the window's own coordinates. */
  inWindow({ bounds, workArea }) {
    return { x: workArea.x - bounds.x, y: workArea.y - bounds.y, width: workArea.width, height: workArea.height };
  }

  attach({ win, display }, index) {
    if (this.way === 'library') {
      const { attach } = require('electron-as-wallpaper');
      const { mode, icons, pending } = attach(win, { placement: { monitor: index }, forwardMouseInput: true });
      // it says "absent" where it finds no window with icons: on Linux they are in the wallpaper's window, under ours
      return { how: mode, icons: process.platform === 'linux' ? 'covered' : icons, pending };
    }
    if (this.native.error) throw new Error(this.native.error);
    const { place } = WAYS[this.way];
    const attached = this.native.attach(win.getNativeWindowHandle(), systemRect(display.bounds), place);
    return { how: attached.how, icons: attached.place === 'behindIcons' ? 'above' : 'covered', clicks: attached.clicks };
  }

  /** True when the system draws its own wallpaper over our window, so that nobody can see it. */
  underDesktop() {
    if (this.kwin?.windows) return this.kwin.under;
    return !this.native.error && this.native.underDesktop(this.list[0].win.getNativeWindowHandle());
  }

  /** Resolves with true when the windows are still under the system's wallpaper after some tries to bring them up. */
  async staysUnder() {
    for (let tries = 0; tries < 6 && this.list.length > 0 && this.underDesktop(); tries += 1) {
      this.look();
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    return this.list.length > 0 && this.underDesktop();
  }

  watch() {
    this.timer = setInterval(() => this.look(), LOOK_EVERY_MS);
    for (const event of ['display-added', 'display-removed', 'display-metrics-changed']) screen.on(event, this.again);
    if (this.way === 'ownBehind') this.native.watchMouse((event) => this.forward(event));
  }

  /** Tells the pages about free space that grew or shrank. The windows stay: they fill their displays anyway. */
  follow() {
    const displays = screen.getAllDisplays();
    for (const scene of this.list) {
      scene.display = displays.find(({ id }) => id === scene.display.id) ?? scene.display;
      if (!scene.win.isDestroyed()) this.tell(scene);
    }
  }

  /** Makes the windows again for the displays there are now, once the system has settled. */
  again() {
    clearTimeout(this.settling);
    this.settling = setTimeout(async () => {
      const { way, options } = this;
      if (!way) return;
      if (outline() === this.outline) {
        this.follow();
        return;
      }
      try {
        await this.open(way, options);
        this.onDisplays();
      } catch (error) {
        if (this.way === way) this.onGone(error.message); // not when it was stopped meanwhile
      }
    }, 700);
  }

  /** Sends a click that the icons' window took on to the page under it. */
  forward({ down, x, y }) {
    const hit = this.list.find(({ display: { bounds } }) =>
      x >= bounds.x && x < bounds.x + bounds.width && y >= bounds.y && y < bounds.y + bounds.height);
    hit?.win.webContents.sendInputEvent({
      type: down ? 'mouseDown' : 'mouseUp',
      button: 'left',
      clickCount: 1,
      x: Math.round(x - hit.display.bounds.x),
      y: Math.round(y - hit.display.bounds.y),
    });
  }

  /** How much of a window is covered, from 0 to 1; null when the system does not say. */
  covered({ win, display }) {
    if (this.native.error) return null;
    try {
      if (this.kwin?.windows) return this.kwin.under ? 1 : this.native.coveredBy(display.workArea, this.kwin.windows);
      return this.native.covered(win.getNativeWindowHandle(), systemRect(display.workArea));
    } catch {
      return null;
    }
  }

  /** Keeps our own window over the wallpaper of KDE. */
  raise({ win }) {
    if (this.way === 'library') return;
    try {
      const window = win.getNativeWindowHandle();
      if (!this.kwin?.windows) this.native.raise(window);
      else if (this.kwin.under) this.native.lift(window);
    } catch {
      // the window or the display went away in this moment; the next look tries again
    }
  }

  /** Pauses each window nobody can see, and wakes it when it can be seen again. */
  look() {
    for (const scene of this.list) {
      if (scene.win.isDestroyed()) continue;
      this.raise(scene);
      const paused = this.away.size > 0 || this.covered(scene) >= COVERED;
      if (paused !== scene.paused) {
        scene.paused = paused;
        scene.win.webContents.send('pause', paused);
      }
    }
  }

  /** True when all but a sliver of the main display's painting can be seen, or the system does not say. */
  inView() {
    return !this.hidden() && (this.share() ?? 0) <= IN_VIEW;
  }

  /** True when nobody can see the main display's painting. */
  hidden() {
    this.look();
    return this.list[0]?.paused ?? true;
  }

  /** How much of the main display's painting is covered, from 0 to 1; null when the system does not say. */
  share() {
    return this.list.length > 0 ? this.covered(this.list[0]) : null;
  }

  setAway(reason, away) {
    if (away) this.away.add(reason);
    else this.away.delete(reason);
    if (this.timer) this.look();
  }

  /** Shows CPU and memory on the painting. */
  showUsage(text) {
    for (const { win } of this.list) if (!win.isDestroyed()) win.webContents.send('usage', text);
  }

  /** Resolves with the frames the main display's page painted and the clicks it counted so far. */
  counts() {
    return this.list[0].win.webContents.executeJavaScript('globalThis.homeTrialCounts()');
  }

  /** Resolves with the middle of the main display's button, on the screen. */
  async button() {
    const { win, display: { bounds } } = this.list[0];
    const at = await win.webContents.executeJavaScript('globalThis.homeTrialButton()');
    return { x: bounds.x + at.x, y: bounds.y + at.y };
  }

  close() {
    clearInterval(this.timer);
    clearTimeout(this.settling);
    this.timer = null;
    for (const event of ['display-added', 'display-removed', 'display-metrics-changed']) screen.off(event, this.again);
    if (!this.native.error) this.native.unwatchMouse();
    const { list } = this;
    this.list = [];
    this.way = null;
    for (const { win } of list) if (!win.isDestroyed()) win.destroy();
  }
}

module.exports = { Scenes, WAYS, systemRect };
