/**
 * Live Design System showcase frames generated on a Canvas "Design System" page.
 * Each frame reads live from `/api/canvases/{canvasId}/design-system` and listens to
 * `kb-ds-tokens` postMessage updates so editing any token or component updates the
 * showcase frames automatically — and users can comment directly on any swatch,
 * type scale row, or component for AI to update.
 */

export interface DesignSystemFrameSpec {
  name: string;
  w: number;
  h: number;
  x: number;
  y: number;
  html: string;
}

const BASE_HEAD = `<meta charset="utf-8" />
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500;600&display=swap" rel="stylesheet" />
<style>
  *, *::before, *::after { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    background: #FFFFFF;
    color: #1E2A22;
    font-family: var(--font-sans, 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif);
    -webkit-font-smoothing: antialiased;
  }
  .sheet {
    width: 100%;
    min-height: 100%;
    padding: 64px 72px 72px;
    display: flex;
    flex-direction: column;
    gap: 40px;
    background: #FFFFFF;
  }
  .eyebrow {
    font-family: var(--font-mono, 'JetBrains Mono', monospace);
    font-size: 12.5px;
    font-weight: 500;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: #2E6F40;
  }
  h1 {
    margin: 6px 0 0;
    font-size: 42px;
    font-weight: 800;
    letter-spacing: -0.025em;
    line-height: 1.12;
    color: #1E2A22;
  }
  .lead {
    margin: 10px 0 0;
    font-size: 15.5px;
    line-height: 1.55;
    color: #5B6B60;
    max-width: 720px;
  }
  .sec-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    padding-bottom: 12px;
    border-bottom: 1px solid #E3E8E5;
    margin-bottom: 18px;
  }
  .sec-title {
    font-size: 14px;
    font-weight: 700;
    color: #1E2A22;
  }
  .sec-meta {
    font-family: var(--font-mono, 'JetBrains Mono', monospace);
    font-size: 12px;
    color: #5B6B60;
  }
  .empty {
    padding: 36px 24px;
    border: 1.5px dashed #DCE6DF;
    border-radius: 16px;
    background: #F6FAF7;
    color: #5B6B60;
    font-size: 14px;
    text-align: center;
    line-height: 1.6;
  }
</style>`;

