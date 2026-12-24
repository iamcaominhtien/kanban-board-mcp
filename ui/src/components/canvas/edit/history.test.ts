import { describe, expect, test } from 'vitest';
import type { CanvasDoc } from '../../../api/canvases';
import { CanvasHistory, diffDocs, type Outcome, type Step } from './history';

const board = (id: string, x: number, extra: Record<string, unknown> = {}) => ({
  id,
  page: 'p_1',
  name: id,
  kind: 'html' as const,
  x,
  y: 0,
  w: 400,
  h: 300,
  order: 0,
  ref: null,
  content: null,
  rev: 1,
  ...extra,
});
const doc = (boards: ReturnType<typeof board>[]): CanvasDoc => ({
  format: 'kanban-canvas',
  version: 1,
  pages: [{ id: 'p_1', name: 'Page 1', rev: 1 }],
  boards,
  notes: [],
  arrows: [],
  labels: [],
});
const step = (before: CanvasDoc, after: CanvasDoc): Step => ({ kind: 'plane', changes: diffDocs(before, after) });
const done = (o: Outcome) => {
  expect(o.kind).toBe('done');
  return (o as Extract<Outcome, { kind: 'done' }>).doc;
};
const xs = (d: CanvasDoc) => d.boards.map((b) => `${b.id}:${b.x}`).sort();

