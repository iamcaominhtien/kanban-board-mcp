// Loads our own addon (desktop/native). When it does not load, every call says why instead of ending the app.

const path = require('node:path');

/** Returns the addon, or an object whose `error` says why there is none. */
function loadNative({ packaged, resources, platform = process.platform, arch = process.arch }) {
  const folder = packaged ? path.join(resources, 'native') : path.join(__dirname, '..', '..', 'native', 'dist');
  try {
    return require(path.join(folder, `home-native.${platform}-${arch}.node`));
  } catch (error) {
    const missing = error.code === 'MODULE_NOT_FOUND';
    return { error: missing ? 'our addon is not built: run "npm run build:native"' : `our addon did not load: ${error.message}` };
  }
}

module.exports = { loadNative };
