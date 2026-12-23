import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CanvasIcon } from './CanvasIcon';
import styles from './Canvas.module.css';

export type ViewportCategory = 'desktop' | 'tablet' | 'phone' | 'custom';

export interface ViewportPreset {
  id: string;
  category: Exclude<ViewportCategory, 'custom'>;
  label: string;
  w: number; // 0 means 100% / fluid
  h: number;
}

export const VIEWPORT_PRESETS: ViewportPreset[] = [
  { id: 'desktop-1440', category: 'desktop', label: 'Desktop (1440 × 900)', w: 1440, h: 900 },
  { id: 'desktop-1280', category: 'desktop', label: 'Laptop (1280 × 800)', w: 1280, h: 800 },
  { id: 'desktop-1920', category: 'desktop', label: 'Full HD (1920 × 1080)', w: 1920, h: 1080 },
  { id: 'desktop-full', category: 'desktop', label: 'Full (100%)', w: 0, h: 0 },
  { id: 'tablet-mini', category: 'tablet', label: 'iPad Mini (768 × 1024)', w: 768, h: 1024 },
  { id: 'tablet-air', category: 'tablet', label: 'iPad Air (820 × 1180)', w: 820, h: 1180 },
  { id: 'tablet-pro', category: 'tablet', label: 'iPad Pro (1024 × 1366)', w: 1024, h: 1366 },
  { id: 'phone-android', category: 'phone', label: 'Android (360 × 800)', w: 360, h: 800 },
  { id: 'phone-se', category: 'phone', label: 'iPhone SE (375 × 667)', w: 375, h: 667 },
  { id: 'phone-15', category: 'phone', label: 'iPhone (390 × 844)', w: 390, h: 844 },
  { id: 'phone-max', category: 'phone', label: 'iPhone Pro Max (430 × 932)', w: 430, h: 932 },
];

export interface ViewportState {
  category: ViewportCategory;
  presetId: string;
  w: number;
  h: number;
  rotated: boolean;
  showFrame: boolean;
}

export const MIN_CUSTOM_DIM = 200;
export const MAX_CUSTOM_DIM = 3840;

/** Pick the default responsive viewport state for a board width. */
export function defaultViewportFor(boardWidth: number): ViewportState {
  if (boardWidth <= 480) {
    return { category: 'phone', presetId: 'phone-15', w: 390, h: 844, rotated: false, showFrame: false };
  }
  if (boardWidth <= 920) {
    return { category: 'tablet', presetId: 'tablet-air', w: 820, h: 1180, rotated: false, showFrame: false };
  }
  return { category: 'desktop', presetId: 'desktop-1280', w: 1280, h: 800, rotated: false, showFrame: false };
}

/** Return effective pixel width and height after applying orientation rotation. */
export function effectiveViewportDims(v: ViewportState): { w: number; h: number } {
  if (v.w <= 0) return { w: 0, h: 0 };
  return v.rotated ? { w: v.h || v.w, h: v.w } : { w: v.w, h: v.h };
}

interface ControlsProps {
  value: ViewportState;
  onChange: (next: ViewportState) => void;
  compact?: boolean;
}

