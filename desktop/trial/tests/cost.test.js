const assert = require('node:assert/strict');
const test = require('node:test');
const { blocker, powerMonitor } = require('./electron-stub');
const { Cost } = require('../lib/cost');

/** Lets the mocked time pass, in small steps so that promises in between are served. */
async function pass(context, ms) {
  for (let done = 0; done < ms; done += 100) {
    context.mock.timers.tick(100);
    await new Promise(setImmediate);
  }
}

function setUp(context, options = {}) {
  context.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const parts = {};
  const scenes = {
    made: 0,
    away: new Set(),
    covered: false,
    opened: null,
    open: async (way) => {
      scenes.made += 1;
      scenes.opened = way;
    },
    close: () => {
      scenes.opened = null;
    },
    inView: () => !scenes.covered,
    hidden: () => false,
    share: () => (scenes.covered ? 0.3 : 0),
    counts: async () => ({ frames: 0, clicks: 0 }),
  };
  const control = {
    open: true,
    show: () => { control.open = true; },
    hide: () => { control.open = false; },
    away: () => !control.open,
  };
  const texts = [];
  const cost = new Cost({
    scenes, control, metrics: () => [], way: 'own', seconds: 3, personMs: 5000, onText: (text) => texts.push(text),
    onPart: (id, measured) => { parts[id] = measured; },
    ...options,
  });
  return { control, cost, parts, scenes, texts };
}

test('all parts are measured, and the display stays awake only meanwhile', async (context) => {
  const { cost, parts, scenes } = setUp(context);
  powerMonitor.onBattery = true;
  const run = cost.run();
  assert.equal(blocker.on, 1);
  await pass(context, 40_000);
  assert.equal(await run, true);
  assert.deepEqual(Object.entries(parts).map(([id, { measured }]) => [id, measured]),
    [['visible', true], ['visibleCalm', true], ['visibleSmooth', true], ['covered', true], ['battery', true]]);
  assert.deepEqual([blocker.on, scenes.opened, cost.missing], [0, null, []]);
  powerMonitor.onBattery = false;
});

test('the text about the time left changes only every 10 seconds, so that it is no cost of its own', async (context) => {
  const { cost, texts } = setUp(context, { seconds: 25 });
  const run = cost.run();
  await pass(context, 28_000);
  assert.deepEqual(texts.filter((text) => text.startsWith('Part 1')).map((text) => text.split(' seconds left')[0].split(' ').at(-1)), ['24', '20', '10']);
  cost.stop();
  await pass(context, 1000);
  await run;
});

test('a painting under other windows gives no number', async (context) => {
  const { cost, parts, scenes } = setUp(context);
  scenes.covered = true;
  const run = cost.run();
  await pass(context, 60_000);
  await run;
  assert.deepEqual(parts.visible, { measured: false, reason: 'a window covered part of the painting' });
  assert.equal(parts.covered.measured, true, 'the covered part is meant to be covered');
  assert.equal(cost.missing.length, 4);
});

test('the control window is away while the painting is measured, and back while it is covered', async (context) => {
  const seen = {};
  const { control, cost } = setUp(context, { onPart: (id) => { seen[id] = control.open; } });
  powerMonitor.onBattery = true;
  const run = cost.run();
  await pass(context, 40_000);
  await run;
  powerMonitor.onBattery = false;
  assert.deepEqual(seen, { visible: false, visibleCalm: false, visibleSmooth: false, covered: true, battery: false });
});

test('a part is measured again from its start after the person opened the control window', async (context) => {
  const { control, cost, parts, texts } = setUp(context);
  const run = cost.run();
  await pass(context, 2500);
  control.open = true;
  await pass(context, 4500);
  assert.equal(parts.visible, undefined);
  assert.match(texts.at(-1), /Nothing may lie over the painting/);
  control.open = false;
  await pass(context, 1500);
  assert.equal(parts.visible, undefined, 'the seconds before do not count');
  await pass(context, 40_000);
  await run;
  assert.equal(parts.visible.measured, true);
});

test('Skip measures under a window that nobody can move away, and writes how much it covers', async (context) => {
  const { cost, parts, scenes } = setUp(context);
  scenes.covered = true;
  const run = cost.run();
  await pass(context, 5000);
  cost.skip();
  await pass(context, 8000);
  assert.deepEqual([parts.visible.measured, parts.visible.coveredShare], [true, 0.3]);
  cost.stop();
  await pass(context, 1000);
  await run;
});

test('a part is measured once more after a display came or went', async (context) => {
  const { cost, parts, scenes } = setUp(context);
  const run = cost.run();
  await pass(context, 2500);
  scenes.made += 1;
  await pass(context, 40_000);
  await run;
  assert.equal(parts.visible.measured, true);
});

test('another display, a lock and a stop of the clock end the part without a number', async (context) => {
  const spoil = {
    'display came or went': ({ scenes }) => { scenes.made += 1; scenes.restless = true; },
    'locked or the computer slept': ({ scenes }) => { scenes.away.add('locked'); },
    'stood still': ({ late }) => { late.by = 30_000; },
  };
  const late = { by: 0 };
  for (const [reason, happen] of Object.entries(spoil)) {
    const { cost, parts, scenes } = setUp(context);
    const { now } = Date;
    late.by = 0;
    Date.now = () => now.call(Date) + late.by;
    const run = cost.run();
    await pass(context, 2500);
    happen({ scenes, late });
    await pass(context, 1500);
    if (scenes.restless) {
      await pass(context, 3500);
      scenes.made += 1;
      await pass(context, 4000);
    }
    assert.ok(parts.visible?.reason.includes(reason), `${reason}: ${JSON.stringify(parts.visible)}`);
    cost.stop();
    await pass(context, 2000);
    await run;
    Date.now = now;
    context.mock.timers.reset();
  }
});

test('a stopped test leaves the windows of the next try alone', async (context) => {
  const { cost, scenes } = setUp(context);
  const run = cost.run();
  await pass(context, 300);
  cost.stop();
  scenes.close();
  await scenes.open('ownBehind');
  await pass(context, 3000);
  assert.equal(await run, false);
  assert.equal(scenes.opened, 'ownBehind');
  assert.equal(blocker.on, 0);
});
