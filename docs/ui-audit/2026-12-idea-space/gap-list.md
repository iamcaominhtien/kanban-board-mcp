# Idea Space: gap list (design against the app)

Audited on 2026-12-23 at commit 72fadc0. Design: the canvas 515d3226 (its six Idea boards are byte-equal to design/source/Idea*.dc.html) and design/images/idea-*/.
App: built from the same commit, run in a sandbox server seeded like the design mock.
The earlier audit (docs/ui-audit/2026-11-design-audit) marked most of its findings fixed; this pass checked the boards again from scratch.

How each item was found: V = side-by-side screenshots; A, B = behaviour pass (HTTP, browser or code reading; B marks "[R]" reproduced and "[S]" code only).
Board column: the board (Views, Page, Capture, Promote, Work = research log, workspace and activity, AI) and the letter of its section, as in the file name `design/images/idea-…/NN-<letter>-….png`.
Path prefixes in A and B rows: UI/ = ui/src/components/ (A rows: ui/src/components/ideas/), SRV/ = server/crates/ (A rows: server/crates/kb-ideas/src/), AST/ = server/crates/kb-assist/src/.

139 open items: 52 different, 41 partly, 25 missing, 20 bug, 1 extra. 7 items closed without work.

Not checked: a real Claude CLI (AI screens ran on fake-claude), draw.io editing on the idea page. The canvas Mobile* boards were searched: none shows an Idea Space screen.

## P2 · Promoted ideas never lose files or their ticket link (3)

| id | kind | board | gap | where | fix hint |
|---|---|---|---|---|---|
| B-1 | MISSING | Promote E | Design: "Restoring the ticket from the Recycle Bin brings the link back" App: [R] Recycle Bin = Won't do. Won't do → restore leaves the idea Exploring with no link; the restored ticket still shows "Started as an idea"; promoting again made a 2nd ticket (KAN-8 and KAN-11 both from IDEA-4) | SRV/kb-ideas/src/idea_promote.rs:398-440 | relink on wont_do→open when `former_ticket_id` matches and the idea has no other ticket |
| B-2 | BUG | Promote E/G | Design: "The idea goes back to Ready… nothing was lost" App: [R] after promote with "Move" workspace, deleting the ticket deletes the idea's files (gone from both folders) | SRV/kb-board/src/tickets/delete.rs:56; idea_promote.rs:374,470 | move the folder back to the idea before removing the ticket's |
| B-31 | PARTLY | Work C | Design: "Keep while the idea is open, then 30 days after it is archived" App: [S] the 30 days count from the last file change, so an old folder can go at the first sweep after archive | SRV/kb-board/src/workspace/sweep.rs:50; mod.rs:216 | count from max(archive date, last change) |

## P3 · Who may change an idea (8)

| id | kind | board | gap | where | fix hint |
|---|---|---|---|---|---|
| B-8 | MISSING | Promote F | Design: "People who are not in Mobile App see only the key" App: [S] title, status, assignee are sent to everyone; the dialog still promises key-only | api/idea_space.rs:154-190 | strip ticket fields for non-members |
| B-12 | DIFFERENT | Promote G | Design: "Only members can promote. You can vote and comment on this idea." App: [R] viewer gets the Promote button and a full preview; only Create returns 403 | IdeaPage.tsx:152,224 | use `canEdit`; show the not-allowed state |
| B-16 | PARTLY | Promote I | Design: "Promote from an AI member is not allowed; a person must press Create" App: [R] REST promote with `X-Actor: agent` returns 201 (MCP has no promote tool) | api/idea_space.rs:126-150; api/idea_space_log.rs:216 | refuse the agent actor on promote |
| B-20 | PARTLY | Work F | Design: "You can edit or delete your own entry; owners can delete any" App: [R] no edit in the UI; a member edited and deleted another person's entry over REST | UI/ideas/IdeaDiscussion.tsx:436-465; api/idea_space_log.rs:134-155 | add edit UI; author/owner check (comments too: a viewer edited another's comment, idea_space_log.rs:57-75) |
| B-29 | PARTLY | Work E | Design: "Viewer: Only members can add to the log or put files in the workspace… 'You can read, not write'" App: [R] log blocked; a viewer created a workspace folder; UI passes `readOnly={closed}` only; no banner | IdeaPage.tsx:413,990-997; SRV/kb-board/src/api/workspace.rs | role check for IDEA- folders; banner |
| B-30 | PARTLY | Work E | Design: closed idea: "Adding entries and files is turned off" App: [R] log blocked; server still creates folders and accepts page edits on an archived idea (UI hides them) | SRV/kb-board/src/api/workspace.rs; idea_space/page.rs:100 | refuse writes server-side |
| A-3 | DIFFERENT | P-F, V-F | Design: "Members can edit"; "Anyone who can see the project can read and vote" App: **[run]** As a viewer: legacy PATCH idea 200, PATCH status 200, add assumption 200, DELETE idea 204 (new routes give 403). UI shows "Delete…" to viewers (it uses the legacy DELETE); title and project pill stay editable. | SRV/api/idea_tickets.rs:28-37,97-216; UI/IdeaPage.tsx:283-301,309-318,457-461; ui/src/api/ideas.ts:365 | Call `need_edit` on every legacy write route; disable these controls when `!canEdit`. |
| A-22 | DIFFERENT | C-D | Design: View only: Keep / Park / Merge / Archive disabled App: Banner shows, buttons and K/P/M/X stay enabled (server then refuses). Stages drag and Promote also have no `canEdit` check. | UI/Triage.tsx:380-406; UI/IdeaStages.tsx:55-143 | Disable buttons, keys and drag when `!canEdit`. |

