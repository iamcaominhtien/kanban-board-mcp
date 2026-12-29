// electron bench.js SECONDS: the cost of ways to draw the same scene, by kind of process.
let native; try { native = require('../native/dist/home-native.darwin-arm64.node'); } catch (e) { console.log(e.message); }
const { app, BrowserWindow, screen } = require('electron');
const path = require('node:path');
const seconds = Number(process.argv.find((a) => /^\d+$/.test(a)) ?? 20);
const WAYS = process.env.LAB_WAYS?.split(',') ?? ['still', 'look', 'metrics', 'text', 'now:12', 'sprites:12', 'sprites:6', 'sprites:4', 'now:6', 'still', 'look', 'metrics', 'text', 'now:12', 'sprites:12', 'sprites:6', 'sprites:4', 'now:6'];
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.on('window-all-closed', () => {});
const read = () => Object.fromEntries(app.getAppMetrics().map((m) => [m.pid, [m.type, m.cpu.cumulativeCPUUsage ?? 0]]));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
app.whenReady().then(async () => {
  const { bounds } = screen.getPrimaryDisplay();
  console.log('display', JSON.stringify(bounds), 'scale', screen.getPrimaryDisplay().scaleFactor, JSON.stringify(app.getGPUFeatureStatus()));
  for (const name of WAYS) {
    const [way, fps] = name.split(':');
    const open = async (options, query) => {
      const win = new BrowserWindow({ frame: false, show: false, hasShadow: false, enableLargerThanScreen: true, focusable: false, ...options });
      await win.loadFile(path.join(__dirname, 'bench.html'), { query });
      win.showInactive();
      return win;
    };
    const list = [await open({ ...bounds, backgroundColor: '#22334a' }, { way: ['strip', 'look', 'metrics', 'text'].includes(way) ? 'still' : way, fps: fps ?? '0', paint: '1' })];
    if (way === 'strip') {
      const y = bounds.y + bounds.height - 260;
      list.push(await open({ ...bounds, y, height: 200, transparent: true, backgroundColor: '#00000000' }, { way: 'sprites', fps, paint: '0' }));
    }
    const clock = way === 'look' && native ? setInterval(() => native.covered(list[0].getNativeWindowHandle(), bounds), 500)
      : way === 'metrics' ? setInterval(() => app.getAppMetrics(), 2000)
      : way === 'text' ? setInterval(() => list[0].webContents.executeJavaScript("document.title=Date.now();(window.tx??=document.body.appendChild(Object.assign(document.createElement('p'),{style:'position:absolute;top:40px;left:40px'}))).textContent=Date.now()"), 2000) : 0;
    await wait(3000);
    const first = read();
    const frames = await list.at(-1).webContents.executeJavaScript('frames');
    await wait(seconds * 1000);
    const last = read();
    const drawn = (await list.at(-1).webContents.executeJavaScript('frames')) - frames;
    const by = {};
    let all = 0;
    for (const [pid, [type, used]] of Object.entries(last)) {
      const part = ((used - (first[pid]?.[1] ?? 0)) / seconds) * 100;
      by[type] = Number(((by[type] ?? 0) + part).toFixed(1));
      all += part;
    }
    console.log(name.padEnd(12), `${all.toFixed(1)}%`.padEnd(7), `${(drawn / seconds).toFixed(1)} fps`, JSON.stringify(by));
    clearInterval(clock);
    for (const win of list) win.destroy();
    await wait(1000);
  }
  app.exit(0);
});
