const test = require('node:test');
const assert = require('node:assert');
const { createScreenBook } = require('../home-screen-book');

const display = (id, x, label = '') => ({
  id,
  label,
  bounds: { x, y: 0, width: 800, height: 600 },
  size: { width: 800, height: 600 },
  scaleFactor: 1,
});

function world(preferences, displays = [display(1, 0, 'Acme A'), display(2, 800, 'Acme B')]) {
  const stored = structuredClone(preferences);
  const writes = [];
  const book = createScreenBook({
    screen: { getAllDisplays: () => displays, getPrimaryDisplay: () => displays[0] },
    read: () => stored,
    save: (change) => (writes.push(change), Object.assign(stored, change), true),
    now: () => 1000,
  });
  book.sync();
  return { stored, writes, book, displays };
}

const BEFORE = {
  version: 1,
  start: 'side',
  startProject: 'p-1',
  project: 'p-2',
  days: 30,
  movement: 'calm',
  background: 'magpie',
  backlog: false,
  suggest: false,
  own: { side: { '16:9': [] } },
};

test('what Home remembered before becomes the main screen, and holds on the others that were there', () => {
  const { book } = world({ homeIntroduced: true, home: { displays: 'main' } });
  assert.strictEqual(book.toAdopt(), true);
  book.adopt(BEFORE);
  assert.strictEqual(book.toAdopt(), false);
  assert.deepStrictEqual(book.settings('s1'), {
    version: 1,
    start: 'side',
    startProject: 'p-1',
    project: 'p-2',
    days: 30,
    movement: 'calm',
    background: 'magpie',
    own: { side: { '16:9': [] } },
    backlog: false,
    suggest: false,
    lock: { show: 'board' },
  });
  const other = book.effectiveOf('s2');
  assert.deepStrictEqual([other.layout, other.days, other.movement, other.project], ['picture', 30, 'calm', 'p-1']);
  assert.strictEqual(other.background, 'magpie');
  // taken over once: a later kb.home.v1 changes nothing
  book.adopt({ ...BEFORE, days: 1 });
  assert.strictEqual(book.settings('s1').days, 30);
});

test('a new owner has a new second screen, whatever the old switch for other displays said', () => {
  const { book } = world({ homeIntroduced: true, home: { newOwner: true, displays: 'all' } });
  assert.deepStrictEqual(
    book.entries().map((e) => e.set_up),
    [true, false],
  );
});

test('each screen keeps its own painting', () => {
  const { book } = world({ homeIntroduced: true, home: { displays: 'all' } });
  book.adopt(null);
  book.act({ do: 'change', key: 's2', change: { same_as: null } });
  book.write('s2', { ...book.settings('s2'), background: 'city' });
  assert.strictEqual(book.settings('s2').background, 'city');
  assert.strictEqual(book.settings('s1').background, 'starry');
});

test('a page writes only what it changed: a follower writes the shared setup and the rest stays', () => {
  const { book } = world({ homeIntroduced: true, home: { displays: 'all' } });
  book.adopt(null);
  assert.strictEqual(book.effectiveOf('s2').same_as, 's1');
  const page = book.settings('s2');
  book.write('s2', { ...page, days: 14, askAi: false });
  assert.strictEqual(book.settings('s1').days, 14);
  assert.strictEqual(book.settings('s1').askAi, false);
  assert.strictEqual(book.effectiveOf('s2').same_as, 's1');
});

test('an unchanged write stores nothing and does not set a new screen up', () => {
  const { book, writes } = world({});
  book.adopt(null);
  const before = writes.length;
  book.write('s2', book.settings('s2'));
  assert.strictEqual(writes.length, before);
  assert.strictEqual(book.entries()[1].set_up, false);
});

test('"All runs" pins no project, and "the last one shown" keeps the one of the header', () => {
  const { book } = world({});
  book.adopt(null);
  book.act({ do: 'change', key: 's1', change: { project: 'all', last: 'p-9' } });
  assert.strictEqual(book.settings('s1').project, null);
  assert.strictEqual(book.settings('s1').startProject, undefined);
  book.act({ do: 'change', key: 's1', change: { project: null } });
  assert.strictEqual(book.settings('s1').project, 'p-9');
});

test('a project chosen for a screen in Settings is shown at once; "All runs" and "last shown" keep the header', () => {
  const { book } = world({});
  book.adopt(null);
  book.act({ do: 'change', key: 's1', change: { last: 'p-old' } });
  book.act({ do: 'change', key: 's1', change: { project: 'p-new' } });
  assert.strictEqual(book.settings('s1').project, 'p-new');
  book.act({ do: 'change', key: 's1', change: { project: null } });
  assert.strictEqual(book.settings('s1').project, 'p-new');
});

