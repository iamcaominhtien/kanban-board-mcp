const test = require('node:test');
const assert = require('node:assert/strict');
const screens = require('../home-screens');

const display = (id, label, x, { w = 1920, h = 1080, internal = false, y = 0 } = {}) => ({
  id,
  label,
  internal,
  bounds: { x, y, width: w, height: h },
  size: { width: w, height: h },
  scaleFactor: 1,
});
const laptop = (id = 1, x = 0) => display(id, 'Built-in Retina Display', x, { w: 1512, h: 982, internal: true });
const wide = (id = 2, x = 1512) => display(id, 'DELL U3423WE', x, { w: 3440, h: 1440 });
const tall = (id = 3, x = 4952) => display(id, 'DELL P2419H', x, { w: 1080, h: 1920 });

/** The app as it goes: what is stored, what the session holds, and a restart that forgets the session. */
function book(before = { had: false, displays: 'main' }) {
  const state = { entries: [], alone: null, session: new Map(), now: 1000 };
  return {
    state,
    see(displays, primaryId = displays[0]?.id) {
      state.now += 1000;
      const result = screens.identify({
        displays,
        primaryId,
        stored: state.entries,
        alone: state.alone,
        session: state.session,
        before,
        now: state.now,
      });
      state.entries = result.entries;
      state.alone = result.alone;
      return result.connected;
    },
    /** A cable is pulled: what was said of that display is forgotten. */
    unplug(id) {
      state.session.delete(id);
    },
    restart() {
      state.session.clear();
    },
    entry: (key) => state.entries.find((e) => e.key === key),
    set(key, change) {
      state.entries = screens.update(state.entries, key, change);
    },
  };
}

const keys = (connected) => connected.map((c) => c.key);
const keyOfId = (connected, id) => connected.find((c) => c.display.id === id)?.key;

test('the main screen has the setup of before; a later one is new and shows the painting only', () => {
  const app = book();
  app.see([laptop()]);
  assert.equal(app.entry('s1').set_up, true);
  assert.equal(app.entry('s1').layout, 'board-shelf');
  assert.equal(app.entry('s1').lock, 'board');
  app.set('s1', { project: 'p1', days: 14 });
  const connected = app.see([laptop(), wide()], 1);
  const fresh = app.entry(keyOfId(connected, 2));
  assert.deepEqual(
    [fresh.name, fresh.set_up, fresh.layout, fresh.lock, fresh.project, fresh.days, fresh.background],
    ['DELL U3423WE', false, 'picture', 'picture', 'p1', 14, 'starry'],
  );
  assert.equal(screens.showsTickets(fresh, app.state.entries), false);
});

test('the same screen after a restart with another Display.id', () => {
  const app = book();
  app.see([laptop(), wide()], 1);
  app.set('s2', { layout: 'side', project: 'all' });
  app.restart();
  const connected = app.see([laptop(71), wide(72)], 71);
  assert.equal(keyOfId(connected, 72), 's2');
  assert.equal(app.entry('s2').layout, 'side');
});

test('another resolution, or turned upright, is the same screen', () => {
  const app = book();
  app.see([laptop(), wide()], 1);
  app.set('s2', { layout: 'shelf' });
  const connected = app.see([laptop(), display(9, 'DELL U3423WE', 1512, { w: 1440, h: 3440 })], 1);
  assert.equal(keyOfId(connected, 9), 's2');
  assert.deepEqual([app.entry('s2').match.w, app.entry('s2').match.h], [1440, 3440]);
});

test('one missing keeps its setup, and has it again when it is back', () => {
  const app = book();
  app.see([laptop(), wide(), tall()], 1);
  app.set('s2', { layout: 'side' });
  app.set('s3', { layout: 'shelf' });
  app.unplug(2);
  assert.deepEqual(keys(app.see([laptop(), tall()], 1)), ['s1', 's3']);
  const back = app.see([laptop(), wide(22), tall()], 1);
  assert.equal(keyOfId(back, 22), 's2');
  assert.equal(app.state.entries.length, 3);
});

