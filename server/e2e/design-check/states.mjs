// The screen states `run.mjs` can shoot. Each one starts on a freshly loaded Idea Space, goes to its screen, waits
// for something only that screen shows (so a wrong screen fails instead of being photographed), and is then shot.
// A screen that does not exist yet has no state here: the piece that builds it adds one.

/** The dates the boards are drawn with are relative, so the browser only needs a fixed zone and language. */
export const VIEWPORT = { width: 1368, height: 880 };

const COST = 'Show cost on every AI run card';

const view = (p, name) => p.getByRole('tablist', { name: 'View' }).getByRole('tab', { name, exact: true });
const see = (locator) => locator.first().waitFor();

async function switchScope(p, name) {
  await p.getByTestId('idea-switcher').click();
  await p.getByRole('menuitemradio', { name: new RegExp(`^${name}`) }).click();
}

async function openIdea(p, title) {
  await p.getByText(title, { exact: true }).first().click();
  await p.waitForFunction((t) => document.querySelector('[aria-label="Idea title"]')?.value === t, title);
}

async function openFromFilter(p, filter, title) {
  await p.getByRole('button', { name: new RegExp(`^${filter}`) }).first().click();
  await openIdea(p, title);
}

async function ideaTab(p, id) {
  await openIdea(p, COST);
  await p.getByTestId(`tab-${id}`).click();
}

async function openTriage(p) {
  await p.getByTestId('inbox-button').click();
  await see(p.getByTestId('triage'));
}

async function triageKey(p, key, dialog) {
  await openTriage(p);
  await see(p.getByRole('region', { name: 'Idea in focus' }));
  await p.keyboard.press(key);
  await see(p.getByRole('dialog', { name: dialog }));
}

async function quickAdd(p, title) {
  await p.getByTestId('new-idea').click();
  const box = p.getByRole('textbox', { name: 'Idea title' });
  await box.waitFor();
  if (title) await box.fill(title);
}

/** Highlights a sentence of the "AI limits" Doc, as the board does. */
async function highlightInDoc(p, data) {
  await p.goto(`${new URL(p.url()).origin}/?proj=${data.projects.KAN.id}&docs=${data.doc.id}`);
  const text = p.locator('[data-idea-source]').getByText('People keep asking').first();
  await text.waitFor();
  // nothing can be highlighted under the splash
  await p.waitForFunction(() => !document.getElementById('root').hasAttribute('inert'));
  // the page is drawn piece by piece, and a piece that is drawn again drops the highlight: highlight until it stays
  const stays = () => p.evaluate(() => getSelection().toString().startsWith('People keep'));
  for (let i = 0; i < 20 && !(await stays()); i += 1) {
    await highlight(text);
    await p.waitForTimeout(400);
  }
  await see(p.getByRole('button', { name: 'Make idea' }));
}

const highlight = (text) => text.evaluate((el) => {
  const node = el.firstChild;
  const from = node.data.indexOf('People keep asking');
  const range = document.createRange();
  range.setStart(node, from);
  range.setEnd(node, node.data.indexOf('run card.') + 'run card.'.length);
  window.getSelection().removeAllRanges();
  window.getSelection().addRange(range);
  el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
});

async function promoteDialog(p, title, filter) {
  if (filter) await openFromFilter(p, filter, title);
  else await openIdea(p, title);
  await p.getByTestId('promote').click();
  await see(p.getByTestId('create-ticket'));
}

/** Opens the Idea Space again as someone who may only read the project. */
async function actAsViewer(p, data) {
  const origin = new URL(p.url()).origin;
  const name = 'Vy Ngo';
  const members = await (await p.request.get(`${origin}/projects/${data.projects.KAN.id}/members`)).json();
  if (!members.some((m) => m.name === name)) {
    const res = await p.request.post(`${origin}/projects/${data.projects.KAN.id}/members`, { data: { name, role: 'viewer' } });
    if (!res.ok()) throw new Error(`viewer: ${res.status()}`);
  }
  await p.evaluate((n) => localStorage.setItem('kanbanActor', n), name);
  await reopen(p);
}

/** Moves the test ticket of the run-cost idea to Done. */
async function closeTest(p, data) {
  const origin = new URL(p.url()).origin;
  const idea = await (await p.request.get(`${origin}/api/idea-tickets/${data.ideas.cost.id}`)).json();
  const id = idea.assumptions.find((a) => a.test_ticket_id).test_ticket_id;
  const res = await p.request.patch(`${origin}/tickets/${id}`, { data: { status: 'done' } });
  if (!res.ok()) throw new Error(`close the test: ${res.status()}`);
  await reopen(p);
}

