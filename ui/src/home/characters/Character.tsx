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
  type RefObject,
} from 'react';
import {
  boardColor,
  calmLoops,
  FACE_UNDER,
  FRAMES,
  loopMs,
  nameOf,
  roleOf,
  type CastState,
  trailingNumber,
} from './cast';
import './characters.css';
import { calmUntil } from './log';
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
  /** `false` leaves out what pointing at a spoken one would say: on a lock screen nothing answers the pointer. */
  tip?: boolean;
  className?: string;
  style?: CSSProperties;
  /** For one that calls: drawn large, it changes its picture at once and its sheets are let go with it. */
  large?: boolean;
  /** One loop, also with "Calm", then still: the cheer after an answer, the wave of a reminder. */
  once?: boolean;
}

/** The ticket's number in a subject, for ties; what has none goes after every ticket. */
const orderOf = (subject: string | undefined): number =>
  subject?.startsWith('ticket:') ? trailingNumber(subject) : Number.MAX_SAFE_INTEGER;

/** The old figure walks off before the next role takes the card. */
const LEAVE_MS = 180;

interface Look {
  role: string;
  state: CastState;
}

/**
 * The role and state that are drawn. A moving character changes at the end of its loop, so the feet do not jump; a
 * card passed to another role first lets the old one go.
 */
function useShown(role: string, state: CastState, moving: boolean, still: boolean): Look & { leaving: boolean } {
  const [shown, setShown] = useState({ role, state });
  const [leaving, setLeaving] = useState(false);
  const differs = shown.role !== role || shown.state !== state;
  const passes = shown.role !== role && !still;
  const waits = differs && (moving || passes);
  if (differs && !waits) setShown({ role, state });
  const from = shown.state;
  useEffect(() => {
    if (!waits) return undefined;
    let off: ReturnType<typeof setTimeout> | undefined;
    const swap = () => {
      setShown({ role, state });
      setLeaving(false);
    };
    const pass = () => {
      setLeaving(true);
      off = setTimeout(swap, LEAVE_MS);
    };
    const loop = loopMs(from);
    const wait = moving ? loop - (performance.now() % loop) : 0;
    const timer = setTimeout(passes ? pass : swap, wait);
    return () => {
      clearTimeout(timer);
      clearTimeout(off);
    };
  }, [waits, passes, moving, from, role, state]);
  const look = waits || !differs ? shown : { role, state };
  return { ...look, leaving: leaving && passes };
}

/**
 * The move that plays when another picture takes the place of one: `enter` after a handover, `swap` otherwise. It
 * plays once: standing still and moving again does not play it again.
 */
function useTurn(picture: string | null, role: string): { n: number; move: 'enter' | 'swap' | null; over: () => void } {
  const [turn, setTurn] = useState({ picture, role, n: 0, passed: false });
  const [played, setPlayed] = useState(0);
  if (picture && picture !== turn.picture) {
    setTurn({ picture, role, n: turn.picture ? turn.n + 1 : turn.n, passed: turn.role !== role });
  }
  let move: 'enter' | 'swap' | null = null;
  if (turn.n > played) move = turn.passed ? 'enter' : 'swap';
  return { n: turn.n, move, over: () => setPlayed(turn.n) };
}

/** Loops of the same length begin at the same moment, so their pictures change together. */
function useInStep(strip: RefObject<HTMLImageElement>, looping: boolean) {
  useLayoutEffect(() => {
    if (!looping) return;
    for (const animation of strip.current?.getAnimations?.() ?? []) animation.startTime = 0;
  });
}

