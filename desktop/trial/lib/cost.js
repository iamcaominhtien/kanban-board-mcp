// The cost test, which runs by itself: visible, visible with the smoothest motion, covered, on battery.

const { powerMonitor, powerSaveBlocker, screen, shell } = require('electron');
const { Meter } = require('./meter');
const { bareWindow, page } = require('./window');

const FIRST_SECOND_MS = 1000;
/** How long the test waits for the person: to unplug, or to move windows aside. */
const PERSON_MS = 15 * 60_000;
/** A cable that also carries a display changes the displays; the windows are made again after that. */
const SETTLE_MS = 2000;

const PARTS = [
  { id: 'visible', text: 'Visible' },
  { id: 'visibleSmooth', text: 'Visible, with the smoothest motion', smooth: true, share: 0.5 },
  { id: 'covered', text: 'Covered by another window', cover: true },
  { id: 'battery', text: 'On battery', battery: true },
];

/** Thrown when the person stops the test. */
class Stopped extends Error {}

class Cost {
  /**
   * @param {{scenes: object, metrics: () => object[], way: string, seconds: number, onPart: (id: string, measured: object) => void,
   *   onText: (text: string, canSkip?: boolean) => void, raise: () => void, personMs?: number}} parts `raise` brings the
   *   control window up, `personMs` is how long to wait for the person (15 minutes)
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
    await this.scenes.open(this.way, { onlyMain: true, smooth: part.smooth });
    if (part.cover) await this.openCover();
    this.raise();
    if (!part.cover && !(await this.inSight(title))) {
      this.notMeasured(part, 'other windows covered the painting');
      return;
    }
    const seconds = Math.max(2, Math.round(this.seconds * (part.share ?? 1)));
    await this.wait(FIRST_SECOND_MS); // starting the page is not part of the cost
    const { disturbed, ...measured } = await this.measure(seconds, title, part);
    if (disturbed) this.notMeasured(part, disturbed);
    else this.onPart(part.id, { measured: true, reason: null, ...measured, onBattery: powerMonitor.isOnBatteryPower() });
    this.cover?.destroy();
    this.cover = null;
  }

  notMeasured({ id, text }, reason) {
    this.missing.push(`${text}: ${reason}`);
    this.onPart(id, { measured: false, reason });
  }

  /** Says why a part that runs is worth nothing, or returns null. */
  disturbance({ cover }, made) {
    if (this.scenes.made !== made) return 'a display came or went meanwhile';
    if (!cover && this.scenes.hidden()) return 'something covered the painting, or the screen was off or locked';
    return null;
  }

  async measure(seconds, title, part) {
    const { made } = this.scenes;
    const meter = new Meter(this.metrics);
    const before = await this.scenes.counts();
    await this.wait(FIRST_SECOND_MS);
    const afterFirst = await this.scenes.counts();
    for (let left = seconds - 1; left > 0; left -= 1) {
      this.onText(`${title}. ${left} ${left === 1 ? 'second' : 'seconds'} left.`);
      await this.wait(1000);
      const disturbed = this.disturbance(part, made);
      if (disturbed) return { disturbed };
    }
    const after = await this.scenes.counts();
    return {
      ...meter.value(),
      framesPainted: after.frames - before.frames,
      framesAfterFirstSecond: after.frames - afterFirst.frames,
      heat: process.platform === 'darwin' ? powerMonitor.getCurrentThermalState() : 'unknown',
    };
  }

  /** Asks the person for something and waits until it is so. Resolves with false after a long time or at Skip. */
  async ask(text, done) {
    if (done()) return true;
    this.skipped = false;
    this.raise();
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

  /** Waits until the painting can be seen. */
  async inSight(title) {
    await this.wait(FIRST_SECOND_MS); // the first look at what covers it
    return this.ask(`${title}. Other windows cover the painting: minimise them, or press Skip.`, () => !this.scenes.hidden());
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