test('the built-in screen is known with or without a name, and the main screen changing moves nothing', () => {
  const app = book();
  app.see([laptop(), wide()], 1);
  app.set('s2', { layout: 'side' });
  const connected = app.see([display(1, '', 0, { w: 1512, h: 982, internal: true }), wide()], 2);
  assert.deepEqual([keyOfId(connected, 1), keyOfId(connected, 2)], ['s1', 's2']);
  assert.equal(app.entry('s2').layout, 'side');
});

test('a connector or generic label is no name, and eDP is built in', () => {
  for (const label of ['HDMI-1', 'HDMI-A-1', 'DP-2', 'DisplayPort-0', 'DVI-D-0', 'VGA-1', 'Virtual-1', 'XWAYLAND0', 'Unknown Display', '']) {
    assert.equal(screens.describe(display(1, label, 0)).label, '', label);
  }
  assert.equal(screens.describe(display(1, 'eDP-1', 0)).internal, true);
  assert.equal(screens.describe(display(1, 'DELL U2720Q', 0)).label, 'DELL U2720Q');
});

const twin = (id, x) => display(id, 'DELL U2720Q', x, { w: 2560, h: 1440 });

test('two equal screens go by their place, left to right', () => {
  const app = book();
  app.see([twin(1, 0), twin(2, 2560)], 1);
  app.set('s2', { layout: 'shelf' });
  app.restart();
  const connected = app.see([twin(8, 2560), twin(9, 0)], 9);
  assert.equal(keyOfId(connected, 8), 's2');
  assert.equal(keyOfId(connected, 9), 's1');
});

test('two equal screens stay apart when the desktop moves both', () => {
  const app = book();
  app.see([laptop(), twin(2, 1512), twin(3, 4072)], 1);
  app.set('s3', { layout: 'shelf' });
  const connected = app.see([laptop(), twin(2, -5120), twin(3, -2560)], 1);
  assert.equal(keyOfId(connected, 2), 's2');
  assert.equal(keyOfId(connected, 3), 's3');
});

test('one of two equal screens alone gets the setup that shows less, and both are right when back', () => {
  const app = book();
  app.see([laptop(), twin(2, 1512), twin(3, 4072)], 1);
  app.set('s2', { layout: 'board' });
  app.set('s3', { layout: 'picture' });
  app.unplug(3);
  // the one left stands where the board's was: still the picture, for it may be the other one
  assert.equal(keyOfId(app.see([laptop(), twin(2, 1512)], 1), 2), 's3');
  const both = app.see([laptop(), twin(2, 1512), twin(4, 4072)], 1);
  assert.equal(keyOfId(both, 2), 's2');
  assert.equal(keyOfId(both, 4), 's3');
});

test('a second screen of a known name that stands elsewhere makes both new, and keeps the old setup', () => {
  const app = book();
  app.see([laptop(), twin(2, 1512)], 1);
  app.set('s2', { layout: 'board' });
  const connected = app.see([laptop(), twin(5, -2560), twin(6, 9000)], 1);
  for (const id of [5, 6]) assert.equal(screens.showsTickets(app.entry(keyOfId(connected, id)), app.state.entries), false);
  assert.equal(app.entry('s2').layout, 'board');
});

const plain = (id, x, size = { w: 1920, h: 1080 }) => display(id, 'HDMI-1', x, size);

test('one screen without a name alone is known after each of three restarts, and nothing is asked', () => {
  const app = book();
  app.see([plain(1, 0)]);
  app.set('s1', { layout: 'shelf' });
  for (const id of [2, 3, 4]) {
    app.restart();
    const [only] = app.see([plain(id, 0)]);
    assert.deepEqual([only.key, only.ask], ['s1', null]);
  }
  assert.equal(app.state.entries.length, 1);
});

test('a second screen without a name shows the painting and asks; only Yes brings the setup back', () => {
  const app = book();
  app.see([laptop(), plain(2, 1512)], 1);
  app.set('s2', { layout: 'board' });
  app.unplug(2);
  app.see([laptop()], 1);
  // a projector of the same size at the same place
  const connected = app.see([laptop(), plain(3, 1512)], 1);
  const there = connected.find((c) => c.display.id === 3);
  assert.equal(there.ask, 's2');
  assert.notEqual(there.key, 's2');
  assert.equal(screens.showsTickets(app.entry(there.key), app.state.entries), false);
  // asked again at the next look, and after a restart
  assert.equal(app.see([laptop(), plain(3, 1512)], 1)[1].ask, 's2');
  app.restart();
  assert.equal(app.see([laptop(), plain(4, 1512)], 1)[1].ask, 's2');
  assert.equal(app.state.entries.length, 3, 'the place for the new screen is used again');
  // Yes
  app.state.session.set(4, { key: 's2', ask: null });
  const yes = app.see([laptop(), plain(4, 1512)], 1)[1];
  assert.deepEqual([yes.key, yes.ask], ['s2', null]);
});

