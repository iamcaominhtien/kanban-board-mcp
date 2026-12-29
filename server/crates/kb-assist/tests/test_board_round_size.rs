//! How long a look takes on a big board (gh-535): 2,000 tickets, under a second in a release build.

mod common;

use std::time::{Duration, Instant};

use kb_assist::assistant::round;
use kb_db::database;
use kb_db::entities::{board_round, ticket};
use kb_db::sea_orm::ActiveValue::Set;
use kb_db::sea_orm::{ActiveModelTrait, ColumnTrait, EntityTrait, QueryFilter};

#[tokio::test]
async fn a_look_over_2000_tickets_takes_under_a_second() {
    let _guard = common::init().await;
    let (pid, _team) = common::board().await;
    let session = database::session();
    for n in 0..2000 {
        let mut row = ticket::new();
        row.id = Set(format!("BIG-{n}"));
        row.project_id = Set(pid.clone());
        row.title = Set(format!("Ticket {n}"));
        row.status = Set(["todo", "in-progress", "review", "done"][n % 4].to_string());
        row.priority = Set(["low", "medium", "high", "critical"][n / 4 % 4].to_string());
        row.insert(&session).await.expect("a ticket");
    }
    session.commit().await.expect("commit");

    let started = Instant::now();
    round::tick().await.expect("the look");
    let took = started.elapsed();

    let rounds = board_round::Entity::find().filter(board_round::Column::ProjectId.eq(&pid));
    let looks = rounds.all(&database::session()).await.expect("rounds");
    assert_eq!(looks.len(), 1, "{looks:?}");
    assert!(looks[0].found >= 500, "{looks:?}");
    println!("a look over 2000 tickets: {took:?}, {} findings", looks[0].found);
    // an unoptimized build is several times slower than what ships
    let limit = if cfg!(debug_assertions) { Duration::from_secs(15) } else { Duration::from_secs(1) };
    assert!(took < limit, "{took:?}");
}
