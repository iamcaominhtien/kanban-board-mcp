# Design check: Idea Space against its boards

Takes one screenshot of every Idea Space screen with the data the design boards draw, so the app can be compared with
`design/images/` side by side. It checks that each screen was reached, not that it looks right: a person or a reviewer
does that by opening both pictures. It is not part of CI.

## Run

From the repository root, after a build:

```bash
(cd server && cargo build -p kanban-server -p fake-claude)
(cd ui && npm ci && npm run build)
node server/e2e/design-check/run.mjs --out /tmp/idea-shots            # every state
node server/e2e/design-check/run.mjs --only list,matrix --theme bw     # some states, Black & white
```

Playwright must be installed globally or found through `NODE_PATH`; `python3` is needed to set the seed's dates. The server is a sandbox: its own temporary
folders and database (`../lib/servers.mjs`), and `fake-claude` for the AI screens. It never reads `~/.kanban-board`.

- `--only a,b`: these states only. An unknown name exits 2 and lists the names.
- `--out <folder>`: where the PNGs go (default: `idea-shots` in the system's temporary folder). A state that fails
  leaves no PNG.
- `--theme color|bw`: the two themes the app has.
- Exit code: 0 all shot, 1 a state or the set-up failed, 2 wrong arguments or nothing built.

## States and their boards

Pictures are 1368x880, with the sidebar at rest; a long screen shows its top (`page-embeds` is scrolled to the drawings). Board pictures are in `design/images/<folder>/`.

| State | Board | State | Board |
|---|---|---|---|
| `list` | `idea-space-views/04` | `quick-add` | `idea-capture-triage/02` |
| `switcher`, `list-all` | `idea-space-views/06` | `quick-similar`, `quick-picture`, `make-idea` | `idea-capture-triage/02` |
| `stages` | `idea-space-views/08` | `triage` | `idea-capture-triage/04` |
| `matrix` | `idea-space-views/10` | `triage-keep`, `-park`, `-merge`, `-archive` | `idea-capture-triage/06` |
| `archived`, `search-empty` | `idea-space-views/04` | `triage-empty`, `triage-back-from-parked`, `triage-viewer` | `idea-capture-triage/08` |
| `page` | `idea-page/02` | `promote` | `idea-promote-migration/02` |
| `page-embeds` | `idea-page/10` | `promote-not-ready` | `idea-promote-migration/14` |
| `page-no-assumptions`, `-stale`, `-disproved`, `-test-closed`, `-shipped`, `-no-project`, `-viewer` | `idea-page/08` | `promoted` | `idea-promote-migration/04` |
| `assumptions`, `assumption-open`, `evidence`, `comments` | `idea-page/04` | `board` | `idea-promote-migration/06` |
| `shape-empty`, `shape` | `idea-page/06` | `ticket` | `idea-promote-migration/08` |
| `log` | `idea-research-log-workspace-activity/04` | `triage-advice` | `idea-ai-help/03` |
| `workspace` | `idea-research-log-workspace-activity/06` | `ask`, `ask-answer` | `idea-ai-help/04` |
| `activity` | `idea-research-log-workspace-activity/08` | `digest` | `idea-ai-help/05` |
| | | `settings` | `idea-ai-help/06` |

Screens the boards draw that the app does not have yet have no state; the change that builds one adds it to `states.mjs`.

The data is in `seed.mjs`. Ages are relative to the moment of the run (ideas, and the run-cost idea's log, evidence,
comments and activity), so stale and parked ideas look the same next month. Shortly after midnight UTC an entry "2 hours
ago" falls under Yesterday in the activity list.

Where the pictures differ from the boards because of the data, not the app:

- `quick-similar` types more than the board does: its title alone is closest to the Inbox copy of the idea, which the
  board's quick add had not created yet.
- `page-viewer` has no picture of its own: it is the page of `idea-page/02` with the card of the read-only states.
- `shape-empty` is the panel before the first message; `shape` is the board's conversation, with the stand-in AI's answers.
- The stand-in AI gives every Inbox idea the same advice (Park).
- The matrix holds more dots than the board: the list boards need those assumptions for their readiness counts. Where
  they crowd, the app can draw a low-impact dot in the upper half; that is the app's placing, not the seed's.
- `promote` shows the blocked dialog of a not-ready idea; `promote-not-ready` shows it after "I understand, promote
  anyway" is ticked.
- Ticket keys and idea numbers are the sandbox's own.

`page-test-closed` closes the test ticket of the run-cost idea, and `promoted`, `ticket` and `board` promote it, so they
run after the states that show it as Exploring.
Do not compare pictures byte by byte.
