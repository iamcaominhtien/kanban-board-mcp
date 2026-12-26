//! A promoted idea never loses its files or its ticket: what a dropped or deleted ticket copies back, what a restored
//! one takes up again, when a second ticket is asked about, and how long an archived idea keeps its folder. One
//! process with its own database and workspace root, driven through the services with the hook registered.

use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

use kb_board::projects::{create_project, delete_project};
use kb_board::schemas::ProjectCreate;
use kb_board::tickets::{NewTicket, TicketUpdate, create_ticket, delete_ticket, get_ticket, update_ticket};
use kb_board::workspace::{get_ticket_workspace, move_to_ticket, sweep_expired};
use kb_db::{Session, database};
use kb_ideas::idea_promote::{Promote, promote};
use kb_ideas::idea_space::{MoveStage, get_or_raise, move_stage};
use kb_ideas::idea_tickets::{NewIdea, create_idea_ticket};
use serde_json::{Value, json};

struct Board {
    root: PathBuf,
    project: String,
}

impl Board {
    async fn idea(&self, title: &str, files: &[(&str, &str)]) -> String {
        let session = database::session();
        let idea = create_idea_ticket(&session, Some(&self.project), NewIdea::new(title)).await.expect("idea");
        for (name, text) in files {
            self.write(&idea.id, name, text);
        }
        idea.id.clone()
    }

    fn write(&self, owner: &str, name: &str, text: &str) {
        let path = self.root.join(owner).join(name);
        std::fs::create_dir_all(path.parent().expect("folder")).expect("folder");
        std::fs::write(path, text).expect("file");
    }

    /// The files of one owner as `name=text`, sorted.
    fn files(&self, owner: &str) -> Vec<String> {
        fn walk(base: &Path, dir: &Path, out: &mut Vec<String>) {
            let Ok(read) = std::fs::read_dir(dir) else { return };
            for entry in read.flatten() {
                let path = entry.path();
                if path.is_dir() {
                    walk(base, &path, out);
                } else {
                    let name = path.strip_prefix(base).expect("inside").to_string_lossy().into_owned();
                    out.push(format!("{name}={}", std::fs::read_to_string(&path).expect("read")));
                }
            }
        }
        let base = self.root.join(owner);
        let mut out = Vec::new();
        walk(&base, &base, &mut out);
        out.sort();
        out
    }

    /// Makes every file and folder of an owner look `days` old.
    fn age(&self, owner: &str, days: u64) {
        fn walk(path: &Path, when: SystemTime) {
            if path.is_dir() {
                for entry in std::fs::read_dir(path).expect("dir").flatten() {
                    walk(&entry.path(), when);
                }
            }
            std::fs::File::open(path).expect("open").set_modified(when).expect("mtime");
        }
        walk(&self.root.join(owner), SystemTime::now() - Duration::from_secs(days * 86_400));
    }
}

async fn promoted(idea_id: &str, workspace: &str, second_ticket: bool) -> Result<String, String> {
    let session = database::session();
    let args = Promote { acknowledge_not_ready: true, workspace, second_ticket, ..Default::default() };
    let (_, ticket, _) = promote(&session, idea_id, &args).await.map_err(|e| e.to_string())?;
    Ok(ticket.id)
}

async fn set_status(session: &Session, ticket: &str, status: &str) {
    let mut update = TicketUpdate::status(status);
    if status == "wont_do" {
        update.fields.insert("wont_do_reason".into(), json!("dropped"));
    }
    update_ticket(session, ticket, &update).await.expect("moved").expect("found");
}

async fn state(idea_id: &str) -> (String, Option<String>) {
    let session = database::session();
    let idea = get_or_raise(&session, idea_id).await.expect("idea");
    (idea.row.stage.clone(), idea.row.promoted_to_ticket_id.clone())
}

async fn labels(idea_id: &str) -> Vec<String> {
    let session = database::session();
    let idea = get_or_raise(&session, idea_id).await.expect("idea");
    let entries: Vec<Value> = serde_json::from_str(&idea.row.activity_trail).expect("trail");
    entries.iter().map(|e| e["label"].as_str().expect("label").to_string()).collect()
}

/// An idea promoted by an older version has the two columns but no "Promoted to ticket" entry.
async fn an_idea_promoted_before_the_activity_entry_is_protected_too(board: &Board) {
    let idea = board.idea("Old", &[("notes.md", "x")]).await;
    let ticket = promoted(&idea, "move", false).await.expect("promoted");
    let session = database::session();
    let forget = format!("UPDATE idea_ticket SET activity_trail = '[]' WHERE id = '{idea}'");
    kb_db::sea_orm::ConnectionTrait::execute_unprepared(&session, &forget).await.expect("forgotten");
    session.commit().await.expect("committed");
    set_status(&session, &ticket, "wont_do").await;
    assert_eq!(board.files(&idea), ["notes.md=x"]);
    let asked = promoted(&idea, "leave", false).await.expect_err("asks first");
    assert!(asked.contains("can still be restored"), "{asked}");
    set_status(&session, &ticket, "backlog").await;
    assert_eq!(state(&idea).await, ("building".to_string(), Some(ticket.clone())));
}

