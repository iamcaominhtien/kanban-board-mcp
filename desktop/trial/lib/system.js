// What the result file says about the computer: enough to compare, nothing that names the person.

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');

/** Returns the name in a Linux system's `os-release` file, for example "Ubuntu 24.04.1 LTS", or an empty text. */
function distribution(file = '/etc/os-release') {
  try {
    return /^PRETTY_NAME="?([^"\n]*)/m.exec(fs.readFileSync(file, 'utf8'))?.[1] ?? '';
  } catch {
    return '';
  }
}

/** Returns the version of KDE Plasma, for example "5.27.11", or an empty text. */
function plasma() {
  try {
    return /[\d.]+/.exec(execFileSync('/usr/bin/plasmashell', ['--version'], { encoding: 'utf8', timeout: 3000, stdio: 'pipe' }))?.[0] ?? '';
  } catch {
    return '';
  }
}

/** Returns the row's name of a system, for example "macOS 26.2, Apple M3" or "KDE, x11". */
function nameOf({ platform, version, chip, desktop, session }) {
  if (platform === 'darwin') return `macOS ${version}, ${chip}`;
  return `${desktop || 'Linux'}, ${session || 'unknown session'}`;
}

/** Returns what is written about this computer. `displays` are Electron's displays. */
function describe({ version, displays, env = process.env }) {
  const about = {
    platform: process.platform,
    version,
    ...(process.platform === 'linux' && { distribution: distribution(), plasma: plasma() }),
    arch: process.arch,
    chip: os.cpus()[0]?.model.trim() ?? 'unknown',
    cores: os.cpus().length,
    memoryGB: Math.round(os.totalmem() / 2 ** 30),
    desktop: env.XDG_CURRENT_DESKTOP ?? '',
    session: env.XDG_SESSION_TYPE ?? '',
    electron: process.versions.electron ?? '',
    displays: displays.map(({ size, scaleFactor }) => ({ width: size.width, height: size.height, scale: scaleFactor })),
  };
  const name = nameOf(about);
  return { id: name, name, ...about };
}

module.exports = { describe, distribution, nameOf };
