//! The two state tables of a release (issue #494), one pure function each. Every route, every hook and the driver go
//! through them, so a move that is not in a table cannot happen.

/// Why a move is refused, as a sentence for a person.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Refusal(pub String);

fn refuse<T>(text: impl Into<String>) -> Result<T, Refusal> {
    Err(Refusal(text.into()))
}

macro_rules! named_states {
    ($(#[$doc:meta])* $name:ident { $($(#[$vdoc:meta])* $variant:ident => $text:literal),+ $(,)? }) => {
        $(#[$doc])*
        #[derive(Debug, Clone, Copy, PartialEq, Eq)]
        pub enum $name { $($(#[$vdoc])* $variant),+ }

        impl $name {
            /// Every state, in the order of the table.
            pub const ALL: &[$name] = &[$($name::$variant),+];

            /// The word the table of the database keeps.
            pub fn name(self) -> &'static str {
                match self { $($name::$variant => $text),+ }
            }

            /// The state of a stored word, `None` for one no version of the board wrote.
            pub fn parse(text: &str) -> Option<Self> {
                Self::ALL.iter().copied().find(|state| state.name() == text)
            }
        }
    };
}

named_states! {
    /// How far a release is.
    ReleaseState {
        /// Planned; nothing was made in git.
        Draft => "draft",
        /// Approved: its tickets join as they get ready.
        Running => "running",
        /// Nothing joins until it goes on.
        Paused => "paused",
        /// Every ticket is in or moved out, and at least one is in.
        Ready => "ready",
        /// Its pull request is open.
        HandedOver => "handed_over",
        /// It is in the base branch.
        Released => "released",
        /// A person closed it; its branch stays.
        Closed => "closed",
    }
}

named_states! {
    /// How far a ticket is in its release.
    TicketState {
        /// No run has started on it, or the board closed under the last one.
        Waiting => "waiting",
        /// The team is at it, or it was sent back.
        AtWork => "at_work",
        /// Its run ended well; the board looks whether it can join.
        Checking => "checking",
        /// Its code is on the release branch.
        In => "in",
        /// It needs a person.
        SetAside => "set_aside",
        /// It is not part of the release any more.
        MovedOut => "moved_out",
    }
}

/// What happens to a release.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ReleaseEvent {
    /// A person approves it, for the first time or after a changed goal.
    Approve,
    /// A person pauses it.
    Pause,
    /// Its goal was changed.
    GoalChanged,
    /// A team of one of its tickets is gone, or cannot work.
    TeamGone,
    /// The board cannot go on: a command of the checks does not exist, or the branch lost what joined.
    CouldNotRun,
    /// A person stops it, the runs of its tickets too.
    Stop,
    /// Every ticket was moved out.
    NothingLeft,
    /// A person lets it go on.
    GoOn,
    /// Every ticket is in or moved out, and at least one is in.
    AllIn,
    /// A ticket is added, or a moved-out one is tried again.
    TicketAdded,
    /// Go, with a pull request.
    GoPullRequest,
    /// Go, a merge on this computer.
    GoLocal,
    /// Its pull request was merged.
    PullRequestMerged,
    /// Its pull request was closed without a merge.
    PullRequestClosed,
    /// A person closes it.
    Close,
}

impl ReleaseEvent {
    /// Every event, for the table test and for the driver.
    pub const ALL: &[ReleaseEvent] = &[
        Self::Approve,
        Self::Pause,
        Self::GoalChanged,
        Self::TeamGone,
        Self::CouldNotRun,
        Self::Stop,
        Self::NothingLeft,
        Self::GoOn,
        Self::AllIn,
        Self::TicketAdded,
        Self::GoPullRequest,
        Self::GoLocal,
        Self::PullRequestMerged,
        Self::PullRequestClosed,
        Self::Close,
    ];
}

/// The state of a release after `event`.
///
/// # Errors
/// The table has no such move; the text says why, in one sentence.
pub fn next_release(state: ReleaseState, event: ReleaseEvent) -> Result<ReleaseState, Refusal> {
    use ReleaseEvent as E;
    use ReleaseState as S;
    match (state, event) {
        (S::Draft | S::Paused, E::Approve) | (S::Paused, E::GoOn) | (S::Ready | S::HandedOver, E::TicketAdded) => {
            Ok(S::Running)
        }
        (S::Running, E::Pause | E::GoalChanged | E::TeamGone | E::CouldNotRun | E::Stop | E::NothingLeft) => {
            Ok(S::Paused)
        }
        (S::Running, E::AllIn) | (S::HandedOver, E::PullRequestClosed) => Ok(S::Ready),
        (S::Ready, E::GoPullRequest) => Ok(S::HandedOver),
        (S::Ready, E::GoLocal) | (S::HandedOver, E::PullRequestMerged) => Ok(S::Released),
        (S::Draft | S::Running | S::Paused | S::Ready | S::HandedOver, E::Close) => Ok(S::Closed),
        (S::Released, _) => refuse("This release is released already. Make a new one for what comes next."),
        (S::Closed, _) => refuse("This release is closed. Make a new one."),
        (S::Draft, _) => refuse("This release is a draft. Approve it first."),
        (S::Running, E::Approve | E::GoOn) => refuse("This release is running already."),
        (S::Paused, E::Pause | E::Stop) => refuse("This release is paused already."),
        (S::Ready, E::Approve | E::GoOn | E::Pause | E::Stop) => {
            refuse("Every ticket of this release is in or moved out. There is nothing to go on with.")
        }
        (S::HandedOver, E::Approve | E::GoOn | E::Pause | E::Stop | E::GoPullRequest | E::GoLocal) => {
            refuse("This release is handed over already.")
        }
        (S::Running | S::Paused, E::GoPullRequest | E::GoLocal) => {
            refuse("Not every ticket of this release is in or moved out yet.")
        }
        _ => refuse(format!("That does not happen to a release that is {}.", state.name().replace('_', " "))),
    }
}

/// The most work attempts a ticket gets by itself: the first and two returns.
pub const MOST_ATTEMPTS: i32 = 3;

/// How far a ticket is and how many work attempts it has had.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Place {
    /// How far the ticket is.
    pub state: TicketState,
    /// The work attempts so far, the one that runs included.
    pub attempts: i32,
}

/// What happens to a ticket in its release.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TicketEvent {
    /// A run starts on it.
    RunStarted,
    /// Its run asks a question or hits the usage limit.
    RunRests,
    /// Its run ended well.
    RunEndedWell,
    /// Its run failed or was blocked.
    RunFailed,
    /// The board closed under its run, or the release was stopped.
    RunInterrupted,
    /// A person cancelled its run.
    RunCancelled,
    /// Its code is on the release branch now.
    Joined,
    /// It could not join: something is missing, or the two branches change the same lines.
    SentBack,
    /// It did not say what it does differently, though it was asked: no other try.
    SaidNothing,
    /// A person tries it once more, or adds it again.
    TryAgain,
    /// A person gives it one single try more, also after it was moved out.
    TryOnce,
    /// A person takes back that it was moved out: it needs a person again.
    PutBack,
    /// A person moves it out, or leaves it.
    MoveOut,
    /// It joined because a person accepted it.
    Accepted,
}

impl TicketEvent {
    /// Every event, for the table test and for the driver.
    pub const ALL: &[TicketEvent] = &[
        Self::RunStarted,
        Self::RunRests,
        Self::RunEndedWell,
        Self::RunFailed,
        Self::RunInterrupted,
        Self::RunCancelled,
        Self::Joined,
        Self::SentBack,
        Self::SaidNothing,
        Self::TryAgain,
        Self::TryOnce,
        Self::PutBack,
        Self::MoveOut,
        Self::Accepted,
    ];
}

/// The place of a ticket after `event`. A try that fails gives the next one until the third; one that a person asked
/// for after that is a single try.
///
/// `MoveOut` of a ticket at work is refused here; the caller sends it only for one that has no run (its team is not
/// at it), as [`move_out_idle`].
///
/// # Errors
/// The table has no such move; the text says why, in one sentence.
pub fn next_ticket(place: Place, event: TicketEvent) -> Result<Place, Refusal> {
    use TicketEvent as E;
    use TicketState as S;
    let Place { state, attempts } = place;
    let to = |state| Ok(Place { state, attempts });
    match (state, event) {
        (S::Waiting, E::RunStarted) => Ok(Place { state: S::AtWork, attempts: attempts.max(1) }),
        // sent back before, or a person sent the team to work on it once more: the same try goes on
        (S::AtWork | S::Checking, E::RunStarted) | (S::AtWork, E::RunRests) => to(S::AtWork),
        (S::AtWork, E::RunEndedWell) => to(S::Checking),
        (S::AtWork, E::RunFailed) | (S::Checking, E::SentBack) => {
            if attempts < MOST_ATTEMPTS {
                Ok(Place { state: S::AtWork, attempts: attempts + 1 })
            } else {
                to(S::SetAside)
            }
        }
        (S::AtWork, E::RunInterrupted) => to(S::Waiting),
        (S::AtWork, E::RunCancelled | E::SaidNothing) | (S::MovedOut, E::PutBack) => to(S::SetAside),
        (S::AtWork, E::MoveOut) => refuse("Stop the run first"),
        (S::Waiting | S::Checking | S::SetAside, E::MoveOut) => to(S::MovedOut),
        (S::MovedOut, E::TryAgain) => Ok(Place { state: S::Waiting, attempts: 0 }),
        (S::SetAside, E::TryAgain | E::TryOnce) => {
            Ok(Place { state: S::AtWork, attempts: attempts.max(MOST_ATTEMPTS) + 1 })
        }
        (S::MovedOut, E::TryOnce) => Ok(Place { state: S::Waiting, attempts: attempts.max(MOST_ATTEMPTS) + 1 }),
        (S::Checking, E::Joined) | (S::SetAside | S::Checking, E::Accepted) => to(S::In),
        (S::In, _) => refuse("It is in the release already. For what is still wrong with it, make a new ticket."),
        (S::MovedOut, _) => refuse("It was moved out of the release. Add it again first."),
        (S::Waiting | S::AtWork | S::Checking, E::TryAgain | E::TryOnce) => refuse("It is in this release already."),
        (S::Waiting, E::Joined | E::SentBack | E::Accepted) => refuse("Its team has not worked on it yet."),
        (S::AtWork, E::Joined | E::SentBack | E::Accepted) => {
            refuse("Its team has to work on it first. It joins when a run on it has ended well.")
        }
        (S::SetAside, E::Joined | E::SentBack) => refuse("It is set aside. Try it once more, or accept it anyway."),
        _ => refuse(format!("That does not happen to a ticket that is {}.", state.name().replace('_', " "))),
    }
}

/// Moves out a ticket that was sent back and has no run: there is nothing to stop.
pub fn move_out_idle(place: Place) -> Place {
    Place { state: TicketState::MovedOut, ..place }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_release_moves_only_as_its_table_says() {
        use ReleaseEvent as E;
        use ReleaseState as S;
        let table = [
            (S::Draft, E::Approve, S::Running),
            (S::Running, E::Pause, S::Paused),
            (S::Running, E::GoalChanged, S::Paused),
            (S::Running, E::TeamGone, S::Paused),
            (S::Running, E::CouldNotRun, S::Paused),
            (S::Running, E::Stop, S::Paused),
            (S::Running, E::NothingLeft, S::Paused),
            (S::Paused, E::GoOn, S::Running),
            (S::Paused, E::Approve, S::Running),
            (S::Running, E::AllIn, S::Ready),
            (S::Ready, E::TicketAdded, S::Running),
            (S::Ready, E::GoPullRequest, S::HandedOver),
            (S::Ready, E::GoLocal, S::Released),
            (S::HandedOver, E::PullRequestMerged, S::Released),
            (S::HandedOver, E::PullRequestClosed, S::Ready),
            (S::HandedOver, E::TicketAdded, S::Running),
            (S::Draft, E::Close, S::Closed),
            (S::Running, E::Close, S::Closed),
            (S::Paused, E::Close, S::Closed),
            (S::Ready, E::Close, S::Closed),
            (S::HandedOver, E::Close, S::Closed),
        ];
        for state in S::ALL {
            for event in E::ALL {
                let row = table.iter().find(|(from, by, _)| from == state && by == event);
                match (row, next_release(*state, *event)) {
                    (Some((_, _, to)), got) => assert_eq!(got, Ok(*to), "{state:?} {event:?}"),
                    (None, Err(Refusal(why))) => assert!(why.ends_with('.'), "{state:?} {event:?}: {why}"),
                    (None, Ok(to)) => panic!("{state:?} {event:?} is in no table and gave {to:?}"),
                }
            }
        }
    }

    #[test]
    fn a_ticket_moves_only_as_its_table_says() {
        use TicketEvent as E;
        use TicketState as S;
        // state and attempts before, the event, state and attempts after
        let table = [
            ((S::Waiting, 0), E::RunStarted, (S::AtWork, 1)),
            ((S::Waiting, 2), E::RunStarted, (S::AtWork, 2)),
            ((S::AtWork, 2), E::RunStarted, (S::AtWork, 2)),
            ((S::Checking, 2), E::RunStarted, (S::AtWork, 2)),
            ((S::AtWork, 1), E::RunRests, (S::AtWork, 1)),
            ((S::AtWork, 1), E::RunEndedWell, (S::Checking, 1)),
            ((S::AtWork, 1), E::RunFailed, (S::AtWork, 2)),
            ((S::AtWork, 2), E::RunFailed, (S::AtWork, 3)),
            ((S::AtWork, 3), E::RunFailed, (S::SetAside, 3)),
            ((S::AtWork, 4), E::RunFailed, (S::SetAside, 4)),
            ((S::AtWork, 2), E::RunInterrupted, (S::Waiting, 2)),
            ((S::AtWork, 2), E::RunCancelled, (S::SetAside, 2)),
            ((S::Waiting, 0), E::MoveOut, (S::MovedOut, 0)),
            ((S::Checking, 1), E::MoveOut, (S::MovedOut, 1)),
            ((S::SetAside, 3), E::MoveOut, (S::MovedOut, 3)),
            ((S::MovedOut, 3), E::TryAgain, (S::Waiting, 0)),
            ((S::Checking, 1), E::Joined, (S::In, 1)),
            ((S::Checking, 1), E::SentBack, (S::AtWork, 2)),
            ((S::Checking, 2), E::SentBack, (S::AtWork, 3)),
            ((S::Checking, 3), E::SentBack, (S::SetAside, 3)),
            ((S::SetAside, 3), E::TryAgain, (S::AtWork, 4)),
            ((S::SetAside, 1), E::TryAgain, (S::AtWork, 4)),
            ((S::AtWork, 2), E::SaidNothing, (S::SetAside, 2)),
            ((S::SetAside, 2), E::TryOnce, (S::AtWork, 4)),
            ((S::SetAside, 4), E::TryOnce, (S::AtWork, 5)),
            ((S::MovedOut, 3), E::TryOnce, (S::Waiting, 4)),
            ((S::Waiting, 4), E::RunStarted, (S::AtWork, 4)),
            ((S::MovedOut, 3), E::PutBack, (S::SetAside, 3)),
            ((S::SetAside, 3), E::Accepted, (S::In, 3)),
            ((S::Checking, 1), E::Accepted, (S::In, 1)),
        ];
        for ((state, attempts), event, (to, after)) in table {
            let got = next_ticket(Place { state, attempts }, event);
            assert_eq!(got, Ok(Place { state: to, attempts: after }), "{state:?} {attempts} {event:?}");
        }
        for state in S::ALL {
            for event in E::ALL {
                if table.iter().any(|((from, _), by, _)| from == state && by == event) {
                    continue;
                }
                let Err(Refusal(why)) = next_ticket(Place { state: *state, attempts: 1 }, *event) else {
                    panic!("{state:?} {event:?} is in no table and was not refused");
                };
                assert!(!why.is_empty(), "{state:?} {event:?}");
            }
        }
        let stop = next_ticket(Place { state: S::AtWork, attempts: 1 }, E::MoveOut);
        assert_eq!(stop, Err(Refusal("Stop the run first".into())));
    }

    #[test]
    fn the_words_of_the_database_are_read_back() {
        for state in ReleaseState::ALL {
            assert_eq!(ReleaseState::parse(state.name()), Some(*state));
        }
        for state in TicketState::ALL {
            assert_eq!(TicketState::parse(state.name()), Some(*state));
        }
        assert_eq!((ReleaseState::parse("gone"), TicketState::parse("")), (None, None));
    }
}
