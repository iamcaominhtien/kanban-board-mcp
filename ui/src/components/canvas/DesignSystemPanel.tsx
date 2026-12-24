import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  useBrowseCanvases,
  useDesignSystem,
  type CanvasDesignSystem,
  type DesignComponent,
  type DesignToken,
} from '../../api/canvases';
import { FieldDialog } from './shell/FieldDialog';
import { SayContext } from './shell/notify';
import { ComponentPreview } from './props/ComponentPreview';
import { keepMine, ownPart, sameLibrary } from './props/library';
import { isMadeHere } from './edit/components';
import type { Copies, LibraryApi } from './props/useLibrary';
import type { Library } from './edit/history';
import { ShellIcon } from './shell/ShellIcon';
import { menuAt, type Entries, type MenuAt } from './shell/PopMenu';
import {
  WEIGHT_CHOICES,
  isLine,
  isSize,
  readTextStyle,
  sayTextStyle,
  writeTextStyle,
  type TextStyle,
} from './textStyle';
import comments from './shell/Comments.module.css';
import own from './shell/Styles.module.css';
import styles from './shell/Shell.module.css';

interface Props {
  canvasId: string;
  projectId?: string | null;
  canEdit: boolean;
  /** Whether a "Design System" showcase page with frames already exists on this canvas. */
  hasSpecPage?: boolean;
  /** Jump to (or create) the dedicated "Design System" showcase page with Colors, Typography & Components frames. */
  onOpenSpecPage?: () => void | Promise<void>;
  /** Broadcast live token CSS variable overrides to all mounted board iframes. */
  onLiveTokens?: (tokens: Record<string, string>) => void;
  /** Called after saving Design System to server (`needsReload` is true only when CSS/components/master link changed). */
  onSaved?: (ds: CanvasDesignSystem, needsReload: boolean) => void;
  onMenu: (at: MenuAt, entries: Entries, label: string, testId: string) => void;
  /** Saves every change, on the revision it was made on. */
  library: LibraryApi;
  /** What is selected in the open frame; `null` when no frame is open or nothing in it is selected. */
  selection: Picked | null;
  /** How many copies each component has, by its tag. */
  copies: Map<string, Copies>;
  onSaveAsComponent: () => void;
  /** Whether a frame is open or selected, for a component to go into. */
  canInsert: boolean;
  onInsert: (tag: string) => void;
  /** A component's card is dragged to a place on the screen. */
  onDrag: (tag: string, at: { clientX: number; clientY: number } | null) => void;
  /** It is let go there, or not at all (`null`). */
  onDrop: (tag: string, at: { clientX: number; clientY: number } | null) => void;
  onUpdateCopies: (tag: string) => void;
}

/** The selection, as far as components need to know it. */
export interface Picked {
  count: number;
  /** What the first selected part is called. */
  name: string;
  /** The component it is a copy of. */
  copyOf: string | null;
}

const GROUPS = ['color', 'typography', 'radius', 'spacing', 'shadow', 'other'] as const;

function isHexColor(v: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(v.trim());
}

function toTokenMap(tokens: DesignToken[]): Record<string, string> {
  const map: Record<string, string> = {};
  for (const t of tokens) {
    if (t.name.startsWith('--')) map[t.name] = t.value;
  }
  return map;
}

/** The name a person reads: the style's own, or its name in the code without the marks. */
/** A style nobody has named is called by its kind and number, not by its name in the code. */
const nameOf = (t: DesignToken) =>
  t.label ||
  t.name
    .replace(/^--color-token-/, 'Colour ')
    .replace(/^--color-|^--/, '')
    .replace(/-/g, ' ');
const isColour = (t: DesignToken) => t.group === 'color' || isHexColor(t.value);

/**
 * Shared styles: the colours, text styles and components every frame of the canvas uses. Their names in the code, the
 * shared style rules and the code of a component are under "Advanced".
 */
