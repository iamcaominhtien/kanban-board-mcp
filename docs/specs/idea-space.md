# Idea Space (issue #203)

What shipped for the Idea Space redesign. The design is in [`design/screens/idea-*.md`](../../design/screens/); this page says how it was built, what the API looks like, and where the implementation differs from the boards.

## Model

| Thing | Where | Notes |
|---|---|---|
| Idea | `idea_ticket` (`IdeaTicket`) | Belongs to a project or to none (`project_id` nullable). `stage` is the source of truth: inbox, exploring, ready, building, parked, shipped, archived. |
| Page body | `idea_ticket.body` | Markdown, edited with the Docs editor. Built from the problem statement and description when an old idea was converted. |
| Assumption | `idea_assumption` | Text, impact (low / medium / high), status (untested / testing / validated / disproved), optional test ticket, `ai` mark. |
| Evidence | `idea_evidence` | Link, file, ticket, note, sketch, diagram or comment, attached to one or more assumptions. |
| Votes | `idea_vote` | One per person ("I want this"). |
| Comments | `idea_comment` | The old "microthoughts" were converted into comments. |
| Research log | `idea_log_entry` | Note, research, interview, experiment, finding, decision; pin; "Use as evidence". |
| Activity | `idea_ticket.activity_trail` (JSON) | Every entry has an author, a kind and, for page edits, a short before/after. |
| Ticket links | `ticket.from_idea_id`, `ticket.tests_assumption_id` | The lightbulb, the "From an idea" filter, the "Started as an idea" block and the test-ticket question read these. |
| AI | `idea_ai_settings`, `idea_advice`, `idea_digest` | Per-project switches (all on but weekly grooming, which a person turns on), advice with a reason and confidence, weekly digests. |

Readiness is computed, never stored (`models.idea_readiness`): only high-impact assumptions decide it; with none, every assumption must be validated; no assumptions is "Not started", never "Ready". With no high-impact assumption, the open one of the highest impact is the one to test next.

The stage follows readiness between two stages only: an Exploring idea that becomes ready moves to Ready, and a Ready idea that stops being ready moves back. Only a change of the readiness value moves anything, so an edit of the words does not. A Ready idea stays when a person moved it there without the checks, or when it came back because its ticket was deleted, until a person moves it to another stage. The change of readiness and the move are both recorded in Activity.

"Active" is Exploring, Ready, Building and Parked. A search matches the reason and note of an archived idea too, and the List shows archived matches after the others under Active; Stages, Matrix and the Ready filter show no archived idea.

## Capture, sources and similar ideas

- **Quick add** (`Alt+N`, or New idea): a title is enough. A picture, sketch, diagram, canvas or link can come with it. A picture is stored only when the idea is added; if that fails nothing is added and the dialog keeps everything. Drawings are deleted on Cancel, the files of a sketch too, unless the server gave no answer and the text may be saved. Escape or a click outside asks first when more than a title was entered. `Alt+N` does nothing while you type in a field or an editor; on text highlighted anywhere else in the places below it makes an idea of it.
- **Make idea** shows on text highlighted in a Doc, a ticket description, a ticket comment or a Docs comment. The idea quotes the text and keeps its place, so its source leads back there ("Go to the place in the Doc"). When the source was deleted or changed, a message says so.
- **Evidence**: pictures, drawings and links alone on their line are listed in the Evidence tab from the start, as "not used by an assumption yet". The tab's number is the number of cards: a piece counts once, however many assumptions use it.
- **Evidence on an assumption** is kept once per kind and reference: adding the same piece again changes nothing. A comment is kept as `comment:<id>` (of the idea) or `comment:<ticket>:<id>`, with its words and author as the title, so it can still be read after the comment is deleted. "Use as evidence" is on the idea's comments, and on the comments of a ticket that came from the idea or tests one of its assumptions; "Add comment, file, link or sketch" also lists the comments of the tickets the page mentions.
- **Test of an assumption**: a ticket made for it, or an existing one linked to it (`PATCH …/assumption-records/{id}` with `test_ticket_id`). Both ways the ticket's `tests_assumption_id` is set and an Untested assumption becomes Testing. A ticket names one assumption: linking it to a second one leaves the first. `null` unlinks it on both sides.
- **Diagrams** drawn on an idea's page belong to the idea (`item_kind` `idea`).
- **Similar ideas**: a likely duplicate shows its stage, how many assumptions were tested and how many people want it. "Add to it instead" writes the text and its source as a comment and counts you as a +1. An archived match says why it was archived and offers to restore it. Related tickets and Docs are links; a Doc also matches when the text says its title, in whole words. A Doc is a match only for people of its project.
- **Merging** adds the text and a line saying where it came from.

## The views

- **Header**: one row for all four views: the project switcher, the view tabs, search, and the actions. List shows the filter chips, the Source and Tag filters and the sort; Stages and Matrix show only what they use.
- **Switcher**: this project, All projects or No project, with their counts. All projects and No project are remembered while the sidebar's project stays the same; picking another project in the sidebar goes back to that project (and to its board).
- **Readiness bar**: validated is green, disproved is red (hatched in Black & white), untested and testing are grey. The legend is under the List.

