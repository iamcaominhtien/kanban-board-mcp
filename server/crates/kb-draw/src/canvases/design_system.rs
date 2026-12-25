//! Canvas Design System: shared design tokens (CSS variables), shared CSS, and reusable custom-element components
//! (`<ds-*>`) stored on a canvas (`doc.designSystem`) or inherited from a master canvas (`source_canvas_id`).
//!
//! When a canvas has an active Design System (`rev > 0`), the server auto-injects its stylesheet and script into every
//! HTML board of the canvas, and exposes a compact 2-tier summary for AI agents via MCP.

use std::collections::{BTreeSet, HashSet};

use kb_base::pytext;
use kb_db::Session;
use kb_doctext::docs_text::DocsError;
use regex::Regex;
use serde_json::{Map, Value, json};

use super::content::Files;
use super::rows::{get_row, member_role, persist, touch};
use super::{Doc, list, read_doc, serial, write_doc};
use crate::Result;

/// Maximum number of design tokens stored in one Design System.
pub const MAX_TOKENS: usize = 500;
/// Maximum number of reusable components stored in one Design System.
pub const MAX_COMPONENTS: usize = 200;
/// Maximum byte length of `shared_css`.
pub const MAX_SHARED_CSS_BYTES: usize = 200_000;
/// Maximum byte length of one component's HTML or CSS.
pub const MAX_COMPONENT_BODY_BYTES: usize = 64_000;

fn valid_token_name(name: &str) -> bool {
    let Some(rest) = name.strip_prefix("--") else { return false };
    !rest.is_empty() && rest.len() <= 80 && rest.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_'))
}

fn valid_component_tag(tag: &str) -> bool {
    let t = tag.trim();
    t.len() >= 3
        && t.len() <= 64
        && t.contains('-')
        && t.as_bytes()[0].is_ascii_lowercase()
        && t.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
        && !t.ends_with('-')
}

fn sanitize_str(v: Option<&Value>, max_chars: usize) -> String {
    v.and_then(Value::as_str).map(|s| s.trim().chars().take(max_chars).collect()).unwrap_or_default()
}

