import { closeTicket, ensureProject, openDocs, openTicket } from '../lib/ui.mjs';

// Finding and connecting rich pages (design boards "Rich Docs — search, links & backlinks", RichDocsLinks 1-5, and
// RichDocsStates4 I): a link to a block shows where it goes ("Rate limiting › [table] Limits"), its hover card shows
// the block itself, opening it scrolls to the block and marks it for a few seconds, a link whose block is gone says
// so, Referenced by names the block each link points at and Go to link opens the other page at the link, "[[Page#"
// in the editor lists headings and then blocks and stores the link by ids, and search names what kind of thing
// matched (a picture caption) and opens the page at it. The sizes and colours are checked against the boards.
const text = (t) => ({ type: 'text', text: t });
const para = (id, ...content) => ({ type: 'paragraph', attrs: { blockId: id }, content });
const cell = (kind, t) => ({ type: kind, content: [{ type: 'paragraph', content: [text(t)] }] });
const TARGET = {
  type: 'doc',
  content: [
    para('b-0000a4', text('Every route counts requests per token in a sliding one-minute window.')),
    { type: 'heading', attrs: { level: 2, blockId: 'b-0000a1' }, content: [text('Limits')] },
    {
      type: 'table',
      attrs: { blockId: 'b-0000a2' },
      content: [
        { type: 'tableRow', content: [cell('tableHeader', 'Plan'), cell('tableHeader', 'Requests / min'), cell('tableHeader', 'Burst')] },
        { type: 'tableRow', content: [cell('tableCell', 'Free'), cell('tableCell', '60'), cell('tableCell', '10')] },
        { type: 'tableRow', content: [cell('tableCell', 'Team'), cell('tableCell', '600'), cell('tableCell', '60')] },
      ],
    },
    para('b-0000a5', text('Team plans get ten times the free limits.')),
    { type: 'image', attrs: { blockId: 'b-0000a3', src: '/x.png', alt: '', caption: 'Figure 2. Throttle hits per day' } },
  ],
};
const ref = (pageId, extra) => ({ type: 'docRef', attrs: { page: 'Rate limiting', section: null, label: null, pageId, ...extra } });

