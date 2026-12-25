import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ensureProject, addMember, createTicket } from '../lib/ui.mjs';

// The Properties tab, the list of layers and arranging inside a frame: every field changes the page the server keeps
// and Undo gives back the first bytes; lining up and equal gaps to one pixel; a colour for one element, then for all that
// share it, in every frame; rename, reorder, hide, lock, group; copy into another frame; the shortcuts inside a frame and
// on the plane; a value the frame overrides; a frame that draws itself keeps running; somebody else has the frame;
// the window sizes the editor is used at.
const page = (css, body) =>
  `<!doctype html>\n<html lang="vi">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width">\n<style>\n  body{margin:0;padding:24px;font-family:system-ui,sans-serif;background:#fff;color:#1c2620}\n  ${css}\n</style>\n</head>\n<body>\n${body}\n</body>\n</html>\n`;
const SIGN =
  'h1{font-size:24px;margin:0 0 16px} form{display:flex;flex-direction:column;gap:12px;padding:16px;border:1px solid #d7dbd1;border-radius:12px} input{height:40px;border:1px solid #c5cabf;border-radius:8px;padding:0 12px;font:inherit} .cta{height:44px;border:0;border-radius:10px;background:var(--color-accent);color:#fff;font:inherit;font-weight:700} a{color:var(--color-accent)}';
const FRAMES = {
  signin: page(
    SIGN,
    '<h1>Chào mừng trở lại</h1>\n<form data-kb-name="Form">\n  <input type="email" placeholder="Email">\n  <input type="password" placeholder="Mật khẩu">\n  <button class="cta" type="button">Đăng nhập</button>\n</form>\n<p id="after">Chưa có tài khoản? <a href="#">Đăng ký</a></p>',
  ),
  reset: page(SIGN, '<h1>Đặt lại mật khẩu</h1>\n<form><input type="email" placeholder="Email"><button class="cta" type="button">Gửi liên kết</button></form>'),
  free: page(
    'h1{font-size:18px} button{background:#ddd;border:0} .box{position:absolute;width:80px;height:40px;background:#2e6f40;color:#fff} body{position:relative;min-height:380px}',
    '<h1>Tự do</h1>\n<div class="box" id="a" style="left: 24px; top: 80px">A</div>\n<div class="box" id="b" style="left: 60px; top: 150px; width: 120px">B</div>\n<div class="box" id="c" style="left: 230px; top: 240px">C</div>',
  ),
  rules: page('.card p{color:#a33 !important;font-size:18px}', '<div class="card"><p id="p1">Màu cứng</p><p id="p2">Khác</p></div>'),
  drawn: page(
    'button{width:120px;height:40px}',
    `<div id="app"></div>
<script>
  let n = 0;
  document.getElementById('app').innerHTML = '<p>Đơn mới</p><button type="button">Bấm 0</button>';
  document.querySelector('button').onclick = (e) => { e.target.textContent = 'Bấm ' + (++n); };
</script>`,
  ),
  // no body tag, a turned box, a border on two sides, an icon in the colour of the words beside it
  odd: '<!doctype html><title>x</title><style>body{padding:24px;font-family:system-ui} #turned{width:160px;height:48px;transform:rotate(10deg);background:hsl(120 50% 50% / .5)} #sides{margin-top:50px;height:40px;border-top:4px solid #369;border-left:1px dashed red} #send{margin-top:24px;height:44px;background:#235;color:#fff}</style>\n<div id="turned">Nghiêng</div>\n<div id="sides">Hai cạnh</div>\n<button id="send"><svg width="24" height="24" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="currentColor"></circle></svg> Gửi lại</button>\n',
  // a shared text style that is more than a size, a box that is moved freely, and layers eight deep
  type: page(
    'h2{font:var(--type-big);margin:0 0 12px} #chip{width:120px;height:30px;background:#dfe} #pad{padding:var(--space)} #gap{display:flex;gap:var(--space)}',
    `<h2>Tiêu đề</h2>\n<h2>Phụ đề</h2>\n<div id="chip">Nhãn</div>\n<button id="two"><span>Tên</span><span>Phụ</span></button> <button id="bare"><svg width="40" height="20"></svg></button> <button id="bare2">\n  <svg width="40" height="20"></svg>\n</button>\n<p>Dòng cuối</p>\n${'<div class="deep">'.repeat(8)}<b data-kb-name="Đáy sâu">Đáy</b>${'</div>'.repeat(8)}\n<div id="pad"><i>Đệm</i></div>\n<div id="gap"><i>Một</i><i>Hai</i></div>`,
  ),
};
const STYLES = {
  source_canvas_id: null,
  shared_css: '',
  components: [],
  tokens: [
    { name: '--color-accent', value: '#2e6f40', group: 'color', label: 'Accent' },
    { name: '--color-ink', value: '#1c2620', group: 'color', label: 'Ink' },
    { name: '--type-big', value: '700 22px/1.8 Georgia, serif', group: 'typography', label: 'Big title' },
    { name: '--space', value: '16px', group: 'spacing', label: 'Space' },
  ],
};

