import { useEffect, useMemo, useRef, useState } from 'react';
import { ideaRuleError, useEditAssumption } from '../../api/ideas';
import type { AssumptionImpact, AssumptionState, IdeaAssumption, IdeaRow, IdeaStage } from '../../types/idea';
import { STAGE_LABELS } from '../../types/idea';
import { useToast } from '../Toast';
import { AssumptionStatus, EvidenceSummary, TicketMiniCard } from './ideaCards';
import { IdeaIcon } from './ideaIcons';
import { NoMatch } from './IdeaList';

const IMPACT_Y: Record<AssumptionImpact, number> = { high: 0.82, medium: 0.6, low: 0.22 };
/** A dot has the colour of its idea's stage, as the matrix board draws it. No red: a red dot always means disproved. */
const STAGE_DOTS: Record<IdeaStage, string> = {
  inbox: 'var(--stage-dot-inbox, #b4791e)',
  exploring: 'var(--stage-dot-exploring, #2f6fb0)',
  ready: 'var(--stage-dot-ready, #2e6f40)',
  building: 'var(--stage-dot-building, #e8861a)',
  parked: 'var(--stage-dot-parked, #9aa8a0)',
  shipped: 'var(--stage-dot-shipped, #6d5dd3)',
  archived: 'var(--stage-dot-parked, #9aa8a0)',
};
const DISPROVED = '#c4432a';

interface Dot {
  key: string;
  idea: IdeaRow;
  assumption: IdeaAssumption;
  x: number;
  y: number;
  color: string;
  label: string;
  /** A disproved assumption: its label says so, and must not be the one without room. */
  first: boolean;
}

/** The number in an idea's key (`IDEA-14` is 14). */
const ideaNumber = (id: string) => Number(id.split(/\D/).pop());

/** The plot in px until it is measured: its smallest height, and its width in a laptop window. */
const PLOT = { width: 880, height: 600 };
const DOT = 14;
const LABEL_HEIGHT = 22;
/** From the centre of a dot to the start of its label, and the widest a label gets (both also in ideas.css). */
const LABEL_GAP = 13;
const LABEL_MAX = 240;
/** Dots keep this far from the top and the bottom edge, where the names of the quadrants are. */
const EDGE = 40;

/** Roughly how wide a label is drawn, in px: 11.5 px type, plus its padding. */
const labelWidth = (text: string) => Math.min(LABEL_MAX, text.length * 6.6 + 12);

interface Box {
  left: number;
  right: number;
  /** Distance of the centre from the bottom. */
  y: number;
  height: number;
}
const hits = (a: Box, b: Box) =>
  a.left < b.right && b.left < a.right && Math.abs(a.y - b.y) < (a.height + b.height) / 2;

/** How far a dot may be moved sideways to make room, as shares of the plot, nearest first. */
const SHIFTS = [0, 0.02, -0.02, 0.04, -0.04, 0.07, -0.07, 0.1, 0.14, 0.18, 0.22, 0.26];
/** After this many dots without room for a label, a quarter counts as full and the rest are not tried. */
const FULL = 4;

/**
 * Finds room for every dot and its label, so that no label covers another label or a dot. A dot moves as little as
 * possible and never leaves its quarter of the plot: the quarter says how much the assumption matters and whether it is
 * settled. The label runs right of its dot, or left of it (`labelLeft`) where the right has no room; what is settled
 * keeps such a label on its own side, or it would read as something to test. When a quarter is full, the dot is
 * `crowded`: it is drawn without its label.
 * @param dots - Where each dot belongs, as shares of the plot (0 to 1, from the bottom left), its label's text, and
 *   whether it gets its place and its label before the others (`first`).
 * @param plot - The size of the plot in px.
 */
