<p align="center">
  <img src="docs/assets/logo.svg" width="100" alt="Kanban Board MCP" />
</p>

<h1 align="center">Kanban Board MCP</h1>

<p align="center">
  A personal Kanban board with a polished React UI and a native Rust MCP server — built for AI agent integration.
</p>

<p align="center">
  <a href="https://github.com/iamcaominhtien/kanban-board-mcp/releases/latest"><img src="https://img.shields.io/github/v/release/iamcaominhtien/kanban-board-mcp?style=flat-square&label=release&color=2E6F40" alt="Latest release" /></a>
  <img src="https://img.shields.io/badge/React-18-61DAFB?style=flat-square&logo=react&logoColor=white" alt="React" />
  <img src="https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Vite-8-646CFF?style=flat-square&logo=vite&logoColor=white" alt="Vite" />
  <img src="https://img.shields.io/badge/Rust-1.94+-000000?style=flat-square&logo=rust&logoColor=white" alt="Rust" />
  <img src="https://img.shields.io/badge/axum-0.8-DEA584?style=flat-square" alt="axum" />
  <img src="https://img.shields.io/badge/MCP-1.27-FF6B35?style=flat-square" alt="MCP" />
  <img src="https://img.shields.io/badge/SQLite-003B57?style=flat-square&logo=sqlite&logoColor=white" alt="SQLite" />
</p>

---

## Watch it: a release that drives itself

One sentence says what should be true after the release. The AI team plans it, does the tickets and asks only when it has
to, and nothing reaches `main` before you press Go. About two minutes, narrated and captioned in Vietnamese. It is filmed from one
real run with a real AI on a made-up sample app, with the waiting cut short.

[![An AI team working through a release: watch the video](docs/demo/team-drives-itself/team-drives-itself.jpg)](docs/demo/team-drives-itself/team-drives-itself.mp4)

[team-drives-itself.mp4](docs/demo/team-drives-itself/team-drives-itself.mp4)

## Features

- **Board, List and Timeline** views with drag and drop, filters, search, and Review / Testing statuses.
- **Rich tickets**: WYSIWYG Markdown description (tables, task lists, code, images), acceptance criteria, sub-tickets, comments, links and blocks, estimates, dates, assignees, "Done requires" guards, test cases, a scratch Workspace and a Debug Space journal.
- **Docs space** per project: page tree, WYSIWYG editor stored as Markdown, versions with diff and restore, `[[page#section]]` and ticket references with backlinks, Recycle Bin.
- **Real git branches**: link a ticket to a branch, see its commits against `main`, check it out, use worktrees.
- **Idea Space**: quick capture, Inbox triage, assumptions and evidence, readiness, and promote-to-ticket.
- **Sketch and Canvas**: offline drawing (`/draw` anywhere you write) and a large plane for HTML frames, pictures and notes. Details: [Sketch](docs/specs/sketch-tool.md), [Canvas](docs/specs/canvas.md).
- **AI members and Board AI**: add Claude Code or an API-key model as a member and assign it tickets; it runs with live steps, asks back when it needs a decision, and stops at Review, under permissions, approvals, budgets, a kill switch and an audit log. Ask AI (Ctrl/Cmd+J), AI in every editor, Docs AI and scheduled AI runs, all switchable per project. Details: [AI where you work](docs/specs/ai-where-you-work.md).
- **MCP server**: 14 tools over stdio or HTTP, with annotations and fix-it error messages.
- **Local-first**: SQLite by default, or PostgreSQL 14+ / MySQL 8 / MariaDB 10.6+ with a verified move between them ([guide](docs/guideline/databases.md)). Also packaged as an Electron desktop app.

## Screenshots

### Board View
![Board View](docs/screenshots/board-overview.png)

### Ticket Detail — WYSIWYG Markdown with images
Write rich text (tables, task lists, code, pasted images); it is stored as plain Markdown.

![Ticket Detail](docs/screenshots/ticket-modal.png)

### Test Cases
Track pass / fail / running per ticket, including child tickets, and optionally block *Done* until every case passes.

![Test Cases](docs/screenshots/test-cases.png)

### Git Branches
Link a ticket to a real branch, see its commits against `main`, and check it out from the UI.

![Git Branches](docs/screenshots/git-branches.png)

### List View
![List View](docs/screenshots/list-view.png)

### Timeline / Gantt
![Timeline View](docs/screenshots/timeline-view.png)

## Quick Start

**From npm (no Rust needed; macOS, Windows x64 and Linux x64):**

```bash
npx @iamcaominhtien1905/kanban-board-mcp --open                                  # the board and its web UI
claude mcp add kanban -- npx -y @iamcaominhtien1905/kanban-board-mcp mcp-stdio   # the MCP server for Claude Code
```

**From source:**

```bash
cd ui && npm install && npm run dev     # UI on http://localhost:5173
cd server && cargo build -p kanban-server -p kanban-mcp-stdio && ./target/debug/kanban-server
```

The server needs the Rust toolchain (see `rust-version` in `server/Cargo.toml`), creates and migrates its database on first start, picks a free port and prints `READY port=<N>`. For the desktop app against this build: `cd desktop && npm run dev` (`KANBAN_SERVER_BIN` overrides the binary). More in the [Server README](server/README.md).

## MCP Tools

14 tools (19 with the Idea Space tools). Each write tool covers one area and takes an `action`; the tool description lists every action's parameters, and a wrong call is answered with what it accepts. Code: `server/crates/kb-mcp/`; the AI team lives in the `server/crates/kb-ai*` crates.