/** Viewport preset selector (Desktop/Tablet/Phone/Custom), orientation toggle, and device mockup frame switch. */
export function ViewportControls({ value, onChange, compact }: ControlsProps) {
  const [open, setOpen] = useState(false);
  const [cw, setCw] = useState(String(value.w || 1280));
  const [ch, setCh] = useState(String(value.h || 800));
  const [err, setErr] = useState<string | null>(null);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number } | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        wrapRef.current &&
        !wrapRef.current.contains(target) &&
        (!menuRef.current || !menuRef.current.contains(target))
      ) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const dims = effectiveViewportDims(value);
  const selectCategory = (cat: Exclude<ViewportCategory, 'custom'>) => {
    const first =
      VIEWPORT_PRESETS.find(
        (p) => p.id === (cat === 'desktop' ? 'desktop-1280' : cat === 'tablet' ? 'tablet-air' : 'phone-15'),
      ) ?? VIEWPORT_PRESETS.find((p) => p.category === cat)!;
    onChange({
      ...value,
      category: cat,
      presetId: first.id,
      w: first.w,
      h: first.h,
      rotated: false,
    });
  };

  const applyCustom = () => {
    const nw = Number(cw);
    const nh = Number(ch);
    if (
      !Number.isFinite(nw) ||
      !Number.isFinite(nh) ||
      nw < MIN_CUSTOM_DIM ||
      nh < MIN_CUSTOM_DIM ||
      nw > MAX_CUSTOM_DIM ||
      nh > MAX_CUSTOM_DIM
    ) {
      setErr(`Width & height must be between ${MIN_CUSTOM_DIM} and ${MAX_CUSTOM_DIM} px.`);
      return;
    }
    setErr(null);
    onChange({
      ...value,
      category: 'custom',
      presetId: 'custom',
      w: Math.round(nw),
      h: Math.round(nh),
      rotated: false,
    });
    setOpen(false);
  };

  return (
    <div ref={wrapRef} style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
      <div className={styles.segmented} role="group" aria-label="Viewport category">
        {(['desktop', 'tablet', 'phone'] as const).map((cat) => (
          <button
            key={cat}
            type="button"
            aria-pressed={value.category === cat}
            onClick={() => selectCategory(cat)}
            title={cat[0].toUpperCase() + cat.slice(1)}
            data-testid={`viewport-cat-${cat}`}
          >
            <CanvasIcon name={cat} size={13} />
            {!compact && <span style={{ marginLeft: 3 }}>{cat[0].toUpperCase() + cat.slice(1)}</span>}
          </button>
        ))}
        <button
          type="button"
          aria-expanded={open}
          onClick={() => {
            setCw(String(dims.w || 1280));
            setCh(String(dims.h || 800));
            setErr(null);
            setOpen((v) => {
              const next = !v;
              if (next && wrapRef.current) {
                const r = wrapRef.current.getBoundingClientRect();
                setMenuPos({
                  top: Math.round(r.bottom + 6),
                  left: Math.min(Math.round(r.left), Math.max(8, window.innerWidth - 268)),
                });
              }
              return next;
            });
          }}
          title="Choose device preset or custom dimensions"
          data-testid="viewport-presets-btn"
          style={{
            fontSize: 11.5,
            fontVariantNumeric: 'tabular-nums',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 3,
          }}
        >
          {dims.w > 0 ? `${dims.w}×${dims.h}` : '100%'}
          <CanvasIcon name="down" size={11} />
        </button>
      </div>

      {value.category !== 'desktop' && dims.w > 0 && (
        <button
          type="button"
          className={`${styles.btn} ${styles.btnSm} ${value.rotated ? styles.btnOn : ''}`}
          aria-pressed={value.rotated}
          onClick={() => onChange({ ...value, rotated: !value.rotated })}
          title="Rotate orientation (Portrait ↔ Landscape)"
          aria-label="Rotate orientation"
          data-testid="viewport-rotate-btn"
          style={{ padding: '5px 7px' }}
        >
          <CanvasIcon name="rotate" size={13} />
        </button>
      )}

      <button
        type="button"
        className={`${styles.btn} ${styles.btnSm} ${value.showFrame ? styles.btnOn : ''}`}
        aria-pressed={value.showFrame}
        onClick={() => onChange({ ...value, showFrame: !value.showFrame })}
        title="Toggle device mockup frame"
        data-testid="viewer-device-frame-toggle"
      >
        <CanvasIcon name="frame" size={13} /> Frame
      </button>

      {open &&
        (() => {
          const menuNode = (
            <div
              ref={menuRef}
              className={styles.menu}
              role="dialog"
              aria-label="Viewport presets"
              data-testid="viewport-presets-menu"
              style={{
                ...(menuPos
                  ? { position: 'fixed', top: menuPos.top, left: menuPos.left, zIndex: 9500 }
                  : { position: 'absolute', top: 'calc(100% + 6px)', left: 0, zIndex: 90 }),
                minWidth: 250,
                maxHeight: 380,
                overflowY: 'auto',
                padding: 8,
              }}
            >
              {(['desktop', 'tablet', 'phone'] as const).map((cat) => (
                <div key={cat} style={{ marginBottom: 6 }}>
                  <div
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      textTransform: 'uppercase',
                      color: 'var(--lk-text-muted, #5b6b60)',
                      padding: '2px 6px',
                    }}
                  >
                    {cat}
                  </div>
                  {VIEWPORT_PRESETS.filter((p) => p.category === cat).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className={styles.menuItem}
                      aria-pressed={value.presetId === p.id}
                      style={{
                        fontWeight: value.presetId === p.id ? 600 : 400,
                        background: value.presetId === p.id ? 'var(--lk-accent-soft, #eef6f0)' : undefined,
                      }}
                      onClick={() => {
                        onChange({
                          ...value,
                          category: p.category,
                          presetId: p.id,
                          w: p.w,
                          h: p.h,
                          rotated: false,
                        });
                        setOpen(false);
                      }}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              ))}
              <div style={{ borderTop: '1px solid var(--lk-border, #e3e8e5)', paddingTop: 8, marginTop: 4 }}>
                <div
                  style={{
                    fontSize: 10,
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    color: 'var(--lk-text-muted, #5b6b60)',
                    padding: '0 4px 4px',
                  }}
                >
                  Custom (px)
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  <input
                    type="number"
                    aria-label="Custom width"
                    data-testid="viewport-custom-w"
                    className={styles.studioInput}
                    value={cw}
                    onChange={(e) => setCw(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && applyCustom()}
                    style={{ width: 76, padding: '4px 6px' }}
                  />
                  <span style={{ fontSize: 12, color: 'var(--cv-mute)' }}>×</span>
                  <input
                    type="number"
                    aria-label="Custom height"
                    data-testid="viewport-custom-h"
                    className={styles.studioInput}
                    value={ch}
                    onChange={(e) => setCh(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && applyCustom()}
                    style={{ width: 76, padding: '4px 6px' }}
                  />
                  <button
                    type="button"
                    className={`${styles.btn} ${styles.btnSm} ${styles.btnPrimary}`}
                    onClick={applyCustom}
                    data-testid="viewport-custom-apply"
                  >
                    Apply
                  </button>
                </div>
                {err && (
                  <div
                    data-testid="viewport-custom-error"
                    style={{ color: 'var(--lk-danger, #b42318)', fontSize: 11, marginTop: 4 }}
                  >
                    {err}
                  </div>
                )}
              </div>
            </div>
          );
          return menuPos ? createPortal(menuNode, document.body) : menuNode;
        })()}
    </div>
  );
}

