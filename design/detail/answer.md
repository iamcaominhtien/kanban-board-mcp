# An answer in the chat (C6a)

Built by #541 (C6a), and `answer.chat.request` by #542 (C6b). The chat window is that of today; what is new is what stands in an answer.

How to read this page: open `answer.html` in a browser, no server or network needed; `answer.html?state=<id>` shows one state. `README.md` says how the pages, the lists and the names fit together, and what wins when two texts differ. The tables below are read from the page itself, so the page and its table cannot differ.

## Decided here

| What | Decided | The other choice, and why not |
|---|---|---|
| The look | The chat of the app as it is, with the face of Board AI | The colours of the desk: it opens over every page |
| Where a fact comes from | The ticket key in the sentence, as a link; under the answer one line “From the log, yesterday 18:00 to now.” or “From the look at 08:00.” | A number with a list of sources: too much for eight lines |
| What first today | At most three, each with its reason, the first thing to do on top | The list of the desk again |
| How it goes with a ticket | What the last answer says and when, with “Ask the team” under it. The chat never asks by itself | It asks: that costs a turn of the team |
| A long answer | The first five of a list, then “Show all 14”. Above 200 entries the numbers, with “Open them in the log” | A long text to a short question |
| Not known | It says so, and where the answer could be | A guess |
| “Every Friday tell me …” | Leads to “New request” with the words filled in | It saves it: nobody would have read the card |

## Rules

- Each statement about the board has a ticket key or a time.
- At most 8 lines. More only when the person asks for it or opens the rest.
- The answer is in the language of the question. Ticket titles stay as they are.
- A key opens the ticket over the chat; the chat keeps its place.
- What stands in a ticket is quoted, never carried out.
- The window is that of the app as it is: its width, its head with the choice of project, Stop, the field and what happens when several questions wait. This page adds the text of an answer, the line under it, the buttons and the questions to start with. Where the drawn window differs from the app's, the app counts.
- “At most 8 lines” counts paragraphs and items of a list, not lines on the screen.
- A list with more than five items: the whole list is in the answer, and the page shows five and “Show all 14”. No second question to the AI.
- The line under the answer is there when the answer read the log or the page of today. Its words are those of the page: English, or Vietnamese when the question is.
- “Last night” is since 18:00 of the last working day, by the clock of the person.
- “Ask the team” asks at once, as on the ticket. Then “Asked at 15:10. The answer comes on the ticket.” takes the place of the button.
- “Undo” stands under an answer about a change while it can still be undone.
- From the desk a new chat opens, about this project. What a link opens leaves the chat open beside it.
- The limit of the week uses the same words as the limit of 5 hours, with the day: “until Friday 08:00”.
- A run of a team that calls the tool gets “board_ai is only for Board AI's chat.”

## What the page needs from the server beyond the ticket

- From the skill: keys as plain text (`KAN-162`); the page makes the links, and only for tickets that exist and that the person can see.
- `sources` in the turn: `[{from: 'log'|'today'|'rounds'|'actions'|'checkins', since, until}]`. The board writes it from the calls of `board_ai` in the turn, not the AI.
- `offer` in the turn: `{ask_team: ticket_id}`, `{new_request: text}` or `{undo: action_id, entry_id}`. The AI names it in a marked last line; the server takes that line out, checks it and leaves out what is not possible.
- `board_ai` also takes `until`, and `projects: 'this'|'all'` (`all` only when the person asks for it). `log` gives the counts for each member when there are more than 200 entries.

## Before and after

`answer.html?state=answer.chat.first&before=1`: today it reads the tickets one by one and answers without saying where it knows it from.

<!-- made by check.mjs --write: do not edit below -->

