const assert = require('node:assert/strict');
const test = require('node:test');
const { display, screen, windows } = require('./electron-stub');
const { Scenes } = require('../lib/scenes');

const native = {
  attach: () => ({ how: 'stub', place: 'overIcons', clicks: 'native' }),
  covered: () => 0,
  raise() {},
  unwatchMouse() {},
};

async function setUp(context) {
  context.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const seen = { displays: 0 };
  const scenes = new Scenes({ native, onGone: assert.fail, onDisplays: () => { seen.displays += 1; } });
  await scenes.open('own');
  const { bounds, workArea } = display;
  context.after(() => {
    scenes.close();
    Object.assign(display, { bounds, workArea });
  });
  const settle = async () => {
    screen.emit('display-metrics-changed');
    context.mock.timers.tick(1000);
    await new Promise(setImmediate);
  };
  return { scenes, seen, settle };
}

test('a Dock that grows keeps the painting and only moves what stands on it', async (context) => {
  const { scenes, seen, settle } = await setUp(context);
  const win = windows.at(-1);
  display.workArea = { ...display.workArea, height: 700 };
  await settle();
  assert.equal(windows.at(-1), win);
  assert.deepEqual([win.isDestroyed(), scenes.made, seen.displays], [false, 1, 0]);
  assert.equal(win.sent.at(-1)[1].workArea.height, 700);
});

test('another resolution makes the painting again', async (context) => {
  const { scenes, seen, settle } = await setUp(context);
  const win = windows.at(-1);
  display.bounds = { ...display.bounds, width: 1000 };
  await settle();
  assert.deepEqual([win.isDestroyed(), scenes.made, seen.displays], [true, 2, 1]);
  assert.equal(windows.at(-1).options.width, 1000);
});