/** Whether the character would move, and takes one of the six places if so. */
function usePlace(id: string | null, subject: string | undefined, changedAt: number): boolean {
  const { movers } = useCast();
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
function iterationsOf(state: CastState, calm: boolean, once: boolean): number | 'infinite' {
  if (once) return 1;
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
  once: boolean;
  onEnd: () => void;
}

function Strip({ url, state, face, moving, held, calm, once, onEnd }: FigureProps) {
  const strip = useRef<HTMLImageElement>(null);
  const iterations = iterationsOf(state, calm, once);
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

/** Whether the cheer of a run has played: it plays once, and its last picture then stands without taking a place. */
function useCheered(state: CastState, once: boolean) {
  const [cheered, setCheered] = useState(false);
  if (state !== 'done' && !once && cheered) setCheered(false);
  return [cheered, setCheered] as const;
}

/** Whether the picture that played once is still drawn after its turn, while the next one is made: it stands still. */
function useSpent(state: CastState, once: boolean, drawn: CastState): boolean {
  const [played, setPlayed] = useState<CastState>();
  if (once && played !== state) setPlayed(state);
  if (!once && played && drawn === state) setPlayed(undefined);
  return !once && played === drawn && drawn !== state;
}

/** Whether the character would move, as the setting and what happened to it say. */
function wantsToMove(movement: string, once: boolean, over: boolean, stirred: boolean): boolean {
  if (once) return movement !== 'still' && !over;
  return stirred || (movement === 'full' && !over);
}

/** When the character last did something a move tells of; with "Calm" what happened last goes first. */
const changeOf = (seen: { eventAt?: number; changedAt?: number } | undefined, calm: boolean): number =>
  (calm ? seen?.eventAt : seen?.changedAt) ?? 0;

/** Whether the picture holds the pose of the cheer. */
const cheerShows = (cheered: boolean, movement: string, once: boolean): boolean =>
  cheered && movement !== 'still' && (once || movement === 'full');

/** Whether the end of a turn of the loop cheers. */
const cheersNow = (once: boolean, drawn: CastState, calm: boolean): boolean => once || (drawn === 'done' && !calm);

/** What moves a character and which picture it has now. */
function useFigure({ role, team, state, size, subject, large = false, once = false }: CharacterProps) {
  const { movement, log, now, reading, answers } = useCast();
  const seen = subject ? log.get(subject) : undefined;
  const id = useId();
  const face = size < FACE_UNDER;
  const calm = movement === 'calm' && !once;
  const stirred = calm && seen !== undefined && calmUntil(seen) > now;
  const [cheered, setCheered] = useCheered(state, once);
  const over = (state === 'done' || once) && cheered;
  const [running, setRunning] = useState(false);
  const shown = useShown(role, state, running && !large && !once, movement === 'still');
  const { sheet, name } = roleOf(shown.role);
  const color = sheet === 'mcp' ? boardColor(null) : boardColor(team.color);
  const loaded = useSheet(sheet, shown.state, color, true, reading, answers, large ? size : undefined);
  const { url } = loaded;
  const spent = useSpent(shown.state, once, loaded.state);
  const wants = !face && !spent && wantsToMove(movement, once, over, stirred);
  const eventAt = seen?.eventAt ?? 0;
  const changedAt = changeOf(seen, calm);
  const moving = usePlace(wants && url ? id : null, subject, changedAt) && wants;
  // only a loop that repeats has an end the next picture waits for
  const loops = moving && !once;
  if (loops !== running) setRunning(loops);
  const turn = useTurn(url && loaded.of, shown.role);
  return {
    face,
    calm,
    moving,
    cheered: cheerShows(cheered, movement, once),
    once,
    cheer: () => cheersNow(once, loaded.state, calm) && setCheered(true),
    url,
    /** The state of the picture, which may still be the last one. */
    drawn: url ? loaded.state : shown.state,
    name,
    said: nameOf(shown.role, team.name, shown.state),
    eventAt,
    turn,
    leaving: shown.leaving,
    lively: movement === 'full',
  };
}

type Figure = ReturnType<typeof useFigure>;

/** The box the strip is clipped in, with the move that plays on it. */
function Body({ figure, url }: { figure: Figure; url: string }) {
  const { calm, moving, eventAt, turn, leaving, lively, drawn } = figure;
  let move = '';
  if (calm) move = moving ? ' cast-hop' : '';
  else if (leaving) move = ' cast-leave';
  else if (lively && turn.move) move = ` cast-${turn.move}`;
  return (
    // drawn anew for each change and each event: that is what plays the move and the hop again
    <span
      key={calm ? `hop-${eventAt}` : `swap-${turn.n}`}
      className={`cast-body${move}`}
      onAnimationEnd={(e) => e.target === e.currentTarget && !leaving && turn.over()}
    >
      <Strip
        // its one wave starts at its first picture, not where the loop before it stood
        key={calm ? eventAt : Number(figure.once)}
        url={url}
        state={drawn}
        face={figure.face}
        moving={moving}
        held={figure.cheered}
        calm={calm}
        once={figure.once}
        onEnd={figure.cheer}
      />
    </span>
  );
}

/** A character; see the module's words. */
export function Character(props: CharacterProps) {
  const { size, subject, spoken, tip = true, className = '', style } = props;
  const figure = useFigure(props);
  const { said, url } = figure;
  const shared = {
    // on a card the card's own label says it
    title: spoken && tip ? said : undefined,
    style: { '--cast-size': `${size}px`, ...style } as CSSProperties,
    ...(spoken ? { role: 'img', 'aria-label': said } : { 'aria-hidden': true }),
  };
  const kind = figure.face ? 'face' : `cast cast-${size}`;
  const look = url ? kind : `${kind} face-letter`;
  return (
    <span {...shared} className={`${look} pose-${figure.drawn} ${className}`.trim()} data-cast={subject}>
      {url ? <Body figure={figure} url={url} /> : [...figure.name][0]}
    </span>
  );
}