test('the only screen is not the known one when it has another size', () => {
  const app = book();
  app.see([plain(1, 0)]);
  app.restart();
  const [only] = app.see([plain(2, 0, { w: 1280, h: 800 })]);
  assert.notEqual(only.key, 's1');
  assert.equal(only.ask, 's1');
});

test('the screen a question asks about is not taken for a mirrored copy', () => {
  const entry = (key, w, used) => ({ key, match: { label: '', internal: false, w, h: 600 }, used });
  const displays = [1, 2, 3].map((id) => ({ id, label: '', bounds: { x: id === 1 ? 0 : 800, y: 0, width: 800, height: 600 } }));
  const entries = [entry('s1', 800, 1), entry('s2', 800, 9), entry('s3', 800, 2), entry('s4', 800, 3)];
  assert.deepEqual(screens.mirroredKeys(displays, 1, entries, ['s1', 's3']), ['s2']);
  assert.deepEqual(screens.mirroredKeys(displays, 1, entries, ['s1', 's3', 's2']), ['s4']);
});

test('mirrored screens are one screen', () => {
  const app = book();
  const connected = app.see([laptop(), display(2, 'EPSON PJ', 0, { w: 1512, h: 982 })], 1);
  assert.equal(connected.length, 1);
});

test('what an owner chose for other displays before holds for the screens of the first start only', () => {
  for (const [displays, shows, follows] of [
    ['main', false, null],
    ['all', true, 's1'],
  ]) {
    const app = book({ had: true, displays });
    app.see([laptop(), wide()], 1);
    const other = app.entry('s2');
    assert.deepEqual([other.set_up, other.same_as, other.layout, other.lock], [true, follows, 'picture', 'picture']);
    assert.equal(screens.showsTickets(other, app.state.entries), shows);
    const later = app.see([laptop(), wide(), tall()], 1);
    assert.equal(app.entry(keyOfId(later, 3)).set_up, false);
  }
});

test('calls come where the pointer is, else on the main screen, else on another that shows tickets', () => {
  const app = book();
  const all = [laptop(), wide(), tall()];
  const connected = app.see(all, 1);
  const call = (pointer, primaryId = 1) =>
    screens.screenForCalls({ connected, entries: app.state.entries, primaryId, pointer });
  app.set('s2', { layout: 'side' });
  assert.equal(call({ x: 2000, y: 10 }), 's2', 'under the pointer');
  assert.equal(call({ x: 5000, y: 10 }), 's1', 'the pointer is on a new screen');
  assert.equal(call({ x: 5000, y: 10 }, 3), 's1', 'the new screen is the main one');
  app.set('s1', { layout: 'picture' });
  assert.equal(call({ x: 10, y: 10 }), 's2', 'the main one shows only a picture');
  app.set('s2', { show: 'nothing' });
  assert.equal(call({ x: 2000, y: 10 }), null);
});

test('Same as follows all but Show, keeps what was its own, and writes to the shared setup', () => {
  const app = book();
  app.see([laptop(), wide(), tall()], 1);
  app.set('s2', { layout: 'side' });
  app.set('s3', { same_as: 's2' });
  assert.equal(screens.effective(app.entry('s3'), app.state.entries).layout, 'side');
  app.set('s3', { days: 30 });
  assert.equal(app.entry('s2').days, 30);
  app.set('s3', { show: 'nothing' });
  assert.equal(app.entry('s2').show, 'home');
  // no chain
  app.set('s2', { same_as: 's1' });
  assert.equal(app.entry('s3').same_as, 's1');
  app.set('s1', { same_as: 's2' });
  assert.equal(app.entry('s1').same_as, null);
  app.set('s3', { same_as: null });
  assert.equal(screens.effective(app.entry('s3'), app.state.entries).layout, 'picture');
});

