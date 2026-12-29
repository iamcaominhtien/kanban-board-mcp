//! macOS: window levels and collection behaviour of AppKit for the desktop, and for the lock screen the private space
//! calls of SkyLight. The private ones are looked up when they are needed, so a missing one is an answer and no crash.
//!
//! What this file relies on, to be proven on a real Mac by the trial:
//! - a window at `kCGDesktopWindowLevel` lies above the wallpaper and below Finder's icons, which are at
//!   `kCGDesktopIconWindowLevel`;
//! - Finder's transparent icon window takes every click on the desktop, so a window below it gets them only from a global
//!   event monitor. Mouse events need no permission there, key events would;
//! - layer, bounds and alpha of other apps' windows can be read without the screen recording permission.

use std::cell::RefCell;
use std::ffi::{c_void, CStr};
use std::ptr::NonNull;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, Instant, SystemTime};

use block2::RcBlock;
use objc2::rc::Retained;
use objc2::runtime::AnyObject;
use objc2::MainThreadMarker;
use objc2_app_kit::{
    NSEvent, NSEventMask, NSEventType, NSScreen, NSView, NSWindow, NSWindowCollectionBehavior,
    NSWindowOcclusionState, NSWindowStyleMask,
};
use objc2_core_foundation::{CFArray, CFDictionary, CFRetained, CFString};
use objc2_core_graphics::{
    kCGWindowAlpha, kCGWindowBounds, kCGWindowLayer, kCGWindowNumber, CGEvent, CGEventField,
    CGSessionCopyCurrentDictionary, CGShieldingWindowLevel, CGWindowLevelForKey, CGWindowLevelKey,
    CGWindowListCopyWindowInfo, CGWindowListOption,
};
use objc2_foundation::{NSArray, NSDictionary, NSNumber, NSPoint, NSRect, NSSize, NSString};

use crate::geometry::Area;
use crate::{Answer, Attached, DesktopMouse, LockCall, LockWay, Place, Signs};

/// The layer of normal windows, and the highest one an app's floating window usually has. The Dock, the menu bar and
/// their see-through helpers are above it.
const APP_LAYERS: std::ops::RangeInclusive<i64> = 0..=3;

/// The exit code when the clock of the lock screen had to end the process.
const LOCK_CLOCK_EXIT: i32 = 70;

fn main_thread() -> Answer<MainThreadMarker> {
    MainThreadMarker::new().ok_or_else(|| "windows can only be used on the main thread".into())
}

/// Returns the window behind Electron's handle, a pointer to the window's content view.
fn window(handle: usize) -> Answer<Retained<NSWindow>> {
    main_thread()?;
    // SAFETY: the handle comes from `getNativeWindowHandle()` of a window that is open (the caller keeps it), which is a
    // live NSView, and this is the main thread.
    let view: &NSView = unsafe { &*(handle as *const NSView) };
    view.window()
        .ok_or_else(|| "this view has no window any more".into())
}

fn level(key: CGWindowLevelKey) -> isize {
    CGWindowLevelForKey(key) as isize
}

/// Turns a rectangle with its origin at the top left of the main display into AppKit's, which starts at the bottom left.
fn flipped(area: Area) -> Answer<NSRect> {
    let main = NSScreen::screens(main_thread()?)
        .firstObject()
        .ok_or("there is no display")?;
    let y = main.frame().size.height - area.y - area.height;
    Ok(NSRect::new(
        NSPoint::new(area.x, y),
        NSSize::new(area.width, area.height),
    ))
}

pub fn attach(handle: usize, area: Area, place: Place) -> Answer<Attached> {
    let window = window(handle)?;
    window.setStyleMask(NSWindowStyleMask::Borderless);
    window.setHasShadow(false);
    window.setCollectionBehavior(
        NSWindowCollectionBehavior::CanJoinAllSpaces
            | NSWindowCollectionBehavior::Stationary
            | NSWindowCollectionBehavior::IgnoresCycle,
    );
    let (behind, how) = match place {
        Place::BehindIcons => (true, "kCGDesktopWindowLevel"),
        Place::OverIcons => (false, "kCGDesktopIconWindowLevel + 1"),
    };
    window.setLevel(if behind {
        level(CGWindowLevelKey::DesktopWindowLevelKey)
    } else {
        level(CGWindowLevelKey::DesktopIconWindowLevelKey) + 1
    });
    window.setIgnoresMouseEvents(behind);
    window.setFrame_display(flipped(area)?, true);
    window.orderFrontRegardless();
    Ok(Attached {
        place,
        clicks: if behind { "mirrored" } else { "native" }.into(),
        how: how.into(),
    })
}

