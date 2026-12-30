// node --test lib/route.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { guarded } from './route.mjs';

const held = () => ({ aborted: 0, async abort() { this.aborted += 1; } });

async function run(route, message) {
  const failed = [];
  await guarded(async () => { throw new Error(message); }, (e) => failed.push(e.message))(route);
  return failed;
}

for (const message of [
  'route.fulfill: Fetch response has been disposed',
  'route.continue: Target page, context or browser has been closed',
  'route.abort: Target page, context or browser has been closed',
]) {
  test(`a request whose page closed is left alone: ${message}`, async () => {
    const route = held();
    assert.deepEqual(await run(route, message), []);
    assert.equal(route.aborted, 0);
  });
}

test('any other error is handed on, and the request is let go', async () => {
  const route = held();
  assert.deepEqual(await run(route, 'route.fulfill: Route is already handled!'), ['route.fulfill: Route is already handled!']);
  assert.equal(route.aborted, 1);
});
