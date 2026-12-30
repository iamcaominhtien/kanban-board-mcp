---
title: Install and first run
part: 1
audience: [everyone, admin]
summary: Install the desktop app, or run the board from source, and create your first project.
reading: 5
---
Kanban Board runs as a desktop app (Windows, macOS and Linux installers) or as a local web server you start yourself. Both keep your data on your computer. The macOS app needs macOS 13 (Ventura) or later, the Linux app a 64-bit system with glibc 2.35 or later (Ubuntu 22.04, Debian 12, Fedora 36 or later).

## Install the desktop app

The installers are on the project’s Releases page, `github.com/iamcaominhtien/kanban-board-mcp/releases`. The app can also open that page for you: {menu:Help › Check for Updates…}.

1. Download the installer for your system: a `.dmg` on macOS (one for Apple silicon, one for Intel), a `Setup .exe` on Windows, a `.deb` or `.AppImage` on Linux.
2. **macOS:** open the disk image and drag **Kanban Board** to Applications. **Windows:** run the installer. **Linux:** `sudo apt install ./kanban-board_<version>_amd64.deb`, or make the AppImage executable and start it (without FUSE: add `--appimage-extract-and-run`).
3. Start **Kanban Board**. A splash screen shows while the local server starts.

!!! note "macOS"
    The macOS app is not notarized. The first time, right-click it and choose **Open**.

!!! note "Linux and the web version"
    The app reads the same settings file, `~/.kanban-board/config.json`, so it shows the data folder or database server you chose in the web version. Attachments live in the data folder, also when the board is in a database, so choose one before you switch. If you chose neither, the app starts with an empty board of its own: before you install, choose a data folder in the web version’s Settings › Storage & backup (type its full path, do not use `~`), then stop the web version.

!!! note "Linux: remove the app, or if it does not start"
    `sudo dpkg -r kanban-board` removes the deb; your data stays. If an AppImage does nothing when you open it, start it from a terminal to read why. On Ubuntu 23.10 and later prefer the deb, which needs no extra switch.

!!! note "Updates"
    The app checks for a newer release a few seconds after it starts and every 6 hours. A card appears in the corner only when a newer version exists. On Linux it only links to the release page. {Ch:desktop} describes the update flow.

## Run it from source

Use this to develop the app or to run it on a server. It needs the [Rust toolchain](https://rustup.rs) (the version is `rust-version` in `server/Cargo.toml`), and Node.js for the interface.

```bash
cd server
cargo run -p kanban-server      # prints READY port=<N>

cd ../ui
npm install
npm run dev        # http://localhost:5173
```

The database is created and migrated on first start. {Ch:self-hosting} lists the settings you can change with environment variables.

## Your first project

On a fresh install the app asks you to **Create your first project**. Give it a name (for example “Kanban Redesign”) and a short key (for example `KAN`). The key becomes the start of every ticket number, such as `KAN-12`.

!!! tip "Not sure where to start?"
    {Ch:quick-start} is a one-page quick start. It takes you from an empty project to a board with a ticket on it.

## If it does not start

The desktop app shows a **Connecting…** screen while the local server starts. If it never opens, press **Try again** on that screen, then see {ch:troubleshooting}. The logs folder is under {menu:Help › Open Logs Folder}.
