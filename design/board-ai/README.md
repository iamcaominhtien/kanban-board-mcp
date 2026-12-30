# Board AI: the seven general boards

Board AI looks after a board by itself: it finds what is stuck or late, tidies small things, asks before it does anything bigger, and asks a quiet team how it goes. The owner saw these boards (gh-534, step 1) while they were being drawn, liked the direction and left the approval to the agents (2026-12-28). Every state and move is drawn in [`../detail/`](../detail/README.md).

| Board | Shows |
|---|---|
| [`BoardAiDesk`](../source/BoardAiDesk.dc.html) | a. The desk: today in three lines, what needs a yes, what it did with Undo, a text field. Below it: a day with nothing to say |
| [`BoardAiSuggestion`](../source/BoardAiSuggestion.dc.html) | b. One suggestion open: why, and what changes from old to new. Below it: four other kinds |
| [`BoardAiTeams`](../source/BoardAiTeams.dc.html) | c. A quiet team was asked and answered, and the other ways that can end |
| [`BoardAiLog`](../source/BoardAiLog.dc.html) | d. The log, with filters and one entry open. Below it: the line about the check on other days |
| [`BoardAiRequests`](../source/BoardAiRequests.dc.html) | e. Standing requests: wishes in your own words that run by themselves |
| [`BoardAiSettings`](../source/BoardAiSettings.dc.html) | f. Settings › AI › Board AI |
| [`BoardAiFirst`](../source/BoardAiFirst.dc.html) | g. The first look: the owner chooses how much it may do |

- A **strip under a board** (outside the big card) shows other states of a part. It is a note for the reader, not part of the page.
- **Pictures** are in `../images/board-ai/`, at twice the size. Build from the sources, not from the pictures.
- **Colours, corners and type** are those of `.home` in [`../detail/tokens.css`](../detail/tokens.css). Orange needs you, green is done, blue is what the AI says, yellow uses your Claude plan.
- **The day** is the one of [`../home/home-snapshot.json`](../home/home-snapshot.json), in the morning of Wednesday 14 October (board c: the afternoon). Invented for these boards: KAN-128, KAN-133, KAN-144, KAN-164 to KAN-166 and KAN-170 to KAN-174. KAN-162 and KAN-163 wait in the queue of the AI teams there; they are not in the release that runs, which Board AI may not touch.
- **The frame of the app** (sidebar, project switch) is left out, as on the boards of Home.

## The seven boards as pictures

**a. The desk**

![a. The desk](../images/board-ai/BoardAiDesk.webp)

**b. One suggestion open**

![b. One suggestion open](../images/board-ai/BoardAiSuggestion.webp)

**c. A team was asked, and answered**

![c. A team was asked, and answered](../images/board-ai/BoardAiTeams.webp)

**d. The log**

![d. The log](../images/board-ai/BoardAiLog.webp)

**e. Standing requests**

![e. Standing requests](../images/board-ai/BoardAiRequests.webp)

**f. Settings › AI › Board AI**

![f. Settings › AI › Board AI](../images/board-ai/BoardAiSettings.webp)

**g. The first look**

![g. The first look](../images/board-ai/BoardAiFirst.webp)

## Change a board

Edit [`boards.mjs`](boards.mjs), never the sources: they are written from it. From the root of the repository:

```
node design/board-ai/export.mjs            # writes the sources, renders the pictures, updates MANIFEST.json
node design/board-ai/export.mjs --check    # changes nothing; says what does not agree
```

Rendering needs Playwright on `NODE_PATH` and a network for the fonts.

## The character

Board AI is a new role, `keeper`, in the voxel family of the board `CastMeet`: mint, the letters `AI`, a small board as its hat and a broom. Its plate is always night blue, because it belongs to no team. The five stills are `../images/home/art/boardai_*.webp` (at work, asks, done, at rest, stuck).

[`character/keeper.patch.json`](character/keeper.patch.json) adds the role to the model script `design/home/characters/vox6.py`, which comes with the lock screen (#485): a list of `[old text, new text]`, each found exactly once. The stills were drawn from that patched model with a small ray tracer instead of Blender, so light and edges can differ slightly from the final render.
