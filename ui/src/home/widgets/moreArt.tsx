/**
 * The drawings of the widgets of B7b (`design/detail/art.js` and `desk.js`): each colour is a name of the tokens.
 * The characters on top of them are `characters/`.
 */
import type { Drawings } from '../paint/drawings';
import type { DaySpan, Stone } from '../types';

export const ARROW_ART = (
  <>
    <circle cx="246" cy="92" r="30" fill="var(--night)" />
    <path
      d="M236 92H256M248 83L257 92L248 101"
      fill="none"
      stroke="var(--butter)"
      strokeWidth="5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </>
);

export const RINGS_WORK = (
  <>
    <g>
      <circle
        cx="236"
        cy="64"
        r="14"
        fill="none"
        stroke="var(--paint-wave-light)"
        strokeWidth="5.4"
        strokeLinecap="round"
        strokeDasharray="10.1 7.5"
      />
      <circle
        cx="236"
        cy="64"
        r="21"
        fill="none"
        stroke="var(--work)"
        strokeWidth="5.4"
        strokeLinecap="round"
        strokeDasharray="11.3 7.5"
      />
      <circle
        cx="236"
        cy="64"
        r="28"
        fill="none"
        stroke="var(--yellow)"
        strokeWidth="5.4"
        strokeLinecap="round"
        strokeDasharray="10.1 7.5"
      />
      <circle
        cx="236"
        cy="64"
        r="35"
        fill="none"
        stroke="var(--paint-wave-light)"
        strokeWidth="5.4"
        strokeLinecap="round"
        strokeDasharray="10.8 7.5"
      />
      <circle
        cx="236"
        cy="64"
        r="42"
        fill="none"
        stroke="var(--work)"
        strokeWidth="5.4"
        strokeLinecap="round"
        strokeDasharray="10.1 7.5"
      />
      <circle
        cx="236"
        cy="64"
        r="49"
        fill="none"
        stroke="var(--yellow)"
        strokeWidth="5.4"
        strokeLinecap="round"
        strokeDasharray="9.6 7.5"
      />
      <circle
        cx="236"
        cy="64"
        r="56"
        fill="none"
        stroke="var(--paint-wave-light)"
        strokeWidth="5.4"
        strokeLinecap="round"
        strokeDasharray="10.1 7.5"
      />
      <circle
        cx="236"
        cy="64"
        r="63"
        fill="none"
        stroke="var(--work)"
        strokeWidth="5.4"
        strokeLinecap="round"
        strokeDasharray="9.7 7.5"
      />
    </g>
    <circle cx="236" cy="64" r="11" fill="var(--yellow)" />
  </>
);

export const WAVES_WORK = (
  <>
    <path
      d="M-3 56q40 -16 80 0q40 16 80 0q40 -16 80 0q40 16 80 0q40 -16 80 0q40 16 80 0"
      fill="none"
      stroke="var(--paint-wave)"
      strokeWidth="5"
      strokeLinecap="round"
      strokeDasharray="26 9 13 9"
    />
    <path
      d="M-23 64q40 -16 80 0q40 16 80 0q40 -16 80 0q40 16 80 0q40 -16 80 0q40 16 80 0"
      fill="none"
      stroke="var(--paint-wave-light)"
      strokeWidth="5"
      strokeLinecap="round"
      strokeDasharray="29 9 22 9"
    />
    <path
      d="M-19 72q40 -16 80 0q40 16 80 0q40 -16 80 0q40 16 80 0q40 -16 80 0q40 16 80 0"
      fill="none"
      stroke="var(--paint-wave)"
      strokeWidth="5"
      strokeLinecap="round"
      strokeDasharray="32 9 21 9"
    />
  </>
);

