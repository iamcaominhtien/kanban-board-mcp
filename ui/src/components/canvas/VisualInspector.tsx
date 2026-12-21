import { useEffect, useState } from 'react';
import type { DesignToken } from '../../api/canvases';
import { CanvasIcon } from './CanvasIcon';
import styles from './Canvas.module.css';

export interface SelectedElementInfo {
  selector: string;
  tag: string;
  breadcrumb: { label: string; selector: string }[];
  text: string;
  hasOnlyText: boolean;
  styles: {
    color: string;
    backgroundColor: string;
    borderColor: string;
    fontFamily: string;
    fontSize: string;
    fontWeight: string;
    textAlign: string;
    lineHeight: string;
    padding: string;
    margin: string;
    borderRadius: string;
    opacity: string;
    display: string;
  };
}

interface Props {
  selected: SelectedElementInfo | null;
  tokens: DesignToken[];
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onSelectBreadcrumb: (selector: string) => void;
  onChangeStyle: (prop: string, value: string) => void;
  onChangeText: (nextText: string) => void;
}

function rgbToHex(raw: string): string {
  const s = raw.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(s)) return s;
  const m = /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(s);
  if (!m) return '#1e2a22';
  const hex = (n: string) =>
    Math.max(0, Math.min(255, Number(n)))
      .toString(16)
      .padStart(2, '0');
  return `#${hex(m[1])}${hex(m[2])}${hex(m[3])}`;
}

