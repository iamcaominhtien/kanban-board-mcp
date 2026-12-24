import { useEffect, useRef, useState } from 'react';
import { ShellIcon } from '../shell/ShellIcon';
import { FieldDialog } from '../shell/FieldDialog';
import { colourNumber, fromHsv, readColour, sameColour, toHsv, writeColour, type Hsv } from './colour';
import { MIXED, NumberField, Small, WordsField, type Shown } from './Fields';
import { Popover } from './Popover';
import styles from './Props.module.css';

/** One shared colour, as the picker offers it. */
export interface SharedColour {
  /** `--accent` */
  name: string;
  label: string;
  value: string;
}

export interface ColourValue {
  /** What is seen, as `rgb(…)`; a picture or a mix of colours is `other`. */
  seen: string | 'other';
  /** The shared colour it is taken from. */
  shared: string | null;
}

const clear = (seen: string) => (readColour(seen)?.a ?? 1) === 0;

/** What a colour is called: its shared name, its number, or that there is none. */
export function colourWords(value: Shown<ColourValue>, colours: SharedColour[], none = 'No fill'): string {
  if (value === MIXED) return 'Mixed';
  if (!value) return none;
  const shared = value.shared && colours.find((c) => c.name === value.shared);
  if (shared) return shared.label;
  if (value.seen === 'other') return 'Picture or blend';
  if (value.seen === 'auto') return 'Automatic';
  if (clear(value.seen)) return none;
  const c = readColour(value.seen);
  if (!c) return value.seen;
  return c.a < 0.995 ? `${colourNumber(c)} · ${Math.round(c.a * 100)}%` : colourNumber(c);
}