/** Writes a digest of the project from its Inbox, turning weekly grooming on first when it is off. */
async function writeDigest(p) {
  const card = p.getByTestId('digest-card');
  const write = card.getByRole('button', { name: 'Write it now' });
  const turnOn = card.getByRole('button', { name: 'Turn on' });
  await write.or(turnOn).waitFor();
  if (await turnOn.count()) await turnOn.click();
  await write.click();
  await see(card.getByText('no AI cost').or(card.getByText(/\$\d/)));
}

/** Loads the app again and waits for the Idea Space. */
async function reopen(p) {
  await p.reload();
  await p.getByTestId('idea-space').or(p.getByRole('button', { name: 'Idea Space' })).first().waitFor();
  if (!(await p.getByTestId('idea-space').count())) await p.getByRole('button', { name: 'Idea Space' }).click();
  await p.getByTestId('idea-space').waitFor();
}

/**
 * Promotes the run-cost idea as the boards after promotion draw it (in progress, Tuan Vo), once per run, and reloads.
 * It changes what every list shows, so only `writes` states use it and they run last.
 */
async function ensurePromoted(p, data) {
  const origin = new URL(p.url()).origin;
  const idea = `${origin}/api/idea-tickets/${data.ideas.cost.id}`;
  const current = await (await p.request.get(idea)).json();
  if (current.promoted_to_ticket_id) return;
  const res = await p.request.post(`${idea}/promote`, { data: { acknowledge_not_ready: true, status: 'in-progress', workspace: 'move' } });
  if (!res.ok()) throw new Error(`promote: ${res.status()} ${(await res.text()).slice(0, 200)}`);
  const id = (await (await p.request.get(idea)).json()).promoted_to_ticket_id;
  const member = data.members['Tuan Vo'].id;
  const patched = await p.request.patch(`${origin}/tickets/${id}`, { data: { assignee: member } });
  if (!patched.ok()) throw new Error(`assign: ${patched.status()}`);
  await reopen(p);
}

async function openBuildingIdea(p, data) {
  await ensurePromoted(p, data);
  await openFromFilter(p, 'Building', COST);
  await see(p.getByTestId('promoted-card'));
}

/** Opens the ticket the run-cost idea was promoted to, from the idea page. */
async function openPromotedTicket(p, data) {
  await openBuildingIdea(p, data);
  await p.getByRole('button', { name: /Open ticket/ }).first().click();
  await see(p.getByRole('dialog', { name: /^Ticket KAN-/ }));
}

/**
 * name: the state (also the PNG name). board: the design picture it is compared with, under design/images/.
 * go: how to get there, with what `seed` returned. writes: the state changes the seeded data, so it
 * runs after every read-only state.
 */
