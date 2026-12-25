import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ensureProject, addMember, createTicket } from '../lib/ui.mjs';

// Components and shared styles: a selection is saved as a component and looks the same as a copy elsewhere; every copy
// takes the look of the one changed and keeps its own words; a shared colour changes every use; Undo gives all of it
// back; a change somebody else saved meanwhile is asked about, never written over; the widths the panel is used at.
const CSS =
  'body{margin:0;padding:24px;font-family:system-ui,sans-serif;background:#fff;color:#1c2620} form{display:flex;flex-direction:column;gap:12px} .cta{height:44px;border:0;border-radius:10px;background:var(--color-accent);color:#fff;font:inherit;font-weight:700} .cta:hover{background:#111111}';
const page = (body) =>
  `<!doctype html>\n<html lang="vi">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width">\n<style>\n  ${CSS}\n</style>\n</head>\n<body>\n${body}\n</body>\n</html>\n`;
const FRAMES = {
  signin: page('<form>\n  <button class="cta" type="button">Đăng nhập</button>\n</form>'),
  reset: page('<h1>Đặt lại mật khẩu</h1>'),
};
const STYLES = {
  source_canvas_id: null,
  shared_css: '',
  components: [],
  tokens: [{ name: '--color-accent', value: '#2e6f40', group: 'color', label: 'Accent' }],
};
const TAG = 'ds-nut-chinh';
const LOOK = ['background-color', 'color', 'font-size', 'font-weight', 'font-family', 'height', 'border-top-left-radius'];

