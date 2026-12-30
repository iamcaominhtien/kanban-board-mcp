// The cost test, which runs by itself: visible, with half the steps, with the smoothest motion, covered, on battery.

const { powerMonitor, powerSaveBlocker, screen, shell } = require('electron');
const { Meter } = require('./meter');
const { bareWindow, page } = require('./window');

const FIRST_SECOND_MS = 1000;
/** How long the test waits for the person: to unplug, or to move windows aside. */
const PERSON_MS = 15 * 60_000;
/** A cable that also carries a display changes the displays; the windows are made again after that. */
const SETTLE_MS = 2000;
/** One second of the test that took longer than this means that the computer or the app stood still. */
const STALL_MS = 4000;
/** How often the control window says how many seconds are left. */
const TEXT_EVERY_S = 10;

const PARTS = [
  { id: 'visible', text: 'Visible' },
  { id: 'visibleCalm', text: 'Visible, with half the steps', steps: 6, share: 0.5 },
  { id: 'visibleSmooth', text: 'Visible, with the smoothest motion', steps: 0, share: 0.5 },
  { id: 'covered', text: 'Covered by another window', cover: true },
  { id: 'battery', text: 'On battery', battery: true },
];

const IN_THE_WAY = 'a window covered part of the painting';
const OTHER_DISPLAY = 'a display came or went meanwhile';

/** Thrown when the person stops the test. */
class Stopped extends Error {}

class Cost {
  /**
   * @param {{scenes: object, metrics: () => object[], way: string, seconds: number, onPart: (id: string, measured: object) => void,
   *   onText: (text: string, canSkip?: boolean) => void, control: {show: () => void, hide: () => void, away: () => boolean},
   *   personMs?: number}} parts `control` is the app's own window, which must not lie over the painting (`away` says that it
   *   does not), `personMs` is how long to wait for the person (15 minutes)
   */
  constructor(parts) {
    Object.assign(this, parts);
    this.stopped = false;
    /** The parts that gave no number, for the last sentence. */
    this.missing = [];
  }

  /** Runs every part. Resolves with false when it was stopped. */
  async run() {
    const awake = powerSaveBlocker.start('prevent-display-sleep'); // a dark screen would cost nothing
    try {
      for (const [index, part] of PARTS.entries()) {
        await this.runPart(part, `Part ${index + 1} of ${PARTS.length}: ${part.text}`);
      }
      return true;
    } catch (error) {
      if (error instanceof Stopped) return false;
      throw error;
    } finally {
      powerSaveBlocker.stop(awake);
      // after a stop the windows may already be those of the next try
      if (!this.stopped) {
        this.cover?.destroy();
        this.scenes.close();
      }
    }
  }

  async runPart(part, title) {
    if (part.battery && !(await this.unplugged(title))) {
      this.notMeasured(part, 'the computer was not on battery');
      return;
    }
    const seconds = Math.max(2, Math.round(this.seconds * (part.share ?? 1)));
    const note = `${title}: ${seconds} seconds. To stop, open the Home Trial window.`;
    await this.scenes.open(this.way, { onlyMain: true, steps: part.steps, note });
    if (part.cover) {
      await this.openCover();
      this.control.show();
    } else {
      this.control.hide();
    }
    const { disturbed, ...measured } = await this.measureInView(seconds, title, part);
    if (disturbed) this.notMeasured(part, disturbed);
    else this.onPart(part.id, { measured: true, reason: null, ...measured, onBattery: powerMonitor.isOnBatteryPower() });
    this.cover?.destroy();
    this.cover = null;
  }

  /**
   * Measures a part, again from its start when the person opened a window over the painting and moved it away, and once
   * more when a display came or went: the cable of the charger may carry one.
   */
  async measureInView(seconds, title, part) {
    await this.wait(FIRST_SECOND_MS); // starting the page is not part of the cost
    // the system may need a moment more to put the control window away
    for (let tries = 0; !part.cover && tries < 6 && !this.clear(); tries += 1) await this.wait(500);
    this.anyway = false;
    for (let displays = 0; displays < 2; ) {
      if (!part.cover && !(await this.inView(title))) return { disturbed: IN_THE_WAY };
      const measured = await this.measure(seconds, title, part);
      if (measured.disturbed === OTHER_DISPLAY) {
        displays += 1;
        await this.wait(SETTLE_MS);
      } else if (measured.disturbed !== IN_THE_WAY) {
        return measured;
      }
    }
    return { disturbed: OTHER_DISPLAY };
  }

