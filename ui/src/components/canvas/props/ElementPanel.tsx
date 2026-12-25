import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { DesignToken } from '../../../api/canvases';
import { COLOUR_PROPS, originOf, rulesIn, sharedColourIn, sharedIn, usersOf } from '../edit/cascade';
import type { Decls } from '../edit/arrange';
import { isFree } from '../edit/drop';
import { runIn, type Run } from '../edit/runs';
import { putWords, setAttribute, together } from '../edit/source';
import { idOf } from '../edit/session';
import type { OneStep, PartsView } from '../edit/parts';
import { kindOf, kindWords, layerName, type PartKind } from '../edit/tree';
import { ShellIcon } from '../shell/ShellIcon';
import { WEIGHT_CHOICES, readTextStyle, writeTextStyle, type TextStyle } from '../textStyle';
import { ColourField, type SharedColour } from './ColourPicker';
import { Group, MIXED, NumberField, Pair, PickField, Segments, Small, Switch, WordsField, type Shown } from './Fields';
import { IconPart, ItemsPart, LinePart, PicturePart, TablePart } from './ElementParts';
import { retag } from './parts';
import { LinkSection, WEB, type LinkDeps } from './LinkSection';
import { linkOf } from '../links';
import {
  EDGES,
  SHADOWS,
  arrangeOn,
  borderTo,
  colourAt,
  common,
  cornerOf,
  cornerTo,
  cssOf,
  edgesOf,
  extraOf,
  extraTo,
  fillTo,
  firstFont,
  flowOf,
  flowTo,
  placeAt,
  paintOf,
  px,
  shadowOf,
  sizeOf,
  sizeSeen,
  spotOf,
  wayOf,
  wayTo,
  type Flow,
  type Way,
} from './values';
import shell from '../shell/Shell.module.css';
import styles from './Props.module.css';

/** A shared style that was changed. */
export interface ChangedAll {
  undo: () => void;
  /** Whether nothing was done since, so that the undo is about this change. */
  last: () => boolean;
}

/** What a change of a shared style needs to be made, and to be taken back. */
export interface ShareChange {
  name: string;
  /** The new value of the shared style, from the one it has. */
  value: (was: string) => string;
  /** The step that took the element's own value away again. */
  tag: number | undefined;
}

export interface PanelDeps {
  view: PartsView;
  tokens: DesignToken[];
  /** How often other frames take one of `props` from a shared style. */
  elsewhere: (name: string, props: string[]) => Promise<{ uses: number; frames: number }>;
  /** Mark the parts of other frames that take one of `props` from a shared style; `null` ends that. */
  onMarkOthers: (of: { name: string; props: string[] } | null) => void;
  /** Change a shared style everywhere. Gives the way to undo it, or `null` when it could not be saved. */
  onChangeAll: (change: ShareChange) => Promise<ChangedAll | null>;
  /** Keep a colour as a shared one; gives its name in the page. */
  onShare: (label: string, css: string) => Promise<string | null>;
  onCode: () => void;
  /** Counts up when the colour of what is selected is asked for. */
  askColour: number;
  /** What "When clicked" needs; without it the section is not shown. */
  links?: LinkDeps;
}

const tokenLabel = (t: DesignToken) =>
  t.label ||
  t.name
    .replace(/^--(color-|colour-)?/, '')
    .replace(/-/g, ' ')
    .replace(/^./, (c) => c.toUpperCase());
const isColour = (t: DesignToken) => t.group === 'color' || t.group === 'colour';

/** What the "Change all" card is about. */
interface Offer {
  prop: string;
  name: string;
  colour: boolean;
  els: HTMLElement[];
  users: Element[];
  /** What the elements had of their own before. */
  before: Map<HTMLElement, Decls>;
  value: (was: string) => string;
  other?: { uses: number; frames: number };
}

const FONTS = ['Plus Jakarta Sans', 'Inter', 'Arial', 'Georgia', 'Times New Roman', 'Courier New', 'system-ui'];
const STYLES = ['solid', 'dashed', 'dotted'].map((id) => ({ id, label: id[0].toUpperCase() + id.slice(1) }));
const WAYS = [
  { id: 'fixed', label: 'Fixed' },
  { id: 'fill', label: 'Fill' },
  { id: 'fit', label: 'Fit content' },
];
const CORNERS = [
  ['top-left', 'Top left'],
  ['top-right', 'Top right'],
  ['bottom-left', 'Bottom left'],
  ['bottom-right', 'Bottom right'],
] as const;
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/** The first run of words in a part, also when it stands deeper (a button with an icon beside its words). */
const wordsIn = (el: HTMLElement): Run | null => {
  for (const x of [el, ...Array.from(el.querySelectorAll<HTMLElement>('*'))]) {
    const run = runIn(x);
    if (run?.node?.data.trim() || (run && x === el && !el.children.length)) return run;
  }
  return null;
};

/** A card that comes up below the edge of the panel is brought into sight once. */
const inSight = (card: HTMLElement | null) => card?.scrollIntoView?.({ block: 'nearest' });

/** How many elements stand before a node in its parent. */
const elementsBefore = (node: Node) =>
  Array.from(node.parentNode!.childNodes)
    .slice(0, Array.from(node.parentNode!.childNodes).indexOf(node as ChildNode))
    .filter((n) => n.nodeType === 1).length;

