/** The drawings of the shelf (`design/detail/art.js`, `desk.js`): each colour is a name of the tokens. */
import type { Drawings } from '../paint/drawings';
import type { Day } from '../paint/drawings/types';
import { short } from './format';
import type { ReactNode } from 'react';

/** The rings of the sun behind "Your turn": radius, colour and dashes. */
const SUN: readonly (readonly [number, string, string])[] = [
  [15, 'yellow', '11.3'],
  [22, 'paint-sun-soft', '9.8'],
  [29, 'paint-sun-deep', '10.7'],
  [36, 'yellow', '9.9'],
  [43, 'paint-sun-soft', '10.5'],
  [50, 'paint-sun-deep', '10.0'],
  [57, 'yellow', '9.6'],
  [64, 'paint-sun-soft', '10.0'],
];

export const SUN_ART = (
  <>
    <g>
      {SUN.map(([r, colour, dash]) => (
        <circle
          key={r}
          cx="238"
          cy="58"
          r={r}
          fill="none"
          stroke={`var(--${colour})`}
          strokeWidth="5.4"
          strokeLinecap="round"
          strokeDasharray={`${dash} 7.5`}
        />
      ))}
    </g>
    <circle className="art-tw" cx="238" cy="58" r="12" fill="var(--cream)" />
  </>
);

const stroke = (d: string, colour: string, width: string) => (
  <path
    key={d}
    d={d}
    fill="none"
    stroke={`var(--${colour})`}
    strokeWidth={width}
    strokeLinecap="round"
    strokeLinejoin="round"
  />
);

export const CLOCK_ART = (
  <>
    <circle cx="104" cy="44" r="25" fill="var(--paint-clock)" />
    {stroke('M104 28V44L114 51', 'paint-red', '6')}
  </>
);

export const TICKS_ART = (
  <>
    {['M218 58', 'M250 58', 'M218 90', 'M250 90'].map((from) => stroke(`${from}l8 8l14 -16`, 'paint-cypress', '6.5'))}
  </>
);

export const SHEET_ART = (
  <g transform="translate(74 24)">
    <g transform="rotate(13)">
      <rect x="6" y="-4" width="44" height="56" rx="7" fill="var(--paint-amber)" />
    </g>
    <g transform="rotate(-6)">
      <rect width="44" height="56" rx="7" fill="var(--paint-lamp)" />
      <path d="M9 15h26M9 27h26M9 39h15" stroke="var(--blue)" strokeWidth="5" strokeLinecap="round" />
    </g>
  </g>
);

/** How a pull request's house looks: its roof, its window and the mark in it. */
const HOUSES = {
  failed: ['paint-roof-bad', 'paint-coral-soft', 'M27 41l10 10m0 -10l-10 10'],
  running: ['paint-wave-sky', 'yellow', 'M32 40v7h5'],
  passed: ['green', 'paint-mint', 'M26 46l4.5 5l8 -9'],
} as const;

export type PullState = keyof typeof HOUSES;

/** A house for each of up to three pull requests. */
export function houses(states: readonly PullState[], paint?: Drawings): ReactNode {
  return states.slice(0, 3).map((state, i) => {
    const [roof, pane, mark] = HOUSES[state];
    const key = `${state} ${92 * i}`;
    const at = `translate(${20 + 92 * i} 62)`;
    if (paint) {
      return (
        <g key={key} transform={at}>
          {paint.check(`var(--${pane})`, `var(--${roof})`, stroke(mark, 'night', '3.6'))}
        </g>
      );
    }
    return (
      <g key={key} transform={at}>
        {stroke('M4 26L32 4L60 26', roof, '7')}
        <rect x="10" y="26" width="44" height="42" fill="var(--paint-house)" />
        <rect x="22" y="36" width="20" height="20" rx="3" fill={`var(--${pane})`} />
        {stroke(mark, 'night', '3.6')}
      </g>
    );
  });
}

const MOON_WIDE: readonly [number, number, number] = [232, 72, 38];
/** Where the moon stands in the widget of 1 × 1. */
export const MOON_SMALL: readonly [number, number, number] = [112, 30, 26];

/**
 * The moon of the 5 hours: the lit part is what is left of them.
 * @param used - The percent used, 0 to 100.
 * @param at - Its centre and the radius of its inner ring, in pixels of the widget.
 */
export function moon(used: number, [cx, cy, ring] = MOON_WIDE, paint?: Drawings): ReactNode {
  const r = ring - 8;
  if (paint) return paint.usage(cx, cy, r, used / 100);
  const rings: readonly (readonly [number, string, string])[] = [
    [ring, 'paint-wave-mid', '9.6'],
    [ring + 7, 'paint-wave-light', '10.2'],
    [ring + 14, 'paint-lime', '9.7'],
  ];
  return (
    <>
      <g>
        {rings.map(([radius, colour, dash]) => (
          <circle
            key={radius}
            cx={cx}
            cy={cy}
            r={radius}
            fill="none"
            stroke={`var(--${colour})`}
            strokeWidth="4.6"
            strokeLinecap="round"
            strokeDasharray={`${dash} 7.5`}
          />
        ))}
      </g>
      <clipPath id={`moon-${cx}-${used}`}>
        <circle cx={cx} cy={cy} r={r} />
      </clipPath>
      <circle cx={cx} cy={cy} r={r} fill="var(--orange)" />
      <circle
        data-part="shade"
        clipPath={`url(#moon-${cx}-${used})`}
        cx={cx - Math.round((2 * r * (100 - used)) / 100)}
        cy={cy}
        r={r}
        fill="var(--paint-wave-night)"
      />
    </>
  );
}

