# Home trial: what works on which system

Result of ticket gh-505 (B3 of story gh-485). A small test app (`desktop/trial`, with our own Rust addon in
`desktop/native`) tried three things that depend on unofficial parts of the systems: Home on the desktop, something on the
lock screen, and a small window in the corner over other apps. B10, B12, B14, B17 and B18 build what is chosen here.

**State:** both runs are in, KDE and macOS. **One limit is not met: on the owner's Mac the painting cost 11.2% of one core,
and the ticket allows 5%.** ["What it costs"](#what-it-costs) says why, and what is cut.

## Result

| System | Layer | Clicks with icons | Lock | Corner | CPU visible / covered | Chosen way |
|---|---|---|---|---|---|---|
| KDE Plasma 5.27, X11 | our own code works, over the icons; the library ends up under KDE's wallpaper, so nobody sees it | each click counts once; the icons are covered, so they get none | only a picture | ok | 5.6 to 6.5% / 0.6 to 1.7% | layer: **reduced** (own code, icons covered) · lock: **reduced** (a picture) · corner: **own code** |
| KDE Plasma 5.27, Wayland (the app through XWayland) | our own code and the library both work, over the icons | as on X11 | only a picture | ok, with a KWin script | 5.7% / 0.3 to 0.9% | layer: **reduced** (own code, icons covered) · lock: **reduced** (a picture) · corner: **own code** |
| macOS 27.3, Apple M2, 8 GB | our own code and the library both work, under the icons | each click counts once and the icons stay usable; the click also moves all windows aside | shown after 0.1 s, with private calls only | typing ok; did **not** go away in full screen. A second sign was added since; not tried on the owner's Mac | 11.2% / 1.9% | layer: **own code** (under the icons) · lock: **own code** with private calls, behind a switch · corner: **own code** |

CPU is in % of one core, all processes of the app added, 2 minutes for each part, at 12 steps a second. "Frames" are the times
the page drew. The app's own window is minimised while the painting is measured. The numbers leave out what the system itself
does to bring the windows together.

The Mac's numbers come from the owner's run on 2026-12-29, with the build of 2026-12-27. Not tried there: a second display,
screen sharing, Focus, and the cost with a charger.

A change of user was not tried on any system.

GNOME was not tried: it gets Home in a window (layer left out), as the plan says. Plasma 6 was not tried either; Ubuntu 24.04
has 5.27.

## What it costs

**What the limit measures:** the CPU time of the whole test app (window, page, graphics process) while six figures walk over a
painting that nothing covers, as a share of one core, averaged over 2 minutes. The limit is 5%, and no fan.

| | 12 steps a second | 6 steps | every refresh | covered |
|---|---|---|---|---|
| macOS 27.3, Apple M2, 8 GB, figures drawn anew at each step | **11.2%** | not measured | 39.3% | 1.9%, 0 frames |
| GitHub's virtual Mac, the same build, two runs | 6.8 and 8.3% | not measured | 25 and 26% | 2.7 and 2.6%, 0 frames |
| GitHub's virtual Mac, figures drawn once, three runs | 4.5, 4.2 and 3.3% | 2.7, 2.9 and 2.7% | 10.5, 7.7 and 7.6% | 1.4, 0.6 and 0.5%, 0 frames |
| KDE X11, container, figures drawn once, several runs | 5.6 to 6.5% | 3.3 to 3.8% | 17.1 to 20.6% | 0.6 to 1.7%, 0 frames |
| KDE Wayland, container, figures drawn once, two runs | 5.7 and 5.7% | 3.4 and 3.1% | 17.6 and 18.4% | 0.9 (old countdown) and 0.3%, 0 frames |

On the owner's Mac no fan was heard, the Mac did not get warm, and macOS called its heat "nominal" throughout. The KDE numbers
come from a container that draws without a graphics card, so they say nothing about heat.

The virtual Macs differ from run to run, so compare within the next table, where one machine did everything. The first
covered number of the three (1.4%) still had a countdown that changed each second, the other two one that changes every 10
seconds; see below.

**Does the battery explain it?** Perhaps a part. All of the owner's run was on battery with Low Power Mode on. That mode runs
the chip slower, and the same work then takes a larger share of a core's time. How large that part is was not measured, so it
is no excuse: Home has to be light in that mode too.

**What makes it cheaper.** A separate test on GitHub's virtual Mac drew the same scene in several ways, 20 seconds each, twice:

| The same scene | First time | Second time |
|---|---|---|
| nothing moves | 0.2% | 0.2% |
| nothing moves, but a line of text changes every 2 seconds | 1.2% | 1.9% |
| 12 steps a second, each figure drawn anew (the owner's build) | 6.8% | 8.0%, at only 8.6 steps |
| 12 steps, each figure drawn once and then only moved | 4.8% | 5.6%, at only 8.7 steps |
| 6 steps, drawn once | 2.6% | 3.4% |

The cost follows the number of frames first, then what is drawn anew in each. Drawn once and with half the steps, the scene
costs 38% of what the owner's build cost there (first time: 2.6 of 6.8%). On the owner's Mac that would be about 4.3%. **That
is a calculation, not a measurement.** At 12 steps it would be about 8%, still too much.

**The approved animation is faster than that, and its figures do not keep one beat.** `design/detail/cast.css` shows a figure
at work with about 11 pictures a second, one that asks with 15, a resting one with 4. Each starts when its own card changes,
so they change pictures at different moments, and the screen is drawn anew at each of them. The same kind of animation,
measured in the KDE container for 8 seconds each, twice (not on a Mac, so compare only within this table):

| Figures of 118 px over the painting | CPU |
|---|---|
| six, moved by CSS, each with its own start, speeds of work and ask in turn: **as in the design** | **17.6 and 18.4%** |
| the same, with every second picture | 11.7 and 12.4% |
| six, moved by CSS, all started together at 11 a second | 6.7 and 7.1% |
| the same, with every second picture | 4.9 and 5.0% |
| one, moved by CSS at 11 a second | 6.4 and 6.2% |
| six, moved by one clock of the page, 6 a second | 5.1 and 5.4% |

**One shared beat saves most; fewer pictures save the next part.** On one beat, six figures cost about as much as one, so "at
most six move at once" does not make Home light by itself. Dropping every second picture is not enough either while each
figure keeps its own time. Home needs both: every figure changes its picture at the same moment, at most 6 times a second,
with the sheets for work, ask and done cut to fit. That costs about 5% in the container. It was not measured on a Mac. It
changes the look, so **the owner decides about it before B9 and B10 start**. We advise it. The other way is to allow more
than 5% on a charger.

**What is cut, and what B10 has to hold:**

- **On battery nothing moves by itself.** The approved design says so already (`design/detail/cast.md`: "Calm, on battery, a
  hidden page": the first picture stands still). So the moving numbers matter while the Mac is on its charger, and that was not
  measured on the owner's Mac.
- **On a charger one beat of at most 6 steps a second** for everything that moves by itself: one clock, not one animation for
  each figure. Never draw at every refresh.
- Draw each position of a figure once, then only move and swap the pictures. Draw the painting once.
- When nothing moves, draw nothing.
- No clock, counter or number that changes each second, also while covered. The trial's own line with CPU and memory changes
  every 2 seconds and is part of every visible number here; Home does not need one. The 1.9% on the owner's Mac came with 0
  frames painted. The likely cause is the trial's own window, which counted the seconds down. It does that only every 10
  seconds now, and two pairs of runs on KDE X11 went from 1.0 and 1.1% to 0.6 and 0.7% while covered (the figures changed in
  the same build, and two later runs by hand gave 1.6 and 1.7%).
- Stop drawing on every sign of full screen, also the one named under "The corner window": on the owner's Mac the window list
  alone did not notice an app in full screen.

**For B17:** measure again on the owner's Mac before Home is switched on there: moving on a charger, and still on battery.
The trial has the part "with half the steps" for the first. Its ticket says that a higher number from here plus 20% may count
instead of 5% once the owner has agreed. We advise against that: 11.2% was measured with a drawing that is replaced since.
The ticket also asks for less than 0.5% while covered, and a page that paints nothing is not enough for that: every covered
run here painted nothing and still used 0.3 to 2.7%. The rest of the app has to be quiet too: its other window, its timers
and the looks at the window list. Its limit for memory is "200 MB more"; the trial app as a whole used 306 to 378 MB, which
cannot be compared with that.

## The desktop layer

### KDE

**Nothing fits between KDE's wallpaper and its icons.** Plasma draws both in one opaque window for each display. A window is
either under that one, where nobody sees it, or over it, where it hides the icons. Making the wallpaper transparent did not
help: the desktop turns black, even with our window beneath.

So on KDE Home covers the icons while it is on, and they are back, each in its place, when it stops. **For B10:** say so
before Home is switched on, and keep a way to the files (B15 plans the apps in a corner). A wallpaper plugin for Plasma, which
could sit under the icons, is the other way. It was not tried: it is a program of its own in QML, inside Plasma.

**Two criteria of B10 do not fit KDE as they stand.** "Home is behind the icons" and "a double click on an icon opens the
icon" cannot be met: Home lies over them (`design/detail/desktop.md`, state `on`, has the same words). The owner decides
about them before B10 starts. A third one, "under 0.5% CPU while covered", is possible but tight: the trial used 0.3% in its
last run on Wayland and 0.6 to 1.7% on X11, with its own window open beside it.

What our own code does, with documented window properties only (`desktop/native/src/linux.rs`):

- The window goes away for a moment and comes back with the type `_NET_WM_WINDOW_TYPE_DESKTOP`, on every workspace, not in
  the task bar, without a frame. **Wait until the window manager has let it go** before showing it again, and then **ask for
  "every workspace" until its `_NET_WM_DESKTOP` says so.** Without that, one of two windows was now and then on one workspace
  only.
- **Without an app in front, KWin puts the new window under Plasma's desktop**, where nobody sees it, because the desktop has
  the keyboard then. A plain request to go up is refused. A `_NET_RESTACK_WINDOW` request with the source "pager" is not. The
  trial sends it when needed and looks again twice a second (`raise` in `linux.rs`).
- **On Wayland the same happens, but the X11 window list does not show it:** Plasma's desktop is no X11 window there. Only KWin
  knows the order (`stackingOrder` in the script of `lib/kwin.js`), and then the same request works (`lift` in `linux.rs`). An
  app that skips this looks fine while a window is in front and is invisible right after the login.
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

**On the owner's Mac all three worked,** and wallpaper and icons were as before afterwards. Under the icons, our own code and
the library did equally well: the icons stayed on top, each click counted once, and the painting was still in its place after
Show Desktop, another Space, Stage Manager, and sleep. Over the icons it worked too, but it hides them for no gain. So **our
own code under the icons** is the way. The library stays the second choice. (Its result file says 0 clicks although the owner
saw them count; the file keeps only the last start of a try.)

Two things macOS does by itself:

- **A click on the painting moves all windows aside,** as a click on the wallpaper does. The next click brings them back.
- **Icons that the user has hidden** (System Settings > Desktop & Dock > Show Items > On Desktop) come back at a click on the
  painting. The painting stays and the click counts once.

GitHub's virtual Mac (macOS 26, one display) shows the same: one click counted once in each way. The app for Intel Macs is built
and checked, but nobody has started it yet.

**For B10:** the layer does not fail on macOS, so the shared part can be built for both systems.

**For B17:** take `attach` with `BehindIcons` and `watch_mouse` from `desktop/native/src/macos.rs` (window level
`kCGDesktopWindowLevel`, on every Space, clicks passed on by a listener). Tell the user about the windows that move aside;
System Settings > Desktop & Dock > "Click wallpaper to reveal desktop" turns that off. Try a second display first: the owner
had none.

## Painting stops when nobody can see it

On KDE a covered window goes on painting: neither Chromium nor KWin stops it. The trial stops it on every system, and B10
does the same: twice a second it asks how much of the display's work area other windows hide together, and from 98% on the
page paints nothing. It paints again within half a second after it can be seen. In the 2 minutes covered it painted **0
frames**, on X11 and on Wayland.

- **X11:** our addon reads the window list. The title bar has to be added to each window's size (`_NET_FRAME_EXTENTS`).
- **Wayland:** the X11 window list has no native Wayland apps, so a maximised one was not noticed. **KWin knows them all:** a
  small script, loaded over D-Bus (`org.kde.KWin`, `/Scripting`), sends the places of the windows at every change, without
  titles or names (`desktop/trial/lib/kwin.js`). With it painting stops there too. The script is in KWin's memory only. After
  a crash of the app it stays until the next login, so take an old one out at every start. Plasma 6 renamed parts of this
  interface: B10 has to look there. The script also sends one message for each window whose place in the stack changes; B10
  should put those of one moment together.
- **macOS:** our addon reads the window list, which needs no permission for places and sizes. A see-through window of another
  app that fills the screen would count as covering.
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
| Electron `powerMonitor`, event `lock-screen` | never came; Electron has it for macOS and Windows only | **works**: came at each lock, and `unlock-screen` at each unlock |
| Electron `powerMonitor.getSystemIdleState()` gives `locked` | **works**, ask once a second | not used |
| D-Bus `org.freedesktop.ScreenSaver`, signal `ActiveChanged` | **works**, comes at once | none |
| `CGSSessionScreenIsLocked` in the session's dictionary | none | **works**, often a moment before the event |
| Electron `powerMonitor`, events `suspend` and `resume` | not tried: a container cannot sleep | **work** |

For KDE take the idle state to pause (no extra part needed), and `ActiveChanged` where the moment matters. For macOS take
Electron's events. Sleep and lock come in either order, so treat them as two separate reasons to stop. **For B12:** on
macOS these events are enough to take the quiet screen away at a lock.

## The lock screen on macOS

What the search for an official way found:

- `NSWindow.canBecomeVisibleWithoutLogin` with a very high window level is documented, but for the login window. The trial
  tries it first ("Official calls only"). **On the owner's Mac nothing showed.**
- A screen saver is official and ends where the password field begins. It is a bundle of its own, not a window of our app.
- The picture behind the lock screen follows the wallpaper, so a still picture needs no private call.
- The unofficial way is what the project SkyLightWindow (MIT) does: a private space above the lock screen (`SLSSpace…`).
  Our addon looks the seven calls up at run time; when one is missing, the app says so and goes on. They return no error
  code: what comes back is a leftover number.

The page removes itself after 9 seconds, or at once when the Mac is unlocked or goes to sleep. If the app hangs, a clock of
its own in the addon ends the whole app after 10, and macOS takes the window with it. The owner's run also ends the app on
purpose while the Mac is locked.

**On the owner's Mac the private way worked in all three tries.** The page showed 115 to 137 ms after the lock. Twice it
removed itself after 9 seconds; in the third try the app ended itself on purpose. The password field could be seen the whole
time, and the password unlocked the Mac. After that end the page was gone too and the Mac could be used as always. The whole
page covered the screen except the gap it leaves in the lower middle, and macOS showed the account's picture and the password
field in that gap.

**For B18:** `lock_show` and `put_above_lock` in `desktop/native/src/macos.rs`. Start the clock first, then the space at
level 400 (the lock screen is at 300), and take the window off before the clock is stopped. **Keep the gap in the lower
middle free on every page.** `shownAfterMs`, from macOS's own "this window is visible", agreed with what the owner saw in all
four tries (nothing with the official way, a time with the three others), so it can tell whether the page really shows. These
are private calls: a new macOS can take them away, so keep the switch, the "Beta" and the rule that a missing call turns the
feature off. Tried for 9 seconds at a time, on one display and one macOS, never for a whole lock; the gap may lie elsewhere
on an older macOS. Widgets on the lock screen and wallpaper extensions, which B18's research also names, were not looked at.

## The corner window

Electron's own `showInactive`, `focusable: false` and always on top; on macOS also type `panel`. On KDE, X11 and Wayland, every
letter typed into another app arrived there, also after a click on the corner window. It went away in full screen and came
back once, without taking the keyboard. **For B14:** look regularly whether the free space of the display changed (another
resolution, a moved panel) and move the window with it; no system does that for you. Once, with every other window minimised,
KDE made the corner window the active one. No app was there to type into, so nothing was lost, but do not count on
`focusable: false` alone.

**On the owner's Mac** every letter arrived in the other app and the small window never took the keyboard. But **it stayed
over an app in full screen.** The trial looked for "a window fills the display and the menu bar is gone". That is true on
GitHub's virtual Mac, and never became true on the owner's. The window list of that moment was not kept, so the exact reason
is not known; a menu bar that stays, or a strip beside a camera, would both do it.

The trial now also asks macOS which kind of Space the display shows: an app in full screen has a Space of kind 4, whatever
its window looks like. On GitHub's virtual Mac the small window went away once and came back once with it, and each run of
the workflow tries that again. **The owner has not tried the new build.** **For B14:** use both signs, as `lib/corner.js`
does, fill `fullscreen` of `home-state` with them, and check it once on the owner's Mac before the corner window is switched
on there. Look the private calls up once, not at every look as the trial does. Not tried: two displays, with "Displays have
separate Spaces" on and off, and two apps side by side in one full-screen Space, which probably counts as full screen too.

What each system tells about the moment, for B14 ("may I call now?"):

| Sign | KDE X11 | KDE Wayland | macOS |
|---|---|---|---|
| An app is in full screen | `_NET_WM_STATE_FULLSCREEN` of the window | the KWin script; the X11 list misses native apps | no official sign that is enough. Private `SLSManagedDisplayGetCurrentSpace` and `SLSSpaceGetType` (4 is full screen); beside it: a window fills the display and the menu bar is gone, which a hidden menu bar can also look like |
| The screen is shared or recorded | none found | none found | private `CGSIsScreenWatcherPresent`: it answers, but nobody has shared a screen with it yet |
| Do not disturb, Focus | D-Bus `org.freedesktop.Notifications`, property `Inhibited` | the same | no official sign without a special permission from Apple |