## P4 · Two people editing one idea page (1)

| id | kind | board | gap | where | fix hint |
|---|---|---|---|---|---|
| A-4 | MISSING | P-D | Design: "Linh Pham is editing this page … Saving will ask which version to keep if both of you change the same text." App: **[run]** Two page saves from two people: both 200, the second silently replaces the first. No presence notice, no version check. | SRV/api/idea_space.rs:527; SRV/schemas.rs:640-661; UI/IdeaPage.tsx:873-975 | Send a base version with the page PATCH, 409 + choose-version dialog, plus an "is editing" notice. |

## P5 · Idea AI turns are read-only and obey their settings (6)

| id | kind | board | gap | where | fix hint |
|---|---|---|---|---|---|
| B-26 | BUG | Work F / AI G | Design: "The AI can write files only inside the idea's workspace… never changes the repository"; AI suggests only App: [S] every idea AI turn runs with bypassPermissions, no disallowed tools (only the force-push and rm -rf deny rules), cwd = the team's repo; idea text and comments go into the prompt. Ask AI chat shares the engine | SRV/kb-assist/src/assistant/engine/run.rs:134-135; engine/mod.rs:~470 | restrict tools to read-only for idea turns |
| B-43 | DIFFERENT | AI E/G | Design: switches "Read Docs and tickets", "Read the linked repository… file names, never contents"; "no effort guess" without a project App: [S] both switches are saved and never read; skill tells the AI to Grep/Read code; [R] effort accepted for a no-project idea (UI only hides the starter) | ideas.rs:34,119-144; engine/run.rs; skills/idea-shape | enforce by tool list and server check |
| B-44 | PARTLY | AI E/G | Design: "Uses that team's own limits and Permission mode"; "team's and board's limits apply as well" App: [S] always bypass; no team or board budget check for idea turns (usage is recorded) | engine/run.rs:134; engine/mod.rs:256-288 | use the profile's mode and budget check |
| B-45 | PARTLY | AI E | Design: "Daily cap for Idea Space" in project settings App: spend summed over all projects, compared with each project's cap (design wording is ambiguous) | ideas.rs:159-175,209 | decide: per project or one cap |
| B-55 | PARTLY | AI A3 | Design: shape from the idea; UI chips "comments, related Docs and tickets" App: server sends neither comments nor evidence or related items (the model may search by itself) | ideas.rs:552-575; IdeaAiPanel.tsx:475-492 | send them |
| B-56 | PARTLY | AI A7 | Design: "Drafts… from what the idea learned" App: input has assumptions but no evidence, comments or log | ideas.rs:642-650 | add them to the brief |

## P6 · Stage, readiness, list counts, search and activity rules (14)

| id | kind | board | gap | where | fix hint |
|---|---|---|---|---|---|
| A-1 | MISSING | V-D | Design: "An idea moves to Ready when it has enough tested assumptions" App: **[run]** All high-impact assumptions validated: readiness `ready`, stage stays `exploring`. No code moves a stage from assumptions; a Ready idea with a disproved assumption also stays Ready. V-F says Ready never *promotes* by itself, which is a different thing. | SRV/idea_tickets.rs:684-706; SRV/idea_space/stages.rs:17-27,150-228 | After every assumption add/edit/status/delete, move exploring↔ready from readiness and log it. |
| A-2 | DIFFERENT | V-B | Design: Chips "Active 14 · Exploring 6 · Ready 3 · Building 2 · Parked 3" (14 = sum, Parked included); a Parked row shows under Active App: **[run]** Active = exploring+ready+building. KAN: active 6, the 2 parked ideas are absent from the list and the count. Footer count is wrong too. | SRV/idea_space/mod.rs:45-50; SRV/idea_space/listing.rs:126,218 | Add parked to the Active bucket and filter (check other users of `ACTIVE_STAGES`). |
| A-9 | MISSING | V-A, C-E | Design: "Archived with a reason, searchable (“we already tried this”)"; "The reason is searchable." App: **[run]** Search by archive reason or note returns nothing, even under Archived; default Active search never finds archived ideas. | SRV/idea_space/listing.rs:48-64 | Add reason label and note to `matches_text`; let search include archived (or show "N in Archived"). |
| A-13 | DIFFERENT | V-C | Design: Switcher: "Kanban Board 14" (= Active 14), All projects 26 (counts read as active ideas; inferred from the frame) App: Shows `total` (every non-archived idea: Inbox, parked, shipped too). KAN shows 14 where active is 6. | UI/IdeaSpace.tsx:81,116-138 | Show the active count (after A-2). |
| A-27 | BUG | P-A | Design: Readiness: "If none is high-impact, every assumption must be validated"; rail says what is still open and what to test first App: **[run]** With only low/medium assumptions open: `high_open 0`, `next_id null`, so the rail reads "0 high-impact assumptions are not validated yet." and has no "Go to it". | UI/IdeaPage.tsx:429-449; SRV/model.rs:159-183 | Count the *deciding* set (all, when none is high) for text and `next_id`. |
| A-33 | PARTLY | P-F | Design: "Changes to stage, assumptions and readiness are recorded in Activity" App: Stage and assumption changes are recorded; readiness changes are not. | SRV/idea_tickets.rs:684-706 | Add a "Readiness: growing → ready" entry. |
| B-3 | BUG | Promote B | Design: "Promoted to KAN-251 · In progress · Tuan Vo" App: [R] shows the assignee's member UUID | SRV/kb-ideas/src/api/idea_space.rs:184; UI/ideas/IdeaPage.tsx:772 | send or resolve the member name |
| B-19 | BUG | Work D | Design: "Project · No project → Kanban Board" App: [R] "Project: <uuid> → <uuid>" (also "no project → <uuid>" on promote) | page.rs:36; idea_promote.rs:344 | write project names |
| B-33 | MISSING | Work D | Design: "Readiness Not started → Growing · first assumption tested" App: [R] no readiness entries | idea_space/assumptions.rs | log on readiness change |
| B-34 | PARTLY | Work D | Design: "Created · From Doc 'AI limits', as a quick idea" App: [R] "Idea created" | SRV/kb-ideas/src/idea_tickets.rs:253 | include the source |
| B-36 | PARTLY | Work D / AI G | Design: "By AI" filter App: [R] "Assumption added from the AI chat" is not in By AI (only page edits are flagged) | idea_space/activity.rs; assumptions.rs | set the ai flag on all AI entries |
| V-6 | DIFFERENT | List | "Active" count leaves Parked out; design counts it (14 = 6+3+2+3). |  |  |
| V-42 | BUG | Research log, Workspace, Activity | Activity logs "Testing → Testing" for a status patch that changed nothing. |  |  |
| V-45 | BUG | Promote | after promote the banner prints "In-progress" and no assignee; design "In progress · Tuan Vo · promoted 2 days ago". |  |  |