/// A window of the window server's list.
struct Listed {
    number: i64,
    layer: i64,
    alpha: f64,
    area: Area,
}

fn number(entry: &NSDictionary, key: &CFString) -> Option<f64> {
    // SAFETY: CFString and NSString are the same object (toll-free bridged).
    let key: &NSString = unsafe { &*std::ptr::from_ref(key).cast::<NSString>() };
    Some(
        value(entry, key)?
            .downcast::<NSNumber>()
            .ok()?
            .doubleValue(),
    )
}

fn value(entry: &NSDictionary, key: &NSString) -> Option<Retained<AnyObject>> {
    let key: &AnyObject = key.as_ref();
    entry.objectForKey(key)
}

fn listed(entry: &NSDictionary) -> Option<Listed> {
    // SAFETY: constants of CoreGraphics, valid as long as the process.
    let (number_key, layer_key, alpha_key, bounds_key) = unsafe {
        (
            kCGWindowNumber,
            kCGWindowLayer,
            kCGWindowAlpha,
            kCGWindowBounds,
        )
    };
    // SAFETY: toll-free bridged, as in `number`.
    let bounds_key: &NSString = unsafe { &*std::ptr::from_ref(bounds_key).cast::<NSString>() };
    let bounds = value(entry, bounds_key)?.downcast::<NSDictionary>().ok()?;
    let side = |name: &str| {
        let side = value(&bounds, &NSString::from_str(name))?;
        Some(side.downcast::<NSNumber>().ok()?.doubleValue())
    };
    Some(Listed {
        number: number(entry, number_key)? as i64,
        layer: number(entry, layer_key)? as i64,
        alpha: number(entry, alpha_key).unwrap_or(1.0),
        area: Area::new(side("X")?, side("Y")?, side("Width")?, side("Height")?),
    })
}

/// Returns the windows of a list of the window server, front to back.
fn windows(option: CGWindowListOption, relative_to: u32) -> Answer<Vec<Listed>> {
    let list: CFRetained<CFArray> = CGWindowListCopyWindowInfo(option, relative_to)
        .ok_or("the window server gave no window list")?;
    // SAFETY: CFArray and NSArray are toll-free bridged, and `list` lives until the end of this function.
    let array: &NSArray = unsafe { &*CFRetained::as_ptr(&list).as_ptr().cast::<NSArray>() };
    Ok(array
        .iter()
        .filter_map(|entry| listed(&*entry.downcast::<NSDictionary>().ok()?))
        .collect())
}

pub fn windows_above(handle: usize) -> Answer<Vec<Area>> {
    let own = window(handle)?.windowNumber() as i64;
    Ok(windows(CGWindowListOption::OptionOnScreenOnly, 0)?
        .into_iter()
        .take_while(|other| other.number != own)
        .filter(|other| APP_LAYERS.contains(&other.layer) && other.alpha >= 1.0)
        .map(|other| other.area)
        .collect())
}

pub fn under_desktop(_window: usize) -> Answer<bool> {
    Ok(false)
}

pub fn raise(_window: usize) -> Answer<()> {
    Ok(())
}

pub fn lift(_window: usize) -> Answer<()> {
    Ok(())
}

pub fn shown(handle: usize) -> Answer<bool> {
    Ok(window(handle)?
        .occlusionState()
        .contains(NSWindowOcclusionState::Visible))
}

pub fn signs(display: Area) -> Answer<Signs> {
    let list = windows(CGWindowListOption::OptionOnScreenOnly, 0)?;
    let menu_layer = level(CGWindowLevelKey::MainMenuWindowLevelKey) as i64;
    let on_display = |other: &&Listed| {
        other.area.x < display.x + display.width
            && other.area.x + other.area.width > display.x
            && other.area.y < display.y + display.height
            && other.area.y + other.area.height > display.y
    };
    // In full screen the menu bar goes away; beside a camera notch the app's window starts below it.
    let menu_bar = list
        .iter()
        .filter(on_display)
        .any(|other| other.layer == menu_layer && other.area.width >= display.width - 1.0);
    let below_notch = Area::new(
        display.x,
        display.y + 40.0,
        display.width,
        display.height - 40.0,
    );
    let filled = list
        .iter()
        .any(|other| other.layer == 0 && other.alpha >= 1.0 && other.area.covers(&below_notch));
    Ok(Signs {
        full_screen: filled && !menu_bar,
        full_screen_space: full_screen_space(display),
        sharing: screen_watched(),
        locked: Some(locked()),
    })
}

