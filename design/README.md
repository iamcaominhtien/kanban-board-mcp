# Design

Redesign reference for the Kanban Board app (React UI in `ui/`), exported from the Claude Design canvas so it can be reviewed and implemented against without opening the canvas.

- **Canvas (design source of truth):** https://claude.ai/artifact/B3jiFjnoEL9erRN7QYRHj2
- **Canvas version exported:** `1794110641-1323` (82 desktop/web artboards; the newest — Docs comments, Diagrams, AI schedules, the two Preview boards, the two Settings boards (which replace the old Settings modal design), and the new Idea Space boards, the Sketch tool, AI where you work, the AI Team boards, the AI paused board, the AI Team Resources board, the AI accounts board, the Docs AI boards, the desktop menu bar, the guideline design, the Notifications board, the three AI wave boards the Story, Flow and Live commentary board and the AI sets up the commands board — are proposals; docs for earlier ones keep their original header version; docs for unchanged artboards keep their original header version, each `sha256` in the doc header and `MANIFEST.json` is authoritative) — see [`MANIFEST.json`](MANIFEST.json) for per-file sha256, size and export date.

> The **Canvas redo** page (gh-376, version `1797981347-e0c9`) is a proposal waiting for approval: [screens and states](screens/canvas-redesign.md), [named values](foundations/canvas-redesign-values.md), [clickable prototype](prototype/canvas/index.html), made by [`scripts/canvas-redesign/`](scripts/canvas-redesign/README.md).

> **Home, lock screen and AI characters** (gh-486, approved): 70 boards with their sources and pictures, listed in [`home/README.md`](home/README.md). The widget gallery is the board `WgTry`, and every widget is on `WidgetKit`.

> **Detailed design of the team's screens** (gh-487): every state and every move, playable, with exact values, in [`detail/README.md`](detail/README.md).

> **Board AI at work** (gh-534): seven general boards (the owner saw them being drawn, liked the direction and left the approval to the agents), in [`board-ai/README.md`](board-ai/README.md).

> The canvas also has a **Mobile** page (iOS-first designs for every screen). Those artboards are not exported to this folder yet.

## Implementing from these docs

Do not build from the Markdown and the PNGs alone. They are renders and extracted text, and they can miss states, labels and details that only the source shows. Open the board on the canvas (link above) or its `source/*.dc.html`, and check the code the board talks about before you rely on a claim: the boards are drawn against a version of `main` that has usually moved on (each doc says which). If the code and the board disagree, say so in the PR.

## Layout

| Path | Contents |
|---|---|
| `foundations/`, `components/`, `screens/` | One Markdown doc per artboard: verbatim text, notes, and PNGs inserted at the right spots |
| `images/<doc-name>/` | 2x PNG renders of each visual block (real fonts) |
| `source/*.dc.html` | Verbatim snapshots of the artboards; open directly in a browser. `source/support.js` runs the Home boards |
| `home/`, `images/home/` | Home and lock screen: what each board shows, and its 2x WebP picture ([`home/README.md`](home/README.md)) |
| `board-ai/`, `images/board-ai/` | Board AI: the script that writes its boards, and their 2x WebP pictures ([`board-ai/README.md`](board-ai/README.md)) |
| `MANIFEST.json` | Canvas version + sha256 of every source file |
| `scripts/export-mainboard-example.js` | Reference Playwright script used to render the images (paths are sandbox-specific) |

Each doc's header links to its source file and records the canvas version and sha256; each image section has a `Source:` line pointing at the matching block (HTML comment name first, line numbers approximate).

## Index

### Foundations

- [Theme & Typography](foundations/theme-and-typography.md)
- [Canvas redesign: named values](foundations/canvas-redesign-values.md)

### Components

- [Account Menu](components/account-menu.md)
- [Activity](components/activity.md)
- [Add / Edit / Delete Acceptance Criterion](components/add-ac.md)
- [Add Sub-ticket](components/add-subticket.md)
- [AI work on tickets](components/ai-ticket-work.md)
- [Attachments](components/attachments.md)
- [Sub-task Grouping](components/board-grouping.md)
- [Branches](components/branches.md)
- [Debug Space](components/debug-space.md)
- [Description — Markdown](components/description-markdown.md)
- [Drag & Drop](components/drag-drop.md)
- [Ticket Type Icons](components/icons.md)
- [Loading States](components/loading.md)
- [New Ticket](components/new-ticket.md)
- [Relations](components/relations.md)
- [Status Menu](components/status-menu.md)
- [Tags](components/tags.md)
- [Test Cases](components/test-cases.md)
- [Ticket Card](components/ticket-card.md)
- [Comments](components/ticket-comments.md)
- [Ticket Detail — with Sub-tickets](components/ticket-detail-parent.md)
- [Ticket Detail](components/ticket-detail.md)
- [Doc references in tickets](components/ticket-doc-refs.md)
- [Pending ticket](components/ticket-pending.md)
- [Reopen ticket](components/ticket-reopen.md)
- [Notification Toast](components/toast.md)
- [Workspace](components/workspace.md)

