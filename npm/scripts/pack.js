#!/usr/bin/env node
'use strict';
/**
 * Lays out the npm packages from the programs the release already builds.
 *
 *   node npm/scripts/pack.js platform --key darwin --server-dir dist-server/kanban-mcp-stdio \
 *        --ui ui/dist --drawio dist-drawio [--version 5.8.0] [--out npm/dist]
 *   node npm/scripts/pack.js main [--version 5.8.0] [--out npm/dist]
 *   node npm/scripts/pack.js desktop [--version 5.8.0] [--out npm/dist]
 *
 * `platform` writes `<out>/<key>/`, `main` writes `<out>/main/` with every platform pinned to the same version.
 * The version defaults to the one of `desktop/package.json`, the file the release workflow reads.
 */
const fs = require('node:fs');
const path = require('node:path');
const { SCOPE, PREFIX, PLATFORMS, platformPackageName } = require('../main/lib/platform');

const ROOT = path.resolve(__dirname, '..', '..');
const MAIN_SRC = path.resolve(__dirname, '..', 'main');
const DESKTOP_SRC = path.resolve(__dirname, '..', 'desktop');
const SEMVER = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;

/** The release version (`desktop/package.json`). */
function defaultVersion() {
  return JSON.parse(fs.readFileSync(path.join(ROOT, 'desktop', 'package.json'), 'utf8')).version;
}

function checkVersion(version) {
  if (!SEMVER.test(version)) throw new Error(`"${version}" is not a version like 5.8.0`);
  return version;
}

