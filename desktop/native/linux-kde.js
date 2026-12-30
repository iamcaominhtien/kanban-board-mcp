// The layer of KDE Plasma 5: Home is a wallpaper plugin of our own, so Plasma draws the icons over it
// (docs/design/home-trial.md). Putting it on changes the person's wallpaper setting, so the plugin each screen had is
// saved first and put back at Home off, at Quit, after a crash and at the next start.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const childProcess = require('node:child_process');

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

/** `[{screen, plugin}]` of the desktops on a screen. */
const READ_SCRIPT = `var out = [];
desktops().forEach(function (d) { if (d.screen >= 0) out.push({ screen: d.screen, plugin: d.wallpaperPlugin }); });
print(JSON.stringify(out));`;

const applyScript = (url) => `desktops().forEach(function (d) {
  if (d.screen < 0) return;
  d.wallpaperPlugin = ${JSON.stringify(PLUGIN)};
  d.currentConfigGroup = ['Wallpaper', ${JSON.stringify(PLUGIN)}, 'General'];
  d.writeConfig('Url', ${JSON.stringify(url)});
  d.reloadConfig();
});`;

/** Puts back only the desktops that still show Home: a wallpaper the person chose meanwhile is theirs. */
const restoreScript = (saved) => `var saved = ${JSON.stringify(saved)};
desktops().forEach(function (d) {
  if (d.wallpaperPlugin !== ${JSON.stringify(PLUGIN)}) return;
  var before = 'org.kde.image';
  saved.forEach(function (s) { if (s.screen === d.screen) before = s.plugin; });
  d.wallpaperPlugin = before;
});`;

/**
 * What to remember before Home goes on: what each screen has now; a screen that shows Home already keeps what was
 * saved for it, so the person's own wallpaper is never replaced by ours.
 */
function toSave(current, saved) {
  const bySaved = new Map(saved.map((entry) => [entry.screen, entry.plugin]));
  for (const { screen, plugin } of current) {
    if (plugin !== PLUGIN) bySaved.set(screen, plugin);
  }
  return [...bySaved].map(([screen, plugin]) => ({ screen, plugin }));
}

/** Whether some screen is drawn by another app. */
const drawnByAnother = (current) => current.some(({ plugin }) => plugin !== PLUGIN && !KDE_OWN.has(plugin));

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
    apply: (url) => run(applyScript(url)),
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
    watch(pid, saved) {
      const wait = 'tail --pid="$1" -f /dev/null; shift; exec dbus-send "$@"';
      const child = processes.spawn('sh', ['-c', wait, 'sh', String(pid), ...dbusArguments(restoreScript(saved))], {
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
 * @param {(saved: object[]) => void} deps.save - stored before anything changes
 */
function createKdeLayer({ saved, save, plasma = createPlasma(), dir = pluginDir(), pid = process.pid }) {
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
    async attach(url) {
      install(dir);
      const keep = toSave(await plasma.current(), saved());
      save(keep);
      stopWatching();
      unwatch = plasma.watch(pid, keep);
      await plasma.apply(url);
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
  applyScript,
  restoreScript,
  toSave,
  drawnByAnother,
  printed,
  createPlasma,
  createKdeLayer,
};
