//! Releases (issue #494) against real git repositories: a release gets a branch and a folder of its own, tickets that
//! have all they need join it by themselves, and nothing is lost on the way. A run is replaced by what it does: rows
//! in the table, files in the ticket's folder, and `releases::run_started` / `run_ended`.

// Unix only: the checks start shell commands.
#![cfg(unix)]

mod common;

use std::path::{Path, PathBuf};

use kb_ai_work::releases::{self, Asker, Confirm, Error, Joined, RunEnd, Runs};
use kb_board::tickets::{self, NewTicket};
use kb_db::database;
use kb_db::entities::{ai_worktree, member, review_finding, ticket};
use kb_db::sea_orm::ActiveValue::Set;
use kb_db::sea_orm::{ActiveModelTrait, EntityTrait, IntoActiveModel};
use serde_json::{Value, json};

const ME: &str = "An Nguyen";

/// A project with a repository, a team and a release that has some tickets.
struct Board {
    pid: String,
    repo: PathBuf,
    team: member::Model,
    key: String,
    tickets: Vec<ticket::Model>,
    main: String,
}

fn commands(test: &str) -> Value {
    json!({"test": test, "lint": "", "build": ""})
}

/// A draft of release 5.12 with `count` tickets; the project's test command is `test`.
async fn draft(name: &str, count: usize, test: &str) -> Board {
    kb_ai::hooks::register();
    kb_ai_work::register();
    give_ports_back().await;
    let repo = common::repo(name);
    let (pid, _) = common::project().await;
    common::worktrees_on(&pid, json!({"base_branch": "main"})).await;
    common::set_ops(&pid, json!({"commands": commands(test)})).await;
    let folder = common::TeamOpts { working_dir: Some(repo.to_string_lossy().into_owned()), ..Default::default() };
    let (team, _) = common::team(&pid, "Backend", folder).await;
    let key = new_release(&pid, "5.12").await.expect("a release");
    let mut made = Vec::new();
    for n in 0..count {
        let ticket = common::ticket(&pid, &format!("Ticket {n}"), "todo").await;
        releases::add(&key, &ticket.id, Asker::Person).await.expect("added");
        made.push(ticket);
    }
    let main = tip(&repo, "main");
    Board { pid, repo, team, key, tickets: made, main }
}

/// The boards of the tests before this one hold no ports: there are twenty for the whole computer.
async fn give_ports_back() {
    let session = database::session();
    let none = ai_worktree::ActiveModel { port: Set(None), ..Default::default() };
    ai_worktree::Entity::update_many().set(none).exec(&session).await.expect("ports");
    session.commit().await.expect("commit");
}

async fn new_release(pid: &str, version: &str) -> Result<String, tickets::Error> {
    let session = database::session();
    let new = NewTicket {
        r#type: "release",
        version: Some(version),
        description: "The filters stay",
        ..NewTicket::new("Filters that stay")
    };
    tickets::create_ticket(&session, pid, new).await.map(|ticket| ticket.id)
}

/// The same, approved.
async fn running(name: &str, count: usize, test: &str) -> Board {
    let board = draft(name, count, test).await;
    releases::approve(&board.key, ME, Confirm::NotAsked).await.expect("approved");
    board
}

fn tip(repo: &Path, name: &str) -> String {
    common::git(repo, &["rev-parse", name]).trim().to_string()
}

fn refused<T: std::fmt::Debug>(got: Result<T, Error>) -> String {
    match got {
        Err(Error::Refused(text)) => text,
        other => panic!("not refused: {other:?}"),
    }
}

impl Board {
    fn id(&self, n: usize) -> &str {
        &self.tickets[n].id
    }

    /// The ticket's folder, made as it is before a run.
    async fn folder(&self, n: usize) -> PathBuf {
        let ticket = self.ticket(n).await;
        let row = common::ensure_worktree(&ticket, &self.repo).await.expect("ensure").expect("a folder");
        PathBuf::from(row.path)
    }

    async fn ticket(&self, n: usize) -> ticket::Model {
        ticket::Entity::find_by_id(self.id(n)).one(&database::session()).await.expect("read").expect("ticket")
    }

    /// The folder of the release.
    fn release_folder(&self) -> PathBuf {
        let name = self.repo.file_name().expect("name").to_string_lossy().into_owned();
        self.repo.with_file_name(format!("{name}.worktrees")).join("release-5.12")
    }

    /// A run on the ticket that writes these files, commits them and ends well.
    async fn work(&self, n: usize, files: &[(&str, &str)]) {
        self.run(n, files, RunEnd::Well).await;
    }

    async fn run(&self, n: usize, files: &[(&str, &str)], end: RunEnd) {
        let folder = self.folder(n).await;
        let run = common::run(&self.pid, &self.team.id, Some(self.id(n)), "running", |_| {}).await;
        releases::run_started(self.id(n)).await.expect("started");
        common::write_files(&folder, files);
        if !files.is_empty() {
            common::git(&folder, &["add", "-A"]);
            common::git(&folder, &["commit", "-qm", "work"]);
        }
        over(&run.id).await;
        releases::run_ended(self.id(n), end).await.expect("ended");
    }

