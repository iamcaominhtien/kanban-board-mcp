//! Live comment streams for Canvas and Docs: AI agents subscribe to a target (`canvas:<id>` or `doc:<id>`),
//! users see which AIs are watching, and comments are delivered either in `batch` mode (default: queued until
//! the user clicks Send) or `realtime` mode (delivered immediately as each comment is posted).

use std::collections::{HashMap, VecDeque};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};

use kb_base::{events, time};
use serde::{Deserialize, Serialize};
use tokio::sync::Notify;

/// Subscriber inactivity timeout before automatic pruning while idle (`Listening`).
const SUBSCRIBER_TTL: Duration = Duration::from_secs(180);
/// Longer TTL while a subscriber is actively `Working` on a delivered batch/edit.
const WORKING_SUBSCRIBER_TTL: Duration = Duration::from_secs(1800);
/// Upper bound on queued pending events per target in Batch mode.
const MAX_PENDING_EVENTS: usize = 500;

/// Delivery mode for a target's comment stream.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum DeliveryMode {
    /// Comments accumulate in a pending queue until the user explicitly flushes them to the AI.
    #[default]
    Batch,
    /// Every new comment or reply is delivered immediately to all subscribed AIs.
    Realtime,
}

impl DeliveryMode {
    /// Parse `"batch"` or `"realtime"` (case-insensitive).
    pub fn parse(raw: &str) -> Option<Self> {
        match raw.trim().to_ascii_lowercase().as_str() {
            "batch" => Some(Self::Batch),
            "realtime" => Some(Self::Realtime),
            _ => None,
        }
    }
}

/// Live status reported by a subscribed AI agent.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum SubscriberStatus {
    /// Waiting for comments (idle or actively long-polling).
    #[default]
    Listening,
    /// Processing a delivered batch or comment.
    Working,
}

impl SubscriberStatus {
    /// Parse `"listening"` or `"working"` (case-insensitive).
    pub fn parse(raw: &str) -> Option<Self> {
        match raw.trim().to_ascii_lowercase().as_str() {
            "listening" => Some(Self::Listening),
            "working" => Some(Self::Working),
            _ => None,
        }
    }
}

/// One comment or reply event delivered through a comment stream.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StreamCommentEvent {
    /// Unique event id.
    pub id: String,
    /// `"canvas"` or `"doc"`.
    pub target_kind: String,
    /// Canvas id (`cv_...`) or Docs page id.
    pub target_id: String,
    /// Comment thread id.
    pub thread_id: String,
    /// Comment id (if available).
    pub comment_id: Option<String>,
    /// Author name.
    pub author: String,
    /// Comment body text.
    pub body: String,
    /// Optional Canvas board id.
    pub board_id: Option<String>,
    /// Optional Docs quote text.
    pub quote: Option<String>,
    /// True when this event is a reply inside an existing thread.
    pub is_reply: bool,
    /// Optional Canvas comment anchor metadata (`kind`, `sel`, `text`, `rect`, `points`).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub anchor: Option<serde_json::Value>,
    /// Optional Canvas Design System revision so listening AI knows when tokens/components exist or changed.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub design_system_rev: Option<i64>,
    /// ISO-8601 UTC timestamp.
    pub created_at: String,
}

/// Public snapshot of one subscribed AI agent.
#[derive(Debug, Clone, Serialize)]
pub struct SubscriberView {
    /// Subscriber id (`cs_...`).
    pub id: String,
    /// Display name of the AI agent (e.g. `"Antigravity"`, `"Claude"`).
    pub agent_name: String,
    /// Optional client session identifier.
    pub session_id: Option<String>,
    /// `"listening"` or `"working"`.
    pub status: SubscriberStatus,
    /// ISO-8601 UTC connection timestamp.
    pub connected_at: String,
    /// Number of events currently queued in this subscriber's inbox.
    pub queued_count: usize,
    /// Thread IDs currently delivered to this subscriber and awaiting a reply (zero-token server tracking).
    pub active_thread_ids: Vec<String>,
}

/// Public state of a target's comment stream (returned to UI & MCP clients).
#[derive(Debug, Clone, Serialize)]
pub struct StreamStateView {
    /// `"canvas"` or `"doc"`.
    pub target_kind: String,
    /// Canvas id or Docs page id.
    pub target_id: String,
    /// Current delivery mode (`"batch"` or `"realtime"`).
    pub mode: DeliveryMode,
    /// Active AI subscribers watching this target.
    pub subscribers: Vec<SubscriberView>,
    /// Pending comments waiting to be flushed in `batch` mode.
    pub pending: Vec<StreamCommentEvent>,
    /// Convenience count of `pending.len()`.
    pub pending_count: usize,
}

