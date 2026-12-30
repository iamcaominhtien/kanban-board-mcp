// The control window: draws the steps once, then keeps buttons and texts in step with the app's state.

const byId = (id) => document.getElementById(id);
const updates = [];

/** Makes an element with properties and children. */
function make(tag, properties = {}, ...children) {
  const element = Object.assign(document.createElement(tag), properties);
  element.append(...children);
  return element;
}

function questionRow(step, attempt, { id, text }) {
  const buttons = ['yes', 'no'].map((value) => {
    const button = make('button', { type: 'button', textContent: value === 'yes' ? 'Yes' : 'No' });
    button.setAttribute('aria-label', `${button.textContent}: ${text}`);
    button.addEventListener('click', () => trial.answer(step, attempt, id, value));
    updates.push(({ results }) => {
      button.setAttribute('aria-pressed', String(results[step]?.[attempt]?.answers[id] === value));
    });
    return button;
  });
  return make('div', { className: 'question' }, make('span', { textContent: text }), ...buttons);
}

function noteField(step, attempt, state) {
  const saved = make('span', { className: 'quiet' });
  const field = make('textarea', { value: state.results[step]?.[attempt]?.note ?? '' });
  field.addEventListener('input', async () => {
    await trial.note(step, attempt, field.value);
    saved.textContent = ' Saved.';
  });
  return make('label', {}, 'Anything else you noticed (optional). It goes into the file you send.', saved, field);
}

/** One line under the title that says what the app saw. */
function seenText(measured, runs) {
  if (!measured || Object.keys(measured).length === 0) return '';
  if (measured.error) return `Did not work here: ${measured.error}`;
  if ('visible' in measured) return costText(measured, runs);
  return 'Tried and saved.';
}

/** The numbers of the cost test. A part without any is still to come while the test `runs`. */
function costText(measured, runs) {
  const part = (name, seen) => {
    if (seen?.measured) return `${name} ${seen.cpuPercent}% of one core, ${seen.framesAfterFirstSecond} frames`;
    return `${name} ${runs && !seen ? 'still to come' : 'not measured'}`;
  };
  return ['visible', 'visibleCalm', 'visibleSmooth', 'covered', 'battery']
    .map((id, index) => part(['Visible', 'Half the steps', 'Smoothest', 'Covered', 'On battery'][index], measured[id]))
    .join(' · ');
}

function tryBox(step, attempt, state) {
  const start = make('button', { type: 'button', textContent: 'Start', className: 'strong' });
  start.setAttribute('aria-label', `Start: ${attempt.title}`);
  start.addEventListener('click', () => trial.start(step.id, attempt.id));
  const seen = make('p', { className: 'quiet' });
  const box = make(
    'div',
    { className: 'try' },
    make('div', { className: 'head' }, make('h3', { textContent: attempt.title }), start),
  );
  if (attempt.hint) box.append(make('p', { textContent: attempt.hint }));
  box.append(seen, ...attempt.questions.map((question) => questionRow(step.id, attempt.id, question)));
  box.append(noteField(step.id, attempt.id, state));
  updates.push(({ running, results }) => {
    const runs = running?.step === step.id && running.attempt === attempt.id;
    box.classList.toggle('runs', runs);
    seen.textContent = seenText(results[step.id]?.[attempt.id]?.measured, runs);
  });
  return box;
}

function stepCard(step, index, state) {
  return make(
    'li',
    { className: 'step' },
    make(
      'div',
      { className: 'head' },
      make('h2', { textContent: `${index + 1}. ${step.title}` }),
      make('span', { className: 'quiet', textContent: step.time }),
    ),
    make('ul', { className: 'look' }, ...step.look.map((text) => make('li', { textContent: text }))),
    ...(step.more ? [make('p', { textContent: step.more })] : []),
    ...step.tries.map((attempt) => tryBox(step, attempt, state)),
  );
}

function update(state) {
  byId('now').textContent = state.text || 'Nothing is running.';
  byId('stop').hidden = !state.running;
  byId('skip').hidden = !state.canSkip;
  byId('notice').hidden = !state.notice;
  byId('notice').textContent = state.notice;
  byId('path').textContent = state.file;
  for (const refresh of updates) refresh(state);
}

async function showFile() {
  byId('content').textContent = await trial.result();
  byId('copy').textContent = 'Copy the content';
  byId('file').showModal();
}

async function open() {
  const state = await trial.state();
  byId('steps').append(...state.steps.map((step, index) => stepCard(step, index, state)));
  update(state);
  trial.on('state', update);
}

byId('stop').addEventListener('click', () => trial.stop());
byId('skip').addEventListener('click', () => trial.skip());
byId('quit').addEventListener('click', () => trial.quit());
byId('show').addEventListener('click', showFile);
byId('folder').addEventListener('click', () => trial.folder());
byId('close').addEventListener('click', () => byId('file').close());
byId('copy').addEventListener('click', async () => {
  await trial.copy();
  byId('copy').textContent = 'Copied';
});
open().catch((error) => console.error(error));