/// Normalize and validate a Design System payload, bumping `rev` from `prev_rev`.
///
/// # Errors
/// Returns `422 invalid_design_system` if a token name, component tag, or `source_canvas_id` is malformed.
pub fn clean_design_system(raw: &Value, canvas_id: &str, prev_rev: i64) -> Result<Map<String, Value>> {
    let Some(obj) = raw.as_object() else {
        return Err(DocsError::new(422, "invalid_design_system", "Design System must be a JSON object.").into());
    };
    let source_canvas_id = obj
        .get("source_canvas_id")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string);
    if let Some(ref src) = source_canvas_id {
        if src == canvas_id {
            return Err(DocsError::new(
                422,
                "invalid_design_system",
                "A canvas cannot link its Design System to itself.",
            )
            .into());
        }
        super::id_part("canvas", src)?;
    }

    let mut tokens: Vec<Value> = Vec::new();
    let mut seen_tokens: HashSet<String> = HashSet::new();
    if let Some(arr) = obj.get("tokens").and_then(Value::as_array) {
        for item in arr.iter().take(MAX_TOKENS) {
            let Some(m) = item.as_object() else { continue };
            let raw_name = sanitize_str(m.get("name"), 84);
            let name = if raw_name.starts_with("--") { raw_name } else { format!("--{raw_name}") };
            if !valid_token_name(&name) || !seen_tokens.insert(name.clone()) {
                continue;
            }
            let value = sanitize_str(m.get("value"), 500);
            if value.is_empty() || value.contains(';') || value.contains('}') {
                continue;
            }
            let group = {
                let g = sanitize_str(m.get("group"), 40).to_ascii_lowercase();
                if g.is_empty() { "other".to_string() } else { g }
            };
            let label = sanitize_str(m.get("label"), 120);
            let description = sanitize_str(m.get("description"), 240);
            let mut entry = Map::new();
            entry.insert("name".into(), json!(name));
            entry.insert("value".into(), json!(value));
            entry.insert("group".into(), json!(group));
            if !label.is_empty() {
                entry.insert("label".into(), json!(label));
            }
            if !description.is_empty() {
                entry.insert("description".into(), json!(description));
            }
            tokens.push(Value::Object(entry));
        }
    }

    let shared_css: String =
        obj.get("shared_css").and_then(Value::as_str).unwrap_or("").chars().take(MAX_SHARED_CSS_BYTES).collect();

    let mut components: Vec<Value> = Vec::new();
    let mut seen_tags: HashSet<String> = HashSet::new();
    if let Some(arr) = obj.get("components").and_then(Value::as_array) {
        for item in arr.iter().take(MAX_COMPONENTS) {
            let Some(m) = item.as_object() else { continue };
            let tag = sanitize_str(m.get("tag"), 64).to_ascii_lowercase();
            if !valid_component_tag(&tag) || !seen_tags.insert(tag.clone()) {
                continue;
            }
            let name = {
                let n = sanitize_str(m.get("name"), 120);
                if n.is_empty() { tag.clone() } else { n }
            };
            let description = sanitize_str(m.get("description"), 400);
            let html: String =
                m.get("html").and_then(Value::as_str).unwrap_or("").chars().take(MAX_COMPONENT_BODY_BYTES).collect();
            let css: String =
                m.get("css").and_then(Value::as_str).unwrap_or("").chars().take(MAX_COMPONENT_BODY_BYTES).collect();
            let props: Vec<Value> = m
                .get("props")
                .and_then(Value::as_array)
                .map(|a| {
                    a.iter()
                        .filter_map(Value::as_str)
                        .map(|s| s.trim().chars().take(60).collect::<String>())
                        .filter(|s| !s.is_empty())
                        .take(32)
                        .map(Value::String)
                        .collect()
                })
                .unwrap_or_default();
            let slots: Vec<Value> = m
                .get("slots")
                .and_then(Value::as_array)
                .map(|a| {
                    a.iter()
                        .filter_map(Value::as_str)
                        .map(|s| s.trim().chars().take(60).collect::<String>())
                        .filter(|s| !s.is_empty())
                        .take(16)
                        .map(Value::String)
                        .collect()
                })
                .unwrap_or_default();
            let mut comp = Map::new();
            comp.insert("tag".into(), json!(tag));
            comp.insert("name".into(), json!(name));
            if !description.is_empty() {
                comp.insert("description".into(), json!(description));
            }
            comp.insert("props".into(), Value::Array(props));
            comp.insert("slots".into(), Value::Array(slots));
            comp.insert("html".into(), json!(html));
            comp.insert("css".into(), json!(css));
            components.push(Value::Object(comp));
        }
    }

    let mut out = Map::new();
    out.insert("rev".into(), json!(prev_rev.max(0) + 1));
    out.insert("source_canvas_id".into(), source_canvas_id.map(Value::String).unwrap_or(Value::Null));
    out.insert("tokens".into(), Value::Array(tokens));
    out.insert("shared_css".into(), json!(shared_css));
    out.insert("components".into(), Value::Array(components));
    Ok(out)
}

/// Extract the raw `designSystem` object from a canvas document, if present.
pub fn raw_from_doc(doc: &Doc) -> Option<&Map<String, Value>> {
    doc.get("designSystem").and_then(Value::as_object)
}

/// Resolve the effective Design System of a canvas, following `source_canvas_id` (at most 3 hops, cycle-safe).
/// Returns an empty Design System with `rev: 0` when none is configured.
pub async fn resolve_design_system(session: &Session, canvas_id: &str) -> Result<Map<String, Value>> {
    let c = get_row(session, canvas_id, false).await?;
    let doc = read_doc(&c.id)?;
    resolve_from_doc(session, &c.id, &doc).await
}