/// Result of a long-poll wait call.
#[derive(Debug, Clone, Serialize)]
pub struct WaitResult {
    /// Delivered events (empty if timed out or disconnected).
    pub events: Vec<StreamCommentEvent>,
    /// True when the wait timed out with no new events.
    pub timed_out: bool,
    /// True when the subscriber was disconnected (e.g. by the user clicking ×).
    pub disconnected: bool,
    /// Reason the subscriber was disconnected (e.g. `"user_disconnected"`).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub disconnect_reason: Option<String>,
    /// True when the user explicitly disconnected the AI — stop listening and do not auto-reconnect.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub do_not_reconnect: bool,
    /// Optional human/AI-readable explanation on disconnect.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub message: Option<String>,
    /// Current delivery mode of the target.
    pub mode: DeliveryMode,
}

impl WaitResult {
    fn events(events: Vec<StreamCommentEvent>, timed_out: bool, mode: DeliveryMode) -> Self {
        Self {
            events,
            timed_out,
            disconnected: false,
            disconnect_reason: None,
            do_not_reconnect: false,
            message: None,
            mode,
        }
    }

    fn user_disconnected(mode: DeliveryMode) -> Self {
        Self {
            events: Vec::new(),
            timed_out: false,
            disconnected: true,
            disconnect_reason: Some("user_disconnected".into()),
            do_not_reconnect: true,
            message: Some(
                "Disconnected by user in the UI. Stop listening and do NOT re-subscribe unless the user asks again."
                    .into(),
            ),
            mode,
        }
    }
}

/// Result of flushing pending batch comments to subscribers.
#[derive(Debug, Clone, Serialize)]
pub struct FlushResult {
    /// Number of pending comments delivered.
    pub delivered: usize,
    /// Number of subscribers that received the batch.
    pub subscribers: usize,
}

struct Subscriber {
    id: String,
    agent_name: String,
    session_id: Option<String>,
    status: SubscriberStatus,
    connected_at: String,
    last_seen: Instant,
    inbox: VecDeque<StreamCommentEvent>,
    active_thread_ids: Vec<String>,
    notify: Arc<Notify>,
}

impl Subscriber {
    fn view(&self) -> SubscriberView {
        SubscriberView {
            id: self.id.clone(),
            agent_name: self.agent_name.clone(),
            session_id: self.session_id.clone(),
            status: self.status,
            connected_at: self.connected_at.clone(),
            queued_count: self.inbox.len(),
            active_thread_ids: self.active_thread_ids.clone(),
        }
    }

    fn mark_working(&mut self, events: &[StreamCommentEvent]) {
        self.status = SubscriberStatus::Working;
        for ev in events {
            if !self.active_thread_ids.contains(&ev.thread_id) {
                self.active_thread_ids.push(ev.thread_id.clone());
            }
        }
    }

    fn mark_listening(&mut self) -> bool {
        let changed = self.status != SubscriberStatus::Listening || !self.active_thread_ids.is_empty();
        self.status = SubscriberStatus::Listening;
        self.active_thread_ids.clear();
        changed
    }
}

#[derive(Default)]
struct TargetStream {
    mode: DeliveryMode,
    subscribers: Vec<Subscriber>,
    pending: Vec<StreamCommentEvent>,
}

impl TargetStream {
    fn prune(&mut self) {
        let now = Instant::now();
        self.subscribers.retain(|s| {
            let ttl = match s.status {
                SubscriberStatus::Working => WORKING_SUBSCRIBER_TTL,
                SubscriberStatus::Listening => SUBSCRIBER_TTL,
            };
            now.duration_since(s.last_seen) < ttl
        });
    }
}

#[derive(Default)]
struct Hub {
    targets: HashMap<String, TargetStream>,
}

fn hub() -> &'static Mutex<Hub> {
    static HUB: OnceLock<Mutex<Hub>> = OnceLock::new();
    HUB.get_or_init(|| Mutex::new(Hub::default()))
}

fn key(kind: &str, id: &str) -> String {
    format!("{}:{}", kind.trim().to_ascii_lowercase(), id.trim())
}