## P7 · Header, List, Stages and Matrix as designed (21)

| id | kind | board | gap | where | fix hint |
|---|---|---|---|---|---|
| V-1 | DIFFERENT | Header and shell (List, Stages, Matrix, Triage) | header shows the title "Idea Space"; design has only a bulb tile, then project switcher. |  |  |
| V-2 | DIFFERENT | Header and shell (List, Stages, Matrix, Triage) | view tabs have no icons; Inbox button has no tray icon and a green badge (design amber). |  |  |
| V-3 | BUG | Header and shell (List, Stages, Matrix, Triage) | at 1368 px the List header wraps (bell or filters go to a second row); Triage header is cut off on the right. |  |  |
| V-4 | DIFFERENT | Header and shell (List, Stages, Matrix, Triage) | Stages and Matrix show the stage-chip filter row; design does not. Matrix filters are Source/Tag; design has search + "All open ideas". |  |  |
| V-7 | DIFFERENT | List | active chip is dark filled (design outlined); "Ready" shows no 0. |  |  |
| V-8 | DIFFERENT | List | filters read "Source: all"; design "Source [All] / Tag [All] / Sort [Readiness]". |  |  |
| V-9 | DIFFERENT | List | Updated column shows "Nov 15"; design "38 days ago", "Yesterday". |  |  |
| V-10 | DIFFERENT | List | legend and count are stacked; design puts legend left and count right on one line. |  |  |
| V-12 | BUG | Stages | five columns overflow: Shipped is cut off at 1368 px. |  |  |
| V-13 | BUG | Stages | card key wraps as "IDEA-" / "2". |  |  |
| V-14 | DIFFERENT | Stages | extra subtitles on Exploring, Parked, Shipped (design: Ready and Building only); no column tint; cards show avatars + key, design a thumbs-up count; no empty readiness bar for "No assumptions". |  |  |
| V-15 | DIFFERENT | Matrix | disproved dot is a green square; design a round red dot. Other dots keep one colour per idea, as today. |  |  |
| V-16 | DIFFERENT | Matrix | a Testing assumption with 3 pieces of evidence sits in "Well supported"; design puts testing ones in "Test first". |  |  |
| V-17 | DIFFERENT | Matrix | side panel says "3 pieces" (design "2 comments, 1 picture"), no status dot, test ticket row has no title, status or assignee; extra footer count. |  |  |
| V-54 | DIFFERENT | List | the readiness bar also has a yellow testing segment in the List; the design's legend is green, red, grey. | ui/src/components/ideas/ideaShared.tsx:40 | draw testing as not yet tested |
| A-14 | DIFFERENT | V-D | Design: Stages: columns Exploring…Shipped, no filter chips; "Archived ideas are behind the Archived filter." App: **[run]** The list's chips are shown over Stages but do nothing except Archived (13 cards before and after clicking a chip). | UI/IdeaSpace.tsx:215,392 | In Stages show only the Archived toggle. |
| A-15 | DIFFERENT | V-E | Design: "Each dot is one assumption from any open idea"; dropdown "All open ideas"; dots include Building, Parked and Shipped ideas App: Only inbox+exploring+ready; no dropdown at all. | UI/IdeaSpace.tsx:219,392 | Load all non-archived stages and add the dropdown. |
| A-16 | PARTLY | V-E | Design: Side panel: "Evidence 2 comments, 1 picture"; test "KAN-241 · title · In progress · Tuan Vo" App: "N pieces"; test is a bare, non-clickable ticket id. | UI/IdeaMatrix.tsx:170-182 | Reuse a ticket card (title, status, assignee) and break evidence down by kind. |
| A-30 | DIFFERENT | V-C | Design: "It opens on the project you were last in." App: A scope saved in localStorage wins over the current project; after one visit, switching project does not change the scope. | UI/IdeaSpace.tsx:30-38,159 | Default to the current project; keep the saved scope only for All/No project, or reset on project change. |
| A-31 | PARTLY | V-C (sidebar, not spelled out) | Design: Idea Space sits in the sidebar beside the projects App: **[run]** While in Idea Space, clicking a project does nothing visible; only the Idea Space button toggles back. | ui/src/App.tsx:767-776; ProjectSidebar.tsx:103-105,188 | `handleSelectProject` also sets the main board. |
| A-32 | PARTLY | V-C | Design: "Assign from the list (“Assign”), from the idea page, or while triaging." App: Assign exists only in the All-projects list; the "No project" list has none. | UI/IdeaList.tsx:141-143,217-235 | Show the Project column in the `none` scope too. |

