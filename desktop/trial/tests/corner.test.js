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