fn new_id(prefix: &str) -> String {
    let hex: String = time::uuid4_hex().chars().take(10).collect();
    format!("{prefix}_{hex}")
}

/// Normalize `"canvas"` or `"doc"` (returns `None` for any other kind).
pub fn normalize_kind(raw: &str) -> Option<&'static str> {
    match raw.trim().to_ascii_lowercase().as_str() {
        "canvas" => Some("canvas"),
        "doc" | "page" => Some("doc"),
        _ => None,
    }
}

/// Read the current stream state for a target (subscribers, delivery mode, pending batch queue).
pub fn get_state(target_kind: &str, target_id: &str) -> StreamStateView {
    let k = key(target_kind, target_id);
    let mut g = hub().lock().unwrap_or_else(|e| e.into_inner());
    let Some(entry) = g.targets.get_mut(&k) else {
        return StreamStateView {
            target_kind: target_kind.to_string(),
            target_id: target_id.to_string(),
            mode: DeliveryMode::Batch,
            subscribers: Vec::new(),
            pending: Vec::new(),
            pending_count: 0,
        };
    };
    entry.prune();
    StreamStateView {
        target_kind: target_kind.to_string(),
        target_id: target_id.to_string(),
        mode: entry.mode,
        subscribers: entry.subscribers.iter().map(Subscriber::view).collect(),
        pending_count: entry.pending.len(),
        pending: entry.pending.clone(),
    }
}

/// Change a target's delivery mode (`batch` or `realtime`).
/// Switching to `realtime` automatically delivers any queued `pending` comments to active subscribers.
pub fn set_mode(target_kind: &str, target_id: &str, mode: DeliveryMode) -> StreamStateView {
    let k = key(target_kind, target_id);
    let mut g = hub().lock().unwrap_or_else(|e| e.into_inner());
    let entry = g.targets.entry(k).or_default();
    entry.prune();
    entry.mode = mode;
    if mode == DeliveryMode::Realtime && !entry.pending.is_empty() && !entry.subscribers.is_empty() {
        let batch = std::mem::take(&mut entry.pending);
        for sub in &mut entry.subscribers {
            for ev in &batch {
                sub.inbox.push_back(ev.clone());
            }
            sub.notify.notify_one();
        }
    }
    StreamStateView {
        target_kind: target_kind.to_string(),
        target_id: target_id.to_string(),
        mode: entry.mode,
        subscribers: entry.subscribers.iter().map(Subscriber::view).collect(),
        pending_count: entry.pending.len(),
        pending: entry.pending.clone(),
    }
}

/// Register (or renew by `session_id` + `agent_name`) an AI subscriber on a target.
pub fn subscribe(
    target_kind: &str,
    target_id: &str,
    agent_name: &str,
    session_id: Option<String>,
) -> (SubscriberView, StreamStateView) {
    let clean_name = agent_name.trim();
    let name = if clean_name.is_empty() { "AI Agent" } else { clean_name };
    let k = key(target_kind, target_id);
    let mut g = hub().lock().unwrap_or_else(|e| e.into_inner());
    let entry = g.targets.entry(k).or_default();
    entry.prune();

    let sub_view = if let Some(existing) = entry.subscribers.iter_mut().find(|s| {
        session_id.as_deref().is_some_and(|sid| !sid.is_empty() && s.session_id.as_deref() == Some(sid))
            && s.agent_name == name
    }) {
        existing.last_seen = Instant::now();
        existing.mark_listening();
        existing.view()
    } else {
        let sub = Subscriber {
            id: new_id("cs"),
            agent_name: name.chars().take(80).collect(),
            session_id: session_id.filter(|s| !s.trim().is_empty()),
            status: SubscriberStatus::Listening,
            connected_at: time::now_iso(),
            last_seen: Instant::now(),
            inbox: VecDeque::new(),
            active_thread_ids: Vec::new(),
            notify: Arc::new(Notify::new()),
        };
        let v = sub.view();
        entry.subscribers.push(sub);
        v
    };

    let state = StreamStateView {
        target_kind: target_kind.to_string(),
        target_id: target_id.to_string(),
        mode: entry.mode,
        subscribers: entry.subscribers.iter().map(Subscriber::view).collect(),
        pending_count: entry.pending.len(),
        pending: entry.pending.clone(),
    };
    (sub_view, state)
}