    async fn join(&self, n: usize) -> Result<Joined, Error> {
        releases::join(&self.key, self.id(n), ME, Asker::Person, None).await
    }

    async fn missing(&self, n: usize) -> Vec<String> {
        match self.join(n).await {
            Err(Error::Missing { detail, missing }) => {
                assert_eq!(detail, format!("{} cannot join yet", self.id(n)));
                missing
            }
            other => panic!("nothing is missing: {other:?}"),
        }
    }

    async fn view(&self) -> Value {
        releases::view(&self.key).await.expect("the release")
    }

    async fn state(&self) -> String {
        self.view().await["state"].as_str().expect("state").to_string()
    }

    /// State and attempts of a ticket.
    async fn at(&self, n: usize) -> (String, i64) {
        let row = self.view().await["tickets"][n].clone();
        (row["state"].as_str().expect("state").to_string(), row["attempts"].as_i64().expect("attempts"))
    }

    async fn status(&self, key: &str) -> String {
        let found = ticket::Entity::find_by_id(key).one(&database::session()).await.expect("read");
        found.expect("ticket").status
    }

    fn release_tip(&self) -> String {
        tip(&self.repo, "release/5.12")
    }

    fn on_release(&self) -> Vec<String> {
        let list = common::git(&self.repo, &["ls-tree", "-r", "--name-only", "release/5.12"]);
        list.lines().map(str::to_string).collect()
    }

    /// `main` is where it was, and nothing is open or changed in the folder of the release.
    fn untouched(&self) {
        assert_eq!(tip(&self.repo, "main"), self.main, "main moved");
        assert_eq!(common::git(&self.release_folder(), &["status", "--porcelain"]), "");
    }
}

/// The run is over.
async fn over(run_id: &str) {
    let session = database::session();
    let row = kb_db::entities::ai_run::Entity::find_by_id(run_id).one(&session).await.expect("read").expect("run");
    let mut row = row.into_active_model();
    row.state = Set("done".into());
    row.ended_at = Set(Some(kb_base::time::now_iso()));
    row.update(&session).await.expect("update");
    session.commit().await.expect("commit");
}

fn at(state: &str, attempts: i64) -> (String, i64) {
    (state.to_string(), attempts)
}

async fn change(ticket_id: &str, fields: Value) -> Result<(), tickets::Error> {
    let data = serde_json::from_value(fields).expect("fields of a ticket");
    tickets::update_ticket(&database::session(), ticket_id, &data).await.map(|_| ())
}

#[tokio::test]
async fn test_approve_makes_the_branch_from_the_base_branch_and_leaves_the_main_folder_alone() {
    let _g = common::init().await;
    let b = draft("rel_approve", 1, "true").await;
    common::git(&b.repo, &["checkout", "-qb", "mine"]);
    std::fs::write(b.repo.join("mine.txt"), "mine").expect("write");
    common::git(&b.repo, &["add", "-A"]);
    common::git(&b.repo, &["commit", "-qm", "mine"]);
    std::fs::write(b.repo.join("calc.py"), "changed").expect("write");
    std::fs::write(b.repo.join("new.txt"), "new").expect("write");
    let before = common::git(&b.repo, &["status", "--porcelain", "--branch"]);

    releases::approve(&b.key, ME, Confirm::NotAsked).await.expect("approved");
    let view = b.view().await;
    assert_eq!(
        (&view["state"], &view["branch"], &view["base_branch"]),
        (&json!("running"), &json!("release/5.12"), &json!("main"))
    );
    assert_eq!(view["approved_by"], ME);
    assert_eq!(b.release_tip(), b.main);
    assert_eq!(common::git(&b.release_folder(), &["branch", "--show-current"]).trim(), "release/5.12");
    assert_eq!(common::git(&b.repo, &["status", "--porcelain", "--branch"]), before);
    assert_eq!(b.status(&b.key).await, "in-progress");
    assert_eq!(refused(releases::approve(&b.key, ME, Confirm::NotAsked).await), "This release is running already.");
}

#[tokio::test]
async fn test_what_stands_in_the_way_of_approve_is_said_and_changes_nothing() {
    let _g = common::init().await;
    let b = draft("rel_refused", 0, "").await;
    let approve = || releases::approve(&b.key, ME, Confirm::NotAsked);
    assert_eq!(refused(approve().await), "Add a ticket first");
    let ticket = common::ticket(&b.pid, "One", "todo").await;
    releases::add(&b.key, &ticket.id, Asker::Person).await.expect("added");

    common::set_ops(&b.pid, json!({"worktrees": {"on": false}})).await;
    assert_eq!(refused(approve().await), "Turn on a folder per ticket first");
    assert_eq!(b.view().await["blocked"]["code"], "no_folder");
    common::set_ops(&b.pid, json!({"worktrees": {"on": true}})).await;

    // a branch of that name that a person made stays theirs
    common::git(&b.repo, &["branch", "release/5.12", "main"]);
    let why = refused(approve().await);
    assert!(
        why.starts_with("The branch release/5.12 exists and is not of this release. Nothing was changed."),
        "{why}"
    );
    assert!(!b.release_folder().exists());
    common::git(&b.repo, &["branch", "-D", "release/5.12"]);

    // so does a folder
    std::fs::create_dir_all(b.release_folder()).expect("folder");
    std::fs::write(b.release_folder().join("theirs.txt"), "theirs").expect("write");
    let why = refused(approve().await);
    assert!(why.contains("The folder release-5.12 is there already"), "{why}");
    assert_eq!(std::fs::read_to_string(b.release_folder().join("theirs.txt")).expect("read"), "theirs");
    std::fs::remove_dir_all(b.release_folder()).expect("remove");
    assert_eq!(b.state().await, "draft");
    assert_eq!(common::git(&b.repo, &["branch", "--list", "release/*"]), "");

    // nothing to check with: asked once
    assert_eq!(refused(approve().await), releases::NO_CHECKS);
    releases::approve(&b.key, ME, Confirm::WithoutChecks).await.expect("approved");
    assert_eq!(b.state().await, "running");
}

