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
    `<button type="button" class="option${o.chosen ? ' is-chosen' : ''}${look(x)}"${at({ v: 'Option', el: `option-${x.key}`, f: 'question.options[]', to: o.off ? '' : (x.to ?? q.to), why: o.off || x.off, focus: x.focus })}><span class="grow"><span class="option-name"><span data-v="Option, name" data-f="question.options[].label">${esc(x.label)}</span>${x.suggested ? chip('Suggested', 'ok', { f: 'question.options[].suggested' }) : ''}</span>${x.cost ? `<span class="option-cost" data-v="Option, cost" data-f="question.options[].cost">${esc(x.cost)}</span>` : ''}</span></button>`;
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

  return { esc, icon, btn, link, iconBtn, chip, avatar, person, note, offline, failed, skeleton, windowOf, ticketHead, plainHead, dialog, output, question, options, own, foot, at, look };
})();
