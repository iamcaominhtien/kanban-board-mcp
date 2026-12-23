//! Live comment streams for Canvas and Docs: AI agents subscribe to a target (`canvas:<id>` or `doc:<id>`),
//! users see which AIs are watching, and comments are delivered either in `batch` mode (default: queued until
//! the user clicks Send) or `realtime` mode (delivered immediately as each comment is posted).

use std::collections::{HashMap, HashSet, VecDeque};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};

use kb_base::{events, time};
use serde::{Deserialize, Serialize};
use tokio::sync::Notify;

pub mod persist;

/// Subscriber inactivity timeout before automatic pruning while idle (`Listening`).
const SUBSCRIBER_TTL: Duration = Duration::from_secs(180);
/// Longer TTL while a subscriber is actively `Working` on a delivered batch/edit.
const WORKING_SUBSCRIBER_TTL: Duration = Duration::from_secs(1800);
/// How long an AI that has answered may take to listen again before it counts as gone: the screen says "Listening"
/// meanwhile.
const RELISTEN_GRACE: Duration = Duration::from_secs(30);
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
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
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
    /// True while the AI has a wait call open: a comment sent now reaches it at once.
    pub waiting: bool,
    /// True when [`subscribe`] made this subscriber (false when it renewed one).
    #[serde(skip)]
    pub is_new: bool,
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
    /// How often the user disconnected an AI from this target since the board started.
    #[serde(skip_serializing_if = "is_zero")]
    pub epoch: u64,
    /// True when no page or canvas has this id (set by the route, which can ask the database).
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub missing: bool,
}

#[allow(clippy::trivially_copy_pass_by_ref)] // serde's `skip_serializing_if` passes a reference
fn is_zero(n: &u64) -> bool {
    *n == 0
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

    /// The wait ended without the user asking for it: `reason` is `"replaced"` or `"gone"`.
    fn ended(mode: DeliveryMode, reason: &str, message: &str) -> Self {
        Self {
            events: Vec::new(),
            timed_out: false,
            disconnected: true,
            disconnect_reason: Some(reason.into()),
            do_not_reconnect: false,
            message: Some(message.into()),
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
                "The user stopped this listener. Do not run this command again, and do not listen again while \
                 finishing what you already have. When the user next asks you for a change here, run the new listen \
                 command that change gives you."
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
    /// Per thread, when its comments were last delivered: an AI comment written after that answers them.
    delivered_at: HashMap<String, String>,
    /// What was delivered and no reply has been seen for: it goes back to the queue if this AI is lost.
    held: Vec<StreamCommentEvent>,
    /// Number of the newest wait call; an older one steps aside.
    waiter: u64,
    waiting: bool,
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
            waiting: self.waiting,
            is_new: false,
        }
    }

    /// Has listened before, owes no reply and has no call open: it is either about to listen again or gone.
    fn is_between_calls(&self) -> bool {
        !self.waiting && self.waiter > 0 && self.status == SubscriberStatus::Listening
    }

    fn mark_working(&mut self, events: &[StreamCommentEvent]) {
        self.status = SubscriberStatus::Working;
        let at = time::now_iso();
        for ev in events {
            if !self.active_thread_ids.contains(&ev.thread_id) {
                self.active_thread_ids.push(ev.thread_id.clone());
            }
            self.delivered_at.insert(ev.thread_id.clone(), at.clone());
            self.held.retain(|h| h.comment_id != ev.comment_id);
            self.held.push(ev.clone());
        }
    }

    /// A reply to `thread_id` was seen. Returns true when the thread was waiting for one.
    fn answered(&mut self, thread_id: &str) -> bool {
        self.held.retain(|h| h.thread_id != thread_id);
        let before = self.active_thread_ids.len();
        self.active_thread_ids.retain(|tid| tid != thread_id);
        if self.active_thread_ids.is_empty() && self.status == SubscriberStatus::Working {
            self.status = SubscriberStatus::Listening;
        }
        self.active_thread_ids.len() < before
    }

    /// Waiting again does not answer anything: threads stay "waiting for reply" until a reply is seen.
    fn mark_listening(&mut self) -> bool {
        let changed = self.status != SubscriberStatus::Listening;
        self.status = SubscriberStatus::Listening;
        changed
    }
}

#[derive(Default)]
struct TargetStream {
    mode: DeliveryMode,
    subscribers: Vec<Subscriber>,
    pending: Vec<StreamCommentEvent>,
    /// Session ids of the subscribers the user disconnected.
    kicked: HashSet<String>,
    /// Subscriber ids the user disconnected, so a waiter can tell a × from an AI that went away.
    kicked_subscribers: HashSet<String>,
    epoch: u64,
    /// Ids of the comments written while an AI was working on their thread: its reply to what it had does not
    /// answer them.
    follow_ups: HashSet<String>,
    /// For comments taken back from a lost AI, by id: only an AI comment written after this time answers one.
    answerable_after: HashMap<String, String>,
    /// Threads an AI has been handed comments of. It may go on working on one long after it last listened, so a later
    /// AI reply there does not answer what was not handed over.
    handed: HashSet<String>,
    /// The app is shutting down.
    closed: bool,
}