#[tokio::test]
async fn test_a_folder_that_is_no_repository_can_be_planned_but_not_approved() {
    let _g = common::init().await;
    let b = draft("rel_plain", 1, "true").await;
    let plain = common::folder().join("plain");
    std::fs::create_dir_all(&plain).expect("folder");
    common::set_ops(&b.pid, json!({"worktrees": {"repo": plain.to_string_lossy()}})).await;
    let why = refused(releases::approve(&b.key, ME, Confirm::NotAsked).await);
    assert_eq!(why, "The folder of this project is no git repository. You can plan the release, not approve it.");
    assert_eq!(b.view().await["blocked"]["code"], "no_repository");
}

#[tokio::test]
async fn test_a_finished_ticket_joins_and_the_next_one_starts_with_its_code() {
    let _g = common::init().await;
    let b = running("rel_joins", 2, "test -f calc.py").await;
    b.work(0, &[("first.txt", "alpha\n")]).await;
    assert_eq!(b.at(0).await, at("checking", 1));
    assert_eq!(b.join(0).await.expect("joined"), Joined::In);
    assert_eq!((b.at(0).await, b.state().await), (at("in", 1), "running".to_string()));
    assert_eq!(b.status(b.id(0)).await, "done");
    assert!(b.on_release().contains(&"first.txt".to_string()));
    // a merge of its own, with the tree that was checked
    let head = tip(&b.folder_of(0).await, "HEAD");
    assert_eq!(tip(&b.repo, "release/5.12^2"), head);
    assert_eq!(tip(&b.repo, "release/5.12^{tree}"), tip(&b.repo, &format!("{head}^{{tree}}")));
    let joined = b.view().await["tickets"][0]["joined_commit"].as_str().expect("commit").to_string();
    assert_eq!(joined, b.release_tip());
    let row = ai_worktree::Entity::find_by_id(b.id(0)).one(&database::session()).await.expect("read").expect("row");
    assert_eq!((row.port, row.state.as_str()), (None, "active"), "its port is free, its folder is there");

    // the later ticket's folder holds the joined commit
    let second = b.folder(1).await;
    common::git(&second, &["merge-base", "--is-ancestor", &joined, "HEAD"]);
    assert!(second.join("first.txt").exists());
    b.work(1, &[("second.txt", "beta\n")]).await;
    b.join(1).await.expect("joined");
    assert_eq!((b.state().await, b.status(&b.key).await), ("ready".to_string(), "review".to_string()));
    b.untouched();

    // work on one that is in is a new ticket
    let session = database::session();
    let said = releases::is_joined(&session, b.id(0)).await.expect("read").expect("joined");
    assert!(said.contains("make a new ticket"), "{said}");
    // one more ticket: it goes on
    let more = common::ticket(&b.pid, "One more", "todo").await;
    releases::add(&b.key, &more.id, Asker::Person).await.expect("added");
    assert_eq!((b.state().await, b.status(&b.key).await), ("running".to_string(), "in-progress".to_string()));
}

#[tokio::test]
async fn test_a_ticket_that_failed_and_was_corrected_joins_with_all_of_its_work() {
    let _g = common::init().await;
    let b = running("rel_corrected", 1, "test ! -f a.txt || test -f b.txt").await;
    let before = b.release_tip();
    b.work(0, &[("a.txt", "a\n")]).await;
    let head = tip(&b.folder_of(0).await, "HEAD");
    assert_eq!(b.missing(0).await, [format!("Tests failed on {}", &head[..7])]);
    assert_eq!(b.at(0).await, at("at_work", 2));
    assert_eq!(b.release_tip(), before);
    let told = releases::told_to_run(&database::session(), b.id(0)).await.expect("read").expect("a note");
    assert!(told.contains("It was sent back with this list:\n- Tests failed on"), "{told}");

    b.work(0, &[("b.txt", "b\n")]).await;
    b.join(0).await.expect("joined");
    let files = b.on_release();
    assert!(files.contains(&"a.txt".to_string()) && files.contains(&"b.txt".to_string()), "{files:?}");
    assert_eq!(b.at(0).await, at("in", 2));
    b.untouched();
}

/// Two tickets that change the same file; the first is in, the second has worked.
async fn in_conflict(name: &str) -> Board {
    let b = running(name, 2, "true").await;
    b.folder(1).await;
    b.work(0, &[("same.txt", "five\n")]).await;
    b.join(0).await.expect("joined");
    b.work(1, &[("same.txt", "six\n")]).await;
    b
}