/// The kind of Space that macOS makes for an app in full screen.
const FULL_SCREEN_SPACE: i32 = 4;

/// Asks the window server whether the Space that a display shows now belongs to an app in full screen. `None` when this
/// macOS does not have the private calls.
fn full_screen_space(display: Area) -> Option<bool> {
    let connection = private_call(c"SLSMainConnectionID")?;
    let display_for = private_call(c"SLSCopyBestManagedDisplayForRect")?;
    let current = private_call(c"SLSManagedDisplayGetCurrentSpace")?;
    let kind = private_call(c"SLSSpaceGetType")?;
    // SAFETY: each address is a C function of exactly the shape it is given here (yabai, MIT, calls them so).
    let (connection, display_for, current, kind) = unsafe {
        (
            std::mem::transmute::<Address, extern "C" fn() -> i32>(connection),
            std::mem::transmute::<Address, extern "C" fn(i32, NSRect) -> *mut CFString>(
                display_for,
            ),
            std::mem::transmute::<Address, extern "C" fn(i32, *const CFString) -> u64>(current),
            std::mem::transmute::<Address, extern "C" fn(i32, u64) -> i32>(kind),
        )
    };
    let connection = connection();
    let place = NSRect::new(
        NSPoint::new(display.x, display.y),
        NSSize::new(display.width, display.height),
    );
    let name = NonNull::new(display_for(connection, place))?;
    // SAFETY: a "Copy" call gives a string that its caller owns.
    let name = unsafe { CFRetained::from_raw(name) };
    let space = current(connection, &*name);
    (space != 0).then(|| kind(connection, space) == FULL_SCREEN_SPACE)
}

fn locked() -> bool {
    let Some(session) = CGSessionCopyCurrentDictionary() else {
        return false;
    };
    let session: &CFDictionary = &session;
    // SAFETY: CFDictionary and NSDictionary are toll-free bridged; `session` outlives this borrow.
    let session: &NSDictionary = unsafe { &*std::ptr::from_ref(session).cast::<NSDictionary>() };
    value(session, &NSString::from_str("CGSSessionScreenIsLocked"))
        .and_then(|locked| locked.downcast::<NSNumber>().ok())
        .is_some_and(|locked| locked.boolValue())
}

/// Asks the private `CGSIsScreenWatcherPresent`, `None` when this macOS does not have it.
fn screen_watched() -> Option<bool> {
    let call = private_call(c"CGSIsScreenWatcherPresent")
        .or_else(|| private_call(c"SLSIsScreenWatcherPresent"))?;
    // SAFETY: the known shape of this call: no argument, a C bool as the answer.
    let call: extern "C" fn() -> bool = unsafe { std::mem::transmute(call) };
    Some(call())
}

thread_local! {
    static MOUSE: RefCell<Option<Retained<AnyObject>>> = const { RefCell::new(None) };
}

/// Returns true when the topmost window at the event is Finder's window with the desktop icons.
fn on_desktop(event: &NSEvent, main: MainThreadMarker) -> bool {
    let named = event.CGEvent().map_or(0, |event| {
        CGEvent::integer_value_field(
            Some(&event),
            CGEventField::MouseEventWindowUnderMousePointer,
        )
    });
    let number = if named > 0 {
        named
    } else {
        let at = NSEvent::mouseLocation();
        NSWindow::windowNumberAtPoint_belowWindowWithWindowNumber(at, 0, main) as i64
    };
    let icons = level(CGWindowLevelKey::DesktopIconWindowLevelKey) as i64;
    windows(CGWindowListOption::OptionIncludingWindow, number as u32)
        .is_ok_and(|list| list.first().is_some_and(|window| window.layer <= icons))
}

