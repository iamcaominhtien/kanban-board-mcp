// The parts of the team's screens as functions that return HTML. A part is drawn here once and used by every page.
// Attributes a builder and check.mjs read:
//   data-el   the name a move uses for the element          data-v  the name of its row in the value table
//   data-f    the field of the data its text comes from     data-to the state a click leads to
'use strict';
const P = (() => {
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  // the icon shapes are those of ui/src/components/ui/LineIcon.tsx
  const SHAPES = {
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    warning: '<path d="M12 4l9 16H3L12 4zM12 10v4M12 17v.5"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    play: '<path d="M8 5.5v13l10-6.5z" fill="currentColor"/>',
    stop: '<rect x="6.5" y="6.5" width="11" height="11" rx="1.5"/>',
    pause: '<path d="M9 5v14M15 5v14"/>',
    undo: '<path d="M9 14L4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
    more: '<g fill="currentColor"><circle cx="6" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="18" cy="12" r="1.2"/></g>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4"/>',
    lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    minus: '<path d="M5 12h14"/>',
    // new: old → new on the pages of Board AI
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    down: '<path d="M6 9l6 6 6-6"/>',
    send: '<path d="M4 12l16-7-6 16-3-7z"/>',
    branch: '<circle cx="6" cy="6" r="2.5"/><circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="9" r="2.5"/><path d="M6 8.5v7M18 11.5c0 4-6 3-12 4.5"/>',
    // new: the ticket type "release" (A6 asks for a flag)
    flag: '<path d="M6 21V4M6 4.5h11l-2.5 4L17 12.5H6"/>',
    // the glyphs of an AI's avatar: AI_GLYPHS in ui/src/components/ai/aiUi.tsx
    asterisk: '<path d="M12 4v16M5 8l14 8M19 8L5 16" stroke-width="2.2"/>',
    terminal: '<path d="M5 7l5 5-5 5M12 17h7" stroke-width="2.2"/>',
  };
  const icon = (name, size = 13) =>
    `<svg class="i-${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SHAPES[name]}</svg>`;
  /** Attributes from {el, v, f, to, look, label, title, focus}. `look` is hover, pressed or focus. */
  const at = (o = {}) =>
    [
      o.el && `data-el="${o.el}"`, o.v && `data-v="${o.v}"`, o.f && `data-f="${o.f}"`, o.to && `data-to="${o.to}"`,
      o.label && `aria-label="${esc(o.label)}"`, o.title && `title="${esc(o.title)}"`, o.focus && 'data-focus',
      o.open !== undefined && `aria-expanded="${o.open}"`,
      o.why && `aria-disabled="true" title="${esc(o.why)}"`,
    ].filter(Boolean).map((s) => ` ${s}`).join('');
  const look = (o = {}) => (o.look ? ` is-${o.look}` : '');

  const btn = (text, o = {}) =>
    `<button type="button" class="btn${o.primary ? ' btn-primary' : ''}${o.sm ? ' btn-sm' : ''}${look(o)}"${at({ v: o.primary ? `Button, main${o.sm ? ', small' : ''}` : o.sm ? 'Button, small' : 'Button', ...o })}>${o.icon ? icon(o.icon) : ''}${o.busy ? '<span class="spin" data-el="spin"></span>' : ''}<span>${esc(text)}</span></button>`;
  const link = (text, o = {}) => `<button type="button" class="link${o.plain ? ' link-title' : ''}${look(o)}"${at({ v: o.plain ? 'Ticket title' : 'Link', ...o })}>${esc(text)}</button>`;
  const iconBtn = (name, label, o = {}) => `<button type="button" class="icon-btn${look(o)}"${at({ v: 'Icon button', label, ...o })}>${icon(name, 16)}</button>`;
  /** tone: ok, bad, warn, work, plain or nothing (grey). With `to` or `press` it is a button. */
  const chip = (text, tone, o = {}) => {
    const tag = o.to || o.press ? 'button type="button"' : 'span';
    return `<${tag} class="chip${tone ? ` chip-${tone}` : ''}${look(o)}"${at({ v: `Chip, ${{ ok: 'done', bad: 'failed', warn: 'needs you', work: 'at work', plain: 'plain' }[tone] ?? 'nothing yet'}`, ...o })}>${o.icon ? icon(o.icon, 11) : ''}${o.busy ? '<span class="spin" data-el="spin"></span>' : ''}<span>${esc(text)}</span></${tag.split(' ')[0]}>`;
  };
  const avatar = (who, o = {}) =>
    `<span class="avatar avatar-${who}${o.sm ? ' avatar-sm' : ''}" data-v="Avatar of an AI${o.sm ? ', small' : ''}" aria-hidden="true">${icon(who === 'outside' ? 'terminal' : 'asterisk', o.sm ? 13 : 16)}<b>${icon('asterisk', 11)}</b></span>`;
  const person = (letters) => `<span class="person" data-v="Avatar of a person" aria-hidden="true">${letters}</span>`;
  /** One line that says what happened. tone: bad, warn or nothing. */
  const note = (text, tone, o = {}) =>
    `<div class="note-line${tone ? ` note-${tone}` : ''}" role="${tone === 'bad' ? 'alert' : 'status'}"${at({ v: `Line, ${{ bad: 'failed', warn: 'needs you' }[tone] ?? 'plain'}`, el: 'note', ...o })}>${icon(o.icon ?? (tone ? 'warning' : 'clock'))}<span class="grow">${esc(text)}</span>${(o.after ?? '').replace('data-v="Link"', `data-v="Link in a line, ${{ bad: 'failed', warn: 'needs you' }[tone] ?? 'plain'}"`)}</div>`;
  const offline = (to) => note('Not connected. This is what the board last said, at 14:25.', 'warn', { after: '', to });
  const failed = (what, to) => note(`Couldn't load ${what}.`, 'bad', { after: link('Try again', { to, focus: true }) });
  const skeleton = (rows = 3) =>
    `<div class="stack" data-el="skeleton" aria-busy="true"><span class="sr">Loading</span>${['w-80', 'w-60', 'w-40'].slice(0, rows).map((w) => `<div class="skel ${w}" data-v="Loading bar"><i data-el="shimmer"></i></div>`).join('')}</div>`;
  const windowOf = (head, body, o = {}) =>
    `<div class="window${o.wide ? ' window-wide' : ''}${o.chat ? ' window-chat' : ''}" data-v="Window">${head}<div class="window-body" data-v="Window, inside">${body}</div></div>`;
  const ticketHead = (key, title) => `<header class="window-head"><span class="mono muted" data-f="ticket.id">${key}</span><h1 data-v="Title of a ticket" data-f="ticket.title">${esc(title)}</h1></header>`;
  const plainHead = (title, sub) => `<header class="window-head"><h1>${esc(title)}</h1>${sub ? `<span class="muted">${esc(sub)}</span>` : ''}</header>`;
  const dialog = (title, body, buttons, o = {}) =>
    `<div class="scrim" data-el="scrim"><div class="dialog" role="dialog" aria-modal="true" aria-label="${esc(title)}" data-el="dialog" data-v="Dialog"><h2>${esc(title)}</h2>${body}<div class="row-end">${buttons}</div></div></div>`;
  const output = (html, o = {}) => `<pre class="output" tabindex="0" aria-label="End of the output"${at({ v: 'Output', el: 'output', f: 'check.tail', ...o })}>${o.cut ? `<small>last ${o.cut} lines</small>` : ''}${html}</pre>`;

  /**
   * The question card. Used in the run panel, the comment thread, the ticket chat and Needs you.
   * o: {asker, team, when, level, text, ticket, options, mode, ...}
   */
  const ASKERS = {
    team: { name: 'PM, Frontend team', look: 'frontend' },
    security: { name: 'Security, Backend team', look: 'backend' },
    reviewer: { name: 'Reviewer, Frontend team', look: 'frontend' },
    outside: { name: 'Claude Code 2', look: 'outside' },
    board: { name: 'The board', look: 'board' },
  };
  const option = (q, x, o = {}) =>
    `<button type="button" class="option${o.chosen || x.chosen ? ' is-chosen' : ''}${look(x)}"${at({ v: 'Option', el: `option-${x.key}`, f: 'question.options[]', to: o.off ? '' : (x.to ?? q.to), why: o.off || x.off, focus: x.focus })}><span class="grow"><span class="option-name"><span data-v="Option, name" data-f="question.options[].label">${esc(x.label)}</span>${x.suggested ? chip('Suggested', 'ok', { f: 'question.options[].suggested' }) : ''}</span>${x.cost ? `<span class="option-cost" data-v="Option, cost" data-f="question.options[].cost">${esc(x.cost)}</span>` : ''}</span></button>`;
  const question = (q) => {
    const who = ASKERS[q.asker ?? 'team'];
    const level = q.level === 'can_wait' ? chip('Can wait', 'plain', { f: 'question.level' }) : chip('Stops the work', 'warn', { f: 'question.level' });
    return `<article class="question" data-el="card" data-v="Question card" aria-label="${esc(who.name)} asks">
      <div class="q-head">${avatar(who.look)}<div class="grow"><div class="q-who" data-v="Question, who" data-f="question.asker">${esc(who.name)}</div><div class="q-when" data-v="Question, when" data-f="question.ticket_id, question.asked_at">${esc(q.when ?? 'KAN-211 · asked at 14:18')}</div></div>${q.done ? '' : level}</div>
      <div class="q-text" data-v="Question, text" data-f="question.text"${q.lang ? ` lang="${q.lang}"` : ''}>${esc(q.text)}</div>
      ${q.body ?? ''}</article>`;
  };
  const options = (q, o = {}) => `<div class="q-options" data-el="options" data-v="Options">${q.options.map((x) => option(q, x, o)).join('')}</div>`;
  const own = (o = {}) =>
    `<div class="q-own" data-el="own"><div class="grow"><label class="label">${esc(o.label ?? 'Or answer in your own words')}<input class="field${look(o)}" data-v="Field" data-f="answer.text" placeholder="Type an answer…" value="${esc(o.value ?? '')}"${o.why ? ' readonly' : ''}${o.focus ? ' data-focus' : ''}></label></div>${btn('Send', { primary: true, el: 'send', to: o.value ? o.to : '', why: o.why ?? (o.value ? '' : 'Type an answer first') })}</div>`;
  const foot = (html) => `<div class="q-foot" data-el="foot" data-v="Question, last line">${html}</div>`;
  const later = (to) => link('Later, remind me in 10 min', { to });
  /** The last line of a card that goes on by itself. */
  const clock = (text = 'At 14:28 it goes on with the suggestion.') => `<span class="q-said">${icon('clock')}<span data-f="question.default_at">${text}</span></span>`;
  const waitsForYou = () => `${icon('pause')}<span data-f="question.default_at">It waits for your answer.</span>`;
  /** The answer that was chosen, with one line under it. o: {before, icon, lead, after} */
  const result = (q, label, line, o = {}) => question({ ...q, done: true, body: `${o.before ?? ''}<div class="q-sent" data-el="result" data-v="Answer that counts" data-f="question.answer">${icon(o.icon ?? 'check', 16)}<span class="grow">${o.lead ? `<span class="q-when">${o.lead}</span><br>` : ''}${esc(label)}</span>${o.after ?? ''}</div>${line ? foot(line) : ''}` });
  const RING = '<svg class="ring" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><circle cx="12" cy="12" r="9.5" opacity=".2"/><circle data-el="ring" cx="12" cy="12" r="9.5" pathLength="1" stroke-dasharray="1" transform="rotate(-90 12 12)"/></svg>';
  /** The ten seconds. mode: count, undoing or sent. */
  const tenLine = (label, mode, undoTo) => `<div class="q-sent" data-el="sent" data-v="Ten seconds">${mode === 'count' ? RING : mode === 'undoing' ? '<span class="spin" data-el="spin"></span>' : icon('check', 16)}<span class="grow"><span data-f="question.answer">${esc(label)}</span><br><span class="q-when" role="status" data-v="Ten seconds, line" data-f="question.undo_until">${mode === 'count' ? 'Sent in <span data-el="left">10</span> s' : mode === 'undoing' ? 'Taking it back' : 'Sent'}</span></span>${mode === 'count' ? btn('Undo', { icon: 'undo', el: 'undo', to: undoTo, focus: true }) : ''}</div>`;
  const ten = (q, label, mode, undoTo, line) => question({ ...q, done: true, body: `${tenLine(label, mode, undoTo)}${line ? foot(line) : ''}` });


  /** A card among the comments of a ticket. o: {key, title, look, who, at} */
  const thread = (card, o = {}) => windowOf(ticketHead(o.key ?? 'KAN-211', o.title ?? 'Say when a filter hides a new ticket'), `<h2 class="caps">Comments</h2><div class="comment">${avatar(o.look ?? 'frontend', { sm: true })}<div class="grow stack"><div class="comment-head"><b>${o.who ?? 'Frontend team'}</b><span class="badge">AI</span><span class="muted">${o.at ?? '14:18'}</span></div>${card}</div></div>`);

  /** The chip of a release: one of the states of the first table of #494. */
  const RELEASES = { draft: ['Draft', 'plain'], running: ['Running', 'work'], paused: ['Paused', 'warn'], ready: ['Ready', 'ok'], handed_over: ['Handed over', 'work'], released: ['Released', 'ok'], closed: ['Closed', ''] };
  const releaseChip = (state, o = {}) => chip(...RELEASES[state], { f: 'release.state', el: 'state', ...o });
  /** The chip of a ticket in a release: a state of the second table of #494, or a sub-line of one of them. */
  const TICKETS = {
    waiting: (t) => chip(t ?? 'Waiting', '', { icon: 'clock' }), at_work: (t) => chip(t ?? 'At work, try 1 of 3', 'work', { busy: true }), rests: () => chip('At work, try 1 of 3', 'work', { icon: 'pause' }), check_rests: () => chip('Checking', 'work', { icon: 'pause' }), joining: () => chip('Joining, you accepted it', 'work', { busy: true }), join_rests: () => chip('You accepted it', 'work', { icon: 'pause' }), not_in: () => chip('Not in it', '', { icon: 'minus' }), checking: (t) => chip(t ?? 'Checking', 'work', { busy: true }),
    in: (t) => chip(t ?? 'In', 'ok', { icon: 'check' }), set_aside: (t) => chip(t ?? 'Set aside, needs you', 'warn', { icon: 'warning' }), moved_out: () => chip('Moved out', '', { icon: 'minus' }),
  };
  const ticketChip = (state, text) => TICKETS[state](text);

  // ---- the team's own pages, drawn as the boards show them (.home gives them the board's colours)
  /** A board: `head` across it, a wide left column and the right column. `o.under` goes across the bottom. */
  const home = (left, right, o = {}) =>
    `<div class="home${o.one ? ' home-one' : ''}${o.night ? ' is-night' : ''}" data-el="page" data-v="Page of the team">${o.head ?? ''}<div class="home-cols"><div class="home-main" data-v="Page, left column">${left}</div>${right === null ? '' : `<div class="home-side" data-el="side" data-v="Page, right column">${right}</div>`}</div></div>${o.ask ?? ''}`;
  const label = (text) => `<h2 class="home-label" data-v="Label of a part of the page">${esc(text)}</h2>`;
  /** The three pages of a release, one link each; `at` is the page that is open. */
  const releaseNav = (here, o = {}) => `<nav class="rel-nav" aria-label="Pages of this release">${[['goal', 'Goal', 'goal.page.approved'], ['plan', 'Plan', 'plan.list.all_ready'], ['release', 'Release', 'releasepage.page.running']].map(([key, text, to]) => (key === here ? `<span class="is-here" aria-current="page" data-v="Page of a release, open">${text}</span>` : link(text, { to: o.off?.includes(key) ? '' : to, why: o.off?.includes(key) ? 'There is no plan yet' : '' }))).join('')}${o.off?.length ? '<span class="rel-why muted" data-v="Why a page is not open yet">No plan yet</span>' : ''}</nav>`;
  /** The six lines of “Before it goes out”. lines: [ok, text, what is missing]; k is what is ok. */
  const LINES = ['Tests, lint and build pass on the release branch', 'Every ticket is in, or moved out by you', 'One pass over the whole app, by QA and a User tester', 'Release notes are written', 'No open “must fix” from a Reviewer', 'You have seen the pictures'];
  /** What an open line says when a page gives no reason of its own. */
  const MISSING_YET = ['No check has run yet', 'No ticket has joined yet', 'Starts when all tickets are in', 'The writer drafts them as tickets join', 'Looked at once a ticket is in', 'Counts after the last pass'];
  const beforeList = (marks = {}, o = {}) => {
    const lines = LINES.map((text, i) => ({ text, ...(i < (o.ok ?? 0) ? { s: 'ok' } : { s: 'open' }), ...marks[i + 1] })).map((l, i) => (l.s === 'open' ? { why: MISSING_YET[i], ...l } : l));
    const count = lines.filter((l) => l.s === 'ok').length;
    return `<section class="stack" data-el="before" data-v="Before it goes out"><h2 class="home-h2" data-el="count" data-v="Before it goes out, head">Before it goes out, ${count} of 6</h2><ul class="golist">${lines.map((l, i) => `<li class="goline goline-${l.s}" data-el="line-${i + 1}" data-v="Line of the list, ${{ ok: 'done', bad: 'failed', work: 'at work', open: 'open' }[l.s]}" data-f="before-go.lines[].ok"><span class="gomark" aria-hidden="true">${l.s === 'ok' ? icon('check', 13) : l.s === 'bad' ? icon('close', 13) : l.s === 'work' ? '<span class="spin" data-el="spin"></span>' : ''}</span><span class="grow"><span data-v="Line of the list, words">${esc(l.text)}</span><span class="sr">${{ ok: ': done', bad: ': failed', work: ': at work', open: ': open' }[l.s]}</span>${l.why ? `<span class="goline-why" data-v="Line of the list, what is missing" data-f="before-go.lines[].text">${esc(l.why)}</span>` : ''}${l.more ?? ''}</span></li>`).join('')}</ul></section>`;
  };
  /** Go and Not yet, with the line that says why or what Go does. */
  const goBar = (o = {}) =>
    `<div class="gobar" data-el="gobar" data-v="Go and Not yet"><div class="row">${`<span class="grow gobar-go" data-el="go">${btn(o.text ?? 'Go, release 5.12', { primary: true, v: 'Button, big', to: o.why ? '' : o.to ?? '', why: o.why, busy: o.busy, focus: o.focus })}</span>`}${btn('Not yet', { v: 'Button, big second', to: o.notYet ?? '', why: o.notYetWhy })}</div><p class="gobar-why" data-v="Line under Go" data-f="release.handover, release.branch, project.base_branch">${esc(o.line ?? 'Go opens when the list above is ticked. It pushes release/5.12 and opens a pull request to main. Until that is merged, main does not change.')}</p></div>`;
  /** “Chosen for you”: choices: {text, on, to, look, focus}. */
  const chosen = (choices, o = {}) =>
    `<section class="stack" data-el="chosen" data-v="Chosen for you"><h2 class="home-h3">Chosen for you, easy to change</h2>${choices.length ? `<ul class="chosen">${choices.map((c) => `<li class="choice" data-v="A choice"><span class="grow"><span class="choice-text" data-v="A choice, words" data-f="ai_question.answer">${esc(c.text)}</span><span class="choice-on" data-v="A choice, tickets" data-f="ai_question.ticket_id, ticket.blocked_by">${esc(c.on)}</span></span>${o.fixed ? '' : link('Change', { to: o.why ? '' : c.to, why: o.why, look: c.look, focus: c.focus, label: `Change: ${c.text}` })}</li>`).join('')}</ul>` : '<p class="muted">Nothing was chosen for you.</p>'}</section>`;
  /** The demo pictures. shots: {name, seen, missing, to, look, focus, el}. The app draws the picture itself; the page a plain stand-in. A ticket without one has no button: there is nothing to open. */
  const pictures = (shots, o = {}) =>
    `<section class="stack" data-el="pictures" data-v="Pictures for the demo"><h2 class="home-h3">${esc(o.title ?? 'Pictures for the demo')}</h2>${shots.length ? '' : '<p class="muted">No picture yet. The first comes when a ticket joins.</p>'}<div class="shots">${shots.map((s) => (s.missing ? `<div class="shot is-missing" data-v="Picture, none" data-f="ticket.title"><span>${esc(`No picture: ${s.name}`)}</span></div>` : `<button type="button" class="shot${s.seen ? ' is-seen' : ''}${look(s)}"${at({ v: 'Picture', el: s.el, to: s.to, focus: s.focus, f: 'test_case.proof_file, ticket.title' })}><span>${esc(`Picture: ${s.name}`)}</span>${s.seen ? `<span class="shot-seen">${icon('check', 11)}Opened</span>` : ''}</button>`)).join('')}</div>${o.after ?? ''}</section>`;
  const SHOTS = ['the board after a reload', 'the same link at a colleague’s', '“1 filter no longer exists”'];
  /** Before the last pass: what the teams of the joined tickets took, three at most. o: the first one’s {to, focus, look} */
  const earlyPictures = (o = {}, n = 3) => pictures(SHOTS.slice(0, n).map((name, i) => ({ name, ...(i ? {} : { el: 'shot-1', ...o }) })), { after: '<p class="muted">The last pass takes them again.</p>' });
  /** One bar of the usage of a Claude account. */
  const usage = (used, keep, o = {}) => {
    const none = used === null;
    return `<div class="usage" data-el="${o.el ?? 'usage'}" data-v="Usage bar"><div class="usage-bar" role="img" aria-label="${none ? 'No reading' : `${used}% used, the team stops above ${100 - keep}%`}"><i class="usage-used" data-el="${o.el ?? 'usage'}-used" style="width: ${none ? 0 : used}%" data-v="Usage bar, used"></i><i class="usage-kept" style="width: ${keep}%" data-v="Usage bar, kept for you"></i></div><p class="usage-words" data-v="Usage bar, words" data-f="ai.usage.used, ai_account_state.keep_five_hour">${none ? 'No reading' : `${used}% used ${o.of ?? 'now'}`} · ${keep}% kept for you · the team stops above ${100 - keep}%</p></div>`;
  };
  /** The morning note. blocks: {head, joined, next, needs, chose} */
  const morning = (blocks, o = {}) =>
    `<${o.to ? 'button type="button"' : 'div'} class="morning${look(o)}"${at({ v: 'Morning note', el: 'morning', to: o.to, focus: o.focus })}>${blocks.map((b) => `<span class="morning-block"${b.lang ? ` lang="${b.lang}"` : ''}><span class="morning-head" data-v="Morning note, head" data-f="notification.created_at, team.name">${esc(b.head)}</span><span data-v="Morning note, line" data-f="release_ticket.state">${esc(b.joined)}</span><span data-v="Morning note, line">${esc(b.next)}</span><span data-v="Morning note, line" data-f="ai_question.answer">${esc([b.needs, b.chose].filter(Boolean).join(' '))}</span></span>`).join('')}</${o.to ? 'button' : 'div'}>`;

  return { thread, later, clock, waitsForYou, result, ten, tenLine, earlyPictures, SHOTS, releaseNav, releaseChip, ticketChip, home, label, beforeList, goBar, chosen, pictures, usage, morning, esc, icon, btn, link, iconBtn, chip, avatar, person, note, offline, failed, skeleton, windowOf, ticketHead, plainHead, dialog, output, question, options, own, foot, at, look };
})();