/// Resolve the effective Design System given an already-loaded canvas document.
/// Returns merged `tokens`/`shared_css`/`components` plus `local` (the canvas's own unmerged overrides) so editors
/// save only local changes without duplicating inherited master CSS/tokens.
pub async fn resolve_from_doc(session: &Session, canvas_id: &str, doc: &Doc) -> Result<Map<String, Value>> {
    let Some(local) = raw_from_doc(doc) else {
        return Ok(empty_ds());
    };
    let local_rev = local.get("rev").and_then(Value::as_i64).unwrap_or(0);
    let source_id = local.get("source_canvas_id").and_then(Value::as_str).map(str::trim).filter(|s| !s.is_empty());
    let local_obj = json!({
        "tokens": local.get("tokens").cloned().unwrap_or_else(|| json!([])),
        "shared_css": local.get("shared_css").cloned().unwrap_or_else(|| json!("")),
        "components": local.get("components").cloned().unwrap_or_else(|| json!([])),
    });

    let Some(mut cur_id) = source_id.map(str::to_string) else {
        let mut out = normalize_view(local.clone(), None);
        out.insert("local".into(), local_obj);
        return Ok(out);
    };

    // Collect master chain [direct_master, grand_master, ...] up to 3 hops, cycle-safe.
    let mut visited: HashSet<String> = HashSet::from([canvas_id.to_string()]);
    let mut chain: Vec<Map<String, Value>> = Vec::new();
    let mut total_rev = local_rev;
    for _ in 0..3 {
        if !visited.insert(cur_id.clone()) {
            break;
        }
        let Ok(master_row) = get_row(session, &cur_id, false).await else { break };
        let Ok(master_doc) = read_doc(&master_row.id) else { break };
        let Some(master_ds) = raw_from_doc(&master_doc) else { break };
        total_rev += master_ds.get("rev").and_then(Value::as_i64).unwrap_or(0);
        let next = master_ds
            .get("source_canvas_id")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_string);
        chain.push(master_ds.clone());
        match next {
            Some(n) => cur_id = n,
            None => break,
        }
    }

    // Fold from furthest master inwards (C -> B -> A -> local) so intermediate masters are never lost.
    let mut resolved = if let Some(furthest) = chain.pop() {
        let mut acc = furthest;
        while let Some(mid) = chain.pop() {
            acc = merge_with_master(&acc, &mid, total_rev, source_id);
        }
        merge_with_master(&acc, local, total_rev, source_id)
    } else {
        local.clone()
    };
    resolved = normalize_view(resolved, source_id);
    resolved.insert("local".into(), local_obj);
    Ok(resolved)
}

fn empty_ds() -> Map<String, Value> {
    let mut m = Map::new();
    m.insert("rev".into(), json!(0));
    m.insert("source_canvas_id".into(), Value::Null);
    m.insert("tokens".into(), json!([]));
    m.insert("shared_css".into(), json!(""));
    m.insert("components".into(), json!([]));
    m.insert("local".into(), json!({ "tokens": [], "shared_css": "", "components": [] }));
    m
}

fn normalize_view(mut ds: Map<String, Value>, source_id: Option<&str>) -> Map<String, Value> {
    ds.entry("rev").or_insert_with(|| json!(0));
    if let Some(src) = source_id {
        ds.insert("source_canvas_id".into(), json!(src));
    } else {
        ds.entry("source_canvas_id").or_insert(Value::Null);
    }
    ds.entry("tokens").or_insert_with(|| json!([]));
    ds.entry("shared_css").or_insert_with(|| json!(""));
    ds.entry("components").or_insert_with(|| json!([]));
    ds
}

