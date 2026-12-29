// trial-result.json: what the app measured and what the person answered. Every change is on disk before the call
// returns, and the file is replaced in one step, so a crash leaves the last whole version.

const fs = require('node:fs');
const path = require('node:path');

const NAME = 'trial-result.json';

/** Returns a file name for the file that is put aside, for example `trial-result.broken-1.json`. */
function asideName(folder, why) {
  let number = 1;
  while (fs.existsSync(path.join(folder, `trial-result.${why}-${number}.json`))) number += 1;
  return `trial-result.${why}-${number}.json`;
}

function read(file) {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return { data: null };
    throw error;
  }
  try {
    const data = JSON.parse(text);
    if (data?.steps && typeof data.steps === 'object') return { data };
  } catch {
    // not JSON: put aside below
  }
  return { data: null, broken: true };
}

/** The result file in `folder`. An earlier one of the same system is continued; any other is put aside, never lost. */
class Result {
  constructor(folder, about) {
    fs.mkdirSync(folder, { recursive: true });
    this.file = path.join(folder, NAME);
    /** A sentence for the person when an earlier file was put aside. */
    this.notice = '';
    const before = read(this.file);
    const other = before.data && before.data.system?.id !== about.system.id;
    if (before.broken || other) {
      const aside = asideName(folder, before.broken ? 'broken' : 'earlier');
      fs.renameSync(this.file, path.join(folder, aside));
      this.notice = before.broken
        ? `The earlier result file could not be read. It is kept as ${aside}, and a new one was started.`
        : `The earlier result file is from another system. It is kept as ${aside}, and a new one was started.`;
      before.data = null;
    }
    this.data = { ...about, starts: 0, signals: [], steps: {}, ...before.data, version: about.version, system: about.system };
    this.data.starts += 1;
    this.save();
  }

  save() {
    const next = `${this.file}.new`;
    const file = fs.openSync(next, 'w');
    try {
      fs.writeSync(file, `${JSON.stringify(this.data, null, 2)}\n`);
      fs.fsyncSync(file);
    } finally {
      fs.closeSync(file);
    }
    fs.renameSync(next, this.file);
  }

  /** Returns the entry of one try of a step, made when it is new. */
  entry(step, attempt) {
    this.data.steps[step] ??= {};
    this.data.steps[step][attempt] ??= { measured: {}, answers: {}, note: '' };
    return this.data.steps[step][attempt];
  }

  /** Adds what the app saw to a try. */
  measured(step, attempt, values) {
    Object.assign(this.entry(step, attempt).measured, values);
    this.save();
  }

  answer(step, attempt, question, value) {
    this.entry(step, attempt).answers[question] = value;
    this.save();
  }

  note(step, attempt, text) {
    this.entry(step, attempt).note = text;
    this.save();
  }

  /** Remembers a signal of the system (locked, asleep, on battery) with its time since the start. The last 200 stay. */
  signal(name) {
    this.data.signals.push({ name, start: this.data.starts, second: Math.round(process.uptime()) });
    this.data.signals.splice(0, this.data.signals.length - 200);
    this.save();
  }
}

module.exports = { NAME, Result };
