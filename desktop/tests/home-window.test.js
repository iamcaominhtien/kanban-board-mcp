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

function setup({ mainOpen = true, listening = mainOpen } = {}) {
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
  if (listening) home.ready({ sender: state.main.webContents });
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
  // a question to Board AI takes its words; one without words is refused
  assert.deepStrictEqual(homeCommand({ command: 'ask-board-ai', project: 'p1', text: 'Stuck?', extra: 1 }), {
    command: 'ask-board-ai',
    project: 'p1',
    text: 'Stuck?',
  });
  assert.strictEqual(homeCommand({ command: 'ask-board-ai', project: 'p1', text: '' }), null);
  assert.deepStrictEqual(homeCommand({ command: 'open-board-ai', project: 'p1' }), {
    command: 'open-board-ai',
    project: 'p1',
  });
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

test('a second click before the app window listens is not lost: the last one goes when it does', () => {
  const { home, sent, state } = setup({ listening: false });
  const win = home.open();
  home.ask({ sender: win.webContents }, { command: 'open-board', project: 'p1' });
  home.ask({ sender: win.webContents }, { command: 'open-ticket', project: 'p1', ticket: 'KAN-2' });
  assert.deepStrictEqual(sent, []);
  assert.strictEqual(state.created, 0); // the window is there, only its page is not ready
  assert.deepStrictEqual(state.main.calls, ['show', 'focus', 'show', 'focus']);
  home.ready({ sender: state.main.webContents });
  assert.deepStrictEqual(sent, [{ command: 'open-ticket', project: 'p1', ticket: 'KAN-2' }]);
});

test('a page of the app that loads again is waited for', () => {
  const { home, sent, state } = setup();
  const win = home.open();
  home.reloading(win.webContents); // Home's own page says nothing about the app's
  home.ask({ sender: win.webContents }, { command: 'open-board', project: 'p1' });
  assert.strictEqual(sent.length, 1);
  home.reloading(state.main.webContents);
  home.ask({ sender: win.webContents }, { command: 'open-board', project: 'p2' });
  assert.strictEqual(sent.length, 1);
  home.ready({ sender: state.main.webContents });
  assert.deepStrictEqual(sent[1], { command: 'open-board', project: 'p2' });
});

test('what the main process tells its windows reaches Home while it is open', () => {
  const { home } = setup();
  home.tell('backend-ready', 1); // closed: nothing to tell
  const win = home.open();
  const told = [];
  win.webContents.send = (...args) => told.push(args);
  home.tell('backend-ready', 8123);
  assert.deepStrictEqual(told, [['backend-ready', 8123]]);
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  assert.strictEqual(main.match(/home\.tell\('backend-ready'/g).length, 2);
  assert.match(main, /on\('did-navigate', \(\) => home\.reloading\(/);
  const preload = fs.readFileSync(path.join(__dirname, '..', 'preload.js'), 'utf8');
  // a server that starts again takes another port: a window that heard the first one must hear the next
  assert.match(preload, /ipcRenderer\.on\('backend-ready'/);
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
});

// ── Home behind the desktop (home.js) ─────────────────────────────────────

test('a page behind the desktop is heard like the Home window, and no other', () => {
  const { Window } = fakeWindows();
  const sent = [];
  const main = new Window({});
  const behind = {};
  const home = createHomeWindow({
    BrowserWindow: Window,
    options: () => ({}),
    indexFile: () => 'index.html',
    wire: () => {},
    getMain: () => main,
    createMain: () => {},
    send: (message) => sent.push(message),
    hears: (sender) => sender === behind,
  });
  home.ready({ sender: main.webContents });
  home.ask({ sender: {} }, { command: 'new-project' });
  home.ask({ sender: behind }, { command: 'new-project' });
  assert.deepStrictEqual(sent, [{ command: 'new-project' }]);
});

test('Home as a window after the desktop layer failed opens with its role, and an open one loads it too', () => {
  const { home, made } = setup();
  const query = { home: '1', desktop: 'window' };
  const win = home.open(query);
  assert.deepStrictEqual(win.loaded, ['/ui/dist/index.html', { query }]);
  const open = setup().home;
  const plain = open.open();
  open.open(query);
  assert.deepStrictEqual(plain.loaded, ['/ui/dist/index.html', { query }]);
  assert.strictEqual(made.length, 1);
});

test('the View menu has "Home on the desktop", checked while on, only where Home can go there', () => {
  const build = (homeDesktop) =>
    flattenItems(buildMenuTemplate({
      appName: 'Kanban Board', version: '1.0.0', platform: 'linux', backendRunning: true, windowOpen: true,
      currentView: 'board', update: {}, dispatch: () => {}, homeDesktop,
    }));
  assert.strictEqual(build(null).find((item) => item.id === 'home-desktop'), undefined);
  for (const on of [true, false]) {
    const item = build({ on }).find((entry) => entry.id === 'home-desktop');
    assert.strictEqual(item.label, 'Home on the desktop');
    assert.strictEqual(item.type, 'checkbox');
    assert.strictEqual(item.checked, on);
  }
});
