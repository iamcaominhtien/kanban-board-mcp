import { describe, expect, test } from 'vitest';
import type { CanvasDoc } from '../../../api/canvases';
import { CanvasHistory, diffDocs, type Outcome, type Step } from './history';
import { COMING, applyEdits, duplicate, insert, remove } from './source';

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

  describe('a picture on its way', () => {
    const hand = (tag: number, before: string, after: string): Step => ({
      kind: 'frame',
      boardId: 'b_1',
      tag,
      before,
      after,
      path: 'index.html',
    });
    const box = (mark: string) => `<img ${COMING}="${mark}" alt="" style="height:76px">`;
    const none = '<img alt="" style="height:76px">';
    const free = (tag: string) => tag.replace(/ data-kb-coming="[^"]*"/, '');
    const shown = (tag: string) => free(tag).replace('alt=""', 'alt="a" src="a.png"');
    const page = (inner: string) => `<body>\n<h1>T</h1>\n${inner}</body>`;
    const put = (text: string, index: number, markup: string) =>
      applyEdits(text, insert(text, 0, index, `${markup}\n`).edits);
    /** The pages after each of: `none` inserted, `a` inserted, `b` inserted, the title taken out. */
    const four = () => {
      const h = new CanvasHistory();
      const texts = [page('')];
      const next = (text: string) => {
        h.record(hand(texts.length, texts[texts.length - 1], text));
        texts.push(text);
      };
      next(put(texts[0], 1, none));
      next(put(texts[1], 2, box('a')));
      next(put(texts[2], 3, box('b')));
      next(applyEdits(texts[3], remove(texts[3], 1).edits));
      return { h, texts };
    };
    const undo = (h: CanvasHistory, text: string) =>
      (h.undo({ doc: doc([]), frameText: () => text }) as { frame: { text: string } }).frame.text;

    test('belongs to the step that made its box, however many look the same, and undo never shows it empty', () => {
      const { h, texts } = four();
      const full = texts.map((t) => t.replace(box('b'), shown));
      expect(h.settleFrame(3, 'b', shown)).toEqual({ boardId: 'b_1', text: full[4], last: false });
      expect(h.textsOf('b_1')).toEqual([full[0], full[1], full[1], full[2], full[2], full[3], full[3], full[4]]);
      expect(undo(h, full[4])).toBe(full[3]);
      // one that was undone meanwhile gets it too
      const both = full.map((t) => t.replace(box('a'), shown));
      expect(h.settleFrame(2, 'a', shown)).toEqual({ boardId: 'b_1', text: both[3], last: false });
      expect(h.textsOf('b_1')).toContain(both[4]);
    });
    test('takes its box with it when it does not come: only its own, with the line it stood in', () => {
      const { h, texts } = four();
      const left = texts.map((t) => t.replace(`${box('a')}\n`, ''));
      expect(h.settleFrame(2, 'a', () => null)).toEqual({ boardId: 'b_1', text: left[4], last: false });
      expect(h.textsOf('b_1')).toEqual([left[0], left[1], left[1], left[3], left[3], left[4]]);
    });
    test('is in no redo once it was undone, and nothing is asked', () => {
      const { h, texts } = four();
      undo(h, texts[4]);
      undo(h, texts[3]);
      expect(h.settleFrame(3, 'b', () => null)).toEqual({ boardId: 'b_1', text: texts[2], last: false });
      const redone = h.redo({ doc: doc([]), frameText: () => texts[2] });
      expect(redone.kind).toBe('done');
      expect(h.canRedo()).toBe(false);
      expect(h.settleFrame(9, 'b', () => null)).toBeNull();
    });
    test('is found by its mark in whatever tag it stands', () => {
      for (const tag of [
        `<IMG alt=it's ${COMING}="a" src=a.png>`,
        `<img alt='>' title="<img src=x>" ${COMING}="a"\n src="b.png"/>`,
        `<img src=a.png?x=1&y="2" ${COMING}="a">`,
      ]) {
        const h = new CanvasHistory();
        h.record(hand(1, page(''), page(`<img alt="x">${tag}<img alt="y">`)));
        expect(h.settleFrame(1, 'a', (t) => (t === tag ? '<b>' : t))?.text).toBe(page('<img alt="x"><b><img alt="y">'));
      }
    });
    test('comes to the first box only when its box is duplicated', () => {
      const text = page(`${box('a')}\n`);
      const twice = applyEdits(text, duplicate(text, 2).edits);
      expect(twice.split(COMING)).toHaveLength(2);
      expect(twice.match(/<img/g)).toHaveLength(2);
      expect(twice.indexOf(COMING)).toBeLessThan(twice.lastIndexOf('<img'));
    });
    test('for a box that was there before is a step of its own, gone when it does not come', () => {
      const h = new CanvasHistory();
      h.record(hand(1, page(none), page(box('a'))));
      expect(h.settleFrame(1, 'a', free)).toEqual({ boardId: 'b_1', text: page(none), last: true });
      expect(h.canUndo()).toBe(false);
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

  test("saving a frame an AI made takes its marks off, which is nobody else's change", () => {
    const h = new CanvasHistory();
    const marks = { aiSavedBy: 'Ada', aiChanged: { beforeRev: 1 } };
    h.record(step(doc([board('b_1', 0, marks)]), doc([board('b_1', 100, marks)])));
    // the server's answer to the person's own save: a new content, and no mark of an AI
    const saved = board('b_1', 100, { content: { rev: 2 }, rev: 2 });
    h.saved(saved as unknown as CanvasDoc['boards'][number]);
    const undone = done(h.undo({ doc: doc([saved]) }));
    expect(undone.boards[0]).toMatchObject({ x: 0, content: { rev: 2 } });
    expect(undone.boards[0]).not.toHaveProperty('aiSavedBy');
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

  test('a picture that arrives is also in a step a shared style was changed in', () => {
    const box = '<img data-kb-coming="m">';
    const h = new CanvasHistory();
    h.record({ kind: 'frame', boardId: 'b_1', path: 'index.html', before: '', after: box, tag: 1 });
    h.record({ kind: 'frame', boardId: 'b_1', path: 'index.html', before: box, after: `${box}x`, tag: 2 });
    h.share({ kind: 'shared', name: '--a', before: '1', after: '2' }, 2);
    expect(h.settleFrame(1, 'm', () => '<img src="a.png">')).toEqual({
      boardId: 'b_1',
      text: '<img src="a.png">x',
      last: false,
    });
    expect(h.textsOf('b_1').join()).not.toContain('coming');
  });

  test('a shared style changed for a part is one step with what the part gave up', () => {
    const h = new CanvasHistory();
    const now = { doc: doc([board('b_1', 0)]), frameText: () => 'own gone' };
    h.record({ kind: 'frame', boardId: 'b_1', path: 'index.html', before: 'own', after: 'own gone', tag: 7 });
    const shared = { kind: 'shared' as const, name: '--color-accent', before: '#111111', after: '#222222' };
    const made = h.share(shared, 7);
    expect(made.frame?.tag).toBe(7);
    expect(h.textsOf('b_1')).toEqual(['own', 'own gone']);
    expect(h.isLast(made)).toBe(true);
    expect(h.undo(now)).toMatchObject({
      kind: 'done',
      frame: { text: 'own' },
      shared: { name: '--color-accent', value: '#111111' },
    });
    expect(h.canUndo()).toBe(false);
    expect(h.redo({ ...now, frameText: () => 'own' })).toMatchObject({ shared: { value: '#222222' } });
    // somebody else had given it a value: going back the other way brings theirs
    expect(h.undo({ ...now, shared: '#333333' }, true)).toMatchObject({ kind: 'done' });
    expect(h.redo({ ...now, frameText: () => 'own' })).toMatchObject({ shared: { value: '#333333' } });
    expect(h.clash(h.next('undo')!, 'undo', { ...now, frameText: () => 'typed since' })).toEqual([
      { list: 'frame', id: 'b_1' },
    ]);
    // another step was made since: they stay two
    const other = new CanvasHistory();
    other.record({ kind: 'frame', boardId: 'b_1', path: 'index.html', before: 'a', after: 'b', tag: 8 });
    expect(other.share(shared, 7).frame).toBeUndefined();
  });
});
