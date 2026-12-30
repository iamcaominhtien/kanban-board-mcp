/**
 * A picture at the size it is drawn at, for Home on the desktop: the screen then keeps no far larger bitmap. The
 * painting and its strips hold about 110 MB of pixels as they come, and under 10 MB at the size of a small screen.
 * In a window or a tab the file is used as it is.
 */
import { useEffect, useState } from 'react';
import { desktopRole } from './desktop/useDesktop';

export interface Size {
  width: number;
  height: number;
}

interface Entry {
  url: Promise<string>;
  users: number;
}

const kept = new Map<string, Entry>();

/** Whether pictures are sized: only behind the icons, where Home stays in memory all day. */
export const sizes = (): boolean => desktopRole() !== null && typeof createImageBitmap === 'function';

/** The file's bytes. The app's pages come from disk, where `fetch` reads nothing. */
export function read(url: string): Promise<Blob> {
  return new Promise((done, failed) => {
    const request = new XMLHttpRequest();
    request.open('GET', url);
    request.responseType = 'blob';
    request.onload = () => done(request.response as Blob);
    request.onerror = () => failed(new Error(`cannot read ${url}`));
    request.send();
  });
}

/** A new address of the picture at `url`, its pixels the size wanted. */
async function resized(url: string, { width, height }: Size): Promise<string> {
  // decoded from the bytes and straight to the size wanted: an `<img>` would leave the whole picture in the cache
  const bitmap = await createImageBitmap(await read(url), {
    resizeWidth: width,
    resizeHeight: height,
    resizeQuality: 'high',
  });
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0);
  bitmap.close();
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'));
  // the canvas's own pixels go now, not with the next collection
  canvas.width = 0;
  if (!blob) throw new Error('no picture');
  return URL.createObjectURL(blob);
}

function take(key: string, url: string, size: Size): Entry {
  let entry = kept.get(key);
  if (!entry) {
    // a picture that cannot be sized is used as it is
    entry = { url: resized(url, size).catch(() => url), users: 0 };
    kept.set(key, entry);
  }
  entry.users += 1;
  return entry;
}

function release(key: string, entry: Entry, url: string) {
  entry.users -= 1;
  if (entry.users > 0) return;
  kept.delete(key);
  void entry.url.then((made) => made !== url && URL.revokeObjectURL(made));
}

/**
 * The address to draw `url` with at `size`, in the screen's own pixels; `undefined` until the first one is made. The
 * last one stays while another size is made.
 */
export function useSized(url: string, { width, height }: Size): string | undefined {
  const wanted = sizes();
  const [made, setMade] = useState<{ of: string; url: string }>();
  useEffect(() => {
    if (!wanted) return undefined;
    const key = `${url}@${width}x${height}`;
    const entry = take(key, url, { width, height });
    let live = true;
    void entry.url.then((next) => live && setMade({ of: url, url: next }));
    // held until the next one is drawn: React runs this after the next effect has taken its own
    return () => {
      live = false;
      setTimeout(() => release(key, entry, url), 1000);
    };
  }, [wanted, url, width, height]);
  if (!wanted) return url;
  return made?.of === url ? made.url : undefined;
}
