import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ensureProject, createTicket } from '../lib/ui.mjs';

// Links between frames: an element gets "When clicked, go to a frame" in the editor, the plane draws it, Present
// follows it (also to another page, with Back), a link to a deleted frame says so and the frame can be brought back,
// and the link is still there after a reload, in the download and after an AI wrote the frame again.
const page = (body) => `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;padding:24px;font:16px sans-serif}
button,a{display:block;margin:16px 0;padding:12px 20px;font:inherit}</style></head><body>${body}</body></html>`;
const FRAMES = {
  home: page('<h1>Home</h1>\n<button id="go">Sign in</button>\n<a id="help" href="#">Help</a>'),
  next: page('<h1>Signed in</h1>'),
  third: page('<h1>Help pages</h1>'),
};
const SECOND = 'p_0f10f10f';

export default {
  name: 'Canvas: links between frames and Present',
  async run(s) {
    const p = s.page;
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-links-'));
    for (const [name, text] of Object.entries(FRAMES)) {
      fs.mkdirSync(path.join(folder, name));
      fs.writeFileSync(path.join(folder, name, 'index.html'), text);
    }
    let cv = '';
    const idOf = {};
    const until = async (fn, what, ms = 8000) => {
      const t0 = Date.now();
      for (;;) {
        if (await fn().catch(() => false)) return;
        if (Date.now() - t0 > ms) throw new Error(`timed out waiting for: ${what}`);
        await p.waitForTimeout(80);
      }
    };
    const api = (method, url, data) => p.request.fetch(new URL(url, s.server.base).href, { method, headers: { 'X-Actor': 'user' }, data });
    const canvas = async () => (await api('GET', `/canvases/${cv}`)).json();
    const bytesOf = async (name) => {
      const b = (await canvas()).doc.boards.find((x) => x.id === idOf[name]);
      return (await api('GET', `/canvases/${cv}/boards/${b.id}/r/${b.content.rev}/${b.content.entry}`)).text();
    };
    const mcpWrite = async (args) => {
      const r = await p.request.fetch(new URL('/mcp/', s.server.base).href, {
        method: 'POST',
        headers: { accept: 'application/json, text/event-stream', 'content-type': 'application/json' },
        data: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'docs_write', arguments: args } },
      });
      const text = await r.text();
      if (!r.ok() || /"isError":\s*true/.test(text)) throw new Error(`MCP ${args.action}: ${r.status()} ${text.slice(0, 300)}`);
      return text;
    };
    const plane = () => p.getByTestId('canvas-plane');
    const copy = () => p.getByTestId('board-edit-copy');
    const label = (name) => plane().locator('[data-frame-name]').filter({ has: p.locator('[data-cut]').filter({ hasText: new RegExp(`^${name}$`) }) }).first();
    const goTo = async (name) => {
      await plane().focus();
      await p.keyboard.press('0');
      await label(name).click();
      await p.keyboard.press('2');
    };
    const openFrame = async (name) => {
      await goTo(name);
      await p.keyboard.press('Enter');
      await p.locator('[data-testid="frame-editor"][data-ready]').waitFor();
      let was = '';
      await until(async () => { const b = JSON.stringify(await copy().first().boundingBox()); const still = b === was; was = b; return still && (await copy().count()) === 1; }, `${name} is open`);
    };
    const leaveFrame = async () => {
      await p.getByTestId('canvas-all-frames').click();
      await p.getByTestId('frame-editor').waitFor({ state: 'detached' });
    };
    // one click on a part of the open frame selects it; the Properties tab opens with it
    const pick = async (sel) => {
      const o = await copy().boundingBox();
      const r = await copy().evaluate((f, q) => {
        const b = f.contentDocument.querySelector(q).getBoundingClientRect();
        return { x: b.x + b.width / 2, y: b.y + b.height / 2, wide: f.clientWidth };
      }, sel);
      const k = o.width / r.wide;
      await p.mouse.click(o.x + r.x * k, o.y + r.y * k);
      await p.getByTestId('props-link-to').waitFor();
    };
    const linkTo = async (name) => {
      await p.getByTestId('props-link-to').click();
      await p.getByTestId(`link-to-${idOf[name]}`).click();
    };
    const show = async () => {
      let [n, since] = [s.pending, Date.now()];
      await until(async () => { if (s.pending !== n) [n, since] = [s.pending, Date.now()]; return n === 0 || Date.now() - since > 2000; }, 'every request is answered');
      await p.goto(new URL(`/?canvas=${cv}`, s.server.base).href);
      await plane().waitFor({ timeout: 20000 });
      await p.locator('#kb-splash').waitFor({ state: 'detached', timeout: 20000 });
      await label('home').waitFor();
    };
    const present = () => p.getByTestId('canvas-present');
    const inFrame = (sel) => present().getByTestId('present-board').locator('iframe').contentFrame().locator(sel);
    const named = async (name) => { await present().getByTestId('present-bar').getByTitle(name, { exact: true }).waitFor(); };
    const presentFrom = async (name) => {
      await goTo(name);
      await p.keyboard.press('p');
      await named(name);
      await inFrame('h1').waitFor();
    };
    const closePresent = async () => {
      await present().getByTestId('present-exit').click();
      await present().waitFor({ state: 'detached' });
    };
    // A board's page is fetched once before it is drawn and is text/html, which the session would turn into a 404.
    await s.context.route((u) => /\/canvases\/[^/]+\/boards\/[^/]+\/r\//.test(u.pathname), (r) => r.continue());
    try {
      await s.step('set up: three frames an AI made, one of them on a second page', async () => {
        await ensureProject(s);
        await createTicket(s, { title: 'Flow' });
        const out = await mcpWrite({ action: 'canvas_create', owner_kind: 'ticket', owner_id: 'ALP-1', title: 'Flow', path: folder });
        cv = /cv_[0-9a-f]{8}/.exec(out)[0];
        const now = await canvas();
        for (const b of now.doc.boards) idOf[b.name] = b.id;
        const boards = now.doc.boards.map((b, i) => ({ ...b, x: i * 440, y: 0, w: 360, h: 440, ...(b.name === 'third' ? { page: SECOND, x: 0 } : {}) }));
        const q = await api('PATCH', `/canvases/${cv}`, { base_rev: now.rev, upsert: { pages: [{ id: SECOND, name: 'Second' }], boards } });
        if (!q.ok()) throw new Error('layout: ' + (await q.text()));
        await show();
      });
      await s.step('editor: "When clicked" links a button to a frame and a link to one on another page', async () => {
        await openFrame('home');
        await pick('#go');
        await p.getByTestId('props-link-to').getByText('Do nothing').waitFor();
        // the list: "Do nothing" is the current choice, the frame you are in comes after its page's others
        await p.getByTestId('props-link-to').click();
        const rows = p.getByTestId('link-menu').locator('[role^="menuitem"]');
        await p.getByTestId('link-none').and(p.locator('[aria-checked="true"]')).waitFor();
        const names = (await rows.allInnerTexts()).map((t) => t.trim());
        if (names[0] !== 'Do nothing' || names[1] !== 'next' || names[2] !== 'home (this frame)')
          throw new Error(`the list is in the wrong order: ${names.join(' | ')}`);
        await p.keyboard.press('Escape');
        await linkTo('next');
        await p.getByTestId('props-link-to').getByText('next', { exact: true }).waitFor();
        await p.getByTestId('props-link').getByText('Works in Present.').waitFor();
        await pick('#help');
        await linkTo('third');
        await p.getByTestId('props-link-to').getByText(/Second/).waitFor();
        // on the plane: where the picked element goes is written under the frame, the other linked one has a mark
        await plane().getByTestId('canvas-link-pill').getByText(/^Goes to .*third/).waitFor();
        await plane().getByTestId('canvas-link-badge').and(p.getByLabel('Goes to next')).waitFor();
        await pick('#go');
        await plane().getByTestId('canvas-link-arrow').waitFor();
        await leaveFrame();
        await until(async () => {
          const html = await bytesOf('home');
          return html.includes(`data-kb-link="${idOf.next}"`) && html.includes(`data-kb-link="${idOf.third}"`);
        }, 'both links are saved');
      });
      await s.step('Present follows a link, Backspace and Back come back, Escape returns to the editor', async () => {
        await presentFrom('home');
        await inFrame('#go').click();
        await named('next');
        await p.keyboard.press('Backspace');
        await named('home');
        await inFrame('#help').click();
        await named('third');
        const said = present().getByTestId('present-message');
        await said.getByText('Went to “third” on the page Second.').waitFor();
        await said.getByRole('button', { name: 'Back' }).click();
        await named('home');
        await p.keyboard.press('Escape');
        await present().waitFor({ state: 'detached' });
        await plane().waitFor();
      });
      await s.step('Present from inside an open frame: the frame is where it was when Present closes', async () => {
        await openFrame('home');
        await pick('#go');
        // a tab the person chose stays open whatever room there is, also while the editor is not drawn
        await p.getByTestId('canvas-tab-properties').click();
        const seen = async () => `${await p.getByTestId('canvas-zoom').innerText()} ${JSON.stringify(await copy().first().boundingBox())}`;
        let was = '';
        await until(async () => { const b = await seen(); const still = b === was; was = b; return still; }, 'the panel is open');
        await p.getByTestId('canvas-present-btn').click();
        await named('home');
        await inFrame('h1').waitFor();
        await closePresent();
        await copy().first().waitFor();
        await p.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
        const now = await seen();
        if (now !== was) throw new Error(`the plane moved while Present was open: ${was} -> ${now}`);
        // also one the person has moved partly under the panel stays where they put it
        const open = await copy().first().boundingBox();
        await p.mouse.move(open.x + open.width / 2, open.y - 60);
        await p.mouse.wheel(-320, 0);
        await until(async () => { const b = await seen(); const still = b === was; was = b; return still && b !== now; }, 'the plane was moved');
        await p.getByTestId('canvas-present-btn').click();
        await named('home');
        await inFrame('h1').waitFor();
        await closePresent();
        await copy().first().waitFor();
        await p.waitForTimeout(800);
        const after = await seen();
        if (after !== was) throw new Error(`the plane moved on the way back: ${was} -> ${after}`);
        await leaveFrame();
      });
      await s.step('the menus of the bar open beside their buttons and nothing scrolls away', async () => {
        await presentFrom('home');
        for (const [button, menu] of [['present-comment', 'present-menu-comment'], ['present-size', 'present-menu-size']]) {
          if (!(await present().getByTestId(button).count())) continue;
          await present().getByTestId(button).click();
          const list = p.getByTestId(menu);
          await list.waitFor();
          const [at, box] = [await present().getByTestId(button).boundingBox(), await list.boundingBox()];
          const moved = await present().evaluate((el) => el.scrollTop);
          if (moved !== 0) throw new Error(`${menu}: the view scrolled by ${moved}`);
          if (Math.abs(box.y + box.height - at.y) > 40) throw new Error(`${menu}: not beside its button (${box.y + box.height} and ${at.y})`);
          await p.keyboard.press('Escape');
          await list.waitFor({ state: 'detached' });
        }
        await closePresent();
      });
      await s.step('a very long frame name leaves the page button its words', async () => {
        const rename = async (name) => {
          const now = await canvas();
          const boards = now.doc.boards.map((b) => (b.id === idOf.home ? { ...b, name } : b));
          const q = await api('PATCH', `/canvases/${cv}`, { base_rev: now.rev, upsert: { boards } });
          if (!q.ok()) throw new Error('rename: ' + (await q.text()));
        };
        const long = 'home '.repeat(24).trim();
        await rename(long);
        await p.setViewportSize({ width: 768, height: 900 });
        await p.goto(new URL(`/?canvas=${cv}`, s.server.base).href);
        await p.locator('#kb-splash').waitFor({ state: 'detached', timeout: 20000 });
        await p.getByTestId('canvas-present-btn').click();
        await named(long);
        const cut = await present().getByTestId('present-page').locator('span').evaluate((el) => el.scrollWidth - el.clientWidth);
        if (cut > 0) throw new Error(`the page name is cut by ${cut}px`);
        await closePresent();
        await p.setViewportSize({ width: 1440, height: 900 });
        await rename('home');
      });
      await s.step('a reload and the download keep the links', async () => {
        await show();
        const file = await api('GET', `/canvases/${cv}/download?board_id=${idOf.home}`);
        if (!file.ok()) throw new Error('download: ' + file.status());
        let text = (await file.body()).toString('utf8');
        if (!text.includes('<h1>')) text = await bytesOf('home');
        if (!text.includes(`data-kb-link="${idOf.next}"`)) throw new Error('the link is not in the download');
        await presentFrom('home');
        await inFrame('#go').click();
        await named('next');
        await closePresent();
      });
      await s.step('an AI that writes the frame again with the attribute keeps the link', async () => {
        const b = (await canvas()).doc.boards.find((x) => x.id === idOf.home);
        const again = fs.mkdtempSync(path.join(folder, 'again-'));
        fs.writeFileSync(path.join(again, b.content.entry), (await bytesOf('home')).replace('<h1>Home</h1>', '<h1>Welcome home</h1>'));
        await mcpWrite({ action: 'canvas_update', canvas_id: cv, board_id: idOf.home, path: again });
        await show();
        await presentFrom('home');
        await inFrame('h1').filter({ hasText: 'Welcome home' }).waitFor();
        await inFrame('#go').click();
        await named('next');
        await closePresent();
      });
      await s.step('a link to a deleted frame says so in Present and in the editor, where it can be brought back', async () => {
        const now = await canvas();
        const q = await api('PATCH', `/canvases/${cv}`, { base_rev: now.rev, remove: [idOf.next] });
        if (!q.ok()) throw new Error('delete: ' + (await q.text()));
        await show();
        await presentFrom('home');
        await inFrame('#go').click();
        const warn = present().getByTestId('present-warning');
        await warn.getByText(/This link goes nowhere: the frame “next” was deleted by /).waitFor();
        await p.keyboard.press('Escape');
        await warn.waitFor({ state: 'detached' });
        await named('home');
        await closePresent();
        await openFrame('home');
        await pick('#go');
        await p.getByTestId('props-link-to').getByText('Frame was deleted').waitFor();
        await p.getByTestId('props-link-back').click();
        await p.getByTestId('props-link-to').getByText('next', { exact: true }).waitFor();
        await leaveFrame();
        await presentFrom('home');
        await inFrame('#go').click();
        await named('next');
        await closePresent();
      });
      await s.step('on a phone the links still work, with Back', async () => {
        const b = (await canvas()).doc.boards.find((x) => x.id === idOf.next);
        const dead = fs.mkdtempSync(path.join(folder, 'dead-'));
        const html = (await bytesOf('next')).replace('</body>', '<button id="nowhere" data-kb-link="zzgone">Nowhere</button></body>');
        fs.writeFileSync(path.join(dead, b.content.entry), html);
        await mcpWrite({ action: 'canvas_update', canvas_id: cv, board_id: idOf.next, path: dead });
        await p.setViewportSize({ width: 390, height: 844 });
        await p.goto(new URL(`/?canvas=${cv}`, s.server.base).href);
        await p.locator('#kb-splash').waitFor({ state: 'detached', timeout: 20000 });
        const line = present().getByText(/Read only on a phone\./);
        await line.waitFor();
        // the name stands right over the frame and the line right under it, as the phone board draws them
        await until(async () => {
          const frame = await present().getByTestId('present-board').boundingBox();
          const name = await present().getByTestId('present-position').boundingBox();
          const under = await line.boundingBox();
          const gap = (above, below) => below.y - (above.y + above.height);
          return gap(name, frame) >= 0 && gap(name, frame) < 24 && gap(frame, under) >= 0 && gap(frame, under) < 32;
        }, 'the name and the read only line hug the frame');
        await inFrame('#go').click();
        await present().getByText('next', { exact: true }).first().waitFor();
        // the way back stays on the screen, so a warning has to stand above it, not under it
        await inFrame('#nowhere').click();
        const warn = present().getByTestId('present-warning');
        await until(async () => {
          const above = await warn.boundingBox();
          const below = await present().getByTestId('present-message').boundingBox();
          return above.y + above.height <= below.y;
        }, 'the warning stands above the way back');
        await warn.getByRole('button', { name: 'OK' }).click();
        await present().getByTestId('present-message').getByRole('button', { name: 'Back' }).click();
        await present().getByText('home', { exact: true }).first().waitFor();
      });
    } finally {
      await p.setViewportSize({ width: 1440, height: 900 });
      fs.rmSync(folder, { recursive: true, force: true });
    }
  },
};
