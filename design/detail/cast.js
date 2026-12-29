// The parts that B0b adds to Home, each drawn once: a character, its face, the question card of a call with the row of
// those who wait, and the board and clock of the lock screen. Used by cast.html, call.html, corner.html and lock.html.
// The words and numbers are those of design/source/CallTry, CallLock, CallApps and CallTab; the sheets and their
// frames are those of design/home/characters (B1). A board's 320 px drawing moves one frame at a time (cast.css).
'use strict';
const CAST = (() => {
  const { esc, at } = P;
  const DIR = '../../ui/src/home/assets/characters';
  const query = new URLSearchParams(location.search);
  const FRAMES = { work: 16, ask: 16, done: 16, rest: 8, stuck: 8 };
  /** The letters and the full name of each role, as CastMeet and roles.json write them. */
  const ROLES = {
    pm: ['PM', 'Project manager'], ba: ['BA', 'Business analyst'], ux: ['UX', 'Designer'], dev: ['DEV', 'Developer'], qa: ['QA', 'Tester'],
    rev: ['REV', 'Reviewer'], uat: ['UAT', 'User tester'], doc: ['DOC', 'Technical writer'], ops: ['OPS', 'DevOps'], sec: ['SEC', 'Security reviewer'],
    data: ['DATA', 'Data analyst'], tri: ['TRI', 'Triage'], lead: ['LEAD', 'Lead'], mcp: ['MCP', 'Your Claude Code'], plain: ['AI', 'Release notes writer'],
  };
  const TONES = { 'Frontend team': 'frontend', 'Backend team': 'backend', 'Docs team': 'docs' };
  const STATE_WORDS = { work: 'at work', ask: 'needs you', stuck: 'set aside', done: 'just finished', rest: 'resting' };
  /** Whether sheets run: not in a picture and not with reduced motion. */
  const moving = () => query.get('still') !== '1' && !window.KB?.state.reduced;
  const tone = (o) => `team-${o.tone ?? TONES[o.team] ?? 'none'}`;
  /** The words a screen reader says and the pointer shows: "Security reviewer, Backend team, needs you". */
  const nameOf = (o) => [ROLES[o.role][1], o.role === 'mcp' ? null : o.team, STATE_WORDS[o.state]].filter(Boolean).join(', ');

  const sheet = (role, state, what) => `${DIR}/${role}_${state}_${what}.webp`;
  /** The art of a sheet and, multiplied on it, the team colour where the mask lets it through. */
  function drawing(role, state, team) {
    const n = FRAMES[state];
    const wide = 320 * n;
    const id = `mask-${role}_${state}`;
    return `<mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="${wide}" height="320"><image href="${sheet(role, state, 'mask')}" width="${wide}" height="320"/></mask>`
      + `<g class="cast-strip strip-${state}"><image href="${sheet(role, state, 'art')}" width="${wide}" height="320"/><rect class="${team}" width="${wide}" height="320" mask="url(#${id})"/></g>`;
  }
  /**
   * A character. o: {role, team, tone, state, size, el, still, label, shadow, cls, x, y}. Under 60 px only its face, in a
   * circle, still.
   */
  function figure(o) {
    const role = o.role ?? 'dev', state = o.state ?? 'work', size = o.size ?? 118;
    const label = o.label ?? nameOf({ ...o, role, state });
    if (size < 60) return face({ ...o, role, state, size, label });
    const place = o.x === undefined ? '' : ` style="left:${o.x}px;top:${o.y}px"`;
    const once = o.once ? ' is-once' : ''; // one loop, then its first frame
    const run = o.still || !moving() ? ' is-still' : once;
    const shadow = o.shadow ? '<i class="cast-shadow" aria-hidden="true"></i>' : '';
    return `<span class="cast cast-${size} is-${state}${run}${o.cls ? ` ${o.cls}` : ''}" role="img" aria-label="${esc(label)}" title="${esc(label)}"${place}${at({ v: `Character, ${size} px`, el: o.el ?? 'cast', f: 'columns[].tickets[].worker.role' })}>${shadow}<svg class="cast-body" viewBox="0 0 320 320" aria-hidden="true">${drawing(role, state, tone(o))}</svg></span>`;
  }
  /** The face alone, still, in a circle: for a half card, a list and every size under 60 px. */
  function face(o) {
    const size = o.size ?? 48;
    const label = o.label ?? nameOf({ state: 'rest', ...o });
    return `<span class="face face-${size}" role="img" aria-label="${esc(label)}" title="${esc(label)}"${at({ v: `Face, ${size} px`, el: o.el ?? 'face', f: 'columns[].tickets[].worker.role' })}><svg viewBox="96 86 118 118" aria-hidden="true">${drawing(o.role, o.state ?? 'work', tone(o))}</svg></span>`;
  }
  /** The first letter of a role in a circle: what stands where a sheet cannot be loaded. */
  const letter = (role, o = {}) => `<span class="face face-letter face-${o.size ?? 48}" role="img" aria-label="${esc(nameOf({ state: 'work', ...o, role }))}"${at({ v: 'Letter of a role', el: o.el ?? 'face' })}>${esc(ROLES[role][1][0])}</span>`;

  // ---- the call: design/source/CallTry
  const CALLS = [
    { id: 'pm', role: 'pm', team: 'Frontend team', who: 'PM, Frontend team', sub: 'KAN-211 was sent back twice. It holds up the release.', text: 'Leave the note about hidden tickets for 5.13, or try once more?', options: [['Leave it for 5.13', 'Suggested. The other 10 can go out in 5.12.'], ['Try once more', 'About 2 more hours of work. The release waits.']], tag: '5.12 waits', said: 'PM, Frontend: Leave it for 5.13' },
    { id: 'sec', role: 'sec', team: 'Backend team', who: 'Security, Backend team', sub: 'KAN-208, Old links still open', text: 'An old link can carry any text. Keep only the filters the board knows?', options: [['Only known ones', 'Suggested. Parts it does not know are skipped.'], ['Keep everything', 'A made-up link could confuse the board.']], tag: 'KAN-208 waits', said: 'Security, Backend: Only known ones' },
    { id: 'rev', role: 'rev', team: 'Frontend team', who: 'Reviewer, Frontend team', sub: 'KAN-207, A link opens the same filters', text: 'The link shows the name of the person you filter by. Use a code in its place?', options: [['Use a code', 'Suggested. About 20 minutes more.'], ['Keep the name', 'Anyone who gets the link can read it.']], tag: 'KAN-207 waits', said: 'Reviewer, Frontend: Use a code' },
    { id: 'cc', role: 'mcp', team: null, who: 'Your Claude Code', sub: 'KAN-158, Guide page for filters', text: 'The guide page for filters is ready to read.', options: [['Open the page', ''], ['Not now', '']], tag: 'ready to read', news: true },
  ];
  const LONG_TEXT = 'Người dùng đã đổi tên dự án trong lúc liên kết cũ vẫn còn trong hộp thư, trong ghi chú của nhóm khác và trong các trang hướng dẫn đã in ra từ tháng trước. Nếu giữ liên kết cũ chạy thêm một phiên bản, mọi người mở đúng dự án như trước, nhưng bảng phải nhớ cả hai tên, phần lọc phải đọc được cả hai dạng địa chỉ và bài kiểm thử cần thêm sáu trường hợp mới. Nếu đổi hướng ngay sang tên mới, mã gọn hơn và không còn hai đường song song, nhưng ai bấm vào liên kết cũ sẽ thấy một trang trống cho đến khi có người gửi lại địa chỉ mới. Còn một cách nữa: mở liên kết cũ, hiện một dòng nhắc ở đầu trang nói rằng địa chỉ đã đổi, kèm nút chép địa chỉ mới, rồi bỏ hẳn liên kết cũ ở phiên bản sau. Cách này mất thêm khoảng nửa ngày và một lượt xem lại giao diện. Trong ba cách đó, bạn muốn nhóm làm theo cách nào, và có cần báo trước cho những người đang dùng liên kết cũ hay không? Nếu bạn chưa chắc, nhóm sẽ giữ cả hai địa chỉ thêm một phiên bản và hỏi lại bạn trước khi bản sau đó được phát hành. Cảm ơn bạn rất nhiều.';

  /**
   * The question card of a caller. o: {call, x, y (or bottom), side ('left' or 'right'), later (false hides it), laterWhy, options,
   * to, laterTo, look, focus (which option), field, note (a line under the question), busy, off, extra (HTML at the end)}
   */
  function ask(o) {
    const c = o.call;
    const why = o.off;
    const many = (o.options === undefined ? c.options : o.options)?.length > 3;
    const option = ([name, cost], i) => {
      const k = i ? 'no' : 'yes';
      // the suggested answer is orange; with no suggestion, and for news, all are alike
      const paint = c.news || c.none ? 'no' : k;
      return `<button type="button" class="opt opt-${paint}${o.look?.[k] ? ` is-${o.look[k]}` : ''}"${at({ v: paint === 'no' ? 'Answer, the other one' : 'Answer, suggested', el: i > 1 ? `opt-${i}` : `opt-${k}`, f: 'questions[].options', to: why ? undefined : o.to?.[k], focus: o.focus === k, why })}><b>${esc(name)}</b>${cost ? `<span>${esc(cost)}</span>` : ''}</button>`;
    };
    const later = o.later === false || c.news ? '' : `<button type="button" class="ask-later${o.look?.later ? ` is-${o.look.later}` : ''}"${at({ v: 'Later', el: 'later', to: why ? undefined : o.laterTo, focus: o.focus === 'later', why })}>Later, remind me in 10 min</button>`;
    const options = o.options === undefined ? c.options : o.options;
    const body = o.field ?? (options ? `<div class="ask-options${many ? ' ask-stack' : ''}" data-v="Answers of a call">${options.map(option).join('')}</div>` : '');
    const note = o.note ? `<p class="ask-note${o.bad ? ' ask-bad' : ''}" role="${o.bad ? 'alert' : 'status'}" data-v="Line under a question" data-el="note">${esc(o.note)}</p>` : '';
    // bottom instead of y: a card that hangs from the foot of its window, whatever its height.
    const place = `left:${o.x}px;${o.bottom === undefined ? `top:${o.y}px` : `bottom:${o.bottom}px`}${o.max ? `;max-height:${o.max}px` : ''}`;
    return `<section class="ask ask-${o.side ?? 'left'}${o.busy ? ' is-busy' : ''}" style="${place}" aria-label="${esc(`${c.who} asks`)}" data-v="Question card of a call" data-el="ask">`
      + `<i class="ask-point" aria-hidden="true"></i><div class="ask-head"><b data-v="Who asks" data-f="questions[].asker">${esc(c.who)}</b>${later}</div>`
      + `<p class="ask-sub" data-v="Which ticket" data-f="questions[].ticket_id">${esc(o.sub ?? c.sub)}</p>`
      + `<div class="ask-scroll" data-el="scroll" data-v="Question of a call"${o.long ? ' tabindex="0" role="region" aria-label="The whole question"' : ''}><p class="ask-text" data-f="questions[].text">${esc(o.text ?? c.text)}</p></div>${note}${body}${o.extra ?? ''}</section>`;
  }
  /** One of those who wait, at the lower right. o: {x, y, to, look, focus, state, tag} */
  function waiter(c, o) {
    const tag = o.tag ?? c.tag;
    return `<button type="button" class="waiter${o.look ? ` is-${o.look}` : ''}" style="left:${o.x}px;top:${o.y}px"${at({ v: 'One who waits', el: `waiter-${c.id}`, f: 'questions[]', to: o.to, focus: o.focus, label: `${c.who}, ${tag}` })}${o.off ? ' aria-disabled="true"' : ''}>${figure({ role: c.role, team: c.team, state: o.state ?? (c.news ? 'done' : 'ask'), size: 176, el: `wait-${c.id}`, label: c.who })}<span class="waiter-tag${c.news ? ' tag-news' : ''}" data-v="Words under one who waits">${esc(tag)}</span></button>`;
  }
  /** The tile for those the row has no room for. */
  const more = (n, o) => `<button type="button" class="more-tile${o.look ? ` is-${o.look}` : ''}" style="left:${o.x}px;top:${o.y}px"${at({ v: 'More who wait', el: 'more', to: o.to, focus: o.focus })}>+${n} more</button>`;
  /** "Sent in 10 s · Undo": the words, the seconds left (a move counts them down) and the button. */
  const toast = (words, o) => `<output class="toast-call"${o.line ? ` data-line="${o.line}"` : ''} style="left:${o.x}px;top:${o.y}px" data-el="toast${o.n ?? ''}" data-v="Line after an answer"><span data-v="Words of the line"><b data-f="questions[].answer">${esc(words)}</b>, sent in <span data-count data-el="count${o.n ?? ''}" data-f="questions[].undo_until">${o.seconds ?? 10}</span> s</span><button type="button" class="bt${o.look ? ` is-${o.look}` : ''}"${at({ v: 'Button, main', el: `undo${o.n ?? ''}`, to: o.to, focus: o.focus })}>Undo</button></output>`;

  /** Puts HTML inside the card `key` of `html` and marks the card, so that its words leave the character room. */
  function onCard(html, key, inside, cls = 'tk-cast', said) {
    const at0 = html.indexOf(`data-el="card-${key}"`);
    if (at0 < 0) return html;
    const open = html.lastIndexOf('<button', at0);
    const close = html.indexOf('</button>', at0);
    const tag = html.slice(open, at0).replace('class="tk ', `class="tk ${cls} `);
    // the card speaks for its character: one text for each card, the picture itself is hidden
    const spoken = said === undefined ? /role="img" aria-label="([^"]*)"/.exec(inside)?.[1] : esc(said);
    const rest = spoken ? html.slice(at0, close).replace(/ aria-label="([^"]*)"/, (m, label) => ` aria-label="${label}. ${spoken}"`) : html.slice(at0, close);
    // its room for the words is smaller than that of a card without one: a row of its own in the tables
    const named = rest.replace(/data-v="(Card, (?:whole|half))"/, 'data-v="$1, with a character"');
    const picture = spoken ? inside.replace(/ role="img" aria-label="[^"]*"/, ' aria-hidden="true"') : inside;
    return `${html.slice(0, open)}${tag}${named}${picture}${html.slice(close)}`;
  }

  // ---- the board of design/source/CallTry and CallLock, with the characters on their cards
  const half = (key, title, o = {}) => ({ key, title, who: '', sub: key, team: '', line: '', step: '', done: 0, total: 0, why: o.why, whole: false, ...o });
  const whole = (key, title, team, line, o = {}) => half(key, title, { team, line, sub: '', whole: true, ...o });
  const CALL_BOARD = [
    ['todo', [half('KAN-152', 'Fix ghost card after a cancelled drag', { who: 'HM', sub: '' }), half('KAN-160', 'Shortcut to jump between columns', { who: 'AN', sub: '' })], 2],
    ['in-progress', [
      whole('KAN-208', 'Old links still open', 'Backend team', 'Waits for you', { why: 'waits' }),
      whole('KAN-145', 'Import retries after a dropped connection', 'Backend team', 'Step 2 of 6', { why: 'running' }),
      half('KAN-161', 'Say when a filter hides a new ticket', { why: 'waits', sub: '', plain: true })], 3],
    ['review', [
      whole('KAN-207', 'A link opens the same filters', 'Frontend team', 'Waits for you', { why: 'waits' }),
      half('KAN-158', 'Guide page for filters', { why: 'review', sub: 'Asks for your review' })], 2],
    ['testing', [whole('KAN-157', 'Same speed with 400 tickets', 'Backend team', 'Step 4 of 6', { why: 'running' })], 1],
    ['done', [
      half('KAN-159', 'Filter by a deleted tag says so', { why: 'done', sub: 'In the release' }),
      half('KAN-153', 'Copy the link from the bar', { why: 'done', sub: 'In the release' }),
      half('KAN-154', 'Short words in the address', { why: 'done', sub: 'In the release' })], 7],
  ];
  /** Who stands on which card: role, team, state. A card that is not on the board is left out. */
  const WHOLE_CAST = { 'KAN-208': ['sec', 'Backend team', 'ask'], 'KAN-145': ['dev', 'Backend team', 'work'], 'KAN-207': ['rev', 'Frontend team', 'ask'], 'KAN-157': ['qa', 'Backend team', 'work'], 'KAN-211': ['pm', 'Frontend team', 'ask'] };
  const HALF_CAST = { 'KAN-161': ['dev', 'Backend team', 'ask'], 'KAN-158': ['mcp', null, 'done'] };
  const TICK = '<svg class="lock-tick" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11"/><path d="M7 12.5l3.4 3.4L17 9"/></svg>';
  /**
   * The cards of `html` (D.board, still buttons) with their characters. o: {still, states (key to another state), once (the key whose character plays one loop only)}
   */
  function castOn(html, o = {}) {
    let out = html;
    // a low window draws a whole card as a half one: it then has room for the face only
    const tall = (key) => /class="tk [^>]*tk-whole[^>]*$/.test(out.slice(0, out.indexOf(`data-el="card-${key}"`)));
    for (const [key, [role, team, state]] of Object.entries(WHOLE_CAST)) {
      const who = { role, team, state: o.states?.[key] ?? state };
      const said = nameOf(who);
      out = tall(key) ? onCard(out, key, figure({ ...who, size: 118, still: o.still, once: o.once === key, el: `card-cast-${key}` }), 'tk-cast', said) : onCard(out, key, face({ ...who, size: 48, el: `card-cast-${key}` }), 'tk-face', said);
    }
    for (const [key, [role, team, state]] of Object.entries(HALF_CAST)) {
      const who = { role, team, state: o.states?.[key] ?? state };
      out = onCard(out, key, face({ ...who, size: 48, el: `card-face-${key}` }), 'tk-face', nameOf(who));
    }
    for (const key of ['KAN-159', 'KAN-153', 'KAN-154']) out = onCard(out, key, TICK, 'tk-face');
    return out;
  }

  // ---- Home behind a call: CallTry, also where the lock screen opens
  /** What a card says once its question is answered and the work goes on. */
  const AT_WORK = { 'KAN-211': 'Sent back twice', 'KAN-208': 'Step 4 of 6', 'KAN-207': 'Review round 1' };
  /** The board of CallTry with the ticket of the PM in Review. asks: the cards whose question waits. */
  function boardOf(asks) {
    const own = (c) => {
      if (asks.has(c.key)) return { ...c, why: 'waits', line: 'Waits for you' };
      if (AT_WORK[c.key]) return { ...c, why: 'running', line: AT_WORK[c.key] };
      return c.key === 'KAN-161' ? { ...c, why: 'idle' } : c;
    };
    const pm = whole('KAN-211', 'Note about hidden tickets', 'Frontend team', 'Waits for you', { why: 'waits' });
    return CALL_BOARD.map(([status, list, total]) => (status === 'review' ? [status, [pm, ...list].map(own), total + 1] : [status, list.map(own), total]));
  }
  const upright = (box) => box.W < 1340;

  /** Your turn with how many wait for an answer. */
  const yourTurn = (n) => ({ opts: { your_turn: { tone: 'cream', body: `${D.n(String(n), 'questions.length')}${D.b(n ? 'waiting for your answer' : 'Nothing waits for you', '', ' b-25 low')}` } } });
  /** Where the parts of a call stand: CallTry at 1600×1000, moved with the window; an upright screen stacks them. */
  function places(box) {
    if (upright(box)) {
      const rowX = Math.round((box.W - 4 * 136) / 2);
      return { caller: [20, box.H - 1240], card: [Math.round((box.W - 620) / 2), box.H - 780], foot: 386, row: [rowX, box.H - 370], take: [rowX, box.H - 150], line: [Math.round((box.W - 560) / 2), box.head - 126], list: [Math.round((box.W - 640) / 2), box.H - 1140] };
    }
    const dx = Math.round((box.W - 1600) / 2), dy = box.H - 1000;
    return { caller: [70 + dx, 330 + dy], card: [520 + dx, 420 + dy], foot: 210, row: [1172 + dx, 664 + dy], take: [520 + dx, 806 + dy], line: [520 + dx, 60], list: [520 + dx, 300 + Math.max(dy, -200)] };
  }

  return { CALL_BOARD, boardOf, places, upright, yourTurn, half, whole, castOn, figure, face, letter, ask, waiter, more, toast, onCard, moving, CALLS, LONG_TEXT, ROLES, STATE_WORDS, FRAMES, nameOf };
})();
window.CAST = CAST;
