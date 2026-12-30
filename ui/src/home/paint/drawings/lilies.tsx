/** Water Lilies: flowers and pads, koi and dragonflies on the pond. */
import { At, dot, fill, line, n } from './svg';
import type { Drawings } from './types';

const PETALS: readonly (readonly [number, number, string])[] = [
  [-78, 30, '#FFF1EE'],
  [78, 30, '#FFF1EE'],
  [-52, 34, '#FBC9D0'],
  [52, 34, '#FBC9D0'],
  [-26, 36, '#F39AAA'],
  [26, 36, '#F39AAA'],
  [0, 38, '#E4708A'],
];

/** A water lily, seen from a little above. */
const lily = (
  <>
    {PETALS.map(([turn, l, colour]) => (
      <path
        key={turn}
        transform={`rotate(${turn})`}
        d={`M0 6C9 -2 9 ${Math.round(-l * 0.65)} 0 ${-l}C-9 ${Math.round(-l * 0.65)} -9 -2 0 6Z`}
        fill={colour}
      />
    ))}
    {dot(0, 1, 5, '#FFD877')}
  </>
);

/** A lily pad with its cut and veins. */
function pad(r: number, colour: string, vein: string) {
  const a = Math.PI / 6;
  const from = `${n(r * Math.sin(a / 2 + 0.5))} ${n(-r * Math.cos(a / 2 + 0.5))}`;
  const to = `${n(r * Math.sin(-a / 2 + 0.5))} ${n(-r * Math.cos(-a / 2 + 0.5))}`;
  return (
    <>
      {fill(`M0 0L${from}A${r} ${r} 0 1 1 ${to}Z`, colour)}
      {[75, 120, 165, 210, 255, 300, 345].map((turn) => (
        <path
          key={turn}
          transform={`rotate(${turn})`}
          d={`M0 ${n(-r * 0.2)}V${n(-r * 0.82)}`}
          stroke={vein}
          strokeWidth={Math.max(1.6, r * 0.05)}
          strokeLinecap="round"
        />
      ))}
    </>
  );
}

const koi = (body: string, patch: string) => (
  <>
    {fill('M22 0C20 -9 6 -11 -6 -6C-12 -4 -16 -2 -20 0C-16 2 -12 4 -6 6C6 11 20 9 22 0Z', body, 'body')}
    {fill('M-18 0C-26 -10 -32 -10 -36 -7C-32 -3 -32 3 -36 7C-32 10 -26 10 -18 0Z', body, 'tail')}
    {fill('M6 -8C4 -16 -2 -18 -6 -17C-4 -12 -2 -8 0 -7ZM6 8C4 16 -2 18 -6 17C-4 12 -2 8 0 7Z', body, 'fins')}
    {fill('M13 -6C6 -8 2 -4 3 0C5 4 12 4 15 1ZM-4 -4C-10 -4 -12 0 -9 3C-5 5 -2 2 -4 -4Z', patch, 'patch')}
    {dot(17, -3.4, 1.5, '#121A3C')}
    {dot(17, 3.4, 1.5, '#121A3C')}
  </>
);

const ring = (x: number, y: number, r: number, colour: string, width: number, dash: string) => (
  <circle key={r} cx={x} cy={y} r={r} fill="none" stroke={colour} strokeWidth={width} strokeDasharray={dash} />
);

