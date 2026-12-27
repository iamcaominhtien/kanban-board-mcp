# Asking and writing

## Ask, or decide?
- **Ask** when the choice is a person's: what the product should do, a trade-off with a cost (money, scope, time, risk),
  taste between options that are all fine, anything they cannot easily undo. Call `ai_run(action='ask')` and stop: the
  board resumes you with the answer. A subagent asks the lead, who asks the person.
- **Decide yourself** when the ticket, the project's Docs, its lessons or the code already answer it, or it is easy to
  change later. Then **say so** in your report: "Chose A (the cup) over B and C: it reads at thumbnail size. Easy to
  switch: the screens use one component."
- Never guess silently on a person's call, and never write "no one was there to answer, so I chose": ask, and let the
  board wait.

## A good question
- One question, with **2 to 4 options**, one marked as your **suggestion** (`recommended` on the option) and listed
  first, each with what it costs.
- Whether the work stops without the answer: asking ends this run, so say which part cannot go on, and what you
  finished anyway.
- Enough context to answer it without opening the run: what you found, what depends on the answer.

Example: "Reminders during meetings? A) Pause when the calendar says busy (suggested: no noise in meetings; needs
calendar access). B) Always remind (nothing to build; rings in meetings). C) Let the user choose in Settings (one
more setting to build and explain). The reminder itself waits for this; the sound and icon are done."

## Writing
- **The project's language, everywhere**: copy, titles, labels, page names, captions, comments, reports. A Vietnamese
  product gets Vietnamese on every screen and every board, not English headings with Vietnamese text. Only the word
  `Check:` on a criterion stays as it is.
- **Write like a person of that language**, not a translation: Vietnamese with its diacritics, natural word order, and
  the register the product uses (friendly "bạn", no stiff calques). English plain and direct.
- **Short and specific**: say what happened and what to do next ("Plan for 4 tickets is waiting for your approval"),
  numbers and names over adjectives, no filler, no blame.
- **Copy carries the state**: an empty state says what to do next; an error says what went wrong and how to fix it.
