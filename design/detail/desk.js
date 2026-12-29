// The parts of Home, the live desktop, as functions that return HTML. A part is drawn here once and used by every Home
// page. The attributes are those of parts.js (data-el, data-v, data-f, data-to). The data is that of
// design/home/home-snapshot.json (snapshot.js), the drawings and the words are those of design/source/WidgetKit,
// BoardRules, HaFull and design/home/README.md.
'use strict';
const D = (() => {
  const { esc, at } = P;
  const S = window.SNAPSHOT;
  const query = new URLSearchParams(location.search);
  const PAINT = '../../ui/src/home/assets/paintings/starry-night';
  const CELL = 140, GAP = 14, PITCH = CELL + GAP, HALF = 63, STEP = HALF + GAP;
  /** The design size of each ratio and the number of squares across. */
  const RATIOS = { '16x10': [1600, 1000, 10], '16x9': [1920, 1080, 12], '21x9': [2560, 1080, 16], '9x16': [1080, 1920, 6] };
  const STRIPS = ['star-gold-large', 'star-gold', 'star-white-large', 'star-white', 'star-green', 'moon'];
  /** Where the stars and the moon are in each painting, in its own pixels: strip, x, y, size (starry-night.json). */
  const STARS = {
    '16x10': [2880, 1800, [[0, 171, -52, 262], [1, 503, -21, 169], [3, 937, -35, 223], [1, 1127, 18, 203], [4, 1509, -3, 330], [2, 1770, 296, 244], [3, 865, 501, 182], [3, 47, 718, 189], [1, 261, 767, 189], [2, 890, 755, 407], [2, 2263, 627, 262], [1, 1991, 873, 203], [5, 2332, 15, 601]]],
    '16x9': [3840, 2160, [[1, -45, 81, 270], [0, 239, -70, 326], [1, 635, -34, 225], [3, 1272, -60, 306], [1, 1514, 4, 279], [4, 2006, 8, 368], [4, 2665, 34, 400], [4, 957, 210, 360], [2, 2288, 344, 326], [3, 1169, 596, 225], [3, 75, 861, 234], [1, 344, 914, 243], [2, 1254, 909, 481], [2, 3035, 746, 326], [1, 2667, 1038, 252], [5, 3150, -6, 780]]],
    '21x9': [3440, 1440, [[1, -41, 45, 201], [0, 233, -57, 247], [1, 514, -24, 143], [4, 923, -45, 280], [3, 1233, -38, 201], [1, 1414, -2, 201], [4, 1748, 2, 255], [1, 2226, 81, 244], [1, 227, 210, 201], [1, 43, 330, 215], [2, 1932, 222, 235], [3, 2207, 351, 215], [3, 1094, 406, 143], [3, 100, 576, 158], [3, 913, 545, 244], [2, 1253, 620, 309], [3, 2211, 653, 251], [3, 2559, 487, 258], [3, 2838, 435, 158], [1, 2815, 675, 179], [5, 2953, -43, 582]]],
    '9x16': [1440, 2560, [[3, 848, -26, 168], [1, 176, 78, 156], [2, 628, 124, 248], [2, 1258, 88, 233], [3, -46, 206, 180], [3, 324, 288, 180], [1, 125, 385, 150], [4, 758, 338, 256], [0, -54, 582, 233], [1, 346, 736, 204], [0, 87, 837, 238], [0, 56, 1372, 196], [1, 280, 1406, 108], [3, 420, 1390, 156], [1, 528, 1422, 144], [1, 772, 1412, 216], [1, 1170, 1572, 180], [3, 916, 1584, 204], [3, 414, 1742, 108], [3, 2, 1870, 132], [2, 398, 1912, 227], [5, 1069, 405, 441]]],
  };

  /** The design box for the window as it is: ratio, scale (0.8 to 1.6, times the text zoom) and the size in board pixels. */
  function size() {
    const zoom = Number(window.KB?.state.zoom ?? query.get('zoom')) || 1;
    const w = innerWidth / zoom, h = innerHeight / zoom, r = w / h;
    const ratio = r > 2 ? '21x9' : r > 1.7 ? '16x9' : r >= 1 ? '16x10' : '9x16';
    const [dw, dh, cols] = RATIOS[ratio];
    const s = Math.min(1.6, Math.max(0.8, Math.min(w / dw, h / dh)));
    const W = Math.round(w / s), H = Math.round(h / s);
    // with the text zoomed or a small window the design box is narrower than its ratio asks: fewer squares, never a cut one
    const fit = Math.min(cols, Math.max(6, Math.floor((W - 2 * 37 + GAP) / PITCH)));
    const left = Math.round((W - (fit * PITCH - GAP)) / 2);
    // the board keeps room for five half cards over two rows of widgets; an upright screen has two bands of three columns
    const head = Math.max(158, ratio === '9x16' ? H - 86 - 6 * PITCH + GAP - 462 : H - 86 - 5 * PITCH + GAP);
    return { ratio, cols: fit, W, H, z: s * zoom, left, right: left + fit * PITCH - GAP, head };
  }
  const xy = (x, y, extra = '') => `style="left:${x}px;top:${y}px${extra}"`;

  function painting(box) {
    const live = query.get('still') !== '1' && query.get('motion') !== 'reduced';
    const [pw, ph, stars] = STARS[box.ratio];
    const k = Math.max(box.W / pw, box.H / ph);
    // every star runs in step: 16 frames in 2 s; the moon's strip is the same length
    const sky = stars.map(([n, x, y, side]) => `<span class="strip" data-el="star" ${xy(Math.round(x * k + (box.W - pw * k) / 2), Math.round(y * k + (box.H - ph * k) / 2), `;width:${Math.round(side * k)}px;height:${Math.round(side * k)}px`)}><img alt="" src="${PAINT}-${STRIPS[n]}.webp"></span>`).join('');
    return { live, html: `<img class="desk-paint" data-el="painting" alt="" src="${PAINT}-${box.ratio}.webp">${sky}` };
  }
  /** The painting alone, small: for the preview of a look in Settings. */
  const picture = () => `<img alt="" src="${PAINT}-16x9.webp">`;
  /** The whole screen: the painting and what stands on it. `draw` gets the box. */
  function screen(draw, o = {}) {
    const box = size();
    const paint = painting(box);
    const touch = window.KB?.state.touch || matchMedia('(pointer: coarse)').matches;
    return `<div class="desk${paint.live ? ' is-live' : ''}${touch ? ' is-touch' : ''}" data-v="Home" data-el="desk" style="width:${box.W}px;height:${box.H}px;zoom:${box.z};--desk-z:${box.z}">${paint.html}<div data-el="content">${draw(box)}</div>${o.dock === false ? '' : `<div class="dock" data-v="Dock of the system, a mock" style="left:${Math.round((box.W - 420) / 2)}px">Dock or taskbar</div>`}</div>`;
  }

  // ---- icons
  const svg = (cls, body, view = '0 0 24 24') => `<svg class="${cls}" viewBox="${view}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
  const gear = svg('i-18', '<circle cx="12" cy="12" r="3.5"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>');
  const PROJECT = svg('i-18 i-sun', '<path d="M4 4h16v12h-6v-6h-4v10H4z"/>');
  const PLUS = svg('i-18 i-sun', '<path d="M12 5v14M5 12h14"/>');
  const GRID = svg('i-18 i-sun', '<path d="M4 4h7v9H4zM13 4h7v5h-7zM13 11h7v9h-7zM4 15h7v5H4z"/>');
  const DOWN = svg('i-16', '<path d="M6 9l6 6 6-6"/>');

  // ---- header
  function header(box, o = {}) {
    const chip = (x, y, w, html, k) => `<button type="button" class="dchip${k.cls ? ` ${k.cls}` : ''}${k.look ? ` is-${k.look}` : ''}" ${xy(x, y, w ? `;width:${w}px` : '')}${at(k)}${k.expanded === undefined ? '' : ` aria-expanded="${k.expanded}"`}>${html}</button>`;
    const x = box.right - 48;
    const y = box.head - 62;
    const project = o.project ?? S.project.name;
    return [
      o.noProject ? '' : chip(box.left, y, 0, `${PROJECT}<b>${esc(project)}</b><span>${esc(o.period ?? `last ${S.days} days`)}</span>${DOWN}`, { cls: 'dchip-proj', v: 'Project and period', el: 'project', f: 'project.name, days', to: o.projectTo, look: o.projectLook, focus: o.projectFocus, expanded: Boolean(o.projectOpen) }),
      o.other ? chip(box.left + 340, y, 0, esc(o.other), { cls: 'dchip-alert', v: 'Another project waits', el: 'other', f: 'projects[].waits', to: o.otherTo, look: o.otherLook }) : '',
      chip(x - 10 - 133 - 10 - 134, 48, 134, `${PLUS}Widgets`, { v: 'Header button', el: 'widgets', to: o.widgetsTo, look: o.widgetsLook }),
      chip(x - 10 - 133, 48, 133, `${GRID}Layouts`, { v: 'Header button', el: 'layouts', focus: o.layoutsFocus, to: o.layoutsTo, look: o.layoutsLook }),
      chip(x, 48, 48, gear, { cls: 'dchip-round', v: 'Settings button', el: 'gear', label: 'Settings, Home and lock screen', to: o.gearTo, look: o.gearLook }),
    ].join('');
  }

  // ---- the board
  const NAMES = Object.fromEntries(S.columns.map((c) => [c.status, c.name]));
  const TEAMS = { 'Frontend team': 'FE', 'Backend team': 'BE' };
  const NOW = Date.parse(S.at);
  /** How long since a time of the data, the way Home says it: "2 min", "5 h", "3 d". */
  const since = (time) => {
    const min = Math.floor((NOW - Date.parse(time)) / 60000);
    if (min < 60) return `${min} min`;
    return min < 1440 ? `${Math.floor(min / 60)} h` : `${Math.floor(min / 1440)} d`;
  };
  const RANK = { waits: 0, running: 1, own: 1, failed: 2, review: 3 };
  /** One ticket of the data as a card: its colour (why), who is on it and the lines under its title. */
  function cardOf(t) {
    const w = t.worker;
    const own = w?.kind === 'outside';
    const why = t.why === 'running' && own ? 'own' : { waits: 'waits', running: 'running', review: 'review' }[t.why] ?? { done: 'done', 'in-progress': 'idle' }[t.status];
    const who = own ? 'CC' : (w && TEAMS[w.name]) || t.person?.initials || '';
    const short = t.title.length <= 27;
    let sub = short ? t.key : '';
    if (short && why === 'review' && S.reviews.some((r) => r.key === t.key)) sub = `${t.key}, asks for your review`;
    return {
      key: t.key, title: t.title, why, who, sub, whole: why === 'waits' || why === 'running' || why === 'own', team: w?.name, line: t.note,
      step: t.started_at ? `${t.tasks_done} of ${t.tasks_total}, ${since(t.started_at)}` : '', done: t.tasks_done, total: t.tasks_total, updated: t.updated_at,
    };
  }
  const ordered = (list) => [...list].sort((a, b) => (RANK[a.why] ?? 4) - (RANK[b.why] ?? 4) || b.updated.localeCompare(a.updated));
  const CARDS = Object.fromEntries(S.columns.flatMap((c) => c.tickets).map((t) => [t.key.split('-')[1], cardOf(t)]));
  /** The columns of the board: [status, card numbers in order, how many there are in the period]. */
  const columnOf = (status) => {
    const found = S.columns.find((c) => c.status === status);
    return [status, ordered(found.tickets.map(cardOf)).map((c) => Number(c.key.split('-')[1])), found.total];
  };
  const BOARD = ['todo', 'in-progress', 'review', 'testing', 'done'].map(columnOf);
  const WHO = { FE: 'Frontend team', BE: 'Backend team', CC: 'Your Claude Code', AN: 'An Nguyen', HM: 'Ha My', TV: 'Tran Vu' };
  const STAR = '<svg class="tk-star" viewBox="0 0 28 28" aria-hidden="true"><g><circle cx="14" cy="14" r="9" fill="none" stroke="var(--yellow)" stroke-width="4.2" stroke-linecap="round" stroke-dasharray="3.8 7.5"/></g><circle class="art-tw" cx="14" cy="14" r="6" fill="var(--orange)"/></svg>';
  /** The line of a whole card: one dash for each step, the star after the last one done. */
  const dashes = (c) => {
    if (!c.total) return '';
    const width = Math.max(12, Math.round((222 - 6 * c.total) / c.total));
    return `<span class="tk-brush" data-v="Steps on a whole card" data-f="ticket.tasks_done, ticket.tasks_total" aria-hidden="true">${Array.from({ length: c.total }, (_, i) => `<i class="${i < c.done ? 'on' : 'off'} ${i % 2 ? 'tilt-b' : 'tilt-a'}" style="width:${width}px"></i>${i === c.done - 1 ? STAR : ''}`).join('')}</span>`;
  };
  /** A card. why: waits, running, own, failed, idle (in progress with no run), review, done, or none. c.plain keeps a half card to its own words. */
  function card(c, x, y, o = {}) {
    // a half card has no line under its title, so one that waits says it where the key stands
    const second = c.why === 'waits' && !c.whole && !c.plain ? 'Waits for your answer' : c.sub;
    const cls = `tk${c.why ? ` tk-${c.why}` : ''}${c.whole ? ' tk-whole' : ''}${o.moving ? ' tk-moving' : ''}${o.look ? ` is-${o.look}` : ''}`;
    const sub = second ? `<span class="ts" data-v="Second line of a card" data-f="ticket.key, ticket.note">${esc(second)}</span>` : '';
    const who = c.who ? `<span class="dc dc-${c.who}" data-v="Who works on it" title="${WHO[c.who] ?? c.who}" aria-hidden="true">${c.who === 'CC' ? '&gt;_' : c.who}</span>` : '';
    const bar = c.why === 'running' || c.why === 'own' ? (c.total ? `<span class="tk-progress" data-v="Progress of a half card" data-f="ticket.tasks_done, ticket.tasks_total" aria-hidden="true" style="width:${Math.round((100 * c.done) / c.total)}%"></span>` : '') : '';
    const body = c.whole
      ? `<span class="tk-row"><b data-f="ticket.worker.name">${esc(c.team)}</b><span data-f="ticket.tasks_done, ticket.tasks_total, ticket.started_at">${esc(c.step)}</span></span><span class="tt" data-v="Title on a whole card" data-f="ticket.title">${esc(c.title)}</span><span class="tl" data-v="Line on a whole card" data-f="ticket.note">${esc(c.line)}</span>${dashes(c)}`
      : `<span class="tk-words"><span class="tt${sub ? '' : ' tt-two'}" data-v="Title on a card" data-f="ticket.title">${esc(c.title)}</span>${sub}</span>${who}${bar}`;
    return `<button type="button" class="${cls}" ${xy(x, y)}${at({ v: c.whole ? 'Card, whole' : 'Card, half', el: o.el ?? `card-${c.key}`, f: 'ticket.key, ticket.why', to: o.to, focus: o.focus, label: `${c.key}, ${c.title}. ${[c.whole ? c.team : WHO[c.who], c.whole ? c.line : second.replace(c.key, '')].filter(Boolean).join(', ')}` })}>${body}</button>`;
  }
  /** The statuses a narrow window keeps, the first ones longest. */
  const KEEP = ['in-progress', 'review', 'todo', 'testing', 'done', 'backlog'];
  /** The columns this window shows: a sixth for Backlog from 12 squares, fewer than five when they would be cut. */
  function shownColumns(box, columns) {
    let list = columns ?? (box.cols >= 12 ? [columnOf('backlog'), ...BOARD] : BOARD);
    const room = box.ratio === '9x16' ? 6 : Math.floor(box.cols / 2);
    if (list.length <= room) return list;
    const kept = new Set(KEEP.filter((s) => list.some((c) => c[0] === s)).slice(0, room));
    return list.filter((c) => kept.has(c[0]));
  }
  /** Where column i stands, and where its cards start. Upright screens have two bands of three. */
  function column(box, i) {
    const perBand = box.ratio === '9x16' ? 3 : 6;
    const band = Math.floor(i / perBand);
    return { x: box.left + (i % perBand) * 308, head: box.head + band * 462, cards: box.head + 77 + band * 462 };
  }
  /** The rows of widgets that leave a column room for two half cards: a low or zoomed window drops the upper one. */
  function shelfRows(box, asked = box.ratio === '9x16' ? 3 : 2) {
    let rows = asked;
    while (rows > 0 && box.head + 77 + 2 * STEP > box.H - 86 - rows * PITCH + GAP) rows -= 1;
    return rows;
  }
  /** Which of a column's cards are drawn: as many half cards as fit, then the waiting and running ones grow from the
   * top while all of them still fit. Returns [card, whole] pairs. */
  function fill(list, room, status) {
    const max = status === 'done' ? 3 : Infinity;
    const shown = list.slice(0, Math.min(max, Math.floor(Math.max(0, room) / STEP)));
    let used = shown.length * STEP;
    return shown.map((item) => {
      const whole = Boolean(item.whole) && used + STEP <= room;
      if (whole) used += STEP;
      return [item, whole];
    });
  }
  /** The board. o: {columns: [[status, [card or number], total]], looks, heads, to, headTo, shelfRows, totals} */
  function board(box, o = {}) {
    const rows = shelfRows(box, o.shelfRows);
    // the cards stop above the shelf; what does not fit is counted in the head, "5 of 18"
    const floor = box.H - 86 - rows * PITCH + GAP - (rows ? 0 : PITCH);
    return shownColumns(box, o.columns).map(([status, list, total], i) => {
      const c = column(box, i);
      const name = NAMES[status];
      const end = box.ratio === '9x16' && i < 3 ? box.head + 462 - GAP + GAP : floor;
      const fits = fill(list.map((k) => (typeof k === 'number' ? CARDS[k] : k)), end - c.cards, status);
      const count = o.totals || total <= fits.length || total === null ? String(total ?? '') : `${fits.length} of ${total}`;
      let y = c.cards;
      const cards = fits.map(([item, whole]) => {
        const html = card({ ...item, whole }, c.x, y, { look: o.looks?.[item.key], to: o.to?.[item.key], focus: o.focus === item.key, moving: o.moving === item.key });
        y += (whole ? CELL : HALF) + GAP;
        return html;
      }).join('');
      return `<button type="button" class="col-head${o.heads?.[status] ? ` is-${o.heads[status]}` : ''}" ${xy(c.x, c.head)}${at({ v: 'Column head', el: `head-${status}`, f: 'columns[].name, columns[].total', to: o.headTo?.[status], label: count ? `${name}, ${count}` : name })}><b>${name}</b><span>${count}</span><i class="bar-${status}" aria-hidden="true"></i></button>${cards}`;
    }).join('');
  }

  // ---- widgets: design/source/WidgetKit
  const SIZES = { '1x1': [140, 140], '2x1': [294, 140], '3x1': [448, 140], '2x2': [294, 294], '4x1': [602, 140], '6x1': [910, 140], '6x2': [910, 294] };
  /** A drawing that lies under the words of a widget. */
  const art = (sz, body) => `<svg class="wg-art" viewBox="0 0 ${SIZES[sz].join(' ')}" aria-hidden="true">${body}</svg>`;
  const skel = () => '<span class="wg-skel" data-v="Loading bars"><i></i><i></i><i></i></span><span class="sr">Loading</span>';
  const h = (a, b) => `<h2 class="wg-h" data-v="Heading of a widget"><span>${esc(a)}</span>${b ? `<span>${esc(b)}</span>` : ''}</h2>`;
  const s = (t, f, cls = '') => `<span class="wg-s${cls}" data-v="Small line of a widget"${at({ f })}>${esc(t)}</span>`;
  /** The main sentence. Each of its sizes (`b-17` and so on) has its own row in the tables. */
  const b = (t, f, cls = '') => {
    const size = / b-(\d+)/.exec(cls);
    const name = size ? `Main sentence of a widget, ${size[1]} px` : 'Main sentence of a widget';
    return `<span class="wg-b${cls}" data-v="${name}"${at({ f })}>${esc(t)}</span>`;
  };
  const n = (t, f, cls = '') => `<span class="wg-n${cls}" data-v="Big number" ${at({ f })}>${esc(t)}</span>`;
  const rows = (list, f) => `<span class="wg-rows wg-low">${list.map(([a, c, d]) => `<span class="wg-row" data-v="Row in a widget"${at({ f })}><span class="wg-two"><b>${esc(a)}</b>${d ? `<span>${esc(d)}</span>` : ''}</span><em>${esc(c)}</em></span>`).join('')}</span>`;
  const grow = '<span class="wg-grow"></span>';
  const bar = (pct, f) => `<span class="wg-bar" data-v="Bar" aria-hidden="true"${at({ f })}><i style="width:${pct}%"></i></span>`;
  const an = (t, o = {}) => `<button type="button" class="an${o.soft ? ' an-soft' : ''}${o.look ? ` is-${o.look}` : ''}"${at({ v: o.soft ? 'Answer button, second' : 'Answer button', ...o })}>${esc(t)}</button>`;
  const link = (t, o = {}) => `<button type="button" class="wg-link wg-over${o.look ? ` is-${o.look}` : ''}"${at({ v: 'Link in a widget', ...o })}>${esc(t)}</button>`;
  const btns = (...x) => `<span class="wg-btns">${x.join('')}</span>`;
  const LONG = 'Giữ trạng thái bộ lọc khi người dùng tải lại trang hoặc đổi dự án';
  const OTHER = 'Cửa hàng trực tuyến của gia đình';
  const k = (value) => (value > 999 ? `${(value / 1000).toFixed(value > 99999 ? 0 : 1).replace(/\.0$/, '')}k` : String(value));
  const clock = (time) => time.slice(11, 16);
  const weekday = (day) => ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][new Date(`${day.slice(0, 10)}T00:00:00Z`).getUTCDay()];

  const Q = S.questions[0];
  const asker = Q.asker.team;
  const suggested = Q.options.find((o) => o.suggested).label;
  const tickets = Object.values(CARDS);
  const ticketOf = (key) => tickets.find((c) => c.key === key);
  const inProgress = columnOf('in-progress')[1].map((n2) => CARDS[n2]);
  // a question that stops its run takes the suggestion at its time: the widget says which and when
  const deadline = `<span class="wg-s" data-v="Small line of a widget" data-f="questions[].default_at, questions[].options">At ${clock(Q.default_at)} it goes on with “${esc(suggested)}”.</span>`;
  const headDeadline = `At ${clock(Q.default_at)}: ${suggested}`;
  const answerButtons = (o) => btns(an(Q.options[0].label, { to: o.answer, look: o.look, focus: o.focus, el: 'answer', f: 'questions[].options' }), an(Q.options[1].label, { soft: true, to: o.answer, f: 'questions[].options' }));
  const reviews = [...S.reviews].sort((a, c) => a.since.localeCompare(c.since));
  const away = () => {
    const min = Math.floor((NOW - Date.parse(S.away.since)) / 60000);
    return `${Math.floor(min / 60)} h ${min % 60} min`;
  };
  const stat = (value, word, tone, f) => `<span class="wg-stat"><span class="wg-n n-50 ${tone}" data-v="Big number"${at({ f })}>${esc(value)}</span>${s(word)}</span>`;

  /** The brush line of a ticket: done as far as `part` (0 to 1), dotted to the end, with the star at its tip. */
  function brush(part, state) {
    const y = (x) => (114 + 6 * Math.sin((x - 20) / 21)).toFixed(1);
    const path = (from, to) => `M${from} ${y(from)}${Array.from({ length: Math.floor((to - from) / 4) }, (_, i) => `L${from + 4 * (i + 1)} ${y(from + 4 * (i + 1))}`).join('')}`;
    const tip = Math.round(20 + 250 * part);
    const color = { waits: 'paint-brown', own: 'paint-indigo', quiet: 'paint-slate', failed: 'paint-red', finished: 'paint-cypress' }[state] ?? 'blue';
    const ring = (r, c, dash) => `<circle cx="${tip}" cy="${y(tip)}" r="${r}" fill="none" stroke="var(--${c})" stroke-width="4" stroke-linecap="round" stroke-dasharray="${dash} 7.5"/>`;
    const dot = (r, c) => `<circle cx="${tip}" cy="${y(tip)}" r="${r}" fill="var(--${c})"/>`;
    const mark = (d) => `<path d="${d}" transform="translate(${tip} ${y(tip)})" fill="none" stroke="var(--cream)" stroke-width="3" stroke-linecap="round"/>`;
    const end = state === 'failed' ? dot(11, 'paint-red') + mark('M-4 -4l8 8m0 -8l-8 8')
      : state === 'finished' ? dot(11, 'night') + mark('M-5 0l4 4l6 -7')
        : state === 'quiet' ? `<circle cx="${tip}" cy="${y(tip)}" r="9" fill="var(--sky)" stroke="var(--paint-slate)" stroke-width="4"/>`
          : state === 'waits' ? `<g>${ring(11, 'orange', 6.3)}${ring(17, 'yellow', 10.3)}</g>${dot(8, 'cream')}` : `<g>${ring(10, 'paint-sun-pale', 5.1)}${ring(16, 'yellow', 12.6)}</g>${dot(7, 'orange')}`;
    return `${tip < 262 ? `<path d="${path(tip, 270)}" fill="none" stroke="var(--night)" opacity=".2" stroke-width="5" stroke-linecap="round" stroke-dasharray="1 10"/>` : ''}<path d="${path(20, tip)}" fill="none" stroke="var(--${color})" stroke-width="7" stroke-linecap="round" stroke-dasharray="22 9"/>${end}`;
  }
  const TICKET = { waits: 'waiting', own: 'own', quiet: 'sky', failed: 'failed', finished: 'green' };
  /** A ticket widget of one of its states: working, waits, own, quiet, failed, finished. */
  const ticketBody = (c, state, o = {}) => {
    const line = o.line ?? c.line;
    return `${art('2x1', brush(o.part ?? c.done / c.total, state))}${h(state === 'own' || c.who === 'CC' ? 'Your Claude Code' : c.team, o.step ?? c.step)}${b(o.title ?? c.title, 'ticket.title', ' wg-b-one b-18 up-6')}${s(line, 'ticket.note', state === 'waits' ? ' t-brown' : state === 'failed' ? ' t-red' : '')}`;
  };
  /** A small house for each pull request: the roof and the window say its state. */
  const houses = (pulls) => art('2x1', pulls.slice(0, 3).map((p, i) => {
    const [roof, pane, mark] = { failed: ['paint-roof-bad', 'paint-coral-soft', 'M27 41l10 10m0 -10l-10 10'], running: ['paint-wave-sky', 'yellow', 'M32 40v7h5'], passed: ['green', 'paint-mint', 'M26 46l4.5 5l8 -9'] }[p.state];
    return `<g transform="translate(${20 + 92 * i} 62)"><path d="M4 26L32 4L60 26" fill="none" stroke="var(--${roof})" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/><rect x="10" y="26" width="44" height="42" fill="var(--paint-house)"/><rect x="22" y="36" width="20" height="20" rx="3" fill="var(--${pane})"/><path d="${mark}" fill="none" stroke="var(--night)" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/></g>`;
  }).join(''));
  const STATE_WORD = { failed: 'failed', running: 'runs', passed: 'passed' };
  const pullWords = (pulls) => `<span class="wg-pulls">${pulls.slice(0, 3).map((p) => `<span class="wg-s" data-v="Small line of a widget" data-f="pulls[].number, pulls[].state"><b>${p.number}</b> ${STATE_WORD[p.state]}</span>`).join('')}</span>`;
  /** The moon of the 5 hours: the lit part is what is left of them. */
  const moon = (used, cx, cy, ring) => {
    const id = `moon-${cx}-${used}`;
    const rings = [[ring, 'paint-wave-mid', 9.6], [ring + 7, 'paint-wave-light', 10.2], [ring + 14, 'paint-lime', 9.7]].map(([r, c, d]) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="var(--${c})" stroke-width="4.6" stroke-linecap="round" stroke-dasharray="${d} 7.5"/>`).join('');
    const r = ring - 8;
    return `<g>${rings}</g><clipPath id="${id}"><circle cx="${cx}" cy="${cy}" r="${r}"/></clipPath><circle cx="${cx}" cy="${cy}" r="${r}" fill="var(--orange)"/><circle clip-path="url(#${id})" cx="${cx - Math.round((2 * r * (100 - used)) / 100)}" cy="${cy}" r="${r}" fill="var(--paint-wave-night)"/>`;
  };
  /** A cypress for each day: the highest is red, today is blue. */
  const cypresses = (days) => {
    const max = Math.max(...days.map((d) => d.tokens), 1);
    return art('2x1', days.map((d, i) => {
      const x = 18 + 37.5 * i;
      const tall = Math.round(14 + (56 * d.tokens) / max);
      const tone = d.tokens === max ? 'paint-red' : i === days.length - 1 ? 'paint-wave' : 'paint-cypress';
      const vein = d.tokens === max ? 'orange' : i === days.length - 1 ? 'sky' : 'paint-leaf';
      return `<path d="M${x} 118C${x - 3} ${118 - 0.35 * tall} ${x + 6} ${118 - 0.55 * tall} ${x + 15} ${118 - tall}C${x + 21.6} ${118 - 0.55 * tall} ${x + 32.4} ${118 - 0.4 * tall} ${x + 30} 118Z" fill="var(--${tone})"/><path d="M${x + 10} 114C${x + 9} ${114 - 0.2 * tall} ${x + 15} ${114 - 0.3 * tall} ${x + 16} ${114 - 0.5 * tall}" fill="none" stroke="var(--${vein})" stroke-width="2.6" stroke-linecap="round"/><text x="${x + 15}" y="133" text-anchor="middle" class="svg-day">${weekday(d.day)[0]}</text>`;
    }).join(''));
  };
  /** A ring for how full each run is: orange from 80%. */
  const rings = (list) => art('2x1', list.slice(0, 3).map((c, i) => {
    const x = 54 + 93 * i;
    const tone = c.percent >= 80 ? 'orange' : i === 2 ? 'own' : 'work';
    return `<circle cx="${x}" cy="76" r="29" fill="none" stroke="var(--paint-wave-dim)" stroke-width="9"/><circle cx="${x}" cy="76" r="29" fill="none" stroke="var(--${tone})" stroke-width="9" stroke-dasharray="${Math.round((182 * c.percent) / 100)} 999" transform="rotate(-90 ${x} 76)"/><text x="${x}" y="82" text-anchor="middle" class="svg-ring">${c.percent}</text><text x="${x}" y="128" text-anchor="middle" class="svg-key">${c.key.split('-')[1]}</text>`;
  }).join(''));
  const HOURS = (time) => Number(time.slice(11, 13)) + Number(time.slice(14, 16)) / 60;
  /** The day as a line for each team: yellow is the time it waited for you, red a failed run. */
  const timeline = (list, now) => {
    const x = (time) => Math.round(91 + 40 * (HOURS(time) - 8));
    const lines = list.slice(0, 3).map((row, i) => {
      const y = 56 + 24 * i;
      const spans = row.spans.map((sp) => `<path d="M${x(sp.from)} ${y}H${Math.max(x(sp.from) + 1, x(sp.to))}" stroke="var(--${{ waited: 'yellow', failed: 'paint-coral' }[sp.kind] ?? 'work'})" stroke-width="11" stroke-linecap="round"/>`).join('');
      return `<text x="18" y="${y + 5}" class="svg-row">${esc(row.name.length > 9 ? `${row.name.slice(0, 8)}…` : row.name)}<title>${esc(row.name)}</title></text>${spans}`;
    }).join('');
    const axis = [8, 10, 12, 14, 16].map((hour) => `<text x="${91 + 40 * (hour - 8)}" y="128" text-anchor="middle" class="svg-hour">${hour}:00</text>`).join('');
    const mark = x(now);
    return art('4x1', `${lines}${axis}<path d="M${mark} 34V112" stroke="var(--yellow)" stroke-width="2.5"/><circle cx="${mark}" cy="30" r="6" fill="var(--orange)"/>`);
  };
  /** The road of a release: a stone for each ticket, ticked when it is in, and the flag at the end. */
  /** The side of the drawing of who leads, in pixels of the widget. */
  const LEAD = 72;
  const road = (stones, total = stones.length) => {
    const step = 790 / Math.max(total - 1, 1);
    const at2 = (i) => [Math.round(34 + step * i), Math.round(93 + 8 * Math.sin(i / 1.4))];
    const tone = { in: stones.every((st) => st === 'in') ? 'cream' : 'green', at_work: 'work', waiting: 'work', set_aside: 'orange' };
    const small = total > 14;
    const marks = total > 30 ? `<rect x="34" y="88" width="790" height="12" rx="6" fill="var(--paint-wave-dim)"/><rect x="34" y="88" width="${Math.round((790 * stones.filter((st) => st === 'in').length) / total)}" height="12" rx="6" fill="var(--green)"/>` : stones.map((st, i) => {
      const [x, y] = at2(i);
      return `<ellipse cx="${x}" cy="${y}" rx="${small ? 10 : 14}" ry="${small ? 7 : 9}" fill="var(--${tone[st]})"/>${st === 'in' ? `<path d="M${x - 5} ${y}l3.5 3.5l6 -6.5" fill="none" stroke="var(--night)" stroke-width="2.6" stroke-linecap="round"/>` : ''}`;
    }).join('');
    const lead = stones.indexOf('at_work');
    return art('6x1', `<path d="M20 ${at2(0)[1]}${Array.from({ length: 41 }, (_, i) => `L${20 + 20 * i} ${Math.round(93 + 8 * Math.sin((20 * i - 14) / (1.4 * step)))}`).join('')}" fill="none" stroke="var(--road-band)" stroke-width="28" stroke-linecap="round"/>${marks}<path d="M862 104V52" stroke="var(--paint-sand)" stroke-width="4" stroke-linecap="round"/><path d="M864 52l30 9l-30 10Z" fill="var(--yellow)"/>${lead >= 0 && total <= 30 ? `<svg class="svg-lead" x="${at2(lead)[0] - 36}" y="${at2(lead)[1] - 66}" width="${LEAD}" height="${LEAD}" viewBox="0 0 320 320"><image href="../../ui/src/home/assets/characters/lead_work_art.webp" width="5120" height="320"/></svg>` : ''}`);
  };
  const cols6 = (list) => `<span class="wg-cols" data-v="Small columns">${list.map(([status, total, cards]) => `<span class="wg-col" data-v="Small column" data-f="columns[]"><span class="wg-col-h"><b>${esc(NAMES[status] ?? status)}</b><b>${total}</b></span><i class="wg-col-bar bar-${status}"></i>${cards.map((c) => `<span class="wg-card" data-v="Small card"><b>${esc(c)}</b></span>`).join('')}</span>`).join('')}</span>`;
  const columnList = (list) => `<span class="wg-list">${list.map(([title, who]) => `<span class="wg-card" data-v="Small card" data-f="columns[].tickets[]"><b>${esc(title)}</b>${who ? `<span>${esc(who)}</span>` : ''}</span>`).join('')}</span>`;
  const person = (p) => `<span class="wg-person" data-v="Person" data-f="people[]"><i class="dc-${p.initials}">${p.initials}</i><b>${esc(p.name)}</b><span>in ${p.key.split('-')[1]}</span></span>`;

  /** The apps of a computer as the boards draw them: name, glyph (of WidgetKit) and colour. */
  const APPS = [['Browser', 'blue'], ['Code', 'indigo'], ['Terminal', 'slate'], ['Mail', 'rust'], ['Design', 'violet'], ['Music', 'red'], ['Files', 'grey'], ['Notes', 'gold'], ['Downloads', 'slate']];
  const icon = (i) => `<i class="app-${APPS[i][1]}">${ART.glyphs[i]}</i>`;
  /** The 2×1 of Apps: up to eight apps; with more, seven and "+n" that opens the list. */
  const apps = (o, count = 8) => {
    const shown = count > 8 ? 7 : count;
    const tiles = Array.from({ length: shown }, (_, i) => `<button type="button" class="wg-app" data-v="App" aria-label="Open ${APPS[i % APPS.length][0]}">${icon(i % APPS.length)}</button>`).join('');
    const rest = count > 8 ? `<button type="button" class="wg-app wg-app-more"${at({ v: 'All apps', label: 'All apps', to: o.to })}>+${count - shown}</button>` : '';
    return `<span class="wg-apps wg-apps-8 wg-over" data-v="Apps in a widget">${tiles}${rest}</span>`;
  };
  /** Nine places folded into one square; the whole square is the button. */
  const folded = (count = 9) => {
    const shown = count > 9 ? 8 : count;
    const rest = count > 9 ? `<i class="app-more">+${count - shown}</i>` : '';
    return `<span class="wg-apps wg-apps-9" data-v="Folded apps" data-f="apps[]" aria-hidden="true">${Array.from({ length: shown }, (_, i) => icon(i)).join('')}${rest}</span>`;
  };

  /** Every widget: its name, sizes, the ticket that builds each size, its tone, what it shows and the words of its
   * empty and failed states. normal and long give the body; `tone` may be a function of the size. */
  const WIDGETS = {
    your_turn: { name: 'Your turn', sizes: ['2x2', '3x1', '1x1'], tickets: { '2x2': ['B7a'], '3x1': ['B7b'], '1x1': ['B7b'] }, tone: 'orange', what: 'your questions', empty: ['Your turn', 'No question waits for you.'],
      none: (z) => z === '1x1' ? `${n(String(0), 'questions.length')}${b('to answer', '', ' b-17 low')}` : `${h('Next up')}${grow}${z === '2x2' ? `${n('0', 'questions.length')}${b('to answer', '', ' b-17')}` : ''}${b(`${S.done_today} done today`, 'done_today', ' wg-b-one b-17')}`,
      normal: (z, o) => z === '1x1' ? `${art(z, ART.sun_1x1)}${n('1', 'questions.length')}${b('to answer', '', ' b-17 low')}`
        : z === '3x1' ? `${art(z, ART.sun_3x1)}${h(`${asker} asks`, headDeadline)}${b(Q.text, 'questions[].text', ' b-17 up-5 w-300')}${answerButtons(o)}`
          : `${art(z, ART.sun_2x2)}${h(`${asker} asks`)}${b(Q.text, 'questions[].text', ' b-25 wg-ask')}${deadline}${answerButtons(o)}`,
      long: (z) => z === '1x1' ? `${n('1.2k', 'questions.length', ' n-42')}${b('to answer', '', ' b-17 low')}`
        : `${art(z, z === '3x1' ? ART.sun_3x1 : ART.sun_2x2)}${h('Nhóm Giao diện người dùng asks', z === '3x1' ? headDeadline : '')}${b(`${LONG}, hay chỉ trong bộ nhớ của trang?`, 'questions[].text', z === '3x1' ? ' b-17 up-5 w-300' : ' b-25 wg-ask')}${z === '3x1' ? '' : deadline}${btns(an('In the URL'), an('In memory', { soft: true }))}` },
    review: { name: 'Review', sizes: ['1x1', '2x1'], tickets: { '1x1': ['B7a'], '2x1': ['B7b'] }, tone: 'yellow', what: 'your reviews', empty: ['Review', 'Nothing to review.'],
      normal: (z) => z === '1x1' ? `${art(z, ART.sheet_1x1)}${n(k(S.reviews.length), 'reviews.length')}${b('to review', '', ' b-17 low')}`
        : `${art(z, ART.sheet_2x1)}${h('To review', String(S.reviews.length))}<span class="wg-list wg-low w-200">${reviews.slice(0, 2).map((r) => `<span data-v="Row in a widget" data-f="reviews[]">${b(r.title, 'reviews[].title', ' wg-b-one b-16')}${s(`${r.by}, ${since(r.since)}`, 'reviews[].by, reviews[].since')}</span>`).join('')}</span>`,
      long: (z) => z === '1x1' ? `${n('1.2k', 'reviews.length', ' n-42')}${b('to review', '', ' b-17 low')}`
        : `${art(z, ART.sheet_2x1)}${h('To review', '1.2k')}<span class="wg-list wg-low w-200"><span data-v="Row in a widget">${b(LONG, 'reviews[].title', ' wg-b-one b-16')}${s('Nguyễn Thị Phương Thảo, 96 d', 'reviews[].by')}</span><span data-v="Row in a widget">${b('Keyboard reorder for columns', 'reviews[].title', ' wg-b-one b-16')}${s('Tran Vu, 1 d', 'reviews[].by')}</span></span>` },
    overdue: { name: 'Overdue', sizes: ['1x1'], tickets: { '1x1': ['B7a'] }, tone: 'late', what: 'due dates', empty: ['Overdue', 'Nothing is overdue.'],
      normal: (z) => `${art(z, ART.clock)}${n(k(S.overdue.length), 'overdue.length')}<span class="wg-low">${b('overdue', '', ' b-17')}${s(`since ${weekday(S.overdue[0].due)}`, 'overdue[].due')}</span>`,
      long: (z) => `${n('1.2k', 'overdue.length', ' n-42')}<span class="wg-low">${b('overdue', '', ' b-17')}${s('since Wednesday', 'overdue[].due')}</span>` },
    next_up: { name: 'Next up', sizes: ['2x1'], tickets: { '2x1': ['B7b'] }, tone: 'butter', what: 'the next ticket', empty: ['Next up', 'No ticket waits to start.'],
      normal: (z) => `${art(z, ART.arrow)}${h('Next up')}${b(S.next_up.title, 'next_up.title', ' b-20 up-8 w-200')}${s(`${S.next_up.priority === 'high' ? 'High' : 'Medium'}, nothing blocks it`, 'next_up.priority', ' low')}`,
      long: (z) => `${art(z, ART.arrow)}${h('Next up')}${b(LONG, 'next_up.title', ' b-20 up-8 w-200')}${s('Medium, nothing blocks it', 'next_up.priority', ' low')}` },
    ready_to_close: { name: 'Ready to close', sizes: ['2x1'], tickets: { '2x1': ['B7a'] }, tone: 'green', what: 'finished tickets', empty: ['Ready to close', 'No ticket is finished and still open.'],
      normal: (z) => `${art(z, ART.ticks)}${h('Ready to close')}${b(S.ready_to_close[0].title, 'ready_to_close[].title', ' b-20 up-8 w-180')}${s(`${S.ready_to_close[0].criteria_done} of ${S.ready_to_close[0].criteria_total} criteria${S.ready_to_close[0].tests_pass ? ', tests pass' : ''}`, 'ready_to_close[].criteria_done, ready_to_close[].tests_pass', ' low')}`,
      long: (z) => `${art(z, ART.ticks)}${h('Ready to close')}${b(LONG, 'ready_to_close[].title', ' b-20 up-8 w-180')}${s('14 of 14 criteria, tests pass', 'ready_to_close[].criteria_done', ' low')}` },
    away: { name: 'While you were away', sizes: ['2x1'], tickets: { '2x1': ['B7b'] }, tone: 'cream', what: 'what happened', empty: ['While you were away', 'Nothing changed while you were away.'],
      normal: () => `${h('While you were away', away())}<span class="wg-stats">${stat(String(S.away.moved), 'moved', 't-blue', 'away.moved')}${stat(String(S.away.questions), 'question', 't-ochre', 'away.questions')}${stat(String(S.away.failed_runs), 'failed run', 't-red', 'away.failed_runs')}</span>`,
      long: () => `${h('While you were away', '12 d 4 h')}<span class="wg-stats">${stat('1.2k', 'moved', 't-blue', 'away.moved')}${stat('140', 'questions', 't-ochre', 'away.questions')}${stat('96', 'failed runs', 't-red', 'away.failed_runs')}</span>` },
    waiting_on: { name: 'Waiting on someone', sizes: ['2x1'], tickets: { '2x1': ['B7a'] }, tone: 'sky', what: 'who you wait for', empty: ['Waiting on someone', 'Nobody waits for you.'],
      normal: () => `${h('Waiting on someone', String(S.waiting_on.length))}${rows(S.waiting_on.map((w) => [w.title, since(w.since), w.person]), 'waiting_on[]')}`,
      long: () => `${h('Waiting on someone', '12')}${rows([[LONG, '96 d', 'Nguyễn Thị Phương Thảo'], ['Payment test account', '1 d', 'Tran Vu']], 'waiting_on[]')}` },
    ticket: { name: 'Ticket', sizes: ['2x1'], tickets: { '2x1': ['B7b'] }, tone: 'work', what: 'this ticket', empty: ['Ticket', 'No ticket is chosen.'],
      normal: (z, o) => { const c = ticketOf(o.key ?? 'KAN-145'); return ticketBody(c, c.why === 'waits' || c.why === 'own' ? c.why : 'working'); },
      long: () => ticketBody({ ...ticketOf('KAN-145'), team: 'Nhóm Máy chủ và Dữ liệu' }, 'working', { title: LONG, step: '2 of 40, 9 h', part: 0.05 }) },
    at_work: { name: 'At work', sizes: ['2x1', '2x2'], tickets: { '2x1': ['B7b'], '2x2': ['B7b'] }, tone: 'blue', what: 'the runs', empty: ['At work', 'Nobody is working right now.'],
      normal: (z) => z === '2x1' ? `${art(z, ART.rings_work)}${n(String(inProgress.length), 'columns[].tickets[].run_id', ' n-74')}<span class="wg-low">${b('at work', '', ' b-18')}${s(`${inProgress.filter((c) => c.why === 'waits').length} waits for you`, 'questions.length')}</span>`
        : `${art(z, ART.waves_work)}${h('At work', String(inProgress.length))}<span class="wg-runs">${inProgress.map((c, i) => `<span class="wg-run" data-v="Row in a widget" data-f="columns[].tickets[]"><em class="t-run-${i}">${c.done}/${c.total}</em><span>${b(c.title, 'ticket.title', ' b-16')}${s(c.team, 'ticket.worker.name')}</span></span>`).join('')}</span>`,
      long: (z) => z === '2x1' ? `${art(z, ART.rings_work)}${n('1.2k', 'columns[].tickets[].run_id', ' n-74')}<span class="wg-low">${b('at work', '', ' b-18')}${s('96 wait for you', 'questions.length')}</span>`
        : `${art(z, ART.waves_work)}${h('At work', '1.2k')}<span class="wg-runs">${[0, 1, 2].map((i) => `<span class="wg-run" data-v="Row in a widget"><em class="t-run-${i}">9/40</em><span>${b(LONG, 'ticket.title', ' b-16')}${s('Nhóm Giao diện người dùng', 'ticket.worker.name')}</span></span>`).join('')}</span>` },
    checks: { name: 'Checks', sizes: ['2x1'], tickets: { '2x1': ['B7a'] }, tone: 'navy', what: 'the checks', empty: ['Checks', 'This project has no checks.'],
      normal: () => `${houses(S.pulls)}${h('Checks', 'PR and CI')}${pullWords(S.pulls)}`,
      long: () => `${houses([{ state: 'failed' }, { state: 'failed' }, { state: 'running' }])}${h('Checks', 'PR and CI')}${pullWords([{ number: 12096, state: 'failed' }, { number: 12097, state: 'failed' }, { number: 12098, state: 'running' }])}` },
    waiting_to_start: { name: 'Waiting to start', sizes: ['2x1'], tickets: { '2x1': ['B7b'] }, tone: 'queue', what: 'the queue', empty: ['Waiting to start', 'The queue is empty.'],
      normal: () => `${h('Waiting to start', String(S.queue.length))}<span class="wg-rows wg-low">${S.queue.map((q) => `<span class="wg-queue" data-v="Row in a widget" data-f="queue[]"><em>${q.at ? clock(q.at) : 'next'}</em><span>${b(q.title, 'queue[].title', ' wg-b-one b-15')}${s(q.reason === 'limit' ? 'limit opens' : `after ${q.after}`, 'queue[].reason, queue[].after')}</span></span>`).join('')}</span>`,
      long: () => `${h('Waiting to start', '1.2k')}<span class="wg-rows wg-low">${[['16:40', 'limit opens'], ['next', 'after KAN-1400']].map(([a, c]) => `<span class="wg-queue" data-v="Row in a widget"><em>${a}</em><span>${b(LONG, 'queue[].title', ' wg-b-one b-15')}${s(c, 'queue[].after')}</span></span>`).join('')}</span>` },
    just_now: { name: 'Just now', sizes: ['2x1'], tickets: { '2x1': ['B7b'] }, tone: 'cream', what: 'the latest changes', empty: ['Just now', 'Nothing changed in 7 days.'],
      normal: () => `${h('Just now')}<span class="wg-rows wg-low">${S.recent.slice(0, 3).map((r) => `<span class="wg-s wg-event" data-v="Row in a widget" data-f="recent[]"><b>${clock(r.at)}</b><span>${esc(r.text)}</span></span>`).join('')}</span>`,
      long: () => `${h('Just now')}<span class="wg-rows wg-low">${[LONG, 'Nhóm Giao diện người dùng started its tests', 'An asks for your review'].map((t) => `<span class="wg-s wg-event" data-v="Row in a widget" data-f="recent[]"><b>14:31</b><span>${esc(t)}</span></span>`).join('')}</span>` },
    day_so_far: { name: 'Day so far', sizes: ['4x1'], tickets: { '4x1': ['B7b'] }, tone: 'navy', what: 'today', empty: ['Day so far', 'Nothing happened today yet.'],
      normal: () => `${timeline(S.day.rows, S.at)}<h2 class="wg-h" data-v="Heading of a widget"><span>Day so far</span><span class="t-yellow">yellow: waited for you</span></h2>`,
      long: () => `${timeline([{ name: 'Nhóm Giao diện', spans: S.day.rows[0].spans }, { name: 'Backend', spans: S.day.rows[0].spans }, { name: 'You', spans: [] }], S.at)}<h2 class="wg-h" data-v="Heading of a widget"><span>Day so far</span><span class="t-yellow">yellow: waited for you</span></h2>` },
    claude_usage: { name: 'Claude usage', sizes: ['2x1', '1x1'], tickets: { '2x1': ['B7a'], '1x1': ['B7b'] }, tone: 'navy', what: 'the usage', empty: ['Claude usage', 'No reading yet.'],
      normal: (z) => z === '1x1' ? `${art(z, moon(S.usage[0].five_hour.used, 112, 30, 26))}${h('Claude')}${n(`${S.usage[0].five_hour.used}%`, 'usage[].five_hour.used', ' n-42 wg-pct')}${s(`opens ${clock(S.usage[0].five_hour.resets_at)}`, 'usage[].five_hour.resets_at', ' low')}`
        : `${art(z, moon(S.usage[0].five_hour.used, 232, 72, 38))}${h('Claude, 5 hours')}${n(`${S.usage[0].five_hour.used}%`, 'usage[].five_hour.used', ' n-56 up-14')}${s(`opens ${clock(S.usage[0].five_hour.resets_at)}, week ${S.usage[0].seven_day.used}%`, 'usage[].five_hour.resets_at, usage[].seven_day.used', ' low')}`,
      long: (z) => z === '1x1' ? `${art(z, moon(100, 112, 30, 26))}${h('Claude')}${n('100%', 'usage[].five_hour.used', ' n-42 wg-pct')}${s('opens 16:40', 'usage[].five_hour.resets_at', ' low')}`
        : `${art(z, moon(100, 232, 72, 38))}${h('Claude, 5 hours')}${n('100%', 'usage[].five_hour.used', ' n-56 up-14')}${s('opens Thu 16:40, week 100%', 'usage[].five_hour.resets_at, usage[].seven_day.used', ' low')}` },
    tokens: { name: 'Tokens this week', sizes: ['2x1'], tickets: { '2x1': ['B7a'] }, tone: 'sky', what: 'the tokens', empty: ['Tokens this week', 'No tokens used this week.'],
      normal: () => `${cypresses(S.tokens_by_day)}${h('Tokens this week', k(S.tokens_by_day.reduce((a, d) => a + d.tokens, 0)))}`,
      long: () => `${cypresses(S.tokens_by_day.map((d) => ({ ...d, tokens: 99000000 })))}${h('Tokens this week', '693M')}` },
    context: { name: 'Context used', sizes: ['2x1'], tickets: { '2x1': ['B7b'] }, tone: 'navy', what: 'the runs', empty: ['Context used', 'No run is open.'],
      normal: () => `${rings(S.context)}${h('Context used', '%')}<span class="sr" data-f="context[].key, context[].percent">${S.context.map((c) => `${c.key} ${c.percent}%`).join(', ')}</span>`,
      long: () => `${rings([{ key: 'KAN-1400', percent: 100 }, { key: 'KAN-145', percent: 84 }, { key: 'KAN-158', percent: 31 }])}${h('Context used, 14 runs', '%')}` },
    board: { name: 'Board', sizes: ['6x2'], tickets: { '6x2': ['B7b'] }, tone: 'cream', what: 'the board', empty: ['Board', 'This project has no tickets.'],
      normal: () => `${b(S.project.name, 'project.name', ' b-19')}${cols6(S.columns.map((c) => [c.status, c.total, columnOf(c.status)[1].slice(0, 3).map((num) => CARDS[num].title)]))}`,
      long: () => `${b('Cửa hàng trực tuyến của gia đình', 'project.name', ' b-19')}${cols6([['backlog', '1.2k', [LONG]], ['todo', '1.2k', [LONG, LONG]], ['in-progress', 140, [LONG, LONG, LONG]], ['review', 96, [LONG]], ['testing', 12, [LONG]], ['done', '1.2k', [LONG]]])}` },
    one_column: { name: 'One column', sizes: ['2x2'], tickets: { '2x2': ['B7b'] }, tone: 'cream', what: 'the column', empty: ['In progress', 'No ticket is in this column.'],
      normal: () => `${h(NAMES['in-progress'], String(inProgress.length))}<i class="wg-col-bar bar-in-progress"></i>${columnList(inProgress.map((c) => [c.title, c.team]))}`,
      long: () => `${h(NAMES['in-progress'], '1.2k')}<i class="wg-col-bar bar-in-progress"></i>${columnList([[LONG, 'Nhóm Giao diện người dùng'], [LONG, 'Backend team'], [LONG, 'Your Claude Code']])}` },
    done_today: { name: 'Done today', sizes: ['1x1'], tickets: { '1x1': ['B7b'] }, tone: 'cypress', what: 'today', empty: ['Done today', 'Nothing done yet.'],
      normal: (z) => `${art(z, ART.stars_done)}${n(k(S.done_today), 'done_today')}${b('done today', '', ' b-17 low')}`,
      long: (z) => `${n('1.2k', 'done_today', ' n-42')}${b('done today', '', ' b-17 low')}` },
    people: { name: 'People', sizes: ['2x1'], tickets: { '2x1': ['B7b'] }, tone: 'work', what: 'the members', empty: ['People', 'Only you are in this project.'],
      normal: () => `<span class="wg-people">${S.people.slice(0, 3).map(person).join('')}</span>`,
      long: () => `<span class="wg-people">${[{ initials: 'HM', name: 'Nguyễn Thị Phương Thảo', key: 'KAN-1400' }, { initials: 'AN', name: 'An Nguyen', key: 'KAN-160' }, { initials: 'TV', name: 'Tran Vu', key: 'KAN-138' }].map(person).join('')}</span>` },
    board_ai: { name: 'Board AI', sizes: ['2x1'], tickets: { '2x1': ['B7b'] }, tone: 'cypress', what: 'Board AI', empty: ['Board AI', 'No AI account is connected.'],
      normal: (z, o) => `${art(z, ART.rings_ai)}${h('Board AI')}${b(`${Q.ticket_id} is stuck on your answer.`, 'board_ai', ' b-19 up-8 w-215')}<button type="button" class="wg-ask-field wg-over${o.look ? ` is-${o.look}` : ''}"${at({ v: 'Field of Board AI', to: o.act, focus: o.focus })}>Ask about this board</button>`,
      long: (z) => `${art(z, ART.rings_ai)}${h('Board AI')}${b('Chuyển mọi vé quá hạn sang tuần sau và báo cho người làm.', 'board_ai', ' b-19 up-8 w-215')}<button type="button" class="wg-ask-field wg-over" data-v="Field of Board AI">Ask about this board</button>` },
    apps: { name: 'Apps', sizes: ['2x1', '1x1'], tickets: { '2x1': ['B7b', 'B15'], '1x1': ['B7a', 'B15'] }, tone: 'deep', what: 'your apps', empty: ['Apps', 'No app is chosen.'],
      normal: (z, o) => z === '2x1' ? apps(o) : folded(),
      long: (z, o) => z === '2x1' ? apps(o, 200) : folded(200) },
    open_board: { name: 'Open board', sizes: ['2x1', '1x1'], tickets: { '2x1': ['B6'], '1x1': ['B7b'] }, tone: 'blue', what: 'the project', empty: ['Open board', 'No project yet.'],
      normal: (z) => z === '2x1' ? `${art(z, ART.waves_open)}${b('Open board', '', ' wg-b-one b-27 low')}` : `${art(z, ART.waves_open_s)}${b('Open board', '', ' b-20 low')}`,
      long: (z) => z === '2x1' ? `${art(z, ART.waves_open)}${b('Open board', '', ' wg-b-one b-27 low')}${s(OTHER, 'project.name', ' wg-one')}` : `${art(z, ART.waves_open_s)}${b('Open board', '', ' b-20 low')}${s(OTHER, 'project.name', ' wg-one')}` },
    new_ticket: { name: 'New ticket', sizes: ['1x1'], tickets: { '1x1': ['B6'] }, tone: 'cream', what: 'the project', empty: ['New ticket', 'No project yet.'],
      normal: (z) => `${art(z, ART.plus)}${b('New ticket', '', ' b-17 low')}`,
      long: (z) => `${art(z, ART.plus)}${b('New ticket', '', ' b-17 low')}${s(OTHER, 'project.name', ' wg-one')}` },
    release: { name: 'Release', sizes: ['6x1'], tickets: { '6x1': ['B7b'] }, tone: 'navy', what: 'the release', empty: ['No release is running', 'Plan one in the app.'],
      normal: () => releaseBody(S.release.stones, `Release ${S.release.version}, ${S.release.name}`, `${S.release.in} of ${S.release.total} in, ${S.release.at_work} at work, ${S.release.set_aside} set aside`),
      long: () => releaseBody(S.release.stones, 'Release 5.13, Bản phát hành mùa đông của cửa hàng', '7 of 11 in, 1 at work, 1 set aside') },
  };
  const releaseBody = (stones, title, counts, total) => `${road(stones, total)}<h2 class="wg-h" data-v="Heading of a widget" data-f="release.version, release.name"><span>${esc(title)}</span><span data-f="release.in, release.total, release.at_work, release.set_aside">${esc(counts)}</span></h2>`;

  const slot = (box, col, row, sz) => {
    const tall = Number(sz.split('x')[1]);
    return [box.left + col * PITCH, box.H - 86 - CELL - (row + tall - 1) * PITCH];
  };
  const DARK = new Set(['navy', 'deep', 'cypress', 'blue']);
  /**
   * One widget at x, y. state: normal, long, loading, empty, failed. o: {answer, act, look, focus, retry, hit, moving,
   * body (HTML of its own), tone, hitTo, hitLook, seen (the ring that shows where it already is)}
   */
  function widget(kind, sz, state, x, y, o = {}) {
    const w = WIDGETS[kind];
    if (!w || !w.sizes.includes(sz)) throw new Error(`There is no widget ${kind} of ${sz}`);
    const one = sz === '1x1';
    let body = o.body, tone = o.tone ?? w.tone;
    if (body === undefined) {
      if (state === 'loading') body = `${h(w.name)}${skel()}`;
      else if (state === 'empty' && w.none) body = w.none(sz);
      else if (state === 'empty') body = `${h(one ? w.name : w.empty[0])}${grow}${s(w.empty[1])}${kind === 'new_ticket' || kind === 'open_board' ? link('Add a project') : ''}`;
      else if (state === 'failed') body = `${h(w.name)}${grow}${s(one ? 'No answer.' : `Couldn't read ${w.what}.`)}${link('Try again', { to: o.retry, focus: o.focus, look: o.look })}`;
      else if (state === 'long') body = w.long(sz, o);
      else body = w.normal(sz, o);
    }
    if ((state === 'loading' || state === 'empty' || state === 'failed') && !DARK.has(tone)) tone = 'paper';
    // on these two the whole widget is the button that acts
    const whole = kind === 'next_up' || kind === 'ready_to_close';
    const hit = o.hit === false || state === 'loading' || state === 'failed' ? '' : `<button type="button"${o.off && whole ? ' disabled' : ''} class="wg-hit${(whole ? o.look ?? o.hitLook : o.hitLook) ? ` is-${whole ? o.look ?? o.hitLook : o.hitLook}` : ''}"${at({ v: 'Whole widget, to open it', el: 'hit', title: o.hitTitle, label: whole ? (kind === 'next_up' ? 'Start the next ticket' : 'Close the ticket') : `Open ${w.name}`, to: whole ? o.act ?? o.hitTo : o.hitTo, focus: whole && o.focus })}></button>`;
    // no connection: every button that acts is off
    if (o.off) body = body.replaceAll('<button type="button" class="an', '<button type="button" disabled class="an');
    return `<section class="wg wg-${sz} wg-k-${kind} t-${tone}${o.moving ? ' wg-moving' : ''}${o.seen ? ' is-seen' : ''}" ${xy(x, y)}${at({ v: `Widget, ${sz}`, el: o.el ?? `w-${kind}` })} aria-label="${w.name}">${hit}<div class="wg-p" data-el="body">${body}</div></section>`;
  }
  /** One widget alone on the painting, in the middle: the page of the widgets. */
  const alone = (kind, sz, state, o = {}) => screen((box) => {
    const [a, c] = sz.split('x').map(Number);
    return widget(kind, sz, state, Math.round((box.W - (a * PITCH - GAP)) / 2), Math.round((box.H - (c * PITCH - GAP)) / 2), { el: 'widget', ...o });
  });
  /** The default shelf, Board and shelf, of HaFull, Ha169, Ha219 and Ha916: [kind, size, column, row from the bottom]. */
  const LEFT = [['your_turn', '2x2', 0, 0], ['checks', '2x1', 2, 1], ['ready_to_close', '2x1', 2, 0], ['waiting_on', '2x1', 4, 1], ['claude_usage', '2x1', 4, 0]];
  const SHELF = [...LEFT, ['review', '1x1', 6, 1], ['overdue', '1x1', 7, 1], ['tokens', '2x1', 6, 0], ['apps', '1x1', 8, 1], ['new_ticket', '1x1', 9, 1], ['open_board', '2x1', 8, 0]];
  const SHELF_UP = [['your_turn', '2x2', 0, 1], ['checks', '2x1', 2, 2], ['waiting_on', '2x1', 4, 2], ['ready_to_close', '2x1', 2, 1], ['claude_usage', '2x1', 4, 1], ['tokens', '2x1', 0, 0], ['review', '1x1', 2, 0], ['overdue', '1x1', 3, 0], ['open_board', '2x1', 4, 0]];
  const SHELVES = {
    '16x10': SHELF,
    '16x9': [...LEFT, ['next_up', '2x1', 6, 1], ['tokens', '2x1', 6, 0], ['review', '1x1', 8, 1], ['overdue', '1x1', 9, 1], ['context', '2x1', 8, 0], ['done_today', '1x1', 10, 1], ['new_ticket', '1x1', 11, 1], ['open_board', '1x1', 10, 0], ['apps', '1x1', 11, 0]],
    '21x9': [...LEFT, ['next_up', '2x1', 6, 1], ['tokens', '2x1', 6, 0], ['day_so_far', '4x1', 8, 0], ['people', '2x1', 8, 1], ['just_now', '2x1', 10, 1], ['review', '1x1', 12, 1], ['overdue', '1x1', 13, 1], ['context', '2x1', 12, 0], ['done_today', '1x1', 14, 1], ['new_ticket', '1x1', 15, 1], ['open_board', '1x1', 14, 0], ['apps', '1x1', 15, 0]],
    '9x16': SHELF_UP,
  };
  /** Whether a place ends inside the columns and rows this window has: what does not fit is not drawn. The shelf may
   * hold three rows, four on an upright screen; a low or zoomed window holds fewer. */
  const fits = (box, [, sz, col, row]) => col + Number(sz.split('x')[0]) <= box.cols && row + Number(sz.split('x')[1]) <= shelfRows(box, box.ratio === '9x16' ? 4 : 3);
  /** Whether a place of a layout of its own is inside the window: under the header, inside the columns. */
  const inside = (box, [, sz, col, row]) => col + Number(sz.split('x')[0]) <= box.cols && slot(box, col, row, sz)[1] >= 96;
  /** The shelf. o: {places, free: the places are a column of their own, not rows under the board, state: per kind, opts: per kind} */
  function shelf(box, o = {}) {
    const places = o.places ?? SHELVES[box.ratio];
    return places.filter((place) => (o.free ? inside(box, place) : fits(box, place))).map(([kind, sz, col, row]) => widget(kind, sz, o.state?.[kind] ?? 'normal', ...slot(box, col, row, sz), o.opts?.[kind])).join('');
  }

  // ---- panels
  const veil = () => '<div class="veil" data-el="veil"></div>';
  /** A panel. o: {x, y, w, h, title, head (HTML beside the title), label} */
  function panel(o, body) {
    return `<div class="panel" role="dialog" aria-label="${esc(o.label ?? o.title)}" ${xy(o.x, o.y, `;width:${o.w}px${o.h ? `;height:${o.h}px` : ''}`)}${at({ v: o.v ?? 'Panel', el: 'panel' })}${o.modal ? ' data-modal' : ''}>${o.title ? `<div class="panel-head"><h2 class="panel-title" data-v="Title of a panel">${esc(o.title)}</h2>${o.head ?? ''}</div>` : ''}${body}</div>`;
  }
  const bt = (t, o = {}) => `<button type="button" class="bt${o.sand ? ' bt-sand' : ''}${o.look ? ` is-${o.look}` : ''}"${at({ v: o.sand ? 'Button, quiet' : 'Button, main', ...o })}>${esc(t)}</button>`;
  const select = (value, o = {}) => `<button type="button" class="sel${o.look ? ` is-${o.look}` : ''}"${at({ v: 'Choice', label: o.name ? `${o.name}: ${value}` : undefined, ...o })} aria-haspopup="listbox"><span>${esc(value)}</span><svg class="i-13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>`;
  const toggle = (on, name, o = {}) => `<button type="button" class="switch${o.look ? ` is-${o.look}` : ''}" role="switch" aria-checked="${on}"${at({ v: 'Switch', label: name, ...o })}><i></i></button>`;
  const setRow = (name, help, control) => `<div class="set-row" data-v="Row of Settings"><span><span class="set-name" data-v="Name of a setting">${esc(name)}</span>${help ? `<span class="set-help" data-v="Help of a setting">${esc(help)}</span>` : ''}</span>${control}</div>`;
  const section = (t) => `<h3 class="panel-h" data-v="Heading in a panel">${esc(t)}</h3>`;
  const line = (text, o = {}) => `<div class="line${o.bad ? ' line-bad' : ''}" role="${o.bad ? 'alert' : 'status'}"${at({ v: o.bad ? 'Line, failed' : 'Line in a panel', el: o.el ?? 'line' })}><span class="grow">${esc(text)}</span>${o.after ?? ''}</div>`;
  /** The Settings panel at its place, over the veil. */
  const settings = (box, body, o = {}) => veil() + panel({ x: Math.round((box.W - 700) / 2), y: 24, w: 700, h: Math.min(box.H - 48, o.h ?? 952), title: 'Settings, Home & lock screen', head: bt('Done', { el: 'done', to: o.doneTo }) }, body);

  const TICKETS_NOW = inProgress.map((c) => `${c.key} ${c.title}`);

  return { ART, TICKETS_NOW, size, screen, picture, header, board, card, CARDS, BOARD, columnOf, column, shelfRows, fill, since, cardOf, widget, alone, shelf, fits, inside, slot, SHELF, SHELF_UP, SHELVES, WIDGETS, ticketBody, ticketOf, art, moon, road, releaseBody, PITCH, CELL, deadline, veil, panel, bt, select, toggle, setRow, section, line, settings, xy, h, s, b, n, rows, grow, bar, an, link, btns, skel, LONG, apps, folded, rings, timeline };
})();
window.D = D;
// the window has another shape: the screen is drawn again at its new design size
addEventListener('resize', () => { if (window.KB?.state.id) window.KB.redraw(); });
/** Parts that only the gallery, the menus and the first-time pages use. */
Object.assign(D, (() => {
  const { esc, at } = P;
  /** A panel in the middle that asks or explains, over the veil. o: {title, text, lines, buttons, w} */
  const ask = (box, o) => D.veil() + D.panel({ x: Math.round((box.W - (o.w ?? 560)) / 2), y: o.y ?? 220, w: o.w ?? 560, title: o.title, v: 'Question panel' }, `${(o.lines ?? []).map((t) => `<p class="ask-line" data-v="Sentence in a question">${esc(t)}</p>`).join('')}<div class="btns btns-end" data-v="Buttons of a question">${o.buttons}</div>`);
  /** One line of news at the top of Home, with buttons. */
  const news = (box, text, buttons = '', o = {}) => `<div class="hello hello-news" data-el="${o.el ?? 'news'}" data-v="Line of news on Home" role="${o.alert ? 'alert' : 'status'}" style="left:${box.left + (o.dx ?? 0)}px"><span data-v="Words of the line">${esc(text)}</span>${buttons}</div>`;
  const lineButton = (text, o = {}) => `<button type="button"${at({ v: 'Button in the line', ...o })}>${esc(text)}</button>`;
  /** What Home and the desktop layer show when there is no project: no board, no shelf, one card. */
  const noProject = (box, to) => `<div class="empty-card" data-el="empty" data-v="Card, nothing changed" role="status" ${D.xy(box.left, box.head)}><h2 data-v="Heading of the empty card">No project yet</h2><p data-v="Line of the empty card">Add a project to see its board.</p><span><button type="button" class="bt"${at({ v: 'Button, main', to })}>Add a project</button></span></div>`;
  return { ask, news, lineButton, noProject };
})());