### The conversion of existing ideas

Migration `f4a6b8c0d2e4` converts the old ideas once, after saving a copy of the database next to it (`kanban.before-idea-space-<date>.db`, only when there are ideas). See [the migration table](../../design/screens/idea-promote-migration.md) and its "As shipped" notes. Nothing is deleted: the old columns stay.

## Rules (kept from the design)

- AI only suggests. It never moves, edits, merges, archives or promotes an idea; text it writes is a draft a person adds. MCP gives AI members five tools: read ideas, read assumptions, read the activity, and add to the Inbox.
- A promoted idea is an ordinary ticket with a small lightbulb. An idea that is Building cannot be archived; ticket Done moves it to Shipped; "Won't do" returns it to Exploring (link cleared, promote again later); deleting the ticket returns it to Ready.
- Parking needs a date; a parked idea whose date has come returns to the Inbox once. Archiving needs a reason from a short list. Merge can be undone for 10 minutes. Every stage move can be undone (Z in triage).
- Viewers can add ideas, vote and comment; only members and admins move or edit ideas (`can_edit` on every idea).
- A comment or log entry is changed by its author, the idea's Owner or a project admin. So only a project admin or the current Owner changes the Owner (`403 owner_only`; `owner_locked` on the idea of someone who may edit it but not this). In a project with no admin who is a person, and for an idea with no project, anyone who may edit the idea changes it.
- A change of project (the picker, Keep, "No project", undo of a move) is refused (`403 would_take_over`) when somebody else has written on the idea, the person moving it may not set its Owner where it is, and could in the new place (as its admin, or because it has none). From no project, or from a project with no admin, every move stays open. Undoing a move leaves the idea where it is when the project it came from has been deleted.
- Everything works with AI off.

## REST API

`/api/idea-tickets` (basic CRUD, kept for the old board), and the new routes (see `server/api/idea_space.py`):

| Route | Does |
|---|---|
| `GET /space?scope=project\|all\|none&project_id&stage&active&q&source&tag&sort&similar` | The list, stages and matrix views |
| `GET /counts`, `GET /similar`, `GET /tag-suggestions`, `GET /by-ticket/{ticket}` | Switcher and badge counts, local duplicate search (no model), the ticket side |
| `POST /{id}/stage`, `/undo`, `/merge`, `/undo-merge`, `/vote`, `/outcome`; `POST /park-many` | Keep, Park, Archive, Restore, Merge, undo, votes |
| `PATCH /{id}/page`, `PUT /{id}/project` | Page body, details, title, tags, owner, effort guess, workspace retention; project |
| `…/assumption-records[/{id}]`, `/test-ticket`, `/resolve`; `…/evidence`; `…/comments`; `…/log`; `…/activity` | Assumptions, tests, evidence, comments, research log, activity |
| `GET /{id}/promote/preview`, `POST /{id}/promote` | The promote preview and Create (a person must press it) |

Rule errors answer `409 {detail: {code, message, …}}` (for example `not_ready`, `building_locked`, `park_needs_date`). The workspace folder of an idea uses the ticket workspace routes with the idea's key (`/tickets/IDEA-14/workspace`).

AI helpers (`server/api/idea_ai.py`, `/api/idea-ai`): `status`, `settings`, `advice` (+ `/state`), `shape`, `ask`, `prepare-ticket`, `digest` (+ `/run`).

## AI helpers

They use the project's Board AI member, so its limits, permissions and cost display apply, plus a daily cap of its own (Settings › Idea Space). Each call is metered (`idea_*` usage features) and written to the audit log. The ideas, comments and questions the model reads are fenced as data. Triage advice says nothing when the AI is not sure, and a merge target the local search did not offer is dropped. It is asked for with "Get advice" (30 ideas to a request), keeps up to three reasons and how many ideas and Docs it read, and stays on screen at the daily cap; reasons made from a Docs page are shown only to people who may read that page. "Ask" also reads the open assumptions of the ideas in view and the Docs they came from; its answer lists ideas, tickets and Docs, and offers "Create test ticket" and "Open the idea" as buttons a person presses. Tickets and Docs of a project the person is not in are not given to it. An answer that is not in the asked shape is refused ("did not answer"), never shown. The effort guess reads file names of the linked repository only, never contents, and is refused for an idea with no project. The weekly digest is computed locally (stale, similar, tests with no owner, parked due, waiting 14 days or more); when grooming is on and the AI may answer, it adds one sentence, and with no finding it is not asked. The server writes one on Mondays from 9:00 local time (it looks at start, every hour and at that moment), once a week per project; a Monday missed while the server was off is made up for once, one from before grooming was turned on is not. "Write it now" writes one at any time; from Monday 9:00 on it counts as the digest of that week.

**Ask AI** is the shared chat panel (`ScopedChat`, scope `idea`) docked on the idea page next to Shape with AI; only one of the two is open at a time. It reads the page, assumptions with evidence, comments and research log, and can draft new assumptions and a paragraph for the page, which a person adds with one click and can undo. It never moves, merges, archives or promotes. The Docs editor of the page also has `/ai`, Ctrl+J and the selection bar. Both honour this page's Idea Space switch and daily cap. Details in [`ai-where-you-work.md`](./ai-where-you-work.md).

