const assert = require('node:assert/strict');
const test = require('node:test');
const { display, windows } = require('./electron-stub');
const { Corner } = require('../lib/corner');

test('the small window follows the free space of the display', async (context) => {
  context.mock.timers.enable({ apis: ['setInterval'] });
  const corner = new Corner({ native: { error: 'not needed here' }, onSeen() {} });
  await corner.open();
  const win = windows.at(-1);
  assert.deepEqual([win.options.x, win.options.y], [860, 608]);
  context.mock.timers.tick(500);
  assert.equal(win.bounds, undefined, 'it stays while nothing changes');
  const before = display.workArea;
  display.workArea = { x: 0, y: 0, width: 800, height: 560 };
  context.mock.timers.tick(500);
  assert.deepEqual(win.bounds, { x: 460, y: 408, width: 320, height: 132 });
  display.workArea = before;
  corner.close();
});

test('the small window is away in full screen, whichever sign tells it, and comes back once', async (context) => {
  context.mock.timers.enable({ apis: ['setInterval'] });
  const nothing = { fullScreen: false, fullScreenSpace: false };
  for (const sign of ['fullScreen', 'fullScreenSpace']) {
    const native = { now: nothing, signs: () => native.now };
    const corner = new Corner({ native, onSeen() {} });
    await corner.open();
    const win = windows.at(-1);
    context.mock.timers.tick(500);
    assert.equal(win.shown, true);
    native.now = { ...nothing, [sign]: true };
    context.mock.timers.tick(1500);
    assert.deepEqual([win.shown, corner.seen.hiddenForFullScreen], [false, 1], sign);
    native.now = nothing;
    context.mock.timers.tick(1500);
    assert.deepEqual([win.shown, corner.seen.cameBack], [true, 1], sign);
    const kinds = process.platform === 'darwin' ? [false, ...(sign === 'fullScreenSpace' ? [true] : [])] : undefined;
    assert.deepEqual(corner.seen.fullScreenSpace, kinds, 'only macOS has this sign');
    corner.close();
  }
});
