/**
 * The seven paintings of Home. One is offered when its files are here (`assets/paintings/<file>.json`); a name this
 * version does not know, and a painting it cannot offer, show The Starry Night.
 */

export const PAINTING_IDS = ['starry', 'sunrise', 'lilies', 'magpie', 'flowers', 'city', 'garden'] as const;
export type PaintingId = (typeof PAINTING_IDS)[number];

export const PAINTING_NAMES: Record<PaintingId, string> = {
  starry: 'The Starry Night',
  sunrise: 'Impression, Sunrise',
  lilies: 'Water Lilies',
  magpie: 'The Magpie',
  flowers: 'Sunflowers',
  city: 'Snowy city',
  garden: 'Woman in the Garden',
};

/** The name the files of each painting start with. */
export const PAINTING_FILES: Record<PaintingId, string> = {
  starry: 'starry-night',
  sunrise: 'sunrise',
  lilies: 'water-lilies',
  magpie: 'magpie',
  flowers: 'sunflowers',
  city: 'snowy-city',
  garden: 'garden',
};

/** Where the moving parts of a painting stand on each still, and the strips they are drawn from. */
export interface PaintingManifest {
  loop: { frames: number; ms: number };
  strips: Record<string, { file: string; frameSize: number }>;
  ratios: Record<
    '16x10' | '16x9' | '21x9' | '9x16',
    { file: string; width: number; height: number; places: { strip: string; x: number; y: number; size: number }[] }
  >;
}

const MANIFESTS = import.meta.glob<PaintingManifest>('../assets/paintings/*.json', { eager: true, import: 'default' });

/** The files of a painting; `undefined` while they are not here. */
export const manifestOf = (id: PaintingId): PaintingManifest | undefined =>
  MANIFESTS[`../assets/paintings/${PAINTING_FILES[id]}.json`];

/** The paintings Settings offers, in the order of the design. */
export const offered = (): PaintingId[] => PAINTING_IDS.filter((id) => manifestOf(id) !== undefined);

/** The painting a stored value names; The Starry Night for anything else. */
export const paintingOf = (value: unknown): PaintingId => offered().find((id) => id === value) ?? 'starry';

const PREVIEWS = import.meta.glob<string>('../assets/paintings/previews/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
});

/** The small picture of a painting that Settings shows beside its name. */
export const previewOf = (id: PaintingId): string | undefined =>
  PREVIEWS[`../assets/paintings/previews/${PAINTING_FILES[id]}.webp`];