function buildColorsHtml(canvasId: string): string {
  const safeId = JSON.stringify(canvasId);
  return `<!doctype html>
<html lang="en">
<head>
${BASE_HEAD}
<style>
  .brand-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
    gap: 20px;
  }
  .swatch-lg {
    height: 204px;
    border-radius: 16px;
    padding: 20px;
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
    gap: 4px;
    border: 1px solid rgba(30, 42, 34, 0.08);
    transition: transform 0.15s ease;
  }
  .neutral-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(185px, 1fr));
    gap: 16px;
  }
  .swatch-sm {
    height: 132px;
    border-radius: 14px;
    padding: 16px;
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
    gap: 3px;
    border: 1px solid rgba(30, 42, 34, 0.1);
  }
  .sw-name {
    font-size: 13.5px;
    font-weight: 700;
    line-height: 1.3;
  }
  .sw-var {
    font-family: var(--font-mono, 'JetBrains Mono', monospace);
    font-size: 11.5px;
    opacity: 0.78;
  }
  .sw-hex {
    font-family: var(--font-mono, 'JetBrains Mono', monospace);
    font-size: 13px;
    font-weight: 600;
    letter-spacing: 0.02em;
    margin-top: 2px;
  }
  .pill-row {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
  }
  .role-pill {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 7px 14px;
    border-radius: 999px;
    background: #F6FAF7;
    border: 1px solid #DCE6DF;
    font-size: 12.5px;
    font-weight: 500;
    color: #1E2A22;
  }
  .role-dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    border: 1px solid rgba(30, 42, 34, 0.16);
    flex-shrink: 0;
  }
</style>
</head>
<body>
  <div class="sheet">
    <header>
      <div class="eyebrow">Design System · Colors</div>
      <h1>Colors &amp; Palette</h1>
      <p class="lead">Live color tokens shared across every frame on this canvas. Comment directly on any swatch to ask AI to adjust it, or edit in the Design System panel — all screens update together.</p>
    </header>
    <section>
      <div class="sec-head">
        <span class="sec-title">Brand &amp; Accent Colors</span>
        <span class="sec-meta" id="brand-count"></span>
      </div>
      <div class="brand-grid" id="brand-grid"></div>
    </section>
    <section id="neutral-sec">
      <div class="sec-head">
        <span class="sec-title">Neutrals &amp; Surfaces</span>
        <span class="sec-meta" id="neutral-count"></span>
      </div>
      <div class="neutral-grid" id="neutral-grid"></div>
    </section>
    <section id="roles-sec">
      <div class="pill-row" id="pill-row"></div>
    </section>
  </div>
<script>
(function () {
  var CID = ${safeId};
  var state = { tokens: [] };

  function isLightHex(hex) {
    var m = /^#?([0-9a-f]{6})$/i.exec((hex || '').trim());
    if (!m) return true;
    var n = parseInt(m[1], 16);
    var r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    return (0.299 * r + 0.587 * g + 0.114 * b) > 158;
  }

  function isNeutralToken(t) {
    var k = (t.name + ' ' + (t.label || '')).toLowerCase();
    return /bg|background|surface|border|line|neutral|text|ink|muted|gray|grey/.test(k);
  }

  function escapeHtml(s) {
    return String(s || '').replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }

  function render() {
    var colors = (state.tokens || []).filter(function (t) {
      return t.group === 'color' || /^#[0-9a-f]{3,8}$/i.test((t.value || '').trim());
    });
    var brand = colors.filter(function (t) { return !isNeutralToken(t); });
    var neutral = colors.filter(isNeutralToken);
    if (brand.length === 0 && neutral.length > 0) {
      brand = neutral;
      neutral = [];
    }

    var brandEl = document.getElementById('brand-grid');
    var neutralEl = document.getElementById('neutral-grid');
    var neutralSec = document.getElementById('neutral-sec');
    var pillEl = document.getElementById('pill-row');
    document.getElementById('brand-count').textContent = brand.length + ' tokens';
    document.getElementById('neutral-count').textContent = neutral.length + ' tokens';

    if (colors.length === 0) {
      brandEl.innerHTML = '<div class="empty">No color tokens yet. Add colors in the Design System panel or ask AI to define a palette.</div>';
      neutralSec.style.display = 'none';
      pillEl.innerHTML = '';
      return;
    }

    brandEl.innerHTML = brand.map(function (t) {
      var fg = isLightHex(t.value) ? '#1E2A22' : '#FFFFFF';
      var title = t.label || t.name.replace(/^--/, '').replace(/-/g, ' ');
      return '<div class="swatch-lg" style="background:' + escapeHtml(t.value) + ';color:' + fg + '">'
        + '<div class="sw-name">' + escapeHtml(title) + '</div>'
        + '<div class="sw-var">' + escapeHtml(t.name) + '</div>'
        + '<div class="sw-hex">' + escapeHtml((t.value || '').toUpperCase()) + '</div>'
        + '</div>';
    }).join('');

    if (neutral.length > 0) {
      neutralSec.style.display = '';
      neutralEl.innerHTML = neutral.map(function (t) {
        var fg = isLightHex(t.value) ? '#1E2A22' : '#FFFFFF';
        var title = t.label || t.name.replace(/^--/, '').replace(/-/g, ' ');
        return '<div class="swatch-sm" style="background:' + escapeHtml(t.value) + ';color:' + fg + '">'
          + '<div class="sw-name">' + escapeHtml(title) + '</div>'
          + '<div class="sw-var">' + escapeHtml(t.name) + '</div>'
          + '<div class="sw-hex">' + escapeHtml((t.value || '').toUpperCase()) + '</div>'
          + '</div>';
      }).join('');
    } else {
      neutralSec.style.display = 'none';
    }

    pillEl.innerHTML = colors.slice(0, 8).map(function (t) {
      var title = t.label || t.name.replace(/^--/, '');
      return '<span class="role-pill"><span class="role-dot" style="background:' + escapeHtml(t.value) + '"></span>' + escapeHtml(title) + '</span>';
    }).join('');
  }

  fetch('../../../../design-system')
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (ds) { if (ds) { state = ds; render(); } })
    .catch(function () {});

  window.addEventListener('message', function (ev) {
    if (ev.source !== window.parent) return;
    if (ev.origin !== window.location.origin && ev.origin !== 'null' && ev.origin !== 'file://') return;
    if (!ev.data || ev.data.type !== 'kb-ds-tokens' || !ev.data.tokens) return;
    var map = ev.data.tokens;
    state.tokens = (state.tokens || []).map(function (t) {
      return map[t.name] ? Object.assign({}, t, { value: map[t.name] }) : t;
    });
    render();
  });
})();
</script>
</body>
</html>`;
}

