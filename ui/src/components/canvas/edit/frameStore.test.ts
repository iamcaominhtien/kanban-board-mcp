// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FrameStore, readDraft } from './frameStore';

const api = vi.hoisted(() => ({
  addBoardFile: vi.fn(),
  fetchBoardSource: vi.fn(),
  heartbeatBoard: vi.fn(),
  lockBoard: vi.fn(),
  saveBoardContent: vi.fn(),
  unlockBoard: vi.fn(),
  unlockBoardNow: vi.fn(),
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
  api.addBoardFile.mockImplementation(() => {
    rev += 1;
    const src = 'added-pictures/a.png';
    return Promise.resolve({ contentRev: rev, src, path: src, board: { id: 'b_1', content: { rev } } });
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

  it('gives back the page of an author who wrote no body tag, once everything is undone', async () => {
    const page = '<!doctype html><title>x</title>\n<p>one</p>\n';
    api.fetchBoardSource.mockResolvedValue({ files: [{ path: 'index.html', text: page }], entry: 'index.html', rev });
    const { text } = await store.load('b_1', 3);
    expect(text).toContain('<body>');
    const sent = () => api.saveBoardContent.mock.lastCall![2].files[0].text;
    store.set('b_1', text.replace('one', 'two'));
    await flush();
    expect(sent()).toBe(text.replace('one', 'two'));
    store.set('b_1', text);
    await flush();
    expect(sent()).toBe(page);
    expect(store.state()).toBe('saved');
    expect(store.get('b_1')!.text).toBe(text);
  });

  it('adds a picture over the newest revision, and names the pictures that are still in use', async () => {
    await store.load('b_1', 3);
    store.set('b_1', '<img src="added-pictures/old.png">');
    const file = new File(['x'], 'ảnh.png', { type: 'image/png' });
    const made = await store.addPicture('b_1', file, { wanted: () => ['<img src="added-pictures/undone.png">'] });
    expect(made.src).toBe('added-pictures/a.png');
    const [, , sent, o] = api.addBoardFile.mock.calls[0];
    expect(sent.name).toBe('anh.png');
    expect(o).toMatchObject({ baseContentRev: 3, page: undefined, keep: ['undone.png', 'old.png'] });
    expect(await flush()).toBe(true);
    expect(api.saveBoardContent.mock.calls[0][2].baseContentRev).toBe(4);
  });

  it('starts an empty frame with a page of its own, sent along with its first picture', async () => {
    await store.load('b_1', 0);
    expect(api.fetchBoardSource).not.toHaveBeenCalled();
    const page = store.get('b_1')!.text;
    expect(page).toContain('<body>\n</body>');
    await store.addPicture('b_1', new File(['x'], 'a.png'), { wanted: () => [] });
    expect(api.addBoardFile.mock.calls[0][3]).toMatchObject({ baseContentRev: 0, page, keep: [] });
  });

  const conflict = { isAxiosError: true, response: { status: 409, data: { detail: { code: 'board_conflict' } } } };
  const pic = new File(['x'], 'a.png');
  it('names a picture the page does not have yet, so that the next one does not take its room', async () => {
    await store.load('b_1', 3);
    const first = store.addPicture('b_1', pic, { wanted: () => [] });
    const second = store.addPicture('b_1', pic, { wanted: () => [] });
    const { placed } = await first;
    (await second).placed();
    placed();
    expect(api.addBoardFile.mock.calls.map((c) => c[3].keep)).toEqual([[], ['a.png']]);
    await store.addPicture('b_1', pic, { wanted: () => [] });
    expect(api.addBoardFile.mock.calls[2][3].keep).toEqual([]);
  });

  it('goes on after an answer that never came, with the next picture and with the next save', async () => {
    await store.load('b_1', 3);
    // given up when all of it was there already
    api.addBoardFile.mockRejectedValueOnce(new Error('canceled'));
    await expect(store.addPicture('b_1', pic, { wanted: () => [] })).rejects.toThrow('canceled');
    rev = 8;
    api.addBoardFile.mockRejectedValueOnce(conflict);
    await store.addPicture('b_1', pic, { wanted: () => [] });
    expect(api.addBoardFile.mock.calls.map((c) => c[3].baseContentRev)).toEqual([3, 3, 8]);

    api.addBoardFile.mockRejectedValueOnce(new Error('canceled'));
    await expect(store.addPicture('b_1', pic, { wanted: () => [] })).rejects.toThrow('canceled');
    rev = 20;
    api.saveBoardContent.mockRejectedValueOnce(conflict);
    store.set('b_1', '<p>two</p>');
    expect(await flush()).toBe(true);
    expect(api.saveBoardContent.mock.calls.map((c) => c[2].baseContentRev)).toEqual([9, 20]);
    expect(events.failed).not.toHaveBeenCalled();
  });

  it('knows the page that went along with a picture whose answer never came', async () => {
    await store.load('b_1', 0);
    const page = store.get('b_1')!.text.replace('</body>', '<p>mine</p></body>');
    store.set('b_1', page);
    api.addBoardFile.mockRejectedValueOnce(new Error('canceled'));
    await expect(store.addPicture('b_1', pic, { wanted: () => [] })).rejects.toThrow('canceled');
    api.fetchBoardSource.mockResolvedValueOnce({
      files: [{ path: 'index.html', text: page }],
      entry: 'index.html',
      rev: 1,
    });
    api.saveBoardContent.mockRejectedValueOnce(conflict);
    expect(await flush()).toBe(true);
    expect(api.saveBoardContent.mock.calls.map((c) => c[2].baseContentRev)).toEqual([0, 1]);
  });

  it('does not write over a page somebody else wrote meanwhile', async () => {
    await store.load('b_1', 3);
    api.addBoardFile.mockRejectedValueOnce(new Error('canceled'));
    await expect(store.addPicture('b_1', pic, { wanted: () => [] })).rejects.toThrow('canceled');
    api.addBoardFile.mockRejectedValueOnce(conflict);
    api.fetchBoardSource.mockResolvedValueOnce({
      files: [{ path: 'index.html', text: 'hers' }],
      entry: 'index.html',
      rev: 20,
    });
    await expect(store.addPicture('b_1', pic, { wanted: () => [] })).rejects.toBe(conflict);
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
    api.saveBoardContent.mockRejectedValueOnce({
      response: {
        status: 409,
        data: { detail: { code: 'board_conflict', latest_content_rev: 4, latest_author: 'Ada' } },
      },
    });
    store.set('b_1', '<p>mine</p>');
    expect(await flush('b_1')).toBe(false);
    expect(store.state()).toBe('failed');
    expect(events.failed).toHaveBeenCalledTimes(1);
    expect(readDraft('cv_1', 'b_1')?.files[0].text).toBe('<p>mine</p>');
    // what the server says is newer is what the card hands back
    const again = store.retry('b_1', store.get('b_1')?.failure?.latestRev);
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
        'kanban-canvas-hand:cv_1:b_1',
        JSON.stringify({
          rev: r,
          entry: 'index.html',
          files: [{ path: 'index.html', text: '<p>left</p>' }, files[1]],
          by: 'hand',
        }),
      );
    draft(3);
    const f = await store.load('b_1', 3);
    expect(store.leftBehind(f)).toEqual({ text: '<p>left</p>', older: false });
    draft(2);
    expect(store.leftBehind(f)).toEqual({ text: '<p>left</p>', older: true });
  });

  it('forgets that a picture was on its way when the page was closed', async () => {
    localStorage.setItem(
      'kanban-canvas-hand:cv_1:b_1',
      JSON.stringify({
        rev: 3,
        entry: 'index.html',
        files: [{ path: 'index.html', text: '<img data-kb-coming="x-1" alt="">' }, files[1]],
        by: 'hand',
      }),
    );
    expect(store.leftBehind(await store.load('b_1', 3))?.text).toBe('<img alt="">');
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

  it('keeps a change made while the newer page was on its way, instead of the page that arrives', async () => {
    const f = await store.load('b_1', 3);
    rev = 4;
    const newer = store.load('b_1', 4);
    store.set('b_1', '<p>mine</p>');
    expect(await newer).toBe(f);
    expect(store.get('b_1')?.text).toBe('<p>mine</p>');
    // and a gesture that has not changed anything yet keeps the page it started on
    store.forget('b_1');
    rev = 4;
    const old = await store.load('b_1', 4);
    rev = 5;
    expect(await store.load('b_1', 5, () => true)).toBe(old);
    expect(await store.load('b_1', 5)).not.toBe(old);
  });

  it('keeps words that are still being typed on this computer, and lets go of them when nothing came of it', async () => {
    await store.load('b_1', 3);
    store.jot('b_1', '<p>half a w</p>');
    expect(readDraft('cv_1', 'b_1')?.files[0].text).toBe('<p>half a w</p>');
    store.unjot('b_1');
    expect(readDraft('cv_1', 'b_1')).toBeNull();
    store.set('b_1', '<p>two</p>');
    store.jot('b_1', '<p>two and</p>');
    store.unjot('b_1');
    expect(readDraft('cv_1', 'b_1')?.files[0].text).toBe('<p>two</p>');
  });

  it('keeps what was not saved of a frame that somebody deleted', async () => {
    await store.load('b_1', 3);
    expect(store.orphan('b_1')).toBe(false);
    await store.load('b_1', 3);
    store.set('b_1', '<p>two</p>');
    expect(store.orphan('b_1')).toBe(true);
    expect(store.get('b_1')).toBeUndefined();
    expect(readDraft('cv_1', 'b_1')?.files[0].text).toBe('<p>two</p>');
  });

  it('words still being typed stay kept when the change before them is saved', async () => {
    await store.load('b_1', 3);
    store.set('b_1', '<p>one more</p>');
    store.jot('b_1', '<p>one more word</p>');
    await flush('b_1');
    expect(readDraft('cv_1', 'b_1')).toMatchObject({ rev: 4, files: [{ text: '<p>one more word</p>' }, files[1]] });
    expect(store.orphan('b_1')).toBe(true);
    expect(readDraft('cv_1', 'b_1')?.files[0].text).toBe('<p>one more word</p>');
  });

  it('leaves the draft of the code view alone, whatever happens to a change by hand', async () => {
    const key = 'kanban-canvas-source:cv_1:b_1';
    // half written, and only the page: nothing of it may be saved unasked
    const code = JSON.stringify({
      rev: 3,
      entry: 'index.html',
      files: [{ path: 'index.html', text: '<p>ha' }, files[1]],
    });
    localStorage.setItem(key, code);
    const f = await store.load('b_1', 3);
    expect(store.leftBehind(f)).toBeNull();
    store.dropLeft('b_1');
    store.jot('b_1', '<p>half</p>');
    store.unjot('b_1');
    await store.leave('b_1');
    expect(api.saveBoardContent).not.toHaveBeenCalled();
    store.set('b_1', '<p>two</p>');
    expect(readDraft('cv_1', 'b_1')?.files[0].text).toBe('<p>two</p>');
    expect(localStorage.getItem(key)).toBe(code);
    await flush('b_1');
    expect(vi.mocked(api.saveBoardContent).mock.lastCall![2].files[0].text).toBe('<p>two</p>');
    expect(readDraft('cv_1', 'b_1')).toBeNull();
    store.set('b_1', '<p>three</p>');
    store.orphan('b_1');
    expect(localStorage.getItem(key)).toBe(code);
  });

  it('is not "saved" while words are being typed', async () => {
    await store.load('b_1', 3);
    store.jot('b_1', '<p>half</p>');
    expect(store.state()).toBe('saving');
    expect(events.changed).toHaveBeenCalled();
    store.unjot('b_1');
    expect(store.state()).toBe('saved');
  });

  it('gives the locks back when the page goes away, keeps what was not saved, and takes one again after', async () => {
    await store.load('b_1', 3);
    store.set('b_1', '<p>two</p>');
    store.letGo();
    expect(api.unlockBoardNow).toHaveBeenCalledWith('cv_1', 'b_1');
    expect(readDraft('cv_1', 'b_1')?.files[0].text).toBe('<p>two</p>');
    store.letGo();
    expect(api.unlockBoardNow).toHaveBeenCalledTimes(1);
    // the page came back from the browser's cache: the next change takes the lock again
    store.set('b_1', '<p>three</p>');
    expect(api.lockBoard).toHaveBeenCalledTimes(2);
  });
});
