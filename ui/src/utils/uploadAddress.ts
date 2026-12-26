/**
 * Which addresses are pictures and files of this board.
 */
import { resolveOrigin } from '../api/resolveOrigin';
import { sketchIdOf } from '../components/sketch/sketchRefs';

// the name the server gives an upload ends in twelve hex digits (`build_upload_filename`)
const GIVEN_NAME = /-[0-9a-f]{12}(\.[A-Za-z0-9]+)?$/;

/**
 * The `/uploads/…` path of an address of this board, else null. This board is the origin the page asks, or this
 * computer by another port when the name is one the server gives: the desktop app's server changes its port, so a
 * picture stored with a full address carries an older one.
 */
export function boardUploadPath(address: string): string | null {
  if (address.startsWith('/uploads/')) return address;
  if (!/^https?:\/\//i.test(address)) return null;
  try {
    const url = new URL(address);
    if (!url.pathname.startsWith('/uploads/')) return null;
    const here = url.origin === new URL(resolveOrigin(), window.location.href).origin;
    const computer = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) && GIVEN_NAME.test(url.pathname);
    return here || computer ? `${url.pathname}${url.search}${url.hash}` : null;
  } catch {
    return null;
  }
}

/** The address to load a picture or file from. For showing only: what is stored stays as it is. */
export function uploadSrc(address: string): string {
  const path = boardUploadPath(address);
  return path ? `${resolveOrigin()}${path}` : address;
}

/**
 * The address to show a picture from: as {@link uploadSrc}, and a `sketch:` picture (one that stands inside a link,
 * so it is no sketch block) is the sketch's PNG.
 */
export function pictureSrc(address: string): string {
  const sketch = sketchIdOf(address);
  return sketch ? `${resolveOrigin()}/sketches/${sketch}/png` : uploadSrc(address);
}
