// CPU and memory of the whole app, from two looks at `app.getAppMetrics()`.

/** Adds up the CPU seconds and the memory of all processes. */
function total(metrics) {
  let seconds = 0;
  let memoryKB = 0;
  for (const { cpu, memory } of metrics) {
    seconds += cpu.cumulativeCPUUsage ?? 0;
    memoryKB += memory.workingSetSize;
  }
  return { seconds, memoryMB: Math.round(memoryKB / 1024) };
}

/** Measures from its creation on. CPU is in percent of one core, so two busy cores are 200. */
class Meter {
  constructor(read, now = Date.now) {
    this.read = read;
    this.now = now;
    this.restart();
  }

  restart() {
    this.at = this.now();
    this.first = total(this.read());
  }

  /** Returns `{ seconds, cpuPercent, memoryMB }` since the start. */
  value() {
    const seconds = (this.now() - this.at) / 1000;
    const last = total(this.read());
    // a process that ended takes its seconds with it
    const used = Math.max(0, last.seconds - this.first.seconds);
    const cpuPercent = seconds > 0 ? Math.round((used / seconds) * 1000) / 10 : 0;
    return { seconds: Math.round(seconds * 10) / 10, cpuPercent, memoryMB: last.memoryMB };
  }
}

module.exports = { Meter, total };