async fn a_deleted_project_gives_the_files_back(board: &Board) {
    let session = database::session();
    let data = ProjectCreate { name: "Target".into(), prefix: "TGT".into(), color: "#123456".into() };
    let target = create_project(&session, &data).await.expect("project").id.clone();
    let idea = board.idea("Elsewhere", &[("notes.md", "x")]).await;
    let args =
        Promote { project_id: Some(&target), acknowledge_not_ready: true, workspace: "move", ..Default::default() };
    let (_, ticket, _) = promote(&session, &idea, &args).await.expect("promoted");
    assert!(board.files(&idea).is_empty());
    assert!(delete_project(&session, &target).await.expect("deleted"));
    assert_eq!(board.files(&idea), ["notes.md=x"]);
    assert_eq!(state(&idea).await, ("ready".to_string(), None), "as when the ticket is deleted");
    assert!(labels(&idea).await.contains(&format!("1 file of {} copied to this idea's workspace", ticket.id)));
}

#[tokio::test]
#[allow(unsafe_code)]
async fn a_promoted_idea_keeps_its_files_and_its_ticket() {
    let dir = tempfile::tempdir().expect("temporary folder");
    // This test is the only one in its process; the folders are set before anything reads them.
    unsafe {
        std::env::set_var("KANBAN_CONFIG_DIR", dir.path().join("config"));
        std::env::set_var("KANBAN_DB_PATH", dir.path().join("data").join("kanban.db"));
        std::env::set_var("KANBAN_WORKSPACE_ROOT", dir.path().join("workspace"));
        std::env::remove_var("KANBAN_DATABASE_URL");
    }
    database::setup().await.expect("database setup");
    database::init_db().await.expect("schema");
    kb_ideas::register();
    let root = dir.path().join("workspace");
    kb_base::ctx::scope(async move {
        let session = database::session();
        let data = ProjectCreate { name: "Files".into(), prefix: "FIL".into(), color: "#123456".into() };
        let project = create_project(&session, &data).await.expect("project").id.clone();
        let board = Board { root, project };
        a_delete_gives_the_files_back(&board).await;
        a_drop_copies_without_replacing(&board).await;
        a_delete_that_cannot_copy_is_refused(&board).await;
        only_moved_files_come_back(&board).await;
        files_moved_to_another_ticket_stay_with_the_idea(&board).await;
        a_restore_links_again(&board).await;
        the_sweep_keeps_what_it_cannot_copy(&board).await;
        an_archived_idea_counts_from_the_archive_day(&board).await;
        an_idea_promoted_before_the_activity_entry_is_protected_too(&board).await;
        a_deleted_project_gives_the_files_back(&board).await;
    })
    .await;
}

async fn a_delete_gives_the_files_back(board: &Board) {
    let idea = board.idea("Delete", &[("notes.md", "from idea"), ("docs/plan.md", "nested")]).await;
    let ticket = promoted(&idea, "move", false).await.expect("promoted");
    assert!(board.files(&idea).is_empty(), "moved to the ticket");
    board.write(&ticket, "later.md", "added on the ticket");
    // a socket some program left in the folder holds nothing to keep, and blocks nothing
    #[cfg(unix)]
    let _socket = std::os::unix::net::UnixListener::bind(board.root.join(&ticket).join("app.sock")).expect("socket");
    let session = database::session();
    assert!(delete_ticket(&session, &ticket).await.expect("deleted"));
    assert_eq!(board.files(&idea), ["docs/plan.md=nested", "later.md=added on the ticket", "notes.md=from idea"]);
    assert!(!board.root.join(&ticket).exists());
    assert!(labels(&idea).await.contains(&format!("3 files of {ticket} copied to this idea's workspace")));
}

