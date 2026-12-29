const assert = require('node:assert/strict');
const test = require('node:test');
const { Meter } = require('../lib/meter');

const process = (seconds, memory = 1024) => ({ cpu: { cumulativeCPUUsage: seconds }, memory: { workingSetSize: memory } });

test('CPU is in percent of one core, over all processes', () => {
  let now = 0;
  let metrics = [process(10), process(5)];
  const meter = new Meter(() => metrics, () => now);
  now = 10_000;
  metrics = [process(10.3), process(5.2, 3072)];
  assert.deepEqual(meter.value(), { seconds: 10, cpuPercent: 5, memoryMB: 4 });
});

test('a process that ended does not make the number negative', () => {
  let now = 0;
  let metrics = [process(10), process(5)];
  const meter = new Meter(() => metrics, () => now);
  now = 1000;
  metrics = [process(10)];
  assert.equal(meter.value().cpuPercent, 0);
});

test('no time passed is no division by zero', () => {
  const meter = new Meter(() => [process(1)], () => 7);
  assert.equal(meter.value().cpuPercent, 0);
});