## P8 · Idea page layout, side rail and states (13)

| id | kind | board | gap | where | fix hint |
|---|---|---|---|---|---|
| V-18 | DIFFERENT | Idea page | the page is a boxed editor with a full two-row toolbar and word-count footer; design is a clean page, no toolbar. Largest visual gap. |  |  |
| V-19 | DIFFERENT | Idea page | idea page readiness bar has a yellow testing segment; design green and grey (red when disproved). |  |  |
| V-20 | DIFFERENT | Idea page | readiness text is shorter (no "one is being tested, one is untested"). |  |  |
| V-21 | DIFFERENT | Idea page | "AI help" is a grey card; design is a purple "Shape with AI" card naming the AI member, purple "Open chat". |  |  |
| V-23 | MISSING | Idea page | Linked has no related ticket. Related means a ticket mentioned in the page body (design: KAN-198 is mentioned there). |  |  |
| V-30 | DIFFERENT | Idea page states (design idea-page/08) | the no-assumptions card with "Add an assumption" and "Suggest with AI" (design idea-page/08) is missing or different. |  |  |
| A-11 | MISSING | P-B, P-D, V-F | Design: "When a test ticket is closed: … Did the test show that “…”? [Yes, validated][No, disproved][Not sure yet]" App: No such card on the idea page. The question appears only if someone opens that ticket's modal; closing it only writes an activity line. | UI/IdeaPage.tsx:679-863; ui/src/components/ideas/ideaLinks.tsx (TestsAssumption); SRV/idea_promote.rs (note_test_ticket_closed) | Add a banner for each assumption whose test ticket is done and still testing/untested, using the existing `/resolve` route. |
| A-34 | PARTLY | P-A | Design: "Start with “people choose a model by price” · Go to it" App: "Go to it" only switches to the Assumptions tab; it does not open or focus that row. | UI/IdeaPage.tsx:399-409,444-449 | Pass `focusId` to IdeaAssumptions. |
| A-36 | BUG | idea page | The Park button stays on an already Parked idea and does nothing (UI/IdeaPage.tsx:210-215). | ui/src/components/ideas/IdeaPage.tsx:210 | hide or turn into "Bring back" |
| B-7 | PARTLY | Promote F | Design: "Building · MOB-31 in Mobile App" App: promoted card has no project name | IdeaPage.tsx:761-784; UI/ideas/ideaShared.tsx:113 | add project name when it differs |
| B-9 | PARTLY | Promote E | Design: "You choose: try again, park, or archive" / G "KAN-251 was deleted… Promote again" App: text banner only, no action buttons; deleted vs dropped is guessed from the stage | IdeaPage.tsx:787-798 | add the buttons; store why the link was cleared |
| B-17 | MISSING | Promote F | Design: "Move this idea… To… Move idea" dialog App: the Project pill moves at once, no dialog or explanation | IdeaPage.tsx:366,460 | add the confirm dialog |
| B-18 | MISSING | Promote F | Design: "AI suggestions and drafts made for the old project are cleared" App: [R] advice still listed after the move, not stale | idea_space/page.rs:18-45 | delete advice and kept drafts on move |

## P9 · Assumptions, Evidence and Comments tabs (7)

| id | kind | board | gap | where | fix hint |
|---|---|---|---|---|---|
| V-25 | DIFFERENT | Assumptions, Evidence, Comments tabs | no "**We believe** …" wording; impact and status are dropdown controls, design coloured pills. |  |  |
| V-26 | DIFFERENT | Assumptions, Evidence, Comments tabs | evidence summary "n pieces" instead of "2 comments, 1 picture" + test chip; "Create test" has no flask. |  |  |
| V-27 | EXTRA | Assumptions, Evidence, Comments tabs | Edit and × buttons on every row; D three separate inputs for a link instead of one dashed "Add comment, file, link or sketch" row; D add row is input + select + button instead of "+ Add an assumption". |  |  |
| V-28 | DIFFERENT | Assumptions, Evidence, Comments tabs | test card lacks status, assignee, due date. |  |  |
| A-12 | MISSING | P-F | Design: "Evidence can be a comment, a file, a link, a ticket, a sketch or a diagram." App: No "comment" kind in the evidence form and no "use as evidence" on idea or ticket comments (only Log findings have it). | UI/IdeaEvidenceTab.tsx:14-21; UI/IdeaDiscussion.tsx:32-158 | Add "Use as evidence" on comments and a comment picker in the form. |
| A-17 | PARTLY | P-B | Design: Test card with title, status, assignee, due; "Add comment, file, link or sketch" App: Expanded row shows only the id + "Tests this assumption"; an existing ticket cannot be linked as the test (only Create test). | UI/IdeaAssumptions.tsx:314-348 | Show ticket details and add "Link existing ticket". |
| A-18 | PARTLY | P-E | Design: Sketches and diagrams "both count as evidence"; Evidence tab lists diagrams and pictures from the page App: Page scan matches only `sketch:` and `canvas:` (canvas is labelled "Diagram"); draw.io `diagram:dg_…` and pictures are never listed; diagram evidence needs a typed id. The idea page's diagram is also saved as a *doc* item ("Docs › title"). | UI/IdeaEvidenceTab.tsx:244-252; ui/src/components/diagrams/diagramRefs.ts:34; docs/editor/DocsEditor.tsx:319-325 | Scan `diagram:` and images; add a picker; give diagrams an idea owner. |

