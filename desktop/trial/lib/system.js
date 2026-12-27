// What the result file says about the computer: enough to compare, nothing that names the person.

const os = require('node:os');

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

module.exports = { describe, nameOf };