#[tokio::test]
async fn test_a_conflict_changes_neither_branch_and_after_three_tries_a_person_decides() {
    let _g = common::init().await;
    let b = in_conflict("rel_conflict").await;
    let (release, folder) = (b.release_tip(), b.folder_of(1).await);
    let own = tip(&folder, "HEAD");
    let same = || {
        assert_eq!((b.release_tip(), tip(&folder, "HEAD")), (release.clone(), own.clone()));
        assert_eq!(common::git(&folder, &["status", "--porcelain"]), "");
        assert_eq!(std::fs::read_to_string(folder.join("same.txt")).expect("read"), "six\n");
        b.untouched();
    };
    assert_eq!(b.missing(1).await, ["Both branches change this file: same.txt"]);
    same();
    assert_eq!(b.at(1).await, at("at_work", 2));
    b.work(1, &[]).await;
    b.missing(1).await;
    b.work(1, &[]).await;
    b.missing(1).await;
    assert_eq!(b.at(1).await, at("set_aside", 3));

    // accepting does not get past it
    let got = releases::join(&b.key, b.id(1), ME, Asker::Person, Some("take it")).await;
    assert!(matches!(got, Err(Error::Missing { .. })), "{got:?}");
    let row = b.view().await["tickets"][1].clone();
    assert_eq!(
        (&row["state"], &row["reason"]["code"], &row["reason"]["by"], &row["files"]),
        (&json!("set_aside"), &json!("accept_conflict"), &json!(ME), &json!(["same.txt"]))
    );
    same();

    // once more, brought together by hand
    releases::add(&b.key, b.id(1), Asker::Person).await.expect("once more");
    assert_eq!(b.at(1).await, at("at_work", 4));
    let _ = std::process::Command::new("git")
        .args(["-c", "user.email=t@t", "-c", "user.name=T", "merge", "release/5.12"])
        .current_dir(&folder)
        .output();
    b.work(1, &[("same.txt", "five and six\n")]).await;
    b.join(1).await.expect("joined");
    assert_eq!(common::git(&b.repo, &["show", "release/5.12:same.txt"]), "five and six\n");
}

#[tokio::test]
async fn test_everything_that_is_missing_is_said_at_once() {
    let _g = common::init().await;
    let b = running("rel_missing", 1, "false").await;
    let session = database::session();
    let mut row = b.ticket(0).await.into_active_model();
    row.acceptance_criteria =
        Set(json!([{"id": "a", "text": "It works", "done": false}, {"id": "b", "text": "Fast", "done": true}])
            .to_string());
    row.update(&session).await.expect("criteria");
    let mut finding = review_finding::new();
    finding.ticket_id = Set(b.id(0).to_string());
    finding.by_name = Set(ME.into());
    finding.text = Set("Broken".into());
    finding.must_fix = Set(true);
    finding.state = Set("open".into());
    finding.insert(&session).await.expect("finding");
    session.commit().await.expect("commit");
    b.work(0, &[("a.txt", "a")]).await;
    let head = tip(&b.folder_of(0).await, "HEAD");
    let tests = format!("Tests failed on {}", &head[..7]);
    let wanted = [
        "Criterion 1 has no fresh result",
        "Criterion 2 has no fresh result",
        tests.as_str(),
        "1 open must-fix finding",
    ];
    assert_eq!(b.missing(0).await, wanted);
    assert_eq!(b.at(0).await, at("at_work", 2));
}

#[tokio::test]
async fn test_what_the_run_left_is_committed_and_an_open_merge_holds_the_ticket() {
    let _g = common::init().await;
    let b = running("rel_left", 2, "true").await;
    b.work(0, &[("a.txt", "a")]).await;
    let folder = b.folder_of(0).await;
    std::fs::write(folder.join("late.txt"), "late").expect("write");
    b.join(0).await.expect("joined");
    assert!(b.on_release().contains(&"late.txt".to_string()));

    b.work(1, &[("b.txt", "b")]).await;
    let folder = b.folder_of(1).await;
    common::git(&folder, &["checkout", "-qb", "side", "HEAD~1"]);
    common::write_files(&folder, &[("side.txt", "side")]);
    common::git(&folder, &["add", "-A"]);
    common::git(&folder, &["commit", "-qm", "side"]);
    common::git(&folder, &["checkout", "-q", "-"]);
    common::git(&folder, &["merge", "--no-ff", "--no-commit", "side"]);
    let before = b.release_tip();
    refused(b.join(1).await);
    assert_eq!((b.at(1).await, b.release_tip()), (at("checking", 1), before));
    assert_eq!(b.view().await["tickets"][1]["reason"]["code"], "refused");
    common::git(&folder, &["rev-parse", "MERGE_HEAD"]);
    common::git(&folder, &["merge", "--abort"]);
    b.join(1).await.expect("joined");
}