/** A cypress for each day: the highest is red, the last (today) is blue. */
export function cypresses(
  days: readonly { day: string; tokens: number; letter: string }[],
  paint?: Drawings,
): ReactNode {
  const max = Math.max(...days.map((d) => d.tokens), 1);
  return days.map((d, i) => {
    const x = 18 + 37.5 * i;
    const tall = Math.round(14 + (56 * d.tokens) / max);
    const highest = d.tokens === max;
    const today = i === days.length - 1;
    const [tone, vein] = toneOf(highest, today);
    const letter = (
      <text x={x + 15} y="133" textAnchor="middle" className="svg-day">
        {d.letter}
      </text>
    );
    if (paint) {
      return (
        <g key={d.day}>
          {paint.day(x, 118, 30, tall, dayOf(highest, today))}
          {letter}
        </g>
      );
    }
    return (
      <g key={d.day}>
        <path
          d={`M${x} 118C${x - 3} ${118 - 0.35 * tall} ${x + 6} ${118 - 0.55 * tall} ${x + 15} ${118 - tall}C${x + 21.6} ${118 - 0.55 * tall} ${x + 32.4} ${118 - 0.4 * tall} ${x + 30} 118Z`}
          fill={`var(--${tone})`}
        />
        {stroke(
          `M${x + 10} 114C${x + 9} ${114 - 0.2 * tall} ${x + 15} ${114 - 0.3 * tall} ${x + 16} ${114 - 0.5 * tall}`,
          vein,
          '2.6',
        )}
        {letter}
      </g>
    );
  });
}

function dayOf(highest: boolean, today: boolean): Day {
  if (highest) return 'highest';
  return today ? 'today' : 'plain';
}

function toneOf(highest: boolean, today: boolean): readonly [string, string] {
  if (highest) return ['paint-red', 'orange'];
  return today ? ['paint-wave', 'sky'] : ['paint-cypress', 'paint-leaf'];
}

/** The nine places of "Apps": a name, a colour and a sign. Sample ones until the desktop app gives its own (B15). */
const GLYPHS: readonly (readonly [string, string, ReactNode])[] = [
  [
    'Browser',
    'blue',
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12H20.5M12 3.5C8 8 8 16 12 20.5C16 16 16 8 12 3.5" />
    </>,
  ],
  ['Code', 'indigo', <path key="Code" d="M8 7L3 12L8 17M16 7L21 12L16 17" />],
  ['Terminal', 'slate', <path key="Terminal" d="M5 7L10 12L5 17M12.5 17H19" />],
  [
    'Mail',
    'rust',
    <>
      <rect x="3.5" y="6" width="17" height="12" rx="2" />
      <path d="M4 7.5L12 13L20 7.5" />
    </>,
  ],
  ['Design', 'violet', <path key="Design" d="M4 20L8 19L19 8L16 5L5 16Z" />],
  [
    'Music',
    'red',
    <>
      <path d="M9 17V6L18 4V15" />
      <circle cx="6.8" cy="17" r="2.2" />
      <circle cx="15.8" cy="15" r="2.2" />
    </>,
  ],
  ['Files', 'grey', <path key="Files" d="M4 7H10L12 9H20V18H4Z" />],
  ['Notes', 'gold', <path key="Notes" d="M6 4H18V20H6ZM9 9H15M9 13H15" />],
  ['Downloads', 'slate', <path key="Downloads" d="M12 4V15M7.5 11L12 15.5L16.5 11M5 20H19" />],
];

/**
 * Up to nine apps folded into one square.
 * @param count - How many apps there are; past nine the last place says how many more.
 */
export function foldedApps(count: number): ReactNode {
  const shown = count > 9 ? 8 : count;
  return (
    <span className="wg-apps wg-apps-9" aria-hidden="true">
      {Array.from({ length: shown }, (_, i) => {
        const [name, colour, glyph] = GLYPHS[i % GLYPHS.length];
        return (
          <i key={name} className={`app-${colour}`}>
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              {glyph}
            </svg>
          </i>
        );
      })}
      {count > 9 && <i className="app-more">+{count - shown}</i>}
    </span>
  );
}

/**
 * The apps of the widget of 2 × 1: up to eight; with more, seven and "+n".
 * @param onOpen - What a click on one does; which app it was comes with the list of the computer's apps (B15).
 */
export function appTiles(count: number, onOpen?: () => void): ReactNode {
  const shown = count > 8 ? 7 : count;
  return (
    <span className="wg-apps wg-apps-8 wg-over">
      {Array.from({ length: shown }, (_, i) => {
        const [name, colour, glyph] = GLYPHS[i % GLYPHS.length];
        return (
          <button key={`${name} ${i}`} type="button" className="wg-app" aria-label={`Open ${name}`} onClick={onOpen}>
            <i className={`app-${colour}`}>
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                {glyph}
              </svg>
            </i>
          </button>
        );
      })}
      {count > 8 && (
        <button type="button" className="wg-app app-more" aria-label="All apps" onClick={onOpen}>
          +{short(count - shown)}
        </button>
      )}
    </span>
  );
}
