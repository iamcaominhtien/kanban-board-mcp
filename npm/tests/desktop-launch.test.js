'use strict';
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { buildLaunch, appDir, RESOURCES_ENV } = require('../desktop/lib/launch');

test('buildLaunch runs Electron on the app folder with the platform package in the environment', () => {
  const launch = buildLaunch({
    electron: '/e/electron',
    appDir: '/pkg/app',
    root: '/platform',
    argv: ['--no-sandbox'],
    env: { PATH: '/bin', ELECTRON_RUN_AS_NODE: '1' },
  });
  assert.strictEqual(launch.command, '/e/electron');
  assert.deepStrictEqual(launch.args, ['/pkg/app', '--no-sandbox']);
  assert.strictEqual(launch.env[RESOURCES_ENV], '/platform');
  assert.strictEqual(launch.env.PATH, '/bin');
  assert.ok(!('ELECTRON_RUN_AS_NODE' in launch.env));
});

test('the variable name matches what the desktop app reads', () => {
  const { NPM_RESOURCES_ENV } = require('../../desktop/main-helpers');
  assert.strictEqual(RESOURCES_ENV, NPM_RESOURCES_ENV);
});

test('appDir is the app folder of the package', () => {
  assert.strictEqual(path.basename(appDir()), 'app');
});
