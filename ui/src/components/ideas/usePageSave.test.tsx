// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import type { Idea } from '../../types/idea';
import { AUTOSAVE_MS, RETRY_MS, appendToPage, forgetPageSessions, usePageSave } from './usePageSave';

const send = vi.fn();

vi.mock('../../api/ideas', () => ({
  useEditIdeaPage: () => ({ mutateAsync: send }),
  ideaRuleError: (e: { code?: string; extra?: object; status?: number }) => ({
    code: e.code ?? 'error',
    extra: e.extra ?? {},
    status: e.status ?? 0,
  }),
}));

const idea = (body: string, bodyRev: number) => ({ id: 'IDEA-1', body, bodyRev }) as unknown as Idea;
const clash = (body: string, rev: number, by = 'Mia') => ({ code: 'page_conflict', extra: { body, rev, by } });
const pause = () => act(() => vi.advanceTimersByTimeAsync(AUTOSAVE_MS + 10));
const open = (start = idea('base', 0)) => renderHook((i: Idea) => usePageSave(i), { initialProps: start });

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  send.mockReset();
  localStorage.clear();
  forgetPageSessions();
});

describe('usePageSave', () => {
  it('saves after a pause, saying which version the text was written on', async () => {
    send.mockResolvedValue({ bodyRev: 1 });
    const page = open();
    act(() => page.result.current.change('mine'));

    await pause();

    expect(send).toHaveBeenCalledWith({ id: 'IDEA-1', body: 'mine', baseRev: 0, setAside: undefined });
    expect(page.result.current.status).toBe('saved');
    expect(localStorage).toHaveLength(0);
  });

  it('sends one save at a time, so a slow answer is never a clash with itself', async () => {
    let answer: (v: { bodyRev: number }) => void = () => {};
    send.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    send.mockResolvedValue({ bodyRev: 2 });
    const page = open();
    act(() => page.result.current.change('one'));
    await pause();
    act(() => page.result.current.change('one two'));
    await pause();
    expect(send).toHaveBeenCalledTimes(1);

    await act(async () => answer({ bodyRev: 1 }));

    expect(send.mock.calls[1][0]).toMatchObject({ body: 'one two', baseRev: 1 });
    expect(page.result.current.clash).toBeNull();
  });

  it('stops at a clash, writes nothing more, and keeps mine only when asked', async () => {
    send.mockRejectedValueOnce(clash('theirs', 4));
    send.mockResolvedValue({ bodyRev: 5 });
    const page = open();
    act(() => page.result.current.change('mine'));
    await pause();
    expect(page.result.current.clash).toMatchObject({ body: 'theirs', by: 'Mia' });
    act(() => page.result.current.change('mine, still typing'));
    await pause();
    expect(send).toHaveBeenCalledTimes(1);

    await act(async () => page.result.current.keepMine());

    expect(send.mock.calls[1][0]).toMatchObject({ body: 'mine, still typing', baseRev: 4, setAside: 'theirs' });
    expect(page.result.current.status).toBe('saved');
  });

  it('records my text before taking theirs, and keeps the choice open when that fails', async () => {
    send.mockRejectedValueOnce(clash('theirs', 4));
    const page = open();
    act(() => page.result.current.change('mine'));
    await pause();
    send.mockRejectedValueOnce(new Error('offline'));
    await act(() => page.result.current.takeTheirs().catch(() => {}));
    expect(page.result.current.value).toBe('mine');

    send.mockResolvedValue({ bodyRev: 4 });
    await act(() => page.result.current.takeTheirs());

    expect(send.mock.calls[2][0]).toEqual({ id: 'IDEA-1', setAside: 'mine' });
    expect(page.result.current.value).toBe('theirs');
    expect(page.result.current.clash).toBeNull();
  });

  it('does not ask about its own save whose answer was lost', async () => {
    send.mockRejectedValueOnce(new Error('connection reset'));
    const page = open();
    act(() => page.result.current.change('one'));
    await pause();
    send.mockRejectedValueOnce(clash('one', 1, 'me'));
    send.mockResolvedValue({ bodyRev: 2 });

    act(() => page.result.current.change('one two'));
    await pause();

    expect(page.result.current.clash).toBeNull();
    expect(send.mock.calls[2][0]).toMatchObject({ body: 'one two', baseRev: 1 });
  });

  it('offers text that never reached the server when the page is opened again, and sends nothing unasked', async () => {
    send.mockRejectedValue(new Error('offline'));
    const first = open();
    act(() => first.result.current.change('never sent'));
    await pause();
    first.unmount();
    const calls = send.mock.calls.length;

    const again = open();

    expect(again.result.current.offer).toMatchObject({ text: 'never sent', base: 'base' });
    expect(again.result.current.value).toBe('base');
    await pause();
    expect(send).toHaveBeenCalledTimes(calls);
  });

  it('keeps the offer over a reload, and asks which to keep when the page moved on since', async () => {
    send.mockRejectedValue(new Error('offline'));
    const first = open();
    act(() => first.result.current.change('never sent'));
    await pause();
    first.unmount();
    forgetPageSessions();

    const again = open(idea('newer', 7));
    act(() => again.result.current.takeOffer());

    expect(again.result.current.clash).toMatchObject({ body: 'newer', rev: 7 });
    expect(again.result.current.value).toBe('never sent');
  });

  it('asks the editor for unreported typing before showing a change made elsewhere', async () => {
    send.mockRejectedValueOnce(clash('theirs', 1));
    let typed = false;
    const page = renderHook(
      (i: Idea) => {
        const save = usePageSave(i, () => {
          if (typed) save.change('typed just now');
        });
        return save;
      },
      { initialProps: idea('base', 0) },
    );
    typed = true;

    page.rerender(idea('theirs', 1));

    expect(page.result.current.value).toBe('typed just now');
    await pause();
    expect(page.result.current.clash).toMatchObject({ body: 'theirs' });
  });

  it('keeps the offer until it is answered, however often the page is left', async () => {
    localStorage.setItem('idea-draft:IDEA-1:user:earlier', JSON.stringify({ text: 'never sent', base: 'base' }));
    open().unmount();

    const again = open();

    expect(again.result.current.offer).toMatchObject({ text: 'never sent', base: 'base' });
    expect(again.result.current.status).toBe('offer');
  });

  it('still records the replaced text when "Keep mine" only gets through on a later try', async () => {
    send.mockRejectedValueOnce(clash('theirs', 4));
    send.mockRejectedValueOnce(new Error('offline'));
    send.mockResolvedValue({ bodyRev: 5 });
    const page = open();
    act(() => page.result.current.change('mine'));
    await pause();
    await act(async () => page.result.current.keepMine());
    page.rerender(idea('theirs', 4));
    expect(page.result.current.value).toBe('mine');

    act(() => page.result.current.change('mine more'));
    await pause();

    expect(send.mock.calls[2][0]).toMatchObject({ body: 'mine more', baseRev: 4, setAside: 'theirs' });
    expect(page.result.current.status).toBe('saved');
  });

  it('asks again when "Keep mine" failed and the page was left', async () => {
    send.mockRejectedValueOnce(clash('theirs', 4));
    send.mockRejectedValueOnce(new Error('offline'));
    const first = open();
    act(() => first.result.current.change('mine'));
    await pause();
    await act(async () => first.result.current.keepMine());
    first.unmount();

    const again = open(idea('theirs', 4));
    act(() => again.result.current.takeOffer());

    expect(again.result.current.clash).toMatchObject({ body: 'theirs', rev: 4 });
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('offers the choice against the page as it is now, and takes the newest', async () => {
    send.mockRejectedValueOnce(clash('theirs', 4));
    send.mockResolvedValue({ bodyRev: 6 });
    const page = open();
    act(() => page.result.current.change('mine'));
    await pause();

    page.rerender(idea('theirs, longer', 6));
    // whoever wrote the newer text is not known, so nobody is named for it
    expect(page.result.current.clash).toMatchObject({ body: 'theirs, longer', rev: 6, by: null });
    await act(() => page.result.current.takeTheirs());

    expect(page.result.current.value).toBe('theirs, longer');
  });

  it('shows a change made elsewhere only while there is nothing unsaved', async () => {
    send.mockRejectedValue(new Error('offline'));
    const page = open();
    page.rerender(idea('theirs', 1));
    expect(page.result.current.value).toBe('theirs');
    act(() => page.result.current.change('theirs and mine'));

    page.rerender(idea('theirs again', 2));

    expect(page.result.current.value).toBe('theirs and mine');
  });
});

describe('two windows and unfinished saves', () => {
  const draft = (slot: string, text: string, at: number) =>
    localStorage.setItem(`idea-draft:IDEA-1:user:${slot}`, JSON.stringify({ text, base: 'base', at }));

  it('leaves another window’s unsent text alone, and offers it when the page is opened again', async () => {
    send.mockResolvedValue({ bodyRev: 1 });
    const page = open();
    draft('second-window', 'their unsent words', 1);
    act(() => page.result.current.change('mine'));
    await pause();
    page.unmount();

    const again = open(idea('mine', 1));

    expect(again.result.current.offer).toMatchObject({ text: 'their unsent words' });
  });

  it('offers each left-over text in turn, the newest first', () => {
    draft('one', 'older', 1);
    draft('two', 'newer', 2);
    const page = open();
    expect(page.result.current.offer?.text).toBe('newer');

    act(() => page.result.current.discardOffer());

    expect(page.result.current.offer?.text).toBe('older');
    act(() => page.result.current.discardOffer());
    expect(page.result.current.offer).toBeNull();
    expect(localStorage).toHaveLength(0);
  });

  it('puts what this window added under its own typing instead of asking', async () => {
    const page = open();
    act(() => page.result.current.change('base and more'));
    send.mockResolvedValueOnce({});
    await appendToPage(send, idea('base', 0), 'from the AI');
    send.mockRejectedValueOnce(clash('base\n\nfrom the AI', 1, 'user'));
    send.mockResolvedValue({ bodyRev: 2 });

    await pause();

    expect(page.result.current.clash).toBeNull();
    expect(send.mock.calls[2][0]).toMatchObject({ body: 'base and more\n\nfrom the AI', baseRev: 1 });
    expect(page.result.current.value).toBe('base and more\n\nfrom the AI');
  });

  it('waits for the typing to stop before it saves', async () => {
    send.mockResolvedValue({ bodyRev: 1 });
    const page = open();
    act(() => page.result.current.change('one'));
    for (let i = 0; i < 4; i++) {
      await act(() => vi.advanceTimersByTimeAsync(AUTOSAVE_MS / 2));
      act(() => page.result.current.typing());
    }
    expect(send).not.toHaveBeenCalled();
    expect(page.result.current.status).toBe('saving');

    await pause();

    expect(send).toHaveBeenCalledTimes(1);
    expect(page.result.current.status).toBe('saved');
  });

  it('tries again by itself when the server could not be reached', async () => {
    send.mockRejectedValueOnce(new Error('offline'));
    send.mockResolvedValue({ bodyRev: 1 });
    const page = open();
    act(() => page.result.current.change('one'));
    await pause();
    expect(page.result.current.status).toBe('error');

    await act(() => vi.advanceTimersByTimeAsync(RETRY_MS));

    expect(send).toHaveBeenCalledTimes(2);
    expect(page.result.current.status).toBe('saved');
  });

  it('tries again as soon as the browser is back online, but never after a refusal', async () => {
    send.mockRejectedValueOnce({ status: 400 });
    send.mockResolvedValue({ bodyRev: 1 });
    const page = open();
    act(() => page.result.current.change('one'));
    await pause();
    await act(async () => void window.dispatchEvent(new Event('online')));
    expect(send).toHaveBeenCalledTimes(1);

    send.mockRejectedValueOnce(new Error('offline'));
    act(() => page.result.current.change('one two'));
    await pause();
    await act(async () => void window.dispatchEvent(new Event('online')));

    expect(send).toHaveBeenCalledTimes(3);
    expect(page.result.current.status).toBe('saved');
  });

  it('shows theirs on a page that can no longer be changed, without writing, and keeps mine to copy', async () => {
    send.mockRejectedValueOnce(clash('theirs', 4));
    const page = open();
    act(() => page.result.current.change('mine'));
    await pause();

    await act(() => page.result.current.showTheirs());

    expect(send).toHaveBeenCalledTimes(1);
    expect(page.result.current.value).toBe('theirs');
    expect(page.result.current.clash).toBeNull();
    expect(page.result.current.offer).toMatchObject({ text: 'mine' });
  });

  it('drops the question once the two texts are the same', async () => {
    send.mockRejectedValueOnce(clash('theirs', 4));
    const page = open();
    act(() => page.result.current.change('mine'));
    await pause();

    act(() => page.result.current.change('theirs'));

    expect(page.result.current.clash).toBeNull();
    expect(page.result.current.status).toBe('saved');
    expect(localStorage).toHaveLength(0);
  });

  it('takes the last keys from the editor when the window is closed', () => {
    const flush = vi.fn();
    renderHook(() => usePageSave(idea('base', 0), flush));
    flush.mockClear();

    window.dispatchEvent(new Event('pagehide'));

    expect(flush).toHaveBeenCalled();
  });

  it('says typing has to wait while their text is being taken', async () => {
    send.mockRejectedValueOnce(clash('theirs', 4));
    const page = open();
    act(() => page.result.current.change('mine'));
    await pause();
    let done: () => void = () => {};
    send.mockImplementationOnce(() => new Promise<void>((resolve) => (done = resolve)));

    let taking: Promise<void> = Promise.resolve();
    act(() => void (taking = page.result.current.takeTheirs()));
    expect(page.result.current.taking).toBe(true);

    await act(async () => {
      done();
      await taking;
    });
    expect(page.result.current.taking).toBe(false);
  });
});

describe('appendToPage', () => {
  it('adds the block under the newer text when the page moved on', async () => {
    send.mockRejectedValueOnce(clash('newer', 3));
    send.mockResolvedValue({});

    await appendToPage(send, idea('old', 2), 'block');

    expect(send.mock.calls[0][0]).toMatchObject({ body: 'old\n\nblock', baseRev: 2 });
    expect(send.mock.calls[1][0]).toMatchObject({ body: 'newer\n\nblock', baseRev: 3, ai: true });
  });

  it('passes on any other refusal', async () => {
    send.mockRejectedValue({ code: 'closed' });

    await expect(appendToPage(send, idea('', 0), 'block')).rejects.toMatchObject({ code: 'closed' });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('does not offer the text of a window that is still open, and offers it once that window has closed', async () => {
    const held = [{ name: 'idea-draft-window:busy' }];
    Object.defineProperty(navigator, 'locks', {
      configurable: true,
      value: { query: () => Promise.resolve({ held }) },
    });
    try {
      localStorage.setItem('idea-draft:IDEA-1:user:busy', JSON.stringify({ text: 'half typed', base: 'base', at: 1 }));
      const page = open();
      await act(async () => {});
      expect(page.result.current.offer).toBeNull();
      page.unmount();

      held.length = 0;
      const again = open();
      await act(async () => {});

      expect(again.result.current.offer).toMatchObject({ text: 'half typed' });
    } finally {
      Reflect.deleteProperty(navigator, 'locks');
    }
  });

  it('does not offer a left-over text over keys the editor has not reported when the answer comes', async () => {
    let answer: () => void = () => {};
    Object.defineProperty(navigator, 'locks', {
      configurable: true,
      value: { query: () => new Promise((resolve) => (answer = () => resolve({ held: [] }))) },
    });
    try {
      send.mockResolvedValue({ bodyRev: 1 });
      localStorage.setItem('idea-draft:IDEA-1:user:gone', JSON.stringify({ text: 'left over', base: 'base', at: 1 }));
      let unreported: string | null = null;
      const page = renderHook(() => {
        const save = usePageSave(idea('base', 0), () => {
          if (unreported !== null) save.change(unreported);
          unreported = null;
        });
        return save;
      });
      unreported = 'base and typing';

      await act(async () => answer());

      expect(page.result.current.offer).toBeNull();
      expect(page.result.current.value).toBe('base and typing');
    } finally {
      Reflect.deleteProperty(navigator, 'locks');
    }
  });

  it.each(['keepMine', 'takeTheirs'] as const)(
    'offers the next left-over text once a choice is answered (%s)',
    async (choose) => {
      for (const [slot, text, at] of [
        ['one', 'older', 1],
        ['two', 'newer', 2],
      ] as const)
        localStorage.setItem(`idea-draft:IDEA-1:user:${slot}`, JSON.stringify({ text, base: 'base', at }));
      send.mockResolvedValue({ bodyRev: 5 });
      const page = open();
      // "Use my text" on a page that moved on since it was written asks which to keep
      page.rerender(idea('moved on', 3));
      await act(async () => page.result.current.takeOffer());
      expect(page.result.current.clash).not.toBeNull();
      expect(page.result.current.offer).toBeNull();

      await act(async () => {
        await page.result.current[choose]();
      });

      expect(page.result.current.offer?.text).toBe('older');
    },
  );
});

describe('a clash that is written over again, and a second window over plain http (gh-428)', () => {
  it('goes on naming who wrote, by asking with the old version', async () => {
    send.mockRejectedValueOnce(clash('theirs', 4));
    send.mockRejectedValueOnce(clash('theirs, longer', 6));
    const page = open();
    act(() => page.result.current.change('mine'));
    await pause();
    await act(async () => page.rerender(idea('theirs, longer', 6)));
    expect(send.mock.calls[1][0]).toMatchObject({ body: 'mine', baseRev: 0 });
    expect(page.result.current.clash).toMatchObject({ body: 'theirs, longer', by: 'Mia' });
  });

  it('asks nothing when the page came to say what is on screen', async () => {
    send.mockRejectedValueOnce(clash('theirs', 4));
    const page = open();
    act(() => page.result.current.change('mine'));
    await pause();
    await act(async () => page.rerender(idea('mine', 5)));
    expect(page.result.current.clash).toBeNull();
    expect(page.result.current.status).toBe('saved');
  });

  it('is not offered what another open window still holds', () => {
    const slot = 'idea-draft:IDEA-1:user:other';
    localStorage.setItem(slot, JSON.stringify({ text: 'half', base: 'base', at: 1, beat: Date.now() }));
    expect(open().result.current.offer).toBeNull();
    cleanup();
    forgetPageSessions();
    localStorage.setItem(slot, JSON.stringify({ text: 'half', base: 'base', at: 1, beat: 0 }));
    expect(open().result.current.offer).toMatchObject({ text: 'half' });
  });

  it('leaves what is typed or flushed while the window closes as left behind', () => {
    const page = open();
    act(() => void window.dispatchEvent(new Event('pagehide')));
    act(() => page.result.current.change('last words'));
    const stored = Object.keys(localStorage).filter((k) => k.startsWith('idea-draft:'));
    expect(stored.map((k) => JSON.parse(localStorage.getItem(k)!).beat)).toEqual([0]);
    act(() => void window.dispatchEvent(new Event('pageshow')));
  });
});
