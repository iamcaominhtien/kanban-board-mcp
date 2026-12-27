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
    covered: false,
    opened: null,
    open: async (way) => {
      scenes.made += 1;
      scenes.opened = way;
    },
    close: () => {
      scenes.opened = null;
    },
    hidden: () => scenes.covered,
    counts: async () => ({ frames: 0, clicks: 0 }),
  };
  const cost = new Cost({
    scenes, metrics: () => [], way: 'own', seconds: 3, personMs: 5000, raise() {}, onText() {},
    onPart: (id, measured) => { parts[id] = measured; },
    ...options,
  });
  return { cost, parts, scenes };
}

test('all parts are measured, and the display stays awake only meanwhile', async (context) => {
  const { cost, parts, scenes } = setUp(context);
  powerMonitor.onBattery = true;
  const run = cost.run();
  assert.equal(blocker.on, 1);
  await pass(context, 40_000);
  assert.equal(await run, true);
  assert.deepEqual(Object.entries(parts).map(([id, { measured }]) => [id, measured]),
    [['visible', true], ['visibleSmooth', true], ['covered', true], ['battery', true]]);
  assert.deepEqual([blocker.on, scenes.opened, cost.missing], [0, null, []]);
  powerMonitor.onBattery = false;
});

test('a painting under other windows gives no number', async (context) => {
  const { cost, parts, scenes } = setUp(context);
  scenes.covered = true;
  const run = cost.run();
  await pass(context, 60_000);
  await run;
  assert.deepEqual(parts.visible, { measured: false, reason: 'other windows covered the painting' });
  assert.equal(parts.covered.measured, true, 'the covered part is meant to be covered');
  assert.equal(cost.missing.length, 3);
});

test('a window that comes over the painting, or another display, ends the part without a number', async (context) => {
  const { cost, parts, scenes } = setUp(context);
  const run = cost.run();
  await pass(context, 3500);
  scenes.covered = true;
  await pass(context, 1500);
  assert.match(parts.visible.reason, /covered the painting/);
  scenes.covered = false;
  await pass(context, 2700);
  scenes.made += 1;
  await pass(context, 40_000);
  await run;
  assert.match(parts.visibleSmooth.reason, /display came or went/);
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