| Tool | R/W | What it does |
|---|---|---|
| `get_projects` | read | Projects, or one project with its members |
| `list_tickets` | read | Compact, paginated summaries (`status`, `priority`, `q`, `limit`/`offset`) |
| `get_ticket` | read | One ticket with recent activity (`activity_limit`, `activity_since`, `view='comments'`) |
| `docs_read` | read | Page tree, pages and sections, search, versions, comments, links check, diagrams and sketches |
| `board_wait` | read | Wait for board events after `since` instead of polling |
| `manage_project` | write | Create, update, add or remove members |
| `manage_ticket` | write | Create (with sub-tickets), update, delete, block, link, workspace, link docs |
| `ticket_items` | write | Comments, work log, acceptance criteria, sub-tasks, test cases |
| `ticket_branches` | write | Add, update, delete, check out real git branches |
| `docs_write` | write | Create, update (stale `base_version` rejected), edit sections, move, import, upload, diagrams, sketches |
| `knowledge` | write | Knowledge base and project memory |
| `ai_run` | write | Only inside an AI team run: ask a person, message another team, report |
| `ai_schedules` | destructive | List, create, update, preview, pause, resume, delete, run AI schedules |

**Idea Space tools** (off by default; `KANBAN_MCP_IDEA_TOOLS=1` exposes 5): `list_idea_tickets`, `get_idea_ticket`, `list_idea_assumptions`, `get_idea_activity_trail` and `create_idea_ticket` (lands in the Inbox as suggested by AI; only a person moves, merges or promotes ideas).

**Diagram previews.** A saved diagram is rendered by the draw.io editor in a hidden browser (the desktop app, or Chrome / Chromium / Edge via `KANBAN_CHROME_PATH`) using the editor address from Settings › Diagrams. The public diagrams.net is used only with `KANBAN_DIAGRAM_EXPORT=public`; `off` disables rendering. Without a renderer, a plain "Simple preview" is drawn.

**Conventions.** The server sends usage instructions on connect. Failures are real tool errors (`isError`) that say how to fix the call. Omitted optional arguments mean "unchanged" (`clear_fields` empties a field). Changes are attributed to the AI agent in the Activity tab.

## Connecting AI Agents

- **Easiest:** Settings → MCP integrations installs the `kanban` entry into Claude Code (User, Project or Local scope) or Antigravity, with Copy, Test connection and Remove.
- **Stdio** (VS Code, Claude Desktop): add to `mcp.json`. `kanban-mcp-stdio` hands over to `kanban-server mcp-stdio` beside it, so both binaries must sit together.

  ```json
  { "servers": { "kanban": { "type": "stdio", "command": "/path/to/kanban-board-mcp/server/target/debug/kanban-mcp-stdio" } } }
  ```

- **HTTP:** start `cd server && cargo run -p kanban-server`, then connect to `http://localhost:<N>/mcp/` (the trailing slash is required).

## Desktop App

Electron app with the UI, server and MCP stdio in one installer: macOS (x64 + arm64, DMG; not notarized, so right-click → Open the first time), Windows (x64, NSIS) and Linux (x64, AppImage and deb). It needs macOS 13 or later, 64-bit Windows 10 or later, or a 64-bit Linux with glibc 2.35 or later (Ubuntu 22.04, Debian 12, Fedora 36 or later). Download it from the [latest release](https://github.com/iamcaominhtien/kanban-board-mcp/releases/latest), or build it with `./build-desktop.sh` (Node 22.12+ and Rust).

### Linux

**Coming from the web version? Read this first.** The app reads the same settings file, `~/.kanban-board/config.json`. A data folder you chose in the web version is used by the app too, so you see the same board with its attachments. A PostgreSQL or MySQL database is shared as well, but attachments live in the data folder: choose one before you switch. If you chose neither, the app starts with an empty board of its own in `~/.config/kanban-board-desktop/`. To keep your board, before you install: in the web version open Settings › Storage & backup, choose a data folder (type its full path, for example `/home/<you>/.kanban-board/data`; do not use `~`), then stop the web version. Run one of the two at a time on the same data.

Ubuntu, Debian and others that use `.deb` (the recommended way; it adds the app to the menu):

```bash
sudo apt install ./kanban-board_<version>_amd64.deb
sudo dpkg -r kanban-board        # removes the app; your data stays
```

Other distributions (Fedora and so on), with the AppImage:

```bash
chmod +x Kanban-Board-<version>.AppImage
./Kanban-Board-<version>.AppImage
```

If double-clicking does nothing, start it from a terminal: the message there says what is missing.

- **A missing library** (`error while loading shared libraries`): install the GTK and NSS libraries of your distribution; on Fedora `sudo dnf install gtk3 nss alsa-lib mesa-libgbm`.
- **A message about FUSE:** start it with `--appimage-extract-and-run`.
- **A message about the sandbox** (Ubuntu 23.10 and later): use the deb. `--no-sandbox` also works, but it switches off the protection that keeps a web page in the app away from your computer.

It runs on X11 and Wayland. API keys and database passwords are stored encrypted, not in the system keyring; the key that opens them is `~/.kanban-board/ai-secret.key`, as in the web version, so keep that file when you move to another computer. When a new version is out, the app says so and links to the release page. It does not update itself: install the new file the same way. After a switch between the deb and the AppImage, install the MCP clients again in Settings (VS Code follows by itself). The Linux files start with the first release after 5.12.2.

## More Docs

[Server](server/README.md) · [UI](ui/README.md) · [Architecture](docs/arch/backend-architecture.md) · [AI guideline (Vietnamese, PDF)](docs/guideline/ai/huong-dan-dung-ai.pdf) · [Changelog](CHANGELOG.md)
