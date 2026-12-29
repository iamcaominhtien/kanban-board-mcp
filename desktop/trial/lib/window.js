// Makes the app's test windows: no frame, no place in the task bar, exactly as large as asked.

const path = require('node:path');
const { BrowserWindow } = require('electron');

const linux = process.platform === 'linux';

/** Returns a hidden window without a frame. `options` are Electron's and win over the ones set here. */
function bareWindow({ backgroundColor, ...options }) {
  return new BrowserWindow({
    show: false,
    frame: false,
    resizable: false,
    hasShadow: false,
    skipTaskbar: true,
    // Electron 45 on Linux keeps a see-through edge of 10 pixels for a shadow around every opaque window without a frame,
    // whatever `hasShadow` says; only a transparent window has none
    ...(linux ? { transparent: true, backgroundColor: '#00000000' } : { backgroundColor }),
    webPreferences: { preload: path.join(__dirname, '..', 'preload.js') },
    ...options,
  });
}

/** Returns the path of a page of the app. */
const page = (name) => path.join(__dirname, '..', 'ui', name);

module.exports = { bareWindow, page };
