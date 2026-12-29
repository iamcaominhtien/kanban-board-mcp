const assert = require('node:assert/strict');
const test = require('node:test');
const { faults } = require('../scripts/check-mac');

const tries = (ids, measured) => Object.fromEntries(ids.map((id) => [id, { measured: { ...measured } }]));
const good = () => ({
  steps: {
    desktop: tries(['ownBehind', 'ownOver', 'library'], { worked: true, clicksCounted: 1, cameBackFromDock: true }),
    corner: tries(['corner'], { hiddenForFullScreen: 1, cameBack: 1 }),
    lock: tries(['public', 'privateSide', 'privatePage'], { error: null, shownAfterMs: 110, removedAfterMs: 9010 }),
    cost: { cost: { measured: { visible: { measured: true }, visibleCalm: { measured: true }, visibleSmooth: { measured: true }, covered: { measured: true, framesAfterFirstSecond: 0 } } } },
  },
});

test('a run in which everything works has no fault', () => {
  assert.deepEqual(faults(good()), []);
});

test('each thing that can go wrong is named', () => {
  const run = good();
  run.steps.desktop.ownBehind.measured.clicksCounted = 0;
  run.steps.desktop.ownBehind.measured.cameBackFromDock = false;
  run.steps.lock.privateSide.measured = { error: 'refused', shownAfterMs: null };
  run.steps.lock.privatePage.measured = { error: null, shownAfterMs: null, removedAfterMs: 9000 };
  run.steps.corner.corner.measured.hiddenForFullScreen = 0;
  run.steps.lock.public.measured.removedAfterMs = 12_000;
  run.steps.cost.cost.measured.covered.framesAfterFirstSecond = 3;
  run.steps.cost.cost.measured.visible = { measured: false, reason: 'a display came or went meanwhile' };
  assert.deepEqual(faults(run), [
    'desktop ownBehind counted 0 clicks, not 1',
    'the control window did not come back from the Dock',
    'lock public removed the page after 12000 ms',
    'lock privateSide: refused',
    'lock privatePage never showed the page',
    'the corner window hid 0 times for full screen and came back 1 times, not once each',
    'cost visible was not measured: a display came or went meanwhile',
    'painted 3 frames while covered',
  ]);
});
