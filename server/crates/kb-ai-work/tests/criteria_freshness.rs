//! Whether a criterion's result still speaks for the code on the ticket's branch, and the commits the board notes as its
//! own.

mod common;

use std::path::Path;

use kb_ai_work::freshness::{Freshness, fresh};
use kb_ai_work::worktrees;
use kb_db::database;
use kb_db::entities::{ai_run, board_commit, ticket};
use kb_db::sea_orm::{ActiveModelTrait, ActiveValue::Set, ColumnTrait, EntityTrait, IntoActiveModel, QueryFilter};
use serde_json::{Value, json};

/// The time the results of this file are recorded at, and one after it.
const RECORDED: &str = "2030-01-01T12:00:00+00:00";
const LATER: &str = "2030-01-02T12:00:00+00:00";
const EARLIER: &str = "2029-12-31T12:00:00+00:00";

/// A commit on the branch of the worktree made at `when`; returns its id.
fn commit_at(path: &str, name: &str, when: &str) -> String {
    std::fs::write(Path::new(path).join(name), name).expect("file");
    common::git(Path::new(path), &["add", "-A"]);
    let out = std::process::Command::new("git")
        .args(["-c", "user.email=t@t", "-c", "user.name=T", "commit", "-q", "-m", name])
        .env("GIT_COMMITTER_DATE", when)
        .env("GIT_AUTHOR_DATE", when)
        .current_dir(path)
        .output()
        .expect("git runs");
    assert!(out.status.success(), "{}", String::from_utf8_lossy(&out.stderr));
    common::git(Path::new(path), &["rev-parse", "HEAD"]).trim().to_string()
}

async fn note(ticket_id: &str, sha: &str, kind: &str, run_id: Option<&str>) {
    let session = database::session();
    board_commit::Model {
        id: kb_base::time::uuid4(),
        ticket_id: ticket_id.to_string(),
        sha: sha.to_string(),
        kind: kind.to_string(),
        at: LATER.to_string(),
        run_id: run_id.map(str::to_string),
    }
    .into_active_model()
    .insert(&session)
    .await
    .expect("note");
    session.commit().await.expect("commit");
}

fn result_of(run_id: Option<&str>) -> Value {
    json!({"id": "c1", "result": {"status": "pass", "at": RECORDED, "run_id": run_id}})
}

/// A ticket with a worktree holding one commit made before the results.
async fn setup(name: &str) -> (ticket::Model, String) {
    let repo = common::repo(name);
    let (pid, _) = common::project().await;
    common::worktrees_on(&pid, json!({})).await;
    let t = common::ticket(&pid, "Old links", "todo").await;
    let row = common::ensure_worktree(&t, &repo).await.expect("ensure").expect("a worktree");
    commit_at(&row.path, "work.py", EARLIER);
    (t, row.path)
}

async fn state(ticket_id: &str, criterion: &Value) -> Freshness {
    fresh(&database::session(), criterion, ticket_id).await.expect("git can say")
}

#[tokio::test]
async fn a_result_is_fresh_while_only_the_board_committed_after_it() {
    let _g = common::init().await;
    // (what comes after the result, whose it is, the run of the result) -> fresh?
    let cases: [(&str, Option<(&str, Option<&str>)>, Option<&str>, Freshness); 6] = [
        ("nothing", None, Some("r1"), Freshness::Fresh),
        ("code in the same run", Some(("", None)), Some("r1"), Freshness::Older),
        ("new commits after an earlier run", Some(("", None)), Some("r0"), Freshness::Older),
        ("left files of the same run", Some(("leftovers", Some("r1"))), Some("r1"), Freshness::Fresh),
        ("a release merge", Some(("release_merge", None)), Some("r1"), Freshness::Fresh),
        ("a person's commit", Some(("", None)), None, Freshness::Older),
    ];
    for (name, after, run_id, expected) in cases {
        let (t, path) = setup(&format!("fresh-{}", name.replace([' ', '\''], "-"))).await;
        if let Some((kind, by)) = after {
            let sha = commit_at(&path, "later.py", LATER);
            if !kind.is_empty() {
                note(&t.id, &sha, kind, by).await;
            }
        }
        assert_eq!(state(&t.id, &result_of(run_id)).await, expected, "{name}");
    }
    let (t, path) = setup("fresh-other").await;
    // left files of another run, or of no run, do not count; no result is neither
    let sha = commit_at(&path, "later.py", LATER);
    note(&t.id, &sha, "leftovers", Some("r2")).await;
    assert_eq!(state(&t.id, &result_of(Some("r1"))).await, Freshness::Older);
    assert_eq!(state(&t.id, &result_of(None)).await, Freshness::Older);
    assert_eq!(state(&t.id, &json!({"id": "c1", "result": null})).await, Freshness::None);
    assert_eq!(state("T-without-a-branch", &result_of(None)).await, Freshness::Fresh);
}

