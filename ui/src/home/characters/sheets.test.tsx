// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetSheets, KEPT, keptSheets, useSheet } from './sheets';

const compose = vi.hoisted(() => vi.fn());
vi.mock('./compose', () => ({ compose }));
const revoke = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  URL.revokeObjectURL = revoke;
  let n = 0;
  compose.mockImplementation(() => Promise.resolve(`blob:${(n += 1)}`));
});

afterEach(() => {
  cleanup();
  forgetSheets();
});

const settle = () => act(async () => undefined);
const color = (i: number) => `#${String(i).padStart(6, '0')}`;

describe('the sheets', () => {
  it('draws a role, state and colour once for all who show it', async () => {
    const a = renderHook(() => useSheet('dev', 'work', color(1), true, '1'));
    const b = renderHook(() => useSheet('dev', 'work', color(1), true, '1'));
    await settle();
    expect(a.result.current.url).toBe(b.result.current.url);
    expect(compose).toHaveBeenCalledTimes(1);
  });

  it(`keeps at most ${KEPT} and frees those nobody shows`, async () => {
    for (let i = 0; i < KEPT + 6; i += 1) {
      renderHook(() => useSheet('dev', 'work', color(i), true, '1')).unmount();
    }
    await settle();
    expect(keptSheets()).toBe(KEPT);
    expect(revoke).toHaveBeenCalledTimes(6);
  });

  it('tries a sheet that failed again at the next reading, not before', async () => {
    compose.mockImplementationOnce(() => Promise.reject(new Error('gone')));
    const view = renderHook(({ reading }) => useSheet('dev', 'work', color(1), true, reading), {
      initialProps: { reading: '1' },
    });
    await settle();
    expect(view.result.current).toMatchObject({ url: null, failed: true });
    expect(compose).toHaveBeenCalledTimes(1);
    view.rerender({ reading: '2' });
    await settle();
    expect(view.result.current.url).toBe('blob:1');
  });

  it('loads nothing that is not wanted', async () => {
    renderHook(() => useSheet('dev', 'work', color(1), false, '1'));
    await settle();
    expect(compose).not.toHaveBeenCalled();
  });
});
