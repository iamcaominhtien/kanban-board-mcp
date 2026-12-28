# Standing requests (C6b)

Built by #542 (C6b). Board: `BoardAiRequests`.

How to read this page: open `requests.html` in a browser, no server or network needed; `requests.html?state=<id>` shows one state. `README.md` says how the pages, the lists and the names fit together, and what wins when two texts differ. The tables below are read from the page itself, so the page and its table cannot differ.

## Decided here

| What | Decided | The other choice, and why not |
|---|---|---|
| Two parts | The list on the left, “New request” always open on the right | A window for a new one: the first one would be hard to find |
| The button | “Show what it understood” | “Ask” or “Next”: nothing says that nothing is saved yet |
| The card | One sentence, then Runs, Reads, Changes; “Not saved yet.” until Save | Only the sentence: the days are what goes wrong most |
| The language | The card, the title and the answer are in the language of the wish; the words of the app are English | Everything in English (the example of #542 has an English card for a Vietnamese wish): the owner could not check it |
| “Every weekday” | For Monday to Friday, the days of the full round | “Every day”: at a weekend there is no round |
| A wish that would change something | “Changes: Nothing by itself. It asks you first.” | |
| A wish it will not do | “I never delete tickets. I can list them every Monday. Shall I?” with “Yes, list them” and “No”. Yes shows a normal card, it does not save | A refusal without a way on |
| A day without a round | Offers the next day that has one, with the way to the settings | An error |
| Too vague | One question back, and the words stay in the field | A guess that looks right |
| How long a wish may be | 500 characters | No limit: #542 has none. It is one sentence of a person, and it goes into the turn of the round each time |
| The last result | One line, at most 400 characters, then “Show all of it” | The whole text: ten requests would be ten pages |
| Who wrote it | “An Nguyen wrote”, or “You wrote”: a request belongs to the project (#542) | “You wrote” for all, as the board first had it |
| What a request writes | “It writes here, for everybody in this project, and in your note on Home.” | “It writes to you”: the others see it too |
| Delete | A window asks once more | Undo for ten seconds: the results go with it |
| Change | The words go back into the field, the old one stays on until the new card is saved | Switches for the days: the sentence and the days could then differ |

## Rules

- 10 requests that are on for each project. The eleventh can be written, and Save waits until one is turned off.
- A switch counts at once, with no window.
- “Held back by your limit” is not a failure: it is tried with the next full round, once.
- After three failures one after the other it turns itself off, says so and keeps “Why it failed”.
- The person who wrote it left the project: it is off, and somebody else can turn it on as theirs.
- A date for once: after it has run it is off.
- Without AI nothing can be understood and nothing runs: the page says why, with the way to change it.
**Writing one**

- The window of the app has one draft for each project; it stays while the person goes to another tab of Board AI and is gone when the app is closed. From the chat the words come along without being stored.
- The field grows with the text up to 200 px, then it scrolls. While Board AI reads the wish the field cannot be changed; typing afterwards closes the card, because the card is for the old words.
- Reading a wish takes at most 60 seconds, with the model of the settings. After that: “Couldn't read your wish. Your words are still here.”
- “Yes, list them” and “Yes, on Mondays” put the offered words into the field and show their card at once, without a second question to the AI.
- A day without a round and one with it (“Mondays and Saturdays”): the offer has only the days with a round.
- The same wish exists: “Keep the old one” leads to it, “Show the new one” shows the card, and then both can stand.
- The card for a change says what it replaces. The old one stays on until “Save”. A change keeps the place, sets the failures to 0 and takes the last result away, because it belongs to the old words. It does not count itself among the ten, and it is not “the same one”.

**The words of the card**

| Line | Words |
|---|---|
| Runs, some days | “Fridays, with the round at 08:00”, “Mondays and Thursdays, with the round at 08:00” |
| Runs, Monday to Friday | “Weekdays, with the round at 08:00”; all seven: “Every day, with the round at 08:00” |
| Runs, once | “Once, on Friday 16 October, with the round at 08:00” |
| Reads | `open` “All open tickets”, `changed` “What changed in the last 14 days”, `questions` “The open questions”, `runs` “The runs of the teams”, `log` “The log”; several with commas |
| Changes | “Nothing by itself”, or what it may suggest and “It asks you first.” |

**The list**

- On first, then off; in each the newest first. Ten can be on; there is no limit for those that are off.
- Everybody who may write in the project can turn one off, change it or delete it, and the result is there for everybody. Only the person who wrote it gets it in the note.
- The note shows the first two results, then “and 3 more”. A failure is not in the note, it stands in the list.
- A failure is a round that worked and gave no usable result for this request. AI help off, no account, a paused project and the limit are none: they change neither the switch nor the failures, and the line says what it waits for.
- A round that somebody starts by hand runs what is due that day, once.
- When two people save the tenth at the same time, the second gets the card of ten again (`requests.card.ten_understood`).
- A result that is longer than its line ends with “…” and “Show all of it”. Delete takes the last result with it.
- A line such as “Changed.” or “Off. It keeps its words and its last result.” stays until the page is opened again.

## What the page needs from the server beyond the ticket

- `POST …/requests/draft` answers with one of: a card; `{refused, offer}`; `{question}` when it is too vague; `{twice, card}` when the same one exists.
- The last three errors of a request: `errors: [{at, text}]`.
- `last_state`: `ok`, `failed`, `held`, so that the page need not read `last_result`.
- `days` that have a full round now, for the line “Runs”.
- `offer` is a whole card with its words: `{text, understood, days, needs, yes_label}`. `{twice: id, card}` has the new card beside the old request.
- `changes`: a sentence or null, in the draft only. It is not stored: what a request may do is decided each time (#536).
- `PATCH` keeps the id. 409 when ten are on.

## Before and after

`requests.html?state=requests.list.normal&before=1`: today the owner writes the same question into the chat each week.

<!-- made by check.mjs --write: do not edit below -->

## Part: requests.list

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `normal` | the page opens while this is so; or click on “Standing requests” (from desk.page.normal); or click on “Standing requests” (from log.page.normal); or the pointer leaves (from hover); or Tab goes on (from focus); or click on the switch (from turned_off); or Enter, Esc or click on “Not now” (from delete_asks); or the page is opened again (from deleted); or the round ends (from running); or the next time it works (from failed_once); or it fails 3 times in a row (from on_again); or the next round does it (from held); or a day of it has a round again (from no_day); or the project goes on (from paused); or somebody turns it on (from author_left); or 10 s pass (from changed); or the answer arrives (from loading); or the connection is back (from offline); or the right is given (from no_right); or click on “Cancel” (from requests.card.changing); or click on “Cancel”, or Esc (from requests.card.change_understood); or click on “Cancel”, or Esc (from requests.card.change_failed); or click on “Cancel”, or Esc (from requests.card.change_save_failed); or the page is opened again (from requests.card.changed_saved); or the page is opened again (from requests.card.saved); or click on “Standing requests” (from aisettings.page.normal) | click on the switch of the first request → turned_off; the request to turn it off fails → switch_failed; click on “Delete” → delete_asks; click on “Change” → changing; the project is paused → paused; click on “Why it failed” → why_failed; click on the switch of the third request → on_again; the pointer is over the switch → hover; Tab to the switch → focus; the round starts → running; click on “Today” → normal; click on “Log” → normal; click on “Settings” → normal; somebody else turns one off → changed; the connection is lost → offline | board_request: text, understood, days, needs, state, by, last_run_at, last_result, failures | Tab goes through On/Off, Change and Delete of each request, then the field and its button |
| `none` | the page opens while this is so | a wish is typed → typing | no board_request | Tab goes through On/Off, Change and Delete of each request, then the field and its button |
| `one` | the page opens while this is so | a wish is typed → typing | one board_request | Tab goes through On/Off, Change and Delete of each request, then the field and its button |
| `ten` | the page opens while this is so | a wish is typed → ten_on | 10 rows with state `on`; those that are on stand first, then those that are off, the newest first | Tab goes through On/Off, Change and Delete of each request, then the field and its button |
| `ten_one_off` | the page opens while this is so; or one request is turned off, or 10 s pass (from ten_switch) | click on the switch of the last request → ten_switch | 10 rows with state `on`, and one that is off | Tab goes through On/Off, Change and Delete of each request, then the field and its button |
| `ten_switch` | click on the switch of the last request (from ten_one_off) | one request is turned off, or 10 s pass → ten_one_off | 409: 10 are on | the switch keeps the focus; it stays off |
| `hover` | the pointer is over the switch (from normal) | the pointer leaves → normal; the pointer is let go → turned_off | board_request: text, understood, days, needs, state, by, last_run_at, last_result, failures | Tab goes through On/Off, Change and Delete of each request, then the field and its button |
| `focus` | Tab to the switch (from normal) | Enter or Space → turned_off; Tab goes on → normal | board_request: text, understood, days, needs, state, by, last_run_at, last_result, failures | the switch has the focus; Space or Enter turns it |
| `turned_off` | click on the switch of the first request (from normal); or the pointer is let go (from hover); or Enter or Space (from focus); or click on the switch (from switch_failed); or click on the switch of the first request (from too_long); or click on the switch of the first request (from long) | click on the switch → normal | state (`off`) | the switch keeps the focus |
| `switch_failed` | the request to turn it off fails (from normal) | click on the switch → turned_off | board_request: text, understood, days, needs, state, by, last_run_at, last_result, failures | the switch keeps the focus |
| `delete_asks` | click on “Delete” (from normal); or click on “Delete” (from delete_failed); or click on “Delete” (from once_done); or click on “Delete” (from once_missed) | click on “Delete” → deleted; the request fails → delete_failed; Enter, Esc or click on “Not now” → normal | board_request: text, understood, days, needs, state, by, last_run_at, last_result, failures | the focus goes to “Not now”; Tab stays in the window, Esc closes it |
| `deleted` | click on “Delete” (from delete_asks) | the page is opened again → normal | DELETE …/requests/{id} | the focus goes to the switch of the next request |
| `delete_failed` | the request fails (from delete_asks) | click on “Delete” → delete_asks | board_request: text, understood, days, needs, state, by, last_run_at, last_result, failures | the focus goes to “Delete” |
| `running` | the round starts (from normal) | the round ends → normal; it cannot be done → failed_once; the limit is reached → held | a row of `rounds` without ended_at, and the request is due | Tab goes through On/Off, Change and Delete of each request, then the field and its button |
| `failed_once` | the page opens while this is so; or it cannot be done (from running) | the next time it works → normal | failures (1 or 2) | Tab goes through On/Off, Change and Delete of each request, then the field and its button |
| `why_failed` | click on “Why it failed” (from normal) | click on the switch of the third request → on_again | the last three errors | the focus goes to the heading of the request |
| `on_again` | click on the switch of the third request (from normal); or click on the switch of the third request (from why_failed) | it fails 3 times in a row → normal | state (`on`), failures (0) | the switch keeps the focus |
| `held` | the page opens while this is so; or the limit is reached (from running) | the next round does it → normal | the 5-hour or the week limit; failures stay 0 | Tab goes through On/Off, Change and Delete of each request, then the field and its button |
| `too_long` | the page opens while this is so; or click on “Show less” (from result_open) | click on “Show all of it” → result_open; click on the switch of the first request → turned_off | last_result: the row shows 400 characters and “…”, the board keeps all of it | Tab goes through On/Off, Change and Delete of each request, then the field and its button |
| `result_open` | click on “Show all of it” (from too_long) | click on “Show less” → too_long | last_result, whole | the focus goes to “Show less” |
| `once_done` | the page opens while this is so | click on “Delete” → delete_asks | days is a date that is over; last_run_at | Tab goes through On/Off, Change and Delete of each request, then the field and its button |
| `once_missed` | the page opens while this is so | click on “Delete” → delete_asks | days is a date that is over, without last_run_at | Tab goes through On/Off, Change and Delete of each request, then the field and its button |
| `no_day` | the page opens while this is so | click on “Change the days in Settings” → normal; a day of it has a round again → normal | none of board_request.days has a round (ops.board_ai.days, weekend) | Tab goes through On/Off, Change and Delete of each request, then the field and its button |
| `paused` | the page opens while this is so; or the project is paused (from normal) | the project goes on → normal | the project is paused; failures stay as they are | Tab goes through On/Off, Change and Delete of each request, then the field and its button |
| `ai_off` | the page opens while this is so | click on “Turn it on in Settings” → ai_off | ops.board_ai.ai (off): state stays as it is | Tab goes through the switches and “Delete”, which work; “Change” and the field cannot be used and say why |
| `no_account` | the page opens while this is so | click on “Connect an account” → no_account | no Claude account is connected: state stays as it is | Tab goes through the switches and “Delete”, which work; “Change” and the field cannot be used and say why |
| `author_left` | the page opens while this is so | somebody turns it on → normal | by: a member who is not in the project any more | Tab goes through On/Off, Change and Delete of each request, then the field and its button |
| `changed` | somebody else turns one off (from normal) | 10 s pass → normal | the event `board_request` | the focus stays where it was |
| `loading` | the page opens while this is so; or click on “Try again” (from load_failed) | the answer arrives → normal; the request fails → load_failed | board_request: text, understood, days, needs, state, by, last_run_at, last_result, failures | the field can be used; the list has nothing to reach |
| `load_failed` | the request fails (from loading) | click on “Try again” → loading | board_request: text, understood, days, needs, state, by, last_run_at, last_result, failures | the focus goes to “Try again” |
| `offline` | the page opens while this is so; or the connection is lost (from normal) | the connection is back → normal | board_request: text, understood, days, needs, state, by, last_run_at, last_result, failures | Tab goes through what is there; nothing can be pressed, and it says why |
| `no_right` | the page opens while this is so | the right is given → normal | the rights of the member | Tab goes through what is there; nothing can be pressed, and it says why |
| `long` | the page opens while this is so | click on the switch of the first request → turned_off | board_request: text, understood, days, needs, state, by, last_run_at, last_result, failures | Tab goes through On/Off, Change and Delete of each request, then the field and its button |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `requests.list.none` |
| loading | `requests.list.loading` |
| normal | `requests.list.normal` |
| long text | `requests.list.long`, `requests.list.too_long`, `requests.list.result_open` |
| Vietnamese text | `requests.list.normal` |
| many | `requests.list.ten`, `requests.list.ten_one_off` |
| too many | `requests.list.ten_switch`, `requests.card.ten_on` |
| pointer over | `requests.list.hover` |
| pressed | none: a switch turns when the pointer is let go; the buttons are those of suggestion.open.pressed |
| keyboard focus | `requests.list.focus`, `requests.list.delete_asks` |
| disabled with its reason | `requests.list.ai_off`, `requests.list.no_account`, `requests.list.paused`, `requests.list.offline`, `requests.list.no_right` |
| at work | `requests.list.running` |
| done | `requests.list.turned_off`, `requests.list.deleted`, `requests.list.on_again`, `requests.list.once_done` |
| failed | `requests.list.failed_once`, `requests.list.why_failed`, `requests.list.held`, `requests.list.once_missed`, `requests.list.no_day`, `requests.list.switch_failed`, `requests.list.delete_failed`, `requests.list.load_failed` |
| not connected | `requests.list.offline` |
| changed by somebody else meanwhile | `requests.list.changed`, `requests.list.author_left` |
| no right to change | `requests.list.no_right` |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Page of Board AI | width 100%; max-width --width-1280 | 0 | – | --radius-34 | text --ink; ground --page; edge --edge solid --line | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: radius: --radius-22. 390 px: radius: --radius-22 |
| Head of the page | min-height --size-output | --space-28 --space-40 | --space-24 | – | text --head-ink; ground --head-bg | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-20 --space-28. 390 px: size: min-height 0, padding: --space-12 --space-14 --space-20, gap: --space-14 |
| Tab | min-height --size-34 | 0 | --space-4 | – | text --head-sub; ground transparent; edge 0 solid --line | --text-15, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pressed: colours: text --board-ink; ground --tint-pressed; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-15, --weight-400, --leading-text, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Tab, open | min-height --size-34 | 0 | – | – | text --head-ink; edge colour --head-ink | --text-15, --weight-700, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Head, title | – | 0 | – | – | text --head-ink | --text-42, --weight-800, --leading-tight | – | default | not clickable | not reached | its words | fixed words | 820 px: type: --text-27, --weight-800, --leading-tight. 390 px: type: --text-27, --weight-800, --leading-tight |
| Head, sentence | – | 0 | – | – | text --head-sub | --text-17, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Character | width --size-figure-head; height --size-figure-head | 0 | – | – | text --head-ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: size: width --size-84; height --size-84 |
| Page, left column | – | --space-32 --space-32 --space-34 --space-40 | --space-28 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-24 --space-28. 390 px: padding: --space-20 --space-14, gap: --space-20 |
| Heading of a part | – | 0 | – | – | text --ink | --text-22, --weight-800, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| How many are on | – | 0 | – | – | text --muted | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | board_request.state | none |
| Request | – | --space-14 0 | --space-12 | 0 | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | board_request.by, board_request.state, board_request.last_run_at | pointer over: colours: text --ink; ground --tint |
| Switch | min-height --size-28 | 0 | – | --radius-round | text --ink; ground transparent; edge 0 solid transparent | --text-15, --weight-400, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “On: Mỗi thứ Sáu: liệt kê các ticket trễ hạn trong tuần” (switch) | fixed words | keyboard focus: outline: --edge-focus solid --focus. off: cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Request, what was understood | – | 0 | – | – | text --ink | --text-18, --weight-800, --leading-tight | – | default | not clickable | not reached | its words | board_request.understood | none |
| Request, what you wrote | – | 0 | – | – | text --muted | --text-14, --weight-400, --leading-text | – | default | not clickable | not reached | its words | board_request.text | none |
| Request, last result | max-width 100% | --space-10 --space-14 | – | --radius-12 | text --ink; ground --surface-quiet | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | board_request.last_result, board_request.last_run_at | none |
| Button | min-height --size-36 | --space-6 --space-16 | --space-6 | --radius-10 | text --ink; ground --surface; edge --edge solid --line | --text-14, --weight-700, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “Change: Mỗi thứ Sáu: liệt kê các ticket trễ hạn trong tuần” | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Request, why it is off | – | 0 | – | – | text --bad-ink | --text-15, --weight-600, --leading-text | – | default | not clickable | not reached | its words | board_request.state, board_request.failures, board_request.by | none |
| Link | – | 0 | --space-4 | – | text --ink; ground transparent; edge 0 solid --line | --text-14, --weight-700, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pressed: colours: text --board-ink; ground --tint-pressed; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-14, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Page, right column | – | --space-32 | --space-28 | – | text --ink; ground --surface-quiet | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-24 --space-28. 390 px: padding: --space-20 --space-14, gap: --space-20 |
| Field, a wish | width 100%; min-height --size-84 | --space-12 --space-14 | – | --radius-12 | text --ink; ground --surface; edge --edge solid --line-strong | --text-14, --weight-400, --leading-text | – | default | at least 44 × 44 px, grows with its text | in reading order | the words of its label | board_request.text | keyboard focus: outline: --edge-focus solid --focus. 820 px: size: width 100%; min-height --size-72. 390 px: size: width 100%; min-height --size-72 |
| Button, main | min-height --size-36 | --space-6 --space-16 | --space-6 | --radius-10 | text --on-accent; ground --accent; edge --edge solid --line; edge colour --accent | --text-14, --weight-700, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --on-accent; ground --ai-hover; edge --edge solid --line; edge colour --ai-hover. pressed: colours: text --on-accent; ground --ai-pressed; edge --edge solid --line; edge colour --ai-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Uses your Claude plan | – | --space-2 --space-8 | – | --radius-round | text --ai-ink; ground --ai-plan | --text-12, --weight-700, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Request, state | – | 0 | – | – | text --ink | --text-14, --weight-700, --leading-text | – | default | not clickable | not reached | its words (status) | board_request.state, board_request.days, board_request.failures | none |
| Dialog | width --size-dialog; max-width 100% | --space-20 | --space-14 | --radius-12 | text --ink; ground --surface; edge --edge solid --line; shadow --shadow-pop | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | “Delete this request?” (dialog) | fixed words | none |
| Line, what happened | – | 0 | – | – | text --ink | --text-14, --weight-700, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Line, needs you | – | --space-8 --space-10 | --space-8 | --radius-8 | text --warn-ink; ground --warn-bg; edge --edge solid --line; edge colour --warn-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Line, plain | – | --space-8 --space-10 | --space-8 | --radius-8 | text --body; ground --surface-quiet; edge --edge solid --line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Link in a line, plain | – | 0 | --space-4 | – | text --body; ground transparent; edge 0 solid --line | --text-14, --weight-700, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pressed: colours: text --board-ink; ground --tint-pressed; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-14, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Link in a line, needs you | – | 0 | --space-4 | – | text --warn-ink; ground transparent; edge 0 solid --line | --text-14, --weight-700, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pressed: colours: text --board-ink; ground --tint-pressed; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-14, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Changed just now | – | 0 | – | – | text --ink | --text-14, --weight-700, --leading-text | – | default | not clickable | not reached | its words (status) | the event `board_request` | none |
| Loading bar | width 80%; height --size-11 | 0 | – | --radius-6 | text --ink; ground --line-soft | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Line, failed | – | --space-8 --space-10 | --space-8 | --radius-8 | text --bad-ink; ground --bad-bg; edge --edge solid --line; edge colour --bad-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (alert) | fixed words | none |
| Link in a line, failed | – | 0 | --space-4 | – | text --bad-ink; ground transparent; edge 0 solid --line | --text-14, --weight-700, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pressed: colours: text --board-ink; ground --tint-pressed; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-14, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |

## Part: requests.card

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `typing` | the page opens while this is so; or a wish is typed (from requests.list.none); or a wish is typed (from requests.list.one); or a wish is typed (from empty); or click on “Stop”, or Esc (from understanding); or click on “Change” (from understood); or click on “Change” (from english); or click on “Change” (from changes_things); or click on “Change” (from once); or a wish is typed (from saved); or click on “Change” (from offered); or click on “Change your words”, or Enter (from too_vague); or click on “Change” (from offered_monday); or click on “Change” (from twice_card); or one request is turned off (from ten_on); or click on “Change” (from ten_understood); or the text is made shorter (from too_long); or the limit allows it again (from limit); or click on “Open “New request” with your words” (from answer.chat.request) | click on “Show what it understood” → understanding; the text is deleted → empty; more than 500 characters are typed → too_long | the text that is typed; from the chat it is filled in | the focus is in the field; Ctrl+Enter shows what it understood |
| `empty` | the page opens while this is so; or the text is deleted (from typing); or click on “Cancel”, or Esc (from understood); or click on “Cancel”, or Esc (from english); or click on “Cancel”, or Esc (from changes_things); or click on “Cancel”, or Esc (from once); or click on “Cancel”, or Esc (from save_failed); or click on “No”, or Esc (from refused); or click on “No”, or Esc (from refused_vietnamese); or click on “Cancel”, or Esc (from offered); or click on “No”, or Esc (from no_round); or click on “Cancel”, or Esc (from offered_monday); or click on “Keep the old one”, or Enter (from twice); or click on “Cancel”, or Esc (from twice_card); or click on “Cancel”, or Esc (from ten_understood) | a wish is typed → typing | POST …/requests/draft: understood, days, needs, or a refusal with its reason; nothing is stored before Save | the focus is in the field; Ctrl+Enter shows what it understood |
| `understanding` | click on “Show what it understood” (from typing); or click on “Try again” (from failed); or click on “Show what it understood” (from ten_on) | the answer is a card → understood; the wish was in English → english; the wish would change tickets → changes_things; the wish is for one day → once; the wish is something it never does → refused; the wish has no day or no subject → too_vague; there is no round on that day → no_round; the same request is there already → twice; 10 requests are on → ten_understood; the wish was in Vietnamese, and it never does it → refused_vietnamese; click on “Stop”, or Esc → typing; the request fails → failed; the limit is reached → limit | one short AI turn, 60 seconds at most; the field cannot be changed meanwhile | the button keeps the focus |
| `understood` | the answer is a card (from understanding); or one request is turned off (from ten_understood) | click on “Save”, or Enter → saving; click on “Change” → typing; click on “Cancel”, or Esc → empty | POST …/requests/draft: understood, days, needs, or a refusal with its reason; nothing is stored before Save | the focus goes to “Save”; Esc cancels, and nothing is saved |
| `english` | the wish was in English (from understanding) | click on “Save”, or Enter → saving; click on “Change” → typing; click on “Cancel”, or Esc → empty | POST …/requests/draft: understood, days, needs, or a refusal with its reason; nothing is stored before Save | the focus goes to “Save”; Esc cancels, and nothing is saved |
| `changes_things` | the wish would change tickets (from understanding) | click on “Save”, or Enter → saving; click on “Change” → typing; click on “Cancel”, or Esc → empty | the actions of a request are always suggestions | the focus goes to “Save”; Esc cancels, and nothing is saved |
| `once` | the wish is for one day (from understanding) | click on “Save”, or Enter → saving; click on “Change” → typing; click on “Cancel”, or Esc → empty | days is a date | the focus goes to “Save”; Esc cancels, and nothing is saved |
| `changing` | click on “Change” (from requests.list.normal); or Esc (from change_understanding); or click on “Change” (from change_understood); or click on “Change” (from change_save_failed) | click on “Show what it understood” → change_understanding; click on “Cancel” → normal | board_request.text; the id of the request is kept | the focus is in the field; Ctrl+Enter shows what it understood |
| `change_understanding` | click on “Show what it understood” (from changing); or click on “Try again”, or Enter (from change_failed) | the answer is a card → change_understood; the request fails → change_failed; Esc → changing | one short AI turn; the request itself is left out when it looks for an equal one | the button keeps the focus |
| `change_understood` | the answer is a card (from change_understanding) | click on “Save”, or Enter → change_saving; click on “Change” → changing; click on “Cancel”, or Esc → normal | the same card as for a new one, with what it replaces | the focus goes to “Save”; Esc cancels, and nothing is saved |
| `change_saving` | click on “Save”, or Enter (from change_understood); or click on “Try again”, or Enter (from change_save_failed) | the board has kept it → changed_saved; the request fails → change_save_failed | PATCH …/requests/{id}: the same row, no second one | the button keeps the focus |
| `change_failed` | the request fails (from change_understanding) | click on “Try again”, or Enter → change_understanding; click on “Cancel”, or Esc → normal | the request itself is as it was | the focus goes to “Try again” |
| `change_save_failed` | the request fails (from change_saving) | click on “Try again”, or Enter → change_saving; click on “Change” → changing; click on “Cancel”, or Esc → normal | the request itself is as it was; no second one is there | the focus goes to “Try again” |
| `changed_saved` | the board has kept it (from change_saving) | the page is opened again → normal | the row stays in its place; last_result goes, failures (0) | the focus goes to the heading of the request |
| `saving` | click on “Save”, or Enter (from understood); or click on “Save”, or Enter (from english); or click on “Save”, or Enter (from changes_things); or click on “Save”, or Enter (from once); or click on “Try again”, or Enter (from save_failed); or click on “Save”, or Enter (from offered); or click on “Save”, or Enter (from offered_monday); or click on “Save”, or Enter (from twice_card) | the board has kept it → saved; the request fails → save_failed | POST …/requests with text, understood, days, needs; the server checks them again and sets `by` | the button keeps the focus |
| `saved` | the board has kept it (from saving) | the page is opened again → normal; a wish is typed → typing | the new row stands first | the focus goes to the field, which is empty again |
| `save_failed` | the request fails (from saving) | click on “Try again”, or Enter → saving; click on “Cancel”, or Esc → empty | POST …/requests/draft: understood, days, needs, or a refusal with its reason; nothing is stored before Save | the focus goes to “Try again” |
| `failed` | the request fails (from understanding) | click on “Try again” → understanding | POST …/requests/draft: understood, days, needs, or a refusal with its reason; nothing is stored before Save | the focus goes to “Try again” |
| `refused` | the wish is something it never does (from understanding) | click on “Yes, list them”, or Enter → offered; click on “No”, or Esc → empty | POST …/requests/draft: understood, days, needs, or a refusal with its reason; nothing is stored before Save | the focus goes to “Yes, list them” |
| `refused_vietnamese` | the wish was in Vietnamese, and it never does it (from understanding) | click on “Yes, list them”, or Enter → offered; click on “No”, or Esc → empty | the sentence in the language of the wish; the buttons are words of the app | the focus goes to “Yes, list them” |
| `offered` | click on “Yes, list them”, or Enter (from refused); or click on “Yes, list them”, or Enter (from refused_vietnamese) | click on “Save”, or Enter → saving; click on “Change” → typing; click on “Cancel”, or Esc → empty | offer: a whole card (text, understood, days, needs); its text replaces the words in the field | the focus goes to “Save”; Esc cancels, and nothing is saved |
| `too_vague` | the wish has no day or no subject (from understanding) | click on “Change your words”, or Enter → typing | POST …/requests/draft: understood, days, needs, or a refusal with its reason; nothing is stored before Save | the focus goes to “Change your words” |
| `no_round` | there is no round on that day (from understanding) | click on “Yes, on Mondays”, or Enter → offered_monday; click on “No”, or Esc → empty; click on “Change the days in Settings” → normal | ops.board_ai.days, weekend | the focus goes to “Yes, on Mondays” |
| `offered_monday` | click on “Yes, on Mondays”, or Enter (from no_round) | click on “Save”, or Enter → saving; click on “Change” → typing; click on “Cancel”, or Esc → empty | offer: a whole card; its text replaces the words in the field | the focus goes to “Save”; Esc cancels, and nothing is saved |
| `twice` | the same request is there already (from understanding) | click on “Keep the old one”, or Enter → empty; click on “Show the new one” → twice_card | POST …/requests/draft: understood, days, needs, or a refusal with its reason; nothing is stored before Save | the focus goes to “Keep the old one” |
| `twice_card` | click on “Show the new one” (from twice) | click on “Save”, or Enter → saving; click on “Change” → typing; click on “Cancel”, or Esc → empty | the card that came with `twice` | the focus goes to “Save”; Esc cancels, and nothing is saved |
| `ten_on` | the page opens while this is so; or a wish is typed (from requests.list.ten) | click on “Show what it understood” → understanding; one request is turned off → typing | 10 rows with state `on` | the focus stays in the field |
| `ten_understood` | 10 requests are on (from understanding) | one request is turned off → understood; click on “Change” → typing; click on “Cancel”, or Esc → empty | 10 rows with state `on`; the server refuses an eleventh too (409) | the focus goes to “Save”, which cannot be pressed and says why |
| `too_long` | more than 500 characters are typed (from typing) | the text is made shorter → typing | 500 characters at most | the focus stays in the field |
| `limit` | the page opens while this is so; or the limit is reached (from understanding) | the limit allows it again → typing | the 5-hour window of the account | the button cannot be pressed and says why |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `requests.card.empty` |
| loading | none: the card comes with the answer |
| normal | `requests.card.understood`, `requests.card.english`, `requests.card.once`, `requests.card.change_understood`, `requests.card.offered`, `requests.card.twice_card` |
| long text | `requests.card.too_long` |
| Vietnamese text | `requests.card.typing`, `requests.card.understood`, `requests.card.refused_vietnamese` |
| many | `requests.card.ten_on` |
| too many | `requests.card.ten_understood`, `requests.card.too_long` |
| pointer over | none: the same buttons as in suggestion.open.hover |
| pressed | none: the same buttons as in suggestion.open.pressed |
| keyboard focus | `requests.card.typing`, `requests.card.understood` |
| disabled with its reason | `requests.card.empty`, `requests.card.ten_understood`, `requests.card.too_long`, `requests.card.limit`, `requests.list.offline`, `requests.list.ai_off` |
| at work | `requests.card.understanding`, `requests.card.saving`, `requests.card.change_understanding`, `requests.card.change_saving` |
| done | `requests.card.saved`, `requests.card.changed_saved` |
| failed | `requests.card.failed`, `requests.card.save_failed`, `requests.card.change_failed`, `requests.card.change_save_failed`, `requests.card.refused`, `requests.card.too_vague`, `requests.card.no_round`, `requests.card.twice` |
| not connected | `requests.list.offline` |
| changed by somebody else meanwhile | none: a card belongs to the person who writes it |
| no right to change | `requests.list.no_right` |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Page of Board AI | width 100%; max-width --width-1280 | 0 | – | --radius-34 | text --ink; ground --page; edge --edge solid --line | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: radius: --radius-22. 390 px: radius: --radius-22 |
| Head of the page | min-height --size-output | --space-28 --space-40 | --space-24 | – | text --head-ink; ground --head-bg | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-20 --space-28. 390 px: size: min-height 0, padding: --space-12 --space-14 --space-20, gap: --space-14 |
| Tab | min-height --size-34 | 0 | --space-4 | – | text --head-sub; ground transparent; edge 0 solid --line | --text-15, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pressed: colours: text --board-ink; ground --tint-pressed; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-15, --weight-400, --leading-text, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Tab, open | min-height --size-34 | 0 | – | – | text --head-ink; edge colour --head-ink | --text-15, --weight-700, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Head, title | – | 0 | – | – | text --head-ink | --text-42, --weight-800, --leading-tight | – | default | not clickable | not reached | its words | fixed words | 820 px: type: --text-27, --weight-800, --leading-tight. 390 px: type: --text-27, --weight-800, --leading-tight |
| Head, sentence | – | 0 | – | – | text --head-sub | --text-17, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Character | width --size-figure-head; height --size-figure-head | 0 | – | – | text --head-ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: size: width --size-84; height --size-84 |
| Page, left column | – | --space-32 --space-32 --space-34 --space-40 | --space-28 | – | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-24 --space-28. 390 px: padding: --space-20 --space-14, gap: --space-20 |
| Heading of a part | – | 0 | – | – | text --ink | --text-22, --weight-800, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| How many are on | – | 0 | – | – | text --muted | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | board_request.state | none |
| Request | – | --space-14 0 | --space-12 | 0 | text --ink | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | board_request.by, board_request.state, board_request.last_run_at | pointer over: colours: text --ink; ground --tint |
| Switch | min-height --size-28 | 0 | – | --radius-round | text --ink; ground transparent; edge 0 solid transparent | --text-15, --weight-400, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “On: Mỗi thứ Sáu: liệt kê các ticket trễ hạn trong tuần” (switch) | fixed words | keyboard focus: outline: --edge-focus solid --focus. off: cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Request, what was understood | – | 0 | – | – | text --ink | --text-18, --weight-800, --leading-tight | – | default | not clickable | not reached | its words | board_request.understood | none |
| Request, what you wrote | – | 0 | – | – | text --muted | --text-14, --weight-400, --leading-text | – | default | not clickable | not reached | its words | board_request.text | none |
| Request, last result | max-width 100% | --space-10 --space-14 | – | --radius-12 | text --ink; ground --surface-quiet | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | board_request.last_result, board_request.last_run_at | none |
| Button | min-height --size-36 | --space-6 --space-16 | --space-6 | --radius-10 | text --ink; ground --surface; edge --edge solid --line | --text-14, --weight-700, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “Change: Mỗi thứ Sáu: liệt kê các ticket trễ hạn trong tuần” | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Request, why it is off | – | 0 | – | – | text --bad-ink | --text-15, --weight-600, --leading-text | – | default | not clickable | not reached | its words | board_request.state, board_request.failures, board_request.by | none |
| Link | – | 0 | --space-4 | – | text --ink; ground transparent; edge 0 solid --line | --text-14, --weight-700, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pressed: colours: text --board-ink; ground --tint-pressed; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --muted; ground transparent; edge 0 solid --line, type: --text-14, --weight-400, --leading-text, cursor: default, underline: none. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Page, right column | – | --space-32 | --space-28 | – | text --ink; ground --surface-quiet | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 820 px: padding: --space-24 --space-28. 390 px: padding: --space-20 --space-14, gap: --space-20 |
| Field, a wish | width 100%; min-height --size-84 | --space-12 --space-14 | – | --radius-12 | text --ink; ground --surface; edge --edge solid --line-strong | --text-14, --weight-400, --leading-text | – | default | at least 44 × 44 px, grows with its text | in reading order | the words of its label | board_request.text | keyboard focus: outline: --edge-focus solid --focus. 820 px: size: width 100%; min-height --size-72. 390 px: size: width 100%; min-height --size-72 |
| Button, main | min-height --size-36 | --space-6 --space-16 | --space-6 | --radius-10 | text --on-accent; ground --accent; edge --edge solid --line; edge colour --accent | --text-14, --weight-700, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --on-accent; ground --ai-hover; edge --edge solid --line; edge colour --ai-hover. pressed: colours: text --on-accent; ground --ai-pressed; edge --edge solid --line; edge colour --ai-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Uses your Claude plan | – | --space-2 --space-8 | – | --radius-round | text --ai-ink; ground --ai-plan | --text-12, --weight-700, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Card, what an AI says | – | --space-24 | --space-14 | --radius-22 | text --board-ink; ground --ai-says | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-16 --space-14 |
| Face of an AI | width --size-40; height --size-40 | 0 | – | --radius-round | text --board-ink; ground --ai-says | --text-15, --weight-400, --leading-text | – | default | not clickable | not reached | nothing | fixed words | none |
| Card, what was understood | – | 0 | – | – | text --board-ink | --text-22, --weight-800, --leading-tight | – | default | not clickable | not reached | its words | board_request.understood | none |
| Fact, name | – | 0 | – | – | text --board-ink | --text-14, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Fact, value | – | 0 | – | – | text --board-ink | --text-15, --weight-600, --leading-text | – | default | not clickable | not reached | its words | board_request.days, board_request.needs | none |
| Line, what went wrong | – | 0 | – | – | text --board-ink | --text-14, --weight-700, --leading-text | – | default | not clickable | not reached | its words (alert) | fixed words | none |
| Request, state | – | 0 | – | – | text --ink | --text-14, --weight-700, --leading-text | – | default | not clickable | not reached | its words (status) | board_request.state, board_request.days, board_request.failures | none |
| Line, what happened | – | 0 | – | – | text --board-ink | --text-14, --weight-700, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
