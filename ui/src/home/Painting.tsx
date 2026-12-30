/** The painting of the box's ratio, with the stars and the moon that move over it. */
import type { CSSProperties } from 'react';
import manifest from './assets/paintings/starry-night.json';
import type { Box } from './layout';
import { useSized, type Size } from './useSized';

const FILES = import.meta.glob<string>('./assets/paintings/*.webp', { eager: true, query: '?url', import: 'default' });
const fileOf = (name: string) => FILES[`./assets/paintings/${name}`];

/** Where one strip stands: its place in the painting's pixels, scaled and cropped like the painting itself. */
export function starsOf(box: Box) {
  const painting = manifest.ratios[box.ratio];
  const k = Math.max(box.width / painting.width, box.height / painting.height);
  const dx = (box.width - painting.width * k) / 2;
  const dy = (box.height - painting.height * k) / 2;
  return painting.places.map((p) => ({
    file: fileOf(manifest.strips[p.strip as keyof typeof manifest.strips].file),
    left: Math.round(p.x * k + dx),
    top: Math.round(p.y * k + dy),
    size: Math.round(p.size * k),
  }));
}

/** How many of the screen's own pixels one board pixel takes. */
const pixelsOf = (box: Box) => box.zoom * (window.devicePixelRatio || 1);

/** The pixels the painting takes on the screen: it covers the box, cropped. */
export function paintSize(box: Box): Size {
  const painting = manifest.ratios[box.ratio];
  const k = Math.max(box.width / painting.width, box.height / painting.height) * pixelsOf(box);
  return { width: Math.ceil(painting.width * k), height: Math.ceil(painting.height * k) };
}

/** The pixels one strip takes on the screen: a row of frames, each as large as the star is drawn. */
export function stripSize(box: Box, size: number): Size {
  const frame = Math.ceil(size * pixelsOf(box));
  return { width: frame * manifest.loop.frames, height: frame };
}

function Star({ box, file, left, top, size }: { box: Box } & ReturnType<typeof starsOf>[number]) {
  const url = useSized(file, stripSize(box, size));
  const at: CSSProperties = { left, top, width: size, height: size };
  return (
    <span className="strip" style={at} aria-hidden="true">
      {url ? <img alt="" src={url} /> : null}
    </span>
  );
}

/** The painting. It is drawn once; only the strips over it move, each by `transform` in its own clipped box. */
export function Painting({ box }: { box: Box }) {
  const url = useSized(fileOf(manifest.ratios[box.ratio].file), paintSize(box));
  return (
    <>
      <img className="desk-paint" alt="" src={url} />
      {starsOf(box).map((star, i) => (
        <Star key={`${box.ratio}-${i}`} box={box} {...star} />
      ))}
    </>
  );
}
