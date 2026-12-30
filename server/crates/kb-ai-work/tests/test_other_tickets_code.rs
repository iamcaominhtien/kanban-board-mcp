//! A ticket takes no other ticket's code along (issue #494): whatever way the board hands a branch over, a commit of
//! another ticket that is not in the base branch holds it back, and ordinary work is never held.

// Unix only: the fake `gh` is a shell script.
#![cfg(unix)]

mod common;

use std::path::{Path, PathBuf};

use kb_ai_work::releases::{self, Asker, Confirm, RunEnd};
use kb_ai_work::worktrees;
use kb_board::tickets::{self, NewTicket};
use kb_db::database;
use kb_db::entities::{ai_worktree, member, release_ticket, ticket};
use kb_db::sea_orm::ActiveValue::Set;
use kb_db::sea_orm::{ActiveModelTrait, ColumnTrait, EntityTrait, IntoActiveModel, QueryFilter};
use serde_json::{Value, json};

const ME: &str = "An Nguyen";

struct Board {
    pid: String,
    repo: PathBuf,
}

/// One ticket with its folder.
struct Work {
    id: String,
    folder: PathBuf,
    branch: String,
}

async fn row(id: &str) -> ai_worktree::Model {
    ai_worktree::Entity::find_by_id(id).one(&database::session()).await.expect("read").expect("a folder")
}

fn tip(dir: &Path, name: &str) -> String {
    common::git(dir, &["rev-parse", name]).trim().to_string()
}

fn commit(dir: &Path, file: &str, text: &str, message: &str) -> String {
    common::write_files(dir, &[(file, text)]);
    common::git(dir, &["add", "-A"]);
    common::git(dir, &["commit", "-qm", message]);
    tip(dir, "HEAD")
}

/// [`commit`] with the time it was made, seconds after the start of 2030: two commits of one second say nothing of
/// which came first.
fn commit_at(dir: &Path, second: u32, file: &str, message: &str) {
    common::write_files(dir, &[(file, file)]);
    common::git(dir, &["add", "-A"]);
    git_at(dir, second, &["commit", "-qm", message]);
}

fn git_at(dir: &Path, second: u32, args: &[&str]) {
    let date = format!("{} +0000", 1_893_456_000 + second);
    let done = std::process::Command::new("git")
        .args(["-c", "user.email=t@t", "-c", "user.name=T"])
        .args(args)
        .envs([("GIT_AUTHOR_DATE", &date), ("GIT_COMMITTER_DATE", &date)])
        .current_dir(dir)
        .status()
        .expect("git runs");
    assert!(done.success(), "git {args:?}");
}

fn merge_in(dir: &Path, branch: &str) {
    common::git(dir, &["merge", "-q", "--no-edit", branch]);
}

async fn board(name: &str) -> Board {
    kb_ai::hooks::register();
    kb_ai_work::register();
    let session = database::session();
    let none = ai_worktree::ActiveModel { port: Set(None), ..Default::default() };
    ai_worktree::Entity::update_many().set(none).exec(&session).await.expect("ports");
    session.commit().await.expect("commit");
    let repo = common::repo(name);
    let (pid, _) = common::project().await;
    common::worktrees_on(&pid, json!({"base_branch": "main"})).await;
    Board { pid, repo }
}

impl Board {
    async fn folder_for(&self, ticket: &ticket::Model) -> Work {
        let row = common::ensure_worktree(ticket, &self.repo).await.expect("ensure").expect("a folder");
        Work { id: ticket.id.clone(), folder: PathBuf::from(row.path), branch: row.branch }
    }

    /// A ticket whose folder has no commit of its own.
    async fn fresh(&self, title: &str) -> Work {
        let ticket = common::ticket(&self.pid, title, "in_progress").await;
        self.folder_for(&ticket).await
    }

    /// A ticket with one commit that adds `file`.
    async fn ticket(&self, title: &str, file: &str) -> Work {
        let work = self.fresh(title).await;
        commit(&work.folder, file, file, &format!("{title}: add {file}"));
        work
    }

    fn main(&self) -> String {
        tip(&self.repo, "main")
    }

    fn main_has(&self, file: &str) -> bool {
        common::git(&self.repo, &["ls-tree", "-r", "--name-only", "main"]).lines().any(|line| line == file)
    }

    fn with_origin(&self, name: &str) -> PathBuf {
        let bare = common::bare_remote(&self.repo, name);
        common::git(&self.repo, &["push", "-q", "origin", "main"]);
        bare
    }
}

async fn merge(work: &Work) -> Value {
    worktrees::merge(&work.id, ME).await.expect("an answer")
}

async fn card(work: &Work) -> Option<String> {
    worktrees::not_handed_over(&database::session(), &work.id).await.expect("an answer")
}

/// What the board says when `work` holds code of the unfinished `other`.
fn held(work: &Work, other: &Work) -> String {
    let (b, a) = (&work.id, &other.id);
    format!(
        "The branch of {b} also holds code of {a} that is not in main. Finish {a} first, or make the branch of {b} new \
         from main, with only the commits of {b}."
    )
}