async fn a_drop_copies_without_replacing(board: &Board) {
    let idea = board.idea("Drop", &[("notes.md", "from idea"), (".env", "a")]).await;
    let ticket = promoted(&idea, "move", false).await.expect("promoted");
    board.write(&idea, "notes.md", "idea newer");
    board.write(&ticket, "notes.md", "ticket edit");
    let session = database::session();
    // a refused Won't do (no reason) copies nothing
    assert!(update_ticket(&session, &ticket, &TicketUpdate::status("wont_do")).await.is_err());
    drop(session);
    assert_eq!(board.files(&idea), ["notes.md=idea newer"]);
    let session = database::session();
    set_status(&session, &ticket, "wont_do").await;
    let kept = [".env=a".to_string(), format!("notes-from-{ticket}.md=ticket edit"), "notes.md=idea newer".into()];
    assert_eq!(board.files(&idea), kept);
    assert_eq!(board.files(&ticket), [".env=a", "notes.md=ticket edit"], "a copy: the ticket keeps its own");
    // the same content is not copied again
    assert!(delete_ticket(&session, &ticket).await.expect("deleted"));
    assert_eq!(board.files(&idea), kept);
}

async fn a_delete_that_cannot_copy_is_refused(board: &Board) {
    let idea = board.idea("Blocked", &[("notes.md", "from idea")]).await;
    let ticket = promoted(&idea, "move", false).await.expect("promoted");
    // a plain file where the idea's folder has to go
    std::fs::write(board.root.join(&idea), "block").expect("blocker");
    let session = database::session();
    let refused = delete_ticket(&session, &ticket).await.expect_err("refused").to_string();
    let start = format!("{ticket} was not deleted: its files could not be copied to idea {idea} (");
    assert!(refused.starts_with(&start) && refused.contains(&idea), "{refused}");
    assert!(!refused.contains("os error"), "{refused}");
    drop(session);
    let session = database::session();
    assert!(get_ticket(&session, &ticket).await.expect("read").is_some());
    assert_eq!(board.files(&ticket), ["notes.md=from idea"]);
    assert_eq!(state(&idea).await, ("building".to_string(), Some(ticket.clone())));
    // Won't do still works; the activity says the files stayed on the ticket
    set_status(&session, &ticket, "wont_do").await;
    assert!(labels(&idea).await.iter().any(|l| l.starts_with(&format!("{ticket} was dropped, but its files"))));
    std::fs::remove_file(board.root.join(&idea)).expect("unblock");
    assert!(delete_ticket(&session, &ticket).await.expect("deleted"));
    assert_eq!(board.files(&idea), ["notes.md=from idea"]);
}

async fn only_moved_files_come_back(board: &Board) {
    let session = database::session();
    for (workspace, kept) in [("leave", "notes.md=x"), ("copy", "notes.md=x")] {
        let idea = board.idea(workspace, &[("notes.md", "x")]).await;
        let ticket = promoted(&idea, workspace, false).await.expect("promoted");
        board.write(&ticket, "only-ticket.md", "y");
        set_status(&session, &ticket, "wont_do").await;
        assert!(delete_ticket(&session, &ticket).await.expect("deleted"));
        assert_eq!(board.files(&idea), [kept], "{workspace}");
    }
    // a sub-ticket of a split is not the promoted ticket, even after its parent is gone
    let idea = board.idea("Split", &[("notes.md", "x")]).await;
    let subs = ["child".to_string()];
    let args = Promote { acknowledge_not_ready: true, workspace: "move", sub_tickets: &subs, ..Default::default() };
    let (_, parent, children) = promote(&session, &idea, &args).await.expect("split");
    let child = children[0].id.clone();
    board.write(&child, "child.md", "y");
    assert!(delete_ticket(&session, &parent.id).await.expect("deleted"));
    assert!(delete_ticket(&session, &child).await.expect("deleted"));
    assert_eq!(board.files(&idea), ["notes.md=x"]);
}

/// Files moved on from the promoted ticket to another one are still the idea's when that ticket is deleted.
async fn files_moved_to_another_ticket_stay_with_the_idea(board: &Board) {
    let session = database::session();
    let idea = board.idea("Moved on", &[("notes.md", "x")]).await;
    let ticket = promoted(&idea, "move", false).await.expect("promoted");
    let other = create_ticket(&session, &board.project, NewTicket::new("Elsewhere")).await.expect("ticket").id;
    move_to_ticket(&session, &ticket, &other, "move").await.expect("moved");
    assert!(delete_ticket(&session, &other).await.expect("deleted"));
    assert_eq!(board.files(&idea), ["notes.md=x"]);
}

