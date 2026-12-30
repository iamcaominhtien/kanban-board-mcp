// What the desktop app remembers about "Home on the desktop", in `preferences.json` under `home` (and two keys beside it):
// `home` is what the person chose; `homeIntroduced` says that the first page was answered; `homeKde` holds the
// wallpapers that Home replaced, to put them back.

/** Which displays show the whole of Home: `main` leaves the painting on the others, `all` shows Home on each. */
const DISPLAYS = ['main', 'all'];

/** As a new install is: off. */
const DEFAULT_HOME = Object.freeze({ on: false, displays: 'main', startWithComputer: false });

/** The `home` preference, with anything this version cannot read replaced by the default. */
function readHome(preferences) {
  const stored = preferences?.home ?? {};
  return {
    on: stored.on === true,
    displays: DISPLAYS.includes(stored.displays) ? stored.displays : DEFAULT_HOME.displays,
    startWithComputer: stored.startWithComputer === true,
  };
}

/** The preference to store for `change` applied to what is stored now. Keys this version does not know are kept. */
function homeChange(preferences, change) {
  return { home: { ...preferences?.home, ...readHome(preferences), ...change } };
}

/**
 * The wallpaper plugins Home replaced, `[{id, plugin}]` by the desktop's own name; empty when there is nothing to put
 * back.
 */
function savedWallpapers(preferences) {
  const list = preferences?.homeKde?.saved;
  if (!Array.isArray(list)) return [];
  return list.filter((entry) => Number.isInteger(entry?.id) && typeof entry.plugin === 'string' && entry.plugin);
}

module.exports = { DEFAULT_HOME, DISPLAYS, readHome, homeChange, savedWallpapers };