/// The card and Merge both say that `work` holds code of `other`, and nothing moved.
async fn assert_held(b: &Board, work: &Work, other: &Work) {
    let (main, own) = (b.main(), tip(&work.folder, "HEAD"));
    let wanted = held(work, other);
    assert_eq!(card(work).await.as_deref(), Some(wanted.as_str()), "the card says it before anybody presses Merge");
    assert_eq!(merge(work).await, json!({"merged": false, "refused": wanted, "release": true}));
    assert_eq!((b.main(), tip(&work.folder, "HEAD")), (main, own), "nothing moved");
}

async fn assert_goes(b: &Board, work: &Work, file: &str) {
    assert_eq!(card(work).await, None);
    assert_eq!(merge(work).await["merged"], true);
    assert!(b.main_has(file), "{file} is in main");
}

#[tokio::test]
async fn test_merge_waits_for_the_ticket_whose_code_is_inside() {
    let _g = common::init().await;
    let b = board("oc_merge").await;
    let a = b.ticket("A", "a.txt").await;
    let own = b.ticket("B", "b.txt").await;
    merge_in(&own.folder, &a.branch);
    common::write_files(&own.folder, &[("draft.txt", "not committed")]);
    assert_held(&b, &own, &a).await;
    assert!(!b.main_has("a.txt"));
    // the one whose code was taken goes on as before, and then the other one is let go by itself
    assert_goes(&b, &a, "a.txt").await;
    assert_goes(&b, &own, "b.txt").await;
}

#[tokio::test]
async fn test_a_merge_left_open_in_the_folder_is_seen_once_it_is_committed() {
    let _g = common::init().await;
    let b = board("oc_open_merge").await;
    let a = b.ticket("A", "a.txt").await;
    let own = b.ticket("B", "b.txt").await;
    common::git(&own.folder, &["merge", "-q", "--no-ff", "--no-commit", &a.branch]);
    let main = b.main();
    let answer = merge(&own).await;
    assert_eq!(answer["refused"], held(&own, &a).as_str(), "{answer}");
    assert_eq!(b.main(), main);
    assert!(own.folder.join("a.txt").exists(), "nothing is lost");
}

#[tokio::test]
async fn test_review_pushes_nothing_and_opens_no_pull_request() {
    let _g = common::init().await;
    common::fake_gh_reset();
    common::fake_gh_set("pr_create", "https://github.com/o/r/pull/812\n", "", 0);
    let b = board("oc_review").await;
    let origin = b.with_origin("oc_review");
    let a = b.ticket("A", "a.txt").await;
    for route in ["pr", "branch"] {
        common::worktrees_on(&b.pid, json!({"handover": route})).await;
        let own = b.ticket(&format!("B {route}"), &format!("{route}.txt")).await;
        merge_in(&own.folder, &a.branch);
        assert_eq!(worktrees::on_review(&own.id).await.expect("an answer"), None, "{route}");
        assert_eq!(merge(&own).await["refused"], held(&own, &a).as_str(), "{route}");
        assert_eq!(common::git(&origin, &["for-each-ref", &format!("refs/heads/{}", own.branch)]), "", "{route}");
    }
    assert!(common::fake_gh_calls().is_empty(), "{:?}", common::fake_gh_calls());
    // a clean one is pushed as before
    let clean = b.ticket("C", "c.txt").await;
    assert_eq!(worktrees::on_review(&clean.id).await.expect("an answer").expect("handed over")["pushed"], true);
    assert_ne!(common::git(&origin, &["for-each-ref", &format!("refs/heads/{}", clean.branch)]), "");
}

#[tokio::test]
async fn test_an_open_pull_request_is_not_marked_ready_when_origin_holds_the_other_code() {
    let _g = common::init().await;
    common::fake_gh_reset();
    common::fake_gh_set("pr_create", "https://github.com/o/r/pull/812\n", "", 0);
    let b = board("oc_ready").await;
    b.with_origin("oc_ready");
    common::worktrees_on(&b.pid, json!({"handover": "pr"})).await;
    let a = b.ticket("A", "a.txt").await;
    let own = b.ticket("B", "b.txt").await;
    worktrees::on_review(&own.id).await.expect("an answer").expect("handed over");
    let clean = tip(&own.folder, "HEAD");
    merge_in(&own.folder, &a.branch);
    common::git(&own.folder, &["push", "-q", "origin", &own.branch]);
    let ready = || common::fake_gh_calls().iter().any(|call| call.contains("pr ready"));
    // the folder is clean again, the branch at origin still holds the other code
    common::git(&own.folder, &["reset", "-q", "--hard", &clean]);
    let said = merge(&own).await;
    assert!(said["refused"].as_str().is_some_and(|why| why.contains(&a.id)), "{said}");
    assert!(!ready(), "{:?}", common::fake_gh_calls());
}

#[tokio::test]
async fn test_whose_code_it_is_is_known_after_the_other_branch_changed() {
    let _g = common::init().await;
    let b = board("oc_changed").await;
    // it moved on
    let a = b.ticket("A", "a.txt").await;
    let own = b.ticket("B", "b.txt").await;
    merge_in(&own.folder, &a.branch);
    commit(&a.folder, "more.txt", "more", "more of A");
    assert_held(&b, &own, &a).await;
    // it was rebased and then reworded: the branch does not hold the commit any more
    commit(&b.repo, "m.txt", "m", "main moves");
    common::git(&a.folder, &["rebase", "-q", "main"]);
    common::git(&a.folder, &["commit", "-q", "--amend", "-m", "reworded"]);
    assert_held(&b, &own, &a).await;
    // it was reset
    common::git(&a.folder, &["reset", "-q", "--hard", "main"]);
    assert_held(&b, &own, &a).await;
}