impl TargetStream {
    fn prune(&mut self) {
        let now = Instant::now();
        self.remove_where(|s| {
            let ttl = match s.status {
                SubscriberStatus::Working => WORKING_SUBSCRIBER_TTL,
                // not while a sent comment waits for it: that Send would be taken back
                SubscriberStatus::Listening if s.is_between_calls() && s.inbox.is_empty() => RELISTEN_GRACE,
                SubscriberStatus::Listening => SUBSCRIBER_TTL,
            };
            now.duration_since(s.last_seen) >= ttl
        });
    }

    /// Removes the matching subscribers. What one of them had not yet received, and no other has, goes back to
    /// `pending`, so a comment is not lost with an AI that went away.
    fn remove_where(&mut self, gone: impl Fn(&Subscriber) -> bool) -> Vec<Subscriber> {
        let (removed, kept): (Vec<_>, Vec<_>) =
            std::mem::take(&mut self.subscribers).into_iter().partition(|s| gone(s));
        self.subscribers = kept;
        let elsewhere = |ev: &StreamCommentEvent| {
            let same = |other: &StreamCommentEvent| other.comment_id == ev.comment_id;
            self.subscribers.iter().any(|s| s.inbox.iter().any(same) || s.held.iter().any(same))
        };
        let mut lost = Vec::new();
        for s in &removed {
            for ev in s.held.iter().filter(|ev| !elsewhere(ev)) {
                if let (Some(id), Some(at)) = (&ev.comment_id, s.delivered_at.get(&ev.thread_id)) {
                    self.answerable_after.insert(id.clone(), at.clone());
                }
                lost.push(ev.clone());
            }
            lost.extend(s.inbox.iter().filter(|ev| !elsewhere(ev)).cloned());
        }
        self.requeue(lost);
        removed
    }

    fn requeue(&mut self, events: Vec<StreamCommentEvent>) {
        for ev in events {
            let queued =
                |p: &StreamCommentEvent| p.id == ev.id || (p.comment_id.is_some() && p.comment_id == ev.comment_id);
            if !self.pending.iter().any(queued) {
                self.pending.push(ev);
            }
        }
        self.pending.sort_by(|a, b| a.created_at.cmp(&b.created_at));
    }

    fn view(&self, target_kind: &str, target_id: &str) -> StreamStateView {
        StreamStateView {
            target_kind: target_kind.to_string(),
            target_id: target_id.to_string(),
            mode: self.mode,
            subscribers: self.subscribers.iter().map(Subscriber::view).collect(),
            pending_count: self.pending.len(),
            pending: self.pending.clone(),
            epoch: self.epoch,
            missing: false,
        }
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
        return TargetStream::default().view(target_kind, target_id);
    };
    entry.prune();
    entry.view(target_kind, target_id)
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
    entry.view(target_kind, target_id)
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

    entry.closed = false;
    let same_session = |s: &&mut Subscriber| {
        session_id.as_deref().is_some_and(|sid| !sid.is_empty() && s.session_id.as_deref() == Some(sid))
    };
    let sub_view = if let Some(existing) = entry.subscribers.iter_mut().find(same_session) {
        existing.last_seen = Instant::now();
        if !clean_name.is_empty() {
            existing.agent_name = clean_name.chars().take(80).collect();
        }
        existing.mark_listening();
        existing.view()
    } else {
        let name: String = name.chars().take(80).collect();
        // the same AI under a new session: its old entry would show as a second AI. What was sent to it, read or
        // not, goes with it: unread comments stay sent, and read ones are not handed out again unasked.
        let same_ai = |s: &Subscriber| s.agent_name == name && !s.waiting && s.waiter > 0;
        let mut replaced = Vec::new();
        for old in entry.subscribers.iter_mut().filter(|s| same_ai(s)) {
            replaced.push((
                std::mem::take(&mut old.inbox),
                std::mem::take(&mut old.held),
                std::mem::take(&mut old.active_thread_ids),
                std::mem::take(&mut old.delivered_at),
            ));
        }
        entry.remove_where(same_ai);
        // An AI with no call open may be gone for good, with comments it never read: they go back to the queue,
        // for the Send button (realtime hands them to the AI connecting now).
        let mut unread: Vec<_> =
            entry.subscribers.iter_mut().filter(|s| !s.waiting).flat_map(|s| s.inbox.drain(..)).collect();
        // not the ones the AI connecting now takes over
        unread.retain(|ev| !replaced.iter().any(|(inbox, ..)| inbox.iter().any(|e| e.comment_id == ev.comment_id)));
        entry.requeue(unread);
        let sub = Subscriber {
            id: new_id("cs"),
            agent_name: name,
            session_id: session_id.filter(|s| !s.trim().is_empty()),
            status: SubscriberStatus::Listening,
            connected_at: time::now_iso(),
            last_seen: Instant::now(),
            inbox: VecDeque::new(),
            active_thread_ids: Vec::new(),
            delivered_at: HashMap::new(),
            held: Vec::new(),
            waiter: 0,
            waiting: false,
            notify: Arc::new(Notify::new()),
        };
        let mut sub = sub;
        for (inbox, held, threads, delivered_at) in replaced {
            sub.inbox.extend(inbox);
            sub.held.extend(held);
            for thread_id in threads {
                if !sub.active_thread_ids.contains(&thread_id) {
                    sub.active_thread_ids.push(thread_id);
                }
            }
            sub.delivered_at.extend(delivered_at);
        }
        // what waited for an AI goes to the one that connects in realtime; what an AI has already read waits for the
        // Send button, or an AI that leaves it unanswered would be handed it again and again
        if entry.mode == DeliveryMode::Realtime {
            let (read, unread): (Vec<_>, Vec<_>) = std::mem::take(&mut entry.pending)
                .into_iter()
                .partition(|ev| ev.comment_id.as_ref().is_some_and(|id| entry.answerable_after.contains_key(id)));
            entry.pending = read;
            sub.inbox.extend(unread);
        }
        // What the old session read and did not answer may be unknown to this one (a new chat): the Send button
        // offers it again. Not handed over unasked, in realtime either.
        let unanswered: Vec<_> =
            sub.held.iter().filter(|h| !sub.inbox.iter().any(|e| e.comment_id == h.comment_id)).cloned().collect();
        for ev in &unanswered {
            if let (Some(id), Some(at)) = (&ev.comment_id, sub.delivered_at.get(&ev.thread_id)) {
                entry.answerable_after.insert(id.clone(), at.clone());
            }
        }
        entry.requeue(unanswered);
        let mut v = sub.view();
        v.is_new = true;
        entry.subscribers.push(sub);
        v
    };

