# A call while another app covers Home

Built by #520 (B14). Boards: `CallApps`, `CallTab`.

How to read this page: open `corner.html` in a browser, no server or network needed; `corner.html?state=<id>` shows one state. `README.md` says how the pages fit together and what wins when two texts differ.

## Decided here

| What | Decided | The other choice, and why not |
|---|---|---|
| While you type in another app | The window comes at once and never takes the keyboard | Wait, as on Home: the board cannot see what another app is doing |
| Size of the tab | 92 × 118 px (#520) | 92 × 104 px of `CallTab`: the face touches the lower edge |
| Size of the character | 300 px (#520) | 320 px of the board |
| How long the window stays | 20 s without a pointer on it, then the tab | Stay until answered: it covers the work |
| A question without options | “Answer in the app”: the window takes no typing | A field: the window would have to take the keyboard |
| Off by choice | The system’s notification, with the two answers; a question without options has no buttons | Nothing: a run would wait unseen |
| Where the window stands | 860 × 460 at the right edge, 48 px above the bottom | In the middle: it covers what is being typed |
| Moving it | Drag the ground of its card or the character (a grab cursor) | A title bar: the window has none on the boards |
| Later while others wait | The tab, with how many it can open. The one put off is not counted until its 10 min are over | The next one at once: “Later” was pressed to get back to work |
| After an answer | It cheers for 1.2 s. Then the line with Undo stays at its place for the rest of its 10 s: beside the tab when others wait, alone when nobody does. The next question comes when the tab is clicked | The next one at once, as on Home: the person is working in another app |
| Undo | The window opens again with that question, as nobody is in front. When the next one is open already, the one taken back waits behind it | A second window: the two cover the work |
| The face in the tab | The one that a click opens: the first of those who wait | The one who asked last: the click would open another one |
| Answered elsewhere, or put off with nobody left | The character leaves in 240 ms, without a cheer | The cheer: nothing was done here |
| How long “quiet” can be set | 30 minutes, 1 hour, until 18:00, until tomorrow 8:00 | A time picker: four clicks for a common choice |
| Clicks beside the character and the card | Go through to the app below (#520): the window has no ground of its own | A window that takes every click in its square: its empty corners block the work under it |
| Name of the switch | “Calls over other apps”, on or off. Off is the “Not over other apps” of #520 | A switch named by what it stops: on would mean no |
| Width of the question card | 560 px, beside a character of 300 px | 620 px, as on Home: it does not fit the 860 px window |

## Where things stand

Names of `tokens.css`. The window scales as Home does; the values are those of the design size.

| Part | Where | Size |
|---|---|---|
| The window | right edge on the right edge of the screen, foot `--at-window-foot` above its foot | `--size-860` × `--size-460` |
| The character | in the window: `--at-window-caller-x` from its left, `--at-window-caller-y` from its top | `--size-300` |
| The card | in the window: `--at-window-card-x` from its left, `--at-window-card-foot` above its foot | `--size-560` wide, as high as its words |
| The line with Undo, nobody in front | in the window: `--at-window-card-x` from its left, `--at-window-line-y` from its top; the next one `--at-line-step` higher | as wide as its words |
| The line with Undo, the next one in front | in the window: `--at-window-card-x` from its left, `--at-window-line-next` from its top | as wide as its words |
| The tab | right edge on the right edge of the screen, `--at-tab-foot` above its foot | `--size-92` × `--size-118` |
| The number on the tab | `--at-badge-out` to the left of the tab and `--at-badge-up` above it | `--size-30` |
| The notification | `--at-note-right` from the right edge, its top `--at-note-foot` above the foot | `--size-360` wide |

## What a click does

The table in `call.md`, “What a click does to each question”, holds here too (`flow.js` is its code). Three things differ, because the window shows one question and the person is working in another app:

| On Home | Here |
|---|---|
| Those in the row stand beside the call | They wait behind the window; the tab counts them |
| The next one comes in front 1.2 s after an answer, and at once after “Later” | The window closes to the tab; a click on the tab brings the next one |
| “Show again” brings back those put off | They come back after 10 min, or on Home |

As on Home, the card takes no click while the window comes in nor for the next 400 ms: it can come in under a pointer that is just clicking in the app below, and the second click of a double click on the tab would answer it.

<!-- made by check.mjs --write: do not edit below -->

## Part: corner.window

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `away` | nobody waits, or Home is not covered | a question that stops the work arrives while another app covers Home, or 10 min pass after Later → coming; one arrives in full screen, screen sharing, Focus or Do Not Disturb → silent; the first question after the update and calls are off → offer; the screen for calls has no window on top → notification | questions[] none that stops | it never takes the keyboard: every key goes to the app below; a click answers, or a shortcut the user sets brings it forward |
| `coming` | it comes in from the right edge, above the dock or taskbar | 420 ms pass → shown | questions[0] | it never takes the keyboard: every key goes to the app below; a click answers, or a shortcut the user sets brings it forward |
| `shown` | the window stands at the lower right edge | click Only known ones or Keep everything → answered; the pointer is over an answer → hover; the shortcut brings it forward → focus; drag it along the edge → dragged; the question is long → long; the question is in Vietnamese → vi; the question has no options → no_options; the answer cannot be sent → failed; the board cannot be reached → offline; the answer is on its way → sending; it is read again → loading; a second screen is plugged in → two_screens; the notification of a question that needs typing is due instead → notification_plain; click Later, or it is answered elsewhere, with nobody left → leaving; click Later, it is answered elsewhere, or 20 s pass without a pointer on it, with three left → three; click Later, it is answered elsewhere, or 20 s pass without a pointer on it, with two left → two; click Later, it is answered elsewhere, or 20 s pass without a pointer on it, with one left → one; click Later, it is answered elsewhere, or 20 s pass without a pointer on it, with four or more left → nine | questions[0] of the server's order | it never takes the keyboard: every key goes to the app below; a click answers, or a shortcut the user sets brings it forward |
| `after` | the tab is clicked while an answer can still be undone: the next one, with the line above its card | click an answer → answered; click Later with somebody left → sent; click Later with nobody left → sent; click Undo, or the 10 s of the last line pass → shown; click Undo while another answer can still be undone → after | questions[0], questions[].undo_until | it never takes the keyboard: every key goes to the app below; a click answers, or a shortcut the user sets brings it forward |
| `hover` | the pointer is over it: it does not shrink | the pointer leaves → shown; an answer is pressed → pressed; click Later with two left → two | questions[0].options | it never takes the keyboard: every key goes to the app below; a click answers, or a shortcut the user sets brings it forward |
| `pressed` | the pointer button is down on an answer | the button is released → answered | questions[0].options | it never takes the keyboard: every key goes to the app below; a click answers, or a shortcut the user sets brings it forward |
| `focus` | the shortcut gave it the keyboard | press Esc → shown; press Enter → answered; press Enter on Later with two left → two | questions[0].options | the suggested answer has the focus; Tab goes to the other one and to Later; Esc gives the keyboard back to the app |
| `answered` | it cheers; Undo stays 10 s | click Undo → shown; click Undo while another answer can still be undone → after; 1.2 s pass with others waiting → sent; 1.2 s pass with nobody left → sent | questions[0].answer | it never takes the keyboard: every key goes to the app below; a click answers, or a shortcut the user sets brings it forward |
| `sent` | nobody else waits: the line stays alone for the rest of its 10 s | click Undo → shown; click Undo while another answer can still be undone → after; the 10 s of the last line pass → away | questions[0].undo_until | it never takes the keyboard: every key goes to the app below; a click answers, or a shortcut the user sets brings it forward |
| `leaving` | put off, or answered elsewhere, and nobody else waits: it leaves without a cheer | 240 ms pass → away | questions[0].state | it never takes the keyboard: every key goes to the app below; a click answers, or a shortcut the user sets brings it forward |
| `dragged` | it is dragged along the edge; it stays where dropped, inside the screen | the button is released → moved | the pointer | it never takes the keyboard: every key goes to the app below; a click answers, or a shortcut the user sets brings it forward |
| `moved` | dropped higher up: it opens there next time | drag it back down → dragged; click an answer → answered; click Later with two left → two | preference call.place | it never takes the keyboard: every key goes to the app below; a click answers, or a shortcut the user sets brings it forward |
| `long` | a long question scrolls inside | a shorter one comes → shown; click an answer → answered; click Later with two left → two | questions[0].text | it never takes the keyboard: every key goes to the app below; a click answers, or a shortcut the user sets brings it forward |
| `vi` | Vietnamese words | one in English comes → shown; click an answer → answered; click Later with two left → two | questions[0].text | it never takes the keyboard: every key goes to the app below; a click answers, or a shortcut the user sets brings it forward |
| `no_options` | a question without options needs typing, which this window never takes | click Answer in the app → leaving; click Later with two left → two | questions[0].options empty | it never takes the keyboard: every key goes to the app below; a click answers, or a shortcut the user sets brings it forward |
| `sending` | the answer is on its way | the board takes it → answered; it does not → failed | questions[0].answer | it never takes the keyboard: every key goes to the app below; a click answers, or a shortcut the user sets brings it forward |
| `failed` | the answer could not be sent | click an answer again → sending; click Later with two left → two | error | it never takes the keyboard: every key goes to the app below; a click answers, or a shortcut the user sets brings it forward |
| `offline` | the board cannot be reached | the board is back → shown | connection | it never takes the keyboard: every key goes to the app below; a click answers, or a shortcut the user sets brings it forward |
| `loading` | the window is up and the question is being read | it arrives → shown | questions[0] | it never takes the keyboard: every key goes to the app below; a click answers, or a shortcut the user sets brings it forward |
| `silent` | full screen, screen sharing, Focus or Do Not Disturb: no window; it is on Home after | the full screen ends and Home is still covered → coming | home-state | it never takes the keyboard: every key goes to the app below; a click answers, or a shortcut the user sets brings it forward |
| `offer` | calls over other apps were never chosen: it asks once | click Turn on → shown; click Not now → off | preference call | it never takes the keyboard: every key goes to the app below; a click answers, or a shortcut the user sets brings it forward |
| `notification` | no window can stand on top here: the system's notification with two buttons | the notification or one of its answers is clicked → away | home-state, system | it never takes the keyboard: every key goes to the app below; a click answers, or a shortcut the user sets brings it forward |
| `two_screens` | several screens: the call goes to the screen you work on, never to one that shows only a picture | the second screen is unplugged → shown | screenForCalls() | it never takes the keyboard: every key goes to the app below; a click answers, or a shortcut the user sets brings it forward |
| `notification_plain` | a question that needs typing: the notification has no answer buttons | the notification is clicked → away | home-state, system | it never takes the keyboard: every key goes to the app below; a click answers, or a shortcut the user sets brings it forward |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `corner.window.away` |
| loading | `corner.window.loading` |
| normal | `corner.window.shown` |
| long text | `corner.window.long` |
| Vietnamese text | `corner.window.vi` |
| many | `corner.window.moved` |
| too many | `corner.window.silent` |
| pointer over | `corner.window.hover` |
| pressed | `corner.window.pressed` |
| keyboard focus | `corner.window.focus` |
| disabled with its reason | `corner.window.no_options`, `corner.window.offline` |
| at work | `corner.window.sending` |
| done | `corner.window.answered` |
| failed | `corner.window.failed` |
| not connected | `corner.window.offline` |
| changed by somebody else meanwhile | `corner.window.leaving` |
| no right to change | none: the window opens only for who may answer |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Home | – | 0 | – | – | text --night; ground --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Another app | – | 0 | – | – | text --app-ink; ground --app-ground | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Window of a call | width --size-860; height --size-460 | 0 | – | – | text --night | --text-14, --weight-400, --leading-body | --layer-panel | default | not clickable | not reached | its words | fixed words | none |
| Character, 300 px | width --size-300; height --size-300 | 0 | – | – | text --night | --text-14, --weight-400, --leading-body | --layer-panel | grab | not clickable | not reached | “Security, Backend team” (img) | columns[].tickets[].worker.role | none |
| Question card of a call | width --size-560 | --space-26 --space-30 --space-24 | – | --radius-30 | text --night; ground --paper; shadow --shadow-call | --text-14, --weight-400, --leading-body | --layer-panel | grab | not clickable | not reached | “Security, Backend team asks” | fixed words | none |
| Who asks | – | 0 | – | – | text --night | --text-16, --weight-700, --leading-body | – | grab | not clickable | not reached | its words | questions[].asker | none |
| Later | min-height --size-touch | 0 | – | – | text --blue; ground transparent; edge 0 solid transparent | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: underline: underline. pressed: colours: text --night; ground transparent; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: colours: text --quiet; ground transparent; edge 0 solid transparent, cursor: default, underline: none |
| Which ticket | – | 0 | – | – | text --quiet | --text-15, --weight-400, --leading-body | – | grab | not clickable | not reached | its words | questions[].ticket_id | none |
| Question of a call | max-height --size-196 | 0 | – | – | text --night | --text-14, --weight-400, --leading-body | – | grab | not clickable | not reached | its words | fixed words | none |
| Answers of a call | – | 0 | --space-12 | – | text --night | --text-14, --weight-400, --leading-body | – | grab | not clickable | not reached | its words | fixed words | none |
| Answer, suggested | min-height --size-56 | --space-15 --space-18 --space-16 | --space-4 | --radius-18 | text --night; ground --orange; edge 0 solid transparent | --text-14, --weight-400, --leading-body | – | pointer | at least 44 × 44 px, grows with its text | in reading order | its words | questions[].options | pointer over: colours: text --night; ground --orange; edge 0 solid transparent; shadow --shadow-hit. pressed: colours: text --night; ground --orange; edge 0 solid transparent; shadow --shadow-hit-pressed. keyboard focus: outline: --space-3 solid --yellow. off: colours: text --night; ground --line-paper; edge 0 solid transparent; shadow none, cursor: default |
| Answer, the other one | min-height --size-56 | --space-15 --space-18 --space-16 | --space-4 | --radius-18 | text --night; ground --sand; edge 0 solid transparent | --text-14, --weight-400, --leading-body | – | pointer | at least 44 × 44 px, grows with its text | in reading order | its words | questions[].options | pointer over: colours: text --night; ground --sand; edge 0 solid transparent; shadow --shadow-hit. pressed: colours: text --night; ground --sand; edge 0 solid transparent; shadow --shadow-hit-pressed. keyboard focus: outline: --space-3 solid --yellow. off: colours: text --night; ground --line-paper; edge 0 solid transparent; shadow none, cursor: default |
| Line after an answer | – | --space-8 --space-10 --space-8 --space-22 | --space-18 | --radius-26 | text --night; ground --paper; shadow --shadow-widget | --text-16, --weight-400, --leading-body | --layer-dialog | default | not clickable | not reached | its words | fixed words | none |
| Words of the line | – | 0 | – | – | text --night | --text-16, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Button, main | min-height --size-touch | 0 --space-18 | --space-8 | --radius-14 | text --cream; ground --navy; edge 0 solid transparent | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent. pressed: colours: text --cream; ground --night; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: colours: text --quiet; ground --sand-soft; edge 0 solid transparent, cursor: default |
| Line under a question | – | 0 | – | – | text --night | --text-15, --weight-700, --leading-body | – | grabbing | not clickable | not reached | its words (status) | fixed words | none |
| Line about calls | – | 0 | --space-12 | – | text --night | --text-14, --weight-400, --leading-body | --layer-panel | default | not clickable | not reached | its words | fixed words | none |
| Buttons of a question | – | 0 | --space-8 | – | text --night | --text-14, --weight-400, --leading-body | – | grab | not clickable | not reached | its words | fixed words | none |
| Button, quiet | min-height --size-46 | 0 --space-18 | --space-8 | --radius-14 | text --night; ground --sand; edge 0 solid transparent | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 46 px high | in reading order | its words | fixed words | pointer over: colours: text --night; ground --sand-soft; edge 0 solid transparent; edge colour --line-field. pressed: colours: text --night; ground --line-paper; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: colours: text --quiet; ground --sand-soft; edge 0 solid transparent, cursor: default |
| Notification of the system | width --size-360 | --space-14 --space-18 | --space-10 | --radius-14 | text --night; ground --paper; shadow --shadow-panel | --text-14, --weight-400, --leading-body | --layer-panel | default | not clickable | not reached | its words (alert) | fixed words | none |
| Words of a notification | min-height --size-touch | 0 | – | – | text --night; ground transparent; edge 0 solid transparent | --text-16, --weight-800, --leading-body | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Screen you work on | – | 0 | – | --radius-18 | text --night; ground --night; edge --space-4 solid --navy | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Character, 96 px | width --size-96; height --size-96 | --space-4 --space-10 | – | --radius-12 | text --night; ground --paper | --text-13, --weight-700, --leading-body | – | default | not clickable | not reached | “Security, Backend team” (img) | columns[].tickets[].worker.role | none |
| Screen with only a picture | – | 0 | – | --radius-18 | text --night; ground --night; edge --space-4 solid --navy | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |

## Part: corner.tab

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `three` | 20 s passed without a pointer on the window: the face at the edge and the number that waits | click the tab → shown; the pointer is over the tab → hover; the shortcut moves to it → focus; two are answered elsewhere → one; six more arrive → nine; 10 min after Later → reminder | questions[] 3 | the tab never takes the keyboard; a click opens the window |
| `two` | two can be opened; one put off is not counted until its 10 min are over | click the tab → shown; 10 min after Later → reminder | questions[] 2 not put off | the tab never takes the keyboard; a click opens the window |
| `sent` | others wait after an answer: the tab with how many, and the line of the answer for the rest of its 10 s | click the tab, or Undo while another answer can still be undone → after; click Undo → shown; the 10 s of the last line pass with two left → two; the 10 s of the last line pass with one left → one; the 10 s of the last line pass with three left → three; the 10 s of the last line pass with four or more left → nine | questions[], questions[].undo_until | the tab never takes the keyboard; a click opens the window |
| `one` | one can be opened | click the tab → shown; the last one is answered elsewhere → gone | questions[] 1 | the tab never takes the keyboard; a click opens the window |
| `nine` | four or more can be opened: here nine | click the tab → shown; three are left → three | questions[] 9 | the tab never takes the keyboard; a click opens the window |
| `hover` | the pointer is over the tab | the pointer leaves → three; it is pressed → pressed | questions[] | the tab never takes the keyboard; a click opens the window |
| `pressed` | the pointer button is down on the tab | the button is released → shown | questions[] | the tab never takes the keyboard; a click opens the window |
| `focus` | the shortcut moved to the tab | press Enter → shown; press Esc → three | questions[] | the tab has the focus; Enter opens the window, Esc gives the keyboard back |
| `reminder` | 10 min after Later the one in the tab waves once | the wave ends → three | questions[].remind_at | the tab never takes the keyboard; a click opens the window |
| `gone` | nobody waits: the tab leaves | a new question arrives → coming | questions[] none | the tab never takes the keyboard; a click opens the window |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `corner.tab.gone` |
| loading | none: the tab appears with a count already read |
| normal | `corner.tab.three` |
| long text | `corner.tab.three` |
| Vietnamese text | none: the tab has a face and a number, no words |
| many | `corner.tab.nine` |
| too many | `corner.tab.nine` |
| pointer over | `corner.tab.hover` |
| pressed | `corner.tab.pressed` |
| keyboard focus | `corner.tab.focus` |
| disabled with its reason | none: the tab can always open the window |
| at work | `corner.tab.reminder` |
| done | `corner.tab.gone` |
| failed | none: opening the window saves nothing |
| not connected | none: the window it opens says the board is not connected |
| changed by somebody else meanwhile | `corner.tab.one` |
| no right to change | none: the tab opens only for who may answer |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Home | – | 0 | – | – | text --night; ground --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Another app | – | 0 | – | – | text --app-ink; ground --app-ground | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Tab of calls | width --size-92; height --size-118 | 0 | – | --radius-26 0 0 --radius-26 | text --night; ground --orange; edge 0 solid transparent; shadow --shadow-tab | --text-14, --weight-400, --leading-body | --layer-panel | pointer | at least 44 × 44 px, grows with its text | in reading order | “3 waiting: open the call” | fixed words | pointer over: colours: text --night; ground --butter; edge 0 solid transparent; shadow --shadow-tab. pressed: colours: text --night; ground --sand; edge 0 solid transparent; shadow --shadow-tab. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Character, 118 px | width --size-118; height --size-118 | 0 | – | – | text --night | --text-14, --weight-400, --leading-body | – | pointer | not clickable | not reached | “Security, Backend team” (img) | columns[].tickets[].worker.role | none |
| Number that waits | height --size-30 | 0 --space-6 | – | --radius-round | text --night; ground --paper; shadow --shadow-widget | --text-16, --weight-800, --leading-body | --layer-dialog | default | not clickable | not reached | its words | questions[] | none |
| Window of a call | width --size-860; height --size-460 | 0 | – | – | text --night | --text-14, --weight-400, --leading-body | --layer-panel | default | not clickable | not reached | its words | fixed words | none |
| Line after an answer | – | --space-8 --space-10 --space-8 --space-22 | --space-18 | --radius-26 | text --night; ground --paper; shadow --shadow-widget | --text-16, --weight-400, --leading-body | --layer-dialog | default | not clickable | not reached | its words | fixed words | none |
| Words of the line | – | 0 | – | – | text --night | --text-16, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Button, main | min-height --size-touch | 0 --space-18 | --space-8 | --radius-14 | text --cream; ground --navy; edge 0 solid transparent | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | fixed words | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent. pressed: colours: text --cream; ground --night; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: colours: text --quiet; ground --sand-soft; edge 0 solid transparent, cursor: default |

## Part: corner.settings

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `on` | Settings, Calls over other apps | click Quiet until → quiet_choose; click the switch → off; the pointer is over a switch → hover; Tab reaches a switch → focus; click Shortcut → shortcut; the settings cannot be saved → failed; this system does not say when Focus is on → unknown | preference call, quiet_until | Tab goes down the rows; Space flips the switch; Esc closes Settings |
| `off` | calls over other apps are off: the system notification comes instead | click the switch → on | preference call.on false | Tab goes down the rows; Space flips the switch; Esc closes Settings |
| `quiet_choose` | the list of times is open | click a time → quiet_until | preference call | arrows move in the list; Enter chooses; Esc closes it |
| `quiet_until` | quiet until a time | click End quiet → on | quiet_until | Tab goes down the rows; Space flips the switch; Esc closes Settings |
| `shortcut` | a shortcut is being set | press the keys → shortcut_set; press Esc → on | preference call.shortcut | the shortcut field has the focus; the next keys are the shortcut |
| `shortcut_set` | a shortcut was set | click Clear → on | preference call.shortcut | Tab goes down the rows; Space flips the switch; Esc closes Settings |
| `hover` | the pointer is over a switch | the pointer leaves → on; it is pressed → pressed | preference | Tab goes down the rows; Space flips the switch; Esc closes Settings |
| `pressed` | the pointer button is down on a switch | the button is released → off | preference | Tab goes down the rows; Space flips the switch; Esc closes Settings |
| `focus` | Tab reaches a switch | Tab moves on → on | preference | the switch has the focus; Space flips it |
| `failed` | the setting could not be saved | click Try again → on | error | Tab goes down the rows; Space flips the switch; Esc closes Settings |
| `unknown` | this system does not give one of the quiet signals | the system starts to say it → on | home-state null | Tab goes down the rows; Space flips the switch; Esc closes Settings |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `corner.settings.off` |
| loading | none: preferences are read with the app |
| normal | `corner.settings.on` |
| long text | `corner.settings.on` |
| Vietnamese text | none: fixed words of the app, no user text |
| many | `corner.settings.on` |
| too many | none: three rows, nothing grows |
| pointer over | `corner.settings.hover` |
| pressed | `corner.settings.pressed` |
| keyboard focus | `corner.settings.focus` |
| disabled with its reason | `corner.settings.unknown` |
| at work | `corner.settings.shortcut` |
| done | `corner.settings.shortcut_set` |
| failed | `corner.settings.failed` |
| not connected | `corner.settings.failed` |
| changed by somebody else meanwhile | `corner.settings.quiet_until` |
| no right to change | none: these are this computer's own settings |

### Values

| Element | Size | Padding | Gap | Radius | Colours | Type size, weight, line height | Layer | Cursor | Click area on touch | Tab | Screen reader says | Data field | Changes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Home | – | 0 | – | – | text --night; ground --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Project and period | height --size-48 | 0 --space-20 | --space-12 | --radius-24 | text --cream; ground --navy; edge 0 solid transparent; shadow --shadow-widget | --text-16, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 48 px high | in reading order | its words | project.name, days | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent; shadow --shadow-widget. pressed: colours: text --cream; ground --night; edge 0 solid transparent; shadow --shadow-widget. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Header button | height --size-48 | 0 --space-20 | --space-12 | --radius-24 | text --cream; ground --navy; edge 0 solid transparent; shadow --shadow-widget | --text-16, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 48 px high | in reading order | its words | fixed words | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent; shadow --shadow-widget. pressed: colours: text --cream; ground --night; edge 0 solid transparent; shadow --shadow-widget. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Settings button | width --size-48; height --size-48 | 0 | --space-12 | --radius-24 | text --cream; ground --navy; edge 0 solid transparent; shadow --shadow-widget | --text-16, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 48 px high | in reading order | “Settings, Home and lock screen” | fixed words | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent; shadow --shadow-widget. pressed: colours: text --cream; ground --night; edge 0 solid transparent; shadow --shadow-widget. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Column head | width --size-294; height --size-63 | 0 --space-18 | – | --radius-18 | text --cream; ground --navy; edge 0 solid transparent; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | pointer | at least 44 × 44 px, grows with its text | in reading order | “To do, 2” | columns[].name, columns[].total | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent; shadow --shadow-widget. pressed: colours: text --cream; ground --night; edge 0 solid transparent; shadow --shadow-widget. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Card, half | width --size-294; height --size-63 | 0 --space-12 0 --space-16 | --space-12 | --radius-18 | text --night; ground --card-todo; edge 0 solid transparent; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | pointer | at least 44 × 44 px, grows with its text | in reading order | “KAN-152, Fix ghost card after a cancelled drag. Ha My” | ticket.key, ticket.why | pointer over: colours: text --night; ground --card-todo; edge 0 solid transparent; shadow --shadow-panel. pressed: colours: text --night; ground --card-todo; edge 0 solid transparent; shadow none. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Title on a card | – | 0 | – | – | text --night | --text-15, --weight-700, --leading-tight | – | pointer | not clickable | not reached | its words | ticket.title | none |
| Who works on it | width --size-32; height --size-32 | 0 | – | --radius-round | text --white; ground --blue | --text-12, --weight-800, --leading-body | – | pointer | not clickable | not reached | nothing | fixed words | none |
| Card, whole | width --size-294; height --size-140 | --space-14 --space-18 --space-15 | 0 | --radius-18 | text --night; ground --orange; edge 0 solid transparent; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | pointer | at least 44 × 44 px, grows with its text | in reading order | “KAN-140, Filter bar keeps its state. Frontend team, Waits fo” | ticket.key, ticket.why | pointer over: colours: text --night; ground --orange; edge 0 solid transparent; shadow --shadow-panel. pressed: colours: text --night; ground --orange; edge 0 solid transparent; shadow none. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Title on a whole card | – | 0 | – | – | text --night | --text-17, --weight-700, --leading-tight | – | pointer | not clickable | not reached | its words | ticket.title | none |
| Line on a whole card | – | 0 | – | – | text --night | --text-13, --weight-600, --leading-body | – | pointer | not clickable | not reached | its words | ticket.note | none |
| Steps on a whole card | height --size-22 | 0 | --space-6 | – | text --night | --text-14, --weight-400, --leading-body | – | pointer | not clickable | not reached | nothing | ticket.tasks_done, ticket.tasks_total | none |
| Progress of a half card | height --size-4 | 0 | – | – | text --night; ground --blue | --text-14, --weight-400, --leading-body | – | pointer | not clickable | not reached | nothing | ticket.tasks_done, ticket.tasks_total | none |
| Second line of a card | – | 0 | – | – | text --night | --text-13, --weight-500, --leading-body | – | pointer | not clickable | not reached | its words | ticket.key, ticket.note | none |
| Widget, 2x2 | width --size-294; height --size-294 | 0 | – | --radius-24 | text --night; ground --orange; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Your turn” | fixed words | none |
| Whole widget, to open it | – | 0 | – | --radius-24 | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | --layer-raised | pointer | at least 44 × 44 px, grows with its text | in reading order | “Open Your turn” | fixed words | pointer over: colours: text --night; ground transparent; edge 0 solid transparent; shadow --shadow-hit. pressed: colours: text --night; ground transparent; edge 0 solid transparent; shadow --shadow-hit-pressed. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Heading of a widget | – | 0 | --space-8 | – | text --night | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Main sentence of a widget, 25 px | – | 0 | – | – | text --night | --text-25, --weight-700, --leading-big | – | default | not clickable | not reached | its words | questions[].text | none |
| Small line of a widget | – | 0 | – | – | text --night | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | questions[].default_at, questions[].options, pulls[].number, pulls[].state, ready_to_close[].criteria_done, ready_to_close[].tests_pass, usage[].five_hour.resets_at, usage[].seven_day.used, overdue[].due | none |
| Answer button | min-height --size-touch | 0 --space-12 | – | --radius-14 | text --cream; ground --night; edge 0 solid transparent | --text-15, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | questions[].options | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent. pressed: colours: text --cream; ground --navy; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Answer button, second | min-height --size-touch | 0 --space-12 | – | --radius-14 | text --night; ground --butter-soft; edge 0 solid transparent | --text-15, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | questions[].options | pointer over: colours: text --night; ground --butter; edge 0 solid transparent. pressed: colours: text --night; ground --sand; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Widget, 2x1 | width --size-294; height --size-140 | 0 | – | --radius-24 | text --cream; ground --navy; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Checks” | fixed words | none |
| Main sentence of a widget, 20 px | max-width --size-180 | 0 | – | – | text --night | --text-20, --weight-700, --leading-big | – | default | not clickable | not reached | its words | ready_to_close[].title | none |
| Row in a widget | – | 0 | --space-8 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | waiting_on[] | none |
| Big number | – | 0 | – | – | text --cream | --text-56, --weight-800, --leading-num | – | default | not clickable | not reached | its words | usage[].five_hour.used, reviews.length, overdue.length | none |
| Widget, 1x1 | width --size-140; height --size-140 | 0 | – | --radius-24 | text --night; ground --yellow; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Review” | fixed words | none |
| Main sentence of a widget, 17 px | – | 0 | – | – | text --night | --text-17, --weight-700, --leading-big | – | default | not clickable | not reached | its words | fixed words | none |
| Folded apps | height 100% | 0 | --space-6 | – | text --cream | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | nothing | apps[] | none |
| Main sentence of a widget, 27 px | – | 0 | – | – | text --cream | --text-27, --weight-700, --leading-big | – | default | not clickable | not reached | its words | fixed words | none |
| Panel | – | --space-22 | – | --radius-26 | text --night; ground --paper; shadow --shadow-panel | --text-14, --weight-400, --leading-body | --layer-panel | default | not clickable | not reached | “Settings, Home & lock screen” (dialog) | fixed words | none |
| Title of a panel | – | 0 | – | – | text --night | --text-27, --weight-800, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Button, main | min-height --size-46 | 0 --space-18 | --space-8 | --radius-14 | text --cream; ground --navy; edge 0 solid transparent | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 46 px high | in reading order | its words | fixed words | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent. pressed: colours: text --cream; ground --night; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: colours: text --quiet; ground --sand-soft; edge 0 solid transparent, cursor: default |
| Heading in a panel | – | 0 | – | – | text --night | --text-20, --weight-800, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Row of Settings | – | --space-9 0 | --space-20 | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Name of a setting | – | 0 | – | – | text --night | --text-16, --weight-700, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Help of a setting | – | 0 | – | – | text --quiet | --text-14, --weight-400, --leading-note | – | default | not clickable | not reached | its words | fixed words | none |
| Switch | width --size-50; height --size-touch | 0 | – | – | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “Calls over other apps” (switch) | fixed words | pointer over: radius: --radius-15, colours: text --night; ground --sand; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Choice | min-height --size-touch | 0 --space-15 | --space-9 | --radius-12 | text --night; ground --sand; edge 0 solid transparent | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 44 px high | in reading order | “Quiet until: Off” | fixed words | pointer over: colours: text --night; ground --sand-soft; edge 0 solid transparent; edge colour --line-field. pressed: colours: text --night; ground --line-paper; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: colours: text --quiet; ground --sand-soft; edge 0 solid transparent, cursor: default |
| Button, quiet | min-height --size-46 | 0 --space-18 | --space-8 | --radius-14 | text --night; ground --sand; edge 0 solid transparent | --text-15, --weight-700, --leading-body | – | pointer | at least 44 × 44 px, 46 px high | in reading order | its words | fixed words | pointer over: colours: text --night; ground --sand-soft; edge 0 solid transparent; edge colour --line-field. pressed: colours: text --night; ground --line-paper; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: colours: text --quiet; ground --sand-soft; edge 0 solid transparent, cursor: default |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Choice in a list | min-height --size-touch | 0 --space-14 | – | --radius-10 | text --night; ground transparent; edge 0 solid transparent | --text-15, --weight-500, --leading-body | – | pointer | at least 44 × 44 px, 44 px high | in reading order | its words (option) | fixed words | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Field of a shortcut | width 100%; min-height --size-touch | 0 --space-14 | – | --radius-14 | text --night; ground --paper; edge --edge solid --line-field | --text-15, --weight-400, --leading-body | – | default | at least 44 × 44 px, 44 px high | in reading order | “Press the keys. Esc cancels.” | fixed words | keyboard focus: outline: --space-3 solid --yellow |
| Line in a panel | – | --space-10 --space-14 | --space-10 | --radius-14 | text --night; ground --sand-soft | --text-14, --weight-600, --leading-body | – | default | not clickable | not reached | its words (status) | fixed words | none |
| Line, failed | – | --space-10 --space-14 | --space-10 | --radius-14 | text --red-ink; ground --sand-soft | --text-14, --weight-600, --leading-body | – | default | not clickable | not reached | its words (alert) | fixed words | none |
