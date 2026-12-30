// Shows one state of a screen and plays the moves between states, as states.json describes them.
//   ?state=<id>  &theme=light|dark  &width=390|820|1280  &before=1  &bar=0  &still=1 (nothing turns, for pictures)
// A page calls KB.start({ screen, title, render: { '<id>': () => html }, before: () => html }).
'use strict';
const KB = (() => {
  const query = new URLSearchParams(location.search);
  const asked = query.get('motion');
  const S = { rate: Number(query.get('rate')) || 1, reduced: asked ? asked === 'reduced' : matchMedia('(prefers-reduced-motion: reduce)').matches, theme: query.get('theme') === 'dark' ? 'dark' : 'light', width: query.get('width'), before: query.get('before') === '1', id: null };
  const still = query.get('still') === '1';
  let page, rows, byId, stage, tools, info, running = [], turn = 0, busy = null, leaving = false, timer = null, had = null, clock = null, from = null, last = null; // last: what had the focus on the stage before the bar took it
  const came = new Map(); // state → the state it was opened from, and what had the focus there

  const el = (tag, attrs = {}, ...kids) => {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) k.startsWith('on') ? node.addEventListener(k.slice(2), v) : v !== false && v != null && node.setAttribute(k, v === true ? '' : v);
    node.append(...kids.filter((x) => x != null));
    return node;
  };
  // read where it is used: the tokens of a look (`.desk`) are not seen from the stage
  const token = (name, node) => getComputedStyle(node).getPropertyValue(name).trim();
  const pick = (part) => [...stage.querySelectorAll(`[data-el="${part}"]`)];

  /** Two key frames for one change; a height of `auto` is measured, a name that starts with -- is a token. */
  function frames(node, c) {
    const value = (v) => (String(v).startsWith('--') ? token(v, node) : String(v));
    const make = {
      opacity: (v) => ({ opacity: value(v) }),
      translateY: (v) => ({ transform: `translateY(${value(v)})` }),
      translateX: (v) => ({ transform: `translateX(${value(v)})` }),
      scale: (v) => ({ transform: `scale(${value(v)})` }),
      rotate: (v) => ({ transform: `rotate(${value(v)})` }),
      background: (v) => ({ backgroundColor: value(v) }),
      border: (v) => ({ borderColor: value(v) }),
      color: (v) => ({ color: value(v) }),
      outline: (v) => ({ outlineColor: value(v) }),
      shadow: (v) => ({ boxShadow: value(v) }),
      ring: (v) => ({ strokeDashoffset: value(v) }),
      // nothing to see: how long a part takes no click, or how long a state stands before it goes on
      clicks: () => ({}),
      time: () => ({}),
      height: (v) => ({ height: v === 'auto' ? `${node.offsetHeight}px` : value(v), overflow: 'hidden' }),
    }[c.property];
    return [make(c.from), make(c.to)];
  }
  function count(node, c, mine, done) {
    const start = performance.now() - done / S.rate;
    const tick = () => {
      if (mine !== turn) return;
      const part = Math.min(1, ((performance.now() - start) * S.rate) / c.ms);
      node.textContent = String(Math.ceil(c.from + (c.to - c.from) * part));
      if (part < 1) requestAnimationFrame(tick);
    };
    tick();
  }
  /** How an element looks, without what the eye cannot see: where it leads and whether it is off behind a window. */
  const looks = (node) => node.outerHTML.replace(/ (?:data-to|data-pick|data-then|data-focus|inert|tabindex)="[^"]*"/g, '');
  /** The element alone, without what is in it: the same before and after when only its content changed. */
  const box = (node) => looks(node.cloneNode(false));
  /** What differs under `node` from `was`. An element whose box is new, or with nothing left of its content, is taken whole. */
  const changed = (node, was) => [...node.children].flatMap((kid) => {
    if (was.has(looks(kid))) return [];
    return was.has(box(kid)) && [...kid.children].some((grand) => was.has(looks(grand))) ? changed(kid, was) : [kid];
  });
  /** `done`: how many of its ms are over already. `was`: what stood on the state that was left, for the part `content`. */
  function animate(c, mine, repeat, done = 0, was = null) {
    // `content` is only what differs between the two states: what is the same on both stays as it is
    const nodes = c.part === 'content' && was ? pick(c.part).flatMap((n) => changed(n, was)) : pick(c.part);
    return nodes.map((node) => {
      if (c.property === 'count') return count(node, c, mine, done);
      const a = node.animate(frames(node, c), { duration: c.ms, delay: c.delay ?? 0, easing: token(`--curve-${c.curve}`, node), fill: 'both', iterations: repeat ? Infinity : 1, id: c.property });
      a.playbackRate = S.rate;
      if (done) a.currentTime = done;
      running.push(a);
      return a.finished.catch(() => {});
    });
  }
  function stop() {
    turn += 1;
    clearTimeout(timer);
    for (const a of running) a.cancel();
    running = [];
  }
  /** What goes on while a state is shown: the ring that turns, the ten seconds. Those start only when a move led here, or go on from `done`. */
  function during(row, live, done) {
    if (still) return;
    for (const c of row.runs ?? []) {
      const limited = !c.repeat;
      if (limited && !live && done === null) continue;
      if (!S.reduced || c.property === 'count') animate(c, turn, c.repeat, limited ? done ?? 0 : 0);
      if (!c.then) continue;
      clock = { done: done ?? 0, since: performance.now(), rate: S.rate };
      timer = setTimeout(over, (c.ms - clock.done) / S.rate);
    }
  }
  /** What has the focus on the stage, so that it can be found again after the state is drawn anew. */
  function held() {
    const node = document.activeElement;
    if (!stage.contains(node)) return null;
    const same = (n) => (n.dataset.el ?? '') === (node.dataset.el ?? '') && (n.getAttribute('aria-label') ?? n.textContent) === (node.getAttribute('aria-label') ?? node.textContent);
    const all = () => [...stage.querySelectorAll('button, input, textarea, [tabindex="0"]')].filter(same);
    const at = all().indexOf(node); // several rows can have the same button
    return () => all()[at] ?? all()[0];
  }
  function draw(id) {
    had = held() ?? had;
    S.id = id;
    stage.innerHTML = S.before && page.before ? page.before(id) : page.render[id]();
    stage.dataset.state = id;
    // the slow bar slows the sheets too, which CSS runs
    if (S.rate !== 1) for (const a of stage.getAnimations({ subtree: true })) a.playbackRate = S.rate;
    // a control that only stands beside the part of this page plays nothing here; an id that is not in the list stays, for check.mjs
    const goals = new Set(byId.get(id).moves.map((m) => m.to));
    // an open window keeps Tab inside it: beside a scrim everything else is off, under a veil what was drawn before it
    const window_ = stage.querySelector('.scrim');
    for (const n of window_?.parentElement.children ?? []) if (n !== window_) n.inert = true;
    // the same for a menu or the gallery, which have no veil: Tab starts in it
    for (let n = stage.querySelector('.veil, [data-modal]')?.previousElementSibling; n; n = n.previousElementSibling) n.inert = true;
    for (const n of stage.querySelectorAll('.output')) n.scrollTop = n.scrollHeight;
    for (const n of stage.querySelectorAll('[data-to]')) if (!goals.has(n.dataset.to) && window.STATES.some((r) => r.id === n.dataset.to)) n.removeAttribute('data-to');
  }
  /** Where the focus goes after a move: see "Focus" in README.md. */
  function aim(id, by) {
    const goal = [...stage.querySelectorAll('[data-focus]')].find((n) => !n.closest('[inert]'));
    // what lies behind an open window takes no focus
    const open = (node) => node && !node.closest('[inert]');
    const title = () => {
      const node = [...stage.querySelectorAll('h1, h2, h3')].find(open);
      if (node) node.tabIndex = -1;
      return node;
    };
    const first = () => [...stage.querySelectorAll('[data-modal] button, [data-modal] input:not(:disabled)')].find(open);
    const opener = () => {
      // back through the steps of one window, to the state it was opened from
      for (let at = from, n = 0; came.has(at) && n < 9; at = came.get(at).state, n += 1) if (came.get(at).state === id) return came.get(at).held();
      return stage.querySelector(`[data-to="${from}"]`);
    };
    // nothing on the stage had the focus: only what the state asks for takes it
    if (!had) return by ? goal?.focus() : undefined;
    const node = (by ? [() => goal, had, opener, first, title] : [had, () => goal, first, title]).reduce((found, next) => (open(found) ? found : next()), undefined);
    node?.focus();
  }
  /** `by` is false when a clock or the board started the move: then the focus only stays where it was, it never jumps. */
  function show(id, live = false, by = true, done = null) {
    stop();
    busy = null;
    clock = null;
    draw(id);
    if (!S.before) during(byId.get(id), live, done);
    if (live) aim(id, by); else last = null;
    had = null;
    from = null;
    renderTools();
    remember();
  }
  /** The clock of this state is over. The stage can say where that leads and what is drawn there; otherwise the list does. */
  function over() {
    const auto = stage.querySelector('[data-then]');
    const to = auto?.dataset.then ?? byId.get(S.id).runs?.find((c) => c.then)?.then;
    if (!to) return undefined;
    const pick = auto?.dataset.pick;
    if (busy) show(busy, true, false); // with what it was drawn from, before the new moment counts
    S.picked = pick;
    return go(to, false);
  }
  /** A state opened by itself, from the bar, the address or the check: nothing chosen before counts. */
  function open(id) {
    S.picked = undefined;
    show(id);
  }
  /**
   * A click on a control. It can say what the state it leads to is drawn from: the answer its Undo brings back, the one
   * chosen. While the state it stands on is still leaving, that state is over already: the click counts on the same
   * control of the state that comes, so that no choice made a moment before is lost.
   */
  function press(control) {
    let now = control;
    if (busy && leaving && control.dataset.pick) {
      show(busy, true);
      now = stage.querySelector(`[data-el="${control.dataset.el}"][data-to]`);
      if (!now) return;
    }
    const { to, pick } = now.dataset;
    if (busy && pick) show(busy, true); // with what it was drawn from, before the new choice counts
    S.picked = pick;
    go(to);
  }
  /** A move played from the bar: as its control on the stage would play it, with what that control leads to. */
  function play(m) {
    S.picked = stage.querySelector(`[data-to="${m.to}"], [data-then="${m.to}"]`)?.dataset.pick;
    go(m.to, person(m), last);
  }
  /** The same state after a change in the bar: a clock that runs goes on, and a move that plays shows its end. */
  function again() {
    if (busy) {
      had = null; // the bar has the focus and keeps it
      return show(busy, true, false);
    }
    const done = clock && clock.done + (performance.now() - clock.since) * clock.rate;
    show(S.id, false, true, done);
    if (S.before && done !== null) clock = { done, since: performance.now(), rate: 0 };
  }
  const moveTo = (to) => byId.get(S.id)?.moves.find((m) => m.to === to);
  /** `focused` finds what had the focus on the stage, when something else has it now. Plays the move from the state on the stage to `to`. A move that is playing first lands where it was going. */
  async function go(to, by = true, focused = null) {
    if (!page.render[to]) return away(to);
    if (busy) show(busy, true, by);
    had = focused;
    const move = moveTo(to);
    from = S.id;
    const now = held() ?? focused;
    if (now && came.get(from)?.state !== to) came.set(to, { state: from, held: now });
    if (!move) return show(to, true, by);
    if (S.reduced) return show(to, true, by);
    stop();
    const mine = turn;
    busy = to;
    leaving = true;
    renderTools();
    const was = new Set([...stage.querySelectorAll('[data-el="content"] *')].flatMap((n) => [looks(n), box(n)]));
    await Promise.all(move.changes.filter((c) => c.on === 'from').flatMap((c) => animate(c, mine)));
    if (mine !== turn) return;
    stop();
    const next = turn;
    leaving = false;
    draw(to);
    await Promise.all(move.changes.filter((c) => c.on === 'to').flatMap((c) => animate(c, next, false, 0, was)));
    if (next === turn) show(to, true, by);
  }

  /** A move to the page of another screen: what goes plays here, what comes plays there. */
  async function away(to) {
    const move = moveTo(to);
    if (move && !S.reduced) {
      stop();
      await Promise.all(move.changes.filter((c) => c.on === 'from').flatMap((c) => animate(c, turn)));
    }
    leave(to);
  }
  /** The end of the move that was started on another page. */
  function arrive(from, to) {
    const move = window.STATES.find((r) => r.id === from)?.moves?.find((m) => m.to === to);
    if (move && !S.reduced) for (const c of move.changes.filter((x) => x.on === 'to')) animate(c, turn);
  }
  /** The state is on the page of another screen: open that page. */
  function leave(to) {
    if (byId.has(to) || !window.STATES.some((r) => r.id === to)) return;
    const q = new URLSearchParams(location.search);
    q.set('state', to);
    q.set('live', '1'); // the page that opens goes on as after a move
    q.set('from', S.id);
    keep(q);
    location.href = `${to.split('.')[0]}.html?${q}`;
  }
  /** Changes the look or the width from outside: check.mjs uses it. */
  function set(o) {
    Object.assign(S, o);
    fit();
  }

  /** The settings of the bar that go with the address. */
  function keep(q) {
    if (S.rate === 1) q.delete('rate'); else q.set('rate', S.rate);
    q.set('motion', S.reduced ? 'reduced' : 'full');
  }
  function remember() {
    const q = new URLSearchParams({ state: S.id, theme: S.theme });
    keep(q);
    if (S.width) q.set('width', S.width);
    if (S.before) q.set('before', '1');
    for (const k of ['bar', 'still']) if (query.get(k)) q.set(k, query.get(k));
    try { history.replaceState(null, '', `?${q}`); } catch { /* a frame without an address keeps none */ }
  }
  function fit() {
    const auto = innerWidth < 600 ? '390' : innerWidth < 1100 ? '820' : '1280';
    stage.dataset.w = S.width ?? auto;
    if (S.width) stage.dataset.fixed = S.width; else delete stage.dataset.fixed;
    document.documentElement.dataset.look = S.theme;
  }
  const change = (c) => `${c.part}: ${c.property} ${c.from} → ${c.to}, ${c.ms} ms${c.delay ? ` after ${c.delay} ms` : ''}, ${c.curve}`;
  /** Whether a person can leave the state on the screen itself. */
  const person = (m) => /\b(?:click|Enter|Esc|Tab|arrow|pointer|typed|written|letter)/i.test(m.start);
  const byHand = (row) => row.moves.some(person);
  function renderTools() {
    if (query.get('bar') === '0') return;
    const row = byId.get(S.id) ?? { moves: [] };
    const at = Math.max(0, rows.indexOf(row));
    const toggle = (text, on, act, off) => el('button', { type: 'button', 'aria-pressed': String(on), disabled: off, onclick: act }, text);
    const select = el('select', { 'aria-label': 'State', onchange: (e) => open(e.target.value) }, S.id ? null : el('option', { selected: true, disabled: true }, 'Pick a state'), ...rows.map((r) => el('option', { value: r.id, selected: r.id === S.id }, r.id)));
    const kept = tools.contains(document.activeElement) ? document.activeElement : null;
    tools.replaceChildren(...[
      el('b', {}, page.title),
      el('span', { class: 'kb-group' },
        el('button', { type: 'button', onclick: () => open(rows.at(at - 1).id) }, 'Previous'), select,
        el('button', { type: 'button', onclick: () => open(rows[(at + 1) % rows.length].id) }, 'Next')),
      el('span', { class: 'kb-group' },
        toggle('Normal speed', S.rate === 1, () => { S.rate = 1; again(); }), toggle('One tenth', S.rate !== 1, () => { S.rate = 0.1; again(); }),
        toggle('Reduced motion', S.reduced, () => { S.reduced = !S.reduced; again(); })),
      el('span', { class: 'kb-group' },
        // Home has one look and fills its window: there is no theme and no width to choose
        ...(stage.querySelector('.desk') ? [] : [
          toggle('Light', S.theme === 'light', () => { S.theme = 'light'; fit(); again(); }), toggle('Dark', S.theme === 'dark', () => { S.theme = 'dark'; fit(); again(); }),
          ...['390', '820', '1280'].map((w) => toggle(w, stage.dataset.w === w, () => { S.width = w; fit(); again(); })),
        ]),
        toggle('Before', S.before, () => { S.before = !S.before; again(); }, !page.before)),
      S.id && el('span', { class: 'kb-group kb-moves' }, !row.moves.length ? 'No move leaves this state.' : byHand(row) ? 'Play:' : 'It waits for the board or a clock. Play what comes:',
        ...row.moves.map((m) => toggle(`${m.start} → ${m.to.split('.').slice(m.to.startsWith(`${row.screen}.${row.part}.`) ? 2 : 1).join('.')}`, busy === m.to, () => play(m), S.before))),
    ].filter(Boolean));
    // the bar is made anew each time: what had the focus in it keeps it
    if (kept) ([...tools.querySelectorAll('button, select')].find((b) => b.tagName === kept.tagName && (b.tagName === 'SELECT' || b.textContent === kept.textContent)) ?? tools.querySelector('.kb-moves button') ?? tools.querySelector('select')).focus();
    if (!S.id) return;
    const list = (items) => el('ul', {}, ...items.map((x) => el('li', {}, x)));
    const line = (k, v) => [el('dt', {}, k), el('dd', {}, v)];
    if (S.before) return info.replaceChildren(...line('State', `Before: the screen as it is in 5.12, without ${row.tickets.join(', ')}`), ...line('Next', 'Press “Before” again to go back to the new screen.'));
    info.replaceChildren(
      ...(query.get('from') && !came.size ? line('Came from', `${query.get('from')}, a page of its own here; in the app the move happens on the same page`) : []),
      ...line('State', row.id), ...line('Built by', row.tickets.join(', ')), ...line('Enters by', row.enters_by), ...line('Data', row.data),
      ...line('Words', row.words), ...line('Keyboard', row.keyboard),
      ...line('Goes on', row.runs?.length ? list(row.runs.map((c) => `${change(c)}${c.repeat ? ', again and again' : ''}`)) : 'nothing moves'),
      ...line('Moves', row.moves.length ? list(row.moves.map((m) => `${m.start} → ${m.to}. ${m.changes.map(change).join('; ')}. Meanwhile: ${m.meanwhile} Interrupted: ${m.interrupted} Reduced motion: ${m.reduced}`)) : row.leaves_by.join(', ')),
    );
  }

  function start(p) {
    page = p;
    rows = window.STATES.filter((r) => r.screen === p.screen);
    byId = new Map(rows.map((r) => [r.id, r]));
    stage = el('main', { class: 'stage', 'aria-label': 'The state' });
    tools = el('nav', { class: 'kb-tools', 'aria-label': 'States and moves' });
    info = el('dl', { class: 'kb-info' });
    const bar = query.get('bar') !== '0';
    document.body.append(...(bar ? [tools] : []), el('div', { class: 'kb-hold' }, stage), ...(bar ? [info] : []));
    fit();
    addEventListener('resize', () => { if (!S.width) { fit(); renderTools(); } });
    stage.addEventListener('focusin', () => { last = held(); });
    stage.addEventListener('click', (e) => {
      const control = e.target.closest('[data-to]');
      if (!control || S.before) return;
      press(control);
    });
    addEventListener('keydown', (e) => {
      const ways = e.key === 'Escape' ? byId.get(S.id)?.moves.filter((m) => /\bEsc\b/.test(m.start)) ?? [] : [];
      const control = (m) => stage.querySelector(`[data-to="${m.to}"]`);
      const away = ways.find(control) ?? ways[0]; // of two ways out, the one this moment has a control for
      if (away) S.picked = control(away)?.dataset.pick;
      if (away) go(away.to, true, () => undefined); // also with the focus in the bar: the opener gets it
    });
    const wanted = query.get('state') ?? rows[0].id;
    if (!byId.has(wanted)) {
      renderTools();
      info.remove();
      stage.replaceWith(el('p', { class: 'kb-message', role: 'alert' }, `There is no state ${wanted} on this page. Pick one from the list above.`));
      // the list has to bring the page back to life
      tools.addEventListener('change', (e) => { location.search = `?state=${e.target.value}`; }, true);
      tools.addEventListener('click', (e) => { if (e.target.tagName === 'BUTTON') { e.stopPropagation(); location.search = `?state=${rows[0].id}`; } }, true);
      return;
    }
    if (query.get('live') === '1') had = () => undefined;
    show(wanted, query.get('live') === '1');
    if (query.get('from')) arrive(query.get('from'), wanted);
  }
  return { start, show: open, go, set, redraw: again, over, ids: () => Object.keys(page.render), state: S, picked: () => S.picked, leaving: () => Boolean(busy) && leaving };
})();
window.KB = KB;
