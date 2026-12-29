//! The native addon of the Home trial. JavaScript sees the functions of this file; `linux.rs` (X11, also through
//! XWayland) and `macos.rs` do the work, `geometry.rs` counts what is covered.
//!
//! Every function runs on Electron's main thread, which owns the windows. A window is named by the bytes of
//! `BrowserWindow.getNativeWindowHandle()`: an X11 window id, or a pointer to an `NSView`.

use napi::bindgen_prelude::{Buffer, Function};
use napi::{Error, Result};
use napi_derive::napi;

mod geometry;
#[cfg(target_os = "linux")]
mod linux;
#[cfg(target_os = "macos")]
mod macos;
#[cfg(not(any(target_os = "linux", target_os = "macos")))]
mod other;

#[cfg(target_os = "linux")]
use linux as sys;
#[cfg(target_os = "macos")]
use macos as sys;
#[cfg(not(any(target_os = "linux", target_os = "macos")))]
use other as sys;

/// The answer of the systems: a sentence that says what failed.
type Answer<T> = std::result::Result<T, String>;

/// A rectangle with its origin at the top left of the main display: points on macOS, pixels on X11.
#[napi(object)]
pub struct Rect {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

impl From<Rect> for geometry::Area {
    fn from(rect: Rect) -> Self {
        geometry::Area::new(rect.x, rect.y, rect.width, rect.height)
    }
}

/// Where a window goes on the desktop.
#[napi(string_enum = "camelCase")]
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Place {
    /// Above the wallpaper, under the desktop icons.
    BehindIcons,
    /// Above the wallpaper and the icons, under every normal window.
    OverIcons,
}

/// What `attach` did.
#[napi(object)]
pub struct Attached {
    /// The place the window really got. It differs from the one asked for where a desktop has no room under its icons.
    pub place: Place,
    /// `native` when the system sends clicks to the window, `mirrored` when `watch_mouse` has to bring them.
    pub clicks: String,
    /// The system's own name of what was used, for the result file.
    pub how: String,
}

/// What an app on this display is doing. `None` where the system gives no sign.
#[napi(object)]
pub struct Signs {
    /// An app's window fills the whole display and, on macOS, the menu bar is gone.
    pub full_screen: bool,
    /// macOS shows the Space of an app in full screen. It holds also where `full_screen` does not see it.
    pub full_screen_space: Option<bool>,
    /// Someone watches or records the screen.
    pub sharing: Option<bool>,
    /// The screen is locked.
    pub locked: Option<bool>,
}

/// A press or a release of a mouse button on the desktop, for a window that lies under the icons.
#[napi(object)]
pub struct DesktopMouse {
    pub down: bool,
    pub x: f64,
    pub y: f64,
}

/// How a window is put on the lock screen.
#[napi(string_enum = "camelCase")]
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LockWay {
    /// Documented calls only: a very high window level, and visible without a login.
    Public,
    /// The private space above the lock screen (`SLSSpace…`).
    Private,
}

/// One system call the lock screen needs, and whether this system has it.
#[napi(object)]
pub struct LockCall {
    pub name: String,
    pub found: bool,
}

fn handle(window: &Buffer) -> Result<usize> {
    let bytes: &[u8] = window;
    let number = match bytes.len() {
        8 => u64::from_ne_bytes(bytes.try_into().map_err(|_| bad_handle())?) as usize,
        4 => u32::from_ne_bytes(bytes.try_into().map_err(|_| bad_handle())?) as usize,
        _ => return Err(bad_handle()),
    };
    if number == 0 {
        return Err(bad_handle());
    }
    Ok(number)
}

fn bad_handle() -> Error {
    Error::from_reason("this is not a window handle of Electron")
}

/// Puts a window on the desktop, on every workspace, with exactly this position and size.
///
/// # Errors
/// When the handle is no window, or the system refuses.
#[napi]
pub fn attach(window: Buffer, area: Rect, place: Place) -> Result<Attached> {
    sys::attach(handle(&window)?, area.into(), place).map_err(Error::from_reason)
}

/// Returns how much of `area` other windows hide from this window, from 0 to 1.
///
/// # Errors
/// When the window list cannot be read.
#[napi]
pub fn covered(window: Buffer, area: Rect) -> Result<f64> {
    let covers = sys::windows_above(handle(&window)?).map_err(Error::from_reason)?;
    Ok(geometry::covered(area.into(), &covers))
}

/// Returns how much of `area` these rectangles hide together, from 0 to 1. For a system that lists its windows elsewhere.
#[napi]
pub fn covered_by(area: Rect, windows: Vec<Rect>) -> f64 {
    let covers: Vec<_> = windows.into_iter().map(geometry::Area::from).collect();
    geometry::covered(area.into(), &covers)
}

/// Returns whether the desktop itself hides this window: KDE Plasma draws its wallpaper in an opaque window, and one that
/// lies under it is never seen.
///
/// # Errors
/// When the window list cannot be read.
#[napi]
pub fn under_desktop(window: Buffer) -> Result<bool> {
    sys::under_desktop(handle(&window)?).map_err(Error::from_reason)
}

/// Brings a window that `attach` placed over the desktop again, when `under_desktop` says that it fell under it. Does
/// nothing where that cannot happen.
///
/// # Errors
/// When the window list cannot be read.
#[napi]
pub fn raise(window: Buffer) -> Result<()> {
    sys::raise(handle(&window)?).map_err(Error::from_reason)
}

/// Asks once for the window to go over the desktop again, without a look at whether it fell under it: in a Wayland session
/// the X11 window list does not have Plasma's desktop, and only KWin knows. Does nothing where that cannot happen.
///
/// # Errors
/// When the display cannot be reached.
#[napi]
pub fn lift(window: Buffer) -> Result<()> {
    sys::lift(handle(&window)?).map_err(Error::from_reason)
}

/// Returns whether the system says that the window can be seen: on macOS its occlusion state, on X11 that it is neither
/// minimised nor on another workspace.
///
/// # Errors
/// When the handle is no window.
#[napi]
pub fn shown(window: Buffer) -> Result<bool> {
    sys::shown(handle(&window)?).map_err(Error::from_reason)
}

/// Reads what an app is doing on the display with this rectangle.
///
/// # Errors
/// When the window list cannot be read.
#[napi]
pub fn signs(display: Rect) -> Result<Signs> {
    sys::signs(display.into()).map_err(Error::from_reason)
}

/// Calls back for each press and release of the main mouse button on the desktop. Returns false where no window needs it.
/// A second call replaces the first.
///
/// # Errors
/// When the system refuses to watch the mouse.
#[napi]
pub fn watch_mouse(callback: Function<DesktopMouse, ()>) -> Result<bool> {
    let send = callback
        .build_threadsafe_function()
        .callee_handled::<false>()
        .weak::<true>()
        .build()?;
    sys::watch_mouse(Box::new(move |event| {
        send.call(
            event,
            napi::threadsafe_function::ThreadsafeFunctionCallMode::NonBlocking,
        );
    }))
    .map_err(Error::from_reason)
}

/// Stops what `watch_mouse` started. Does nothing when nothing was started.
#[napi]
pub fn unwatch_mouse() {
    sys::unwatch_mouse();
}

/// Lists the private calls of the lock screen and whether this system has them. Calls none of them.
#[napi]
pub fn lock_calls() -> Vec<LockCall> {
    sys::lock_calls()
}

/// Puts a window on the lock screen for at most `seconds`.
///
/// The caller hides it with `lock_hide`. When that has not happened after `seconds`, a thread of its own ends the whole
/// process: the system then removes its windows, so a hanging app cannot keep the password field covered.
///
/// # Errors
/// When this system has no such way, or a call is missing or fails. Nothing is on the lock screen then.
#[napi]
pub fn lock_show(window: Buffer, way: LockWay, seconds: f64) -> Result<()> {
    if !(1.0..=10.0).contains(&seconds) {
        return Err(Error::from_reason(
            "a window may stay on the lock screen for 1 to 10 seconds",
        ));
    }
    sys::lock_show(handle(&window)?, way, seconds).map_err(Error::from_reason)
}

/// Takes the window off the lock screen and stops the clock of `lock_show`. Safe to call at any time.
#[napi]
pub fn lock_hide() {
    sys::lock_hide();
}
