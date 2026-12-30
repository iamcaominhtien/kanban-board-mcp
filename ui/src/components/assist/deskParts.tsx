/**
 * The parts of the page "Board AI" that only draw: the character in its sky, the face of an AI, a line that says what
 * happened and the grey bars while something loads (design/detail: boardai.js and parts.js).
 */
import type { ReactNode } from 'react';
import askStill from '../../assets/boardai_ask.webp';
import doneStill from '../../assets/boardai_done.webp';
import restStill from '../../assets/boardai_rest.webp';
import workStill from '../../assets/boardai_work.webp';
import backendStill from '../../assets/lead_work_be.webp';
import docsStill from '../../assets/lead_work_do.webp';
import frontendStill from '../../assets/lead_work_fe.webp';
import outsideStill from '../../assets/guest_work_ex.webp';
import { LineIcon } from '../ui/LineIcon';
import './baiDesign.css';

/** How the page is, as the character shows it. */
export type Figure = 'ask' | 'done' | 'rest' | 'work';

const STILLS: Record<Figure, string> = { ask: askStill, done: doneStill, rest: restStill, work: workStill };

/** The strokes around the star, from the inside out: radius and dashes. */
const RINGS = [
  [58, '14 10'],
  [82, '20 13'],
  [108, '26 15'],
  [138, '30 18'],
  [172, '34 21'],
] as const;

/** The character of Board AI in front of its rings. */
export function Scene({ figure }: Readonly<{ figure: Figure }>) {
  return (
    <div className="bai-scene" aria-hidden="true">
      <svg viewBox="0 0 440 440">
        {RINGS.map(([r, dash], i) => (
          <circle
            key={r}
            className={`bai-ring-${i + 1}`}
            cx="220"
            cy="190"
            r={r}
            strokeWidth="7"
            strokeDasharray={dash}
            strokeLinecap="round"
          />
        ))}
        <circle className="bai-ring-star" cx="220" cy="190" r="42" />
        <circle className="bai-ring-moon" cx="220" cy="262" r="92" />
      </svg>
      <img className="bai-hero" src={STILLS[figure]} alt="" />
    </div>
  );
}

/** The face of the team called `team`, or of Board AI without a name. */
export function Face({ team }: Readonly<{ team?: string }>) {
  let look = 'is-outside';
  let still = outsideStill;
  const name = team?.toLowerCase() ?? '';
  if (team === undefined) [look, still] = ['is-ai-self', workStill];
  else if (name.includes('front')) [look, still] = ['is-frontend', frontendStill];
  else if (name.includes('back')) [look, still] = ['is-backend', backendStill];
  else if (name.includes('doc')) [look, still] = ['is-docs', docsStill];
  return (
    <span className={`bai-face ${look}`} aria-hidden="true">
      <img className="bai-face-img" src={still} alt="" />
    </span>
  );
}

/** How much a line asks of the person. */
export type Tone = 'plain' | 'warn' | 'bad';

/** One line that says what happened, with what can be done about it behind it. */
export function Line({
  tone = 'plain',
  icon,
  testId,
  children,
  after,
}: Readonly<{ tone?: Tone; icon?: 'lock'; testId?: string; children: ReactNode; after?: ReactNode }>) {
  const mark = icon ?? (tone === 'plain' ? 'clock' : 'warning');
  return (
    <div
      className={tone === 'plain' ? 'bai-note-line' : `bai-note-line bai-note-${tone}`}
      role={tone === 'bad' ? 'alert' : undefined}
      data-testid={testId}
    >
      <LineIcon name={mark} size={13} />
      <span className="bai-grow">{children}</span>
      {after}
    </div>
  );
}

/** Three grey bars in the place of what is being read. */
export function Skeleton() {
  return (
    <div className="bai-stack" aria-busy="true" data-testid="board-ai-loading">
      <span className="bai-sr">Loading</span>
      {['bai-w-80', 'bai-w-60', 'bai-w-40'].map((width) => (
        <div key={width} className={`bai-skel ${width}`}>
          <i />
        </div>
      ))}
    </div>
  );
}
