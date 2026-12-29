// Home Trial: a small test app that shows what works of Home behind the desktop icons, in a corner and on the lock
// screen, and what it costs. README.md says how to use it. It changes no setting of the system: everything it does is
// a window of its own, and those go with the app. In a Wayland session KWin also gets a small script (lib/kwin.js).

const path = require('node:path');
const { app, BrowserWindow, clipboard, ipcMain, powerMonitor, screen, session, shell } = require('electron');
const { clean, personOf } = require('./lib/clean');
const { Corner } = require('./lib/corner');
const { Cost, PARTS } = require('./lib/cost');
const { KWin } = require('./lib/kwin');
const { Lock } = require('./lib/lock');
const { Meter } = require('./lib/meter');
const { loadNative } = require('./lib/native');
const { Result } = require('./lib/result');
const { Scenes } = require('./lib/scenes');
const { stepsFor } = require('./lib/steps');
const { describe } = require('./lib/system');

const USAGE_EVERY_MS = 2000;
const LOCK_EVERY_MS = 1000;
/** How long a page that is asked for its numbers may take, so that Stop and Quit always work. */
const ANSWER_MS = 1000;
/** The window manager needs a moment to put a window in its place. */
const SETTLE_MS = 500;
const SIGNALS = ['suspend', 'resume', 'lock-screen', 'unlock-screen', 'on-ac', 'on-battery', 'thermal-state-change'];
/** Signals after which nobody can see the desktop, and the ones that end them. */
const AWAY = { suspend: ['asleep', true], resume: ['asleep', false], 'lock-screen': ['locked', true], 'unlock-screen': ['locked', false] };

if (process.env.HOME_TRIAL_DIR) app.setPath('userData', path.resolve(process.env.HOME_TRIAL_DIR));

const auto = process.argv.includes('--auto');
/** Set by the workflow on a Mac that nobody uses: also tries the calls of the lock screen, without a lock. */
const checkMac = auto && process.platform === 'darwin' && process.argv.includes('--check-mac');

