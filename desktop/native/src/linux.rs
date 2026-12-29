//! X11, and Wayland through XWayland: window types and states of the window manager (EWMH), no private call.
//!
//! KDE Plasma draws its wallpaper and its icons in one opaque window for each display (class `plasmashell`, type
//! `DESKTOP`). Nothing fits between the two, so a window under the icons is asked for but the one above them is given.

use std::cell::RefCell;
use std::time::Duration;

use x11rb::connection::Connection;
use x11rb::protocol::xproto::{
    Atom, AtomEnum, ClientMessageEvent, ConfigureWindowAux, ConnectionExt as _, EventMask,
    PropMode, StackMode, Window,
};
use x11rb::rust_connection::RustConnection;
use x11rb::wrapper::ConnectionExt as _;

use crate::geometry::Area;
use crate::{Answer, Attached, DesktopMouse, LockCall, LockWay, Place, Signs};

x11rb::atom_manager! {
    Atoms: AtomsCookie {
        _NET_CLIENT_LIST_STACKING,
        _NET_CURRENT_DESKTOP,
        _NET_FRAME_EXTENTS,
        _NET_RESTACK_WINDOW,
        _NET_WM_DESKTOP,
        _NET_WM_STATE,
        _NET_WM_STATE_BELOW,
        _NET_WM_STATE_FULLSCREEN,
        _NET_WM_STATE_HIDDEN,
        _NET_WM_STATE_SKIP_PAGER,
        _NET_WM_STATE_SKIP_TASKBAR,
        _NET_WM_STATE_STICKY,
        _NET_WM_WINDOW_TYPE,
        _NET_WM_WINDOW_TYPE_DESKTOP,
        _MOTIF_WM_HINTS,
    }
}

/// `_NET_WM_DESKTOP` of a window that is on every workspace.
const EVERY_DESKTOP: u32 = 0xFFFF_FFFF;

struct Screen {
    connection: RustConnection,
    root: Window,
    atoms: Atoms,
}

thread_local! {
    static SCREEN: RefCell<Option<Screen>> = const { RefCell::new(None) };
}

/// Turns any X11 error into a sentence.
fn said(error: impl std::fmt::Display) -> String {
    format!("the display server said: {error}")
}

impl Screen {
    fn open() -> Answer<Self> {
        let (connection, number) = x11rb::connect(None).map_err(said)?;
        let root = connection.setup().roots[number].root;
        let atoms = Atoms::new(&connection)
            .map_err(said)?
            .reply()
            .map_err(said)?;
        Ok(Self {
            connection,
            root,
            atoms,
        })
    }

    /// Returns the 32-bit numbers of a property, none when the window does not have it.
    fn numbers(&self, window: Window, property: Atom) -> Answer<Vec<u32>> {
        let reply = self
            .connection
            .get_property(false, window, property, AtomEnum::ANY, 0, 4096)
            .map_err(said)?
            .reply()
            .map_err(said)?;
        Ok(reply.value32().map(Iterator::collect).unwrap_or_default())
    }

    fn is_plasma(&self, window: Window) -> bool {
        self.connection
            .get_property(false, window, AtomEnum::WM_CLASS, AtomEnum::STRING, 0, 64)
            .ok()
            .and_then(|cookie| cookie.reply().ok())
            .is_some_and(|reply| {
                reply
                    .value
                    .split(|byte| *byte == 0)
                    .any(|name| name == b"plasmashell")
            })
    }

    fn is_desktop(&self, window: Window) -> bool {
        self.numbers(window, self.atoms._NET_WM_WINDOW_TYPE)
            .is_ok_and(|types| types.contains(&self.atoms._NET_WM_WINDOW_TYPE_DESKTOP))
    }

    /// Returns the managed windows from the lowest to the highest.
    fn stack(&self) -> Answer<Vec<Window>> {
        self.numbers(self.root, self.atoms._NET_CLIENT_LIST_STACKING)
    }

    /// Returns the window's place on the screen, or `None` when it closed meanwhile or cannot be seen (minimised, or on
    /// another workspace).
    fn seen(&self, window: Window, workspace: Option<u32>) -> Option<Area> {
        let states = self.numbers(window, self.atoms._NET_WM_STATE).ok()?;
        if states.contains(&self.atoms._NET_WM_STATE_HIDDEN) {
            return None;
        }
        let on = self
            .numbers(window, self.atoms._NET_WM_DESKTOP)
            .ok()?
            .first()
            .copied();
        if let (Some(on), Some(workspace)) = (on, workspace) {
            if on != EVERY_DESKTOP && on != workspace {
                return None;
            }
        }
        let size = self.connection.get_geometry(window).ok()?.reply().ok()?;
        let at = self
            .connection
            .translate_coordinates(window, self.root, 0, 0)
            .ok()?
            .reply()
            .ok()?;
        // the title bar and the borders the window manager draws around it
        let frame = self
            .numbers(window, self.atoms._NET_FRAME_EXTENTS)
            .ok()?
            .into_iter()
            .map(f64::from)
            .collect::<Vec<_>>();
        let [left, right, top, bottom] = frame[..].try_into().unwrap_or([0.0; 4]);
        Some(Area::new(
            f64::from(at.dst_x) - left,
            f64::from(at.dst_y) - top,
            f64::from(size.width) + left + right,
            f64::from(size.height) + top + bottom,
        ))
    }