/// Remove a subscriber from a target and wake any active waiter so it exits cleanly. Returns true if it existed.
pub fn unsubscribe(target_kind: &str, target_id: &str, sub_id: &str) -> bool {
    let k = key(target_kind, target_id);
    let mut g = hub().lock().unwrap_or_else(|e| e.into_inner());
    let Some(entry) = g.targets.get_mut(&k) else {
        return false;
    };
    let mut woke = None;
    for s in &entry.subscribers {
        if s.id == sub_id {
            woke = Some(Arc::clone(&s.notify));
        }
    }
    let before = entry.subscribers.len();
    entry.subscribers.retain(|s| s.id != sub_id);
    if let Some(n) = woke {
        n.notify_waiters();
    }
    before != entry.subscribers.len()
}

/// Update a subscriber's status (`listening` or `working`) and refresh its heartbeat.
pub fn set_subscriber_status(
    target_kind: &str,
    target_id: &str,
    sub_id: &str,
    status: SubscriberStatus,
) -> Option<SubscriberView> {
    let k = key(target_kind, target_id);
    let mut g = hub().lock().unwrap_or_else(|e| e.into_inner());
    let entry = g.targets.get_mut(&k)?;
    entry.prune();
    let sub = entry.subscribers.iter_mut().find(|s| s.id == sub_id)?;
    sub.status = status;
    if status == SubscriberStatus::Listening {
        sub.active_thread_ids.clear();
    }
    sub.last_seen = Instant::now();
    Some(sub.view())
}

/// Clear a thread from all subscribers' `active_thread_ids` once an AI has replied to it,
/// flipping any subscriber with no remaining active threads back to `Listening`.
pub fn mark_replied(target_kind: &str, target_id: &str, thread_id: &str) {
    let k = key(target_kind, target_id);
    let mut g = hub().lock().unwrap_or_else(|e| e.into_inner());
    let Some(entry) = g.targets.get_mut(&k) else {
        return;
    };
    for sub in &mut entry.subscribers {
        sub.active_thread_ids.retain(|tid| tid != thread_id);
        if sub.active_thread_ids.is_empty() && sub.status == SubscriberStatus::Working {
            sub.status = SubscriberStatus::Listening;
        }
    }
}

/// Record a newly posted comment or reply.
///
/// - When no AI is subscribed to this target, this is a no-op (returns `false`).
/// - In `Realtime` mode, pushes directly to every active subscriber's inbox and wakes them up.
/// - In `Batch` mode, appends to the target's `pending` queue until the user clicks Send.
pub fn on_comment(event: StreamCommentEvent) -> bool {
    let k = key(&event.target_kind, &event.target_id);
    let mut g = hub().lock().unwrap_or_else(|e| e.into_inner());
    let Some(entry) = g.targets.get_mut(&k) else {
        return false;
    };
    entry.prune();
    if entry.subscribers.is_empty() {
        return false;
    }
    // Never echo an AI's own MCP reply back into the stream queue — instead clear its working indicator
    // for that thread so the UI immediately stops showing "AI is replying...".
    let author_lc = event.author.trim().to_ascii_lowercase();
    let is_ai_author = author_lc == "agent"
        || author_lc == "ai agent"
        || entry.subscribers.iter().any(|s| s.agent_name.eq_ignore_ascii_case(&author_lc));
    if is_ai_author {
        for sub in &mut entry.subscribers {
            sub.active_thread_ids.retain(|tid| tid != &event.thread_id);
            if sub.active_thread_ids.is_empty() && sub.status == SubscriberStatus::Working {
                sub.status = SubscriberStatus::Listening;
            }
        }
        return false;
    }
    match entry.mode {
        DeliveryMode::Realtime => {
            for sub in &mut entry.subscribers {
                sub.inbox.push_back(event.clone());
                sub.notify.notify_one();
            }
        }
        DeliveryMode::Batch => {
            if entry.pending.len() >= MAX_PENDING_EVENTS {
                entry.pending.remove(0);
            }
            entry.pending.push(event);
        }
    }
    true
}