  notMeasured({ id, text }, reason) {
    this.missing.push(`${text}: ${reason}`);
    this.onPart(id, { measured: false, reason });
  }

  /** Says why a part that runs is worth nothing, or returns null. */
  disturbance({ cover }, made) {
    if (this.scenes.made !== made) return OTHER_DISPLAY;
    if (this.scenes.away.size > 0) return 'the screen was locked or the computer slept';
    return cover || this.clear() ? null : IN_THE_WAY;
  }

  /** True when neither the control window nor another app lies over the painting, or the person said to go on anyway. */
  clear() {
    if (!this.control.away()) return false;
    return this.anyway ? !this.scenes.hidden() : this.scenes.inView();
  }

  async measure(seconds, title, part) {
    const { made } = this.scenes;
    const meter = new Meter(this.metrics);
    const before = await this.scenes.counts();
    await this.wait(FIRST_SECOND_MS);
    const afterFirst = await this.scenes.counts();
    for (let left = seconds - 1; left > 0; left -= 1) {
      // a text that changes each second would be a cost of its own: 1 to 2% of a core on a Mac
      if (left === seconds - 1 || left % TEXT_EVERY_S === 0) this.onText(`${title}. ${left} ${left === 1 ? 'second' : 'seconds'} left.`);
      const since = Date.now();
      await this.wait(1000);
      const stood = Date.now() - since > STALL_MS;
      const disturbed = stood ? 'the computer or the app stood still meanwhile' : this.disturbance(part, made);
      if (disturbed) return { disturbed };
    }
    const after = await this.scenes.counts();
    return {
      ...meter.value(),
      framesPainted: after.frames - before.frames,
      framesAfterFirstSecond: after.frames - afterFirst.frames,
      coveredShare: Number((this.scenes.share() ?? 0).toFixed(2)),
      heat: process.platform === 'darwin' ? powerMonitor.getCurrentThermalState() : 'unknown',
    };
  }

  /** Asks the person for something and waits until it is so. Resolves with false after a long time or at Skip. */
  async ask(text, done) {
    if (done()) return true;
    this.skipped = false;
    this.control.show();
    if (this.personMs !== 0) shell.beep();
    this.onText(text, true);
    for (let waited = 0; waited < (this.personMs ?? PERSON_MS) && !this.skipped; waited += 500) {
      await this.wait(500);
      if (done()) return true;
    }
    return false;
  }

  /** Waits for the charger to be unplugged. */
  async unplugged(title) {
    const onBattery = await this.ask(`${title}. Unplug the charger now, or press Skip.`, () => powerMonitor.isOnBatteryPower());
    if (onBattery) await this.wait(SETTLE_MS);
    return onBattery;
  }

  /**
   * Waits until all of the painting can be seen. Skip measures all the same: a window that covers it may be one nobody
   * sees, of a screen recorder for example. Resolves with false when there is nothing to measure.
   */
  async inView(title) {
    const text = `${title}. Nothing may lie over the painting: minimise the other windows, then this one. Or press Skip to measure anyway.`;
    this.skipped = false;
    if (await this.ask(text, () => this.clear())) return true;
    if (!this.skipped) return false;
    this.anyway = true;
    this.control.hide();
    await this.wait(SETTLE_MS);
    return this.clear();
  }

  async openCover() {
    const { workArea } = screen.getPrimaryDisplay();
    this.cover = bareWindow({ ...workArea, title: 'Home Trial: cover', backgroundColor: '#e9e4d8' });
    await this.cover.loadFile(page('cover.html'));
    this.cover?.showInactive();
  }

  async wait(ms) {
    await new Promise((resolve) => setTimeout(resolve, ms));
    if (this.stopped) throw new Stopped();
  }

  skip() {
    this.skipped = true;
  }

  /** Ends the test. Whoever stops it closes the windows. */
  stop() {
    this.stopped = true;
    this.cover?.destroy();
    this.cover = null;
  }
}

module.exports = { Cost, PARTS };