export default {
  name: 'Canvas: components and shared styles',
  async run(s) {
    const p = s.page;
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-components-'));
    for (const [name, text] of Object.entries(FRAMES)) {
      fs.mkdirSync(path.join(folder, name));
      fs.writeFileSync(path.join(folder, name, 'index.html'), text);
    }
    const until = async (fn, what, ms = 10000) => {
      const t0 = Date.now();
      for (;;) {
        if (await fn().catch(() => false)) return;
        if (Date.now() - t0 > ms) throw new Error(`timed out waiting for: ${what}`);
        await p.waitForTimeout(100);
      }
    };
    const same = (got, want, what) => {
      if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: ${JSON.stringify(got)}, not ${JSON.stringify(want)}`);
    };
    const yes = (ok, what) => {
      if (!ok) throw new Error(what);
    };
    const api = (method, url, data) => p.request.fetch(new URL(url, s.server.base).href, { method, headers: { 'X-Actor': 'user' }, data });
    const mcp = async (args) => {
      const r = await p.request.fetch(new URL('/mcp/', s.server.base).href, {
        method: 'POST',
        headers: { accept: 'application/json, text/event-stream', 'content-type': 'application/json' },
        data: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'docs_write', arguments: args } },
      });
      return r.text();
    };
    let cv = '';
    const idOf = {};
    const bytesOf = async (name) => (await (await api('GET', `/canvases/${cv}/boards/${idOf[name]}/source`)).json()).files[0].text;
    const styles = async () => (await api('GET', `/canvases/${cv}/design-system`)).json();
    const accent = async () => (await styles()).tokens.find((t) => t.name === '--color-accent').value.toLowerCase();
    const copiesIn = async (name) => (await bytesOf(name)).split(`data-kb-component="${TAG}"`).length - 1;
    const t = (id) => p.getByTestId(id);
    const plane = () => t('canvas-plane');
    const copy = () => t('board-edit-copy');
    const frame = () => t('frame-editor');
    const label = (name) => plane().locator('[data-frame-name]').filter({ hasText: name }).first();
    const inFrame = async (fn, arg) => {
      const frame = await (await copy().elementHandle()).contentFrame();
      return (await frame.evaluateHandle(() => document)).evaluate(fn, arg);
    };
    /** How every button of the open frame looks. */
    const looks = () => inFrame((d, props) => Array.from(d.querySelectorAll('button'), (b) => props.map((x) => d.defaultView.getComputedStyle(b).getPropertyValue(x))), LOOK);
    const pick = async (q, how = {}) => {
      const o = await copy().boundingBox();
      const r = await copy().evaluate((f, sel) => { const b = f.contentDocument.querySelector(sel).getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, wide: f.clientWidth }; }, q);
      const k = o.width / r.wide;
      await p.mouse.click(o.x + r.x * k, o.y + r.y * k, { button: how.button ?? 'left' });
    };
    const leave = async () => {
      for (let i = 0; i < 10 && (await frame().count()); i++) {
        await p.keyboard.press('Escape');
        await p.waitForTimeout(60);
      }
      await frame().waitFor({ state: 'detached' });
    };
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
    const components = async () => {
      await t('canvas-tab-design-system').click();
      await t('ds-subtab-components').click();
    };
    const count = (n) => until(async () => (await t(`ds-comp-count-${TAG}`).innerText()) === `${n} ${n === 1 ? 'copy' : 'copies'}`, `${n} copies listed`);

    await s.context.route((u) => /\/canvases\/[^/]+\/(boards\/[^/]+\/r\/|design-system\.css)/.test(u.pathname), (r) => r.continue());

    try {
      await s.step('set up: two frames with a shared colour', async () => {
        await ensureProject(s);
        await addMember(s, 'Ada');
        await createTicket(s, { title: 'Components' });
        const made = await mcp({ action: 'canvas_create', owner_kind: 'ticket', owner_id: 'ALP-1', title: 'Parts', path: folder });
        cv = /cv_[0-9a-f]{8}/.exec(made)[0];
        const now = await (await api('GET', `/canvases/${cv}`)).json();
        const order = Object.keys(FRAMES);
        const boards = now.doc.boards.map((b) => ({ ...b, x: order.indexOf(b.name) * 440, y: 0, w: 390, h: 480 }));
        for (const b of boards) idOf[b.name] = b.id;
        yes((await api('PATCH', `/canvases/${cv}`, { base_rev: now.rev, upsert: { boards } })).ok(), 'sizes');
        yes((await api('PUT', `/canvases/${cv}/design-system`, STYLES)).ok(), 'styles');
        await p.goto(new URL(`/?canvas=${cv}`, s.server.base).href);
        await plane().waitFor();
        await p.locator('#kb-splash').waitFor({ state: 'detached' });
      });

      await s.step('a selection saved as a component: the dialog shows it, a used name is refused, the selection is its first copy', async () => {
        await open('signin');
        await pick('.cta', { button: 'right' });
        await t('frame-menu-component').click();
        const dialog = t('ds-save-component');
        await dialog.waitFor();
        yes(await dialog.getByRole('button', { name: 'Save', exact: true }).isDisabled(), 'no name, no Save');
        await dialog.locator('iframe').waitFor();
        await dialog.getByLabel('Name').fill('Nút chính');
        await dialog.getByRole('button', { name: 'Save', exact: true }).click();
        await until(async () => (await styles()).components.length === 1, 'the component on the server');
        await until(async () => (await copiesIn('signin')) === 1, 'the selection marked as a copy');
        yes((await bytesOf('signin')).includes('class="cta"'), 'the selection is not rewritten');
        await components();
        await count(1);
        await pick('.cta');
        await t('ds-selection-note').getByText('1 element selected').waitFor();
        await t('ds-save-as-component').click();
        await dialog.getByLabel('Name').fill('nút chính');
        await dialog.getByText('There is already a component with this name.').waitFor();
        yes(await dialog.getByRole('button', { name: 'Save', exact: true }).isDisabled(), 'a used name is refused');
        await p.keyboard.press('Escape');
        await dialog.waitFor({ state: 'detached' });
      });

      await s.step('a copy from the panel and one from the Insert list look like the selection it came from', async () => {
        const [first] = await looks();
        await open('reset');
        await components();
        await t(`ds-comp-insert-${TAG}`).click();
        await until(async () => (await looks()).length === 1, 'the first insert');
        await pick('h1');
        await p.keyboard.press('/');
        await t(`canvas-insert-component-${TAG}`).click();
        await until(async () => (await looks()).length === 2, 'the second insert');
        for (const got of await looks()) same(got, first, 'a copy looks as the selection did');
        await components();
        await count(3);
        // a frame is saved when it is left
        await leave();
        await until(async () => (await copiesIn('reset')) === 2, 'the copies on the server');
      });

      await s.step('a copy in another frame has the hover effect of the selection it came from', async () => {
        const view = await s.context.newPage();
        const { rev } = (await (await api('GET', `/canvases/${cv}`)).json()).doc.boards.find((b) => b.id === idOf.reset).content;
        await view.goto(new URL(`/canvases/${cv}/boards/${idOf.reset}/r/${rev}/index.html`, s.server.base).href);
        const button = view.locator('[data-kb-component]').first();
        const colour = () => button.evaluate((b) => getComputedStyle(b).backgroundColor);
        await button.waitFor();
        same(await colour(), 'rgb(46, 111, 64)', 'as it rests');
        await button.hover();
        await until(async () => (await colour()) === 'rgb(17, 17, 17)', 'the hover effect');
        await view.close();
      });

      await s.step('"Update copies" asks, gives every copy the look and keeps its words; one Undo restores all', async () => {
        await open('reset');
        // words of one copy are its own
        await pick('button');
        await t('canvas-tab-properties').click();
        await t('props-words').fill('Gửi liên kết');
        await t('props-words').press('Tab');
        await leave();
        await until(async () => (await bytesOf('reset')).includes('Gửi liên kết'), 'the words of a copy');
        await open('reset');
        await components();
        yes(await t(`ds-comp-update-${TAG}`).isDisabled(), 'new words are nothing to update');
        await open('signin');
        await pick('.cta');
        await t('canvas-tab-properties').click();
        await t('props-radius').fill('3');
        await t('props-radius').press('Enter');
        await components();
        await until(async () => !(await t(`ds-comp-update-${TAG}`).isDisabled()), 'something to update');
        await t(`ds-comp-update-${TAG}`).click();
        const ask = t('ds-update-copies');
        await ask.getByText('Update all 3 copies?').waitFor();
        await ask.getByRole('button', { name: 'Update 3 copies' }).click();
        await p.getByText('3 copies updated').waitFor();
        const radius = async (name) => (await bytesOf(name)).match(/<button[^>]*border-radius: 3px/g)?.length ?? 0;
        await until(async () => (await radius('reset')) === 2 && (await radius('signin')) === 1, 'every copy has the new corners');
        yes((await bytesOf('reset')).includes('Gửi liên kết'), 'the words of a copy stay');
        yes((await bytesOf('signin')).includes('class="cta"'), 'the copy the look was taken from keeps its class');
        await components();
        await until(async () => (await t(`ds-comp-update-${TAG}`).isDisabled()), 'nothing left to update');
        await plane().focus();
        await p.keyboard.press('Control+z');
        await until(async () => (await radius('reset')) === 0, 'Undo gives the other copies their old corners');
        same((await styles()).components.length, 1, 'the component stays');
        await p.keyboard.press('Control+Shift+z');
        await until(async () => (await radius('reset')) === 2, 'Redo');
      });

      await s.step('a shared colour changes every use, and Undo gives it back', async () => {
        await open('signin');
        await t('canvas-tab-design-system').click();
        await t('ds-subtab-tokens').click();
        await t('ds-tile---color-accent').click();
        await t('ds-editor').getByLabel('Value of Accent').fill('#c2410c');
        await until(async () => (await accent()) === '#c2410c', 'the colour on the server');
        await until(async () => (await looks())[0][0] === 'rgb(194, 65, 12)', 'the button follows');
        await open('reset');
        await until(async () => (await looks()).every((x) => x[0] === 'rgb(194, 65, 12)'), 'the copies follow');
        await leave();
        await plane().focus();
        await p.keyboard.press('Control+z');
        await until(async () => (await accent()) === '#2e6f40', 'Undo gives the colour back');
        // and the frames on the plane show it, not only the server
        await until(async () => {
          const drawn = await Promise.all(
            p.frames().filter((f) => f.url().includes('/r/')).map((f) => f.evaluate(() => Array.from(document.querySelectorAll('button'), (b) => getComputedStyle(b).backgroundColor))),
          );
          return drawn.flat().length === 3 && drawn.flat().every((c) => c === 'rgb(46, 111, 64)');
        }, 'the frames on the plane to show the colour again');
      });

      await s.step('"Undo anyway" takes back only my change: what somebody else added stays', async () => {
        await open('signin');
        await t('canvas-tab-design-system').click();
        await t('ds-subtab-tokens').click();
        await t('ds-tile---color-accent').click();
        await t('ds-editor').getByLabel('Value of Accent').fill('#7c2d12');
        await until(async () => (await accent()) === '#7c2d12', 'the colour on the server');
        const now = await styles();
        yes((await mcp({ action: 'canvas_design_system', canvas_id: cv, data: { tokens: [...now.tokens, { name: '--color-added', value: '#111111', group: 'color' }], components: now.components } })).includes('rev'), 'another writer');
        await leave();
        await plane().focus();
        await p.keyboard.press('Control+z');
        await p.getByRole('button', { name: 'Undo anyway' }).click();
        await until(async () => (await accent()) === '#2e6f40', 'my change taken back');
        yes((await styles()).tokens.some((x) => x.name === '--color-added'), 'their colour stays');
      });

      await s.step('what is done while "Update copies" saves stays; a frame that cannot be saved says so', async () => {
        const restyle = async (radius) => {
          await open('signin');
          await pick('button');
          await t('canvas-tab-properties').click();
          await t('props-radius').fill(radius);
          await t('props-radius').press('Enter');
          await components();
          await until(async () => !(await t(`ds-comp-update-${TAG}`).isDisabled()), 'something to update');
          await t(`ds-comp-update-${TAG}`).click();
        };
        await restyle('7');
        const slow = async (r) => {
          if (r.request().method() === 'PUT') await new Promise((done) => setTimeout(done, 1500));
          await r.continue();
        };
        await p.route('**/design-system', slow);
        await t('ds-update-copies').getByRole('button', { name: /^Update/ }).click();
        // the open frame is still a person's to edit
        await pick('button');
        await p.keyboard.press('Delete');
        await p.getByText('2 copies updated').waitFor();
        await p.unroute('**/design-system');
        same((await looks()).length, 0, 'what was deleted meanwhile does not come back');
        await leave();
        await until(async () => (await copiesIn('signin')) === 0, 'the deletion on the server');
        await plane().focus();
        await p.keyboard.press('Control+z');
        await p.keyboard.press('Control+z');

        const down = (r) => r.abort();
        await restyle('9');
        await p.route('**/boards/*/content', down);
        await t('ds-update-copies').getByRole('button', { name: /^Update/ }).click();
        await p.getByRole('button', { name: 'Try again' }).first().waitFor();
        same(await p.getByText(/cop(y|ies) updated/).count(), 0, 'no success is claimed');
        await p.unroute('**/boards/*/content');
        // one card for each frame that could not be saved, one after the other
        for (let i = 0; i < 3; i++) {
          const again = p.getByRole('button', { name: 'Try again' }).first();
          if (await again.isVisible()) await again.click();
          await p.waitForTimeout(500);
        }
        await until(async () => /<button[^>]*border-radius: 9px/.test(await bytesOf('reset')), 'the frame saved after all');
        await leave();
      });

      await s.step('an AI changes the styles meanwhile: asked, "Keep mine" keeps both, "Use theirs" drops mine', async () => {
        await p.reload();
        await plane().waitFor();
        await p.locator('#kb-splash').waitFor({ state: 'detached' });
        // the panel on the right comes with a selection
        await plane().focus();
        await p.keyboard.press('0');
        await label('signin').click();
        await t('canvas-tab-design-system').click();
        await t('ds-subtab-tokens').click();
        await t('ds-tile---color-accent').click();
        const field = () => t('ds-editor').getByLabel('Value of Accent');
        /** Another writer adds a colour; the page is not told before it saves. */
        const theirs = async (name) => {
          const now = await styles();
          const made = await mcp({ action: 'canvas_design_system', canvas_id: cv, data: { tokens: [...now.tokens, { name, value: '#111111', group: 'color' }], components: now.components } });
          yes(made.includes('rev'), made);
        };
        const names = async () => (await styles()).tokens.map((x) => x.name);
        const hold = (u) => u.pathname.endsWith('/design-system');
        const stale = await styles();
        await p.route(hold, (r) => (r.request().method() === 'GET' ? r.fulfill({ json: stale }) : r.continue()));
        await theirs('--color-theirs');
        await field().fill('#c2410c');
        const ask = t('ds-conflict');
        await p.unroute(hold);
        await ask.getByText('An AI team changed the shared styles. Your change is not saved yet.').waitFor();
        await ask.getByRole('button', { name: 'Keep mine' }).click();
        await until(async () => (await accent()) === '#c2410c', 'mine is saved');
        yes((await names()).includes('--color-theirs'), 'and theirs stays');

        const before = await styles();
        await p.route(hold, (r) => (r.request().method() === 'GET' ? r.fulfill({ json: before }) : r.continue()));
        await theirs('--color-second');
        await field().fill('#1d4ed8');
        await p.unroute(hold);
        await ask.waitFor();
        await ask.getByRole('button', { name: 'Use theirs' }).click();
        await ask.waitFor({ state: 'detached' });
        same(await accent(), '#c2410c', 'mine was dropped');
        yes((await names()).includes('--color-second'), 'theirs is there');
        await until(async () => (await field().inputValue()).toLowerCase() === '#c2410c', 'and shown');

        const third = await styles();
        await p.route(hold, (r) => (r.request().method() === 'GET' ? r.fulfill({ json: third }) : r.continue()));
        await theirs('--color-third');
        await field().fill('#7e22ce');
        await p.unroute(hold);
        await ask.waitFor();
        await p.keyboard.press('Escape');
        await ask.waitFor({ state: 'detached' });
        same(await accent(), '#c2410c', 'nothing is saved without an answer');
        // and it is not lost by leaving
        await p.getByRole('button', { name: 'Done', exact: true }).click();
        await p.getByText('A change of the shared styles is not saved.').waitFor();
        yes(await plane().isVisible(), 'the canvas stays open');
        await t('ds-save-now').click();
        await ask.getByRole('button', { name: 'Keep mine' }).click();
        await until(async () => (await accent()) === '#7e22ce', '"Save now" saves it');

        // the same for "Update copies": put off, it is asked about again at the next save
        await open('signin');
        await pick('button');
        await t('canvas-tab-properties').click();
        await t('props-radius').fill('5');
        await t('props-radius').press('Enter');
        await t('canvas-tab-design-system').click();
        await t('ds-subtab-components').click();
        await until(async () => !(await t(`ds-comp-update-${TAG}`).isDisabled()), 'something to update');
        await t(`ds-comp-update-${TAG}`).click();
        const fourth = await styles();
        await p.route(hold, (r) => (r.request().method() === 'GET' ? r.fulfill({ json: fourth }) : r.continue()));
        await theirs('--color-fourth');
        await p.waitForTimeout(1000);
        await p.unroute(hold);
        await t('ds-update-copies').getByRole('button', { name: /^Update/ }).click();
        await ask.waitFor();
        await p.keyboard.press('Escape');
        await p.getByText('Nothing was changed: the shared styles changed meanwhile.').waitFor();
        const updated = async () => (await bytesOf('reset')).match(/<button[^>]*border-radius: 5px/g)?.length ?? 0;
        same(await updated(), 0, 'no copy is updated without an answer');
        await t('ds-subtab-tokens').click();
        await t('ds-tile---color-accent').click();
        await field().fill('#0f766e');
        // the page had not heard of the other writer: the colour is asked about first, then what was put off
        await ask.getByRole('button', { name: 'Keep mine' }).click();
        await until(async () => (await accent()) === '#0f766e', 'the colour is saved');
        await ask.getByRole('button', { name: 'Keep mine' }).click();
        await until(async () => (await updated()) === 2, 'then every copy has the look');
        yes((await names()).includes('--color-fourth'), 'and theirs stays');
        same(await accent(), '#0f766e', 'the later change too');

        // put off, and the part changed since: the older look is not offered again
        const corners = async (radius) => {
          await open('signin');
          await pick('button');
          await t('canvas-tab-properties').click();
          await t('props-radius').fill(radius);
          await t('props-radius').press('Enter');
          await t('canvas-tab-design-system').click();
        };
        /** "Update copies" while somebody else has just saved, the question closed with Escape. */
        const putOff = async (radius, name) => {
          await corners(radius);
          await t('ds-subtab-components').click();
          await until(async () => !(await t(`ds-comp-update-${TAG}`).isDisabled()), 'something to update');
          await t(`ds-comp-update-${TAG}`).click();
          const seen = await styles();
          await p.route(hold, (r) => (r.request().method() === 'GET' ? r.fulfill({ json: seen }) : r.continue()));
          await theirs(name);
          await p.waitForTimeout(1000);
          await p.unroute(hold);
          await t('ds-update-copies').getByRole('button', { name: /^Update/ }).click();
          await ask.waitFor();
          await p.keyboard.press('Escape');
          await ask.waitFor({ state: 'detached' });
        };
        const keep = ask.getByRole('button', { name: 'Keep mine' });
        /** The page may or may not have heard of the other writer: keep mine when it asks. */
        const keeping = (done, what) =>
          until(async () => {
            if (await keep.isVisible()) await keep.click();
            return done();
          }, what);
        const has = async (radius) => (await bytesOf('reset')).includes(`border-radius: ${radius}px`);

        await putOff('6', '--color-fifth');
        await corners('7');
        await t('ds-subtab-tokens').click();
        await t('ds-tile---color-accent').click();
        await field().fill('#334155');
        await keeping(() => p.getByText('The update you put off was not made').isVisible(), 'told it was not made');
        same(await ask.count(), 0, 'the older look is not offered');
        yes(!(await has(6)), 'and no copy takes it');

        // put off, and ANOTHER copy edited by hand meanwhile: the rest are updated, that one stays
        await putOff('12', '--color-own');
        await open('reset');
        await pick('button');
        await t('canvas-tab-properties').click();
        await t('props-radius').fill('21');
        await t('props-radius').press('Enter');
        await t('canvas-tab-design-system').click();
        await t('ds-subtab-tokens').click();
        await t('ds-tile---color-accent').click();
        await field().fill('#475569');
        await keeping(() => p.getByText('left as it is: changed or added since you asked').isVisible(), 'the rest updated');
        await leave();
        await until(async () => has(12), 'the other copy takes the put-off look');
        yes(await has(21), 'and the hand edit stays');

        // put off, and the component changed by somebody else while the question is open: checked again
        await putOff('13', '--color-seventh');
        await t('ds-subtab-tokens').click();
        await t('ds-tile---color-accent').click();
        await field().fill('#1d4ed8');
        await until(async () => {
          const shown = await keep.isVisible();
          if (shown && (await accent()) === '#1d4ed8') return true;
          if (shown) await keep.click();
          return false;
        }, 'the put-off update is asked about');
        const now = await styles();
        const components = now.components.map((c) => (c.tag === TAG ? { ...c, css: `${c.css}\n:host { outline: 1px solid red }` } : c));
        // the window must have heard of it before the answer: it hears late on a busy machine
        const heard = p.waitForResponse(async (r) => r.url().endsWith('/design-system') && r.request().method() === 'GET' && (await r.text()).includes('outline: 1px solid red'));
        yes((await mcp({ action: 'canvas_design_system', canvas_id: cv, data: { tokens: now.tokens, components } })).includes('rev'), 'somebody else changes the component');
        await (await heard).finished();
        await p.waitForTimeout(500);
        await keep.click();
        await p.getByText('The update you put off was not made').waitFor();
        yes((await styles()).components.find((c) => c.tag === TAG).css.includes('outline: 1px solid red'), 'what they wrote stays');
        yes(!(await has(13)), 'and no copy takes the look that is old now');

        // asked for anew: the new look is made, and nothing older is offered after it
        await putOff('8', '--color-sixth');
        await corners('9');
        await t('ds-subtab-components').click();
        await until(async () => !(await t(`ds-comp-update-${TAG}`).isDisabled()), 'something to update');
        await t(`ds-comp-update-${TAG}`).click();
        await t('ds-update-copies').getByRole('button', { name: /^Update/ }).click();
        await keeping(() => has(9), 'the new look');
        await p.waitForTimeout(1500);
        same(await ask.count(), 0, 'nothing older is asked about');
        yes(!(await has(8)), 'and no copy takes the older one');
        await leave();
      });

      await s.step('a frame with copies is deleted, then the component: the count follows and the copies stay', async () => {
        await components();
        await count(3);
        await plane().focus();
        await p.keyboard.press('0');
        await label('reset').click();
        await p.keyboard.press('Delete');
        await until(async () => (await (await api('GET', `/canvases/${cv}`)).json()).doc.boards.length === 1, 'the frame deleted');
        await count(1);
        await t(`ds-comp-card-${TAG}`).getByRole('button', { name: 'Menu of Nút chính' }).click();
        await p.getByRole('menuitem', { name: 'Delete' }).click();
        await until(async () => (await styles()).components.length === 0, 'the component deleted');
        await until(async () => (await copiesIn('signin')) === 0, 'the copy is an ordinary element');
        yes((await bytesOf('signin')).includes('Đăng nhập'), 'and it is still there');
        await t('canvas-design-system-panel').getByText('No components yet.').waitFor();
        await plane().focus();
        await p.keyboard.press('Control+z');
        await until(async () => (await styles()).components.length === 1 && (await copiesIn('signin')) === 1, 'Undo brings both back');
      });

      await s.step('a component from another canvas: its copies here catch up with it and it is not changed from here', async () => {
        const from = cv;
        const made = await mcp({ action: 'canvas_create', owner_kind: 'ticket', owner_id: 'ALP-1', title: 'Screens', path: folder });
        cv = /cv_[0-9a-f]{8}/.exec(made)[0];
        const now = await (await api('GET', `/canvases/${cv}`)).json();
        const order = Object.keys(FRAMES);
        const boards = now.doc.boards.map((b) => ({ ...b, x: order.indexOf(b.name) * 440, y: 0, w: 390, h: 480 }));
        for (const b of boards) idOf[b.name] = b.id;
        yes((await api('PATCH', `/canvases/${cv}`, { base_rev: now.rev, upsert: { boards } })).ok(), 'sizes');
        yes((await api('PUT', `/canvases/${cv}/design-system`, { ...STYLES, tokens: [], source_canvas_id: from })).ok(), 'linked');
        const openHere = async () => {
          await p.goto(new URL(`/?canvas=${cv}`, s.server.base).href);
          await plane().waitFor();
          await p.locator('#kb-splash').waitFor({ state: 'detached' });
          await open('reset');
          await components();
        };
        await openHere();
        await t(`ds-comp-insert-${TAG}`).click();
        await until(async () => (await looks()).length === 1, 'the insert');
        await leave();
        await until(async () => (await copiesIn('reset')) === 1, 'the copy on the server');

        const master = await (await api('GET', `/canvases/${from}/design-system`)).json();
        const changed = master.components.map((c) => ({ ...c, html: c.html.replace(/style="([^"]*)"/, 'style="$1 border-radius: 21px;"') }));
        yes((await api('PUT', `/canvases/${from}/design-system`, { ...master, components: changed })).ok(), 'changed there');

        await openHere();
        await until(async () => !(await t(`ds-comp-update-${TAG}`).isDisabled()), 'something to catch up with');
        await t(`ds-comp-update-${TAG}`).click();
        await t('ds-update-copies').getByRole('button', { name: 'Update 1 copy' }).click();
        await p.getByText('1 copy updated').waitFor();
        await until(async () => /<button[^>]*border-radius: 21px/.test(await bytesOf('reset')), 'the copy caught up');
        same(((await styles()).local?.components ?? []).length, 0, 'the component stays the other canvas\'s own');
        await components();
        await until(async () => await t(`ds-comp-update-${TAG}`).isDisabled(), 'nothing left to catch up with');
        cv = from;
      });

      await s.step('a shared text style stays one style in a component, and a pasted copy stays a copy', async () => {
        const from = cv;
        const type = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-type-'));
        fs.mkdirSync(path.join(type, 'title'));
        fs.writeFileSync(path.join(type, 'title', 'index.html'), page('<p style="font: var(--text-title); margin: 0">Tiêu đề</p>\n<div style="height: 40px"></div>'));
        const made = await mcp({ action: 'canvas_create', owner_kind: 'ticket', owner_id: 'ALP-1', title: 'Type', path: type });
        fs.rmSync(type, { recursive: true, force: true });
        cv = /cv_[0-9a-f]{8}/.exec(made)[0];
        const now = await (await api('GET', `/canvases/${cv}`)).json();
        idOf.title = now.doc.boards[0].id;
        yes((await api('PATCH', `/canvases/${cv}`, { base_rev: now.rev, upsert: { boards: [{ ...now.doc.boards[0], x: 0, y: 0, w: 390, h: 480 }] } })).ok(), 'size');
        const title = (value) => ({ ...STYLES, tokens: [{ name: '--text-title', value, group: 'type', label: 'Title' }] });
        yes((await api('PUT', `/canvases/${cv}/design-system`, title('700 20px/1.3 serif'))).ok(), 'the text style');
        const openHere = async () => {
          await p.goto(new URL(`/?canvas=${cv}`, s.server.base).href);
          await plane().waitFor();
          await p.locator('#kb-splash').waitFor({ state: 'detached' });
          await open('title');
        };
        const fonts = () => inFrame((d) => Array.from(d.querySelectorAll('p'), (x) => { const c = d.defaultView.getComputedStyle(x); return `${c.fontWeight} ${c.fontSize} ${c.fontFamily}`; }));
        await openHere();
        await pick('p', { button: 'right' });
        await t('frame-menu-component').click();
        await t('ds-save-component').getByLabel('Name').fill('Tiêu đề');
        await t('ds-save-component').getByRole('button', { name: 'Save', exact: true }).click();
        await until(async () => (await styles()).components.length === 1, 'the component on the server');
        yes((await styles()).components[0].html.includes('font: var(--text-title)'), 'the style is kept as one value');
        await components();
        await t('ds-comp-insert-ds-tieu-de').click();
        await until(async () => (await fonts()).length === 2, 'the insert');
        same(await fonts(), ['700 20px serif', '700 20px serif'], 'the copy is written in the style');
        await pick('p');
        await p.keyboard.press('Control+c');
        await p.keyboard.press('Control+v');
        await until(async () => (await fonts()).length === 3, 'the paste');
        await leave();
        await until(async () => (await bytesOf('title')).split('data-kb-component="ds-tieu-de"').length === 4, 'three copies, the pasted one too');
        const linked = await styles();
        yes((await api('PUT', `/canvases/${cv}/design-system`, { ...linked, tokens: title('700 28px/1.3 serif').tokens })).ok(), 'the style changed');
        await openHere();
        same(await fonts(), ['700 28px serif', '700 28px serif', '700 28px serif'], 'every copy follows the style');
        await leave();
        cv = from;
        await p.goto(new URL(`/?canvas=${cv}`, s.server.base).href);
        await plane().waitFor();
        await p.locator('#kb-splash').waitFor({ state: 'detached' });
      });

      await s.step('the panel is whole at the widths the editor is used at', async () => {
        const size = p.viewportSize();
        try {
          for (const [w, h] of [[1920, 1080], [1440, 900], [1280, 800], [1100, 700]]) {
            await p.setViewportSize({ width: w, height: h });
            await p.waitForTimeout(250);
            await open('signin');
            await pick('button');
            await components();
            await t(`ds-comp-card-${TAG}`).waitFor();
            await p.waitForTimeout(300);
            const out = await t('canvas-right').evaluate((e) => {
              const r = e.getBoundingClientRect();
              const cut = [...e.querySelectorAll('button, input, select, iframe')].filter((x) => { const b = x.getBoundingClientRect(); return b.width && (b.right > r.right + 1 || b.left < r.left - 1); });
              return { cut: cut.map((x) => x.outerHTML.slice(0, 80)), right: r.right, sideways: e.scrollWidth > e.clientWidth + 1 };
            });
            same(out.cut, [], `cut off at ${w}`);
            yes(out.right <= w + 1 && !out.sideways, `the panel at ${w}: ${JSON.stringify(out)}`);
            await leave();
          }
        } finally {
          await p.setViewportSize(size);
        }
      });
    } finally {
      fs.rmSync(folder, { recursive: true, force: true });
    }
  },
};
