// The small window in the corner: always on top, never takes the keyboard, away while an app fills its display.

const { execFile } = require('node:child_process');
const { screen } = require('electron');
const { fills } = require('./kwin');
const { systemRect } = require('./scenes');
const { bareWindow, page } = require('./window');

const SIZE = { width: 320, height: 132 };
const GAP = 20;
const LOOK_EVERY_MS = 500;

/** Asks KDE whether "Do not disturb" is on. Resolves with null where nobody answers. */
function doNotDisturb() {
  if (process.platform !== 'linux') return Promise.resolve(null);
  const args = [
    '--session', '--print-reply', '--reply-timeout=1000', '--dest=org.freedesktop.Notifications',
    '/org/freedesktop/Notifications', 'org.freedesktop.DBus.Properties.Get',
    'string:org.freedesktop.Notifications', 'string:Inhibited',
  ];
  return new Promise((resolve) => {
    execFile('/usr/bin/dbus-send', args, { timeout: 2000 }, (error, out) => {
      const answer = error ? null : /boolean (true|false)/.exec(out);
      resolve(answer ? answer[1] === 'true' : null);
    });
  });
}

/** Returns where the window belongs: the bottom right of what the panel and the Dock leave free on the main display. */
function place() {
  const { x, y, width, height } = screen.getPrimaryDisplay().workArea;
  return { ...SIZE, x: x + width - SIZE.width - GAP, y: y + height - SIZE.height - GAP };
}

class Corner {
  /** @param {{native: object, kwin?: object, onSeen: (measured: object) => void}} parts `onSeen` gets each change of what is known */
  constructor({ native, kwin, onSeen }) {
    this.kwin = kwin;
    this.native = native;
    this.onSeen = onSeen;
  }

  async open() {
    this.close();
    this.place = place();
    const mac = process.platform === 'darwin';
    const win = bareWindow({
      ...this.place,
      alwaysOnTop: true,
      focusable: false,
      ...(mac && { type: 'panel' }),
      title: 'Home Trial: corner',
      backgroundColor: '#fdf6e7',
    });
    this.win = win;
    this.seen = { focusTaken: 0, hiddenForFullScreen: 0, cameBack: 0, ...(mac && { fullScreenSpace: [] }), sharing: [], doNotDisturb: [] };
    if (mac) win.setVisibleOnAllWorkspaces(true, { skipTransformProcessType: true });
    win.on('focus', () => {
      this.seen.focusTaken += 1;
      this.onSeen(this.seen);
    });
    await win.loadFile(page('corner.html'));
    if (win.isDestroyed()) return;
    win.showInactive();
    this.onSeen(this.seen);
    this.timer = setInterval(() => this.look(), LOOK_EVERY_MS);
    this.slowTimer = setInterval(async () => this.remember('doNotDisturb', await doNotDisturb()), 2000);
  }

  /** Keeps each different answer once, in the order they came. */
  remember(sign, value) {
    if (!this.seen || this.seen[sign].includes(value)) return;
    this.seen[sign].push(value);
    this.onSeen(this.seen);
  }

  /** Moves the window when the display, the panel or the Dock changed its size. */
  follow() {
    const next = place();
    if (next.x === this.place.x && next.y === this.place.y) return;
    this.place = next;
    this.win.setBounds(next);
  }

  look() {
    if (this.win.isDestroyed()) return;
    this.follow();
    if (this.native.error) return;
    const { bounds } = screen.getDisplayMatching(this.win.getBounds());
    const signs = this.native.signs(systemRect(bounds));
    this.remember('sharing', signs.sharing ?? null);
    if (this.seen.fullScreenSpace) this.remember('fullScreenSpace', signs.fullScreenSpace ?? null);
    // either sign is enough: a game can fill the display without a Space of its own
    const fullScreen = this.kwin?.windows ? fills(this.kwin.windows, bounds) : signs.fullScreen || signs.fullScreenSpace === true;
    if (fullScreen === !this.win.isVisible()) return;
    if (fullScreen) {
      this.win.hide();
      this.seen.hiddenForFullScreen += 1;
    } else {
      this.win.showInactive();
      this.seen.cameBack += 1;
    }
    this.onSeen(this.seen);
  }

  close() {
    clearInterval(this.timer);
    clearInterval(this.slowTimer);
    this.seen = null;
    if (this.win && !this.win.isDestroyed()) this.win.destroy();
    this.win = null;
  }
}

module.exports = { Corner };