test('a copy can be taken back, until something else is changed', () => {
  const { book } = world({});
  book.adopt(null);
  book.act({ do: 'change', key: 's1', change: { layout: 'side', days: 30 } });
  const before = book.entries()[1];
  assert.strictEqual(book.act({ do: 'undo' }), false);
  book.act({ do: 'copy', key: 's2', from: 's1' });
  assert.strictEqual(book.effectiveOf('s2').layout, 'side');
  assert.strictEqual(book.act({ do: 'undo' }), true);
  assert.deepStrictEqual(book.entries()[1], before);
  assert.strictEqual(book.act({ do: 'undo' }), false);
  book.act({ do: 'copy', key: 's2', from: 's1' });
  book.act({ do: 'change', key: 's1', change: { days: 14 } });
  assert.strictEqual(book.act({ do: 'undo' }), false);
  book.act({ do: 'copy', key: 's2', from: 's1' });
  book.write('s1', { ...book.settings('s1'), movement: 'still' });
  assert.strictEqual(book.act({ do: 'undo' }), false);
});

test('the view says how high the system\u2019s bar at the bottom of each screen is', () => {
  const panel = { ...display(1, 0, 'Acme A'), workArea: { x: 0, y: 0, width: 800, height: 560 } };
  const { book } = world({}, [panel, display(2, 800, 'Acme B')]);
  assert.deepStrictEqual(
    book.view('s1').screens.map((s) => s.inset),
    [40, 0],
  );
});

test('the lock screen: what it shows is per screen, titles and widgets are one for all', () => {
  const { book } = world({ homeIntroduced: true, home: { displays: 'main' } });
  const widgets = [{ id: 'review', size: '1x1' }];
  book.adopt({ ...BEFORE, lock: { show: 'numbers', titles: 'hidden', widgets } });
  // the main screen keeps what was chosen; the screen that had the painting has the picture
  assert.deepStrictEqual([book.effectiveOf('s1').lock, book.effectiveOf('s2').lock], ['numbers', 'picture']);
  assert.deepStrictEqual(book.settings('s2').lock, { titles: 'hidden', widgets, show: 'picture' });
  book.act({ do: 'change', key: 's2', change: { lock: 'numbers' } });
  const page = book.settings('s2');
  book.write('s2', { ...page, lock: { ...page.lock, show: 'picture' } });
  assert.deepStrictEqual([book.effectiveOf('s1').lock, book.effectiveOf('s2').lock], ['numbers', 'picture']);
  book.write('s2', { ...book.settings('s2'), lock: { show: 'picture', titles: 'shown', widgets: [] } });
  assert.deepStrictEqual(book.settings('s1').lock, { titles: 'shown', widgets: [], show: 'numbers' });
});

test('a new screen has the picture on its lock screen', () => {
  const { book } = world({ homeIntroduced: true, home: { newOwner: true } });
  book.adopt(null);
  assert.deepStrictEqual([book.effectiveOf('s1').lock, book.effectiveOf('s2').lock], ['board', 'picture']);
});

test('a change a page makes by itself does not take the undo of a copy away', () => {
  const { book } = world({});
  book.adopt(null);
  book.act({ do: 'change', key: 's1', change: { layout: 'side', project: 'all' } });
  book.act({ do: 'copy', key: 's2', from: 's1' });
  book.write('s2', { ...book.settings('s2'), project: 'p-picked' });
  assert.strictEqual(book.act({ do: 'undo' }), true);
});

test('a project chosen on Home of an "All runs" screen takes the place of all runs', () => {
  const { book } = world({});
  book.adopt(null);
  book.act({ do: 'change', key: 's1', change: { project: 'all' } });
  const page = book.settings('s1');
  assert.strictEqual(page.allRuns, true);
  book.write('s1', { ...page, project: 'p-2', startProject: 'p-2' });
  assert.strictEqual(book.effectiveOf('s1').project, 'p-2');
  assert.strictEqual(book.settings('s1').allRuns, undefined);
});

test('a connected screen cannot be forgotten, and the line of a new screen is remembered', () => {
  const { book } = world({});
  assert.strictEqual(book.act({ do: 'forget', key: 's2' }), false);
  book.helloShown('s2');
  assert.strictEqual(book.entries()[1].hello_shown, true);
  assert.strictEqual(book.entries()[1].set_up, false);
});
