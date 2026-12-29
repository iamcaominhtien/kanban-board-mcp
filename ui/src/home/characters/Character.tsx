/**
 * One character: the art of a role in a state, in its team's colour. The browser moves the finished sheet inside a
 * clipped box (`transform` with `steps()`); under 60 px only the still face in a circle stands.
 */
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from 'react';
import { boardColor, calmLoops, FACE_UNDER, FRAMES, loopMs, nameOf, roleOf, type CastState } from './cast';
import './characters.css';
import { calmUntil, type Seen } from './log';
import { useSheet } from './sheets';
import { useCast } from './stage';

export interface CharacterProps {
  /** The role's key, as the server gives it. */
  role: string;
  team: { name: string; color: string | null };
  state: CastState;
  /** The side of the character in board pixels. */
  size: number;
  /** Its entry in the log: `ticket:KAN-1`, `road` or `team:<id>`. */
  subject?: string;
  /** It says who it is by itself. Without it the picture is hidden: what it stands on says it. */
  spoken?: boolean;
  className?: string;
  style?: CSSProperties;
}

/** The ticket's number in a subject, for ties; what has none goes after every ticket. */
const orderOf = (subject: string | undefined): number => {
  const digits = /\d+$/.exec(subject ?? '');
  return digits ? Number(digits[0]) : Number.MAX_SAFE_INTEGER;
};

interface Look {
  role: string;
  state: CastState;
}

/**
 * The role and state that are drawn. A moving character changes at the end of its loop, so the feet do not jump.
 * @returns Also how many times it has changed, for the move that plays then.
 */
function useShown(role: string, state: CastState, moving: boolean): Look & { changes: number } {
  const [shown, setShown] = useState({ role, state, changes: 0 });
  const differs = shown.role !== role || shown.state !== state;
  if (differs && !moving) setShown({ role, state, changes: shown.changes });
  const from = shown.state;
  useEffect(() => {
    if (!differs || !moving) return undefined;
    const loop = loopMs(from);
    const swap = () => setShown((s) => ({ role, state, changes: s.changes + 1 }));
    const timer = setTimeout(swap, loop - (performance.now() % loop));
    return () => clearTimeout(timer);
  }, [differs, moving, from, role, state]);
  return moving || !differs ? shown : { role, state, changes: shown.changes };
}

/** Loops of the same length begin at the same moment, so their pictures change together. */
function useInStep(strip: RefObject<HTMLImageElement>, looping: boolean) {
  useLayoutEffect(() => {
    if (!looping) return;
    for (const animation of strip.current?.getAnimations?.() ?? []) animation.startTime = 0;
  });
}

/** Whether the character would move, and takes one of the six places if so. */
function usePlace(id: string | null, subject: string | undefined, seen: Seen | undefined): boolean {
  const { movers } = useCast();
  const changedAt = seen?.changedAt ?? 0;
  useLayoutEffect(() => {
    if (!id) return undefined;
    return movers.wish(id, { changedAt, order: orderOf(subject) });
  }, [movers, id, subject, changedAt]);
  return useSyncExternalStore(movers.subscribe, () => id !== null && movers.has(id));
}

/** The strip's place in a face: the head of the 320 px drawing, 118 px of it across the circle. */
const faceStyle = (state: CastState): CSSProperties => ({
  width: `${(FRAMES[state] * 320 * 100) / 118}%`,
  height: `${(320 * 100) / 118}%`,
  left: `${(-96 * 100) / 118}%`,
  top: `${(-86 * 100) / 118}%`,
});

/** How the strip runs: endlessly, once for a cheer, or for the whole loops of "Calm". */
function iterationsOf(state: CastState, calm: boolean): number | 'infinite' {
  if (calm) return calmLoops(state);
  return state === 'done' ? 1 : 'infinite';
}

interface FigureProps {
  url: string;
  state: CastState;
  face: boolean;
  moving: boolean;
  /** A cheer that is over keeps its last picture. */
  held: boolean;
  calm: boolean;
  onEnd: () => void;
}

function Strip({ url, state, face, moving, held, calm, onEnd }: FigureProps) {
  const strip = useRef<HTMLImageElement>(null);
  const iterations = iterationsOf(state, calm);
  useInStep(strip, moving && iterations === 'infinite');
  const classes = [`cast-strip strip-${FRAMES[state]}`, moving && 'is-moving', held && 'is-held'];
  const run = moving ? { animationDuration: `${loopMs(state)}ms`, animationIterationCount: iterations } : undefined;
  return (
    <img
      ref={strip}
      className={classes.filter(Boolean).join(' ')}
      src={url}
      alt=""
      draggable={false}
      style={{ ...(face ? faceStyle(state) : { width: `${FRAMES[state] * 100}%` }), ...run }}
      onAnimationEnd={onEnd}
    />
  );
}

/** A character; see the module's words. */
export function Character({ role, team, state, size, subject, spoken, className = '', style }: CharacterProps) {
  const { movement, log, now, reading } = useCast();
  const seen = subject ? log.get(subject) : undefined;
  const id = useId();
  const face = size < FACE_UNDER;
  const calm = movement === 'calm';
  const stirred = calm && seen !== undefined && calmUntil(seen) > now;
  // a cheer plays once; its last picture then stands without taking one of the six places
  const [cheered, setCheered] = useState(false);
  if (state !== 'done' && cheered) setCheered(false);
  const wants = !face && (stirred || (movement === 'full' && !(state === 'done' && cheered)));
  const [running, setRunning] = useState(false);
  const shown = useShown(role, state, running);
  const { sheet, name } = roleOf(shown.role);
  const color = sheet === 'mcp' ? boardColor(null) : boardColor(team.color);
  const { url } = useSheet(sheet, shown.state, color, true, reading);
  const moving = usePlace(wants && url ? id : null, subject, seen) && wants;
  if (moving !== running) setRunning(moving);
  const said = nameOf(shown.role, team.name, shown.state);
  const eventAt = seen?.eventAt ?? 0;

  const shared = {
    title: said,
    style: { '--cast-size': `${size}px`, ...style } as CSSProperties,
    ...(spoken ? { role: 'img', 'aria-label': said } : { 'aria-hidden': true }),
  };
  const kind = face ? 'face' : `cast cast-${size}`;
  if (!url) {
    const letter = `${kind} face-letter pose-${shown.state} ${className}`;
    return (
      <span {...shared} className={letter.trim()} data-cast={subject}>
        {[...name][0]}
      </span>
    );
  }
  const swap = shown.changes > 0 && movement === 'full';
  const picture: ReactNode = (
    <Strip
      key={calm ? eventAt : 0}
      url={url}
      state={shown.state}
      face={face}
      moving={moving}
      held={cheered && movement === 'full'}
      calm={calm}
      onEnd={() => shown.state === 'done' && !calm && setCheered(true)}
    />
  );
  return (
    <span {...shared} className={`${kind} pose-${shown.state} ${className}`.trim()} data-cast={subject}>
      {/* drawn anew for each change and each event: that is what plays the swap and the hop again */}
      <span
        key={calm ? `hop-${eventAt}` : `swap-${shown.changes}`}
        className={`cast-body${moving && calm ? ' cast-hop' : ''}${swap ? ' cast-swap' : ''}`}
      >
        {picture}
      </span>
    </span>
  );
}
