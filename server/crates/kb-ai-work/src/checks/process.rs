//! Telling the process of a check from another one that was given the same id later, and finding what a command of a
//! check left behind.

use std::ffi::OsStr;

use sysinfo::{Pid, ProcessRefreshKind, ProcessesToUpdate, System, UpdateKind};

/// The variable every command of a check has in its environment, holding the id of its row; what it starts inherits
/// it, so it is found again when the shell that started it is gone.
pub const MARK: &str = "KANBAN_CHECK_ID";

/// How far apart, in seconds, two readings of one process's start may be: the system derives it from the time the
/// computer started, which a clock correction moves.
const SAME_START_S: i64 = 2;

/// When the process `pid` started, in seconds since 1970; `None` when there is no such process.
pub fn started_at(pid: u32) -> Option<i64> {
    let pid = Pid::from_u32(pid);
    let mut system = System::new();
    system.refresh_processes(ProcessesToUpdate::Some(&[pid]), true);
    system.process(pid).and_then(|p| i64::try_from(p.start_time()).ok())
}

/// Whether two readings of [`started_at`] are of the same start.
pub fn same_start(one: Option<i64>, other: Option<i64>) -> bool {
    matches!((one, other), (Some(one), Some(other)) if one.abs_diff(other) <= SAME_START_S.unsigned_abs())
}

/// Stops every process that carries the mark of the check row `id`. Reads the whole process table: call it off the
/// async threads.
pub fn kill_marked(id: &str) {
    let mut system = System::new();
    let kind = ProcessRefreshKind::nothing().with_environ(UpdateKind::Always);
    system.refresh_processes_specifics(ProcessesToUpdate::All, true, kind);
    let mark = format!("{MARK}={id}");
    for process in system.processes().values() {
        if process.environ().iter().any(|var| var == OsStr::new(&mark)) {
            process.kill();
        }
    }
}
