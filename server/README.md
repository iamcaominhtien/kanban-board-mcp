# Kanban Board MCP — Server

The board's backend, a Cargo workspace. It serves the **REST API** the React UI uses, the live **event stream**
(`/events`) and the **MCP (Model Context Protocol)** server AI agents use, on SQLite (the default), PostgreSQL or
MySQL/MariaDB. It is one native program with no runtime to install; the desktop app ships it as it is.

How the crates fit together: [`docs/arch/backend-architecture.md`](../docs/arch/backend-architecture.md). Databases:
[`docs/guideline/databases.md`](../docs/guideline/databases.md).

## The programs

`kanban-server` is the program. What it does depends on its first words:

| Command | What it is |
|---|---|
| `kanban-server` | The HTTP server: REST, the `/events` stream and MCP over HTTP at `/mcp/`. It picks a free port on `127.0.0.1`, prints `READY port=<N>`, and reads the API secret from its standard input when `KANBAN_API_SECRET_STDIN=1` (what the desktop app does). |
| `kanban-server --runner` | The AI runner process. The server starts it itself (it sets `KANBAN_RUNNER=process` unless the variable is already set); you do not start it by hand. |
| `kanban-server mcp-stdio` | The stdio MCP server that editors and AI clients start. `kanban-server mcp-stdio --bridge` forwards stdio to the board's HTTP MCP endpoint with an AI run's token. |
| `kanban-server db <test\|migrate\|use> ...` | The `kanban-db` command line: test a database, copy the board between databases, point the app at one. It is the same program under the name `kanban-db` (a link to `kanban-server`). |
| `kanban-server --routes` | Prints the table of REST routes as JSON and exits. |

`kanban-mcp-stdio` is a small launcher that sits next to `kanban-server` and hands over to
`kanban-server mcp-stdio` with the same standard input and output. It exists so that MCP client entries made by
earlier versions (they name `kanban-mcp-stdio`) keep working.

## The crates

One crate per area, so an area builds and tests on its own. An area's REST routes and MCP operations live in its crate.
A crate depends only on the ones above it in this table; a call that has to go upward is a hook, declared in the lower
crate and registered in `crates/kb-app/src/hooks.rs`.

| Crate | What it holds |
|---|---|
| `kb-base` | What every area shares: configuration, time and JSON in the stored formats, errors as the REST API answers them, the router (`routes`), the actor context, the event bus, secrets, the API secret |
| `kb-log` | The application log (a size-rotating file) and its export |
| `kb-fuzzy` | The fuzzy-search scores (`ratio`, `partial_ratio`, `token_sort_ratio`, `WRatio`) |
| `kb-db` | The database: targets and engine, sessions, the 82 entities, the schema per engine, the 82 migrations, the change log |
| `kb-files` | The uploads folder, the draw.io editor that ships with the app, file responses |
| `kb-dbkit` | Probing a database, copying between databases, the `kanban-db` command, the database routes |
| `kb-notify` | The notification centre and its loop |
| `kb-doctext` | Docs text and access rules shared by the areas that touch Docs |
| `kb-draw` | Diagrams, sketches, canvases, screenshots and exports |
| `kb-docs` | The Docs space: pages, versions, links, the Recycle Bin, search, comments, import |
| `kb-board` | Projects, members, the project's git repository, tickets, workspaces, data backup, logs |
| `kb-ideas` | The Idea Space |
| `kb-skills` | The skills handed to AI agents, the MCP client installs, the Settings routes |
| `kb-ai` | The AI team's base: store, limits, guard, audit, quota, the link to the runner |
| `kb-ai-know` | Role packs, the board's own skills, memory, the knowledge base, plugins |
| `kb-ai-work` | Project environments, git worktrees, the pull request watcher, timeline, flow, activity |
| `kb-ai-run` | The Claude Code CLI and its stream, accounts and sign-in, launch, teams, runs, schedules, the runner |
| `kb-ai-scan` | The repository scan that proposes how a team should work |
| `kb-ai-api` | The AI team's REST routes |
| `kb-assist` | The assistants (Board AI, Docs AI, editor and ideas AI) and their routes |
| `kb-mcp` | The MCP server: JSON-RPC over stdio and HTTP, the tool list, the tools |
| `kb-app` | The app: the router of every area, the middlewares, `/events`, the static UI, what runs for the app's lifetime |
| `bins/kanban-server`, `bins/kanban-mcp-stdio` | The two programs above |
| `testkit` | The test harness: starts the built server on temporary folders, with HTTP, MCP and event-stream clients |
| `fake-claude` | A stand-in for the Claude Code command line, for tests |