#[tokio::test]
async fn test_a_command_that_does_not_exist_pauses_the_release_and_counts_no_try() {
    let _g = common::init().await;
    let b = running("rel_command", 1, "no-such-program-xyz").await;
    b.work(0, &[("a.txt", "a")]).await;
    refused(b.join(0).await);
    let view = b.view().await;
    assert_eq!((&view["state"], &view["pause_reason"]["code"]), (&json!("paused"), &json!("could_not_run")));
    assert_eq!(
        view["pause_reason"]["text"],
        "The tests could not run: the command “no-such-program-xyz” does not exist. This does not count as a try."
    );
    assert_eq!(b.at(0).await, at("checking", 1));
    common::set_ops(&b.pid, json!({"commands": commands("true")})).await;
    releases::go_on(&b.key).await.expect("goes on");
    b.join(0).await.expect("joined");
}

#[tokio::test]
async fn test_a_kind_without_a_command_is_skipped_and_the_ticket_joins() {
    let _g = common::init().await;
    let b = running("rel_skipped", 1, "true").await;
    b.work(0, &[("a.txt", "a")]).await;
    b.join(0).await.expect("joined");
    use kb_db::entities::ticket_check;
    let mut rows = ticket_check::Entity::find().all(&database::session()).await.expect("checks");
    rows.retain(|row| row.ticket_id == b.id(0));
    let of = |kind: &str| rows.iter().find(|row| row.kind == kind).map(|row| row.state.clone()).unwrap_or_default();
    assert_eq!([of("test"), of("lint"), of("build")], ["passed", "skipped", "skipped"]);
}

#[tokio::test]
async fn test_a_changed_goal_is_approved_again_and_a_changed_title_is_not() {
    let _g = common::init().await;
    let b = running("rel_goal", 1, "true").await;
    change(&b.key, json!({"title": "Another title"})).await.expect("changed");
    assert_eq!(b.state().await, "running");
    change(&b.key, json!({"description": "Another goal"})).await.expect("changed");
    let view = b.view().await;
    assert_eq!((&view["state"], &view["pause_reason"]["code"]), (&json!("paused"), &json!("goal")));
    assert_eq!(refused(releases::go_on(&b.key).await), "The goal changed. Read it and approve it again to go on.");
    let before = b.release_tip();
    releases::approve(&b.key, ME, Confirm::NotAsked).await.expect("approved");
    assert_eq!((b.state().await, b.release_tip()), ("running".to_string(), before));
}

#[tokio::test]
async fn test_nothing_joins_a_paused_release_until_it_goes_on() {
    let _g = common::init().await;
    let b = running("rel_paused", 1, "true").await;
    releases::pause(&b.key, ME, Runs::GoOn).await.expect("paused");
    b.work(0, &[("a.txt", "a")]).await;
    let before = b.release_tip();
    assert_eq!(refused(b.join(0).await), "The release is paused. Let it go on first.");
    assert_eq!((b.at(0).await, b.release_tip()), (at("checking", 1), before));
    let session = database::session();
    assert_eq!(releases::paused_for(&session, b.id(0)).await.expect("read").as_deref(), Some("5.12"));
    // a reason that comes now waits too
    let got = releases::join(&b.key, b.id(0), ME, Asker::Person, Some("fine")).await.expect("kept");
    assert_eq!(got, Joined::Going);
    releases::go_on(&b.key).await.expect("goes on");
    b.join(0).await.expect("joined");
    assert_eq!(b.view().await["tickets"][0]["reason"], json!({"code": "accepted", "by": ME, "text": "fine"}));
}

#[tokio::test]
async fn test_a_stopped_release_gives_its_tickets_back_without_a_lost_try() {
    let _g = common::init().await;
    let b = running("rel_stopped", 1, "true").await;
    releases::run_started(b.id(0)).await.expect("started");
    releases::pause(&b.key, ME, Runs::Stop).await.expect("stopped");
    assert_eq!(b.at(0).await, at("waiting", 1));
    assert_eq!(b.view().await["pause_reason"], json!({"code": "stopped", "by": ME, "text": ""}));
    // the end of the cancelled run says nothing about it any more
    releases::run_ended(b.id(0), RunEnd::Cancelled(ME.into())).await.expect("ended");
    assert_eq!(b.at(0).await, at("waiting", 1));
    releases::go_on(&b.key).await.expect("goes on");
    releases::run_started(b.id(0)).await.expect("started");
    assert_eq!(b.at(0).await, at("at_work", 1));
}

#[tokio::test]
async fn test_a_closed_release_keeps_its_branch_and_takes_nothing_more() {
    let _g = common::init().await;
    let b = running("rel_closed", 2, "true").await;
    b.work(0, &[("a.txt", "a")]).await;
    b.join(0).await.expect("joined");
    b.work(1, &[("b.txt", "b")]).await;
    let before = b.release_tip();
    releases::close(&b.key, ME).await.expect("closed");
    assert_eq!((b.state().await, b.release_tip()), ("closed".to_string(), before));
    assert_eq!(refused(b.join(1).await), "This release is closed. Make a new one.");
    assert_eq!(refused(releases::go_on(&b.key).await), "This release is closed. Make a new one.");
    let row = ai_worktree::Entity::find_by_id(b.id(1)).one(&database::session()).await.expect("read").expect("row");
    assert_eq!(row.base, "main", "it is handed over by itself again");
    // the same version again: that branch is not the new release's
    let again = new_release(&b.pid, "5.12").await.expect("a release");
    releases::add(&again, b.id(1), Asker::Person).await.expect("added");
    let why = refused(releases::approve(&again, ME, Confirm::NotAsked).await);
    assert!(why.contains("exists and is not of this release"), "{why}");
}