pub fn watch_mouse(send: Box<dyn Fn(DesktopMouse)>) -> Answer<bool> {
    let main = main_thread()?;
    unwatch_mouse();
    let block = RcBlock::new(move |event: NonNull<NSEvent>| {
        // SAFETY: AppKit gives a live event for the time of the call.
        let event = unsafe { event.as_ref() };
        if !on_desktop(event, main) {
            return;
        }
        let Some(event_cg) = event.CGEvent() else {
            return;
        };
        let at = CGEvent::location(Some(&event_cg));
        send(DesktopMouse {
            down: event.r#type() == NSEventType::LeftMouseDown,
            x: at.x,
            y: at.y,
        });
    });
    let monitor = NSEvent::addGlobalMonitorForEventsMatchingMask_handler(
        NSEventMask::LeftMouseDown | NSEventMask::LeftMouseUp,
        &block,
    )
    .ok_or("macOS gave no mouse monitor")?;
    MOUSE.with(|slot| *slot.borrow_mut() = Some(monitor));
    Ok(true)
}

pub fn unwatch_mouse() {
    if let Some(monitor) = MOUSE.with(|slot| slot.borrow_mut().take()) {
        // SAFETY: the object came from `addGlobalMonitorForEvents…` and is removed once.
        unsafe { NSEvent::removeMonitor(&monitor) };
    }
}

/// Looks a private call up in SkyLight. `None` when this macOS does not have it.
fn private_call(name: &CStr) -> Option<NonNull<c_void>> {
    const SKYLIGHT: &CStr = c"/System/Library/PrivateFrameworks/SkyLight.framework/SkyLight";
    // SAFETY: both strings end with a zero byte; the library stays loaded, so the address stays valid.
    unsafe {
        let library = libc::dlopen(SKYLIGHT.as_ptr(), libc::RTLD_NOW);
        if library.is_null() {
            return None;
        }
        NonNull::new(libc::dlsym(library, name.as_ptr()))
    }
}

const LOCK_CALLS: [&CStr; 7] = [
    c"SLSMainConnectionID",
    c"SLSSpaceCreate",
    c"SLSSpaceSetAbsoluteLevel",
    c"SLSShowSpaces",
    c"SLSSpaceAddWindowsAndRemoveFromSpaces",
    c"SLSHideSpaces",
    c"SLSSpaceDestroy",
];

pub fn lock_calls() -> Vec<LockCall> {
    LOCK_CALLS
        .iter()
        .map(|name| LockCall {
            name: name.to_string_lossy().into_owned(),
            found: private_call(name).is_some(),
        })
        .collect()
}

type Address = NonNull<c_void>;
type ThreeNumbers = extern "C" fn(i32, i32, i32) -> i32;
type TwoNumbers = extern "C" fn(i32, i32) -> i32;
type SpaceList = extern "C" fn(i32, *const NSArray<NSNumber>) -> i32;
type AddWindows = extern "C" fn(i32, i32, *const NSArray<NSNumber>, i32) -> i32;

/// The private calls that make a space above the lock screen, with the shapes SkyLightWindow (MIT) uses.
struct SkyLight {
    connection: i32,
    space_create: ThreeNumbers,
    set_level: ThreeNumbers,
    show: SpaceList,
    add_windows: AddWindows,
    hide: SpaceList,
    destroy: TwoNumbers,
}

/// The level of the notifications that macOS shows on the lock screen; the lock screen itself is at 300.
const ABOVE_LOCK: i32 = 400;

impl SkyLight {
    fn load() -> Answer<Self> {
        let find = |name: &CStr| {
            private_call(name)
                .ok_or_else(|| format!("this macOS does not have {}", name.to_string_lossy()))
        };
        let [connection, create, set_level, show, add, hide, destroy] = LOCK_CALLS;
        // SAFETY: each address is a C function of exactly the shape it is given here (SkyLightWindow, CGSInternal).
        unsafe {
            let connection: extern "C" fn() -> i32 = std::mem::transmute(find(connection)?);
            Ok(Self {
                connection: connection(),
                space_create: std::mem::transmute::<Address, ThreeNumbers>(find(create)?),
                set_level: std::mem::transmute::<Address, ThreeNumbers>(find(set_level)?),
                show: std::mem::transmute::<Address, SpaceList>(find(show)?),
                add_windows: std::mem::transmute::<Address, AddWindows>(find(add)?),
                hide: std::mem::transmute::<Address, SpaceList>(find(hide)?),
                destroy: std::mem::transmute::<Address, TwoNumbers>(find(destroy)?),
            })
        }
    }

