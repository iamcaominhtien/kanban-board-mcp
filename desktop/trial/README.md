# Home Trial

A small test app. It shows what works of "Home" behind your desktop icons, in a corner over other apps and on the lock
screen, and what that costs. It is not part of the Kanban Board app and is never in its installers. What came out is in
[docs/design/home-trial.md](../../docs/design/home-trial.md).

- [On your Mac](#on-your-mac): about 40 minutes, nothing to install
- [Try it on Linux](#try-it-on-linux): from the source, on a real KDE desktop or in a sandbox
- [For who changes it](#for-who-changes-it)

## On your Mac

**Save your work in other apps first.** The app changes no setting. All it does is open windows of its own, and they go when
it quits. If something ever stays on the screen, restart the Mac: that removes everything the app did.

You need macOS 13 (Ventura) or later, your Mac password, the charger (on a MacBook), and 40 minutes in which nobody else
needs the Mac. A second display is good to have, not a must.

### 1. Download it

1. Find out which Mac you have: Apple menu > **About This Mac**. "Chip: Apple M…" is Apple silicon, "Processor: … Intel" is
   Intel.
2. Sign in to GitHub and open the run that the message or the
   [pull request of gh-505](https://github.com/iamcaominhtien/kanban-board-mcp/pull/551) links. A run
   keeps its files for 30 days. If they are gone, ask in that conversation for a new build.
3. At the bottom of the run, under **Artifacts**, click `home-trial-macos-arm64` for Apple silicon or `home-trial-macos-x64`
   for Intel. `tried-on-the-runner` is not for you.
4. In Downloads, double-click the zip. If another zip with the same name comes out of it, double-click that one too. You
   have **Home Trial.app** now.

### 2. Open it the first time

The app is not signed by a developer account, so macOS stops it once.

1. Double-click **Home Trial**. macOS says that it could not verify the app. Click **Done** (on macOS 13 and 14:
   **Cancel**), not "Move to Trash".
2. Open **System Settings > Privacy & Security** and scroll down to "Home Trial was blocked to protect your Mac". Click
   **Open Anyway**, then **Open Anyway** again, and give your password or Touch ID.

The line in the settings is there for about an hour after the first try. If macOS says the app **"is damaged and can't be
opened"**, open Terminal, type `xattr -dr com.apple.quarantine ` with a space at the end, drag the app into the Terminal
window, press Return, and open the app again.

### 3. Do the steps

The window lists five steps. Go from top to bottom: read what to look at, press **Start**, look, press **Yes** or **No**. A
note is optional. Each answer is saved at once. You can close the app and go on later; it remembers.

**You did all of it with an earlier build?** Take the new download instead of the old app, and do only **Corner** and **Cost**:
about 15 minutes. If the old folder is gone or macOS was updated since, the app starts a new file; that is fine.

| Step | Time | What happens |
|---|---|---|
| 1. Desktop | 15 min | A painting with six walking characters lies on your desktop, in three ways, one after the other. Two show it under your icons; the one "over the icons" hides them until it stops. A click may make macOS move all windows aside: click **Home Trial** in the Dock to get the questions back. |
| 2. Corner | 5 min | A small window sits at the bottom right. Typing in another app must go on undisturbed, and the window must be away while an app is in full screen. |
| 3. Lock screen | 8 min | You press Start, then lock the Mac with **Control + Command + Q**. A test page may show for up to 10 seconds, then it is gone by itself. **Count to 12 before you unlock**, and type the password: Touch ID or an Apple Watch would unlock too early. Then answer. There are four tries; in the last one the app ends itself on purpose while the Mac is locked: unlock, open the app again and answer there. |
| 4. Cost | 9 min | Plug the charger in, minimise your other windows, turn Stage Manager off, press Start, and leave the Mac alone. The Home Trial window puts itself away while the painting is measured; to stop, open it from the Dock. After about 6 minutes it beeps and asks you to **unplug** the charger (it waits 15 minutes for that), then it measures for 2 more minutes. On a Mac without a battery press **Skip**. Listen for the fan. |
| 5. Finish | 1 min | Start takes every test window away. Look at your desktop and tick the list below. |

If the test page ever covers the password field, wait 10 seconds. If it is still there, type your password and press Return:
the field takes it even when you cannot see it. As a last resort hold the power button until the Mac is off.

### 4. Is everything back?

The first two are also questions in step 5: answer them there, so that they are in the file. If one of the others is not
so, write it in the message with which you send the file.

- [ ] The wallpaper is the one you had, on every display and every Space.
- [ ] The desktop icons are there, each in its place.
- [ ] If you hid the desktop items in step 1: System Settings > Desktop & Dock > Show Items > **On Desktop** is ticked again.
- [ ] After **Quit and put everything back** no window of Home Trial is left.

### 5. Send the result

Press **Show the result file**, then **Open its folder**, and send `trial-result.json` back in the conversation where you got
this link, or press **Copy the content** and paste that. The file holds the numbers, your answers and notes, and which macOS and
chip you have. It holds no name, no folder and no window title, unless you typed one in a note.

Then quit, and move two things to the Trash: the app, and its folder. For the folder choose **Go > Go to Folder…** in Finder,
type `~/Library/Application Support`, press Return, and look for `Home Trial`.
Nothing else was installed.

## Try it on Linux

Needs Node.js 22.12 or later and Rust. In `desktop/trial/`:

```sh
npm ci
npm run build:native   # our own addon, desktop/native
npm start              # also in a Wayland session: the app then runs through XWayland
```

`npm start` carries the flag `--ozone-platform=x11`, which the desktop layer needs. The app writes its result to
`~/.config/Home Trial/trial-result.json`, or into the folder that `HOME_TRIAL_DIR` names.

### In a sandbox, without a graphics card

`scripts/kde.sh` starts a KDE Plasma desktop of its own, with its own home folder, which you see only in pictures. It never
touches your desktop. On Ubuntu 24.04 it needs:

```sh
sudo apt-get install --no-install-recommends plasma-desktop plasma-workspace plasma-workspace-wayland kwin-x11 kwin-wayland \
  xwayland kscreen libkf5screen-bin libkf5config-bin libkf5dbusaddons-bin kde-cli-tools breeze breeze-icon-theme dbus-x11 \
  xserver-xorg-core xserver-xorg-video-dummy libgl1-mesa-dri libegl1 x11-utils x11-xserver-utils xdotool wmctrl xterm \
  imagemagick fonts-noto-core
```

```sh
scripts/kde.sh start x11 2                                  # or: x11 1, wayland 1, wayland 2
scripts/kde.sh run env HOME_TRIAL_DIR=/tmp/trial npm start &
scripts/kde.sh shot picture.png
DISPLAY=:97 xdotool mousemove 804 174 click 1               # the mouse and the keyboard, on both kinds of session
scripts/kde.sh stop
```

In a Wayland session of KDE the app loads a small script into KWin, which tells it where windows are. A normal quit takes
it out. After a crash it stays in KWin's memory until you log out or start the trial again; it shows and changes nothing.

As root (in a container) Chromium's own sandbox does not start; `kde.sh` switches it off there. Outside the script, set
`ELECTRON_DISABLE_SANDBOX=1` yourself. The container shows how windows behave, never heat or how smooth the motion is.

### Without a person

`npm start -- --auto` runs every step that needs nobody, writes the result file and quits. `--cost-seconds=N` (2 to 3600)
makes the parts of the cost test shorter than their 120 seconds.

## For who changes it

| Where | What |
|---|---|
| `main.js` | the app: which try runs, the control window's calls |
| `lib/steps.js` | every word of the five steps |
| `lib/scenes.js`, `lib/corner.js`, `lib/lock.js`, `lib/cost.js` | the desktop, the corner, the lock screen, the measuring |
| `lib/kwin.js` | what KWin tells in a Wayland session |
| `ui/` | the pages |
| `../native/` | our own addon in Rust: X11 in `linux.rs`, macOS in `macos.rs` |

`npm test` runs the unit tests, `cargo test` in `../native` those of the addon. The workflow
[home-trial.yml](../../.github/workflows/home-trial.yml) builds the two Mac apps and tries the Apple silicon one on GitHub's Mac. It
publishes nothing. GitHub shows its **Run workflow** button only once the file is in `main`.
Anyone who may write to this repository can press it: Actions > Home trial > Run workflow. The files
of a run are gone after 30 days. The Intel app is built and checked there, but never started.