fn merge_with_master(
    master: &Map<String, Value>,
    local: &Map<String, Value>,
    combined_rev: i64,
    source_id: Option<&str>,
) -> Map<String, Value> {
    // Master tokens first; local tokens with the same name override master.
    let mut tokens: Vec<Value> = master.get("tokens").and_then(Value::as_array).cloned().unwrap_or_default();
    if let Some(local_tokens) = local.get("tokens").and_then(Value::as_array) {
        for lt in local_tokens {
            let name = lt.get("name").and_then(Value::as_str).unwrap_or("");
            if let Some(slot) = tokens.iter_mut().find(|t| t.get("name").and_then(Value::as_str) == Some(name)) {
                *slot = lt.clone();
            } else {
                tokens.push(lt.clone());
            }
        }
    }

    // Master components first; local components with the same tag override master.
    let mut components: Vec<Value> = master.get("components").and_then(Value::as_array).cloned().unwrap_or_default();
    if let Some(local_comps) = local.get("components").and_then(Value::as_array) {
        for lc in local_comps {
            let tag = lc.get("tag").and_then(Value::as_str).unwrap_or("");
            if let Some(slot) = components.iter_mut().find(|c| c.get("tag").and_then(Value::as_str) == Some(tag)) {
                *slot = lc.clone();
            } else {
                components.push(lc.clone());
            }
        }
    }

    let m_css = master.get("shared_css").and_then(Value::as_str).unwrap_or("");
    let l_css = local.get("shared_css").and_then(Value::as_str).unwrap_or("");
    let shared_css = match (m_css.trim().is_empty(), l_css.trim().is_empty()) {
        (true, _) => l_css.to_string(),
        (_, true) => m_css.to_string(),
        (false, false) => format!("{m_css}\n\n{l_css}"),
    };

    let mut out = Map::new();
    out.insert("rev".into(), json!(combined_rev.max(1)));
    out.insert("source_canvas_id".into(), source_id.map(|s| json!(s)).unwrap_or(Value::Null));
    out.insert("tokens".into(), Value::Array(tokens));
    out.insert("shared_css".into(), json!(shared_css));
    out.insert("components".into(), Value::Array(components));
    out
}

/// Who is saving a Design System, so that a refused save can say who changed it first.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SavedBy {
    /// The editor, or anything else that uses the HTTP route.
    Person,
    /// An agent, through MCP.
    Ai,
}

/// The canvas.json key that holds the local `rev` an agent wrote last. It is beside `designSystem`, not inside it, so
/// that no reader of the Design System sees it.
const AI_REV: &str = "designSystemAiRev";

/// Refuses the save when `payload.base_rev` is not the revision a reader would see now.
async fn check_base(session: &Session, canvas_id: &str, doc: &Doc, payload: &Value) -> Result<()> {
    let base = match payload.get("base_rev") {
        None | Some(Value::Null) => return Ok(()),
        Some(v) => v
            .as_i64()
            .ok_or_else(|| DocsError::new(422, "invalid_design_system", "base_rev must be a whole number."))?,
    };
    let now = resolve_from_doc(session, canvas_id, doc).await?.get("rev").and_then(Value::as_i64).unwrap_or(0);
    if base == now {
        return Ok(());
    }
    let local = raw_from_doc(doc).and_then(|m| m.get("rev")).and_then(Value::as_i64);
    let by_ai = local.is_some() && doc.get(AI_REV).and_then(Value::as_i64) == local;
    Err(DocsError::new(
        409,
        "design_system_changed",
        "The shared styles were changed since you read them. Nothing was saved.",
    )
    .with("rev", now)
    .with("by_ai", by_ai)
    .into())
}

/// The parts of a Design System a write can name.
const SECTIONS: [&str; 4] = ["source_canvas_id", "tokens", "shared_css", "components"];

/// Update a canvas's Design System and persist `canvas.json`. Returns the resolved Design System object.
///
/// A section `payload` leaves out (`source_canvas_id`, `tokens`, `shared_css`, `components`) stays as it was; one it
/// names replaces the whole section, also when it is named empty.
///
/// `payload` may carry `base_rev`, the `rev` the caller read: the save is then refused when somebody saved since.
/// Without it the last write wins.
///
/// # Errors
/// Fails with 403 for viewers, 404 if canvas or `source_canvas_id` does not exist, 409 `design_system_changed` on a
/// stale `base_rev`, or 422 on invalid payload.
pub async fn put_design_system(
    session: &Session,
    canvas_id: &str,
    payload: &Value,
    by: SavedBy,
) -> Result<Map<String, Value>> {
    let _guard = serial(canvas_id).await;
    let mut c = get_row(session, canvas_id, false).await?;
    let read = c.clone();
    member_role(session, &c).await?;
    let mut doc = read_doc(&c.id)?;
    check_base(session, &c.id, &doc, payload).await?;
    let prev_rev = raw_from_doc(&doc).and_then(|m| m.get("rev")).and_then(Value::as_i64).unwrap_or(0);
    let mut cleaned = clean_design_system(payload, &c.id, prev_rev)?;
    if let Some(src) = cleaned.get("source_canvas_id").and_then(Value::as_str) {
        // Verify the linked master canvas exists, is accessible, and belongs to the same project when scoped.
        let master = get_row(session, src, false).await?;
        member_role(session, &master).await?;
        if c.project_id.is_some() && master.project_id != c.project_id {
            return Err(DocsError::new(
                403,
                "invalid_design_system",
                "Linked master canvas must belong to the same project.",
            )
            .into());
        }
    }
    // after the master check: a link that is only carried over must not refuse a write that does not touch it
    if let Some(stored) = raw_from_doc(&doc) {
        for section in SECTIONS {
            if payload.get(section).is_none()
                && let Some(value) = stored.get(section)
            {
                cleaned.insert(section.into(), value.clone());
            }
        }
    }
    if by == SavedBy::Ai {
        doc.insert(AI_REV.into(), json!(prev_rev.max(0) + 1));
    }
    doc.insert("designSystem".into(), Value::Object(cleaned));
    write_doc(&c.id, &doc)?;
    touch(&mut c, &doc);
    persist(session, &read, &c).await?;
    session.commit().await?;
    resolve_from_doc(session, &c.id, &doc).await
}

