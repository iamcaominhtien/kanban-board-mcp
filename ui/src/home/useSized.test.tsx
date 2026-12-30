// @vitest-environment jsdom
import { act, render, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { compose } from './characters/compose';
import { frameHeight } from './characters/sheets';
import { boxOf } from './layout';
import { Painting, paintSize, stripSize } from './Painting';
import { useSized } from './useSized';

const bitmap = { width: 1280, height: 800, close: vi.fn() };
const decode = vi.fn(async () => bitmap);
const revoke = vi.fn();
let made = 0;

class Request {
  response = new Blob(['picture']);
  responseType = '';
  onload?: () => void;
  onerror?: () => void;
  open() {}
  send() {
    queueMicrotask(() => this.onload?.());
  }
}

const context = { fillRect: vi.fn(), drawImage: vi.fn(), fillStyle: '', globalCompositeOperation: '' };

beforeEach(() => {
  made = 0;
  decode.mockClear();
  revoke.mockClear();
  vi.stubGlobal('createImageBitmap', decode);
  vi.stubGlobal('XMLHttpRequest', Request);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done) => done(new Blob(['png'])));
  URL.createObjectURL = vi.fn(() => `blob:sized-${++made}`);
  URL.revokeObjectURL = revoke;
  window.history.replaceState(null, '', '/?home=1&desktop=main');
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

const settle = () => act(() => new Promise((done) => setTimeout(done, 0)));

const SIZE = { width: 1280, height: 800 };

describe('a picture at the size it is drawn', () => {
  it('is the file itself in a window of its own', async () => {
    window.history.replaceState(null, '', '/?home=1');
    const { result } = renderHook(() => useSized('paint.webp', SIZE));
    expect(result.current).toBe('paint.webp');
    await settle();
    expect(decode).not.toHaveBeenCalled();
  });

  it('is decoded straight to that size behind the icons, never through an image element', async () => {
    const { result, unmount } = renderHook(() => useSized('a.webp', SIZE));
    expect(result.current).toBeUndefined();
    await settle();
    expect(decode).toHaveBeenCalledWith(expect.any(Blob), {
      resizeWidth: 1280,
      resizeHeight: 800,
      resizeQuality: 'high',
    });
    expect(result.current).toBe('blob:sized-1');
    expect(bitmap.close).toHaveBeenCalled();
    unmount();
  });

  it('is made once for all who show it, and freed after the last one', async () => {
    const first = renderHook(() => useSized('b.webp', SIZE));
    const second = renderHook(() => useSized('b.webp', SIZE));
    await settle();
    expect(decode).toHaveBeenCalledTimes(1);
    expect(second.result.current).toBe(first.result.current);
    vi.useFakeTimers();
    first.unmount();
    await act(() => vi.advanceTimersByTimeAsync(2000));
    expect(revoke).not.toHaveBeenCalled();
    second.unmount();
    await act(() => vi.advanceTimersByTimeAsync(2000));
    expect(revoke).toHaveBeenCalledWith('blob:sized-1');
  });

  it('keeps the last one while another size is made', async () => {
    const { result, rerender, unmount } = renderHook(({ width }) => useSized('c.webp', { width, height: 800 }), {
      initialProps: { width: 1280 },
    });
    await settle();
    rerender({ width: 1920 });
    expect(result.current).toBe('blob:sized-1');
    await settle();
    expect(result.current).toBe('blob:sized-2');
    unmount();
  });

  it('keeps the last picture, not yet freed, while another file is made', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { result, rerender, unmount } = renderHook(({ url }) => useSized(url, SIZE), {
      initialProps: { url: 'wide.webp' },
    });
    await settle();
    let ready = (_: typeof bitmap) => undefined as void;
    decode.mockImplementationOnce(() => new Promise((done) => (ready = done)));
    rerender({ url: 'tall.webp' });
    await act(() => vi.advanceTimersByTimeAsync(3000));
    expect(result.current).toBe('blob:sized-1');
    expect(revoke).not.toHaveBeenCalled();
    await act(async () => ready(bitmap));
    await act(() => vi.advanceTimersByTimeAsync(3000));
    expect(result.current).toBe('blob:sized-2');
    expect(revoke).toHaveBeenCalledWith('blob:sized-1');
    unmount();
  });

  it('is the file itself when it cannot be made', async () => {
    decode.mockRejectedValueOnce(new Error('no'));
    const { result, unmount } = renderHook(() => useSized('d.webp', SIZE));
    await settle();
    expect(result.current).toBe('d.webp');
    unmount();
  });
});

describe('the painting behind the icons', () => {
  const box = boxOf(1280, 756);

  it('takes the pixels of the screen, not those of its files', () => {
    expect(paintSize(box)).toEqual({ width: 1280, height: 800 });
    // 16 frames in a row, each as large as a star of 146 board pixels is on this screen
    expect(stripSize(box, 146, 496)).toEqual({ width: 16 * 117, height: 117 });
  });

  it('takes no more pixels than its files hold', () => {
    // an upright 4K screen, from a file of 1440 by 2560
    expect(paintSize(boxOf(2160, 3840))).toEqual({ width: 1440, height: 2560 });
    expect(stripSize(boxOf(5120, 2880), 262, 360).height).toBe(360);
  });

  it('shows no file before its smaller picture is there', async () => {
    const { container, unmount } = render(<Painting box={box} />);
    expect(container.querySelector('.desk-paint')?.getAttribute('src')).toBeNull();
    // the strips are there from the start, without a file, so that their turns start together
    expect(container.querySelectorAll('.strip img').length).toBeGreaterThan(0);
    expect(container.querySelectorAll('.strip img[src]')).toHaveLength(0);
    await settle();
    const sources = [...container.querySelectorAll('img')].map((img) => img.getAttribute('src'));
    expect(sources.length).toBeGreaterThan(1);
    expect(sources.every((src) => src?.startsWith('blob:'))).toBe(true);
    unmount();
  });
});

describe('the characters behind the icons', () => {
  it('are made no taller than the largest one is drawn', () => {
    vi.stubGlobal('innerWidth', 1280);
    vi.stubGlobal('innerHeight', 756);
    expect(frameHeight()).toBe(133);
    window.history.replaceState(null, '', '/?home=1');
    expect(frameHeight()).toBeUndefined();
  });

  it('are composed from pictures decoded at that height', async () => {
    await compose('art.webp', 'mask.webp', '#123456', 133);
    expect(decode).toHaveBeenCalledTimes(2);
    expect(decode).toHaveBeenCalledWith(expect.any(Blob), { resizeHeight: 133, resizeQuality: 'high' });
  });
});