    let state = entry.view(target_kind, target_id);
    (sub_view, state)
}

/// Remove a subscriber from a target and wake any active waiter so it exits cleanly. Returns true if it existed.
///
/// This is the AI going away (its connection closed). For the user's × use [`disconnect`].
pub fn unsubscribe(target_kind: &str, target_id: &str, sub_id: &str) -> bool {
    remove(target_kind, target_id, sub_id, Removal::Gone)
}

/// The user disconnects a subscriber: like [`unsubscribe`], and its session is refused from then on
/// ([`is_disconnected`]).
pub fn disconnect(target_kind: &str, target_id: &str, sub_id: &str) -> bool {
    remove(target_kind, target_id, sub_id, Removal::ByUser)
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Removal {
    Gone,
    ByUser,
}

fn remove(target_kind: &str, target_id: &str, sub_id: &str, why: Removal) -> bool {
    let k = key(target_kind, target_id);
    let mut g = hub().lock().unwrap_or_else(|e| e.into_inner());
    let Some(entry) = g.targets.get_mut(&k) else {
        return false;
    };
    let removed = entry.remove_where(|s| s.id == sub_id);
    for s in &removed {
        s.notify.notify_waiters();
        if why == Removal::ByUser {
            entry.epoch += 1;
            entry.kicked_subscribers.insert(s.id.clone());
            entry.kicked.extend(s.session_id.clone());
        }
    }
    !removed.is_empty()
}

/// Ends every wait, for an app that is shutting down: the server would otherwise stay up until each listener gave up.
pub fn close_all() {
    let mut g = hub().lock().unwrap_or_else(|e| e.into_inner());
    for entry in g.targets.values_mut() {
        entry.closed = true;
        for s in entry.remove_where(|_| true) {
            s.notify.notify_waiters();
        }
    }
}

/// The answer to a session the user disconnected, or `None` when this session may listen.
pub fn is_disconnected(target_kind: &str, target_id: &str, session_id: &str) -> Option<WaitResult> {
    let g = hub().lock().unwrap_or_else(|e| e.into_inner());
    let entry = g.targets.get(&key(target_kind, target_id))?;
    entry.kicked.contains(session_id).then(|| WaitResult::user_disconnected(entry.mode))
}

/// The threads subscribers were sent and have not answered, each with the `created_at` of the newest comment sent.
pub fn awaiting(target_kind: &str, target_id: &str) -> Vec<(String, String)> {
    let g = hub().lock().unwrap_or_else(|e| e.into_inner());
    let Some(entry) = g.targets.get(&key(target_kind, target_id)) else {
        return Vec::new();
    };
    let mut out: Vec<(String, String)> = entry
        .subscribers
        .iter()
        .flat_map(|s| s.active_thread_ids.iter().filter_map(|t| Some((t.clone(), s.delivered_at.get(t)?.clone()))))
        .collect();
    out.sort();
    out.dedup();
    out
}

/// Clears `thread_id` as [`mark_replied`] does, but only if nothing newer than `since` was delivered meanwhile.
pub fn mark_answered(target_kind: &str, target_id: &str, thread_id: &str, since: &str) {
    let newer = awaiting(target_kind, target_id).iter().any(|(t, at)| t == thread_id && at.as_str() > since);
    if !newer {
        mark_replied(target_kind, target_id, thread_id);
    }
}

/// Queues comments that were written while no AI was listening, for the subscriber that just connected. A comment
/// already queued, or a thread an AI is working on, is left out. In realtime mode they are delivered at once.
pub fn queue_unanswered(target_kind: &str, target_id: &str, found: Vec<StreamCommentEvent>) {
    let k = key(target_kind, target_id);
    let mut g = hub().lock().unwrap_or_else(|e| e.into_inner());
    let Some(entry) = g.targets.get_mut(&k) else {
        return;
    };
    for event in found {
        let known = |e: &StreamCommentEvent| e.comment_id == event.comment_id;
        let held = entry.pending.iter().any(known)
            || entry
                .subscribers
                .iter()
                .any(|s| s.inbox.iter().any(known) || (s.waiting && s.active_thread_ids.contains(&event.thread_id)));
        if held {
            continue;
        }
        // An AI that has the thread and no call open is either working on it or gone: the comment waits for the
        // Send button, even in realtime, so that two AIs are not set to work on it unasked.
        let taken = entry.subscribers.iter().any(|s| s.active_thread_ids.contains(&event.thread_id));
        if entry.mode == DeliveryMode::Realtime && !taken {
            for sub in &mut entry.subscribers {
                sub.inbox.push_back(event.clone());
                sub.notify.notify_one();
            }
        } else if entry.pending.len() < MAX_PENDING_EVENTS {
            entry.pending.push(event);
        }
    }
}

/// A comment no AI has read yet.
#[derive(Debug, Clone)]
pub struct Unread {
    /// The comment as it was posted.
    pub event: StreamCommentEvent,
    /// Whether an AI's reply in its thread answers it. Not for one written while an AI was working on the thread,
    /// or one the user already sent: that AI has not seen it.
    pub reply_answers: bool,
    /// The AI comment must be newer than this; `None` means newer than the comment itself.
    pub since: Option<String>,
}

/// The comments waiting for Send and those sent but not yet read.
pub fn unread(target_kind: &str, target_id: &str) -> Vec<Unread> {
    let g = hub().lock().unwrap_or_else(|e| e.into_inner());
    let Some(entry) = g.targets.get(&key(target_kind, target_id)) else {
        return Vec::new();
    };
    let queued = entry.pending.iter().map(|event| Unread {
        event: event.clone(),
        reply_answers: event.comment_id.as_ref().is_none_or(|id| !entry.follow_ups.contains(id)),
        since: event.comment_id.as_ref().and_then(|id| entry.answerable_after.get(id).cloned()),
    });
    let sent = entry.subscribers.iter().flat_map(|s| &s.inbox);
    queued.chain(sent.map(|event| Unread { event: event.clone(), reply_answers: false, since: None })).collect()
}

/// Ids of the comments written while an AI was working on their thread that no AI has been handed since.
pub fn not_handed_over(target_kind: &str, target_id: &str) -> HashSet<String> {
    let g = hub().lock().unwrap_or_else(|e| e.into_inner());
    g.targets.get(&key(target_kind, target_id)).map(|entry| entry.follow_ups.clone()).unwrap_or_default()
}

/// Changes unread comments to match what they are now: `None` for a comment id drops it (deleted, resolved or
/// answered), `Some` is its current text. Comments not named stay as they are.
pub fn revise_unread(target_kind: &str, target_id: &str, now: &HashMap<String, Option<String>>) {
    let mut g = hub().lock().unwrap_or_else(|e| e.into_inner());
    let Some(entry) = g.targets.get_mut(&key(target_kind, target_id)) else {
        return;
    };
    let revise = |event: &mut StreamCommentEvent| {
        let Some(change) = event.comment_id.as_ref().and_then(|id| now.get(id)) else {
            return true;
        };
        if let Some(body) = change {
            event.body.clone_from(body);
        }
        change.is_some()
    };
    entry.pending.retain_mut(revise);
    for sub in &mut entry.subscribers {
        sub.inbox.retain_mut(revise);
    }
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
/// flipping any subscriber with no remaining active threads back to `Listening`. Returns true when something changed,
/// so the caller can tell the screens.
pub fn mark_replied(target_kind: &str, target_id: &str, thread_id: &str) -> bool {
    let k = key(target_kind, target_id);
    let mut g = hub().lock().unwrap_or_else(|e| e.into_inner());
    let Some(entry) = g.targets.get_mut(&k) else {
        return false;
    };
    let mut changed = false;
    for sub in &mut entry.subscribers {
        if sub.answered(thread_id) {
            // it has just answered: the shorter idle TTL counts from now
            sub.last_seen = Instant::now();
            changed = true;
        }
    }
    changed
}

/// Record a newly posted comment or reply.
///
/// - On a target no AI has ever subscribed to, this is a no-op (returns `false`).
/// - Where the AIs have all left, it is queued, so the count the screen shows stays true.
/// - In `Realtime` mode, pushes directly to every active subscriber's inbox and wakes them up.
/// - In `Batch` mode, appends to the target's `pending` queue until the user clicks Send.
pub fn on_comment(event: StreamCommentEvent) -> bool {
    let k = key(&event.target_kind, &event.target_id);
    let mut g = hub().lock().unwrap_or_else(|e| e.into_inner());
    let Some(entry) = g.targets.get_mut(&k) else {
        return false;
    };
    entry.prune();
    // Never echo an AI's own MCP reply back into the stream queue — instead clear its working indicator
    // for that thread so the UI immediately stops showing "AI is replying...".
    let author_lc = event.author.trim().to_ascii_lowercase();
    let is_ai_author = author_lc == "agent"
        || author_lc == "ai agent"
        || entry.subscribers.iter().any(|s| s.agent_name.eq_ignore_ascii_case(&author_lc));
    if is_ai_author {
        for sub in &mut entry.subscribers {
            sub.answered(&event.thread_id);
        }
        return false;
    }
    if entry.handed.contains(&event.thread_id) {
        entry.follow_ups.extend(event.comment_id.clone());
    }
    match entry.mode {
        DeliveryMode::Realtime if !entry.subscribers.is_empty() => {
            for sub in &mut entry.subscribers {
                sub.inbox.push_back(event.clone());
                sub.notify.notify_one();
            }
        }
        DeliveryMode::Batch | DeliveryMode::Realtime => {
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

/// One open wait call. Dropped unfinished (the client closed the connection), it removes its subscriber so the UI
/// never shows a stale "Listening", unless a newer wait has taken over.
struct OpenWait {
    k: String,
    sub_id: String,
    number: u64,
    done: bool,
}

impl OpenWait {
    fn is_current(&self, sub: &Subscriber) -> bool {
        sub.waiter == self.number
    }

    /// The answer this wait has now, if any.
    fn poll(&mut self, last: bool) -> Option<WaitResult> {
        let mut g = hub().lock().unwrap_or_else(|e| e.into_inner());
        let Some(entry) = g.targets.get_mut(&self.k) else {
            self.done = true;
            return Some(WaitResult::ended(DeliveryMode::Batch, "gone", "The listener is gone. Listen again."));
        };
        let mode = entry.mode;
        let closed = entry.closed;
        let by_user = entry.kicked_subscribers.contains(&self.sub_id);
        let Some(sub) = entry.subscribers.iter_mut().find(|s| s.id == self.sub_id) else {
            self.done = true;
            return Some(if by_user {
                WaitResult::user_disconnected(mode)
            } else if closed {
                let message = "The board closed. Do not listen again: your next change gives a new command.";
                WaitResult::ended(mode, "closed", message)
            } else {
                WaitResult::ended(mode, "gone", "The listener is gone. Listen again.")
            });
        };
        if !self.is_current(sub) {
            self.done = true;
            return Some(WaitResult::ended(
                mode,
                "replaced",
                "A newer listen call took over. Nothing to do for this one.",
            ));
        }
        sub.last_seen = Instant::now();
        let events: Vec<StreamCommentEvent> = sub.inbox.drain(..).collect();
        if events.is_empty() && !last {
            return None;
        }
        if !events.is_empty() {
            for id in events.iter().filter_map(|ev| ev.comment_id.as_ref()) {
                entry.follow_ups.remove(id);
                entry.answerable_after.remove(id);
            }
            entry.handed.extend(events.iter().map(|ev| ev.thread_id.clone()));
            sub.mark_working(&events);
        }
        sub.waiting = false;
        self.done = true;
        let timed_out = events.is_empty();
        Some(WaitResult::events(events, timed_out, mode))
    }
}

impl Drop for OpenWait {
    fn drop(&mut self) {
        if self.done {
            return;
        }
        let removed = {
            let mut g = hub().lock().unwrap_or_else(|e| e.into_inner());
            g.targets
                .get_mut(&self.k)
                .is_some_and(|entry| !entry.remove_where(|s| s.id == self.sub_id && s.waiter == self.number).is_empty())
        };
        if let (true, Ok(runtime)) = (removed, tokio::runtime::Handle::try_current()) {
            runtime.spawn(async { events::publish("invalidate", &[]).await });
        }
    }
}

/// Long-poll wait for delivered comment events for `sub_id`.
///
/// When `timeout` is `None`, waits (refreshing the heartbeat every 20 s) until events arrive or the subscriber is
/// disconnected. A newer wait for the same subscriber ends this one. Returns `None` if the subscriber id is unknown
/// on entry.
pub async fn wait_events(
    target_kind: &str,
    target_id: &str,
    sub_id: &str,
    timeout: Option<Duration>,
) -> Option<WaitResult> {
    let k = key(target_kind, target_id);
    let deadline = timeout.map(|d| Instant::now() + d);

    let (notify, mut wait) = {
        let mut g = hub().lock().unwrap_or_else(|e| e.into_inner());
        let entry = g.targets.get_mut(&k)?;
        entry.prune();
        let sub = entry.subscribers.iter_mut().find(|s| s.id == sub_id)?;
        sub.last_seen = Instant::now();
        sub.waiter += 1;
        sub.waiting = true;
        if sub.inbox.is_empty() {
            sub.mark_listening();
        }
        sub.notify.notify_waiters();
        let wait = OpenWait { k: k.clone(), sub_id: sub_id.to_string(), number: sub.waiter, done: false };
        (Arc::clone(&sub.notify), wait)
    };

    let mut announced = false;
    loop {
        // registered before looking, so a wake-up between the look and the sleep is not lost
        let woken = notify.notified();
        tokio::pin!(woken);
        woken.as_mut().enable();

        let remaining = deadline.map(|dl| dl.saturating_duration_since(Instant::now()));
        if let Some(res) = wait.poll(remaining.is_some_and(|r| r.is_zero())) {
            if !res.timed_out {
                events::publish("invalidate", &[]).await;
            }
            return Some(res);
        }
        if !announced {
            announced = true;
            events::publish("invalidate", &[]).await;
        }
        let step = remaining.map_or(Duration::from_secs(20), |r| r.min(Duration::from_secs(20)));
        let _ = tokio::time::timeout(step, woken).await;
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
        assert!(disconnect("canvas", &target, &sub.id));

        let res = waiter.await.unwrap().unwrap();
        assert!(res.disconnected);
        assert!(res.do_not_reconnect);
        assert_eq!(res.disconnect_reason.as_deref(), Some("user_disconnected"));
        assert!(res.message.is_some());
    }

    #[tokio::test]
    async fn a_subscriber_that_leaves_by_itself_is_not_reported_as_disconnected_by_the_user() {
        let target = new_id("cv_test_gone");
        let (sub, _) = subscribe("canvas", &target, "Claude", None);
        let sub_id = sub.id.clone();
        let target_bg = target.clone();
        let waiter = tokio::spawn(async move { wait_events("canvas", &target_bg, &sub_id, None).await });

        tokio::time::sleep(Duration::from_millis(25)).await;
        assert!(unsubscribe("canvas", &target, &sub.id));

        let res = waiter.await.unwrap().unwrap();
        assert_eq!(res.disconnect_reason.as_deref(), Some("gone"));
        assert_eq!(get_state("canvas", &target).epoch, 0);
    }

    #[test]
    fn comments_an_ai_never_received_go_back_to_pending() {
        let target = new_id("cv_test_requeue");
        let (sub, _) = subscribe("canvas", &target, "Claude", None);
        set_mode("canvas", &target, DeliveryMode::Realtime);
        assert!(on_comment(sample_event(&target, "Not read yet")));
        assert!(unsubscribe("canvas", &target, &sub.id));
        assert_eq!(get_state("canvas", &target).pending_count, 1);

        // realtime: the next AI gets it without a Send click
        let (next, state) = subscribe("canvas", &target, "Claude", None);
        assert_eq!(state.pending_count, 0);
        assert_eq!(next.queued_count, 1);
    }

    #[test]
    fn a_session_the_user_disconnected_stays_out() {
        let target = new_id("cv_test_kick");
        let (sub, _) = subscribe("canvas", &target, "Claude", Some("s1".into()));
        assert!(disconnect("canvas", &target, &sub.id));
        assert!(is_disconnected("canvas", &target, "s1").is_some_and(|r| r.do_not_reconnect));
        assert!(is_disconnected("canvas", &target, "s2").is_none());
        // another session connecting does not lift the refusal
        assert!(subscribe("canvas", &target, "Claude", Some("s2".into())).0.is_new);
        assert!(is_disconnected("canvas", &target, "s1").is_some());
    }

    #[tokio::test]
    async fn a_newer_wait_replaces_the_older_without_disconnecting() {
        let target = new_id("cv_test_two_waits");
        let (sub, _) = subscribe("canvas", &target, "Claude", Some("s1".into()));
        let (first_target, first_id) = (target.clone(), sub.id.clone());
        let first = tokio::spawn(async move { wait_events("canvas", &first_target, &first_id, None).await });
        tokio::time::sleep(Duration::from_millis(25)).await;
        let (second_target, second_id) = (target.clone(), sub.id.clone());
        let second = tokio::spawn(async move { wait_events("canvas", &second_target, &second_id, None).await });

        let replaced = first.await.unwrap().unwrap();
        assert_eq!(replaced.disconnect_reason.as_deref(), Some("replaced"));
        assert!(!replaced.do_not_reconnect);
        assert!(get_state("canvas", &target).subscribers[0].waiting);

        // closing the connection of the live wait removes the subscriber
        second.abort();
        let _ = second.await;
        assert!(get_state("canvas", &target).subscribers.is_empty());
    }

    #[tokio::test]
    async fn a_thread_held_by_an_ai_with_no_open_call_is_queued_again_for_the_next_one() {
        let target = new_id("cv_test_dead");
        let (sub, _) = subscribe("canvas", &target, "Claude", None);
        set_mode("canvas", &target, DeliveryMode::Realtime);
        on_comment(sample_event(&target, "Heard, never answered"));
        wait_events("canvas", &target, &sub.id, Some(Duration::from_secs(1))).await.unwrap();
        set_mode("canvas", &target, DeliveryMode::Batch);

        let (next, _) = subscribe("canvas", &target, "Claude", Some("new".to_string()));
        assert_ne!(next.id, sub.id);
        queue_unanswered("canvas", &target, vec![sample_event(&target, "Heard, never answered")]);
        assert_eq!(get_state("canvas", &target).pending_count, 1);
    }

    /// A second comment in `th_1`, as written `n` seconds later.
    fn later_event(target_id: &str, comment_id: &str, n: u64) -> StreamCommentEvent {
        let mut event = sample_event(target_id, comment_id);
        event.comment_id = Some(comment_id.into());
        event.created_at = format!("{}-{n}", event.created_at);
        event
    }

    #[tokio::test]
    async fn a_comment_added_while_the_ai_works_is_not_answered_by_its_reply() {
        let target = new_id("cv_test_follow");
        let (sub, _) = subscribe("canvas", &target, "Claude", Some("s1".into()));
        on_comment(sample_event(&target, "Shorten this"));
        flush_pending("canvas", &target, None);
        wait_events("canvas", &target, &sub.id, Some(Duration::from_secs(1))).await.unwrap();
        on_comment(later_event(&target, "cm_2", 1));

        let waiting = unread("canvas", &target);
        assert_eq!(waiting.len(), 1);
        assert!(!waiting[0].reply_answers);
    }

    #[tokio::test]
    async fn what_a_gone_ai_never_read_is_not_lost() {
        let target = new_id("cv_test_stale");
        let (sub, _) = subscribe("canvas", &target, "Claude", Some("s1".into()));
        on_comment(sample_event(&target, "First"));
        flush_pending("canvas", &target, None);
        wait_events("canvas", &target, &sub.id, Some(Duration::from_secs(1))).await.unwrap();
        // the AI is gone; a Send still lands in its inbox
        on_comment(later_event(&target, "cm_2", 1));
        assert_eq!(flush_pending("canvas", &target, None).delivered, 1);

        // another AI takes nothing over unasked; the same one, listening again, has it: it was sent to it
        subscribe("canvas", &target, "Antigravity", Some("s2".into()));
        assert_eq!(get_state("canvas", &target).pending_count, 1);
        flush_pending("canvas", &target, None);
        subscribe("canvas", &target, "Claude", Some("s3".into()));
        let state = get_state("canvas", &target);
        // only what it had read and not answered is offered again; the unread one goes straight to it
        assert_eq!(state.pending.iter().map(|e| e.body.as_str()).collect::<Vec<_>>(), ["First"]);
        assert_eq!(state.subscribers.iter().find(|s| s.agent_name == "Claude").map(|s| s.queued_count), Some(1));
    }

    #[tokio::test]
    async fn one_of_two_ais_leaving_keeps_only_what_the_other_lacks() {
        let target = new_id("cv_test_one_leaves");
        let (a, _) = subscribe("canvas", &target, "A", Some("a".into()));
        let (b, _) = subscribe("canvas", &target, "B", Some("b".into()));
        on_comment(sample_event(&target, "For both"));
        flush_pending("canvas", &target, None);
        assert!(unsubscribe("canvas", &target, &a.id));
        assert_eq!(get_state("canvas", &target).pending_count, 0);
        assert!(unsubscribe("canvas", &target, &b.id));
        assert_eq!(get_state("canvas", &target).pending_count, 1);
    }

    #[tokio::test]
    async fn a_session_stays_one_subscriber_whatever_name_it_gives() {
        let target = new_id("cv_test_rename");
        subscribe("canvas", &target, "AI", Some("s1".into()));
        let long = "x".repeat(120);
        subscribe("canvas", &target, &long, Some("s1".into()));
        subscribe("canvas", &target, &long, Some("s1".into()));
        let subscribers = get_state("canvas", &target).subscribers;
        assert_eq!(subscribers.len(), 1);
        assert_eq!(subscribers[0].agent_name.len(), 80);
    }

    #[tokio::test]
    async fn an_ai_that_answered_and_is_replaced_does_not_show_as_a_second_one() {
        let target = new_id("cv_test_ghost");
        let (old, _) = subscribe("canvas", &target, "Claude", Some("s1".into()));
        on_comment(sample_event(&target, "Fix it"));
        flush_pending("canvas", &target, None);
        wait_events("canvas", &target, &old.id, Some(Duration::from_secs(1))).await.unwrap();
        assert!(mark_replied("canvas", &target, "th_1"));
        assert!(!mark_replied("canvas", &target, "th_1"));

        let (new, state) = subscribe("canvas", &target, "Claude", Some("s2".into()));
        assert_eq!(state.subscribers.len(), 1);
        assert_eq!(state.subscribers[0].id, new.id);
    }

    #[tokio::test]
    async fn an_ai_that_does_not_listen_again_is_gone_after_a_short_grace() {
        let target = new_id("cv_test_grace");
        let (sub, _) = subscribe("canvas", &target, "Claude", None);
        wait_events("canvas", &target, &sub.id, Some(Duration::from_millis(10))).await.unwrap();
        let age = |by: Duration| {
            let mut g = hub().lock().unwrap_or_else(|e| e.into_inner());
            let entry = g.targets.get_mut(&key("canvas", &target)).expect("target");
            entry.subscribers[0].last_seen = Instant::now().checked_sub(by).expect("a clock old enough");
        };
        age(RELISTEN_GRACE - Duration::from_secs(1));
        assert_eq!(get_state("canvas", &target).subscribers.len(), 1);
        age(RELISTEN_GRACE);
        assert!(get_state("canvas", &target).subscribers.is_empty());
    }

    #[test]
    fn comments_after_the_last_ai_left_are_still_counted() {
        let target = new_id("cv_test_after");
        assert!(!on_comment(sample_event(&target, "No AI was ever here")));
        let (sub, _) = subscribe("canvas", &target, "Claude", None);
        set_mode("canvas", &target, DeliveryMode::Realtime);
        assert!(disconnect("canvas", &target, &sub.id));
        assert!(on_comment(later_event(&target, "cm_2", 1)));
        assert_eq!(get_state("canvas", &target).pending_count, 1);
    }

    #[tokio::test]
    async fn an_ai_that_listens_again_without_replying_stays_one_ai() {
        let target = new_id("cv_test_noreply");
        let (first, _) = subscribe("canvas", &target, "Claude", Some("s1".into()));
        on_comment(sample_event(&target, "Fix it"));
        flush_pending("canvas", &target, None);
        wait_events("canvas", &target, &first.id, Some(Duration::from_secs(1))).await.unwrap();

        let (_, state) = subscribe("canvas", &target, "Claude", Some("s2".into()));
        assert_eq!(state.subscribers.len(), 1);
        assert_eq!(state.subscribers[0].active_thread_ids, ["th_1"]);
        // offered again, not handed over unasked
        assert_eq!((state.pending_count, state.subscribers[0].queued_count), (1, 0));
        assert!(mark_replied("canvas", &target, "th_1"));
        assert!(get_state("canvas", &target).subscribers[0].active_thread_ids.is_empty());
    }

    #[tokio::test]
    async fn what_a_lost_ai_had_read_goes_back_to_the_queue() {
        let target = new_id("cv_test_lost");
        let (sub, _) = subscribe("canvas", &target, "Claude", Some("s1".into()));
        on_comment(sample_event(&target, "Fix it"));
        flush_pending("canvas", &target, None);
        wait_events("canvas", &target, &sub.id, Some(Duration::from_secs(1))).await.unwrap();
        assert_eq!(get_state("canvas", &target).pending_count, 0);

        assert!(disconnect("canvas", &target, &sub.id));
        let queued = unread("canvas", &target);
        assert_eq!(queued.len(), 1);
        assert!(queued[0].since.is_some(), "only a reply written after the delivery answers it");
    }

    #[tokio::test]
    async fn a_sent_comment_stays_sent_when_the_ai_listens_under_a_new_session() {
        let target = new_id("cv_test_sent");
        let (first, _) = subscribe("canvas", &target, "Claude", Some("s1".into()));
        wait_events("canvas", &target, &first.id, Some(Duration::from_millis(10))).await.unwrap();
        on_comment(sample_event(&target, "Fix it"));
        flush_pending("canvas", &target, None);

        let (second, state) = subscribe("canvas", &target, "Claude", Some("s2".into()));
        assert_eq!(state.pending_count, 0);
        let got = wait_events("canvas", &target, &second.id, Some(Duration::from_secs(1))).await.unwrap();
        assert_eq!(got.events.len(), 1);
    }

    #[tokio::test]
    async fn a_comment_after_a_first_reply_is_not_answered_by_the_next_one() {
        let target = new_id("cv_test_onit");
        let (sub, _) = subscribe("canvas", &target, "Claude", None);
        on_comment(sample_event(&target, "Fix it"));
        flush_pending("canvas", &target, None);
        wait_events("canvas", &target, &sub.id, Some(Duration::from_secs(1))).await.unwrap();
        assert!(mark_replied("canvas", &target, "th_1"));

        on_comment(later_event(&target, "cm_2", 1));
        let queued = unread("canvas", &target);
        assert_eq!(queued.len(), 1);
        assert!(!queued[0].reply_answers);
    }

    #[tokio::test]
    async fn realtime_does_not_hand_out_a_read_comment_again() {
        let target = new_id("cv_test_again");
        set_mode("canvas", &target, DeliveryMode::Realtime);
        let (first, _) = subscribe("canvas", &target, "Claude", Some("s1".into()));
        on_comment(sample_event(&target, "Fix it"));
        wait_events("canvas", &target, &first.id, Some(Duration::from_secs(1))).await.unwrap();

        for session in ["s2", "s3", "s4"] {
            let (sub, state) = subscribe("canvas", &target, "Claude", Some(session.into()));
            assert_eq!((state.pending_count, sub.queued_count), (1, 0), "{session}");
            wait_events("canvas", &target, &sub.id, Some(Duration::from_millis(10))).await.unwrap();
        }
    }

    #[tokio::test]
    async fn a_follow_up_survives_the_reply_even_after_the_ai_is_gone() {
        let target = new_id("cv_test_late");
        let (sub, _) = subscribe("canvas", &target, "Claude", None);
        on_comment(sample_event(&target, "Fix it"));
        flush_pending("canvas", &target, None);
        wait_events("canvas", &target, &sub.id, Some(Duration::from_secs(1))).await.unwrap();
        // "on it", and then quiet for longer than the grace
        assert!(mark_replied("canvas", &target, "th_1"));
        assert!(unsubscribe("canvas", &target, &sub.id));

        on_comment(later_event(&target, "cm_2", 1));
        let queued = unread("canvas", &target);
        assert_eq!(queued.len(), 1);
        assert!(!queued[0].reply_answers);
    }

    #[tokio::test]
    async fn waiting_again_keeps_the_thread_waiting_for_a_reply() {
        let target = new_id("cv_test_keep");
        let (sub, _) = subscribe("canvas", &target, "Claude", None);
        set_mode("canvas", &target, DeliveryMode::Realtime);
        assert!(on_comment(sample_event(&target, "Fix it")));
        wait_events("canvas", &target, &sub.id, Some(Duration::from_secs(1))).await.unwrap();
        wait_events("canvas", &target, &sub.id, Some(Duration::from_millis(30))).await.unwrap();
        assert_eq!(get_state("canvas", &target).subscribers[0].active_thread_ids, vec!["th_1".to_string()]);
    }
}
