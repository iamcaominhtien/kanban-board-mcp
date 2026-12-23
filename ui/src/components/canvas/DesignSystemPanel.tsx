import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  saveDesignSystem,
  useBrowseCanvases,
  useDesignSystem,
  type CanvasDesignSystem,
  type DesignComponent,
  type DesignToken,
} from '../../api/canvases';
import { FieldDialog } from './shell/FieldDialog';
import { SayContext } from './shell/notify';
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

function buildComponentPreviewDoc(comp: DesignComponent, tokens: DesignToken[]): string {
  const vars = tokens
    .filter((t) => t.name.startsWith('--'))
    .map((t) => `${t.name}: ${t.value};`)
    .join('\n');
  const html = comp.html.replace(/<slot[^>]*>([\s\S]*?)<\/slot>/gi, (_m, inner: string) => inner.trim() || comp.name);
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    :root { ${vars} }
    * { box-sizing: border-box; }
    html, body {
      margin: 0; height: 100%; display: grid; place-items: center; padding: 10px;
      background: transparent;
      font-family: var(--font-sans, 'Plus Jakarta Sans', system-ui, sans-serif);
    }
    ${comp.css}
  </style></head><body>${html}</body></html>`;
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
}: Props) {
  const qc = useQueryClient();
  const say = useContext(SayContext);
  const dsQuery = useDesignSystem(canvasId);
  const canvasesQuery = useBrowseCanvases(projectId ?? undefined, true);
  const [subTab, setSubTab] = useState<'colours' | 'text' | 'components'>('colours');
  // the style whose fields are open, by its place in the list
  const [editing, setEditing] = useState<number | null>(null);
  const [naming, setNaming] = useState<number | null>(null);
  const [failed, setFailed] = useState<{ next: CanvasDesignSystem; needsReload: boolean } | null>(null);
  const [another, setAnother] = useState(false);
  const [draft, setDraft] = useState<CanvasDesignSystem | null>(null);
  const [saving, setSaving] = useState(false);
  const [openingSpec, setOpeningSpec] = useState(false);
  // whether the open text style is edited as one line; decided when it is opened, not again at every letter
  const [whole, setWhole] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const saveTimer = useRef<number | null>(null);
  const latestPayload = useRef<CanvasDesignSystem | null>(null);

  useEffect(() => {
    if (dsQuery.data && !draft) {
      const local = dsQuery.data.local;
      setDraft(
        local
          ? {
              rev: dsQuery.data.rev,
              source_canvas_id: dsQuery.data.source_canvas_id,
              tokens: local.tokens,
              shared_css: local.shared_css,
              components: local.components,
              local,
            }
          : dsQuery.data,
      );
    }
  }, [dsQuery.data, draft]);

  const current: CanvasDesignSystem = draft ??
    (dsQuery.data?.local
      ? {
          rev: dsQuery.data.rev,
          source_canvas_id: dsQuery.data.source_canvas_id,
          tokens: dsQuery.data.local.tokens,
          shared_css: dsQuery.data.local.shared_css,
          components: dsQuery.data.local.components,
          local: dsQuery.data.local,
        }
      : dsQuery.data) ?? {
      rev: 0,
      source_canvas_id: null,
      tokens: [],
      shared_css: '',
      components: [],
    };

  const persistNow = async (next: CanvasDesignSystem, needsReload: boolean) => {
    setSaving(true);
    setFailed(null);
    setStatusMsg(null);
    try {
      const saved = await saveDesignSystem(canvasId, {
        source_canvas_id: next.source_canvas_id,
        tokens: next.tokens,
        shared_css: next.shared_css,
        components: next.components,
      });
      qc.setQueryData(['canvas-design-system', canvasId], saved);
      // Only apply server response to draft if no newer local edit happened while in flight
      if (latestPayload.current === next) {
        const loc = saved.local;
        setDraft(
          loc
            ? {
                rev: saved.rev,
                source_canvas_id: saved.source_canvas_id,
                tokens: loc.tokens,
                shared_css: loc.shared_css,
                components: loc.components,
                local: loc,
              }
            : saved,
        );
      }
      onSaved?.(saved, needsReload);
      setStatusMsg('Saved');
    } catch {
      setFailed({ next, needsReload });
    } finally {
      setSaving(false);
    }
  };

  // read when a change is made: the Undo of a message may be pressed after further changes
  const latest = useRef(current);
  latest.current = current;
  const updateDraft = (
    updater: (prev: CanvasDesignSystem) => CanvasDesignSystem,
    immediate = false,
    needsReload = false,
  ) => {
    const next = updater(latest.current);
    latest.current = next;
    setDraft(next);
    latestPayload.current = next;
    onLiveTokens?.(toTokenMap(next.tokens));
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    if (immediate) {
      void persistNow(next, needsReload);
    } else {
      saveTimer.current = window.setTimeout(() => {
        if (latestPayload.current) void persistNow(latestPayload.current, needsReload);
      }, 380);
    }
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
          added.push({ name, value, group: value.startsWith('#') ? 'color' : 'other', label: name.replace(/^--/, '') });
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
  const setComp = (at: number, change: Partial<DesignComponent>, reload = false) =>
    updateDraft(
      (p) => ({ ...p, components: p.components.map((c, i) => (i === at ? { ...c, ...change } : c)) }),
      false,
      reload,
    );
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
          {saving ? 'Saving…' : statusMsg}
        </p>
      )}
      {failed && (
        <div className={comments.problem} role="alert">
          Could not save. Your changes are still here.
          <button
            type="button"
            className={`${styles.btn} ${styles.small}`}
            onClick={() => void persistNow(failed.next, failed.needsReload)}
          >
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
          {!current.components.length && (
            <p className={comments.line}>
              No components yet. A component is one part, such as a button, that many frames use.
            </p>
          )}
          {current.components.map((comp, at) => (
            <div key={at} className={own.comp} data-testid={`ds-comp-card-${comp.tag}`}>
              <iframe
                title={`Preview ${comp.name}`}
                sandbox=""
                tabIndex={-1}
                srcDoc={buildComponentPreviewDoc(comp, current.tokens)}
              />
              <div className={own.compName}>
                <b data-hint={comp.description || comp.name}>{comp.name}</b>
                {canEdit && (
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
                            label: 'Delete component',
                            icon: 'trash',
                            danger: true,
                            run: () =>
                              updateDraft(
                                (p) => ({ ...p, components: p.components.filter((_, i) => i !== at) }),
                                true,
                                true,
                              ),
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
            </div>
          ))}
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
                onChange={(e) => updateDraft((p) => ({ ...p, source_canvas_id: e.target.value || null }), true, true)}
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
                updateDraft((p) => ({ ...p, shared_css }), false, true);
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
                      onChange={(e) => setComp(at, { html: e.target.value }, true)}
                      data-testid={`ds-comp-html-${comp.tag}`}
                    />
                  </label>
                  <label>
                    CSS
                    <textarea
                      className={own.code}
                      value={comp.css}
                      onChange={(e) => setComp(at, { css: e.target.value }, true)}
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
                updateDraft((p) => ({ ...p, components: [...p.components, next] }), true, true);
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
          problem={([v]) => (v.trim() ? null : 'Type a name for the component.')}
          onDone={([v]) => {
            setComp(naming, { name: v.trim() });
            setNaming(null);
          }}
          onClose={() => setNaming(null)}
        />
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