/// Flush all pending batch comments to one subscriber (when `subscriber_id` is given) or all active subscribers.
pub fn flush_pending(target_kind: &str, target_id: &str, subscriber_id: Option<&str>) -> FlushResult {
    let k = key(target_kind, target_id);
    let mut g = hub().lock().unwrap_or_else(|e| e.into_inner());
    let Some(entry) = g.targets.get_mut(&k) else {
        return FlushResult { delivered: 0, subscribers: 0 };
    };
    entry.prune();
    if entry.pending.is_empty() || entry.subscribers.is_empty() {
        return FlushResult { delivered: 0, subscribers: 0 };
    }
    let batch = std::mem::take(&mut entry.pending);
    let delivered = batch.len();
    let mut count = 0usize;
    for sub in &mut entry.subscribers {
        if let Some(only) = subscriber_id.filter(|s| !s.is_empty()) {
            if sub.id != only {
                continue;
            }
        }
        for ev in &batch {
            sub.inbox.push_back(ev.clone());
        }
        sub.notify.notify_one();
        count += 1;
    }
    if count == 0 {
        // Put the batch back if the requested subscriber_id was not found
        entry.pending = batch;
        return FlushResult { delivered: 0, subscribers: 0 };
    }
    FlushResult { delivered, subscribers: count }
}

