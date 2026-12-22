'use strict';
/**
 * What `kanban-board-desktop` starts: Electron on the app folder, with the platform package named in the environment.
 */
const path = require('node:path');

/** Name of the environment variable `desktop/main-helpers.js` reads (NPM_RESOURCES_ENV there). */
const RESOURCES_ENV = 'KANBAN_DESKTOP_RESOURCES';

/**
 * Builds the command that starts the app.
 * @param {{electron: string, appDir: string, root: string, argv: string[], env: NodeJS.ProcessEnv}} o
 *   `electron` is the Electron program, `appDir` the folder with the app's `package.json`, `root` the platform package.
 * @returns {{command: string, args: string[], env: NodeJS.ProcessEnv}}
 */
function buildLaunch({ electron, appDir, root, argv, env }) {
  const next = { ...env, [RESOURCES_ENV]: root };
  // the variable turns Electron into plain Node (it is set when a tool runs inside an Electron app, e.g. VS Code)
  delete next.ELECTRON_RUN_AS_NODE;
  return { command: electron, args: [appDir, ...argv], env: next };
}

/** The folder of the app inside this package. */
function appDir() {
  return path.join(__dirname, '..', 'app');
}

module.exports = { RESOURCES_ENV, buildLaunch, appDir };