/** A field that shows a colour and opens the picker. */
export function ColourField({
  label,
  value,
  colours,
  none = 'No fill',
  canClear = true,
  uses,
  onSet,
  onShow,
  onShare,
  open,
  onOpen,
  testId,
}: {
  label?: string;
  value: Shown<ColourValue>;
  colours: SharedColour[];
  none?: string;
  canClear?: boolean;
  /** How often a shared colour is used, in every frame. */
  uses: (name: string) => Promise<number>;
  /** Use a colour: a number, or `var(--name)` of a shared one. */
  onSet: (css: string) => void;
  /** Show a colour while it is dragged; `null` ends that. */
  onShow: (css: string | null) => void;
  /** Keep the colour as a shared one under a name. */
  onShare?: (name: string, css: string) => void;
  open: boolean;
  onOpen: (on: boolean) => void;
  testId?: string;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const words = colourWords(value, colours, none);
  const plain = value && value !== MIXED && value.seen !== 'other' ? value.seen : null;
  return (
    <div className={styles.label}>
      {label && <span aria-hidden="true">{label}</span>}
      <button
        ref={ref}
        type="button"
        className={styles.field}
        aria-label={`${label ?? 'Fill'}: ${words}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => onOpen(!open)}
        data-testid={testId}
      >
        <span
          className={`${styles.swatch} ${value === MIXED || (value && !plain) ? styles.many : !plain || clear(plain) ? styles.none : ''}`}
          style={plain && !clear(plain) ? { background: plain } : undefined}
        />
        <span className={`${styles.grow} ${value === MIXED ? styles.mixed : ''}`}>{words}</span>
        <ShellIcon name="down" size={14} />
      </button>
      {open && (
        <Picker
          from={ref}
          value={value}
          colours={colours}
          none={none}
          canClear={canClear}
          uses={uses}
          onSet={onSet}
          onShow={onShow}
          onShare={onShare}
          onClose={() => {
            onShow(null);
            onOpen(false);
          }}
        />
      )}
    </div>
  );
}

const inside = (n: number) => Math.min(1, Math.max(0, n));

function Picker({
  from,
  value,
  colours,
  none,
  canClear,
  uses,
  onSet,
  onShow,
  onShare,
  onClose,
}: {
  from: React.RefObject<HTMLButtonElement | null>;
  value: Shown<ColourValue>;
  colours: SharedColour[];
  none: string;
  canClear: boolean;
  uses: (name: string) => Promise<number>;
  onSet: (css: string) => void;
  onShow: (css: string | null) => void;
  onShare?: (name: string, css: string) => void;
  onClose: () => void;
}) {
  const was = value && value !== MIXED && value.seen !== 'other' ? readColour(value.seen) : null;
  const start = was && was.a > 0 ? was : { r: 255, g: 255, b: 255, a: 1 };
  // the place of the knobs: a grey or a black has no hue of its own, so it is kept while they are moved
  const [at, setAt] = useState<Hsv & { a: number }>(() => ({ ...toHsv(start), a: start.a }));
  const [naming, setNaming] = useState(false);
  const live = useRef(at);
  const drag = useRef(false);
  const given = writeColour(start);
  const seen = useRef(given);
  if (!drag.current && seen.current !== given) {
    // changed from outside: a shared colour was chosen, or a step was undone
    seen.current = given;
    if (writeColour(fromHsv(at, at.a)) !== given) {
      live.current = { ...toHsv(start), a: start.a };
      setAt(live.current);
    }
  }
  const now = fromHsv(at, at.a);
  const css = writeColour(now);
  const to = (part: Partial<Hsv & { a: number }>, keep: boolean) => {
    live.current = { ...live.current, ...part };
    setAt(live.current);
    const next = writeColour(fromHsv(live.current, live.current.a));
    if (keep) onSet(next);
    else onShow(next);
  };
  /** Drag a knob in its box; letting go keeps the colour, as one step. */
  const dragging = (part: (x: number, y: number) => Partial<Hsv & { a: number }>) => ({
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      drag.current = true;
      move(e, part);
    },
    onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => drag.current && move(e, part),
    onPointerUp: () => {
      if (!drag.current) return;
      drag.current = false;
      to({}, true);
    },
    onPointerCancel: () => {
      drag.current = false;
      onShow(null);
    },
  });
  const move = (
    e: React.PointerEvent<HTMLDivElement>,
    part: (x: number, y: number) => Partial<Hsv & { a: number }>,
  ) => {
    const r = e.currentTarget.getBoundingClientRect();
    to(part(inside((e.clientX - r.left) / r.width), inside((e.clientY - r.top) / r.height)), false);
  };
  const arrows = (e: React.KeyboardEvent, part: (x: number, y: number) => Partial<Hsv & { a: number }>) => {
    const by = e.shiftKey ? 10 : 1;
    const way = { ArrowLeft: [-by, 0], ArrowRight: [by, 0], ArrowUp: [0, by], ArrowDown: [0, -by] }[e.key];
    if (!way) return;
    e.preventDefault();
    to(part(way[0], way[1]), true);
  };
  const shared = value && value !== MIXED ? colours.find((c) => c.name === value.shared) : undefined;
  const [times, setTimes] = useState(0);
  const count = useRef(uses);
  count.current = uses;
  const asked = shared?.name;
  useEffect(() => {
    setTimes(0);
    if (!asked) return;
    let gone = false;
    void count.current(asked).then((n) => !gone && setTimes(n));
    return () => void (gone = true);
  }, [asked]);
  const pure = `hsl(${at.h} 100% 50%)`;
  const solid = colourNumber(now);
  return (
    <Popover from={from} label="Colour" onClose={onClose} testId="colour-picker">
      {!!colours.length && (
        <>
          <span className={styles.muted}>Shared colours</span>
          <div className={styles.swatches}>
            {colours.map((c) => (
              <button
                key={c.name}
                type="button"
                className={styles.shared}
                style={{ background: c.value }}
                aria-label={c.label}
                aria-pressed={shared?.name === c.name}
                data-hint={c.label}
                onClick={() => onSet(`var(${c.name})`)}
              />
            ))}
          </div>
        </>
      )}
      <span className={styles.muted} data-testid="colour-from">
        {shared ? `${shared.label} · used ${times || '…'} ${times === 1 ? 'time' : 'times'}` : 'Your own colour'}
      </span>
      <div
        className={styles.box}
        style={{ background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, ${pure})` }}
        role="slider"
        tabIndex={0}
        aria-label="Strength and light"
        aria-valuenow={Math.round(at.s * 100)}
        aria-valuetext={`Strength ${Math.round(at.s * 100)}%, light ${Math.round(at.v * 100)}%`}
        {...dragging((x, y) => ({ s: x, v: 1 - y }))}
        onKeyDown={(e) => arrows(e, (x, y) => ({ s: inside(at.s + x / 100), v: inside(at.v + y / 100) }))}
        data-testid="colour-box"
      >
        <span
          className={styles.knob}
          style={{ left: `${at.s * 100}%`, top: `${(1 - at.v) * 100}%`, background: solid }}
        />
      </div>
      <div
        className={`${styles.bar} ${styles.hue}`}
        role="slider"
        tabIndex={0}
        aria-label="Hue"
        aria-valuemin={0}
        aria-valuemax={359}
        aria-valuenow={Math.round(at.h)}
        {...dragging((x) => ({ h: Math.min(359.9, x * 360) }))}
        onKeyDown={(e) => arrows(e, (x, y) => ({ h: (at.h + x + y + 360) % 360 }))}
      >
        <span className={styles.knob} style={{ left: `${(at.h / 360) * 100}%`, top: 5, background: pure }} />
      </div>
      <div
        className={styles.bar}
        style={{ background: `linear-gradient(to right, transparent, ${solid}), var(--lk-panel-3)` }}
        role="slider"
        tabIndex={0}
        aria-label="Opacity"
        aria-valuenow={Math.round(at.a * 100)}
        {...dragging((x) => ({ a: Math.round(x * 100) / 100 }))}
        onKeyDown={(e) => arrows(e, (x, y) => ({ a: inside(at.a + (x + y) / 100) }))}
      >
        <span className={styles.knob} style={{ left: `${at.a * 100}%`, top: 5, background: css }} />
      </div>
      <div className={`${styles.two} ${styles.top}`}>
        <WordsField
          label="Colour number"
          value={solid}
          check={(w) => (readColour(w) ? null : 'Use a colour number such as #E2793D.')}
          onSet={(w) => {
            const c = readColour(w)!;
            // an equal colour written another way is no change
            if (!sameColour(writeColour(c), solid)) to({ ...toHsv(c), a: c.a < 1 ? c.a : at.a || 1 }, true);
          }}
          testId="colour-number"
        />
        <NumberField
          label="Opacity"
          value={Math.round(at.a * 100)}
          least={0}
          most={100}
          unit="%"
          bad="Type a number, such as 80."
          onSet={(n) => to({ a: n / 100 }, true)}
        />
      </div>
      <div className={styles.two}>
        {canClear ? (
          <Small onClick={() => onSet('transparent')} testId="colour-none">
            {none}
          </Small>
        ) : (
          <span />
        )}
        {onShare && (
          <Small icon="plus" onClick={() => setNaming(true)} testId="colour-share">
            Add to shared
          </Small>
        )}
      </div>
      {naming && (
        <FieldDialog
          title="Add to shared colours"
          fields={[{ label: 'Name', value: '', maxLength: 60 }]}
          submit="Add colour"
          problem={([name]) =>
            !name.trim()
              ? 'Type a name for the colour.'
              : colours.some((c) => c.label.toLowerCase() === name.trim().toLowerCase())
                ? 'Another shared colour has that name.'
                : null
          }
          onDone={([name]) => {
            setNaming(false);
            onShare?.(name.trim(), css);
          }}
          onClose={() => setNaming(false)}
          testId="colour-share-dialog"
        />
      )}
    </Popover>
  );
}