## P10 · Capture, sources and similar ideas (9)

| id | kind | board | gap | where | fix hint |
|---|---|---|---|---|---|
| V-31 | DIFFERENT | Capture | quick dialog: "+ tag" plus a separate "Suggested tags" row (design one row); three icons (design picture + brush); header icon and ×; footer text and Enter hint differ. |  |  |
| A-5 | BUG | C-A(2) | Design: "In a Doc, a comment, or a ticket description" (highlight → Make idea) App: **[run]** In a ticket description the button is completely covered by the Editor AI selection bar (same z-index, later in DOM), so it cannot be clicked when Editor AI is on. In read view the first drag only switches to edit mode and loses the selection. (Ticket comments and Doc read view work.) | UI/IdeaCapture.tsx:85-153; UI/ideas.css:699-701; ui/src/components/ai/editor/editorAi.css:3-5; ui/src/components/TicketModal.tsx:2050-2053; MarkdownEditor.tsx:912-925 | Add "Make idea" into the editor selection bar (or place it above the bar); keep a selection made in read view. |
| A-6 | PARTLY | C-A(2), C-E | Design: "In a Doc, a comment, or a ticket description" App: Docs comments (inline and page comments) have no `data-idea-source`, so no Make idea there. | only DocsPageView.tsx:1373, CommentsSection.tsx:697, TicketModal.tsx:2052 | Mark Docs comment bodies with `data-idea-source`. |
| A-7 | MISSING | C-A, C-B | Design: "The idea keeps a link back to the text and shows the quote"; "Go to the place in the Doc" App: Quote is shown, but there is no link: no "Go to the place…" in triage, and the doc/comment source under Linked is a plain span. | UI/Triage.tsx:304; UI/IdeaPage.tsx:537-557; UI/IdeaCapture.tsx:85-153 (no url stored) | Make the source line open the Doc / ticket comment from `sourceRef`. |
| A-19 | PARTLY | C-A(4) | Design: Picture / Sketch / Diagram / Link; "Draw on it"; "The picture is kept as evidence on the new idea. Paste with Ctrl V" App: No file picker (image icon only opens the text box), no Draw on it, no Link; a pasted picture goes into the description, not evidence; sketch/canvas are saved under owner `new-idea`, not the new idea. | UI/IdeaCapture.tsx:190-212,252-264,328-360 | Upload/preview the picture, add it as evidence after create, re-own drawings. |
| A-23 | PARTLY | C-B | Design: "Duplicate search runs on the title and text, against ideas, tickets and Docs"; card "Exploring · 2 of 4 assumptions tested · 4 people want it"; "Similar" chip on rows App: Docs hits are ignored in quick add and triage (triage card is ideas only); card lacks the assumption count; no "Similar" chip. | UI/IdeaCapture.tsx:184-185; UI/Triage.tsx:85,255-258,321-327 | Show doc hits and the missing fields. |
| A-24 | PARTLY | C-C, C-E | Design: "The reason is kept so the same idea is not rebuilt by accident"; "Others will see it when they search" App: **[run]** Similar-ideas returns archived ideas, but the UI does not show the reason, and "Add to it instead" drops the new text as a comment into the archived idea. | UI/IdeaCapture.tsx:184,236-250; SRV/idea_similarity.rs:172-260 | Return and show "Archived: reason"; offer restore instead of add. |
| A-26 | PARTLY | C-B | Design: "Merging adds this text and its source to that idea" App: **[run]** Text (and a quote) are appended; the source (Doc/ticket/author) is not. The +1 does work. | SRV/idea_space/merge.rs:51-60 | Append the source label/link. |
| B-46 | PARTLY | AI A1 | Design: "Finds ideas, tickets and Docs that look the same" App: server returns Docs; capture and triage show ideas and tickets only | UI/ideas/IdeaCapture.tsx:182-185; Triage.tsx:85-86 | show the Doc match |

## P11 · Triage, its dialogs and undo (10)