## Build

Needs the Rust toolchain (`rust-version` in `Cargo.toml`).

```bash
cd server
cargo build -p kanban-server -p kanban-mcp-stdio -p fake-claude   # debug build, in target/debug/
cargo build --release --locked -p kanban-server -p kanban-mcp-stdio
```

The desktop app's own build, `desktop/scripts/build-server.sh`, runs the release build and a smoke test, and lays
the two programs out in `dist-server/kanban-mcp-stdio/`.

## Run in development

```bash
cd server
cargo run -p kanban-server       # prints READY port=<N>; the database is created and migrated on first start
```

The server opens the database named in `~/.kanban-board/config.json`. To keep a trial run away from your own data, give
it its own folders, as the tests do:

```bash
KANBAN_CONFIG_DIR=/tmp/kb/config KANBAN_DB_PATH=/tmp/kb/data/kanban.db cargo run -p kanban-server
```

It serves the built UI from `ui/dist` (or the folder `KANBAN_UI_DIST` names); for the UI in development run
`npm run dev` in `ui/` as well. The desktop app in development (`cd desktop && npm run dev`) starts
`target/debug/kanban-server`; `KANBAN_SERVER_BIN` names another program.

### As a web app, without the desktop build

Two scripts in `scripts/` run the board in a browser, on `127.0.0.1` only, with the board named in
`~/.kanban-board/config.json` (do not run them next to the desktop app on the same SQLite file):

- `scripts/web-dev.sh`: watch and reload on **this checkout**, uncommitted code included. The UI is Vite's dev server
  (`http://localhost:5173`, hot reload); the server (`127.0.0.1:8000`) is rebuilt and restarted when a `.rs` file changes
  (needs `cargo install cargo-watch --locked` or `watchexec`). `WEB_DEV_ISOLATED=1` uses an empty board in a temporary
  folder.
- `scripts/web-live.sh`: follows **`origin/main`**. It keeps its own clone in `~/.kanban-board/web-live/`, checks for a new
  commit every minute (`WEB_LIVE_INTERVAL`), builds only what changed (release server when `server/` changed, UI when
  `ui/` or `CHANGELOG.md` changed; the first build takes several minutes), swaps it in and restarts the server on
  `http://127.0.0.1:10001` (`WEB_LIVE_PORT`). Open tabs reload themselves unless you are typing. A failed build keeps the
  old version running. `web-live.sh install` makes it a macOS LaunchAgent (starts at login); `uninstall`, `status` and
  `once` are the other commands.

## Test

```bash
cd server
cargo build -p kanban-server -p kanban-mcp-stdio -p fake-claude     # the tests that go through HTTP or MCP start this build
cargo test -p kb-docs                                               # one crate
cargo test -p kb-docs --test test_docs                              # one test file
python3 scripts/test.py -p kb-docs -p kb-mcp                        # several test programs at a time (what CI runs)
```

Run the crates you changed, not the whole workspace. Tests that go through HTTP or MCP use `testkit`: it starts
`target/debug/kanban-server` (`KANBAN_SERVER_BIN` names another build) on a temporary folder with its own
`KANBAN_CONFIG_DIR`, `KANBAN_DB_PATH`, log, workspace and uploads folders, and it removes every `KANBAN_*` variable of your
environment, so a test never touches your data. Start servers in tests only through it.

PostgreSQL and MariaDB: `scripts/dev-databases.sh start` starts a local PostgreSQL and MariaDB (needs their server
programs installed) and prints the two URLs; give them to the tests as `KANBAN_TEST_POSTGRES_URL` and
`KANBAN_TEST_MYSQL_URL`. The tests that need them are skipped when the variables are not set. `scripts/dev-databases.sh stop`
removes them.