#[tokio::test]
async fn the_commit_a_result_names_counts_more_than_the_clock() {
    let _g = common::init().await;
    let (t, path) = setup("fresh-named").await;
    let checked = common::git(Path::new(&path), &["rev-parse", "HEAD"]).trim().to_string();
    let named = |commit: &str| json!({"id": "c1", "result": {"status": "pass", "at": RECORDED, "commit": commit}});
    assert_eq!(state(&t.id, &named(&checked[..7])).await, Freshness::Fresh);
    // a commit nobody can find here proves nothing
    assert_eq!(state(&t.id, &named("deadbee")).await, Freshness::Older);
    // a commit dated before the result, which reached the branch after it was checked
    let later = commit_at(&path, "later.py", EARLIER);
    assert_eq!(state(&t.id, &named(&checked)).await, Freshness::Older);
    assert_eq!(state(&t.id, &named(&later)).await, Freshness::Fresh);
    // the branch no longer holds what was checked
    common::git(Path::new(&path), &["reset", "-q", "--hard", &checked]);
    assert_eq!(state(&t.id, &named(&later)).await, Freshness::Older);
}

#[tokio::test]
async fn a_branch_git_cannot_read_is_an_error() {
    let _g = common::init().await;
    let (t, path) = setup("fresh-gone").await;
    let session = database::session();
    let row = kb_db::entities::ai_worktree::Entity::find_by_id(t.id.as_str()).one(&session).await.expect("read");
    let mut active = row.expect("row").into_active_model();
    active.branch = Set("ai/no-such-branch".to_string());
    active.update(&session).await.expect("update");
    session.commit().await.expect("commit");
    assert!(fresh(&database::session(), &result_of(None), &t.id).await.is_err(), "{path}");
}

#[tokio::test]
async fn what_the_hand_over_at_the_end_of_a_run_commits_is_noted_for_that_run() {
    let _g = common::init().await;
    let repo = common::repo("fresh-handover");
    common::bare_remote(&repo, "fresh-handover");
    let (pid, _) = common::project().await;
    common::worktrees_on(&pid, json!({"handover": "branch"})).await;
    let (team, _) = common::team(&pid, "Claude Code · Backend", Default::default()).await;
    let t = common::ticket(&pid, "Left files", "in-progress").await;
    let row = common::ensure_worktree(&t, &repo).await.expect("ensure").expect("a worktree");
    let run = common::run(&pid, &team.id, Some(&t.id), "running", |_| {}).await;
    std::fs::write(Path::new(&row.path).join("late.py"), "y = 2\n").expect("late");
    common::set_status(&t.id, "review").await;
    worktrees::on_status(&t.id, "review", "in-progress", false);
    tokio::time::sleep(std::time::Duration::from_millis(300)).await;
    let session = database::session();
    let mut ended: ai_run::ActiveModel = run.clone().into_active_model();
    ended.state = Set("finished".to_string());
    ended.ended_at = Set(Some(kb_base::time::now_iso()));
    ended.update(&session).await.expect("end");
    session.commit().await.expect("commit");
    worktrees::after_run(&t.id);
    let noted = || async {
        let session = database::session();
        board_commit::Entity::find()
            .filter(board_commit::Column::TicketId.eq(t.id.as_str()))
            .all(&session)
            .await
            .expect("read")
    };
    common::until(10, || async { !noted().await.is_empty() }).await;
    let noted = noted().await;
    let head = common::git(Path::new(&row.path), &["rev-parse", "HEAD"]);
    assert_eq!((noted[0].sha.as_str(), noted[0].kind.as_str()), (head.trim(), "leftovers"));
    assert_eq!(noted[0].run_id.as_deref(), Some(run.id.as_str()));

    // a person's commit of what is left counts for no run
    std::fs::write(Path::new(&row.path).join("mine.py"), "z = 3\n").expect("mine");
    worktrees::commit_now(&t.id, "An").await.expect("commit now");
    let session = database::session();
    let all = board_commit::Entity::find()
        .filter(board_commit::Column::TicketId.eq(t.id.as_str()))
        .all(&session)
        .await
        .expect("read");
    assert_eq!(all.len(), 2);
    assert_eq!(all.iter().filter(|c| c.run_id.is_none()).count(), 1);
}
