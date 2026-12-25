import fs from 'node:fs';
import path from 'node:path';
import { makeFixtures, cleanFixtures } from '../lib/fixtures.mjs';
import { ensureProject, createTicket, openTicket, addMember, closeTicket, openDocs } from '../lib/ui.mjs';

// Canvases: the editor (the lists of pages and frames, zoom, map, keys, Escape, the light and dark look, notes, texts,
// arrows, the menu of a frame), comments with mentions, history, the code view, Present and its links, embeds,
// Move to Docs, a canvas page in Docs, "Open on a canvas", the earlier versions of one frame and the notice after AI (through MCP) changed it. Left out:
// everything that needs an AI run (a team answering a mention, the "Written by AI" filter have no data here) and
// drawing a diagram or a sketch (scenarios 30, 31).
export default {
  name: 'Canvas: editor, comments, history, source, Present, Docs page',
  async run(s) {
    const p = s.page;
    const fx = makeFixtures();
    fx.landing = path.join(fx.dir, 'landing.html');
    fx.pricing = path.join(fx.dir, 'pricing.html');
    fs.writeFileSync(fx.landing, '<!doctype html><html><body><h1>Landing page</h1><p>Welcome to the launch.</p></body></html>');
    fx.extra = path.join(fx.dir, 'extra.html');
    fs.writeFileSync(fx.extra, '<!doctype html><html><body><h1>Extra page</h1></body></html>');
    fx.pricing2 = path.join(fx.dir, 'pricing2.html');
    fs.writeFileSync(fx.pricing2, '<!doctype html><html><head><meta name="viewport" content="width=device-width"><style>@media (max-width:600px){h1{font-size:20px}}@keyframes fade{from{opacity:.3}to{opacity:1}}h1{animation:fade 1s infinite alternate}</style></head><body><h1>Pricing page v2</h1></body></html>');
    fs.writeFileSync(fx.pricing, '<!doctype html><html><body><h1>Pricing page</h1><p>Plans and prices.</p></body></html>');
    const dlg = () => p.getByRole('dialog', { name: /^Ticket / });
    const plane = () => p.getByTestId('canvas-plane');
    const zoom = async () => parseInt(await p.getByTestId('canvas-zoom').innerText(), 10);
    // the name above a frame: clicking it selects the frame. The size is written beside it while the frame is at least
    // 150 px wide on screen
    const boardLabel = (name, root = plane()) => root.locator('[data-frame-name]').filter({ has: p.locator('[data-cut]').filter({ hasText: new RegExp(`^${name}$`) }) }).first();
    // zooms to the selected frame, so that it is wide enough for its size to be written
    const zoomToSelected = async () => { await plane().focus(); await p.keyboard.press('2'); };
    // Polls a condition on the page (for a position or a count that changes without an event to wait for).
    const until = async (fn, what, ms = 8000) => {
      const t0 = Date.now();
      for (;;) {
        if (await fn().catch(() => false)) return;
        if (Date.now() - t0 > ms) throw new Error(`timed out waiting for: ${what}`);
        await p.waitForTimeout(80);
      }
    };
    // select a frame by its name and open its menu from the bar above it
    const frameMenu = () => p.getByTestId('canvas-board-menu');
    const menuOf = async (name) => { await boardLabel(name).click(); await ed().getByTestId('canvas-board-menu-btn').click(); await frameMenu().waitFor(); };
    const frameItem = async (name, item) => { await menuOf(name); await p.getByTestId(item).click(); };
    const codeOf = (name) => frameItem(name, 'canvas-menu-code');
    // an entry of the ⋯ menu of the top bar
    const more = async (item) => { await ed().getByTestId('canvas-download-btn').click(); if (item) await p.getByTestId(item).click(); };
    const message = (words) => ed().getByTestId('canvas-message').getByText(words).waitFor();
    // a click on a comment, in the list or on its pin, opens it on a card beside the pin; the list stays
    const closeCard = async () => { const x = ed().getByRole('button', { name: 'Close the comment' }); if (await x.count()) await x.click(); };
    // the canvas of this scenario (read from the first request that names it) and calls made as another person
    let canvasId = '';
    p.on('request', (r) => { const m = /\/canvases\/(cv_[0-9a-f]{8})/.exec(r.url()); if (m && !canvasId) canvasId = m[1]; });
    const api = (method, url, actor, data) => p.request.fetch(new URL(url, s.server.base).href, { method, headers: { 'X-Actor': actor }, data });
    const boardOf = async (name) => (await (await api('GET', `/canvases/${canvasId}`, 'user')).json()).doc.boards.find((b) => b.name === name);
    // This person moves the first note; before the save goes out (0.7 s) Ada saves the same note on the server: the
    // answer to this person's save is "Ada saved a newer version".
    const makeConflict = async (text) => {
      // nothing is selected: the bar of a selected frame may stand over the note
      await plane().click({ position: { x: 500, y: 30 } });
      const note = plane().getByTestId('canvas-note').first();
      const nb = await note.boundingBox();
      await p.mouse.move(nb.x + nb.width / 2, nb.y + nb.height / 2);
      await p.mouse.down();
      await p.mouse.move(nb.x + nb.width / 2 + 40, nb.y + nb.height / 2 + 20, { steps: 5 });
      await p.mouse.up();
      const cur = await (await api('GET', `/canvases/${canvasId}`, 'Ada')).json();
      const r = await api('PATCH', `/canvases/${canvasId}`, 'Ada', { base_rev: cur.rev, upsert: { notes: [{ ...cur.doc.notes[0], text }] } });
      if (!r.ok()) throw new Error('Ada save: ' + r.status() + ' ' + (await r.text()));
    };
    const ed = () => p.getByRole('dialog', { name: /^Canvas / });
    // the left panel lists the pages (each with its number of frames) and the frames of the open page
    const pages = (root = ed()) => root.getByTestId('canvas-pages');
    const pageRow = (name, root = ed()) => pages(root).getByTestId('canvas-page-row').filter({ has: p.locator('[data-cut]').filter({ hasText: new RegExp(`^${name}$`) }) });
    const openPage = (root = ed()) => pages(root).getByTestId('canvas-page-row').filter({ has: p.locator('[aria-current="page"]') });
    const boards = (n, root = ed()) => openPage(root).getByLabel(`${n} frames`, { exact: true }).waitFor();
    const onPage = async (name, n) => { await pageRow(name).locator('[aria-current="page"]').waitFor(); await boards(n); };
    // keeps the lists open beside the plane (this is remembered on this computer)
    const keepLists = async () => { await ed().getByTestId('canvas-rail').getByRole('button', { name: /^Pages/ }).click(); await ed().getByTestId('canvas-left-pin').click(); await pages().waitFor(); };
    const pageMenu = async (name) => { await pageRow(name).hover(); await pageRow(name).getByTestId('canvas-page-more').click(); await p.getByTestId('canvas-page-row-menu').waitFor(); };
    const goPage = async (name) => { await pageRow(name).locator('button').first().click(); await pageRow(name).locator('[aria-current="page"]').waitFor(); };
    const discard = async (choice) => { const d = p.getByTestId('canvas-discard-comment'); await d.getByRole('button', { name: choice }).click(); await d.waitFor({ state: 'detached' }); };
    // Present: the top bar counts the frames of every page, in order
    const shownAt = async (v, n) => { await v.getByTestId('present-position').filter({ hasText: new RegExp(`^${n} of \\d+$`) }).waitFor(); };
    const named = async (v, name) => { await v.getByTestId('present-bar').getByTitle(name, { exact: true }).waitFor(); };
    // the small frames of the page are hidden until their button in the tools is used
    const film = async (v) => {
      if (!(await v.getByTestId('present-strip').count())) await v.getByTestId('present-tools').getByRole('button', { name: 'Small frames' }).click();
      return v.getByTestId('present-strip');
    };
    const goFrame = async (v, name) => { await (await film(v)).getByRole('button', { name, exact: true }).click(); await named(v, name); };
    // the code view opens with the text beside the preview (changing things on the page itself is scenario 47)
    const splitView = async (src) => { await src.locator('[data-testid="source-mode-split"][aria-pressed="true"]').waitFor(); await src.getByRole('textbox', { name: /^Source of / }).waitFor(); };
    // The session turns every text/html answer to a fetch() into a 404 (the Rust server's SPA fallback). A board's page is
    // fetched once before it is drawn (BoardFrame) and is text/html, so it would always read "could not be drawn": let
    // those requests through untouched.
    await s.context.route((u) => /\/canvases\/[^/]+\/boards\/[^/]+\/r\//.test(u.pathname), (r) => r.continue());
    try {
      await s.step('set up: a member, a ticket with the description editor open', async () => {
        await ensureProject(s);
        await addMember(s, 'Ada');
        await createTicket(s, { title: 'Canvas work' });
        await openTicket(s, 'ALP-1');
        await dlg().getByRole('button', { name: 'Edit description' }).click();
        await dlg().locator('[contenteditable="true"]').first().click();
        await p.keyboard.type('Boards for this ticket:');
        await p.keyboard.press('Enter');
      });
      await s.step('New canvas dialog: the choices, then Escape backs out', async () => {
        await dlg().getByRole('button', { name: 'Canvas', exact: true }).click();
        const d = p.getByRole('dialog', { name: 'New canvas' });
        await d.getByText('Saved in').waitFor();
        await d.getByText(/Ticket ALP-1/).waitFor();
        await d.getByRole('radio', { name: /Blank/ }).waitFor();
        await d.getByRole('radio', { name: /From files/ }).waitFor();
        // no name, no Create
        await d.getByRole('button', { name: 'Create canvas' }).isDisabled().then((x) => { if (!x) throw new Error('Create should be disabled without a name'); });
        await d.getByPlaceholder('Login redesign').fill('Scratch');
        await p.keyboard.press('Escape');
        await d.waitFor({ state: 'detached' });
      });
      await s.step('New canvas dialog: From files needs files, then makes a board of each', async () => {
        await dlg().getByRole('button', { name: 'Canvas', exact: true }).click();
        const d = p.getByRole('dialog', { name: 'New canvas' });
        await d.getByPlaceholder('Login redesign').fill('Launch map');
        const [chooser] = await Promise.all([p.waitForEvent('filechooser'), d.getByRole('radio', { name: /From files/ }).click()]);
        await chooser.setFiles([fx.landing, fx.pricing, fx.png]);
        await d.getByText(/3 files: landing\.html, pricing\.html, pattern\.png/).waitFor();
        await d.getByRole('button', { name: 'Choose files' }).waitFor();
        await d.getByRole('button', { name: 'Create canvas' }).click();
        await p.getByRole('dialog', { name: 'Canvas Launch map' }).waitFor();
        await boardLabel('pattern').waitFor();
      });
      await s.step('the rail: Pages and Frames open lists beside it, Escape closes them, the pin keeps them open', async () => {
        const list = ed().getByTestId('canvas-pages');
        await ed().getByTestId('canvas-rail').getByRole('button', { name: /^Pages/ }).click();
        await list.waitFor();
        await p.keyboard.press('Escape');
        await list.waitFor({ state: 'detached' });
        await ed().waitFor();
        await ed().getByTestId('canvas-rail').getByRole('button', { name: /^Frames/ }).click();
        await ed().getByTestId('canvas-frames-list').getByTestId('canvas-board-row').nth(2).waitFor();
        await keepLists();
        await onPage('Page 1', 3);
      });
      await s.step('rename the canvas in its header', async () => {
        await ed().getByRole('textbox', { name: 'Canvas name' }).fill('Launch plan');
        await p.keyboard.press('Tab');
        await p.getByRole('dialog', { name: 'Canvas Launch plan' }).waitFor();
        await ed().getByText('in ALP-1 description').waitFor();
      });
      await s.step('pages: add one, rename it by its menu and by a double click, delete an empty one', async () => {
        await ed().getByTestId('canvas-page-add').click();
        // a new page asks for its name at once
        await ed().getByTestId('canvas-page-name').fill('Ideas');
        await p.keyboard.press('Enter');
        await onPage('Ideas', 0);
        await pageMenu('Ideas');
        await p.getByRole('menuitem', { name: /^Rename/ }).click();
        await ed().getByTestId('canvas-page-name').fill('Plans');
        await p.keyboard.press('Enter');
        await onPage('Plans', 0);
        await pageRow('Plans').locator('[data-cut]').dblclick();
        await ed().getByTestId('canvas-page-name').fill('Nothing');
        // Escape in the name leaves it as it was, and only that
        await p.keyboard.press('Escape');
        await onPage('Plans', 0);
        await pageRow('Plans').locator('[data-cut]').dblclick();
        await ed().getByTestId('canvas-page-name').fill('Ideas');
        await p.keyboard.press('Enter');
        await onPage('Ideas', 0);
        await ed().getByTestId('canvas-page-add').click();
        await p.keyboard.press('Enter');
        await onPage('Page 3', 0);
        // Escape closes the menu of a page and nothing else
        await pageMenu('Page 3');
        await p.keyboard.press('Escape');
        await p.getByTestId('canvas-page-row-menu').waitFor({ state: 'detached' });
        await ed().waitFor();
        // a page with nothing on it goes at once (one that holds something asks first: see the delete safety steps)
        await pageMenu('Page 3');
        await p.getByTestId('canvas-page-delete').click();
        await message('Deleted the page “Page 3”.');
        await pageRow('Page 3').waitFor({ state: 'detached' });
        await goPage('Ideas');
        await onPage('Ideas', 0);
        await goPage('Page 1');
        await onPage('Page 1', 3);
      });
      await s.step('zoom: out below 40% the pages stay live, in again, Fit and the map', async () => {
        await ed().getByRole('button', { name: 'Fit', exact: true }).click();
        await s.settle(400);
        const z0 = await zoom();
        await ed().getByRole('button', { name: 'Zoom out' }).click();
        await until(async () => (await zoom()) < Math.min(z0, 40), 'zoomed out below 40%');
        // a frame is drawn live at every zoom (it used to become a picture of its last state under 40%)
        await plane().frameLocator('iframe[title="landing"]').getByText('Landing page').waitFor();
        if (await plane().locator('img[src*="snapshot.png"]').count()) throw new Error('a picture stands for a live page');
        await ed().getByRole('button', { name: 'Zoom in' }).click();
        await ed().getByRole('button', { name: 'Zoom in' }).click();
        await plane().locator('[data-testid="board-iframe"]').first().waitFor();
        await ed().getByRole('button', { name: 'Fit', exact: true }).click();
        await p.waitForFunction((n) => parseInt(document.querySelector('[data-testid="canvas-zoom"]').innerText, 10) === n, z0);
        await plane().focus();
        await p.keyboard.press('m');
        await ed().getByTestId('canvas-minimap').waitFor({ state: 'detached' });
        await p.keyboard.press('m');
        await ed().getByTestId('canvas-minimap').waitFor();
      });
      await s.step('the map: a click on it moves the view', async () => {
        const before = await boardLabel('landing').boundingBox();
        const mm = await ed().getByTestId('canvas-minimap').boundingBox();
        await p.mouse.click(mm.x + mm.width - 14, mm.y + 12);
        await until(async () => Math.abs((await boardLabel('landing').boundingBox()).x - before.x) > 20, 'the map moved the view');
        await ed().getByRole('button', { name: 'Fit', exact: true }).click();
      });
      await s.step('keys: the list of shortcuts from the ⋯ menu and from ?, closed with Escape', async () => {
        const k = p.getByRole('dialog', { name: 'Keyboard shortcuts' });
        await more('canvas-keys-btn');
        await k.getByText('Next / previous').waitFor();
        await k.getByText('Undo / redo', { exact: true }).waitFor();
        await p.keyboard.press('Escape');
        await k.waitFor({ state: 'detached' });
        await plane().focus();
        await p.keyboard.press('?');
        await k.waitFor();
        await p.keyboard.press('Escape');
        await k.waitFor({ state: 'detached' });
        await ed().waitFor();
      });
      await s.step('Escape closes what is open one at a time, and the canvas only when nothing is', async () => {
        const esc = () => p.keyboard.press('Escape');
        await more();
        await p.getByTestId('canvas-more-menu').waitFor();
        await esc();
        await p.getByTestId('canvas-more-menu').waitFor({ state: 'detached' });
        await ed().getByTestId('canvas-history-btn').click();
        await ed().getByTestId('canvas-history').waitFor();
        await esc();
        await ed().getByTestId('canvas-history').waitFor({ state: 'detached' });
        await plane().focus();
        await p.keyboard.press('b');
        await ed().getByTestId('canvas-add-bar').waitFor();
        await esc();
        await ed().getByTestId('canvas-add-bar').waitFor({ state: 'detached' });
        await ed().getByRole('button', { name: 'Select', exact: true, pressed: true }).waitFor();
        await p.keyboard.press('f');
        await ed().getByRole('textbox', { name: 'Canvas name' }).waitFor({ state: 'detached' });
        await esc();
        await ed().getByRole('textbox', { name: 'Canvas name' }).waitFor();
        await boardLabel('landing').click();
        await ed().getByTestId('canvas-frame-bar').waitFor();
        await esc();
        await ed().getByTestId('canvas-frame-bar').waitFor({ state: 'detached' });
        await ed().waitFor();
      });
      await s.step('the dark look: the editor turns dark, no frame does, and it is kept after a reload', async () => {
        const look = () => ed().getAttribute('data-look');
        const heading = () => plane().frameLocator('iframe[title="landing"]').locator('h1').evaluate((e) => getComputedStyle(e).color + getComputedStyle(document.documentElement).backgroundColor);
        await plane().frameLocator('iframe[title="landing"]').locator('h1').waitFor();
        const before = await heading();
        if ((await look()) !== 'light') throw new Error('the first look is ' + (await look()));
        await ed().getByTestId('canvas-look').click();
        await until(async () => (await look()) === 'dark', 'the dark look');
        if ((await heading()) !== before) throw new Error('the page in the frame changed with the look');
        if ((await p.evaluate(() => Object.entries(localStorage).filter(([k]) => /canvas/.test(k)).map(([, v]) => v).join(' '))).indexOf('dark') < 0) throw new Error('the look is not kept on this computer');
        const other = await s.newPage();
        await other.goto(p.url());
        const again = other.getByRole('dialog', { name: 'Canvas Launch plan' });
        await again.waitFor({ timeout: 20000 });
        if ((await again.getAttribute('data-look')) !== 'dark') throw new Error('the look was forgotten');
        await other.close();
        await plane().focus();
        await p.keyboard.press('Shift+D');
        await until(async () => (await look()) === 'light', 'the light look again');
      });
      await s.step('keys: tool letters, Tab through the boards, 1 / 2 / 0 for the zoom, F for focus', async () => {
        await plane().focus();
        for (const [key, tool] of [['n', 'Note'], ['a', 'Arrow'], ['t', 'Text'], ['b', 'Frame'], ['c', 'Comment'], ['h', 'Hand'], ['v', 'Select']]) {
          await p.keyboard.press(key);
          await ed().getByRole('button', { name: tool, exact: true, pressed: true }).waitFor();
        }
        await p.keyboard.press('Tab');
        await p.waitForFunction(() => /^\d+%$/.test(document.querySelector('[data-testid="canvas-zoom"]').innerText));
        await boardLabel('landing').waitFor();
        await p.keyboard.press('1');
        await ed().getByTestId('canvas-zoom').filter({ hasText: '100%' }).waitFor();
        await p.keyboard.press('2');
        await p.keyboard.press('0');
        await ed().getByTestId('canvas-zoom').filter({ hasText: /^\d\d%$/ }).waitFor();
        await p.keyboard.press('f');
        await ed().getByRole('textbox', { name: 'Canvas name' }).waitFor({ state: 'detached' });
        await ed().getByTestId('canvas-left').waitFor({ state: 'detached' });
        await p.keyboard.press('f');
        await ed().getByRole('textbox', { name: 'Canvas name' }).waitFor();
      });
      await s.step('wheel, hand tool and Space pan and zoom the plane', async () => {
        // the panel of a selected frame takes room from the plane
        await p.keyboard.press('Escape');
        await ed().getByTestId('props-screen-size').waitFor({ state: 'detached' });
        await p.keyboard.press('0');
        const z0 = await zoom();
        const bb = await plane().boundingBox();
        await p.mouse.move(bb.x + bb.width / 2, bb.y + 120);
        await p.keyboard.down('Control');
        await p.mouse.wheel(0, -300);
        await p.keyboard.up('Control');
        await p.waitForFunction((n) => parseInt(document.querySelector('[data-testid="canvas-zoom"]').innerText, 10) > n, z0);
        await p.keyboard.down('Control'); await p.keyboard.press('-'); await p.keyboard.up('Control');
        await p.keyboard.down('Control'); await p.keyboard.press('0'); await p.keyboard.up('Control');
        await ed().getByTestId('canvas-zoom').filter({ hasText: new RegExp(`^${z0}%$`) }).waitFor();
        const before = await boardLabel('landing').boundingBox();
        await ed().getByRole('button', { name: 'Hand', exact: true }).click();
        await p.mouse.move(bb.x + 700, bb.y + 100);
        await p.mouse.down();
        await p.mouse.move(bb.x + 600, bb.y + 60, { steps: 6 });
        await p.mouse.up();
        await until(async () => Math.abs((await boardLabel('landing').boundingBox()).x - before.x) > 40, 'the hand panned the plane');
        await ed().getByRole('button', { name: 'Select', exact: true }).click();
        await ed().getByRole('button', { name: 'Fit', exact: true }).click();
      });
      await s.step('note: the Note tool puts a note on the plane and the text is typed in it', async () => {
        await ed().getByRole('button', { name: 'Note', exact: true }).click();
        await plane().click({ position: { x: 500, y: 90 } });
        await plane().getByRole('textbox', { name: 'Note text' }).fill('Ship the pricing page');
        await p.keyboard.press('Escape');
        await plane().getByTestId('canvas-note').filter({ hasText: 'Ship the pricing page' }).waitFor();
      });
      await s.step('note: each of the six colours paints it', async () => {
        const note = plane().getByTestId('canvas-note').filter({ hasText: 'Ship the pricing page' });
        const COLORS = { yellow: 'rgb(255, 243, 184)', green: 'rgb(227, 243, 231)', blue: 'rgb(221, 236, 250)', pink: 'rgb(252, 226, 233)', purple: 'rgb(239, 232, 251)', grey: 'rgb(232, 236, 233)' };
        for (const [name, rgb] of Object.entries(COLORS)) {
          await ed().getByRole('button', { name: `Note colour ${name}` }).click();
          await until(async () => (await note.evaluate((e) => getComputedStyle(e).backgroundColor)) === rgb, `note is ${name}`);
        }
        await ed().getByRole('button', { name: 'Note colour pink' }).click();
      });
      await s.step('text: the Text tool, its words and its size', async () => {
        await ed().getByRole('button', { name: 'Text', exact: true }).click();
        // clear of the panel, which is open for the note
        await plane().click({ position: { x: 740, y: 100 } });
        const field = plane().getByRole('textbox', { name: 'Text', exact: true });
        await field.fill('Launch checklist');
        await p.keyboard.press('Enter');
        const label = plane().getByTestId('canvas-label').filter({ hasText: 'Launch checklist' });
        await label.waitFor();
        await ed().getByRole('button', { name: 'Text size large', exact: true }).click();
        await ed().getByRole('button', { name: 'Text size large', exact: true, pressed: true }).waitFor();
        await until(async () => (await label.evaluate((e) => getComputedStyle(e).fontSize)) === '40px', 'label is 40px');
        await ed().getByRole('button', { name: 'Text size small', exact: true }).click();
        await until(async () => (await label.evaluate((e) => getComputedStyle(e).fontSize)) === '16px', 'label is 16px');
        // double click edits it again
        // a real double click (the plane captures the pointer, so the event comes to the plane; it used to edit nothing)
        await label.dblclick();
        await plane().getByRole('textbox', { name: 'Text', exact: true }).fill('Launch checklist v2');
        await p.keyboard.press('Enter');
        await plane().getByTestId('canvas-label').filter({ hasText: 'Launch checklist v2' }).waitFor();
      });
      await s.step('arrow: join the note to a board, give it a label, undo and redo', async () => {
        await ed().getByRole('button', { name: 'Arrow', exact: true }).click();
        await plane().getByTestId('canvas-note').click();
        const bb = await plane().locator('[data-testid="canvas-board"]').first().boundingBox();
        await p.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2);
        const line = plane().locator('line[data-kind="arrow"]');
        await line.waitFor({ state: 'attached' });
        const lb = await line.boundingBox();
        await p.mouse.dblclick(lb.x + lb.width / 2, lb.y + lb.height / 2);
        const words = p.getByTestId('canvas-arrow-dialog');
        await words.getByRole('textbox', { name: 'Words' }).fill('depends on');
        await words.getByRole('button', { name: 'Save' }).click();
        await words.waitFor({ state: 'detached' });
        await plane().focus();
        // the first undo takes the label back, the second the arrow
        for (let i = 0; i < 2; i++) { await p.keyboard.down('Control'); await p.keyboard.press('z'); await p.keyboard.up('Control'); }
        await until(async () => (await line.count()) === 0, 'undo removed the arrow');
        await p.keyboard.down('Control'); await p.keyboard.press('y'); await p.keyboard.up('Control');
        await until(async () => (await line.count()) === 1, 'redo brought the arrow back');
      });
      await s.step('board: drag to move, a handle resizes, a box selects both, the arrow keys nudge', async () => {
        const lab = boardLabel('pricing');
        const b0 = await lab.boundingBox();
        await p.mouse.move(b0.x + 20, b0.y + 8);
        await p.mouse.down();
        await p.mouse.move(b0.x + 20, b0.y + 48, { steps: 8 });
        await p.mouse.up();
        await until(async () => Math.abs((await lab.boundingBox()).y - b0.y) > 20, 'the board moved');
        // the panel of the frame took room: fit again, so that the corner is in sight
        await plane().focus();
        await p.keyboard.press('0');
        const h = plane().locator('[data-handle="se"]');
        await h.waitFor();
        const hb = await h.boundingBox();
        await p.mouse.move(hb.x + 4, hb.y + 4);
        await p.mouse.down();
        await p.mouse.move(hb.x - 60, hb.y - 40, { steps: 8 });
        await p.mouse.up();
        await until(async () => { const t = await lab.innerText(); return /\d+ × \d+/.test(t) && !/1280 × 800/.test(t); }, 'the board was resized');
        const pb = await plane().boundingBox();
        await p.mouse.move(pb.x + 5, pb.y + 5);
        await p.mouse.down();
        await p.mouse.move(pb.x + pb.width - 5, pb.y + pb.height - 70, { steps: 8 });
        await p.mouse.up();
        await boards(3);
        await p.keyboard.press('Shift+ArrowRight');
        await p.keyboard.press('Escape');
        await ed().getByRole('button', { name: 'Fit', exact: true }).click();
      });
      await s.step('frames list: find a frame, drag a row to set the order, a click jumps to the frame', async () => {
        const rows = ed().getByTestId('canvas-board-row');
        await rows.nth(2).waitFor();
        await ed().getByTestId('canvas-find-btn').click();
        const find = ed().getByTestId('canvas-find');
        await find.fill('PRI');
        await rows.filter({ hasText: 'pricing' }).waitFor();
        await ed().getByRole('heading', { name: 'Frames · 1 found' }).waitFor();
        if ((await rows.count()) !== 1) throw new Error('the search should leave one frame');
        await find.fill('zzz');
        await ed().getByText('No frame on this page is named like that.').waitFor();
        await find.press('Escape');
        await find.waitFor({ state: 'detached' });
        await rows.nth(2).waitFor();
        // the numbers show on the plane while the list is open; dragging pricing above landing swaps them
        await plane().getByTestId('canvas-order-badge').first().waitFor();
        await rows.filter({ hasText: 'pricing' }).dragTo(rows.filter({ hasText: 'landing' }), { targetPosition: { x: 60, y: 4 } });
        await until(async () => /pricing/.test(await rows.first().innerText()), 'pricing is first in the order');
        await plane().focus();
        await p.keyboard.press('1');
        const at = await boardLabel('landing').boundingBox().catch(() => null);
        await rows.filter({ hasText: 'landing' }).locator('button').first().click();
        await ed().getByRole('toolbar', { name: 'Frame landing' }).waitFor();
        await until(async () => { const b = await boardLabel('landing').boundingBox(); const pl = await plane().boundingBox(); return b.x >= pl.x && b.y >= pl.y && b.y < pl.y + pl.height; }, `the frame is on screen (it was at ${JSON.stringify(at)})`);
        await ed().getByRole('button', { name: 'Fit', exact: true }).click();
      });
      await s.step('the left panel folds into a rail and comes back; the page is then named in the top bar', async () => {
        await ed().getByTestId('canvas-left-hide').click();
        await ed().getByTestId('canvas-left').waitFor({ state: 'detached' });
        await ed().getByTestId('canvas-page-link').getByText('Page 1').waitFor();
        await keepLists();
        await ed().getByTestId('canvas-left-hide').waitFor();
      });
      await s.step('frame menu: rename, sizes, fit height and a custom size', async () => {
        const size = async (item) => { await frameItem('Pricing v1', 'canvas-menu-size'); await p.getByRole('menuitem', { name: item }).or(p.getByRole('menuitemcheckbox', { name: item })).or(p.getByRole('menuitemradio', { name: item })).first().click(); };
        await frameItem('pricing', 'canvas-menu-rename');
        await ed().getByTestId('canvas-frame-name').fill('Pricing v1');
        await p.keyboard.press('Enter');
        await boardLabel('Pricing v1').waitFor();
        await frameItem('Pricing v1', 'canvas-menu-size');
        for (const m of ['1280 × 800', '1440 × 900', '1920 × 1080', '820 × 1180']) await p.getByRole('menu').getByText(m).waitFor();
        await p.keyboard.press('Escape');
        if (await p.getByRole('menu').count()) await p.keyboard.press('Escape');
        await size(/^Phone/);
        await zoomToSelected();
        await boardLabel('Pricing v1').filter({ hasText: '390 × 844' }).waitFor();
        await size(/^Fit the height/);
        await until(async () => { const t = await boardLabel('Pricing v1').innerText(); return /390 × \d+/.test(t) && !/390 × 844/.test(t); }, 'the height fits the page');
        await size(/^Custom/);
        const d = p.getByTestId('canvas-size-dialog');
        await d.getByRole('textbox', { name: 'Width' }).fill('wide');
        await d.getByText('Type whole numbers.').waitFor();
        if (await d.getByRole('button', { name: 'Change size' }).isEnabled()) throw new Error('words are taken as a width');
        await d.getByRole('textbox', { name: 'Width' }).fill('900');
        await d.getByRole('textbox', { name: 'Height' }).fill('500');
        await d.getByRole('button', { name: 'Change size' }).click();
        await d.waitFor({ state: 'detached' });
        await zoomToSelected();
        await boardLabel('Pricing v1').filter({ hasText: '900 × 500' }).waitFor();
        await size(/^Desktop/);
        await zoomToSelected();
        await boardLabel('Pricing v1').filter({ hasText: '1280 × 800' }).waitFor();
        await ed().getByRole('button', { name: 'Fit', exact: true }).click();
      });
      await s.step('board menu: replace the content of a board with another page', async () => {
        await menuOf('Pricing v1');
        const [chooser] = await Promise.all([p.waitForEvent('filechooser'), p.getByTestId('canvas-menu-replace').click()]);
        await chooser.setFiles(fx.pricing2);
        // zoomed on the board (2) it is drawn live
        await plane().focus();
        await p.keyboard.press('2');
        await plane().frameLocator('iframe[title="Pricing v1"]').getByText('Pricing page v2').waitFor();
        await ed().getByRole('button', { name: 'Fit', exact: true }).click();
      });
      await s.step('board menu: duplicate, copy the link, copy as an image, delete the copy', async () => {
        await menuOf('Pricing v1');
        await p.getByRole('menuitem', { name: /^Duplicate/ }).click();
        await boards(4);
        // the copy is placed to the right of the others, out of view: Fit first (clicking it where it is would scroll the plane)
        await ed().getByRole('button', { name: 'Fit', exact: true }).click();
        await menuOf('Pricing v1 copy');
        await p.getByTestId('canvas-menu-link').click();
        await message(/Link copied/);
        const link = await p.evaluate(() => navigator.clipboard.readText());
        if (!/canvas:cv_[0-9a-f]{8}#b_/.test(link)) throw new Error('link: ' + link);
        await menuOf('Pricing v1 copy');
        await p.getByTestId('canvas-menu-picture').click();
        await message(/is copied as a picture|Could not copy the picture/);
        await menuOf('Pricing v1 copy');
        await p.getByTestId('canvas-menu-delete').click();
        await boards(3);
        await ed().getByTestId('canvas-message').getByText('Deleted “Pricing v1 copy”.').waitFor();
      });
      await s.step('frame menu: download the files, a picture, a drawing and a moving picture of a frame', async () => {
        for (const [kind, ext] of [['zip', '.zip'], ['png', '.png'], ['svg', '.svg'], ['gif', '.gif']]) {
          await frameItem('Pricing v1', 'canvas-menu-download');
          const [d] = await Promise.all([p.waitForEvent('download', { timeout: 20000 }).catch(async () => { throw new Error(`no download for ${kind}: ${JSON.stringify(await ed().getByTestId('canvas-message').allInnerTexts())}`); }), p.getByTestId(`canvas-download-${kind}`).click()]);
          if (!d.suggestedFilename().endsWith(ext)) throw new Error(`${kind}: ${d.suggestedFilename()}`);
        }
      });
      await s.step('⋯ menu: Download of the canvas, of the selected frame and of the page, the document, the link', async () => {
        await p.keyboard.press('Escape');
        const grab = async (kind) => {
          await more('canvas-menu-download');
          const [d] = await Promise.all([p.waitForEvent('download', { timeout: 30000 }), p.getByTestId(`canvas-download-${kind}`).click()]);
          return d.suggestedFilename();
        };
        const all = await grab('zip');
        if (!/^Launch.plan.*\.zip$/.test(all)) throw new Error('zip: ' + all);
        const ov = await grab('page');
        if (!/Launch.plan.*\.png$/.test(ov)) throw new Error('page: ' + ov);
        await boardLabel('Pricing v1').click();
        const one = await grab('zip');
        if (!/Pricing/.test(one)) throw new Error('frame zip: ' + one);
        await more('canvas-menu-download');
        const [popup] = await Promise.all([p.waitForEvent('popup'), p.getByTestId('canvas-download-pdf').click()]);
        await popup.close();
        await more('canvas-copy-link');
        await message(/Link copied/);
        const link = await p.evaluate(() => navigator.clipboard.readText());
        if (!/canvas:cv_[0-9a-f]{8}/.test(link)) throw new Error('link: ' + link);
        await more();
        for (const t of ['canvas-save-copy', 'canvas-code-view', 'canvas-design-system-btn', 'canvas-keys-btn', 'canvas-open-tab-btn', 'canvas-popout-btn', 'canvas-move-docs-btn']) await p.getByTestId(t).waitFor();
        await p.keyboard.press('Escape');
      });
      await s.step('Done: the editor closes and the description holds the canvas as a card with Show… and Edit canvas', async () => {
        await ed().getByTestId('canvas-done').click();
        await ed().waitFor({ state: 'detached' });
        await dlg().locator('[data-canvas]').waitFor();
        await dlg().locator('[data-canvas-name]').filter({ hasText: 'Launch plan' }).waitFor();
        await dlg().getByRole('button', { name: 'Show…' }).waitFor();
      });
      await s.step('embed settings: One frame narrows the card to that board', async () => {
        await dlg().getByRole('button', { name: 'Show…' }).click();
        const d = p.getByRole('dialog', { name: 'Embed settings' });
        for (const o of ['Whole canvas', 'One frame', 'Link only']) await d.getByRole('button', { name: new RegExp(`^${o}`) }).waitFor();
        await d.getByRole('button', { name: 'pattern', exact: true }).click();
        await d.waitFor({ state: 'detached' });
        await dlg().locator('[data-canvas][data-fragment^="b_"]').waitFor();
        // Cancel leaves it as it is
        await dlg().getByRole('button', { name: 'Show…' }).click();
        await d.getByRole('button', { name: 'Cancel' }).click();
        await d.waitFor({ state: 'detached' });
      });
      await s.step('leave the editor: the card shows one board, View full size opens Present at it', async () => {
        await dlg().getByRole('heading', { level: 2 }).click();
        await s.settle(2500);
        const emb = dlg().getByTestId('canvas-embed');
        await emb.getByText('pattern · Launch plan').waitFor();
        await emb.getByText('1 frame').waitFor();
        await emb.hover();
        await emb.getByTestId('canvas-view').click();
        const v = p.getByRole('dialog', { name: 'Launch plan' });
        await named(v, 'pattern');
        await v.getByTestId('present-exit').click();
        await v.waitFor({ state: 'detached' });
      });
      await s.step('embed settings: Whole canvas brings all boards back', async () => {
        await dlg().getByText('Boards for this ticket:').click();
        await dlg().getByRole('button', { name: 'Show…' }).click();
        await p.getByRole('dialog', { name: 'Embed settings' }).getByTestId('canvas-show-canvas').click();
        await dlg().locator('[data-canvas]:not([data-fragment])').waitFor();
        await dlg().getByRole('heading', { level: 2 }).click();
        await s.settle(2500);
        await dlg().getByTestId('canvas-embed').getByText(/^\d+ frames$/).waitFor();
      });
      await s.step('the embed card: Edit opens the canvas again, Copy link and Download work', async () => {
        const emb = dlg().getByTestId('canvas-embed');
        await emb.hover();
        await emb.getByTestId('canvas-copy-link').click();
        await p.getByText('Link copied').first().waitFor();
        const [d] = await Promise.all([p.waitForEvent('download'), emb.getByTestId('canvas-download').click()]);
        if (!/\.zip$/.test(d.suggestedFilename())) throw new Error('download: ' + d.suggestedFilename());
        await emb.getByTestId('canvas-edit').click();
        await p.getByRole('dialog', { name: 'Canvas Launch plan' }).waitFor();
        await plane().getByTestId('canvas-label').filter({ hasText: 'Launch checklist v2' }).waitFor();
        await boards(3);
      });
      await s.step('comment: the board tool opens the pin box; typing @ offers the people', async () => {
        await boardLabel('landing').click();
        await ed().getByTestId('canvas-board-comment').click();
        const draft = ed().getByTestId('canvas-pin-draft');
        await draft.getByTestId('canvas-pin-input').waitFor();
        await draft.getByTestId('canvas-pin-input').fill('Check the hero text with @Ad');
        await p.getByRole('listbox', { name: 'Mention a member' }).getByRole('option', { name: /Ada/ }).click();
        await draft.getByTestId('canvas-pin-input').filter({ hasText: /@Ada/ }).waitFor();
      });
      await s.step('comment: post it on the frame; the pin and the list show the mention', async () => {
        await ed().getByTestId('canvas-pin-input-submit').click();
        await ed().getByTestId('canvas-pin-draft').waitFor({ state: 'detached' });
        await plane().getByRole('button', { name: 'Comment 1' }).waitFor();
        await ed().getByRole('button', { name: /^Comments/ }).filter({ hasText: '1' }).first().waitFor();
        if (!(await ed().getByTestId('canvas-comments').count())) await ed().getByTestId('canvas-comments-btn').click();
        await closeCard();
        const th = ed().getByTestId('canvas-comments').getByTestId('canvas-thread').first();
        await th.getByText('Check the hero text with').waitFor();
        // the mention is its own chip, not part of the sentence's text
        await th.getByText('@Ada', { exact: true }).waitFor();
        await th.getByText('landing', { exact: true }).waitFor();
      });
      await s.step('comment: the Comment tool pins to the plane; Esc and Cancel leave the box', async () => {
        await ed().getByTestId('canvas-tool-comment').click();
        await plane().click({ position: { x: 300, y: 120 } });
        const draft = ed().getByTestId('canvas-pin-draft');
        await draft.getByTestId('canvas-pin-input').fill('Plane note for later');
        // Escape asks before typed words are thrown away
        await p.keyboard.press('Escape');
        await discard('Keep writing');
        await p.keyboard.press('Escape');
        await discard('Discard');
        await draft.waitFor({ state: 'detached' });
        await ed().getByTestId('canvas-tool-comment').click();
        await plane().click({ position: { x: 300, y: 120 } });
        await draft.getByTestId('canvas-pin-input').fill('Plane note for later');
        await draft.getByRole('button', { name: 'Cancel' }).click();
        await discard('Discard');
        await draft.waitFor({ state: 'detached' });
        await ed().getByTestId('canvas-tool-comment').click();
        await plane().click({ position: { x: 300, y: 120 } });
        await draft.getByTestId('canvas-pin-input').fill('Plane note for later');
        await ed().getByTestId('canvas-pin-input-submit').click();
        await plane().getByRole('button', { name: 'Comment 2' }).waitFor();
        await ed().getByTestId('canvas-comments').getByText('Plane note for later').first().waitFor();
      });
      await s.step('comments panel: reply, resolve, the filters, reopen', async () => {
        const panel = ed().getByTestId('canvas-comments');
        const card = (text) => panel.getByTestId('canvas-thread').filter({ hasText: text });
        const chip = (name) => panel.getByRole('group', { name: 'Filter comments' }).getByRole('button', { name, exact: true });
        await closeCard();
        await card('hero text').click();
        const open = ed().getByTestId('canvas-thread-card');
        await open.getByPlaceholder(/reply/).fill('Looks fine to me');
        await open.getByRole('button', { name: 'Reply' }).click();
        await open.getByText('Looks fine to me').waitFor();
        await open.getByRole('button', { name: 'Resolve' }).click();
        await message('Comment resolved');
        await card('hero text').waitFor({ state: 'detached' });
        await card('Plane note').waitFor();
        await chip('Resolved').click();
        await card('hero text').getByText('Resolved').waitFor();
        await card('hero text').getByText('1 reply').waitFor();
        await panel.getByRole('button', { name: 'Reopen' }).waitFor();
        if (await card('Plane note').count()) throw new Error('an open thread shows under Resolved');
        await chip('Open').click();
        await boardLabel('pattern').click();
        await chip('This frame').click();
        await panel.getByText('No comments match these filters.').waitFor();
        await chip('This frame').click();
        await chip('Mine').click();
        await card('Plane note').waitFor();
        await chip('Mine').click();
        await chip('Written by AI').click();
        await panel.getByText('No comments match these filters.').waitFor();
        await panel.getByRole('button', { name: 'Show all open comments' }).click();
        await chip('Resolved').click();
        await panel.getByRole('button', { name: 'Reopen' }).click();
        await chip('Open').click();
        await card('hero text').waitFor();
      });
      await s.step('comments panel: Create ticket, Copy link, delete a comment', async () => {
        const panel = ed().getByTestId('canvas-comments');
        const card = (text) => panel.getByTestId('canvas-thread').filter({ hasText: text });
        const open = ed().getByTestId('canvas-thread-card');
        await card('hero text').click();
        await open.getByRole('button', { name: 'Create ticket' }).click();
        await message(/^Ticket created/);
        await open.getByRole('button', { name: 'Copy link' }).click();
        await message(/Link copied/);
        await closeCard();
        await card('Plane note').click();
        await open.getByRole('button', { name: 'Delete thread' }).first().click();
        const ask = p.getByTestId('canvas-delete-thread');
        await ask.getByRole('heading', { name: 'Delete this thread?' }).waitFor();
        await ask.getByRole('button', { name: 'Delete' }).click();
        await ask.waitFor({ state: 'detached' });
        await card('Plane note').waitFor({ state: 'detached' });
        await plane().getByRole('button', { name: 'Comment 2' }).waitFor({ state: 'detached' });
        await ed().getByTestId('canvas-right-hide').click();
        await ed().getByRole('button', { name: /Show panel: Comments/ }).click();
        await panel.waitFor();
        await ed().getByTestId('canvas-right-hide').click();
      });
      await s.step('duplicate, then Ctrl+Z and Ctrl+Shift+Z: the copy goes and comes back, also on the server', async () => {
        const saved = async () => (await (await api('GET', `/canvases/${canvasId}`, 'user')).json()).doc.boards.length;
        const n = await plane().getByTestId('canvas-board').count();
        await boardLabel('landing').click();
        await p.keyboard.press('Control+d');
        await until(async () => (await plane().getByTestId('canvas-board').count()) === n + 1, 'the copy is there');
        await p.keyboard.press('Control+z');
        await until(async () => (await saved()) === n, 'the server has it no more');
        await p.keyboard.press('Control+Shift+z');
        await until(async () => (await saved()) === n + 1, 'the server has it again');
        await p.keyboard.press('Control+z');
        await until(async () => (await saved()) === n, 'and no more');
        // the plane is still where the copy was
        await ed().getByRole('button', { name: 'Fit', exact: true }).click();
      });
      await s.step('Escape leaves the code view, not the canvas', async () => {
        await codeOf('landing');
        const src = p.getByRole('dialog', { name: 'Edit landing' });
        await src.getByTestId('source-mode-split').waitFor();
        await p.keyboard.press('Escape');
        await src.waitFor({ state: 'detached' });
        await plane().waitFor();
      });
      await s.step('source editor: open a board, change the width of the preview and the text, add a file', async () => {
        await codeOf('landing');
        const src = p.getByRole('dialog', { name: 'Edit landing' });
        await splitView(src);
        // opening the editor only reads the source: the board is locked at the first edit, so an AI can still
        // change it while someone just looks
        await src.getByTestId('canvas-not-locked').waitFor();
        await src.getByText('Live preview').waitFor();
        await src.getByText(/^1 line|^\d+ lines? ·/).waitFor();
        const text = src.getByRole('textbox', { name: /^Source of / });
        await text.waitFor();
        s.note('file tabs', await src.getByRole('tab').allInnerTexts());
        const frame = src.getByTestId('canvas-source-preview');
        await src.frameLocator('iframe[title="Live preview"]').getByText('Landing page').waitFor();
        const width = async () => frame.evaluate((e) => e.style.width);
        const group = src.getByRole('group', { name: 'Viewport category' });
        for (const [cat, w] of [['phone', '390px'], ['tablet', '820px'], ['desktop', '1280px']]) {
          await group.getByTestId(`viewport-cat-${cat}`).click();
          await group.getByTestId(`viewport-cat-${cat}`).and(p.locator('[aria-pressed="true"]')).waitFor();
          await until(async () => (await width()) === w, `the preview is ${w} wide`);
        }
        await src.getByTestId('viewport-presets-btn').click();
        await p.getByTestId('viewport-presets-menu').getByRole('button', { name: /Full \(100%\)/ }).click();
        await until(async () => (await width()) === '100%', 'the preview is full width');
        await text.click();
        await p.keyboard.press('Control+End');
        await p.keyboard.type('\n<p>Edited in the source editor</p>');
        await src.getByTestId('canvas-locked-for-you').waitFor();
        await src.frameLocator('iframe[title="Live preview"]').getByText('Edited in the source editor').waitFor();
        // a file that is not text is refused with a message; Back to editor closes it
        const add = p.getByTestId('canvas-add-code-file');
        await src.getByRole('button', { name: '+ Add file' }).click();
        await add.getByRole('textbox').fill('photo.png');
        await p.keyboard.press('Enter');
        await src.getByTestId('canvas-source-error').getByText(/Add an \.html, \.css/).waitFor();
        await src.getByRole('button', { name: 'Back to editor' }).click();
        await src.getByTestId('canvas-source-error').waitFor({ state: 'detached' });
        await src.getByRole('button', { name: '+ Add file' }).click();
        await add.getByRole('textbox').fill('style.css');
        await p.keyboard.press('Enter');
        await add.waitFor({ state: 'detached' });
        await src.getByRole('tab', { name: 'style.css' }).click();
        await src.getByRole('textbox', { name: 'Source of style.css' }).fill('h1 { color: rgb(200, 0, 0); }');
        await src.getByRole('tab', { name: /landing|index/ }).click();
        await text.click();
        await p.keyboard.press('Control+End');
        await p.keyboard.type('\n<link rel="stylesheet" href="style.css">');
        await src.getByText('Draft kept on this computer').first().waitFor();
      });
      await s.step('source editor: Cancel leaves a draft, opening it again offers the draft; Save to canvas draws the new page', async () => {
        const src = p.getByRole('dialog', { name: 'Edit landing' });
        await src.getByTestId('canvas-source-cancel').click();
        await src.waitFor({ state: 'detached' });
        await codeOf('landing');
        await src.getByText('Draft kept on this computer').first().waitFor();
        await splitView(src);
        await src.getByRole('tab', { name: 'style.css' }).waitFor();
        await src.getByRole('textbox', { name: /^Source of / }).click();
        await p.keyboard.press('Control+s');
        await src.waitFor({ state: 'detached' });
        await message('Saved “landing”.');
        await plane().focus();
        await p.keyboard.press('2');
        const live = plane().frameLocator('iframe[title="landing"]');
        await live.getByText('Edited in the source editor').waitFor();
        await ed().getByRole('button', { name: 'Fit', exact: true }).click();
      });
      await s.step('lock: another person editing a board shows a ribbon and blocks Replace, Delete and typing in the code', async () => {
        const board = await boardOf('landing');
        const r = await api('POST', `/canvases/${canvasId}/boards/${board.id}/lock`, 'Ada');
        if (!r.ok()) throw new Error('lock: ' + r.status());
        await boardLabel('landing').click();
        await plane().getByTestId('canvas-lock-ribbon').filter({ hasText: 'Ada is editing' }).waitFor({ timeout: 15000 });
        // its content cannot be replaced meanwhile
        await menuOf('landing');
        if ((await p.getByTestId('canvas-menu-replace').getAttribute('aria-disabled')) !== 'true') throw new Error('Replace should be off while Ada edits');
        await p.keyboard.press('Escape');
        await plane().focus();
        await p.keyboard.press('Delete');
        await p.getByText('Ada is editing “landing”. Try again when they finish.').first().waitFor();
        // the key still opens the source to read; the first edit says who has it
        await p.keyboard.press('e');
        const look = p.getByRole('dialog', { name: 'Edit landing' });
        await look.getByTestId('canvas-not-locked').waitFor();
        await splitView(look);
        await look.getByRole('textbox', { name: /^Source of / }).click();
        await p.keyboard.type(' ');
        const blocked = p.getByRole('alertdialog', { name: 'Someone else is editing' });
        await blocked.getByText('Ada is editing landing').waitFor();
        await blocked.getByText(/You can still look, comment and move the frame/).waitFor();
        await blocked.getByRole('button', { name: 'OK' }).click();
        await blocked.waitFor({ state: 'detached' });
        await api('DELETE', `/canvases/${canvasId}/boards/${board.id}/lock`, 'Ada');
        await plane().getByTestId('canvas-lock-ribbon').waitFor({ state: 'detached', timeout: 15000 });
      }, { expectConsole: true });
      await s.step('source editor: the lock is lost, Save says so; Back to editor, Copy my source, Save as new board', async () => {
        const board = await boardOf('landing');
        await codeOf('landing');
        const src = p.getByRole('dialog', { name: 'Edit landing' });
        await splitView(src);
        // the lock is taken by the first edit
        await src.getByRole('textbox', { name: /^Source of / }).click();
        await p.keyboard.press('Control+End');
        await p.keyboard.type(' ');
        await src.getByTestId('canvas-locked-for-you').waitFor();
        // the lock ends under the editor (a restart, or the idle time) and Ada takes the board
        await api('DELETE', `/canvases/${canvasId}/boards/${board.id}/lock`, 'user');
        await api('POST', `/canvases/${canvasId}/boards/${board.id}/lock`, 'Ada');
        await src.getByRole('textbox', { name: /^Source of / }).fill('<h1>Landing page</h1><p>My unsaved version</p>');
        await src.getByTestId('canvas-source-save').click();
        const err = src.getByTestId('canvas-source-error');
        await err.waitFor();
        s.note('save error', await err.innerText());
        await err.getByRole('button', { name: 'Back to editor' }).click();
        await err.waitFor({ state: 'detached' });
        const lost = src.getByTestId('canvas-lock-lost');
        await lost.getByText('Your lock on landing ended').waitFor();
        await lost.getByRole('button', { name: 'Copy my source' }).click();
        await lost.getByRole('button', { name: 'Copied' }).waitFor();
        await lost.getByRole('button', { name: 'Save as new frame' }).click();
        await src.waitFor({ state: 'detached' });
        await boards(4);
        await ed().getByRole('button', { name: 'Fit', exact: true }).click();
        await boardLabel('landing \\(mine\\)').waitFor();
        await api('DELETE', `/canvases/${canvasId}/boards/${board.id}/lock`, 'Ada');
      }, { expectConsole: true });
      await s.step('source editor: a newer saved version is reported, the source can be kept as a new board', async () => {
        const board = await boardOf('landing');
        await codeOf('landing');
        const src = p.getByRole('dialog', { name: 'Edit landing' });
        await splitView(src);
        // the lock is taken by the first edit
        await src.getByRole('textbox', { name: /^Source of / }).click();
        await p.keyboard.press('Control+End');
        await p.keyboard.type(' ');
        await src.getByTestId('canvas-locked-for-you').waitFor();
        const fresh = await (await api('GET', `/canvases/${canvasId}/boards/${board.id}/source`, 'Ada')).json();
        await api('DELETE', `/canvases/${canvasId}/boards/${board.id}/lock`, 'user');
        await api('POST', `/canvases/${canvasId}/boards/${board.id}/lock`, 'Ada');
        const put = await api('PUT', `/canvases/${canvasId}/boards/${board.id}/content`, 'Ada', {
          files: [{ path: fresh.entry, text: '<h1>Landing page</h1><p>Ada saved this</p>' }], entry: fresh.entry, base_content_rev: fresh.rev, release: true,
        });
        if (!put.ok()) throw new Error('Ada save: ' + put.status() + ' ' + (await put.text()));
        await src.getByRole('textbox', { name: /^Source of / }).fill('<h1>Landing page</h1><p>Mine, from an older base</p>');
        await src.getByTestId('canvas-source-save').click();
        const err = src.getByTestId('canvas-source-error');
        await err.waitFor();
        s.note('conflict error', await err.innerText());
        await err.getByText('Ada saved a newer version', { exact: true }).waitFor();
        await err.getByRole('button', { name: 'Save as new frame' }).click();
        await src.waitFor({ state: 'detached' });
        await boards(5);
        await ed().getByRole('button', { name: 'Fit', exact: true }).click();
      }, { expectConsole: true });
      await s.step('conflict: Ada saves the same note first, the card offers Load theirs', async () => {
        await makeConflict('Ada v1');
        const card = ed().getByTestId('canvas-conflict');
        await card.getByText('Ada saved a newer version').waitFor();
        for (const b of ['Save as copy', 'Load theirs', 'Replace theirs']) await card.getByRole('button', { name: b }).waitFor();
        await card.getByRole('button', { name: 'Load theirs' }).click();
        await card.waitFor({ state: 'detached' });
        await plane().getByTestId('canvas-note').filter({ hasText: 'Ada v1' }).waitFor();
      }, { expectConsole: true });
      await s.step('conflict: Replace theirs saves this plane over the newer one', async () => {
        await makeConflict('Ada v2');
        const card = ed().getByTestId('canvas-conflict');
        await card.getByRole('button', { name: 'Replace theirs' }).click();
        await card.waitFor({ state: 'detached' });
        await ed().getByRole('button', { name: 'Fit', exact: true }).click();
        await plane().getByTestId('canvas-note').filter({ hasText: 'Ada v1' }).waitFor();
        await until(async () => (await (await api('GET', `/canvases/${canvasId}`, 'user')).json()).doc.notes[0].text === 'Ada v1', 'the server holds this plane');
      }, { expectConsole: true });
      await s.step('conflict: Save as copy keeps this plane as a second canvas and takes theirs', async () => {
        await makeConflict('Ada v3');
        const card = ed().getByTestId('canvas-conflict');
        await card.getByRole('button', { name: 'Save as copy' }).click();
        await message(/^Saved as “/);
        await card.waitFor({ state: 'detached' });
        await plane().getByTestId('canvas-note').filter({ hasText: 'Ada v3' }).waitFor();
      }, { expectConsole: true });
      await s.step('a note being typed while Ada rewrites it is not written over hers: the card asks', async () => {
        const note = plane().getByTestId('canvas-note').filter({ hasText: 'Ada v3' });
        await note.dblclick();
        const box = plane().getByRole('textbox', { name: 'Note text' });
        await box.fill('Mine, typed meanwhile');
        const cur = await (await api('GET', `/canvases/${canvasId}`, 'Ada')).json();
        // the editor picks up her save by itself; the box stays open with this person's words
        const picked = p.waitForResponse(async (r) => r.request().method() === 'GET' && r.url().endsWith(`/canvases/${canvasId}`) && (await r.json()).rev > cur.rev, { timeout: 30000 });
        const r = await api('PATCH', `/canvases/${canvasId}`, 'Ada', { base_rev: cur.rev, upsert: { notes: [{ ...cur.doc.notes[0], text: 'Ada v4' }] } });
        if (!r.ok()) throw new Error('Ada save: ' + r.status() + ' ' + (await r.text()));
        await picked;
        await p.keyboard.press('Escape');
        const card = ed().getByTestId('canvas-conflict');
        await card.getByText('Ada saved a newer version').waitFor();
        await card.getByRole('button', { name: 'Load theirs' }).click();
        await card.waitFor({ state: 'detached' });
        await plane().getByTestId('canvas-note').filter({ hasText: 'Ada v4' }).waitFor();
      }, { expectConsole: true });
      await s.step('a change made just before a reload is kept', async () => {
        const label = plane().getByTestId('canvas-label').filter({ hasText: 'Launch checklist v2' });
        await label.dblclick();
        await plane().getByRole('textbox', { name: 'Text', exact: true }).fill('Launch checklist v3');
        await p.keyboard.press('Enter');
        // at once: the save that is on its way has not gone out yet
        await p.reload();
        await plane().getByTestId('canvas-label').filter({ hasText: 'Launch checklist v3' }).waitFor({ timeout: 20000 });
        await until(async () => (await (await api('GET', `/canvases/${canvasId}`, 'user')).json()).doc.labels.some((l) => l.text === 'Launch checklist v3'), 'the server holds the words');
      }, { expectConsole: true });
      await s.step('Save a copy in the ⋯ menu makes a second canvas and copies its link', async () => {
        await more('canvas-save-copy');
        await message(/^Saved as “/);
        const clip = await p.evaluate(() => navigator.clipboard.readText());
        if (!/canvas:cv_[0-9a-f]{8}/.test(clip) || clip.includes(canvasId)) throw new Error('clipboard: ' + clip);
      });
      await s.step('Done again; the card is back, Edit opens History', async () => {
        await ed().getByTestId('canvas-done').click();
        await ed().waitFor({ state: 'detached' });
        const emb = dlg().getByTestId('canvas-embed');
        await emb.hover();
        await emb.getByTestId('canvas-edit').click();
        await ed().getByTestId('canvas-history-btn').click();
        const h = ed().getByRole('complementary', { name: 'History' });
        await h.getByText('Versions of the whole canvas.').waitFor();
        const vs = h.getByTestId('canvas-version');
        await until(async () => (await vs.count()) >= 3, 'three versions');
        await vs.first().getByText('Version 3').waitFor();
        // the newest version has nothing to restore
        if (await h.getByTestId('canvas-restore').count()) throw new Error('the newest version offers Restore');
        await h.getByRole('button', { name: 'Name…' }).waitFor();
      });
      await s.step('history: compare version 3 with the one before, the source diff of the changed board', async () => {
        const h = ed().getByRole('complementary', { name: 'History' });
        await h.getByTestId('canvas-compare').click();
        const c = p.getByRole('dialog', { name: 'Compare versions' });
        await c.getByText('Version 3 compared with version 2').waitFor();
        await c.getByRole('button', { name: /^landing\s*Changed/ }).click();
        await c.getByText('Before', { exact: true }).waitFor();
        await c.getByText(/^After/).waitFor();
        await c.getByTestId('canvas-source-diff-btn').click();
        await c.locator('pre[class*="diff"]').getByText(/\+.*Ada saved this/).waitFor();
        await c.getByRole('button', { name: 'Close', exact: true }).click();
        await c.waitFor({ state: 'detached' });
      });
      await s.step('history: name a version, download its ZIP, restore it', async () => {
        const h = ed().getByRole('complementary', { name: 'History' });
        const vs = h.getByTestId('canvas-version');
        await vs.filter({ hasText: 'Version 2' }).click();
        // the version is shown on the plane, and nothing is changed by looking at it
        await ed().getByTestId('canvas-version-shown').getByText('You are looking at version 2. Nothing is changed.').waitFor();
        await h.getByRole('button', { name: 'Name…' }).click();
        await h.getByTestId('canvas-version-name').fill('Before comments');
        await p.keyboard.press('Enter');
        await vs.filter({ hasText: 'Version 2' }).getByText('Before comments').waitFor();
        const [d] = await Promise.all([p.waitForEvent('download'), h.getByRole('link', { name: /ZIP/ }).click()]);
        if (!/\.zip$/.test(d.suggestedFilename())) throw new Error('zip: ' + d.suggestedFilename());
        await h.getByTestId('canvas-restore').click();
        const ask = p.getByTestId('canvas-restore-ask');
        await ask.getByRole('heading', { name: 'Restore version 2?' }).waitFor();
        await ask.getByRole('button', { name: 'Restore' }).click();
        await message('Version 2 is back.');
        await ed().getByTestId('canvas-version-shown').waitFor({ state: 'detached' });
        await until(async () => (await vs.count()) >= 4, 'the restore made a version');
        await h.getByTestId('canvas-history-close').click();
        await h.waitFor({ state: 'detached' });
        // the restored plane has no comments' pins' note: the first state of the canvas
        await ed().getByTestId('canvas-done').click();
        await ed().waitFor({ state: 'detached' });
      });
      await s.step('Present: step through the frames with the buttons, the keys and the small frames', async () => {
        await dlg().getByRole('heading', { level: 2 }).click();
        await s.settle(2500);
        const emb = dlg().getByTestId('canvas-embed');
        await emb.hover();
        await emb.getByTestId('canvas-view').click();
        const v = p.getByRole('dialog', { name: 'Launch plan' });
        const bar = v.getByTestId('present-bar');
        await shownAt(v, 1);
        await bar.getByRole('button', { name: 'Next frame' }).click();
        await shownAt(v, 2);
        await bar.getByRole('button', { name: 'Previous frame' }).click();
        await shownAt(v, 1);
        await p.keyboard.press('ArrowRight');
        await shownAt(v, 2);
        await p.keyboard.press('Space');
        await shownAt(v, 3);
        await p.keyboard.press('ArrowLeft');
        await shownAt(v, 2);
        await goFrame(v, 'pattern');
      });
      await s.step('Present: the width of a frame, All frames (G), the page menu', async () => {
        const v = p.getByRole('dialog', { name: 'Launch plan' });
        const tools = v.getByTestId('present-tools');
        const width = () => v.getByTestId('present-board').locator('iframe').evaluate((e) => e.style.width);
        // a page with no width media query is a fixed frame: its size is written, there is nothing to switch
        await goFrame(v, 'landing');
        await tools.getByTestId('present-fixed').filter({ hasText: 'Fixed width · 1280 × 800' }).waitFor();
        if (await tools.getByTestId('present-phone').count()) throw new Error('device buttons on a fixed frame');
        // a responsive page (viewport tag and a width media query) can be seen at each width
        await goFrame(v, 'Pricing v1');
        for (const [device, px] of [['phone', 390], ['tablet', 820], ['desktop', 1280]]) {
          await tools.getByTestId(`present-${device}`).click();
          await tools.getByTestId(`present-${device}`).and(p.locator('[aria-pressed="true"]')).waitFor();
          await until(async () => (await width()) === `${px}px`, `the page is ${px} wide`);
        }
        await tools.getByRole('button', { name: 'All frames', exact: true }).click();
        const grid = v.getByTestId('present-grid');
        await grid.getByRole('button', { name: /landing/ }).first().waitFor();
        await p.keyboard.press('g');
        await grid.waitFor({ state: 'detached' });
        await p.keyboard.press('g');
        await grid.getByRole('button', { name: /pattern/ }).click();
        await grid.waitFor({ state: 'detached' });
        await v.getByTestId('present-page').click();
        await p.getByTestId('present-pages').getByRole('menuitemcheckbox', { name: /Ideas/ }).click();
        await v.getByText('This page has no frames yet.').waitFor();
        await v.getByTestId('present-page').click();
        await p.getByTestId('present-pages').getByRole('menuitemcheckbox', { name: /^Page 1/ }).click();
        await v.getByTestId('present-board').waitFor();
      });
      await s.step('Present: comments beside the frame, a new one with a mention, and Notes', async () => {
        const v = p.getByRole('dialog', { name: 'Launch plan' });
        await goFrame(v, 'landing');
        await v.getByTestId('present-comments-toggle').click();
        const side = v.getByTestId('present-comments');
        await side.getByTestId('present-comments-count').filter({ hasText: 'On this frame · 1' }).waitFor();
        await v.getByTestId('present-comment').click();
        await p.getByTestId('present-comment-pin').click();
        await v.getByTestId('board-annotator').click({ position: { x: 60, y: 60 } });
        const composer = v.getByTestId('present-composer');
        await composer.getByRole('textbox').fill('Seen in Present @Ad');
        await p.getByRole('listbox', { name: 'Mention a member' }).getByRole('option', { name: /Ada/ }).click();
        const send = composer.getByRole('button', { name: 'Send' });
        // the button is painted (its colour is one of the canvas, which Present has to carry too)
        await until(async () => (await send.evaluate((e) => getComputedStyle(e).backgroundColor)) !== 'rgba(0, 0, 0, 0)', 'Send has its colour');
        await send.click();
        await composer.waitFor({ state: 'detached' });
        await side.getByText(/Seen in Present/).waitFor();
        // both comments of this frame have their pin on the page
        const pins = v.getByTestId('present-board').getByRole('button', { name: /^Comment \d+$/ });
        await until(async () => (await pins.count()) === 2, 'two pins on the frame');
        await side.getByRole('button', { name: 'Resolved', exact: true }).click();
        await side.getByText('No resolved comments on this frame.').waitFor();
        await v.getByTestId('present-comments-toggle').click();
        await side.waitFor({ state: 'detached' });
        const notes = v.getByTestId('present-tools').getByRole('button', { name: 'Notes' });
        await notes.click();
        await v.getByTestId('present-tools').getByRole('button', { name: 'Notes', pressed: true }).waitFor();
        await notes.click();
        await v.getByTestId('present-exit').click();
        await v.waitFor({ state: 'detached' });
      });
      await s.step('Present: Open canvas goes to the editor at that frame; Try it, Stop, and Present from the editor', async () => {
        const emb = dlg().getByTestId('canvas-embed');
        await emb.hover();
        await emb.getByTestId('canvas-view').click();
        const v = p.getByTestId('canvas-present');
        await goFrame(v, 'landing');
        await v.getByTestId('canvas-open-editor').click();
        await ed().waitFor();
        await v.waitFor({ state: 'detached' });
        // the board it was opened at is selected: zoom to it so it is drawn live, then try the page
        await plane().focus();
        await p.keyboard.press('2');
        await frameItem('landing', 'canvas-board-try');
        await plane().getByTestId('canvas-try-stop').waitFor();
        await plane().getByTestId('canvas-try-stop').click();
        await plane().getByTestId('canvas-try-stop').waitFor({ state: 'detached' });
        await p.keyboard.press('i');
        await plane().getByTestId('canvas-try-stop').waitFor();
        await p.keyboard.press('Escape');
        await plane().getByTestId('canvas-try-stop').waitFor({ state: 'detached' });
        // one way to view: no second button for a larger picture of the selected frame
        if (await p.getByTestId('canvas-board-open').count()) throw new Error('a second view button is back');
        await plane().focus();
        await p.keyboard.press('p');
        const pr = p.getByTestId('canvas-present');
        await pr.waitFor();
        await named(pr, 'landing');
        // opened from the editor, it is already there: no "Open canvas", and Escape goes back to it
        if (await pr.getByTestId('canvas-open-editor').count()) throw new Error('Open canvas over the editor');
        await p.keyboard.press('Escape');
        await pr.waitFor({ state: 'detached' });
        await ed().waitFor();
        // P is Present here and "mark as pending" on the ticket below: the ticket leaves it to the editor (it used to open
        // "Mark ALP-1 as pending" under the editor)
        if (await p.getByText('Mark ALP-1 as pending').count()) throw new Error('the ticket below heard P');
        await ed().getByRole('button', { name: 'Fit', exact: true }).click();
      });
      await s.step('Board tool: add a file, an empty board; Sketch and Diagram are offered; a dropped file makes a board', async () => {
        await ed().getByTestId('canvas-tool-board').click();
        await ed().getByTestId('canvas-add-sketch').waitFor();
        await ed().getByTestId('canvas-add-diagram').waitFor();
        const [chooser] = await Promise.all([p.waitForEvent('filechooser'), ed().getByTestId('canvas-add-file').click()]);
        await chooser.setFiles(fx.extra);
        await boardLabel('extra').waitFor();
        await ed().getByTestId('canvas-tool-board').click();
        await ed().getByTestId('canvas-add-empty').click();
        await plane().getByTestId('board-empty-label').first().waitFor();
        // a file dragged over the plane shows the veil; dropping it makes a board at the right of the last one
        const dt = await p.evaluateHandle(() => { const d = new DataTransfer(); d.items.add(new File(['<h1>Dropped page</h1>'], 'dropped.html', { type: 'text/html' })); return d; });
        await plane().dispatchEvent('dragover', { dataTransfer: dt });
        await plane().getByTestId('canvas-drop-veil').getByText('Drop to add frames').waitFor();
        await plane().dispatchEvent('dragleave', { dataTransfer: dt });
        await plane().getByTestId('canvas-drop-veil').waitFor({ state: 'detached' });
        await plane().dispatchEvent('drop', { dataTransfer: dt });
        await ed().getByRole('button', { name: 'Fit', exact: true }).click();
        await boardLabel('dropped').waitFor();
        await boards(6);
      });
      await s.step('a frame added right after New page lands on that page', async () => {
        await ed().getByTestId('canvas-page-add').click();
        await ed().getByTestId('canvas-page-name').fill('Late');
        await p.keyboard.press('Enter');
        await ed().getByTestId('canvas-tool-board').click();
        await ed().getByTestId('canvas-add-empty').click();
        await onPage('Late', 1);
        await until(async () => {
          const { doc } = await (await api('GET', `/canvases/${canvasId}`, 'user')).json();
          const late = doc.pages.find((g) => g.name === 'Late');
          return !!late && doc.boards.filter((b) => b.page === late.id).length === 1;
        }, 'the frame is on the new page on the server');
      });
      await s.step('Done, then the card menu: Save as copy makes a second canvas', async () => {
        await ed().getByTestId('canvas-done').click();
        await ed().waitFor({ state: 'detached' });
        await s.settle(1500);
        const emb = dlg().getByTestId('canvas-embed');
        await emb.hover();
        await emb.getByTestId('canvas-menu').click();
        await p.getByRole('menuitem', { name: /Move to Docs…/ }).waitFor();
        await p.getByRole('menuitem', { name: /Save as copy/ }).click();
        await p.getByText('Saved a copy').first().waitFor();
        const clip = await p.evaluate(() => navigator.clipboard.readText());
        if (!/canvas:cv_[0-9a-f]{8}/.test(clip) || clip.includes(canvasId)) throw new Error('clipboard: ' + clip);
      });
      await s.step('Open on a canvas: an HTML file attached to the ticket starts a new canvas named after it', async () => {
        await dlg().locator('input[type="file"][accept="*/*"]').first().setInputFiles(fx.extra);
        await dlg().getByText('extra.html').first().waitFor({ timeout: 15000 });
        await dlg().getByRole('heading', { level: 2 }).click();
        await s.settle(2500);
        const chip = dlg().locator('[title="Click to preview extra.html"]');
        await chip.waitFor();
        await chip.click();
        const v = p.getByRole('dialog', { name: 'Preview of extra.html' });
        await v.waitFor();
        await v.getByTestId('open-on-canvas').click();
        const menu = p.getByRole('menu').filter({ hasText: 'Choose a canvas' });
        await menu.getByRole('menuitem', { name: /New canvas/ }).waitFor();
        // the canvases of the ticket are offered (the list used to be asked with ownerKind/ownerId: 422, always empty)
        await until(async () => (await menu.getByRole('menuitem').count()) > 1, 'existing canvases listed');
        await p.getByTestId('open-on-new-canvas').click();
        await p.getByText('Added to the canvas').first().waitFor();
        // the file viewer closes so the canvas editor it opened is in front (it used to stay on top of it)
        await v.waitFor({ state: 'detached' });
        await p.getByRole('dialog', { name: 'Canvas extra' }).waitFor();
        await boardLabel('extra').waitFor();
        await ed().getByTestId('canvas-done').click();
        await ed().waitFor({ state: 'detached' });
      }, { expectConsole: true });
      await s.step('Move to Docs from the card: the dialog, Cancel, then a folder and a name', async () => {
        // a folder page to move into (made through the API: this step is about the dialog)
        const proj = (await (await api('GET', '/projects', 'user')).json())[0];
        const mk = await api('POST', `/projects/${proj.id}/docs/pages`, 'user', { title: 'Plans', parent_id: null, template: 'blank' });
        if (!mk.ok()) throw new Error('folder page: ' + mk.status() + ' ' + (await mk.text()));
        const emb = dlg().getByTestId('canvas-embed').first();
        await emb.hover();
        await emb.getByTestId('canvas-menu').click();
        await p.getByTestId('canvas-move-to-docs').click();
        const d = p.getByRole('dialog', { name: 'Move to Docs' });
        await d.getByText(/The canvas moves with its frames, comments and history/).waitFor();
        await d.getByRole('textbox').first().waitFor();
        if ((await d.getByRole('textbox').first().inputValue()) !== 'Launch plan') throw new Error('the default name is the canvas title');
        await d.getByRole('combobox').selectOption({ label: 'Top level' });
        await d.getByRole('button', { name: 'Cancel' }).click();
        await d.waitFor({ state: 'detached' });
        await emb.hover();
        await emb.getByTestId('canvas-menu').click();
        await p.getByTestId('canvas-move-to-docs').click();
        await d.getByRole('textbox').first().fill('Launch plan board');
        await d.getByRole('combobox').selectOption({ label: 'Plans' });
        await d.getByRole('button', { name: 'Move to Docs' }).click();
        await d.waitFor({ state: 'detached' });
        await p.getByText('Moved to Docs').first().waitFor();
        // it is a Docs page now: the card no longer offers the move
        await emb.hover();
        await emb.getByTestId('canvas-menu').click();
        await p.getByRole('menuitem', { name: /Save as copy/ }).waitFor();
        if (await p.getByTestId('canvas-move-to-docs').count()) throw new Error('Move to Docs is offered twice');
        // (Escape would close the ticket under the menu: a click elsewhere closes the menu)
        await p.mouse.click(850, 106);
        await p.getByRole('menuitem', { name: /Save as copy/ }).waitFor({ state: 'detached' });
      });
      await s.step('a blank canvas: one empty frame; with no board the empty state offers a frame or files', async () => {
        await dlg().getByText('Boards for this ticket:').click();
        await dlg().getByRole('button', { name: 'Canvas', exact: true }).click();
        const d = p.getByRole('dialog', { name: 'New canvas' });
        await d.getByRole('radio', { name: /Blank/, checked: true }).waitFor();
        await d.getByPlaceholder('Login redesign').fill('Whiteboard');
        await d.getByRole('button', { name: 'Create canvas' }).click();
        await p.getByRole('dialog', { name: 'Canvas Whiteboard' }).waitFor();
        await boards(1);
        await plane().getByTestId('board-empty-label').waitFor();
        await plane().locator('[data-frame-name]').first().click();
        await p.keyboard.press('Delete');
        await ed().getByTestId('canvas-empty').getByText('This canvas is empty').waitFor();
        await ed().getByTestId('canvas-empty').getByRole('button', { name: 'Add your first frame' }).click();
        // it is open at once, and says how to begin
        await ed().getByTestId('frame-empty-card').getByText('This frame is empty').waitFor();
        await ed().getByTestId('canvas-all-frames').click();
        await plane().getByTestId('board-empty-label').waitFor();
        await plane().locator('[data-frame-name]').first().click();
        await p.keyboard.press('Delete');
        const [chooser] = await Promise.all([p.waitForEvent('filechooser'), ed().getByTestId('canvas-empty').getByRole('button', { name: 'Start from files' }).click()]);
        await chooser.setFiles(fx.landing);
        await boardLabel('landing').waitFor();
      });
      await s.step('Move to Docs from the ⋯ menu of the editor, to the top level', async () => {
        await more('canvas-move-docs-btn');
        const d = p.getByRole('dialog', { name: 'Move to Docs' });
        await d.getByRole('textbox').first().fill('Whiteboard page');
        await d.getByRole('button', { name: 'Move to Docs' }).click();
        await d.waitFor({ state: 'detached' });
        await message(/^Moved to Docs/);
        await more();
        await p.getByTestId('canvas-menu-download').waitFor();
        if (await p.getByTestId('canvas-move-docs-btn').count()) throw new Error('Move to Docs is offered twice');
        await p.keyboard.press('Escape');
        await ed().getByTestId('canvas-done').click();
        await ed().waitFor({ state: 'detached' });
      });
      await s.step('Docs: the moved canvas opens as a page with the breadcrumb, the page menu and Share', async () => {
        await closeTicket(s);
        await openDocs(s);
        const rail = p.getByRole('complementary', { name: /^Docs space/ });
        await rail.getByText('Whiteboard page').first().click();
        const page = p.getByTestId('canvas-page');
        await page.waitFor();
        const cv = page.getByTestId('canvas-editor');
        await cv.getByTestId('canvas-pages').waitFor();
        if ((await cv.getByRole('textbox', { name: 'Canvas name' }).inputValue()) !== 'Whiteboard page') throw new Error('the page name');
        // a page has no Done: it saves as it goes, and Share copies the link
        if (await cv.getByTestId('canvas-done').count()) throw new Error('a canvas page has a Done button');
        await cv.getByRole('button', { name: 'Share' }).click();
        await cv.getByTestId('canvas-message').getByText(/Link copied/).waitFor();
        const clip = await p.evaluate(() => navigator.clipboard.readText());
        if (!/canvas:cv_[0-9a-f]{8}/.test(clip)) throw new Error('clipboard: ' + clip);
        await cv.getByTestId('canvas-download-btn').click();
        await p.getByTestId('canvas-docs-page').click();
        for (const item of ['Rename', 'Add child page', 'Duplicate', 'Copy link', 'Page history', 'Delete page']) await p.getByRole('menuitem', { name: new RegExp(`^${item}`) }).last().waitFor();
        for (let i = 0; i < 2 && (await p.getByRole('menu').count()); i++) await p.keyboard.press('Escape');
        await p.getByRole('menu').first().waitFor({ state: 'detached' });
        await cv.waitFor();
      });
      await s.step('canvas page: a note is saved as it is made and is still there after a reload', async () => {
        const page = p.getByTestId('canvas-page');
        const cv = page.getByTestId('canvas-editor');
        await cv.getByTestId('canvas-tool-note').click();
        const pb = await cv.getByTestId('canvas-plane').boundingBox();
        await p.mouse.click(pb.x + pb.width - 300, pb.y + 100);
        await cv.getByRole('textbox', { name: 'Note text' }).fill('Kept on the page');
        // the layout is saved 0.7 s after the last change: wait for that save before the reload
        const saved = p.waitForResponse((r) => r.request().method() === 'PATCH' && /\/canvases\/cv_[0-9a-f]{8}$/.test(new URL(r.url()).pathname) && /Kept on the page/.test(r.request().postData() || ''));
        await cv.getByRole('textbox', { name: 'Note text' }).blur();
        await cv.getByTestId('canvas-note').filter({ hasText: 'Kept on the page' }).waitFor();
        await saved;
        await p.reload();
        await p.getByRole('heading', { name: 'Alpha', level: 1 }).waitFor({ timeout: 20000 });
        if (!(await p.getByTestId('canvas-page').count())) {
          await openDocs(s);
          await p.getByRole('complementary', { name: /^Docs space/ }).getByText('Whiteboard page').first().click();
        }
        await p.getByTestId('canvas-page').getByTestId('canvas-note').filter({ hasText: 'Kept on the page' }).waitFor({ timeout: 20000 });
      });
      await s.step('canvas page: History lists the versions of the page and a version can be looked at', async () => {
        const cv = p.getByTestId('canvas-page').getByTestId('canvas-editor');
        const box = await cv.boundingBox();
        if (box.x + box.width > p.viewportSize().width) throw new Error(`the canvas page is wider than the window: ${JSON.stringify(box)}`);
        await cv.getByTestId('canvas-history-btn').click();
        const h = ed().getByRole('complementary', { name: 'History' });
        await h.getByTestId('canvas-version').first().waitFor();
        await h.getByText(/Version \d/).first().waitFor();
        await h.getByTestId('canvas-history-close').click();
        await h.waitFor({ state: 'detached' });
      });
      await s.step('canvas page in a folder: the breadcrumb names the folder and a click on it opens it', async () => {
        const rail = p.getByRole('complementary', { name: /^Docs space/ });
        await rail.getByText('Launch plan board').click();
        const page = p.getByTestId('canvas-page');
        const crumbs = page.getByRole('navigation', { name: 'Breadcrumb' });
        if ((await page.getByRole('textbox', { name: 'Canvas name' }).inputValue()) !== 'Launch plan board') throw new Error('the page name');
        await boards(6, page.getByTestId('canvas-editor'));
        await crumbs.getByRole('button', { name: 'Plans' }).click();
        await p.getByTestId('canvas-page').waitFor({ state: 'detached' });
        await p.getByRole('textbox', { name: 'Page title' }).or(p.getByRole('heading', { name: 'Plans' })).first().waitFor();
      });
      await s.step('New page: the Canvas template makes a canvas page in the folder; boards are added to it', async () => {
        const rail = p.getByRole('complementary', { name: /^Docs space/ });
        await rail.getByRole('button', { name: 'New page' }).first().click();
        const d = p.getByRole('dialog', { name: 'New page' });
        await d.getByTestId('template-canvas').click();
        await d.getByRole('textbox', { name: 'Title' }).fill('Roadmap board');
        await d.getByRole('button', { name: 'Parent page' }).click();
        await p.getByText('Plans', { exact: true }).last().click();
        await d.getByRole('button', { name: 'Create page' }).click();
        await d.waitFor({ state: 'detached' });
        const page = p.getByTestId('canvas-page');
        await page.waitFor();
        await page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('button', { name: 'Plans' }).waitFor();
        // a new canvas page starts with one empty frame; files and empty boards are added from the Board tool
        await boards(1, page);
        await page.getByTestId('canvas-tool-board').click();
        const [chooser] = await Promise.all([p.waitForEvent('filechooser'), page.getByTestId('canvas-add-file').click()]);
        await chooser.setFiles([fx.landing, fx.png]);
        await boards(3, page);
        await page.getByTestId('canvas-tool-board').click();
        await page.getByTestId('canvas-add-empty').click();
        await boards(4, page);
      });
      await s.step('the ticket lists the canvas pages under Linked docs and opens one in Present', async () => {
        // the board's view switch ("Board" also names a canvas tool), as a person would click it
        await p.locator('button[class*="viewBtn"]').filter({ hasText: /^Board$/ }).click();
        await openTicket(s, 'ALP-1');
        const docs = dlg().getByTestId('ticket-docs');
        await docs.scrollIntoViewIfNeeded();
        await docs.getByText('Launch plan board').first().waitFor();
        await docs.getByText('Whiteboard page').first().waitFor();
        await docs.getByText('Launch plan board').first().click();
        await shownAt(p.getByTestId('canvas-present'), 1);
        await p.getByTestId('present-exit').click();
        await p.getByTestId('canvas-present').waitFor({ state: 'detached' });
      });
      // ---- nothing is removed or written over without a way back (on a canvas of its own, with two frames) ----
      let safe = '';
      const canvasNow = async () => (await api('GET', `/canvases/${safe}`, 'user')).json();
      const frameNow = async (id) => (await canvasNow()).doc.boards.find((b) => b.id === id);
      const arrowsNow = async () => (await canvasNow()).doc.arrows.length;
      const said = () => ed().getByTestId('canvas-message');
      const arrow = () => plane().locator('line[data-kind="arrow"]');
      const pin = () => plane().getByRole('button', { name: 'Comment 1' });
      const ctrlZ = async () => { await plane().focus(); await p.keyboard.press('Control+z'); };
      // drags a frame down by its label and waits until the server has the new place; returns the old and new `y`
      const moveDown = async (name, id) => {
        const from = (await frameNow(id)).y;
        const lb = await boardLabel(name).boundingBox();
        await p.mouse.move(lb.x + 20, lb.y + 8);
        await p.mouse.down();
        await p.mouse.move(lb.x + 20, lb.y + 68, { steps: 8 });
        await p.mouse.up();
        await until(async () => (await frameNow(id)).y !== from, `the move of ${name} is saved`);
        return { from, to: (await frameNow(id)).y };
      };
      let landingId = '';
      let pricingId = '';
      const deletePricing = async () => {
        await boardLabel('pricing').click();
        await p.keyboard.press('Delete');
        await said().getByText('Deleted “pricing”, with its comments and arrows.').waitFor();
        await said().getByRole('button', { name: 'Undo' }).waitFor();
        await boardLabel('pricing').waitFor({ state: 'detached' });
        await arrow().waitFor({ state: 'detached' });
        await until(async () => !(await frameNow(pricingId)) && (await arrowsNow()) === 0, 'the delete is saved');
      };
      const pricingIsBack = async () => {
        await boardLabel('pricing').waitFor();
        await arrow().waitFor({ state: 'attached' });
        await pin().waitFor();
        await until(async () => !!(await frameNow(pricingId)) && (await arrowsNow()) === 1, 'the frame and its arrow are saved again');
      };
      await s.step('delete safety: a new canvas with two frames, an arrow between them and a comment', async () => {
        await dlg().getByText('Boards for this ticket:').click();
        await dlg().getByRole('button', { name: 'Canvas', exact: true }).click();
        const d = p.getByRole('dialog', { name: 'New canvas' });
        await d.getByPlaceholder('Login redesign').fill('Safety');
        const [chooser] = await Promise.all([p.waitForEvent('filechooser'), d.getByRole('radio', { name: /From files/ }).click()]);
        await chooser.setFiles([fx.landing, fx.pricing]);
        await d.getByRole('button', { name: 'Create canvas' }).click();
        await p.getByRole('dialog', { name: 'Canvas Safety' }).waitFor();
        await boards(2);
        safe = new URL(p.url()).searchParams.get('canvas');
        const doc = (await canvasNow()).doc;
        landingId = doc.boards.find((b) => b.name === 'landing').id;
        pricingId = doc.boards.find((b) => b.name === 'pricing').id;
        await ed().getByRole('button', { name: 'Arrow', exact: true }).click();
        for (const i of [0, 1]) {
          const bb = await plane().locator('[data-testid="canvas-board"]').nth(i).boundingBox();
          await p.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2);
        }
        await arrow().waitFor({ state: 'attached' });
        await until(async () => (await arrowsNow()) === 1, 'the arrow is saved');
        await boardLabel('pricing').click();
        await ed().getByTestId('canvas-board-comment').click();
        const draft = ed().getByTestId('canvas-pin-draft');
        await draft.getByTestId('canvas-pin-input').fill('Check the prices');
        await ed().getByTestId('canvas-pin-input-submit').click();
        await draft.waitFor({ state: 'detached' });
        await pin().waitFor();
      });
      await s.step('delete a frame: the message offers Undo; Ctrl+Z after it has gone brings the frame, arrow and comment back', async () => {
        await deletePricing();
        await said().waitFor({ state: 'detached', timeout: 15000 });
        await ctrlZ();
        await pricingIsBack();
        await plane().frameLocator('iframe[title="pricing"]').getByText('Pricing page').waitFor();
        await deletePricing();
        await said().getByRole('button', { name: 'Undo' }).click();
        await pricingIsBack();
      });
      await s.step('delete a frame, reload the page: Recently deleted brings it back with its comment', async () => {
        await deletePricing();
        await p.reload();
        // the address names the open canvas, so it opens again by itself
        await p.getByRole('dialog', { name: 'Canvas Safety' }).waitFor({ timeout: 20000 });
        await boards(1);
        await ed().getByTestId('canvas-recently-deleted').click();
        const list = ed().getByTestId('canvas-deleted');
        const entry = list.getByTestId('canvas-deleted-entry').filter({ hasText: 'pricing' });
        await entry.getByText('You · just now').waitFor();
        await list.getByText('Things deleted before this update are not listed here.').waitFor();
        // left open, the list is not read over and over: it once was, hundreds of times a second
        let reads = 0;
        const count = (r) => { if (r.url().endsWith('/deleted')) reads += 1; };
        p.on('request', count);
        await p.waitForTimeout(1500);
        p.off('request', count);
        if (reads > 2) throw new Error(`the open list was read ${reads} times in 1.5 s`);
        await entry.getByRole('button', { name: 'Bring back' }).click();
        await said().getByText('Brought back “pricing”.').waitFor();
        await list.getByText(/^Nothing has been deleted\./).waitFor();
        await list.getByRole('button', { name: 'Back' }).click();
        await list.waitFor({ state: 'detached' });
        await boards(2);
        await pricingIsBack();
        await boardLabel('pricing').click();
        if (!(await ed().getByTestId('canvas-comments').count())) await ed().getByTestId('canvas-comments-btn').click();
        await ed().getByTestId('canvas-comments').getByText('Check the prices').first().waitFor();
        await ed().getByTestId('canvas-right-hide').click();
        await ed().getByRole('button', { name: 'Fit', exact: true }).click();
      });
      await s.step('delete a page with a frame: it asks first, and Undo in the message brings the page back', async () => {
        await ed().getByTestId('canvas-page-add').click();
        await p.keyboard.press('Enter');
        await onPage('Page 2', 0);
        // APP FAULT: a board added before the new page is saved (0.7 s after it is made) is put on the first page, as the
        // server does not know the new page yet. So wait for the save.
        s.note('app fault', 'a board added within 0.7 s of "New page" lands on the first page');
        await until(async () => (await canvasNow()).doc.pages.length === 2, 'the new page is saved');
        await ed().getByTestId('canvas-tool-board').click();
        await ed().getByTestId('canvas-add-empty').click();
        await onPage('Page 2', 1);
        await pageMenu('Page 2');
        await p.getByTestId('canvas-page-delete').click();
        const ask = p.getByTestId('canvas-delete-page');
        await ask.getByRole('heading', { name: 'Delete the page “Page 2”?' }).waitFor();
        await ask.getByText('Its 1 frame, its notes and comments leave the canvas with it.').waitFor();
        await ask.getByText('You can bring the whole page back from Recently deleted.').waitFor();
        await ask.getByRole('button', { name: 'Cancel' }).click();
        await ask.waitFor({ state: 'detached' });
        await onPage('Page 2', 1);
        await pageMenu('Page 2');
        await p.getByTestId('canvas-page-delete').click();
        await ask.getByRole('button', { name: 'Delete page' }).click();
        await ask.waitFor({ state: 'detached' });
        await said().getByText('Deleted the page “Page 2” and its frame.').waitFor();
        await onPage('Page 1', 2);
        await until(async () => (await canvasNow()).doc.pages.length === 1, 'the page delete is saved');
        await said().getByRole('button', { name: 'Undo' }).click();
        await onPage('Page 2', 1);
        await until(async () => { const d = (await canvasNow()).doc; return d.pages.length === 2 && d.boards.length === 3; }, 'the page and its frame are saved again');
        await goPage('Page 1');
        await onPage('Page 1', 2);
        await ed().getByRole('button', { name: 'Fit', exact: true }).click();
      });
      await s.step('undo: a move can still be undone after the canvas was renamed and a frame was added', async () => {
        const moved = await moveDown('landing', landingId);
        await ed().getByRole('textbox', { name: 'Canvas name' }).fill('Safety net');
        await p.keyboard.press('Tab');
        await p.getByRole('dialog', { name: 'Canvas Safety net' }).waitFor();
        await ed().getByTestId('canvas-tool-board').click();
        await ed().getByTestId('canvas-add-empty').click();
        await boards(3);
        await ctrlZ();
        await until(async () => (await frameNow(landingId)).y === moved.from, 'the move was undone');
        // and only the move: the name and the new frame stay
        await boards(3);
        if ((await canvasNow()).title !== 'Safety net') throw new Error('the name was undone too');
        await ed().getByRole('button', { name: 'Fit', exact: true }).click();
      });
      // Ada changes the frame on the server; the editor picks it up by itself (it looks every 4 s while idle), which
      // `shows` waits for
      const adaChanges = async (id, change, shows) => {
        const cur = await (await api('GET', `/canvases/${safe}`, 'Ada')).json();
        const board = cur.doc.boards.find((b) => b.id === id);
        const r = await api('PATCH', `/canvases/${safe}`, 'Ada', { base_rev: cur.rev, upsert: { boards: [{ ...board, ...change(board) }] } });
        if (!r.ok()) throw new Error('Ada save: ' + r.status() + ' ' + (await r.text()));
        await until(shows, 'the editor shows what Ada did', 15000);
      };
      const adaMoves = async (name, id) => {
        const at = (await boardLabel(name).boundingBox()).y;
        await adaChanges(id, (b) => ({ y: b.y + 300 }), async () => (await boardLabel(name).boundingBox()).y > at + 20);
        return (await frameNow(id)).y;
      };
      await s.step('undo after another person changed the frame: it asks; Keep their change, or Undo anyway', async () => {
        const ask = p.getByTestId('canvas-undo-ask');
        // Ada moves the frame this person moved: undoing would replace Ada's place
        await moveDown('landing', landingId);
        const theirs = await adaMoves('landing', landingId);
        await ctrlZ();
        await ask.getByRole('heading', { name: 'Ada changed “landing” after your step' }).waitFor();
        await ask.getByText(/the frame goes back to how it was before your step, and their change to it is replaced/).waitFor();
        await ask.getByRole('button', { name: 'Undo anyway' }).waitFor();
        await ask.getByRole('button', { name: 'Keep their change' }).click();
        await ask.waitFor({ state: 'detached' });
        if ((await frameNow(landingId)).y !== theirs) throw new Error('Keep their change moved the frame');
        await ed().getByRole('button', { name: 'Fit', exact: true }).click();
        const second = await moveDown('landing', landingId);
        await adaMoves('landing', landingId);
        await ctrlZ();
        await ask.getByRole('button', { name: 'Undo anyway' }).click();
        await ask.waitFor({ state: 'detached' });
        await until(async () => (await frameNow(landingId)).y === second.from, 'the frame is where it was before the step');
        await ed().getByRole('button', { name: 'Fit', exact: true }).click();
        // Ada renames it instead (another field than the move): the move can be undone and the name stays
        const third = await moveDown('landing', landingId);
        await adaChanges(landingId, () => ({ name: 'Ada frame' }), async () => (await boardLabel('Ada frame').count()) === 1);
        await ctrlZ();
        await ask.getByRole('heading', { name: 'Ada changed “Ada frame” after your step' }).waitFor();
        await ask.getByText('If you undo anyway, only what your step changed goes back. Their change stays.').waitFor();
        await ask.getByRole('button', { name: 'Undo anyway' }).click();
        await ask.waitFor({ state: 'detached' });
        await until(async () => { const f = await frameNow(landingId); return f.name === 'Ada frame' && f.y === third.from; }, 'the move is undone and the name stays');
        await boardLabel('Ada frame').waitFor();
        await ed().getByRole('button', { name: 'Fit', exact: true }).click();
      });
      await s.step('source editor in two tabs: the second Save asks which to keep (Keep this one, Use the other)', async () => {
        const other = await s.newPage();
        await other.goto(p.url());
        await other.getByRole('dialog', { name: 'Canvas Safety net' }).waitFor({ timeout: 20000 });
        const openIn = async (page) => {
          await page.getByTestId('canvas-plane').locator('[data-frame-name]').filter({ hasText: /^pricing/ }).first().click();
          await page.getByTestId('canvas-board-menu-btn').click();
          await page.getByTestId('canvas-menu-code').click();
          const src = page.getByRole('dialog', { name: 'Edit pricing' });
          await src.getByTestId('canvas-not-locked').waitFor();
          await splitView(src);
          return src;
        };
        const type = async (src, words) => {
          await src.getByRole('textbox', { name: /^Source of / }).fill(`<h1>${words}</h1>`);
          await src.getByTestId('canvas-locked-for-you').waitFor();
        };
        const save = (src) => src.getByTestId('canvas-source-save').click();
        const onServer = async () => (await (await api('GET', `/canvases/${safe}/boards/${pricingId}/source`, 'user')).json()).files[0].text;
        let a = await openIn(p);
        let b = await openIn(other);
        await type(a, 'First tab');
        await type(b, 'Second tab');
        await save(a);
        await a.waitFor({ state: 'detached' });
        await save(b);
        let ask = other.getByTestId('canvas-two-tabs');
        await ask.getByRole('heading', { name: 'You also changed this in another tab' }).waitFor();
        await ask.getByRole('button', { name: 'Use the other' }).waitFor();
        if ((await onServer()) !== '<h1>First tab</h1>') throw new Error('written over before the choice: ' + (await onServer()));
        await ask.getByRole('button', { name: 'Keep this one' }).click();
        await b.waitFor({ state: 'detached' });
        await until(async () => (await onServer()) === '<h1>Second tab</h1>', 'this tab was kept');
        a = await openIn(p);
        b = await openIn(other);
        await type(a, 'First tab again');
        await type(b, 'Second tab again');
        await save(b);
        await b.waitFor({ state: 'detached' });
        await save(a);
        ask = p.getByTestId('canvas-two-tabs');
        await ask.getByRole('button', { name: 'Use the other' }).click();
        await ask.waitFor({ state: 'detached' });
        const text = a.getByRole('textbox', { name: /^Source of / });
        await until(async () => (await text.inputValue()) === '<h1>Second tab again</h1>', 'the other one is shown');
        await until(async () => (await onServer()) === '<h1>Second tab again</h1>', 'the other one is saved');
        await a.getByTestId('canvas-message').getByText('Showing the other one.').waitFor();
        await a.getByTestId('canvas-message').getByRole('button', { name: 'Undo' }).click();
        await until(async () => (await text.inputValue()) === '<h1>First tab again</h1>', 'this tab is back in the editor');
        await a.getByTestId('canvas-source-cancel').click();
        await a.waitFor({ state: 'detached' });
        await other.close();
      }, { expectConsole: true });
      await s.step('restoring a version while another person holds a frame: it says who; Try again restores', async () => {
        const lock = await api('POST', `/canvases/${safe}/boards/${pricingId}/lock`, 'Ada');
        if (!lock.ok()) throw new Error('lock: ' + lock.status());
        await ed().getByTestId('canvas-history-btn').click();
        const h = ed().getByRole('complementary', { name: 'History' });
        const vs = h.getByTestId('canvas-version');
        await until(async () => (await vs.count()) >= 2, 'two versions');
        const before = await vs.count();
        const n = /Version (\d+)/.exec(await vs.last().innerText())[1];
        await vs.last().click();
        const restore = async () => { await h.getByTestId('canvas-restore').click(); await p.getByTestId('canvas-restore-ask').getByRole('button', { name: 'Restore' }).click(); };
        await restore();
        const held = p.getByTestId('canvas-restore-held');
        await held.getByRole('heading', { name: `Cannot restore version ${n} now` }).waitFor();
        await held.getByText(/Nothing was changed\. Ada is editing “pricing”\./).waitFor();
        await held.getByRole('button', { name: 'Close' }).click();
        await held.waitFor({ state: 'detached' });
        if ((await vs.count()) !== before) throw new Error('a refused restore made a version');
        await restore();
        await held.waitFor();
        await api('DELETE', `/canvases/${safe}/boards/${pricingId}/lock`, 'Ada');
        await held.getByRole('button', { name: 'Try again' }).click();
        await held.waitFor({ state: 'detached' });
        await message(`Version ${n} is back.`);
        await until(async () => (await vs.count()) > before, 'the restore made a new version');
        await h.getByTestId('canvas-history-close').click();
        await h.waitFor({ state: 'detached' });
        await ed().getByTestId('canvas-done').click();
        await ed().waitFor({ state: 'detached' });
      }, { expectConsole: true });
      // ---- earlier versions of one frame, and AI changes (the AI works through MCP) ----
      let ai = '';
      const aiPage = (title) => `<!doctype html><html><body style="font-family:sans-serif;margin:40px"><h1>${title}</h1></body></html>`;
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
      const frameOfAi = async (name) => (await (await api('GET', `/canvases/${ai}`, 'user')).json()).doc.boards.find((b) => b.name === name);
      const bytesOf = async (name) => {
        const b = await frameOfAi(name);
        return (await api('GET', `/canvases/${ai}/boards/${b.id}/r/${b.content.rev}/${b.content.entry}`, 'user')).text();
      };
      const handEdit = async (name, html) => {
        const b = await frameOfAi(name);
        const r = await api('PUT', `/canvases/${ai}/boards/${b.id}/content`, 'user', { files: [{ path: b.content.entry, text: html }], base_content_rev: b.content.rev });
        if (!r.ok()) throw new Error('hand edit: ' + r.status() + ' ' + (await r.text()));
      };
      const aiEdit = async (name, html) => {
        const b = await frameOfAi(name);
        const folder = fs.mkdtempSync(path.join(fx.dir, 'ai-edit-'));
        fs.writeFileSync(path.join(folder, b.content.entry), html);
        await mcpWrite({ action: 'canvas_update', canvas_id: ai, board_id: b.id, path: folder });
      };
      const aiCanvas = () => p.getByRole('dialog', { name: 'Canvas AI screens' });
      const openAi = async () => {
        const u = new URL(p.url());
        u.searchParams.set('canvas', ai);
        u.searchParams.delete('canvasPage');
        await p.goto(u.href);
        await aiCanvas().waitFor({ timeout: 20000 });
        await p.locator('#kb-splash').waitFor({ state: 'detached', timeout: 20000 });
        await aiCanvas().getByTestId('canvas-board').nth(1).waitFor();
      };
      const notice = () => aiCanvas().getByTestId('canvas-ai-notice');
      await s.step('AI makes two frames and changes one of them: no notice, the AI chip only', async () => {
        const folder = fs.mkdtempSync(path.join(fx.dir, 'ai-new-'));
        // a sub-folder with a page is one frame, named after the folder
        for (const [name, title] of [['signin', 'Sign in, first'], ['wrong', 'Wrong password']]) {
          fs.mkdirSync(path.join(folder, name));
          fs.writeFileSync(path.join(folder, name, 'index.html'), aiPage(title));
        }
        const made = await mcpWrite({ action: 'canvas_create', owner_kind: 'ticket', owner_id: 'ALP-1', title: 'AI screens', path: folder });
        ai = /cv_[0-9a-f]{8}/.exec(made)[0];
        await aiEdit('signin', aiPage('Sign in, by AI'));
        await openAi();
        await aiCanvas().getByTestId('canvas-ai-chip').first().waitFor();
        if (await notice().count()) throw new Error('a notice for a frame only AI has saved');
      });
      await s.step('earlier versions: after a reload, the one from before the hand edit comes back byte for byte', async () => {
        const original = await bytesOf('signin');
        const other = await bytesOf('wrong');
        const otherRev = (await frameOfAi('wrong')).content.rev;
        await handEdit('signin', aiPage('Sign in, by hand'));
        await openAi();
        await frameItem('signin', 'canvas-menu-earlier');
        const view = p.getByTestId('canvas-earlier');
        const rows = view.getByTestId('canvas-earlier-row');
        await rows.filter({ hasText: 'Before you edited by hand' }).click();
        const preview = view.getByTestId('canvas-earlier-preview');
        await preview.frameLocator('iframe').getByText('Sign in, by AI').waitFor();
        await view.getByText('A preview. Only this frame changes if you bring it back.').waitFor();
        await view.getByRole('button', { name: 'Bring back this version' }).click();
        await view.waitFor({ state: 'detached' });
        const message = aiCanvas().getByTestId('canvas-message');
        await message.getByText('Brought back “Before you edited by hand” in “signin”. No other frame changed.').waitFor();
        if ((await bytesOf('signin')) !== original) throw new Error('not the original bytes: ' + (await bytesOf('signin')));
        if ((await bytesOf('wrong')) !== other || (await frameOfAi('wrong')).content.rev !== otherRev) throw new Error('the other frame changed');
        await message.getByRole('button', { name: 'Undo' }).click();
        await until(async () => (await bytesOf('signin')) === aiPage('Sign in, by hand'), 'Undo gives the hand edit back');
      });
      await s.step('AI changes what a person saved: the notice, See the earlier one, Bring back my version', async () => {
        const mine = await bytesOf('signin');
        await aiEdit('signin', aiPage('Sign in, changed again by AI'));
        await notice().getByText('AI changed this frame').waitFor();
        await notice().getByRole('button', { name: 'See the earlier one' }).click();
        const d = p.getByTestId('canvas-ai-changes');
        await d.getByRole('heading', { name: 'See what AI changed' }).waitFor();
        await d.getByText('Your version').waitFor();
        await d.frameLocator('iframe').first().getByText('Sign in, by hand').waitFor();
        await d.frameLocator('iframe').nth(1).getByText('Sign in, changed again by AI').waitFor();
        await d.getByRole('button', { name: 'Bring back my version' }).click();
        await d.waitFor({ state: 'detached' });
        await until(async () => (await bytesOf('signin')) === mine, 'my version is back');
        await notice().waitFor({ state: 'detached' });
      });
      await s.step('AI changes it once more: Dismiss ends the notice, and a reload does not bring it back', async () => {
        await aiEdit('signin', aiPage('Sign in, AI again'));
        await notice().getByRole('button', { name: 'Dismiss' }).click();
        await notice().waitFor({ state: 'detached' });
        await openAi();
        if (await notice().count()) throw new Error('the notice came back');
        if ((await bytesOf('signin')) !== aiPage('Sign in, AI again')) throw new Error('Dismiss changed the frame');
      });
    } finally {
      cleanFixtures(fx);
    }
  },
};