async fn a_restore_links_again(board: &Board) {
    let session = database::session();
    let idea = board.idea("Restore", &[("notes.md", "x")]).await;
    let first = promoted(&idea, "move", false).await.expect("promoted");
    set_status(&session, &first, "wont_do").await;
    assert_eq!(state(&idea).await, ("exploring".to_string(), None));
    set_status(&session, &first, "backlog").await;
    assert_eq!(state(&idea).await, ("building".to_string(), Some(first.clone())));
    assert!(labels(&idea).await.contains(&format!("{first} was restored: building again")));

    // parked meanwhile: nothing is linked and the activity says why
    set_status(&session, &first, "wont_do").await;
    let until = (chrono::Utc::now() + chrono::Duration::days(60)).format("%Y-%m-%d").to_string();
    let park = MoveStage { park_until: Some(&until), ..Default::default() };
    move_stage(&session, &idea, "parked", &park).await.expect("parked");
    set_status(&session, &first, "backlog").await;
    assert_eq!(state(&idea).await, ("parked".to_string(), None));
    let why = format!("{first} was restored; not linked because the idea is parked");
    let said = format!("{why}. A copy of its files stays on this idea");
    assert!(labels(&idea).await.contains(&said), "{:?}", labels(&idea).await);
    move_stage(&session, &idea, "exploring", &MoveStage::default()).await.expect("unparked");
    let asked = promoted(&idea, "move", false).await.expect_err("asked");
    assert_eq!(asked, format!("{first} was already made from this idea. Create a second ticket anyway?"));

    // a dropped ticket can come back, so a second one is asked about, and nothing is made without a yes
    set_status(&session, &first, "wont_do").await;
    let asked = promoted(&idea, "move", false).await.expect_err("asked");
    assert_eq!(asked, format!("{first} can still be restored. Create a second ticket anyway?"));
    assert_eq!(state(&idea).await, ("exploring".to_string(), None));
    let second = promoted(&idea, "move", true).await.expect("second");
    set_status(&session, &first, "backlog").await;
    assert_eq!(state(&idea).await, ("building".to_string(), Some(second.clone())));
    let why = format!("{first} was restored; not linked because the idea became {second}");
    assert!(labels(&idea).await.iter().any(|label| label.starts_with(&why)));
    // the first ticket goes: the files are on the idea and still on the second ticket
    assert!(delete_ticket(&session, &first).await.expect("deleted"));
    assert_eq!(board.files(&idea), ["notes.md=x"]);
    assert_eq!(board.files(&second), ["notes.md=x"]);
    // with no earlier ticket left there is no question
    set_status(&session, &second, "wont_do").await;
    assert!(delete_ticket(&session, &second).await.expect("deleted"));
    promoted(&idea, "move", false).await.expect("no question");
}

async fn the_sweep_keeps_what_it_cannot_copy(board: &Board) {
    let session = database::session();
    let idea = board.idea("Sweep", &[("notes.md", "from idea")]).await;
    let ticket = promoted(&idea, "move", false).await.expect("promoted");
    std::fs::write(board.root.join(&idea), "block").expect("blocker");
    set_status(&session, &ticket, "wont_do").await;
    board.age(&ticket, 60);
    // the preview does not promise what the sweep will not do, and writes nothing
    let preview = sweep_expired(&session, true).await.expect("preview");
    assert!(!preview.iter().any(|r| r["ticket_id"] == ticket.as_str()), "{preview:?}");
    let removed = sweep_expired(&session, false).await.expect("sweep");
    assert!(!removed.iter().any(|r| r["ticket_id"] == ticket.as_str()), "{removed:?}");
    assert_eq!(board.files(&ticket), ["notes.md=from idea"]);
    std::fs::remove_file(board.root.join(&idea)).expect("unblock");
    let preview = sweep_expired(&session, true).await.expect("preview");
    assert!(preview.iter().any(|r| r["ticket_id"] == ticket.as_str()), "{preview:?}");
    assert!(board.files(&idea).is_empty(), "a preview copies nothing");
    let removed = sweep_expired(&session, false).await.expect("sweep");
    assert!(removed.iter().any(|r| r["ticket_id"] == ticket.as_str()), "{removed:?}");
    assert!(!board.root.join(&ticket).exists());
    assert_eq!(board.files(&idea), ["notes.md=from idea"]);
}

async fn an_archived_idea_counts_from_the_archive_day(board: &Board) {
    let session = database::session();
    let idea = board.idea("Archive", &[("notes.md", "old")]).await;
    board.age(&idea, 60);
    let archive = MoveStage { archive_reason: Some("not_now"), ..Default::default() };
    move_stage(&session, &idea, "archived", &archive).await.expect("archived");
    let archived = get_or_raise(&session, &idea).await.expect("idea").row.stage_changed_at.clone().expect("day");
    let day = |text: &str| kb_base::time::parse_iso(text).expect("time").utc();
    let shown = get_ticket_workspace(&session, &idea).await.expect("workspace").expect("idea");
    let expires = day(shown["expires_at"].as_str().expect("expires"));
    assert!((expires - day(&archived) - chrono::Duration::days(30)).num_seconds().abs() < 2);
    let removed = sweep_expired(&session, true).await.expect("sweep");
    assert!(!removed.iter().any(|r| r["ticket_id"] == idea.as_str()), "{removed:?}");
}
