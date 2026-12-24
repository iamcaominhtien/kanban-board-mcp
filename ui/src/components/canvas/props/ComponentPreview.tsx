import { useLayoutEffect, useRef, useState } from 'react';
import type { DesignComponent, DesignToken } from '../../../api/canvases';
import own from '../shell/Styles.module.css';

function previewDoc(comp: DesignComponent, tokens: DesignToken[]): string {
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

/** The height a preview has on a card and in the dialog. */
const HIGH = 84;
/** Room around the component inside its preview, for its padding and shadow. */
const AROUND = 40;

/** The size a component's markup asks for, in pixels; 0 where it takes what there is. */
function askedSize(html: string): { w: number; h: number } {
  const root = new DOMParser().parseFromString(html, 'text/html').body.firstElementChild as HTMLElement | null;
  const px = (v = '') => (v.endsWith('px') ? parseFloat(v) : 0);
  return { w: px(root?.style.width), h: px(root?.style.height) };
}

/** How a component looks, drawn by itself and made small when it does not fit; nothing in it runs. */
export function ComponentPreview({ component, tokens }: { component: DesignComponent; tokens: DesignToken[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(0);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    setRoom(el.clientWidth);
    if (typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(() => setRoom(el.clientWidth));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  const asked = askedSize(component.html);
  const wide = Math.max(room, asked.w && asked.w + AROUND);
  const high = Math.max(HIGH, asked.h && asked.h + AROUND);
  const k = room ? Math.min(1, room / wide, HIGH / high) : 1;
  return (
    <div ref={box} className={own.preview}>
      <iframe
        title={`Preview ${component.name}`}
        sandbox=""
        tabIndex={-1}
        srcDoc={previewDoc(component, tokens)}
        style={
          k < 1
            ? {
                width: wide,
                height: high,
                transform: `scale(${k})`,
                left: (room - wide * k) / 2,
                top: (HIGH - high * k) / 2,
              }
            : undefined
        }
      />
    </div>
  );
}
