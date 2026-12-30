//! Releases (issue #494) against real git repositories: a release gets a branch and a folder of its own, tickets that
//! have all they need join it by themselves, and nothing is lost on the way. A run is replaced by what it does: rows
//! in the table, files in the ticket's folder, and `releases::run_started` / `run_ended`.

// Unix only: the checks start shell commands.
#![cfg(unix)]

mod common;

use std::path::{Path, PathBuf};

use kb_ai_work::releases::{self, Asker, Confirm, Error, Joined, RunEnd, Runs, driving};
use kb_board::tickets::{self, NewTicket};
use kb_db::database;
use kb_db::entities::{ai_worktree, member, release, release_driver, review_finding, ticket, ticket_check};
use kb_db::sea_orm::ActiveValue::Set;
use kb_db::sea_orm::{ActiveModelTrait, ColumnTrait, EntityTrait, IntoActiveModel, QueryFilter};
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
        releases::run_started(self.id(n), &run.id).await.expect("started");
        common::write_files(&folder, files);
        if !files.is_empty() {
            common::git(&folder, &["add", "-A"]);
            common::git(&folder, &["commit", "-qm", "work"]);
        }
        over(&run.id).await;
        releases::run_ended(self.id(n), &run.id, end).await.expect("ended");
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
    row.state = Set("finished".into());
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
    let got = releases::join(&b.key, b.id(1), ME, Asker::Person, Some("take it".into())).await;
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
    let _ = tokio::process::Command::new("git")
        .args(["-c", "user.email=t@t", "-c", "user.name=T", "merge", "release/5.12"])
        .current_dir(&folder)
        .output()
        .await;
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
        "Criterion 1 has no fresh result: It works",
        "Criterion 2 has no fresh result: Fast",
        tests.as_str(),
        "1 open must-fix finding",
    ];
    assert_eq!(b.missing(0).await, wanted);
    assert_eq!(b.at(0).await, at("at_work", 2));
}

#[tokio::test]
async fn test_a_pass_that_a_person_unticked_does_not_join() {
    let _g = common::init().await;
    let b = running("rel_unticked", 1, "true").await;
    let session = database::session();
    let mut row = b.ticket(0).await.into_active_model();
    row.acceptance_criteria = Set(json!([{"id": "a", "text": "It works", "done": false}]).to_string());
    row.update(&session).await.expect("criteria");
    session.commit().await.expect("commit");
    b.work(0, &[("a.txt", "a")]).await;
    let pass = tickets::NewResult { status: tickets::CheckStatus::Pass, note: None, commit: None };
    let session = database::session();
    tickets::record_criterion_result(&session, b.id(0), "a", pass).await.expect("recorded");
    tickets::toggle_acceptance_criterion(&database::session(), b.id(0), "a").await.expect("unticked");
    assert_eq!(b.missing(0).await, ["Criterion 1 is not ticked: It works"]);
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
    // the word of a person is not taken now either: it is for the code as it is when it joins
    let accepted = releases::join(&b.key, b.id(0), ME, Asker::Person, Some("fine".into())).await;
    assert_eq!(refused(accepted), "The release is paused. Let it go on first.");
    releases::go_on(&b.key).await.expect("goes on");
    b.join(0).await.expect("joined");
}