#[tokio::test]
async fn test_a_ticket_is_in_one_open_release_and_only_where_it_belongs() {
    let _g = common::init().await;
    let b = draft("rel_one", 1, "true").await;
    let add = async |key: &str| refused(releases::add(&b.key, key, Asker::Person).await);
    assert_eq!(add(b.id(0)).await, "It is in this release already.");
    assert_eq!(add(&b.key).await, "A release cannot be in a release.");
    let done = common::ticket(&b.pid, "Done", "done").await;
    assert_eq!(add(&done.id).await, format!("{} is done already.", done.id));
    let (elsewhere, _) = common::project().await;
    let foreign = common::ticket(&elsewhere, "Foreign", "todo").await;
    assert!(add(&foreign.id).await.contains("another project"));
    let other = new_release(&b.pid, "5.13").await.expect("a release");
    let why = refused(releases::add(&other, b.id(0), Asker::Person).await);
    assert_eq!(why, "In release 5.12 already");
    releases::move_out(&b.key, b.id(0)).await.expect("moved out");
    releases::add(&other, b.id(0), Asker::Person).await.expect("added");
    let unknown = releases::add(&other, "NO-1", Asker::Person).await;
    assert!(matches!(unknown, Err(Error::NotFound(_))), "{unknown:?}");
    assert!(matches!(releases::view("NO-1").await, Err(Error::NotFound(_))));
}

#[tokio::test]
async fn test_moving_out_waits_for_the_run_and_the_last_one_pauses_the_release() {
    let _g = common::init().await;
    let b = running("rel_out", 1, "true").await;
    let run = common::run(&b.pid, &b.team.id, Some(b.id(0)), "running", |_| {}).await;
    releases::run_started(b.id(0)).await.expect("started");
    assert_eq!(refused(releases::move_out(&b.key, b.id(0)).await), "Stop the run first");
    over(&run.id).await;
    releases::run_ended(b.id(0), RunEnd::Failed("boom".into())).await.expect("ended");
    // sent back, with no run at it: nothing to stop
    releases::move_out(&b.key, b.id(0)).await.expect("moved out");
    let view = b.view().await;
    assert_eq!((&view["state"], &view["pause_reason"]["code"]), (&json!("paused"), &json!("nothing_left")));
    assert_eq!(refused(releases::go_on(&b.key).await), "Add a ticket first");
    releases::add(&b.key, b.id(0), Asker::Person).await.expect("again");
    assert_eq!(b.at(0).await, at("waiting", 0));
    releases::go_on(&b.key).await.expect("goes on");
}

#[tokio::test]
async fn test_how_a_run_ends_decides_where_its_ticket_goes() {
    let _g = common::init().await;
    let b = running("rel_ends", 1, "true").await;
    let ended = async |end: RunEnd| {
        releases::run_started(b.id(0)).await.expect("started");
        releases::run_ended(b.id(0), end).await.expect("ended");
        b.at(0).await
    };
    assert_eq!(ended(RunEnd::Limit).await, at("at_work", 1));
    assert_eq!(ended(RunEnd::Closed).await, at("waiting", 1));
    assert_eq!(ended(RunEnd::Failed("boom".into())).await, at("at_work", 2));
    assert_eq!(ended(RunEnd::Failed("boom".into())).await, at("at_work", 3));
    assert_eq!(ended(RunEnd::Failed("boom".into())).await, at("set_aside", 3));
    assert_eq!(b.view().await["tickets"][0]["reason"], json!({"code": "run_failed", "by": "", "text": "boom"}));
    releases::add(&b.key, b.id(0), Asker::Person).await.expect("once more");
    assert_eq!(b.at(0).await, at("at_work", 4));
    assert_eq!(ended(RunEnd::Failed("boom".into())).await, at("set_aside", 4), "one try, not three");
    releases::add(&b.key, b.id(0), Asker::Person).await.expect("once more");
    assert_eq!(ended(RunEnd::Cancelled(ME.into())).await.0, "set_aside");
    assert_eq!(b.view().await["tickets"][0]["reason"], json!({"code": "stopped", "by": ME, "text": ""}));
}

#[tokio::test]
async fn test_only_a_person_with_a_reason_takes_a_ticket_as_it_is() {
    let _g = common::init().await;
    let b = running("rel_accept", 1, "false").await;
    for text in ["1", "2", "3"] {
        b.work(0, &[("a.txt", text)]).await;
        b.missing(0).await;
    }
    assert_eq!(b.at(0).await, at("set_aside", 3));
    let accept = async |by, reason| releases::join(&b.key, b.id(0), ME, by, Some(reason)).await;
    let before = b.release_tip();
    assert!(matches!(accept(Asker::Run, "x").await, Err(Error::Forbidden(_))));
    assert_eq!(refused(accept(Asker::Person, "  ").await), "Write a reason first");
    assert_eq!(refused(b.join(0).await), "It is set aside. Try it once more, or accept it anyway.");
    assert_eq!(b.release_tip(), before);
    assert_eq!(accept(Asker::Person, " Nobody uses it. ").await.expect("joined"), Joined::In);
    let row = b.view().await["tickets"][0].clone();
    assert_eq!(row["reason"], json!({"code": "accepted", "by": ME, "text": "Nobody uses it."}));
    assert!(b.on_release().contains(&"a.txt".to_string()));
    assert_eq!(
        refused(b.join(0).await),
        "It is in the release already. For what is still wrong with it, make a new ticket."
    );
    b.untouched();
}

