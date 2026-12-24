/** The Properties tab for what stands on the plane: a frame, a note, an arrow or a label. */
import type { ReactNode } from 'react';
import type { CanvasArrow, CanvasBoard, CanvasLabel, CanvasNote, NoteColor } from '../../../api/canvases';
import { NOTE_BG } from '../CanvasStatic';
import { ShellIcon, type ShellIconName } from '../shell/ShellIcon';
import { SIZES } from '../shell/menus';
import { kindOf } from '../shell/names';
import type { OneStep } from '../edit/parts';
import { Group, NumberField, Pair, PickField, Segments, Small, WordsField } from './Fields';
import styles from './Props.module.css';

function Head({ icon, name, kind }: { icon: ShellIconName; name: string; kind: string }) {
  return (
    <div className={styles.head}>
      <ShellIcon name={icon} />
      <strong data-testid="props-name">{name}</strong>
      <span className={styles.muted}>{kind}</span>
    </div>
  );
}

type Place = { x: number; y: number };
const position = (at: Place, set: (part: Partial<Place>, step: OneStep) => void) => (
  <Group name="Position">
    <Pair>
      {(onBad) =>
        (['x', 'y'] as const).map((a) => (
          <NumberField
            key={a}
            label={a.toUpperCase()}
            value={Math.round(at[a])}
            onBad={onBad}
            onSet={(n, step) => set({ [a]: Math.round(n) }, step)}
            testId={`props-${a}`}
          />
        ))
      }
    </Pair>
  </Group>
);

export interface FrameActions {
  rename: (name: string) => void;
  /** Several changes with one `step` are one undo step. */
  patch: (part: Partial<Pick<CanvasBoard, 'x' | 'y' | 'w' | 'h'>>, step?: OneStep) => void;
  fit: () => void;
  customSize: () => void;
  earlier: () => void;
  replace: () => void;
  /** Open the Sketch or the Diagram the frame shows. */
  openSource: () => void;
  /** Go into the frame, whose groups are then the page's own. */
  enter?: () => void;
  code?: () => void;
}

/** A frame. `children` are the groups of its page while it is open. */
export function FramePanel({
  board: b,
  least,
  most,
  actions: a,
  children,
  picture,
}: {
  board: CanvasBoard;
  least: { w: number; h: number };
  most: number;
  actions: FrameActions;
  children?: ReactNode;
  /** What a frame that is not a page looks like. */
  picture?: ReactNode;
}) {
  const page = b.kind === 'html' || b.kind === 'empty';
  const kind = kindOf(b);
  const size = SIZES.find((s) => s.w === Math.round(b.w) && s.h === Math.round(b.h));
  return (
    <div className={styles.panel} data-testid="props-frame">
      <Head icon={page ? 'frame' : kind.icon} name={b.name} kind={page ? 'Frame' : kind.name} />
      <WordsField
        key={b.id}
        label="Name"
        value={b.name}
        check={(w) => (w.trim() ? null : 'Type a name.')}
        onSet={(w) => a.rename(w.trim())}
        testId="props-frame-name"
      />
      {!page && (
        <>
          {picture && <div className={styles.preview}>{picture}</div>}
          {b.kind === 'image' ? (
            <Small icon="upload" onClick={a.replace}>
              Replace content…
            </Small>
          ) : (
            <>
              <Small icon={kind.icon} onClick={a.openSource}>
                Open {kind.name}
              </Small>
              <p className={styles.muted}>The frame shows the latest version of the {kind.name}. Change it there.</p>
            </>
          )}
        </>
      )}
      {position(b, a.patch)}
      <Group name="Size">
        <PickField
          label="Screen size"
          value={size?.label ?? 'custom'}
          choices={[
            ...SIZES.map((s) => ({ id: s.label, label: `${s.label} · ${s.w} × ${s.h}` })),
            { id: 'custom', label: 'Custom…' },
          ]}
          onSet={(v) => {
            const s = SIZES.find((x) => x.label === v);
            if (s) a.patch({ w: s.w, h: s.h });
            else a.customSize();
          }}
          testId="props-screen-size"
        />
        <Pair>
          {(onBad) =>
            (['w', 'h'] as const).map((side) => (
              <NumberField
                key={side}
                label={side === 'w' ? 'Width' : 'Height'}
                value={Math.round(b[side])}
                least={least[side]}
                most={most}
                bad="Type a number, such as 390."
                onBad={onBad}
                onSet={(n, step) => a.patch({ [side]: Math.round(n) }, step)}
                testId={`props-frame-${side}`}
              />
            ))
          }
        </Pair>
        {page && (
          <Small onClick={a.fit} testId="props-fit-height">
            Fit height to content
          </Small>
        )}
      </Group>
      {children}
      {!children && a.enter && (
        // the groups of the page itself open with the frame
        <>
          {['Auto layout', 'Fill', 'Text'].map((name) => (
            <Group key={name} name={name} onHead={a.enter} />
          ))}
        </>
      )}
      {page && (
        <Group name="Frame">
          <Small icon="history" onClick={a.earlier}>
            Earlier versions of this frame
          </Small>
          <Small icon="upload" onClick={a.replace}>
            Replace content…
          </Small>
        </Group>
      )}
      {!children && a.code && (
        <Group name="Advanced" closed>
          <Small icon="frame" onClick={a.code}>
            Open code view
          </Small>
        </Group>
      )}
    </div>
  );
}

