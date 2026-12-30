//! The reading behind the Log tab: pages, the endings and their counts, what stands around an entry, and marking a
//! change of Board AI as taken back.

mod common;

use kb_ai::audit::{self, Entry, Filters};
use kb_ai::audit_care::{self, From};
use kb_ai::audit_log::{self, Ending};
use kb_db::database;
use kb_db::entities::{ai_audit, ai_audit_state};
use kb_db::sea_orm::{ActiveValue::Set, EntityTrait};
use serde_json::{Map, Value, json};

fn detail(pairs: &[(&str, &str)]) -> Map<String, Value> {
    pairs.iter().map(|(k, v)| ((*k).to_string(), json!(v))).collect()
}

async fn write(project_id: &str, action: &str, result: &str, entry: Entry) -> ai_audit::Model {
    audit::record(project_id, action, result, entry).await.expect("record")
}

fn on(target: &str) -> Entry {
    Entry { target: Some(target.into()), ..Entry::default() }
}

fn seqs(rows: &[ai_audit::Model]) -> Vec<i64> {
    rows.iter().map(|r| i64::from(r.seq)).collect()
}

#[tokio::test]
async fn pages_and_counts_split_the_entries_by_how_they_ended() {
    let _lock = common::init().await;
    common::clear::<ai_audit::Entity>().await;
    common::clear::<ai_audit_state::Entity>().await;
    let (pid, _) = common::project().await;
    let (m, _) = common::team(&pid, "Dev team", common::TeamOpts::default()).await;
    let going = common::run(&pid, &m.id, None, "running", |r| r.number = Set(1)).await;
    let over = common::run(&pid, &m.id, None, "done", |r| r.number = Set(2)).await;
    let of = |run: &str| Entry { run_id: Some(run.into()), ..Entry::default() };
    write(&pid, "run_queued", "info", of(&over.id)).await; // 1 done
    write(&pid, "run_queued", "info", of(&going.id)).await; // 2 at work
    write(&pid, "run_failed", "error", of(&over.id)).await; // 3 failed
    write(&pid, "ask_person", "denied", on("KAN-1")).await; // 4 refused
    write(
        &pid,
        "board_ai_priority",
        "done",
        Entry { member_name: "Board AI".into(), detail: detail(&[("action_id", "a1")]), ..on("KAN-1") },
    )
    .await; // 5 undone below
    audit::mark_reverted(&pid, "board_ai_priority", "KAN-1", "a1", "An Nguyen").await.expect("mark");

    let session = database::session();
    let all = Filters::default();
    let (first, more) = audit_log::page(&session, &pid, &all, None, None, 2).await.expect("page");
    assert_eq!((seqs(&first), more), (vec![5, 4], true));
    let (next, more) = audit_log::page(&session, &pid, &all, None, Some(4), 3).await.expect("page");
    assert_eq!((seqs(&next), more), (vec![3, 2, 1], false));
    for (ending, seq) in
        [(Ending::Done, 1), (Ending::AtWork, 2), (Ending::Failed, 3), (Ending::Refused, 4), (Ending::Undone, 5)]
    {
        let (rows, _) = audit_log::page(&session, &pid, &all, Some(ending), None, 10).await.expect("page");
        assert_eq!(seqs(&rows), [seq], "{}", ending.word());
        assert_eq!(audit_log::describe(&session, &rows).await.expect("describe")[0]["ending"], json!(ending.word()));
        let counts = audit_log::counts(&pid, &all, Some(ending)).await.expect("counts");
        assert_eq!((counts["total"].clone(), counts[ending.word()].clone()), (json!(1), json!(1)));
    }
    assert_eq!(
        Value::Object(audit_log::counts(&pid, &all, None).await.expect("counts")),
        json!({"total": 5, "done": 1, "refused": 1, "failed": 1, "undone": 1, "at_work": 1})
    );
    let ticket = Filters { target: Some("KAN-1".into()), ..Filters::default() };
    let (rows, _) = audit_log::page(&session, &pid, &ticket, None, None, 10).await.expect("page");
    assert_eq!(seqs(&rows), [5, 4]);
    let board = Filters { board_ai: true, ..Filters::default() };
    let (rows, _) = audit_log::page(&session, &pid, &board, None, None, 10).await.expect("page");
    assert_eq!(seqs(&rows), [5]);
    let verdict = audit_care::verify(&session, From::Baseline).await.expect("chain");
    assert_eq!(verdict.broken, None, "marking keeps the chain");
}

