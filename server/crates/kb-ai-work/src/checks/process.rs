//! Telling the process of a check from another one that was given the same id later.

use sysinfo::{Pid, ProcessesToUpdate, System};

/// When the process `pid` started, in seconds since 1970; `None` when there is no such process.
pub fn started_at(pid: u32) -> Option<i64> {
    let pid = Pid::from_u32(pid);
    let mut system = System::new();
    system.refresh_processes(ProcessesToUpdate::Some(&[pid]), true);
    system.process(pid).and_then(|p| i64::try_from(p.start_time()).ok())
}
