// Stands in for Electron, so that the parts of the app run in plain Node. Load it before them.

const { EventEmitter } = require('node:events');
const Module = require('node:module');

const powerMonitor = Object.assign(new EventEmitter(), {
  onBattery: false,
  isOnBatteryPower: () => powerMonitor.onBattery,
  getCurrentThermalState: () => 'nominal',
});
const windows = [];

class BrowserWindow {
  open = true;
  sent = [];
  shown = false;

  constructor(options) {
    this.options = options;
    this.webContents = { on() {}, send: (...message) => this.sent.push(message) };
    windows.push(this);
  }

  async loadFile() {
    // there is no page
  }

  showInactive() {
    this.shown = true;
  }

  hide() {
    this.shown = false;
  }

  isVisible = () => this.shown;
  getBounds = () => this.bounds ?? this.options;
  getNativeWindowHandle = () => Buffer.alloc(8, 1);
  isDestroyed = () => !this.open;
  on() {
    // no test needs an event of the window
  }

  setVisibleOnAllWorkspaces() {
    // there is one workspace
  }

  setBounds(bounds) {
    this.bounds = bounds;
  }

  destroy() {
    this.open = false;
  }
}

const blocker = { on: 0, start: () => (blocker.on += 1), stop: () => (blocker.on -= 1) };
const display = { id: 1, scaleFactor: 1, bounds: { x: 0, y: 0, width: 1200, height: 800 }, workArea: { x: 0, y: 0, width: 1200, height: 760 } };
const screen = Object.assign(new EventEmitter(), { getPrimaryDisplay: () => display, getAllDisplays: () => [display], getDisplayMatching: () => display });
const electron = {
  BrowserWindow,
  powerMonitor,
  powerSaveBlocker: blocker,
  screen,
  shell: { beep() {} },
};

const load = Module._load;
Module._load = (name, ...rest) => (name === 'electron' ? electron : load(name, ...rest));

module.exports = { blocker, display, powerMonitor, screen, windows };