| id | kind | board | gap | where | fix hint |
|---|---|---|---|---|---|
| V-33 | DIFFERENT | Triage | header keeps List/Stages/Matrix tabs, Ask, New idea, bell; design has none of them, has the subtitle "Sort what came in. Aim for under two minutes." and a progress bar. |  |  |
| V-34 | MISSING | Triage | Triage list rows lack the "Similar" and "Back from parked" chips (the focus pane has the latter) and show long times; design "12 min", "Today". |  |  |
| V-35 | DIFFERENT | Triage | quote block green without italics and without "Go to the place in the Doc" (design amber). |  |  |
| V-36 | DIFFERENT | Triage | duplicate card flat, no nested idea card, no "2 of 4 assumptions tested", extra "Merge into it"; suggested tags dashed "+ ai" (design solid chips); related ticket is a link (design chip); "Open the page" link (design expand icon). |  |  |
| V-37 | DIFFERENT | Triage | dialogs differ from design capture/06: uppercase section labels and square buttons (design sentence case and pill chips), an extra close button, Park preselects "Next week" (design "In a month"), Keep shows an empty "+ tag" input (design tag chips), Archive preselects no reason, Merge search has no icon and one-line results. |  |  |
| A-8 | DIFFERENT | C-C, C-E | Design: "Merge can be undone for 10 minutes"; "Every decision can be undone"; "Z undo" App: Only undo for a merge is a 9 s toast. **[run]** Z after Merge calls move-undo → 409 `nothing_to_undo`; no error handler, and the "sorted" counter still goes down. | UI/useIdeaMoves.tsx:38-59; UI/Triage.tsx:106-109; SRV/idea_space/merge.rs:111-166 | Z after a merge calls undo-merge; keep an "Undo merge" action visible for 10 min. |
| A-20 | MISSING | C-D | Design: "Back from parked": "You parked this on 30 Sep. Your note then: “…”" + [Keep][Park again][Archive] App: Only a chip; the date and note are not shown (**[run]** the server does keep `park_note`). | UI/Triage.tsx:204,293-298 | Add the card from the activity entry and `parkNote`. |
| A-21 | PARTLY | C-D, C-E | Design: Waiting banner [Triage now][Park all for a month]; "Every decision can be undone" App: Banner exists only inside Triage (no "Triage now" outside); Park all has no undo and Z does not revert it; shown to viewers. | UI/Triage.tsx:119-126,210-222; UI/IdeaSpace.tsx | Show the banner on the home view; add bulk undo. |
| A-25 | DIFFERENT | C-C | Design: Merge "Also works across Inbox and active ideas" App: Building ideas (part of Active) cannot be merge targets. | UI/TriageDialogs.tsx:457,461 | Allow building targets, or state why not (check server `OPEN_STAGES` too). |
| A-35 | PARTLY | C-B | Design: "newest first"; the returned idea shows as "Today" near the top App: Inbox sorts by creation date, so a returned parked idea sits at its old place. | UI/Triage.tsx:57 | Sort by time it entered the Inbox. |

## P12 · The promote dialog and what it carries (8)

| id | kind | board | gap | where | fix hint |
|---|---|---|---|---|---|
| V-43 | DIFFERENT | Promote | dialog narrower; no rocket icon; uppercase labels and pill buttons (design sentence case + segmented control); Project reads without "(the idea's project)"; "Draft with AI" not beside Description; "Still to check" outside the preview; warning box and checkbox layout. |  |  |
| V-44 | DIFFERENT | Promote | evidence row "Stays on the idea; the ticket links to it"; design "Attachments and links". |  |  |
| B-4 | DIFFERENT | Promote A/D | Design: "Evidence: files, links, pictures → Attachments and links" App: [R] only file/link/sketch/diagram evidence, as markdown in the description; no ticket links or attachments; note/comment/ticket evidence dropped; the dialog row says "Stays on the idea; the ticket links to it" | idea_promote.rs:70-106,145; UI/ideas/PromoteDialog.tsx (carry rows) | add ticket links/attachments, make the carry row true |
| B-10 | PARTLY | Promote E | Design: "Did it work as expected? Your answer updates the open assumptions and is saved on the idea" App: [R] outcome stored; assumption states unchanged | SRV/kb-ideas/src/idea_space/page.rs:151-175 | ask per open assumption (needs a product choice) |
| B-11 | PARTLY | Promote A/G | Design: "(1 testing, 1 untested)" and "Test them first" App: neither | PromoteDialog.tsx:461 | add counts and a button that opens Assumptions |
| B-13 | PARTLY | Promote G | Design: "Could not create the ticket. Nothing was changed. Your edits are kept. Try again" App: one footer line with the server message; no title, no Try again | PromoteDialog.tsx:128-140,493 | add the state (also check promote is one transaction) |
| B-14 | PARTLY | Promote A/G | Design: "Suggested split (you can rename or remove each)" App: `split_suggestion` is always `[]`; one empty input unless "Draft with AI" | idea_promote.rs:172; PromoteDialog.tsx:62 | build a suggestion (decide the source) |
| B-15 | DIFFERENT | Promote A / AI A7 | Design: "Draft with AI"; description keeps what the idea learned App: [S] AI text replaces the whole description, dropping "Already confirmed" and "Attachments from the idea" | PromoteDialog.tsx:93-109 | replace the prose only; keep generated sections |

## P13 · The ticket and board side of a promoted idea (6)

| id | kind | board | gap | where | fix hint |
|---|---|---|---|---|---|
| V-46 | DIFFERENT | Board and ticket page | "From an idea" filter chip is on its own row; design inside the filter row, outlined. |  |  |
| V-47 | BUG | Board and ticket page | on Done cards the line-through also strikes the idea bulb; D the Feature type icon is a bulb and clashes with it (design: star). |  |  |
| V-48 | MISSING | Board and ticket page | ticket page has a yellow block in the main column; design a right-rail card "Started as an idea" (id, title, "4 people wanted this · 2 of 4 assumptions checked first", Open the idea / Idea log / Idea activity), a "To check before closing" checklist card and "Attachments from the idea". |  |  |
| V-49 | BUG | Board and ticket page | description "Already confirmed" shows "• ✓" double markers; repeats the title when the idea has no text. |  |  |
| B-5 | MISSING | Promote D | Design: "Attachments from the idea: Sketch, Diagram, Picture" block App: no such block on the ticket | UI/ideas/ideaLinks.tsx:101-180 | return the idea's drawings and pictures in by-ticket and list them |
| B-6 | PARTLY | Promote D | Design: "To check before closing · 0 of 2 · Test KAN-241 · In progress · No test yet · Create a test ticket" App: assumption list with "test KAN-x" or "no test yet"; no counter, no test status, no create action; test link works only for a ticket of the open project | ideaLinks.tsx:139-160; UI/TicketModal.tsx:2076-2082 | add counter, status, create button, cross-project open |

