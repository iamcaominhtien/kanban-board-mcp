/** The drawings of the two widgets (`design/detail/art.js`, from WidgetKit): each colour is a name of the tokens. */

/** A wave: its path, the token of its colour and its dashes. */
type Wave = readonly [string, string, string];

const WAVES: readonly Wave[] = [
  ['M-39 26q40 -20 80 0q40 20 80 0q40 -20 80 0q40 20 80 0q40 -20 80 0q40 20 80 0', 'paint-wave', '32 9 17 9'],
  ['M-33 34q40 -20 80 0q40 20 80 0q40 -20 80 0q40 20 80 0q40 -20 80 0q40 20 80 0', 'paint-wave-light', '24 9 19 9'],
  ['M-15 42q40 -20 80 0q40 20 80 0q40 -20 80 0q40 20 80 0q40 -20 80 0q40 20 80 0', 'work', '25 9 14 9'],
  ['M-7 50q40 -20 80 0q40 20 80 0q40 -20 80 0q40 20 80 0q40 -20 80 0q40 20 80 0', 'paint-wave', '35 9 19 9'],
];

const SMALL_WAVES: readonly Wave[] = [
  ['M-39 24q40 -18 80 0q40 18 80 0q40 -18 80 0q40 18 80 0', 'paint-wave', '32 9 17 9'],
  ['M-33 32q40 -18 80 0q40 18 80 0q40 -18 80 0q40 18 80 0', 'paint-wave-light', '24 9 19 9'],
  ['M-15 40q40 -18 80 0q40 18 80 0q40 -18 80 0q40 18 80 0', 'work', '25 9 14 9'],
  ['M-7 48q40 -18 80 0q40 18 80 0q40 -18 80 0q40 18 80 0', 'paint-wave', '35 9 19 9'],
];

const waves = (list: readonly Wave[]) =>
  list.map(([d, colour, dash]) => (
    <path
      key={d}
      d={d}
      fill="none"
      stroke={`var(--${colour})`}
      strokeWidth="5"
      strokeLinecap="round"
      strokeDasharray={dash}
    />
  ));

export const WAVES_OPEN = (
  <>
    {waves(WAVES)}
    <path
      d="M248 113H268M260 105L268 113L260 121"
      fill="none"
      stroke="var(--cream-soft)"
      strokeWidth="4.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </>
);

export const WAVES_OPEN_SMALL = <>{waves(SMALL_WAVES)}</>;

export const PLUS = <path d="M36 24V60M18 42H54" stroke="var(--blue)" strokeWidth="9" strokeLinecap="round" />;