#[tokio::test]
async fn test_a_file_a_person_left_in_the_folder_of_the_release_holds_the_join_and_stays() {
    let _g = common::init().await;
    let b = running("rel_note", 1, "true").await;
    let note = b.release_folder().join("note.txt");
    std::fs::write(&note, "mine").expect("write");
    b.work(0, &[("a.txt", "a")]).await;
    let before = b.release_tip();
    let why = refused(b.join(0).await);
    assert!(why.contains("note.txt"), "{why}");
    assert_eq!((b.release_tip(), b.at(0).await), (before, at("checking", 1)));
    assert_eq!(std::fs::read_to_string(&note).expect("read"), "mine");
    std::fs::remove_file(&note).expect("remove");
    b.join(0).await.expect("joined");
}

#[tokio::test]
async fn test_a_run_on_the_release_works_in_its_folder_and_holds_the_join() {
    let _g = common::init().await;
    let b = running("rel_run", 1, "true").await;
    let own = ticket::Entity::find_by_id(&b.key).one(&database::session()).await.expect("read").expect("ticket");
    let row = common::ensure_worktree(&own, &b.repo).await.expect("ensure").expect("a folder");
    assert_eq!((Path::new(&row.path), row.branch.as_str()), (b.release_folder().as_path(), "release/5.12"));
    let run = common::run(&b.pid, &b.team.id, Some(&b.key), "running", |_| {}).await;
    b.work(0, &[("a.txt", "a")]).await;
    let why = refused(b.join(0).await);
    assert!(why.starts_with("A run is at work in the folder of release 5.12."), "{why}");
    assert_eq!(b.at(0).await, at("checking", 1));
    over(&run.id).await;
    b.join(0).await.expect("joined");
}

#[tokio::test]
async fn test_a_draft_has_no_folder_and_its_run_only_plans() {
    let _g = common::init().await;
    let b = draft("rel_plan", 1, "true").await;
    let session = database::session();
    let own = ticket::Entity::find_by_id(&b.key).one(&session).await.expect("read").expect("ticket");
    assert!(releases::is_planning(&session, &own).await.expect("read"));
    assert!(common::ensure_worktree(&own, &b.repo).await.expect("ensure").is_none());
    assert_eq!(common::git(&b.repo, &["worktree", "list"]).lines().count(), 1);
    assert_eq!(common::git(&b.repo, &["branch", "--list"]).lines().count(), 1);
    releases::approve(&b.key, ME, Confirm::NotAsked).await.expect("approved");
    assert!(!releases::is_planning(&session, &own).await.expect("read"));
}

#[tokio::test]
async fn test_two_tickets_that_are_ready_at_once_both_join_checked_with_each_other() {
    let _g = common::init().await;
    let b = running("rel_two", 2, "true").await;
    let (one, two) = (b.folder(0).await, b.folder(1).await);
    b.work(0, &[("one.txt", "1")]).await;
    b.work(1, &[("two.txt", "2")]).await;
    let (first, second, again) = tokio::join!(b.join(0), b.join(1), b.join(1));
    assert_eq!((first.expect("one"), second.expect("two"), again.expect("two")), (Joined::In, Joined::In, Joined::In));
    let files = b.on_release();
    assert!(files.contains(&"one.txt".to_string()) && files.contains(&"two.txt".to_string()), "{files:?}");
    assert_eq!(
        common::git(&b.repo, &["log", "--first-parent", "--merges", "--format=%h", "release/5.12"]).lines().count(),
        2
    );
    let last = tip(&b.repo, "release/5.12^2");
    assert!([tip(&one, "HEAD"), tip(&two, "HEAD")].contains(&last));
    assert_eq!(tip(&b.repo, "release/5.12^{tree}"), tip(&b.repo, &format!("{last}^{{tree}}")));
    assert_eq!(b.state().await, "ready");
    b.untouched();
}

#[tokio::test]
async fn test_a_ticket_without_a_commit_of_its_own_is_in_with_the_commit_of_the_release() {
    let _g = common::init().await;
    let b = running("rel_empty", 1, "true").await;
    let before = b.release_tip();
    b.work(0, &[]).await;
    b.join(0).await.expect("joined");
    assert_eq!(b.release_tip(), before);
    assert_eq!(b.view().await["tickets"][0]["joined_commit"], before);
}

