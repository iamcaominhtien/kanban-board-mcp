# Home trial: what works on which system

Result of ticket gh-505 (B3 of story gh-485). A small test app (`desktop/trial`, with our own Rust addon in
`desktop/native`) tried three things that depend on unofficial parts of the systems: Home on the desktop, something on the
lock screen, and a small window in the corner over other apps. B10, B12, B14, B17 and B18 build what is chosen here.

**State:** KDE is done. macOS waits for the owner's run on a real Mac ([README](../../desktop/trial/README.md)).

## Result

| System | Layer | Clicks with icons | Lock | Corner | CPU visible / covered | Chosen way |
|---|---|---|---|---|---|---|
| KDE Plasma 5.27, X11 | our own code works, over the icons; the library ends up under KDE's wallpaper, so nobody sees it | each click counts once; the icons are covered, so they get none | only a picture | ok | 7.1% / 1.0% | layer: **reduced** (own code, icons covered) · lock: **reduced** (a picture) · corner: **own code** |
| KDE Plasma 5.27, Wayland (the app through XWayland) | our own code and the library both work, over the icons | as on X11 | only a picture | ok, with a KWin script | 6.7% / 0.8% | layer: **reduced** (own code, icons covered) · lock: **reduced** (a picture) · corner: **own code** |
| The owner's Mac | waiting | waiting | waiting | waiting | waiting | waiting for the owner's run |

CPU is in % of one core, all processes of the app added, 2 minutes for each part, at 12 steps a second. **The KDE numbers come
from a container that draws without a graphics card.** They show that painting stops, not what it costs or how warm a
computer gets. Drawing at every refresh of the screen ("the smoothest motion") cost three times as much: 24.6% on X11, 23.9% on
Wayland. If something has to be cut, cut that first and keep 12 steps a second. The app's own window is minimised while the
painting is measured. The numbers leave out what the system itself does to bring the windows together. "Frames" are the times
the page drew.

A change of user was not tried on any system.

GNOME was not tried: it gets Home in a window (layer left out), as the plan says. Plasma 6 was not tried either; Ubuntu 24.04
has 5.27.

## The desktop layer

### KDE

**Nothing fits between KDE's wallpaper and its icons.** Plasma draws both in one opaque window for each display. A window is
either under that one, where nobody sees it, or over it, where it hides the icons. Making the wallpaper transparent did not
help: the desktop turns black, even with our window beneath.

So on KDE Home covers the icons while it is on, and they are back, each in its place, when it stops. **For B10:** say so
before Home is switched on, and keep a way to the files (B15 plans the apps in a corner). A wallpaper plugin for Plasma, which
could sit under the icons, is the other way. It was not tried: it is a program of its own in QML, inside Plasma.

What our own code does, with documented window properties only (`desktop/native/src/linux.rs`):

- The window goes away for a moment and comes back with the type `_NET_WM_WINDOW_TYPE_DESKTOP`, on every workspace, not in
  the task bar, without a frame. **Wait until the window manager has let it go** before showing it again, and then **ask for
  "every workspace" until its `_NET_WM_DESKTOP` says so.** Without that, one of two windows was now and then on one workspace
  only.
- **Without an app in front, KWin puts the new window under Plasma's desktop**, where nobody sees it, because the desktop has
  the keyboard then. A plain request to go up is refused. A `_NET_RESTACK_WINDOW` request with the source "pager" is not. The
  trial sends it when needed and looks again twice a second (`raise` in `linux.rs`).
- Electron 45 keeps a see-through edge of 10 pixels around every opaque window without a frame on Linux. Only
  `transparent: true` has none.
- Electron's own smallest and largest size (`WM_NORMAL_HINTS`) wins over the size asked for. It has to be deleted.
- Electron must be started with `--ozone-platform=x11`. Setting it inside `main.js` is too late.

Tried: icons shown and hidden, one and two displays, a display unplugged and plugged in, Show Desktop, another workspace, a
restart of `plasmashell`, all cores busy, the page crashed, the whole app killed. The painting stayed or came back, each time
on the right displays; after a quit or a kill no window was left. On Wayland the same was tried
except icons hidden, unplugging, Show Desktop, busy cores and the restart of `plasmashell`.

### macOS

The app tries three ways: our own code at the level of the wallpaper (under the icons; Finder takes the clicks, so a
listener passes them on), our own code just over the icons, and the library `electron-as-wallpaper` 3.0.0.

**Not the owner's Mac, but a first sign:** GitHub's virtual Mac (macOS 26, one display, nobody at it) ran the same app. All
three ways showed the painting in the right place, and one click counted once in each. Under the icons (our own way and the
library) that click also moved all windows aside, as macOS does by default for a click on the wallpaper. While covered it
painted 0 frames. In two runs of 10 seconds it used 6.8 and 8.3% of one core visible, 25 and 26% with the
smoothest motion and 2.7 and 2.6% covered; a virtual Mac with three cores says little about a real one, but it is above the limit of 5%, so the owner's
number decides. The app for Intel Macs is built and checked, but nobody has started it yet.

**For B17,** if the owner's Mac agrees: take `attach` with `BehindIcons` and `watch_mouse` from `desktop/native/src/macos.rs`
(window level `kCGDesktopWindowLevel`, on every Space, clicks passed on by a listener), and tell the user about the windows
that move aside; System Settings > Desktop & Dock > "Click wallpaper to reveal desktop" turns that off. Spaces, Stage Manager,
Show Desktop, a second display and sleep wait for the owner's run.

