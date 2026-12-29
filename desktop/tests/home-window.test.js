const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { createHomeWindow, homeCommand } = require('../home-window');
const { buildMenuTemplate, flattenItems, resolveCommand } = require('../menu');

/** A window as far as the Home window uses one. */
function fakeWindows() {
  const made = [];
  class Window {
    constructor(options) {
      this.options = options;
      this.webContents = { id: made.length };
      this.handlers = {};
      this.calls = [];
      made.push(this);
    }
    on(name, handler) { this.handlers[name] = handler; }
    loadFile(file, query) { this.loaded = [file, query]; }
    isDestroyed() { return Boolean(this.gone); }
    isMinimized() { return false; }
    show() { this.calls.push('show'); }
    focus() { this.calls.push('focus'); }
  }
  return { Window, made };
}

function setup({ mainOpen = true } = {}) {
  const { Window, made } = fakeWindows();
  const sent = [];
  const state = { main: mainOpen ? new Window({}) : null, created: 0 };
  made.length = 0;
  const home = createHomeWindow({
    BrowserWindow: Window,
    options: () => ({ title: 'Home' }),
    indexFile: () => '/ui/dist/index.html',
    wire: (win) => { win.wired = true; },
    getMain: () => state.main,
    createMain: () => { state.created += 1; state.main = new Window({}); },
    send: (message) => sent.push(message),
  });
  return { home, made, sent, state };
}

test('View › Home opens one window with ?home=1 and brings it back the second time', () => {
  const { home, made } = setup();
  const win = home.open();
  assert.deepStrictEqual(win.loaded, ['/ui/dist/index.html', { query: { home: '1' } }]);
  assert.strictEqual(win.wired, true);
  assert.strictEqual(home.open(), win);
  assert.strictEqual(made.length, 1);
  assert.deepStrictEqual(win.calls, ['show', 'focus']);
  win.gone = true;
  win.handlers.closed();
  assert.notStrictEqual(home.open(), win);
});

test('a click on Home sends open-ticket to the app window, with only the fields the command takes', () => {
  const { home, sent } = setup();
  const win = home.open();
  home.ask({ sender: win.webContents }, { command: 'open-ticket', project: 'p1', ticket: 'KAN-140', extra: 'x' });
  assert.deepStrictEqual(sent, [{ command: 'open-ticket', project: 'p1', ticket: 'KAN-140' }]);
});

test('another window, an unknown command or a missing field asks for nothing', () => {
  const { home, sent } = setup();
  const win = home.open();
  home.ask({ sender: {} }, { command: 'open-ticket', project: 'p1', ticket: 'KAN-1' });
  home.ask({ sender: win.webContents }, { command: 'quit' });
  home.ask({ sender: win.webContents }, { command: 'toString' });
  home.ask({ sender: win.webContents }, { command: 'open-ticket', project: 'p1' });
  home.ask({ sender: win.webContents }, null);
  assert.deepStrictEqual(sent, []);
  assert.strictEqual(homeCommand({ command: 'new-ticket', project: 7 }), null);
  assert.deepStrictEqual(homeCommand({ command: 'new-project' }), { command: 'new-project' });
});

test('with the app window closed it is opened, and the command goes once its page listens', () => {
  const { home, sent, state } = setup({ mainOpen: false });
  const win = home.open();
  home.ask({ sender: win.webContents }, { command: 'open-board', project: 'p1' });
  assert.strictEqual(state.created, 1);
  assert.deepStrictEqual(sent, []);
  home.ready({ sender: win.webContents }); // the Home page is not the app's page
  assert.deepStrictEqual(sent, []);
  home.ready({ sender: state.main.webContents });
  home.ready({ sender: state.main.webContents });
  assert.deepStrictEqual(sent, [{ command: 'open-board', project: 'p1' }]);
});

test('the View menu has Home, also while the app window is closed, and main.js runs it', () => {
  for (const platform of ['darwin', 'win32', 'linux']) {
    const template = buildMenuTemplate({
      platform, appName: 'Kanban Board', version: '1.0.0', backendRunning: true, windowOpen: false, currentView: null,
      update: { checking: false, availableVersion: null }, dispatch: () => {},
    });
    const item = flattenItems(template).find((i) => i.id === 'open-home');
    assert.strictEqual(item.label, 'Home');
    assert.strictEqual(item.enabled, true);
  }
  assert.deepStrictEqual(resolveCommand('open-home'), { type: 'main', name: 'open-home' });
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  assert.match(main, /case 'open-home':\s+return void home\.open\(\);/);
  // Home only reads: the secret that lets a window change the board stays with the app's own windows
  const secretHandler = main.slice(main.indexOf("ipcMain.on('get-api-secret'")).split('});')[0];
  assert.doesNotMatch(secretHandler, /home/i);
});