export default {
  name: 'Canvas: properties, layers and arranging inside a frame',
  async run(s) {
    const p = s.page;
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-props-'));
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
    const yes = (ok, what) => {
      if (!ok) throw new Error(what);
    };
    const api = (method, url, data, actor = 'user') => p.request.fetch(new URL(url, s.server.base).href, { method, headers: { 'X-Actor': actor }, data });
    let cv = '';
    const idOf = {};
    const bytesOf = async (name) => (await (await api('GET', `/canvases/${cv}/boards/${idOf[name]}/source`)).json()).files[0].text;
    const accent = async () => (await (await api('GET', `/canvases/${cv}/design-system`)).json()).tokens.find((t) => t.name === '--color-accent').value.toLowerCase();
    const t = (id) => p.getByTestId(id);
    const plane = () => t('canvas-plane');
    const copy = () => t('board-edit-copy');
    const frame = () => t('frame-editor');
    const label = (name) => plane().locator(`[data-testid="canvas-board"][data-item="${idOf[name]}"] [data-frame-name], [data-frame-name]`).filter({ hasText: name }).first();
    const look = async (fn, arg) => {
      const frame = await (await copy().elementHandle()).contentFrame();
      return (await frame.evaluateHandle(() => document)).evaluate(fn, arg);
    };
    const rects = (list) => look((d, l) => l.map((q) => { const b = d.querySelector(q).getBoundingClientRect(); return [b.x, b.y, b.width, b.height]; }), list);
    const styleOf = (q, prop) => look((d, [x, y]) => d.defaultView.getComputedStyle(d.querySelector(x)).getPropertyValue(y), [q, prop]);
    const text = () => look((d) => d.body.innerHTML.replace(/ data-kb-id="\d+"/g, '').replace(/ style=""/g, ''));
    /** Press on a part of the open frame. */
    const pick = async (q, how = {}) => {
      const o = await copy().boundingBox();
      const r = await copy().evaluate((f, sel) => { const b = f.contentDocument.querySelector(sel).getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, wide: f.clientWidth }; }, q);
      const k = o.width / r.wide;
      if (how.key) await p.keyboard.down(how.key);
      await p.mouse.click(o.x + r.x * k, o.y + r.y * k, { button: how.button ?? 'left' });
      if (how.key) await p.keyboard.up(how.key);
    };
    const leave = async () => {
      for (let i = 0; i < 10 && (await frame().count()); i++) {
        await p.keyboard.press('Escape');
        await p.waitForTimeout(60);
      }
      await frame().waitFor({ state: 'detached' });
    };
    /** Go into a frame, and wait until the plane stands still. */
    const open = async (name) => {
      if (await frame().count()) await leave();
      await plane().focus();
      await p.keyboard.press('0');
      await p.waitForTimeout(150);
      await label(name).click();
      await p.keyboard.press('Enter');
      await p.locator('[data-testid="frame-editor"][data-ready]').waitFor();
      let was = '';
      await until(async () => {
        const b = JSON.stringify(await copy().boundingBox());
        const still = b === was;
        was = b;
        return still;
      }, 'the frame to stand still');
    };
    const undo = async () => {
      const before = await text();
      await p.keyboard.press('Control+z');
      await until(async () => (await text()) !== before, 'Undo');
    };
    const setTo = async (id, value) => {
      const before = await text();
      await t(id).fill(String(value));
      await t(id).press('Enter');
      await until(async () => (await text()) !== before, `${id} to change the frame`);
    };
    const paint = async (id, number) => {
      await t(id).click();
      await t('colour-number').fill(number);
      await t('colour-number').press('Enter');
      await p.keyboard.press('Escape');
      await t('colour-picker').waitFor({ state: 'detached' });
    };
    const rows = () => t('layer-row');
    const row = (name) => rows().filter({ hasText: name }).first();
    const chosen = () => p.locator('[data-testid="layer-row"][aria-selected="true"]').allInnerTexts();
    const layers = async () => {
      if (!(await t('canvas-layers-tree').count())) await t('canvas-tab-layers').click();
      await t('canvas-layers-tree').waitFor();
      await p.waitForTimeout(500); // the frame moves out from under the list
    };
    const back = async (name) => {
      await leave();
      await until(async () => (await bytesOf(name)) === FRAMES[name], `${name} to have its first bytes`);
    };
    const near = (...n) => Math.max(...n) - Math.min(...n) <= 1;
    // the frames read their page and the shared styles from the server
    await s.context.route((u) => /\/canvases\/[^/]+\/(boards\/[^/]+\/r\/|design-system\.css)/.test(u.pathname), (r) => r.continue());

    try {
      await s.step('set up: frames with a shared colour, on a ticket', async () => {
        await ensureProject(s);
        await addMember(s, 'Ada');
        await createTicket(s, { title: 'Properties' });
        const r = await p.request.fetch(new URL('/mcp/', s.server.base).href, {
          method: 'POST',
          headers: { accept: 'application/json, text/event-stream', 'content-type': 'application/json' },
          data: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'docs_write', arguments: { action: 'canvas_create', owner_kind: 'ticket', owner_id: 'ALP-1', title: 'Panels', path: folder } } },
        });
        cv = /cv_[0-9a-f]{8}/.exec(await r.text())[0];
        const now = await (await api('GET', `/canvases/${cv}`)).json();
        const order = Object.keys(FRAMES);
        const boards = now.doc.boards.map((b) => ({ ...b, x: order.indexOf(b.name) * 440, y: 0, w: 390, h: 480 }));
        for (const b of boards) idOf[b.name] = b.id;
        const q = await api('PATCH', `/canvases/${cv}`, { base_rev: now.rev, upsert: { boards } });
        yes(q.ok(), 'sizes: ' + (await q.text()));
        const d = await api('PUT', `/canvases/${cv}/design-system`, STYLES);
        yes(d.ok(), 'styles: ' + (await d.text()));
        await p.goto(new URL(`/?canvas=${cv}`, s.server.base).href);
        await plane().waitFor();
        await p.locator('#kb-splash').waitFor({ state: 'detached' });
      });

      await s.step('every field of a button changes the frame, and Undo gives back the page byte for byte', async () => {
        await open('signin');
        await pick('.cta');
        await t('props-element').waitFor();
        const first = await text();
        const fields = [
          ['props-width', 200, 'width', '200px'],
          ['props-height', 60, 'height', '60px'],
          ['props-margin-top', 9, 'margin-top', '9px'],
          ['props-margin-left', 7, 'margin-left', '7px'],
          ['props-padding-left', 21, 'padding-left', '21px'],
          ['props-radius', 3, 'border-top-left-radius', '3px'],
          ['props-font-size', 19, 'font-size', '19px'],
          ['props-line-height', 1.5, 'line-height', '24px'],
          ['props-letter-spacing', 2, 'letter-spacing', '2px'],
        ];
        for (const [id, value, prop, want] of fields) {
          await setTo(id, value);
          same(await styleOf('.cta', prop), want, id);
          same(await t(id).inputValue(), String(value), `${id} shows what is there`);
          await undo();
          same(await text(), first, `${id}, undone`);
        }
        for (const [id, choice, prop, want] of [
          ['props-font-weight', 'Light', 'font-weight', '300'],
          ['props-shadow', 'Soft', 'box-shadow', 'rgba(28, 38, 32, 0.16) 0px 2px 8px 0px'],
        ]) {
          await t(id).selectOption({ label: choice });
          await until(async () => (await styleOf('.cta', prop)) === want, id);
          await undo();
          same(await text(), first, `${id}, undone`);
        }
        // what is typed in one field is one step
        await t('props-words').click();
        await p.keyboard.press('Control+a');
        await p.keyboard.type('Vào ngay');
        await until(async () => (await look((d) => d.querySelector('.cta').textContent)) === 'Vào ngay', 'the words');
        await p.keyboard.press('Tab');
        await undo();
        same(await text(), first, 'the words, undone in one step');
        // left as they are now, they are what the server keeps
        await setTo('props-height', 60);
        await leave();
        await until(async () => /<button class="cta" type="button" style="[^"]*height: 60px/.test(await bytesOf('signin')), 'the height in the page');
        await p.keyboard.press('Control+z');
        await until(async () => (await bytesOf('signin')) === FRAMES.signin, 'the first bytes');
      });

      await s.step('lining up and equal gaps are right to one pixel, from the panel and by keys, one Undo each', async () => {
        await open('free');
        const three = ['#a', '#b', '#c'];
        await pick('#a');
        await pick('#b', { key: 'Shift' });
        const press = (name) => t('props-element').getByRole('button', { name, exact: true }).first();
        await until(async () => (await press('Space across').getAttribute('aria-disabled')) === 'true', 'gaps need three');
        await pick('#c', { key: 'Shift' });
        const first = await rects(three);
        await t('props-width').evaluate((e) => e.placeholder || e.value).then((v) => same(v, 'Mixed', 'three widths'));
        const sorted = (r, i) => [...r].sort((a, b) => a[i] - b[i]);
        const gaps = (r, i) => { const [a, b, c] = sorted(r, i); return near(b[i] - a[i] - a[i + 2], c[i] - b[i] - b[i + 2]); };
        const checks = {
          'Align left': (r) => near(...r.map((x) => x[0])),
          'Align centre': (r) => near(...r.map((x) => x[0] + x[2] / 2)),
          'Align right': (r) => near(...r.map((x) => x[0] + x[2])),
          Top: (r) => near(...r.map((x) => x[1])),
          Middle: (r) => near(...r.map((x) => x[1] + x[3] / 2)),
          Bottom: (r) => near(...r.map((x) => x[1] + x[3])),
          'Space across': (r) => gaps(r, 0),
          'Space down': (r) => gaps(r, 1),
        };
        const keys = { 'Alt+a': 'Align left', 'Alt+h': 'Align centre', 'Alt+d': 'Align right' };
        for (const [how, name] of [...Object.keys(checks).map((n) => [null, n]), ...Object.entries(keys)]) {
          if (how) await p.keyboard.press(how);
          else await press(name).click();
          await until(async () => checks[name](await rects(three)), how ?? name);
          same((await rects(three)).map((r) => r[2]), first.map((r) => r[2]), `${name} keeps the widths`);
          await undo();
          same(await rects(three), first, `${name}, undone`);
        }
        await back('free');
      });

      await s.step('a colour changes the one element; "Change all" the ones that share it, in every frame, and Undo both', async () => {
        await open('signin');
        await pick('.cta');
        await t('props-background-color').getByText('Accent').waitFor();
        await paint('props-background-color', '#C2410C');
        same(await styleOf('.cta', 'background-color'), 'rgb(194, 65, 12)', 'the button');
        same(await styleOf('a', 'color'), 'rgb(46, 111, 64)', 'the link');
        same(await accent(), '#2e6f40', 'the shared colour');
        // two here and one in the other frame
        await t('change-all').getByText('3 elements use the shared colour “Accent”, this one included.').waitFor();
        await t('change-all-button').hover();
        await until(async () => (await t('frame-marked').count()) === 2, 'the two of this frame marked');
        // and the one of the other frame, where it stands
        await until(async () => (await t('other-marked').count()) === 1, 'the one of the other frame marked');
        const mark = await t('other-marked').boundingBox();
        const other = await plane().locator(`[data-item="${idOf.reset}"] iframe`).first().boundingBox();
        yes(mark.x > other.x && mark.y > other.y && mark.x + mark.width < other.x + other.width && mark.height < other.height / 4, 'the mark is on the button');
        await t('change-all-button').click();
        await t('changed-all').getByText('“Accent” changed. 3 elements follow it.').waitFor();
        same(await t('other-marked').count(), 0, 'the mark is gone');
        same(await styleOf('a', 'color'), 'rgb(194, 65, 12)', 'the link follows');
        await until(async () => (await accent()) === '#c2410c', 'the shared colour on the server');
        await until(async () => {
          const f = await (await plane().locator(`[data-item="${idOf.reset}"] iframe`).first().elementHandle()).contentFrame();
          return (await f.evaluate(() => getComputedStyle(document.querySelector('.cta')).backgroundColor)) === 'rgb(194, 65, 12)';
        }, 'the button of the other frame');
        await t('changed-all').getByRole('button', { name: 'Undo' }).click();
        await until(async () => (await styleOf('a', 'color')) === 'rgb(46, 111, 64)', 'the link as before');
        // the button keeps the colour it had before "Change all"
        same(await styleOf('.cta', 'background-color'), 'rgb(194, 65, 12)', 'the button, one step back');
        await undo();
        same(await styleOf('.cta', 'background-color'), 'rgb(46, 111, 64)', 'the button, two steps back');
        await until(async () => (await accent()) === '#2e6f40', 'the shared colour as before');
        await back('signin');
      });

      await s.step('what is done while a shared colour is being undone stays', async () => {
        await open('signin');
        await pick('.cta');
        await paint('props-background-color', '#C2410C');
        await t('change-all-button').click();
        await t('changed-all').waitFor();
        await p.keyboard.press('Escape');
        await pick('h1');
        const slow = async (r) => {
          if (r.request().method() === 'PUT') await new Promise((done) => setTimeout(done, 1500));
          await r.continue();
        };
        const url = (u) => u.pathname.endsWith('/design-system');
        await s.context.route(url, slow);
        await p.keyboard.press('Control+z');
        // Undo selects what it takes back; the person goes on with the title
        await until(async () => (await styleOf('a', 'color')) === 'rgb(46, 111, 64)', 'taken back in the frame');
        await pick('h1');
        await setTo('props-font-size', 40);
        await until(async () => (await accent()) === '#2e6f40', 'the shared colour as before');
        await p.waitForTimeout(400);
        await s.context.unroute(url, slow);
        same(await styleOf('h1', 'font-size'), '40px', 'the size typed meanwhile');
        await undo();
        same([await styleOf('h1', 'font-size'), await accent()], ['24px', '#2e6f40'], 'Undo takes back the size, not the shared colour');
        same([await styleOf('.cta', 'background-color'), await styleOf('a', 'color')], ['rgb(194, 65, 12)', 'rgb(46, 111, 64)'], 'the button has its own colour again, the link the shared one');
        for (let i = 0; i < 4 && (await styleOf('h1', 'font-size')) !== '24px'; i++) {
          await p.keyboard.press('Control+z');
          await p.waitForTimeout(400);
        }
        same(await styleOf('h1', 'font-size'), '24px', 'the size, undone');
        await leave();
        for (let i = 0; i < 4 && (await bytesOf('signin')) !== FRAMES.signin; i++) {
          await p.keyboard.press('Control+z');
          await p.waitForTimeout(700);
        }
        await until(async () => (await bytesOf('signin')) === FRAMES.signin, 'the first bytes');
        const d = await api('PUT', `/canvases/${cv}/design-system`, STYLES);
        yes(d.ok(), 'styles as before');
        await p.reload();
        await plane().waitFor();
        await p.locator('#kb-splash').waitFor({ state: 'detached' });
      });

      await s.step('what is done while a shared colour is being redone stays, whether it can be saved or not', async () => {
        const url = (u) => u.pathname.endsWith('/design-system');
        const colours = async () => [await styleOf('.cta', 'background-color'), await styleOf('a', 'color')];
        const [own, shared] = ['rgb(194, 65, 12)', 'rgb(46, 111, 64)'];
        for (const [saves, edits] of [[false, true], [false, false], [true, true]]) {
          const what = `${saves ? 'saved' : 'not saved'}, ${edits ? 'an edit meanwhile' : 'no edit'}`;
          await open('signin');
          await pick('.cta');
          await paint('props-background-color', '#C2410C');
          await t('change-all-button').click();
          await t('changed-all').waitFor();
          await undo();
          await until(async () => (await accent()) === '#2e6f40', 'the shared colour as before');
          await until(async () => (await colours()).join() === [own, shared].join(), 'the button has its own colour');
          await p.keyboard.press('Escape');
          await pick('h1');
          let asked = 0;
          let letGo;
          const held = new Promise((done) => (letGo = done));
          const slow = async (r) => {
            if (r.request().method() !== 'PUT') return r.continue();
            asked++;
            await held;
            await (saves ? r.continue() : r.abort());
          };
          await s.context.route(url, slow);
          await p.keyboard.press('Control+Shift+z');
          await until(async () => asked === 1, 'the save to be asked for');
          if (edits) await setTo('props-font-size', 40);
          letGo();
          if (saves) await until(async () => (await accent()) === '#c2410c', 'the shared colour, changed again');
          else await p.getByText('Could not save the shared style.').waitFor();
          await p.waitForTimeout(400);
          await s.context.unroute(url, slow);
          same(await colours(), saves ? [own, own] : [own, shared], `the button and the link: ${what}`);
          same(await accent(), saves ? '#c2410c' : '#2e6f40', `the shared colour: ${what}`);
          same(await styleOf('h1', 'font-size'), edits ? '40px' : '24px', `the size: ${what}`);
          if (!saves && !edits) {
            await p.keyboard.press('Control+Shift+z');
            await until(async () => (await accent()) === '#c2410c', 'done again on the next press');
            await until(async () => (await colours()).join() === [own, own].join(), 'the link follows');
          }
          await leave();
          // changed for all, the button is written as at first: the shared colour tells the two apart
          for (let i = 0; i < 5 && ((await bytesOf('signin')) !== FRAMES.signin || (await accent()) !== '#2e6f40'); i++) {
            await p.keyboard.press('Control+z');
            await p.waitForTimeout(700);
          }
          await until(async () => (await bytesOf('signin')) === FRAMES.signin, `the first bytes: ${what}`);
          same(await accent(), '#2e6f40', `the first shared colour: ${what}`);
          await p.getByText('Could not save the shared style.').waitFor({ state: 'detached' });
        }
      });

      await s.step('a shared colour somebody else changed is not undone unasked, nor half when it cannot be saved', async () => {
        const link = () => styleOf('a', 'color');
        const give = async (value) => {
          const was = await (await api('GET', `/canvases/${cv}/design-system`)).json();
          const tokens = was.tokens.map((x) => (x.name === '--color-accent' ? { ...x, value } : x));
          const r = await api('PUT', `/canvases/${cv}/design-system`, { ...STYLES, tokens });
          if (!r.ok()) throw new Error(`design system: ${r.status()}`);
        };
        await open('signin');
        await pick('.cta');
        await paint('props-background-color', '#C2410C');
        await t('change-all-button').click();
        await t('changed-all').waitFor();
        await give('#1d4ed8');
        await p.keyboard.press('Control+z');
        const ask = t('canvas-undo-ask');
        await ask.getByText('The shared style “Accent” was changed after your step').waitFor();
        same(await accent(), '#1d4ed8', 'their colour, before the answer');
        await ask.getByRole('button', { name: 'Undo anyway' }).click();
        await until(async () => (await accent()) === '#2e6f40', 'the colour from before the step');
        await until(async () => (await link()) === 'rgb(46, 111, 64)', 'the link as before');
        // the way back brings theirs
        await p.keyboard.press('Control+Shift+z');
        await until(async () => (await accent()) === '#1d4ed8', 'their colour again');
        await until(async () => (await link()) === 'rgb(29, 78, 216)', 'the link in their colour');
        // the server does not answer: nothing is undone, and the next press tries again
        const cut = (u) => /\/design-system$/.test(u.pathname);
        const drop = (r) => (r.request().method() === 'PUT' ? r.abort() : r.fallback());
        await s.context.route(cut, drop);
        await p.keyboard.press('Control+z');
        await p.getByText('Could not save the shared style.').waitFor();
        await until(async () => (await link()) === 'rgb(29, 78, 216)', 'the link unchanged');
        await s.context.unroute(cut, drop);
        await p.keyboard.press('Control+z');
        await until(async () => (await accent()) === '#2e6f40', 'the colour from before the step');
        await undo();
        // after another change the card is not about the last step any more
        await paint('props-background-color', '#C2410C');
        await t('change-all-button').click();
        await t('changed-all').waitFor();
        await setTo('props-height', 60);
        await t('changed-all').waitFor({ state: 'detached' });
        for (let i = 0; i < 2; i++) await undo();
        await undo();
        await until(async () => (await accent()) === '#2e6f40', 'the shared colour as before');
        await back('signin');
      });

      await s.step('layers: rename, move into a container, not into itself, hide, lock and group', async () => {
        await open('signin');
        await layers();
        same((await rows().allInnerTexts()).slice(0, 4), ['Screen', 'Chào mừng trở lại', 'Form', 'Email'], 'the rows');
        await row('Form').dblclick();
        await p.keyboard.press('Control+a');
        await p.keyboard.type('Khung ログイン');
        await p.keyboard.press('Enter');
        await until(async () => (await look((d) => d.querySelector('form').getAttribute('data-kb-name'))) === 'Khung ログイン', 'the name in the page');
        const drag = async (a, b, part, during) => {
          const [from, to] = [await row(a).boundingBox(), await row(b).boundingBox()];
          const x = from.x + 70;
          await p.mouse.move(x, from.y + from.height / 2);
          await p.mouse.down();
          for (let i = 1; i <= 10; i++) await p.mouse.move(x, from.y + from.height / 2 + ((to.y + to.height * part - from.y - from.height / 2) * i) / 10);
          await p.waitForTimeout(150);
          if (during) await during();
          await p.mouse.up();
        };
        await drag('Chào mừng', 'Khung', 0.5);
        await until(() => look((d) => d.querySelector('form').lastElementChild.localName === 'h1'), 'the title inside the form, last');
        await undo();
        const before = await text();
        await drag('Khung', 'Mật khẩu', 0.5, () => t('layer-refused').getByText('A container cannot go inside itself').waitFor());
        same(await text(), before, 'nothing moved');
        await drag('Đăng nhập', 'Mật khẩu', 0.1);
        await until(() => look((d) => d.querySelector('.cta').nextElementSibling?.type === 'password'), 'the button before the password');
        same(await chosen(), ['Đăng nhập'], 'it stays selected');
        await undo();
        // hidden in the design itself
        await row('Chào mừng').hover();
        await row('Chào mừng').getByTestId('layer-hide').click();
        await until(async () => (await styleOf('h1', 'display')) === 'none', 'the title hidden');
        await row('Đăng nhập').hover();
        await row('Đăng nhập').getByTestId('layer-lock').click();
        await until(() => look((d) => d.querySelector('.cta').hasAttribute('data-kb-locked')), 'the lock');
        await pick('.cta');
        await until(async () => (await chosen()).join() === 'Khung ログイン', 'a press on a locked part to take what holds it');
        await row('Email').click();
        await row('Mật khẩu').click({ modifiers: ['Control'] });
        const at = await rects(['[type=email]', '[type=password]']);
        await p.keyboard.press('Control+g');
        await until(() => look((d) => d.querySelectorAll('[data-kb-group] > input').length === 2), 'the group');
        same(await rects(['[type=email]', '[type=password]']), at, 'both where they were');
        await leave();
        await until(async () => /data-kb-hidden[\s\S]*data-kb-name="Khung ログイン"[\s\S]*data-kb-group[\s\S]*data-kb-locked/.test(await bytesOf('signin')), 'all of it kept');
        for (let i = 0; i < 4; i++) {
          await p.keyboard.press('Control+z');
          await p.waitForTimeout(150);
        }
        await until(async () => (await bytesOf('signin')) === FRAMES.signin, 'the first bytes');
      });

      await s.step('a block pasted into another frame looks the same there, and changes nothing else', async () => {
        await open('signin');
        const LOOK = ['background-color', 'color', 'font-size', 'font-weight', 'height', 'border-top-left-radius', 'font-family'];
        const lookOf = (q) => Promise.all(LOOK.map((x) => styleOf(q, x)));
        const want = await lookOf('.cta');
        await layers();
        await row('Form').click();
        await p.keyboard.press('Control+c');
        await open('free');
        const others = await rects(['h1', '#a', '#b']);
        await p.keyboard.press('Control+v');
        await until(() => look((d) => !!d.querySelector('form button')), 'the form');
        same(await lookOf('form button'), want, 'the button in the other frame');
        same(await rects(['h1', '#a', '#b']), others, 'what was there');
        // pasted again it goes beside the first, not into it
        await p.keyboard.press('Control+v');
        await until(() => look((d) => d.querySelectorAll('body > form').length === 2), 'the second');
        await undo();
        await undo();
        await pick('#b');
        await p.keyboard.press('Control+x');
        await until(() => look((d) => !d.querySelector('#b')), 'cut');
        await p.keyboard.press('Control+v');
        await until(() => look((d) => !!d.querySelector('#b')), 'put back');
        await undo();
        await undo();
        await back('free');
      });

      await s.step('what was copied last is what Paste brings; a free part is not put on top of its copy', async () => {
        await open('free');
        const first = await text();
        await pick('#a');
        await p.keyboard.press('Control+c');
        await p.keyboard.press('Control+v');
        await until(() => look((d) => d.querySelectorAll('.box').length === 4), 'a copy');
        await p.keyboard.press('Control+v');
        await until(() => look((d) => d.querySelectorAll('.box').length === 5), 'two copies');
        const spots = await look((d) => [...d.querySelectorAll('.box')].map((x) => { const b = x.getBoundingClientRect(); return `${Math.round(b.x)} ${Math.round(b.y)}`; }));
        same(new Set(spots).size, 5, 'five places');
        await undo();
        await undo();
        await leave();
        await label('rules').click();
        await p.keyboard.press('Control+c');
        await open('free');
        await p.keyboard.press('Control+v');
        await p.waitForTimeout(500);
        same(await text(), first, 'the part copied before the frame stays out');
        await leave();
        const o = await plane().boundingBox();
        await p.keyboard.press('Escape');
        await p.mouse.click(o.x + o.width / 2, o.y + o.height - 90, { button: 'right' });
        await t('canvas-menu-paste').waitFor();
        await t('canvas-menu-all').click();
        await until(async () => (await plane().locator('[data-handle="se"]').count()) === Object.keys(FRAMES).length, 'every frame selected');
        await p.keyboard.press('Escape');
        same(await bytesOf('free'), FRAMES.free, 'the page');
      });

      await s.step('keys act on the parts inside a frame, and on the plane outside; what cannot be done says why', async () => {
        const places = async () => (await (await api('GET', `/canvases/${cv}`)).json()).doc.boards.map((b) => [b.id, b.x, b.y]);
        const was = await places();
        await open('free');
        const first = await text();
        for (const k of ['Delete', 'Backspace', 'Control+d', 'Control+x', 'ArrowRight']) await p.keyboard.press(k);
        same(await text(), first, 'nothing is selected, so nothing goes');
        await pick('#a');
        for (const [k, done] of [
          ['Control+d', (d) => d.querySelectorAll('.box').length === 4],
          ['ArrowRight', (d) => d.querySelector('#a').getBoundingClientRect().x === 25],
          [']', (d) => d.body.lastElementChild.id === 'a' || Number(d.defaultView.getComputedStyle(d.querySelector('#a')).zIndex) > 0],
          ['Control+Shift+h', (d) => !d.querySelector('#a').getClientRects().length],
          ['Control+Shift+l', (d) => d.querySelector('#a').hasAttribute('data-kb-locked')],
          ['Delete', (d) => !d.querySelector('#a')],
        ]) {
          await p.keyboard.press(k);
          await until(() => look(done), k);
          await undo();
          same(await text(), first, `${k}, undone`);
          await pick('h1');
          await pick('#a');
        }
        await pick('#a', { button: 'right' });
        const item = (name) => t('frame-part-menu').getByRole('menuitem', { name });
        same(await item(/^Ungroup/).getAttribute('aria-disabled'), 'true', 'Ungroup');
        await item(/^Ungroup/).hover();
        await p.getByText('Select a group first').waitFor();
        await item(/^Bring to front/).waitFor();
        await p.keyboard.press('Escape');
        await layers();
        await pick('#a');
        await p.keyboard.press('Control+a');
        await until(async () => (await chosen()).length === 4, 'all of the frame');
        await leave();
        same(await places(), was, 'no frame moved');
        // outside, the same keys are the plane's
        await p.keyboard.press('ArrowRight');
        await until(async () => JSON.stringify(await places()) !== JSON.stringify(was), 'the frame moved');
        await p.keyboard.press('Control+z');
        await until(async () => JSON.stringify(await places()) === JSON.stringify(was), 'and back');
        await p.keyboard.press('?');
        await t('canvas-keys').getByText('Hide / Lock').waitFor();
        await t('canvas-keys-close').click();
        await t('canvas-keys').waitFor({ state: 'detached' });
        same(await bytesOf('free'), FRAMES.free, 'the page');
      });

      await s.step('a value the frame overrides is said, and "Use my value" makes it win', async () => {
        await open('rules');
        await pick('#p1');
        await paint('props-color', '#0000FF');
        await t('value-lost').getByText('This frame’s own style overrides this.').waitFor();
        same(await styleOf('#p1', 'color'), 'rgb(170, 51, 51)', 'not yet');
        await t('value-lost').getByRole('button', { name: 'Use my value' }).click();
        await until(async () => (await styleOf('#p1', 'color')) === 'rgb(0, 0, 255)', 'the value');
        same(await styleOf('#p2', 'color'), 'rgb(170, 51, 51)', 'the other one');
        await t('value-lost').getByRole('button', { name: 'Undo' }).click();
        await until(async () => (await styleOf('#p1', 'color')) === 'rgb(170, 51, 51)', 'as before');
        // what cannot be read as a number is refused, and says what to type
        await t('props-height').fill('abc');
        await t('props-height').press('Enter');
        await p.getByText('Type a number, such as 46.').waitFor();
        await p.keyboard.press('Escape');
        await leave();
        await p.keyboard.press('Control+z');
        await until(async () => (await bytesOf('rules')) === FRAMES.rules, 'the first bytes');
      });

      await s.step('a turned box, a border on two sides and an icon in the words’ colour show and take what is typed', async () => {
        const undone = async (before) => {
          for (let i = 0; i < 4 && (await text()) !== before; i++) {
            await p.keyboard.press('Control+z');
            await p.waitForTimeout(250);
          }
          same(await text(), before, 'as before');
        };
        await open('odd');
        const first = await text();
        await pick('#turned');
        same([await t('props-width').inputValue(), await t('props-height').inputValue()], ['160', '48'], 'its own size');
        same(await t('props-background-color').innerText(), '#40BF40 · 50%', 'the colour lets half through');
        await setTo('props-height', 80);
        same([await t('props-width').inputValue(), await t('props-height').inputValue()], ['160', '80'], 'what was typed');
        await undone(first);

        await pick('#sides');
        same(await t('props-border-width').getAttribute('placeholder'), 'Mixed', 'two widths');
        await setTo('props-border-width', 8);
        const edges = () => look((d) => { const c = d.defaultView.getComputedStyle(d.querySelector('#sides')); return ['top', 'right', 'bottom', 'left'].map((e) => c.getPropertyValue(`border-${e}-width`)); });
        same(await edges(), ['8px', '0px', '0px', '8px'], 'only the sides that have one');
        await undone(first);

        await pick('#send svg', { key: 'Control' });
        same(await t('props-icon-colour').innerText(), '#FFFFFF', 'the colour it is seen in');
        await paint('props-icon-colour', '#FF0000');
        await until(async () => (await styleOf('#send circle', 'fill')) === 'rgb(255, 0, 0)', 'the icon to be red');
        same(await styleOf('#send', 'color'), 'rgb(255, 255, 255)', 'the words');
        await undone(first);

        await p.keyboard.press('Escape');
        await t('props-words').fill('');
        await t('props-words').fill('Gửi nữa');
        await t('props-words').press('Enter');
        await until(async () => (await text()).includes('</svg> Gửi nữa</button>'), 'the room beside the icon to stay');
        same(await t('props-words').inputValue(), 'Gửi nữa', 'the field after Enter');
        await leave();
        await until(async () => (await bytesOf('odd')).includes('Gửi nữa'), 'it to be saved');
        await open('odd');
        await undone(first);
        await leave();
        await until(async () => (await bytesOf('odd')) === FRAMES.odd, 'the first bytes, without a body tag');
      });

      await s.step('a size of a shared text style leaves its font and weight; In line keeps the size a box was given', async () => {
        await open('type');
        const first = await text();
        await pick('h2');
        const big = () => Promise.all(['font-family', 'font-weight', 'line-height'].map((x) => styleOf('h2', x)));
        same(await big(), ['Georgia, serif', '700', '39.6px'], 'the title');
        await setTo('props-font-size', 30);
        same(await styleOf('h2', 'font-size'), '30px', 'its size');
        await t('change-all-button').click();
        await t('changed-all').waitFor();
        const now = (await (await api('GET', `/canvases/${cv}/design-system`)).json()).tokens.find((x) => x.name === '--type-big').value;
        same(now, '700 30px/1.8 Georgia, serif', 'the shared style');
        same((await big()).slice(0, 2), ['Georgia, serif', '700'], 'font and weight');
        same([await styleOf('h2 + h2', 'font-size'), await styleOf('h2 + h2', 'font-weight')], ['30px', '700'], 'the other title');
        await t('changed-all').getByRole('button', { name: 'Undo' }).click();
        await until(async () => (await styleOf('h2 + h2', 'font-size')) === '22px', 'the other title as before');
        await until(async () => (await styleOf('h2', 'font-size')) === '30px', 'the size typed before, one step back');
        await undo();
        same(await text(), first, 'as before');
        await until(async () => (await (await api('GET', `/canvases/${cv}/design-system`)).json()).tokens.find((x) => x.name === '--type-big').value.startsWith('700 22px'), 'the shared style as before');
        // the first words of a button that had only an icon
        for (const bare of ['#bare', '#bare2']) {
          await pick(bare);
          await p.keyboard.press('Escape'); // from the icon to the button
          await t('props-words').waitFor();
          await t('props-words').click();
          await p.keyboard.type('Nam', { delay: 40 });
          await p.keyboard.press('Enter');
          await until(() => look((d, sel) => d.querySelector(sel).textContent.trim() === 'Nam', bare), 'each letter once');
          same(await t('props-words').inputValue(), 'Nam', 'the field');
          for (let i = 0; i < 5 && (await text()) !== first; i++) {
            await p.keyboard.press('Control+z');
            await p.waitForTimeout(250);
          }
          same(await text(), first, 'the icon alone again');
        }
        // a shared size is offered from every field it stands in, for all that use it
        for (const [part, field] of [['#pad', 'props-padding-top'], ['#gap', 'props-gap']]) {
          await pick(`${part} i`);
          await p.keyboard.press('Escape');
          await setTo(field, 30);
          await t('change-all').getByText('2 elements use the shared style “Space”').waitFor();
          await undo();
          same(await text(), first, `${field}, undone`);
        }
        // words that are emptied stay the ones the field is about
        await pick('#two');
        await p.keyboard.press('Escape'); // from one of its words to the button
        await t('props-words').click();
        await p.keyboard.press('Control+a');
        await p.keyboard.press('Backspace');
        await until(() => look((d) => d.querySelector('#two').textContent === 'Phụ'), 'the first words gone');
        await p.keyboard.type('Mới', { delay: 40 });
        await until(() => look((d) => [...d.querySelectorAll('#two span')].map((x) => x.textContent).join('|') === 'Mới|Phụ'), 'the new words where the old were');
        for (let i = 0; i < 5 && (await text()) !== first; i++) {
          await p.keyboard.press('Control+z');
          await p.waitForTimeout(250);
        }
        same(await text(), first, 'the words as before');
        await pick('#chip');
        const size = async () => (await rects(['#chip']))[0].slice(2);
        await p.getByRole('button', { name: 'Move freely' }).click();
        await until(async () => (await styleOf('#chip', 'position')) === 'absolute', 'freely');
        await p.getByRole('button', { name: 'In line' }).click();
        await until(async () => (await styleOf('#chip', 'position')) !== 'absolute', 'in line');
        same(await size(), [120, 30], 'its size');
        await undo();
        await undo();
        // the name of a layer deep down is there to read
        await layers();
        // a closed container opens when a row rests on its middle, also when it came in over the edge
        const closed = await rows().count();
        const from = await row('Dòng cuối').boundingBox();
        const over = await rows().filter({ hasText: 'Container' }).nth(1).boundingBox();
        await p.mouse.move(from.x + 60, from.y + from.height / 2);
        await p.mouse.down();
        await p.mouse.move(over.x + 60, over.y + over.height - 2, { steps: 6 });
        await p.mouse.move(over.x + 60, over.y + over.height / 2, { steps: 2 });
        await until(async () => (await rows().count()) > closed, 'the container to open');
        await p.keyboard.press('Escape');
        await p.mouse.up();
        same(await text(), first, 'nothing moved');
        await pick('.deep b', { key: 'Control' });
        const deep = row('Đáy sâu');
        await deep.waitFor();
        const name = await deep.getByText('Đáy sâu').boundingBox();
        yes(name.width > 30, `the name has ${name.width} px`);
        await pick('h2'); // Escape would climb out one level at a time
        await back('type');
      });

      await s.step('a frame at the edge opens with the panel closed before; words of a frame that draws itself ask first', async () => {
        for (const name of ['type', 'drawn']) {
          await plane().focus();
          await p.keyboard.press('0');
          await p.waitForTimeout(400);
          await p.keyboard.press('Escape');
          const o = await plane().locator(`[data-item="${idOf[name]}"] iframe`).first().boundingBox();
          await p.mouse.dblclick(o.x + o.width / 2, o.y + o.height * 0.8);
          await p.locator('[data-testid="frame-editor"][data-ready]').waitFor();
          await p.getByText('Zooming in').waitFor({ state: 'detached' });
          if (name === 'type') await leave();
        }
        await pick('button');
        // typed without a pause: the question comes after the last letter, and the space does not answer it
        const typed = async () => {
          await t('props-words').click();
          await p.keyboard.press('Control+a');
          await p.keyboard.type('Bấm nữa đi', { delay: 30 });
          await p.keyboard.press('Enter');
          await t('frame-edit-ask').waitFor();
        };
        await typed();
        await t('frame-edit-ask').getByRole('button', { name: 'Cancel' }).click();
        await t('frame-edit-ask').waitFor({ state: 'detached' });
        same(await bytesOf('drawn'), FRAMES.drawn, 'nothing written');
        await typed();
        await t('frame-edit-ask').getByRole('button', { name: 'Edit' }).click();
        await until(async () => (await styleOf('button', 'width')) === '120px' && (await text()).includes('Bấm nữa đi'), 'all the words');
        for (let i = 0; i < 4 && (await text()).includes('nữa'); i++) {
          await p.keyboard.press('Control+z');
          await p.waitForTimeout(400);
        }
        await leave();
        for (let i = 0; i < 4 && (await bytesOf('drawn')) !== FRAMES.drawn; i++) {
          await p.keyboard.press('Control+z');
          await p.waitForTimeout(700);
        }
        await until(async () => (await bytesOf('drawn')) === FRAMES.drawn, 'the first bytes');
      });

      await s.step('a colour of a part the frame draws itself asks nothing, and the part still answers', async () => {
        await open('drawn');
        await pick('button');
        await paint('props-background-color', '#FF0000');
        same(await t('frame-edit-ask').count(), 0, 'no question');
        await leave();
        await until(async () => {
          const f = await (await plane().locator(`[data-item="${idOf.drawn}"] iframe`).first().elementHandle()).contentFrame();
          return f.evaluate(() => {
            const b = document.querySelector('button');
            if (getComputedStyle(b).backgroundColor !== 'rgb(255, 0, 0)') return false;
            b.click();
            return /Bấm [1-9]/.test(b.textContent);
          });
        }, 'the red button that counts');
        same((await bytesOf('drawn')).includes('<script>'), true, 'its drawing is still in the page');
      });

      await s.step('somebody else has the frame: the panel changes nothing and says who', async () => {
        await open('reset');
        await pick('.cta');
        await t('props-height').waitFor();
        await p.waitForTimeout(300);
        const was = await text();
        await p.route('**/lock', (r) => r.fulfill({ status: 423, contentType: 'application/json', body: JSON.stringify({ detail: { code: 'locked', holder: 'Ada' } }) }));
        await t('props-height').fill('70');
        await t('props-height').press('Enter');
        await p.getByText(/is editing this frame/).first().waitFor();
        same(await text(), was, 'nothing changed');
        await p.unroute('**/lock');
        await leave();
        same(await bytesOf('reset'), FRAMES.reset, 'the page');
      });

      await s.step('a shared colour being typed shows in a frame before it is saved, and only the board can show it', async () => {
        if (await frame().count()) await leave();
        await plane().focus();
        await p.keyboard.press('0');
        await label('reset').click();
        await p.keyboard.press('2');
        const served = async () => (await (await plane().locator(`[data-item="${idOf.reset}"] iframe`).first().elementHandle()).contentFrame());
        const seen = async () => (await served()).evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--color-accent').trim().toLowerCase());
        const was = await accent();
        await until(async () => (await seen()) === was, 'the frame with the saved colour');
        if (!(await t('ds-toggle-raw-tokens').isVisible())) await t('canvas-tab-design-system').click();
        await t('ds-toggle-raw-tokens').click();
        // the save waits, so that only the preview can change what the frame shows
        let send;
        const held = new Promise((done) => (send = done));
        const url = (u) => u.pathname.endsWith('/design-system');
        const hold = async (r) => {
          if (r.request().method() === 'PUT') await held;
          await r.continue();
        };
        await s.context.route(url, hold);
        try {
          await t('ds-token-value---color-accent').fill('#7a1fa2');
          await until(async () => (await seen()) === '#7a1fa2', 'the preview in the frame');
          same(await accent(), was, 'nothing saved yet');
          // the frame's own page is not the board: what it sends itself is not taken
          await (await served()).evaluate(() => window.postMessage({ type: 'kb-ds-tokens', tokens: { '--color-accent': '#000000' } }, window.location.origin));
          await p.waitForTimeout(400);
          same(await seen(), '#7a1fa2', 'a message that is not from the board');
        } finally {
          send();
          await s.context.unroute(url, hold);
        }
        await until(async () => (await accent()) === '#7a1fa2', 'saved');
        await t('ds-token-value---color-accent').fill(was);
        await until(async () => (await accent()) === was, 'the colour as before');
        await t('canvas-tab-properties').click();
      });

      await s.step('every width: the panel, the picker, the menu and the layers are whole, nothing scrolls sideways', async () => {
        const size = p.viewportSize();
        try {
          for (const [w, h] of [[1920, 1080], [1440, 900], [1280, 800], [1100, 700], [820, 1180], [768, 1024]]) {
            await p.setViewportSize({ width: w, height: h });
            await p.waitForTimeout(250);
            await open('signin');
            await pick('.cta');
            // a narrow window keeps the panel shut until it is asked for
            if (!(await t('props-element').count())) {
              yes(w < 900, `the panel did not open by itself at ${w}`);
              await t('canvas-right-show').click();
            }
            await t('props-element').waitFor();
            await p.waitForTimeout(400);
            const whole = async (id) => {
              const b = await t(id).boundingBox();
              yes(b.x >= 0 && b.y >= 0 && b.x + b.width <= w + 1 && b.y + b.height <= h + 1, `${id} at ${w}: ${JSON.stringify(b)}`);
            };
            await whole('canvas-right');
            const out = await t('canvas-right').evaluate((e) => {
              const r = e.getBoundingClientRect();
              return [...e.querySelectorAll('button, input, select')].filter((x) => { const b = x.getBoundingClientRect(); return b.width && (b.right > r.right || b.left < r.left); }).map((x) => x.outerHTML.slice(0, 80));
            });
            same(out, [], `cut off at ${w}`);
            await t('props-background-color').click();
            await t('colour-picker').waitFor();
            await p.waitForTimeout(200);
            await whole('colour-picker');
            await p.keyboard.press('Escape');
            await pick('.cta', { button: 'right' });
            await t('frame-part-menu').waitFor();
            await p.waitForTimeout(200);
            await whole('frame-part-menu');
            await p.keyboard.press('Escape');
            await layers();
            await until(async () => (await chosen())[0] === 'Đăng nhập', 'the row of what is selected');
            // the list does not lie on the frame it is about
            const [list, f] = [await t('canvas-layers-tree').boundingBox(), await copy().boundingBox()];
            yes(f.x >= list.x + list.width, `the list covers the frame at ${w}`);
            same(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `no sideways scroll at ${w}`);
            await leave();
          }
        } finally {
          await p.setViewportSize(size);
        }
        same(await bytesOf('signin'), FRAMES.signin, 'looking changes nothing');
      });
    } finally {
      fs.rmSync(folder, { recursive: true, force: true });
    }
  },
};
