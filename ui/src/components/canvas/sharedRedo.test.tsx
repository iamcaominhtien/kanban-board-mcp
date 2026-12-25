// @vitest-environment jsdom
/** Undo and redo of a shared style, whose save may be slow, fail, or find somebody else's value. */
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import type { SharedDone } from './props/useShared';
import { useCanvasEditor } from './useCanvasEditor';

vi.mock('../../api/canvases', async (original) => ({
  ...(await original<object>()),
  fetchCanvas: () => Promise.resolve(structuredClone(CANVAS)),
  saveCanvas: () => Promise.resolve(structuredClone(CANVAS)),
}));
const CANVAS = {
  id: 'cv_1',
  rev: 1,
  canEdit: true,
  locks: [],
  doc: {
    pages: [{ id: 'p', name: 'Page 1', rev: 1 }],
    boards: [{ id: 'A', page: 'p', name: 'A', kind: 'html', x: 0, y: 0, w: 9, h: 9, rev: 1 }],
    notes: [],
    arrows: [],
    labels: [],
  },
};

let page = '';
let server = '';
let busy = false;
/** What the next save waits for, and whether it reaches the server. */
let gate: Promise<unknown> = Promise.resolve();
let online = true;
beforeEach(() => {
  [page, server, busy, gate, online] = ['', '', false, Promise.resolve(), true];
});

const step = (before: string, after: string, tag: number) =>
  ({ kind: 'frame', boardId: 'A', path: 'index.html', before, after, tag }) as const;

/** The editor after a colour of its own (`own`) was given to the shared style, which was green. */
async function changedAll() {
  const { result } = renderHook(() => useCanvasEditor('cv_1'));
  await waitFor(() => expect(result.current.status).toBe('ready'));
  result.current.pages.current = {
    text: () => page,
    load: () => Promise.resolve(),
    busy: () => busy,
    lost: () => undefined,
    library: async () => 'done' as const,
    apply: (f) => void (page = f.text),
    shared: async (_name, value, from): Promise<SharedDone> => {
      await gate;
      if (!online) return { kind: 'failed' };
      if (from !== null && server !== from && server !== value) return { kind: 'changed' };
      const before = server;
      server = value;
      return { kind: 'saved', before, after: value };
    },
  };
  act(() => {
    result.current.recordFrame(step('first', 'own', 1));
    result.current.recordFrame(step('own', 'first', 2));
    result.current.recordShared({ kind: 'shared', name: '--c', before: 'green', after: 'orange' }, 2);
  });
  [page, server] = ['first', 'orange'];
  const press = async (what: () => unknown) => {
    await act(async () => {
      what();
      await new Promise((r) => setTimeout(r));
    });
    return [page, server];
  };
  return {
    ed: result,
    undo: () => press(() => result.current.undo()),
    redo: () => press(() => result.current.redo()),
    edit: (after: string) =>
      press(() => {
        result.current.recordFrame(step(page, after, 3));
        page = after;
      }),
    /** Hold the save of the next press; the answer lets it go. */
    hold: () => {
      let open = () => {};
      gate = new Promise<void>((done) => (open = done));
      return () => press(open);
    },
  };
}

test('undo and redo go there and back', async () => {
  const { undo, redo } = await changedAll();
  expect(await undo()).toEqual(['own', 'green']);
  expect(await redo()).toEqual(['first', 'orange']);
  expect(await undo()).toEqual(['own', 'green']);
  expect(await undo()).toEqual(['first', 'green']);
});

test('a redo that is not saved changes nothing and can be pressed again', async () => {
  const { undo, redo } = await changedAll();
  await undo();
  online = false;
  expect(await redo()).toEqual(['own', 'green']);
  online = true;
  expect(await redo()).toEqual(['first', 'orange']);
});

test('an edit made while a redo is being saved stays, saved or not', async () => {
  for (const saved of [true, false]) {
    [online, gate] = [true, Promise.resolve()];
    const { undo, redo, edit, hold } = await changedAll();
    await undo();
    const letGo = hold();
    await redo();
    await edit('own, bigger');
    online = saved;
    expect(await letGo()).toEqual(['own, bigger', saved ? 'orange' : 'green']);
    online = true;
    expect(await undo()).toEqual(['own', saved ? 'orange' : 'green']);
    if (saved) expect(await undo()).toEqual(['own', 'green']);
    expect(await undo()).toEqual(['first', 'green']);
  }
});

test('the page does not change under the hand of somebody typing in it', async () => {
  const { undo, redo } = await changedAll();
  await undo();
  busy = true;
  expect(await redo()).toEqual(['own', 'orange']);
  busy = false;
  expect(await undo()).toEqual(['own', 'green']);
  expect(await undo()).toEqual(['first', 'green']);
});

test('when somebody else had put the shared style back, undo and redo keep the page and the steps before', async () => {
  for (const saved of [true, false]) {
    online = true;
    const { ed, undo, redo } = await changedAll();
    server = 'green';
    expect(await undo()).toEqual(['own', 'green']);
    online = saved;
    expect(await redo()).toEqual([saved ? 'first' : 'own', 'green']);
    online = true;
    if (saved) expect(await undo()).toEqual(['own', 'green']);
    expect(await undo()).toEqual(['first', 'green']);
    expect(ed.current.ask).toBeNull();
    expect(ed.current.canUndo()).toBe(false);
  }
});

test("a redo over somebody else's value asks, and going ahead brings theirs back on undo", async () => {
  const { ed, undo, redo } = await changedAll();
  await undo();
  server = 'blue';
  expect(await redo()).toEqual(['own', 'blue']);
  expect(ed.current.ask?.changed).toEqual([{ list: 'shared', id: '--c' }]);
  await act(async () => {
    ed.current.answer(true);
    await new Promise((r) => setTimeout(r));
  });
  expect([page, server]).toEqual(['first', 'orange']);
  expect(await undo()).toEqual(['own', 'blue']);
});
