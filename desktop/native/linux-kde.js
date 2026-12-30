// The layer of KDE Plasma 5: Home is a wallpaper plugin of our own, so Plasma draws the icons over it
// (docs/design/home-trial.md). Putting it on changes the person's wallpaper setting, so the plugin each screen had is
// saved first and put back at Home off, at Quit, after a crash and at the next start.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const childProcess = require('node:child_process');
const crypto = require('node:crypto');
const { fileURLToPath, pathToFileURL } = require('node:url');

const PLUGIN = 'com.kanbanboard.home';
/** The wallpapers that come with Plasma. Any other one is another app drawing the desktop. */
const KDE_OWN = new Set(['org.kde.image', 'org.kde.color', 'org.kde.slideshow', 'org.kde.potd']);
const PLUGIN_FILES = ['metadata.json', 'contents/config/main.xml', 'contents/ui/main.qml'];
const DBUS_TIMEOUT_MS = 4000;

/** Plasma 5 only: the trial tried neither Plasma 6 nor another desktop, so there the switch is not shown. */
function supported({ platform = process.platform, env = process.env } = {}) {
  const desktops = (env.XDG_CURRENT_DESKTOP ?? '').split(':');
  return platform === 'linux' && desktops.includes('KDE') && env.KDE_SESSION_VERSION === '5';
}

const pluginDir = (env = process.env, home = os.homedir()) =>
  path.join(env.XDG_DATA_HOME || path.join(home, '.local', 'share'), 'plasma', 'wallpapers', PLUGIN);

/** Writes the plugin into the person's own Plasma folder; each file is read, so it also comes out of the app's archive. */
function install(dir, source = path.join(__dirname, 'kde-wallpaper')) {
  for (const file of PLUGIN_FILES) {
    const target = path.join(dir, file);
    fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 });
    fs.writeFileSync(target, fs.readFileSync(path.join(source, file)), { mode: 0o600 });
  }
}

const uninstall = (dir) => fs.rmSync(dir, { recursive: true, force: true });

/**
 * `[{id, screen, plugin, image}]` of every desktop: also one of another activity or of an unplugged screen, whose
 * `screen` is -1. `id` names the desktop for good; screens change their numbers. `image` is the picture of Plasma's
 * own picture wallpaper, else empty.
 */
const READ_SCRIPT = `var out = [];
desktops().forEach(function (d) {
  var image = '';
  if (d.wallpaperPlugin === 'org.kde.image') {
    d.currentConfigGroup = ['Wallpaper', 'org.kde.image', 'General'];
    image = String(d.readConfig('Image') || '');
  }
  var at = d.screen < 0 || typeof screenGeometry !== 'function' ? null : screenGeometry(d.screen);
  var rect = at && { x: at.x, y: at.y, width: at.width, height: at.height };
  var found = { id: d.id, screen: d.screen, plugin: d.wallpaperPlugin, image: image };
  if (rect) found.rect = rect;
  out.push(found);
});
print(JSON.stringify(out));`;

/**
 * `before` is, by desktop, the picture to show while the app does not answer; `run` names this run of the app, so that
 * its watcher knows its own Home.
 */
const applyScript = (url, before = {}, run = '', leave = {}) => `var before = ${JSON.stringify(before)};
var leave = ${JSON.stringify(leave)};
desktops().forEach(function (d) {
  if (d.screen < 0) return;
  var had = d.wallpaperPlugin;
  // a screen that shows nothing of Home has the wallpaper it had
  if (leave[d.id]) {
    if (had === ${JSON.stringify(PLUGIN)}) d.wallpaperPlugin = leave[d.id];
    return;
  }
  d.wallpaperPlugin = ${JSON.stringify(PLUGIN)};
  d.currentConfigGroup = ['Wallpaper', ${JSON.stringify(PLUGIN)}, 'General'];
  d.writeConfig('Url', ${JSON.stringify(url)});
  d.writeConfig('Run', ${JSON.stringify(run)});
  if (had !== ${JSON.stringify(PLUGIN)}) d.writeConfig('Before', before[d.id] || '');
  d.reloadConfig();
});`;

/**
 * Puts back only the desktops that still show Home: a wallpaper the person chose meanwhile is theirs. With `run`, only
 * those of that run: a watcher may act after the next run has put Home up again. What Home wrote there is emptied: the
 * address holds the bridge's word.
 */
const restoreScript = (saved, run = '') => `var saved = ${JSON.stringify(saved)};
var run = ${JSON.stringify(run)};
desktops().forEach(function (d) {
  if (d.wallpaperPlugin !== ${JSON.stringify(PLUGIN)}) return;
  d.currentConfigGroup = ['Wallpaper', ${JSON.stringify(PLUGIN)}, 'General'];
  if (run && String(d.readConfig('Run')) !== run) return;
  d.writeConfig('Url', '');
  d.writeConfig('Before', '');
  d.writeConfig('Run', '');
  var before = 'org.kde.image';
  saved.forEach(function (s) { if (s.id === d.id) before = s.plugin; });
  d.wallpaperPlugin = before;
});`;

/**
 * What to remember before Home goes on: what each desktop has now; one that shows Home already, or is not there at the
 * moment, keeps what was saved for it, so the person's own wallpaper is never replaced by ours.
 */
function toSave(current, saved) {
  const byId = new Map(saved.map((entry) => [entry.id, entry.plugin]));
  for (const { id, plugin } of current) {
    if (plugin !== PLUGIN) byId.set(id, plugin);
  }
  return [...byId].map(([id, plugin]) => ({ id, plugin }));
}

/** Whether another app draws some screen now. A screen Home has taken is not one, whatever stood there before. */
function drawnByAnother(current) {
  return current.some(({ screen, plugin }) => screen >= 0 && plugin !== PLUGIN && !KDE_OWN.has(plugin));
}

