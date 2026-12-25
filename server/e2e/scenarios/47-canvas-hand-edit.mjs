import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ensureProject, addMember, createTicket, openDocs } from '../lib/ui.mjs';

// Changing a frame directly on the canvas: going into it and out again, words, order, size, a thing placed freely, all
// undone to the first bytes; the rules an earlier editor left in a frame; a frame that draws itself (asked first, kept as
// it looks, its pin, its earlier version; a size alone asks nothing and the part keeps moving); the same controls inside
// a narrow window; a sign-in screen put together from an empty frame with the insert list (clicks, a drag, a picture,
// a layout), undone to the empty frame; pictures that do not get in. Left out: the panel of a part (it comes later).
const page = (css, body, head = '') =>
  `<!doctype html>\n<html lang="vi">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width">\n<style>\n  body{margin:0;padding:24px;font-family:system-ui,sans-serif;background:#fff;color:#1c2620}\n  ${css}\n</style>${head}\n</head>\n<body>\n${body}\n</body>\n</html>\n`;
const CARDS = `<h1>Chào mừng trở lại</h1>
<div class="list">
  <!-- one -->
  <div class="card" id="c1"><b>Thiết kế</b>2 ngày <span class="badge">Mới</span></div>
  <!-- two -->
  <div class="card"   id="c2"><b>Kiểm thử</b>3 ngày</div>
  <div class="card" id="c3"><b>Phát hành</b>4 ngày</div>
</div>`;
const CARDS_CSS =
  'h1{margin:0 0 12px;font-size:22px} .list{display:flex;flex-direction:column;gap:12px} .card{border:1px solid #d7dbd1;border-radius:12px;padding:14px} .card b{display:block} .badge{display:inline-block;padding:2px 10px;background:#c2410c;color:#fff}';
const FRAMES = {
  still: page(CARDS_CSS, CARDS),
  // its looks arrive while it runs; its words are written
  styled: page('', CARDS, `\n<script>const s = document.createElement('style'); s.textContent = ${JSON.stringify(CARDS_CSS)}; document.head.appendChild(s);</script>`),
  oldedits: page(
    'h1{font-size:20px} .cta{background:#999;width:120px;height:44px;border:0;color:#fff}',
    '<h1>Giá gói</h1>\n<p>Trả theo tháng.</p>\n<button class="cta" type="button">Chọn gói</button>\n<div><p>Một năm</p><p id="last">Hai năm</p></div>',
    '\n<style data-kb-edits>\nh1 { color: rgb(180, 40, 20) !important; }\n.cta { background-color: rgb(20, 90, 160) !important; width: 220px !important; }\n</style>',
  ),
  drawn: page(
    'h1{margin:0 0 12px;font-size:22px} canvas{display:block}',
    `<div id="app"></div>
<script>
  const app = document.getElementById('app');
  app.innerHTML = '<h1>Doanh thu tuần</h1><p>Đơn mới: <b>128</b></p><canvas width="300" height="100"></canvas><button type="button">Bấm 0</button>';
  const g = app.querySelector('canvas').getContext('2d');
  [40, 75, 55].forEach((v, i) => { g.fillStyle = '#2e6f40'; g.fillRect(i * 60 + 10, 100 - v, 40, v); });
  let n = 0;
  app.querySelector('button').onclick = (e) => { e.target.textContent = 'Bấm ' + (++n); };
</script>`,
  ),
  // a button with another box over it
  covered: page(
    '.stage{position:relative;height:200px} .stage button{position:absolute;left:20px;top:20px;width:160px;height:36px} .cover{position:absolute;left:0;top:0;bottom:0;width:240px;background:rgba(40,90,60,.2)}',
    '<h1>Che</h1>\n<div class="stage"><button type="button" id="under">Nút bị che</button><div class="cover"></div></div>',
  ),
  // the page has them in another order than the screen
  sorted: page(
    '.row{border:1px solid #d7dbd1;padding:12px;margin:0 0 8px}',
    `<h1>Xếp hạng</h1>
<div class="rows"><div class="row" id="A">3 Chi</div><div class="row" id="B">1 An</div><div class="row" id="C">2 Bình</div></div>
<script>
  const rows = document.querySelector('.rows');
  [...rows.children].sort((a, b) => a.textContent.localeCompare(b.textContent)).forEach((r) => rows.append(r));
</script>`,
  ),
  // a drawing with a picture from another site, which no page may read back
  foreign: page(
    '',
    `<h1>Bản đồ</h1>
<canvas width="200" height="80"></canvas>
<p id="made"></p>
<script>
  const img = new Image();
  img.onload = () => { document.querySelector('canvas').getContext('2d').drawImage(img, 0, 0, 200, 80); document.getElementById('made').textContent = 'Đã vẽ'; };
  img.src = 'https://pictures.example/map.png';
</script>`,
  ),
  meter: page(
    '.track{position:relative;height:90px;width:300px;background:#f3f4ef} .mover{position:absolute;top:15px;left:20px;width:60px;height:40px;background:#c2410c;color:#fff}',
    `<h1>Tiến độ</h1>
<div id="widget"></div>
<script>
  let clicks = 0;
  const widget = document.getElementById('widget');
  function draw() {
    widget.innerHTML = '<div class="track"><div class="mover">' + clicks + '</div></div>';
    widget.querySelector('.mover').onclick = () => { clicks++; draw(); };
  }
  draw();
</script>`,
  ),
  // rules of the page that are marked important: the most a box may be wide, and the place of another
  held: page(
    '.held{max-width:160px !important;height:60px;background:#dfe6dc} .pinned{position:absolute;left:40px !important;top:200px;width:120px;height:40px;background:#dfe6dc}',
    '<h1>Giữ</h1>\n<div class="held">Khối</div>\n<div class="pinned">Ghim</div>',
  ),
};

