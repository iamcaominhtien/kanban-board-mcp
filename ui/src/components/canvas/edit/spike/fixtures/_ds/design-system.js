(function() {
  if (window.__kbDesignSystemLoaded) return;
  window.__kbDesignSystemLoaded = true;
  var components = [{"tag":"ds-button","html":"<button part=\"b\"><slot>Button</slot></button>","css":"button{font:600 14px system-ui,sans-serif;padding:10px 18px;border-radius:8px;border:0;background:var(--brand);color:#fff}"},{"tag":"ds-card","html":"<section><h3><slot name=\"title\">Title</slot></h3><div><slot></slot></div></section>","css":":host{display:block}section{border:1px solid #d7e2da;border-radius:12px;padding:16px;background:#fff;font-family:system-ui,sans-serif}h3{margin:0 0 8px;color:var(--brand);font-size:17px}"}];
  components.forEach(function(c) {
    if (!c || !c.tag || customElements.get(c.tag)) return;
    class KbDsElement extends HTMLElement {
      constructor() {
        super();
        var root = this.attachShadow({ mode: 'open' });
        var style = document.createElement('style');
        style.textContent = c.css || '';
        var tpl = document.createElement('template');
        tpl.innerHTML = c.html || '<slot></slot>';
        root.appendChild(style);
        root.appendChild(tpl.content.cloneNode(true));
      }
    }
    try { customElements.define(c.tag, KbDsElement); } catch (e) {}
  });
  window.addEventListener('message', function(ev) {
    // only the board that shows this frame: a page of the same server, or of the desktop app, which is a file
    if (ev.source !== window.parent) return;
    if (ev.origin !== window.location.origin && ev.origin !== 'null' && ev.origin !== 'file://') return;
    var d = ev.data;
    if (!d || typeof d !== 'object') return;
    if (d.type === 'kb-ds-tokens' && d.tokens && typeof d.tokens === 'object') {
      var rootStyle = document.documentElement.style;
      Object.keys(d.tokens).forEach(function(k) {
        if (k.indexOf('--') === 0) rootStyle.setProperty(k, String(d.tokens[k]));
      });
    }
  });
})();