/// Return the effective Design System revision (`0` if none is configured).
pub async fn effective_rev(session: &Session, canvas_id: &str) -> i64 {
    resolve_design_system(session, canvas_id).await.ok().and_then(|m| m.get("rev").and_then(Value::as_i64)).unwrap_or(0)
}

/// Render the Design System's `:root` CSS variables and `shared_css` into a stylesheet string.
pub fn render_css(ds: &Map<String, Value>) -> String {
    let mut out = String::from("/* Kanban Canvas Design System */\n:root {\n");
    if let Some(tokens) = ds.get("tokens").and_then(Value::as_array) {
        for t in tokens {
            let Some(name) = t.get("name").and_then(Value::as_str) else { continue };
            let Some(val) = t.get("value").and_then(Value::as_str) else { continue };
            if valid_token_name(name) && !val.contains(';') && !val.contains('}') {
                out.push_str(&format!("  {name}: {val};\n"));
            }
        }
    }
    out.push_str("}\n");
    let shared = ds.get("shared_css").and_then(Value::as_str).unwrap_or("");
    if !shared.trim().is_empty() {
        out.push('\n');
        out.push_str(&shared.replace("</style", "<\\/style"));
        out.push('\n');
    }
    for c in ds.get("components").and_then(Value::as_array).into_iter().flatten() {
        if let Some(rules) = state_rules(c) {
            out.push('\n');
            out.push_str(&rules.replace("</style", "<\\/style"));
            out.push('\n');
        }
    }
    out
}

/// Returns the hover, focus and press rules of a component made from a selection, which the editor keeps after a mark
/// in the component's `css`; its copies are ordinary elements of a frame, so these rules go to every frame.
fn state_rules(component: &Value) -> Option<&str> {
    let css = component.get("css")?.as_str()?;
    if !css.starts_with("/*kb*/") {
        return None;
    }
    css.split_once("/*kb-states*/").map(|(_, rules)| rules.trim()).filter(|rules| !rules.is_empty())
}

/// Render the Design System's reusable custom-element definitions and live token `postMessage` listener.
pub fn render_js(ds: &Map<String, Value>) -> String {
    let comps = ds.get("components").and_then(Value::as_array).cloned().unwrap_or_default();
    let comps_json =
        serde_json::to_string(&comps).unwrap_or_else(|_| "[]".to_string()).replace("</script", "<\\/script");
    format!(
        r#"(function() {{
  if (window.__kbDesignSystemLoaded) return;
  window.__kbDesignSystemLoaded = true;
  var components = {comps_json};
  components.forEach(function(c) {{
    if (!c || !c.tag || customElements.get(c.tag)) return;
    class KbDsElement extends HTMLElement {{
      constructor() {{
        super();
        var root = this.attachShadow({{ mode: 'open' }});
        var style = document.createElement('style');
        style.textContent = c.css || '';
        var tpl = document.createElement('template');
        tpl.innerHTML = c.html || '<slot></slot>';
        root.appendChild(style);
        root.appendChild(tpl.content.cloneNode(true));
      }}
    }}
    try {{ customElements.define(c.tag, KbDsElement); }} catch (e) {{}}
  }});
  window.addEventListener('message', function(ev) {{
    // only the board that shows this frame: a page of the same server, or of the desktop app, which is a file
    if (ev.source !== window.parent) return;
    if (ev.origin !== window.location.origin && ev.origin !== 'null' && ev.origin !== 'file://') return;
    var d = ev.data;
    if (!d || typeof d !== 'object') return;
    if (d.type === 'kb-ds-tokens' && d.tokens && typeof d.tokens === 'object') {{
      var rootStyle = document.documentElement.style;
      Object.keys(d.tokens).forEach(function(k) {{
        if (k.indexOf('--') === 0) rootStyle.setProperty(k, String(d.tokens[k]));
      }});
    }}
  }});
}})();
"#
    )
}

