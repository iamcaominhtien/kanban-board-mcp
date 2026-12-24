import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { FrameSaver, IDLE_MS, MAX_WAIT_MS, QUIET_MS, type FrameDraft, type FrameSaverDeps } from './frameSaver';

function setup(extra: Partial<FrameSaverDeps> = {}) {
  let rev = 1;
  let draft: FrameDraft | null = null;
  const deps = {
    lock: vi.fn(async () => undefined),
    unlock: vi.fn(async () => undefined),
    heartbeat: vi.fn(async () => undefined),
    save: vi.fn(async () => ++rev),
    keep: vi.fn((d: FrameDraft) => {
      draft = d;
      return true;
    }),
    forget: vi.fn(() => {
      draft = null;
    }),
    failed: vi.fn(),
    ...extra,
  };
  return { deps, saver: new FrameSaver(deps, { rev: 1, text: 'a' }), draft: () => draft };
}

describe('saving a frame edited by hand', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  test('ten edits within a second take the lock once and make one revision, after 30 s of quiet', async () => {
    const { deps, saver, draft } = setup();
    for (let i = 0; i < 10; i++) {
      saver.edit(`a${i}`);
      await vi.advanceTimersByTimeAsync(90);
    }
    expect(draft()).toEqual({ rev: 1, text: 'a9' });
    expect(deps.save).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(QUIET_MS);
    expect(deps.save.mock.calls).toEqual([['a9', 1]]);
    expect(deps.lock).toHaveBeenCalledTimes(1);
    expect(draft()).toBeNull();
  });

  test('somebody who never pauses is still saved every 2 minutes', async () => {
    const { deps, saver } = setup();
    for (let t = 0; t <= MAX_WAIT_MS; t += 10_000) {
      saver.edit(`at ${t}`);
      await vi.advanceTimersByTimeAsync(10_000);
    }
    expect(deps.save).toHaveBeenCalledTimes(1);
  });

  test('flush saves at once (Done, Present, restore, close), and only when something changed', async () => {
    const { deps, saver } = setup();
    expect(await saver.flush()).toBe(true);
    saver.edit('b');
    expect(await saver.flush()).toBe(true);
    expect(await saver.flush()).toBe(true);
    expect(deps.save).toHaveBeenCalledTimes(1);
  });

  test('a draft that cannot be stored is saved at once', async () => {
    const { deps, saver } = setup({ keep: () => false });
    saver.edit('b');
    await vi.advanceTimersByTimeAsync(0);
    expect(deps.save).toHaveBeenCalledWith('b', 1);
  });

  test('10 minutes without a change saves and lets go of the lock', async () => {
    const { deps, saver } = setup();
    saver.edit('b');
    await vi.advanceTimersByTimeAsync(IDLE_MS + 1000);
    expect(deps.save).toHaveBeenCalledTimes(1);
    expect(deps.unlock).toHaveBeenCalledTimes(1);
    const beats = deps.heartbeat.mock.calls.length;
    await vi.advanceTimersByTimeAsync(IDLE_MS);
    expect(deps.heartbeat.mock.calls.length).toBe(beats);
  });

  test('a refused save keeps the draft and writes nothing over anything until told to', async () => {
    const save = vi.fn().mockRejectedValueOnce(new Error('newer')).mockResolvedValue(9);
    const { deps, saver, draft } = setup({ save });
    saver.edit('b');
    expect(await saver.flush()).toBe(false);
    saver.edit('c');
    await vi.advanceTimersByTimeAsync(MAX_WAIT_MS);
    expect(save).toHaveBeenCalledTimes(1);
    expect(draft()).toEqual({ rev: 1, text: 'c' });
    expect(deps.failed).toHaveBeenCalledTimes(1);
    expect(await saver.retry(5)).toBe(true);
    expect(save).toHaveBeenLastCalledWith('c', 5);
  });

  test('a frame is taken when somebody starts typing, and the one who is refused is told by the caller', async () => {
    const { deps, saver } = setup();
    await saver.claim();
    await saver.claim();
    expect(deps.lock).toHaveBeenCalledTimes(1);
    expect(saver.dirty).toBe(false);
    const held = new Error('held');
    const other = setup({ lock: vi.fn().mockRejectedValue(held) });
    await expect(other.saver.claim()).rejects.toBe(held);
    expect(other.deps.failed).not.toHaveBeenCalled();
  });
});