    fn workspace(&self) -> Option<u32> {
        self.numbers(self.root, self.atoms._NET_CURRENT_DESKTOP)
            .ok()?
            .first()
            .copied()
    }

    /// Waits until the window manager lists the window, or no longer does, half a second at most.
    fn wait_listed(&self, window: Window, listed: bool) -> Answer<()> {
        for _ in 0..50 {
            if self.stack()?.contains(&window) == listed {
                break;
            }
            std::thread::sleep(Duration::from_millis(10));
        }
        Ok(())
    }

    /// Puts the window on every workspace. The window manager may still be busy with the window's return and lose the
    /// first request, so this looks and asks again, for a second at most.
    fn put_on_every_desktop(&self, window: Window) -> Answer<()> {
        for _ in 0..20 {
            self.ask(
                window,
                self.atoms._NET_WM_DESKTOP,
                [EVERY_DESKTOP, 2, 0, 0, 0],
            )?;
            self.connection.sync().map_err(said)?;
            std::thread::sleep(Duration::from_millis(50));
            if self.numbers(window, self.atoms._NET_WM_DESKTOP)? == [EVERY_DESKTOP] {
                return Ok(());
            }
        }
        Err("the window manager keeps the window on one workspace".into())
    }

    /// Returns whether Plasma's own desktop window lies over this one.
    fn is_under_desktop(&self, window: Window) -> Answer<bool> {
        Ok(self
            .stack()?
            .into_iter()
            .skip_while(|other| *other != window)
            .skip(1)
            .any(|other| self.is_desktop(other) && self.is_plasma(other)))
    }

    /// Brings the window over the other windows of its layer, which is Plasma's desktop. KWin puts a window that may not
    /// take the keyboard under the active one, and that is Plasma's desktop when no app is in front. A plain request of an
    /// app to go up is then refused; one with the source "pager" (2) is not.
    fn raise(&self, window: Window) -> Answer<()> {
        for _ in 0..20 {
            if !self.is_under_desktop(window)? {
                return Ok(());
            }
            self.lift(window)?;
            std::thread::sleep(Duration::from_millis(25));
        }
        Ok(()) // the caller asks `under_desktop` and tells the person
    }

    /// Asks once for the window to go over the others of its layer.
    fn lift(&self, window: Window) -> Answer<()> {
        self.ask(window, self.atoms._NET_RESTACK_WINDOW, [2, 0, 0, 0, 0])?;
        self.connection.sync().map_err(said)
    }

    /// Asks the window manager to add a state to a window that is already on the screen.
    fn add_states(&self, window: Window, first: Atom, second: Atom) -> Answer<()> {
        self.ask(window, self.atoms._NET_WM_STATE, [1, first, second, 2, 0])
    }

    /// Sends the window manager a request about a window.
    fn ask(&self, window: Window, about: Atom, values: [u32; 5]) -> Answer<()> {
        let event = ClientMessageEvent::new(32, window, about, values);
        self.connection
            .send_event(
                false,
                self.root,
                EventMask::SUBSTRUCTURE_REDIRECT | EventMask::SUBSTRUCTURE_NOTIFY,
                event,
            )
            .map_err(said)?;
        Ok(())
    }

