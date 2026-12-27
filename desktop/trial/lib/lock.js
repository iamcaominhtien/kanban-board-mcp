// The test page on the macOS lock screen. It is armed first, shows at the next lock, and is gone after 9 seconds: by
// this file, or after 10 by the clock in our addon, which ends the whole app when this file hangs.

const { powerMonitor, screen } = require('electron');
const { bareWindow, page } = require('./window');

const SHOW_MS = 9000;
const CLOCK_S = 10;
const CRASH_MS = 3000;
const WAIT_MS = 180_000;
const LOOK_EVERY_MS = 100;

const TRIES = {
  public: { way: 'public', side: true },
  privateSide: { way: 'private', side: true },
  privatePage: { way: 'private', side: false },
  crash: { way: 'private', side: true, crash: true },
};

class Lock {
  /** @param {{native: object, onSeen: (measured: object) => void, onEnd: (text: string) => void}} parts */
  constructor({ native, onSeen, onEnd }) {
    this.native = native;
    this.onSeen = onSeen;
    this.onEnd = onEnd;
    this.locked = this.locked.bind(this);
  }

  /** Makes the page ready and waits for the next lock, 3 minutes at most. */
  async arm(id) {
    this.close();
    if (this.native.error) throw new Error(this.native.error);
    this.attempt = TRIES[id];
    const { bounds } = screen.getPrimaryDisplay();
    this.win = bareWindow({
      ...bounds,
      width: this.attempt.side ? Math.round(bounds.width / 3) : bounds.width,
      transparent: true,
      focusable: false,
      enableLargerThanScreen: true,
      title: 'Home Trial: lock screen',
    });
    await this.win.loadFile(page('lock.html'), { hash: this.attempt.side ? 'side' : 'page' });
    if (!this.win) return;
    powerMonitor.on('lock-screen', this.locked);
    // the second sign, in case the first does not come
    this.poll = setInterval(() => {
      if (this.native.signs(screen.getPrimaryDisplay().bounds).locked) this.locked('CGSSessionScreenIsLocked');
    }, 250);
    this.waiting = setTimeout(() => this.end('Nobody locked the screen in 3 minutes. Press Start again when you are ready.'), WAIT_MS);
  }

  /** Shows the page. `sign` is what told that the screen is locked; Electron's event brings none. */
  locked(sign) {
    if (this.lockedAt) return;
    this.lockedAt = Date.now();
    clearInterval(this.poll);
    clearTimeout(this.waiting);
    this.onSeen({ lockSign: typeof sign === 'string' ? sign : 'powerMonitor lock-screen', shownAfterMs: null, error: null });
    try {
      this.native.lockShow(this.win.getNativeWindowHandle(), this.attempt.way, CLOCK_S);
    } catch (error) {
      this.onSeen({ error: error.message });
      this.end('macOS refused. The answer is saved; go on with the next one.');
      return;
    }
    this.poll = setInterval(() => this.look(), LOOK_EVERY_MS);
    this.waiting = setTimeout(() => this.timeUp(), this.attempt.crash ? CRASH_MS : SHOW_MS);
  }

  /** Notes when the system first says that the page can be seen. */
  look() {
    if (!this.native.shown(this.win.getNativeWindowHandle())) return;
    clearInterval(this.poll);
    this.onSeen({ shownAfterMs: Date.now() - this.lockedAt });
  }

  timeUp() {
    if (this.attempt.crash) {
      this.onSeen({ endedOnPurpose: true });
      process.kill(process.pid, 'SIGKILL');
    }
    this.onSeen({ removedAfterMs: Date.now() - this.lockedAt });
    this.end('The time is over and the page is gone. Please answer.');
  }

  end(text) {
    this.close();
    this.onEnd(text);
  }

  close() {
    powerMonitor.off('lock-screen', this.locked);
    clearInterval(this.poll);
    clearTimeout(this.waiting);
    if (!this.native.error) this.native.lockHide();
    if (this.win && !this.win.isDestroyed()) this.win.destroy();
    this.win = null;
    this.lockedAt = 0;
  }
}

module.exports = { Lock };