/// Inject Design System stylesheet and script tags into an HTML document if not already present.
pub fn inject_into_html(html: &[u8], canvas_id: &str, rev: i64) -> Vec<u8> {
    if rev <= 0 {
        return html.to_vec();
    }
    let Ok(text) = std::str::from_utf8(html) else {
        return html.to_vec();
    };
    if text.contains("data-kb-ds") {
        return html.to_vec();
    }
    let tags = format!(
        "<link rel=\"stylesheet\" data-kb-ds href=\"/canvases/{canvas_id}/design-system.css?v={rev}\">\n<script defer data-kb-ds src=\"/canvases/{canvas_id}/design-system.js?v={rev}\"></script>\n"
    );
    let lower = text.to_ascii_lowercase();
    let out = if let Some(idx) = lower.find("</head>") {
        format!("{}{tags}{}", &text[..idx], &text[idx..])
    } else if let Some(idx) = lower.find("<body") {
        format!("{}{tags}{}", &text[..idx], &text[idx..])
    } else {
        format!("{tags}{text}")
    };
    out.into_bytes()
}

/// Build the ultra-lean Tier-1 Design System summary (~30-40 tokens) embedded in `docs_read(action="canvas")`.
/// Returns `None` when the canvas has no Design System configured (`rev == 0`).
pub async fn summary_for_ai(session: &Session, canvas_id: &str, doc: &Doc) -> Option<Value> {
    let ds = resolve_from_doc(session, canvas_id, doc).await.ok()?;
    let rev = ds.get("rev").and_then(Value::as_i64).unwrap_or(0);
    if rev <= 0 {
        return None;
    }
    let tokens_count = ds.get("tokens").and_then(Value::as_array).map(Vec::len).unwrap_or(0);
    let components: Vec<Value> = ds
        .get("components")
        .and_then(Value::as_array)
        .map(|arr| arr.iter().filter_map(|c| c.get("tag").and_then(Value::as_str).map(|t| json!(t))).collect())
        .unwrap_or_default();
    Some(json!({
        "rev": rev,
        "source_canvas_id": ds.get("source_canvas_id").cloned().unwrap_or(Value::Null),
        "tokens_count": tokens_count,
        "components": components,
    }))
}

/// Infer a board's catalog role (`foundation`, `component`, `screen`, or `flow`) from its page/board names.
fn infer_role(page_name: &str, board_name: &str) -> &'static str {
    let combined = format!("{} {}", page_name.to_ascii_lowercase(), board_name.to_ascii_lowercase());
    if combined.contains("foundation")
        || combined.contains("token")
        || combined.contains("typography")
        || combined.contains("palette")
    {
        "foundation"
    } else if combined.contains("component") || combined.contains("kit") || combined.contains("atom") {
        "component"
    } else if combined.contains("flow") || combined.contains("journey") {
        "flow"
    } else {
        "screen"
    }
}