## Part: answer.chat

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `keys` | the page opens while this is so; or the pointer leaves (from hover); or Tab goes on (from focus); or the answer arrives (from thinking_night); or the connection is back (from offline); or the limit allows it again (from limit) | a question is typed → typed; the pointer is over a key → hover; Tab to a key → focus; click on “the log” → normal; the connection is lost → offline; the 5-hour limit is reached → limit | board_ai(`log`), since yesterday 18:00 | the focus is in the field; Enter asks; Tab goes back through the keys and buttons of the answers |
| `typed` | a question is typed (from keys); or a question is typed (from first); or a question is typed (from first_again); or a question is typed (from why); or a question is typed (from going); or a question is typed (from chain); or a question is typed (from no_first); or a question is typed (from not_stuck); or a question is typed (from circle); or a question is typed (from nobody); or a question is typed (from asked); or a question is typed (from ask_failed); or a question is typed (from no_right); or a question is typed (from nothing); or a question is typed (from unknown); or a question is typed (from not_there); or a question is typed (from long); or a question is typed (from long_open); or a question is typed (from counted); or a question is typed (from request); or a question is typed (from vietnamese); or a question is typed (from failed); or a question is typed (from empty) | Enter or click on “Ask” → thinking | one chat turn of Board AI with the tool `board_ai` (today, log, rounds, actions, checkins) | the focus is in the field; Enter asks |
| `hover` | the pointer is over a key (from keys) | the pointer leaves → keys | one chat turn of Board AI with the tool `board_ai` (today, log, rounds, actions, checkins) | the focus is in the field; Enter asks; Tab goes back through the keys and buttons of the answers |
| `focus` | Tab to a key (from keys) | Tab goes on → keys | one chat turn of Board AI with the tool `board_ai` (today, log, rounds, actions, checkins) | the key KAN-140 has the focus; Enter opens the ticket, as everywhere in the app |
| `thinking` | Enter or click on “Ask” (from desk.page.typed); or Enter or click on “Ask” (from typed); or click on “Try again” (from failed); or click on “What should I do first today?” (from empty) | the answer arrives → first; it was asked before, and the first thing is done → first_again; the question was why something changed → why; the question was how a ticket goes → going; the question was what is stuck → chain; nothing needs anybody → no_first; nothing is stuck → not_stuck; the tickets wait in a circle → circle; nobody works on the ticket → nobody; the person can only read → no_right; the board does not know it → unknown; the ticket is not there → not_there; more than 5 things fit → long; more than 200 entries fit → counted; the wish is for every week → request; the question was in Vietnamese → vietnamese; the turn fails → failed | one chat turn of Board AI with the tool `board_ai` (today, log, rounds, actions, checkins) | the field keeps the focus |
| `thinking_night` | click on “What did the teams do last night?” (from empty) | the answer arrives → keys; nothing happened → nothing | one chat turn of Board AI with the tool `board_ai` (today, log, rounds, actions, checkins) | the field keeps the focus |
| `first` | the answer arrives (from thinking) | a question is typed → typed | board_ai(`today`): 3 things at most, each with its reason | the focus is in the field; Enter asks; Tab goes back through the keys and buttons of the answers |
| `first_again` | it was asked before, and the first thing is done (from thinking) | a question is typed → typed | board_ai(`today`), after the first thing was done | the focus is in the field; Enter asks; Tab goes back through the keys and buttons of the answers |
| `why` | the question was why something changed (from thinking) | click on “Undo it in the log” → after_yes; a question is typed → typed | board_ai(`log`, ticket) | the focus is in the field; Enter asks; Tab goes back through the keys and buttons of the answers |
| `going` | the question was how a ticket goes (from thinking) | click on “Ask the team”: it asks at once, and the chat stays → asked; the request to ask fails → ask_failed; click on KAN-145 → normal; a question is typed → typed | board_ai(`checkins`, ticket), the last step of the run | the focus is in the field; Enter asks; Tab goes back through the keys and buttons of the answers |
| `chain` | the question was what is stuck (from thinking) | a question is typed → typed | board_ai(`today`): findings of the kind `chain`, down to the one that can start | the focus is in the field; Enter asks; Tab goes back through the keys and buttons of the answers |
| `no_first` | nothing needs anybody (from thinking) | a question is typed → typed | board_ai(`today`) without a thing to do | the focus is in the field; Enter asks; Tab goes back through the keys and buttons of the answers |
| `not_stuck` | nothing is stuck (from thinking) | a question is typed → typed | board_ai(`today`) without a finding of the kinds stuck and chain | the focus is in the field; Enter asks; Tab goes back through the keys and buttons of the answers |
| `circle` | the tickets wait in a circle (from thinking) | a question is typed → typed | board_ai(`today`): a chain that ends where it began | the focus is in the field; Enter asks; Tab goes back through the keys and buttons of the answers |
| `nobody` | nobody works on the ticket (from thinking) | a question is typed → typed | the ticket, its last activity; no run | the focus is in the field; Enter asks; Tab goes back through the keys and buttons of the answers |
| `asked` | click on “Ask the team”: it asks at once, and the chat stays (from going); or click on “Try again” (from ask_failed) | click on KAN-145 → asking; a question is typed → typed | POST …/ask-team, as on the ticket | the focus goes to the sentence “Asked at 15:10” |
| `ask_failed` | the request to ask fails (from going) | click on “Try again” → asked; a question is typed → typed | the request fails | the focus goes to “Try again” |
| `no_right` | the person can only read (from thinking) | a question is typed → typed | the rights of the member | the focus is in the field; Enter asks; Tab goes back through the keys and buttons of the answers |
| `nothing` | nothing happened (from thinking_night) | a question is typed → typed | board_ai(`log`) without an entry | the focus is in the field; Enter asks; Tab goes back through the keys and buttons of the answers |
| `unknown` | the board does not know it (from thinking) | a question is typed → typed | no fact on the board | the focus is in the field; Enter asks; Tab goes back through the keys and buttons of the answers |
| `not_there` | the ticket is not there (from thinking) | a question is typed → typed | the ticket does not exist | the focus is in the field; Enter asks; Tab goes back through the keys and buttons of the answers |
| `long` | more than 5 things fit (from thinking) | click on “Show all 14” → long_open; a question is typed → typed | 8 lines at most: the first 5 and the number | the focus is in the field; Enter asks; Tab goes back through the keys and buttons of the answers |
| `long_open` | click on “Show all 14” (from long) | a question is typed → typed | the same answer, whole | the focus goes to the first key that came in |
| `counted` | more than 200 entries fit (from thinking) | click on “Open them in the log” → normal; a question is typed → typed | more than 200 entries: the tool counts, for each member | the focus is in the field; Enter asks; Tab goes back through the keys and buttons of the answers |
| `request` | the wish is for every week (from thinking) | click on “Open “New request” with your words” → typing; a question is typed → typed | a wish for later: the chat saves nothing itself; the words go to the page in memory, not in the address | the focus is in the field; Enter asks; Tab goes back through the keys and buttons of the answers |
| `vietnamese` | the question was in Vietnamese (from thinking) | a question is typed → typed | the answer is in the language of the question | the focus is in the field; Enter asks; Tab goes back through the keys and buttons of the answers |
| `failed` | the turn fails (from thinking) | click on “Try again” → thinking; a question is typed → typed | one chat turn of Board AI with the tool `board_ai` (today, log, rounds, actions, checkins) | the focus goes to “Try again” |
| `offline` | the connection is lost (from keys) | the connection is back → keys | one chat turn of Board AI with the tool `board_ai` (today, log, rounds, actions, checkins) | Tab goes through the keys; the field cannot be used and says why |
| `limit` | the 5-hour limit is reached (from keys) | click on “Open Today” → limit; the limit allows it again → keys | the 5-hour window of the account | Tab goes through the keys; the field cannot be used and says why |
| `no_account` | the page opens while this is so | click on “Connect an account” → no_account | no Claude account is connected | the field cannot be used and says why; Tab leads to “Connect an account” |
| `empty` | the page opens while this is so | click on “What did the teams do last night?” → thinking_night; click on “What should I do first today?” → thinking; a question is typed → typed | no turn yet; two questions to begin with | the focus is in the field; Enter asks; Tab goes back through the keys and buttons of the answers |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `answer.chat.empty`, `answer.chat.nothing`, `answer.chat.no_first`, `answer.chat.not_stuck` |
| loading | none: an old chat loads as today |
| normal | `answer.chat.keys`, `answer.chat.first`, `answer.chat.why`, `answer.chat.going`, `answer.chat.nobody`, `answer.chat.circle` |
| long text | `answer.chat.long` |
| Vietnamese text | `answer.chat.vietnamese` |
| many | `answer.chat.long_open` |
| too many | `answer.chat.counted` |
| pointer over | `answer.chat.hover` |
| pressed | none: a key looks as a link of the app |
| keyboard focus | `answer.chat.focus`, `answer.chat.typed` |
| disabled with its reason | `answer.chat.offline`, `answer.chat.limit`, `answer.chat.no_account`, `answer.chat.no_right` |
| at work | `answer.chat.thinking`, `answer.chat.thinking_night` |
| done | `answer.chat.keys`, `answer.chat.request`, `answer.chat.asked` |
| failed | `answer.chat.failed`, `answer.chat.ask_failed`, `answer.chat.unknown`, `answer.chat.not_there` |
| not connected | `answer.chat.offline` |
| changed by somebody else meanwhile | `answer.chat.first_again` |
| no right to change | `answer.chat.no_right` |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Window | width 100%; max-width --size-chat | 0 | – | --radius-12 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Window, inside | – | --space-16 --space-20 | --space-12 | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | 390 px: padding: --space-14 --space-12 |
| What you asked | max-width --size-pop | --space-10 --space-14 | – | --radius-12 | text --ink; ground --accent-soft | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Face of an AI | width --size-40; height --size-40 | 0 | – | --radius-round | text --ink; ground --ai-says | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | nothing | fixed words | none |
| Answer of Board AI | – | 0 | --space-6 | – | text --ink | --text-13, --weight-400, --leading-text | – | default | not clickable | not reached | its words | answer.text | none |
| Ticket key in an answer | – | 0 | --space-4 | – | text --accent; ground transparent; edge 0 solid --line | --text-13, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | ticket.id | pointer over: colours: text --accent-hover; ground transparent; edge 0 solid --line. pressed: colours: text --accent-pressed; ground transparent; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Answer, where it comes from | – | 0 | – | – | text --muted | --text-14, --weight-400, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Link | – | 0 | --space-4 | – | text --accent; ground transparent; edge 0 solid --line | --text-14, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --accent-hover; ground transparent; edge 0 solid --line. pressed: colours: text --accent-pressed; ground transparent; edge 0 solid --line. keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Field | width 100%; min-height --size-34 | --space-6 --space-10 | – | --radius-8 | text --ink; ground --surface; edge --edge solid --line-strong | --text-13, --weight-400, --leading-text | – | default | at least 44 × 44 px, 44 px high | in reading order | the words of its label | text | keyboard focus: outline: --edge-focus solid --focus. 820 px: size: width 100%; min-height --size-touch. 390 px: size: width 100%; min-height --size-touch |
| Button, main | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --on-accent; ground --accent; edge --edge solid --line; edge colour --accent | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --on-accent; ground --accent-hover; edge --edge solid --line; edge colour --accent-hover. pressed: colours: text --on-accent; ground --accent-pressed; edge --edge solid --line; edge colour --accent-pressed. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Button | min-height --size-34 | --space-6 --space-14 | --space-6 | --radius-8 | text --ink; ground --surface; edge --edge solid --line | --text-13, --weight-600, --leading-tight | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --ink; ground --tint; edge --edge solid --line. pressed: colours: text --ink; ground --tint-pressed; edge --edge solid --line. keyboard focus: outline: --edge-focus solid --focus. off: colours: text --off-ink; ground --off-bg; edge --edge solid --line; edge colour --line, cursor: default. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Uses your Claude plan | – | --space-2 --space-8 | – | --radius-round | text --ai-ink; ground --ai-plan | --text-12, --weight-700, --leading-text | – | default | not clickable | not reached | its words | fixed words | none |
| Line, what went wrong | – | 0 | – | – | text --ink | --text-14, --weight-700, --leading-text | – | default | not clickable | not reached | its words (alert) | fixed words | none |
| Line, failed | – | --space-8 --space-10 | --space-8 | --radius-8 | text --bad-ink; ground --bad-bg; edge --edge solid --line; edge colour --bad-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (alert) | fixed words | none |
| Link in a line, failed | – | 0 | --space-4 | – | text --bad-ink; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
| Line, needs you | – | --space-8 --space-10 | --space-8 | --radius-8 | text --warn-ink; ground --warn-bg; edge --edge solid --line; edge colour --warn-line | --text-12, --weight-400, --leading-text | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Link in a line, needs you | – | 0 | --space-4 | – | text --warn-ink; ground transparent; edge 0 solid --line | --text-12, --weight-600, --leading-text | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --edge-focus solid --focus. 820 px: size: min-height --size-touch. 390 px: size: min-height --size-touch |
