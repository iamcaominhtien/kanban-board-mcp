// Checks the result file of `--auto --check-mac`, which the workflow makes on a Mac that nobody uses. Reads it from
// standard input. Ends with an error that names what did not work.

const fs = require('node:fs');

/** Returns what is wrong, one sentence each. */
function faults({ steps }) {
  const found = [];
  for (const id of ['ownBehind', 'ownOver', 'library']) {
    const { worked, clicksCounted: clicks, error } = steps.desktop[id].measured;
    if (!worked) found.push(`desktop ${id} did not work: ${error}`);
    else if (clicks !== 1) found.push(`desktop ${id} counted ${clicks} clicks, not 1`);
  }
  if (!steps.desktop.ownBehind.measured.cameBackFromDock) found.push('the control window did not come back from the Dock');
  for (const id of ['public', 'privateSide', 'privatePage']) {
    const { error, shownAfterMs, removedAfterMs } = steps.lock[id].measured;
    if (error) found.push(`lock ${id}: ${error}`);
    else if (typeof shownAfterMs !== 'number') found.push(`lock ${id} never showed the page`);
    else if (typeof removedAfterMs !== 'number' || removedAfterMs > 10_000) found.push(`lock ${id} removed the page after ${removedAfterMs} ms`);
  }
  const { hiddenForFullScreen: hidden, cameBack } = steps.corner.corner.measured;
  if (hidden !== 1 || cameBack !== 1) found.push(`the corner window hid ${hidden} times for full screen and came back ${cameBack} times, not once each`);
  const { cost } = steps.cost;
  for (const id of ['visible', 'visibleCalm', 'visibleSmooth', 'covered']) {
    const { measured, reason } = cost.measured[id];
    if (!measured) found.push(`cost ${id} was not measured: ${reason}`);
  }
  const { framesAfterFirstSecond: frames = 0 } = cost.measured.covered;
  if (frames !== 0) found.push(`painted ${frames} frames while covered`);
  return found;
}

if (require.main === module) {
  const found = faults(JSON.parse(fs.readFileSync(0, 'utf8')));
  if (found.length > 0) {
    console.error(found.join('\n'));
    process.exit(1);
  }
  console.log('all of it works on this Mac');
}

module.exports = { faults };