export const STARS_DONE = (
  <>
    <g>
      <circle
        cx="84"
        cy="38"
        r="9"
        fill="none"
        stroke="var(--yellow)"
        strokeWidth="4"
        strokeLinecap="round"
        strokeDasharray="3.8 7.5"
      />
      <circle
        cx="84"
        cy="38"
        r="15"
        fill="none"
        stroke="var(--paint-sun-pale)"
        strokeWidth="4"
        strokeLinecap="round"
        strokeDasharray="11.3 7.5"
      />
    </g>
    <circle cx="84" cy="38" r="6" fill="var(--orange)" />
    <g>
      <circle
        cx="114"
        cy="74"
        r="8"
        fill="none"
        stroke="var(--yellow)"
        strokeWidth="3.6"
        strokeLinecap="round"
        strokeDasharray="2.6 7.5"
      />
      <circle
        cx="114"
        cy="74"
        r="14"
        fill="none"
        stroke="var(--paint-sun-pale)"
        strokeWidth="3.6"
        strokeLinecap="round"
        strokeDasharray="10.1 7.5"
      />
    </g>
    <circle cx="114" cy="74" r="5" fill="var(--orange)" />
  </>
);

export const RINGS_AI = (
  <>
    <g>
      <circle
        cx="258"
        cy="32"
        r="10"
        fill="none"
        stroke="var(--paint-leaf-dim)"
        strokeWidth="5.4"
        strokeLinecap="round"
        strokeDasharray="5.1 7.5"
      />
      <circle
        cx="258"
        cy="32"
        r="17"
        fill="none"
        stroke="var(--paint-leaf)"
        strokeWidth="5.4"
        strokeLinecap="round"
        strokeDasharray="10.3 7.5"
      />
      <circle
        cx="258"
        cy="32"
        r="24"
        fill="none"
        stroke="var(--green)"
        strokeWidth="5.4"
        strokeLinecap="round"
        strokeDasharray="11.3 7.5"
      />
      <circle
        cx="258"
        cy="32"
        r="31"
        fill="none"
        stroke="var(--paint-leaf-dim)"
        strokeWidth="5.4"
        strokeLinecap="round"
        strokeDasharray="10.2 7.5"
      />
    </g>
    <circle cx="258" cy="32" r="7" fill="var(--green)" />
  </>
);

export const SHEET_WIDE = (
  <g transform="translate(226 56) scale(1.15)">
    <g transform="rotate(13)">
      <rect x="6" y="-4" width="44" height="56" rx="7" fill="var(--paint-amber)" />
    </g>
    <g transform="rotate(-6)">
      <rect width="44" height="56" rx="7" fill="var(--paint-lamp)" />
      <path d="M9 15h26M9 27h26M9 39h15" stroke="var(--blue)" strokeWidth="5" strokeLinecap="round" />
    </g>
  </g>
);

export const SUN_WIDE = (
  <>
    <g>
      <circle
        cx="404"
        cy="66"
        r="15"
        fill="none"
        stroke="var(--yellow)"
        strokeWidth="5.4"
        strokeLinecap="round"
        strokeDasharray="11.3 7.5"
      />
      <circle
        cx="404"
        cy="66"
        r="22"
        fill="none"
        stroke="var(--paint-sun-soft)"
        strokeWidth="5.4"
        strokeLinecap="round"
        strokeDasharray="9.8 7.5"
      />
      <circle
        cx="404"
        cy="66"
        r="29"
        fill="none"
        stroke="var(--paint-sun-deep)"
        strokeWidth="5.4"
        strokeLinecap="round"
        strokeDasharray="10.7 7.5"
      />
      <circle
        cx="404"
        cy="66"
        r="36"
        fill="none"
        stroke="var(--yellow)"
        strokeWidth="5.4"
        strokeLinecap="round"
        strokeDasharray="9.9 7.5"
      />
      <circle
        cx="404"
        cy="66"
        r="43"
        fill="none"
        stroke="var(--paint-sun-soft)"
        strokeWidth="5.4"
        strokeLinecap="round"
        strokeDasharray="10.5 7.5"
      />
      <circle
        cx="404"
        cy="66"
        r="50"
        fill="none"
        stroke="var(--paint-sun-deep)"
        strokeWidth="5.4"
        strokeLinecap="round"
        strokeDasharray="10.0 7.5"
      />
      <circle
        cx="404"
        cy="66"
        r="57"
        fill="none"
        stroke="var(--yellow)"
        strokeWidth="5.4"
        strokeLinecap="round"
        strokeDasharray="9.6 7.5"
      />
      <circle
        cx="404"
        cy="66"
        r="64"
        fill="none"
        stroke="var(--paint-sun-soft)"
        strokeWidth="5.4"
        strokeLinecap="round"
        strokeDasharray="10.0 7.5"
      />
      <circle
        cx="404"
        cy="66"
        r="71"
        fill="none"
        stroke="var(--paint-sun-deep)"
        strokeWidth="5.4"
        strokeLinecap="round"
        strokeDasharray="9.7 7.5"
      />
    </g>
    <circle cx="404" cy="66" r="12" fill="var(--cream)" />
  </>
);

