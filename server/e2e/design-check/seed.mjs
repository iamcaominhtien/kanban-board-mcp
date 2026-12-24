// Seeds a sandbox server with the data the Idea Space design boards draw: three projects, their ideas in every stage,
// the run-cost idea with its page, assumptions, evidence, comments and log, and the dates the boards show.
// Only `run.mjs` calls it, on a server started by `lib/servers.mjs` (own temporary folders and database).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const DAY = 864e5;
const HOUR = 36e5;
const inDays = (n) => new Date(Date.now() + n * DAY).toISOString().slice(0, 10);

/** `picture`: the PNG of the run card drawn on the idea page (a Buffer). */
export async function seed(server, { picture }) {
  const base = server.base;
  async function api(method, url, body, actor) {
    const res = await fetch(base + url, {
      method,
      headers: { 'content-type': 'application/json', ...(actor ? { 'x-actor': actor } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`seed: ${method} ${url} ${res.status} ${text.slice(0, 300)}`);
    return text ? JSON.parse(text) : null;
  }

  const projects = {};
  for (const [key, name, color] of [['KAN', 'Kanban Board', '#a3c940'], ['MOB', 'Mobile App', '#5ab4f5'], ['MKT', 'Marketing Site', '#a78bfa']]) {
    projects[key] = await api('POST', '/projects', { name, prefix: key, color });
  }
  const members = {};
  for (const name of ['Linh Pham', 'Hoang Minh', 'Tuan Vo', 'Hoa Mai']) {
    members[name] = await api('POST', `/projects/${projects.KAN.id}/members`, { name });
  }
  await api('POST', `/projects/${projects.KAN.id}/ai/teams`, { name: 'Idea helper', working_dir: server.dirs.repo });

  const ticket = (title, extra = {}) => api('POST', `/projects/${projects.KAN.id}/tickets`, { title, type: 'feature', ...extra });
  const runCards = await ticket('Run cards show tokens used', { status: 'in-progress' });
  const migration = await ticket('Migration from other trackers', { status: 'done' });
  const doc = await api('POST', `/projects/${projects.KAN.id}/docs/pages`, {
    title: 'AI limits',
    markdown: 'Each run stops when it reaches the cap. People keep asking what a run cost before they start it, so we could show the cost estimate on the run card. The estimate needs the token price table.\n',
  });
  await api('POST', `/docs/pages/${doc.id}/publish`, { base_version: 0 });

  const ideas = {};
  /** Ages to write into the database once every call has been made: idea key to milliseconds ago. */
  const ages = {};
  async function idea(key, { project = 'KAN', title, tags = [], source = 'manual', source_ref = null, author = 'Linh Pham', description = '', age = 2 * DAY, quick = false }) {
    ideas[key] = await api('POST', '/api/idea-tickets', {
      project_id: project ? projects[project].id : null, title, tags, source, source_ref, description, quick,
    }, author);
    ages[key] = age;
    return ideas[key];
  }
  const url = (key, tail = '') => `/api/idea-tickets/${ideas[key].id}${tail}`;
  const stage = (key, body) => api('POST', url(key, '/stage'), body);
  async function assume(key, text, impact, status = 'untested') {
    const r = await api('POST', url(key, '/assumption-records'), { text, impact });
    const list = r.assumptions || r.idea?.assumptions || [];
    const a = list.find((x) => x.text === text) || r;
    if (status !== 'untested') await api('PATCH', url(key, `/assumption-records/${a.id}`), { status });
    return a;
  }
  async function find(key, start) {
    const r = await api('GET', url(key));
    const a = (r.assumptions || []).find((x) => x.text.startsWith(start));
    if (!a) throw new Error(`seed: no assumption "${start}" on ${key}`);
    return a;
  }
  /** `n` assumptions, the first `validated` of them validated; only the first one is of high impact. With `highOpen`
   * the validated ones come after it, so the idea is still being tested (the board makes a validated one Ready). */
  const FILLER = [
    'People will use it weekly', 'The data is already there', 'It fits the current layout', 'No new setting is needed',
    'Members ask for it often', 'It works on a small screen', 'The API can return it', 'One release is enough',
    'It does not slow the board', 'Viewers can do without it', 'The docs need one page', 'Old tickets still open',
    'Search finds it', 'Export keeps it', 'It needs no migration', 'The shortcut is free',
  ];
  let filled = 0;
  async function assumptions(key, n, validated, highOpen) {
    for (let i = 0; i < n; i++) {
      const text = FILLER[filled % FILLER.length] + (filled >= FILLER.length ? ' too' : '');
      filled += 1;
      const at = highOpen ? i - 1 : i;
      await assume(key, text, ['high', 'medium', 'low', 'low'][i], at >= 0 && at < validated ? 'validated' : 'untested');
    }
  }
  const vote = async (key, voters) => { for (const voter of voters) await api('POST', url(key, '/vote'), { voter, on: true }); };
  const promote = async (key, ticketStatus) => {
    const r = await api('POST', url(key, '/promote'), { acknowledge_not_ready: true, ...(ticketStatus ? { status: ticketStatus } : {}) });
    const id = r?.idea?.promoted_to_ticket_id || r?.promoted_to_ticket_id || r?.ticket?.id;
    if (!id) throw new Error(`seed: promoting ${key} gave no ticket id`);
    return id;
  };
  async function exploring(key, opts, { total = 0, validated = 0, voters = [], highOpen = false } = {}) {
    await idea(key, opts);
    await stage(key, { to: 'exploring' });
    if (total) await assumptions(key, total, validated, highOpen);
    if (voters.length) await vote(key, voters);
  }

  const [LP, HM, TV, ME] = ['Linh Pham', 'Hoang Minh', 'Tuan Vo', 'Hoa Mai'];

  // ---- Ready (3)
  await exploring('triage', { title: 'Keyboard-only triage mode', tags: ['ux'], age: DAY }, { voters: [LP, HM, TV, ME, 'Vy Ngo', 'Yen Do'] });
  for (const t of ['Triage keys are learned fast', 'People sort with the keyboard', 'Four decisions are enough', 'Undo is needed']) await assume('triage', t, t.startsWith('Triage') ? 'high' : 'low', 'validated');
  await api('PATCH', url('triage', '/page'), { owner: LP });
  await exploring('filters', { title: 'Saved filters on the board', tags: ['ux'], age: 4 * DAY }, { total: 2, validated: 2, voters: [HM] });
  await exploring('sketchTicket', { title: 'Attach a sketch from the ticket page', tags: ['sketch'], age: 6 * DAY }, { total: 2, validated: 2 });
  for (const k of ['triage', 'filters', 'sketchTicket']) await stage(k, { to: 'ready', force: true });

  // ---- Building (2)
  await exploring('linear', {
    title: 'Import tickets from Linear', tags: ['import'], source: 'comment',
    source_ref: { kind: 'comment', id: migration.id, label: migration.id }, author: HM, age: 3 * DAY,
  }, { voters: [HM, TV, ME] });
  for (const t of ['Linear export is complete', 'People want to move once', 'Ids can be kept']) await assume('linear', t, t.startsWith('Linear') ? 'high' : 'medium', 'validated');
  await promote('linear', 'in-progress');
  await exploring('darkdocs', { title: 'Dark mode for Docs', tags: ['docs'], author: TV, age: 5 * DAY }, { voters: [ME, TV] });
  await assume('darkdocs', 'People write at night', 'high', 'validated');
  await assume('darkdocs', 'Exports stay light', 'medium', 'validated');
  await promote('darkdocs', 'in-progress');

  // ---- Exploring (6), the run-cost idea first: it is the one the idea-page board draws
  await idea('cost', {
    title: 'Show cost on every AI run card', tags: ['ai', 'cost'], source: 'doc',
    source_ref: { kind: 'doc', id: doc.id, label: 'AI limits' }, age: 2 * HOUR, quick: true,
  });
  await stage('cost', { to: 'exploring' });
  const sketch = await uploadSketch(base, ideas.cost.id, picture);
  const diagram = await api('POST', `/projects/${projects.KAN.id}/diagrams`, { label: 'Cost estimate flow', source: DIAGRAM_XML, svg: DIAGRAM_SVG });
  await api('PATCH', url('cost', '/page'), {
    owner: LP,
    effort_guess: 'Small',
    body: `## Problem\n\nPeople ask what an AI run cost *before* they start it, and again when it finishes. Today the cost is only on the Members page, after the fact.\n\n## Idea\n\nShow an estimated cost on the run card, and the real cost when it ends. Draft of how it could look:\n\n![Run card with cost](sketch:${sketch.id})\n\nHow the estimate is made and then replaced by the real cost:\n\n[Cost estimate flow](diagram:${diagram.id})\n\nThe estimate uses the token price table from [[AI limits]]. Related ticket: ${runCards.id}.\n`,
  });
  await assume('cost', 'A cost badge fits on the card without making it taller.', 'low', 'validated');
  await assume('cost', 'estimates are close enough to real cost.', 'medium', 'validated');
  const byPrice = await assume('cost', 'People choose a model by price', 'high');
  await assume('cost', 'The price table can be kept up to date', 'high');
  await api('PATCH', url('cost', `/assumption-records/${byPrice.id}`), { status: 'testing' });
  const [fits, close] = [await find('cost', 'A cost badge fits'), await find('cost', 'estimates are close')];
  const test = await api('POST', url('cost', `/assumption-records/${byPrice.id}/test-ticket`), { title: 'Ask 3 members which model they chose', assignee: members[TV].id });
  const testId = test?.ticket?.id || test?.ticket_id || test?.id;
  await api('PATCH', `/tickets/${testId}`, { status: 'in-progress', due_date: nextFriday() });
  const evidence = (on, body, actor) => api('POST', url('cost', '/evidence'), { assumption_ids: [on.id], ...body }, actor);
  await evidence(byPrice, { kind: 'comment', ref: 'c-1', title: `“I always check the bill after” · ${ME} in ${runCards.id}` }, ME);
  await evidence(byPrice, { kind: 'comment', ref: 'c-2', title: `“Price first, then quality” · ${HM}` }, HM);
  // uploaded as "Add evidence" does it, so that Promote has a real picture to attach
  const sheet = await uploadFile(base, 'run-cost-sheet.png', picture);
  await evidence(byPrice, { kind: 'file', ref: sheet.url, title: 'run-cost-sheet.png' }, TV);
  await evidence(fits, { kind: 'sketch', ref: `![Run card with cost](sketch:${sketch.id})`, title: 'Run card with cost' }, TV);
  await evidence(close, { kind: 'note', ref: '2 runs compared', title: '2 runs compared' }, LP);
  await api('POST', url('cost', '/comments'), { body: 'Can we show it before the run starts too?' }, HM);
  await api('POST', url('cost', '/comments'), { body: 'The price table changes often. Who keeps it?' }, TV);
  await api('POST', url('cost', '/comments'), { body: 'I want this for reviews.' }, ME);
  /** The log of the research board, oldest first, each with how long ago it was written. */
  const logAges = [];
  const log = async (ago, kind, body, actor, extra = {}) => {
    const entry = await api('POST', url('cost', '/log'), { kind, body, ...extra }, actor);
    logAges.push([entry.id, ago]);
    return entry;
  };
  const file = (name, label = name.split('/').pop()) => ({ name: label, url: `${base}/tickets/${ideas.cost.id}/workspace/file?path=${encodeURIComponent(name)}` });
  await log(4 * DAY, 'decision', 'Keep it small: show the estimate on the card, real cost at the end. No history chart in the first version.', LP);
  // only members may write, so the AI's entry is written by the owner here and credited to Claude Code in setDates
  const research = await log(2 * DAY, 'research', 'Looked at how two other tools show run cost. Both show it only after the run ends. The price table is a public page on the provider\u2019s site.', LP, {
    ai: true,
    attachments: [{ name: 'provider price page', url: 'https://example.com/pricing' }, file('research/prior-art.md', 'workspace/research/prior-art.md')],
  });
  await log(DAY, 'experiment', 'Added the badge to a local copy of the run card for 3 people for one day. Screenshot attached; no one mentioned a taller card.', TV, {
    attachments: [file('mockups/badge-on-card.png')],
    ticket_id: testId,
  });
  const finding = await log(3 * HOUR, 'finding', 'In last week\u2019s runs, **5 of 8 members** checked the cost *after* the run and said they would have picked a cheaper model if they had seen it before. Raw answers are attached.', ME, {
    assumption_id: byPrice.id,
    attachments: [file('research/interview-notes.md')],
  });
  await api('PATCH', url('cost', `/log/${finding.id}`), { pinned: true });
  await writeWorkspace(api, ideas.cost.id, picture);
  await vote('cost', [LP, HM, TV, ME]);

  await exploring('digest', { title: 'Weekly digest of stale tickets', tags: ['notify'], source: 'ai', author: 'Board assistant', age: 38 * DAY }, { voters: [LP, 'Vy Ngo'] });
  await assume('digest', 'Readers open a weekly digest', 'high', 'untested');
  await assume('digest', 'Stale means 14 days', 'medium', 'validated');
  await assume('digest', 'One email is enough', 'low', 'untested');
  await exploring('budget', { title: 'Per-ticket time budget for AI members', tags: ['ai'], author: TV, age: 7 * DAY }, { voters: [HM, TV, 'Vy Ngo'] });
  await assume('budget', 'AI work fits a time budget', 'high', 'disproved');
  await assume('budget', 'People know the budget up front', 'medium', 'validated');
  await assume('budget', 'Users want custom emojis', 'low', 'untested');
  await exploring('load', { title: 'Show AI member load on the Members page', tags: ['ai'], age: 9 * DAY }, { total: 2, validated: 1, highOpen: true });
  await exploring('columns', { title: 'Reorder columns by drag', tags: ['ux'], age: 11 * DAY });
  await exploring('templates', { title: 'Ticket templates per type', tags: ['tickets'], age: 13 * DAY }, { total: 3, validated: 1, highOpen: true });

  // ---- Parked (3)
  await exploring('crdt', { title: 'Offline-first sync with CRDTs', tags: ['platform'], age: 21 * DAY }, { voters: [TV] });
  await assume('crdt', 'CRDT merge is affordable', 'medium', 'disproved');
  for (const t of ['People work offline', 'Conflicts are rare', 'The schema allows it', 'Sync is fast enough']) await assume('crdt', t, 'low');
  await stage('crdt', { to: 'parked', park_until: inDays(21), park_note: 'After the Rust migration', force: true });
  await exploring('bulk', { title: 'Bulk edit on mobile', tags: ['mobile'], age: 24 * DAY }, { voters: [TV] });
  await stage('bulk', { to: 'parked', park_until: inDays(14), force: true });
  await exploring('pdf', { title: 'Timeline export to PDF', tags: ['export'], age: 26 * DAY });
  await stage('pdf', { to: 'parked', park_until: inDays(45), force: true });

  // ---- Shipped (6): promoted, then the ticket is done
  for (const [key, title, tag, voters, total] of [
    ['link', 'Public read-only board link', 'sharing', [LP, HM, TV, ME, 'Vy Ngo'], 3],
    ['csv', 'Export board as CSV', 'export', [LP, HM], 2],
    ['shortcuts', 'Keyboard shortcut cheat sheet', 'ux', [], 1],
    ['copylink', 'Copy a ticket link', 'ux', [], 1],
    ['due', 'Due date reminders', 'notify', [], 1],
    ['search', 'Search inside the board', 'search', [], 1],
  ]) {
    await exploring(key, { title, tags: [tag], age: 30 * DAY }, { total, validated: total, voters });
    const id = await promote(key);
    await api('PATCH', `/tickets/${id}`, { status: 'done' });
  }

  // ---- Archived (9)
  const ARCHIVED_WHY = [['wrong_direction', 'Cards use the type colour'], ['not_now', 'Wait until teams ask'], ['too_big', 'Needs its own story'], ['already_exists', 'The filters already do it']];
  const archived = ['Custom card colours', 'Emoji reactions on tickets', 'Gantt view', 'Voting budget per member', 'Card cover images', 'Sprint burndown', 'Per-column colours', 'Ticket watchers', 'Board background photos'];
  for (const [i, title] of archived.entries()) {
    await idea(`arch${i}`, { title, tags: ['ux'], age: (40 + i) * DAY });
    const [archive_reason, archive_note] = ARCHIVED_WHY[i % ARCHIVED_WHY.length];
    await stage(`arch${i}`, { to: 'archived', archive_reason, archive_note, force: true });
  }

  // ---- The other projects and no project: MOB 6, MKT 3, no project 3 active ideas
  await exploring('mob', { project: 'MOB', title: 'Offline sync for the mobile app', tags: ['mobile'], age: DAY }, { total: 4, validated: 1, highOpen: true });
  for (const [i, title] of ['Widgets for the home screen', 'Swipe to move a ticket', 'Face unlock for the app', 'Share a ticket from the phone', 'Camera attachment with crop'].entries()) {
    await exploring(`mob${i}`, { project: 'MOB', title, age: (8 + i) * DAY });
  }
  await exploring('mkt', { project: 'MKT', title: 'Reusable pricing table section', tags: ['web'], age: 2 * DAY }, { total: 3, validated: 3 });
  await stage('mkt', { to: 'ready', force: true });
  for (const [i, title] of ['Customer quotes block', 'Changelog page'].entries()) {
    await exploring(`mkt${i}`, { project: 'MKT', title, age: (12 + i) * DAY });
  }
  await exploring('sso', { project: null, title: 'Shared sign-in across all three apps', age: 3 * DAY });
  await assume('sso', 'One account is wanted', 'high');
  await assume('sso', 'Apps can share a session', 'medium');
  await exploring('spend', { project: null, title: 'One place to see all AI spending', age: HOUR });
  await exploring('prefs', { project: null, title: 'Notification settings shared by the apps', age: 10 * DAY });

  // ---- Inbox: 4 in KAN and 1 with no project, oldest first
  await idea('sound', { project: null, title: 'Sound when an AI run finishes', author: ME, age: 3 * DAY });
  await idea('guests', {
    title: 'Let guests comment on shared boards', source: 'comment',
    source_ref: { kind: 'comment', id: runCards.id, label: runCards.id }, author: TV, age: DAY,
  });
  await exploring('voice', { title: 'Voice notes on tickets', age: 4 * HOUR });
  await stage('voice', { to: 'parked', park_until: inDays(1), park_note: 'wait for the mobile app', force: true });
  await idea('split', {
    title: 'Split the long ticket-card renderer', source: 'ai', author: 'Claude Code',
    source_ref: { by: 'Claude Code', id: runCards.id }, age: 2 * HOUR,
  });
  const quote = 'People keep asking what a run cost before they start it, so we could show the cost estimate on the run card.';
  await idea('cost2', {
    title: 'Show cost on the AI run card', tags: ['ai', 'cost'], source: 'doc',
    source_ref: { kind: 'doc', id: doc.id, label: 'AI limits', quote }, description: quote, age: 12 * 60e3,
  });

  setDates(server, ideas, ages, { log: logAges, sketch: sketch.id, byClaude: research.id });

  return { projects, members, ideas, tickets: { runCards, migration }, doc };
}

async function uploadFile(base, name, bytes) {
  const form = new FormData();
  form.append('file', new Blob([bytes], { type: 'image/png' }), name);
  const res = await fetch(`${base}/uploads/files`, { method: 'POST', body: form });
  if (!res.ok) throw new Error(`seed: POST /uploads/files ${res.status} ${(await res.text()).slice(0, 300)}`);
  return res.json();
}

async function uploadSketch(base, ideaId, picture) {
  const form = new FormData();
  form.append('png', new Blob([picture], { type: 'image/png' }), 'drawing.png');
  // the server checks that the size written in the source is the size in the PNG header
  const source = { format: 'kanban-sketch', version: 1, width: picture.readUInt32BE(16), height: picture.readUInt32BE(20), layers: [{ id: 'l1', name: 'Layer 1', objects: [] }] };
  form.append('source', new Blob([JSON.stringify(source)], { type: 'application/json' }), 'drawing.sketch.json');
  form.append('title', 'Run card with cost');
  form.append('owner_kind', 'idea');
  form.append('owner_id', ideaId);
  const res = await fetch(`${base}/sketches`, { method: 'POST', body: form });
  if (!res.ok) throw new Error(`seed: POST /sketches ${res.status} ${(await res.text()).slice(0, 300)}`);
  return res.json();
}

/** The next Friday after today, as the test ticket of the board is due. */
const nextFriday = () => inDays(((12 - new Date().getUTCDay()) % 7) || 7);

/** The idea's scratch folder of the workspace board: three folders, four files, with the ages the board shows. */
async function writeWorkspace(api, ideaId, picture) {
  const { path: root } = await api('POST', `/tickets/${ideaId}/workspace/init`);
  for (const [name, content, ago] of [
    ['research/prior-art.md', `# Prior art\n\n${'Both tools show the cost only after the run ends.\n'.repeat(60)}`, 2 * DAY],
    ['research/interview-notes.md', `# Interview notes\n\n${'5 of 8 would have picked a cheaper model.\n'.repeat(120)}`, 3 * HOUR],
    ['mockups/badge-on-card.png', Buffer.concat([picture, Buffer.alloc(Math.max(0, 212 * 1024 - picture.length))]), DAY],
    ['spike/cost-estimate.test.ts', `// spike: how close is the estimate to the real cost\n${'// run compared\n'.repeat(600)}`, 4 * HOUR],
  ]) {
    const file = path.join(root, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
    const when = new Date(Date.now() - ago);
    fs.utimesSync(file, when, when);
    fs.utimesSync(path.dirname(file), when, when);
  }
}

const STEPS = ['Token price table', 'Estimate on the card', 'Real cost at the end'];
const DIAGRAM_XML = `<mxfile><diagram name="Page-1"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>${STEPS.map(
  (label, i) => `<mxCell id="n${i}" value="${label}" style="rounded=1;" vertex="1" parent="1"><mxGeometry x="${i * 210}" y="0" width="160" height="50" as="geometry"/></mxCell>`,
).join('')}</root></mxGraphModel></diagram></mxfile>`;
const DIAGRAM_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 580 50" width="580" height="50">${STEPS.map(
  (label, i) => `<rect x="${i * 210 + 1}" y="1" width="158" height="48" rx="8" fill="#eef5ee" stroke="#2e6e3e"/><text x="${i * 210 + 80}" y="30" font-family="sans-serif" font-size="13" text-anchor="middle" fill="#1f2a1f">${label}</text>${i ? `<path d="M${i * 210 - 48} 25h44" stroke="#555" fill="none"/>` : ''}`,
).join('')}</svg>`;

/**
 * Writes the dates the boards show straight into the sandbox database (the API stamps "now"): the age of each idea, the
 * history of the run-cost idea (log, evidence, comments, sketch, activity) and the park of the voice-notes idea, which
 * was parked a month ago and came back to the Inbox this morning.
 */
function setDates(server, ideas, ages, history) {
  const stamp = (ago) => new Date(Date.now() - ago).toISOString();
  const input = {
    db: path.join(server.dirs.root, 'data/kanban.db'),
    ideas: Object.entries(ages).map(([key, ago]) => [ideas[key].id, stamp(ago)]),
    log: history.log.map(([id, ago]) => [id, stamp(ago)]),
    sketch: [history.sketch, stamp(DAY)],
    cost: ideas.cost.id,
    byClaude: history.byClaude,
    // evidence and comments, newest first
    spread: [2 * HOUR, 5 * HOUR, DAY, DAY + HOUR, 2 * DAY].map(stamp),
    // activity: how the idea started days ago (a minute before its first log entry, so Created is always the oldest),
    // the test and its status today, the rest yesterday
    activity: { older: stamp(4 * DAY + 60_000), yesterday: stamp(DAY), today: [stamp(3 * HOUR), stamp(2 * HOUR)], saved: stamp(2 * DAY - 60_000) },
    voice: [ideas.voice.id, stamp(4 * HOUR), stamp(30 * DAY)],
  };
  const script = `
import json, sqlite3, sys
d = json.loads(sys.argv[1])
c = sqlite3.connect(d['db'], timeout=30)
like = c.execute("select updated_at from idea_ticket limit 1").fetchone()[0]
def stamp(iso):
    text = iso.replace('Z', '+00:00')
    if 'T' not in like:
        text = text.replace('T', ' ')
    if '+' not in like and not like.endswith('Z'):
        text = text.split('+')[0]
    return text
def one(sql, *args):
    if c.execute(sql, args).rowcount != 1:
        sys.exit('seed dates: no row for ' + sql + ' ' + str(args[-1]))
for idea_id, iso in d['ideas']:
    when = stamp(iso)
    one("update idea_ticket set created_at=?, updated_at=?, last_touched_at=?, stage_changed_at=? where id=?",
        when, when, when, when, idea_id)
one("update idea_log_entry set author='Claude Code' where id=?", d['byClaude'])
for entry_id, iso in d['log']:
    one("update idea_log_entry set created_at=? where id=?", stamp(iso), entry_id)
one("update sketch set created_at=?, updated_at=? where id=?", stamp(d['sketch'][1]), stamp(d['sketch'][1]), d['sketch'][0])
for table, where in (('idea_evidence', 'assumption_id in (select id from idea_assumption where idea_id=?)'), ('idea_comment', 'idea_id=?')):
    ids = [r[0] for r in c.execute(f"select id from {table} where {where} order by created_at desc", (d['cost'],))]
    if not ids:
        sys.exit('seed dates: nothing in ' + table)
    for i, row_id in enumerate(ids):
        one(f"update {table} set created_at=? where id=?", stamp(d['spread'][i % len(d['spread'])]), row_id)

def read_trail(idea_id):
    return json.loads(c.execute("select activity_trail from idea_ticket where id=?", (idea_id,)).fetchone()[0])

def write_trail(idea_id, entries):
    one("update idea_ticket set activity_trail=? where id=?", json.dumps(entries), idea_id)

a = d['activity']
# the list is oldest first; the test ticket and the change to Testing go to its end
entries = read_trail(d['cost'])
last = [next(e for e in entries if e['label'].startswith(t)) for t in ('Test ticket', 'Assumption marked as testing')]
entries = [e for e in entries if e not in last]
for i, entry in enumerate(entries):
    entry['at'] = stamp(a['older'] if i < 2 else a['yesterday'])
for entry, when in zip(last, a['today']):
    entry['at'] = stamp(when)
logged = [e for e in entries if e['label'].startswith('Log entry')]
if len(logged) != len(d['log']):
    sys.exit('seed dates: log entries and their activity lines differ')
for entry, (_, iso) in zip(logged, d['log']):
    entry['at'] = stamp(iso)
# the board shows the effort as an AI estimate
next(e for e in entries if e['label'].startswith('Effort guess'))['ai'] = True
# the AI saved the prior-art note from the chat: the workspace says so beside the file
entries.append({'label': 'Saved to the workspace: research/prior-art.md', 'at': stamp(a['saved']), 'author': 'Claude Code',
                'kind': 'workspace', 'ai': True, 'meta': {'path': 'research/prior-art.md'}})
write_trail(d['cost'], sorted(entries + last, key=lambda e: e['at']))
voice, back, parked = d['voice']
entries = read_trail(voice)
for entry in entries:
    entry['at'] = stamp(parked)
# what the server writes when the date of a parked idea has come
entries.append({'id': 'back-voice', 'label': 'Back in the Inbox: the park-until date has come', 'at': stamp(back), 'author': 'system'})
write_trail(voice, entries)
one("update idea_ticket set stage='inbox', park_until=null, stage_changed_at=? where id=?", stamp(back), voice)
c.commit()
`;
  execFileSync('python3', ['-I', '-c', script, JSON.stringify(input)], { stdio: ['ignore', 'inherit', 'inherit'] });
}