export function spreadDots<T extends { x: number; y: number; label: string; first?: boolean }>(
  dots: T[],
  plot: { width: number; height: number } = PLOT,
): (T & { labelLeft: boolean; crowded: boolean })[] {
  const taken: { dot: Box; label: Box | null; placed: T & { labelLeft: boolean; crowded: boolean } }[] = [];
  const middle = plot.height / 2;
  /** Dots without room for a label so far, by quarter. */
  const noRoom: Record<string, number> = {};
  return [...dots]
    .sort((a, b) => Number(b.first ?? false) - Number(a.first ?? false) || b.y - a.y || a.x - b.x)
    .map((d) => {
      const half = d.y >= 0.5 ? 'top' : 'bottom';
      const quarter = `${half} ${d.x < 0.5 ? 'open' : 'settled'}`;
      const full = (noRoom[quarter] ?? 0) >= FULL;
      const [low, high] =
        half === 'top' ? [middle + LABEL_HEIGHT / 2 + 2, plot.height - EDGE] : [EDGE, middle - LABEL_HEIGHT / 2 - 2];
      const [minX, maxX] = d.x < 0.5 ? [0.02, 0.47] : [0.53, 0.98];
      const wanted = Math.min(high, Math.max(low, d.y * plot.height));
      const width = labelWidth(d.label);
      const dotAt = (x: number, y: number): Box => ({ left: x - DOT / 2, right: x + DOT / 2, y, height: DOT });
      const labelAt = (x: number, y: number, left: boolean): Box => {
        const start = left ? x - LABEL_GAP - width : x + LABEL_GAP;
        return { left: start, right: start + width, y, height: LABEL_HEIGHT };
      };
      const free = (box: Box, labels = true) =>
        !taken.some((t) => hits(box, t.dot) || (labels && t.label !== null && hits(box, t.label)));
      /** The nearest place in the dot's quarter that passes, or null. */
      const nearest = (passes: (x: number, y: number) => boolean): { x: number; y: number } | null => {
        for (const shift of SHIFTS) {
          const x = (d.x + shift) * plot.width;
          if (d.x + shift < minX || d.x + shift > maxX) continue;
          for (let n = 0; n * 8 <= middle; n++) {
            for (const y of [wanted - n * 8, wanted + n * 8])
              if (y >= low && y <= high && passes(x, y)) return { x, y };
          }
        }
        return null;
      };
      const firstLeft = d.x < 0.5 ? 0 : plot.width / 2;
      const withLabel = (left: boolean) =>
        nearest((x, y) => {
          const box = labelAt(x, y, left);
          return box.left >= firstLeft && box.right <= plot.width && free(dotAt(x, y)) && free(box);
        });
      let labelLeft = false;
      let place = full ? null : withLabel(false);
      if (!place && !full) {
        place = withLabel(true);
        labelLeft = place !== null;
      }
      const crowded = place === null;
      if (!place) {
        noRoom[quarter] = (noRoom[quarter] ?? 0) + 1;
        labelLeft = d.x * plot.width + LABEL_GAP + width > plot.width;
        place = nearest((x, y) => free(dotAt(x, y))) ??
          nearest((x, y) => free(dotAt(x, y), false)) ?? { x: d.x * plot.width, y: wanted };
      }
      const dot = dotAt(place.x, place.y);
      // a label that a dot had to be put on cannot be read any more: it is hidden like the ones without room
      for (const t of taken)
        if (t.label && hits(dot, t.label)) {
          t.label = null;
          t.placed.crowded = true;
        }
      const placed = { ...d, x: place.x / plot.width, y: place.y / plot.height, labelLeft, crowded };
      taken.push({ dot, label: crowded ? null : labelAt(place.x, place.y, labelLeft), placed });
      return placed;
    });
}

/**
 * Where an assumption sits from left (nothing known) to right (settled), 0 to 1. What is still open stays left of the
 * middle however much evidence it has, because it still has to be tested; a validated or disproved one is right of it.
 * @param state - The assumption's status decides the half.
 * @param evidence - Pieces of evidence; each moves it a little to the right, up to four.
 * @param offset - A small shift that keeps dots of the same position apart, 0 to 0.08.
 */
export function evidenceStrength(state: AssumptionState, evidence: number, offset = 0): number {
  const base = { untested: 0.1, testing: 0.27, validated: 0.58, disproved: 0.58 }[state];
  const x = base + Math.min(evidence, 4) * 0.04 + offset;
  return state === 'untested' || state === 'testing' ? Math.min(0.46, x) : x;
}