#[tokio::test]
async fn test_a_stopped_release_gives_its_tickets_back_without_a_lost_try() {
    let _g = common::init().await;
    let b = running("rel_stopped", 1, "true").await;
    releases::run_started(b.id(0), "one").await.expect("started");
    releases::pause(&b.key, ME, Runs::Stop).await.expect("stopped");
    assert_eq!(b.at(0).await, at("waiting", 1));
    assert_eq!(b.view().await["pause_reason"], json!({"code": "stopped", "by": ME, "text": ""}));
    // the end of the cancelled run says nothing about it any more
    releases::run_ended(b.id(0), "one", RunEnd::Cancelled(ME.into())).await.expect("ended");
    assert_eq!(b.at(0).await, at("waiting", 1));
    releases::go_on(&b.key).await.expect("goes on");
    releases::run_started(b.id(0), "two").await.expect("started");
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
    assert_eq!(row.base, "release/5.12", "its branch began with the code that had joined");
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
    assert_eq!(
        add(&done.id).await,
        format!("{} is done already. To add it, set it back to In progress first.", done.id)
    );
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
    releases::run_started(b.id(0), &run.id).await.expect("started");
    assert_eq!(refused(releases::move_out(&b.key, b.id(0)).await), "Stop the run first");
    over(&run.id).await;
    releases::run_ended(b.id(0), &run.id, RunEnd::Failed("boom".into())).await.expect("ended");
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
        releases::run_started(b.id(0), "run").await.expect("started");
        releases::run_ended(b.id(0), "run", end).await.expect("ended");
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
async fn test_an_ai_service_that_is_away_is_no_try_and_the_fifth_time_pauses_the_release() {
    let _g = common::init().await;
    let b = running("rel_away", 1, "true").await;
    let ended = async |end: RunEnd| {
        releases::run_started(b.id(0), "run").await.expect("started");
        releases::run_ended(b.id(0), "run", end).await.expect("ended");
        b.at(0).await
    };
    assert_eq!(ended(RunEnd::Away).await, at("at_work", 1));
    let row = b.view().await["tickets"][0].clone();
    assert!(row["queued_why"].as_str().expect("why").starts_with("The AI service did not answer."), "{row}");
    // work that came to an end in between starts the count again
    assert_eq!(ended(RunEnd::Failed("boom".into())).await, at("at_work", 2));
    for _ in 0..4 {
        assert_eq!(ended(RunEnd::Away).await, at("at_work", 2));
        assert_eq!(b.view().await["state"], "running");
    }
    assert_eq!(ended(RunEnd::Away).await, at("waiting", 2));
    let view = b.view().await;
    assert_eq!((&view["state"], &view["pause_reason"]["code"]), (&json!("paused"), &json!("team_unwell")));
    assert!(view["tickets"][0]["queued_why"].is_null());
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
    let accept = async |by, reason: &'static str| {
        releases::join(&b.key, b.id(0), ME, by, Some(releases::Word::from(reason))).await
    };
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
    // killed in the middle of the merge
    b.note(0, json!({"works": "release", "puts": head})).await;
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

/// Ticket 0 has worked and its merge is on the release branch, but the board was closed before it was written down.
async fn made_and_not_written(name: &str) -> (Board, String) {
    let b = running(name, 2, "true").await;
    b.work(0, &[("a.txt", "a")]).await;
    let head = tip(&b.folder_of(0).await, "HEAD");
    b.note(0, json!({"works": "release", "puts": head})).await;
    common::git(&b.release_folder(), &["merge", "-q", "--no-ff", "-m", "joined", &head]);
    let made = b.release_tip();
    (b, made)
}

#[tokio::test]
async fn test_a_merge_that_was_made_but_not_written_down_is_found_again() {
    let _g = common::init().await;
    let (b, made) = made_and_not_written("rel_unwritten").await;
    // while the board has not looked, nobody takes the ticket away
    let why = tickets::delete_ticket(&database::session(), b.id(0)).await.expect_err("it joins");
    assert_eq!(why.to_string(), format!("{} is joining its release now. Try again in a moment.", b.id(0)));
    let why = refused(releases::move_out(&b.key, b.id(0)).await);
    assert!(why.starts_with("It is in the release already"), "{why}");
    assert_eq!(b.release_tip(), made, "no second merge");
    assert_eq!((b.at(0).await, b.status(b.id(0)).await), (at("in", 1), "done".to_string()));
    assert_eq!(b.view().await["tickets"][0]["joined_commit"], made);

    // the same when the release is closed first
    let (b, made) = made_and_not_written("rel_unwritten_closed").await;
    releases::close(&b.key, ME).await.expect("closed");
    assert_eq!((b.at(0).await.0.as_str(), b.state().await.as_str()), ("in", "closed"));
    assert_eq!(b.view().await["tickets"][0]["joined_commit"], made);

    // and by itself, also while the release is paused
    let (b, _) = made_and_not_written("rel_unwritten_paused").await;
    releases::pause(&b.key, ME, Runs::GoOn).await.expect("paused");
    releases::start();
    common::until(20, async || b.at(0).await.0 == "in").await;
    assert_eq!(b.state().await, "paused");
}

#[tokio::test]
async fn test_a_release_whose_branch_lost_what_joined_is_paused_and_says_how_to_go_on() {
    let _g = common::init().await;
    let b = running("rel_lost", 3, "true").await;
    releases::start();
    // long enough that the board has seen the branch before the join
    tokio::time::sleep(std::time::Duration::from_secs(3)).await;
    b.work(0, &[("a.txt", "a")]).await;
    b.join(0).await.expect("joined");
    let merge = b.release_tip();
    let paused = async || b.state().await == "paused";
    let because = async || b.view().await["pause_reason"]["text"].as_str().expect("why").to_string();

    // somebody takes it out in git
    common::git(&b.release_folder(), &["reset", "-q", "--hard", "main"]);
    common::until(20, paused).await;
    let why = because().await;
    let short = &merge[..12];
    let place = b.release_folder().display().to_string();
    let command = format!("git -C {place:?} merge {short} in ");
    let said = format!("does not hold the code of {} any more. Bring it back with {command}", b.id(0));
    assert!(why.contains(&said), "{why}");
    assert_eq!(refused(releases::go_on(&b.key).await), why, "nothing goes on without it");
    // without the folder the command makes it first
    std::fs::remove_dir_all(&place).expect("deleted by hand");
    let why = refused(releases::go_on(&b.key).await);
    assert!(
        why.contains(&format!(
            "git worktree prune && git worktree add {place:?} release/5.12 && git -C {place:?} merge {short} in "
        )),
        "{why}"
    );
    common::git(&b.repo, &["worktree", "prune"]);
    common::git(&b.repo, &["worktree", "add", "-q", &place, "release/5.12"]);
    common::git(&b.release_folder(), &["merge", "-q", &merge]);
    releases::go_on(&b.key).await.expect("goes on");
    b.work(1, &[("b.txt", "b")]).await;
    common::until(20, async || b.at(1).await.0 == "in").await;
    let merge = b.release_tip();

    // or deletes the branch
    common::git(&b.repo, &["worktree", "remove", "--force", &b.release_folder().to_string_lossy()]);
    common::git(&b.repo, &["branch", "-qD", "release/5.12"]);
    common::until(20, paused).await;
    let why = because().await;
    assert!(why.contains(&format!("is gone. Bring it back with git branch release/5.12 {}", &merge[..12])), "{why}");
    common::git(&b.repo, &["branch", "release/5.12", &merge]);
    releases::go_on(&b.key).await.expect("goes on");
    b.work(2, &[("c.txt", "c")]).await;
    common::until(20, async || b.at(2).await.0 == "in").await;
    for file in ["a.txt", "b.txt", "c.txt"] {
        assert!(b.on_release().contains(&file.to_string()), "{file}");
    }
    b.untouched();
}

#[tokio::test]
async fn test_a_merge_made_by_hand_does_not_stand_for_the_checks() {
    let _g = common::init().await;
    let b = running("rel_by_hand", 1, "test -f right.txt").await;
    b.work(0, &[("a.txt", "a")]).await;
    let head = tip(&b.folder_of(0).await, "HEAD");
    common::git(&b.release_folder(), &["merge", "-q", "--no-ff", "-m", "by hand", &head]);
    let made = b.release_tip();
    assert_eq!(b.missing(0).await, [format!("Tests failed on {}", &head[..7])]);
    assert_eq!((b.at(0).await, b.release_tip()), (at("at_work", 2), made.clone()));
    // a person takes it as it is: it is there with the merge that was made
    b.work(0, &[]).await;
    releases::join(&b.key, b.id(0), ME, Asker::Person, Some("fine".into())).await.expect("joined");
    assert_eq!(b.view().await["tickets"][0]["joined_commit"], made);
}

#[tokio::test]
async fn test_a_ticket_that_leaves_takes_no_code_of_the_release_along() {
    let _g = common::init().await;
    let b = running("rel_leaves", 3, "true").await;
    b.work(2, &[("early.txt", "early")]).await;
    b.work(0, &[("a.txt", "a")]).await;
    b.join(0).await.expect("joined");
    b.work(1, &[("b.txt", "b")]).await;
    let base_of = async |n: usize| {
        let row = ai_worktree::Entity::find_by_id(b.id(n)).one(&database::session()).await.expect("read");
        row.expect("a folder").base
    };
    let merge = async |n: usize| kb_ai_work::worktrees::merge(b.id(n), ME).await.expect("an answer");
    for n in [1, 2] {
        releases::move_out(&b.key, b.id(n)).await.expect("moved out");
    }
    // the folder of ticket 1 began with the code of ticket 0
    let said = merge(1).await;
    let wanted = format!(
        "The branch of {} also holds code of release 5.12 that is not in main. First make its branch new \
         from main, with only the commits of {}.",
        b.id(1),
        b.id(1)
    );
    assert_eq!(said, json!({"merged": false, "refused": wanted, "release": true}));
    let card = async |n: usize| {
        kb_ai_work::worktrees::not_handed_over(&database::session(), b.id(n)).await.expect("an answer")
    };
    assert_eq!((card(1).await, card(2).await), (Some(wanted), None), "its card says it before anybody presses Merge");
    assert_eq!(tip(&b.repo, "main"), b.main);
    assert_eq!(kb_ai_work::worktrees::on_review(b.id(1)).await.expect("nothing"), None);
    assert!(b.ticket(1).await.work_log.contains("also holds code of release 5.12"), "it is said on the ticket");
    assert!(!b.ticket(2).await.work_log.contains("also holds code"));
    // that of ticket 2 is older: it is handed over as every other ticket
    assert_eq!((base_of(1).await.as_str(), base_of(2).await.as_str()), ("release/5.12", "main"));
    assert_eq!(merge(2).await["merged"], true);

    // another release may take it in, and the ticket says that it cannot join with that code
    let other = new_release(&b.pid, "5.13").await.expect("a release");
    releases::add(&other, b.id(1), Asker::Person).await.expect("added");
    assert!(b.ticket(1).await.work_log.contains("It joins release 5.13 only once that code is in main"));
    releases::move_out(&other, b.id(1)).await.expect("moved out");
    // what the sentence says helps
    common::git(&b.folder_of(1).await, &["rebase", "-q", "--onto", "main", "release/5.12"]);
    assert_eq!(merge(1).await["merged"], true);
    let list = common::git(&b.repo, &["ls-tree", "-r", "--name-only", "main"]);
    assert!(list.contains("b.txt") && list.contains("early.txt") && !list.contains("a.txt"), "{list}");
}

#[tokio::test]
async fn test_a_ticket_that_never_was_in_the_release_takes_no_code_of_it_along() {
    let _g = common::init().await;
    let b = running("rel_never_in", 1, "true").await;
    let mut plain = Vec::new();
    for name in ["Merged", "Stacked"] {
        let ticket = common::ticket(&b.pid, name, "in_progress").await;
        common::ensure_worktree(&ticket, &b.repo).await.expect("ensure").expect("a folder");
        plain.push(ticket.id);
    }
    let folder_of = async |id: &str| {
        let row = ai_worktree::Entity::find_by_id(id).one(&database::session()).await.expect("read");
        PathBuf::from(row.expect("a folder").path)
    };
    let merge = async |id: &str| kb_ai_work::worktrees::merge(id, ME).await.expect("an answer");
    let (merged, stacked) = (folder_of(&plain[0]).await, folder_of(&plain[1]).await);
    common::write_files(&stacked, &[("s.txt", "s")]);
    common::git(&stacked, &["add", "."]);
    common::git(&stacked, &["commit", "-q", "-m", "s"]);
    // the ticket of the release was built on the work of a plain one
    b.folder(0).await;
    common::git(&b.folder_of(0).await, &["merge", "-q", &tip(&stacked, "HEAD")]);
    b.work(0, &[("a.txt", "a")]).await;
    // the release takes it only once that work is in the base branch
    let said = format!("{:?}", b.join(0).await);
    assert!(said.contains(&format!("also holds code of {}", plain[1])), "{said}");
    // the other holds nothing but its own work, though somebody else took it
    assert_eq!(merge(&plain[1]).await["merged"], true);
    let before = tip(&b.repo, "main");
    b.join(0).await.expect("joined");
    common::git(&merged, &["merge", "-q", "--no-edit", "release/5.12"]);
    let refused = merge(&plain[0]).await["refused"].as_str().expect("refused").to_string();
    assert!(refused.contains("also holds code of release 5.12"), "{refused}");
    let card = kb_ai_work::worktrees::not_handed_over(&database::session(), &plain[0]).await.expect("an answer");
    assert_eq!(card, Some(refused));
    assert_eq!(tip(&b.repo, "main"), before);
    releases::close(&b.key, ME).await.expect("closed");
    assert!(merge(&plain[0]).await["refused"].is_string(), "also when the release is closed");
}

#[tokio::test]
async fn test_after_a_close_nothing_of_the_release_gets_to_the_base_branch() {
    let _g = common::init().await;
    let b = running("rel_close_held", 3, "true").await;
    b.work(0, &[("a.txt", "a")]).await;
    b.join(0).await.expect("joined");
    let merge_of_a = b.release_tip();
    b.work(1, &[("b.txt", "b")]).await;
    releases::move_out(&b.key, b.id(2)).await.expect("moved out");
    let other = new_release(&b.pid, "5.13").await.expect("a release");
    releases::add(&other, b.id(2), Asker::Person).await.expect("added");
    releases::approve(&other, ME, Confirm::NotAsked).await.expect("approved");
    b.folder(2).await;
    releases::close(&b.key, ME).await.expect("closed");
    let row = ai_worktree::Entity::find_by_id(b.id(2)).one(&database::session()).await.expect("read").expect("row");
    assert_eq!(row.base, "release/5.13", "it is in another release by now");
    let merge = async |n: usize| kb_ai_work::worktrees::merge(b.id(n), ME).await.expect("an answer");
    let said = merge(0).await["refused"].as_str().unwrap_or_default().to_string();
    let wanted = "joined release 5.12, which was closed. Its code is on the branch release/5.12.";
    assert_eq!(said, format!("{} {wanted}", b.id(0)));
    assert!(merge(1).await["refused"].as_str().expect("refused").contains("also holds code of release 5.12"));
    // also when the branch is gone, and when the release itself was deleted
    common::git(&b.repo, &["worktree", "remove", "--force", &b.release_folder().to_string_lossy()]);
    common::git(&b.repo, &["branch", "-D", "release/5.12"]);
    assert!(merge(1).await["refused"].as_str().expect("refused").contains("also holds code of release 5.12"));
    tickets::delete_ticket(&database::session(), &b.key).await.expect("deleted");
    assert!(matches!(releases::view(&b.key).await, Err(Error::NotFound(_))));
    assert!(merge(1).await["refused"].as_str().expect("refused").contains("also holds code of release 5.12"));
    // also when its folder is made again, from the project's base branch
    let folder = b.folder_of(1).await;
    common::git(&b.repo, &["worktree", "remove", "--force", &folder.to_string_lossy()]);
    b.folder(1).await;
    let said = merge(1).await["refused"].as_str().expect("refused").to_string();
    assert!(said.contains("also holds code of release 5.12"), "{said}");
    assert_eq!(tip(&b.repo, "main"), b.main);

    // no command is named: a rebase that leaves some of that code gives it new ids
    assert!(
        said.ends_with(&format!("First make its branch new from main, with only the commits of {}.", b.id(1))),
        "{said}"
    );
    let folder = b.folder_of(1).await;
    common::git(&folder, &["rebase", "-q", "--onto", "main", &merge_of_a]);
    assert!(folder.join("b.txt").exists() && !folder.join("a.txt").exists());
    assert_eq!(merge(1).await["refused"], serde_json::Value::Null);
}

#[tokio::test]
async fn test_the_word_of_a_person_is_only_for_the_code_as_it_was() {
    let _g = common::init().await;
    let b = running("rel_word", 1, "false").await;
    b.work(0, &[("a.txt", "a")]).await;
    b.place(0, "set_aside").await;
    let accept = async || releases::join(&b.key, b.id(0), ME, Asker::Person, Some("Fine.".into())).await;
    let before = b.release_tip();
    let again = async |b: &Board, what: &str| {
        let row = b.view().await["tickets"][0].clone();
        assert_eq!((row["state"].as_str(), row["accepted"].is_null()), (Some("set_aside"), true), "{row}");
        assert!(row["reason"]["text"].as_str().expect("a text").contains(what), "{row}");
        assert_eq!(b.release_tip(), before);
    };
    releases::pause(&b.key, ME, Runs::GoOn).await.expect("paused");
    assert_eq!(refused(accept().await), "The release is paused. Let it go on first.");
    releases::go_on(&b.key).await.expect("goes on");

    // something holds the join, so the word waits
    let mine = b.release_folder().join("mine.txt");
    std::fs::write(&mine, "mine").expect("write");
    assert!(refused(accept().await).contains("mine.txt"));
    let run = common::run(&b.pid, &b.team.id, Some(b.id(0)), "running", |_| {}).await;
    releases::run_started(b.id(0), &run.id).await.expect("started");
    again(&b, "A run worked on it after you accepted it.").await;
    assert!(refused(accept().await).contains("A run is at work on this ticket."), "not for what it still writes");
    over(&run.id).await;
    releases::run_ended(b.id(0), &run.id, RunEnd::Well).await.expect("ended");

    // a commit, and a file without one, that came after the word
    releases::start();
    let folder = b.folder_of(0).await;
    for commits in [true, false] {
        assert!(refused(accept().await).contains("mine.txt"));
        common::write_files(&folder, &[("later.txt", if commits { "1" } else { "2" })]);
        if commits {
            common::git(&folder, &["add", "-A"]);
            common::git(&folder, &["commit", "-qm", "later"]);
        }
        std::fs::remove_file(&mine).expect("remove");
        // the board looks at once after this
        releases::pause(&b.key, ME, Runs::GoOn).await.expect("paused");
        releases::go_on(&b.key).await.expect("goes on");
        common::until(20, async || b.view().await["tickets"][0]["accepted"].is_null()).await;
        again(&b, "Its code changed after you accepted it.").await;
        std::fs::write(&mine, "mine").expect("write");
    }
    std::fs::remove_file(&mine).expect("remove");

    // what the first try cannot tie to a commit is not kept for later: here a merge is open in the folder
    let head = tip(&folder, "HEAD");
    std::fs::write(
        PathBuf::from(common::git(&folder, &["rev-parse", "--absolute-git-dir"]).trim()).join("MERGE_HEAD"),
        &head,
    )
    .expect("an open merge");
    assert!(refused(accept().await).contains("merge is open"));
    again(&b, "merge is open").await;
    common::git(&folder, &["merge", "--quit"]);
    // nor over a restart of the board
    b.note(0, json!({"accept": {"by": ME, "reason": "Fine.", "given": "2026-01-01T00:00:00+00:00"}})).await;
    releases::start();
    common::until(20, async || b.view().await["tickets"][0]["accepted"].is_null()).await;
    again(&b, "accept it again").await;

    accept().await.expect("joined");
    assert!(b.on_release().contains(&"later.txt".to_string()));
}

/// Gives the lock of the releases to another server until `expires`.
async fn lock_of_another(expires: chrono::DateTime<chrono::Utc>) {
    let session = database::session();
    release_driver::Entity::delete_many().exec(&session).await.expect("deleted");
    let row = release_driver::ActiveModel {
        id: Set("driver".into()),
        owner: Set("another".into()),
        expires_at: Set(kb_base::time::iso(&expires)),
    };
    row.insert(&session).await.expect("written");
    session.commit().await.expect("commit");
}

#[tokio::test]
async fn test_a_word_given_while_a_killed_server_has_the_lock_holds() {
    let _g = common::init().await;
    let b = running("rel_word_lock", 1, "false").await;
    b.work(0, &[("a.txt", "a")]).await;
    b.place(0, "set_aside").await;
    releases::start();
    let soon = || kb_base::time::now() + chrono::Duration::seconds(30);
    lock_of_another(soon()).await;
    // until this server writes its lock again it does not know that it lost it
    common::until(20, async || !releases::ready().await.expect("read")).await;
    let said = releases::join(&b.key, b.id(0), ME, Asker::Person, Some("Fine.".into())).await.expect("written down");
    assert_eq!(said, Joined::Going);
    let row = b.view().await["tickets"][0].clone();
    assert_eq!((&row["state"], &row["accepted"]["text"]), (&json!("set_aside"), &json!("Fine.")));

    // the other server was killed; its time says 'for years' because the clock was set back since
    lock_of_another(soon() + chrono::Duration::days(900)).await;
    common::until(20, async || b.at(0).await.0 == "in").await;

    // a board that closes gives the lock back
    releases::shutdown().await;
    let left = release_driver::Entity::find().all(&database::session()).await.expect("read");
    assert_eq!(left, []);
    // the tests after this one share the process
    releases::start();
}

#[tokio::test]
async fn test_a_release_of_a_later_version_takes_no_lock_and_holds_up_no_other() {
    let _g = common::init().await;
    let odd = running("rel_odd", 1, "true").await;
    let session = database::session();
    let later = release::ActiveModel { state: Set("state 1".into()), ..Default::default() };
    release::Entity::update_many()
        .set(later)
        .filter(release::Column::TicketId.eq(odd.key.as_str()))
        .exec(&session)
        .await
        .expect("written");
    session.commit().await.expect("commit");
    let b = running("rel_beside_odd", 1, "true").await;
    releases::start();
    b.work(0, &[("a.txt", "a")]).await;
    common::until(20, async || b.at(0).await.0 == "in").await;
}

#[tokio::test]
async fn test_a_release_without_its_repository_holds_up_no_other() {
    let _g = common::init().await;
    let gone = running("rel_no_repo", 1, "true").await;
    gone.work(0, &[("a.txt", "a")]).await;
    let b = running("rel_healthy", 1, "true").await;
    b.work(0, &[("b.txt", "b")]).await;
    let away = gone.repo.with_extension("away");
    // and the board was closed in the middle of a join
    let head = common::git(&gone.folder_of(0).await, &["rev-parse", "HEAD"]);
    gone.note(0, json!({"works": "release", "puts": head.trim()})).await;
    std::fs::rename(&gone.repo, &away).expect("moved");
    releases::start();
    common::until(20, async || b.at(0).await.0 == "in").await;
    common::until(20, async || gone.view().await["state"] == "paused").await;
    let why = gone.view().await["pause_reason"]["text"].as_str().expect("a sentence").to_string();
    assert!(why.starts_with("The board cannot read the repository "), "{why}");
    assert_eq!(refused(releases::go_on(&gone.key).await), why);
    std::fs::rename(&away, &gone.repo).expect("back");
    releases::go_on(&gone.key).await.expect("goes on");
    common::until(20, async || gone.at(0).await.0 == "in").await;
}

#[tokio::test]
async fn test_a_release_can_be_closed_without_its_repository() {
    let _g = common::init().await;
    let b = running("rel_close_gone", 3, "true").await;
    b.work(0, &[("a.txt", "a")]).await;
    let head = common::git(&b.folder_of(0).await, &["rev-parse", "HEAD"]);
    b.note(0, json!({"puts": head.trim()})).await;
    std::fs::rename(&b.repo, b.repo.with_extension("away")).expect("moved");
    assert!(refused(releases::move_out(&b.key, b.id(0)).await).contains("cannot tell whether it has joined"));
    releases::move_out(&b.key, b.id(1)).await.expect("moved out");
    releases::close(&b.key, ME).await.expect("closed");
    assert_eq!(b.view().await["state"], "closed");
}

#[tokio::test]
async fn test_a_run_started_before_try_once_more_counts() {
    let _g = common::init().await;
    let b = running("rel_early_run", 1, "true").await;
    b.work(0, &[("a.txt", "a")]).await;
    b.place(0, "set_aside").await;
    let run = common::run(&b.pid, &b.team.id, Some(b.id(0)), "running", |_| {}).await;
    releases::run_started(b.id(0), &run.id).await.expect("started");
    releases::add(&b.key, b.id(0), Asker::Person).await.expect("once more");
    assert_eq!(b.at(0).await.0, "at_work");
    over(&run.id).await;
    releases::run_ended(b.id(0), &run.id, RunEnd::Well).await.expect("ended");
    assert_eq!(b.at(0).await.0, "checking");
}

#[tokio::test]
async fn test_pictures_and_logs_of_a_run_do_not_hold_the_join() {
    let _g = common::init().await;
    let session = database::session();
    kb_board::workspace::update_workspace_settings(&session, Some(false), None, None).await.expect("off");
    let b = running("rel_outputs", 1, "true").await;
    b.work(0, &[("a.txt", "a")]).await;
    let folder = b.folder_of(0).await;
    common::write_files(&folder, &[("shot.png", "picture"), ("logs/run.log", "log")]);
    b.join(0).await.expect("joined");
    assert!(!b.on_release().iter().any(|name| name.ends_with("png") || name.ends_with("log")));
    let aside = PathBuf::from(format!("{}-outputs", folder.display()));
    let taken = std::fs::read_dir(&aside).expect("the folder").next().expect("one").expect("entry").path();
    assert_eq!(std::fs::read_to_string(taken.join("shot.png")).expect("read"), "picture");
    assert_eq!(std::fs::read_to_string(taken.join("logs/run.log")).expect("read"), "log");
    let log = b.ticket(0).await.work_log;
    assert_eq!(log.matches("Workspace is off").count(), 1, "{log}");
}

#[tokio::test]
async fn test_a_second_run_on_a_ticket_that_waits_to_join_is_seen() {
    let _g = common::init().await;
    let b = running("rel_second_run", 1, "true").await;
    b.work(0, &[("a.txt", "a")]).await;
    assert_eq!(b.at(0).await, at("checking", 1));
    let run = common::run(&b.pid, &b.team.id, Some(b.id(0)), "running", |_| {}).await;
    releases::run_started(b.id(0), &run.id).await.expect("started");
    assert_eq!(b.at(0).await, at("at_work", 1), "no new try");
    // one that started while the ticket was set aside holds it there too
    b.place(0, "set_aside").await;
    assert_eq!(refused(releases::move_out(&b.key, b.id(0)).await), "Stop the run first");
    over(&run.id).await;
    releases::move_out(&b.key, b.id(0)).await.expect("moved out");
}

#[tokio::test]
async fn test_a_run_asked_for_while_the_checks_run_goes_first() {
    let _g = common::init().await;
    let b = running("rel_run_while_checked", 1, "sleep 3").await;
    b.work(0, &[("a.txt", "a")]).await;
    let tip = b.release_tip();
    let asks = async {
        tokio::time::sleep(std::time::Duration::from_secs(1)).await;
        common::run(&b.pid, &b.team.id, Some(b.id(0)), "queued", |_| {}).await
    };
    let (joined, run) = tokio::join!(b.join(0), asks);
    assert_eq!(refused(joined), "The team is at work on this ticket. It joins when the run has ended.");
    assert_eq!((b.at(0).await, b.release_tip()), (at("checking", 1), tip));
    over(&run.id).await;
    b.work(0, &[("late.txt", "late")]).await;
    b.join(0).await.expect("joined");
    assert!(b.on_release().contains(&"late.txt".to_string()));
}

/// What the driver would do now with the tickets of the board's release.
async fn next(b: &Board) -> driving::Next {
    let session = database::session();
    let release = release::Entity::find_by_id(&b.key).one(&session).await.expect("read").expect("release");
    let seen = driving::see(&session, &release).await.expect("the tickets");
    let list: Vec<_> = seen.into_iter().map(|seen| seen.candidate).collect();
    driving::next(&list, 1)
}

/// The row of a run ends a moment before the release hears how. A run started in between would leave that try uncounted,
/// and a ticket that never passes would be tried for ever.
#[tokio::test]
async fn test_nothing_starts_before_the_release_knows_how_the_last_run_ended() {
    let _g = common::init().await;
    let b = running("rel_between", 2, "true").await;
    b.folder(0).await;
    let run = common::run(&b.pid, &b.team.id, Some(b.id(0)), "running", |_| {}).await;
    releases::run_started(b.id(0), &run.id).await.expect("started");
    over(&run.id).await;
    assert_eq!(next(&b).await, driving::Next::default(), "the ticket is still at work, and has the only place");
    releases::run_ended(b.id(0), &run.id, RunEnd::Failed("it broke".into())).await.expect("ended");
    assert_eq!(b.at(0).await, at("at_work", 2));
    assert_eq!(next(&b).await.start, [b.id(0)]);
}

#[tokio::test]
async fn test_the_end_of_a_run_that_nobody_told_is_found() {
    let _g = common::init().await;
    let b = running("rel_untold", 1, "true").await;
    let folder = b.folder(0).await;
    let run = common::run(&b.pid, &b.team.id, Some(b.id(0)), "running", |_| {}).await;
    releases::run_started(b.id(0), &run.id).await.expect("started");
    common::write_files(&folder, &[("a.txt", "a")]);
    // the board was killed here
    over(&run.id).await;
    releases::start();
    common::until(20, async || b.at(0).await.0 == "in").await;
    // told once more, or of another run: nothing
    releases::run_ended(b.id(0), &run.id, RunEnd::Failed("late".into())).await.expect("ended");
    assert_eq!(b.at(0).await, at("in", 1));
}

#[tokio::test]
async fn test_a_failed_check_is_run_again_after_a_run_that_changed_no_file() {
    let _g = common::init().await;
    let there = common::folder().join("service-is-up");
    let b = running("rel_again", 1, &format!("test -f {}", there.display())).await;
    b.work(0, &[("a.txt", "a")]).await;
    b.missing(0).await;
    std::fs::write(&there, "").expect("write");
    b.work(0, &[]).await;
    b.join(0).await.expect("joined");
    assert_eq!(b.at(0).await, at("in", 2));
}

#[tokio::test]
async fn test_an_approve_that_stopped_half_way_leaves_a_draft() {
    let _g = common::init().await;
    let b = draft("rel_half", 1, "true").await;
    let session = database::session();
    let row = kb_db::entities::release::Entity::find_by_id(b.key.as_str()).one(&session).await.expect("read");
    let mut row = row.expect("release").into_active_model();
    row.base_branch = Set("main".into());
    row.update(&session).await.expect("update");
    session.commit().await.expect("commit");
    let own = ticket::Entity::find_by_id(b.key.as_str()).one(&session).await.expect("read").expect("ticket");
    assert!(releases::is_planning(&session, &own).await.expect("read"));
    assert!(common::ensure_worktree(&own, &b.repo).await.expect("ensure").is_none());
    releases::approve(&b.key, ME, Confirm::NotAsked).await.expect("approved");
}

impl Board {
    async fn edit(&self, n: usize, change: impl FnOnce(&mut kb_db::entities::release_ticket::ActiveModel)) {
        use kb_db::entities::release_ticket;
        let session = database::session();
        let rows = release_ticket::Entity::find().all(&session).await.expect("read");
        let row = rows.into_iter().find(|r| r.ticket_id == self.id(n) && r.release_id == self.key).expect("row");
        let mut row = row.into_active_model();
        change(&mut row);
        row.update(&session).await.expect("update");
        session.commit().await.expect("commit");
    }

    /// Writes what the board keeps beside the state of a ticket.
    async fn note(&self, n: usize, note: Value) {
        self.edit(n, |row| row.reason = Set(note.to_string())).await;
    }

    async fn place(&self, n: usize, state: &str) {
        self.edit(n, |row| row.state = Set(state.into())).await;
    }

    /// The ticket's folder as its row has it, without a look whether it may be used.
    async fn folder_of(&self, n: usize) -> PathBuf {
        let row = ai_worktree::Entity::find_by_id(self.id(n)).one(&database::session()).await.expect("read");
        PathBuf::from(row.expect("a folder").path)
    }
}

#[tokio::test]
async fn test_a_check_that_ends_after_the_database_was_opened_again_writes_its_end() {
    let _g = common::init().await;
    let b = running("rel_reopened", 1, "sleep 3; echo ok").await;
    b.work(0, &[("a.txt", "a")]).await;
    kb_ai_work::checks::start(b.id(0), ME).await.expect("started");
    let state = async || {
        let rows = ticket_check::Entity::find()
            .filter(ticket_check::Column::TicketId.eq(b.id(0)))
            .filter(ticket_check::Column::Kind.eq("test"))
            .all(&database::session())
            .await
            .expect("read");
        rows.into_iter().map(|row| row.state).next().unwrap_or_default()
    };
    let until = async |wanted: &str| {
        for _ in 0..100 {
            if state().await == wanted {
                return;
            }
            tokio::time::sleep(std::time::Duration::from_millis(100)).await;
        }
        panic!("the check is {} and not {wanted}", state().await);
    };
    until("running").await;
    // as an import or a switch does: the old connections are closed
    database::reinit_db(None).await.expect("opened again");
    until("passed").await;
}

#[tokio::test]
async fn test_a_branch_from_another_base_is_told_to_start_from_that_one_again() {
    let _g = common::init().await;
    let b = running("rel_other_base", 1, "true").await;
    b.work(0, &[("a.txt", "a")]).await;
    b.join(0).await.expect("joined");
    common::git(&b.repo, &["branch", "develop", "main"]);
    common::worktrees_on(&b.pid, json!({"base_branch": "develop"})).await;
    let other = common::ticket(&b.pid, "Another", "todo").await;
    let row = common::ensure_worktree(&other, &b.repo).await.expect("ensure").expect("a folder");
    assert_eq!(row.base, "develop");
    let folder = PathBuf::from(&row.path);
    common::write_files(&folder, &[("own.txt", "own")]);
    common::git(&folder, &["add", "-A"]);
    common::git(&folder, &["commit", "-qm", "own"]);
    common::git(&folder, &["merge", "-q", "--no-edit", "release/5.12"]);
    let said = kb_ai_work::worktrees::merge(&other.id, ME).await.expect("an answer");
    let key = &other.id;
    let wanted = format!(
        "The branch of {key} also holds code of release 5.12 that is not in main. First make its branch new from \
         develop, with only the commits of {key}."
    );
    assert_eq!(said["refused"], wanted.as_str(), "{said}");
}
