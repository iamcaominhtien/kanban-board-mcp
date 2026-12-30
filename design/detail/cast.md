# The characters on Home

Built by #513 (B9). Boards: `CastMeet`, `AutoHome`.

How to read this page: open `cast.html` in a browser, no server or network needed; `cast.html?state=<id>` shows one state. `README.md` says how the pages fit together and what wins when two texts differ.

## Decided here

| What | Decided | The other choice, and why not |
|---|---|---|
| Which state may follow which | Fourteen pairs, listed below. Each has a move on `cast.card` | Any pair: five sheets give twenty moves, six of them for changes a run cannot make |
| Where a character stands | The ground point is the lowest row of the drawing and the middle of its feet. `work`, `ask` and `done` meet it within 4 px; `rest` and `stuck` are drawn with `--foot-sit`, which brings them to it | Draw each sheet at its own place: the character jumps when its state changes |
| When a change is seen | At the end of the running loop, then the move plays: at most 1.84 s later (rest and stuck; work 1.44 s, ask 1.04 s) | At once, mid-loop: the two pictures stand at different heights |
| Size on a card | 118 px at the right of the whole card, over the step line’s end (`AutoHome`, #513) | 160 px of `CastMeet`: it covers the title of a 294 px card |
| A team without a colour | The grey `#4A5878` of a team with none | A colour from a list: it reads as a team somebody chose |
| A very light team colour | Darkened until white letters have 4.5:1 | Dark letters on light teams: two kinds of cast side by side |
| A role the user made | The plain sheet in the team’s colour, the role’s name in words | The sheet of the nearest built-in role: it says a wrong thing |
| Every screen | The call, the window, the tab and the lock screen draw a character with the same part, so the colour of a team without one and the plain sheet of a made role are the same there | A rule for each screen |
| How a light colour is darkened | Scaled toward black in sRGB until white letters have 4.5:1 | A step in another colour space: the app has no such helper |
| The letters of a role the user made | “AI” on the body, the role’s name in words beside it | The first letters of the name: two roles can share them |
| A card that Home shows at half size | The face alone, one line of text kept | The whole figure: it covers the title |
| Who says it for a screen reader | The card’s label carries role and state; the picture on the card is hidden from it. The full role and team are in the title | The picture labelled too: the same words twice |
| More than six moving at once | The six that changed last move, counted over cards, shelf, road and widgets (not the call); ties by ticket number. The others show frame 0 | All move: the page is never still |
| Movement: Full, Calm, Still | Full (the start) moves all the time. Calm holds frame 0 and moves only when something happens (a step finished, a question asked, a run ended or failed): whole loops of about 4 s with one hop. Still moves nothing | One motion rate for all: it gives up the approved movement |
| On battery, a hidden page, reduced motion | As Still, whatever is chosen: frame 0 | Slower movement: still movement |
| The road | The lead of the first team at work, else of the first team not all in, stands on the stone; it walks in 600 ms | One per team on the stone: the road is one line |
| Done | Its sheet plays once and holds; then the card is as the others (#513), unless the server still says rest | Loop: it asks for attention for good |
| The shelf | Above the widgets at the right, by name, three at most, then “+n teams rest”, which takes no click | Under the board: it pushes the cards up |
| A half card and the team’s name | The face has the team’s colour; the name is in its title on pointing and in the card’s label. A whole card and a call write it | A third line on a half card: it has room for two |
| The team on the road | The counts line of the release ends “Lead: Frontend team” | A tag under the lead: it covers the stones |
| Whose lead walks | Of the teams with work in the release, the first by name | The newest: the lead changes under the person’s eyes |
| The lead when the release is ready | Plays `done` once and holds its last frame while the release is ready | Back to rest after 5 s: a finished release looks asleep |
| Other widget sizes | Characters stand only on Your turn 2x2, Ticket 2x1 and the release road; other sizes are as B7a and B7b draw them | A small figure on each: nothing is left for the words |
| Battery, a covered window | Battery means the computer runs on battery, not only a low one; a window covered by another counts as a hidden page | Move on battery: the ticket says hold still |
| What counts towards the six | Every character that would move, the cheering, resting and stuck ones too, newest change first; a half card shows a still face and takes no place. “Changed” is when the server’s state or role of the run last changed, ties by ticket number, lowest first | Working ones first: a new question could stand still |
| Which cards have a character | A card with a run. After `done` it rests (the ticket’s journey); a card with no run has none | A resting one on every card: it reads as a run |
| A sheet that does not load | That role and state show the letter; the next reading tries again, each time | Give up after one: a moment offline lasts until a restart |
| A role the user made | The letters, colour and tool of `CastMeet`’s team settings are built by no ticket of 5.x: the plain sheet | A picker now: a new feature |
| A shelf with no room | The leads stand above the widgets only where nothing else does; if not one fits, only the “+n teams rest” line. A click opens the project Home shows | A smaller lead: under 60 px it is a face |

## Sizes

| Where | Size |
|---|---|
| In front on Home (a call) | 460 px |
| The window over another app | 300 px |
| The shelf | 166 px |
| Your turn 2x2 | 138 px |
| The Ticket widget | 72 px |
| One who waits, at the foot of Home | 176 px |
| The banner of the lock screen | 214 px; the others there 96 px |
| A whole card | 118 px |
| The road | 72 px |
| A list, a half card, the tab | the face alone, still, 48 or 72 px |
| Under 60 px anywhere (in the app: 52 on a button, 32 in a line, `CastMeet`) | the face alone, still |

## Where they stand

| Where | Place |
|---|---|
| A whole card | `--at-cast-right` from its right edge, on its foot; the words end `--at-cast-words` before that edge |
| A half card | the face `--at-face-right` from its right edge, `--at-face-top` from its top; the words end `--at-face-words` before that edge |
| The shelf | the first `--at-shelf-right` left of the board's right edge and `--at-shelf-up` above the highest widget, the next one every `--at-shelf-step` to its left; a name on two lines starts `--at-shelf-two` higher |
| The road | its feet on the stone: the middle of the figure over the middle of the stone |
| A call, the window, the tab, the lock screen | “Where things stand” in `call.md`, `corner.md` and `lock.md` |

## Which state follows which

| From | May go to | Never to, and why |
|---|---|---|
| work | ask, stuck, done, rest | – |
| ask | work, stuck, rest | done: a run must work again before it ends |
| stuck | work, done, rest | ask: only a run at work asks |
| done | rest, work, stuck | ask: only a run at work asks |
| rest | work | ask, stuck, done: a run starts before it can do any of these |

<!-- made by check.mjs --write: do not edit below -->

## Part: cast.card

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `work` | the run of the card starts or goes on | the run stops to ask → ask; the ticket is sent back again and set aside → stuck; the run ends well → done; the run is cancelled or the app closes → rest; the run passes from the Developer to the Reviewer → handover; the pointer is over the card → hover; Tab reaches the card → focus; the column has room for half cards only → face; a team name is very long → long; Vietnamese names come from the board → vi; more than six runs work at once → many; the team has no colour → no_colour; the team colour is very light → light_colour; a role the user made takes the card → own_role; the board cannot be reached → offline; somebody else moves the ticket to Testing → moved; the run comes from your own outside AI → outside; still is chosen, the computer is on battery or the page is hidden → held; the Your turn widget is on Home → turn_widget; a Ticket widget is on Home → ticket_widget; the page opens and the sheet is not there yet → loading | columns[].tickets[].worker.state work, .role, .color | Tab reaches each card; the character is part of the card and takes no focus of its own |
| `ask` | the run asks a question | the question is answered → work; the ticket is set aside while it waits → stuck; you cancel the run, or the question is withdrawn and the run stops → rest | columns[].tickets[].worker.state ask | Tab reaches each card; the character is part of the card and takes no focus of its own |
| `stuck` | the ticket was sent back twice and is set aside | Try once more → work; Accept anyway → done; Leave it or Move out → rest | columns[].tickets[].worker.state stuck | Tab reaches each card; the character is part of the card and takes no focus of its own |
| `done` | the run ends well; it cheers once | 5 s pass → rest; the ticket gets a new run → work; the join check fails the third time → stuck | columns[].tickets[].worker.state done, 5 s | Tab reaches each card; the character is part of the card and takes no focus of its own |
| `rest` | no run goes on; it sits with its eyes closed | a run starts → work | columns[].tickets[].worker.state rest | Tab reaches each card; the character is part of the card and takes no focus of its own |
| `handover` | the next role takes the run on the same card | the Reviewer sends it back to the Developer → work | columns[].tickets[].worker.role reviewer | Tab reaches each card; the character is part of the card and takes no focus of its own |
| `hover` | the pointer is over the card | the pointer leaves → work; the card is pressed → pressed | columns[].tickets[].worker.role, .name | Tab reaches each card; the character is part of the card and takes no focus of its own |
| `pressed` | the pointer button is down on the card | the button is released and the ticket opens → work | columns[].tickets[].worker | Tab reaches each card; the character is part of the card and takes no focus of its own |
| `focus` | Tab reaches the card | Tab moves on → work | columns[].tickets[].worker | the card has the focus; Enter opens the ticket, Tab goes to the next card |
| `face` | a half card, or any size under 60 px: the face alone, still | the column has room for whole cards again → work | columns[].tickets[].worker.role | Tab reaches each card; the character is part of the card and takes no focus of its own |
| `long` | a team and a title longer than the card | the team is renamed to a short name → work | worker.name, title | Tab reaches each card; the character is part of the card and takes no focus of its own |
| `vi` | Vietnamese names from the board | the board is in English again → work | worker.name, title | Tab reaches each card; the character is part of the card and takes no focus of its own |
| `many` | more than six at work: the six that changed last move, the rest hold still | six or fewer are at work again → work; twenty runs work at once → too_many | columns[].tickets[].worker[] 8 of them | Tab reaches each card; the character is part of the card and takes no focus of its own |
| `too_many` | twenty at work: six move, fourteen hold still | most runs end → many | columns[].tickets[].worker[] 20 of them | Tab reaches each card; the character is part of the card and takes no focus of its own |
| `no_colour` | a team without a colour: the grey of a team with none | the team is given a colour → work | worker.color null | Tab reaches each card; the character is part of the card and takes no focus of its own |
| `light_colour` | a very light team colour is darkened until white letters have 4.5:1 | the team colour is changed to a darker one → work | worker.color very light | Tab reaches each card; the character is part of the card and takes no focus of its own |
| `own_role` | a role the user made: the plain body in the team colour, its name in words | a built-in role takes the card → work | worker.role not in the list | Tab reaches each card; the character is part of the card and takes no focus of its own |
| `loading` | the sheet is loading: the first letter of the role stands in its place | the sheet arrives → work; the sheet cannot be loaded → no_sheet | columns[].tickets[].worker.role | Tab reaches each card; the character is part of the card and takes no focus of its own |
| `no_sheet` | the sheet cannot be loaded: the first letter stays | the next reading tries the sheet again → loading | columns[].tickets[].worker.role | Tab reaches each card; the character is part of the card and takes no focus of its own |
| `offline` | the board cannot be reached: still pictures of the last reading | the board is back → work | at | Tab reaches each card; the character is part of the card and takes no focus of its own |
| `moved` | somebody else moved the ticket: the character goes with its card | the ticket comes back to In progress → work | columns[].tickets[] status | Tab reaches each card; the character is part of the card and takes no focus of its own |
| `outside` | your own outside AI works on a ticket: its character is the MCP one | it stops → work | columns[].tickets[].worker.role mcp | Tab reaches each card; the character is part of the card and takes no focus of its own |
| `held` | still, running on battery or a hidden page: every character holds its first frame | the page is seen again → work | preference still, system | Tab reaches each card; the character is part of the card and takes no focus of its own |
| `turn_widget` | the Your turn widget: the one who asks stands on it | the question is answered → work | questions[0].asker | Tab reaches each card; the character is part of the card and takes no focus of its own |
| `ticket_widget` | a Ticket widget: the one at work on that ticket stands on it | the run ends → work | columns[].tickets[].worker | Tab reaches each card; the character is part of the card and takes no focus of its own |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `cast.card.rest` |
| loading | `cast.card.loading` |
| normal | `cast.card.work` |
| long text | `cast.card.long` |
| Vietnamese text | `cast.card.vi` |
| many | `cast.card.many` |
| too many | `cast.card.too_many`, `cast.card.many` |
| pointer over | `cast.card.hover` |
| pressed | `cast.card.pressed` |
| keyboard focus | `cast.card.focus` |
| disabled with its reason | none: the card is never turned off: its character only shows the run |
| at work | `cast.card.work` |
| done | `cast.card.done` |
| failed | `cast.card.stuck` |
| not connected | `cast.card.offline` |
| changed by somebody else meanwhile | `cast.card.moved` |
| no right to change | none: the character only shows the run, it changes nothing |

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
| Card, whole, with a character | width --size-294; height --size-140 | --space-14 --space-118 --space-15 --space-18 | 0 | --radius-18 | text --night; ground --orange; edge 0 solid transparent; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | pointer | at least 44 × 44 px, grows with its text | in reading order | “KAN-140, Filter bar keeps its state. Frontend team, Waits fo” | ticket.key, ticket.why | pointer over: colours: text --night; ground --orange; edge 0 solid transparent; shadow --shadow-panel. pressed: colours: text --night; ground --orange; edge 0 solid transparent; shadow none. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Title on a whole card | – | 0 | – | – | text --night | --text-17, --weight-700, --leading-tight | – | pointer | not clickable | not reached | its words | ticket.title | none |
| Line on a whole card | – | 0 | – | – | text --night | --text-13, --weight-600, --leading-body | – | pointer | not clickable | not reached | its words | ticket.note | none |
| Character, 118 px | width --size-118; height --size-118 | 0 | – | – | text --night | --text-14, --weight-400, --leading-body | – | pointer | not clickable | not reached | nothing | columns[].tickets[].worker.role | none |
| Card, whole | width --size-294; height --size-140 | --space-14 --space-18 --space-15 | 0 | --radius-18 | text --night; ground --own; edge 0 solid transparent; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | pointer | at least 44 × 44 px, grows with its text | in reading order | “KAN-158, Guide page for shared filters. Your Claude Code, Ed” | ticket.key, ticket.why | pointer over: colours: text --night; ground --own; edge 0 solid transparent; shadow --shadow-panel. pressed: colours: text --night; ground --own; edge 0 solid transparent; shadow none. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Steps on a whole card | height --size-22 | 0 | --space-6 | – | text --night | --text-14, --weight-400, --leading-body | – | pointer | not clickable | not reached | nothing | ticket.tasks_done, ticket.tasks_total | none |
| Second line of a card | – | 0 | – | – | text --night | --text-13, --weight-500, --leading-body | – | pointer | not clickable | not reached | its words | ticket.key, ticket.note | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Words on pointing | – | --space-7 --space-12 | – | --radius-12 | text --cream; ground --night; shadow --shadow-widget | --text-14, --weight-700, --leading-body | --layer-menu | default | not clickable | not reached | its words | fixed words | none |
| Card, half, with a character | width --size-294; height --size-63 | 0 --space-64 0 --space-16 | --space-12 | --radius-18 | text --night; ground --work; edge 0 solid transparent; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | pointer | at least 44 × 44 px, grows with its text | in reading order | “KAN-145, Import retries after a dropped connection. . Develo” | ticket.key, ticket.why | pointer over: colours: text --night; ground --work; edge 0 solid transparent; shadow --shadow-panel. pressed: colours: text --night; ground --work; edge 0 solid transparent; shadow none. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Face, 48 px | width --size-48; height --size-48 | 0 | – | 50% | text --night; ground --sky | --text-14, --weight-800, --leading-body | – | pointer | not clickable | not reached | nothing | columns[].tickets[].worker.role | none |
| Letter of a role | width --size-118; height --size-118 | 0 | – | 50% | text --night; ground --sky | --text-44, --weight-800, --leading-body | – | pointer | not clickable | not reached | nothing | fixed words | none |
| Line under the board | – | --space-8 --space-14 | – | --radius-14 | text --cream; ground --navy; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words (status) | fixed words | none |
| Line about calls | height --size-48 | 0 --space-20 | – | --radius-24 | text --cream; ground --navy; edge --space-2 dashed --cream | --text-15, --weight-600, --leading-body | --layer-panel | default | not clickable | not reached | its words | fixed words | none |
| Progress of a half card | height --size-4 | 0 | – | – | text --night; ground --blue | --text-14, --weight-400, --leading-body | – | pointer | not clickable | not reached | nothing | ticket.tasks_done, ticket.tasks_total | none |
| Widget, 2x2 | width --size-294; height --size-294 | 0 | – | --radius-24 | text --night; ground --orange; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Your turn” | fixed words | none |
| Heading of a widget | – | 0 | --space-8 | – | text --night | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | fixed words | none |
| Main sentence of a widget, 25 px | – | 0 | – | – | text --night | --text-25, --weight-700, --leading-big | – | default | not clickable | not reached | its words | questions[].text | none |
| Small line of a widget | – | 0 | – | – | text --night | --text-13, --weight-500, --leading-body | – | default | not clickable | not reached | its words | questions[].default_at, questions[].options, ticket.note | none |
| Answer button | min-height --size-touch | 0 --space-12 | – | --radius-14 | text --cream; ground --night; edge 0 solid transparent | --text-15, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | questions[].options | pointer over: colours: text --cream; ground --navy-hover; edge 0 solid transparent. pressed: colours: text --cream; ground --navy; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Answer button, second | min-height --size-touch | 0 --space-12 | – | --radius-14 | text --night; ground --butter-soft; edge 0 solid transparent | --text-15, --weight-700, --leading-body | --layer-widget | pointer | at least 44 × 44 px, 44 px high | in reading order | its words | questions[].options | pointer over: colours: text --night; ground --butter; edge 0 solid transparent. pressed: colours: text --night; ground --sand; edge 0 solid transparent. keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Character, 138 px | width --size-138; height --size-138 | 0 | – | – | text --night | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Project manager, Frontend team, needs you” (img) | columns[].tickets[].worker.role | none |
| Widget, 2x1 | width --size-294; height --size-140 | 0 | – | --radius-24 | text --night; ground --work; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Ticket” | fixed words | none |
| Main sentence of a widget, 18 px | – | 0 | – | – | text --night | --text-18, --weight-700, --leading-big | – | default | not clickable | not reached | its words | ticket.title | none |
| Character, 72 px | width --size-72; height --size-72 | 0 | – | – | text --night | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Developer, Backend team, at work” (img) | columns[].tickets[].worker.role | none |

## Part: cast.shelf

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `resting` | a team has no run: its lead rests on the widgets at the right, with the team name | the Docs lead opens a ticket → empty; the pointer is over a team → hover; Tab reaches a team → focus; a team name is very long → long; three teams rest → many | teams with no run | Tab reaches each team on the shelf; Enter opens its project |
| `hover` | the pointer is over a team | the pointer leaves → resting; the team is pressed → pressed | team name | Tab reaches each team on the shelf; Enter opens its project |
| `pressed` | the pointer button is down | the button is released and the project opens → resting | team name | Tab reaches each team on the shelf; Enter opens its project |
| `focus` | Tab reaches a team | Tab moves on → resting | team name | the team has the focus; Tab goes on |
| `long` | a long Vietnamese team name wraps under its lead | the team is renamed → resting | team name | Tab reaches each team on the shelf; Enter opens its project |
| `many` | three resting teams side by side, leftwards from the edge; a fourth and more are counted | runs start for most teams → resting | teams with no run | Tab reaches each team on the shelf; Enter opens its project |
| `empty` | no team rests: nothing stands on the widgets | a team stops working → resting | no team without a run | Tab reaches each team on the shelf; Enter opens its project |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | `cast.shelf.empty` |
| loading | none: the shelf draws teams the page already read; a sheet that is not there is card.loading |
| normal | `cast.shelf.resting` |
| long text | `cast.shelf.long` |
| Vietnamese text | `cast.shelf.long` |
| many | `cast.shelf.many` |
| too many | `cast.shelf.many` |
| pointer over | `cast.shelf.hover` |
| pressed | `cast.shelf.pressed` |
| keyboard focus | `cast.shelf.focus` |
| disabled with its reason | none: a team on the shelf is always open to a click |
| at work | none: a team with a run is not on the shelf: its character is on its card |
| done | none: the shelf holds the teams with no run: an end is seen on the card |
| failed | none: a run that failed is shown on its card, set aside |
| not connected | none: the shelf keeps the last reading; card.offline says the board is not connected |
| changed by somebody else meanwhile | `cast.shelf.empty` |
| no right to change | none: the shelf only shows who rests |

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
| Shelf of resting teams | – | 0 | – | – | text --night | --text-14, --weight-400, --leading-body | – | default | not clickable | not reached | its words | fixed words | none |
| Team on the shelf | width --size-168 | 0 | – | – | text --night; ground transparent; edge 0 solid transparent | --text-14, --weight-400, --leading-body | --layer-widget | pointer | at least 44 × 44 px, grows with its text | in reading order | “Docs team: open its project” | people[] | keyboard focus: outline: --space-3 solid --yellow. off: cursor: default |
| Character, 166 px | width --size-166; height --size-166 | 0 | – | – | text --night | --text-14, --weight-400, --leading-body | – | pointer | not clickable | not reached | “Lead, Docs team, resting” (img) | columns[].tickets[].worker.role | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
| Teams not drawn | – | --space-6 --space-12 | – | --radius-12 | text --cream; ground --navy | --text-14, --weight-700, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |

## Part: cast.road

### States

| State | Enters by | Leaves by | Data | Keyboard |
|---|---|---|---|---|
| `walking` | the lead stands on the stone of the ticket it works on | a ticket joins the release branch → stepped; the release is paused → paused; the lead asks a question → asks; a release has more than 30 tickets → many | release.stones, release.in, release.total | the road is part of the release widget; Tab does not stop on the lead |
| `stepped` | the lead walked to the next stone | the last ticket joins → ready; the ticket is taken out again → walking | release.stones | the road is part of the release widget; Tab does not stop on the lead |
| `ready` | every ticket is in: the lead cheers at the flag | a ticket is added to the release → walking | release.state ready | the road is part of the release widget; Tab does not stop on the lead |
| `paused` | the release is paused: the lead rests on its stone | you let it go on → walking | release.state paused | the road is part of the release widget; Tab does not stop on the lead |
| `asks` | the lead waits for your answer: it hops on its stone | you answer → walking | release at a question | the road is part of the release widget; Tab does not stop on the lead |
| `many` | more than 30 tickets: the road is a bar and no lead walks it | a smaller release is shown → walking | release.total over 30 | the road is part of the release widget; Tab does not stop on the lead |

### The seventeen kinds

| Kind | State, or why there is none |
|---|---|
| empty | none: a release without tickets is the release widget's own empty state, without a lead |
| loading | none: the lead appears once the release is read |
| normal | `cast.road.walking` |
| long text | none: the road has no words of its own |
| Vietnamese text | none: the road has no words of its own |
| many | `cast.road.many` |
| too many | `cast.road.many` |
| pointer over | none: the lead is a picture: the release widget under it has its own states |
| pressed | none: nothing to press on the lead |
| keyboard focus | none: the lead takes no focus |
| disabled with its reason | none: nothing to turn off |
| at work | `cast.road.walking` |
| done | `cast.road.ready` |
| failed | `cast.road.paused` |
| not connected | none: the widget keeps the last reading and says so itself |
| changed by somebody else meanwhile | `cast.road.stepped`, `cast.road.asks` |
| no right to change | none: the road only shows the release |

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
| Second line of a card | – | 0 | – | – | text --night | --text-13, --weight-500, --leading-body | – | pointer | not clickable | not reached | its words | ticket.key, ticket.note | none |
| Widget, 6x1 | width --size-910; height --size-140 | 0 | – | --radius-24 | text --cream; ground --navy; shadow --shadow-widget | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Release” | fixed words | none |
| Heading of a widget | – | 0 | --space-8 | – | text --cream | --text-14, --weight-700, --leading-tight | – | default | not clickable | not reached | its words | release.version, release.name | none |
| Character, 72 px | width --size-72; height --size-72 | 0 | – | – | text --night | --text-14, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | “Lead, Frontend team, at work” (img) | columns[].tickets[].worker.role | none |
| Dock of the system, a mock | width --size-420; height --size-52 | 0 | – | --radius-14 | text --label; ground --navy | --text-13, --weight-400, --leading-body | --layer-widget | default | not clickable | not reached | its words | fixed words | none |
