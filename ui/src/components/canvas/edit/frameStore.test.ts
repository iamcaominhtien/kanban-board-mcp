// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FrameStore, readDraft } from './frameStore';

const api = vi.hoisted(() => ({
  fetchBoardSource: vi.fn(),
  heartbeatBoard: vi.fn(),
  lockBoard: vi.fn(),
  saveBoardContent: vi.fn(),
  unlockBoard: vi.fn(),
}));
vi.mock('../../../api/canvases', async (real) => ({ ...(await real<object>()), ...api }));

const files = [
  { path: 'index.html', text: '<p>one</p>' },
  { path: 'site.css', text: 'p{}' },
];
const events = { changed: vi.fn(), saved: vi.fn(), failed: vi.fn() };
let store: FrameStore;
let rev = 3;
beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  vi.clearAllMocks();
  rev = 3;
  api.fetchBoardSource.mockImplementation(() => Promise.resolve({ files, entry: 'index.html', rev }));
  api.lockBoard.mockResolvedValue({});
  api.unlockBoard.mockResolvedValue({});
  api.heartbeatBoard.mockResolvedValue({});
  api.saveBoardContent.mockImplementation(() => {
    rev += 1;
    return Promise.resolve({ rev, board: { id: 'b_1', content: { rev } } });
  });
  store = new FrameStore('cv_1', events);
});
afterEach(() => vi.useRealTimers());
const flush = async (id?: string) => {
  const p = store.flush(id);
  // not as far as the 10 minutes after which a frame is let go
  await vi.advanceTimersByTimeAsync(5);
  return p;
};

describe('the pages of the frames changed by hand', () => {
  it('sends the whole frame with the page changed and the files beside it as they were', async () => {
    await store.load('b_1', 3);
    store.set('b_1', '<p>two</p>');
    expect(store.state()).toBe('saving');
    expect(readDraft('cv_1', 'b_1')?.files[0].text).toBe('<p>two</p>');
    expect(await flush()).toBe(true);
    expect(api.saveBoardContent).toHaveBeenCalledWith('cv_1', 'b_1', {
      files: [{ path: 'index.html', text: '<p>two</p>' }, files[1]],
      entry: 'index.html',
      baseContentRev: 3,
      release: false,
    });
    // nobody else may change it before the frame is left
    expect(api.unlockBoard).not.toHaveBeenCalled();
    await store.leave('b_1');
    expect(api.unlockBoard).toHaveBeenCalledTimes(1);
    expect(store.state()).toBe('saved');
    expect(readDraft('cv_1', 'b_1')).toBeNull();
    expect(events.saved).toHaveBeenCalledTimes(1);
  });

  it('is loaded again only when somebody else saved in between', async () => {
    await store.load('b_1', 3);
    await store.load('b_1', 3);
    expect(api.fetchBoardSource).toHaveBeenCalledTimes(1);
    expect(store.text('b_1', 'index.html', 5)).toBeUndefined();
    rev = 5;
    await store.load('b_1', 5);
    expect(api.fetchBoardSource).toHaveBeenCalledTimes(2);
  });

  it('a save that is refused keeps the words here, and Try again sends them over the newer frame', async () => {
    await store.load('b_1', 3);
    api.saveBoardContent.mockRejectedValueOnce({ response: { status: 409, data: { detail: { rev: 4 } } } });
    store.set('b_1', '<p>mine</p>');
    expect(await flush('b_1')).toBe(false);
    expect(store.state()).toBe('failed');
    expect(events.failed).toHaveBeenCalledTimes(1);
    expect(readDraft('cv_1', 'b_1')?.files[0].text).toBe('<p>mine</p>');
    const again = store.retry('b_1', 4);
    await vi.runOnlyPendingTimersAsync();
    expect(await again).toBe(true);
    expect(api.saveBoardContent).toHaveBeenLastCalledWith(
      'cv_1',
      'b_1',
      expect.objectContaining({ baseContentRev: 4 }),
    );
    expect(store.state()).toBe('saved');
  });

  it('finds what was left behind, and says when the frame moved on since', async () => {
    const draft = (r: number) =>
      localStorage.setItem(
        'kanban-canvas-source:cv_1:b_1',
        JSON.stringify({ rev: r, entry: 'index.html', files: [{ path: 'index.html', text: '<p>left</p>' }, files[1]] }),
      );
    draft(3);
    const f = await store.load('b_1', 3);
    expect(store.leftBehind(f)).toEqual({ text: '<p>left</p>', older: false });
    draft(2);
    expect(store.leftBehind(f)).toEqual({ text: '<p>left</p>', older: true });
  });

  it('gives up a change that is not wanted and sends nothing', async () => {
    await store.load('b_1', 3);
    store.set('b_1', '<p>two</p>');
    store.forget('b_1');
    await vi.runOnlyPendingTimersAsync();
    expect(api.saveBoardContent).not.toHaveBeenCalled();
    expect(store.state()).toBe('saved');
    expect(readDraft('cv_1', 'b_1')).toBeNull();
  });
});
