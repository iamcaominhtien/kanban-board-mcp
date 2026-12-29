const assert = require('node:assert/strict');
const test = require('node:test');
const { powerMonitor, windows } = require('./electron-stub');
const { Lock } = require('../lib/lock');

async function armed(context, attempt = 'privatePage', native = {}) {
  context.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1_000_000 });
  const calls = [];
  const seen = {};
  const texts = [];
  const lock = new Lock({
    native: {
      lockShow: (_window, way, seconds) => calls.push(`show ${way} ${seconds}`),
      lockHide: () => calls.push('hide'),
      signs: () => ({ locked: false }),
      shown: () => true,
      ...native,
    },
    onSeen: (values) => Object.assign(seen, values, { hiddenBefore: calls.at(-1) === 'hide' }),
    onEnd: (text) => texts.push(text),
  });
  await lock.arm(attempt);
  calls.length = 0;
  return { lock, calls, seen, texts, window: windows.at(-1) };
}

test('the page goes by itself after 9 seconds, and the time is written after it is gone', async (context) => {
  const { calls, seen, texts, window } = await armed(context);
  powerMonitor.emit('lock-screen');
  assert.deepEqual(calls, ['show private 10']);
  context.mock.timers.tick(8900);
  assert.equal(window.isDestroyed(), false);
  context.mock.timers.tick(200);
  assert.deepEqual([window.isDestroyed(), calls.at(-1), seen.endedBy, seen.hiddenBefore], [true, 'hide', 'time', true]);
  assert.ok(seen.removedAfterMs <= 9100);
  assert.equal(texts.length, 1);
});

test('unlocking or sleep takes the page away at once', async (context) => {
  for (const [event, endedBy] of [['unlock-screen', 'unlocked'], ['suspend', 'asleep']]) {
    const { seen, window } = await armed(context, 'privateSide');
    powerMonitor.emit('lock-screen');
    context.mock.timers.tick(1500);
    powerMonitor.emit(event);
    assert.deepEqual([window.isDestroyed(), seen.endedBy], [true, endedBy]);
    context.mock.timers.reset();
  }
});

test('a second sign of the same lock shows nothing again', async (context) => {
  const { lock, calls } = await armed(context);
  powerMonitor.emit('lock-screen');
  powerMonitor.emit('lock-screen');
  assert.equal(calls.length, 1);
  lock.close();
});

test('a lock after the try, or an unlock before any lock, does nothing', async (context) => {
  const { lock, calls, texts } = await armed(context);
  powerMonitor.emit('unlock-screen');
  assert.deepEqual([calls, texts], [[], []]);
  lock.close();
  calls.length = 0;
  powerMonitor.emit('lock-screen');
  assert.deepEqual(calls, []);
});

test('when macOS refuses, the reason is kept and the page is gone', async (context) => {
  const refuse = () => { throw new Error('no such call'); };
  const { seen, texts, window } = await armed(context, 'privateSide', { lockShow: refuse });
  powerMonitor.emit('lock-screen');
  assert.deepEqual([seen.error, window.isDestroyed(), texts.length], ['no such call', true, 1]);
});
