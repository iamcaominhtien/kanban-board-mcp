// What happens to each question of a call, once, for the call on Home (call.html) and the window over another app
// (corner.html). The table in call.md, "What a click does to each question", says the same in words; flow.test.mjs
// checks both. Nothing here draws: a page shows the moment it is given.
//
// A moment is { front, row, lines, later }:
//   front  the one in front, or null
//   row    those who wait beside it, in the server's order
//   lines  those answered, the newest first: { q, a (which option, or what was typed), s (seconds left for Undo) }
//   later  those put off, in the server's order
// A question is a name of PEOPLE and is in one of these places only. In none of them it is over: sent for good, or read.
'use strict';
const FLOW = (() => {
  const { CALLS, ROLES, LONG_TEXT } = window.CAST;
  const [PM, SEC, REV, CC] = CALLS;
  const ASKED = 'What should the guide call the filter bar?';
  const FOUR = [...PM.options, ['Take the note out', 'A filter then hides tickets without a word.'], ['Ask the owner', 'The release waits a day.']];
  /** Five more who ask, for eight at once. */
  const MORE = ['rev', 'qa', 'dev', 'doc', 'ba'].map((role, i) => {
    const team = i % 2 ? 'Backend team' : 'Frontend team';
    const name = ROLES[role][1];
    return { id: `q${i}`, role, team, who: `${name}, ${team}`, tag: `KAN-${212 + i} waits`, sub: `KAN-${212 + i}, A setting with a new name`, said: `${name}: Keep it`, text: 'Keep the old name of the setting for one more version?', options: [['Keep it', 'Suggested. Nothing breaks.'], ['Rename now', 'Old settings are read once more.']] };
  });
  /** Everyone who can call, in the server's order: the PM, who holds up the release, first and what is only news last. */
  const PEOPLE = {
    pm: PM,
    pm_long: { ...PM, text: LONG_TEXT, long: true },
    pm_vi: { ...PM, text: 'Giữ liên kết cũ thêm một phiên bản?', options: [['Giữ thêm một bản', 'Gợi ý. Người dùng cũ không bị đứt liên kết.'], ['Đổi ngay', 'Ai có liên kết cũ sẽ thấy trang trống.']] },
    pm_four: { ...PM, options: FOUR },
    pm_none: { ...PM, options: FOUR.map(([name, cost]) => [name, cost.replace('Suggested. ', '')]), none: true },
    pm_type: { ...PM, text: ASKED, options: null, none: true },
    sec: SEC,
    rev: REV,
    ...Object.fromEntries(MORE.map((c) => [c.id, c])),
    cc: CC,
  };
  const ORDER = Object.keys(PEOPLE);
  const sorted = (list) => [...list].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
  const news = (q) => Boolean(PEOPLE[q].news);
  /** Whether "Take all" can answer it: it has a suggestion. */
  const suggested = (q) => !news(q) && !PEOPLE[q].none;
  const moment = (o = {}) => ({ front: o.front ?? null, row: sorted(o.row ?? []), lines: o.lines ?? [], later: sorted(o.later ?? []) });

  /** The words of an answer: of the option chosen, or what was typed. */
  const words = ({ q, a }) => (typeof a === 'string' ? a : PEOPLE[q].options[a][0]);
  /** What was said, as its line writes it: "Security, Backend: Only known ones". */
  const said = (line) => `${PEOPLE[line.q].said.split(': ')[0]}: ${words(line)}`;

  // ---- what a click, or a clock, does
  /** The next one steps forward when nobody is in front: the first of the row; news only when no question waits. */
  const next = (m) => (m.front || !m.row.length ? m : moment({ ...m, front: m.row[0], row: m.row.slice(1) }));
  /** The one in front is answered: its answer is being sent, for 10 s. News is only read and is over. */
  const answer = (m, a) => moment({ ...m, front: null, lines: news(m.front) ? m.lines : [{ q: m.front, a, s: 10 }, ...m.lines] });
  /** "Later": the one in front is put off. */
  const putOff = (m) => moment({ ...m, front: null, later: [...m.later, m.front] });
  /** One of the row, or of the list of all, comes forward; the one in front goes to the row. */
  const bring = (m, q) => moment({ ...m, front: q, row: [...m.row.filter((x) => x !== q), ...(m.front ? [m.front] : [])] });
  /** Undo of one answer: that question is back, in front when nobody is there, else in the row. The others stay sent. */
  function undo(m, q) {
    const lines = m.lines.filter((l) => l.q !== q);
    return m.front ? moment({ ...m, lines, row: [...m.row, q] }) : moment({ ...m, lines, front: q });
  }
  /** Those whose suggestion "Take all" sends: in front and in the row, never news, never one put off. */
  const taken = (m) => sorted([...(m.front ? [m.front] : []), ...m.row].filter(suggested));
  /** "Send all": every suggestion is being sent. One without a suggestion stays where it is. */
  function takeAll(m) {
    const all = taken(m);
    const front = all.includes(m.front) ? null : m.front;
    return moment({ ...m, front, row: m.row.filter((q) => !all.includes(q)), lines: [...all.map((q) => ({ q, a: 0, s: 10 })), ...m.lines] });
  }
  /** "Show again", or the 10 min of Later while somebody is in front: those put off wait in the row again. */
  const again = (m) => next(moment({ ...m, row: [...m.row, ...m.later], later: [] }));
  /** Answered by somebody else, by the clock, or withdrawn: it is over, wherever it was. */
  const over = (m, q) => moment({ front: m.front === q ? null : m.front, row: m.row.filter((x) => x !== q), lines: m.lines.filter((l) => l.q !== q), later: m.later.filter((x) => x !== q) });

  /** How many questions wait for an answer: in front, in the row and put off, without news. */
  const waiting = (m) => [m.front, ...m.row, ...m.later].filter((q) => q && !news(q)).length;
  /** Two moments are the same when each question is in the same place; how many seconds are left does not matter. */
  const same = (a, b) => JSON.stringify([a.front, a.row, a.lines.map((l) => l.q), a.later]) === JSON.stringify([b.front, b.row, b.lines.map((l) => l.q), b.later]);

  // ---- how a control carries the moment it leads to (data-pick), and the seconds of the lines
  const left = new Map(); // question → ms left for its Undo, while the page is played
  const write = (m) => JSON.stringify(m);
  /** The first of these states that the state `id` has a move to in states.json. */
  const first = (id, list) => list.find((to) => window.STATES.find((r) => r.id === id)?.moves.some((m) => m.to === to));
  /** Gives the control named `el` of `html` the state it leads to, the first of `states` it can, and the moment `n` that state is drawn from. */
  function lead(html, id, el, [n, states]) {
    const to = first(id, states);
    if (!to) return html;
    return html.replace(new RegExp(`data-el="${el}"(?: data-v="[^"]*")?(?: data-f="[^"]*")?(?: data-to="[^"]*")?`), (found) => `${found.replace(/ data-to="[^"]*"/, '')} data-to="${to}" data-pick="${P.esc(write(n))}"`);
  }
  /** Where the clock of the state `id` leads: read by player.js. */
  const then = (id, [n, states]) => `<i hidden data-then="${first(id, states) ?? ''}" data-pick="${P.esc(write(n))}"></i>`;
  // ---- nobody answers a question that has only just come
  let caller = null; // who is in front in the moment that was read last
  let stood = null; // whose card stood on the stage when it was looked at last; null before the first look
  let opens = 0; // from when on that card takes a click
  /** Whether the card on the stage takes a click: not while it moves, nor for 400 ms after another question came in front. */
  function takes() {
    const now = performance.now();
    // what stands on the stage is on its way out: a click on its card would count on the card that comes
    if (KB.leaving()) return false;
    const card = document.querySelector('.stage .ask');
    const who = card ? caller ?? 'offer' : '';
    if (stood !== null && who !== stood) opens = Infinity;
    stood = who;
    const parts = card ? [card, card.closest('.corner-win')].filter(Boolean) : [];
    // it comes, it goes, or it has gone and the next one is not drawn yet
    if (parts.some((part) => Number(getComputedStyle(part).opacity) < 1 || part.getAnimations().some((a) => a.playState === 'running' && a.id !== 'clicks'))) return false;
    if (opens === Infinity) opens = now + 400 / KB.state.rate;
    return now >= opens;
  }
  /** Drops a click on the card that comes too early, by pointer or key. Undo, the row, Take all and the tab take every click. */
  function guard() {
    document.addEventListener('click', (e) => {
      if (!e.target.closest('.stage .ask') || takes()) return;
      e.stopPropagation();
      e.preventDefault();
    }, true);
  }
  /**
   * The moment a click led to, or `usual` when the state is opened by itself. Lines whose 10 s are over are gone. While an
   * answer is on its way to the board the moment also has `say`, the one that was chosen.
   */
  function read(usual) {
    const m = seen(usual);
    caller = m.front;
    return m;
  }
  function seen(usual) {
    const pick = KB.picked();
    if (!pick) { left.clear(); return moment(usual); }
    const m = JSON.parse(pick);
    for (const q of [...left.keys()]) if (!m.lines.some((l) => l.q === q)) left.delete(q);
    for (const l of m.lines) if (!left.has(l.q)) left.set(l.q, l.s * 1000);
    return { ...moment({ ...m, lines: m.lines.map((l) => ({ ...l, s: Math.ceil(left.get(l.q) / 1000) })).filter((l) => l.s > 0) }), say: m.say };
  }
  /**
   * Counts the lines on the stage down, at the speed of the bar, and calls `gone` with each line that is over. A state
   * whose last line ended before it was drawn says so with `data-over`, and is over too.
   * Only while the page is played: a state opened by itself stands still. The guard of the card starts with it.
   */
  function clock(gone) {
    if (new URLSearchParams(location.search).get('still') === '1') return;
    guard();
    let before = performance.now();
    const tick = () => {
      const now = performance.now();
      const passed = (now - before) * KB.state.rate;
      before = now;
      takes();
      for (const [q, ms] of left) {
        left.set(q, Math.max(0, ms - passed));
        const line = document.querySelector(`.stage [data-line="${q}"]`);
        if (!line) continue;
        const count = line.querySelector('[data-count]');
        if (count) count.textContent = String(Math.ceil(left.get(q) / 1000));
        if (left.get(q) === 0) gone(line, q);
      }
      const ended = document.querySelector('.stage [data-over]');
      if (ended) { ended.removeAttribute('data-over'); KB.over(); }
      requestAnimationFrame(tick);
    };
    tick();
  }
  return { PEOPLE, moment, words, said, news, suggested, next, answer, putOff, bring, undo, taken, takeAll, again, over, waiting, same, write, lead, then, read, clock };
})();
window.FLOW = FLOW;