export const lilies: Drawings = {
  big(x, y, r, kind) {
    const k = r / 64;
    if (kind === 'warm') {
      return (
        <At x={x} y={y + 7 * k} k={1.4 * k}>
          <g transform="translate(0 14) scale(1 .45)">{pad(40, '#2F7A55', '#7FC08A')}</g>
          {lily}
        </At>
      );
    }
    if (kind === 'work') {
      return (
        <>
          <At x={x + 22} y={y - 16} turn={20}>
            {pad(34, '#6FB07A', '#A2D096')}
          </At>
          <At x={x - 30} y={y + 26} turn={200}>
            {pad(25, '#5C9E73', '#93CB95')}
          </At>
          <At x={x + 26} y={y - 12} k={0.72}>
            {lily}
          </At>
          <At x={x + 16} y={y + 44} k={0.9} turn={-14}>
            {koi('#F58E54', '#FFF1E6')}
          </At>
        </>
      );
    }
    // a dragonfly
    return (
      <At x={x - 4} y={y - 2} turn={24}>
        {[62, 98, -62, -98].map((turn) => (
          <ellipse
            key={turn}
            transform={`rotate(${turn})`}
            cx="0"
            cy="-15"
            rx="5"
            ry="15"
            fill="#EAF6E4"
            opacity=".85"
          />
        ))}
        {line('M0 -9V26', '#7FE0E8', 5)}
        {dot(0, -12, 5, '#7FE0E8')}
      </At>
    );
  },
  small: (x, y, r) => (
    <At x={x} y={y} k={r / 19} twinkles>
      {Array.from({ length: 8 }, (_, i) => (
        <path
          key={45 * i}
          transform={`rotate(${45 * i})`}
          d="M0 -2C6.5 -6 5.2 -13.2 0 -18C-5.2 -13.2 -6.5 -6 0 -2Z"
          fill={i % 2 ? '#E4708A' : '#FFF1EE'}
        />
      ))}
      {dot(0, 0, 5, '#FFD877')}
    </At>
  ),
  tip: (x, y, waits) => (
    <>
      {waits &&
        [22, 31].map((r) => (
          <ellipse
            key={r}
            cx={x}
            cy={y + 2}
            rx={r}
            ry={Math.round(r * 0.42)}
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="2.6"
            opacity=".8"
          />
        ))}
      <At x={x} y={y} k={0.86}>
        {koi(waits ? '#E0522A' : '#F58E54', '#FFF1E6')}
      </At>
    </>
  ),
  usage(x, y, r, used) {
    const angle = 360 * (1 - used);
    const turn = (angle * Math.PI) / 180;
    const q = r + 14;
    const end = `${n(x + q * Math.sin(turn))} ${n(y - q * Math.cos(turn))}`;
    const large = angle > 180 ? 1 : 0;
    const veins = Array.from(
      { length: Math.max(0, Math.ceil((angle - 18) / 26)) },
      (_, i) => ((18 + 26 * i) * Math.PI) / 180,
    );
    return (
      <>
        {ring(x, y, q + 8, '#6A76CC', 3.4, '34 12')}
        {ring(x, y, q + 15, '#465196', 3.4, '34 12')}
        <circle cx={x} cy={y} r={q} fill="#33407E" />
        {/* an arc that ends where it starts draws nothing: a whole pad is a circle */}
        {used > 0 ? (
          fill(`M${x} ${y}V${y - q}A${q} ${q} 0 ${large} 1 ${end}Z`, '#5DAE74')
        ) : (
          <circle cx={x} cy={y} r={q} fill="#5DAE74" />
        )}
        {veins.map((b) =>
          line(
            `M${n(x + 4 * Math.sin(b))} ${n(y - 4 * Math.cos(b))}L${n(x + q * 0.82 * Math.sin(b))} ${n(y - q * 0.82 * Math.cos(b))}`,
            '#A2D096',
            2.4,
          ),
        )}
        <At x={x} y={y + r * 0.12} k={r / 44}>
          {lily}
        </At>
      </>
    );
  },
  day(x, base, w, h, day) {
    const bud = { highest: '#D8412C', today: '#4A55AE', plain: '#7A4A2E' }[day];
    const m = x + w / 2;
    const y = (part: number) => Math.round(base - h * part);
    return (
      <>
        {line(
          `M${m} ${base}C${m - 2} ${y(0.4)} ${m + 2} ${y(0.6)} ${m} ${base - h + 14}M${m} ${base}C${m - 4} ${y(0.3)} ${m - 11} ${y(0.45)} ${m - 11} ${y(0.62)}M${m} ${base}C${m + 5} ${y(0.2)} ${m + 10} ${y(0.3)} ${m + 12} ${y(0.48)}`,
          '#2F7A55',
          3.6,
        )}
        {line(`M${m} ${base - h + 20}V${base - h + 5}`, bud, 9)}
        {line(`M${m} ${base - h + 2}v-4`, '#2F7A55', 2.4)}
      </>
    );
  },
  check: (lit, roof, mark) => (
    <>
      <ellipse cx="32" cy="60" rx="31" ry="8" fill="#36427F" />
      <At x={32} y={40}>
        {pad(27, roof, '#FFFFFF33')}
      </At>
      <circle cx="32" cy="43" r="15.5" fill={lit} />
      <g transform="translate(0 -3)">{mark}</g>
    </>
  ),
};