/** Returns the seconds of each part of the cost test, from `--cost-seconds=N` (2 to 3600). */
function costSeconds() {
  const given = Number(/^--cost-seconds=(\d+)$/.exec(process.argv.find((arg) => arg.startsWith('--cost-seconds=')) ?? '')?.[1]);
  return given >= 2 && given <= 3600 ? given : 120;
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

class Trial {
  /** The try that runs now; null between two tries.
   *  @type {{step: string, attempt: string} | null} */
  running = null;
  text = '';

  constructor() {
    this.person = personOf([app.getPath('userData'), app.getAppPath()]);
    this.native = loadNative({ packaged: app.isPackaged, resources: process.resourcesPath });
    this.steps = stepsFor(process.platform);
    this.result = new Result(app.getPath('userData'), {
      app: 'Home Trial',
      version: app.getVersion(),
      system: describe({ version: process.getSystemVersion(), displays: screen.getAllDisplays() }),
    });
    const { desktop, session: kind } = this.result.data.system;
    this.kwin = desktop === 'KDE' && kind === 'wayland' ? new KWin(app.getPath('userData')) : null;
    this.scenes = new Scenes({
      native: this.native,
      kwin: this.kwin,
      onGone: (reason) => this.failed(`The test window closed: ${reason}.`),
      onDisplays: () => this.displaysChanged(),
    });
    this.corner = new Corner({ native: this.native, kwin: this.kwin, onSeen: (seen) => this.measured(seen) });
    this.lock = new Lock({ native: this.native, onSeen: (seen) => this.measured(seen), onEnd: (text) => this.ended(text) });
    if (process.platform === 'darwin' && !this.native.error) this.result.measured('lock', 'calls', this.lockCalls());
  }

  /** Which private calls of the lock screen this macOS has. */
  lockCalls() {
    return Object.fromEntries(this.native.lockCalls().map(({ name, found }) => [name, found]));
  }

  /** Writes what the app saw to the try that runs. Texts lose what names the person. */
  measured(values) {
    if (!this.running) return;
    const written = { ...values };
    if (typeof written.error === 'string') written.error = clean(written.error, this.person);
    this.result.measured(this.running.step, this.running.attempt, written);
    this.push();
  }

  /** What the control window shows. */
  state() {
    const { running, text, canSkip } = this;
    const { notice, data } = this.result;
    return { steps: this.steps, results: data.steps, system: data.system.name, notice, running, text, canSkip, file: this.result.file };
  }

  push() {
    if (this.control && !this.control.isDestroyed()) this.control.webContents.send('state', this.state());
  }

  say(text, canSkip = false) {
    this.text = text;
    this.canSkip = canSkip;
    this.push();
  }

  /** Brings the control window up, also from the Dock or the task bar. */
  showControl() {
    if (!this.control || this.control.isDestroyed()) return;
    if (this.control.isMinimized()) this.control.restore();
    this.control.show();
  }

  /** Ends the try that runs and says how it went. */
  ended(text) {
    this.clear();
    if (this.control?.isMinimized()) this.showControl(); // the cost test puts it away
    this.say(text);
  }

  failed(reason) {
    this.measured({ worked: false, error: reason });
    this.ended(`This did not work here: ${reason} This is written down; go on with the next one.`);
  }

  /** Writes how many clicks the painting that is open has counted. */
  async saveCounts() {
    const { running } = this;
    if (running?.step !== 'desktop' || this.scenes.list.length === 0) return;
    const { clicks, frames } = await Promise.race([this.scenes.counts().catch(() => ({})), wait(ANSWER_MS).then(() => ({}))]);
    if (this.running === running && clicks !== undefined) this.measured({ clicksCounted: clicks, framesPainted: frames });
  }

  displaysChanged() {
    const { step, attempt } = this.running ?? {};
    if (step !== 'desktop') return;
    const before = this.result.entry(step, attempt).measured.displayChanges ?? 0;
    this.measured({ displayChanges: before + 1, displays: screen.getAllDisplays().length });
  }

  /** Takes every test window away. */
  clear() {
    this.cost?.stop();
    this.cost = null;
    this.scenes.close();
    this.corner.close();
    this.lock.close();
    this.running = null;
    this.canSkip = false;
  }

  /** Starts a try of a step after ending the one before. */
  async start(step, attempt) {
    const known = this.steps.find(({ id }) => id === step)?.tries.some(({ id }) => id === attempt);
    if (!known) return;
    await this.saveCounts();
    this.clear();
    const running = { step, attempt };
    this.running = running;
    this.say('Starting…');
    try {
      await this.begin(step, attempt);
    } catch (error) {
      if (this.running === running) this.failed(error.message);
    }
  }

  begin(step, attempt) {
    switch (step) {
      case 'desktop':
        return this.beginDesktop(attempt);
      case 'corner':
        return this.beginCorner();
      case 'lock':
        return this.beginLock(attempt);
      case 'cost':
        return this.beginCost();
      default:
        return this.finish();
    }
  }

  async beginDesktop(way) {
    const attached = await this.scenes.open(way);
    await wait(SETTLE_MS);
    const under = await this.scenes.staysUnder();
    if (this.running?.attempt !== way) return; // stopped meanwhile
    const displays = screen.getAllDisplays().length;
    if (under) {
      this.measured({ ...attached, displays, icons: 'above' });
      this.failed('the system draws its own wallpaper over the painting, so nobody can see it.');
      return;
    }
    this.measured({ worked: true, error: null, ...attached, displays });
    const place = attached.icons === 'above' ? 'It is under your icons.' : 'It covers your icons until it stops.';
    this.say(`The painting is on your desktop. ${place} Move your windows aside, try it, then answer.`);
  }

  async beginCorner() {
    await this.corner.open();
    this.measured({ worked: true, error: null });
    this.say('The small window is at the bottom right. Try it, then answer and press Stop.');
  }

  async beginLock(attempt) {
    // an earlier run of this try says nothing about this one
    this.measured({ error: null, lockSign: null, shownAfterMs: null, removedAfterMs: null, endedBy: null, endedOnPurpose: false });
    await this.lock.arm(attempt);
    this.say('Ready. Lock the Mac now: Control + Command + Q. Then unlock it and answer here.');
  }

  async beginCost() {
    const { earlierRuns = [], ...before } = this.result.entry('cost', 'cost').measured;
    if (Object.values(before).some(Boolean)) earlierRuns.push(before); // one run's numbers never stand beside another's
    this.measured({ ...Object.fromEntries(PARTS.map(({ id }) => [id, null])), error: null, earlierRuns });
    this.cost = new Cost({
      scenes: this.scenes,
      metrics: () => app.getAppMetrics(),
      way: process.platform === 'darwin' ? 'ownBehind' : 'own',
      seconds: costSeconds(),
      personMs: auto ? 0 : undefined,
      onPart: (id, measured) => this.measured({ [id]: measured }),
      onText: (text, canSkip) => this.say(text, canSkip),
      control: {
        show: () => this.showControl(),
        hide: () => this.control.minimize(),
        away: () => this.control.isMinimized(),
      },
    });
    const { cost } = this;
    if (!(await cost.run())) return;
    const missing = cost.missing.length > 0 ? ` Not measured: ${cost.missing.join('; ')}. Start measures all of it again, if you want that number.` : '';
    this.ended(`Done and saved.${missing} Please answer the questions about the fan.`);
  }

  finish() {
    this.measured({ done: true });
    this.ended('Every test window is gone. Look at your desktop, then answer.');
  }

  /** Runs every step that needs no person, then quits. */
  async runAll() {
    for (const { id: step, tries } of this.steps) {
      for (const { id: attempt } of tries) {
        if (step === 'lock' && !(checkMac && attempt !== 'crash')) continue; // needs someone who locks and unlocks
        console.log(`${step}: ${attempt}`);
        await this.runAlone(step, attempt);
        this.ended('');
      }
    }
    console.log('done: the result file is written');
    app.quit();
  }

  /** Asks the workflow to open the app again, as a click in the Dock does, and writes whether the control window came back. */
  async reopened() {
    await wait(3000); // the click on the painting comes first
    this.control.show();
    this.control.minimize();
    await wait(2000);
    const away = this.control.isMinimized();
    console.log('open me');
    for (let waited = 0; waited < 10_000 && this.control.isMinimized(); waited += 200) await wait(200);
    this.measured({ cameBackFromDock: away && !this.control.isMinimized() });
  }

  /** Asks the workflow to put another app in full screen, and waits until the small window hid and came back. */
  async cornerInFullScreen() {
    console.log('full screen me');
    for (let waited = 0; waited < 30_000 && this.corner.seen?.cameBack === 0; waited += 500) await wait(500);
  }

  /** Runs one try for a few seconds, without a person. */
  async runAlone(step, attempt) {
    if (step === 'desktop') this.control.hide(); // leaves the painting free for a picture and a click
    await this.start(step, attempt);
    if (!this.running) return;
    if (step === 'lock') {
      this.lock.locked('nobody locked, only the calls were tried');
      while (this.running) await wait(200); // the page ends itself
      return;
    }
    if (step === 'desktop') {
      const { x, y } = await this.scenes.button();
      console.log(`click at ${x} ${y}`);
      if (checkMac && attempt === 'ownBehind') await this.reopened();
    }
    if (checkMac && step === 'corner') await this.cornerInFullScreen();
    await wait(5000);
    await this.saveCounts();
    this.control.show();
  }

  lookAtLock() {
    const locked = powerMonitor.getSystemIdleState(60) === 'locked';
    if (locked === Boolean(this.locked)) return;
    this.locked = locked;
    this.result.signal(locked ? 'idle state locked' : 'idle state unlocked');
    this.scenes.setAway('locked', locked);
  }

  watchSystem() {
    for (const name of SIGNALS) {
      powerMonitor.on(name, () => {
        this.result.signal(name);
        if (AWAY[name]) this.scenes.setAway(...AWAY[name]);
      });
    }
    // KDE locks without Electron's `lock-screen` event, but Electron's idle state knows
    if (process.platform === 'linux') setInterval(() => this.lookAtLock(), LOCK_EVERY_MS);
    const usage = new Meter(() => app.getAppMetrics());
    setInterval(() => {
      const { cpuPercent, memoryMB } = usage.value();
      usage.restart();
      this.scenes.showUsage(`CPU ${cpuPercent.toFixed(1)}% of one core · ${memoryMB} MB`);
    }, USAGE_EVERY_MS);
  }

  listen() {
    ipcMain.handle('state', () => this.state());
    ipcMain.handle('start', (_event, step, attempt) => this.start(String(step), String(attempt)));
    ipcMain.handle('stop', async () => {
      await this.saveCounts();
      this.ended('Stopped. The test windows are gone.');
    });
    ipcMain.handle('skip', () => this.cost?.skip());
    ipcMain.handle('answer', (_event, step, attempt, question, value) => {
      this.result.answer(step, attempt, question, value === 'yes' ? 'yes' : 'no');
      this.push();
    });
    ipcMain.handle('note', (_event, step, attempt, text) => this.result.note(step, attempt, String(text)));
    ipcMain.handle('result', () => JSON.stringify(this.result.data, null, 2));
    ipcMain.handle('copy', () => clipboard.writeText(JSON.stringify(this.result.data, null, 2)));
    ipcMain.handle('folder', () => shell.showItemInFolder(this.result.file));
    ipcMain.handle('quit', async () => {
      await this.saveCounts();
      app.quit();
    });
  }

  async openControl() {
    this.control = new BrowserWindow({
      width: 880,
      height: 760,
      minWidth: 560,
      minHeight: 480,
      title: 'Home Trial',
      backgroundColor: '#f6f4ef',
      webPreferences: { preload: path.join(__dirname, 'preload.js') },
    });
    this.control.setMenuBarVisibility(false);
    this.control.on('closed', () => app.quit());
    await this.control.loadFile(path.join(__dirname, 'ui', 'control.html'));
  }
}

async function main() {
  // The desktop layer needs an X11 window, also in a Wayland session. Electron chooses before this file runs.
  if (process.platform === 'linux' && app.commandLine.getSwitchValue('ozone-platform') !== 'x11') {
    console.error('Start the trial with "npm start": it needs the flag --ozone-platform=x11.');
    app.exit(1);
    return;
  }
  if (!app.requestSingleInstanceLock()) {
    app.quit();
    return;
  }
  await app.whenReady();
  // the spell checker would fetch a dictionary from the internet, and the trial needs none
  session.defaultSession.setSpellCheckerLanguages([]);
  session.defaultSession.setSpellCheckerEnabled(false);
  const trial = new Trial();
  app.on('second-instance', () => trial.showControl());
  // a click in the Dock: macOS brings no minimised window back while another window, our painting, can be seen
  app.on('activate', () => trial.showControl());
  app.on('before-quit', () => trial.clear());
  app.on('will-quit', (event) => {
    if (!trial.kwin) return;
    event.preventDefault(); // KWin forgets our script first
    const { kwin } = trial;
    trial.kwin = null;
    kwin.stop().finally(() => app.quit());
  });
  app.on('window-all-closed', () => app.quit());
  trial.listen();
  trial.watchSystem();
  await trial.kwin?.start();
  await trial.openControl();
  if (auto) await trial.runAll();
}

main().catch((error) => {
  console.error(error);
  app.exit(1);
});