/// Long-poll wait for delivered comment events for `sub_id`.
///
/// When `timeout` is `None`, waits indefinitely (refreshing heartbeat every 20 s) until events arrive or the
/// subscriber is disconnected. Returns `None` if the subscriber id is unknown on entry.
pub async fn wait_events(
    target_kind: &str,
    target_id: &str,
    sub_id: &str,
    timeout: Option<Duration>,
) -> Option<WaitResult> {
    let k = key(target_kind, target_id);
    let deadline = timeout.map(|d| Instant::now() + d);

    let (notify, immediate, became_listening) = {
        let mut g = hub().lock().unwrap_or_else(|e| e.into_inner());
        let entry = g.targets.get_mut(&k)?;
        entry.prune();
        let sub = entry.subscribers.iter_mut().find(|s| s.id == sub_id)?;
        sub.last_seen = Instant::now();
        if !sub.inbox.is_empty() {
            let events: Vec<StreamCommentEvent> = sub.inbox.drain(..).collect();
            sub.mark_working(&events);
            (Arc::clone(&sub.notify), Some(WaitResult::events(events, false, entry.mode)), false)
        } else {
            let changed = sub.mark_listening();
            (Arc::clone(&sub.notify), None, changed)
        }
    };

    if let Some(res) = immediate {
        events::publish("invalidate", &[]).await;
        return Some(res);
    }
    if became_listening {
        events::publish("invalidate", &[]).await;
    }

    loop {
        let step = match deadline {
            Some(dl) => {
                let rem = dl.saturating_duration_since(Instant::now());
                if rem.is_zero() {
                    let res = {
                        let mut g = hub().lock().unwrap_or_else(|e| e.into_inner());
                        let entry = g.targets.get_mut(&k)?;
                        let mode = entry.mode;
                        if let Some(sub) = entry.subscribers.iter_mut().find(|s| s.id == sub_id) {
                            sub.last_seen = Instant::now();
                            let events: Vec<StreamCommentEvent> = sub.inbox.drain(..).collect();
                            if !events.is_empty() {
                                sub.mark_working(&events);
                            }
                            let timed_out = events.is_empty();
                            WaitResult::events(events, timed_out, mode)
                        } else {
                            WaitResult::user_disconnected(mode)
                        }
                    };
                    if !res.events.is_empty() {
                        events::publish("invalidate", &[]).await;
                    }
                    return Some(res);
                }
                rem.min(Duration::from_secs(20))
            }
            None => Duration::from_secs(20),
        };

        let _ = tokio::time::timeout(step, notify.notified()).await;

        let delivered = {
            let mut g = hub().lock().unwrap_or_else(|e| e.into_inner());
            let Some(entry) = g.targets.get_mut(&k) else {
                return Some(WaitResult::user_disconnected(DeliveryMode::Batch));
            };
            let mode = entry.mode;
            let Some(sub) = entry.subscribers.iter_mut().find(|s| s.id == sub_id) else {
                return Some(WaitResult::user_disconnected(mode));
            };
            sub.last_seen = Instant::now();
            if !sub.inbox.is_empty() {
                let events: Vec<StreamCommentEvent> = sub.inbox.drain(..).collect();
                sub.mark_working(&events);
                Some(WaitResult::events(events, false, mode))
            } else {
                None
            }
        };
        if let Some(res) = delivered {
            events::publish("invalidate", &[]).await;
            return Some(res);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_event(target_id: &str, body: &str) -> StreamCommentEvent {
        StreamCommentEvent {
            id: new_id("ev"),
            target_kind: "canvas".into(),
            target_id: target_id.into(),
            thread_id: "th_1".into(),
            comment_id: Some("cm_1".into()),
            author: "Tien".into(),
            body: body.into(),
            board_id: Some("b_1".into()),
            quote: None,
            is_reply: false,
            anchor: None,
            design_system_rev: None,
            created_at: time::now_iso(),
        }
    }

    #[tokio::test]
    async fn batch_mode_queues_until_flushed_and_wakes_waiter() {
        let target = new_id("cv_test_batch");
        let (sub, state) = subscribe("canvas", &target, "Antigravity", Some("s1".into()));
        assert_eq!(state.mode, DeliveryMode::Batch);
        assert_eq!(state.subscribers.len(), 1);

        assert!(on_comment(sample_event(&target, "Fix padding")));
        assert!(on_comment(sample_event(&target, "Make header darker")));

        let mid = get_state("canvas", &target);
        assert_eq!(mid.pending_count, 2);

        let sub_id = sub.id.clone();
        let target_bg = target.clone();
        let waiter =
            tokio::spawn(async move { wait_events("canvas", &target_bg, &sub_id, Some(Duration::from_secs(5))).await });

        tokio::time::sleep(Duration::from_millis(25)).await;
        let flushed = flush_pending("canvas", &target, None);
        assert_eq!(flushed.delivered, 2);
        assert_eq!(flushed.subscribers, 1);

        let res = waiter.await.unwrap().unwrap();
        assert!(!res.timed_out);
        assert_eq!(res.events.len(), 2);
        assert_eq!(res.events[0].body, "Fix padding");
        assert_eq!(res.events[1].body, "Make header darker");
        assert_eq!(get_state("canvas", &target).pending_count, 0);
    }

    #[tokio::test]
    async fn realtime_mode_delivers_immediately_without_flush() {
        let target = new_id("cv_test_rt");
        let (sub, _) = subscribe("canvas", &target, "Claude", None);
        let state = set_mode("canvas", &target, DeliveryMode::Realtime);
        assert_eq!(state.mode, DeliveryMode::Realtime);

        let sub_id = sub.id.clone();
        let target_bg = target.clone();
        let waiter =
            tokio::spawn(async move { wait_events("canvas", &target_bg, &sub_id, Some(Duration::from_secs(5))).await });

        tokio::time::sleep(Duration::from_millis(25)).await;
        assert!(on_comment(sample_event(&target, "Instant fix")));

        let res = waiter.await.unwrap().unwrap();
        assert!(!res.timed_out);
        assert_eq!(res.events.len(), 1);
        assert_eq!(res.events[0].body, "Instant fix");

        // Automatically marked working with active_thread_ids after delivery
        let working = get_state("canvas", &target);
        assert_eq!(working.subscribers[0].status, SubscriberStatus::Working);
        assert_eq!(working.subscribers[0].active_thread_ids, vec!["th_1".to_string()]);

        // AI reply clears working state without echoing into pending
        let mut ai_reply = sample_event(&target, "Done!");
        ai_reply.author = "agent".into();
        ai_reply.is_reply = true;
        assert!(!on_comment(ai_reply));

        let done = get_state("canvas", &target);
        assert_eq!(done.subscribers[0].status, SubscriberStatus::Listening);
        assert!(done.subscribers[0].active_thread_ids.is_empty());

        assert!(unsubscribe("canvas", &target, &sub.id));
        assert!(get_state("canvas", &target).subscribers.is_empty());
    }

    #[tokio::test]
    async fn unsubscribe_signals_user_disconnected_and_do_not_reconnect() {
        let target = new_id("cv_test_dc");
        let (sub, _) = subscribe("canvas", &target, "Claude", None);
        let sub_id = sub.id.clone();
        let target_bg = target.clone();
        let waiter = tokio::spawn(async move { wait_events("canvas", &target_bg, &sub_id, None).await });

        tokio::time::sleep(Duration::from_millis(25)).await;
        assert!(unsubscribe("canvas", &target, &sub.id));

        let res = waiter.await.unwrap().unwrap();
        assert!(res.disconnected);
        assert!(res.do_not_reconnect);
        assert_eq!(res.disconnect_reason.as_deref(), Some("user_disconnected"));
        assert!(res.message.is_some());
    }
}