    /// Makes a space above the lock screen, shows it and moves the window into it. Returns the space.
    fn put_above_lock(&self, window: &NSWindow) -> Answer<i32> {
        let space = (self.space_create)(self.connection, 1, 0);
        if space == 0 {
            return Err("SLSSpaceCreate made no space".into());
        }
        let window = one_number(window.windowNumber() as i64);
        // No answer is checked: these calls return no error code. On macOS 26 `SLSShowSpaces` left a different number each
        // time although the space was shown. The caller sees with `shown` whether it worked.
        (self.set_level)(self.connection, space, ABOVE_LOCK);
        (self.show)(self.connection, &*one_number(space.into()));
        (self.add_windows)(self.connection, space, &*window, 7);
        Ok(space)
    }

    fn remove(&self, space: i32) {
        (self.hide)(self.connection, &*one_number(space.into()));
        (self.destroy)(self.connection, space);
    }
}

fn one_number(number: i64) -> Retained<NSArray<NSNumber>> {
    NSArray::from_retained_slice(&[NSNumber::new_i64(number)])
}

/// What is on the lock screen now.
struct OnLock {
    window: Retained<NSWindow>,
    space: Option<(SkyLight, i32)>,
}

thread_local! {
    static ON_LOCK: RefCell<Option<OnLock>> = const { RefCell::new(None) };
}

/// Counts up whenever a window goes on or off the lock screen, so an old clock knows that it is over.
static LOCK_TURN: AtomicU64 = AtomicU64::new(0);

/// Ends the process after `seconds` unless the window went off the lock screen before.
fn start_clock(seconds: f64) -> Answer<()> {
    let turn = LOCK_TURN.fetch_add(1, Ordering::SeqCst) + 1;
    std::thread::Builder::new()
        .name("lock-clock".into())
        .spawn(move || {
            // two clocks: the one of `Instant` stands still while the Mac sleeps, the other one can be set
            let time = Duration::from_secs_f64(seconds);
            let (started, on_the_wall) = (Instant::now(), SystemTime::now());
            while started.elapsed() < time
                && on_the_wall.elapsed().is_ok_and(|passed| passed < time)
            {
                std::thread::sleep(Duration::from_millis(50));
            }
            if LOCK_TURN.load(Ordering::SeqCst) == turn {
                // SAFETY: ends the process at once, without running code of a main thread that hangs.
                unsafe { libc::_exit(LOCK_CLOCK_EXIT) };
            }
        })
        .map(drop)
        .map_err(|error| format!("the clock did not start: {error}"))
}

pub fn lock_show(handle: usize, way: LockWay, seconds: f64) -> Answer<()> {
    let window = window(handle)?;
    let sky = match way {
        LockWay::Public => None,
        LockWay::Private => Some(SkyLight::load()?),
    };
    lock_hide();
    // the clock first: nothing may show without it
    start_clock(seconds)?;
    ON_LOCK.with(|slot| {
        *slot.borrow_mut() = Some(OnLock {
            window: window.clone(),
            space: None,
        });
    });
    window.setIgnoresMouseEvents(true);
    window.setCanBecomeVisibleWithoutLogin(true);
    window.setCollectionBehavior(
        NSWindowCollectionBehavior::CanJoinAllSpaces
            | NSWindowCollectionBehavior::Stationary
            | NSWindowCollectionBehavior::IgnoresCycle
            | NSWindowCollectionBehavior::FullScreenAuxiliary,
    );
    window.setLevel(CGShieldingWindowLevel() as isize + 1);
    window.orderFrontRegardless();
    let Some(sky) = sky else { return Ok(()) };
    match sky.put_above_lock(&window) {
        Ok(space) => {
            ON_LOCK.with(|slot| {
                if let Some(on) = slot.borrow_mut().as_mut() {
                    on.space = Some((sky, space));
                }
            });
            Ok(())
        }
        Err(reason) => {
            lock_hide();
            Err(reason)
        }
    }
}

pub fn lock_hide() {
    if let Some(on) = ON_LOCK.with(|slot| slot.borrow_mut().take()) {
        on.window.orderOut(None);
        if let Some((sky, space)) = on.space {
            sky.remove(space);
        }
    }
    // only now: when a call above hangs, the clock still ends the process
    LOCK_TURN.fetch_add(1, Ordering::SeqCst);
}