## P14 · Research log, Workspace and Activity (13)

| id | kind | board | gap | where | fix hint |
|---|---|---|---|---|---|
| V-39 | DIFFERENT | Research log, Workspace, Activity | design hides title, meta and right rail when a tool is open; tabs sit under the header. |  |  |
| V-40 | DIFFERENT | Research log, Workspace, Activity | log composer lacks "AI" and "Cancel"; entries have pin + trash icons (design ⋯ menu), no author role. |  |  |
| V-41 | DIFFERENT | Research log, Workspace, Activity | workspace populated state: path chip, "Keeps while the idea is open", "3 folders · 4 files · 229 KB", Refresh, table with "by Claude Code". |  |  |
| B-21 | DIFFERENT | Work E | Design: "Delete this entry? Its attachments are removed too… 'entry deleted'" (Delete / Keep) App: native confirm, other text; attachment files stay on disk; activity says "Log entry deleted (finding)" | IdeaDiscussion.tsx:458; SRV/kb-ideas/src/idea_space/log.rs:113 | own dialog; remove the uploads |
| B-22 | MISSING | Work F | Design: "Log entries are markdown and use the same editor, with Sketch and Diagram available" App: plain textarea with B/I/code/link | IdeaDiscussion.tsx:309-318 | use the Docs/page editor |
| B-23 | MISSING | Work B | Design: composer "Attach · Link to assumption · AI" App: no AI button | IdeaDiscussion.tsx:344-395 | add it |
| B-24 | PARTLY | Work F | Design: "AI members can add a Research or Finding entry when asked in the chat ('Save to log'), with the AI badge, never as someone else" App: only under Shape-panel answers, not in Ask AI chat; kind always research; author is the person | UI/ideas/IdeaAiPanel.tsx:423-433; UI/assist/ScopedChat.tsx | add to chat answers with a kind choice; set the AI author |
| B-25 | MISSING | Work C | Design: "Save to workspace… Saves as research/prior-art.md. It can only write inside this idea's folder" App: no such button anywhere | IdeaAiPanel.tsx:408-440; ScopedChat.tsx | add button + server write confined to the folder |
| B-27 | MISSING | Work C | Design: "Workspace is not set up yet… Open Settings" App: [R] API says `enabled:false`; UI never reads it and offers "Create folder" | UI/WorkspaceSection.tsx:340-366 | branch on `ws.enabled` |
| B-28 | DIFFERENT | Work E | Design: "The folder is gone… Nothing in the log is affected. Create it again" App: same generic "no workspace folder yet" | WorkspaceSection.tsx:340-366 | tell "removed" apart from "never made" |
| B-32 | PARTLY | Work A | Design: hover: "4 entries · 1 finding", "4 files · 229 KB", "14 changes" App: log count only; "the folder IDEA-n/ on disk"; "who changed what, and when" | IdeaPage.tsx:48-62 | add counts |
| B-35 | PARTLY | Work D | Design: text diff "edited +2 −1" with line changes App: counts, then the whole old and new blocks (first 600 chars each) | IdeaDiscussion.tsx:546-567; idea_space/page.rs:100+ | real line diff, no cut |
| B-37 | MISSING | Work D | Design: "Loading" state App: shows "No activity yet" (log: "Nothing logged yet") while loading | IdeaDiscussion.tsx:664 and IdeaLog empty state | check `isLoading` |

## P15 · Weekly digest (5)

| id | kind | board | gap | where | fix hint |
|---|---|---|---|---|---|
| A-10 | MISSING | C-E | Design: "One optional reminder: a weekly summary of ideas waiting and parked ideas due." App: Nothing ever writes it by itself: `groom` is called only by `POST /api/idea-ai/digest/run`. The card says "The first digest is written on Monday at 9:00, or now"; `docs/specs/idea-space.md` promises an hourly check. | AST/api/idea_ai.rs:402-411; AST/assistant/ideas.rs:695; UI/IdeaAiExtras.tsx:582-650 | Add the Monday 9:00 scheduler job (or remove the promise). |
| A-29 | DIFFERENT | C-E | Design: "Off by default; set under Settings › Idea Space." (weekly summary) App: **[run]** `weekly_grooming` is true by default (the spec says "all on"; "As shipped" does not list this as a difference). | kb-db/src/entities/idea_ai_settings.rs:40; migrations/m_c9d0e1f2a3b4_idea_ai_helpers.rs:18 | Default false (and decide what to do with existing rows); update the golden. |
| B-39 | MISSING | AI A/D | Design: "Mondays at 9:00… Writes a digest" App: [S] no scheduler; `groom` is called only by the manual route; the UI promises Monday | SRV/kb-assist/src/assistant/ideas.rs:695; api/idea_ai.rs:409 | hourly check in kb-app lifespan |
| B-40 | DIFFERENT | AI D | Design: "findings are counted on this computer and the AI adds one sentence": stale, merge pairs, tests with no owner, parked due; "no AI cost · read 14 ideas" App: the whole digest is model output; nothing counted locally; "Write it now" fails with AI off or capped. Skill kinds are hot/stale/ready/park but the card knows stale/merge/tests/parked/waiting; votes not sent; unusable answer is stored raw [R] | ideas.rs:695-725; assets/skills/idea-digest/SKILL.md; UI/ideas/IdeaAiExtras.tsx:582+ | compute the findings in Rust, AI only adds a sentence |
| B-41 | BUG | AI F | Design: "AI help is off: No AI buttons, chips or panels" App: [S] digest card ignores the off state ("Weekly grooming is on… Write it now") (grooming stays true when off [R]) | IdeaAiExtras.tsx:582+ (DigestCard early return) | return null when state is off |