/// Build the on-demand Tier-2 board catalog (`section="catalog"`), listing each board's role and which Design System
/// tokens/components appear in its HTML source.
pub fn catalog_for_ai(canvas_id: &str, doc: &Doc, ds: &Map<String, Value>) -> Vec<Value> {
    let pages: std::collections::HashMap<String, String> = list(doc, "pages")
        .iter()
        .filter_map(|p| Some((p.get("id")?.as_str()?.to_string(), p.get("name")?.as_str()?.to_string())))
        .collect();
    let comp_tags: Vec<String> = ds
        .get("components")
        .and_then(Value::as_array)
        .map(|arr| arr.iter().filter_map(|c| c.get("tag").and_then(Value::as_str).map(str::to_string)).collect())
        .unwrap_or_default();

    list(doc, "boards")
        .iter()
        .map(|b| {
            let id = b.get("id").and_then(Value::as_str).unwrap_or("");
            let name = b.get("name").and_then(Value::as_str).unwrap_or("");
            let page_id = b.get("page").and_then(Value::as_str).unwrap_or("");
            let page_name = pages.get(page_id).map(String::as_str).unwrap_or("");
            let role = infer_role(page_name, name);
            let mut uses_components: Vec<String> = Vec::new();
            let mut uses_tokens: BTreeSet<String> = BTreeSet::new();
            if b.get("kind").and_then(Value::as_str) == Some("html") {
                if let Some(content) = b.get("content").and_then(Value::as_object) {
                    let rev = content.get("rev").and_then(Value::as_i64).unwrap_or(0);
                    let entry = content.get("entry").and_then(Value::as_str).unwrap_or("index.html");
                    if let Ok(dir) = super::board_dir(canvas_id, id, rev) {
                        if let Ok(path) = super::file_in(&dir, entry) {
                            if let Ok(src) = std::fs::read_to_string(path) {
                                for tag in &comp_tags {
                                    if src.contains(&format!("<{tag}")) {
                                        uses_components.push(tag.clone());
                                    }
                                }
                                static VAR_RE: std::sync::OnceLock<Regex> = std::sync::OnceLock::new();
                                let re = VAR_RE
                                    .get_or_init(|| Regex::new(r"var\(\s*(--[a-zA-Z0-9_-]+)").expect("static pattern"));
                                for cap in re.captures_iter(&src) {
                                    uses_tokens.insert(cap[1].to_string());
                                }
                            }
                        }
                    }
                }
            }
            json!({
                "board_id": id,
                "name": name,
                "page": page_name,
                "role": role,
                "uses_components": uses_components,
                "uses_tokens": uses_tokens.into_iter().collect::<Vec<_>>(),
            })
        })
        .collect()
}