function writeJson(file, value) {
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

function copyCommon(dest) {
  fs.copyFileSync(path.join(ROOT, 'LICENSE'), path.join(dest, 'LICENSE'));
}

/**
 * Builds the package of one platform.
 * @param {{key: string, serverDir: string, ui: string, drawio: string, version: string, out: string}} o
 * @returns {string} the package folder
 */
function packPlatform({ key, serverDir, ui, drawio, version, out }) {
  const spec = PLATFORMS[key];
  if (!spec) throw new Error(`Unknown platform "${key}". Known: ${Object.keys(PLATFORMS).join(', ')}`);
  checkVersion(version);
  const ext = spec.os[0] === 'win32' ? '.exe' : '';
  const programs = [`kanban-server${ext}`, `kanban-mcp-stdio${ext}`];
  for (const name of programs) {
    if (!fs.existsSync(path.join(serverDir, name))) throw new Error(`${name} not found in ${serverDir}`);
  }
  if (!fs.existsSync(path.join(ui, 'index.html'))) throw new Error(`The built UI (index.html) is not in ${ui}`);
  if (!fs.existsSync(path.join(drawio, 'index.html'))) throw new Error(`The draw.io editor is not in ${drawio}`);

  const dest = path.join(out, key);
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(path.join(dest, 'bin'), { recursive: true });
  for (const name of programs) {
    const target = path.join(dest, 'bin', name);
    fs.copyFileSync(path.join(serverDir, name), target);
    fs.chmodSync(target, 0o755);
  }
  const noMaps = (src) => !src.endsWith('.map');
  fs.cpSync(ui, path.join(dest, 'ui'), { recursive: true, filter: noMaps });
  fs.cpSync(drawio, path.join(dest, 'drawio'), { recursive: true, filter: noMaps });
  copyCommon(dest);
  fs.writeFileSync(
    path.join(dest, 'README.md'),
    `# ${platformPackageName(key)}\n\nThe prebuilt programs of Kanban Board MCP for ${spec.label}. ` +
      `Install \`${SCOPE}/${PREFIX}\` instead; it picks this package for you.\n`,
  );
  writeJson(path.join(dest, 'package.json'), {
    name: platformPackageName(key),
    version,
    description: `Kanban Board MCP prebuilt programs for ${spec.label}`,
    license: 'MIT',
    repository: { type: 'git', url: 'git+https://github.com/iamcaominhtien/kanban-board-mcp.git' },
    os: spec.os,
    cpu: spec.cpu,
    ...(spec.libc && { libc: spec.libc }),
    files: ['bin', 'ui', 'drawio', 'LICENSE'],
    publishConfig: { access: 'public' },
  });
  return dest;
}

/**
 * Builds the main package, with every platform package as an optional dependency of the same version.
 * @param {{version: string, out: string}} o
 * @returns {string} the package folder
 */
function packMain({ version, out }) {
  checkVersion(version);
  const dest = path.join(out, 'main');
  fs.rmSync(dest, { recursive: true, force: true });
  fs.cpSync(MAIN_SRC, dest, { recursive: true });
  copyCommon(dest);
  const manifest = JSON.parse(fs.readFileSync(path.join(MAIN_SRC, 'package.json'), 'utf8'));
  manifest.version = version;
  manifest.optionalDependencies = Object.fromEntries(
    Object.keys(PLATFORMS).map((key) => [platformPackageName(key), version]),
  );
  writeJson(path.join(dest, 'package.json'), manifest);
  return dest;
}

/**
 * Builds the desktop package: the app's own files (the `build.files` of `desktop/package.json` and its icon) in
 * `app/`, the launcher, and a dependency on the main package of the same version (which brings the platform package).
 * @param {{version: string, out: string}} o
 * @returns {string} the package folder
 */
function packDesktop({ version, out }) {
  checkVersion(version);
  const desktopDir = path.join(ROOT, 'desktop');
  const desktopManifest = JSON.parse(fs.readFileSync(path.join(desktopDir, 'package.json'), 'utf8'));
  const dest = path.join(out, 'desktop');
  fs.rmSync(dest, { recursive: true, force: true });
  fs.cpSync(DESKTOP_SRC, dest, { recursive: true });
  const app = path.join(dest, 'app');
  fs.mkdirSync(path.join(app, 'build'), { recursive: true });
  for (const file of desktopManifest.build.files) fs.copyFileSync(path.join(desktopDir, file), path.join(app, file));
  fs.copyFileSync(path.join(desktopDir, 'build', 'icon.png'), path.join(app, 'build', 'icon.png'));
  writeJson(path.join(app, 'package.json'), {
    name: 'kanban-board-desktop',
    productName: 'Kanban Board',
    version,
    main: 'main.js',
    license: 'MIT',
  });
  copyCommon(dest);
  const manifest = JSON.parse(fs.readFileSync(path.join(DESKTOP_SRC, 'package.json'), 'utf8'));
  manifest.version = version;
  manifest.dependencies = {
    ...manifest.dependencies,
    [`${SCOPE}/${PREFIX}`]: version,
  };
  manifest.dependencies.electron = desktopManifest.devDependencies.electron.replace(/^[\^~]/, '');
  writeJson(path.join(dest, 'package.json'), manifest);
  return dest;
}

function parseFlags(argv) {
  const flags = {};
  for (let i = 0; i < argv.length; i += 2) {
    if (!argv[i].startsWith('--') || argv[i + 1] === undefined) throw new Error(`Bad argument: ${argv[i]}`);
    flags[argv[i].slice(2)] = argv[i + 1];
  }
  return flags;
}

function cli(argv) {
  const [command, ...rest] = argv;
  const flags = parseFlags(rest);
  const version = flags.version || defaultVersion();
  const out = path.resolve(flags.out || path.join(ROOT, 'npm', 'dist'));
  if (command === 'main') return console.log(packMain({ version, out }));
  if (command === 'desktop') return console.log(packDesktop({ version, out }));
  if (command === 'platform') {
    for (const need of ['key', 'server-dir', 'ui', 'drawio']) {
      if (!flags[need]) throw new Error(`--${need} is required`);
    }
    return console.log(
      packPlatform({
        key: flags.key,
        serverDir: path.resolve(flags['server-dir']),
        ui: path.resolve(flags.ui),
        drawio: path.resolve(flags.drawio),
        version,
        out,
      }),
    );
  }
  throw new Error('Usage: pack.js platform|main|desktop [--flag value ...]');
}

if (require.main === module) {
  try {
    cli(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}

module.exports = { packPlatform, packMain, packDesktop, defaultVersion };
