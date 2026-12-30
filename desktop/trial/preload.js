// The only bridge between the pages and the app: named calls, and four messages a page may listen to.

const { contextBridge, ipcRenderer } = require('electron');

const HEARD = new Set(['state', 'scene', 'pause', 'usage']);
const call = (name) => (...args) => ipcRenderer.invoke(name, ...args);

contextBridge.exposeInMainWorld('trial', {
  state: call('state'),
  start: call('start'),
  stop: call('stop'),
  skip: call('skip'),
  answer: call('answer'),
  note: call('note'),
  result: call('result'),
  copy: call('copy'),
  folder: call('folder'),
  quit: call('quit'),
  on(name, listener) {
    if (HEARD.has(name)) ipcRenderer.on(name, (_event, value) => listener(value));
  },
});
