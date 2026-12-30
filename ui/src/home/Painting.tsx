/** The chosen painting's still of the box's ratio, with the small parts that move over it. */
import type { CSSProperties } from 'react';
import type { Box } from './layout';
import { usePainting } from './paint/context';
import { manifestOf, type PaintingId, type PaintingManifest } from './paint/paintings';
import { useSized, type Size } from './useSized';

// addresses only: a file is fetched when an `<img>` shows it, so only the chosen painting is loaded
const FILES = import.meta.glob<string>('./assets/paintings/*.webp', { eager: true, query: '?url', import: 'default' });
const fileOf = (name: string) => FILES[`./assets/paintings/${name}`];

/** The files of a painting that is offered; The Starry Night's are always here. */
const painted = (id: PaintingId): PaintingManifest => manifestOf(id) ?? (manifestOf('starry') as PaintingManifest);

/** Where one strip stands: its place in the painting's pixels, scaled and cropped like the painting itself. */
export function starsOf(box: Box, id: PaintingId = 'starry') {
  const { ratios, strips } = painted(id);
  const painting = ratios[box.ratio];
  const k = Math.max(box.width / painting.width, box.height / painting.height);
  const dx = (box.width - painting.width * k) / 2;
  const dy = (box.height - painting.height * k) / 2;
  return painting.places.map((p) => ({
    // its place in the file, which no size of the window changes: the element stays, and keeps its turn
    at: `${p.strip} ${p.x} ${p.y}`,
    file: fileOf(strips[p.strip].file),
    frameSize: strips[p.strip].frameSize,
    left: Math.round(p.x * k + dx),
    top: Math.round(p.y * k + dy),
    size: Math.round(p.size * k),
  }));
}

/** How many of the screen's own pixels one board pixel takes. */
const pixelsOf = (box: Box) => box.zoom * (window.devicePixelRatio || 1);

/** The pixels the painting takes on the screen: it covers the box, cropped. Never more than its file holds. */
export function paintSize(box: Box, id: PaintingId = 'starry'): Size {
  const painting = painted(id).ratios[box.ratio];
  const k = Math.min(1, Math.max(box.width / painting.width, box.height / painting.height) * pixelsOf(box));
  return { width: Math.ceil(painting.width * k), height: Math.ceil(painting.height * k) };
}

/**
 * The pixels one strip takes on the screen: a row of frames, each as large as the part is drawn.
 * @param frameSize - A frame's size in the file, which is never passed.
 * @param frames - How many frames the row holds.
 */
export function stripSize(box: Box, size: number, frameSize: number, frames = 16): Size {
  const frame = Math.min(frameSize, Math.ceil(size * pixelsOf(box)));
  return { width: frame * frames, height: frame };
}

type Place = Omit<ReturnType<typeof starsOf>[number], 'at'>;

function Star({ box, id, file, frameSize, left, top, size }: { box: Box; id: PaintingId } & Place) {
  const { frames, ms } = painted(id).loop;
  const url = useSized(file, stripSize(box, size, frameSize, frames));
  const at: CSSProperties = { left, top, width: size, height: size };
  // the desk says the turn of The Starry Night; each painting says its own
  const turn = { '--star-frames': frames, '--star-ms': `${frames * ms}ms` } as CSSProperties;
  return (
    <span className="strip" style={{ ...at, ...turn }} aria-hidden="true">
      {/* there before its file is, so all strips start their turn together */}
      <img alt="" src={url} />
    </span>
  );
}

/** The painting. It is drawn once; only the strips over it move, each by `transform` in its own clipped box. */
export function Painting({ box }: { box: Box }) {
  const id = usePainting();
  const { ratios } = painted(id);
  const url = useSized(fileOf(ratios[box.ratio].file), paintSize(box, id));
  return (
    <>
      <img className="desk-paint" alt="" src={url} />
      {starsOf(box, id).map(({ at, ...star }) => (
        <Star key={`${id}-${box.ratio}-${at}`} box={box} id={id} {...star} />
      ))}
    </>
  );
}