export const SUN_SMALL = (
  <>
    <g>
      <circle
        cx="112"
        cy="30"
        r="11"
        fill="none"
        stroke="var(--yellow)"
        strokeWidth="5.4"
        strokeLinecap="round"
        strokeDasharray="6.3 7.5"
      />
      <circle
        cx="112"
        cy="30"
        r="18"
        fill="none"
        stroke="var(--paint-sun-soft)"
        strokeWidth="5.4"
        strokeLinecap="round"
        strokeDasharray="11.3 7.5"
      />
      <circle
        cx="112"
        cy="30"
        r="25"
        fill="none"
        stroke="var(--paint-sun-deep)"
        strokeWidth="5.4"
        strokeLinecap="round"
        strokeDasharray="10.0 7.5"
      />
      <circle
        cx="112"
        cy="30"
        r="32"
        fill="none"
        stroke="var(--yellow)"
        strokeWidth="5.4"
        strokeLinecap="round"
        strokeDasharray="10.8 7.5"
      />
      <circle
        cx="112"
        cy="30"
        r="39"
        fill="none"
        stroke="var(--paint-sun-soft)"
        strokeWidth="5.4"
        strokeLinecap="round"
        strokeDasharray="10.0 7.5"
      />
      <circle
        cx="112"
        cy="30"
        r="46"
        fill="none"
        stroke="var(--paint-sun-deep)"
        strokeWidth="5.4"
        strokeLinecap="round"
        strokeDasharray="9.5 7.5"
      />
    </g>
    <circle cx="112" cy="30" r="8" fill="var(--cream)" />
  </>
);

export type Stroke = 'working' | 'waits' | 'own' | 'quiet' | 'failed' | 'finished';

const STROKES: Record<Stroke, string> = {
  working: 'blue',
  waits: 'paint-brown',
  own: 'paint-indigo',
  quiet: 'paint-slate',
  failed: 'paint-red',
  finished: 'paint-cypress',
};

/** The height of the brush line at `x`. */
const wave = (x: number) => (114 + 6 * Math.sin((x - 20) / 21)).toFixed(1);

function line(from: number, to: number): string {
  const steps = Array.from({ length: Math.floor((to - from) / 4) }, (_, i) => from + 4 * (i + 1));
  const rest = steps.map((x) => `L${x} ${wave(x)}`).join('');
  return `M${from} ${wave(from)}${rest}`;
}

function Ring({ x, r, colour, dash }: { x: number; r: number; colour: string; dash: number }) {
  return (
    <circle
      cx={x}
      cy={wave(x)}
      r={r}
      fill="none"
      stroke={`var(--${colour})`}
      strokeWidth="4"
      strokeLinecap="round"
      strokeDasharray={`${dash} 7.5`}
    />
  );
}

