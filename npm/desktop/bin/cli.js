#!/usr/bin/env node
'use strict';
/**
 * `kanban-board-desktop`: opens the Kanban Board desktop app from npm. The window and the menus are the installed
 * app's (same code); the server, the UI and draw.io come from the platform package of the main package.
 */
const { spawn } = require('node:child_process');
const { buildLaunch, appDir } = require('../lib/launch');
const pkg = require('../package.json');

const argv = process.argv.slice(2);
if (argv[0] === '--version' || argv[0] === '-v') {
  console.log(pkg.version);
  process.exit(0);
}
if (argv[0] === '--help' || argv[0] === '-h') {
  console.log(`kanban-board-desktop ${pkg.version}

Opens the Kanban Board desktop app. It uses the same data folder as the installed app.
Extra words go to Electron (on Linux, --no-sandbox when the sandbox is not available).`);
  process.exit(0);
}

let located;
try {
  // the programs are in the platform package that the main package picks for this machine
  located = require('@iamcaominhtien1905/kanban-board-mcp/lib/platform').locate();
} catch (err) {
  console.error(err.message);
  process.exit(1);
}

let electron;
try {
  electron = require('electron'); // the path of the Electron program (its install script downloads it)
} catch (err) {
  console.error(`Electron is not installed (${err.message}). Reinstall without --ignore-scripts.`);
  process.exit(1);
}

const launch = buildLaunch({ electron, appDir: appDir(), root: located.root, argv, env: process.env });
const child = spawn(launch.command, launch.args, { stdio: 'inherit', env: launch.env });
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => child.kill(signal));
child.on('error', (err) => {
  console.error(`Cannot start Electron: ${err.message}`);
  process.exit(1);
});
child.on('exit', (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