/** The Properties tab for the elements selected in the open frame, or for the frame itself (`body`). */
export function ElementPanel({
  view,
  tokens,
  elsewhere,
  onMarkOthers,
  onChangeAll,
  onShare,
  onCode,
  askColour,
  links,
}: PanelDeps) {
  const { api, sel: els, doc, fight, turn } = view;
  const [el] = els;
  const many = els.length > 1;
  const kind: PartKind | 'several' = many ? 'several' : kindOf(el);
  const rules = useMemo(() => rulesIn(doc), [doc, turn]); // eslint-disable-line react-hooks/exhaustive-deps
  const colours: SharedColour[] = useMemo(
    () => tokens.filter(isColour).map((t) => ({ name: t.name, label: tokenLabel(t), value: t.value })),
    [tokens],
  );
  const names = useMemo(() => new Set(tokens.map((t) => t.name)), [tokens]);
  const [corners, setCorners] = useState(false);
  const [picking, setPicking] = useState<string | null>(null);
  const [offer, drawOffer] = useState<Offer | null>(null);
  // two changes can come before the next drawing (Enter, then leaving the field)
  const offered = useRef<Offer | null>(null);
  /** Whether what "Change all" would change is marked now. */
  const pointed = useRef(false);
  const setOffer = (next: Offer | null) => {
    // the card can go without the pointer leaving it
    if (!next && pointed.current) point(null);
    drawOffer((offered.current = next));
  };
  const [changed, setChanged] = useState<{ prop: string; name: string; uses: number; made: ChangedAll } | null>(null);
  const [busy, setBusy] = useState(false);
  const asked = useRef(0);
  /** Where the words of the part are, or were before they were emptied. */
  const lastRun = useRef<{
    on: Element;
    at: number;
    child: number | null;
    place: number;
    /** The space before and after the words, which is not shown and stays. */
    room: [string, string];
  } | null>(null);
  /** The words are being typed: they stay the ones the field is about, also while they are empty. */
  const typing = useRef(false);
  useEffect(() => {
    if (!askColour || asked.current === askColour) return;
    asked.current = askColour;
    setPicking('background-color');
  }, [askColour]);

  // ---- setting ----
  const has = (x: HTMLElement, props: string[]): Decls =>
    Object.fromEntries(
      props.map((p) => {
        const v = x.style.getPropertyValue(p);
        return [p, v ? v + (x.style.getPropertyPriority(p) ? ' !important' : '') : null];
      }),
    );
  /**
   * Set a look on everything selected. When a shared style gave all of them the value, "Change all" is offered after.
   * @param prop - The property the value is read from.
   * @param next - The new value of the shared style, from its old one.
   */
  const set = (
    decls: Decls | ((x: HTMLElement) => Decls),
    { prop, next, step }: { prop?: string; next?: (was: string) => string; step?: OneStep } = {},
  ) => {
    setChanged(null);
    const of = typeof decls === 'function' ? decls : () => decls;
    if (prop && next) {
      if (offered.current?.prop === prop) setOffer({ ...offered.current, value: next });
      else {
        const colour = COLOUR_PROPS.includes(prop);
        const nameIn = colour ? sharedColourIn : sharedIn;
        const from = new Set(els.map((x) => nameIn(originOf(x, prop, rules)?.value)));
        const [name] = from;
        const props = colour ? COLOUR_PROPS : [];
        const held = tokens.find((t) => t.name === name)?.value ?? '';
        const kept = next(held);
        // a value that holds more than this one (`8px 0`, a text in italics) cannot be changed by this field alone
        const whole = kept !== held && (colour || /^(font|line)/.test(prop) || !/\s/.test(held.trim()));
        if (from.size === 1 && name && names.has(name) && whole) {
          const made: Offer = {
            prop,
            name,
            colour,
            els,
            users: usersOf(doc, name, props, rules),
            before: new Map(els.map((x) => [x, has(x, Object.keys(of(x)))])),
            value: next,
          };
          setOffer(made);
          void elsewhere(name, props).then((other) => {
            const o = offered.current;
            if (o && o.name === name && o.prop === prop) setOffer({ ...o, other });
          });
        } else setOffer(null);
      }
    } else setOffer(null);
    void api.look(els, decls, step);
  };
  /** Show what "Change all" would change, in every frame. */
  const point = (of: Offer | null) => {
    pointed.current = !!of;
    api.mark(of?.users ?? []);
    onMarkOthers(of?.other?.uses ? { name: of.name, props: of.colour ? COLOUR_PROPS : [] } : null);
  };
  useEffect(() => () => onMarkOthers(null), []); // eslint-disable-line react-hooks/exhaustive-deps
  const changeAll = async () => {
    if (!offer || busy) return;
    const { els: mine, before, name, prop, value, users, other } = offer;
    const step: OneStep = {};
    setBusy(true);
    try {
      // their own value goes: they show the shared one again, which is then the new one
      point(null);
      if (!(await api.look(mine, (x) => before.get(x) ?? {}, step))) return;
      const made = await onChangeAll({ name, value, tag: step.tag });
      if (!made) return;
      setOffer(null);
      setChanged({ prop, name, uses: users.length + (other?.uses ?? 0), made });
    } finally {
      setBusy(false);
    }
  };
  const label = (name: string) => {
    const t = tokens.find((x) => x.name === name);
    return t ? tokenLabel(t) : name;
  };
  /** What there is to say about a value of a group that was just set. */
  const about = (mine: RegExp): ReactNode => {
    if (fight && Object.keys(fight.decls).some((p) => mine.test(p)))
      return fight.state === 'never' ? (
        <div ref={inSight} className={`${styles.card} ${styles.never}`} role="status" data-testid="value-never">
          Your value cannot be used here. Change it in the code view, under “Advanced”.
        </div>
      ) : (
        <div ref={inSight} className={`${styles.card} ${styles.warn}`} role="status" data-testid="value-lost">
          {fight.state === 'lost' ? 'This frame’s own style overrides this.' : 'Your value is used.'}
          <Small
            icon={fight.state === 'won' ? 'undo' : undefined}
            onClick={() => (fight.state === 'lost' ? api.force() : fight.tag !== undefined && api.undoTo(fight.tag))}
            testId={fight.state === 'lost' ? 'value-force' : 'value-undo'}
          >
            {fight.state === 'lost' ? 'Use my value' : 'Undo'}
          </Small>
        </div>
      );
    if (offer && mine.test(offer.prop)) {
      const uses = offer.users.length + (offer.other?.uses ?? 0);
      if (uses <= offer.els.length) return null;
      const far = offer.other?.uses
        ? ` ${offer.other.uses} of them ${offer.other.uses === 1 ? 'is' : 'are'} on ${offer.other.frames} other ${offer.other.frames === 1 ? 'frame' : 'frames'}.`
        : '';
      return (
        <div ref={inSight} className={`${styles.card} ${styles.info}`} role="status" data-testid="change-all">
          <span>
            {uses} elements use the shared {offer.colour ? 'colour' : 'style'} “{label(offer.name)}”,{' '}
            {many ? 'these' : 'this one'} included.{far}
          </span>
          <span
            onPointerEnter={() => point(offer)}
            onPointerLeave={() => point(null)}
            onFocus={() => point(offer)}
            onBlur={() => point(null)}
          >
            <Small onClick={() => void changeAll()} off={busy ? 'Changing…' : undefined} testId="change-all-button">
              Change all {uses} like this
            </Small>
          </span>
        </div>
      );
    }
    if (changed?.made.last() && mine.test(changed.prop))
      return (
        <div ref={inSight} className={styles.told} role="status" data-testid="changed-all">
          <span>
            “{label(changed.name)}” changed. {changed.uses} elements follow it.
          </span>
          <Small
            icon="undo"
            onClick={() => {
              setChanged(null);
              changed.made.undo();
            }}
          >
            Undo
          </Small>
        </div>
      );
    return null;
  };

  // ---- one field for each thing ----
  const uses = async (name: string) =>
    usersOf(doc, name, COLOUR_PROPS, rules).length + (await elsewhere(name, COLOUR_PROPS)).uses;
  const colour = (
    prop: string,
    name: string | undefined,
    to: (x: HTMLElement, css: string) => Decls = (_, css) => ({ [prop]: css }),
    opts: { none?: string; clear?: boolean; on?: HTMLElement[]; key?: string; of?: (x: HTMLElement) => string[] } = {},
  ) => {
    const on = opts.on ?? els;
    const of = opts.of ?? (() => [prop]);
    const all = new Set(on.flatMap((x) => of(x).map((p) => JSON.stringify(colourAt(x, p, rules, names)))));
    const [seen] = all.size > 1 ? [MIXED] : all;
    return (
      <ColourField
        label={name}
        value={typeof seen === 'string' ? JSON.parse(seen) : seen}
        colours={colours}
        none={opts.none}
        canClear={opts.clear}
        uses={uses}
        open={picking === (opts.key ?? prop)}
        onOpen={(o) => setPicking(o ? (opts.key ?? prop) : null)}
        onShow={(css) =>
          api.show(
            on,
            css === null
              ? null
              : Object.fromEntries(Object.entries(to(el, css)).filter((d): d is [string, string] => !!d[1])),
          )
        }
        onSet={(css) => {
          if (opts.on) return api.look(on, (x) => to(x, css));
          set((x) => to(x, css), /^var\(|^transparent$/.test(css) ? {} : { prop: of(el)[0], next: () => css });
        }}
        onShare={(words, css) =>
          void onShare(words, css).then((made) => {
            if (made) void api.look(on, (x) => to(x, `var(${made})`));
          })
        }
        testId={`props-${opts.key ?? prop}`}
      />
    );
  };
  const number = (
    name: string,
    prop: string,
    opts: {
      least?: number;
      write?: (n: number, x: HTMLElement) => Decls;
      /** The shared style that holds it, with the new number. */
      next?: (n: number) => (was: string) => string;
      onBad?: (w: string | null) => void;
    } = {},
  ) => (
    <NumberField
      key={prop}
      label={name}
      value={common(els, (x) => px(x, prop))}
      least={opts.least ?? 0}
      onBad={opts.onBad}
      onSet={(n, step) =>
        set(opts.write ? (x) => opts.write!(n, x) : { [prop]: `${n}px` }, {
          prop,
          next: opts.next?.(n) ?? (() => `${n}px`),
          step,
        })
      }
      testId={`props-${prop}`}
    />
  );

  const sides = (of: 'margin' | 'padding') => (
    <>
      {[
        ['top', 'right'],
        ['bottom', 'left'],
      ].map((row) => (
        <Pair key={row[0]}>
          {(onBad) => row.map((e) => number(cap(e), `${of}-${e}`, { least: of === 'margin' ? -Infinity : 0, onBad }))}
        </Pair>
      ))}
    </>
  );

  // ---- the groups ----
  const free = common(els, isFree);
  const position = () => (
    <Group name="Position">
      <Pair>
        {(onBad) =>
          (['x', 'y'] as const).map((a) => (
            <NumberField
              key={a}
              label={a.toUpperCase()}
              value={common(els, (x) => spotOf(x)[a])}
              off={free !== true}
              onBad={onBad}
              onSet={(n, step) => set((x) => placeAt(x, { [a]: n }), { step })}
              testId={`props-${a}`}
            />
          ))
        }
      </Pair>
      <Segments
        label="Place"
        hideLabel
        value={free === true ? 'free' : free === false ? 'line' : free}
        choices={[
          { id: 'line', label: 'In line' },
          { id: 'free', label: 'Move freely', keys: 'Shift M' },
        ]}
        onSet={(v) => api.freely(v === 'free')}
      />
      <p className={styles.muted}>
        {free === true
          ? 'It stays near the left, centre or right as the screen gets narrower.'
          : 'Its container places it. Choose “Move freely” to type X and Y.'}
      </p>
      {about(/^(left|top|right|bottom|transform|translate|position)$/)}
    </Group>
  );
  const size = () => (
    <Group name="Size">
      <Pair>
        {(onBad) =>
          (['width', 'height'] as const).map((side) => (
            <NumberField
              key={side}
              label={cap(side)}
              value={common(els, (x) => sizeSeen(x)[side])}
              least={1}
              onBad={onBad}
              onSet={(n, step) => set((x) => sizeOf(x, { [side]: n }), { step })}
              testId={`props-${side}`}
            />
          ))
        }
      </Pair>
      <div className={styles.two}>
        {(['width', 'height'] as const).map((side) => (
          <PickField
            key={side}
            label={`${cap(side)} is`}
            value={common(els, (x) => wayOf(x, side, rules))}
            choices={WAYS}
            onSet={(w) => set((x) => wayTo(x, side, w as Way))}
            testId={`props-${side}-is`}
          />
        ))}
      </div>
      {about(/^(width|height|max-width|max-height|min-width|min-height|flex|align-self|box-sizing)$/)}
    </Group>
  );
  const spacing = () => (
    <Group name="Spacing">
      <span className={styles.strong}>Space around</span>
      {sides('margin')}
      {about(/^margin/)}
    </Group>
  );
  const flow = common(els, (x) => flowOf(x) ?? 'off');
  const layout = (only: 'padding' | 'all' = 'all') => {
    const on = flow !== 'off' && flow !== MIXED;
    const [across, down] = cornerOf(el);
    return (
      <Group name="Auto layout">
        {only === 'all' && (
          <>
            <Switch
              label="Arrange the contents"
              value={flow === MIXED ? MIXED : on}
              onSet={(v) => set((x) => (v ? arrangeOn(x) : { display: 'block' }))}
              testId="props-arrange"
            />
            {on && (
              <>
                {flow !== 'grid' && (
                  <Segments<Flow>
                    label="Direction"
                    value={flow as Flow}
                    choices={[
                      { id: 'column', label: 'Down' },
                      { id: 'row', label: 'Across' },
                      { id: 'wrap', label: 'Wrap' },
                    ]}
                    onSet={(f) => set(flowTo(f))}
                  />
                )}
                <NumberField
                  label="Gap"
                  value={common(els, (x) => px(x, flow === 'column' ? 'row-gap' : 'column-gap'))}
                  least={0}
                  onSet={(n, step) => set({ gap: `${n}px` }, { prop: 'column-gap', next: () => `${n}px`, step })}
                  testId="props-gap"
                />
              </>
            )}
          </>
        )}
        <span className={styles.strong}>Padding</span>
        {sides('padding')}
        {on && only === 'all' && (
          <div className={styles.label}>
            <span>Alignment</span>
            <div
              className={styles.align}
              role="radiogroup"
              aria-label="Alignment"
              onKeyDown={(e) => {
                const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3 }[e.key];
                if (!by) return;
                e.preventDefault();
                e.stopPropagation();
                const at = down * 3 + across + by;
                if (at < 0 || at > 8 || (Math.abs(by) === 1 && Math.floor(at / 3) !== down)) return;
                set((x) => cornerTo(x, at % 3, Math.floor(at / 3)));
                (e.currentTarget.children[at] as HTMLElement).focus();
              }}
            >
              {Array.from({ length: 9 }, (_, i) => {
                const [x, y] = [i % 3, Math.floor(i / 3)];
                const chosen = x === across && y === down;
                return (
                  <button
                    key={i}
                    type="button"
                    role="radio"
                    className={styles.dot}
                    aria-checked={chosen}
                    aria-label={`${['Top', 'Middle', 'Bottom'][y]} ${['left', 'centre', 'right'][x]}`}
                    tabIndex={chosen ? 0 : -1}
                    onClick={() => set((k) => cornerTo(k, x, y))}
                  />
                );
              })}
            </div>
          </div>
        )}
        {about(/^(display|(column-)?gap|padding.*|flex-direction|flex-wrap|justify-content|align-items)$/)}
      </Group>
    );
  };
  const fill = () => (
    <Group name="Fill" forceOpen={picking === 'background-color'}>
      {colour('background-color', undefined, fillTo)}
      {about(/^background/)}
    </Group>
  );
  const edged = common(els, (x) => EDGES.some((e) => px(x, `border-${e}-width`) > 0));
  /** What every side with a border has. */
  const edge = <T extends string | number>(read: (x: HTMLElement, e: string) => T): Shown<T> => {
    const all = new Set(els.flatMap((x) => edgesOf(x).map((e) => read(x, e))));
    return all.size > 1 ? MIXED : [...all][0];
  };
  const border = () => (
    <Group
      name="Border"
      closed={edged === false}
      key={`border-${edged === false}`}
      forceOpen={edged === true}
      end={
        edged === false && (
          <button
            type="button"
            className={shell.mini}
            style={{ width: 22, height: 22 }}
            aria-label="Add a border"
            data-hint="Add a border"
            onClick={() => set({ border: '1px solid #8B938D' })}
            data-testid="props-border-add"
          >
            <ShellIcon name="plus" size={14} />
          </button>
        )
      }
    >
      {colour('border-top-color', 'Colour', (x, css) => borderTo(x, 'color', css), {
        clear: false,
        of: (x) => edgesOf(x).map((e) => `border-${e}-color`),
      })}
      <Pair>
        {(onBad) => (
          <>
            <NumberField
              label="Width"
              value={edge((x, e) => px(x, `border-${e}-width`))}
              least={0}
              onBad={onBad}
              onSet={(n, step) =>
                set(
                  (x) => ({
                    ...borderTo(x, 'width', `${n}px`),
                    ...(edged === false && cssOf(x).borderTopStyle === 'none' ? { 'border-style': 'solid' } : {}),
                  }),
                  { step },
                )
              }
              testId="props-border-width"
            />
            <PickField
              label="Style"
              value={edge((x, e) => cssOf(x).getPropertyValue(`border-${e}-style`))}
              choices={[
                ...STYLES,
                ...(edged ? [] : [{ id: 'none', label: 'None' }]),
                // the border a browser gives a field or a button by itself
                ...['inset', 'outset', 'double', 'groove', 'ridge'].flatMap((id) =>
                  els.some((x) => edgesOf(x).some((e) => cssOf(x).getPropertyValue(`border-${e}-style`) === id))
                    ? [{ id, label: cap(id) }]
                    : [],
                ),
              ]}
              onSet={(v) => set((x) => borderTo(x, 'style', v))}
              testId="props-border-style"
            />
          </>
        )}
      </Pair>
      {about(/^border(-(top|right|bottom|left))?(-(width|style|color))?$/)}
    </Group>
  );
  const radius = (x: HTMLElement, c: string) => {
    const v = cssOf(x).getPropertyValue(`border-${c}-radius`);
    const n = parseFloat(v) || 0;
    return Math.round(v.includes('%') ? (n / 100) * Math.min(x.offsetWidth, x.offsetHeight) : n);
  };
  const even = els.every((x) => new Set(CORNERS.map(([c]) => radius(x, c))).size === 1);
  const rounded = () => {
    const each = corners || !even;
    const cornerField = ([c, name]: (typeof CORNERS)[number], onBad: (w: string | null) => void) => (
      <NumberField
        key={c}
        label={name}
        value={common(els, (x) => radius(x, c))}
        least={0}
        onBad={onBad}
        onSet={(n, step) => set({ [`border-${c}-radius`]: `${n}px` }, { step })}
        testId={`props-radius-${c}`}
      />
    );
    return (
      <Group name="Corner radius">
        <Pair>
          {(onBad) => (
            <>
              <NumberField
                label="All corners"
                value={even ? common(els, (x) => radius(x, 'top-left')) : MIXED}
                least={0}
                onBad={onBad}
                onSet={(n, step) =>
                  set(
                    (x) => ({
                      // a corner set by itself would win over the one for all
                      ...Object.fromEntries(
                        CORNERS.flatMap(([c]) =>
                          x.style.getPropertyValue('border-radius') || !x.style.getPropertyValue(`border-${c}-radius`)
                            ? []
                            : [[`border-${c}-radius`, null]],
                        ),
                      ),
                      'border-radius': `${n}px`,
                    }),
                    { prop: 'border-top-left-radius', next: () => `${n}px`, step },
                  )
                }
                testId="props-radius"
              />
              <Small onClick={() => setCorners(!each)} testId="props-each-corner">
                Each corner
              </Small>
            </>
          )}
        </Pair>
        {each && (
          <>
            <Pair>{(onBad) => CORNERS.slice(0, 2).map((c) => cornerField(c, onBad))}</Pair>
            <Pair>{(onBad) => CORNERS.slice(2).map((c) => cornerField(c, onBad))}</Pair>
          </>
        )}
        {about(/radius$/)}
      </Group>
    );
  };
  const shadow = () => {
    const shared = tokens
      .filter((t) => t.group === 'shadow')
      .map((t) => ({ id: `var(${t.name})`, label: tokenLabel(t) }));
    const value = common(els, (x) => {
      const name = sharedIn(originOf(x, 'box-shadow', rules)?.value);
      return name && names.has(name) ? `var(${name})` : shadowOf(x);
    });
    return (
      <Group name="Shadow">
        <PickField
          label="Shadow"
          hideLabel
          value={value}
          choices={[...SHADOWS, ...shared, ...(value === 'other' ? [{ id: 'other', label: 'Its own' }] : [])]}
          onSet={(v) => v !== 'other' && set({ 'box-shadow': v })}
          testId="props-shadow"
        />
        {about(/^box-shadow$/)}
      </Group>
    );
  };

  const styleTokens = tokens.filter((t) => t.group === 'typography');
  const words = () => {
    const sized = (t: DesignToken) => !!readTextStyle(t.value).size || readTextStyle(t.value).raw !== undefined;
    const styleOf = (x: HTMLElement) => {
      const name =
        sharedIn(originOf(x, 'font-size', rules)?.value) ?? sharedIn(originOf(x, 'font-family', rules)?.value);
      return name && styleTokens.some((t) => t.name === name) ? name : '';
    };
    const plainFont = (x: HTMLElement) => {
      const css = cssOf(x);
      return {
        font: null,
        'font-family': css.fontFamily,
        'font-size': css.fontSize,
        'font-weight': css.fontWeight,
        'line-height': css.lineHeight,
      };
    };
    const seen = [...new Set(els.map((x) => cssOf(x).fontFamily))];
    const fonts = [
      ...seen,
      ...styleTokens.map((t) => readTextStyle(t.value).font),
      cssOf(doc.body).fontFamily,
      ...FONTS.map((f) => (/^system/.test(f) ? 'system-ui, sans-serif' : `"${f}", sans-serif`)),
    ].filter((f, i, all) => f && !/var\(/.test(f) && all.findIndex((o) => firstFont(o) === firstFont(f)) === i);
    /** A part of the text style that is changed for everything that uses it. */
    const part = (p: Partial<TextStyle>) => (was: string) => writeTextStyle({ ...readTextStyle(was), ...p });
    /** A shared size alone is a length; a text style has the size as one of its parts. */
    const sizeIn = (n: number) => (was: string) =>
      /^[\d.]+[a-z%]*$/i.test(was.trim()) ? `${n}px` : part({ size: String(n) })(was);
    const ratio = (x: HTMLElement) => {
      const css = cssOf(x);
      return css.lineHeight === 'normal'
        ? 0
        : Math.round((parseFloat(css.lineHeight) / parseFloat(css.fontSize)) * 100) / 100;
    };
    const line = common(els, ratio);
    return (
      <Group name="Text">
        {!!styleTokens.length && (
          <PickField
            label="Text style"
            value={common(els, styleOf)}
            choices={[{ id: '', label: 'None' }, ...styleTokens.map((t) => ({ id: t.name, label: tokenLabel(t) }))]}
            onSet={(v) => {
              const t = styleTokens.find((x) => x.name === v);
              if (!t) return set(plainFont);
              if (!sized(t)) return set({ 'font-family': `var(${v})` });
              set({
                'font-family': null,
                'font-size': null,
                'font-weight': null,
                'line-height': null,
                font: `var(${v})`,
              });
            }}
            testId="props-text-style"
          />
        )}
        <PickField
          label="Font"
          value={common(els, (x) => firstFont(cssOf(x).fontFamily))}
          choices={fonts.map((f) => ({ id: firstFont(f), label: firstFont(f) }))}
          onSet={(v) => {
            const f = fonts.find((x) => firstFont(x) === v) ?? v;
            set({ 'font-family': f }, { prop: 'font-family', next: part({ font: f }) });
          }}
          testId="props-font"
        />
        <Pair>
          {(onBad) => (
            <>
              {number('Size', 'font-size', {
                least: 1,
                onBad,
                write: (n) => ({ 'font-size': `${n}px` }),
                next: (n) => sizeIn(n),
              })}
              <PickField
                label="Weight"
                value={common(els, (x) => cssOf(x).fontWeight)}
                choices={WEIGHT_CHOICES}
                onSet={(v) => set({ 'font-weight': v }, { prop: 'font-weight', next: part({ weight: v }) })}
                testId="props-font-weight"
              />
            </>
          )}
        </Pair>
        <Pair>
          {(onBad) => (
            <>
              <NumberField
                label="Line height"
                value={line === 0 ? null : line}
                empty="Auto"
                least={0.5}
                by={0.1}
                bad="Type a number, such as 1.4."
                onBad={onBad}
                onSet={(n, step) =>
                  set({ 'line-height': String(n) }, { prop: 'line-height', next: part({ line: String(n) }), step })
                }
                testId="props-line-height"
              />
              <NumberField
                label="Letter spacing"
                value={common(els, (x) => px(x, 'letter-spacing'))}
                by={0.1}
                onBad={onBad}
                onSet={(n, step) => set({ 'letter-spacing': `${n}px` }, { step })}
                testId="props-letter-spacing"
              />
            </>
          )}
        </Pair>
        {colour('color', 'Colour', undefined, { clear: false })}
        <Segments
          label="Align"
          value={common(els, (x) => {
            const a = cssOf(x).textAlign;
            return /center/.test(a) ? 'center' : /right|end/.test(a) ? 'right' : 'left';
          })}
          choices={[
            { id: 'left', label: 'Align left', icon: 'alignLeft' },
            { id: 'center', label: 'Align centre', icon: 'alignCentre' },
            { id: 'right', label: 'Align right', icon: 'alignRight' },
          ]}
          onSet={(v) => set({ 'text-align': v })}
        />
        {about(/^(font.*|line-height|letter-spacing|color|text-align)$/)}
      </Group>
    );
  };

  const TAGS = ['div', 'section', 'header', 'footer', 'nav', 'main', 'article', 'aside', 'form'];
  const WORD_TAGS = ['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'span', 'div'];
  const advanced = () => {
    const tags = kind === 'container' ? TAGS : kind === 'text' ? WORD_TAGS : [];
    return (
      <Group name="Advanced" closed>
        {!many && kind !== 'frame' && (
          <>
            <WordsField
              label="Element name in the code"
              value={el.id}
              check={(w) =>
                /\s/.test(w.trim())
                  ? 'Use a name without spaces.'
                  : w.trim() && doc.getElementById(w.trim()) && w.trim() !== el.id
                    ? 'Another element has that name.'
                    : null
              }
              onSet={(w) =>
                api.write(
                  els,
                  ([x]) =>
                    (s) =>
                      setAttribute(s, idOf(x), 'id', w.trim() || null),
                )
              }
              testId="props-id"
            />
            <PickField
              label="Kind of element"
              value={el.localName}
              choices={(tags.includes(el.localName) ? tags : [el.localName]).map((id) => ({ id, label: id }))}
              onSet={(t) => {
                let id = -1;
                api.write(
                  els,
                  ([x]) => {
                    id = idOf(x);
                    return retag([x], t);
                  },
                  undefined,
                  // the new one stands where the old one stood, under its number
                  () => api.select([...doc.querySelectorAll(`[data-kb-id="${id}"]`)]),
                );
              }}
              off={!tags.includes(el.localName)}
              testId="props-tag"
            />
          </>
        )}
        {!many && (
          <WordsField
            label="Extra style rules"
            value={[...extraOf(el)].map(([p, v]) => `${p}: ${v}`).join('; ')}
            check={(w) => (extraTo(el, w) ? null : 'Type a rule such as letter-spacing: 0.02em.')}
            onSet={(w) => set((x) => extraTo(x, w) ?? {})}
            testId="props-extra"
          />
        )}
        <Small icon="frame" onClick={onCode} testId="props-code">
          Open code view
        </Small>
      </Group>
    );
  };

  // ---- what only one kind has ----
  const attr = (name: string, value: string | null, step?: OneStep, on: HTMLElement = el) =>
    api.write(
      [on],
      ([x]) =>
        (s) =>
          setAttribute(s, idOf(x), name, value),
      step,
    );
  const iconColour = () => {
    const { on, prop } = paintOf(el);
    return colour(prop, 'Colour', undefined, {
      clear: false,
      ...(on[0] === el ? {} : { on: on as HTMLElement[] }),
      key: 'icon-colour',
    });
  };
  /** Words are used letter by letter, or all at once when a question comes first: it takes the keyboard. */
  const asYouType = (on: Element) => !api.asks([on]);
  const wordsField = (name: string, on: HTMLElement = el) => {
    if (on.localName === 'input')
      return (
        <WordsField
          label={name}
          value={on.getAttribute('value') ?? ''}
          live={asYouType(on)}
          onSet={(w, step) => attr('value', w, step, on)}
          testId="props-words"
        />
      );
    const held = typing.current && lastRun.current?.on === on ? lastRun.current : null;
    const run = held ? null : wordsIn(on);
    // emptied words leave no run behind: the field stays, and what is typed next goes where they were
    if (run)
      lastRun.current = {
        on,
        at: [on, ...Array.from(on.querySelectorAll<HTMLElement>('*'))].indexOf(run.el),
        child: run.child,
        place: run.node ? elementsBefore(run.node) : 0,
        room: [/^\s*/.exec(run.node?.data ?? '')![0], /\S(\s*)$/.exec(run.node?.data ?? '')?.[1] ?? ''],
      };
    else if (lastRun.current?.on !== on)
      lastRun.current = {
        on,
        at: 0,
        // a line break after the last element is a run already: the words take its place
        child: on.children.length
          ? Array.from(on.childNodes).filter((n) => n.nodeType === 3 && n !== on.lastChild).length
          : null,
        place: on.children.length,
        room: ['', ''],
      };
    const { at, child, place, room } = lastRun.current!;
    const texts = held
      ? Array.from((at ? on.querySelectorAll('*')[at - 1] : on)?.childNodes ?? []).filter((n) => n.nodeType === 3)
      : [];
    const there = texts[child ?? 0];
    const words = held ? there && elementsBefore(there) === place && there.nodeValue : run?.node?.data;
    return (
      <div className={styles.words} onFocus={() => (typing.current = true)} onBlur={() => (typing.current = false)}>
        <WordsField
          label={name}
          value={(words || '').replace(/\s+/g, ' ').trim()}
          live={asYouType(on)}
          onSet={(w, step) =>
            api.write(
              [on],
              ([x]) =>
                (s) =>
                  putWords(
                    s,
                    idOf(at ? x.querySelectorAll('*')[at - 1] : x),
                    w.trim() && room[0] + w.trim() + room[1],
                    child,
                    place,
                  ),
              step,
            )
          }
          testId="props-words"
        />
      </div>
    );
  };
  const box = el as HTMLInputElement;
  const labelField = () => {
    const own = box.labels?.[0];
    if (own && !own.contains(el)) return wordsField('Label', own);
    return (
      <WordsField
        label="Label"
        value={el.getAttribute('aria-label') ?? ''}
        live={asYouType(el)}
        onSet={(w, step) => attr('aria-label', w || null, step)}
        testId="props-label"
      />
    );
  };
  const hint = () => (
    <WordsField
      label="Hint inside the box"
      value={el.getAttribute('placeholder') ?? ''}
      live={asYouType(el)}
      onSet={(w, step) => attr('placeholder', w || null, step)}
      testId="props-hint"
    />
  );
  const must = (name: string, on: HTMLElement = el) => (
    <Switch
      label={name}
      value={on.hasAttribute('required')}
      onSet={(v) => attr('required', v ? '' : null, undefined, on)}
      testId="props-required"
    />
  );

  const what = many ? { name: 'Several', icon: 'group' as const } : kindWords(el);
  const when = links && !many && kind !== 'frame' && (
    <LinkSection el={el} boardId={view.boardId} api={api} links={links} />
  );
  const inner = (): ReactNode => {
    switch (kind) {
      case 'frame':
        return (
          <>
            {layout()}
            {fill()}
            {words()}
          </>
        );
      case 'several':
        return (
          <>
            <Group name="Arrange">
              <Segments
                label="Align left, centre, right"
                value={null}
                choices={[
                  { id: 'left', label: 'Align left', icon: 'alignLeft', keys: 'Alt A' },
                  { id: 'centre', label: 'Align centre', icon: 'alignCentre', keys: 'Alt H' },
                  { id: 'right', label: 'Align right', icon: 'alignRight', keys: 'Alt D' },
                ]}
                onSet={(s) => api.align(s)}
              />
              <Segments
                label="Align up and down"
                value={null}
                choices={[
                  { id: 'top', label: 'Top' },
                  { id: 'middle', label: 'Middle' },
                  { id: 'bottom', label: 'Bottom' },
                ]}
                onSet={(s) => api.align(s)}
              />
              <div className={styles.label}>
                <span>Make the gaps equal</span>
                <div className={styles.two}>
                  <Small icon="gaps" off={api.why('gaps')} onClick={() => api.gaps(true)}>
                    Space across
                  </Small>
                  <Small icon="gaps" off={api.why('gaps')} onClick={() => api.gaps(false)}>
                    Space down
                  </Small>
                </div>
              </div>
              <div className={styles.two}>
                <Small icon="group" off={api.why('group')} onClick={() => api.group()}>
                  Group
                </Small>
                <Small icon="copy" onClick={() => api.duplicate()}>
                  Duplicate
                </Small>
              </div>
            </Group>
            {position()}
            {size()}
            {spacing()}
            {fill()}
            {border()}
            {rounded()}
            {els.some((x) => !/^(image|icon|line)$/.test(kindOf(x))) && words()}
          </>
        );
      case 'text':
        return (
          <>
            {/^(td|th)$/.test(el.localName) && <TablePart table={el.closest('table')!} cell={el} api={api} />}
            {!/^(td|th)$/.test(el.localName) && position()}
            {size()}
            {!/^(td|th)$/.test(el.localName) && spacing()}
            {fill()}
            {border()}
            {rounded()}
            {shadow()}
            {words()}
          </>
        );
      case 'button':
        return (
          <>
            {wordsField('Words')}
            {when}
            {position()}
            {size()}
            {layout(el.localName === 'input' ? 'padding' : 'all')}
            {spacing()}
            {fill()}
            {border()}
            {rounded()}
            {shadow()}
            {words()}
          </>
        );
      case 'link': {
        const to = el.getAttribute('href') ?? '';
        return (
          <>
            {wordsField('Words')}
            {when}
            {linkOf(el) && !WEB.test(to) ? (
              <p className={styles.muted}>A link goes to one place; choose “Do nothing” to type an address again.</p>
            ) : (
              <WordsField
                label="Web address"
                value={to === '#' ? '' : to}
                empty="https://"
                check={(w) =>
                  !w.trim() ||
                  /^(https?:\/\/[^\s/.]+\.[^\s]+|https?:\/\/localhost\S*|mailto:\S+@\S+|tel:[+\d\s()-]+)$/i.test(
                    w.trim(),
                  )
                    ? null
                    : 'Type a web address, such as https://example.com.'
                }
                after="Opens in Present."
                onSet={(w) => attr('href', w.trim() || '#')}
                testId="props-href"
              />
            )}
            {position()}
            {size()}
            {spacing()}
            {words()}
          </>
        );
      }
      case 'icon':
        return (
          <>
            <IconPart svg={el} api={api} />
            <NumberField
              label="Size"
              value={Math.round(px(el, 'width')) || sizeSeen(el).width}
              least={1}
              onSet={(n, step) => set({ width: `${n}px`, height: `${n}px` }, { step })}
              testId="props-icon-size"
            />
            {iconColour()}
            {about(/^(stroke|fill|color|width|height)$/)}
            <WordsField
              label="Description (read aloud)"
              value={el.getAttribute('aria-label') ?? ''}
              onSet={(w) => attr('aria-label', w.trim() || null)}
              testId="props-alt"
            />
            {position()}
            {spacing()}
          </>
        );
      case 'image':
        return (
          <>
            <PicturePart el={el} api={api} />
            <WordsField
              label="Description (read aloud)"
              value={el.getAttribute('alt') ?? ''}
              onSet={(w) => attr('alt', w.trim())}
              testId="props-alt"
            />
            <PickField
              label="Fit"
              value={cssOf(el).objectFit}
              choices={[
                { id: 'cover', label: 'Cover' },
                { id: 'contain', label: 'Contain' },
                { id: 'fill', label: 'Stretch' },
              ]}
              onSet={(v) => set({ 'object-fit': v })}
              testId="props-fit"
            />
            {about(/^object-fit$/)}
            {position()}
            {size()}
            {spacing()}
            {border()}
            {rounded()}
            {shadow()}
          </>
        );
      case 'input':
        return (
          <>
            {labelField()}
            {hint()}
            <PickField
              label="Kind of answer"
              value={(el.getAttribute('type') ?? 'text').toLowerCase()}
              choices={[
                { id: 'text', label: 'Text' },
                { id: 'email', label: 'Email' },
                { id: 'password', label: 'Password' },
                { id: 'number', label: 'Number' },
                { id: 'tel', label: 'Phone' },
                { id: 'url', label: 'Web address' },
                { id: 'date', label: 'Date' },
                { id: 'search', label: 'Search' },
              ]}
              onSet={(v) => attr('type', v)}
              testId="props-type"
            />
            {must('Must be filled in')}
            {position()}
            {size()}
            {layout('padding')}
            {spacing()}
            {fill()}
            {border()}
            {rounded()}
            {words()}
          </>
        );
      case 'textarea': {
        const css = cssOf(el);
        const high = parseFloat(css.lineHeight) || parseFloat(css.fontSize) * 1.2;
        const inside = el.clientHeight - parseFloat(css.paddingTop) - parseFloat(css.paddingBottom);
        return (
          <>
            {labelField()}
            {hint()}
            <NumberField
              label="Lines shown"
              value={Math.max(1, Math.round(inside / high))}
              least={2}
              most={20}
              onSet={(n, step) => {
                const px = `${Math.ceil(n * high + el.offsetHeight - inside)}px`;
                api.write(
                  [el],
                  ([x]) =>
                    (s) =>
                      together(s, [(y) => setAttribute(y, idOf(x), 'rows', String(n))]),
                  step,
                  ([x]) =>
                    x &&
                    api.look([x], { height: css.boxSizing === 'border-box' ? px : `${Math.ceil(n * high)}px` }, step),
                );
              }}
              testId="props-rows"
            />
            {must('Must be filled in')}
            {position()}
            {size()}
            {layout('padding')}
            {spacing()}
            {fill()}
            {border()}
            {rounded()}
            {words()}
          </>
        );
      }
      case 'checkbox': {
        const tick = el.localName === 'input' ? el : el.querySelector<HTMLElement>('input')!;
        return (
          <>
            {el !== tick && wordsField('Words')}
            {when}
            <Switch
              label="Ticked at start"
              value={tick.hasAttribute('checked')}
              onSet={(v) => attr('checked', v ? '' : null, undefined, tick)}
              testId="props-checked"
            />
            {must('Must be ticked', tick)}
            {position()}
            {size()}
            {spacing()}
            {colour('accent-color', 'Tick colour', undefined, { on: [tick], clear: false })}
            {words()}
          </>
        );
      }
      case 'select':
        return (
          <>
            {labelField()}
            <ItemsPart box={el} kind="choices" api={api} />
            {position()}
            {size()}
            {layout('padding')}
            {spacing()}
            {fill()}
            {border()}
            {rounded()}
          </>
        );
      case 'list':
        return (
          <>
            <ItemsPart box={el} kind="items" api={api} />
            <Segments
              label="Markers"
              value={
                cssOf(el).listStyleType === 'none'
                  ? 'none'
                  : /decimal|latin|roman|alpha/.test(cssOf(el).listStyleType)
                    ? 'decimal'
                    : 'disc'
              }
              choices={[
                { id: 'disc', label: 'Dots' },
                { id: 'decimal', label: 'Numbers' },
                { id: 'none', label: 'None' },
              ]}
              onSet={(v) => set({ 'list-style-type': v })}
            />
            {about(/^list-style/)}
            {position()}
            {size()}
            {spacing()}
            {words()}
          </>
        );
      case 'table':
        return (
          <>
            <TablePart table={el} cell={null} api={api} />
            {position()}
            {size()}
            {spacing()}
            {fill()}
            {border()}
            {rounded()}
            {words()}
          </>
        );
      case 'line':
        return (
          <>
            <Group name="Line">
              <LinePart
                el={el}
                set={set}
                colour={(prop) => colour(prop, 'Colour', undefined, { clear: false, key: 'line' })}
              />
            </Group>
            {about(/^(background.*|border.*|width|height)$/)}
            {position()}
            {spacing()}
          </>
        );
      case 'rectangle':
      case 'ellipse':
        return (
          <>
            {position()}
            {size()}
            {spacing()}
            {fill()}
            {border()}
            {kind === 'rectangle' && rounded()}
            {shadow()}
          </>
        );
      default:
        return (
          <>
            {position()}
            {size()}
            {spacing()}
            {layout()}
            {fill()}
            {border()}
            {rounded()}
            {shadow()}
          </>
        );
    }
  };
  return (
    <div className={styles.panel} data-testid="props-element" data-kind={kind}>
      {kind !== 'frame' && (
        <div className={styles.head}>
          <ShellIcon name={what.icon} />
          <strong data-testid="props-name">{many ? `${els.length} elements` : layerName(el)}</strong>
          <span className={styles.muted}>{what.name === 'Picture' ? 'Image' : what.name}</span>
        </div>
      )}
      {!['button', 'link', 'checkbox'].includes(kind) && when}
      {inner()}
      {advanced()}
    </div>
  );
}