function buildTypographyHtml(canvasId: string): string {
  const safeId = JSON.stringify(canvasId);
  return `<!doctype html>
<html lang="en">
<head>
${BASE_HEAD}
<style>
  .type-row {
    display: grid;
    grid-template-columns: 168px 1fr;
    align-items: baseline;
    gap: 24px;
    padding: 18px 0;
    border-bottom: 1px solid #EDF2EE;
  }
  .type-row:last-child { border-bottom: none; }
  .type-label {
    font-size: 12.5px;
    font-weight: 500;
    color: #5B6B60;
  }
  .code-pill {
    display: inline-block;
    padding: 4px 10px;
    border-radius: 6px;
    background: #F6FAF7;
    border: 1px solid #DCE6DF;
    font-family: var(--font-mono, 'JetBrains Mono', monospace);
    font-size: 13px;
    color: #1E2A22;
  }
  .token-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
    gap: 16px;
  }
  .token-card {
    padding: 18px;
    border-radius: 14px;
    border: 1px solid #E3E8E5;
    background: #F6FAF7;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .radius-demo {
    height: 54px;
    background: #FFFFFF;
    border: 2px solid var(--color-primary, #2E6F40);
  }
  .token-meta {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 8px;
  }
  .token-key {
    font-family: var(--font-mono, 'JetBrains Mono', monospace);
    font-size: 12px;
    font-weight: 600;
    color: #1E2A22;
  }
  .token-val {
    font-family: var(--font-mono, 'JetBrains Mono', monospace);
    font-size: 11.5px;
    color: #5B6B60;
  }
</style>
</head>
<body>
  <div class="sheet">
    <header>
      <div class="eyebrow">Design System · Foundations</div>
      <h1>Typography &amp; Scale</h1>
      <p class="lead">Type hierarchy, radii, and layout foundations derived from your active Design System tokens. Comment on any level to adjust font family, weight, or spacing.</p>
    </header>
    <section>
      <div class="sec-head">
        <span class="sec-title">Typography</span>
        <span class="sec-meta" id="font-summary">UI — Plus Jakarta Sans · Code — JetBrains Mono</span>
      </div>
      <div class="type-row">
        <span class="type-label">Display / 800</span>
        <span style="font-size:36px;font-weight:800;letter-spacing:-0.025em;line-height:1.15;">Board title</span>
      </div>
      <div class="type-row">
        <span class="type-label">H1 / 700</span>
        <span style="font-size:26px;font-weight:700;letter-spacing:-0.015em;line-height:1.25;">Column heading</span>
      </div>
      <div class="type-row">
        <span class="type-label">H2 / 600</span>
        <span style="font-size:19px;font-weight:600;line-height:1.35;">Card title</span>
      </div>
      <div class="type-row">
        <span class="type-label">Body / 500</span>
        <span style="font-size:15px;font-weight:500;line-height:1.5;">Assignee, due date, priority</span>
      </div>
      <div class="type-row">
        <span class="type-label">Body / 400</span>
        <span style="font-size:14.5px;font-weight:400;color:#3F4B45;line-height:1.6;">Ticket description text runs here, comfortable for reading across desktop and mobile.</span>
      </div>
      <div class="type-row">
        <span class="type-label">Caption / 500</span>
        <span style="font-size:12px;font-weight:600;letter-spacing:0.06em;text-transform:uppercase;color:#5B6B60;">BACKLOG · 4 TICKETS</span>
      </div>
      <div class="type-row">
        <span class="type-label">Code / mono</span>
        <span><span class="code-pill">KBM-42</span></span>
      </div>
    </section>
    <section>
      <div class="sec-head">
        <span class="sec-title">Radius, Spacing &amp; Other Tokens</span>
        <span class="sec-meta" id="misc-count"></span>
      </div>
      <div class="token-grid" id="misc-grid"></div>
    </section>
  </div>
<script>
(function () {
  var CID = ${safeId};
  function escapeHtml(s) {
    return String(s || '').replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function render(ds) {
    var tokens = (ds && ds.tokens) || [];
    var fonts = tokens.filter(function (t) { return t.group === 'typography'; });
    if (fonts.length > 0) {
      document.getElementById('font-summary').textContent = fonts.map(function (f) {
        return (f.label || f.name) + ' — ' + f.value.split(',')[0].replace(/['"]/g, '');
      }).join(' · ');
    }
    var misc = tokens.filter(function (t) { return t.group !== 'color' && t.group !== 'typography'; });
    document.getElementById('misc-count').textContent = misc.length + ' tokens';
    var grid = document.getElementById('misc-grid');
    if (misc.length === 0) {
      grid.innerHTML = '<div class="empty">Add radius, spacing, or shadow tokens in the Design System panel to preview them here.</div>';
      return;
    }
    grid.innerHTML = misc.map(function (t) {
      var isRad = t.group === 'radius' || /radius/i.test(t.name);
      var preview = isRad
        ? '<div class="radius-demo" style="border-radius:' + escapeHtml(t.value) + '"></div>'
        : '<div class="radius-demo" style="border-radius:10px;display:grid;place-items:center;font-family:var(--font-mono);font-size:13px;color:#2E6F40;">' + escapeHtml(t.value) + '</div>';
      return '<div class="token-card">' + preview
        + '<div class="token-meta"><span class="token-key">' + escapeHtml(t.name) + '</span><span class="token-val">' + escapeHtml(t.value) + '</span></div>'
        + '</div>';
    }).join('');
  }
  fetch('../../../../design-system')
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (ds) { if (ds) render(ds); })
    .catch(function () {});
})();
</script>
</body>
</html>`;
}