## P16 · Triage advice and Ask about ideas (11)

| id | kind | board | gap | where | fix hint |
|---|---|---|---|---|---|
| V-50 | DIFFERENT | AI | Triage asks for advice with a "Get advice" button; the design shows advice with the Inbox (open question Q7). |  |  |
| V-51 | DIFFERENT | AI | Ask starter chips disappear after the first question (design keeps them above the input); the answer has no tinted card. |  |  |
| V-53 | BUG | AI | an answer that is not the expected shape is printed as raw JSON in the Ask panel (seen with fake-claude). |  |  |
| B-42 | BUG | AI F | Design: "Daily cap reached… Suggestions already made are still there" App: [S] row and card advice render only when state is `on`, so they disappear at the cap (server still returns them [R]) | IdeaAiExtras.tsx:255,312+ | show kept advice in `cap` |
| B-47 | BUG | AI F | Design: "The AI could not answer: Idea AI did not answer. Nothing was changed. Try again" App: [R] bad answer comes back 200 with `errors[]`; UI ignores it and says "0 suggestions" | IdeaAiExtras.tsx:163-175; api/ideaAi.ts:171 | show errors with Try again |
| B-48 | BUG | AI B | Design: advice for each new idea App: [R] more than 30 inbox ideas: the whole request is 422 | SRV/kb-assist/src/api/idea_ai.rs:216; Triage.tsx:239-241 | send in chunks of 30 |
| B-49 | PARTLY | AI B | Design: "Why… suggests Merge" bullets, target card "Exploring · 4 people want it / Open", "Read 14 ideas and 3 Docs · 12 s ago", "82% the same" App: Why repeats the one-line reason + cost + time; no card, counts or similarity | IdeaAiExtras.tsx:312-375; ideas.rs:362-380 | return reasons, target facts, read counts |
| B-50 | PARTLY | AI F | Design: "No suggestion. The AI did not find enough… so it left this one to you" App: row says "not sure"; the focus card shows nothing | IdeaAiExtras.tsx:312+ | render the `none` state |
| B-51 | MISSING | AI C | Design: "Create test ticket" button in the answer App: [S] UI and dialog exist, server only emits `open_idea` | ideas.rs:500-515; skills/idea-ask | add the action kind with assumption id |
| B-52 | MISSING | AI C | Design: "What should we test next?" from assumptions; "Read 14 ideas, 9 assumptions" App: [S] the model gets no assumptions; footer counts ideas only | ideas.rs:494 (`brief(i, None)`) | send open assumptions and count them |
| B-53 | PARTLY | AI C/G | Design: answers list "the ideas, tickets and Docs they used" App: only idea ids survive; ticket and Doc chips dropped | ideas.rs:518-531; IdeaAiExtras.tsx:391+ | keep typed sources |

## P17 · Shape with AI panel (4)

| id | kind | board | gap | where | fix hint |
|---|---|---|---|---|---|
| V-52 | DIFFERENT | AI | Shape with AI panel covers the page and its header buttons; design puts it beside the page. Header lacks the runner status; empty state lacks the four described starting rows. |  |  |
| A-28 | PARTLY | P-C | Design: "+ new chat"; Reading chips with "3 comments · 2 related Docs · repo name"; persistent starter chips; "Edit" drafts; step list + "18s · $0.01 so far"; "About $0.01 per answer"; [Open AI settings] on failure; [Choose a project] App: No new chat; generic chips; starters vanish after the first turn; no Edit on drafts; no steps or running cost; no price hint; turn error has only Try again; no-project banner has no button. | UI/IdeaAiPanel.tsx:117-122,289,457-480,496-540,564-603 | Add the missing controls. |
| B-38 | PARTLY | AI G/D | Design: "Everything it adds is marked with the purple AI chip until a person edits it" App: assumptions have the chip; AI-written page text has none | IdeaPage.tsx | chip on the page until edited |
| B-54 | BUG | AI A4 | Design: "Check what exists" in Docs, tickets, ideas, repo App: [R] items have no `kind`/`score`; UI prints "KAN-1 · NaN% similar" and clicking does nothing | ideas.rs:587-598; IdeaAiPanel.tsx:385-397 | add kind to the schema and drop the score |

## Closed without work

- V-5: Kept: the hover sidebar is the shell of the whole app.
- V-11: Kept: IDEA-n keys and the AI chip on rows are used to refer to and tell apart ideas.
- V-22: Kept: Ask AI is a feature added after the design (docs/specs/idea-space.md).
- V-24: No gap found: the page editor holds sketches (behaviour audit, code and run). Re-checked with embeds in P8.
- V-29: No gap: the AI chip on assumptions exists until edited.
- V-32: Covered by A-5, A-6, A-19 (Alt+N works).
- V-38: Covered by A-20, A-21, A-22.

## Found while building P1 (not in the counts above)

- LOG-RAW (bug, piece P14): the "Pinned finding" banner and the Activity line of a log entry show the raw markdown of the entry (`**5 of 8 members**`, `*after*`). The board shows plain text.
- PROMOTED-WHO (bug, piece P13): the "Promoted to KAN-n" card of the idea page shows the assignee's member id (a UUID), not their name (`ui/src/components/ideas/IdeaPage.tsx:772`).