export default {
  name: 'Canvas: a frame changed by hand on the canvas',
  async run(s) {
    const p = s.page;
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-hand-'));
    for (const [name, text] of Object.entries(FRAMES)) {
      fs.mkdirSync(path.join(folder, name));
      fs.writeFileSync(path.join(folder, name, 'index.html'), text);
    }
    const until = async (fn, what, ms = 8000) => {
      const t0 = Date.now();
      for (;;) {
        if (await fn().catch(() => false)) return;
        if (Date.now() - t0 > ms) throw new Error(`timed out waiting for: ${what}`);
        await p.waitForTimeout(80);
      }
    };
    const same = (got, want, what) => {
      if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: ${JSON.stringify(got)}, not ${JSON.stringify(want)}`);
    };
    const api = (method, url, data, actor = 'user') => p.request.fetch(new URL(url, s.server.base).href, { method, headers: { 'X-Actor': actor }, data });
    let cv = '';
    const idOf = {};
    const frameOf = async (name) => (await (await api('GET', `/canvases/${cv}`)).json()).doc.boards.find((b) => b.name === name);
    const bytesOf = async (name) => {
      const b = await frameOf(name);
      return (await (await api('GET', `/canvases/${cv}/boards/${b.id}/source`)).json()).files[0].text;
    };
    const plane = () => p.getByTestId('canvas-plane');
    const copy = () => p.getByTestId('board-edit-copy');
    const chosen = () => p.getByTestId('frame-selected');
    const label = (name) => plane().locator('[data-frame-name]').filter({ has: p.locator('[data-cut]').filter({ hasText: new RegExp(`^${name}$`) }) }).first();
    const board = (name) => plane().locator(`[data-testid="canvas-board"][data-item="${idOf[name]}"]`);
    /** Look into the edit copy: `fn(document, arg)`. */
    const look = async (fn, arg) => {
      const frame = await (await copy().elementHandle()).contentFrame();
      return (await frame.evaluateHandle(() => document)).evaluate(fn, arg);
    };
    /** Where a part of the open frame is on the screen. */
    const at = async (sel) => {
      const o = await copy().boundingBox();
      const r = await copy().evaluate((f, q) => {
        const b = f.contentDocument.querySelector(q).getBoundingClientRect();
        return { x: b.x, y: b.y, w: b.width, h: b.height, wide: f.clientWidth };
      }, sel);
      const k = o.width / r.wide;
      return { x: o.x + r.x * k, y: o.y + r.y * k, w: r.w * k, h: r.h * k };
    };
    const mid = (b) => [b.x + b.w / 2, b.y + b.h / 2];
    /** A press, at least ten moves, and the release. */
    const drag = async (from, to, during) => {
      await p.mouse.move(...from);
      await p.mouse.down();
      for (let i = 1; i <= 12; i++) await p.mouse.move(from[0] + ((to[0] - from[0]) * i) / 12, from[1] + ((to[1] - from[1]) * i) / 12);
      if (during) await during();
      await p.mouse.up();
    };
    const pick = async (sel, point) => {
      await p.mouse.click(...(point ?? mid(await at(sel))));
      await chosen().waitFor();
    };
    /** Near the corner of a card, where nothing lies in it. */
    const edge = async (sel) => { const b = await at(sel); return [b.x + b.w - 6, b.y + 6]; };
    /** Select a frame wherever the plane stands, and zoom to it. */
    const goTo = async (name) => {
      await plane().focus();
      await p.keyboard.press('0');
      await label(name).click();
      await p.keyboard.press('2');
    };
    const open = async (name) => {
      await goTo(name);
      await p.keyboard.press('Enter');
      await p.locator('[data-testid="frame-editor"][data-ready]').waitFor();
      await p.getByTestId('canvas-all-frames').waitFor();
      // the plane stands still again
      let was = '';
      await until(async () => { const b = JSON.stringify(await copy().first().boundingBox()); const still = b === was; was = b; return still && (await copy().count()) === 1; }, `${name} is open`);
    };
    const leave = async () => {
      await p.getByTestId('canvas-all-frames').click();
      await p.getByTestId('frame-editor').waitFor({ state: 'detached' });
    };
    const undoAll = async () => {
      const undo = p.getByRole('button', { name: /^Undo/ }).first();
      for (let i = 0; i < 30 && (await undo.isEnabled()); i++) {
        await p.keyboard.press('Control+z');
        await p.waitForTimeout(150);
      }
      await until(async () => !(await undo.isEnabled()), 'nothing left to undo');
    };
    const order = () => look((d) => [...d.querySelectorAll('.card')].map((c) => c.id));
    const show = async () => {
      // nothing on its way: the harness cannot answer a request of a page that is gone
      // (the count can stay up: a copy taken away while it loads never says how its requests ended)
      let [n, since] = [s.pending, Date.now()];
      await until(async () => { if (s.pending !== n) [n, since] = [s.pending, Date.now()]; return n === 0 || Date.now() - since > 2000; }, 'every request is answered');
      await p.goto(new URL(`/?canvas=${cv}`, s.server.base).href);
      await plane().waitFor({ timeout: 20000 });
      await p.locator('#kb-splash').waitFor({ state: 'detached', timeout: 20000 });
      await label('still').waitFor();
    };
    const DOT = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
    await s.context.route('https://pictures.example/**', (r) => r.fulfill({ contentType: 'image/png', body: DOT }));
    await s.context.route((u) => /\/canvases\/[^/]+\/boards\/[^/]+\/r\//.test(u.pathname), (r) => r.continue());
    try {
      await s.step('set up: frames an AI made, on a ticket', async () => {
        await ensureProject(s);
        await addMember(s, 'Ada');
        await createTicket(s, { title: 'Hand edits' });
        const r = await p.request.fetch(new URL('/mcp/', s.server.base).href, {
          method: 'POST',
          headers: { accept: 'application/json, text/event-stream', 'content-type': 'application/json' },
          data: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'docs_write', arguments: { action: 'canvas_create', owner_kind: 'ticket', owner_id: 'ALP-1', title: 'By hand', path: folder } } },
        });
        cv = /cv_[0-9a-f]{8}/.exec(await r.text())[0];
        const now = await (await api('GET', `/canvases/${cv}`)).json();
        const boards = now.doc.boards.map((b, i) => ({ ...b, x: i * 440, y: 0, w: 360, h: 440 }));
        for (const b of boards) idOf[b.name] = b.id;
        const q = await api('PATCH', `/canvases/${cv}`, { base_rev: now.rev, upsert: { boards } });
        if (!q.ok()) throw new Error('sizes: ' + (await q.text()));
        await show();
      });

      for (const name of ['still', 'styled']) {
        await s.step(`${name}: in by a double click, one click picks a thing, Escape goes out step by step`, async () => {
          await goTo(name);
          await p.waitForTimeout(400);
          const b = await board(name).boundingBox();
          await p.mouse.dblclick(b.x + b.width / 2, b.y + b.height - 40);
          await p.locator('[data-testid="frame-editor"][data-ready]').waitFor();
          await p.keyboard.press('Escape');
          await p.getByTestId('frame-editor').waitFor({ state: 'detached' });
          await open(name);
          await pick('.badge');
          same(await chosen().getAttribute('data-name'), 'Text', 'the badge');
          await p.getByTestId('frame-part-bar').getByRole('button', { name: 'Edit text' }).waitFor();
          await p.keyboard.press('Escape');
          await until(async () => (await chosen().getAttribute('data-name')) === 'Container', 'what holds it');
          // a bold title on a line of its own is a thing too
          const card = (await chosen().boundingBox()).height;
          await pick('#c1 b');
          if ((await chosen().boundingBox()).height > card * 0.7) throw new Error('the card was taken, not its title');
          for (let i = 0; i < 5 && (await p.getByTestId('frame-editor').count()); i++) await p.keyboard.press('Escape');
          await p.getByTestId('frame-editor').waitFor({ state: 'detached' });
          // the canvas itself is still open
          await plane().waitFor();
          same(await bytesOf(name), FRAMES[name], 'looking changes nothing');
        });
        await s.step(`${name}: words, order, size and a free place, kept by the server`, async () => {
          await open(name);
          await p.mouse.dblclick(...mid(await at('h1')));
          await p.getByTestId('frame-text-box').waitFor();
          await p.keyboard.type('Đăng nhập vào Sổ Việc');
          await p.keyboard.press('Enter');
          await p.getByTestId('frame-text-box').waitFor({ state: 'detached' });
          same(await look((d) => d.querySelector('h1').textContent), 'Đăng nhập vào Sổ Việc', 'the words');
          // the second card goes first: a line shows where, Escape puts it back
          let c = await at('#c2');
          const grip = [c.x + c.w - 30, c.y + c.h / 2];
          let a = await at('#c1');
          await pick('#c2', await edge('#c2'));
          await drag(grip, [grip[0], a.y + 4], async () => {
            await p.getByTestId('frame-drop-line').waitFor();
            await p.keyboard.press('Escape');
          });
          same(await order(), ['c1', 'c2', 'c3'], 'put back');
          await drag(grip, [grip[0], a.y + 4]);
          await until(async () => JSON.stringify(await order()) === '["c2","c1","c3"]', 'the new order');
          // a corner
          await pick('#c3', await edge('#c3'));
          c = await at('#c3');
          await drag([c.x + c.w, c.y + c.h], [c.x + c.w - 60, c.y + c.h + 30]);
          a = await at('#c3');
          if (Math.abs(a.w - c.w + 60) > 7 || Math.abs(a.h - c.h - 30) > 7) throw new Error(`size: ${JSON.stringify([c, a])}`);
          // a double click on the side gives the width back to the page, and one Undo takes that back
          const side = p.locator('[data-side="e"]');
          const handle = mid(await side.boundingBox().then((b) => ({ x: b.x, y: b.y, w: b.width, h: b.height })));
          await p.mouse.dblclick(...handle);
          await until(async () => Math.abs((await at('#c3')).w - a.w) > 20, 'the width is automatic again');
          same(await p.getByTestId('frame-text-box').count(), 0, 'typing did not start');
          await p.keyboard.press('Control+z');
          await until(async () => Math.abs((await at('#c3')).w - a.w) < 1, 'the width from before');
          // out of its row, to the corner of the frame
          await pick('.badge');
          c = await at('.badge');
          await p.getByTestId('frame-part-more').click();
          await p.getByTestId('frame-menu-free').click();
          a = await at('.badge');
          if (Math.abs(a.x - c.x) > 1 || Math.abs(a.y - c.y) > 1) throw new Error(`it jumped: ${JSON.stringify([c, a])}`);
          // in line again it is the badge it was, in its card; and free once more
          await p.keyboard.press('Shift+M');
          a = await at('.badge');
          if (Math.abs(a.x - c.x) > 1 || Math.abs(a.y - c.y) > 1 || Math.abs(a.w - c.w) > 1) throw new Error(`in line: ${JSON.stringify([c, a])}`);
          same(await look((d) => d.querySelector('.badge').parentElement.id), 'c1', 'its card');
          await p.keyboard.press('Shift+M');
          a = await at('.badge');
          await drag(mid(a), [mid(a)[0] + 120, mid(a)[1] - 60]);
          const freed = await at('.badge');
          if (freed.x - a.x < 100) throw new Error(`it did not follow: ${JSON.stringify([a, freed])}`);
          await leave();
          await until(async () => (await bytesOf(name)).includes('position: absolute'), 'the server has it');
          const now = await bytesOf(name);
          for (const part of ['<h1>Đăng nhập vào Sổ Việc</h1>', '<!-- one -->\n  <div class="card"   id="c2">'])
            if (!now.includes(part)) throw new Error(`${part} is not in ${now}`);
          // the frame itself shows it, and the copy is gone
          await until(async () => (await copy().count()) === 0, 'the copy is gone');
          await board(name).frameLocator('iframe').getByText('Đăng nhập vào Sổ Việc').waitFor();
        });
        await s.step(`${name}: Undo takes every step back, to the first bytes`, async () => {
          await undoAll();
          await until(async () => (await bytesOf(name)) === FRAMES[name], 'the first bytes');
        });
      }

      await s.step('what an earlier editor left in a frame moves to its parts, looks the same, and comes back', async () => {
        await open('oldedits');
        const colours = () => look((d) => {
          const c = (q) => d.defaultView.getComputedStyle(d.querySelector(q));
          return [c('h1').color, c('.cta').backgroundColor, c('.cta').width];
        });
        const was = await colours();
        same(was, ['rgb(180, 40, 20)', 'rgb(20, 90, 160)', '220px'], 'before');
        // a size as the very first change, against an old rule that is marked important: seen while pulled, and kept
        await pick('.cta');
        const wide = await at('.cta');
        const k = wide.w / 220;
        let pulled = 0;
        await drag([wide.x + wide.w, wide.y + wide.h / 2], [wide.x + wide.w - 60 * k, wide.y + wide.h / 2], async () => { pulled = (await at('.cta')).w / k; });
        if (Math.abs(pulled - 160) > 3) throw new Error(`while it is pulled it is ${pulled} wide`);
        await until(async () => Math.abs((await at('.cta')).w / k - 160) <= 3, 'the new width stays');
        await p.keyboard.press('Control+z');
        await until(async () => Math.abs((await at('.cta')).w / k - 220) < 1, 'the old width');
        same(await colours(), was, 'after Undo');
        // the last thing of the page first: moving the old rules changes the number of everything after them
        await p.mouse.dblclick(...mid(await at('#last')));
        await p.keyboard.type('Ba năm');
        await p.keyboard.press('Escape');
        same(await look((d) => d.querySelector('#last').textContent), 'Ba năm', 'the last words');
        await p.mouse.dblclick(...mid(await at('p')));
        await p.keyboard.type('Trả theo năm.');
        await p.keyboard.press('Enter');
        same(await colours(), was, 'the look');
        await leave();
        await until(async () => (await bytesOf('oldedits')).includes('Trả theo năm.'), 'saved');
        if (/<style data-kb-edits>/.test(await bytesOf('oldedits'))) throw new Error('the old rules are still there');
        await undoAll();
        await until(async () => (await bytesOf('oldedits')) === FRAMES.oldedits, 'the first bytes');
      });

      let pin = '';
      await s.step('a frame that draws itself asks before the first change; Cancel changes nothing', async () => {
        const b = await frameOf('drawn');
        const t = await api('POST', `/canvases/${cv}/threads`, { board_id: b.id, x: 0.3, y: 0.1, anchor: { sel: 'body > div > h1', text: 'Doanh thu tuần', ox: 0.5, oy: 0.5, w: 360 }, body: 'This title' });
        if (!t.ok()) throw new Error('comment: ' + (await t.text()));
        pin = (await t.json()).id;
        await show();
        await open('drawn');
        await p.mouse.dblclick(...mid(await at('h1')));
        const ask = p.getByTestId('frame-edit-ask');
        await ask.getByText(/^If you edit this frame by hand, it stays as it looks now/).waitFor();
        await ask.getByRole('button', { name: 'Cancel' }).click();
        await ask.waitFor({ state: 'detached' });
        same(await look((d) => d.querySelector('h1').textContent), 'Doanh thu tuần', 'the title');
        // "Edit" while the server cannot be reached: a message says so, and nothing changed
        const content = (u) => u.pathname.endsWith('/content');
        await p.route(content, (r) => (r.request().method() === 'PUT' ? r.abort() : r.continue()));
        await p.mouse.dblclick(...mid(await at('h1')));
        await ask.getByRole('button', { name: 'Edit', exact: true }).click();
        const failed = p.getByTestId('canvas-message').filter({ hasText: 'The frame could not be changed. Nothing was lost. Try again.' });
        await failed.getByRole('button', { name: 'OK' }).click();
        await failed.waitFor({ state: 'detached' });
        await p.unroute(content);
        await leave();
        same(await bytesOf('drawn'), FRAMES.drawn, 'nothing changed');
      });
      const clear = async () => {
        await p.keyboard.press('Escape');
        await p.mouse.move(5, 300);
        await p.waitForTimeout(400);
      };
      const picture = async () => {
        const b = await board('drawn').locator('iframe').first().boundingBox();
        // without the pin, which stands on the title
        await p.addStyleTag({ content: '[data-pin]{visibility:hidden}[data-pin].kb-shown{visibility:visible}' });
        const png = await p.screenshot({ clip: { x: b.x + 2, y: b.y + 2, width: b.width - 4, height: b.height - 4 } });
        return png.toString('base64');
      };
      const differs = (a, b) => p.evaluate(async ([x, y]) => {
        const read = async (s) => {
          const img = new Image();
          img.src = `data:image/png;base64,${s}`;
          await img.decode();
          const c = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height });
          const g = c.getContext('2d');
          g.drawImage(img, 0, 0);
          return g.getImageData(0, 0, c.width, c.height).data;
        };
        const [m, n] = [await read(x), await read(y)];
        if (m.length !== n.length) return 1;
        let off = 0;
        for (let i = 0; i < m.length; i += 4) if (Math.abs(m[i] - n[i]) + Math.abs(m[i + 1] - n[i + 1]) + Math.abs(m[i + 2] - n[i + 2]) > 48) off++;
        return off / (m.length / 4);
      }, [a, b]);
      const pinAt = async () => { const b = await p.locator(`[data-pin="${pin}"]`).first().boundingBox(); return [Math.round(b.x), Math.round(b.y)]; };
      await s.step('Edit keeps it as it looks: the same picture, the pin on the title, and the title can be typed over', async () => {
        await goTo('drawn');
        await clear();
        const [before, pinWas] = [await picture(), await pinAt()];
        await open('drawn');
        await p.mouse.dblclick(...mid(await at('h1')));
        await p.getByTestId('frame-edit-ask').getByRole('button', { name: 'Edit', exact: true }).click();
        await p.getByTestId('frame-text-box').waitFor();
        await p.getByText('This frame now stays as you see it.').waitFor();
        await p.keyboard.press('Escape');
        await leave();
        await until(async () => !/<script/.test(await bytesOf('drawn')), 'kept as it looks');
        await until(async () => (await copy().count()) === 0, 'the copy is gone');
        await goTo('drawn');
        await clear();
        const off = await differs(before, await picture());
        s.note('pixels that differ', off < 0.01 ? 'under 1%' : `${(off * 100).toFixed(2)}%`);
        if (off >= 0.01) throw new Error(`${(off * 100).toFixed(2)}% of the pixels differ`);
        const pinNow = await pinAt();
        if (Math.hypot(pinNow[0] - pinWas[0], pinNow[1] - pinWas[1]) > 3) throw new Error(`the pin moved: ${pinWas} ${pinNow}`);
        await open('drawn');
        await p.mouse.dblclick(...mid(await at('h1')));
        await p.getByTestId('frame-text-box').waitFor();
        same(await p.getByTestId('frame-edit-ask').count(), 0, 'asked once');
        await p.keyboard.type('Tổng quan');
        await p.keyboard.press('Enter');
        await leave();
        await until(async () => (await bytesOf('drawn')).includes('<h1>Tổng quan</h1>'), 'the new title');
      });
      await s.step('Undo brings the frame back that moved, byte for byte, and Redo the kept one', async () => {
        await undoAll();
        await until(async () => (await bytesOf('drawn')) === FRAMES.drawn, 'the first bytes');
        await p.keyboard.press('Control+Shift+z');
        await p.waitForTimeout(150);
        await p.keyboard.press('Control+Shift+z');
        await until(async () => (await bytesOf('drawn')).includes('<h1>Tổng quan</h1>'), 'the new title again');
      });
      await s.step('after a reload, "Earlier versions of this frame" has the one from before, byte for byte', async () => {
        await show();
        await goTo('drawn');
        await p.getByTestId('canvas-board-menu-btn').click();
        await p.getByTestId('canvas-menu-earlier').click();
        const rows = p.getByTestId('canvas-earlier-row');
        await rows.first().waitFor();
        await rows.last().click();
        await p.getByRole('button', { name: 'Bring back this version' }).click();
        await until(async () => (await bytesOf('drawn')) === FRAMES.drawn, 'the first bytes');
      });

      await s.step('somebody saves the frame while the question is open: theirs is not replaced, and the next Edit starts from it', async () => {
        await open('drawn');
        await p.mouse.dblclick(...mid(await at('h1')));
        const edit = p.getByTestId('frame-edit-ask').getByRole('button', { name: 'Edit', exact: true });
        await edit.waitFor();
        const b = await frameOf('drawn');
        const theirs = FRAMES.drawn.replace('Đơn mới', 'Đơn của Ada');
        const q = await api('PUT', `/canvases/${cv}/boards/${b.id}/content`, { files: [{ path: 'index.html', text: theirs }], entry: 'index.html', base_content_rev: b.content.rev }, 'Ada');
        if (!q.ok()) throw new Error('Ada: ' + (await q.text()));
        await p.waitForTimeout(1500);
        await edit.click();
        await p.getByTestId('canvas-message').filter({ hasText: 'The frame could not be changed.' }).getByRole('button', { name: 'OK' }).click();
        same(await bytesOf('drawn'), theirs, 'what Ada saved');
        await until(() => look((d) => d.body.textContent.includes('Đơn của Ada')), 'her version is shown');
        await p.locator('[data-testid="frame-editor"][data-ready]').waitFor();
        await p.mouse.dblclick(...mid(await at('h1')));
        await edit.click();
        await p.getByTestId('frame-text-box').waitFor();
        await p.keyboard.type('Của cả hai');
        await p.keyboard.press('Enter');
        await leave();
        await until(async () => { const t = await bytesOf('drawn'); return t.includes('<h1>Của cả hai</h1>') && t.includes('Đơn của Ada'); }, 'both changes');
      });

      await s.step('a size for a part the frame draws itself asks nothing, and the part still answers at that size', async () => {
        await open('meter');
        await pick('.mover');
        const b = await at('.mover');
        await drag([b.x + b.w, b.y + b.h], [b.x + b.w + 40, b.y + b.h + 24]);
        same(await p.getByTestId('frame-edit-ask').count(), 0, 'no question');
        const size = await look((d) => { const m = d.querySelector('.mover'); return [m.offsetWidth, m.offsetHeight]; });
        if (size[0] < 75 || size[1] < 48) throw new Error(`size ${size}`);
        await leave();
        await until(async () => (await bytesOf('meter')).includes('data-kb-sizes'), 'saved');
        await show();
        await goTo('meter');
        const mover = board('meter').frameLocator('iframe').locator('.mover');
        const now = () => mover.evaluate((m) => [m.offsetWidth, m.offsetHeight, m.textContent]);
        same(await now(), [...size, '0'], 'the size after a reload');
        for (let i = 0; i < 2; i++) await mover.evaluate((m) => m.click());
        same(await now(), [...size, '2'], 'it still counts, at that size');
      });

      await s.step('an AI that wants to change the frame while somebody types waits, and the words stay', async () => {
        const b = await frameOf('still');
        await open('still');
        await p.mouse.dblclick(...mid(await at('h1')));
        await p.getByTestId('frame-text-box').waitFor();
        await p.keyboard.type('Đang gõ dở');
        const write = () => api('PUT', `/canvases/${cv}/boards/${b.id}/content`, { files: [{ path: 'index.html', text: FRAMES.still.replace('Chào', 'AI chào') }], entry: 'index.html', base_content_rev: b.content.rev }, 'Ada');
        await until(async () => (await api('POST', `/canvases/${cv}/boards/${b.id}/lock`, undefined, 'Ada')).status() === 423, 'held from the first word');
        same((await write()).status(), 423, 'writing it');
        await p.getByTestId('frame-text-box').waitFor();
        // words that are not done yet are on this computer
        await until(() => p.evaluate(() => Object.values(localStorage).some((v) => v.includes('Đang gõ dở'))), 'the words are kept while they are typed');
        await p.keyboard.press('Enter');
        await leave();
        await until(async () => (await bytesOf('still')).includes('<h1>Đang gõ dở</h1>'), 'the words are saved');
        await undoAll();
        await until(async () => (await bytesOf('still')) === FRAMES.still, 'the first bytes');
      });
      await s.step('a change made while a newer version is on its way is not swallowed: it asks whose to keep', async () => {
        const b = await frameOf('still');
        await open('still');
        await pick('#c3', await edge('#c3'));
        let free;
        const wait = new Promise((r) => (free = r));
        const source = (u) => u.pathname.endsWith(`/boards/${b.id}/source`);
        await p.route(source, async (r) => { await wait; await r.continue(); });
        const asked = p.waitForRequest((r) => source(new URL(r.url())));
        const rev = (await frameOf('still')).content.rev;
        const q = await api('PUT', `/canvases/${cv}/boards/${b.id}/content`, { files: [{ path: 'index.html', text: FRAMES.still.replace('Chào', 'Ada chào') }], entry: 'index.html', base_content_rev: rev }, 'Ada');
        if (!q.ok()) throw new Error('Ada: ' + (await q.text()));
        await asked;
        await p.keyboard.press('Delete');
        await until(async () => (await order()).length === 2, 'the card is gone');
        free();
        await p.waitForTimeout(500);
        await p.unroute(source);
        same(await order(), ['c1', 'c2'], 'the change is still there');
        await leave();
        const mine = p.getByRole('button', { name: /^Keep mine/ }).first();
        await mine.waitFor();
        await mine.click();
        await until(async () => !(await bytesOf('still')).includes('id="c3"'), 'mine is kept');
        await api('PUT', `/canvases/${cv}/boards/${b.id}/content`, { files: [{ path: 'index.html', text: FRAMES.still }], entry: 'index.html', base_content_rev: (await frameOf('still')).content.rev }, 'Ada');
        await show();
      });
      await s.step('a frame deleted while somebody is inside comes back with what they had just changed', async () => {
        await open('still');
        await p.mouse.dblclick(...mid(await at('h1')));
        await p.getByTestId('frame-text-box').waitFor();
        await p.keyboard.type('Vừa sửa');
        await p.keyboard.press('Enter');
        await label('still').click({ button: 'right' });
        await p.getByRole('menuitem', { name: /^Delete frame/ }).click();
        const deleted = p.getByTestId('canvas-message').filter({ hasText: 'Deleted “still”.' });
        await deleted.waitFor();
        same(await p.getByText('deleted somewhere else').count(), 0, 'who deleted it');
        await deleted.getByRole('button', { name: 'Undo' }).click();
        await until(async () => (await bytesOf('still')).includes('<h1>Vừa sửa</h1>'), 'back, with the new title');
      });
      await s.step('a drag moves what is selected, also under something else', async () => {
        await open('covered');
        const b = await at('#under');
        await p.mouse.click(...mid(b));
        await p.keyboard.down('Control');
        await p.mouse.click(...mid(b));
        await p.keyboard.up('Control');
        const was = await at('.cover');
        await drag(mid(b), [mid(b)[0] + 60, mid(b)[1] + 70]);
        const [now, cover] = [await at('#under'), await at('.cover')];
        if (Math.abs(now.x - b.x - 60) > 9 || Math.abs(now.y - b.y - 70) > 9) throw new Error(`the button: ${JSON.stringify([b, now])}`);
        same(cover, was, 'the cover');
        await leave();
        await undoAll();
        await until(async () => (await bytesOf('covered')) === FRAMES.covered, 'the first bytes');
      });
      await s.step('a drag on the empty part of a card moves it, selected or not; Undo selects what it took back', async () => {
        await open('still');
        const was = await order();
        const [c1, c3] = [await at('#c1'), await at('#c3')];
        same(await chosen().count(), 0, 'nothing is selected');
        await drag(await edge('#c1'), [c1.x + c1.w - 6, c3.y + c3.h - 4], async () => same(await p.getByTestId('frame-band').count(), 0, 'no frame drawn around things'));
        await until(async () => (await order()).join() !== was.join(), 'the card is somewhere else');
        for (let i = 0; i < 3 && (await chosen().count()); i++) await p.keyboard.press('Escape');
        same(await chosen().count(), 0, 'nothing is selected again');
        await p.keyboard.press('Control+z');
        await until(async () => (await order()).join() === was.join() && (await chosen().count()) === 1, 'taken back, and selected');
        const [box, card] = [await chosen().boundingBox(), await at('#c1')];
        if (Math.abs(box.y - card.y) > 9 || Math.abs(box.height - card.h) > 9) throw new Error(`what is selected: ${JSON.stringify([box, card])}`);
        await leave();
      });
      await s.step('a part carried out of the frame says why it cannot be dropped there', async () => {
        await open('still');
        const [card, frame] = [await at('#c1'), await copy().first().boundingBox()];
        await drag(await edge('#c1'), [frame.x - 30, card.y + 20], async () =>
          same(await p.getByTestId('frame-no-drop').innerText(), 'Cannot drop here: outside the frame', 'the reason'),
        );
        // the label under the selected part gives way when the text below it is pointed at
        await pick('#c1 b');
        const badge = p.getByTestId('frame-badge');
        await badge.waitFor();
        const label = await badge.boundingBox();
        await p.mouse.move(label.x + label.width - 4, label.y + label.height / 2);
        await badge.waitFor({ state: 'hidden' });
        await p.mouse.move(...mid(await at('#c1 b')));
        await badge.waitFor();
        await leave();
      });
      await s.step('a size the page caps still grows; a place the page holds says so', async () => {
        await open('held');
        await pick('.held');
        const was = await at('.held');
        const e = await p.locator('[data-side="e"]').boundingBox();
        await drag([e.x + e.width / 2, e.y + e.height / 2], [e.x + 100, e.y + e.height / 2]);
        await until(async () => (await at('.held')).w > was.w + 60, 'wider than the page let it be');
        await p.keyboard.press('Escape');
        const pinned = await at('.pinned');
        await drag(mid(pinned), [mid(pinned)[0] + 90, mid(pinned)[1]]);
        await p.getByTestId('frame-badge').filter({ hasText: 'The frame’s own style holds it there' }).waitFor();
        await leave();
        await undoAll();
        await until(async () => (await bytesOf('held')) === FRAMES.held, 'the first bytes');
      });
      await s.step('two presses of Ctrl+Z at once after a version was brought back take two steps back, and ask nothing', async () => {
        const before = await bytesOf('still');
        await open('still');
        await p.mouse.dblclick(...mid(await at('h1')));
        await p.keyboard.press('Control+a');
        await p.keyboard.type('Hai lần');
        await p.keyboard.press('Enter');
        await leave();
        await until(async () => (await bytesOf('still')).includes('<h1>Hai lần</h1>'), 'the new title is saved');
        await goTo('still');
        await p.getByTestId('canvas-board-menu-btn').click();
        await p.getByTestId('canvas-menu-earlier').click();
        await p.getByTestId('canvas-earlier-row').first().waitFor();
        await p.getByRole('button', { name: 'Bring back this version' }).click();
        await until(async () => !(await bytesOf('still')).includes('Hai lần'), 'the version from before');
        await open('still');
        await p.keyboard.press('Control+z');
        await p.keyboard.press('Control+z');
        // the first gives the title back, the second takes the typing of it back
        await p.waitForTimeout(1500);
        same(await p.getByText('was changed after your step').count(), 0, 'nothing is asked');
        await leave();
        await until(async () => (await bytesOf('still')) === before, 'both steps taken back');
        // the version brought back reads the same as `before`: two presses that did nothing would look alike
        await p.keyboard.press('Control+Shift+z');
        await until(async () => (await bytesOf('still')).includes('<h1>Hai lần</h1>'), 'there was a step to do again');
        await p.keyboard.press('Control+z');
        await until(async () => (await bytesOf('still')) === before, 'and it is taken back');
      });
      await s.step('what could not be saved is told about when the canvas is opened again', async () => {
        const content = (u) => u.pathname.endsWith('/content');
        await open('covered');
        await p.route(content, (r) => (r.request().method() === 'PUT' ? r.abort() : r.continue()));
        await p.mouse.dblclick(...mid(await at('h1')));
        await p.keyboard.type('Chưa gửi');
        await p.keyboard.press('Enter');
        // another window does not take work going on here for work left behind
        const other = await s.context.newPage();
        await other.goto(new URL(`/?canvas=${cv}`, s.server.base).href);
        await other.getByTestId('canvas-plane').waitFor({ timeout: 20000 });
        await other.waitForTimeout(1500);
        same(await other.getByText('were not saved').count(), 0, 'a second window');
        await other.close();
        await leave();
        await p.getByTestId('canvas-frame-failed').waitFor();
        await p.unroute(content);
        p.once('dialog', (d) => void d.accept());
        await show();
        const told = p.getByTestId('canvas-message').filter({ hasText: 'Changes to “covered” were not saved.' });
        await told.getByRole('button', { name: 'Open the frame' }).click();
        await p.locator('[data-testid="frame-editor"][data-ready]').waitFor();
        await until(() => look((d) => d.querySelector('h1').textContent === 'Chưa gửi'), 'the words are back');
        await leave();
        await until(async () => (await bytesOf('covered')).includes('<h1>Chưa gửi</h1>'), 'and saved');
      });
      await s.step('words typed just before a reload are kept, and the frame is free for others at once', async () => {
        await open('covered');
        await p.mouse.dblclick(...mid(await at('h1')));
        await p.getByTestId('frame-text-box').waitFor();
        await p.keyboard.type('Gõ vội');
        // at once: no pause after the last key
        p.once('dialog', (d) => void d.accept());
        await p.reload();
        const lock = `/canvases/${cv}/boards/${idOf.covered}/lock`;
        await until(async () => (await api('POST', lock, undefined, 'Ada')).ok(), 'another person can take the frame');
        same((await api('DELETE', lock, undefined, 'Ada')).status(), 200, 'and lets go');
        await plane().waitFor({ timeout: 20000 });
        await p.locator('#kb-splash').waitFor({ state: 'detached', timeout: 20000 });
        const told = p.getByTestId('canvas-message').filter({ hasText: 'Changes to “covered” were not saved.' });
        await told.getByRole('button', { name: 'Open the frame' }).click();
        await p.locator('[data-testid="frame-editor"][data-ready]').waitFor();
        await until(() => look((d) => d.querySelector('h1').textContent === 'Gõ vội'), 'the words are back');
        await leave();
        await until(async () => (await bytesOf('covered')).includes('<h1>Gõ vội</h1>'), 'and saved');
      });
      await s.step('what is half written in the code view stays there: going into the frame and out does not save it', async () => {
        const text = () => p.getByTestId('canvas-source-text');
        const half = '<h1>Xếp hạng nháp</h1>';
        const code = async () => { await goTo('sorted'); await p.keyboard.press('e'); await text().waitFor(); };
        await show();
        await code();
        await text().fill((await text().inputValue()).replace('<h1>Xếp hạng</h1>', half));
        await until(() => p.evaluate((k) => Object.entries(localStorage).some(([n, v]) => n.startsWith('kanban-canvas-source:') && v.includes(k)), 'Xếp hạng nháp'), 'the draft is kept');
        await show();
        await open('sorted');
        same(await look((d) => d.querySelector('h1').textContent), 'Xếp hạng', 'the frame as it is saved');
        // typed and taken back: a change that comes to nothing
        await p.mouse.dblclick(...mid(await at('h1')));
        await p.getByTestId('frame-text-box').waitFor();
        await p.keyboard.press('End');
        await p.keyboard.type('x');
        await p.keyboard.press('Backspace');
        await p.keyboard.press('Enter');
        await leave();
        await until(async () => s.pending === 0, 'every request is answered').catch(() => {});
        same(await bytesOf('sorted'), FRAMES.sorted, 'nothing was saved');
        await code();
        if (!(await text().inputValue()).includes(half)) throw new Error('the draft is gone');
        await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('kanban-canvas-source:')).forEach((k) => localStorage.removeItem(k)));
        await show();
      });
      await s.step('a list the frame sorts itself asks before its order is changed', async () => {
        await open('sorted');
        await pick('#A');
        await p.keyboard.press('ArrowUp');
        await p.getByTestId('frame-edit-ask').getByRole('button', { name: 'Cancel' }).click();
        same(await look((d) => [...d.querySelectorAll('.row')].map((r) => r.id)), ['B', 'C', 'A'], 'the order');
        await leave();
        same(await bytesOf('sorted'), FRAMES.sorted, 'nothing changed');
      });
      await s.step('a frame with a picture from another site in a drawing opens; what is written can be changed', async () => {
        await open('foreign');
        same(await look((d) => d.querySelector('#made').textContent), 'Đã vẽ', 'the drawing was made');
        await p.mouse.dblclick(...mid(await at('#made')));
        await p.getByTestId('canvas-message').filter({ hasText: 'a drawing that cannot be kept, so ask AI' }).waitFor();
        // Escape takes the message away first, and the frame stays open
        await p.keyboard.press('Escape');
        await p.getByTestId('canvas-message').waitFor({ state: 'detached' });
        await p.mouse.dblclick(...mid(await at('h1')));
        await p.getByTestId('frame-text-box').waitFor();
        await p.keyboard.type('Bản đồ mới');
        await p.keyboard.press('Enter');
        await leave();
        await until(async () => (await bytesOf('foreign')) === FRAMES.foreign.replace('Bản đồ', 'Bản đồ mới'), 'only the title');
      });
      const insert = async (kind) => {
        await p.getByTestId('canvas-insert').click();
        await p.getByTestId(`canvas-insert-${kind}`).click();
        await p.getByTestId('canvas-insert-panel').waitFor({ state: 'detached' });
      };
      const kinds = (sel) => look((d, q) => [...d.querySelector(q).children].map((e) => e.localName), sel);
      const png = (name, bytes = DOT) => ({ name, mimeType: 'image/png', buffer: bytes });
      const drop = async (file, over, point) => {
        const b = await copy().boundingBox();
        const at = { clientX: b.x + b.width / 2, clientY: b.y + b.height - 20, ...point, bubbles: true, cancelable: true };
        const dataTransfer = await p.evaluateHandle(({ name, type, size, b64 }) => {
          const bytes = new Uint8Array(size);
          bytes.set(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
          const d = new DataTransfer();
          d.items.add(new File([bytes], name, { type }));
          return d;
        }, { name: file.name, type: file.mimeType, size: file.size ?? file.buffer.length, b64: file.buffer.toString('base64') });
        for (const type of ['dragenter', 'dragover']) await p.getByTestId('frame-editor').dispatchEvent(type, { ...at, dataTransfer });
        if (over) await over();
        await p.getByTestId('frame-editor').dispatchEvent('drop', { ...at, dataTransfer });
      };
      const said = (text) => p.getByTestId('canvas-message').filter({ hasText: text });
      let made = '';
      await s.step('Insert with no frame open says what to do, and makes a frame that is open at once', async () => {
        await plane().focus();
        await p.keyboard.press('Escape');
        await p.keyboard.press('/');
        await p.getByTestId('canvas-insert-first').getByText('Open a frame first').waitFor();
        await p.getByTestId('canvas-insert-new-frame').click();
        await p.getByTestId('frame-empty-card').getByText('This frame is empty').waitFor();
        await p.locator('[data-testid="frame-editor"][data-ready]').waitFor();
        const doc = (await (await api('GET', `/canvases/${cv}`)).json()).doc;
        made = doc.boards.find((b) => b.kind === 'empty').name;
        idOf[made] = doc.boards.find((b) => b.name === made).id;
      });
      await s.step('the layout of the empty frame comes and goes with one Undo', async () => {
        await p.getByTestId('frame-empty-signin').click();
        await said('Added the Sign in layout.').waitFor();
        same(await kinds('body'), ['h1', 'input', 'input', 'button', 'img'], 'the layout');
        // its Undo goes with the next change, so that it never takes that change away instead
        await insert('button');
        await until(async () => (await said('Added the Sign in layout.').count()) === 0, 'the message is gone');
        await until(async () => (await p.getByTestId('frame-badge').count()) === 0, 'the size is shown for a moment only');
        await p.keyboard.press('Control+z');
        await until(async () => (await kinds('body')).length === 5, 'the layout again');
        await p.keyboard.press('Control+z');
        await p.getByTestId('frame-empty-card').waitFor();
        await p.getByTestId('frame-empty-blank').click();
        await p.getByTestId('canvas-insert-tip').getByText('Press / or Insert to add elements').waitFor();
      });
      await s.step('a sign-in screen from the insert list: clicks, words, a search, a drag and a picture', async () => {
        await insert('container');
        await p.locator('[data-testid="frame-selected"][data-name="Container"]').waitFor();
        await insert('text');
        await p.getByTestId('frame-text-box').waitFor();
        await p.keyboard.type('Đăng nhập');
        await p.keyboard.press('Escape');
        // the next one goes after what is selected, and the list says so
        await p.keyboard.press('/');
        await p.getByTestId('canvas-insert-foot').getByText('Goes after: Text').waitFor();
        await p.keyboard.type('in');
        await p.keyboard.press('Enter');
        await insert('input');
        await insert('button');
        same(await kinds('body > div'), ['p', 'input', 'input', 'button'], 'in the container, in order');
        // dragged from the list to just above the button
        await p.getByTestId('canvas-insert').click();
        const from = await p.getByTestId('canvas-insert-checkbox').boundingBox();
        const button = await at('button');
        await drag([from.x + 20, from.y + 20], [button.x + 40, button.y - 5], async () => p.getByTestId('frame-aim').waitFor());
        await until(async () => (await kinds('body > div')).join() === 'p,input,input,label,button', 'the checkbox above the button');
        // a picture from the computer, in the empty box that Image puts there
        const [window] = await Promise.all([p.waitForEvent('filechooser'), insert('image')]);
        await window.setFiles(png('ảnh bìa.png'));
        await until(() => look((d) => d.images[0]?.getAttribute('src') === 'added-pictures/anh-bia.png' && d.images[0].naturalWidth > 0), 'the picture');
        // the card of a box that waits for its picture covers nothing above the box
        await Promise.all([p.waitForEvent('filechooser'), insert('image')]);
        const asks = await p.getByTestId('frame-picture-card').boundingBox();
        const [shown, empty] = [await copy().first().boundingBox(), await at('img:not([src])')];
        const beside = asks.x >= shown.x + shown.width || shown.x >= asks.x + asks.width;
        if (!beside && asks.y < empty.y - 1) throw new Error(`the card covers what is above the box: ${JSON.stringify([asks, empty])}`);
        await p.keyboard.press('Control+z');
        await until(() => look((d) => d.images.length === 1), 'the empty box is gone');
        await leave();
        await until(async () => (await bytesOf(made)).includes('anh-bia.png'), 'the server has it');
        const now = await bytesOf(made);
        for (const part of ['>Đăng nhập</p>', '<input type="text" placeholder="Type here"', '<button type="button"', '<input type="checkbox"', 'alt="ảnh bìa"'])
          if (!now.includes(part)) throw new Error(`${part} is not in ${now}`);
        if (/data-kb|data:|Insert into it/.test(now)) throw new Error(`the editor left something in ${now}`);
      });
      await s.step('Undo takes every step back to the empty frame, also for the next one to open it', async () => {
        await open(made);
        await undoAll();
        await p.getByTestId('frame-empty-card').waitFor();
        await leave();
        await until(async () => /<body>\s*<\/body>/.test(await bytesOf(made)), 'an empty page');
        await show();
        await open(made);
        await p.getByTestId('frame-empty-card').waitFor();
        await leave();
      });
      await s.step('a picture that is too big, or is none, says so and changes nothing; one that fits is dropped in', async () => {
        await open('still');
        const was = [await bytesOf('still'), (await frameOf('still')).content.rev];
        await drop({ ...png('big.png'), size: 6 * 1024 * 1024 }, async () => p.getByTestId('frame-file-over').waitFor());
        await said('This picture is too big. Use one under 4 MB.').waitFor();
        await p.waitForTimeout(6500); // longer than other messages stay
        await said('This picture is too big. Use one under 4 MB.').getByRole('button', { name: 'OK' }).click();
        await drop({ name: 'notes.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF') });
        await said('This kind of file cannot go inside a frame.').getByRole('button', { name: 'OK' }).click();
        same([await bytesOf('still'), (await frameOf('still')).content.rev], was, 'nothing changed');
        same(await look((d) => d.images.length), 0, 'no empty box is left');
        // no connection: it can be tried again, and is there once
        await p.route('**/files', (r) => r.abort());
        await drop(png('logo.png'));
        await said('The picture was not added. Try again.').waitFor();
        await p.unroute('**/files');
        await said('The picture was not added. Try again.').getByRole('button', { name: 'Try again' }).click();
        await until(() => look((d) => d.images.length === 1 && d.images[0].naturalWidth > 0), 'the picture, once');
        // let go on that picture, which is selected, another one takes its place, as pasting does
        const on = await copy().contentFrame().locator('img').boundingBox();
        const point = { clientX: on.x + on.width / 2, clientY: on.y + on.height / 2 };
        await drop(png('swapped.png'), () => p.getByText('Drop to replace the picture').waitFor(), point);
        await until(() => look((d) => [...d.images].map((i) => i.getAttribute('src')).join() === 'added-pictures/swapped.png'), 'one picture, the new one');
        await undoAll();
        await leave();
        await until(async () => (await bytesOf('still')) === was[0], 'the first bytes');
      });
      await s.step('two pictures there is no room for: the first stays, the second says so, also to somebody who is leaving', async () => {
        await open('still');
        const was = await bytesOf('still');
        await p.route('**/files', async (r) => {
          await new Promise((go) => setTimeout(go, 700));
          await r.continue().catch(() => {});
        });
        await drop({ ...png('one.png'), size: 3 * 1024 * 1024 });
        await drop({ ...png('two.png'), size: 3 * 1024 * 1024 });
        await p.getByTestId('canvas-all-frames').click();
        await said('This picture is too big. Use one under 1 MB.').waitFor();
        // the frame is still open under those words, and the first picture is whole
        same(await look((d) => [...d.images].map((i) => [i.getAttribute('src'), i.naturalWidth > 0])), [['added-pictures/one.png', true]], 'the first picture');
        await said('This picture is too big. Use one under 1 MB.').getByRole('button', { name: 'OK' }).click();
        await p.unroute('**/files');
        // one press takes the picture back, with no empty box on the way
        await p.keyboard.press('Control+z');
        await until(() => look((d) => d.images.length === 0), 'no picture');
        await leave();
        await until(async () => (await bytesOf('still')) === was, 'the first bytes');
      });
      await s.step('each of several pictures on their way comes to its own box, whatever is undone or taken out meanwhile', async () => {
        await open('still');
        const was = await bytesOf('still');
        const inner = () => look((d) => d.body.innerHTML).catch(() => null);
        await until(async () => !!(await inner()), 'the frame');
        const start = await inner();
        // what stands in the page, a picture by its file
        const row = () => look((d) => [...d.body.children].map((e) => (e.localName === 'img' ? (e.getAttribute('src') ?? 'empty').replace('added-pictures/', '') : e.localName)).join(' ')).catch(() => 'a new copy');
        const is = (want, what) => until(async () => (await row()) === want, `${what}: ${want}`).catch(async (e) => {
          throw new Error(`${e.message}, not ${await row()}`);
        });
        const plain = await row();
        const go = {};
        const refused = new Set();
        await p.route('**/files', async (r) => {
          const name = /filename="([^"]+)"/.exec(r.request().postDataBuffer().toString('latin1'))[1];
          await new Promise((done) => (go[name] = done));
          await (refused.has(name) ? r.abort() : r.continue()).catch(() => {});
        });
        const let_ = async (name) => {
          await until(async () => !!go[name], `${name} is sent`);
          go[name]();
          delete go[name];
        };
        const two = async () => {
          await drop(png('a.png'));
          await is(`${plain} empty`, 'the first box');
          await drop(png('b.png'));
          await is(`${plain} empty empty`, 'the second box');
        };
        const show_ = (sel) => until(() => look((d, q) => (d.querySelector(q).scrollIntoView(), true), sel).catch(() => false), sel);
        const take = async (sel) => {
          await show_(sel);
          await p.waitForTimeout(150); // the marks follow the scrolling
          await pick(sel);
          await p.keyboard.press('Delete');
        };
        const untitled = plain.replace('h1 ', '');
        const end = async () => {
          await undoAll();
          await until(async () => (await inner()) === start, 'all of it undone');
          same(await p.getByRole('alertdialog').count(), 0, 'nothing is asked');
        };

        await two();
        await take('h1');
        await is(`${untitled} empty empty`, 'no title');
        await let_('a.png');
        await is(`${untitled} a.png empty`, 'the first arrived');
        await p.keyboard.press('Control+z');
        await is(`${plain} a.png empty`, 'the title is back');
        await let_('b.png');
        await is(`${plain} a.png b.png`, 'the second came to its own box');
        await p.keyboard.press('Control+z');
        await is(`${plain} a.png`, 'the second undone');
        await end();

        // the first is refused: what stood before the second box is another thing then
        await two();
        await insert('button');
        await take('h1');
        refused.add('a.png');
        await let_('a.png');
        await is(`${untitled} empty button`, 'only one box left');
        await p.keyboard.press('Control+z');
        await is(`${plain} empty button`, 'the title is back');
        await let_('b.png');
        await is(`${plain} b.png button`, 'the second came to its own box');
        refused.clear();
        await end();

        // the first is taken out by hand
        await two();
        await take('img');
        await is(`${plain} empty`, 'one box');
        await let_('b.png');
        await is(`${plain} b.png`, 'the second arrived');
        await p.keyboard.press('Control+z');
        await is(plain, 'one press takes it back');
        await end();

        // another picture for one that is there: Undo gives it up and keeps the old one
        delete go['a.png']; // the one that was given up
        await drop(png('a.png'));
        await let_('a.png');
        await is(`${plain} a.png`, 'a picture');
        await p.keyboard.press('Escape');
        await show_('img');
        await p.waitForTimeout(150);
        await pick('img');
        await p.evaluate((b64) => {
          const d = new DataTransfer();
          d.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'b.png', { type: 'image/png' }));
          document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true }));
        }, DOT.toString('base64'));
        await p.getByTestId('frame-uploading').waitFor();
        await p.keyboard.press('Control+z');
        await p.getByTestId('frame-uploading').waitFor({ state: 'detached' });
        await is(`${plain} a.png`, 'the old picture');
        await end();
        await p.unroute('**/files');
        await leave();
        await until(async () => (await bytesOf('still')) === was, 'the first bytes');
      });
      await s.step('a picture given up on its way leaves nothing to undo or redo, and closing the page meanwhile asks', async () => {
        await open('still');
        const was = await bytesOf('still');
        await p.route('**/files', () => {}); // no answer ever comes
        await drop(png('never.png'));
        await until(() => look((d) => d.images.length === 1), 'its place');
        await p.keyboard.press('Control+z');
        await until(() => look((d) => d.images.length === 0), 'no place');
        for (const name of [/^Undo/, /^Redo/])
          await until(async () => !(await p.getByRole('button', { name }).first().isEnabled()), `${name} to have nothing to do`);
        await drop(png('never.png'));
        await until(() => look((d) => d.images.length === 1), 'its place');
        await p.keyboard.press('Delete');
        await until(() => look((d) => d.images.length === 0), 'deleted');
        same(await p.getByRole('button', { name: /^Undo/ }).first().isEnabled(), false, 'Undo after Delete');
        await drop(png('never.png'));
        await until(() => look((d) => d.images.length === 1), 'its place again');
        same(await p.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }))), true, 'closing asks');
        await p.getByTestId('canvas-all-frames').click();
        await said('The picture is still being added').getByRole('button', { name: 'Leave it out' }).click();
        await until(async () => (await p.getByTestId('frame-editor').count()) === 0, 'left');
        await p.unroute('**/files');
        same(await bytesOf('still'), was, 'the first bytes');
        same(await p.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }))), false, 'closing no longer asks');
      });
      await s.step('putting something into a frame that draws itself asks first; Cancel adds nothing', async () => {
        await open('meter');
        const was = await bytesOf('meter');
        same(await p.getByTestId('frame-empty-card').count(), 0, 'it is not empty');
        await insert('button');
        await p.getByTestId('frame-edit-ask').getByRole('button', { name: 'Cancel' }).click();
        await leave();
        same(await bytesOf('meter'), was, 'nothing changed');
      });
      await s.step('somebody else holds the frame, and a narrow window reaches every control', async () => {
        const b = await frameOf('still');
        await open('still');
        await p.mouse.dblclick(...mid(await at('h1')));
        await p.keyboard.type('Của tôi');
        await p.keyboard.press('Enter');
        await until(async () => (await api('POST', `/canvases/${cv}/boards/${b.id}/lock`, undefined, 'Ada')).status() === 423, 'held while it is changed');
        for (const size of [{ width: 1100, height: 800 }, { width: 820, height: 1180 }]) {
          await p.setViewportSize(size);
          await p.waitForTimeout(400);
          await pick('h1');
          const bar = await p.getByTestId('frame-part-bar').boundingBox();
          if (bar.x < 0 || bar.x + bar.width > size.width || bar.y < 48) throw new Error(`the bar at ${size.width}: ${JSON.stringify(bar)}`);
        }
        await p.setViewportSize({ width: 1440, height: 900 });
        await leave();
        await until(async () => (await api('POST', `/canvases/${cv}/boards/${b.id}/lock`, undefined, 'Ada')).ok(), 'let go once it is left');
        await api('DELETE', `/canvases/${cv}/boards/${b.id}/lock`, undefined, 'Ada');
      });
      await s.step('on a Docs page, going to another page while a picture is on its way says that it was left out', async () => {
        const moved = await (await api('POST', `/canvases/${cv}/move-to-docs`, { title: 'By hand page' })).json();
        const projects = await (await api('GET', '/projects')).json();
        const project = moved.canvas?.project_id ?? projects[0].id;
        await api('POST', `/projects/${project}/docs/pages`, { title: 'Other page', markdown: 'x' });
        const was = await bytesOf('still');
        await p.goto(new URL('/', s.server.base).href);
        await openDocs(s);
        const pages = p.getByRole('complementary', { name: /^Docs space/ });
        await pages.getByText('By hand page').first().click();
        await plane().waitFor();
        await open('still');
        await p.route('**/files', () => {}); // no answer ever comes
        await drop(png('late.png'));
        await p.getByTestId('frame-uploading').waitFor();
        await p.waitForTimeout(3000); // the page is saved with the box by then, or is about to be
        await pages.getByText('Other page').first().click();
        await p.getByText('A picture was left out').waitFor();
        await until(async () => (await bytesOf('still')) === was, 'the page without the box');
        await p.unroute('**/files');
      });
    } finally {
      fs.rmSync(folder, { recursive: true, force: true });
    }
  },
};