function buildComponentsHtml(canvasId: string): string {
  const safeId = JSON.stringify(canvasId);
  return `<!doctype html>
<html lang="en">
<head>
${BASE_HEAD}
<style>
  .comp-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(480px, 1fr));
    gap: 24px;
  }
  .comp-card {
    border-radius: 16px;
    border: 1px solid #DCE6DF;
    background: #FFFFFF;
    overflow: hidden;
    display: flex;
    flex-direction: column;
  }
  .comp-stage {
    min-height: 156px;
    padding: 32px 24px;
    background-color: #F6FAF7;
    background-image: radial-gradient(#D5E1D9 1px, transparent 1px);
    background-size: 16px 16px;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 14px;
    flex-wrap: wrap;
    border-bottom: 1px solid #E3E8E5;
  }
  .comp-info {
    padding: 18px 20px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .comp-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }
  .comp-name {
    font-size: 16px;
    font-weight: 700;
    color: #1E2A22;
  }
  .comp-tag {
    font-family: var(--font-mono, 'JetBrains Mono', monospace);
    font-size: 12px;
    font-weight: 600;
    padding: 3px 9px;
    border-radius: 6px;
    background: #E6F4EA;
    color: #2E6F40;
    border: 1px solid #C6E5CE;
  }
  .comp-desc {
    font-size: 13.5px;
    color: #5B6B60;
    line-height: 1.5;
  }
</style>
</head>
<body>
  <div class="sheet">
    <header>
      <div class="eyebrow">Design System · Components</div>
      <h1>Reusable Components</h1>
      <p class="lead">Every component below is live and shared across all screens on this canvas. Pin or highlight any component to ask AI to refine its look — changes propagate everywhere automatically.</p>
    </header>
    <section>
      <div class="sec-head">
        <span class="sec-title">Component Showcase</span>
        <span class="sec-meta" id="comp-count"></span>
      </div>
      <div class="comp-grid" id="comp-grid"></div>
    </section>
  </div>
<script>
(function () {
  var CID = ${safeId};
  function escapeHtml(s) {
    return String(s || '').replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function render(ds) {
    var comps = (ds && ds.components) || [];
    document.getElementById('comp-count').textContent = comps.length + ' components';
    var grid = document.getElementById('comp-grid');
    if (comps.length === 0) {
      grid.innerHTML = '<div class="empty">No reusable components defined yet. Add one in the Design System panel or ask AI to create shared buttons, badges, or cards.</div>';
      return;
    }
    grid.innerHTML = comps.map(function (c) {
      var tag = (c.tag || 'ds-item').replace(/[^a-z0-9-]/gi, '');
      var sample = escapeHtml(c.name || 'Sample');
      return '<div class="comp-card">'
        + '<div class="comp-stage"><' + tag + '>' + sample + '</' + tag + '></div>'
        + '<div class="comp-info">'
        + '<div class="comp-top"><span class="comp-name">' + escapeHtml(c.name || tag) + '</span><span class="comp-tag">&lt;' + escapeHtml(tag) + '&gt;</span></div>'
        + (c.description ? '<div class="comp-desc">' + escapeHtml(c.description) + '</div>' : '')
        + '</div></div>';
    }).join('');
  }
  fetch('../../../../design-system')
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (ds) { if (ds) render(ds); })
    .catch(function () {});
})();
</script>
</body>
</html>`;
}

/** Build the 3 live Design System showcase frames (Colors, Typography & Foundations, Components) for a canvas. */
export function buildDesignSystemFrames(canvasId: string): DesignSystemFrameSpec[] {
  return [
    {
      name: 'Colors & Palette',
      w: 1240,
      h: 980,
      x: 0,
      y: 0,
      html: buildColorsHtml(canvasId),
    },
    {
      name: 'Typography & Foundations',
      w: 1240,
      h: 1080,
      x: 1320,
      y: 0,
      html: buildTypographyHtml(canvasId),
    },
    {
      name: 'Components',
      w: 1240,
      h: 1020,
      x: 2640,
      y: 0,
      html: buildComponentsHtml(canvasId),
    },
  ];
}
