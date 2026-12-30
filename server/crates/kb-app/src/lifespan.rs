//! What runs for the app's lifetime: the database, the loops that follow it, and (as the areas are ported) the
//! background work of each area, started and stopped in the order the Python app used.

use std::time::Duration;

use tokio::task::JoinHandle;

use kb_db::database::{self, DatabaseError};

/// The background tasks to stop at shutdown.
pub struct Running {
    follow: JoinHandle<()>,
    sweeper: JoinHandle<()>,
    db_watcher: JoinHandle<()>,
    rescans: JoinHandle<()>,
    docs_convert: JoinHandle<()>,
    idea_digests: JoinHandle<()>,
    board_rounds: JoinHandle<()>,
    log_care: JoinHandle<()>,
}

/// Bring the database up and start the background work.
pub async fn startup() -> Result<Running, DatabaseError> {
    crate::hooks::install();
    database::setup().await?;
    database::init_db_or_wait().await?;
    check_test_clock().await;
    let follow = tokio::spawn(database::follow_settings(Duration::from_secs(2)));
    tracing::info!(target: "kanban.http", "Server started (version {})", kb_base::version::APP_VERSION);
    let sweeper = tokio::spawn(kb_board::workspace::sweep_loop());
    let db_watcher =
        tokio::spawn(database::watch_database(None, Duration::from_millis(400), Duration::from_millis(150)));
    // the AI runs: recover what the last start left and start the scheduler (or, with KANBAN_RUNNER=process, the
    // runner process, which does both)
    kb_ai_run::runs::start_scheduler().await.map_err(DatabaseError::from)?;
    // (as in `main.py`, a failure of either stops the start)
    kb_assist::docs_ai::jobs::recover().await.map_err(DatabaseError::from)?;
    kb_assist::assistant::chat::recover().await.map_err(DatabaseError::from)?;
    kb_assist::assistant::round::recover().await.map_err(DatabaseError::from)?;
    kb_ai_run::schedules::start_scheduler();
    kb_notify::start();
    // what the last run of the board left checking is stopped and marked as cancelled
    kb_ai_work::checks::recover().await.map_err(DatabaseError::from)?;
    kb_ai_work::releases::start();
    kb_ai_work::releases::morning::start();
    kb_ai_run::driver::start();
    kb_ai_work::github::start();
    let rescans = tokio::spawn(rescan_loop());
    let docs_convert = tokio::spawn(docs_convert_loop());
    let idea_digests = tokio::spawn(kb_assist::assistant::idea_digest::digest_loop());
    let board_rounds = tokio::spawn(kb_assist::assistant::round::round_loop());
    let log_care = tokio::spawn(kb_ai_run::log_care::care_loop());
    Ok(Running { follow, sweeper, db_watcher, rescans, docs_convert, idea_digests, board_rounds, log_care })
}

/// Refuses a test's clock on a board whose workspace folder the test did not name, before anything goes by it.
async fn check_test_clock() {
    if let Err(err) = kb_board::workspace::check_test_clock(&database::session()).await {
        tracing::error!(target: "kanban.http", "The workspace settings could not be read: {err}");
        #[cfg(debug_assertions)]
        kb_base::time::refuse_clock("the workspace folder in use is not known");
    }
}

/// `check_test_clock` at once and then every second in the task it returns, for the stdio MCP server: it runs also when
/// no server does that would tell it (the runner always has one).
pub(crate) async fn follow_test_clock() -> JoinHandle<()> {
    check_test_clock().await;
    tokio::spawn(async {
        while kb_base::time::clock_is_set() {
            tokio::time::sleep(Duration::from_secs(1)).await;
            // a look that fails (the database is away for a moment) is made again
            let _ = kb_board::workspace::check_test_clock(&database::session()).await;
        }
    })
}

// Neither this loop nor the rescan below waits for a time, so a test's clock does not wake them (`time::nap`)
const DOCS_CONVERT_EVERY: Duration = Duration::from_secs(5 * 60);

/// Convert the Docs pages still in Markdown to the rich format: at start, then now and then (a database switched to,
/// copied in or written by an older app can bring new ones).
async fn docs_convert_loop() {
    loop {
        let session = database::session();
        match kb_docs::docs_convert::run(&session).await {
            Ok(report) if report.done + report.failed > 0 => {
                tracing::info!(
                    target: "kanban.http",
                    "Docs pages converted to the rich format: {} done, {} could not be converted",
                    report.done,
                    report.failed
                );
                kb_base::events::publish("invalidate", &[]).await;
            }
            Ok(_) => {}
            Err(err) => tracing::error!(target: "kanban.http", "Converting Docs pages failed: {err:?}"),
        }
        tokio::time::sleep(DOCS_CONVERT_EVERY).await;
    }
}

const RESCAN_EVERY: Duration = Duration::from_secs(30 * 60);

/// Scan a project's repository again when its CI or packages changed; a person still applies it.
async fn rescan_loop() {
    loop {
        tokio::time::sleep(RESCAN_EVERY).await;
        // a scan that fails waits for the next round
        if let Err(err) = kb_ai_scan::sweep(database::session).await {
            tracing::error!(target: "kanban.http", "The repository rescan failed: {err}");
        }
    }
}

/// Stop the background work, in the reverse order of `startup`.
pub async fn shutdown(running: Running) {
    // first what starts work, then what works
    kb_ai_run::driver::shutdown().await;
    kb_ai_work::checks::shutdown().await;
    kb_ai_work::releases::shutdown().await;
    kb_ai_work::github::stop().await;
    running.rescans.abort();
    running.docs_convert.abort();
    running.idea_digests.abort();
    running.board_rounds.abort();
    running.log_care.abort();
    kb_notify::stop().await;
    // No CLI process outlives the board: cancel the AI runs and kill their process trees
    kb_ai_run::schedules::stop_scheduler().await;
    kb_ai_run::runs::stop_scheduler().await;
    kb_ai_run::signin::stop_all().await;
    // what the last tick and the cancelled runs told is still queued, and the loop that writes it has stopped
    if let Err(err) = kb_notify::flush_pending().await {
        tracing::error!(target: "kanban.http", "The last notifications were not written: {err}");
    }
    running.sweeper.abort();
    running.db_watcher.abort();
    running.follow.abort();
    let _ = running.sweeper.await;
    let _ = running.db_watcher.await;
    let _ = running.follow.await;
}

/// Resolves when the process is asked to stop (Ctrl-C, or SIGTERM from the desktop app).
pub async fn stop_signal() {
    let ctrl_c = async {
        let _ = tokio::signal::ctrl_c().await;
    };
    #[cfg(unix)]
    let terminate = async {
        match tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate()) {
            Ok(mut signal) => {
                signal.recv().await;
            }
            Err(_) => std::future::pending::<()>().await,
        }
    };
    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();
    tokio::select! {
        () = ctrl_c => {}
        () = terminate => {}
    }
}

/// The runner process (`kanban-server --runner`, `runner/main.py`): the hooks between the areas and the database
/// pool as in the server, then the runner itself; it never brings the database up to date (the API did before it
/// started the runner). Returns the exit code of the process.
pub async fn runner() -> i32 {
    crate::hooks::install();
    if let Err(err) = database::setup().await {
        tracing::error!(target: "kanban.runner", "The AI runner cannot open the database: {err}");
        return 1;
    }
    kb_ai_run::runner::main().await
}