**Letting time pass.** In a debug build, when `KANBAN_TEST_CLOCK` names a file, the server, its runner process and the
stdio MCP server add the whole seconds in that file to the real time (`echo 28800 > clock` is eight hours later; a release
build has no such code). A reminder that falls in the quiet hours (22:00 to 08:00 by default) waits for their end, also
with a moved clock. Moving a board's time deletes what is then past its keeping time, by itself or when a page is opened
(ticket folders of closed tickets, notifications, Docs exports, the Recycle Bin), and starts the schedules that are due.
So **never move the clock on a board that holds a copy of real data**: its schedules start runs in the real repositories.
The clock is ignored, with a line in the log that says why, unless `KANBAN_CONFIG_DIR`, `KANBAN_DB_PATH` and
`KANBAN_WORKSPACE_ROOT` are all set to paths of a board of its own (these, `KANBAN_UPLOADS_DIR`, `KANBAN_AI_RUNS_DIR` and
`KANBAN_DATABASE_URL` name nothing in `~/.kanban-board` or `~/kanban-workspace`, and the workspace root does not hold those
two), `config.json` there names no other data, and the workspace folder in Settings is `KANBAN_WORKSPACE_ROOT`. When that
folder, the data folder or the database changes while the board runs, or a backup is imported, every process of the board
ignores the clock, a few seconds later at most, until the server is started again (`<clock file>.refused` holds the
reason; a stdio server that was running then needs a new start too).
A process that runs keeps the last number while the file is empty: write `0` to go back.
In a test: `Options { clock: true, .. }` and `server.clock().forward(24)`; in `e2e/`: `clock: true` on the scenario and
`await s.clock.forward(2)`, which moves the browser too. The crates that `scripts/check_clock.py` names read their time
through `kb_base::time::now()`; CI refuses a direct `Utc::now()` in them. Files on disk keep the real time, so a workspace
folder looks as old as the hours moved. A schedule more than two hours late (its catch-up time) is skipped, so go forward
to just after the slot. Going back, what was checked in the skipped hours is not checked again until real time passes it.

Format and lint before you finish a crate: `cargo fmt -p <crate>` and `cargo clippy -p <crate> --all-targets -- -D warnings`.

## `contract/`

Recorded files from the Python server (4.0.1) that the Rust server is held to. They are the expected values of the tests
and, for two of them, part of the build:

- `openapi.json`: every route and model. `cargo test -p kb-app --test route_coverage` compares it with the route table
  (`ROUTE_COVERAGE_STRICT=1` makes a missing route a failure too).
- `mcp-initialize*.json`, `mcp-tools*.json`: the MCP `initialize` and `tools/list` replies (the `-ideas` files are the
  ones with the Idea Space tools on). **`kb-mcp` embeds the `mcp-tools*.json` files and serves the tool list from them**, so
  a change to a tool's description or schema is a change to these files.
- `schema-sqlite.sql`, `schema-postgres.sql`, `schema-mysql.sql`, `alembic-head.txt`: the schema at the newest revision.
- `golden/`: recorded answers (HTTP and MCP), and the output of pure functions (scores, slugs, anchors, Markdown and HTML
  handling, schedule slots across clock changes, `pyjson`). The tests assert against them.
- `migrations/`: a database at each of the 82 revisions (`fixtures/`) and what upgrading it must give (`expected/`).

The Python server and the scripts that generated these files (`gen_*.py`, `export_contract.py`) are gone, and so is the
`PARITY_TARGET=python` mode of `testkit`. The recorded files stay as the regression baseline: do not regenerate them to
make a test pass; change one only when the behavior was meant to change.

## `e2e/`

A Playwright check of the real UI against the server: headless Chromium, one server per scenario on its own temporary
folders, 58 scenarios and over 1,000 steps. Each server gets a stand-in AI (`fake-claude` behind a `claude` script on its
`PATH`, a signed-in account, a sample git repository), so the AI screens run without tokens. It needs the built server
and stand-in (`cargo build -p kanban-server -p kanban-mcp-stdio -p fake-claude`), the built UI (`cd ui && npm ci &&
npm run build`) and Playwright installed globally (`NODE_PATH`).