#[tokio::test]
async fn test_a_deleted_branch_keeps_its_name_in_the_merge_and_else_cannot_be_told() {
    let _g = common::init().await;
    let b = board("oc_deleted").await;
    let drop_branch = |work: &Work| {
        common::git(&b.repo, &["worktree", "remove", "--force", &work.folder.to_string_lossy()]);
        common::git(&b.repo, &["branch", "-qD", &work.branch]);
    };
    // the merge names it
    let a = b.ticket("A", "a.txt").await;
    let own = b.ticket("B", "b.txt").await;
    merge_in(&own.folder, &a.branch);
    drop_branch(&a);
    assert_held(&b, &own, &a).await;
    // merged by its commit, nothing names it
    let gone = b.ticket("Gone", "gone.txt").await;
    let taken = b.ticket("Taker", "taker.txt").await;
    merge_in(&taken.folder, &tip(&gone.folder, "HEAD"));
    drop_branch(&gone);
    let said = merge(&taken).await["refused"].as_str().unwrap_or_default().to_string();
    let key = &taken.id;
    assert!(said.starts_with(&format!("The branch of {key} also holds commits that {key} did not make")), "{said}");
    assert!(said.contains("cannot tell whose") && said.contains("make its branch new from main"), "{said}");
    assert!(!b.main_has("gone.txt"));
    // a ticket with commits of its own only is not touched by all of that
    let clean = b.ticket("Clean", "clean.txt").await;
    assert_goes(&b, &clean, "clean.txt").await;
}

#[tokio::test]
async fn test_a_rewrite_of_the_branch_does_not_make_the_other_code_its_own() {
    let _g = common::init().await;
    let b = board("oc_rewrite").await;
    // a rebase gives the commits of A new ids
    let a = b.ticket("A", "a.txt").await;
    let own = b.ticket("B", "b.txt").await;
    merge_in(&own.folder, &a.branch);
    commit(&b.repo, "m.txt", "m", "main moves");
    common::git(&own.folder, &["rebase", "-q", "main"]);
    assert_held(&b, &own, &a).await;
    // also when A's branch is gone by then
    common::git(&b.repo, &["worktree", "remove", "--force", &a.folder.to_string_lossy()]);
    common::git(&b.repo, &["branch", "-qD", &a.branch]);
    assert_held(&b, &own, &a).await;
    // an amend on top of the other one's commit
    let c = b.ticket("C", "c.txt").await;
    let amends = b.fresh("Amends").await;
    merge_in(&amends.folder, &c.branch);
    common::git(&amends.folder, &["commit", "-q", "--amend", "-m", "mine now"]);
    assert_held(&b, &amends, &c).await;
    // a cherry-pick is a copy of it
    let picks = b.ticket("Picks", "p.txt").await;
    common::git(&picks.folder, &["cherry-pick", &tip(&c.folder, "HEAD")]);
    assert_held(&b, &picks, &c).await;
}

#[tokio::test]
async fn test_two_tickets_that_took_each_others_code_are_both_held() {
    let _g = common::init().await;
    let b = board("oc_both").await;
    let a = b.ticket("A", "a.txt").await;
    let own = b.ticket("B", "b.txt").await;
    merge_in(&own.folder, &a.branch);
    merge_in(&a.folder, &own.branch);
    commit(&a.folder, "a2.txt", "a2", "more of A");
    commit(&own.folder, "b2.txt", "b2", "more of B");
    for (work, other) in [(&own, &a), (&a, &own)] {
        let said = merge(work).await["refused"].as_str().unwrap_or_default().to_string();
        assert!(said.contains(&format!("code of {}", other.id)), "{said}");
        assert!(!said.contains("Finish"), "nobody can be finished first: {said}");
    }
    assert!(!b.main_has("a.txt") && !b.main_has("b.txt"));
}

#[tokio::test]
async fn test_a_squash_merge_of_the_other_ticket_lets_it_go() {
    let _g = common::init().await;
    let b = board("oc_squash").await;
    let a = b.ticket("A", "a.txt").await;
    commit(&a.folder, "a.txt", "a, second", "A again");
    let own = b.ticket("B", "b.txt").await;
    merge_in(&own.folder, &a.branch);
    common::git(&b.repo, &["merge", "-q", "--squash", &a.branch]);
    common::git(&b.repo, &["commit", "-qm", "A (#1)"]);
    assert_eq!(card(&own).await, None);
    // main goes on and changes the same file: the squash commit still tells
    commit(&b.repo, "a.txt", "a, later", "after A");
    assert_eq!(card(&own).await, None);
    // taken back on main, it is not there
    common::git(&b.repo, &["reset", "-q", "--hard", "HEAD~1"]);
    common::git(&b.repo, &["revert", "--no-edit", "HEAD"]);
    assert_held(&b, &own, &a).await;
}