interface MatrixProps {
  ideas: IdeaRow[];
  /** Only the ideas of this stage; every open idea when null. */
  stage: IdeaStage | null;
  /** The dot that is picked when the matrix opens (you come back from its test ticket). */
  initialDot?: string | null;
  /** A search or a stage narrows what is shown: say "no match" instead of "nothing yet". */
  filtered: boolean;
  onClear: () => void;
  onOpen: (id: string) => void;
  /** The test ticket of the picked dot was clicked. */
  onOpenTicket: (ticketId: string, dot: string) => void;
}

/** Matrix: each dot is one assumption of an open idea. Top-left is where the risk is. */
export function IdeaMatrix({ ideas, stage, initialDot, filtered, onClear, onOpen, onOpenTicket }: MatrixProps) {
  const toast = useToast();
  const edit = useEditAssumption();
  const [selected, setSelected] = useState<string | null>(initialDot ?? null);
  const openRef = useRef<HTMLButtonElement>(null);
  // a dot with no room for its label shows it while it is pointed at or focused
  const [hovered, setHovered] = useState<string | null>(null);

  const [plot, setPlot] = useState(PLOT);
  const [plotEl, setPlotEl] = useState<HTMLFieldSetElement | null>(null);
  useEffect(() => {
    if (!plotEl || typeof ResizeObserver === 'undefined') return undefined;
    const seen = new ResizeObserver(() => setPlot({ width: plotEl.clientWidth, height: plotEl.clientHeight }));
    seen.observe(plotEl);
    return () => seen.disconnect();
  }, [plotEl]);

  const dots = useMemo(() => {
    const out: Dot[] = [];
    ideas.forEach((idea) => {
      // from the key, not the place in the list: a search or a new order must not recolour or move an idea
      const n = ideaNumber(idea.id);
      if (stage && idea.stage !== stage) return;
      idea.assumptions.forEach((a, k) => {
        // a small fixed offset keeps dots of the same position apart without moving them between renders
        const offset = ((n * 7 + k * 13) % 9) / 100;
        out.push({
          key: `${idea.id}/${a.id}`,
          idea,
          assumption: a,
          x: evidenceStrength(a.state, a.evidence.length, offset),
          y: IMPACT_Y[a.impact] + offset / 2,
          color: STAGE_DOTS[idea.stage],
          label: a.state === 'disproved' ? `${a.text} (disproved)` : a.text,
          first: a.state === 'disproved',
        });
      });
    });
    return spreadDots(out, plot);
  }, [ideas, stage, plot]);

  const current = dots.find((d) => d.key === selected) ?? null;

  if (dots.length === 0) {
    if (filtered && ideas.every((i) => stage && i.stage !== stage)) return <NoMatch onClear={onClear} />;
    return (
      <div className="is-empty">
        <h3 aria-level={2}>No assumptions to plot</h3>
        <div>
          {filtered
            ? 'The ideas that match have no assumptions yet.'
            : 'Write what must be true for an idea to work. Each assumption becomes a dot here.'}
        </div>
        {filtered && (
          <button type="button" className="is-btn" style={{ marginTop: 14 }} onClick={onClear}>
            Clear search and filters
          </button>
        )}
      </div>
    );
  }

  async function setState(d: Dot, status: AssumptionState) {
    try {
      await edit.mutateAsync({ id: d.idea.id, assumptionId: d.assumption.id, status });
      // the button that was pressed goes away: keep the keyboard in the panel
      openRef.current?.focus();
      toast.success(status === 'validated' ? 'Marked validated' : 'Marked disproved');
    } catch (e) {
      toast.error('Could not change the assumption', ideaRuleError(e).message);
    }
  }

  const at = (d: Dot) => ({ left: `${d.x * 100}%`, bottom: `${d.y * 100}%` });

  return (
    <div className="is-matrix-wrap">
      <fieldset className="is-group is-matrix" ref={setPlotEl} aria-label="Assumptions by impact and evidence">
        <div className="is-quad is-quad-tl">
          <span>Test these first</span>
        </div>
        <div className="is-quad is-quad-tr">
          <span>Well supported</span>
        </div>
        <div className="is-quad is-quad-bl">
          <span>Low stakes, low proof</span>
        </div>
        <div className="is-quad is-quad-br">
          <span>Fine</span>
        </div>
        {/* the labels first, so that no label ever covers a dot */}
        {dots
          .filter((d) => !d.crowded || d.key === selected || d.key === hovered)
          .map((d) => (
            <button
              key={d.key}
              type="button"
              className={`is-dot-label ${d.labelLeft ? 'is-dot-label-left' : ''} ${selected === d.key ? 'is-dot-label-sel' : ''} ${d.crowded ? 'is-dot-label-top' : ''}`}
              style={at(d)}
              tabIndex={-1}
              aria-hidden="true"
              title={`${d.assumption.text} (${d.idea.title})`}
              onClick={() => setSelected(d.key)}
            >
              {d.label}
            </button>
          ))}
        {dots.map((d) => (
          <button
            key={d.key}
            type="button"
            className={`is-dot-btn ${selected === d.key ? 'is-dot-sel' : ''} ${d.assumption.state === 'disproved' ? 'is-dot-disproved' : ''}`}
            style={{ ...at(d), backgroundColor: d.assumption.state === 'disproved' ? DISPROVED : d.color }}
            title={`${d.assumption.text} (${d.idea.title})`}
            aria-label={`${d.assumption.text}. ${d.assumption.impact} impact, ${d.assumption.state}`}
            aria-pressed={selected === d.key}
            data-testid="matrix-dot"
            onClick={() => setSelected(d.key)}
            onMouseEnter={() => setHovered(d.key)}
            onMouseLeave={() => setHovered(null)}
            onFocus={() => setHovered(d.key)}
            onBlur={() => setHovered(null)}
          />
        ))}
        <div className="is-axis-y">IMPACT IF WRONG → higher</div>
        <div className="is-axis-x">EVIDENCE → stronger</div>
      </fieldset>
      <aside className="is-matrix-side" aria-label="Selected assumption">
        <div className="is-label">Selected assumption</div>
        {current ? (
          <>
            <p className="is-matrix-text">{current.assumption.text}</p>
            <div className="is-muted">Idea: {current.idea.title}</div>
            <dl className="is-dl">
              <dt>Stage</dt>
              <dd>
                {/* also in words: the dot's colour alone says little in Black & white */}
                <b>{STAGE_LABELS[current.idea.stage]}</b>
              </dd>
              <dt>Impact if wrong</dt>
              <dd>
                <b>{current.assumption.impact[0].toUpperCase() + current.assumption.impact.slice(1)}</b>
              </dd>
              <dt>Evidence</dt>
              <dd>
                <b>
                  <EvidenceSummary evidence={current.assumption.evidence} />
                </b>
              </dd>
              <dt>Status</dt>
              <dd>
                <AssumptionStatus state={current.assumption.state} />
              </dd>
            </dl>
            {current.assumption.testTicketId ? (
              <TicketMiniCard
                ticketId={current.assumption.testTicketId}
                lead="Test:"
                onOpen={(id) => onOpenTicket(id, current.key)}
              />
            ) : (
              <div className="is-tcard is-muted">No test yet</div>
            )}
            <button
              ref={openRef}
              type="button"
              className="is-btn is-btn-primary is-btn-wide"
              onClick={() => onOpen(current.idea.id)}
            >
              <IdeaIcon name="arrowUpRight" size={14} />
              Open the idea
            </button>
            {current.idea.canEdit && current.assumption.state !== 'validated' && (
              <button type="button" className="is-btn is-btn-wide" onClick={() => setState(current, 'validated')}>
                <IdeaIcon name="check" size={14} />
                Mark validated
              </button>
            )}
          </>
        ) : (
          <div className="is-muted">
            Pick a dot to see what the assumption is, how it is being tested and which idea it belongs to. A dot has the
            colour of its idea’s stage; a red one (hatched in Black &amp; white) is disproved.
          </div>
        )}
      </aside>
    </div>
  );
}
