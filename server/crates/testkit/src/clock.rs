//! The clock of a server under test: the file its `KANBAN_TEST_CLOCK` names, whose whole seconds the server (and its
//! runner process) add to the real time.

use std::path::{Path, PathBuf};

/// The clock of one server. Each server has its own file, so moving one does not move another.
pub struct Clock {
    file: PathBuf,
}

impl Clock {
    /// The clock kept in `file`; nothing is written until it moves.
    pub(crate) fn new(file: PathBuf) -> Clock {
        Clock { file }
    }

    /// The file the server reads.
    pub fn path(&self) -> &Path {
        &self.file
    }

    /// The seconds added to the real time now.
    pub fn seconds(&self) -> i64 {
        std::fs::read_to_string(&self.file).ok().and_then(|t| t.trim().parse().ok()).unwrap_or(0)
    }

    /// Adds `hours` to the clock (a negative number takes it back). Two calls add up.
    pub fn forward(&self, hours: i64) {
        self.set_seconds(self.seconds() + hours * 3600);
    }

    /// Makes the server's time `seconds` ahead of the real one.
    pub fn set_seconds(&self, seconds: i64) {
        // written beside the file and moved over it, so the server never reads half a number
        let next = self.file.with_extension("next");
        std::fs::write(&next, seconds.to_string()).expect("write the test clock");
        std::fs::rename(&next, &self.file).expect("move the test clock into place");
    }
}