#[tokio::test]
async fn test_a_merge_at_origin_lets_it_go_without_a_pull() {
    let _g = common::init().await;
    let b = board("oc_origin").await;
    let origin = b.with_origin("oc_origin");
    let a = b.ticket("A", "a.txt").await;
    let own = b.ticket("B", "b.txt").await;
    merge_in(&own.folder, &a.branch);
    assert_held(&b, &own, &a).await;
    // somebody merges A on the server; this computer has not heard of it
    common::git(&b.repo, &["push", "-q", "origin", &a.branch]);
    let other = b.repo.with_file_name("oc_origin_clone");
    common::git(&b.repo, &["clone", "-q", &origin.to_string_lossy(), &other.to_string_lossy()]);
    common::git(&other, &["checkout", "-q", "-B", "main", "origin/main"]);
    common::git(&other, &["merge", "-q", "--no-ff", "--no-edit", &format!("origin/{}", a.branch)]);
    common::git(&other, &["push", "-q", "origin", "main"]);
    let main = b.main();
    let answer = merge(&own).await;
    assert_eq!(answer["merged"], true, "{answer}");
    assert_ne!(b.main(), main);
}

#[tokio::test]
async fn test_ordinary_work_is_never_held() {
    let _g = common::init().await;
    let b = board("oc_ordinary").await;
    let a = b.ticket("A", "a.txt").await;
    let own = b.ticket("B", "b.txt").await;
    // main moves and is merged in; both tickets then share commits of main only
    commit(&b.repo, "m.txt", "m", "main moves");
    merge_in(&own.folder, "main");
    merge_in(&a.folder, "main");
    assert_eq!((card(&own).await, card(&a).await), (None, None));
    // the person's own branch, merged and then deleted
    common::git(&b.repo, &["branch", "side", "main"]);
    let side = b.repo.with_file_name("oc_ordinary_side");
    common::git(&b.repo, &["worktree", "add", "-q", &side.to_string_lossy(), "side"]);
    commit(&side, "side.txt", "side", "side work");
    merge_in(&own.folder, "side");
    assert_eq!(card(&own).await, None);
    common::git(&b.repo, &["worktree", "remove", "--force", &side.to_string_lossy()]);
    common::git(&b.repo, &["branch", "-qD", "side"]);
    assert_eq!(card(&own).await, None);
    // its own branch rewritten
    commit(&b.repo, "m2.txt", "m2", "main moves again");
    common::git(&own.folder, &["rebase", "-q", "main"]);
    commit(&own.folder, "b2.txt", "b2", "more");
    common::git(&own.folder, &["commit", "-q", "--amend", "-m", "more, reworded"]);
    assert_eq!(card(&own).await, None);
    // main rewritten: both branches hold its old commit, which nobody calls a ticket's
    common::git(&b.repo, &["reset", "-q", "--hard", "HEAD~1"]);
    commit(&b.repo, "m3.txt", "m3", "main anew");
    assert_eq!(card(&a).await, None);
    assert_goes(&b, &own, "b.txt").await;
    assert!(!b.main_has("a.txt"));
}

#[tokio::test]
async fn test_a_start_from_another_branch_is_not_held() {
    let _g = common::init().await;
    let b = board("oc_stacked").await;
    let a = b.ticket("A", "a.txt").await;
    common::worktrees_on(&b.pid, json!({"base_branch": a.branch})).await;
    let own = b.ticket("B", "b.txt").await;
    assert_eq!(row(&own.id).await.base, a.branch);
    assert_eq!(card(&own).await, None, "what it started from is its base branch");
    assert_eq!(card(&a).await, None);
}