| Scenarios | What they cover |
|---|---|
| 01–04 | first start, members, tickets (create, edit, parts, relations, move, filter, delete), attachments |
| 05–07 | Docs (pages, publish, versions, search, links, comments, bin, import), Markdown import, drawings (a sketch, a canvas; a diagram without its editor) |
| 08–11 | Idea Space, notifications, settings, live sync between two browsers |
| 13–16 | ticket lifecycle (won't do, reopen, pending, trash, sub-tickets), board views and filters, a ticket's items (criteria, sub-tasks, test cases, work log, links, activity), repository and branches (worktree, graph, merge) |
| 17–18 | file previews (PDF, Word, Excel, PowerPoint, CSV, JSON, Markdown, HTML, audio, ZIP), the Docs editor (slash menu, formatting, table, callout, math, code, find and replace, export) |
| 19–21 (`ai`) | Docs AI, the AI team (accounts, teams, runs, a question answered, the AI Team pages, Settings > AI, schedules, Board AI), the rest of Idea Space (matrix, evidence, Ask AI chat, settings) |
| 22 | appearance, workspace, database wizard, MCP integrations, logs, keyboard, follow bell, notification settings |
| 23–25 | a ticket's details (comments edited, deleted and restored, reopen undo), projects (edit name and colour, delete) and Stories, workspace and branches |
| 26–28 | Docs page actions (duplicate, move, rename, delete), history, diffs and the search page, comments and live edits, offline |
| 29 | the canvas editor: new canvas, pages and frames, zoom and map, keys and Escape, light and dark, notes, texts, arrows, the frame menu, comments, History, the code view (also in two tabs, with a lock), Present, embeds, Move to Docs, a Docs canvas page, Recently deleted and Undo, earlier versions and the notice after an AI change |
| 30–31 | sketches (`ai`), diagrams (a stand-in draw.io editor served by the scenario) |
| 32–34 | Idea Space: comments, research log, assumptions and test tickets, delete; capture, triage, merge, park, stages, promote, outcome; the Idea AI (`ai`: triage advice, Shape with AI, Draft with AI) |
| 35–37 (`ai`) | AI runs that fail, hang, are stopped, retried, restarted or messaged, sessions, accounts; the assistants (Board AI chats and insights, editor AI, Docs AI Ask, Write and history); knowledge base, lessons, notes, role packs, plugins, the repository scan, schedules, worktrees, the team page |
| 38 (`ai`) | a ticket's AI activity: the run card and the hand-over of its worktree (outputs to the Workspace, commit, the route changed per ticket, Merge, a conflict with main, discard) |
| 39–40 | Settings and system (the database move wizard to another SQLite file, a stopped copy and its AI help, the reconnect screen, the data folder, updates and the update notice); notifications (snooze, dismiss, clear, turn a kind off, unmute, the day card) and previews (xlsx charts, pptx shapes, connectors, tables and charts, the image viewer) |
| 41 | PostgreSQL and MariaDB for real: the move wizard SQLite → PostgreSQL → MariaDB with each card's fields, refused connections, copy, verify, switch; Edit connection; the reconnect screen while the server is down. Skipped unless `KANBAN_TEST_POSTGRES_URL` and `KANBAN_TEST_MYSQL_URL` are set (`scripts/dev-databases.sh start`) |
| 42 | tablet widths (1024×768, 768×1024) and both looks (Color, Black & white): no sideways page scroll, the key controls reachable, text contrast (WCAG AA) on the main screens |
| 43 | accessibility: axe (WCAG 2.1 A/AA) on nine screens, a keyboard-only walk (ticket, Docs page, Settings, every dialog with Esc), focus visible, returned and in order |
| 44–46 | rich Docs: highlights (select and highlight, the bubble, the list, Undo, limits, tablet and phone), links (to headings and blocks, the block hover card, the arrival mark, a gone block, Referenced by per block, `[[Page#` headings and blocks, search markers), states (save status, offline queue, merge and conflict by block, save failed, viewer) |
| 47 | a frame changed by hand on the canvas: into it and out, words, order, size, a thing placed freely, Undo to the first bytes; the rules of the earlier editor; a frame that draws itself (asked first, kept as it looks, its pin and its earlier version; a size alone keeps it running); a sign-in screen made from an empty frame with the insert list, with a picture, undone again; pictures that do not get in |
| 47b | the Properties tab, the layers and arranging inside a frame: every field of a button and Undo to the first bytes; align and equal gaps to one pixel; one colour, then "Change all" in every frame; rename, move, hide, lock, group; copy into another frame; keys inside a frame and on the plane; an overridden value; a frame that draws itself; a frame somebody else has; six window sizes |
| 47c | components and shared styles: a selection saved as a component, copies from the panel and the Insert list, hover in another frame, "Update copies" keeping each copy's words with one Undo; a shared colour and its Undo; an AI changing the styles meanwhile (Keep mine, Use theirs); deleting a component; one from another canvas; the panel's widths |
| 47d | links between frames: set in the editor, followed in Present (also to another page, with Back), kept after a reload, in the download and after an AI wrote the frame again; a link to a deleted frame says so and the frame is brought back; the same links on a phone |
| 48 | text kept: a word typed just before a reload (description, unsent comment), HTML comments in a page made from Markdown, numbered tasks as boxes |
| 49 (`ai`) | AI release: a criterion with its check, a recorded pass and fail, the old result gone after new words, review findings, the note at 390 px; the checks the board runs in a ticket's folder: passed on the commit shown, a failing line to read, an older result after a new commit; three approved tickets that the board starts by itself, in the order of what waits for what, all in without a click; the settings of the work alone |
| 49b (`ai`) | AI release: a release with three tickets is approved and gets its branch; the board starts its tickets by itself; a ticket whose run ended well joins by itself and the next one starts with its code; one that fails its checks is sent back, corrected, and joins with all of its work; a release is not done by hand; closing it keeps the branch |
| 52 | the test clock: two hours pass for the server and the browser, and a ticket says "2 hours ago" |
| 53 | AI from outside: two sessions listed by name, the name on a comment, its question answered in one click and read with `ask_person` check, an asker that is gone gets the answer as a comment |
| 54 | Home (`?home=1`): the board on the painting, a card and "New ticket" open the app, the period and the project are remembered, a ticket finished elsewhere moves to Done |
| 55 | The characters on Home: six of twenty move, "Movement" Calm and Still, battery, a resting team on the shelf |
| 56 | Widgets on Home: added, sized, moved, taken back and kept after a reload, by mouse and by keyboard |
| 57 | The ready layouts of Home: chosen, changed, kept apart and reset; a wish to AI kept, put back and refused; settings that Home follows |
| 59 | The lock screen of Home: the board on the locked page, its saved picture, and titles hidden in both |

Not covered: the real draw.io editor (not in the checkout), a real Claude sign-in. The desktop-only parts (OS
notifications, the dock/taskbar badge, the update flow) have their own check in `desktop/e2e`, run with
`xvfb-run -a npm run e2e` from `desktop/` (see `desktop/README.md`).

```bash
cd server/e2e
node run.mjs --target rust                 # all scenarios
node run.mjs --target rust --only 03,05    # some of them (by number)
node run.mjs --target rust --group core    # or ai
```

Screenshots and the report go to `e2e/report/` (`--report <folder>` elsewhere). `E2E_SOFT=1` keeps a scenario going
after a failed step.

How much of the UI the run covers: `E2E_MEASURE=1` records the controls each step acted on, the labels it showed and
the V8 coverage of the pages; `measure/report.mjs` matches them against the server calls and labels read from
`ui/src` and writes `report/measure/` (a summary, the lists of what is not covered, code coverage per file and in
HTML). Build the UI unminified for it, or the lines map badly. The baseline and the plan are in `docs/e2e-test-plan.md`.

```bash
cd ui && npx vite build --sourcemap --minify false && cd ../server/e2e
npm ci                                     # the coverage converter (monocart-coverage-reports)
E2E_MEASURE=1 node run.mjs --target rust && node measure/report.mjs
```

The scenarios were written against the Python server of 4.0.3 first. To compare again, check out its last commit
(`36352ea`) in a worktree, run `uv sync` in its `server/`, and run both: `report/diff.md` lists every step whose
answers or screen differ.

```bash
E2E_PYTHON_SERVER=/path/to/worktree/server node run.mjs --target both
```

`stress.mjs` measures the server under load: one project with 81 tickets and 445 Docs pages, N agents calling a mix of
MCP tools (paced at one call a second each, then as fast as they can) while a browser on the shared ticket sends
comments and times them; calls per second, latency per tool, CPU and memory of the server's processes, and every saved
comment looked for at the end. Build the release server first; a database server for `--db postgres|mysql` comes from
`scripts/dev-databases.sh start` (the run makes and drops its own database there).

```bash
cd server/e2e
KANBAN_SERVER_BIN=../target/release/kanban-server node stress.mjs --db sqlite --json sqlite.json
KANBAN_TEST_POSTGRES_URL=postgresql://kanban@127.0.0.1:55432/kanban_test KANBAN_SERVER_BIN=../target/release/kanban-server node stress.mjs --db postgres
```