export const STATES = [
  { name: 'list', board: 'idea-space-views/04', go: async (p) => see(p.getByText('Keyboard-only triage mode', { exact: true })) },
  { name: 'switcher', board: 'idea-space-views/06', go: async (p) => { await p.getByTestId('idea-switcher').click(); await see(p.getByRole('menuitemradio', { name: /^All projects/ })); } },
  { name: 'list-all', board: 'idea-space-views/06', go: async (p) => { await switchScope(p, 'All projects'); await see(p.getByText('Offline sync for the mobile app', { exact: true })); } },
  { name: 'stages', board: 'idea-space-views/08', go: async (p) => { await view(p, 'Stages').click(); await see(p.getByText('Promoted. Follows the ticket.')); } },
  { name: 'matrix', board: 'idea-space-views/10', go: async (p) => { await view(p, 'Matrix').click(); await see(p.getByTestId('matrix-dot')); await p.getByRole('button', { name: /People choose a model by price/ }).first().click(); await see(p.getByRole('button', { name: /Open the idea/ })); } },
  { name: 'archived', board: 'idea-space-views/04', go: async (p) => { await p.getByRole('button', { name: /^Archived/ }).first().click(); await see(p.getByText('Custom card colours', { exact: true })); } },
  { name: 'search-empty', board: 'idea-space-views/04', go: async (p) => { await p.getByRole('textbox', { name: 'Search ideas' }).fill('zzzz'); await see(p.getByText('No idea matches')); } },

  { name: 'page', board: 'idea-page/02', go: async (p) => { await openIdea(p, COST); await see(p.getByText('Cost estimate flow')); } },
  { name: 'page-embeds', board: 'idea-page/10', go: async (p) => { await openIdea(p, COST); await see(p.getByRole('img', { name: /Cost estimate flow/ })); await see(p.getByRole('img', { name: /Run card/ })); await p.getByRole('img', { name: /Cost estimate flow/ }).first().evaluate((e) => e.scrollIntoView({ block: 'center' })); } },
  { name: 'page-no-assumptions', board: 'idea-page/08', go: async (p) => { await openIdea(p, 'Reorder columns by drag'); await see(p.getByTestId('readiness-card')); await see(p.getByText('Write what must be true for this to work')); } },
  { name: 'page-stale', board: 'idea-page/08', go: async (p) => { await openIdea(p, 'Weekly digest of stale tickets'); await see(p.getByText('Not touched for 38 days')); } },
  { name: 'page-disproved', board: 'idea-page/08', go: async (p) => { await openIdea(p, 'Per-ticket time budget for AI members'); await see(p.getByText('A key assumption was disproved')); } },
  { name: 'page-shipped', board: 'idea-page/08', go: async (p) => { await openFromFilter(p, 'Shipped', 'Export board as CSV'); await see(p.getByTestId('shipped-card')); } },
  { name: 'page-no-project', board: 'idea-page/08', go: async (p) => { await switchScope(p, 'No project'); await openIdea(p, 'Shared sign-in across all three apps'); await see(p.getByTestId('readiness-card')); } },
  { name: 'page-viewer', board: 'idea-page/08', go: async (p, data) => { await actAsViewer(p, data); await openIdea(p, COST); await see(p.getByText('Only members can promote')); } },
  { name: 'assumptions', board: 'idea-page/04', go: async (p) => { await ideaTab(p, 'assumptions'); await see(p.getByTestId('assumptions-tab')); } },
  { name: 'assumption-open', board: 'idea-page/04', go: async (p) => { await ideaTab(p, 'assumptions'); await p.getByRole('row').filter({ hasText: 'people choose a model by price' }).getByRole('button', { name: 'Open the assumption' }).click(); await see(p.getByText('In progress · Tuan Vo')); } },
  { name: 'evidence', board: 'idea-page/04', go: async (p) => { await ideaTab(p, 'evidence'); await see(p.getByTestId('evidence-tab')); } },
  { name: 'comments', board: 'idea-page/04', go: async (p) => { await ideaTab(p, 'comments'); await see(p.getByText('I want this for reviews.')); } },

  { name: 'quick-add', board: 'idea-capture-triage/02', go: async (p) => quickAdd(p, '') },
  { name: 'quick-similar', board: 'idea-capture-triage/02', go: async (p) => { await quickAdd(p, 'Show every run cost: people choose a model by price'); await see(p.getByRole('dialog').getByText('2 of 4 assumptions tested')); } },
  { name: 'quick-picture', board: 'idea-capture-triage/02', go: async (p) => { await quickAdd(p, ''); await p.getByTestId('quick-add-file').setInputFiles({ name: 'sign-in.svg.png', mimeType: 'image/png', buffer: await p.getByRole('navigation').or(p.locator('body')).first().screenshot() }); await see(p.getByRole('button', { name: 'Draw on it' })); } },
  { name: 'make-idea', board: 'idea-capture-triage/02', go: highlightInDoc },

  { name: 'triage', board: 'idea-capture-triage/04', go: async (p) => { await switchScope(p, 'All projects'); await openTriage(p); await see(p.getByRole('region', { name: 'Idea in focus' })); } },
  { name: 'triage-keep', board: 'idea-capture-triage/06', go: async (p) => triageKey(p, 'k', 'Keep this idea') },
  { name: 'triage-park', board: 'idea-capture-triage/06', go: async (p) => triageKey(p, 'p', /^Park/) },
  { name: 'triage-merge', board: 'idea-capture-triage/06', go: async (p) => triageKey(p, 'm', /^Merge/) },
  { name: 'triage-archive', board: 'idea-capture-triage/06', go: async (p) => triageKey(p, 'x', 'Archive this idea') },
  { name: 'triage-empty', board: 'idea-capture-triage/08', go: async (p) => { await switchScope(p, 'Marketing Site'); await p.getByTestId('inbox-button').click(); await see(p.getByTestId('inbox-empty')); } },
  { name: 'triage-back-from-parked', board: 'idea-capture-triage/08', go: async (p) => { await openTriage(p); await p.getByRole('complementary', { name: 'Inbox' }).getByRole('button', { name: /Voice notes on tickets/ }).click(); await see(p.getByRole('region', { name: 'Idea in focus' }).getByRole('heading', { name: 'Voice notes on tickets' })); await see(p.getByRole('region', { name: 'Idea in focus' }).getByText('Back from parked')); } },
  { name: 'triage-viewer', board: 'idea-capture-triage/08', go: async (p, data) => { await actAsViewer(p, data); await openTriage(p); await see(p.getByTestId('view-only')); } },

  { name: 'promote', board: 'idea-promote-migration/02', go: async (p) => { await promoteDialog(p, COST); await see(p.getByTestId('not-ready')); } },
  { name: 'promote-not-ready', board: 'idea-promote-migration/14', go: async (p) => { await promoteDialog(p, COST); await p.getByTestId('not-ready').waitFor(); await p.getByRole('checkbox', { name: /I understand, promote anyway/ }).check(); await p.locator('[data-testid="create-ticket"]:enabled').waitFor(); } },

  { name: 'log', board: 'idea-research-log-workspace-activity/04', go: async (p) => { await ideaTab(p, 'log'); await see(p.getByTestId('pinned-entry')); } },
  { name: 'workspace', board: 'idea-research-log-workspace-activity/06', go: async (p) => { await ideaTab(p, 'workspace'); await see(p.getByTestId('workspace-tab')); await see(p.getByText('cost-estimate.test.ts')); } },
  { name: 'activity', board: 'idea-research-log-workspace-activity/08', go: async (p) => { await ideaTab(p, 'activity'); await see(p.getByTestId('activity-tab')); const changes = p.getByRole('button', { name: 'Show changes' }); if (await changes.count()) await changes.first().click(); } },

  { name: 'ask', board: 'idea-ai-help/04', go: async (p) => { await p.getByTestId('ask-button').click(); await see(p.getByTestId('ask-panel')); } },
  { name: 'shape-empty', board: 'idea-page/06', go: async (p) => { await openIdea(p, COST); await p.getByTestId('shape-button').click(); await see(p.getByTestId('shape-empty')); await see(p.getByTestId('shape-reading').getByText(/related ticket|repo /)); } },
  { name: 'settings', board: 'idea-ai-help/06', go: async (p) => { await p.getByRole('button', { name: 'Settings' }).first().click(); await p.getByRole('button', { name: 'Idea Space' }).last().click(); await see(p.getByTestId('idea-settings')); } },

  // These ask the stand-in AI, which writes advice, an answer and a digest into the data.
  { name: 'ask-answer', board: 'idea-ai-help/04', writes: true, go: async (p, data) => { await answerAsBoard(p, data); await p.getByTestId('ask-button').click(); await p.getByTestId('ask-panel').getByText('What should we test next?').click(); await see(p.getByTestId('ask-answer').getByText('Create test ticket')); } },
  { name: 'shape', board: 'idea-page/06', writes: true, go: shapeAsBoard },
  { name: 'triage-advice', board: 'idea-ai-help/03', writes: true, go: async (p, data) => { await adviseAsBoard(p, data); await openTriage(p); await see(p.getByTestId('advice-card')); } },
  { name: 'digest', board: 'idea-ai-help/05', writes: true, go: async (p) => { await openTriage(p); await writeDigest(p); await p.getByTestId('triage-back').click(); await see(p.getByTestId('digest-card').getByText('Two ideas have not moved for a month.')); } },

  // Closes the test ticket of the run-cost idea; the states after it only promote the idea.
  { name: 'page-test-closed', board: 'idea-page/08', writes: true, go: async (p, data) => { await closeTest(p, data); await openIdea(p, COST); await see(p.getByTestId('test-result')); } },

  // These promote the run-cost idea, so they come after every state that counts it as Exploring.
  { name: 'promoted', board: 'idea-promote-migration/04', writes: true, go: async (p, data) => openBuildingIdea(p, data) },
  { name: 'ticket', board: 'idea-promote-migration/08', writes: true, go: async (p, data) => { await openPromotedTicket(p, data); await see(p.getByRole('dialog').getByTestId('started-as-idea')); } },
  { name: 'board', board: 'idea-promote-migration/06', writes: true, go: async (p, data) => { await openPromotedTicket(p, data); await p.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click(); await p.getByRole('dialog').waitFor({ state: 'detached' }); await see(p.getByRole('button', { name: 'New Ticket' })); await see(p.getByText(COST)); } },
];