/// A release 5.12 with these tickets, approved.
async fn release(b: &Board, tickets: &[&ticket::Model]) -> (String, member::Model) {
    let folder = common::TeamOpts { working_dir: Some(b.repo.to_string_lossy().into_owned()), ..Default::default() };
    let (team, _) = common::team(&b.pid, "Backend", folder).await;
    let session = database::session();
    let new =
        NewTicket { r#type: "release", version: Some("5.12"), description: "Filters", ..NewTicket::new("Filters") };
    let key = tickets::create_ticket(&session, &b.pid, new).await.expect("a release").id;
    for ticket in tickets {
        releases::add(&key, &ticket.id, Asker::Person).await.expect("added");
    }
    releases::approve(&key, ME, Confirm::WithoutChecks).await.expect("approved");
    (key, team)
}

/// A run on the ticket that does `what` in its folder and ends well.
async fn run(b: &Board, team: &member::Model, work: &Work, what: impl FnOnce(&Path)) {
    let run = common::run(&b.pid, &team.id, Some(&work.id), "running", |_| {}).await;
    releases::run_started(&work.id, &run.id).await.expect("started");
    what(&work.folder);
    let session = database::session();
    let found = kb_db::entities::ai_run::Entity::find_by_id(run.id.as_str()).one(&session).await;
    let mut row = found.expect("read").expect("run").into_active_model();
    row.state = Set("finished".into());
    row.ended_at = Set(Some(kb_base::time::now_iso()));
    row.update(&session).await.expect("update");
    session.commit().await.expect("commit");
    releases::run_ended(&work.id, &run.id, RunEnd::Well).await.expect("ended");
}

async fn state_of(key: &str, ticket_id: &str) -> String {
    let rows = release_ticket::Entity::find()
        .filter(release_ticket::Column::ReleaseId.eq(key))
        .filter(release_ticket::Column::TicketId.eq(ticket_id))
        .all(&database::session())
        .await
        .expect("read");
    rows.into_iter().map(|row| row.state).next().unwrap_or_default()
}

#[tokio::test]
async fn test_no_ticket_joins_a_release_with_the_code_of_another_one() {
    let _g = common::init().await;
    let b = board("oc_join").await;
    let a = b.ticket("A", "a.txt").await;
    let ticket = common::ticket(&b.pid, "B", "todo").await;
    let (key, team) = release(&b, &[&ticket]).await;
    let own = b.folder_for(&ticket).await;
    run(&b, &team, &own, |folder| {
        commit(folder, "b.txt", "b", "work");
        merge_in(folder, &a.branch);
    })
    .await;
    let release_tip = tip(&b.repo, "release/5.12");
    let wanted = format!(
        "The branch of {own} also holds code of {a} that is neither in main nor in release 5.12. Let {a} into the \
         release or finish it first, or make the branch of {own} new from main, with only the commits of {own}.",
        own = own.id,
        a = a.id
    );
    let join =
        async |accept: Option<releases::Word<'static>>| releases::join(&key, &own.id, ME, Asker::Person, accept).await;
    for accept in [None, Some("Fine.".into())] {
        match join(accept).await {
            Err(releases::Error::Refused(text)) => assert_eq!(text, wanted),
            other => panic!("not refused: {other:?}"),
        }
        assert_eq!(tip(&b.repo, "release/5.12"), release_tip);
        assert_ne!(state_of(&key, &own.id).await, "in");
    }
    // A reaches main: B joins by itself
    assert_eq!(merge(&a).await["merged"], true);
    releases::start();
    common::until(60, async || state_of(&key, &own.id).await == "in").await;
}

#[tokio::test]
async fn test_a_colleagues_commit_at_origin_is_no_reason_to_hold() {
    let _g = common::init().await;
    let b = board("oc_colleague").await;
    let origin = common::bare_remote(&b.repo, "oc_colleague_origin");
    let own = b.ticket("B", "b.txt").await;
    common::git(&own.folder, &["push", "-q", "-u", "origin", &own.branch]);
    // somebody else pushes a commit to the ticket's branch
    let theirs = b.repo.with_file_name("oc_colleague_theirs");
    common::git(&b.repo, &["clone", "-q", &origin.to_string_lossy(), &theirs.to_string_lossy()]);
    common::git(&theirs, &["checkout", "-q", &own.branch]);
    commit(&theirs, "theirs.txt", "theirs", "a colleague helps");
    common::git(&theirs, &["push", "-q"]);
    commit(&own.folder, "b2.txt", "b2", "more");
    common::git(&own.folder, &["fetch", "-q", "origin"]);
    common::git(&own.folder, &["rebase", "-q", &format!("origin/{}", own.branch)]);
    assert_goes(&b, &own, "theirs.txt").await;
}

/// Held, and for the code of `a`.
async fn assert_holds(own: &Work, a: &Work, how: &str) {
    let said = card(own).await.unwrap_or_default();
    assert!(said.contains(&format!("holds code of {}", a.id)), "{how}: {said:?}");
}

/// A, B and then a new commit on main, so that a rebase has something to do.
async fn two_and_main(name: &str) -> (Board, Work, Work) {
    let b = board(name).await;
    let a = b.ticket("A", "a.txt").await;
    let own = b.ticket("B", "b.txt").await;
    commit(&b.repo, "m.txt", "m", "main moves");
    (b, a, own)
}

#[tokio::test]
async fn test_a_rebase_onto_the_other_branch_is_seen_also_after_a_push() {
    let _g = common::init().await;
    let (b, a, own) = two_and_main("oc_onto").await;
    common::bare_remote(&b.repo, "oc_onto_origin");
    common::git(&a.folder, &["rebase", "-q", "main"]);
    common::git(&own.folder, &["rebase", "-q", &a.branch]);
    assert_holds(&own, &a, "rebased onto it").await;
    common::git(&own.folder, &["push", "-q", "-u", "origin", &own.branch]);
    assert_holds(&own, &a, "and pushed").await;
    assert_eq!(card(&a).await, None);
}

#[tokio::test]
async fn test_copied_or_passed_on_code_is_known_after_the_other_branch_was_rebased() {
    let _g = common::init().await;
    let (b, a, own) = two_and_main("oc_copy").await;
    let other = b.ticket("C", "c.txt").await;
    // one took it as a copy, one through an ordinary branch
    common::git(&own.folder, &["cherry-pick", &a.branch]);
    common::git(&a.folder, &["rebase", "-q", "main"]);
    assert_holds(&own, &a, "a copy").await;
    common::git(&b.repo, &["branch", "staging", &a.branch]);
    merge_in(&other.folder, "staging");
    assert_holds(&other, &a, "through staging").await;
    assert_eq!(card(&a).await, None);
}

#[tokio::test]
async fn test_a_reworded_commit_of_the_other_ticket_stays_its_commit() {
    let _g = common::init().await;
    let (_b, a, own) = two_and_main("oc_reword").await;
    merge_in(&own.folder, &a.branch);
    let done = tokio::process::Command::new("git")
        .args(["-c", "user.email=t@t", "-c", "user.name=T", "rebase", "-q", "-i", "main"])
        .env("GIT_SEQUENCE_EDITOR", "/usr/bin/sed -i s/^pick/reword/")
        .env("GIT_EDITOR", "/usr/bin/sed -i 1s/$/-reworded/")
        .current_dir(&own.folder)
        .status()
        .await
        .expect("git runs");
    assert!(done.success());
    let log = common::git(&own.folder, &["log", "--format=%s", "main..HEAD"]);
    assert!(log.contains("-reworded"), "{log}");
    assert_holds(&own, &a, "reworded").await;
}

#[tokio::test]
async fn test_a_squash_of_the_other_branch_into_this_one_is_seen() {
    let _g = common::init().await;
    let (b, a, own) = two_and_main("oc_squash_in").await;
    common::git(&own.folder, &["merge", "-q", "--squash", &a.branch]);
    common::git(&own.folder, &["commit", "-q", "--no-edit"]);
    assert_holds(&own, &a, "squashed into it").await;
    assert_eq!(merge(&a).await["merged"], true);
    assert_goes(&b, &own, "b.txt").await;
}

#[tokio::test]
async fn test_a_squash_merge_of_a_later_state_lets_it_go() {
    let _g = common::init().await;
    let (b, a, own) = two_and_main("oc_later").await;
    merge_in(&own.folder, &a.branch);
    commit(&a.folder, "a.txt", "fixed after review", "review fix");
    assert_holds(&own, &a, "before").await;
    common::git(&b.repo, &["merge", "-q", "--squash", &a.branch]);
    common::git(&b.repo, &["commit", "-q", "-m", "A, squashed"]);
    assert_eq!(card(&own).await, None);
}

#[tokio::test]
async fn test_work_made_off_the_branch_and_brought_back_is_the_tickets_own() {
    let _g = common::init().await;
    let b = board("oc_detached").await;
    let own = b.ticket("B", "b.txt").await;
    common::git(&own.folder, &["checkout", "-q", "--detach"]);
    commit(&own.folder, "d.txt", "d", "made detached");
    common::git(&own.folder, &["checkout", "-q", "-B", &own.branch]);
    assert_eq!(card(&own).await, None, "a detached HEAD");
    common::git(&own.folder, &["checkout", "-q", "-b", "tmp"]);
    commit(&own.folder, "e.txt", "e", "made on tmp");
    common::git(&own.folder, &["checkout", "-q", "-B", &own.branch]);
    common::git(&own.folder, &["branch", "-qD", "tmp"]);
    assert_eq!(card(&own).await, None, "a branch that is gone");
    common::git(&own.folder, &["checkout", "-q", "--detach"]);
    commit(&own.folder, "f.txt", "f", "made detached again");
    let made = tip(&own.folder, "HEAD");
    common::git(&own.folder, &["checkout", "-q", &own.branch]);
    common::git(&own.folder, &["merge", "-q", &made]);
    assert_goes(&b, &own, "f.txt").await;
}

#[tokio::test]
async fn test_a_stacked_ticket_is_looked_at_against_main_when_its_base_is_gone() {
    let _g = common::init().await;
    let b = board("oc_gone_base").await;
    let a = b.ticket("A", "a.txt").await;
    common::worktrees_on(&b.pid, json!({"base_branch": a.branch})).await;
    let own = b.ticket("B", "b.txt").await;
    assert_eq!(merge(&a).await["merged"], true);
    if tip_of(&b.repo, &a.branch).is_some() {
        common::git(&b.repo, &["branch", "-qD", &a.branch]);
    }
    assert_eq!(card(&own).await, None);
}

#[tokio::test]
async fn test_a_rebase_that_moves_the_other_branch_along_holds_only_the_taker() {
    let _g = common::init().await;
    let b = board("oc_update_refs").await;
    let a = b.ticket("A", "a.txt").await;
    let own = b.ticket("B", "b.txt").await;
    merge_in(&own.folder, &a.branch);
    common::git(&b.repo, &["worktree", "remove", "--force", &a.folder.to_string_lossy()]);
    common::git(&own.folder, &["rebase", "-q", &a.branch]);
    commit(&b.repo, "m.txt", "m", "main moves");
    common::git(&own.folder, &["rebase", "-q", "--update-refs", "main"]);
    assert_holds(&own, &a, "after the rebase").await;
    assert_eq!(card(&a).await, None, "A made its commits");
}

fn tip_of(repo: &Path, branch: &str) -> Option<String> {
    let found = common::git(repo, &["for-each-ref", "--format=%(objectname)", &format!("refs/heads/{branch}")]);
    Some(found.trim().to_string()).filter(|id| !id.is_empty())
}

#[tokio::test]
async fn test_a_move_that_hands_nothing_over_says_so_on_the_ticket() {
    let _g = common::init().await;
    let b = board("oc_said").await;
    let a = b.ticket("A", "a.txt").await;
    let own = b.ticket("B", "b.txt").await;
    merge_in(&own.folder, &a.branch);
    let why = card(&own).await.expect("held");
    let log = async || {
        let session = database::session();
        let found = ticket::Entity::find_by_id(own.id.as_str()).one(&session).await.expect("read");
        found.expect("the ticket").work_log
    };
    kb_ai_work::worktrees::on_status(&own.id, "done", "review", false);
    common::until(20, async || log().await.contains("Not handed over.")).await;
    assert!(log().await.contains(&why[why.find("also holds").expect("the sentence")..]), "{}", log().await);
    // once is enough, however often the ticket is moved
    kb_ai_work::worktrees::on_status(&own.id, "review", "done", false);
    tokio::time::sleep(std::time::Duration::from_millis(500)).await;
    assert_eq!(log().await.matches("Not handed over.").count(), 1);
}

#[tokio::test]
async fn test_what_the_other_ticket_threw_away_does_not_go_with_its_squash_merge() {
    let _g = common::init().await;
    let (b, a, own) = two_and_main("oc_thrown").await;
    merge_in(&own.folder, &a.branch);
    common::git(&a.folder, &["rm", "-q", "a.txt"]);
    commit(&a.folder, "a2.txt", "a2", "done differently after review");
    common::git(&b.repo, &["merge", "-q", "--squash", &a.branch]);
    common::git(&b.repo, &["commit", "-q", "-m", "A, squashed"]);
    assert_holds(&own, &a, "it still has a.txt").await;
}

#[tokio::test]
async fn test_the_files_of_the_other_ticket_are_seen_whatever_the_commit_is_called() {
    let _g = common::init().await;
    let (b, a, own) = two_and_main("oc_files").await;
    let soft = b.ticket("C", "c.txt").await;
    common::git(&own.folder, &["merge", "-q", "--squash", &a.branch]);
    common::git(&own.folder, &["commit", "-q", "-m", "B: done"]);
    assert_holds(&own, &a, "a squash with its own message").await;
    merge_in(&soft.folder, &a.branch);
    common::git(&soft.folder, &["reset", "-q", "--soft", "main~1"]);
    common::git(&soft.folder, &["reset", "-q", "HEAD", "m.txt"]);
    common::git(&soft.folder, &["commit", "-q", "-m", "C: all of it"]);
    assert_holds(&soft, &a, "one commit after a soft reset").await;
    assert_eq!(merge(&a).await["merged"], true);
    assert_eq!(card(&own).await, None, "A is in main now");
}

#[tokio::test]
async fn test_a_copy_under_a_new_message_or_over_another_branch_is_seen() {
    let _g = common::init().await;
    let (b, a, own) = two_and_main("oc_renamed").await;
    let other = b.ticket("C", "c.txt").await;
    common::git(&own.folder, &["cherry-pick", &a.branch]);
    common::git(&own.folder, &["commit", "-q", "--amend", "-m", "B: helper"]);
    commit(&own.folder, "a.txt", "changed by B", "B changes it");
    assert_holds(&own, &a, "copied and renamed").await;
    common::git(&other.folder, &["checkout", "-q", "-b", "try"]);
    common::git(&other.folder, &["cherry-pick", &a.branch]);
    commit(&other.folder, "a.txt", "changed by C", "C changes it");
    common::git(&other.folder, &["checkout", "-q", &other.branch]);
    merge_in(&other.folder, "try");
    assert_holds(&other, &a, "copied on a branch for a moment").await;
}

#[tokio::test]
async fn test_work_amended_or_rebased_off_the_branch_is_the_tickets_own() {
    let _g = common::init().await;
    let b = board("oc_off").await;
    let own = b.ticket("B", "b.txt").await;
    common::git(&own.folder, &["checkout", "-q", "--detach"]);
    commit(&own.folder, "d.txt", "d", "made detached");
    common::git(&own.folder, &["commit", "-q", "--amend", "-m", "made detached, reworded"]);
    common::git(&own.folder, &["checkout", "-q", "-B", &own.branch]);
    assert_eq!(card(&own).await, None, "amended");
    commit(&b.repo, "m.txt", "m", "main moves");
    common::git(&own.folder, &["checkout", "-q", "-b", "tmp"]);
    commit(&own.folder, "e.txt", "e", "made on tmp");
    common::git(&own.folder, &["rebase", "-q", "main"]);
    common::git(&own.folder, &["checkout", "-q", "-B", &own.branch]);
    common::git(&own.folder, &["branch", "-qD", "tmp"]);
    assert_goes(&b, &own, "e.txt").await;
}

#[tokio::test]
async fn test_the_ticket_whose_work_was_squashed_into_a_new_branch_goes() {
    let _g = common::init().await;
    let b = board("oc_first").await;
    let a = b.fresh("A").await;
    let own = b.fresh("B").await;
    commit_at(&a.folder, 10, "a.txt", "A: add a");
    common::git(&own.folder, &["merge", "-q", "--squash", &a.branch]);
    git_at(&own.folder, 20, &["commit", "-q", "-m", "B: start"]);
    commit_at(&own.folder, 30, "b.txt", "B: add b");
    assert_holds(&own, &a, "a squash is all it has of A").await;
    assert_eq!(card(&a).await, None, "A took nothing");
    // also after a rebase of A, which makes its commit anew
    commit(&b.repo, "m.txt", "m", "main moves");
    git_at(&a.folder, 40, &["rebase", "-q", "main"]);
    assert_eq!(card(&a).await, None);
    assert_eq!(merge(&a).await["merged"], true);
    assert_goes(&b, &own, "b.txt").await;
}

#[tokio::test]
async fn test_the_same_change_made_twice_holds_only_the_later_ticket_until_the_first_is_in() {
    let _g = common::init().await;
    let b = board("oc_twice").await;
    let a = b.fresh("A").await;
    let own = b.fresh("B").await;
    commit_at(&a.folder, 10, "ci.txt", "A: fix the lint");
    commit_at(&a.folder, 11, "a.txt", "A: add a");
    commit_at(&own.folder, 20, "ci.txt", "B: fix the lint");
    commit_at(&own.folder, 21, "b.txt", "B: add b");
    // the board cannot tell who took from whom, only who had it first
    assert_holds(&own, &a, "it has the same file, later").await;
    assert_eq!(card(&a).await, None);
    assert_eq!(merge(&a).await["merged"], true);
    assert_goes(&b, &own, "b.txt").await;
}

#[tokio::test]
async fn test_a_ticket_that_starts_from_its_release_joins_after_an_earlier_one_rewrote_a_commit() {
    let _g = common::init().await;
    let b = board("oc_amended").await;
    let t1 = common::ticket(&b.pid, "T1", "todo").await;
    let t2 = common::ticket(&b.pid, "T2", "todo").await;
    let (key, team) = release(&b, &[&t1, &t2]).await;
    let first = b.folder_for(&t1).await;
    run(&b, &team, &first, |folder| {
        commit(folder, "a.txt", "a", "work");
        common::git(folder, &["commit", "-q", "--amend", "-m", "work, reworded"]);
    })
    .await;
    releases::join(&key, &first.id, ME, Asker::Person, Some("Fine.".into())).await.expect("joins");
    let second = b.folder_for(&t2).await;
    assert!(second.folder.join("a.txt").exists(), "it starts from the release branch");
    run(&b, &team, &second, |folder| {
        commit(folder, "b.txt", "b", "work 2");
    })
    .await;
    releases::join(&key, &second.id, ME, Asker::Person, Some("Fine.".into())).await.expect("joins too");
    assert_eq!(state_of(&key, &second.id).await, "in");
}

#[tokio::test]
async fn test_a_squash_is_still_seen_after_the_other_ticket_went_on() {
    let _g = common::init().await;
    let b = board("oc_goes_on").await;
    let a = b.fresh("A").await;
    let own = b.fresh("B").await;
    commit_at(&a.folder, 10, "a.txt", "A: add a");
    common::git(&own.folder, &["merge", "-q", "--squash", &a.branch]);
    git_at(&own.folder, 20, &["commit", "-q", "-m", "B: start"]);
    commit_at(&own.folder, 30, "b.txt", "B: add b");
    for n in 0..8 {
        commit_at(&a.folder, 40 + n, &format!("a{n}.txt"), "A: more");
    }
    for n in 0..8 {
        common::write_files(&a.folder, &[("a.txt", &format!("a, try {n}"))]);
        common::git(&a.folder, &["add", "-A"]);
        git_at(&a.folder, 60 + n, &["commit", "-qm", "A: again"]);
    }
    assert_holds(&own, &a, "what it took is many commits back").await;
    assert_eq!(card(&a).await, None);
    assert_eq!(merge(&a).await["merged"], true);
    // B's copy of a.txt is the old one now, which git has to put together: the board holds it no longer
    assert_eq!(card(&own).await, None, "A is in main");
}

#[tokio::test]
async fn test_setting_a_value_back_after_the_other_ticket_was_squash_merged_is_own_work() {
    let _g = common::init().await;
    let b = board("oc_back").await;
    commit(&b.repo, "t.txt", "5", "a timeout");
    let a = b.fresh("A").await;
    for (second, value) in [(10, "10"), (11, "20")] {
        common::write_files(&a.folder, &[("t.txt", value)]);
        common::git(&a.folder, &["add", "-A"]);
        git_at(&a.folder, second, &["commit", "-qm", "A: longer"]);
    }
    common::git(&b.repo, &["merge", "-q", "--squash", &a.branch]);
    git_at(&b.repo, 20, &["commit", "-q", "-m", "A, squashed"]);
    let own = b.fresh("B").await;
    common::write_files(&own.folder, &[("t.txt", "10")]);
    common::git(&own.folder, &["add", "-A"]);
    git_at(&own.folder, 30, &["commit", "-qm", "B: 20 was too long"]);
    assert_eq!(card(&own).await, None);
    assert_eq!(merge(&own).await["merged"], true);
}

#[tokio::test]
async fn test_an_old_state_taken_before_the_other_ticket_was_in_still_holds() {
    let _g = common::init().await;
    let (b, a, own) = two_and_main("oc_old_state").await;
    common::git(&own.folder, &["merge", "-q", "--squash", &a.branch]);
    common::git(&own.folder, &["commit", "-q", "-m", "B: helper"]);
    common::write_files(&a.folder, &[("a.txt", "done differently after review")]);
    common::git(&a.folder, &["add", "-A"]);
    common::git(&a.folder, &["commit", "-qm", "review fix"]);
    common::git(&b.repo, &["merge", "-q", "--squash", &a.branch]);
    common::git(&b.repo, &["commit", "-q", "-m", "A, squashed"]);
    assert_holds(&own, &a, "it has what review threw away").await;
}
