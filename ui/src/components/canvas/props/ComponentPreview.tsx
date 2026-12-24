import type { DesignComponent, DesignToken } from '../../../api/canvases';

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

/** How a component looks, drawn by itself; nothing in it runs. */
export function ComponentPreview({ component, tokens }: { component: DesignComponent; tokens: DesignToken[] }) {
  return <iframe title={`Preview ${component.name}`} sandbox="" tabIndex={-1} srcDoc={previewDoc(component, tokens)} />;
}
