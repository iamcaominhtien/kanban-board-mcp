// The parts of Home, the live desktop, as functions that return HTML. A part is drawn here once and used by every Home
// page. The attributes are those of parts.js (data-el, data-v, data-f, data-to). The sample data is that of
// design/home/home-snapshot.json and the words are those of design/source/WidgetKit and design/home/README.md.
'use strict';
const D = (() => {
  const { esc, at } = P;
  const query = new URLSearchParams(location.search);
  const PAINT = '../../ui/src/home/assets/paintings/starry-night';
  const CELL = 140, GAP = 14, PITCH = CELL + GAP;
  /** The design size of each ratio and the number of squares across. */
  const RATIOS = { '16x10': [1600, 1000, 10], '16x9': [1920, 1080, 12], '21x9': [2560, 1080, 16], '9x16': [1080, 1920, 6] };
  /** Where the stars of the sky are in each painting, in its own pixels: strip, x, y, size (starry-night.json). */
  const STARS = {
    '16x10': [2880, 1800, [['star-gold-large', 171, -52, 262], ['star-gold', 503, -21, 169], ['star-white', 937, -35, 223], ['star-gold', 1127, 18, 203], ['star-green', 1509, -3, 330], ['star-white-large', 1770, 296, 244], ['star-white', 865, 501, 182], ['star-white', 47, 718, 189]]],
  };

  /** The design box for the window as it is: ratio, scale (0.8 to 1.6, times the text zoom) and the size in board pixels. */
  function size() {
    const zoom = Number(window.KB?.state.zoom ?? query.get('zoom')) || 1;
    const w = innerWidth / zoom, h = innerHeight / zoom, r = w / h;
    const ratio = r > 2 ? '21x9' : r > 1.7 ? '16x9' : r >= 1 ? '16x10' : '9x16';
    const [dw, dh, cols] = RATIOS[ratio];
    const s = Math.min(1.6, Math.max(0.8, Math.min(w / dw, h / dh)));
    const W = Math.round(w / s), H = Math.round(h / s);
    // with the text zoomed the design box can be narrower than its ratio asks: then fewer squares, never a cut one
    const fit = Math.min(cols, Math.max(6, Math.floor((W - 2 * 37 + GAP) / PITCH)));
    const left = Math.round((W - (fit * PITCH - GAP)) / 2);
    return { ratio, cols: fit, W, H, z: s * zoom, left, right: left + fit * PITCH - GAP };
  }
  const xy = (x, y, extra = '') => `style="left:${x}px;top:${y}px${extra}"`;

  function painting(box) {
    const live = query.get('still') !== '1' && query.get('motion') !== 'reduced';
    const [pw, ph, stars] = STARS['16x10'];
    const k = Math.max(box.W / pw, box.H / ph);
    const sky = box.ratio === '16x10' ? stars.map(([name, x, y, s], i) => `<span class="strip${i % 2 ? ' strip-slow' : ''}" data-el="star" ${xy(Math.round(x * k + (box.W - pw * k) / 2), Math.round(y * k + (box.H - ph * k) / 2), `;width:${Math.round(s * k)}px;height:${Math.round(s * k)}px`)}><img alt="" src="${PAINT}-${name}.webp"></span>`).join('') : '';
    return { live, html: `<img class="desk-paint" data-el="painting" alt="" src="${PAINT}-${box.ratio}.webp">${sky}` };
  }
  /** The whole screen: the painting and what stands on it. `draw` gets the box. */
  function screen(draw, o = {}) {
    const box = size();
    const paint = painting(box);
    const touch = window.KB?.state.touch || matchMedia('(pointer: coarse)').matches;
    return `<div class="desk${paint.live ? ' is-live' : ''}${touch ? ' is-touch' : ''}" data-v="Home" data-el="desk" style="width:${box.W}px;height:${box.H}px;zoom:${box.z};--desk-z:${box.z}">${paint.html}${draw(box)}${o.dock === false ? '' : `<div class="dock" data-v="Dock of the system, a mock" style="left:${Math.round((box.W - 420) / 2)}px">Dock or taskbar</div>`}</div>`;
  }

  // ---- header
  function header(box, o = {}) {
    const chip = (x, y, w, html, k) => `<button type="button" class="dchip${k.cls ? ` ${k.cls}` : ''}${k.look ? ` is-${k.look}` : ''}" ${xy(x, y, w ? `;width:${w}px` : '')}${at(k)}>${html}</button>`;
    const x = box.right - 48;
    return [
      chip(box.left, 96, 324, `<b>${esc(o.project ?? 'Kanban Redesign')}</b><span>${esc(o.period ?? 'last 7 days')}</span>`, { cls: 'dchip-proj', v: 'Project and period', el: 'project', f: 'project.name, days', to: o.projectTo, look: o.projectLook, focus: o.projectFocus, open: o.projectOpen }),
      o.other ? chip(box.left + 338, 96, 0, `${esc(o.other)}`, { cls: 'dchip-alert', v: 'Another project waits', el: 'other', f: 'projects[].waits', to: o.otherTo }) : '',
      chip(x - 10 - 133 - 10 - 134, 48, 134, 'Widgets', { v: 'Header button', el: 'widgets', to: o.widgetsTo, look: o.widgetsLook }),
      chip(x - 10 - 133, 48, 133, 'Layouts', { v: 'Header button', el: 'layouts', focus: o.layoutsFocus, to: o.layoutsTo, look: o.layoutsLook }),
      chip(x, 48, 48, gear, { cls: 'dchip-round', v: 'Settings button', el: 'gear', label: 'Settings, Home and lock screen', to: o.gearTo, look: o.gearLook }),
    ].join('');
  }
  const gear = '<svg class="i-18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="3.5"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/></svg>';

  // ---- the board
  const COLS = { todo: ['To do', 'todo'], 'in-progress': ['In progress', 'in-progress'], review: ['Review', 'review'], testing: ['Testing', 'testing'], done: ['Done', 'done'], backlog: ['Backlog', 'backlog'] };
  const person = { AN: 'An Nguyen', HM: 'Ha My', FE: 'Frontend team', BE: 'Backend team', CC: 'Claude Code 2' };
  /** A card: {key, title, sub, who, why, whole, team, step, line, done, total}. why: waits, running, own, review, done. */
  function card(c, x, y, o = {}) {
    const cls = `tk${c.why ? ` tk-${c.why}` : ''}${c.whole ? ' tk-whole' : ''}${o.moving ? ' tk-moving' : ''}${o.look ? ` is-${o.look}` : ''}`;
    const body = c.whole
      ? `<span class="tk-row"><b>${esc(c.team)}</b><span>${esc(c.step)}</span></span><span class="tt" data-v="Title on a card" data-f="ticket.title">${esc(c.title)}</span><span class="tl" data-v="Line on a whole card" data-f="ticket.note">${esc(c.line)}</span><span class="tk-brush" aria-hidden="true"><i style="width:${Math.round((100 * c.done) / c.total)}%"></i></span>`
      : `<span class="tk-words"><span class="tt" data-v="Title on a card" data-f="ticket.title">${esc(c.title)}</span><span class="ts" data-v="Second line of a card" data-f="ticket.key, ticket.note">${esc(c.sub)}</span></span><span class="dc${c.who === 'FE' || c.who === 'BE' || c.who === 'CC' ? ' dc-ai' : ''}" data-v="Who works on it" title="${person[c.who] ?? c.who}" aria-hidden="true">${c.who}</span>`;
    return `<button type="button" class="${cls}" ${xy(x, y)}${at({ v: c.whole ? 'Card, whole' : 'Card, half', el: o.el ?? `card-${c.key}`, f: 'ticket.key, ticket.why', to: o.to, focus: o.focus, label: `${c.key}, ${c.title}. ${c.whole ? `${c.team}, ${c.line}` : c.sub}` })}>${body}</button>`;
  }
  const CARDS = {
    152: { key: 'KAN-152', title: 'Fix ghost card after a cancelled drag', sub: 'KAN-152 · changed yesterday', who: 'HM' },
    160: { key: 'KAN-160', title: 'Shortcut to jump between columns', sub: 'KAN-160 · high', who: 'AN' },
    140: { key: 'KAN-140', title: 'Filter bar keeps its state', why: 'waits', whole: true, team: 'Frontend team', step: '3 of 5, 2 min', line: 'Waits for your answer', done: 3, total: 5 },
    145: { key: 'KAN-145', title: 'Export a board as CSV', why: 'running', whole: true, team: 'Backend team', step: '2 of 4, 12 min', line: 'Running cargo test', done: 2, total: 4 },
    158: { key: 'KAN-158', title: 'Keyboard shortcuts in the docs', why: 'own', sub: 'Editing docs/filters.md', who: 'CC' },
    155: { key: 'KAN-155', title: 'Drag a card between projects', why: 'review', sub: 'KAN-155 · review asked of you', who: 'AN' },
    156: { key: 'KAN-156', title: 'Undo after a bulk move', why: 'review', sub: 'KAN-156 · review asked of you', who: 'HM' },
    138: { key: 'KAN-138', title: 'Dark mode for the board', why: 'done', sub: 'KAN-138 · 4 of 4, tests pass', who: 'BE' },
    131: { key: 'KAN-131', title: 'Attach files to a ticket', why: 'done', sub: 'KAN-131 · today', who: 'AN' },
  };
  const BOARD = [['todo', [160, 152], 2], ['in-progress', [140, 145, 158], 3], ['review', [155, 156], 2], ['testing', [], 0], ['done', [138, 131], 2]];
  /** Where column i stands, and where its cards start. Upright screens have two bands of three. */
  function column(box, i) {
    const perBand = box.ratio === '9x16' ? 3 : 6;
    const band = Math.floor(i / perBand);
    return { x: box.left + (i % perBand) * 308, head: 158 + band * 560, cards: 235 + band * 560 };
  }
  /** The board. o: {columns: [[status, [card or number], total, shown]], looks, heads, to} */
  function board(box, o = {}) {
    const columns = o.columns ?? (box.cols >= 12 ? [['backlog', [], 2], ...BOARD] : BOARD);
    // the cards stop above the shelf; what does not fit is counted in the head, "5 of 18"
    const floor = box.H - 86 - CELL - ((o.shelfRows ?? (box.ratio === '9x16' ? 4 : 2)) - 1) * PITCH - GAP;
    return columns.map(([status, list, total, shown], i) => {
      const c = column(box, i);
      const name = COLS[status][0];
      let y = c.cards;
      const fits = list.map((k) => (typeof k === 'number' ? CARDS[k] : k)).filter((item) => {
        const tall = item.whole ? CELL : 63;
        const ok = y + tall <= floor + GAP;
        if (ok) y += tall + GAP;
        return ok;
      });
      const count = !o.totals && total > fits.length ? `${fits.length} of ${total}` : String(total);
      y = c.cards;
      const cards = fits.map((item) => {
        const html = card(item, c.x, y, { look: o.looks?.[item.key], to: o.to?.[item.key], focus: o.focus === item.key, moving: o.moving === item.key });
        y += (item.whole ? 140 : 63) + GAP;
        return html;
      }).join('');
      return `<button type="button" class="col-head${o.heads?.[status] ? ` is-${o.heads[status]}` : ''}" ${xy(c.x, c.head)}${at({ v: 'Column head', el: `head-${status}`, f: 'columns[].name, columns[].total', to: o.headTo?.[status], label: `${name}, ${count}` })}><b>${name}</b><span>${count}</span><i class="bar-${status}" aria-hidden="true"></i></button>${cards}`;
    }).join('');
  }

  // ---- widgets
  const skel = () => '<span class="wg-skel" data-v="Loading bars"><i></i><i></i><i></i></span><span class="sr">Loading</span>';
  const h = (a, b) => `<h2 class="wg-h" data-v="Heading of a widget"><span>${esc(a)}</span>${b ? `<span>${esc(b)}</span>` : ''}</h2>`;
  const s = (t, f) => `<span class="wg-s" data-v="Small line of a widget"${at({ f })}>${esc(t)}</span>`;
  const b = (t, f, cls = '') => `<span class="wg-b${cls}" data-v="Main sentence of a widget"${at({ f })}>${esc(t)}</span>`;
  const n = (t, f, cls = '') => `<span class="wg-n${cls}" data-v="Big number" ${at({ f })}>${esc(t)}</span>`;
  const rows = (list, f) => `<span class="wg-rows">${list.map(([a, c]) => `<span class="wg-row" data-v="Row in a widget"${at({ f })}><span>${esc(a)}</span><b>${esc(c)}</b></span>`).join('')}</span>`;
  const grow = '<span class="wg-grow"></span>';
  const bar = (pct, f) => `<span class="wg-bar" data-v="Bar" aria-hidden="true"${at({ f })}><i style="width:${pct}%"></i></span>`;
  const an = (t, o = {}) => `<button type="button" class="an${o.soft ? ' an-soft' : ''}${o.look ? ` is-${o.look}` : ''}"${at({ v: o.soft ? 'Answer button, second' : 'Answer button', ...o })}>${esc(t)}</button>`;
  const link = (t, o = {}) => `<button type="button" class="wg-link wg-over${o.look ? ` is-${o.look}` : ''}"${at({ v: 'Link in a widget', ...o })}>${esc(t)}</button>`;
  const btns = (...x) => `<span class="wg-btns">${x.join('')}</span>`;
  const LONG = 'Giữ trạng thái bộ lọc khi người dùng tải lại trang hoặc đổi dự án';
  const week = (values) => `<span class="wg-grow"></span><span class="wg-days" data-v="Days of a week">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => `<span class="wg-day" data-v="Day" data-f="tokens_by_day[]"><i class="h-${values[i]}" aria-hidden="true"></i>${d}</span>`).join('')}</span>`;
  const APPS = ['Mail', 'Maps', 'Figma', 'Term', 'Music', 'Notes', 'Code', 'Chat'];
  const apps = (o, more) => `<span class="btns wg-over" data-v="Apps in a widget">${APPS.slice(0, 7).map((a) => `<button type="button" class="an wg-mini" data-v="App" aria-label="Open ${a}">${a.slice(0, 2)}</button>`).join('')}<button type="button" class="an an-soft wg-mini"${at({ v: 'All apps', label: 'All apps', to: o.to })}>${more ?? '…'}</button></span>`;

  /** Nine places folded into one square; the whole square is the button. */
  const folded = (more) => `<span class="folded" data-v="Folded apps" data-f="apps[]" aria-hidden="true">${[...APPS, 'Web'].slice(0, more ? 8 : 9).map((a) => `<i data-v="Folded app">${a.slice(0, 2)}</i>`).join('')}${more ? `<i data-v="Folded app">${more}</i>` : ''}</span>`;
  /** Every widget: its name, sizes, the ticket that builds it, its tone, what it shows and the words of its empty and failed states. */
  const WIDGETS = {
    your_turn: { name: 'Your turn', sizes: ['2x2', '3x1', '1x1'], ticket: 'B7a', tone: 'orange', what: 'your questions', empty: ['Your turn', 'No question waits for you.'],
      none: (z) => z === '1x1' ? `${n('0', 'questions.length')}${b('to answer')}` : `${h('Next up')}${grow}${z === '2x2' ? `${n('0', 'questions.length')}${b('to answer')}` : ''}${b('2 done today', 'done_today.length', ' wg-b-one')}`,
      normal: (z, o) => z === '1x1' ? `${n('1', 'questions.length')}${b('question for you')}` : `${h('Frontend team asks', 'KAN-140')}${z === '2x2' ? grow : ''}${b('Keep the filter state in the URL, or only in memory?', 'questions[].text')}${z === '2x2' ? s('Filter bar keeps its state', 'questions[].title') : ''}${btns(an('In the URL', { to: o.answer, look: o.look, focus: o.focus }), an('In memory', { soft: true, to: o.answer }))}`,
      long: (z) => z === '1x1' ? `${n('1.2k', 'questions.length')}${b('questions for you')}` : `${h('Nhóm Giao diện người dùng asks', 'KAN-1400')}${b(`${LONG}, hay chỉ trong bộ nhớ của trang?`, 'questions[].text')}${btns(an('In the URL'), an('In memory', { soft: true }))}` },
    review: { name: 'Review', sizes: ['1x1', '2x1'], ticket: 'B7a', tone: 'yellow', what: 'your reviews', empty: ['Review', 'Nothing to review.'],
      normal: (z) => z === '1x1' ? `${n('2', 'reviews.length')}${b('to review')}` : `${h('Review')}${b('2 to review', 'reviews.length', ' wg-b-one')}${s('KAN-155 · KAN-156, asked of you', 'reviews[].key')}`,
      long: (z) => z === '1x1' ? `${n('1.2k', 'reviews.length')}${b('to review')}` : `${h('Review')}${b(LONG, 'reviews[].title')}${s('1.2k reviews are asked of you', 'reviews.length')}` },
    overdue: { name: 'Overdue', sizes: ['1x1'], ticket: 'B7a', tone: 'late', what: 'due dates', empty: ['Overdue', 'Nothing is overdue.'],
      normal: () => `${n('1', 'overdue.length')}${b('overdue')}${s('since Monday', 'overdue[].due')}`,
      long: () => `${n('1.2k', 'overdue.length')}${b('overdue')}${s('từ thứ Hai', 'overdue[].due')}` },
    next_up: { name: 'Next up', sizes: ['2x1'], ticket: 'B7a', tone: 'paper', what: 'the next ticket', empty: ['Next up', 'No ticket waits to start.'],
      normal: (z, o) => `${h('Next up', 'KAN-160')}${b('Shortcut to jump between columns', 'next_up.title', ' wg-b-one')}${s('High, ready to start', 'next_up.why')}${link('Start with Frontend team', { to: o.act, look: o.look, focus: o.focus })}`,
      long: () => `${h('Next up', 'KAN-1400')}${b(LONG, 'next_up.title')}${link('Start with Frontend team')}` },
    ready_to_close: { name: 'Ready to close', sizes: ['2x1'], ticket: 'B7a', tone: 'green', what: 'finished tickets', empty: ['Ready to close', 'No ticket is finished and still open.'],
      normal: (z, o) => `${h('Ready to close', 'KAN-138')}${b('Dark mode for the board', 'ready_to_close.title', ' wg-b-one')}${s('4 of 4 criteria, tests pass', 'ready_to_close.checks')}${link('Close ticket', { to: o.act, look: o.look, focus: o.focus })}`,
      long: () => `${h('Ready to close', 'KAN-1400')}${b(LONG, 'ready_to_close.title')}${link('Close ticket')}` },
    away: { name: 'While you were away', sizes: ['2x1'], ticket: 'B7b', tone: 'sky', what: 'what happened', empty: ['While you were away', 'Nothing changed while you were away.'],
      normal: () => `${h('While you were away', '2 h 10 min')}${grow}${b('3 moved · 1 question · 1 failed run', 'away.moved, away.questions, away.failed')}`,
      long: () => `${h('While you were away', '12 d 4 h')}${grow}${b('1.2k moved · 140 questions · 96 failed runs', 'away.moved, away.questions, away.failed')}` },
    waiting_on: { name: 'Waiting on someone', sizes: ['2x1'], ticket: 'B7a', tone: 'paper', what: 'who you wait for', empty: ['0, Nobody waits for you', 'You wait for nobody either.'],
      normal: () => `${h('Waiting on someone')}${grow}${rows([['Ha My · review of KAN-131', '3 d'], ['An Nguyen · answer on KAN-149', '1 d']], 'waiting_on[]')}`,
      long: () => `${h('Waiting on someone', '12')}${grow}${rows([['Nguyễn Thị Phương Thảo · ' + LONG, '96 d'], ['An Nguyen · answer on KAN-149', '1 d'], ['and 10 more', '']], 'waiting_on[]')}` },
    ticket: { name: 'Ticket', sizes: ['2x1'], ticket: 'B7a', tone: 'work', what: 'this ticket', empty: ['Ticket', 'No ticket is chosen.'],
      normal: () => `${h('KAN-145 · Backend team', '2 of 4')}${b('Export a board as CSV', 'ticket.title', ' wg-b-one')}${s('Running cargo test', 'ticket.note')}${grow}${bar(50, 'ticket.tasks_done, ticket.tasks_total')}`,
      long: () => `${h('KAN-1400 · Nhóm Máy chủ', '2 of 40')}${b(LONG, 'ticket.title')}${s('Running cargo test', 'ticket.note')}` },
    at_work: { name: 'At work', sizes: ['2x1', '2x2'], ticket: 'B7b', tone: 'navy', what: 'the runs', empty: ['At work', 'Nobody is working right now.'],
      normal: (z) => `${h('At work', '3')}${grow}${rows([['Backend team · KAN-145', '12 min'], ['Frontend team · KAN-140', 'waits'], ['Claude Code 2 · KAN-158', '4 min']].slice(0, z === '2x1' ? 3 : 3), 'runs[]')}${z === '2x2' ? `${grow}${s('Running cargo test', 'ticket.note')}${s('Waits for your answer', 'ticket.note')}${s('Editing docs/filters.md', 'ticket.note')}` : ''}`,
      long: () => `${h('At work', '1.2k')}${grow}${rows([['Nhóm Giao diện người dùng · ' + LONG, '9 h'], ['Backend team · KAN-145', '12 min'], ['and 1.2k more', '']], 'runs[]')}` },
    checks: { name: 'Checks', sizes: ['2x1'], ticket: 'B7b', tone: 'navy', what: 'the checks', empty: ['Checks', 'This project has no checks.'],
      normal: () => `${h('Checks of 212', 'KAN-145')}${grow}${rows([['Build', 'passed'], ['Tests', 'running'], ['Lint', 'passed']], 'checks[]')}`,
      long: () => `${h('Checks of 212', 'KAN-1400')}${grow}${rows([['Build and package for every system we support', 'failed'], ['Kiểm thử không chạy được', 'failed'], ['and 14 more', '']], 'checks[]')}` },
    waiting_to_start: { name: 'Waiting to start', sizes: ['2x1'], ticket: 'B7b', tone: 'paper', what: 'the queue', empty: ['Waiting to start', 'The queue is empty.'],
      normal: () => `${h('Waiting to start', '2')}${grow}${rows([['KAN-152 · Fix ghost card', '1st'], ['KAN-160 · Jump between columns', '2nd']], 'queue[]')}`,
      long: () => `${h('Waiting to start', '1.2k')}${grow}${rows([[LONG, '1st'], ['KAN-160 · Jump between columns', '2nd'], ['and 1.2k more', '']], 'queue[]')}` },
    just_now: { name: 'Just now', sizes: ['2x1'], ticket: 'B7b', tone: 'paper', what: 'the latest changes', empty: ['Just now', 'Nothing changed in 7 days.'],
      normal: () => `${h('Just now')}${grow}${rows([['KAN-138 moved to Done', '2 min'], ['KAN-140 asks a question', '2 min'], ['KAN-156 moved to Review', '1 h']], 'recent[]')}`,
      long: () => `${h('Just now')}${grow}${rows([['KAN-1400 · ' + LONG, '96 d'], ['KAN-140 asks a question', '2 min']], 'recent[]')}` },
    day_so_far: { name: 'Day so far', sizes: ['4x1'], ticket: 'B7b', tone: 'sky', what: 'today', empty: ['Day so far', 'Nothing happened today yet.'],
      normal: () => `${h('Day so far', 'since 08:00')}${grow}<span class="btns">${[['3', 'moved'], ['1', 'question'], ['2', 'reviews'], ['1', 'failed run']].map(([a, c]) => `<span class="wg-col">${n(a, 'day', ' wg-n-mid')}${s(c)}</span>`).join('')}</span>`,
      long: () => `${h('Day so far', 'từ 00:00 hôm nay')}${grow}<span class="btns">${[['1.2k', 'moved'], ['140', 'questions'], ['96', 'reviews'], ['12', 'failed runs']].map(([a, c]) => `<span class="wg-col">${n(a, 'day', ' wg-n-mid')}${s(c)}</span>`).join('')}</span>` },
    claude_usage: { name: 'Claude usage', sizes: ['2x1', '1x1'], ticket: 'B7b', tone: 'paper', what: 'the usage', empty: ['Claude usage', 'No reading yet.'],
      normal: (z) => z === '1x1' ? `${n('62%', 'usage[].used', ' wg-n-mid')}${grow}${s('of 5 hours')}${bar(62, 'usage[].used')}` : `${h('Claude usage')}${grow}${n('62%', 'usage[].used', ' wg-n-mid')}${s('opens 16:40, week 41%', 'usage[].opens, usage[].week')}${bar(62, 'usage[].used')}`,
      long: (z) => z === '1x1' ? `${n('100%', 'usage[].used', ' wg-n-mid')}${grow}${s('dùng hết')}${bar(100, 'usage[].used')}` : `${h('Claude usage')}${grow}${n('100%', 'usage[].used', ' wg-n-mid')}${s('mở lại thứ Năm 16:40, tuần 100%', 'usage[].opens, usage[].week')}${bar(100, 'usage[].used')}` },
    tokens: { name: 'Tokens this week', sizes: ['2x1'], ticket: 'B7b', tone: 'paper', what: 'the tokens', empty: ['Tokens this week', 'No tokens used this week.'],
      normal: () => `${h('Tokens this week', '535k')}${week([20, 32, 48, 32, 20, 10, 10])}`,
      long: () => `${h('Tokens this week', '1.2M, tuần này')}${week([48, 48, 48, 48, 48, 48, 48])}` },
    context: { name: 'Context used', sizes: ['2x1'], ticket: 'B7b', tone: 'navy', what: 'the runs', empty: ['Context used', 'No run is open.'],
      normal: () => `${h('Context used', '2 runs')}${grow}${rows([['Backend team', '84%']], 'context[]')}${bar(84, 'context[].used')}${rows([['Frontend team', '41%']], 'context[]')}${bar(41, 'context[].used')}`,
      long: () => `${h('Context used', '14 runs')}${grow}${rows([['Nhóm Giao diện người dùng · ' + LONG, '100%']], 'context[]')}${bar(100, 'context[].used')}${rows([['and 13 more', '']], 'context[]')}` },
    board: { name: 'Board', sizes: ['6x2'], ticket: 'B7b', tone: 'paper', what: 'the board', empty: ['Board', 'This project has no tickets.'],
      normal: () => `${h('Kanban Redesign', 'Board')}${mini([['To do 2', ['Jump between columns', 'Ghost card']], ['In progress 3', ['ask:Filter bar state', 'on:Export as CSV', 'on:Shortcuts in docs']], ['Review 2', ['Drag between projects', 'Undo a bulk move']], ['Testing 0', []], ['Done 2', ['Dark mode', 'Attach files']]])}`,
      long: () => `${h('Cửa hàng trực tuyến của gia đình', 'Board')}${mini([['To do 1.2k', [LONG, LONG]], ['In progress 140', [`ask:${LONG}`, `on:${LONG}`]], ['Review 96', [LONG]], ['Testing 12', [LONG]], ['Done 1.2k', [LONG]]])}` },
    one_column: { name: 'One column', sizes: ['2x2'], ticket: 'B7b', tone: 'paper', what: 'the column', empty: ['Review 0', 'No ticket is in Review.'],
      normal: () => `${h('Review 2', 'Kanban Redesign')}${mini([['KAN-155', ['Drag a card between projects']], ['KAN-156', ['Undo after a bulk move']]])}`,
      long: () => `${h('Review 1.2k', 'Cửa hàng trực tuyến')}${mini([['KAN-1400', [LONG, LONG, LONG]]])}` },
    done_today: { name: 'Done today', sizes: ['1x1'], ticket: 'B7b', tone: 'green', what: 'today', empty: ['Done today', 'Nothing done yet.'],
      normal: () => `${n('2', 'done_today')}${b('done today')}`,
      long: () => `${n('1.2k', 'done_today')}${b('xong hôm nay')}` },
    people: { name: 'People', sizes: ['2x1'], ticket: 'B7b', tone: 'paper', what: 'the members', empty: ['People', 'Only you are in this project.'],
      normal: () => `${h('People')}${grow}${rows([['An Nguyen', '3 open'], ['Ha My', '2 open'], ['Minh Trần', '1 open']], 'people[]')}`,
      long: () => `${h('People', '140')}${grow}${rows([['Nguyễn Thị Phương Thảo, người kiểm thử chính', '1.2k open'], ['An Nguyen', '3 open'], ['and 138 more', '']], 'people[]')}` },
    board_ai: { name: 'Board AI', sizes: ['2x1'], ticket: 'B7b', tone: 'own', what: 'Board AI', empty: ['Board AI', 'No AI account is connected.'],
      normal: (z, o) => `${h('Board AI')}${s('Ask about tickets, or say what to change.')}${grow}${btns(an('Ask the board', { to: o.act, look: o.look, focus: o.focus }))}`,
      long: () => `${h('Board AI', '12 need your yes')}${s('Chuyển mọi vé quá hạn sang tuần sau và báo cho người làm.', 'board_ai.wish')}${grow}${btns(an('Ask the board'))}` },
    apps: { name: 'Apps', sizes: ['2x1', '1x1'], ticket: 'B15', tone: 'deep', what: 'your apps', empty: ['Apps', 'No app is chosen.'],
      normal: (z, o) => z === '2x1' ? apps(o) : folded(),
      long: (z, o) => z === '2x1' ? apps(o, '+505') : folded('+504') },
    open_board: { name: 'Open board', sizes: ['2x1', '1x1'], ticket: 'B6', tone: 'navy', what: 'the project', empty: ['Open board', 'No project yet.'],
      normal: (z) => z === '2x1' ? `${s('Kanban Redesign', 'project.name')}${grow}${b('Open board', '', ' wg-b-one')}` : `${grow}${b('Open board')}`,
      long: (z) => z === '2x1' ? `${s('Cửa hàng trực tuyến của gia đình chúng tôi ở Đà Nẵng', 'project.name')}${grow}${b('Open board', '', ' wg-b-one')}` : `${s('Cửa hàng', 'project.name')}${grow}${b('Mở bảng')}` },
    new_ticket: { name: 'New ticket', sizes: ['1x1'], ticket: 'B6', tone: 'butter', what: 'the project', empty: ['New ticket', 'No project yet.'],
      normal: () => `${n('+', '')}${grow}${b('New ticket')}`,
      long: () => `${n('+', '')}${grow}${s('Cửa hàng trực tuyến', 'project.name')}${b('New ticket')}` },
    release: { name: 'Release', sizes: ['6x1'], ticket: 'B7b', tone: 'navy', what: 'the release', empty: ['No release is running', 'Plan one in the app.'],
      normal: () => `${h('Release 5.13', 'Go needs 3 more')}${b('7 of 11 in, 1 at work, 1 set aside', 'release.in, release.total', ' wg-b-one')}${grow}${bar(64, 'release.in, release.total')}`,
      long: () => `${h('Release 5.13 · Bản phát hành mùa đông', 'Go needs 140 more')}${b('1.2k of 1.4k in, 96 at work, 12 set aside', 'release.in, release.total', ' wg-b-one')}${grow}${bar(86, 'release.in, release.total')}` },
  };
  const mini = (cols) => `<span class="wg-cols" data-v="Small columns">${cols.map(([head, cards]) => `<span class="wg-col" data-v="Small column" data-f="columns[]"><b>${esc(head)}</b>${cards.map((c) => { const [a, t] = c.includes(':') ? c.split(':') : ['', c]; return `<span class="${a}" data-v="Small card">${esc(t)}</span>`; }).join('')}</span>`).join('')}</span>`;

  const slot = (box, col, row, sz) => {
    const tall = Number(sz.split('x')[1]);
    return [box.left + col * PITCH, box.H - 86 - CELL - (row + tall - 1) * PITCH];
  };
  /**
   * One widget at x, y. state: normal, long, loading, empty, failed. o: {answer, act, look, focus, retry, hit, moving,
   * body (HTML of its own), tone, words for the hit button}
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
    if (state === 'loading' || state === 'empty' || state === 'failed') tone = tone === 'navy' || tone === 'deep' ? tone : 'paper';
    const hit = o.hit === false || state === 'loading' || state === 'failed' ? '' : `<button type="button" class="wg-hit${o.hitLook ? ` is-${o.hitLook}` : ''}"${at({ v: 'Whole widget, to open it', label: `Open ${w.name}`, to: o.hitTo })}></button>`;
    return `<section class="wg wg-${sz} t-${tone}${o.moving ? ' wg-moving' : ''}" ${xy(x, y)}${at({ v: `Widget, ${sz}`, el: o.el ?? `w-${kind}` })} aria-label="${w.name}">${hit}<div class="wg-rows wg-grow" data-el="body">${body}</div></section>`;
  }
  /** One widget alone on the painting, in the middle: the page of the widgets. */
  const alone = (kind, sz, state, o = {}) => screen((box) => {
    const [a, c] = sz.split('x').map(Number);
    return widget(kind, sz, state, Math.round((box.W - (a * PITCH - GAP)) / 2), Math.round((box.H - (c * PITCH - GAP)) / 2), { el: 'widget', ...o });
  });
  /** The default shelf, Board and shelf: [kind, size, column, row from the bottom]. */
  const SHELF = [['your_turn', '2x2', 0, 0], ['ready_to_close', '2x1', 2, 0], ['checks', '2x1', 2, 1], ['claude_usage', '2x1', 4, 0], ['waiting_on', '2x1', 4, 1], ['tokens', '2x1', 6, 0], ['review', '1x1', 6, 1], ['overdue', '1x1', 7, 1], ['open_board', '2x1', 8, 0], ['apps', '1x1', 8, 1], ['new_ticket', '1x1', 9, 1]];
  const SHELF_UP = [['your_turn', '2x2', 0, 0], ['ready_to_close', '2x1', 2, 0], ['checks', '2x1', 2, 1], ['claude_usage', '2x1', 4, 0], ['waiting_on', '2x1', 4, 1], ['tokens', '2x1', 0, 2], ['review', '1x1', 2, 2], ['overdue', '1x1', 3, 2], ['open_board', '2x1', 4, 2], ['apps', '1x1', 0, 3], ['new_ticket', '1x1', 1, 3]];
  /** Whether a place ends inside the columns this window has: what does not fit is not drawn. */
  const fits = (box, [, sz, col]) => col + Number(sz.split('x')[0]) <= box.cols;
  /** The shelf. o: {places, state: per kind, opts: per kind} */
  function shelf(box, o = {}) {
    let places = o.places ?? (box.ratio === '9x16' ? SHELF_UP : SHELF);
    if (!o.places && box.cols >= 12) places = [...places, ['at_work', '2x1', 10, 0], ['just_now', '2x1', 10, 1]];
    if (!o.places && box.cols >= 16) places = [...places, ['people', '2x1', 12, 0], ['day_so_far', '4x1', 12, 1], ['context', '2x1', 14, 0]];
    return places.filter((place) => fits(box, place)).map(([kind, sz, col, row]) => widget(kind, sz, o.state?.[kind] ?? 'normal', ...slot(box, col, row, sz), o.opts?.[kind])).join('');
  }

  // ---- panels
  const veil = () => '<div class="veil" data-el="veil"></div>';
  /** A panel. o: {x, y, w, h, title, head (HTML beside the title), label} */
  function panel(o, body) {
    return `<div class="panel" role="dialog" aria-label="${esc(o.label ?? o.title)}" ${xy(o.x, o.y, `;width:${o.w}px${o.h ? `;height:${o.h}px` : ''}`)}${at({ v: o.v ?? 'Panel', el: 'panel' })}>${o.title ? `<div class="panel-head"><h2 class="panel-title" data-v="Title of a panel">${esc(o.title)}</h2>${o.head ?? ''}</div>` : ''}${body}</div>`;
  }
  const bt = (t, o = {}) => `<button type="button" class="bt${o.sand ? ' bt-sand' : ''}${o.look ? ` is-${o.look}` : ''}"${at({ v: o.sand ? 'Button, quiet' : 'Button, main', ...o })}>${esc(t)}</button>`;
  const select = (value, o = {}) => `<button type="button" class="sel${o.look ? ` is-${o.look}` : ''}"${at({ v: 'Choice', label: o.name ? `${o.name}: ${value}` : undefined, ...o })} aria-haspopup="listbox"><span>${esc(value)}</span><svg class="i-13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>`;
  const toggle = (on, name, o = {}) => `<button type="button" class="switch${o.look ? ` is-${o.look}` : ''}" role="switch" aria-checked="${on}"${at({ v: 'Switch', label: name, ...o })}><i></i></button>`;
  const setRow = (name, help, control) => `<div class="set-row" data-v="Row of Settings"><span><span class="set-name" data-v="Name of a setting">${esc(name)}</span>${help ? `<span class="set-help" data-v="Help of a setting">${esc(help)}</span>` : ''}</span>${control}</div>`;
  const section = (t) => `<h3 class="panel-h" data-v="Heading in a panel">${esc(t)}</h3>`;
  const line = (text, o = {}) => `<div class="line${o.bad ? ' line-bad' : ''}" role="${o.bad ? 'alert' : 'status'}"${at({ v: o.bad ? 'Line, failed' : 'Line in a panel', el: o.el ?? 'line' })}><span class="grow">${esc(text)}</span>${o.after ?? ''}</div>`;
  /** The Settings panel at its place, over the veil. */
  const settings = (box, body, o = {}) => veil() + panel({ x: Math.round((box.W - 700) / 2), y: 24, w: 700, h: Math.min(box.H - 48, o.h ?? 952), title: 'Settings, Home & lock screen', head: bt('Done', { el: 'done', to: o.doneTo }) }, body);

  return { size, screen, header, board, card, CARDS, BOARD, column, widget, alone, shelf, fits, slot, SHELF, SHELF_UP, WIDGETS, PITCH, CELL, veil, panel, bt, select, toggle, setRow, section, line, settings, xy, h, s, b, n, rows, grow, bar, an, link, btns, skel, mini, LONG, apps };
})();
window.D = D;
// the window has another shape: the screen is drawn again at its new design size
addEventListener('resize', () => { if (window.KB?.state.id) window.KB.show(window.KB.state.id); });
/** Parts that only the gallery, the menus and the first-time pages use. */
Object.assign(D, (() => {
  const { esc, at } = P;
  /** A panel in the middle that asks or explains, over the veil. o: {title, text, lines, buttons, w} */
  const ask = (box, o) => D.veil() + D.panel({ x: Math.round((box.W - (o.w ?? 560)) / 2), y: o.y ?? 220, w: o.w ?? 560, title: o.title, v: 'Question panel' }, `${(o.lines ?? []).map((t) => `<p class="ask-line" data-v="Sentence in a question">${esc(t)}</p>`).join('')}<div class="btns btns-end" data-v="Buttons of a question">${o.buttons}</div>`);
  /** One line of news at the top of Home, with buttons. */
  const news = (box, text, buttons = '', o = {}) => `<div class="hello hello-news" data-el="${o.el ?? 'news'}" data-v="Line of news on Home" role="${o.alert ? 'alert' : 'status'}" style="left:${box.left + (o.dx ?? 0)}px"><span data-v="Words of the line">${esc(text)}</span>${buttons}</div>`;
  const lineButton = (text, o = {}) => `<button type="button"${at({ v: 'Button in the line', ...o })}>${esc(text)}</button>`;
  return { ask, news, lineButton };
})());
