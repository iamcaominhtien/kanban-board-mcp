/** The painting of the box's ratio, with the stars and the moon that move over it. */
import type { CSSProperties } from 'react';
import manifest from './assets/paintings/starry-night.json';
import type { Box } from './layout';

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

/** The painting. It is drawn once; only the strips over it move, each by `transform` in its own clipped box. */
export function Painting({ box }: { box: Box }) {
  return (
    <>
      <img className="desk-paint" alt="" src={fileOf(manifest.ratios[box.ratio].file)} />
      {starsOf(box).map((star, i) => {
        const at: CSSProperties = { left: star.left, top: star.top, width: star.size, height: star.size };
        return (
          <span key={`${box.ratio}-${i}`} className="strip" style={at} aria-hidden="true">
            <img alt="" src={star.file} />
          </span>
        );
      })}
    </>
  );
}
