const assert = require('node:assert/strict');
const test = require('node:test');
const { fills, windowsOf } = require('../lib/kwin');

const screen = { x: 0, y: 0, width: 1280, height: 800 };

test('a line of dbus-monitor becomes the windows KWin named', () => {
  assert.deepEqual(windowsOf('   string "windows 1 0,190,114,900,528;1,-1280,0,1280,800"'), {
    under: true,
    windows: [
      { fullScreen: false, x: 190, y: 114, width: 900, height: 528 },
      { fullScreen: true, x: -1280, y: 0, width: 1280, height: 800 },
    ],
  });
  assert.deepEqual(windowsOf('   string "windows 0 "'), { under: false, windows: [] });
});

test('any other line says nothing', () => {
  for (const line of ['', 'method call time=1 sender=:1.2', '   string ":1.31"', '   string "windows 1,2']) {
    assert.equal(windowsOf(line), null, line);
  }
});

test('only an app in full screen on this display counts', () => {
  const at = (fullScreen, x) => [{ ...screen, fullScreen, x }];
  assert.equal(fills(at(true, 0), screen), true);
  assert.equal(fills(at(false, 0), screen), false, 'maximised with a hidden panel');
  assert.equal(fills(at(true, 1280), screen), false, 'on the other display');
  assert.equal(fills([], screen), false);
});