/** Sets what the stand-in AI answers from now on: AI_ANSWERS with `more` over it. */
function answers(data, more = {}) {
  data.server.fake({ FAKE_CLAUDE_MODE: 'assistant', FAKE_CLAUDE_ASSISTANT_BY_SKILL: JSON.stringify({ ...AI_ANSWERS, ...more }) });
}

/** The conversation the Shape with AI board draws: drafts with one added, then a question. */
async function shapeAsBoard(p, data) {
  answers(data, {
    'idea-shape': {
      assumptions: [
        { text: 'People choose a model by price, so showing cost will change which they pick.', impact: 'high' },
        { text: 'The token price table can be kept up to date without manual work.', impact: 'high' },
        { text: 'Estimates are close enough to real cost that nobody feels misled.', impact: 'medium' },
      ],
    },
  });
  await ideaTab(p, 'assumptions');
  await p.getByTestId('shape-button').click();
  const panel = p.getByTestId('shape-panel');
  await panel.getByRole('button', { name: 'Suggest assumptions', exact: true }).click();
  await panel.getByRole('button', { name: 'Add', exact: true }).first().click();
  await see(panel.getByRole('button', { name: 'Add the other 2' }));
  answers(data, { 'idea-shape': { answer: 'Ask 3 members which model they picked last week and why. It takes one afternoon and needs no code. If fewer than 2 say price mattered, the idea is weaker than it looks.' } });
  await panel.getByRole('textbox', { name: 'Ask about this idea' }).fill('What is the cheapest test for the first one?');
  await panel.getByRole('button', { name: 'Send' }).click();
  await see(panel.getByText('Ask 3 members which model'));
  answers(data);
}