If the layer fails on the owner's Mac, B10 does not start before the owner has decided whether a layer only for Linux is
worth building.

## Painting stops when nobody can see it

On KDE a covered window goes on painting: neither Chromium nor KWin stops it. The trial stops it on every system, and B10
does the same: twice a second it asks how much of the display's work area other windows hide together, and from 98% on the page paints
nothing. It paints again within half a second after it can be seen. In the 2 minutes covered it painted **0 frames**, on X11
and on Wayland.

- **X11:** our addon reads the window list. The title bar has to be added to each window's size (`_NET_FRAME_EXTENTS`).
- **Wayland:** the X11 window list has no native Wayland apps, so a maximised one was not noticed. **KWin knows them all:** a
  small script, loaded over D-Bus (`org.kde.KWin`, `/Scripting`), sends the places of the windows at every change, without
  titles or names (`desktop/trial/lib/kwin.js`). With it painting stops there too. The script is in KWin's memory only. After a
  crash of the app it stays until the next login, so take an old one out at every start. Plasma 6 renamed parts of this
  interface: B10 has to look there.
- **macOS:** our addon reads the window list, which needs no permission for places and sizes. A see-through window of another app that fills the screen would count as covering.
- **Locked** counts as covered, tried on KDE Wayland. **Asleep** does too, but a container cannot sleep: not tried.

## The lock screen on KDE

No app can show a live window on KDE's lock screen: the locker is a program of its own, and the window manager lets nothing
above it. A **picture** works. In `~/.config/kscreenlockerrc`:

```ini
[Greeter]
WallpaperPlugin=org.kde.image

[Greeter][Wallpaper][org.kde.image][General]
Image=file:///path/to/picture.png
```

KWin's real lock screen showed this picture at the next lock, without a restart. The clock and the date stand over the upper
part, and the password field comes up in the middle and blurs the picture, so nothing important belongs there. The trial app
does not touch this file. **For B12:** the setting is the user's own: remember it before writing, and put it back. Only the
Wayland session was locked for real; the file and the locker are the same on X11.

**Which signal tells that the screen is locked?**

| Signal | KDE | macOS |
|---|---|---|
| Electron `powerMonitor`, event `lock-screen` | never came; Electron has it for macOS and Windows only | listened to in the owner's run |
| Electron `powerMonitor.getSystemIdleState()` gives `locked` | **works**, ask once a second | not used |
| D-Bus `org.freedesktop.ScreenSaver`, signal `ActiveChanged` | **works**, comes at once | none |
| `CGSSessionScreenIsLocked` in the session's dictionary | none | the second sign in the owner's run |

For KDE take the idle state to pause (no extra part needed), and `ActiveChanged` where the moment matters.

## The lock screen on macOS

What the search for an official way found:

- `NSWindow.canBecomeVisibleWithoutLogin` with a very high window level is documented, but for the login window. The trial
  tries it first ("Official calls only"); we expect nothing to show.
- A screen saver is official and ends where the password field begins. It is a bundle of its own, not a window of our app.
- The picture behind the lock screen follows the wallpaper, so a still picture needs no private call.
- The unofficial way is what the project SkyLightWindow (MIT) does: a private space above the lock screen (`SLSSpace…`).
  Our addon looks the seven calls up at run time; when one is missing, the app says so and goes on. They return no error
  code: what comes back is a leftover number.

The page removes itself after 9 seconds, or at once when the Mac is unlocked or goes to sleep. If the app
hangs, a clock of its own in the addon ends the whole app after 10, and macOS takes the window with it. The owner's run also ends the app on purpose while the Mac is locked.

**For B18,** if the owner's Mac agrees: `lock_show` and `put_above_lock` in `desktop/native/src/macos.rs`. Start the clock first,
then the space at level 400 (the lock screen is at 300), and take the window off before the clock is stopped. Whether macOS's own
"this window is visible" can be believed on a locked screen is open: compare `shownAfterMs` with what the owner saw.

## The corner window

Electron's own `showInactive`, `focusable: false` and always on top; on macOS also type `panel`. On KDE, X11 and Wayland, every
letter typed into another app arrived there, also after a click on the corner window. It went away in full screen and came
back once, without taking the keyboard. **For B14:** look regularly whether the free space of the display changed (another
resolution, a moved panel) and move the window with it; no system does that for you. Once, with every other window minimised,
KDE made the corner window the active one. No app was there to type into, so nothing was lost, but do not count on
`focusable: false` alone.

What each system tells about the moment, for B14 ("may I call now?"):

| Sign | KDE X11 | KDE Wayland | macOS |
|---|---|---|---|
| An app is in full screen | `_NET_WM_STATE_FULLSCREEN` of the window | the KWin script; the X11 list misses native apps | no official sign: a window fills the display and the menu bar is gone. Not tried in full screen yet; a hidden menu bar could look the same |
| The screen is shared or recorded | none found | none found | private `CGSIsScreenWatcherPresent` |
| Do not disturb, Focus | D-Bus `org.freedesktop.Notifications`, property `Inhibited` | the same | no official sign without a special permission from Apple |