#[tokio::test]
async fn test_a_commit_made_by_hand_on_the_release_branch_stays() {
    let _g = common::init().await;
    let b = running("rel_hand", 1, "test -f hand.txt").await;
    b.folder(0).await;
    common::write_files(&b.release_folder(), &[("hand.txt", "by hand")]);
    common::git(&b.release_folder(), &["add", "-A"]);
    common::git(&b.release_folder(), &["commit", "-qm", "by hand"]);
    // without the change the check of the ticket's own commit fails, and it is sent back
    b.work(0, &[("a.txt", "a")]).await;
    b.missing(0).await;
    common::git(&b.folder_of(0).await, &["merge", "-q", "--no-edit", "release/5.12"]);
    b.work(0, &[]).await;
    b.join(0).await.expect("joined");
    assert!(b.on_release().contains(&"hand.txt".to_string()));
}

#[tokio::test]
async fn test_a_deleted_ticket_stays_in_the_list_only_when_its_code_is_in() {
    let _g = common::init().await;
    let b = running("rel_deleted", 2, "true").await;
    b.work(0, &[("a.txt", "a")]).await;
    b.join(0).await.expect("joined");
    let session = database::session();
    tickets::delete_ticket(&session, b.id(0)).await.expect("deleted");
    tickets::delete_ticket(&session, b.id(1)).await.expect("deleted");
    let view = b.view().await;
    let rows = view["tickets"].as_array().expect("tickets");
    assert_eq!(rows.len(), 1);
    assert_eq!(
        (&rows[0]["key"], &rows[0]["deleted"], &rows[0]["state"]),
        (&json!(b.id(0)), &json!(true), &json!("in"))
    );
    assert_eq!(view["state"], "ready", "nothing is open any more");
    let why = tickets::delete_ticket(&session, &b.key).await.expect_err("open");
    assert_eq!(why.to_string(), "Close release 5.12 first");
}

#[tokio::test]
async fn test_a_team_that_is_gone_pauses_the_releases_with_its_tickets() {
    let _g = common::init().await;
    let b = running("rel_team", 1, "true").await;
    let session = database::session();
    releases::team_gone(&session, &b.team).await.expect("looked");
    assert_eq!(b.state().await, "running", "none of its tickets is there");
    change(b.id(0), json!({"assignee": b.team.id})).await.expect("assigned");
    releases::team_gone(&session, &b.team).await.expect("looked");
    let view = b.view().await;
    assert_eq!((&view["state"], &view["pause_reason"]["code"]), (&json!("paused"), &json!("team")));
    assert_eq!(
        view["pause_reason"]["text"],
        "The Backend team is not there any more. Give its tickets to another team, then go on."
    );
}

#[tokio::test]
async fn test_a_ready_ticket_joins_without_a_click() {
    let _g = common::init().await;
    let b = running("rel_itself", 1, "true").await;
    releases::start();
    b.work(0, &[("a.txt", "a")]).await;
    common::until(20, async || b.at(0).await.0 == "in").await;
    b.untouched();
}

#[tokio::test]
async fn test_after_a_killed_board_nothing_is_half_done_and_the_ticket_joins_once() {
    let _g = common::init().await;
    let b = running("rel_killed", 1, "true").await;
    b.work(0, &[("a.txt", "a")]).await;
    let folder = b.release_folder();
    let head = tip(&b.folder_of(0).await, "HEAD");
    let git_dir = PathBuf::from(common::git(&folder, &["rev-parse", "--absolute-git-dir"]).trim());
    let held = json!({"works": "release"});
    let hold = async || {
        use kb_db::entities::release_ticket;
        let session = database::session();
        let row = release_ticket::Entity::find().all(&session).await.expect("read");
        let row = row.into_iter().find(|row| row.ticket_id == b.id(0)).expect("row");
        let mut row = row.into_active_model();
        row.reason = Set(held.to_string());
        row.update(&session).await.expect("update");
        session.commit().await.expect("commit");
    };

    // killed in the middle of the merge
    hold().await;
    std::fs::write(git_dir.join("kanban-join"), &head).expect("mark");
    common::git(&folder, &["merge", "--no-ff", "--no-commit", &head]);
    // and once more after its commit, before it was written down
    let before = b.release_tip();
    releases::start();
    common::until(20, async || b.at(0).await.0 == "in").await;
    assert_eq!(tip(&b.repo, "release/5.12^1"), before);
    assert_eq!(common::git(&b.repo, &["log", "--merges", "--format=%h", "release/5.12"]).lines().count(), 1);
    b.untouched();
}

#[tokio::test]
async fn test_a_merge_that_was_made_but_not_written_down_is_found_again() {
    let _g = common::init().await;
    let b = running("rel_unwritten", 1, "true").await;
    b.work(0, &[("a.txt", "a")]).await;
    let head = tip(&b.folder_of(0).await, "HEAD");
    common::git(&b.release_folder(), &["merge", "-q", "--no-ff", "-m", "joined", &head]);
    let made = b.release_tip();
    b.join(0).await.expect("joined");
    assert_eq!(b.release_tip(), made, "no second merge");
    assert_eq!(b.view().await["tickets"][0]["joined_commit"], made);
}

impl Board {
    /// The ticket's folder as its row has it, without a look whether it may be used.
    async fn folder_of(&self, n: usize) -> PathBuf {
        let row = ai_worktree::Entity::find_by_id(self.id(n)).one(&database::session()).await.expect("read");
        PathBuf::from(row.expect("a folder").path)
    }
}