#[tokio::test]
async fn around_an_entry_stand_its_neighbours_of_the_same_ticket_run_or_round() {
    let _lock = common::init().await;
    common::clear::<ai_audit::Entity>().await;
    common::clear::<ai_audit_state::Entity>().await;
    let (pid, _) = common::project().await;
    let round = |target: &str| Entry { detail: detail(&[("round_id", "r1")]), ..on(target) };
    for n in 1..=4 {
        write(&pid, "ask_person", "info", on("KAN-1")).await;
        write(&pid, "ask_person", "info", on(&format!("KAN-9{n}"))).await;
    }
    let other = write(&pid, "board_ai_tag", "done", round("KAN-5")).await; // 9
    write(&pid, "board_ai_tag", "done", round("KAN-6")).await; // 10
    let alone = write(&pid, "project_paused", "info", Entry::default()).await;

    let session = database::session();
    let entry = ai_audit::Entity::find_by_id(entries_id(&pid, 5).await).one(&session).await.expect("get");
    let near = audit_log::around(&session, &entry.expect("entry")).await.expect("around");
    assert_eq!(seqs(&near), [1, 3, 7], "two before, the ones after, oldest first");
    assert_eq!(seqs(&audit_log::around(&session, &other).await.expect("around")), [10]);
    assert!(audit_log::around(&session, &alone).await.expect("around").is_empty());
}

async fn entries_id(project_id: &str, seq: i64) -> String {
    let session = database::session();
    let (rows, _) =
        audit_log::page(&session, project_id, &Filters::default(), None, Some(seq + 1), 1).await.expect("page");
    rows[0].id.clone()
}

/// The page is first looked for in the newest numbers of the whole log: a project whose entries are older than
/// thousands of another's still gets them all.
#[tokio::test]
async fn a_project_behind_a_long_log_of_another_still_reads_its_own() {
    let _lock = common::init().await;
    common::clear::<ai_audit::Entity>().await;
    common::clear::<ai_audit_state::Entity>().await;
    let (small, _) = common::project().await;
    let (long, _) = common::project().await;
    write(&small, "ask_person", "info", on("KAN-1")).await;
    write(&small, "ask_person", "info", on("KAN-2")).await;
    let session = database::session();
    for chunk in (3..=2_200).collect::<Vec<i32>>().chunks(500) {
        let rows = chunk.iter().map(|&seq| ai_audit::ActiveModel {
            id: Set(format!("aud_long{seq}")),
            seq: Set(seq),
            project_id: Set(long.clone()),
            action: Set("ask_person".into()),
            ..ai_audit::new()
        });
        ai_audit::Entity::insert_many(rows).exec(&session).await.expect("insert");
    }
    session.commit().await.expect("commit");

    let (rows, more) = audit_log::page(&session, &small, &Filters::default(), None, None, 1).await.expect("page");
    assert_eq!((seqs(&rows), more), (vec![2], true));
    let (rows, more) = audit_log::page(&session, &small, &Filters::default(), None, Some(2), 5).await.expect("page");
    assert_eq!((seqs(&rows), more), (vec![1], false));
    let (rows, more) = audit_log::page(&session, &long, &Filters::default(), None, None, 2).await.expect("page");
    assert_eq!((seqs(&rows), more), (vec![2_200, 2_199], true));
}