/** The mark where the brush stands: how the work goes, drawn at `x`. */
function Tip({ x, state }: { x: number; state: Stroke }) {
  const dot = (r: number, colour: string) => <circle cx={x} cy={wave(x)} r={r} fill={`var(--${colour})`} />;
  const mark = (d: string) => (
    <path
      d={d}
      transform={`translate(${x} ${wave(x)})`}
      fill="none"
      stroke="var(--cream)"
      strokeWidth="3"
      strokeLinecap="round"
    />
  );
  if (state === 'failed') {
    return (
      <>
        {dot(11, 'paint-red')}
        {mark('M-4 -4l8 8m0 -8l-8 8')}
      </>
    );
  }
  if (state === 'finished') {
    return (
      <>
        {dot(11, 'night')}
        {mark('M-5 0l4 4l6 -7')}
      </>
    );
  }
  if (state === 'quiet') {
    return <circle cx={x} cy={wave(x)} r="9" fill="var(--sky)" stroke="var(--paint-slate)" strokeWidth="4" />;
  }
  if (state === 'waits') {
    return (
      <>
        <Ring x={x} r={11} colour="orange" dash={6.3} />
        <Ring x={x} r={17} colour="yellow" dash={10.3} />
        {dot(8, 'cream')}
      </>
    );
  }
  return (
    <>
      <Ring x={x} r={10} colour="paint-sun-pale" dash={5.1} />
      <Ring x={x} r={16} colour="yellow" dash={12.6} />
      {dot(7, 'orange')}
    </>
  );
}

/**
 * The brush line of a ticket.
 * @param part - How far it is done, 0 to 1.
 * @param state - How the work goes: its colour and the mark at its tip.
 * @param paint - The drawings of the painting, when it is not The Starry Night.
 */
export function brush(part: number, state: Stroke, paint?: Drawings) {
  const tip = Math.round(20 + 250 * Math.min(1, Math.max(0, part)));
  return (
    <>
      {tip < 262 && (
        <path
          d={line(tip, 270)}
          fill="none"
          stroke="var(--night)"
          opacity=".2"
          strokeWidth="5"
          strokeLinecap="round"
          strokeDasharray="1 10"
        />
      )}
      <path
        d={line(20, tip)}
        fill="none"
        stroke={`var(--${STROKES[state]})`}
        strokeWidth="7"
        strokeLinecap="round"
        strokeDasharray="22 9"
      />
      {paint && (state === 'working' || state === 'waits' || state === 'own') ? (
        paint.tip(tip, Number(wave(tip)), state === 'waits')
      ) : (
        <Tip x={tip} state={state} />
      )}
    </>
  );
}

/** A ring for each run, up to three: how full its context is; orange from 80%. */
export function rings(runs: readonly { key: string; percent: number }[]) {
  return runs.map((run, i) => {
    const x = 54 + 93 * i;
    let tone = i === 2 ? 'own' : 'work';
    if (run.percent >= 80) tone = 'orange';
    return (
      <g key={run.key}>
        <circle cx={x} cy="76" r="29" fill="none" stroke="var(--paint-wave-dim)" strokeWidth="9" />
        <circle
          cx={x}
          cy="76"
          r="29"
          fill="none"
          stroke={`var(--${tone})`}
          strokeWidth="9"
          strokeDasharray={`${Math.round((182 * Math.min(100, run.percent)) / 100)} 999`}
          transform={`rotate(-90 ${x} 76)`}
        />
        <text x={x} y="82" textAnchor="middle" className="svg-ring">
          {run.percent}
        </text>
        <text x={x} y="128" textAnchor="middle" className="svg-key">
          {run.key.split('-').pop()}
        </text>
      </g>
    );
  });
}

const HOUR = 3_600_000;
const SPAN_TONES: Record<DaySpan['kind'], string> = { work: 'work', waited: 'yellow', failed: 'paint-coral' };

/** The pixels from the first hour of the line to where the drawing ends. */
const DAY_WIDTH = 480;

/**
 * The day as a line for each team: yellow is the time it waited for the person, red a failed run.
 * @param from - The hour the line starts at, as the board gives it.
 * @param now - The time now, in milliseconds since 1970.
 */
