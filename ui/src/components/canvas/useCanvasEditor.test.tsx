// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Canvas, CanvasDoc } from '../../api/canvases';
import { useCanvasEditor } from './useCanvasEditor';

/** A server with one canvas: as the real one, it refuses a layout save of a board whose revision is an old one. */
const server = vi.hoisted(() => ({ rev: 1, board: { id: 'b_00000001', w: 390, content: 'v1', rev: 1 }, refused: 0 }));

const doc = () =>
  ({ pages: [], boards: [{ ...server.board }], notes: [], arrows: [], labels: [] }) as unknown as CanvasDoc;

vi.mock('../../api/canvases', () => ({
  canvasFailure: (e: unknown) => e,
  copyCanvas: vi.fn(),
  fetchCanvas: vi.fn(
    async () =>
      ({ id: 'cv_1', rev: server.rev, version: 1, canEdit: true, locks: [], doc: doc() }) as unknown as Canvas,
  ),
  saveCanvas: vi.fn(async (_id: string, body: { upsert: { boards?: { w: number; rev: number }[] } }) => {
    for (const b of body.upsert.boards ?? []) {
      if (b.rev !== server.board.rev) {
        server.refused += 1;
        throw { code: 'canvas_conflict', latestAuthor: 'user', conflicts: [server.board.id] };
      }
      server.rev += 1;
      server.board = { ...server.board, w: b.w, rev: server.rev };
    }
    return { rev: server.rev, version: 1, doc: doc() };
  }),
}));

/** The content of the board is replaced at once, and the answer comes later than the wait before a layout save. */
const replaceContent = async () => {
  server.rev += 1;
  server.board = { ...server.board, content: 'v2', rev: server.rev };
  await new Promise((r) => setTimeout(r, 1000));
};

const open = async () => {
  const { result } = renderHook(() => useCanvasEditor('cv_1'));
  await waitFor(() => expect(result.current.status).toBe('ready'));
  const resize = (w: number) => act(() => result.current.mutate((d) => void (d.boards[0].w = w)));
  return { result, resize };
};

describe('useCanvasEditor: a change of the content beside layout changes', () => {
  beforeEach(() => {
    localStorage.clear();
    Object.assign(server, { rev: 1, refused: 0, board: { id: 'b_00000001', w: 390, content: 'v1', rev: 1 } });
  });
  afterEach(cleanup);

  it('saves a resize made just before, so the person does not conflict with themselves', async () => {
    const { result, resize } = await open();
    resize(1280);
    await act(() => result.current.changeContent(replaceContent));
    expect(server).toMatchObject({ refused: 0, board: { w: 1280, content: 'v2' } });
    expect(result.current.conflict).toBeNull();
    expect(result.current.doc?.boards[0]).toMatchObject({ w: 1280, content: 'v2' });
  });

  it('keeps a resize made while the content is on its way, and saves it after', async () => {
    const { result, resize } = await open();
    let change: Promise<unknown> = Promise.resolve();
    act(() => void (change = result.current.changeContent(replaceContent)));
    resize(820);
    await act(async () => void (await change));
    await waitFor(() => expect(server.board.w).toBe(820), { timeout: 3000 });
    expect(server).toMatchObject({ refused: 0, board: { content: 'v2' } });
    expect(result.current.conflict).toBeNull();
  });

  it('saves the layout again after a change of the content that failed', async () => {
    const { result, resize } = await open();
    let failed: Promise<unknown> = Promise.resolve();
    act(() => {
      failed = result.current
        .changeContent(() => new Promise((_, no) => setTimeout(() => no(new Error('too large')), 1000)))
        .catch((e: Error) => e.message);
    });
    resize(820);
    await act(async () => expect(await failed).toBe('too large'));
    await waitFor(() => expect(server.board.w).toBe(820), { timeout: 3000 });
  });
});
