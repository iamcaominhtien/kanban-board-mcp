// The cost test, which runs by itself: visible, visible with the smoothest motion, covered, on battery.

const { powerMonitor, screen } = require('electron');
const { Meter } = require('./meter');
const { bareWindow, page } = require('./window');

const FIRST_SECOND_MS = 1000;
const UNPLUG_MS = 60_000;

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
   *   onText: (text: string, canSkip?: boolean) => void, raise: () => void}} parts `raise` brings the control window up
   */
  constructor(parts) {
    Object.assign(this, parts);
    this.stopped = false;
  }

  async run() {
    try {
      for (const [index, part] of PARTS.entries()) {
        await this.runPart(part, `Part ${index + 1} of ${PARTS.length}: ${part.text}`);
      }
      return true;
    } catch (error) {
      if (error instanceof Stopped) return false;
      throw error;
    } finally {
      this.cover?.destroy();
      this.scenes.close();
    }
  }

  async runPart(part, title) {
    if (part.battery && !(await this.unplugged(title))) {
      this.onPart(part.id, { measured: false, reason: 'the computer was not on battery' });
      return;
    }
    await this.scenes.open(this.way, { onlyMain: true, smooth: part.smooth });
    if (part.cover) await this.openCover();
    this.raise();
    const seconds = Math.max(2, Math.round(this.seconds * (part.share ?? 1)));
    await this.wait(FIRST_SECOND_MS); // starting the page is not part of the cost
    const measured = await this.measure(seconds, title);
    this.onPart(part.id, { measured: true, ...measured, onBattery: powerMonitor.isOnBatteryPower() });
    this.cover?.destroy();
    this.cover = null;
  }

  async measure(seconds, title) {
    const meter = new Meter(this.metrics);
    const before = await this.scenes.counts();
    await this.wait(FIRST_SECOND_MS);
    const afterFirst = await this.scenes.counts();
    for (let left = seconds - 1; left > 0; left -= 1) {
      this.onText(`${title}. ${left} ${left === 1 ? 'second' : 'seconds'} left.`);
      await this.wait(1000);
    }
    const after = await this.scenes.counts();
    return {
      ...meter.value(),
      framesPainted: after.frames - before.frames,
      framesAfterFirstSecond: after.frames - afterFirst.frames,
      heat: process.platform === 'darwin' ? powerMonitor.getCurrentThermalState() : 'unknown',
    };
  }

  /** Waits for the charger to be unplugged. Resolves with false after a minute or when the person skips it. */
  async unplugged(title) {
    this.skipped = false;
    for (let waited = 0; waited < (this.unplugMs ?? UNPLUG_MS); waited += 500) {
      if (powerMonitor.isOnBatteryPower()) return true;
      if (this.skipped) return false;
      this.onText(`${title}. Unplug the charger now, or press Skip.`, true);
      await this.wait(500);
    }
    return powerMonitor.isOnBatteryPower();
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

  stop() {
    this.stopped = true;
    this.cover?.destroy();
    this.cover = null;
  }
}

module.exports = { Cost, PARTS };