test('Copy from, Swap and Forget', () => {
  const app = book();
  app.see([laptop(), wide(), tall()], 1);
  app.set('s2', { layout: 'side', project: 'p2' });
  app.set('s3', { same_as: 's2' });
  app.state.entries = screens.copy(app.state.entries, 's1', 's2');
  assert.deepEqual([app.entry('s1').layout, app.entry('s1').project, app.entry('s1').name], ['side', 'p2', 'Built-in']);
  app.set('s1', { layout: 'board' });
  app.state.entries = screens.swap(app.state.entries, 's1', 's2');
  assert.deepEqual([app.entry('s1').layout, app.entry('s2').layout, app.entry('s3').same_as], ['side', 'board', 's1']);
  app.state.entries = screens.forget(app.state.entries, 's1');
  assert.equal(app.entry('s1'), undefined);
  assert.equal(app.entry('s3').same_as, null);
});

test('a screen that only followed the forgotten one is left with the painting, not with counts', () => {
  const app = book();
  app.see([laptop(), wide(), tall()], 1);
  app.set('s2', { layout: 'side' });
  app.set('s3', { same_as: 's2' });
  app.state.entries = screens.forget(app.state.entries, 's2');
  assert.deepEqual(Object.values(app.entry('s3').own.picture), [[], [], [], []]);
  // one with a layout of its own gets that back untouched
  app.set('s3', { layout: 'board', same_as: 's1' });
  app.state.entries = screens.forget(app.state.entries, 's1');
  assert.deepEqual([app.entry('s3').layout, app.entry('s3').same_as], ['board', null]);
});

test('a stored list with odd values is read with the defaults, and unknown entries are left out', () => {
  const read = screens.readScreens([
    { key: 's1', match: { label: 'x' }, layout: 'board_shelf', days: 'many', show: 'all', own: 3 },
    { key: '../x', match: {} },
    null,
  ]);
  assert.equal(read.length, 1);
  assert.deepEqual([read[0].layout, read[0].days, read[0].show, read[0].set_up], ['picture', 7, 'home', false]);
  assert.deepEqual(screens.readScreens(undefined), []);
});

test('of two equal screens, one never set up, the one left alone does not take the board with it', () => {
  const twin = (id, x) => display(id, 'DELL U2720Q', x, { w: 2560, h: 1440 });
  const app = book();
  app.see([twin(1, 0)]);
  app.see([twin(1, 0), twin(2, 2560)], 1);
  assert.equal(app.entry('s2').set_up, false);
  app.restart();
  // the left one is gone and the system moved the other into its place
  const [only] = app.see([twin(2, 0)], 2);
  assert.equal(screens.showsTickets(app.entry(only.key), app.state.entries), false);
  // both back: each is itself again
  const back = app.see([twin(1, 0), twin(2, 2560)], 1);
  assert.deepEqual([keyOfId(back, 1), keyOfId(back, 2)], ['s1', 's2']);
});

test('one screen without a name whose size changed is still asked about at the next look and after a restart', () => {
  const plain = (id, w, h) => display(id, '', 0, { w, h });
  const app = book();
  app.see([plain(1, 1920, 1080)]);
  app.unplug(1);
  const asked = app.see([plain(2, 1280, 720)]);
  assert.equal(asked[0].ask, 's1');
  assert.deepEqual(keys(app.see([plain(2, 1280, 720)])), keys(asked));
  assert.equal(app.see([plain(2, 1280, 720)])[0].ask, 's1');
  app.restart();
  assert.equal(app.see([plain(2, 1280, 720)])[0].ask, 's1');
});

test('the other screens of before that showed the painting show no counter either', () => {
  const app = book({ had: true, displays: 'main' });
  app.see([laptop(), wide()], 1);
  const other = app.entry('s2');
  assert.deepEqual([other.set_up, other.layout, other.lock], [true, 'picture', 'picture']);
  assert.deepEqual(other.own, { picture: { '16:10': [], '16:9': [], '21:9': [], '9:16': [] } });
});

test('a stored layout this version does not know shows the picture, not the board', () => {
  const [read] = screens.readScreens([
    { key: 's1', match: { label: 'X', w: 1, h: 1 }, layout: 'from-the-future', set_up: true },
  ]);
  assert.equal(read.layout, 'picture');
});