/// Soft-lint uploaded HTML/CSS files against the canvas's color tokens, returning up to 5 concise hints when a
/// hardcoded hex value matches an existing Design System token.
pub fn lint_hardcoded_tokens(ds: &Map<String, Value>, files: &Files) -> Vec<String> {
    let Some(tokens) = ds.get("tokens").and_then(Value::as_array) else {
        return Vec::new();
    };
    let hex_tokens: Vec<(String, String)> = tokens
        .iter()
        .filter_map(|t| {
            let name = t.get("name")?.as_str()?;
            let val = t.get("value")?.as_str()?.trim();
            if val.starts_with('#') && (val.len() == 4 || val.len() == 7) {
                Some((name.to_string(), val.to_ascii_lowercase()))
            } else {
                None
            }
        })
        .collect();
    if hex_tokens.is_empty() {
        return Vec::new();
    }
    let mut hints: Vec<String> = Vec::new();
    let mut seen: HashSet<String> = HashSet::new();
    for (path, bytes) in files {
        let low = path.to_ascii_lowercase();
        if !low.ends_with(".html") && !low.ends_with(".htm") && !low.ends_with(".css") {
            continue;
        }
        let Ok(text) = std::str::from_utf8(bytes) else { continue };
        let text_low = text.to_ascii_lowercase();
        for (name, hex) in &hex_tokens {
            if seen.contains(name) {
                continue;
            }
            if text_low.contains(hex) && !text_low.contains(&format!("var({name})")) {
                seen.insert(name.clone());
                hints.push(format!(
                    "Canvas Design System defines `{name}: {hex}` — consider using `var({name})` in `{}`.",
                    pytext::strip(path)
                ));
                if hints.len() >= 5 {
                    return hints;
                }
            }
        }
    }
    hints
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cleans_renders_and_injects_design_system() {
        let raw = json!({
            "tokens": [
                { "name": "--color-primary", "value": "#2E6F40", "group": "color", "label": "Màu chính" },
                { "name": "radius-md", "value": "12px", "group": "radius" },
                { "name": "--bad;inject", "value": "red", "group": "color" }
            ],
            "shared_css": ".ds-card { border-radius: var(--radius-md); }",
            "components": [
                {
                    "tag": "ds-button",
                    "name": "Nút chính",
                    "html": "<button><slot></slot></button>",
                    "css": "button { background: var(--color-primary); }"
                },
                { "tag": "invalidtag", "name": "Skip", "html": "", "css": "" }
            ]
        });
        let ds = clean_design_system(&raw, "cv_12345678", 0).unwrap();
        assert_eq!(ds["rev"], json!(1));
        assert_eq!(ds["tokens"].as_array().unwrap().len(), 2);
        assert_eq!(ds["components"].as_array().unwrap().len(), 1);

        let css = render_css(&ds);
        assert!(css.contains("--color-primary: #2E6F40;"));
        assert!(css.contains("--radius-md: 12px;"));
        assert!(css.contains(".ds-card"));

        let js = render_js(&ds);
        assert!(js.contains("ds-button"));
        assert!(js.contains("kb-ds-tokens"));

        let html = b"<!doctype html><html><head><title>T</title></head><body><ds-button>Hi</ds-button></body></html>";
        let injected = String::from_utf8(inject_into_html(html, "cv_12345678", 1)).unwrap();
        assert!(injected.contains("/canvases/cv_12345678/design-system.css?v=1"));
        assert!(injected.contains("/canvases/cv_12345678/design-system.js?v=1"));
        // Idempotent injection
        assert_eq!(inject_into_html(injected.as_bytes(), "cv_12345678", 1), injected.as_bytes());

        let hints =
            lint_hardcoded_tokens(&ds, &vec![("index.html".into(), b"<div style='color:#2e6f40'>x</div>".to_vec())]);
        assert_eq!(hints.len(), 1);
        assert!(hints[0].contains("--color-primary"));
    }

    #[test]
    fn a_component_made_from_a_selection_takes_its_hover_rules_to_every_frame() {
        let made =
            "/*kb*/:host{display:block}\n/*kb-states*/\n[data-kb-component=\"ds-go\"]:hover{color:red!important}";
        let ds = clean_design_system(
            &json!({ "components": [
                { "tag": "ds-go", "name": "Go", "html": "<button>Go</button>", "css": made },
                // an AI's component keeps its rules to itself
                { "tag": "ds-own", "name": "Own", "html": "<b></b>", "css": "b{}\n/*kb-states*/\nb:hover{color:blue}" }
            ] }),
            "cv_12345678",
            0,
        )
        .unwrap();
        let css = render_css(&ds);
        assert!(css.contains("[data-kb-component=\"ds-go\"]:hover{color:red!important}"));
        assert!(!css.contains(":host"));
        assert!(!css.contains("color:blue"));
    }

    #[test]
    fn rejects_self_link() {
        let raw = json!({ "source_canvas_id": "cv_12345678" });
        assert!(clean_design_system(&raw, "cv_12345678", 0).is_err());
    }

    #[test]
    fn clean_anchor_supports_box_and_downsamples_freehand() {
        let box_anchor = crate::canvas_comments::clean_anchor(Some(&json!({
            "kind": "box",
            "rect": { "x": 0.1, "y": 0.2, "w": 0.4, "h": 0.3 },
            "ox": 0.5,
            "oy": 0.5
        })))
        .unwrap();
        assert_eq!(box_anchor["kind"], json!("box"));
        assert_eq!(box_anchor["rect"]["w"], json!(0.4));

        let pts: Vec<Value> = (0..350).map(|i| json!([i as f64 / 350.0, 0.5])).collect();
        let fh = crate::canvas_comments::clean_anchor(Some(&json!({
            "kind": "freehand",
            "points": pts
        })))
        .unwrap();
        assert_eq!(fh["kind"], json!("freehand"));
        assert_eq!(fh["points"].as_array().unwrap().len(), 200);
    }
}