describe('one history, item by item', () => {
  test("another person's change to another frame stays, and the step is undone without asking", () => {
    const h = new CanvasHistory();
    const start = doc([board('b_1', 0), board('b_2', 500)]);
    const moved = doc([board('b_1', 100), board('b_2', 500)]);
    h.record(step(start, moved));
    const theirs = doc([board('b_1', 100, { rev: 7 }), board('b_2', 900, { rev: 8 })]);
    expect(xs(done(h.undo({ doc: theirs })))).toEqual(['b_1:0', 'b_2:900']);
  });

  test('a hand edit that came to nothing is dropped with nothing to redo, unless something was done since', () => {
    const h = new CanvasHistory();
    const hand = (tag: number, before: string, after: string): Step =>
      ({ kind: 'frame', boardId: 'b_1', name: 'b_1', tag, before, after, path: 'index.html' }) as Step;
    h.record(hand(1, 'a', 'b'));
    h.record(hand(2, 'b', 'c'));
    expect(h.dropFrame(1)).toBeNull();
    expect(h.dropFrame(2)).toEqual({ boardId: 'b_1', text: 'b', last: true });
    expect(h.textsOf('b_1')).toEqual(['a', 'b']);
    expect(h.textsOf('b_2')).toEqual([]);
    expect(h.canRedo()).toBe(false);
  });

  describe('a picture that arrives after something else was done', () => {
    const hand = (tag: number, before: string, after: string): Step => ({
      kind: 'frame',
      boardId: 'b_1',
      tag,
      before,
      after,
      path: 'index.html',
    });
    const box = '<img alt="">';
    const shown = '<img alt="a" src="a.png">';
    const two = () => {
      const h = new CanvasHistory();
      h.record(hand(1, '<p>a</p>', `<p>a</p>${box}`));
      h.record(hand(2, `<p>a</p>${box}`, `<p>a</p>${box}${box}`));
      h.record(hand(3, `<p>a</p>${box}${box}`, `<p>b</p>${box}${box}`));
      return h;
    };
    test('belongs to the step that made its box: undo never shows the empty box', () => {
      const h = two();
      expect(h.mergeFrame(1, `<p>b</p>${shown}${box}`, `<p>b</p>${box}${box}`)).toBe('older');
      expect(h.mergeFrame(2, `<p>b</p>${shown}${shown}`, `<p>b</p>${shown}${box}`)).toBe('older');
      expect(h.textsOf('b_1')).toEqual([
        '<p>a</p>',
        `<p>a</p>${shown}`,
        `<p>a</p>${shown}`,
        `<p>a</p>${shown}${shown}`,
        `<p>a</p>${shown}${shown}`,
        `<p>b</p>${shown}${shown}`,
      ]);
    });
    test('leaves nothing behind when it was refused, also for what was undone', () => {
      const h = two();
      h.undo({ doc: doc([]), frameText: () => `<p>b</p>${box}${box}` });
      expect(h.dropFrame(1)).toEqual({ boardId: 'b_1', text: `<p>a</p>${box}`, last: false });
      expect(h.textsOf('b_1')).toEqual(['<p>a</p>', `<p>a</p>${box}`, `<p>a</p>${box}`, `<p>b</p>${box}`]);
      expect(h.canRedo()).toBe(true);
    });
    test('is forgotten when it was taken out on its way, by Delete and by Undo', () => {
      const h = new CanvasHistory();
      h.record(hand(1, '<p>a</p>', `<p>a</p>${box}`));
      h.record(hand(2, `<p>a</p>${box}`, `<p>b</p>${box}`));
      h.record(hand(3, `<p>b</p>${box}`, '<p>b</p>'));
      expect(h.dropGone(1)).toBe(true);
      expect(h.textsOf('b_1')).toEqual(['<p>a</p>', '<p>b</p>']);

      h.record(hand(4, '<p>b</p>', `<p>b</p>${box}`));
      h.undo({ doc: doc([]), frameText: () => `<p>b</p>${box}` });
      expect(h.dropGone(4)).toBe(true);
      expect(h.canRedo()).toBe(false);
      expect(h.dropGone(9)).toBe(false);
    });
    test('changes nothing when its box was changed since', () => {
      const h = two();
      const wide = '<img alt="" width="9">';
      h.record(hand(4, `<p>b</p>${box}${box}`, `<p>b</p>${box}${wide}`));
      const was = h.textsOf('b_1');
      expect(h.mergeFrame(2, `<p>b</p>${box}${shown}`, `<p>b</p>${box}${wide}`)).toBeNull();
      expect(h.textsOf('b_1')).toEqual(was);
    });
  });

  test('a step on a frame changed since asks first; "Undo anyway" takes back only what the step changed', () => {
    const h = new CanvasHistory();
    h.record(step(doc([board('b_1', 0)]), doc([board('b_1', 100)])));
    const theirs = doc([board('b_1', 100, { name: 'Renamed by Hoa Mai' })]);
    const asked = h.undo({ doc: theirs });
    expect(asked).toMatchObject({ kind: 'conflict', changed: [{ list: 'boards', id: 'b_1' }] });
    const undone = done(h.undo({ doc: theirs }, true));
    expect(undone.boards[0]).toMatchObject({ x: 0, name: 'Renamed by Hoa Mai' });
    expect(done(h.redo({ doc: undone })).boards[0]).toMatchObject({ x: 100, name: 'Renamed by Hoa Mai' });
  });

  test('a copy that was worked in is not taken away by undo; the step before it is undone instead', () => {
    const h = new CanvasHistory();
    const start = doc([board('b_1', 0)]);
    const moved = doc([board('b_1', 100)]);
    const copied = doc([board('b_1', 100), board('b_2', 500)]);
    h.record(step(start, moved));
    h.record(step(moved, copied));
    h.saved(copied.boards[1]);
    expect(xs(done(h.undo({ doc: copied })))).toEqual(['b_1:0', 'b_2:500']);
  });

  test('their move of the same frame is replaced by "Undo anyway", and Redo puts it back', () => {
    const h = new CanvasHistory();
    h.record(step(doc([board('b_1', 0)]), doc([board('b_1', 100)])));
    const theirs = doc([board('b_1', 111)]);
    expect(h.undo({ doc: theirs })).toMatchObject({ changed: [{ stays: false }] });
    const undone = done(h.undo({ doc: theirs }, true));
    expect(xs(undone)).toEqual(['b_1:0']);
    expect(xs(done(h.redo({ doc: undone })))).toEqual(['b_1:111']);
  });

  test("this person's own content save does not read as somebody else's change", () => {
    const h = new CanvasHistory();
    h.record(step(doc([board('b_1', 0)]), doc([board('b_1', 100)])));
    const saved = board('b_1', 100, { content: { rev: 2 }, rev: 2 });
    h.saved(saved as unknown as CanvasDoc['boards'][number]);
    const undone = done(h.undo({ doc: doc([saved]) }));
    expect(undone.boards[0]).toMatchObject({ x: 0, content: { rev: 2 } });
  });

  test('an arrow whose frame is gone by now is not put back', () => {
    const h = new CanvasHistory();
    const full = doc([board('b_1', 0), board('b_2', 500)]);
    full.arrows.push({ id: 'a_1', page: 'p_1', from: 'b_1', to: 'b_2', label: '', rev: 1 });
    h.record(step(full, doc([board('b_2', 500)])));
    // the other end was deleted elsewhere meanwhile
    const undone = done(h.undo({ doc: doc([]) }));
    expect(xs(undone)).toEqual(['b_1:0']);
    expect(undone.arrows).toEqual([]);
  });

  test('undoing an added note asks about an arrow somebody drew to it, and redo draws it again', () => {
    const h = new CanvasHistory();
    const start = doc([board('b_1', 0)]);
    const noted = doc([board('b_1', 0)]);
    noted.notes.push({
      id: 'n_1',
      page: 'p_1',
      x: 0,
      y: 0,
      w: 1,
      h: 1,
      text: 'why',
      color: 'yellow',
      by: 'AN',
      rev: 1,
    });
    h.record(step(start, noted));
    const theirs = structuredClone(noted);
    theirs.arrows.push({ id: 'a_1', page: 'p_1', from: 'n_1', to: 'b_1', label: '', rev: 2 });
    expect(h.undo({ doc: theirs })).toMatchObject({ kind: 'conflict', changed: [{ list: 'arrows', id: 'a_1' }] });
    const undone = done(h.undo({ doc: theirs }, true));
    expect([undone.notes.length, undone.arrows.length]).toEqual([0, 0]);
    const redone = done(h.redo({ doc: undone }));
    expect([redone.notes.length, redone.arrows.length]).toEqual([1, 1]);
  });

  test('"Keep their change" drops only that step', () => {
    const h = new CanvasHistory();
    const a = doc([board('b_1', 0), board('b_2', 500)]);
    const b = doc([board('b_1', 0), board('b_2', 600)]);
    const c = doc([board('b_1', 100), board('b_2', 600)]);
    h.record(step(a, b));
    h.record(step(b, c));
    const theirs = doc([board('b_1', 111), board('b_2', 600)]);
    const asked = h.undo({ doc: theirs });
    expect(asked.kind).toBe('conflict');
    h.drop((asked as Extract<Outcome, { kind: 'conflict' }>).step);
    expect(xs(done(h.undo({ doc: theirs })))).toEqual(['b_1:111', 'b_2:500']);
  });

  test('a delete comes back with what left with it, and undoing an added page asks about what others put on it', () => {
    const h = new CanvasHistory();
    const full = doc([board('b_1', 0)]);
    full.arrows.push({ id: 'a_1', page: 'p_1', from: 'b_1', to: 'b_1', label: '', rev: 1 });
    const empty = doc([]);
    h.record(step(full, empty));
    const back = done(h.undo({ doc: empty }));
    expect([back.boards.length, back.arrows.length]).toEqual([1, 1]);

    const two = doc([]);
    two.pages.push({ id: 'p_2', name: 'Page 2', rev: 1 });
    h.record(step(empty, two));
    const theirs = { ...two, boards: [board('b_9', 0, { page: 'p_2' })] };
    expect(h.undo({ doc: theirs })).toMatchObject({ kind: 'conflict', changed: [{ id: 'b_9' }] });
  });

  test('a drag is one step, a drag that moved nothing is none, and the app tidying a value is not their change', () => {
    const h = new CanvasHistory();
    const a = doc([board('b_1', 0)]);
    h.open();
    h.extend(diffDocs(a, doc([board('b_1', 40)])));
    h.extend(diffDocs(doc([board('b_1', 40)]), doc([board('b_1', 80)])));
    h.open(); // pressed and released
    h.absorb(diffDocs(doc([board('b_1', 80)]), doc([board('b_1', 80, { h: 512, fit: false })])));
    const now = doc([board('b_1', 80, { h: 512, fit: false, rev: 4 })]);
    expect(xs(done(h.undo({ doc: now })))).toEqual(['b_1:0']);
    expect(h.undo({ doc: a }).kind).toBe('none');
  });

  test('plane and frame edits share one history, and a frame changed elsewhere asks', () => {
    const h = new CanvasHistory();
    const a = doc([board('b_1', 0)]);
    const b = doc([board('b_1', 100)]);
    h.record(step(a, b));
    h.record({ kind: 'frame', boardId: 'b_1', path: 'index.html', before: '<p>a</p>', after: '<p>b</p>' });
    expect(h.undo({ doc: b, frameText: () => '<p>AI</p>' }).kind).toBe('conflict');
    const out = h.undo({ doc: b, frameText: () => '<p>b</p>' });
    expect(out).toMatchObject({ kind: 'done', frame: { text: '<p>a</p>' } });
    expect(xs(done(h.undo({ doc: b })))).toEqual(['b_1:0']);
  });

  test('what was brought back from "Recently deleted" no longer waits in the history', () => {
    const h = new CanvasHistory();
    const a = doc([board('b_1', 0)]);
    h.record(step(a, doc([])));
    h.forgetRemoved(['b_1']);
    expect(h.undo({ doc: a }).kind).toBe('none');
  });
});