export default {
  name: 'Docs links: links to blocks, hover card, arrival mark, gone block, Referenced by, [[Page#, search markers, references, Check links, # tickets',
  async run(s) {
    const p = s.page;
    const base = s.server.base;
    let pid = '';
    let target = '';
    let notes = '';
    let decision = '';
    const api = async (method, path, body) => {
      const r = await fetch(`${base}${path}`, {
        method,
        headers: { 'content-type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      });
      const t = await r.text();
      if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${t.slice(0, 300)}`);
      return t ? JSON.parse(t) : null;
    };
    const publish = async (title, content) => {
      const page = await api('POST', `/projects/${pid}/docs/pages`, { title });
      await api('PUT', `/docs/pages/${page.id}/draft`, { content });
      await api('POST', `/docs/pages/${page.id}/publish`, { base_version: 0 });
      return page.id;
    };
    const box = (loc) =>
      loc.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        return {
          w: Math.round(r.width),
          h: Math.round(r.height),
          radius: cs.borderRadius,
          bg: cs.backgroundColor,
          color: cs.color,
          font: `${cs.fontWeight} ${cs.fontSize}`,
          border: `${cs.borderTopWidth} ${cs.borderTopStyle} ${cs.borderTopColor}`,
          opacity: cs.opacity,
          minH: cs.minHeight,
        };
      });
    const expect = (what, got, want) => {
      for (const [k, v] of Object.entries(want))
        if (got[k] !== v) throw new Error(`${what}: ${k} is ${JSON.stringify(got[k])}, the board has ${JSON.stringify(v)} (${JSON.stringify(got)})`);
    };
    const body = () => p.getByTestId('page-body');
    const openPage = async (title, blockId) => {
      await p.getByRole('tree').getByRole('treeitem', { name: new RegExp(`^${title}`) }).first().click();
      await body().locator(`[data-block-id="${blockId}"]`).first().waitFor();
    };
    const marked = (blockId) => body().locator(`[data-block-id="${blockId}"].dk-link-arrive`);

    await s.step('set up: Rate limiting (a heading, a table under it, a captioned picture) and Decision log linking to them', async () => {
      await ensureProject(s);
      const projects = await api('GET', '/projects');
      pid = (Array.isArray(projects) ? projects : projects.projects)[0].id;
      target = await publish('Rate limiting', TARGET);
      decision = await publish('Decision log', {
        type: 'doc',
        content: [
          para('b-0000b1', text('We chose a per-token window, see '), ref(target, { targetBlockId: 'b-0000a2' }), text(' for the numbers.')),
          para('b-0000b2', text('The rules: '), ref(target, { section: 'Limits', targetBlockId: 'b-0000a1' }), text('.')),
          para('b-0000b3', text('The review dates are in '), ref(target, { targetBlockId: 'b-0000ff' }), text('.')),
        ],
      });
      notes = await publish('Notes', { type: 'doc', content: [para('b-0000c1', text('Numbers: '))] });
      await p.reload();
      await openDocs(s);
      await openPage('Decision log', 'b-0000b1');
    });

    await s.step('a link to a block names its page, the kind and the block: "Rate limiting › [table] Limits"', async () => {
      const chip = body().locator('[data-block-id="b-0000b1"] .dk-chip-page');
      await chip.getByText('Limits', { exact: true }).waitFor();
      expect('block chip', await box(chip), { h: 22, radius: '6px' });
      expect('the ›', await box(chip.locator('.dk-chip-sep')), { opacity: '0.55' });
      expect('the table glyph', await box(chip.locator('svg').nth(1)), { w: 11, h: 11 });
      expect('the block name', await box(chip.locator('.dk-chip-target')), { font: '600 13px' });
      // a heading link shows the heading's current text
      await body().locator('[data-block-id="b-0000b2"] .dk-chip-page').getByText('Limits').waitFor();
    });

    await s.step('hovering it shows the block itself: a 340 px card with the table, its name and "Rate limiting › table"', async () => {
      const chip = body().locator('[data-block-id="b-0000b1"] .dk-chip-page');
      await chip.hover();
      const card = p.getByTestId('block-card');
      await card.waitFor();
      await card.getByText('Rate limiting › table').waitFor();
      await card.locator('table').getByText('Requests / min').waitFor();
      expect('block card', await box(card), { w: 340, radius: '12px', bg: 'rgb(255, 255, 255)' });
      expect('kind tile', await box(card.locator('.dk-kind-tile')), { w: 30, h: 30, radius: '9px', bg: 'rgb(227, 239, 250)' });
      await card.getByRole('button', { name: 'Open in side panel' }).waitFor();
      await p.mouse.move(5, 5);
      await card.waitFor({ state: 'detached' });
    });

    await s.step('opening it scrolls to the table and marks it (#FFF3C4, 10 px corners); the mark fades away', async () => {
      await body().locator('[data-block-id="b-0000b1"] .dk-chip-page').click();
      await p.getByTestId('page-title').getByText('Rate limiting', { exact: true }).waitFor();
      const mark = marked('b-0000a2');
      await mark.waitFor();
      expect('arrival mark', await box(mark), { bg: 'rgb(255, 243, 196)', radius: '10px' });
      const inView = await mark.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return r.top >= 0 && r.bottom <= window.innerHeight;
      });
      if (!inView) throw new Error('the linked table is not in view');
      await mark.waitFor({ state: 'detached', timeout: 8000 });
    });

    await s.step('Referenced by: each row says which block it points at ("to Limits · table"); Go to link opens the link', async () => {
      const panel = p.getByTestId('referenced-by');
      await panel.scrollIntoViewIfNeeded();
      const pill = panel.getByTestId('backlink-to').filter({ hasText: 'to Limits · table' });
      await pill.waitFor();
      expect('to pill', await box(pill), { h: 20, radius: '5px', bg: 'rgb(241, 246, 242)', font: '700 11px' });
      await panel.getByTestId('backlink-to').filter({ hasText: 'to Limits · heading' }).waitFor();
      const row = pill.locator('xpath=ancestor::div[2]');
      await row.getByRole('button', { name: 'Go to link' }).click();
      await p.getByTestId('page-title').getByText('Decision log', { exact: true }).waitFor();
      await marked('b-0000b1').waitFor();
    });

    await s.step('a link whose block is gone keeps its words, amber and dashed; its card says "Block not found"', async () => {
      const chip = body().getByTestId('ref-block-missing');
      await chip.waitFor();
      // the board's 1.5 px border: Chromium draws a border under 2 px with whole device pixels (1 px at 1x)
      const gone = await box(chip);
      expect('gone chip', gone, { bg: 'rgb(253, 243, 227)', color: 'rgb(138, 90, 0)' });
      if (!/^1(\.5)?px dashed rgb\(201, 138, 27\)$/.test(gone.border)) throw new Error('gone chip border ' + gone.border);
      await chip.hover();
      const card = p.getByTestId('block-gone');
      await card.getByText('Block not found').waitFor();
      await card.getByRole('button', { name: 'Open page' }).waitFor();
      await p.mouse.move(5, 5);
    });

    await s.step('with a draft of the page, "Use the closest section" mends the draft and keeps it: nothing is published over it', async () => {
      // pages of its own, removed at the end: later steps count the references and broken links of the others
      const guide = await publish('Guide', { type: 'doc', content: [{ type: 'heading', attrs: { level: 2, blockId: 'b-0000e1' }, content: [text('Setup steps')] }] });
      const stale = ref(guide, { page: 'Guide', section: 'Setup step' });
      const review = await publish('Review', { type: 'doc', content: [para('b-0000d1', text('See '), stale)] });
      await api('PUT', `/docs/pages/${review}/draft`, {
        content: { type: 'doc', content: [para('b-0000d1', text('See '), stale), para('b-0000d2', text('Not published yet.'))] },
      });
      await p.reload();
      await openDocs(s);
      await openPage('Review', 'b-0000d1');
      await body().getByText('Setup step').first().hover();
      await p.getByRole('button', { name: 'Use "Setup steps"' }).click();
      await p.getByText('Link in your draft now points to “Setup steps”').waitFor();
      const page = await api('GET', `/docs/pages/${review}`);
      const draft = JSON.stringify(page.draft?.content ?? null);
      if (page.version !== 1) throw new Error('the page was published over the draft: v' + page.version);
      if (!draft.includes('Not published yet.') || !draft.includes('"section":"Setup steps"')) throw new Error('draft: ' + draft);
      // off the page before it goes: an open page that is deleted is read once more and answers 410
      await openPage('Decision log', 'b-0000b1');
      await api('DELETE', `/docs/pages/${review}`);
      await api('DELETE', `/docs/pages/${guide}`);
      await p.reload();
      await openDocs(s);
      await openPage('Decision log', 'b-0000b1');
    });
    await s.step('the editor: "[[Rate limiting#" lists the whole page, then Headings, then Blocks (a 38 px row with a 22 px tile)', async () => {
      await openPage('Notes', 'b-0000c1');
      await p.getByRole('button', { name: 'Edit', exact: true }).click();
      const content = p.getByRole('textbox', { name: 'Page content' });
      await content.getByText('Numbers:').click();
      await p.keyboard.press('End');
      await p.keyboard.type('[[Rate limiting#');
      const menu = p.getByTestId('ref-menu');
      await menu.getByTestId('ref-pick-head').getByText('› choose a heading or a block').waitFor();
      await menu.getByTestId('ref-whole-row').getByText('No heading, no block').waitFor();
      const heading = menu.getByTestId('ref-heading-row').filter({ hasText: 'Limits' });
      await heading.getByText('H2', { exact: true }).waitFor();
      const block = menu.getByTestId('ref-block-row').filter({ hasText: 'Table · 3 columns, 3 rows' });
      await block.waitFor();
      expect('block row', await box(block), { minH: '38px' });
      expect('block tile', await box(block.locator('.dk-kind-tile')), { w: 22, h: 22, radius: '6px', bg: 'rgb(227, 239, 250)' });
      await menu.getByTestId('ref-block-row').filter({ hasText: 'Figure 2. Throttle hits per day' }).getByText('Image · caption').waitFor();
      const order = await menu.evaluate((el) =>
        [...el.querySelectorAll('[data-testid^="ref-"]')].map((n) => n.getAttribute('data-testid')).filter((t) => t !== 'ref-pick-head'),
      );
      if (order.indexOf('ref-heading-row') > order.indexOf('ref-block-row')) throw new Error('headings should come before blocks: ' + order);
      await block.click();
      await content.locator('.dk-chip-page').getByText('Limits').waitFor();
      await p.getByText(/^Saved/).waitFor();
      const stored = await p.getByTestId('docs-editor-surface').evaluate((el) => {
        const found = [];
        el.editor.state.doc.descendants((n) => {
          if (n.type.name === 'docRef') found.push(n.attrs);
        });
        return found;
      });
      if (stored[0]?.pageId !== target || stored[0]?.targetBlockId !== 'b-0000a2') throw new Error('the link is not stored by ids: ' + JSON.stringify(stored));
    });

    await s.step('search reads picture captions: the result says "Picture · caption" and opens the page at the picture', async () => {
      await p.getByRole('button', { name: 'Publish', exact: true }).click();
      const d = p.getByRole('dialog', { name: 'Publish page' });
      await d.getByRole('button', { name: /^Publish v\d+/ }).click();
      await d.waitFor({ state: 'detached' });
      await p.getByRole('button', { name: 'Edit', exact: true }).waitFor();
      const back = await api('GET', `/docs/pages/${target}/backlinks`);
      if (!back.pages.some((r) => r.page_id === notes && r.target_block?.kind === 'table')) throw new Error('Notes is not listed by its block: ' + JSON.stringify(back.pages));
      await p.keyboard.press('Control+k');
      const dlg = p.getByRole('dialog');
      await dlg.getByRole('combobox').or(dlg.getByRole('textbox')).first().fill('throttle');
      const marker = dlg.getByTestId('match-marker').filter({ hasText: 'Picture · caption' });
      await marker.waitFor();
      expect('match marker', await box(marker), { h: 20, radius: '5px', bg: 'rgb(238, 243, 239)', color: 'rgb(58, 74, 62)', font: '700 10.5px' });
      await marker.click();
      await p.getByTestId('page-title').getByText('Rate limiting', { exact: true }).waitFor();
      await marked('b-0000a3').waitFor();
    });

    await s.step('the header says "N references" (F 34): a 32 px green button; its list names each page and the block it links to', async () => {
      const btn = p.getByTestId('refs-button');
      await btn.waitFor();
      if (!/^\d+ references?$/.test((await btn.textContent()).trim())) throw new Error('refs button: ' + (await btn.textContent()));
      expect('refs button', await box(btn), {
        h: 32,
        radius: '8px',
        bg: 'rgb(227, 241, 231)',
        color: 'rgb(31, 90, 49)',
        font: '700 12.5px',
        border: '1px solid rgb(46, 111, 64)',
      });
      await btn.click();
      const pop = p.getByTestId('refs-popover');
      await pop.getByText(/^Referenced by 2 pages$/).waitFor();
      expect('refs popover', await box(pop), { w: 340, radius: '12px', bg: 'rgb(255, 255, 255)' });
      await pop.getByTestId('refs-row').filter({ hasText: 'Decision log' }).filter({ hasText: 'to Limits' }).first().waitFor();
      await btn.click();
      await pop.waitFor({ state: 'detached' });
    });

    await s.step('a block that others link to carries a count (F 35): 24 px, #1F5A31; it lists the places and opens one', async () => {
      const badge = body().getByTestId('block-refs');
      await badge.waitFor();
      expect('block badge', await box(badge), { h: 24, bg: 'rgb(31, 90, 49)', color: 'rgb(255, 255, 255)', font: '700 11.5px' });
      if ((await badge.textContent()).trim() !== '2') throw new Error('badge count: ' + (await badge.textContent()));
      // it sits over the table's top right corner
      const [b, t] = await Promise.all([badge.boundingBox(), body().locator('[data-block-id="b-0000a2"]').first().boundingBox()]);
      if (Math.abs(b.y + b.height / 2 - t.y) > 14 || Math.abs(b.x + b.width - t.x - t.width) > 14)
        throw new Error(`the badge is not at the table's corner: ${JSON.stringify({ b, t })}`);
      await badge.click();
      const pop = p.getByTestId('block-refs-popover');
      await pop.getByText('2 places link to this table').waitFor();
    });

    await s.step('arriving from a link, a strip names the page it came from (D 25); Clear highlight takes the mark away', async () => {
      // the strip lives as long as the mark (4 s): it is looked for right after the click
      await p.getByTestId('block-refs-popover').getByRole('button', { name: /Decision log/ }).click();
      const banner = p.getByTestId('arrival-banner');
      await banner.getByText('Rate limiting').waitFor().catch(async (e) => {
        const seen = await p.evaluate(() => ({
          banner: document.querySelector('[data-testid="arrival-banner"]')?.textContent ?? null,
          marked: [...document.querySelectorAll('.dk-link-arrive')].map((el) => el.getAttribute('data-block-id')),
        }));
        throw new Error(`${e.message.split('\n')[0]} (on the page: ${JSON.stringify(seen)})`);
      });
      expect('arrival banner', await box(banner), { bg: 'rgb(255, 246, 217)', font: '400 13px' });
      await marked('b-0000b1').waitFor();
      await banner.getByRole('button', { name: 'Clear highlight' }).click();
      await banner.waitFor({ state: 'detached' });
      if (await marked('b-0000b1').count()) throw new Error('the mark is still on');
    });

    await s.step('the full search page: Type filter with counts, a table match is a card that says "row 3" and shows the row', async () => {
      await p.keyboard.press('Control+k');
      const dlg = p.getByRole('dialog');
      await dlg.getByRole('combobox').or(dlg.getByRole('textbox')).first().fill('team');
      await dlg.getByTestId('match-marker').first().waitFor();
      await p.keyboard.press('Control+Enter');
      // on the search page a table match is a card of its own (B 7): "Table", "row 3", the row
      const tcard = p.getByTestId('search-block-card').filter({ hasText: 'row 3' }).first();
      await tcard.waitFor();
      if ((await tcard.getAttribute('data-kind')) !== 'table') throw new Error('not a table card');
      const row = tcard.getByTestId('match-row').first();
      await row.getByText('600').waitFor();
      expect('table row', await box(row), { radius: '6px', border: '1px solid rgb(227, 232, 229)' });
      const tables = p.getByTestId('type-filter-table');
      await tables.waitFor();
      const check = tables.locator('xpath=ancestor::div[@role="checkbox"]');
      if (!/1$/.test((await check.textContent()).trim())) throw new Error('Tables count: ' + (await check.textContent()));
      await check.click();
      await p.getByTestId('search-block-card').filter({ hasText: 'row 3' }).first().waitFor();
      await p.keyboard.press('Escape');
    });

    await s.step('the editor\'s Check links (G 38): a gone block is named with its fix; "Link to the page" mends it', async () => {
      await openPage('Decision log', 'b-0000b1');
      await p.getByRole('button', { name: 'Edit', exact: true }).click();
      await p.getByTestId('check-links').click();
      const panel = p.getByTestId('link-checker');
      await panel.getByTestId('link-checker-summary').getByText('1 of 3 links needs attention').waitFor();
      expect('check panel', await box(panel), { w: 340, bg: 'rgb(251, 252, 251)' });
      const item = panel.getByTestId('link-checker-item');
      await item.getByText('Block not found').waitFor();
      await item.getByRole('button', { name: 'Link to the page' }).click();
      await panel.getByTestId('link-checker-summary').getByText('All 3 links work').waitFor();
      await panel.getByRole('button', { name: 'Close' }).click();
    });

    await s.step('"#" after a space lists the project\'s tickets (C 18); Enter puts in the ticket chip', async () => {
      await api('POST', `/projects/${pid}/tickets`, { title: 'Rate limiting on public endpoints', type: 'story' });
      await p.reload();
      await openDocs(s);
      await openPage('Decision log', 'b-0000b1');
      await p.getByRole('button', { name: 'Edit', exact: true }).click();
      const content = p.getByRole('textbox', { name: 'Page content' });
      await content.getByText('for the numbers.').click();
      await p.keyboard.press('End');
      await p.keyboard.type(' #rate');
      const menu = p.getByTestId('hash-ticket-menu');
      const row = menu.getByTestId('hash-ticket-row').filter({ hasText: 'Rate limiting on public endpoints' });
      await row.waitFor();
      expect('ticket menu', await box(menu), { w: 440, radius: '12px' });
      expect('ticket row', await box(row), { h: 44, radius: '8px', bg: 'rgb(230, 242, 234)' });
      await p.keyboard.press('Enter');
      await menu.waitFor({ state: 'detached' });
      await content.locator('[data-block-id="b-0000b1"] .dk-chip-ticket, [data-block-id="b-0000b1"] [data-ref="ticket"]').first().waitFor();
    });

    await s.step('the search page gives a matched picture a card of its own (B 7): 30 px tile, the picture, its caption', async () => {
      await p.reload();
      await openDocs(s);
      await p.keyboard.press('Control+k');
      const dlg = p.getByRole('dialog');
      await dlg.getByRole('combobox').or(dlg.getByRole('textbox')).first().fill('throttle');
      await dlg.getByTestId('match-marker').first().waitFor();
      await p.keyboard.press('Control+Enter');
      const card = p.getByTestId('search-block-card').filter({ has: p.locator('[data-testid="search-card-thumb"]') }).first();
      await card.waitFor();
      if ((await card.getAttribute('data-kind')) !== 'image') throw new Error('the card is not a picture card');
      expect('kind tile', await box(card.getByTestId('search-card-tile')), { w: 30, h: 30, radius: '9px', bg: 'rgb(240, 232, 250)' });
      expect('card name', await box(card.getByTestId('search-card-name')), { font: '700 15px' });
      expect('thumbnail', await box(card.getByTestId('search-card-thumb')), { w: 120, h: 76, radius: '7px' });
      await card.getByText('CAPTION', { exact: true }).waitFor();
      await card.getByText('Rate limiting', { exact: true }).waitFor();
    });

    await s.step('Status · May be outdated (B 7): the filter counts and narrows to the pages marked outdated', async () => {
      const check = p.getByTestId('search-filter-outdated').locator('xpath=ancestor::div[@role="checkbox"]');
      await check.waitFor();
      if (!/0$/.test((await check.textContent()).trim())) throw new Error('outdated count before: ' + (await check.textContent()));
      await api('PATCH', `/docs/pages/${target}/settings`, { settings: { status: 'outdated' } });
      await p.keyboard.press('Escape');
      await p.keyboard.press('Control+k');
      const dlg = p.getByRole('dialog');
      await dlg.getByRole('combobox').or(dlg.getByRole('textbox')).first().fill('throttle');
      await dlg.getByTestId('match-marker').first().waitFor();
      await p.keyboard.press('Control+Enter');
      const again = p.getByTestId('search-filter-outdated').locator('xpath=ancestor::div[@role="checkbox"]');
      await p.waitForFunction(
        (el) => /1$/.test(el.textContent.trim()),
        await again.elementHandle(),
        { timeout: 8000 },
      );
      await again.click();
      await p.getByTestId('search-block-card').first().waitFor();
      await api('PATCH', `/docs/pages/${target}/settings`, { settings: { status: null } });
      await p.keyboard.press('Escape');
    });

    await s.step('a heading shows a link handle on hover (D 22): 28 px, #EAF0EC; it copies the link and says "Link copied"', async () => {
      await openPage('Rate limiting', 'b-0000a1');
      const heading = body().locator('[data-block-id="b-0000a1"]');
      await heading.hover();
      const handle = heading.getByTestId('heading-link-handle');
      await p.waitForFunction((el) => getComputedStyle(el).opacity === '1', await handle.elementHandle(), { timeout: 5000 });
      expect('heading handle', await box(handle), { w: 28, h: 28, radius: '7px', bg: 'rgb(234, 240, 236)', color: 'rgb(46, 111, 64)' });
      await handle.click();
      const toast = p.getByTestId('heading-link-toast');
      await toast.getByText('Link copied').waitFor();
      await toast.getByText('Rate limiting › Limits').waitFor();
      expect('link toast', await box(toast), { radius: '12px', bg: 'rgb(30, 42, 34)' });
      const copied = await p.evaluate(() => navigator.clipboard.readText());
      if (!copied.endsWith('#block-b-0000a1')) throw new Error('copied ' + copied);
    });

    await s.step('a ticket\'s Linked docs are cards (H 47): 196 px, the page and the block linked, its words, why', async () => {
      // a task (a story opens its own screen, not the ticket dialog)
      const t = await api('POST', `/projects/${pid}/tickets`, { title: 'Send Retry-After on 429' });
      await api('POST', `/tickets/${t.id}/docs`, { page_id: target, block_id: 'b-0000a1' });
      await p.reload();
      await p.getByRole('button', { name: 'Board', exact: true }).click();
      const dlg = await openTicket(s, t.id);
      const card = dlg.getByTestId('ticket-doc-manual');
      await card.waitFor();
      expect('linked doc card', await box(card), { w: 196, radius: '12px', border: '1px solid rgb(220, 227, 222)' });
      expect('card cover', await box(card.getByTestId('tdoc-cover')), { h: 56 });
      await card.getByTestId('tdoc-title').getByText('Rate limiting › Limits').waitFor();
      await card.getByTestId('tdoc-excerpt').getByText(/Plan, Requests \/ min, Burst/).waitFor();
      await card.getByText('Manual link').waitFor();
      await card.hover();
      await card.getByTestId('tdoc-side-panel').click();
      await p.getByTestId('peek-panel').waitFor();
      await p.keyboard.press('Escape');
      await p.getByTestId('peek-panel').waitFor({ state: 'detached' });
      await dlg.getByTestId('ticket-docs-write').waitFor();
      await closeTicket(s);
    });

    await s.step('rename offers the plain-text mentions (H 44); only the ticked one changes, with a new version', async () => {
      const release = await publish('Release notes', {
        type: 'doc',
        content: [
          para('b-0000d1', text('The new Rate limiting headers ship on Friday.')),
          para('b-0000d2', text('We start rate limiting with free plans.')),
        ],
      });
      await p.reload();
      await openDocs(s);
      await openPage('Rate limiting', 'b-0000a1');
      // F2 on the page (not on a tree row, where it renames in place)
      await p.getByTestId('page-title').click();
      await p.keyboard.press('F2');
      const dlg = p.getByRole('dialog', { name: 'Rename page' });
      await dlg.locator('#rename-title').fill('Request limits');
      const group = dlg.getByTestId('rename-mentions');
      await group.getByText('Mentions written as plain text').waitFor();
      const rows = group.getByTestId('rename-mention');
      await rows.nth(1).waitFor();
      expect('unticked box', await box(rows.first().getByTestId('rename-mention-box')), { w: 20, h: 20, radius: '5px' });
      await rows.first().click();
      expect('ticked box', await box(rows.first().getByTestId('rename-mention-box')), { bg: 'rgb(46, 111, 64)' });
      await dlg.getByText('Changes 1 plain-text mention · creates a version on that page').waitFor();
      await dlg.getByTestId('confirm-rename').click();
      await dlg.waitFor({ state: 'detached' });
      const page = await api('GET', `/docs/pages/${release}`);
      const words = page.content.content.map((b) => b.content[0].text);
      if (words[0] !== 'The new Request limits headers ship on Friday.') throw new Error('not changed: ' + words[0]);
      if (words[1] !== 'We start rate limiting with free plans.') throw new Error('changed but not ticked: ' + words[1]);
      if (page.version !== 2) throw new Error('version ' + page.version);
    });

    await s.step('the bulk fix route mends a broken-link group across pages (G 40): one version per changed page', async () => {
      const a = await publish('Old notes A', { type: 'doc', content: [para('b-0000e1', text('See '), { type: 'docRef', attrs: { page: 'Old rules', section: null, label: null } })] });
      const b = await publish('Old notes B', { type: 'doc', content: [para('b-0000e2', text('Also '), { type: 'docRef', attrs: { page: 'Old rules', section: null, label: null } })] });
      const out = await api('POST', `/projects/${pid}/docs/links/fix`, { page: 'Old rules', anchor: null, pages: [a, b], action: 'relink', to: { page_id: notes } });
      if (out.links !== 2 || out.pages !== 2) throw new Error('fix: ' + JSON.stringify(out));
      const pa = await api('GET', `/docs/pages/${a}`);
      if (pa.content.content[0].content[1].attrs.page_id !== notes && pa.content.content[0].content[1].attrs.pageId !== notes)
        throw new Error('not relinked: ' + JSON.stringify(pa.content.content[0]));
    });

    // Touch frames (RichDocsLinks A 4-6, B 8-10, F 32, K 67-68): a context of its own with touch, at 820 x 1180 and 390 x 844
    const touchPage = async (width, height) => {
      const ctx = await s.browser.newContext({
        viewport: { width, height },
        hasTouch: true,
        isMobile: width < 600,
        deviceScaleFactor: 1,
        locale: 'en-US',
        timezoneId: 'UTC',
      });
      ctx.setDefaultTimeout(8000);
      const tp = await ctx.newPage();
      await tp.goto(`${base}/?proj=${pid}&docs=${decision}`);
      await tp.getByTestId('page-title').getByText('Decision log', { exact: true }).waitFor({ timeout: 20000 });
      await tp.locator('.kb-splash').waitFor({ state: 'detached' });
      return { ctx, tp };
    };

    await s.step('tablet: quick open is a 640 px panel with a 54 px head and 54 px rows; a tap on a chip shows its card with 44 px buttons (A 4, K 67)', async () => {
      const { ctx, tp } = await touchPage(820, 1180);
      try {
        await tp.keyboard.press('Control+k');
        const head = tp.locator('.qo-head[data-layout="tablet"]');
        await head.waitFor();
        expect('tablet quick open head', await box(head), { h: 54 });
        const panel = tp.locator('[role="dialog"][data-layout="tablet"] > div > div').first();
        expect('tablet quick open panel', await box(panel), { w: 640, radius: '14px', border: '1px solid rgb(220, 227, 222)' });
        const row = tp.locator('.qo-row').first();
        await row.waitFor();
        expect('tablet quick open row', await box(row), { h: 54, radius: '9px' });
        if (await tp.locator('[role="dialog"] .qo-enter').first().isVisible()) throw new Error('the Enter key hint shows on a tablet');
        await tp.keyboard.press('Escape');
        await head.waitFor({ state: 'detached' });

        const chip = tp.getByTestId('page-body').locator('[data-block-id="b-0000b2"] .dk-chip-page');
        await chip.tap();
        const card = tp.getByTestId('ref-tap-card');
        await card.waitFor();
        expect('tapped card', await box(card), { w: 420 });
        expect('tapped card Open', await box(card.locator('.st-btn-primary').first()), { h: 44, font: '600 13.5px' });
        // the first tap did not leave the page; a second one goes on
        await tp.getByTestId('page-title').getByText('Decision log', { exact: true }).waitFor();
        await chip.tap();
        // the target was renamed to "Request limits" by the rename step above
        await tp.getByTestId('page-title').getByText('Request limits', { exact: true }).waitFor();
        const refs = tp.getByTestId('refs-button');
        await refs.waitFor();
        expect('tablet references button', await box(refs), { h: 44, bg: 'rgb(241, 248, 243)', border: '1px solid rgb(207, 230, 214)' });
        const rb = tp.getByTestId('referenced-by');
        await rb.scrollIntoViewIfNeeded();
        expect('tablet Referenced by', await box(rb), { radius: '14px' });
        expect('tablet Go to link', await box(rb.locator('.rb-go').first()), { h: 44 });
      } finally {
        await ctx.close();
      }
    });

    await s.step('phone: quick open is a full screen (60 px head, 44 px field, 58 px rows); the search page keeps its filters in a full sheet (A 5, B 9-10, K 68)', async () => {
      const { ctx, tp } = await touchPage(390, 844);
      try {
        const chip = tp.getByTestId('page-body').locator('[data-block-id="b-0000b2"] .dk-chip-page');
        await chip.scrollIntoViewIfNeeded();
        await chip.tap();
        const sheet = tp.getByTestId('ref-tap-sheet');
        await sheet.waitFor();
        expect('tapped sheet', await box(sheet), { w: 390, radius: '20px 20px 0px 0px' });
        expect('tapped sheet Open', await box(sheet.locator('.st-btn-primary').first()), { h: 48, font: '600 14.5px' });
        await tp.locator('.ref-sheet-scrim').click({ position: { x: 20, y: 20 } });
        await sheet.waitFor({ state: 'detached' });

        await tp.keyboard.press('Control+k');
        const head = tp.locator('.qo-head[data-layout="phone"]');
        await head.waitFor();
        expect('phone quick open head', await box(head), { w: 390, h: 60 });
        expect('phone quick open field', await box(tp.locator('.qo-field')), { h: 44, radius: '10px', bg: 'rgb(238, 243, 239)' });
        expect('phone quick open back', await box(tp.locator('.qo-back')), { w: 44, h: 44 });
        const input = tp.locator('.fx-qinput');
        await input.fill('rate');
        await tp.locator('.qo-clear').waitFor();
        const row = tp.locator('.qo-row').first();
        await row.waitFor();
        expect('phone quick open row', await box(row), { h: 58 });
        await tp.getByText(/Show all \d+ results/).click();
        const q = tp.locator('.sr-q');
        await q.waitFor();
        expect('phone search field', await box(q), { h: 44, radius: '11px' });
        const pill = tp.locator('.sr-pill.is-on');
        expect('phone scope pill', await box(pill), { h: 44, bg: 'rgb(31, 90, 49)', color: 'rgb(255, 255, 255)' });
        expect('phone filter button', await box(tp.locator('.sr-filter-ico')), { w: 44, h: 44, radius: '11px' });
        await tp.locator('.sr-filter-ico').tap();
        const filters = tp.getByRole('dialog', { name: 'Filters' });
        await filters.waitFor();
        expect('phone filters sheet', await box(filters), { bg: 'rgb(255, 255, 255)' });
        expect('phone filters head', await box(filters.locator('.sr-sheet-head')), { h: 56 });
        expect('phone filter row', await box(filters.locator('.sr-opt').first()), { h: 44 });
        await filters.getByRole('button', { name: 'Back to the results' }).tap();
        await filters.waitFor({ state: 'hidden' });
      } finally {
        await ctx.close();
      }
    });

    await s.step('phone: the page from a ticket is a full screen with a 61 px bar, the back arrow, 44 px buttons and the title 24/700 (I 53)', async () => {
      const t = await api('POST', `/projects/${pid}/tickets`, { title: 'Show Retry-After in the SDK' });
      await api('POST', `/tickets/${t.id}/docs`, { page_id: target, block_id: 'b-0000a1' });
      const ctx = await s.browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1, locale: 'en-US', timezoneId: 'UTC' });
      ctx.setDefaultTimeout(8000);
      const tp = await ctx.newPage();
      try {
        await tp.goto(`${base}/?proj=${pid}&ticket=${t.id}`);
        const card = tp.getByTestId('ticket-doc-manual');
        await card.waitFor({ timeout: 20000 });
        // the ticket dialog on a phone is not Docs code: open the row by its own click handler
        await card.evaluate((el) => el.querySelector('.tdoc-main').click());
        const panel = tp.getByTestId('peek-panel');
        await panel.waitFor();
        await tp.locator('[data-testid="peek-root"][data-from="ticket"]').waitFor({ state: 'attached' });
        expect('page from a ticket', await box(panel), { w: 390, h: 844, radius: '0px' });
        expect('its bar', await box(panel.locator('.pkv-bar')), { h: 61 });
        expect('back to the ticket', await box(tp.getByTestId('peek-back')), { w: 44, h: 44 });
        expect('Open in Docs', await box(tp.getByTestId('peek-open-docs')), { w: 44, h: 44 });
        expect('its title', await box(panel.locator('.pkv-title')), { font: '700 24px' });
        if (await tp.getByTestId('peek-close').count()) throw new Error('the full screen keeps a close button beside the back arrow');
        await tp.getByTestId('peek-back').tap();
        await panel.waitFor({ state: 'detached' });
        await tp.getByRole('dialog', { name: /^Ticket / }).waitFor();
      } finally {
        await ctx.close();
      }
    });

    await s.step('Docs health on touch: Out of date is one card per page (J 60, 62); on a phone Relink is a sheet (G 43)', async () => {
      const now = new Date().toISOString();
      const health = {
        checked_at: now,
        digest: { on: false, schedule: 'weekly', last_sent: null },
        out_of_date: [
          { page_id: target, title: 'Request limits', parent: null, edited_at: now, checked_at: now, reasons: [{ key: 'k1', kind: 'ticket', ref: 'KAN-9', text: 'KAN-9 moved to Done. This table still says 60.', compared: 'ticket KAN-9', block_id: 'b-0000a2', block_label: 'Limits', block_type: 'table' }] },
        ],
        missing: [],
        overlaps: [],
        broken: [
          { page_id: notes, title: 'Release notes', ref: 'Old rules', status: 'missing' },
          { page_id: decision, title: 'Decision log', ref: 'Old rules', status: 'missing' },
        ],
        counts: { out_of_date: 1, missing: 0, broken: 2, overlaps: 0, total: 3 },
      };
      // Docs health needs Docs AI and a check that has run: both are answered here, the server is not asked
      const mock = async (tp) => {
        await tp.route(/\/projects\/[^/]+\/docs\/ai$/, (r) => (r.request().method() === 'GET'
          ? r.fulfill({ json: { enabled: true, master: true, state: 'ready', member_id: 'm1', member: { id: 'm1', name: 'Docs helper', provider: 'claude', model: null, metered: false }, problem: null, candidates: [] } })
          : r.continue()));
        await tp.route(/\/docs\/ai\/health\/count$/, (r) => r.fulfill({ json: { count: 3 } }));
        await tp.route(/\/docs\/ai\/health$/, (r) => (r.request().method() === 'GET' ? r.fulfill({ json: health }) : r.continue()));
      };
      const openHealth = async (tp, tablet) => {
        await tp.getByRole('button', tablet ? { name: 'Expand page tree' } : { name: 'Pages', exact: true }).first().click();
        await tp.getByTestId('tree-docs-health').click();
        // the tree drawer closes once Docs health is chosen
        await tp.getByTestId('tree-drawer').waitFor({ state: 'detached' });
        await tp.getByTestId('docs-health').waitFor();
      };
      const look = (tp) => tp.locator('[data-testid="health-out-of-date"]').first();
      for (const [w, h] of [[820, 1180], [390, 844]]) {
        const { ctx, tp } = await touchPage(w, h);
        try {
          await mock(tp);
          await tp.reload();
          await tp.getByTestId('page-title').waitFor({ timeout: 20000 });
          await openHealth(tp, w > 600);
          const card = look(tp);
          await card.waitFor();
          expect(`out of date card ${w}`, await box(card), { radius: '12px', bg: 'rgb(255, 255, 255)', border: '1px solid rgb(227, 232, 229)' });
          expect(`card title ${w}`, await box(card.locator('.dh-card-title')), { font: '700 14.5px' });
          expect(`card block chip ${w}`, await box(card.locator('.dh-card-block')), { h: 24, radius: '7px' });
          const btns = await card.locator('.dh-card-acts .st-btn').evaluateAll((els) => els.map((e) => [e.textContent, Math.round(e.getBoundingClientRect().height)]));
          if (btns.length !== 2 || btns[0][0] !== 'Review block' || btns.some(([, bh]) => bh !== 44)) throw new Error('card buttons: ' + JSON.stringify(btns));
          const pad = await card.evaluate((el) => getComputedStyle(el).padding);
          if (pad !== (w > 600 ? '14px 16px' : '14px')) throw new Error(`card padding ${pad} at ${w}`);
          if (w < 600) {
            await tp.getByRole('tab', { name: /^Broken links/ }).click();
            await tp.getByTestId('broken-relink').first().click();
            const sheet = tp.getByTestId('relink-dialog');
            await sheet.waitFor();
            expect('relink sheet', await box(sheet), { w: 390, radius: '20px 20px 0px 0px' });
            expect('relink field', await box(sheet.locator('.rl-find')), { h: 44, radius: '8px' });
            expect('relink row', await box(sheet.getByTestId('relink-option').first()), { h: 54 });
            expect('relink button', await box(sheet.getByTestId('relink-apply')), { h: 48 });
            await tp.keyboard.press('Escape');
            await sheet.waitFor({ state: 'detached' });
          }
        } finally {
          await ctx.close();
        }
      }
    });
  },
};