/** The advice the triage board draws, one idea per request so that each gets its own. */
async function adviseAsBoard(p, data) {
  const { cost, cost2, voice, guests, split } = data.ideas;
  const advice = [
    [cost2, { action: 'merge', target_id: cost.id, confidence: 'high', reason: 'Both ask for cost on the run card.', reasons: ['Same goal: show cost on the run card.', 'Same source: both come from questions about the cost of a run.', 'The older idea already has 2 of 4 assumptions tested; this one adds a new quote.'] }],
    [voice, { action: 'park', park_days: 90, confidence: 'medium', reason: 'You parked this before for \u201cwait for the mobile app\u201d, and mobile voice is not started.' }],
    [guests, { action: 'archive', archive_reason: 'done', confidence: 'high', reason: 'Guests can already comment through a shared link, so this is covered.' }],
    [split, { action: 'none', confidence: 'low', reason: 'Too little to judge.' }],
  ];
  for (const [idea, answer] of advice) {
    answers(data, { 'idea-triage': answer });
    const res = await p.request.post(`${data.server.base}/api/idea-ai/advice`, { data: { idea_ids: [idea.id] } });
    if (!res.ok()) throw new Error(`advice ${res.status()} ${await res.text()}`);
  }
  answers(data);
  await p.reload();
  await p.getByRole('button', { name: 'Idea Space' }).click();
}

/** The answer the Ask board draws, with the ids of the seeded ideas. */
async function answerAsBoard(p, data) {
  const idea = await (await p.request.get(`${data.server.base}/api/idea-tickets/${data.ideas.cost.id}`)).json();
  const rows = idea.assumption_records ?? idea.assumptions;
  const price = rows.find((a) => a.text === 'The price table can be kept up to date');
  const choose = rows.find((a) => a.text === 'People choose a model by price');
  const test = choose.test_ticket_id;
  answers(data, {
    'idea-ask': {
      answer: `Test **\u201cthe price table can be kept up to date\u201d** next. It is high impact, it has no evidence, and no test exists yet.\n\nThe other open high-impact assumption, **\u201cpeople choose a model by price\u201d**, is already being tested${test ? ` in ${test}` : ''}.`,
      sources: [{ id: idea.id }, ...(test ? [{ id: test }] : []), { id: data.doc.id }],
      actions: [{ kind: 'create_test_ticket', assumption_id: price.id }, { kind: 'open_idea', idea_id: idea.id }],
    },
  });
}

/** What the stand-in AI answers, by skill. */
export const AI_ANSWERS = {
  'idea-triage': { action: 'park', reason: 'Not a priority this quarter.', confidence: 'medium', park_days: 14 },
  'idea-ask': { answer: 'Start with the price question.', sources: [], actions: [] },
  'idea-digest': { text: 'Two ideas have not moved for a month.' },
};