    fn attach(&self, window: Window, area: Area) -> Answer<Attached> {
        let atoms = &self.atoms;
        // The window manager reads the type and the states when a window appears, so it goes away for a moment.
        self.connection
            .unmap_window(window)
            .map_err(said)?
            .check()
            .map_err(|_| "this window does not exist on the X11 display".to_string())?;
        self.wait_listed(window, false)?;
        let set = |property, kind, values: &[u32]| {
            self.connection
                .change_property32(PropMode::REPLACE, window, property, kind, values)
                .map_err(said)
        };
        set(
            atoms._NET_WM_WINDOW_TYPE,
            AtomEnum::ATOM.into(),
            &[atoms._NET_WM_WINDOW_TYPE_DESKTOP],
        )?;
        let states = [
            atoms._NET_WM_STATE_BELOW,
            atoms._NET_WM_STATE_STICKY,
            atoms._NET_WM_STATE_SKIP_TASKBAR,
            atoms._NET_WM_STATE_SKIP_PAGER,
        ];
        set(atoms._NET_WM_STATE, AtomEnum::ATOM.into(), &states)?;
        set(
            atoms._NET_WM_DESKTOP,
            AtomEnum::CARDINAL.into(),
            &[EVERY_DESKTOP],
        )?;
        // flags: only "decorations" is given, and it is none
        set(
            atoms._MOTIF_WM_HINTS,
            atoms._MOTIF_WM_HINTS,
            &[2, 0, 0, 0, 0],
        )?;
        // the toolkit's smallest and largest size, which would win over the size asked for below
        self.connection
            .delete_property(window, AtomEnum::WM_NORMAL_HINTS.into())
            .map_err(said)?;
        self.connection.map_window(window).map_err(said)?;
        self.connection.sync().map_err(said)?;
        self.wait_listed(window, true)?;
        self.add_states(window, states[0], states[1])?;
        self.add_states(window, states[2], states[3])?;
        let place = ConfigureWindowAux::new()
            .x(area.x as i32)
            .y(area.y as i32)
            .width(area.width as u32)
            .height(area.height as u32)
            .stack_mode(StackMode::ABOVE);
        self.connection
            .configure_window(window, &place)
            .map_err(said)?;
        self.put_on_every_desktop(window)?;
        self.raise(window)?;
        let plasma = self
            .stack()?
            .into_iter()
            .any(|other| other != window && self.is_desktop(other) && self.is_plasma(other));
        Ok(Attached {
            place: Place::OverIcons,
            clicks: "native".into(),
            how: if plasma {
                "_NET_WM_WINDOW_TYPE_DESKTOP above Plasma's desktop window (wallpaper and icons in one)"
            } else {
                "_NET_WM_WINDOW_TYPE_DESKTOP"
            }
            .into(),
        })
    }
}

/// Runs `work` with the connection to the display server, opened at the first call and again after it broke.
fn with_screen<T>(work: impl FnOnce(&Screen) -> Answer<T>) -> Answer<T> {
    SCREEN.with(|slot| {
        let mut slot = slot.borrow_mut();
        let screen = match slot.take() {
            Some(screen) => screen,
            None => Screen::open()?,
        };
        let answer = work(&screen);
        if answer.is_ok() {
            *slot = Some(screen);
        }
        answer
    })
}

pub fn attach(window: usize, area: Area, _place: Place) -> Answer<Attached> {
    with_screen(|screen| screen.attach(window as Window, area))
}

pub fn windows_above(window: usize) -> Answer<Vec<Area>> {
    with_screen(|screen| {
        let workspace = screen.workspace();
        let above = screen
            .stack()?
            .into_iter()
            .skip_while(|other| *other as usize != window)
            .skip(1);
        Ok(above
            .filter(|other| !screen.is_desktop(*other) || screen.is_plasma(*other))
            .filter_map(|other| screen.seen(other, workspace))
            .collect())
    })
}

pub fn under_desktop(window: usize) -> Answer<bool> {
    with_screen(|screen| screen.is_under_desktop(window as Window))
}

pub fn raise(window: usize) -> Answer<()> {
    with_screen(|screen| screen.raise(window as Window))
}

pub fn lift(window: usize) -> Answer<()> {
    with_screen(|screen| screen.lift(window as Window))
}

pub fn shown(window: usize) -> Answer<bool> {
    with_screen(|screen| {
        let workspace = screen.workspace();
        Ok(screen.seen(window as Window, workspace).is_some())
    })
}

pub fn signs(display: Area) -> Answer<Signs> {
    with_screen(|screen| {
        let workspace = screen.workspace();
        let full_screen = screen.stack()?.into_iter().any(|window| {
            let states = screen
                .numbers(window, screen.atoms._NET_WM_STATE)
                .unwrap_or_default();
            states.contains(&screen.atoms._NET_WM_STATE_FULLSCREEN)
                && screen
                    .seen(window, workspace)
                    .is_some_and(|area| area.covers(&display))
        });
        Ok(Signs {
            full_screen,
            full_screen_space: None,
            sharing: None,
            locked: None,
        })
    })
}

pub fn watch_mouse(_send: Box<dyn Fn(DesktopMouse)>) -> Answer<bool> {
    Ok(false)
}

pub fn unwatch_mouse() {}

pub fn lock_calls() -> Vec<LockCall> {
    Vec::new()
}

pub fn lock_show(_window: usize, _way: LockWay, _seconds: f64) -> Answer<()> {
    Err("Linux lets no app show a window on the lock screen".into())
}

pub fn lock_hide() {}