/** Right-side visual property inspector for editing selected DOM elements without writing HTML/CSS. */
export function VisualInspector({
  selected,
  tokens,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onSelectBreadcrumb,
  onChangeStyle,
  onChangeText,
}: Props) {
  const [textDraft, setTextDraft] = useState(selected?.text ?? '');
  useEffect(() => {
    setTextDraft(selected?.text ?? '');
  }, [selected?.selector, selected?.text]);
  const colorTokens = tokens.filter((t) => t.group === 'color' || /^#[0-9a-fA-F]{3,8}$/.test(t.value.trim()));
  const fontTokens = tokens.filter((t) => t.group === 'typography');

  return (
    <aside className={styles.studioInspector} data-testid="visual-inspector">
      <div className={styles.studioHead}>
        <b style={{ fontSize: 13 }}>Visual Inspector</b>
        <div style={{ display: 'flex', gap: 4 }}>
          <button
            type="button"
            className={`${styles.btn} ${styles.btnSm}`}
            disabled={!canUndo}
            onClick={onUndo}
            data-testid="visual-undo-btn"
            title="Undo visual edit"
          >
            <CanvasIcon name="undo" size={12} /> Undo
          </button>
          <button
            type="button"
            className={`${styles.btn} ${styles.btnSm}`}
            disabled={!canRedo}
            onClick={onRedo}
            data-testid="visual-redo-btn"
            title="Redo visual edit"
          >
            <CanvasIcon name="redo" size={12} /> Redo
          </button>
        </div>
      </div>

      {!selected ? (
        <div className={styles.studioEmpty}>
          Hover and click any element on the preview to inspect and customize its text, colors, typography, and spacing.
          <div style={{ marginTop: 8, fontSize: 11.5, color: 'var(--cv-mute)' }}>
            Need full HTML/CSS control? Switch to <b>Code</b> or <b>Split</b> in the top bar.
          </div>
        </div>
      ) : (
        <>
          {/* Breadcrumb */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center' }}>
            {selected.breadcrumb.map((b, i) => (
              <span key={b.selector} style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                {i > 0 && <CanvasIcon name="right" size={10} />}
                <button
                  type="button"
                  onClick={() => onSelectBreadcrumb(b.selector)}
                  className={`${styles.studioCrumb} ${i === selected.breadcrumb.length - 1 ? styles.studioCrumbOn : ''}`}
                >
                  {b.label}
                </button>
              </span>
            ))}
          </div>

          {/* Text */}
          {selected.hasOnlyText && (
            <section className={styles.studioSection}>
              <label className={styles.studioSectionTitle}>Text</label>
              <textarea
                rows={2}
                value={textDraft}
                data-testid="inspector-text-input"
                className={styles.studioTextarea}
                onChange={(e) => setTextDraft(e.target.value)}
                onBlur={() => {
                  if (selected && textDraft !== selected.text) onChangeText(textDraft);
                }}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && selected && textDraft !== selected.text) {
                    e.preventDefault();
                    onChangeText(textDraft);
                  }
                }}
              />
            </section>
          )}

          {/* Colors */}
          <section className={styles.studioSection}>
            <div className={styles.studioSectionTitle}>Colors</div>
            {(
              [
                ['color', 'Text color', selected.styles.color],
                ['background-color', 'Background', selected.styles.backgroundColor],
                ['border-color', 'Border', selected.styles.borderColor],
              ] as const
            ).map(([prop, label, curVal]) => (
              <div key={prop} style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ width: 70, fontSize: 11.5, color: 'var(--cv-mute)' }}>{label}</span>
                  <input
                    type="color"
                    aria-label={label}
                    data-testid={`inspector-${prop}-picker`}
                    value={rgbToHex(curVal)}
                    onChange={(e) => onChangeStyle(prop, e.target.value)}
                    style={{ width: 26, height: 26, border: 'none', padding: 0, cursor: 'pointer', background: 'none' }}
                  />
                  <input
                    type="text"
                    value={curVal}
                    data-testid={`inspector-${prop}-input`}
                    className={`${styles.studioInput} ${styles.studioMono}`}
                    onChange={(e) => onChangeStyle(prop, e.target.value)}
                    style={{ flex: 1, minWidth: 0, padding: '4px 7px' }}
                  />
                </div>
                {colorTokens.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, paddingLeft: 76 }}>
                    {colorTokens.slice(0, 8).map((t) => (
                      <button
                        key={t.name}
                        type="button"
                        title={`Use Design System token var(${t.name}) (${t.value})`}
                        onClick={() => onChangeStyle(prop, `var(${t.name})`)}
                        style={{
                          width: 18,
                          height: 18,
                          borderRadius: '50%',
                          border: '1px solid rgba(30,42,34,0.2)',
                          background: t.value,
                          cursor: 'pointer',
                          padding: 0,
                        }}
                      />
                    ))}
                  </div>
                )}
              </div>
            ))}
          </section>

          {/* Typography */}
          <section className={styles.studioSection}>
            <div className={styles.studioSectionTitle}>Typography</div>
            <div style={{ display: 'flex', gap: 6 }}>
              <label
                style={{
                  flex: 1,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 3,
                  fontSize: 11,
                  color: 'var(--cv-mute)',
                }}
              >
                Size
                <input
                  type="text"
                  value={selected.styles.fontSize}
                  data-testid="inspector-font-size"
                  className={styles.studioInput}
                  onChange={(e) => onChangeStyle('font-size', e.target.value)}
                />
              </label>
              <label
                style={{
                  flex: 1,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 3,
                  fontSize: 11,
                  color: 'var(--cv-mute)',
                }}
              >
                Weight
                <select
                  value={selected.styles.fontWeight}
                  className={styles.studioSelect}
                  onChange={(e) => onChangeStyle('font-weight', e.target.value)}
                >
                  {['400', '500', '600', '700', '800'].map((w) => (
                    <option key={w} value={w}>
                      {w}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11, color: 'var(--cv-mute)' }}>
              Font family
              <select
                value={selected.styles.fontFamily}
                className={styles.studioSelect}
                onChange={(e) => onChangeStyle('font-family', e.target.value)}
              >
                <option value={selected.styles.fontFamily}>Current ({selected.styles.fontFamily.slice(0, 24)})</option>
                <option value="'Plus Jakarta Sans', system-ui, sans-serif">Plus Jakarta Sans</option>
                <option value="Inter, system-ui, sans-serif">Inter</option>
                <option value="'JetBrains Mono', monospace">JetBrains Mono</option>
                <option value="Georgia, serif">Georgia Serif</option>
                {fontTokens.map((ft) => (
                  <option key={ft.name} value={`var(${ft.name})`}>
                    Token: {ft.name}
                  </option>
                ))}
              </select>
            </label>
            <div style={{ display: 'flex', gap: 6 }}>
              <label
                style={{
                  flex: 1,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 3,
                  fontSize: 11,
                  color: 'var(--cv-mute)',
                }}
              >
                Align
                <select
                  value={selected.styles.textAlign}
                  className={styles.studioSelect}
                  onChange={(e) => onChangeStyle('text-align', e.target.value)}
                >
                  {['left', 'center', 'right', 'justify'].map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
              </label>
              <label
                style={{
                  flex: 1,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 3,
                  fontSize: 11,
                  color: 'var(--cv-mute)',
                }}
              >
                Line height
                <input
                  type="text"
                  value={selected.styles.lineHeight}
                  className={styles.studioInput}
                  onChange={(e) => onChangeStyle('line-height', e.target.value)}
                />
              </label>
            </div>
          </section>

          {/* Layout & Spacing */}
          <section className={styles.studioSection}>
            <div className={styles.studioSectionTitle}>Layout</div>
            <div style={{ display: 'flex', gap: 6 }}>
              <label
                style={{
                  flex: 1,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 3,
                  fontSize: 11,
                  color: 'var(--cv-mute)',
                }}
              >
                Padding
                <input
                  type="text"
                  value={selected.styles.padding}
                  className={styles.studioInput}
                  onChange={(e) => onChangeStyle('padding', e.target.value)}
                />
              </label>
              <label
                style={{
                  flex: 1,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 3,
                  fontSize: 11,
                  color: 'var(--cv-mute)',
                }}
              >
                Margin
                <input
                  type="text"
                  value={selected.styles.margin}
                  className={styles.studioInput}
                  onChange={(e) => onChangeStyle('margin', e.target.value)}
                />
              </label>
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <label
                style={{
                  flex: 1,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 3,
                  fontSize: 11,
                  color: 'var(--cv-mute)',
                }}
              >
                Radius
                <input
                  type="text"
                  value={selected.styles.borderRadius}
                  data-testid="inspector-border-radius"
                  className={styles.studioInput}
                  onChange={(e) => onChangeStyle('border-radius', e.target.value)}
                />
              </label>
              <label
                style={{
                  flex: 1,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 3,
                  fontSize: 11,
                  color: 'var(--cv-mute)',
                }}
              >
                Opacity ({selected.styles.opacity})
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={Number(selected.styles.opacity) || 1}
                  onChange={(e) => onChangeStyle('opacity', e.target.value)}
                  style={{ accentColor: 'var(--cv-green)' }}
                />
              </label>
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={selected.styles.display !== 'none'}
                onChange={(e) => onChangeStyle('display', e.target.checked ? '' : 'none')}
                style={{ accentColor: 'var(--cv-green)' }}
              />
              Visible
            </label>
          </section>
        </>
      )}
    </aside>
  );
}