export function timeline(from: string, rows: readonly { name: string; spans: DaySpan[] }[], now: number) {
  const start = Date.parse(from);
  const first = new Date(start).getHours();
  // 40 px an hour as drawn; a longer day is pressed into the same width. A snapshot that is days old (the server
  // could not be reached) still draws one day.
  const hours = Math.min(24, Math.max(8, Math.ceil((now - start) / HOUR)));
  const perHour = Math.min(40, DAY_WIDTH / hours);
  const x = (at: number) => Math.round(91 + perHour * Math.min(hours, Math.max(0, (at - start) / HOUR)));
  const step = hours > 12 ? 4 : 2;
  const labels = Array.from({ length: Math.floor(hours / step) + 1 }, (_, i) => i * step);
  const mark = x(now);
  // late in the day the marker would cross the words of the heading: it starts under them
  const top = mark > 440 ? 41 : 30;
  return (
    <>
      {rows.map((row, i) => {
        const y = 56 + 24 * i;
        return (
          <g key={row.name}>
            <text x="18" y={y + 5} className="svg-row">
              {row.name.length > 9 ? `${row.name.slice(0, 8)}…` : row.name}
              <title>{row.name}</title>
            </text>
            {row.spans.map((span) => {
              const begins = x(Date.parse(span.from));
              return (
                <path
                  key={`${span.from} ${span.kind}`}
                  d={`M${begins} ${y}H${Math.max(begins + 1, x(Date.parse(span.to)))}`}
                  stroke={`var(--${SPAN_TONES[span.kind]})`}
                  strokeWidth="11"
                  strokeLinecap="round"
                />
              );
            })}
          </g>
        );
      })}
      {labels.map((hour) => (
        <text key={hour} x={91 + perHour * hour} y="128" textAnchor="middle" className="svg-hour">
          {(first + hour) % 24}:00
        </text>
      ))}
      <path d={`M${mark} ${top + 4}V112`} stroke="var(--yellow)" strokeWidth="2.5" />
      <circle cx={mark} cy={top} r="6" fill="var(--orange)" />
    </>
  );
}

const ROAD_LENGTH = 790;
/** Above this many tickets the stones are small; above the second the road is one bar. */
const SMALL_FROM = 14;
export const BAR_FROM = 30;

/** Where stone `i` of `total` stands on the road, in pixels of the widget. */
export function stoneAt(i: number, total: number): readonly [number, number] {
  const step = ROAD_LENGTH / Math.max(total - 1, 1);
  return [Math.round(34 + step * i), Math.round(93 + 8 * Math.sin(i / 1.4))];
}

/** The road of a release: a stone for each ticket, ticked when it is in, and the flag at its end. */
export function road(stones: readonly Stone[], total: number) {
  const step = ROAD_LENGTH / Math.max(total - 1, 1);
  const at = (i: number) => stoneAt(i, total);
  const done = stones.filter((s) => s === 'in').length;
  const tones: Record<Stone, string> = {
    in: done === total ? 'cream' : 'green',
    at_work: 'work',
    waiting: 'work',
    set_aside: 'orange',
  };
  const small = total > SMALL_FROM;
  const band = Array.from({ length: 41 }, (_, i) => {
    const y = Math.round(93 + 8 * Math.sin((20 * i - 14) / (1.4 * step)));
    return `L${20 + 20 * i} ${y}`;
  }).join('');
  return (
    <>
      <path d={`M20 ${at(0)[1]}${band}`} fill="none" stroke="var(--road-band)" strokeWidth="28" strokeLinecap="round" />
      {total > BAR_FROM ? (
        <>
          <rect x="34" y="88" width={ROAD_LENGTH} height="12" rx="6" fill="var(--paint-wave-dim)" />
          <rect x="34" y="88" width={Math.round((ROAD_LENGTH * done) / total)} height="12" rx="6" fill="var(--green)" />
        </>
      ) : (
        stones.map((stone, i) => {
          const [x, y] = at(i);
          return (
            <g key={x}>
              <ellipse cx={x} cy={y} rx={small ? 10 : 14} ry={small ? 7 : 9} fill={`var(--${tones[stone]})`} />
              {stone === 'in' && (
                <path
                  d={`M${x - 5} ${y}l3.5 3.5l6 -6.5`}
                  fill="none"
                  stroke="var(--night)"
                  strokeWidth="2.6"
                  strokeLinecap="round"
                />
              )}
            </g>
          );
        })
      )}
      <path d="M862 104V52" stroke="var(--paint-sand)" strokeWidth="4" strokeLinecap="round" />
      <path d="M864 52l30 9l-30 10Z" fill="var(--yellow)" />
    </>
  );
}
