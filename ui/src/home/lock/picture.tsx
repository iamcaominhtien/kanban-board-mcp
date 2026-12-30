/** `renderLockImage`: the lock screen as a picture, for systems that show only a picture there. */
import { toCanvas } from 'html-to-image';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { client } from '../../api/client';
import { CastContext } from '../characters/stage';
import { boxOf, type Box } from '../layout';
import { loadSettings, type HomeSettings } from '../settings';
import type { HomeSnapshot } from '../types';
import type { Reading } from '../useSnapshot';
import { lastReading } from './last';
import { LockView } from './LockView';
import { readLock } from './prefs';
import { useStage } from './useStage';

/** The longest side of a picture: more than any screen, and a canvas can still hold it. */
const LARGEST = 8192;
/** How long the pictures on the page get to load. */
const LOAD_MS = 8000;
const STEP_MS = 50;

interface Seen {
  data: HomeSnapshot | null;
  state: Reading['state'];
  since: number | null;
}

/** The board now; when it cannot be reached, what the page read last, with its time. */
async function read({ project, days }: HomeSettings): Promise<Seen> {
  try {
    const params = { project: project ?? undefined, days };
    const { data } = await client.get<HomeSnapshot>('/api/home', { params, timeout: LOAD_MS });
    return { data, state: 'ready', since: null };
  } catch {
    const last = lastReading();
    return last ? { data: last.data, state: 'offline', since: last.at } : { data: null, state: 'failed', since: null };
  }
}

interface PictureProps {
  box: Box;
  seen: Seen;
  settings: HomeSettings;
}

function Picture({ box, seen, settings }: PictureProps) {
  const cast = useStage(seen.data, 'still');
  return (
    <CastContext.Provider value={cast}>
      <LockView
        saved
        box={box}
        {...seen}
        now={Date.now()}
        prefs={readLock(settings.lock)}
        backlog={settings.backlog !== false}
      />
    </CastContext.Provider>
  );
}

const pause = () => new Promise((done) => setTimeout(done, STEP_MS));

/** Waits until the fonts, the painting and the characters are drawn, or for `LOAD_MS`. */
async function drawn(root: HTMLElement) {
  const ready = () =>
    Boolean(root.querySelector('main')) &&
    !root.querySelector('.face-letter') &&
    [...root.querySelectorAll('img')].every((img) => img.getAttribute('src') && img.complete);
  for (let waited = 0; waited < LOAD_MS && !ready(); waited += STEP_MS) await pause();
  await document.fonts?.ready;
}

const sizeOk = (side: number) => Number.isInteger(side) && side > 0 && side <= LARGEST;

/**
 * The lock screen as a PNG of exactly `width` by `height` pixels: no clock, no running time, no password field. With
 * titles hidden it draws none; its name carries none either.
 * @throws RangeError when a side is not a whole number from 1 to 8192.
 */
export async function renderLockImage(width: number, height: number): Promise<File> {
  if (!sizeOk(width) || !sizeOk(height)) throw new RangeError('A picture is 1 to 8192 pixels on each side.');
  const settings = loadSettings();
  const seen = await read(settings);
  const box = boxOf(width, height);
  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.setAttribute('inert', '');
  Object.assign(host.style, { position: 'fixed', left: '-100000px', top: '0' });
  document.body.appendChild(host);
  const root = createRoot(host);
  try {
    // drawn before the wait begins: the pictures to wait for are then on the page
    flushSync(() => root.render(<Picture box={box} seen={seen} settings={settings} />));
    await drawn(host);
    const main = host.querySelector<HTMLElement>('main');
    if (!main) throw new Error('The lock screen could not be drawn.');
    const size = { width: box.width, height: box.height, canvasWidth: width, canvasHeight: height };
    const canvas = await toCanvas(main, { ...size, pixelRatio: 1 });
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'));
    if (!blob) throw new Error('The picture could not be made.');
    return new File([blob], `lock-${width}x${height}.png`, { type: 'image/png' });
  } finally {
    root.unmount();
    host.remove();
  }
}