/** A note on the plane. */
export function NotePanel({
  note: n,
  onPatch,
  onDelete,
}: {
  note: CanvasNote;
  onPatch: (part: Partial<CanvasNote>, step?: OneStep) => void;
  onDelete: () => void;
}) {
  return (
    <div className={styles.panel} data-testid="props-note">
      <Head icon="note" name="Note" kind="On the plane" />
      <WordsField
        key={n.id}
        label="Words"
        value={n.text}
        live
        many
        onSet={(text, step) => onPatch({ text }, step)}
        testId="props-note-words"
      />
      <div className={styles.label}>
        <span>Colour</span>
        <div className={styles.swatches}>
          {(Object.keys(NOTE_BG) as NoteColor[]).map((c) => (
            <button
              key={c}
              type="button"
              className={styles.shared}
              style={{ background: NOTE_BG[c] }}
              aria-label={c[0].toUpperCase() + c.slice(1)}
              aria-pressed={n.color === c}
              data-hint={c[0].toUpperCase() + c.slice(1)}
              onClick={() => onPatch({ color: c })}
            />
          ))}
        </div>
      </div>
      {position(n, onPatch)}
      <Group name="Size">
        <Pair>
          {(onBad) =>
            (['w', 'h'] as const).map((side) => (
              <NumberField
                key={side}
                label={side === 'w' ? 'Width' : 'Height'}
                value={Math.round(n[side])}
                least={side === 'w' ? 80 : 40}
                most={2000}
                onBad={onBad}
                onSet={(v, step) => onPatch({ [side]: Math.round(v) }, step)}
              />
            ))
          }
        </Pair>
      </Group>
      {n.by && !/^(U|user)$/.test(n.by) && <p className={styles.muted}>Written by {n.by}.</p>}
      <Small icon="trash" onClick={onDelete} testId="props-note-delete">
        Delete note
      </Small>
    </div>
  );
}

/** An arrow between two things on the plane. */
export function ArrowPanel({
  arrow: a,
  nameOf,
  onPatch,
  onDelete,
}: {
  arrow: CanvasArrow;
  nameOf: (id: string) => string;
  onPatch: (part: Partial<CanvasArrow>, step?: OneStep) => void;
  onDelete: () => void;
}) {
  const end = (label: string, id: string) => (
    <div className={styles.label}>
      <span>{label}</span>
      <div className={styles.field} aria-disabled="true">
        <span className={styles.grow}>{nameOf(id)}</span>
      </div>
    </div>
  );
  return (
    <div className={styles.panel} data-testid="props-arrow">
      <Head icon="arrow" name="Arrow" kind="On the plane" />
      <WordsField
        key={a.id}
        label="Words on the arrow"
        value={a.label}
        live
        onSet={(label, step) => onPatch({ label }, step)}
        testId="props-arrow-words"
      />
      {end('From', a.from)}
      {end('To', a.to)}
      <p className={styles.muted}>To change an end, delete the arrow and draw it again.</p>
      <Small icon="trash" onClick={onDelete} testId="props-arrow-delete">
        Delete arrow
      </Small>
    </div>
  );
}

/** The sizes a label comes in. */
export const LABEL_SIZES = [
  { id: 's', label: 'Small', size: 16 },
  { id: 'm', label: 'Medium', size: 24 },
  { id: 'l', label: 'Large', size: 40 },
] as const;

/** A label on the plane. */
export function LabelPanel({
  label: l,
  onPatch,
  onDelete,
}: {
  label: CanvasLabel;
  onPatch: (part: Partial<CanvasLabel>, step?: OneStep) => void;
  onDelete: () => void;
}) {
  return (
    <div className={styles.panel} data-testid="props-label-item">
      <Head icon="text" name="Label" kind="On the plane" />
      <WordsField
        key={l.id}
        label="Words"
        value={l.text}
        live
        onSet={(text, step) => onPatch({ text }, step)}
        testId="props-label-words"
      />
      <Segments
        label="Size"
        value={LABEL_SIZES.find((s) => s.size === l.size)?.id ?? null}
        choices={LABEL_SIZES.map((s) => ({ id: s.id, label: s.label }))}
        onSet={(id) => onPatch({ size: LABEL_SIZES.find((s) => s.id === id)!.size })}
      />
      {position(l, onPatch)}
      <Small icon="trash" onClick={onDelete} testId="props-label-delete">
        Delete label
      </Small>
    </div>
  );
}