/** The pixels a picture of a wallpaper package is made for, out of its name (`2560x1440.jpg`); 0 for another file. */
function pixelsOf(name) {
  const size = /^(\d+)x(\d+)\.(?:jpe?g|png|webp)$/i.exec(name);
  return size ? size[1] * size[2] : 0;
}

/**
 * The address of the picture Plasma's picture wallpaper was set to: a file, or the largest one of a wallpaper package.
 * Empty when there is none to show.
 */
function pictureOf(image, files = fs) {
  if (!image) return '';
  try {
    const given = image.startsWith('file:') ? fileURLToPath(image) : image;
    if (files.statSync(given).isFile()) return pathToFileURL(given).href;
    const folder = path.join(given, 'contents', 'images');
    const [largest] = files
      .readdirSync(folder)
      .filter((name) => pixelsOf(name) > 0)
      .sort((a, b) => pixelsOf(b) - pixelsOf(a));
    return largest ? pathToFileURL(path.join(folder, largest)).href : '';
  } catch {
    return '';
  }
}

const dbusArguments = (script) => [
  '--session',
  '--print-reply',
  '--dest=org.kde.plasmashell',
  '/PlasmaShell',
  'org.kde.PlasmaShell.evaluateScript',
  `string:${script}`,
];

/** What a script printed, out of the reply of `dbus-send`. */
function printed(reply) {
  const start = reply.indexOf('string "');
  return start < 0 ? '' : reply.slice(start + 8, reply.lastIndexOf('"'));
}

/** Plasma's wallpapers, read and changed over D-Bus. */
function createPlasma({ processes = childProcess, env = process.env } = {}) {
  const run = (script) =>
    new Promise((resolve, reject) => {
      processes.execFile('dbus-send', dbusArguments(script), { env, timeout: DBUS_TIMEOUT_MS }, (error, stdout) =>
        error ? reject(error) : resolve(printed(String(stdout))),
      );
    });
  return {
    current: async () => JSON.parse(await run(READ_SCRIPT)),
    apply: (url, before, name, leave) => run(applyScript(url, before, name, leave)),
    restore: (saved) => run(restoreScript(saved)),
    /** At quit, when nothing asynchronous finishes any more. False when Plasma did not answer. */
    restoreSync(saved) {
      return processes.spawnSync('dbus-send', dbusArguments(restoreScript(saved)), { env, timeout: DBUS_TIMEOUT_MS })
        .status === 0;
    },
    /**
     * A small process of its own that puts the wallpapers back when the app ends without doing it (a crash, a kill).
     * Returns a function that ends it.
     */
    watch(pid, saved, name) {
      const wait = 'tail --pid="$1" -f /dev/null; shift; exec dbus-send "$@"';
      const child = processes.spawn('sh', ['-c', wait, 'sh', String(pid), ...dbusArguments(restoreScript(saved, name))], {
        env,
        detached: true,
        stdio: 'ignore',
      });
      child.on('error', () => {});
      child.unref();
      return () => {
        try {
          // the group: the shell and the `tail` it waits on
          process.kill(-child.pid, 'SIGTERM');
        } catch {
          // it is gone already
        }
      };
    },
  };
}

/**
 * The layer the Home manager drives.
 *
 * @param {object} deps
 * @param {() => object[]} deps.saved - the wallpapers saved before
 * @param {(saved: object[]) => boolean} deps.save - stored before anything changes; false when it could not be
 */
function createKdeLayer({ saved, save, plasma = createPlasma(), dir = pluginDir(), pid = process.pid }) {
  const run = crypto.randomUUID();
  let unwatch = null;
  const stopWatching = () => {
    unwatch?.();
    unwatch = null;
  };
  const forget = () => {
    stopWatching();
    save([]);
    uninstall(dir);
  };
  return {
    /** Offscreen windows: their pictures go to the wallpaper. */
    windowOptions: () => ({ show: false, frame: false, webPreferences: { offscreen: true } }),
    /** Puts Home on every screen; `url` is where the plugin asks for its pictures. */
    /** `leftAlone` says of a desktop's place on screen whether that screen keeps its own wallpaper. */
    async attach(url, leftAlone = () => false) {
      install(dir);
      const current = await plasma.current();
      const keep = toSave(current, saved());
      if (save(keep) === false) throw new Error('the wallpaper in place could not be saved');
      stopWatching();
      unwatch = plasma.watch(pid, keep, run);
      const pictures = current.map(({ id, image }) => [id, pictureOf(image)]);
      const plugins = new Map(keep.map(({ id, plugin }) => [id, plugin]));
      const leave = current
        .filter(({ rect }) => rect && leftAlone(rect))
        .map(({ id }) => [id, plugins.get(id) ?? 'org.kde.image']);
      await plasma.apply(
        url,
        Object.fromEntries(pictures.filter(([, picture]) => picture)),
        run,
        Object.fromEntries(leave),
      );
    },
    async detach() {
      // the watcher stays until the wallpapers are back: the app may end in between
      await plasma.restore(saved());
      forget();
    },
    detachSync() {
      // At log out Plasma can be gone first. What was saved stays then, and the plugin with it: the next start puts the
      // wallpaper back or takes Home up again
      if (plasma.restoreSync(saved())) forget();
    },
    otherWallpaper: async () => drawnByAnother(await plasma.current()),
  };
}

module.exports = {
  PLUGIN,
  PLUGIN_FILES,
  supported,
  pluginDir,
  install,
  uninstall,
  READ_SCRIPT,
  applyScript,
  restoreScript,
  toSave,
  pictureOf,
  drawnByAnother,
  printed,
  createPlasma,
  createKdeLayer,
};