export function DesignSystemPanel({
  canvasId,
  projectId,
  canEdit,
  hasSpecPage,
  onOpenSpecPage,
  onLiveTokens,
  onSaved,
  onMenu,
  library,
  selection,
  copies,
  onSaveAsComponent,
  canInsert,
  onInsert,
  onDrag,
  onDrop,
  onUpdateCopies,
}: Props) {
  const say = useContext(SayContext);
  const dsQuery = useDesignSystem(canvasId);
  const canvasesQuery = useBrowseCanvases(projectId ?? undefined, true);
  // kept beside the panel: it goes away while nothing is selected, and comes back where it was
  const [subTab, setTab] = useState<'colours' | 'text' | 'components'>(() => library.view.current);
  const setSubTab = (to: typeof subTab) => {
    library.view.current = to;
    setTab(to);
  };
  // the style whose fields are open, by its place in the list
  const [editing, setEditing] = useState<number | null>(null);
  const [naming, setNaming] = useState<number | null>(null);
  const [failed, setFailed] = useState(() => !!library.kept.current?.failed);
  const [another, setAnother] = useState(false);
  /** The change that is not on the server yet; `null` while what is shown is what the server has. */
  const [draft, setDraft] = useState<Library | null>(() => library.kept.current?.next ?? null);
  const [saving, setSaving] = useState(false);
  const [openingSpec, setOpeningSpec] = useState(false);
  // whether the open text style is edited as one line; decided when it is opened, not again at every letter
  const [whole, setWhole] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(() => (library.kept.current ? 'Not saved yet' : null));
  const saveTimer = useRef<number | null>(null);
  const draftRef = useRef<Library | null>(library.kept.current?.next ?? null);
  /** The design system the change is made on. */
  const base = useRef<CanvasDesignSystem | null>(library.kept.current?.base ?? null);
  const saves = useRef<Promise<void>>(Promise.resolve());

  const data = dsQuery.data;
  const current: Library =
    draft ?? (data ? ownPart(data) : { source_canvas_id: null, tokens: [], shared_css: '', components: [] });

  const forget = () => {
    library.kept.current = null;
    draftRef.current = null;
    setDraft(null);
    library.report('saved');
  };
  const run = async () => {
    const next = draftRef.current;
    const on = base.current;
    if (!next || !on) return;
    setSaving(true);
    setFailed(false);
    setStatusMsg(null);
    library.report('saving');
    const done = await library.commit(on, next);
    setSaving(false);
    if (done.kind === 'saved') {
      library.noted(done, true);
      base.current = done.saved;
      // what was changed here since goes on top of what was saved
      if (draftRef.current === next) forget();
      else if (draftRef.current) {
        draftRef.current = keepMine(next, draftRef.current, ownPart(done.saved));
        setDraft(draftRef.current);
      }
      const was = ownPart(done.base);
      const now = ownPart(done.saved);
      onSaved?.(done.saved, !sameLibrary({ ...was, tokens: [] }, { ...now, tokens: [] }));
      setStatusMsg('Saved');
    } else if (done.kind === 'theirs') {
      base.current = done.theirs;
      forget();
      onLiveTokens?.(toTokenMap(done.theirs.tokens));
      onSaved?.(done.theirs, true);
    } else {
      // kept beside the panel: it is still there when the panel is opened again
      library.kept.current = { base: on, next: draftRef.current ?? next, failed: done.kind === 'failed' };
      library.report('unsaved');
      if (done.kind === 'later') setStatusMsg('Not saved yet');
      else setFailed(true);
    }
  };
  // one after the other: each is made on what the one before left
  const persist = () => {
    saves.current = saves.current.then(run, run);
  };

  // read when a change is made: the Undo of a message may be pressed after further changes
  const latest = useRef(current);
  latest.current = current;
  /** Components of the canvas this one takes its styles from: used here, changed there. */
  const inherited = current.source_canvas_id
    ? (data?.components ?? []).filter((c) => !current.components.some((own) => own.tag === c.tag))
    : [];
  const updateDraft = (updater: (prev: Library) => Library, immediate = false) => {
    if (!data) return;
    if (!draftRef.current) base.current = data;
    const next = updater(draftRef.current ?? ownPart(data));
    draftRef.current = latest.current = next;
    setDraft(next);
    library.report('saving');
    onLiveTokens?.(toTokenMap(next.tokens));
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    if (immediate) persist();
    else saveTimer.current = window.setTimeout(persist, 380);
  };

  const extractFromBoards = () => {
    const iframes = Array.from(document.querySelectorAll<HTMLIFrameElement>('[data-kind="board"] iframe'));
    const foundColors = new Map<string, string>();
    let foundFont = '';
    for (const f of iframes) {
      try {
        const doc = f.contentDocument;
        if (!doc) continue;
        // Scan inline :root CSS custom properties
        for (const sheet of Array.from(doc.styleSheets)) {
          try {
            for (const rule of Array.from(sheet.cssRules)) {
              if (rule instanceof CSSStyleRule && rule.selectorText === ':root') {
                for (let i = 0; i < rule.style.length; i++) {
                  const prop = rule.style[i];
                  if (prop.startsWith('--')) {
                    foundColors.set(prop, rule.style.getPropertyValue(prop).trim());
                  }
                }
              }
            }
          } catch {
            /* cross-origin stylesheet */
          }
        }
        // Scan hex colors in HTML text
        const html = doc.documentElement.innerHTML;
        const hexes = html.match(/#[0-9a-fA-F]{6}\b/g) ?? [];
        const freq = new Map<string, number>();
        for (const h of hexes) {
          const k = h.toUpperCase();
          freq.set(k, (freq.get(k) ?? 0) + 1);
        }
        const top = Array.from(freq.entries())
          .sort((a, b) => b[1] - a[1])
          .slice(0, 6);
        top.forEach(([hex], idx) => {
          const key = `--color-extracted-${idx + 1}`;
          if (!Array.from(foundColors.values()).some((v) => v.toUpperCase() === hex)) {
            foundColors.set(key, hex);
          }
        });
        if (!foundFont && doc.body) {
          const ff = getComputedStyle(doc.body).fontFamily;
          if (ff) foundFont = ff;
        }
      } catch {
        /* ignore */
      }
    }
    if (foundColors.size === 0 && !foundFont) {
      setStatusMsg('No new colours found');
      return;
    }
    const known = new Set(current.tokens.map((t) => t.name));
    if (![...foundColors.keys()].some((n) => !known.has(n)) && (!foundFont || known.has('--font-sans'))) {
      setStatusMsg('No new colours found');
      return;
    }
    updateDraft((prev) => {
      const existing = new Set(prev.tokens.map((t) => t.name));
      const added: DesignToken[] = [];
      for (const [name, value] of foundColors.entries()) {
        if (!existing.has(name)) {
          const hex = value.startsWith('#');
          const nth = prev.tokens.filter(isColour).length + added.filter(isColour).length + 1;
          const label = name.startsWith('--color-extracted-') ? `Colour ${nth}` : name.replace(/^--/, '');
          added.push({ name, value, group: hex ? 'color' : 'other', label });
        }
      }
      if (foundFont && !existing.has('--font-sans')) {
        added.push({ name: '--font-sans', value: foundFont, group: 'typography', label: 'Body font' });
      }
      return { ...prev, tokens: [...prev.tokens, ...added] };
    }, true);
  };

  const otherCanvases = useMemo(
    () => (canvasesQuery.data ?? []).filter((c) => c.id !== canvasId),
    [canvasesQuery.data, canvasId],
  );

  const setToken = (at: number, change: Partial<DesignToken>) =>
    updateDraft((p) => ({ ...p, tokens: p.tokens.map((x, i) => (i === at ? { ...x, ...change } : x)) }));
  const setComp = (at: number, change: Partial<DesignComponent>) =>
    updateDraft((p) => ({ ...p, components: p.components.map((c, i) => (i === at ? { ...c, ...change } : c)) }));
  // names in the code of the styles deleted here: a new one that took such a name would be lost by the Undo
  const used = useRef(new Set<string>());
  const add = (token: Omit<DesignToken, 'name'>, stem: string) => {
    let n = current.tokens.length + 1;
    while (used.current.has(`${stem}-${n}`) || current.tokens.some((t) => t.name === `${stem}-${n}`)) n += 1;
    updateDraft((p) => ({ ...p, tokens: [...p.tokens, { name: `${stem}-${n}`, ...token }] }), true);
    setWhole(false);
    setEditing(current.tokens.length);
  };
  // its Undo belongs to this panel: once the panel is closed another one holds the styles
  const takeBack = useRef<(() => void) | undefined>(undefined);
  useEffect(() => () => takeBack.current?.(), []);
  const removeToken = (at: number) => {
    const gone = current.tokens[at];
    used.current.add(gone.name);
    setEditing(null);
    updateDraft((p) => ({ ...p, tokens: p.tokens.filter((_, i) => i !== at) }), true);
    takeBack.current = say?.(`Deleted “${nameOf(gone)}”.`, {
      label: 'Undo',
      run: () => {
        takeBack.current?.(); // once: a second press would put it in again, over what was changed since
        setEditing(null); // the open form is known by its place, and the places move
        updateDraft((p) => ({ ...p, tokens: [...p.tokens.slice(0, at), gone, ...p.tokens.slice(at)] }), true);
      },
    });
  };
  /** A press on a preview that moves becomes a drag onto a frame; Escape gives it up. */
  /** What follows the pointer while a preview is dragged. */
  const [ghost, setGhost] = useState<{ x: number; y: number; name: string; into: Element } | null>(null);
  const dragCard = (e: React.PointerEvent, tag: string) => {
    if (e.button !== 0) return;
    const into = e.currentTarget.closest('[data-look]') ?? document.body;
    const name = current.components.find((c) => c.tag === tag)?.name ?? '';
    const from = { x: e.clientX, y: e.clientY };
    let moving = false;
    const end = () => {
      setGhost(null);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', gone);
      window.removeEventListener('keydown', key, true);
    };
    const move = (m: PointerEvent) => {
      if (!moving && Math.hypot(m.clientX - from.x, m.clientY - from.y) < 4) return;
      moving = true;
      setGhost({ x: m.clientX, y: m.clientY, name, into });
      onDrag(tag, m);
    };
    const up = (m: PointerEvent) => {
      end();
      if (moving) onDrop(tag, m);
    };
    const gone = () => {
      end();
      if (moving) onDrop(tag, null);
    };
    const key = (k: KeyboardEvent) => {
      if (k.key !== 'Escape' || !moving) return;
      k.preventDefault();
      k.stopImmediatePropagation();
      gone();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', gone);
    window.addEventListener('keydown', key, true);
  };
  const listed = current.tokens.map((t, at) => ({ t, at }));
  const colours = listed.filter(({ t }) => isColour(t));
  const texts = listed.filter(({ t }) => !isColour(t) && t.group === 'typography');
  const others = listed.filter(({ t }) => !isColour(t) && t.group !== 'typography');
  const editor = (at: number, children: React.ReactNode) => (
    <div className={own.form} data-testid="ds-editor">
      <label>
        Name
        <input
          className={styles.field}
          value={current.tokens[at].label ?? ''}
          placeholder={nameOf({ ...current.tokens[at], label: '' })}
          onChange={(e) => setToken(at, { label: e.target.value })}
        />
      </label>
      {children}
      <div className={comments.pair}>
        <button
          type="button"
          className={`${styles.btn} ${styles.small} ${styles.danger}`}
          onClick={() => removeToken(at)}
        >
          <ShellIcon name="trash" size={14} /> Delete
        </button>
        <button type="button" className={`${styles.btn} ${styles.small}`} onClick={() => setEditing(null)}>
          Close
        </button>
      </div>
    </div>
  );

  return (
    <div style={{ display: 'contents' }} data-testid="canvas-design-system-panel">
      <div className={comments.seg} role="group" aria-label="Shared styles">
        {(
          [
            ['colours', 'Colours', 'ds-subtab-tokens'],
            ['text', 'Text styles', 'ds-subtab-text'],
            ['components', 'Components', 'ds-subtab-components'],
          ] as const
        ).map(([id, label, testId]) => (
          <button
            key={id}
            type="button"
            className={subTab === id ? comments.segOn : ''}
            aria-pressed={subTab === id}
            onClick={() => {
              setSubTab(id);
              setEditing(null);
            }}
            data-testid={testId}
          >
            {label}
          </button>
        ))}
      </div>
      {(saving || statusMsg) && !failed && (
        <p className={comments.line} role="status">
          {library.fought ? 'Not saved yet' : saving ? 'Saving…' : statusMsg}
        </p>
      )}
      {statusMsg === 'Not saved yet' && !saving && !failed && !library.fought && (
        <button type="button" className={`${styles.btn} ${styles.small}`} onClick={persist} data-testid="ds-save-now">
          Save now
        </button>
      )}
      {failed && (
        <div className={comments.problem} role="alert">
          Could not save. Your changes are still here.
          <button type="button" className={`${styles.btn} ${styles.small}`} onClick={persist}>
            Try again
          </button>
        </div>
      )}

      {subTab === 'colours' && (
        <>
          {!colours.length && <p className={comments.line}>No shared colours yet.</p>}
          {!!colours.length && (
            <div className={own.grid}>
              {colours.map(({ t, at }) => (
                <button
                  key={at}
                  type="button"
                  className={own.tile}
                  disabled={!canEdit}
                  aria-expanded={editing === at}
                  onClick={() => setEditing(editing === at ? null : at)}
                  data-testid={`ds-tile-${t.name}`}
                >
                  <span className={own.chip} style={{ background: t.value }} />
                  <span className={own.words}>
                    <b>{nameOf(t)}</b>
                    <small>{t.value.toUpperCase()}</small>
                  </span>
                </button>
              ))}
            </div>
          )}
          {editing !== null &&
            current.tokens[editing] &&
            isColour(current.tokens[editing]) &&
            editor(
              editing,
              <div className={own.pair}>
                <input
                  type="color"
                  className={own.color}
                  aria-label={`Colour of ${nameOf(current.tokens[editing])}`}
                  data-testid={`ds-token-color-${current.tokens[editing].name}`}
                  value={isHexColor(current.tokens[editing].value) ? current.tokens[editing].value : '#2e6f40'}
                  onChange={(e) => setToken(editing, { value: e.target.value })}
                />
                <input
                  className={styles.field}
                  aria-label={`Value of ${nameOf(current.tokens[editing])}`}
                  value={current.tokens[editing].value}
                  onChange={(e) => setToken(editing, { value: e.target.value })}
                />
              </div>,
            )}
          {canEdit && (
            <>
              <button
                type="button"
                className={`${styles.btn} ${styles.small}`}
                onClick={() =>
                  add({ value: '#2E6F40', group: 'color', label: `Colour ${colours.length + 1}` }, '--color-token')
                }
                data-testid="ds-add-token-btn"
              >
                <ShellIcon name="plus" size={14} /> Add colour
              </button>
              <button
                type="button"
                className={`${styles.btn} ${styles.small}`}
                onClick={extractFromBoards}
                data-testid="ds-extract-btn"
              >
                <ShellIcon name="search" size={14} /> Collect from frames
              </button>
            </>
          )}
          {!!others.length && (
            <>
              <div className={styles.sec} style={{ padding: 0 }}>
                <h2>Corners, spacing and shadows</h2>
              </div>
              <div className={own.grid}>
                {others.map(({ t, at }) => (
                  <div key={at} className={own.tile} style={{ cursor: 'default', padding: '6px 8px' }}>
                    <span className={own.words}>
                      <b>{nameOf(t)}</b>
                      <small>{t.value}</small>
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
        </>
      )}

      {subTab === 'text' && (
        <>
          {!texts.length && <p className={comments.line}>No shared text styles yet.</p>}
          {texts.map(({ t, at }) => {
            const s = readTextStyle(t.value);
            const change = (c: Partial<TextStyle>) =>
              setToken(at, { value: writeTextStyle({ ...s, raw: undefined, ...c }) });
            return (
              <div key={at} style={{ display: 'contents' }}>
                <button
                  type="button"
                  className={own.look}
                  disabled={!canEdit}
                  aria-expanded={editing === at}
                  onClick={() => {
                    setEditing(editing === at ? null : at);
                    setWhole(s.raw !== undefined);
                  }}
                >
                  <span
                    className={own.sample}
                    style={{
                      fontFamily: s.font,
                      fontSize: Math.min(28, Number(s.size) || 14),
                      fontWeight: s.weight || undefined,
                    }}
                  >
                    {nameOf(t)}
                  </span>
                  <small>{sayTextStyle(t.value)}</small>
                </button>
                {editing === at &&
                  editor(
                    at,
                    whole ? (
                      <label>
                        Written as
                        <Steady value={t.value} fits={(w) => !!w.trim()} onChange={(raw) => change({ raw })} />
                      </label>
                    ) : (
                      <>
                        <label>
                          Font
                          <Steady value={s.font} fits={(w) => !!w.trim()} onChange={(font) => change({ font })} />
                        </label>
                        <div className={own.two}>
                          <label>
                            Size
                            <Steady decimal value={s.size} fits={isSize} onChange={(size) => change({ size })} />
                          </label>
                          <label>
                            Line height
                            <Steady
                              decimal
                              value={s.line}
                              disabled={!s.size}
                              fits={isLine}
                              onChange={(line) => change({ line })}
                            />
                          </label>
                        </div>
                        <label>
                          Weight
                          <select
                            className={`${styles.field} ${own.select}`}
                            value={s.weight || '400'}
                            disabled={!s.size}
                            onChange={(e) => change({ weight: e.target.value })}
                          >
                            {WEIGHT_CHOICES.map((w) => (
                              <option key={w.id} value={w.id}>
                                {w.label}
                              </option>
                            ))}
                          </select>
                        </label>
                      </>
                    ),
                  )}
              </div>
            );
          })}
          {canEdit && (
            <button
              type="button"
              className={`${styles.btn} ${styles.small}`}
              onClick={() =>
                add(
                  {
                    value: "400 16px/1.5 'Plus Jakarta Sans', system-ui, sans-serif",
                    group: 'typography',
                    label: `Text style ${texts.length + 1}`,
                  },
                  '--text-style',
                )
              }
            >
              <ShellIcon name="plus" size={14} /> Add text style
            </button>
          )}
        </>
      )}

      {subTab === 'components' && (
        <>
          {canEdit && selection && (
            <div className={`${own.note} ${own.picked}`} data-testid="ds-selection-note">
              <span>
                {selection.count === 1
                  ? `1 element selected: “${selection.name}”.`
                  : `${selection.count} elements selected. Group them first.`}
              </span>
              <button
                type="button"
                className={`${styles.btn} ${styles.small}`}
                disabled={selection.count !== 1}
                onClick={onSaveAsComponent}
                data-testid="ds-save-as-component"
              >
                <ShellIcon name="component" size={14} /> Save as component
              </button>
            </div>
          )}
          {!current.components.length && !inherited.length && (
            <>
              <p className={comments.line}>
                No components yet. Select something on a frame, then save it here to use it again.
              </p>
              {canEdit && !selection && (
                <button type="button" className={`${styles.btn} ${styles.small}`} disabled>
                  <ShellIcon name="component" size={14} /> Save as component
                </button>
              )}
            </>
          )}
          {[...current.components, ...inherited].map((comp, at) => {
            const theirs = at >= current.components.length;
            const known = copies.get(comp.tag);
            const stale = !!known?.differs && selection?.copyOf === comp.tag;
            return (
              <div key={comp.tag} className={own.comp} data-testid={`ds-comp-card-${comp.tag}`}>
                <div
                  className={canEdit ? own.drag : undefined}
                  onPointerDown={(e) => canEdit && dragCard(e, comp.tag)}
                  data-testid={`ds-comp-preview-${comp.tag}`}
                >
                  <ComponentPreview component={comp} tokens={data?.tokens ?? current.tokens} />
                </div>
                <div className={own.compName}>
                  <b data-hint={comp.description || comp.name}>{comp.name}</b>
                  {known && (
                    <span className={own.copies} data-testid={`ds-comp-count-${comp.tag}`}>
                      {known.count} {known.count === 1 ? 'copy' : 'copies'}
                    </span>
                  )}
                  {canEdit && !theirs && (
                    <button
                      type="button"
                      className={styles.mini}
                      aria-label={`Menu of ${comp.name}`}
                      aria-haspopup="menu"
                      onClick={(e) =>
                        onMenu(
                          menuAt(e.currentTarget, true),
                          [
                            { label: 'Rename', icon: 'pencil', run: () => setNaming(at) },
                            'sep',
                            {
                              label: 'Delete',
                              icon: 'trash',
                              danger: true,
                              run: () => void library.removeComponent(comp.tag),
                            },
                          ],
                          comp.name,
                          'ds-comp-menu',
                        )
                      }
                    >
                      <ShellIcon name="more" size={14} />
                    </button>
                  )}
                </div>
                {theirs && <p className={comments.line}>From another canvas. Change it there.</p>}
                {canEdit && (
                  <div className={own.buttons}>
                    <button
                      type="button"
                      className={`${styles.btn} ${styles.small}`}
                      disabled={!canInsert}
                      data-hint={canInsert ? undefined : 'Select a frame first'}
                      onClick={() => onInsert(comp.tag)}
                      data-testid={`ds-comp-insert-${comp.tag}`}
                    >
                      <ShellIcon name="plus" size={14} /> Insert
                    </button>
                    <button
                      type="button"
                      className={`${styles.btn} ${styles.small}`}
                      disabled={!(theirs ? known?.behind : stale) || !isMadeHere(comp)}
                      data-hint={
                        !isMadeHere(comp)
                          ? 'Its copies follow it on their own.'
                          : theirs
                            ? known?.behind
                              ? undefined
                              : 'Its copies here are up to date.'
                            : stale
                              ? undefined
                              : selection?.copyOf === comp.tag
                                ? 'All copies look like this one.'
                                : 'Select a copy of it on a frame first.'
                      }
                      onClick={() => onUpdateCopies(comp.tag)}
                      data-testid={`ds-comp-update-${comp.tag}`}
                    >
                      Update copies
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </>
      )}

      {canEdit && (
        <>
          <button type="button" className={own.fold} aria-expanded={another} onClick={() => setAnother((v) => !v)}>
            <ShellIcon name={another ? 'down' : 'right'} size={12} /> Use styles from another canvas
          </button>
          {another && (
            <>
              <select
                value={current.source_canvas_id ?? ''}
                aria-label="Use styles from another canvas"
                className={`${styles.field} ${own.select}`}
                onChange={(e) => updateDraft((p) => ({ ...p, source_canvas_id: e.target.value || null }), true)}
                data-testid="ds-source-canvas-select"
              >
                <option value="">None</option>
                {otherCanvases.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
              <p className={comments.line}>Colours, text styles and components come from the canvas you pick.</p>
            </>
          )}
        </>
      )}
      {onOpenSpecPage && (canEdit || hasSpecPage) && (
        <>
          <button
            type="button"
            className={`${styles.btn} ${styles.small}`}
            disabled={openingSpec}
            onClick={async () => {
              setOpeningSpec(true);
              try {
                await onOpenSpecPage();
              } finally {
                setOpeningSpec(false);
              }
            }}
            data-testid="ds-open-spec-page-btn"
          >
            <ShellIcon name="frame" size={14} /> {openingSpec ? 'Making the frames…' : 'Show styles as frames'}
          </button>
          <p className={comments.line}>Makes a page of frames that show every style, to review and comment on.</p>
        </>
      )}
      <button
        type="button"
        className={own.fold}
        aria-expanded={advanced}
        onClick={() => setAdvanced((v) => !v)}
        data-testid="ds-toggle-raw-tokens"
      >
        <ShellIcon name={advanced ? 'down' : 'right'} size={12} /> Advanced
      </button>
      {advanced && (
        <div className={own.adv} data-advanced data-testid="ds-advanced">
          <p className={comments.line}>Names in the code</p>
          {listed.map(({ t, at }) => (
            <div key={at} className={own.form} data-testid={`ds-token-row-${t.name}`}>
              <div className={own.pair}>
                <input
                  className={styles.field}
                  disabled={!canEdit}
                  value={t.name}
                  aria-label={`Name in the code of ${nameOf(t)}`}
                  onChange={(e) => setToken(at, { name: e.target.value })}
                />
                {canEdit && (
                  <button
                    type="button"
                    className={styles.mini}
                    aria-label={`Remove ${t.name}`}
                    onClick={() => removeToken(at)}
                  >
                    <ShellIcon name="close" size={12} />
                  </button>
                )}
              </div>
              <div className={own.two}>
                <input
                  className={styles.field}
                  disabled={!canEdit}
                  value={t.value}
                  aria-label={`Value for ${t.name}`}
                  data-testid={`ds-token-value-${t.name}`}
                  onChange={(e) => setToken(at, { value: e.target.value })}
                />
                <select
                  className={`${styles.field} ${own.select}`}
                  disabled={!canEdit}
                  value={t.group}
                  aria-label={`Kind of ${t.name}`}
                  onChange={(e) => setToken(at, { group: e.target.value })}
                >
                  {GROUPS.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ))}
          <label>
            Shared style rules
            <textarea
              className={own.code}
              disabled={!canEdit}
              value={current.shared_css}
              placeholder=".ds-card { border-radius: var(--radius-md); }"
              onChange={(e) => {
                const shared_css = e.target.value;
                updateDraft((p) => ({ ...p, shared_css }));
              }}
              data-testid="ds-shared-css-input"
            />
          </label>
          {current.components.map((comp, at) => (
            <div key={at} className={own.form}>
              <label>
                Component tag
                <input
                  className={styles.field}
                  disabled={!canEdit}
                  value={comp.tag}
                  aria-label={`Tag of ${comp.name}`}
                  onChange={(e) => setComp(at, { tag: e.target.value })}
                />
              </label>
              <button
                type="button"
                className={`${styles.btn} ${styles.small}`}
                onClick={() =>
                  void navigator.clipboard
                    ?.writeText(`<${comp.tag}></${comp.tag}>`)
                    .then(() => setStatusMsg(`<${comp.tag}> copied`))
                }
              >
                <ShellIcon name="copy" size={14} /> Copy
              </button>
              {canEdit && (
                <>
                  <label>
                    HTML
                    <textarea
                      className={own.code}
                      value={comp.html}
                      onChange={(e) => setComp(at, { html: e.target.value })}
                      data-testid={`ds-comp-html-${comp.tag}`}
                    />
                  </label>
                  <label>
                    CSS
                    <textarea
                      className={own.code}
                      value={comp.css}
                      onChange={(e) => setComp(at, { css: e.target.value })}
                      data-testid={`ds-comp-css-${comp.tag}`}
                    />
                  </label>
                </>
              )}
            </div>
          ))}
          {canEdit && (
            <button
              type="button"
              className={`${styles.btn} ${styles.small}`}
              onClick={() => {
                const n = current.components.length + 1;
                const next: DesignComponent = {
                  tag: `ds-widget-${n}`,
                  name: `Component ${n}`,
                  description: '',
                  props: [],
                  slots: ['default'],
                  html: '<button class="btn"><slot>Action</slot></button>',
                  css: '.btn { background: var(--color-primary, #2E6F40); color: #fff; border: none; padding: 8px 14px; border-radius: 8px; font-weight: 600; cursor: pointer; }',
                };
                updateDraft((p) => ({ ...p, components: [...p.components, next] }), true);
                setSubTab('components');
              }}
              data-testid="ds-add-component-btn"
            >
              <ShellIcon name="plus" size={14} /> Add a component from code
            </button>
          )}
        </div>
      )}
      {naming !== null && current.components[naming] && (
        <FieldDialog
          testId="ds-rename-component"
          title="Rename component"
          fields={[{ label: 'Name', value: current.components[naming].name, maxLength: 80 }]}
          submit="Rename"
          problem={([v]) => {
            if (!v.trim()) return 'Type a name for the component.';
            const taken = current.components.some(
              (c, i) => i !== naming && c.name.trim().toLowerCase() === v.trim().toLowerCase(),
            );
            return taken ? 'There is already a component with this name.' : null;
          }}
          onDone={([v]) => {
            setComp(naming, { name: v.trim() });
            setNaming(null);
          }}
          onClose={() => setNaming(null)}
        />
      )}
      {ghost &&
        createPortal(
          <div className={own.ghost} style={{ left: ghost.x + 8, top: ghost.y + 8 }} data-testid="ds-comp-ghost">
            {ghost.name}
          </div>,
          ghost.into,
        )}
    </div>
  );
}

/** A field that shows what is typed, and passes on only what `fits`; left half typed, it goes back to what is kept. */
function Steady({
  value,
  fits,
  onChange,
  decimal,
  disabled,
}: {
  value: string;
  fits: (words: string) => boolean;
  onChange: (words: string) => void;
  decimal?: boolean;
  disabled?: boolean;
}) {
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <input
      className={styles.field}
      inputMode={decimal ? 'decimal' : undefined}
      value={typed ?? value}
      disabled={disabled}
      onChange={(e) => {
        setTyped(e.target.value);
        if (fits(e.target.value)) onChange(e.target.value);
      }}
      onBlur={() => setTyped(null)}
    />
  );
}