interface FrameProps {
  category: ViewportCategory;
  showFrame: boolean;
  rotated?: boolean;
  title?: string;
  children: ReactNode;
}

/** Optional Phone, Tablet, or Desktop browser mockup bezel wrapping a board preview. */
export function DeviceFrame({ category, showFrame, rotated, title, children }: FrameProps) {
  if (!showFrame) return <>{children}</>;

  if (category === 'phone') {
    return (
      <div
        data-testid="device-frame-phone"
        style={{
          position: 'relative',
          padding: rotated ? '14px 28px' : '28px 14px 22px',
          borderRadius: 40,
          background: 'linear-gradient(145deg, #222925 0%, #111613 100%)',
          border: '2px solid #3c4a42',
          boxShadow: '0 22px 60px rgba(0,0,0,0.55), inset 0 0 0 2px rgba(255,255,255,0.06)',
          display: 'inline-flex',
          flexDirection: 'column',
          alignItems: 'center',
        }}
      >
        {!rotated && (
          <div
            style={{
              width: 84,
              height: 16,
              borderRadius: 10,
              background: '#050706',
              marginBottom: 10,
              boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.08)',
            }}
          />
        )}
        <div style={{ borderRadius: 24, overflow: 'hidden', background: '#fff' }}>{children}</div>
        {!rotated && (
          <div
            style={{
              width: 110,
              height: 4,
              borderRadius: 4,
              background: 'rgba(255,255,255,0.35)',
              marginTop: 10,
            }}
          />
        )}
      </div>
    );
  }

  if (category === 'tablet') {
    return (
      <div
        data-testid="device-frame-tablet"
        style={{
          position: 'relative',
          padding: rotated ? '16px 26px' : '24px 16px',
          borderRadius: 28,
          background: 'linear-gradient(145deg, #222925 0%, #121714 100%)',
          border: '2px solid #3c4a42',
          boxShadow: '0 22px 60px rgba(0,0,0,0.5), inset 0 0 0 2px rgba(255,255,255,0.05)',
          display: 'inline-flex',
          flexDirection: 'column',
          alignItems: 'center',
        }}
      >
        <div
          style={{
            width: 8,
            height: 8,
            borderRadius: '50%',
            background: '#0a0f0c',
            border: '1px solid #3c4a42',
            marginBottom: 8,
          }}
        />
        <div style={{ borderRadius: 12, overflow: 'hidden', background: '#fff' }}>{children}</div>
      </div>
    );
  }

  return (
    <div
      data-testid="device-frame-desktop"
      style={{
        borderRadius: 12,
        overflow: 'hidden',
        border: '1px solid #3a4a3e',
        background: '#1c241f',
        boxShadow: '0 22px 60px rgba(0,0,0,0.5)',
        display: 'inline-flex',
        flexDirection: 'column',
      }}
    >
      <div
        style={{
          height: 28,
          padding: '0 12px',
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          background: '#253129',
          borderBottom: '1px solid #334238',
        }}
      >
        <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#ff5f57' }} />
        <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#febc2e' }} />
        <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#28c840' }} />
        <span
          style={{
            marginLeft: 10,
            padding: '2px 10px',
            borderRadius: 6,
            background: 'rgba(255,255,255,0.07)',
            color: '#c4d2c8',
            fontSize: 11,
            maxWidth: 280,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {title || 'Preview'}
        </span>
      </div>
      <div style={{ background: '#fff' }}>{children}</div>
    </div>
  );
}