## Where it differs from the boards

Every board was compared with the app in both themes; side by side pictures of every board of screens and states (not the text-only rule boards) are in `docs/ui-audit/2026-12-idea-space/compare/`, and the gap list next to them gives each row its state.

Decided in the plan:

- **Triage advice** stays behind "Get advice": it costs money only on a click.
- **A suggested split** on promote comes only from "Draft with AI"; otherwise there is one empty row.
- **The daily cap** is per project; ideas with no project have their own.
- **Weekly grooming** is off until somebody turns it on, and the Inbox offers to.
- **Kept although no board draws them:** the sidebar's hover behaviour, `IDEA-n` keys, the AI chip on rows, "Ask AI", and the idea's stage in the matrix's "Selected assumption" panel.

Choices the build made:

- **Shape with AI** is its own docked panel on the idea page (drafts with Add buttons, an AI chip until a person edits), not the shared ticket chat dock. It has an expand button and shows the cost under each answer. It names the team that answers, where the boards name a member.
- **Matrix**: the vertical axis is the impact. The horizontal axis follows the status first: untested and testing stay left of the middle, validated and disproved right of it; each piece of evidence moves a dot a little further right on its own side (`evidenceStrength`). Dots that would cover each other move aside inside their quarter, and one whose label has no room shows it on hover, focus or when selected. A dot has the colour of its idea's stage, as the Stages columns draw it, so a search does not change it; a disproved dot is red and is the first to get a label where there is room. The filter offers "All open ideas" and one entry per stage. After opening a test ticket, Idea Space reopens on the matrix of that project with the dot selected.
- **All projects and No project lists** show the project instead of Demand and Ticket; a promoted idea keeps its ticket chip beside the title. The filter row stays, though board 06 draws none.
- **Archived ideas in Stages** open from an "Archived" button in the header, not from the filter chips, because Stages has none.
- **A reload** comes back to the idea that was open, kept for the browser tab only; an address that asks for a Docs page, AI Team or Settings wins. An empty idea page says how to start writing; an idea that was deleted says it is gone.
- **Waiting is never endless**: "Ask about ideas" offers "Stop waiting" and gives a question up by itself after 330 seconds; Quick add and Promote say after 120 seconds that the server did not answer (the item may have been made: look before trying again). Leaving the page with a typed Park or Archive note asks first.
- **On a narrow window** (under 1180 px) the idea page's back button is an arrow only, so the header stays on one row.
- **Quick add** opens with `Alt+N` anywhere and with `C` inside Idea Space. Suggested tags are pressed to be added. The picture view also offers "Canvas" and "Details".
- **Somebody else writing** on the page is named while they type (kept in the server's memory only, until about half a minute after their last key); a person with view access only is never named, and the local user with no name shows as "Someone else".
- **"Make idea"** on a Docs highlight is a button of the highlight card, not of a dark bar.
- **Triage** advice has "Ask again" and names its team; the Park dialog has a note field, which "Back from parked" quotes.
- **A typed AI answer** offers no "Create test ticket".
- **Activity** also lists votes and research log entries. After an author in the log only "Owner" or "Admin" is shown. The log composer also has sketch, diagram and picture buttons.
- **A diagram** on the page keeps a "Text summary" row for people who cannot see it.
- **Settings**, under Team, says "The first team of this project that is not paused": idea turns are read-only whatever the team's Permission mode.
- **Promoting into another project**: the Project control inside the Promote dialog stays, and opens the small dialog of board 12. Its note names no ticket key, because the next one is not known.
- **Small state differences:** the delete question of a log entry says more than the board, and "Claude Code not found" offers "Open Members", not "Open settings".
- **Headers** show the app's notifications bell. With the log, workspace or activity open, "Park" and "⋯" are not there, so the tool icons move.
- **Triage** advice leaves the quote and the duplicate card under it, and Quick add with a similar idea also shows its related ticket and status.
- **Promote** carries evidence in the ticket's description, which is what the ticket page lists as attachments and links: files, pictures, links, sketches and diagrams under "Attachments from the idea" (a piece the page already shows is not listed twice; a file that is only a workspace path is named, not linked), and notes, comments and tickets under "Notes and comments from the idea". A ticket kept as evidence also becomes a "relates to" link when it is in the same project. Sub-tickets carry none of this. After an idea ships, its page asks Validated, Disproved or Not sure for each open assumption.
- **Weekly grooming** is not a ticket schedule: AI Schedules run an AI member on a ticket, so the digest has its own hourly check instead; a written digest shows on the List and in the Inbox of the project (not under All projects), and nobody is notified. Before there is one, only the Inbox says whether grooming is on, and offers to turn it on.
- **Open questions** of the design: "Ready" needs every high-impact assumption validated; the workspace folder follows the retention you pick (default: while open, then 30 days after it is closed); no price is shown for an AI action before a run has reported one.
