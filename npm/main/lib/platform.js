'use strict';
/**
 * Finds the prebuilt programs of this machine.
 *
 * The main package holds no binary. Each platform has its own package (`@iamcaominhtien1905/kanban-board-mcp-<key>`)
 * with `os` and `cpu` fields, listed under `optionalDependencies`, so npm installs only the one that fits.
 */
const fs = require('node:fs');
const path = require('node:path');

const SCOPE = '@iamcaominhtien1905';
const PREFIX = 'kanban-board-mcp';

/** The platforms that have a package: key, npm `os` and `cpu` lists (and `libc` on Linux). */
const PLATFORMS = {
  darwin: { os: ['darwin'], cpu: ['arm64', 'x64'], label: 'macOS (Apple silicon and Intel)' },
  'win32-x64': { os: ['win32'], cpu: ['x64'], label: 'Windows (x64)' },
  'linux-x64': { os: ['linux'], cpu: ['x64'], libc: ['glibc'], label: 'Linux (x64, glibc)' },
};

/** Environment variable that points to an unpacked platform package (tests, or a local build). */
const DIR_ENV = 'KANBAN_NPM_PLATFORM_DIR';

/**
 * Returns the package key for a platform and CPU, or `null` when there is no build for it.
 * @param {string} [platform] `process.platform`
 * @param {string} [arch] `process.arch`
 */
function platformKey(platform = process.platform, arch = process.arch) {
  for (const [key, spec] of Object.entries(PLATFORMS)) {
    if (spec.os.includes(platform) && spec.cpu.includes(arch)) return key;
  }
  return null;
}

/** The npm name of the package for a platform key. */
function platformPackageName(key) {
  return `${SCOPE}/${PREFIX}-${key}`;
}

/**
 * Locates the programs and the shipped UI and draw.io folders.
 * @param {{platform?: string, arch?: string, env?: NodeJS.ProcessEnv}} [opts]
 * @returns {{root: string, server: string, stdio: string, uiDist: string, drawio: string}}
 * @throws {Error} with a message that says what to do, when the machine has no package or it is not installed
 */
function locate(opts = {}) {
  const platform = opts.platform || process.platform;
  const arch = opts.arch || process.arch;
  const env = opts.env || process.env;
  let root = env[DIR_ENV];
  if (!root) {
    const key = platformKey(platform, arch);
    if (!key) {
      const supported = Object.values(PLATFORMS).map((p) => p.label).join(', ');
      throw new Error(`There is no prebuilt Kanban Board for ${platform}-${arch}. Supported: ${supported}.`);
    }
    const name = platformPackageName(key);
    try {
      root = path.dirname(require.resolve(`${name}/package.json`, { paths: [__dirname] }));
    } catch {
      throw new Error(
        `The package ${name} is not installed. Reinstall without --no-optional / --omit=optional, ` +
          `e.g. npm install -g ${SCOPE}/${PREFIX}`,
      );
    }
  }
  const ext = platform === 'win32' ? '.exe' : '';
  const located = {
    root,
    server: path.join(root, 'bin', `kanban-server${ext}`),
    stdio: path.join(root, 'bin', `kanban-mcp-stdio${ext}`),
    uiDist: path.join(root, 'ui'),
    drawio: path.join(root, 'drawio'),
  };
  if (!fs.existsSync(located.server)) throw new Error(`kanban-server is missing from ${root}.`);
  return located;
}

/** Makes sure a program can run: a package unpacked without its mode bits (some tools do that) gets them back. */
function ensureExecutable(file) {
  if (process.platform === 'win32') return;
  try {
    fs.chmodSync(file, 0o755);
  } catch {
    // read-only install: the program may still run, the spawn error says if it does not
  }
}

module.exports = { SCOPE, PREFIX, PLATFORMS, DIR_ENV, platformKey, platformPackageName, locate, ensureExecutable };
