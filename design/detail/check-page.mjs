// The two functions of check.mjs that run inside the page. Each one is sent to the browser as text, so it uses nothing
// from outside itself.

/** Looks at the state on the stage. Returns its faults, the elements that can move, where clicks lead, and its markup. */
export function audit({ width, words, touch, typed }) {
  const stage = document.querySelector('.stage');
  const faults = [];
  const name = (el) => `${el.dataset?.v ? `“${el.dataset.v}”` : `<${el.tagName.toLowerCase()} class="${el.getAttribute('class') ?? ''}">`}${el.textContent.trim() ? ` with “${el.textContent.trim().replace(/\s+/g, ' ').slice(0, 40)}”` : ''}`;
  const parse = (c) => { const [r, g, b, a = 1] = c.match(/[\d.]+/g).map(Number); return { r, g, b, a }; };
  const over = (top, under) => { const a = top.a + under.a * (1 - top.a); const mix = (k) => (a ? (top[k] * top.a + under[k] * under.a * (1 - top.a)) / a : 0); return { r: mix('r'), g: mix('g'), b: mix('b'), a }; };
  const light = ({ r, g, b }) => { const f = (v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const style = (el, pseudo) => getComputedStyle(el, pseudo);
  const modal = stage.querySelector('.scrim');
  const hidden = (el) => el.closest('.sr') || style(el).visibility === 'hidden' || !el.getClientRects().length;
  const behind = (el) => modal && !modal.contains(el);
  const ground = (el) => {
    const layers = [];
    for (let n = el; n; n = n.parentElement) {
      // the painting of Home is a picture under everything: nothing may stand on it without a ground of its own
      if (n.classList.contains('desk')) {
        // The one exception is the bare clock of the lock screen (LkNames): its halo, a text shadow, is its ground
        const halo = el.closest('[data-halo]') && style(el).textShadow.match(/rgba?\([^)]*\)/)?.[0];
        if (halo) layers.push({ ...parse(halo), a: 1 });
        else faults.push(`${name(el)} stands straight on the painting: it needs a ground of its own`);
        break;
      }
      if (style(n).backgroundImage !== 'none') faults.push(`${name(n)} has a picture as its ground: the contrast cannot be checked`);
      layers.push(parse(style(n).backgroundColor));
      if (layers.at(-1).a === 1) break;
    }
    return layers.reverse().reduce((under, top) => over(top, under), { r: 255, g: 255, b: 255, a: 1 });
  };
  const legible = (el, pseudo) => {
    // what is inert answers nothing and is drawn dimmed on purpose: WCAG 1.4.3 leaves inactive parts out
    if (el.closest('[inert]')) return;
    const s = style(el, pseudo);
    let ink = parse(s.color);
    for (let n = el; n; n = n.parentElement) ink = { ...ink, a: ink.a * Number(style(n).opacity) };
    const bottom = ground(el);
    const got = contrast(over(ink, bottom), bottom);
    const need = parseFloat(s.fontSize) >= 24 ? 3 : 4.5;
    if (got < need) faults.push(`the contrast of ${name(el)} is ${(Math.floor(got * 100) / 100).toFixed(2)}:1, it needs ${need}:1`);
  };

  // ---- every text: contrast, inside its box, not on another text
  const texts = [];
  const walk = document.createTreeWalker(stage, NodeFilter.SHOW_TEXT);
  for (let node = walk.nextNode(); node; node = walk.nextNode()) {
    const el = node.parentElement;
    if (!node.textContent.trim() || hidden(el) || behind(el)) continue;
    legible(el);
    // what a script writes when it has nothing to say; a page that writes about such a word quotes it
    if (/(?<![“"])(?:\bundefined\b|\bNaN\b|\[object )/.test(node.textContent)) faults.push(`${name(el)} says what no person wrote`);
    // text of a control that no rule gives a type is in the browser's own small one, which no table says
    if (typed && style(el).fontSize === '13.3333px') faults.push(`${name(el)} is drawn in the browser’s own type size, not in one of tokens.css`);
    const range = document.createRange();
    range.selectNodeContents(node);
    const boxes = [...range.getClientRects()].filter((b) => b.width > 0);
    if (boxes.length > 1) for (const { 0: word, index } of node.textContent.matchAll(/(?<![\p{L}\p{N}_./<>-])\p{L}{2,14}(?![\p{L}\p{N}_./<>-])/gu)) {
      const letters = document.createRange();
      letters.setStart(node, index);
      letters.setEnd(node, index + word.length);
      if (new Set([...letters.getClientRects()].map((b) => Math.round(b.top))).size > 1) { faults.push(`the word “${word}” of ${name(el)} is broken in the middle`); break; }
    }
    let cut = false, floats = false, shown = boxes;
    for (let n = el; n && n !== stage.parentElement; n = n.parentElement) {
      const s = style(n);
      if (s.textOverflow === 'ellipsis' && s.overflowX !== 'visible' && s.display !== 'inline') { if (n.scrollWidth > n.clientWidth + 1 && n.clientWidth < 60) faults.push(`the text ${name(el)} is cut to ${n.clientWidth} px, which nobody can read`); cut = true; break; }
      if (s.webkitLineClamp !== 'none' && s.overflowY !== 'visible') { cut = true; break; } // cut after so many lines, on purpose
      if (/auto|scroll/.test(`${s.overflowY} ${s.overflowX}`) ) { if (n.scrollWidth > n.clientWidth + 1) faults.push(`${name(n)} scrolls sideways`); if (n.scrollHeight > n.clientHeight + 1 && n.clientHeight < 40) faults.push(`the text ${name(el)} scrolls in a box of ${n.clientHeight} px, which nobody can read`);
        // what the box shows of the text can still stand on another text
        const port = n.getBoundingClientRect();
        shown = boxes.map((b) => ({ left: Math.max(b.left, port.left), right: Math.min(b.right, port.right), top: Math.max(b.top, port.top), bottom: Math.min(b.bottom, port.bottom) })).filter((b) => b.right > b.left && b.bottom > b.top);
        cut = true; break; }
      if (s.display === 'inline' || s.display === 'contents') continue;
      const box = n.getBoundingClientRect();
      const bad = boxes.find((b) => b.left < box.left - 1 || b.right > box.right + 1 || b.top < box.top - 4 || b.bottom > box.bottom + 4);
      if (bad) { faults.push(`the text ${name(el)} is outside its box ${name(n)}`); break; }
      if (s.position === 'absolute') { floats = true; break; }
    }
    if (!cut && boxes.some((b) => b.left < 0 || b.right > width + 1)) faults.push(`the text ${name(el)} is outside the window`);
    if (!cut && el.closest('.desk') && !el.closest('[inert]') && boxes.some((b) => b.bottom > stage.getBoundingClientRect().bottom + 1)) faults.push(`the text ${name(el)} runs off the foot of the window`);
    if (!cut || shown !== boxes) texts.push({ el, boxes: shown, layer: el.closest('.pop, .dialog, .toast, .panel, .tray, .screen-num, .ask, .take-all, .waiter, .calm-row, .card-tag, .toast-call, .sys-note, .more-tile'), floats });
  }
  for (let i = 0; i < texts.length; i += 1) for (let j = i + 1; j < texts.length; j += 1) {
    const [a, b] = [texts[i], texts[j]];
    if (a.layer !== b.layer || a.el === b.el || a.el.contains(b.el) || b.el.contains(a.el)) continue;
    if (a.boxes.some((p) => b.boxes.some((q) => Math.min(p.right, q.right) - Math.max(p.left, q.left) > 2 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 4))) faults.push(`the text ${name(a.el)} is on ${name(b.el)}`);
  }
  for (const el of stage.querySelectorAll('input, textarea')) {
    if (behind(el)) continue;
    legible(el, el.value ? undefined : '::placeholder');
    if (el.tagName === 'TEXTAREA' && el.scrollHeight > el.clientHeight + 2 && !/auto|scroll/.test(style(el).overflowY)) faults.push(`the text of the field ${name(el)} is cut`);
  }
  for (const el of stage.querySelectorAll('*')) for (const p of ['::before', '::after']) if (!['none', 'normal', '""'].includes(style(el, p).content)) faults.push(`${name(el)} has text in ${p}, which nothing can check`);

  // ---- boxes that float stay on the stage, and the page never scrolls sideways
  const all = stage.getBoundingClientRect();
  for (const el of stage.querySelectorAll('.pop, .dialog, .toast')) {
    const box = el.getBoundingClientRect();
    if (box.width < 200) faults.push(`${name(el)} is squeezed to ${Math.round(box.width)} px`);
    if (box.left < all.left - 1 || box.right > all.right + 1 || box.bottom > all.bottom + 1) faults.push(`${name(el)} goes over the edge of the window`);
  }
  for (const svg of stage.querySelectorAll('svg')) { const box = svg.getBoundingClientRect(); const s = style(svg); if (s.display !== 'none' && s.visibility !== 'hidden' && svg.checkVisibility() && (box.width < 1 || box.height < 1)) faults.push(`a drawing of ${name(svg.parentElement)} has no size, so nobody sees it`); }
  if (document.documentElement.scrollWidth > width) faults.push(`the page is ${document.documentElement.scrollWidth} px wide, more than the window`);

  // ---- what stands in front of Home: each control takes the click on itself, and nobody who waits covers a number
  const FRONT = '.ask, .take-all, .waiter, .more-tile, .toast-call, .calm-row, .panel, .call-tab, .sys-note';
  const usable = (el) => el.closest(FRONT) && !el.closest('[inert]') && !hidden(el) && el.getAttribute('aria-disabled') !== 'true' && !el.disabled;
  const scroller = (el) => { let node = el.parentElement; while (node && node !== stage && !/auto|scroll/.test(style(node).overflowY)) node = node.parentElement; return node === stage ? null : node; };
  for (const el of stage.querySelectorAll('.desk button, .desk input')) {
    if (!usable(el)) continue;
    const box = el.getBoundingClientRect();
    // what a scrolling box hides is not covered: the person scrolls to it
    const port = scroller(el)?.getBoundingClientRect() ?? all;
    const points = [0.5, 0.12, 0.88].flatMap((x) => [0.5, 0.2, 0.8].map((y) => [box.left + box.width * x, box.top + box.height * y]))
      .filter(([x, y]) => x > port.left && x < port.right && y > port.top && y < port.bottom && x >= 0 && y >= 0 && x < innerWidth && y < innerHeight);
    const cover = points.map(([x, y]) => document.elementFromPoint(x, y)).find((top) => top && !el.contains(top) && !top.contains(el) && !top.closest('[role="listbox"], [role="menu"]')); // an open list lies over what is under it
    if (cover) faults.push(`the control ${name(el)} is partly under ${name(cover.closest('[data-v]') ?? cover)}: a click there does something else`);
  }
  // the figure of one who waits lets a click through to what lies under it, which then cannot be seen: measured, not clicked
  for (const figure of stage.querySelectorAll('.waiter > .cast')) for (const el of stage.querySelectorAll('.ask button, .ask input, .take-all')) {
    if (!usable(el)) continue;
    const [p, q] = [figure.getBoundingClientRect(), el.getBoundingClientRect()];
    const shared = Math.max(0, Math.min(p.right, q.right) - Math.max(p.left, q.left)) * Math.max(0, Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top));
    if (shared > 0.12 * q.width * q.height) faults.push(`${name(figure)} stands on the control ${name(el)}: nobody sees what it says`);
  }
  // a line that says what just happened, scrolled out of sight
  for (const el of stage.querySelectorAll('.panel .line')) {
    const port = scroller(el)?.getBoundingClientRect();
    const box = el.getBoundingClientRect();
    if (port && !hidden(el) && (box.bottom > port.bottom + 1 || box.top < port.top - 1)) faults.push(`${name(el)} is below what can be seen: the person has to scroll to it`);
  }
  const waiting = [...stage.querySelectorAll('.lock-asks, .lock-face')].filter((el) => !el.closest('.lock-mini'));
  const behindThem = [...stage.querySelectorAll('.wg, .tk, .lock-time, .lock-pass')].filter((el) => !el.closest('.lock-mini'));
  for (const el of waiting) for (const other of behindThem) {
    const [p, q] = [el.getBoundingClientRect(), other.getBoundingClientRect()];
    if (Math.min(p.right, q.right) - Math.max(p.left, q.left) > 2 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 2) faults.push(`${name(el)} covers ${name(other)}`);
  }

  // ---- the area that can be clicked
  if (touch) for (const el of stage.querySelectorAll('button, input, textarea, a, [tabindex="0"]')) {
    if (behind(el) || hidden(el)) continue;
    const box = el.getBoundingClientRect();
    if (box.width < 43.5 || box.height < 43.5) faults.push(`the click area of ${name(el)} is ${Math.round(box.width)} × ${Math.round(box.height)} px, it needs 44 × 44`);
  }

  // ---- the words
  const squash = (s) => s.replace(/\s+/g, ' ').trim();
  const said = squash([...stage.querySelectorAll('*')].map((el) => [el.getAttribute('title'), el.getAttribute('aria-label'), el.getAttribute('placeholder'), el.value].filter((v) => typeof v === 'string').join(' ')).join(' '));
  const seen = [];
  const nodes = document.createTreeWalker(stage, NodeFilter.SHOW_TEXT);
  for (let n = nodes.nextNode(); n; n = nodes.nextNode()) if (n.parentElement.closest('.sr') || (style(n.parentElement).visibility !== 'hidden' && n.parentElement.getClientRects().length)) seen.push(n.textContent);
  const shown = squash(seen.join(''));
  const spaced = squash(stage.innerText);
  for (const w of words) if (![shown, spaced, said].some((t) => t.includes(squash(w)))) faults.push(`the words “${w}” are not on the page`);
  for (const el of stage.querySelectorAll('button, input, textarea, [role="dialog"]')) if (!squash(el.getAttribute('aria-label') ?? el.closest('label')?.textContent ?? (document.querySelector(`label[for="${el.id}"]`)?.textContent || el.textContent))) faults.push(`${name(el)} has no name for a screen reader`);
  if (!shown) faults.push('nothing is drawn');
  return {
    faults: [...new Set(faults)], fields: [...new Set([...stage.querySelectorAll('[data-f]')].flatMap((el) => el.dataset.f.split(', ')))], parts: [...new Set([...stage.querySelectorAll('[data-el]')].map((el) => el.dataset.el))],
    goals: [...new Set([...stage.querySelectorAll('[data-to]')].map((el) => el.dataset.to))],
    goOff: stage.querySelector('[data-el="go"] > [aria-disabled]') !== null,
    picture: stage.innerHTML.replace(/ data-(?:to|pick|then|focus|el|f|v)(?:="[^"]*")?/g, ''),
  };
}

/** Reads the values of each named element (data-v) as names of tokens.css, from the rules that give them. */
export function measure({ rows }) {
  const stage = document.querySelector('.stage');
  const rules = [...document.styleSheets].flatMap((s) => [...s.cssRules]).filter((r) => r.selectorText);
  // :where() weighs nothing
  const weight = (whole) => { const sel = whole.replace(/:where\((?:[^()]|\([^()]*\))*\)/g, ''); return (sel.match(/#[\w-]+/g) ?? []).length * 1e4 + (sel.match(/\.[\w-]+|\[[^\]]+\]|:(?!:|not|is|where)[\w-]+/g) ?? []).length * 100 + (sel.replace(/[.#][\w-]+|\[[^\]]+\]|::?[\w-]+(?:\([^)]*\))?/g, ' ').match(/[a-z][\w-]*/gi) ?? []).length; };
  const given = (el, prop) => {
    let best = null;
    rules.forEach((r, order) => {
      const value = r.style.getPropertyValue(prop);
      if (!value) return;
      // one selector of the list: a comma inside quotes or brackets does not end it
      for (const sel of r.selectorText.match(/(?:"[^"]*"|'[^']*'|\((?:[^()]|\([^()]*\))*\)|[^,"'()])+/g) ?? []) {
        let hit = false;
        try { hit = el.matches(sel); } catch { /* a selector this browser does not know */ }
        const rank = weight(sel);
        if (hit && (!best || rank > best.rank || (rank === best.rank && order >= best.order))) best = { rank, order, value };
      }
    });
    return best?.value ?? '';
  };
  const inherited = (el, prop) => { for (let n = el; n; n = n.parentElement) { const v = given(n, prop); if (v && v !== 'inherit') return v; } return ''; };
  const short = (v) => v.replace(/var\((--[\w-]+)\)/g, '$1').replace(/--space-0\b/g, '0');
  const label = (parts) => parts.filter(([, v]) => v).map(([k, v]) => `${k}${short(v)}`).join('; ');
  const read = (el) => ({
    size: label([['width ', given(el, 'width')], ['height ', given(el, 'height')], ['min-height ', given(el, 'min-height')], ['max-width ', given(el, 'max-width')], ['max-height ', given(el, 'max-height')]]),
    padding: short(given(el, 'padding')), gap: short(given(el, 'gap')), radius: short(given(el, 'border-radius')),
    colours: label([['text ', inherited(el, 'color')], ['ground ', given(el, 'background-color')], ['edge ', given(el, 'border')], ['edge colour ', given(el, 'border-color')], ['shadow ', given(el, 'box-shadow')]]),
    type: [inherited(el, 'font-size'), inherited(el, 'font-weight'), inherited(el, 'line-height')].map(short).join(', '),
    layer: short(given(el, 'z-index')), cursor: inherited(el, 'cursor'), outline: given(el, 'outline') === '' ? '' : short(given(el, 'outline')), underline: given(el, 'text-decoration'),
  });
  const PLAIN = ['is-hover', 'is-pressed', 'is-focus', 'is-chosen'];
  const changes = (el, base) => {
    const say = (how, now) => { const list = Object.keys(base).filter((k) => now[k] !== base[k]).map((k) => `${k}: ${now[k] || 'none'}`); return list.length ? `${how}: ${list.join(', ')}` : ''; };
    const acts = el.matches('button, input, textarea, [tabindex="0"], .crit, .ticket, .ai-row, .finding');
    const found = [];
    if (acts) for (const [cls, how] of [['is-hover', 'pointer over'], ['is-pressed', 'pressed'], ['is-focus', 'keyboard focus'], ['is-chosen', 'chosen']]) {
      if (cls === 'is-chosen' && !el.matches('.option')) continue;
      if (cls === 'is-focus' && !el.matches('button, input, textarea, [tabindex="0"]')) continue;
      el.classList.add(cls);
      found.push(say(how, read(el)));
      el.classList.remove(cls);
    }
    if (el.matches('button')) {
      el.setAttribute('aria-disabled', 'true');
      found.push(say('off', read(el)));
      el.removeAttribute('aria-disabled');
    }
    for (const w of ['820', '390']) { stage.dataset.w = w; found.push(say(`${w} px`, read(el))); }
    stage.dataset.w = '1280';
    return found.filter(Boolean).join('. ');
  };
  const done = new Map();
  for (const { id, part } of rows) {
    window.KB.show(id);
    for (const el of stage.querySelectorAll('[data-v]')) {
      const key = `${part}|${el.dataset.v}`;
      if (done.has(key)) { if (el.dataset.f) for (const f of el.dataset.f.split(', ')) done.get(key).fields.add(f); continue; }
      PLAIN.forEach((c) => el.classList.remove(c));
      const off = el.getAttribute('aria-disabled');
      if (off) el.removeAttribute('aria-disabled');
      const v = read(el);
      const tab = el.matches('button, input, textarea, a, [tabindex="0"]');
      const shift = changes(el, v);
      let area = '';
      if (tab) { stage.dataset.w = '390'; const b = el.getBoundingClientRect(); area = `at least 44 × 44 px, ${b.height >= 60 ? 'grows with its text' : `${Math.round(b.height)} px high`}`; stage.dataset.w = '1280'; }
      const says = el.getAttribute('aria-hidden') === 'true' ? 'nothing' : (el.getAttribute('aria-label') ? `“${el.getAttribute('aria-label').slice(0, 60)}”` : tab ? (el.closest('label') ? 'the words of its label' : document.querySelector(`label[for="${el.id}"]`) && el.id ? 'the words of its label' : 'its words') : 'its words');
      const role = el.getAttribute('role');
      done.set(key, { part, id, name: el.dataset.v, v, tab, area, says: role ? `${says} (${role})` : says, shift, fields: new Set(el.dataset.f ? el.dataset.f.split(', ') : []) });
    }
  }
  return [...done.values()].map((d) => ({ part: d.part, cells: [d.name, d.v.size, d.v.padding, d.v.gap, d.v.radius, d.v.colours, d.v.type, d.v.layer, d.v.cursor || 'default', d.area || 'not clickable', d.tab ? 'in reading order' : 'not reached', d.says, [...d.fields].join(', ') || 'fixed words', d.shift || 'none'] }));
}

/** Plays every move of this page fast, to its end and then again with a jump in the middle. Returns the ones that end wrong. `part` of `of`: only every so manieth state, for several pages at once. */
export async function play({ part = 0, of = 1 } = {}) {
  const { KB, STATES } = window;
  const stage = document.querySelector('.stage');
  const wrong = [];
  const ids = new Set(KB.ids());
  const drawn = () => stage.innerHTML;
  const left = () => stage.getAnimations({ subtree: true }).length;
  KB.state.rate = 60;
  for (const row of STATES.filter((r) => ids.has(r.id)).filter((_, i) => i % of === part)) for (const m of row.moves.filter((x) => ids.has(x.to))) {
    KB.show(m.to);
    const goal = drawn();
    KB.show(row.id);
    await KB.go(m.to);
    if (drawn() !== goal || left()) wrong.push(`${row.id} → ${m.to}`);
    KB.show(row.id);
    const first = KB.go(m.to);
    KB.show(m.to);
    await first;
    if (drawn() !== goal || left()) wrong.push(`${row.id} → ${m.to}, interrupted`);
  }
  KB.state.rate = 1;
  return wrong;
}

/** The moves of a clock that fade in, a second time, a part that is already there with the same words: it would blink. */
export function twice() {
  const { KB, STATES } = window;
  const stage = document.querySelector('.stage');
  const ids = new Set(KB.ids());
  const words = (id, part) => { KB.show(id); return [...stage.querySelectorAll(`[data-el="${part}"]`)].map((n) => n.textContent).join('|'); };
  return STATES.filter((r) => ids.has(r.id)).flatMap((r) => r.moves.filter((m) => ids.has(m.to) && /\bpass(?:es)?\b|\bends\b/.test(m.start)).flatMap((m) => m.changes
    .filter((c) => c.on === 'to' && c.property === 'opacity' && Number(c.from) === 0 && !m.changes.some((x) => x.on === 'from' && x.part === c.part))
    .filter((c) => { const now = words(r.id, c.part); return now !== '' && now === words(m.to, c.part); })
    .map((c) => `${r.id} → ${m.to}: “${c.part}”`)));
}

/** Plays each move that a click or a key on a control starts, with the focus on that control. Returns the ones after which nothing on the page has the focus. */
export async function focused() {
  const { KB, STATES } = window;
  const stage = document.querySelector('.stage');
  const lost = [];
  const ids = new Set(KB.ids());
  // what `keyboard` says has the focus is marked on the page
  for (const row of STATES.filter((r) => ids.has(r.id) && /\bhas the focus|\bthe focus goes/.test(r.keyboard.split(';')[0]))) {
    KB.show(row.id);
    if (!stage.querySelector('[data-focus], .is-focus')) lost.push(`${row.id}, by its text “${row.keyboard}”`);
  }
  KB.state.rate = 60;
  for (const row of STATES.filter((r) => ids.has(r.id))) for (const m of row.moves.filter((x) => ids.has(x.to) && /\b(?:click|Enter|Esc)\b/.test(x.start))) {
    KB.show(row.id);
    // what is behind an open window cannot be reached
    const control = (stage.querySelector('.scrim') ?? stage).querySelector(`[data-to="${m.to}"]`) ?? (/\bEsc\b/.test(m.start) ? stage.querySelector('[data-focus]') : null);
    if (!control) continue;
    control.focus();
    if (document.activeElement !== control) continue;
    await KB.go(m.to);
    if (!stage.contains(document.activeElement)) lost.push(`${row.id} → ${m.to}`);
  }
  KB.state.rate = 1;
  return lost;
}

/** The ground point of a sheet: the lowest visible row of its first frame (320 px), and the middle of what stands on it. */
export async function feet(url) {
  const img = new Image();
  img.src = url;
  await img.decode();
  const ground = (frame) => {
    const g = new OffscreenCanvas(320, 320).getContext('2d');
    g.drawImage(img, -320 * frame, 0);
    const { data } = g.getImageData(0, 0, 320, 320);
    const solid = (x, y) => data[(y * 320 + x) * 4 + 3] > 128;
    const across = (y) => Array.from({ length: 320 }, (_, x) => x).filter((x) => solid(x, y));
    let y = 320;
    while (y > 1 && !across(y - 1).length) y -= 1;
    const low = Array.from({ length: 6 }, (_, i) => across(Math.max(0, y - 1 - i))).flat();
    // an empty frame has no ground point: NaN, which the rule reports
    return low.length ? { x: (Math.min(...low) + Math.max(...low) + 1) / 2, y } : { x: NaN, y: NaN };
  };
  return { first: ground(0), last: ground(img.width / 320 - 1) };
}

/**
 * What a call shows just now, read from the page alone: who is in front, how many stand in the row, are being sent or
 * wait for later, and the controls a person can press, with those that do nothing. `press` presses the control of that
 * number first; `clock` lets the time of the state be over.
 */
export async function onCall({ press = null, clock = false } = {}) {
  const stage = document.querySelector('.stage');
  const FRONT = '.ask, .take-all, .waiter, .more-tile, .toast-call, .calm-row, .panel, .call-tab, .sys-note, .lock-face';
  const usable = () => [...stage.querySelectorAll('button')].filter((b) => b.closest(FRONT) && !b.closest('[inert], .is-busy') && b.getAttribute('aria-disabled') !== 'true');
  if (press !== null) usable()[press].click();
  if (clock) await window.KB.over();
  // a click is over after its own microtasks: motion is off here
  await new Promise((done) => { setTimeout(done, 0); });
  const count = (css) => stage.querySelectorAll(css).length;
  const number = (el) => Number(/\d+/.exec(el?.textContent ?? '')?.[0] ?? 0);
  const later = [...stage.querySelectorAll('.calm-chip, .panel .ask-line')].find((el) => /for later/.test(el.textContent));
  const list = stage.querySelector('[data-modal]');
  const tab = stage.querySelector('.call-badge');
  const controls = usable();
  // the window over another app shows only the one in front: the page says who else waits (corner.html)
  const told = stage.querySelector('[data-moment]');
  const moment = told ? JSON.parse(told.dataset.moment) : null;
  const waits = { row: count('.waiter') + number(stage.querySelector('.more-tile')) + number(tab), later: number(later) };
  return {
    state: stage.dataset.state, listed: Boolean(list),
    front: stage.querySelector('.ask .ask-head b')?.textContent ?? '', news: Boolean(stage.querySelector('.ask')) && !stage.querySelector('.ask-later'),
    row: moment && !tab ? moment.row.length : waits.row, lines: count('[data-line]'), later: moment ? moment.later.length : waits.later,
    controls: controls.map((b) => ({ words: b.getAttribute('aria-label') ?? b.textContent, el: b.dataset.el ?? '', leads: Boolean(b.dataset.to) })),
  };
}
