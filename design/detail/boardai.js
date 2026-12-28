// The parts that only the pages of Board AI have, as functions that return HTML. Everything else is in parts.js.
'use strict';
const AI = (() => {
  const { esc, icon, btn, link, at, look } = P;
  const STILLS = '../images/home/art/';
  /** Whose face it is: the class that gives the circle its colour, and the still. */
  const FACES = { board: ['is-ai-self', 'boardai_work'], frontend: ['is-frontend', 'lead_work_fe'], backend: ['is-backend', 'lead_work_be'], docs: ['is-docs', 'lead_work_do'], outside: ['is-outside', 'guest_work_ex'] };
  const TEAM = { board: 'Board AI', frontend: 'Frontend team', backend: 'Backend team', docs: 'Docs team', outside: 'Your Claude Code' };
  const still = (name, o = {}) => `<img class="${o.cls ?? 'ai-figure'}" src="${STILLS}${name}.webp" alt=""${o.v ? ` data-v="${o.v}"` : ''}>`;
  const face = (who = 'board') => `<span class="ai-face ${FACES[who][0]}" data-v="Face of an AI" aria-hidden="true">${still(FACES[who][1], { cls: 'ai-face-img' })}</span>`;
  const plan = (o = {}) => `<span class="ai-plan" data-v="Uses your Claude plan"${o.el ? ` data-el="${o.el}"` : ''}>Uses your Claude plan</span>`;
  const key = (id, f = 'ticket.id') => `<span class="ai-key" data-v="Ticket key" data-f="${f}">${id}</span>`;

  // ---- the head: four tabs, what the page is, and the character in its sky
  const TABS = [['desk', 'Today', 'desk.page.normal'], ['log', 'Log', 'log.page.normal'], ['requests', 'Standing requests', 'requests.list.normal'], ['aisettings', 'Settings', 'aisettings.page.normal']];
  const nav = (here, after = '') => `<nav class="ai-nav" aria-label="Board AI">${TABS.map(([id, text, to]) => (id === here ? `<span class="is-here" aria-current="page" data-v="Tab, open">${text}</span>` : link(text, { v: 'Tab', to }))).join('')}${after}</nav>`;
  const RINGS = [[58, 1, '14 10'], [82, 2, '20 13'], [108, 3, '26 15'], [138, 4, '30 18'], [172, 5, '34 21']];
  const sky = (desk) => `<svg viewBox="0 0 440 440" aria-hidden="true">${RINGS.map(([r, n, dash]) => `<circle class="ring-${n}" cx="220" cy="190" r="${r}" stroke-width="7" stroke-dasharray="${dash}" stroke-linecap="round"/>`).join('')}<circle class="ring-star" cx="220" cy="190" r="42"/><circle class="ring-moon" cx="220" cy="${desk ? 262 : 232}" r="${desk ? 92 : 60}"/></svg>`;
  /** o: {tab, desk, date, news: the date line says what just happened, lines or title, sub, figure, after, focusTitle} */
  const head = (o) => `<header class="ai-head${o.desk ? ' is-desk' : ''}" data-el="head" data-v="Head of the page">${o.tab ? nav(o.tab, o.after) : ''}<div class="ai-words">${o.date ? `<p class="ai-date"${o.news ? ' role="status" data-el="note"' : ''} data-v="Head, date" data-f="project.name, day.at, day.next_look, day.next_full">${esc(o.date)}</p>` : ''}<h1 class="ai-title" data-el="title" data-v="Head, title"${o.focusTitle ? ' tabindex="-1" data-focus' : ''}${o.lines ? ' data-f="day.text"' : ''}>${o.lines ? o.lines.map(([text, tone]) => `<span${tone ? ` class="is-${tone}"` : ''}>${esc(text)}</span>`).join('') : esc(o.title)}</h1>${o.sub ? `<p class="ai-sub" data-v="Head, sentence"${o.subF ? ` data-f="${o.subF}"` : ''}>${esc(o.sub)}</p>` : ''}</div><div class="ai-scene" aria-hidden="true">${sky(o.desk)}${still(`boardai_${o.figure ?? 'work'}`, { cls: 'ai-hero', v: 'Character' })}</div></header>`;

  // ---- the page
  /** o: {head, band, under, over, cls}. `band` goes across under the head, `under` across the bottom, `over` lies on the page. */
  /** Keeps each ticket key in a text on one line; a key in an attribute or a text field stays as it is. */
  const keepKeys = (html) => html.split(/(<textarea[\s\S]*?<\/textarea>|<[^>]*>)/).map((part) => (part.startsWith('<') ? part : part.replace(/KAN-\d+/g, '<span class="ai-one">$&</span>'))).join('');
  const page = (left, right, o = {}) => keepKeys(`<div class="home is-ai${o.cls ? ` ${o.cls}` : ''}" data-el="page" data-v="Page of Board AI">${o.head ?? ''}${o.band ?? ''}<div class="home-cols"><div class="home-main" data-el="main" data-v="Page, left column">${left}</div>${right === null ? '' : `<div class="home-side" data-el="side" data-v="Page, right column">${right}</div>`}</div>${o.under ?? ''}${o.over ?? ''}</div>`);
  const TONES = { need: 'needs your yes', done: 'done', says: 'what an AI says', plan: 'asks about the plan or the log', night: 'never', white: 'plain', bad: 'broken' };
  /** A card. The coloured ones keep their colours in the dark look, and so does what lies on them (.is-paper). */
  const card = (tone, html, o = {}) => `<section class="ai-card is-${tone}${['need', 'done', 'says', 'plan'].includes(tone) ? ' is-paper' : ''}${o.cls ? ` ${o.cls}` : ''}"${at({ v: `Card, ${TONES[tone]}`, el: o.el, label: o.label })}>${html}</section>`;
  const top = (text, count, o = {}) => `<div class="ai-top"><h2 class="home-h2"${o.focusTitle ? ' tabindex="-1" data-focus' : ''} data-v="Heading of a part">${esc(text)}</h2>${count === undefined ? '' : `<span class="ai-count" data-el="${o.el ?? 'count'}" data-v="Number beside a heading"${o.f ? ` data-f="${o.f}"` : ''}>${count}</span>`}${o.after ?? ''}</div>`;
  const rows = (list, o = {}) => `<ul class="ai-rows"${at({ el: o.el, label: o.label })}>${list.join('')}</ul>`;
  const lock = (text = 'Always asks you') => `<span class="ai-lock">${icon('lock', 14)}${text}</span>`;
  /** old → new of one field. */
  const change = (field, from, to) => `<span class="ai-change" data-v="Change" data-f="change.field, change.old, change.new"><span>${esc(field)}</span><span class="ai-old" data-v="Change, old value" data-f="change.old">${esc(from)}</span><span class="sr">becomes</span>${icon('arrow', 14)}<span class="ai-new" data-v="Change, new value" data-f="change.new">${esc(to)}</span></span>`;
  const mark = (state) => (state === 'work' ? '<span class="ai-tick is-work"><span class="spin" data-el="spin"></span></span>' : `<span class="ai-tick${state ? ` is-${state}` : ''}" data-v="Mark, ${{ bad: 'failed', off: 'off' }[state] ?? 'done'}">${icon({ bad: 'close', off: 'minus' }[state] ?? 'check', 14)}</span>`);

  const forever = (s) => (s.always ? link('Yes, and always do this', { to: s.alwaysTo, why: s.off, look: s.alwaysLook }) : lock());
  /** A row that asks. s: {title, about, why, field, from, to or change: html, always, yes, yesTo, no, noTo, openTo, busy, said: who answered it meanwhile, look, focus, focusNo, note, el, lang} */
  const ask = (s) => `<li class="ai-row is-ask${look(s)}"${at({ v: 'Suggestion', el: s.el })}${s.lang ? ` lang="${s.lang}"` : ''}><div class="grow"><h3 class="ai-ask" data-v="Suggestion, question" data-f="needs_yes.items[].kind, needs_yes.items[].ticket_id">${esc(s.title)}</h3><p class="ai-small ai-name" data-v="Suggestion, ticket" data-f="ticket.title">${esc(s.about)}</p><p data-v="Suggestion, reason" data-f="needs_yes.items[].reason">${esc(s.why)} ${s.said ? '' : link('Why?', { to: s.openTo, label: `Why: ${s.title}` })}</p><div class="ai-more">${s.change ?? change(s.field, s.from, s.to)}${s.said ? `<span class="ai-name" role="status" data-el="note" data-v="Changed just now" data-f="decided_by, decided_at, state">${esc(s.said)}</span>` : ''}${s.said || s.plain ? '' : forever(s)}${s.plan && !s.said ? plan() : ''}</div>${s.note ?? ''}</div>${s.said ? '' : `<div class="ai-acts">${btn(s.yes ?? 'Yes', { primary: true, to: s.yesTo, why: (s.reads ? '' : s.off ?? s.offYes) ?? (s.noBusy ? 'Wait a moment' : ''), busy: s.busy, focus: s.focus, look: s.yesLook, el: s.focus || s.yesLook || s.first ? 'yes' : '', label: `${s.yes ?? 'Yes'}: ${s.title}` })}${btn(s.no ?? 'No', { to: s.noTo, why: s.off ?? (s.busy || s.noBusy ? 'Wait a moment' : ''), busy: s.noBusy, focus: s.focusNo, label: `${s.no ?? 'No'}: ${s.title}` })}</div>`}</li>`;
  /** A row that says what was done. d: {what, id, why, state, act, to, look, focus, off, line, after: html behind the line, el} */
  const done = (d) => `<li class="ai-row"${at({ v: 'Done row', el: d.el })}${d.lang ? ` lang="${d.lang}"` : ''}>${mark(d.state)}<div class="grow"><p class="ai-name" data-v="Done row, what" data-f="done.items[].kind, done.items[].change">${esc(d.what)}</p><p class="ai-small" data-v="Done row, ticket and reason" data-f="done.items[].ticket_id, done.items[].reason">${key(d.id, 'done.items[].ticket_id')} ${esc(d.why)}</p>${d.line ? `<p class="ai-small ai-name" role="status" data-el="line" data-v="Done row, what Undo did" data-f="done.items[].state, done.items[].change, done.items[].undone_at">${esc(d.line)}${d.after ?? ''}</p>` : ''}</div>${d.act === null ? '' : btn(d.act ?? 'Undo', { icon: d.busy ? '' : 'undo', busy: d.busy, to: d.to, why: d.off, look: d.look, focus: d.focus, el: d.look || d.first ? 'undo' : '', label: `${d.act ?? 'Undo'}: ${d.what}, ${d.id}` })}</li>`;
  const team = (who, when, id, words, o = {}) => `<li class="ai-say"${at({ el: o.el })}>${face(who)}<div class="grow"><p class="ai-name" data-v="Answer of a team, who" data-f="teams[].team, teams[].at, teams[].ticket_id">${TEAM[who]}, ${when}, ${key(id, 'teams[].ticket_id')}</p><p data-v="Answer of a team, words" data-f="teams[].answer"${o.lang ? ` lang="${o.lang}"` : ''}>${esc(words)}</p>${o.more ?? ''}</div></li>`;
  /** What somebody said, as a bubble. */
  const say = (who, when, words, o = {}) => `<li class="ai-say"${at({ el: o.el })}>${face(who)}<div class="grow"><p><span class="ai-name" data-v="Answer of a team, who" data-f="board_checkin.team">${TEAM[who]}</span> <span class="muted" data-f="board_checkin.answered_at">${when}</span></p><p class="ai-bubble is-${who}" data-v="Bubble" data-f="board_checkin.answer"${o.lang ? ` lang="${o.lang}"` : ''}>${esc(words)}</p>${o.more ?? ''}</div></li>`;
  /** A line that says what just happened, without a colour. role alert when it went wrong. */
  const word = (text, o = {}) => `<p class="ai-small ai-name" role="${o.bad ? 'alert' : 'status'}" data-el="${o.el ?? 'line'}" data-v="${o.bad ? 'Line, what went wrong' : 'Line, what happened'}">${esc(text)}</p>`;
  /** A small card with a face: how something ended. */
  const end = (tone, who, title, body, o = {}) => card(tone, `<div class="ai-say">${o.mark ?? face(who)}<div class="grow"><h3 class="home-h3"${o.focus ? ' tabindex="-1" data-focus' : ''} data-v="Heading of a card">${esc(title)}</h3>${body}</div></div>`, { el: o.el ?? 'end' });
  /** The field at the bottom. o: {value, to, why, focus, look} */
  const askBar = (o = {}) => `<div class="ai-bar" data-el="bar" data-v="Ask Board AI"><label class="home-h3" for="ai-ask">Ask Board AI</label><div class="ai-askbox">${face()}<input id="ai-ask" class="field${look(o)}" data-v="Field" data-f="text" placeholder="What should I do first today?" value="${esc(o.value ?? '')}"${o.why ? ' readonly' : ''}${o.focus ? ' data-focus' : ''}>${btn('Ask', { primary: true, to: o.value ? o.to : '', why: o.why ?? (o.value ? '' : 'Write a question first'), busy: o.busy, el: 'ask' })}</div></div>`;
  /** A line about the whole page, under its head. */
  const line = (text, tone, after = '', o = {}) => P.note(text, tone, { el: 'note', after, ...o });
  const changedNow = (text, from) => `<p class="ai-small ai-name" role="status" data-el="note" data-v="Changed just now" data-f="${from}">${esc(text)} · Changed just now</p>`;
  const facts = (list, o = {}) => `<dl class="ai-facts"${at({ el: o.el })}>${list.map(([k, v, f]) => `<div><dt data-v="Fact, name">${esc(k)}</dt><dd data-v="Fact, value"${f ? ` data-f="${f}"` : ''}>${v}</dd></div>`).join('')}</dl>`;

  // ---- controls of the settings
  const toggle = (on, label, o = {}) => `<button type="button" role="switch" aria-checked="${on}" class="ai-switch${look(o)}"${at({ v: 'Switch', label, ...o })}><i><b></b></i></button>`;
  const MAY = ['Does it', 'Asks me', 'Leaves it'];
  /** The three choices. o: {names, never: the index that cannot be chosen, why, off, to: [..], focus, look, on} */
  const seg = (label, chosen, o = {}) => `<div class="ai-seg" role="radiogroup" aria-label="${esc(label)}" data-v="Three choices">${(o.names ?? MAY).map((name, i) => {
    const off = o.off || (o.never === i ? o.why : '');
    const hot = o.hot === i;
    return `<button type="button" role="radio" aria-checked="${i === chosen}" class="ai-opt${hot ? look(o) : ''}"${at({ v: 'A choice of three', to: off ? '' : o.to?.[i], why: off, focus: hot && o.focus, el: o.el && hot ? o.el : '' })}>${o.never === i ? `${icon('lock', 13)}<span class="sr">${name}</span>` : name}</button>`;
  }).join('')}</div>`;
  /** One setting: words on the left, its control on the right. */
  const setting = (title, sub, control, o = {}) => `<li class="ai-row ai-set${o.wide ? ' is-wide' : ''}"${at({ v: 'Setting', el: o.el })}><div class="grow"><p class="ai-name" data-v="Setting, name">${esc(title)}</p>${sub ? `<p class="muted ai-small" data-v="Setting, what it does">${esc(sub)}</p>` : ''}${o.plan ? plan() : ''}${o.more ?? ''}</div>${control}</li>`;
  /** A button that opens a list; with `menu` the list is open. menu: [[text, to, chosen]] */
  /** Where the button of a list leads: open, it closes and what is set stays. */
  const pickTo = (o) => (o.menu && o.menu.find(([, , on]) => on)?.[1]) || o.to;
  const pick = (value, label, o = {}) => `<span class="ai-pick${o.up ? ' is-up' : ''}"><button type="button" class="btn ai-list${look(o)}" aria-haspopup="menu"${at({ v: 'List button', label: `${label}: ${value}`, open: Boolean(o.menu), to: pickTo(o), why: o.why, focus: o.focus && !o.menu, el: o.el, f: o.f })}><span>${esc(value)}</span>${icon('down', 14)}</button>${o.menu ? `<div class="pop menu" role="menu" data-el="menu" data-v="List that opens">${o.menu.map(([text, to, on, why], i) => `<button type="button" role="menuitemradio" aria-checked="${Boolean(on)}"${at({ to, focus: i === 0, why })}>${esc(text)}${on ? icon('check', 14) : ''}${why ? `<small>${esc(why)}</small>` : ''}</button>`).join('')}</div>` : ''}</span>`;

  /** The panel Board health as it is in the app, where C1 to C3 put their parts until C5. o: {tab: needs, snoozed or dismissed, counts, said, running, off, open: the settings are open, to: where “Settings” leads, focus} */
  const PANEL_TABS = [['needs', 'Needs action'], ['snoozed', 'Snoozed'], ['dismissed', 'Dismissed']];
  const panel = (html, o = {}) => `<div class="window ai-health" data-el="page" data-v="Panel Board health"><header class="ai-health-head">${face()}<div class="grow"><h1 class="home-h3">Board health</h1><p class="muted ai-small" data-f="rounds[0].ended_at">${esc(o.said ?? 'Updated 08:00 today · Board AI · Kanban Redesign')}</p></div><div class="row">${PANEL_TABS.map(([id, text], i) => `<button type="button" class="btn btn-sm${id === (o.tab ?? 'needs') ? ' is-here' : ''}"${id === (o.tab ?? 'needs') ? ' aria-current="true"' : ''}${at({ v: 'Tab of the panel' })}>${text} ${(o.counts ?? [4, 1, 2])[i]}</button>`).join('')}${btn(o.running ? 'Checking the board' : 'Check the board now', { sm: true, busy: o.running, why: o.off, to: o.running ? '' : 'desk.panel.running', focus: o.checkFocus, el: 'check' })}${btn('Settings', { sm: true, open: Boolean(o.open), to: o.to ?? 'desk.panel.settings', focus: o.focus, el: 'gear' })}${btn('Close', { sm: true })}</div></header><div class="home is-ai ai-in-panel">${html}</div></div>`;

  /** The page of the AI team as it is in the app, where the log stands until C5: its tabs, and “Log” as the last one. */
  const TEAM_TABS = ['Now', 'Flow', 'Run history', 'You stepped in', 'Health', 'Resources', 'Memory', 'Log'];
  const teamPage = (html) => `<div class="window ai-health" data-el="frame" data-v="Page of the AI team"><header class="ai-health-head"><h1 class="home-h3">AI Team</h1><div class="row">${TEAM_TABS.map((text) => `<button type="button" class="btn btn-sm${text === 'Log' ? ' is-here' : ''}"${text === 'Log' ? ' aria-current="true"' : ''}${at({ v: 'Tab of the panel' })}>${text}</button>`).join('')}</div></header>${html}</div>`;

  /** “Really empty old texts?”: the same window in the log and in Settings. o: {days, first: the day of the first text, old: how many are older already, instead: the days so far, no, yes: the states} */
  const askEmpty = (o = {}) => {
    const days = o.days ?? 90;
    const what = o.old
      ? `<p><b data-f="would_empty">${o.old} entries are older than ${days} days.</b> Their text is emptied tonight and cannot come back.</p>`
      : `<p>No text is older than ${days} days now, so nothing is emptied today. The first is emptied on <span data-f="first_at">${o.first ?? '30 December'}</span>. This cannot be undone.</p>`;
    return P.dialog(o.instead ? `Keep texts for ${days} days instead of ${o.instead}?` : `Empty old texts after ${days} days?`, `${what}<p>Who, what and when stay. Refusals keep their text for 365 days.</p>`, `${btn('Not now', { to: o.no, focus: true })}${btn(`Empty after ${days} days`, { primary: true, to: o.yes })}`);
  };

  /** A question that lies over the page. */
  const over = (title, body, buttons) => P.dialog(title, body, buttons);
  return { still, face, plan, key, nav, head, page, card, top, rows, lock, change, mark, ask, done, team, askBar, say, word, end, line, changedNow, facts, toggle, seg, setting, pick, over, panel, teamPage, askEmpty, TEAM, TABS };
})();
