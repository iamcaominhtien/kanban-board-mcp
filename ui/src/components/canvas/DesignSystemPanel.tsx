import { useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  saveDesignSystem,
  useBrowseCanvases,
  useDesignSystem,
  type CanvasDesignSystem,
  type DesignComponent,
  type DesignToken,
} from '../../api/canvases';
import { CanvasIcon } from './CanvasIcon';
import styles from './Canvas.module.css';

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

/** Sidebar panel for managing Canvas Design System tokens, shared CSS, reusable components, and master canvas links. */
export function DesignSystemPanel({
  canvasId,
  projectId,
  canEdit,
  hasSpecPage,
  onOpenSpecPage,
  onLiveTokens,
  onSaved,
}: Props) {
  const qc = useQueryClient();
  const dsQuery = useDesignSystem(canvasId);
  const canvasesQuery = useBrowseCanvases(projectId ?? undefined, true);
  const [subTab, setSubTab] = useState<'tokens' | 'components' | 'css'>('tokens');
  const [draft, setDraft] = useState<CanvasDesignSystem | null>(null);
  const [saving, setSaving] = useState(false);
  const [openingSpec, setOpeningSpec] = useState(false);
  const [showRawTokens, setShowRawTokens] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [editCompIdx, setEditCompIdx] = useState<number | null>(null);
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
      setStatusMsg(`Saved (v${saved.rev})`);
    } catch {
      setStatusMsg('Save failed');
    } finally {
      setSaving(false);
    }
  };

  const updateDraft = (
    updater: (prev: CanvasDesignSystem) => CanvasDesignSystem,
    immediate = false,
    needsReload = false,
  ) => {
    const next = updater(current);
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
    const iframes = Array.from(document.querySelectorAll('iframe'));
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
      setStatusMsg('No tokens found in visible boards');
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

  return (
    <div className={styles.studioPanel} data-testid="canvas-design-system-panel">
      {/* Visual Spec Frames CTA */}
      {onOpenSpecPage && (canEdit || hasSpecPage) && (
        <button
          type="button"
          className={`${styles.btn} ${styles.btnSm} ${styles.btnPrimary}`}
          data-testid="ds-open-spec-page-btn"
          disabled={openingSpec}
          style={{ width: '100%', padding: '8px 12px' }}
          onClick={async () => {
            setOpeningSpec(true);
            try {
              await onOpenSpecPage();
            } finally {
              setOpeningSpec(false);
            }
          }}
        >
          <CanvasIcon name="layers" size={14} />
          {openingSpec ? 'Creating frames…' : hasSpecPage ? 'Open Design System Page' : 'Create Design System Frames'}
        </button>
      )}

      {/* Link Master Canvas */}
      {canEdit && (
        <label style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 11, color: 'var(--cv-mute)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
            <span className={styles.studioSectionTitle}>Master Canvas</span>
            <span style={{ fontSize: 11, color: saving ? 'var(--cv-green)' : 'var(--cv-mute)' }}>
              {saving ? 'Saving…' : (statusMsg ?? (current.rev > 0 ? `v${current.rev}` : ''))}
            </span>
          </div>
          <select
            value={current.source_canvas_id ?? ''}
            data-testid="ds-source-canvas-select"
            className={styles.studioSelect}
            onChange={(e) => updateDraft((p) => ({ ...p, source_canvas_id: e.target.value || null }), true, true)}
          >
            <option value="">None (standalone)</option>
            {otherCanvases.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title} ({c.id})
              </option>
            ))}
          </select>
        </label>
      )}

      {/* Sub tabs */}
      <div className={styles.segmented} style={{ width: '100%', display: 'flex' }}>
        <button
          type="button"
          aria-pressed={subTab === 'tokens'}
          onClick={() => setSubTab('tokens')}
          style={{
            flex: 1,
            justifyContent: 'center',
            whiteSpace: 'nowrap',
            padding: '5px 6px',
            fontSize: 11.5,
            gap: 4,
          }}
          data-testid="ds-subtab-tokens"
        >
          Tokens <span style={{ opacity: 0.6, fontWeight: 500 }}>{current.tokens.length}</span>
        </button>
        <button
          type="button"
          aria-pressed={subTab === 'components'}
          onClick={() => setSubTab('components')}
          style={{
            flex: 1.25,
            justifyContent: 'center',
            whiteSpace: 'nowrap',
            padding: '5px 6px',
            fontSize: 11.5,
            gap: 4,
          }}
          data-testid="ds-subtab-components"
        >
          Components <span style={{ opacity: 0.6, fontWeight: 500 }}>{current.components.length}</span>
        </button>
        <button
          type="button"
          aria-pressed={subTab === 'css'}
          onClick={() => setSubTab('css')}
          style={{
            flex: 0.7,
            justifyContent: 'center',
            whiteSpace: 'nowrap',
            padding: '5px 6px',
            fontSize: 11.5,
          }}
          data-testid="ds-subtab-css"
        >
          CSS
        </button>
      </div>

      {subTab === 'tokens' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {current.tokens.length === 0 ? (
            <div className={styles.studioEmpty}>
              No design tokens yet. Add tokens or click <b>Extract from boards</b> to share colors &amp; typography
              across every board on this canvas.
            </div>
          ) : (
            <>
              {/* Visual Color Swatches Grid */}
              {(() => {
                const colorItems = current.tokens
                  .map((t, idx) => ({ t, idx }))
                  .filter(({ t }) => t.group === 'color' || isHexColor(t.value));
                if (colorItems.length === 0) return null;
                return (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
                    {colorItems.map(({ t, idx }) => {
                      const label = t.label || t.name.replace(/^--color-|^--/, '').replace(/-/g, ' ');
                      return (
                        <label
                          key={`${t.name}-${idx}`}
                          title={`Click to change ${t.name} (${t.value})`}
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            borderRadius: 10,
                            border: '1px solid var(--cv-line)',
                            background: '#fff',
                            overflow: 'hidden',
                            cursor: canEdit ? 'pointer' : 'default',
                            position: 'relative',
                          }}
                        >
                          <div
                            style={{
                              height: 40,
                              background: t.value,
                              borderBottom: '1px solid rgba(30,42,34,0.08)',
                              position: 'relative',
                            }}
                          >
                            {canEdit && (
                              <input
                                type="color"
                                aria-label={`Color picker for ${t.name}`}
                                data-testid={`ds-token-color-${t.name}`}
                                value={isHexColor(t.value) ? t.value : '#2e6f40'}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  updateDraft((p) => ({
                                    ...p,
                                    tokens: p.tokens.map((x, i) => (i === idx ? { ...x, value: val } : x)),
                                  }));
                                }}
                                style={{
                                  position: 'absolute',
                                  inset: 0,
                                  width: '100%',
                                  height: '100%',
                                  opacity: 0,
                                  cursor: 'pointer',
                                }}
                              />
                            )}
                          </div>
                          <div style={{ padding: '6px 8px', display: 'flex', flexDirection: 'column', gap: 1 }}>
                            <span
                              style={{
                                fontSize: 11.5,
                                fontWeight: 600,
                                color: 'var(--cv-ink)',
                                textTransform: 'capitalize',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {label}
                            </span>
                            <span className={styles.studioMono} style={{ fontSize: 10.5, color: 'var(--cv-mute)' }}>
                              {t.value.toUpperCase()}
                            </span>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                );
              })()}

              {/* Non-color tokens summary */}
              {(() => {
                const otherItems = current.tokens.filter((t) => t.group !== 'color' && !isHexColor(t.value));
                if (otherItems.length === 0) return null;
                return (
                  <div className={styles.studioSection}>
                    <div className={styles.studioSectionTitle}>Typography &amp; Foundations</div>
                    {otherItems.map((t, i) => {
                      const shortVal =
                        t.group === 'typography' ? t.value.split(',')[0].replace(/['"]/g, '').trim() : t.value;
                      return (
                        <div
                          key={`${t.name}-${i}`}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 8,
                            fontSize: 12,
                          }}
                        >
                          <span style={{ color: 'var(--cv-ink)', fontWeight: 500, whiteSpace: 'nowrap' }}>
                            {t.label || t.name.replace(/^--/, '')}
                          </span>
                          <code
                            className={styles.kbd}
                            title={t.value}
                            style={{
                              maxWidth: 150,
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {shortVal}
                          </code>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </>
          )}

          {canEdit && (
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className={`${styles.btn} ${styles.btnSm}`}
                style={{ flex: 1 }}
                data-testid="ds-add-token-btn"
                onClick={() => {
                  setShowRawTokens(true);
                  updateDraft(
                    (p) => ({
                      ...p,
                      tokens: [
                        ...p.tokens,
                        {
                          name: `--color-token-${p.tokens.length + 1}`,
                          value: '#2E6F40',
                          group: 'color',
                          label: `Token ${p.tokens.length + 1}`,
                        },
                      ],
                    }),
                    true,
                  );
                }}
              >
                <CanvasIcon name="plus" size={12} /> Add token
              </button>
              <button
                type="button"
                className={`${styles.btn} ${styles.btnSm}`}
                style={{ flex: 1 }}
                data-testid="ds-extract-btn"
                onClick={extractFromBoards}
                title="Scan visible boards for colors & fonts"
              >
                <CanvasIcon name="spark" size={12} /> Extract
              </button>
            </div>
          )}

          {current.tokens.length > 0 && (
            <button
              type="button"
              className={`${styles.btn} ${styles.btnSm}`}
              data-testid="ds-toggle-raw-tokens"
              onClick={() => setShowRawTokens((v) => !v)}
              style={{ width: '100%', justifyContent: 'space-between', color: 'var(--cv-mute)' }}
            >
              <span>Advanced · Edit raw token names</span>
              <CanvasIcon name={showRawTokens ? 'up' : 'down'} size={12} />
            </button>
          )}

          {showRawTokens &&
            current.tokens.map((t, idx) => (
              <div key={`${t.name}-${idx}`} data-testid={`ds-token-row-${t.name}`} className={styles.studioCard}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  {(t.group === 'color' || isHexColor(t.value)) && (
                    <input
                      type="color"
                      disabled={!canEdit}
                      aria-label={`Color picker for ${t.name}`}
                      data-testid={`ds-token-color-${t.name}`}
                      value={isHexColor(t.value) ? t.value : '#2e6f40'}
                      onChange={(e) => {
                        const val = e.target.value;
                        updateDraft((p) => ({
                          ...p,
                          tokens: p.tokens.map((x, i) => (i === idx ? { ...x, value: val } : x)),
                        }));
                      }}
                      style={{
                        width: 26,
                        height: 26,
                        border: 'none',
                        padding: 0,
                        cursor: 'pointer',
                        background: 'none',
                      }}
                    />
                  )}
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={t.name}
                    aria-label="Token variable name"
                    className={`${styles.studioInput} ${styles.studioMono}`}
                    onChange={(e) => {
                      const name = e.target.value;
                      updateDraft((p) => ({
                        ...p,
                        tokens: p.tokens.map((x, i) => (i === idx ? { ...x, name } : x)),
                      }));
                    }}
                    style={{ flex: 1, minWidth: 0, padding: '4px 7px' }}
                  />
                  {canEdit && (
                    <button
                      type="button"
                      className={styles.iconBtn}
                      aria-label={`Remove ${t.name}`}
                      onClick={() => updateDraft((p) => ({ ...p, tokens: p.tokens.filter((_, i) => i !== idx) }), true)}
                    >
                      <CanvasIcon name="close" size={12} />
                    </button>
                  )}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={t.value}
                    aria-label={`Value for ${t.name}`}
                    data-testid={`ds-token-value-${t.name}`}
                    className={styles.studioInput}
                    onChange={(e) => {
                      const val = e.target.value;
                      updateDraft((p) => ({
                        ...p,
                        tokens: p.tokens.map((x, i) => (i === idx ? { ...x, value: val } : x)),
                      }));
                    }}
                    style={{ flex: 1, padding: '4px 7px' }}
                  />
                  <select
                    disabled={!canEdit}
                    value={t.group}
                    className={styles.studioSelect}
                    onChange={(e) => {
                      const group = e.target.value;
                      updateDraft((p) => ({
                        ...p,
                        tokens: p.tokens.map((x, i) => (i === idx ? { ...x, group } : x)),
                      }));
                    }}
                    style={{ width: 96, padding: '4px 6px' }}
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
        </div>
      )}

      {subTab === 'components' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {canEdit && (
            <button
              type="button"
              className={`${styles.btn} ${styles.btnSm} ${styles.btnPrimary}`}
              data-testid="ds-add-component-btn"
              onClick={() => {
                const n = current.components.length + 1;
                const nextComp: DesignComponent = {
                  tag: `ds-widget-${n}`,
                  name: `Widget ${n}`,
                  description: 'Reusable component',
                  props: [],
                  slots: ['default'],
                  html: '<button class="btn"><slot>Action</slot></button>',
                  css: '.btn { background: var(--color-primary, #2E6F40); color: #fff; border: none; padding: 8px 14px; border-radius: 8px; font-weight: 600; cursor: pointer; }',
                };
                updateDraft((p) => ({ ...p, components: [...p.components, nextComp] }), true, true);
                setEditCompIdx(current.components.length);
              }}
            >
              + Add component
            </button>
          )}

          {current.components.length === 0 && (
            <div className={styles.studioEmpty}>
              No reusable components yet. Define custom tags like <code>&lt;ds-button&gt;</code> once and reuse them on
              every board.
            </div>
          )}

          {current.components.map((comp, idx) => (
            <div key={`${comp.tag}-${idx}`} data-testid={`ds-comp-card-${comp.tag}`} className={styles.studioCard}>
              <div
                style={{
                  height: 76,
                  borderRadius: 8,
                  border: '1px solid var(--cv-line)',
                  backgroundColor: '#f6faf7',
                  backgroundImage: 'radial-gradient(#d5e1d9 1px, transparent 1px)',
                  backgroundSize: '12px 12px',
                  overflow: 'hidden',
                }}
              >
                <iframe
                  title={`Preview ${comp.name}`}
                  sandbox=""
                  srcDoc={buildComponentPreviewDoc(comp, current.tokens)}
                  style={{ width: '100%', height: '100%', border: 0, pointerEvents: 'none', display: 'block' }}
                />
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                <b style={{ fontSize: 12.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {comp.name}
                </b>
                <code className={styles.kbd} style={{ color: 'var(--cv-green)', flexShrink: 0 }}>
                  &lt;{comp.tag}&gt;
                </code>
              </div>
              {comp.description && (
                <div style={{ fontSize: 11.5, color: 'var(--cv-mute)', lineHeight: 1.4 }}>{comp.description}</div>
              )}
              <div style={{ display: 'flex', gap: 6, marginTop: 2 }}>
                <button
                  type="button"
                  className={`${styles.btn} ${styles.btnSm}`}
                  style={{ flex: 1 }}
                  onClick={() => void navigator.clipboard?.writeText(`<${comp.tag}></${comp.tag}>`)}
                >
                  <CanvasIcon name="copy" size={12} /> Copy tag
                </button>
                {canEdit && (
                  <button
                    type="button"
                    className={`${styles.btn} ${styles.btnSm}`}
                    style={{ flex: 1 }}
                    onClick={() => setEditCompIdx(editCompIdx === idx ? null : idx)}
                  >
                    <CanvasIcon name="edit" size={12} /> {editCompIdx === idx ? 'Done' : 'Edit'}
                  </button>
                )}
              </div>
              {editCompIdx === idx && canEdit && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }}>
                  <div style={{ display: 'flex', gap: 4 }}>
                    <input
                      type="text"
                      value={comp.tag}
                      placeholder="ds-button"
                      onChange={(e) => {
                        const tag = e.target.value;
                        updateDraft((p) => ({
                          ...p,
                          components: p.components.map((c, i) => (i === idx ? { ...c, tag } : c)),
                        }));
                      }}
                      style={{
                        flex: 1,
                        minWidth: 0,
                        fontFamily: 'monospace',
                        fontSize: 11.5,
                        padding: '4px 6px',
                        borderRadius: 5,
                        border: '1px solid #c7d2cb',
                      }}
                    />
                    <input
                      type="text"
                      value={comp.name}
                      placeholder="Display name"
                      onChange={(e) => {
                        const name = e.target.value;
                        updateDraft((p) => ({
                          ...p,
                          components: p.components.map((c, i) => (i === idx ? { ...c, name } : c)),
                        }));
                      }}
                      style={{
                        flex: 1,
                        minWidth: 0,
                        fontSize: 11.5,
                        padding: '4px 6px',
                        borderRadius: 5,
                        border: '1px solid #c7d2cb',
                      }}
                    />
                  </div>
                  <label style={{ fontSize: 11, color: '#5b6b60' }}>
                    HTML Template
                    <textarea
                      rows={3}
                      value={comp.html}
                      data-testid={`ds-comp-html-${comp.tag}`}
                      onChange={(e) => {
                        const html = e.target.value;
                        updateDraft(
                          (p) => ({
                            ...p,
                            components: p.components.map((c, i) => (i === idx ? { ...c, html } : c)),
                          }),
                          false,
                          true,
                        );
                      }}
                      style={{
                        width: '100%',
                        boxSizing: 'border-box',
                        fontFamily: 'monospace',
                        fontSize: 11,
                        padding: 6,
                        borderRadius: 5,
                        border: '1px solid #c7d2cb',
                        marginTop: 2,
                      }}
                    />
                  </label>
                  <label style={{ fontSize: 11, color: '#5b6b60' }}>
                    Component CSS
                    <textarea
                      rows={3}
                      value={comp.css}
                      data-testid={`ds-comp-css-${comp.tag}`}
                      onChange={(e) => {
                        const css = e.target.value;
                        updateDraft(
                          (p) => ({
                            ...p,
                            components: p.components.map((c, i) => (i === idx ? { ...c, css } : c)),
                          }),
                          false,
                          true,
                        );
                      }}
                      style={{
                        width: '100%',
                        boxSizing: 'border-box',
                        fontFamily: 'monospace',
                        fontSize: 11,
                        padding: 6,
                        borderRadius: 5,
                        border: '1px solid #c7d2cb',
                        marginTop: 2,
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    className={`${styles.btn} ${styles.btnSm}`}
                    style={{ alignSelf: 'flex-start', color: '#b42318' }}
                    onClick={() => {
                      updateDraft((p) => ({ ...p, components: p.components.filter((_, i) => i !== idx) }), true);
                      setEditCompIdx(null);
                    }}
                  >
                    Delete component
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {subTab === 'css' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ fontSize: 11, color: '#5b6b60' }}>
            Shared CSS injected into every HTML board on this canvas.
          </div>
          <textarea
            rows={12}
            disabled={!canEdit}
            value={current.shared_css}
            data-testid="ds-shared-css-input"
            className={`${styles.studioTextarea} ${styles.studioMono}`}
            placeholder=".ds-card { border-radius: var(--radius-md); }"
            onChange={(e) => {
              const shared_css = e.target.value;
              updateDraft((p) => ({ ...p, shared_css }), false, true);
            }}
          />
        </div>
      )}
    </div>
  );
}
