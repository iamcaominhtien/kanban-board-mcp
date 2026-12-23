// Seeds a sandbox server with the data the Idea Space design boards draw: three projects, their ideas in every stage,
// the run-cost idea with its page, assumptions, evidence, comments and log, and the dates the boards show.
// Only `run.mjs` calls it, on a server started by `lib/servers.mjs` (own temporary folders and database).
import { execFileSync } from 'node:child_process';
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
    content: '# AI limits\n\nPeople keep asking what a run cost before they start it, so we could show the cost estimate on the run card.\n',
  });

  const ideas = {};
  /** Ages to write into the database once every call has been made: idea key to milliseconds ago. */
  const ages = {};
  async function idea(key, { project = 'KAN', title, tags = [], source = 'manual', source_ref = null, author = 'Linh Pham', description = '', age = 2 * DAY }) {
    ideas[key] = await api('POST', '/api/idea-tickets', {
      project_id: project ? projects[project].id : null, title, tags, source, source_ref, description,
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
  /** `n` assumptions of high impact, the first `validated` of them validated. */
  async function assumptions(key, n, validated, label) {
    for (let i = 0; i < n; i++) await assume(key, `${label} check ${i + 1}`, 'high', i < validated ? 'validated' : 'untested');
  }
  const vote = async (key, voters) => { for (const voter of voters) await api('POST', url(key, '/vote'), { voter, on: true }); };
  const promote = async (key, ticketStatus) => {
    const r = await api('POST', url(key, '/promote'), { acknowledge_not_ready: true, ...(ticketStatus ? { status: ticketStatus } : {}) });
    const id = r?.idea?.promoted_to_ticket_id || r?.promoted_to_ticket_id || r?.ticket?.id;
    if (!id) throw new Error(`seed: promoting ${key} gave no ticket id`);
    return id;
  };
  async function exploring(key, opts, { total = 0, validated = 0, voters = [] } = {}) {
    await idea(key, opts);
    await stage(key, { to: 'exploring' });
    if (total) await assumptions(key, total, validated, opts.title);
    if (voters.length) await vote(key, voters);
  }

  const [LP, HM, TV, ME] = ['Linh Pham', 'Hoang Minh', 'Tuan Vo', 'Hoa Mai'];

  // ---- Ready (3)
  await exploring('triage', { title: 'Keyboard-only triage mode', tags: ['ux'], age: DAY }, { voters: [LP, HM, TV, ME, 'Ann Le', 'Bo Tran'] });
  for (const t of ['Triage keys are learned fast', 'People sort with the keyboard', 'Four decisions are enough', 'Undo is needed']) await assume('triage', t, 'high', 'validated');
  await api('PATCH', url('triage', '/page'), { owner: LP });
  await exploring('filters', { title: 'Saved filters on the board', tags: ['ux'], age: 4 * DAY }, { total: 2, validated: 2, voters: [HM] });
  await exploring('sketchTicket', { title: 'Attach a sketch from the ticket page', tags: ['sketch'], age: 6 * DAY }, { total: 2, validated: 2 });
  for (const k of ['triage', 'filters', 'sketchTicket']) await stage(k, { to: 'ready', force: true });

  // ---- Building (2)
  await exploring('linear', {
    title: 'Import tickets from Linear', tags: ['import'], source: 'comment',
    source_ref: { kind: 'comment', id: migration.id, label: migration.id }, author: HM, age: 3 * DAY,
  }, { voters: [HM, TV, ME] });
  for (const t of ['Linear export is complete', 'People want to move once', 'Ids can be kept']) await assume('linear', t, 'high', 'validated');
  await promote('linear', 'in-progress');
  await exploring('darkdocs', { title: 'Dark mode for Docs', tags: ['docs'], author: TV, age: 5 * DAY }, { voters: [ME, TV] });
  await assume('darkdocs', 'People write at night', 'high', 'validated');
  await assume('darkdocs', 'Exports stay light', 'medium', 'validated');
  await promote('darkdocs', 'in-progress');

  // ---- Exploring (6), the run-cost idea first: it is the one the idea-page board draws
  await idea('cost', {
    title: 'Show cost on every AI run card', tags: ['ai', 'cost'], source: 'doc',
    source_ref: { kind: 'doc', id: doc.id, label: 'AI limits' }, age: 2 * HOUR,
  });
  await stage('cost', { to: 'exploring' });
  const sketch = await uploadSketch(base, ideas.cost.id, picture);
  const diagram = await api('POST', `/projects/${projects.KAN.id}/diagrams`, { label: 'Estimate, then real cost', source: DIAGRAM_XML, svg: DIAGRAM_SVG });
  await api('PATCH', url('cost', '/page'), {
    owner: LP,
    effort_guess: 'Small',
    body: `## Problem\n\nPeople ask what an AI run cost *before* they start it, and again when it finishes. Today the cost is only on the Members page, after the fact.\n\n## Idea\n\nShow an estimated cost on the run card, and the real cost when it ends. Draft of how it could look:\n\n![Run card](sketch:${sketch.id})\n\nHow the estimate is made and then replaced by the real cost:\n\n[Estimate, then real cost](diagram:${diagram.id})\n\nThe estimate uses the token price table from AI limits. Related ticket: ${runCards.id}.\n`,
  });
  await assume('cost', 'A cost badge fits on the card without making it taller.', 'medium', 'validated');
  await assume('cost', 'Estimates are close enough to real cost.', 'low', 'validated');
  const byPrice = await assume('cost', 'People choose a model by price', 'high');
  await assume('cost', 'The price table can be kept up to date', 'high');
  await api('POST', url('cost', `/assumption-records/${byPrice.id}/test-ticket`), { title: 'Ask 3 members which model they chose', assignee: members[TV].id });
  await api('PATCH', url('cost', `/assumption-records/${byPrice.id}`), { status: 'testing' });
  const evidence = (body, actor) => api('POST', url('cost', '/evidence'), { assumption_ids: [byPrice.id], ...body }, actor);
  await evidence({ kind: 'comment', ref: 'c-1', title: 'I picked the cheaper one for drafts' }, HM);
  await evidence({ kind: 'link', ref: 'https://example.com/pricing', title: 'Pricing page' }, TV);
  await evidence({ kind: 'note', ref: '2 of 3 people asked about price', title: '2 of 3 people asked about price' });
  await api('POST', url('cost', '/comments'), { body: 'Can we show it before the run starts too?' }, HM);
  await api('POST', url('cost', '/comments'), { body: 'The price table changes often. Who keeps it?' }, TV);
  await api('POST', url('cost', '/comments'), { body: 'I want this for reviews.' }, ME);
  const log = (kind, body, actor, extra = {}) => api('POST', url('cost', '/log'), { kind, body, ...extra }, actor);
  await log('research', 'Other tools show an estimate before the run and the real number after.', LP);
  await log('interview', 'Asked 3 members: two look at price first.', HM, { assumption_id: byPrice.id });
  const finding = await log('finding', 'Estimates within 15% are good enough.', TV);
  await api('PATCH', url('cost', `/log/${finding.id}`), { pinned: true });
  await log('decision', 'Show the estimate, mark it as an estimate.', LP);
  await vote('cost', [LP, HM, TV, ME]);

  await exploring('digest', { title: 'Weekly digest of stale tickets', tags: ['notify'], source: 'ai', author: 'Board assistant', age: 38 * DAY }, { voters: [LP, 'Ann Le'] });
  await assume('digest', 'Readers open a weekly digest', 'high', 'untested');
  await assume('digest', 'Stale means 14 days', 'medium', 'validated');
  await assume('digest', 'One email is enough', 'low', 'untested');
  await exploring('budget', { title: 'Per-ticket time budget for AI members', tags: ['ai'], author: TV, age: 7 * DAY }, { voters: [HM, TV, 'Ann Le'] });
  await assume('budget', 'AI work fits a time budget', 'high', 'disproved');
  await assume('budget', 'People know the budget up front', 'medium', 'validated');
  await assume('budget', 'Users want custom emojis', 'low', 'untested');
  await exploring('load', { title: 'Show AI member load on the Members page', tags: ['ai'], age: 9 * DAY }, { total: 2, validated: 1 });
  await exploring('columns', { title: 'Reorder columns by drag', tags: ['ux'], age: 11 * DAY });
  await exploring('templates', { title: 'Ticket templates per type', tags: ['tickets'], age: 13 * DAY }, { total: 3, validated: 1 });

  // ---- Parked (3)
  await exploring('crdt', { title: 'Offline-first sync with CRDTs', tags: ['platform'], age: 21 * DAY }, { voters: [TV] });
  await assume('crdt', 'CRDT merge is affordable', 'medium', 'disproved');
  for (const t of ['People work offline', 'Conflicts are rare', 'The schema allows it', 'Sync is fast enough']) await assume('crdt', t, 'high');
  await stage('crdt', { to: 'parked', park_until: inDays(21), park_note: 'After the Rust migration', force: true });
  await exploring('bulk', { title: 'Bulk edit on mobile', tags: ['mobile'], age: 24 * DAY }, { voters: [TV] });
  await stage('bulk', { to: 'parked', park_until: inDays(14), force: true });
  await exploring('pdf', { title: 'Timeline export to PDF', tags: ['export'], age: 26 * DAY });
  await stage('pdf', { to: 'parked', park_until: inDays(45), force: true });

  // ---- Shipped (6): promoted, then the ticket is done
  for (const [key, title, tag, voters, total] of [
    ['link', 'Public read-only board link', 'sharing', [LP, HM, TV, ME, 'Ann Le'], 3],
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
  const archived = ['Custom card colours', 'Emoji reactions on tickets', 'Gantt view', 'Voting budget per member', 'Card cover images', 'Sprint burndown', 'Per-column colours', 'Ticket watchers', 'Board background photos'];
  for (const [i, title] of archived.entries()) {
    await idea(`arch${i}`, { title, tags: ['ux'], age: (40 + i) * DAY });
    await stage(`arch${i}`, { to: 'archived', archive_reason: 'wrong_direction', archive_note: 'Cards use the type colour', force: true });
  }

  // ---- The other projects and no project: MOB 6, MKT 3, no project 3 active ideas
  await exploring('mob', { project: 'MOB', title: 'Offline sync for the mobile app', tags: ['mobile'], age: DAY }, { total: 4, validated: 1 });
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
  await stage('voice', { to: 'parked', park_until: inDays(1), force: true });
  await idea('split', {
    title: 'Split the long ticket-card renderer', source: 'ai', author: 'Claude Code',
    source_ref: { by: 'Claude Code', id: runCards.id }, age: 2 * HOUR,
  });
  const quote = 'People keep asking what a run cost before they start it, so we could show the cost estimate on the run card.';
  await idea('cost2', {
    title: 'Show cost on the AI run card', tags: ['ai', 'cost'], source: 'doc',
    source_ref: { kind: 'doc', id: doc.id, label: 'AI limits', quote }, description: quote, age: 12 * 60e3,
  });

  setDates(server, ideas, ages);

  return { projects, members, ideas, tickets: { runCards, migration }, doc };
}

async function uploadSketch(base, ideaId, picture) {
  const form = new FormData();
  form.append('png', new Blob([picture], { type: 'image/png' }), 'drawing.png');
  // the server checks that the size written in the source is the size in the PNG header
  const source = { format: 'kanban-sketch', version: 1, width: picture.readUInt32BE(16), height: picture.readUInt32BE(20), layers: [{ id: 'l1', name: 'Layer 1', objects: [] }] };
  form.append('source', new Blob([JSON.stringify(source)], { type: 'application/json' }), 'drawing.sketch.json');
  form.append('title', 'Run card');
  form.append('owner_kind', 'idea');
  form.append('owner_id', ideaId);
  const res = await fetch(`${base}/sketches`, { method: 'POST', body: form });
  if (!res.ok) throw new Error(`seed: POST /sketches ${res.status} ${(await res.text()).slice(0, 300)}`);
  return res.json();
}

const STEPS = ['Token price table', 'Estimate on the card', 'Real cost at the end'];
const DIAGRAM_XML = `<mxfile><diagram name="Page-1"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>${STEPS.map(
  (label, i) => `<mxCell id="n${i}" value="${label}" style="rounded=1;" vertex="1" parent="1"><mxGeometry x="${i * 210}" y="0" width="160" height="50" as="geometry"/></mxCell>`,
).join('')}</root></mxGraphModel></diagram></mxfile>`;
const DIAGRAM_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 580 50" width="580" height="50">${STEPS.map(
  (label, i) => `<rect x="${i * 210 + 1}" y="1" width="158" height="48" rx="8" fill="#eef5ee" stroke="#2e6e3e"/><text x="${i * 210 + 80}" y="30" font-family="sans-serif" font-size="13" text-anchor="middle" fill="#1f2a1f">${label}</text>${i ? `<path d="M${i * 210 - 48} 25h44" stroke="#555" fill="none"/>` : ''}`,
).join('')}</svg>`;

/**
 * Writes the dates the boards show straight into the sandbox database (the API stamps "now"), and moves the park date
 * of the voice-notes idea to yesterday so it is back in the Inbox.
 */
function setDates(server, ideas, ages) {
  const rows = Object.entries(ages).map(([key, ago]) => [ideas[key].id, new Date(Date.now() - ago).toISOString()]);
  const script = `
import json, sqlite3, sys
db, rows, voice, yesterday = sys.argv[1], json.loads(sys.argv[2]), sys.argv[3], sys.argv[4]
c = sqlite3.connect(db, timeout=30)
like = c.execute("select updated_at from idea_ticket limit 1").fetchone()[0]
def stamp(iso):
    text = iso.replace('Z', '+00:00')
    if 'T' not in like:
        text = text.replace('T', ' ')
    if '+' not in like and not like.endswith('Z'):
        text = text.split('+')[0]
    return text
for idea_id, iso in rows:
    when = stamp(iso)
    done = c.execute("update idea_ticket set created_at=?, updated_at=?, last_touched_at=?, stage_changed_at=? where id=?",
                     (when, when, when, when, idea_id)).rowcount
    if done != 1:
        sys.exit('no row for ' + idea_id)
if c.execute("update idea_ticket set park_until=? where id=?", (yesterday, voice)).rowcount != 1:
    sys.exit('no row for the parked idea')
c.commit()
`;
  const db = path.join(server.dirs.root, 'data/kanban.db');
  execFileSync('python3', ['-I', '-c', script, db, JSON.stringify(rows), ideas.voice.id, inDays(-1)], { stdio: ['ignore', 'inherit', 'inherit'] });
}
