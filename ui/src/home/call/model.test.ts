/** The table of `design/detail/call.md`, "What a click does to each question", on a fixed clock. */
import { describe, expect, it } from 'vitest';
import {
  answered,
  bring,
  DIM_MS,
  EMPTY,
  nextTime,
  notPutOff,
  putOff,
  read,
  settle,
  showAgain,
  undone,
  type Given,
  type Line,
  type Model,
} from './model';

const NEWS = 'news:KAN-9:now';
const ids = (...list: string[]) => list.map((id) => ({ id, dueAt: null }));
const given = (over: Partial<Given> = {}): Given => ({
  quiet: false,
  busy: false,
  open: ids('a', 'b', 'c'),
  mine: new Set(),
  ...over,
});
const line = (id: string, now: number, fromAll = false): Line => ({
  id,
  who: id,
  words: 'Yes',
  endsAt: now + 10_000,
  fromAll,
});
const places = (m: Model) => ({ front: m.front, row: m.row, later: Object.keys(m.later) });

describe('a call', () => {
  const first = settle(EMPTY, given(), 0);

  it('brings the first forward with one dim and one sound, and the others wait', () => {
    expect(places(first)).toEqual({ front: 'a', row: ['b', 'c'], later: [] });
    expect([first.how, first.chime, first.dimUntil]).toEqual(['run', 1, DIM_MS]);
    // the dim ends at 8 s and does not come back
    expect(nextTime(first, 7999)).toBe(DIM_MS);
    const later = settle(first, given(), DIM_MS + 1);
    expect([later.dimUntil, later.chime]).toEqual([DIM_MS, 1]);
  });

  it('brings the next one 1.2 s after an answer, without another sound', () => {
    const sent = settle(answered(first, line('a', 1000), 1000), given({ open: ids('b', 'c') }), 1000);
    expect([sent.front, sent.cheer?.id]).toEqual([null, 'a']);
    expect(settle(sent, given({ open: ids('b', 'c') }), 2199).front).toBeNull();
    const next = settle(sent, given({ open: ids('b', 'c') }), 2200);
    expect([next.front, next.row, next.chime, next.dimUntil]).toEqual(['b', ['c'], 1, 0]);
  });

  it('takes one back in front while nobody is there, else into the row', () => {
    const open = given({ open: ids('a', 'b', 'c') });
    const sent = answered(first, line('a', 0), 0);
    expect(undone(sent, 'a', ['a', 'b', 'c'], 500).front).toBe('a');
    const next = settle(sent, open, 1200);
    expect(places(undone(next, 'a', ['a', 'b', 'c'], 1500))).toEqual({ front: 'b', row: ['a', 'c'], later: [] });
  });

  it('keeps one put off until 10 minutes, waves once, and then only waits', () => {
    const open = given({ open: ids('a') });
    const alone = settle(EMPTY, open, 0);
    const off = settle(putOff(alone, 'a', 600_000), open, 100);
    expect(places(off)).toEqual({ front: null, row: [], later: ['a'] });
    expect(settle(off, open, 599_000).wave).toBeNull();
    const waves = settle(off, open, 600_000);
    expect(waves.wave?.ids).toEqual(['a']);
    const quiet = settle(waves, open, 602_000);
    expect([quiet.wave, quiet.front, quiet.chime]).toEqual([null, null, 1]);
    expect(settle(quiet, open, 1_500_000).wave).toBeNull();
    expect(showAgain(quiet, ['a'], 1_500_000).front).toBe('a');
  });

  it('waves from every card whose reminder falls due at once', () => {
    const open = given({ open: ids('a', 'b') });
    let m = settle(putOff(settle(EMPTY, open, 0), 'a', 600_000), open, 100);
    m = settle(putOff(settle(m, open, 2000), 'b', 600_000), open, 2100);
    expect(settle(m, open, 600_000).wave?.ids).toEqual(['a', 'b']);
  });

  it('forgets one that is over once the board lists it no more, and keeps it while an answer is listed', () => {
    let m = settle(answered(first, line('a', 0), 0), given({ open: ids('b', 'c') }), 0);
    m = settle(m, given({ open: ids('b', 'c'), mine: new Set(['a']) }), 10_000);
    expect(m.done).toEqual(['a']);
    m = settle(m, given({ open: ids('b', 'c') }), 15_000);
    expect(m.done).toEqual([]);
  });

  it('puts one that falls due while another is in front into the row, without a wave', () => {
    const off = settle(putOff(first, 'a', 600_000), given(), 0);
    expect(off.front).toBe('b');
    const due = settle(off, given(), 600_000);
    expect([places(due), due.wave]).toEqual([{ front: 'b', row: ['a', 'c'], later: [] }, null]);
  });

  it('brings one back when "Later" did not reach the board', () => {
    const off = settle(putOff(first, 'a', 600_000), given(), 0);
    expect(places(notPutOff(off, 'a', ['a', 'b', 'c'], 1))).toEqual({ front: 'b', row: ['a', 'c'], later: [] });
  });

  it('swaps the one in front with the one clicked in the row', () => {
    expect(places(bring(first, 'c', ['a', 'b', 'c'], 1))).toEqual({ front: 'c', row: ['a', 'b'], later: [] });
  });

  it('lets nobody step forward while "Send all" can be taken back', () => {
    let m = answered(first, line('a', 0, true), 0);
    m = answered(m, line('b', 0, true), 0);
    m = settle(m, given({ open: ids('c') }), 0);
    expect(places(m)).toEqual({ front: null, row: ['c'], later: [] });
    expect(settle(m, given({ open: ids('c') }), 9999).front).toBeNull();
    expect(settle(m, given({ open: ids('c') }), 10_000).front).toBe('c');
    // an Undo brings that one forward, and it alone
    expect(places(undone(m, 'b', ['a', 'b', 'c'], 5000))).toEqual({ front: 'b', row: ['c'], later: [] });
  });

  it('stays quiet while it has to, and stands there afterwards without run, dim or sound', () => {
    const hidden = settle(EMPTY, given({ quiet: true }), 0);
    expect([hidden.front, hidden.chime]).toEqual([null, 0]);
    const seen = settle(hidden, given(), 5000);
    expect([seen.front, seen.how, seen.chime, seen.dimUntil]).toEqual(['a', 'stand', 0, 0]);
  });

  it('waits while you type, and then runs in with its sound', () => {
    const held = settle(EMPTY, given({ busy: true }), 0);
    expect(held.front).toBeNull();
    const free = settle(held, given(), 3000);
    expect([free.front, free.how, free.chime]).toEqual(['a', 'run', 1]);
  });

  it('lets news call only behind a question', () => {
    const alone = settle(EMPTY, given({ open: ids(NEWS) }), 0);
    expect([alone.front, alone.chime]).toEqual([null, 0]);
    expect(settle(alone, given({ open: ids('a', NEWS) }), 1).row).toEqual([]);
    const with_ = settle(EMPTY, given({ open: ids(NEWS, 'a') }), 0);
    expect([with_.front, with_.row]).toEqual(['a', [NEWS]]);
    expect(read(with_, NEWS).row).toEqual([]);
  });

  it('drops one that left the board, and asks why when it was in front', () => {
    const gone = settle(first, given({ open: ids('b') }), 100);
    expect([gone.front, gone.ended?.id, gone.ended?.words, gone.row]).toEqual(['a', 'a', '', ['b']]);
    const mine = settle(first, given({ open: ids('b'), mine: new Set(['a']) }), 100);
    expect([mine.front, mine.ended]).toEqual(['b', null]);
  });

  it('says that nothing waits for 2 s after the last one', () => {
    const open = given({ open: [] });
    const sent = settle(answered(settle(EMPTY, given({ open: ids('a') }), 0), line('a', 0), 0), open, 0);
    const done = settle(sent, open, 1200);
    expect(done.allDoneUntil).toBe(3200);
  });
});