### Screens

- [Board AI — assistant & suggestions](screens/ai-board-assistant.md)
- [AI members — list & register](screens/ai-members.md)
- [AI project settings — running the teams, skills and plugins, memory, role packs, repositories, runner](screens/ai-project-settings.md)
- [AI accounts — sign in once, share between AI members](screens/ai-accounts.md)
- [AI — schedules](screens/ai-schedules.md)
- [AI paused — one clear state on every screen](screens/ai-paused.md) (supersedes D1 of the AI safety & cost board, which was deleted from the design when AI v2 removed the safety and approval layer)
- [AI Team — what the AIs are doing and how work moves](screens/ai-team.md)
- [AI Team — where people stepped in, and AI health](screens/ai-team-review.md)
- [AI Team — Flow: the Timeline view](screens/ai-team-timeline.md)
- [AI Team — Timeline: time, scope, motion, states](screens/ai-team-timeline-cases.md)
- [AI Team — Resources: what the running AIs use](screens/ai-resources.md)
- [AI where you work — ticket chat, @mentions & editor](screens/ai-where-you-work.md)
- [App loading](screens/app-loading.md)
- [Canvas — boards, notes and comments on one large plane](screens/canvas.md)
- [Canvas, redesigned: every screen and state (proposal)](screens/canvas-redesign.md)
- [Desktop — menu bar (macOS, Windows)](screens/desktop-menu.md)
- [Diagrams — draw.io](screens/diagrams-drawio.md)
- [Docs — page actions & history](screens/docs-actions.md)
- [Docs — comments](screens/docs-comments.md)
- [Docs — editor](screens/docs-editor.md)
- [Docs — empty, loading & errors](screens/docs-empty.md)
- [Docs — page view](screens/docs-page.md)
- [Docs — references](screens/docs-references.md)
- [Docs — search](screens/docs-search.md)
- [Docs AI — ask, write, read & edit](screens/docs-ai.md)
- [Docs AI — keeping docs true, proposals & control](screens/docs-ai-care.md)
- [Guideline — design of the user and administrator guide](screens/guideline-design.md)
- [List View](screens/list-view.md)
- [Login](screens/login.md)
- [Main Board](screens/main-board.md)
- [Members](screens/members-view.md)
- [Notifications — one place for what needs you and what happened](screens/notifications.md)
- [AI operations — hangs, the needs-you queue, quota, run history, project knowledge, worktrees](screens/ai-operations.md)
- [AI team & process — skills and plugins, role packs, workflows, review, arbitration, TDD proof](screens/ai-team-process.md)
- [Board AI & beyond — risk tiers, standing orders, the knowledge base, GitHub, marking the team](screens/ai-board-wave3.md)
- [Story, Flow by scope and Live commentary — a job the PM owns, one bar for what Flow shows, and the screens that ran without a design](screens/ai-story-flow.md)
- [Choose your database — SQLite, PostgreSQL or MySQL/MariaDB in Storage & backup, and moving data between them by a Settings wizard, a script or an AI helper](screens/ai-databases.md)
- [AI sets up the commands — the wizard's middle step: an AI reads the repo, tries each command, shows the proof and the environment it needed](screens/ai-repo-commands.md)
- [Forgot / Reset Password](screens/password-reset.md)
- [Idea Space — AI help](screens/idea-ai-help.md)
- [Idea Space — capture & triage](screens/idea-capture-triage.md)
- [Idea Space — the idea page](screens/idea-page.md)
- [Idea Space — promote & migration](screens/idea-promote-migration.md)
- [Idea Space — research log, workspace & activity](screens/idea-research-log-workspace-activity.md)
- [Idea Space — list, stages & matrix](screens/idea-space-views.md)
- [Preview — file types & states](screens/preview-types.md)
- [Preview — open & viewer](screens/preview-viewer.md)
- [Settings — MCP integrations](screens/settings-mcp.md)
- [Settings — pages & states](screens/settings-pages.md)
- [Settings — structure & navigation](screens/settings-structure.md)
- [Sign Up](screens/sign-up.md)
- [Sketch — paint-style drawing tool](screens/sketch-tool.md)
- [Splash - Cards animation (live)](screens/splash-animation.md)
- [Splash screen](screens/splash.md)
- [Timeline View](screens/timeline-view.md)

## Regenerating

Re-read the artboards from the canvas, compare sha256 against `MANIFEST.json`, and re-render any changed block with headless Chromium (`--no-sandbox --ignore-certificate-errors`, wait for `document.fonts.ready`, `deviceScaleFactor: 2`, clip to each visual block's bounding box). The canvas is the source of truth; if it changes, bump the version in `MANIFEST.json` and the doc headers.
