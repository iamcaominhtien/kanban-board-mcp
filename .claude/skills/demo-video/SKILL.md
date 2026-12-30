---
name: demo-video
description: Make a polished demo video (MP4, 1080p, as long as the story needs) of the Kanban board or any web app, with an intro banner, Vietnamese narration, captions that never cover the UI, camera zoom and spotlight, a hand cursor, click and typing sounds, lo-fi music and an outro card. Use when asked to record, make or update a demo, walkthrough, tour or showcase video of the app or of a feature.
---

# Demo video

A demo is built with code, not recorded by hand: a throwaway board holds real demo data, a scenario file says what to show
and say, and `scripts/build.py` plays it in a browser, films it, adds the voice and the sounds, and writes one MP4.
The same scenario always gives the same video, so changing a sentence or a step means editing JSON and running it again.
A run that cannot be replayed, such as an hour of a real AI, is filmed live and cut afterwards instead: see **A real run**.

## What you get

- 1920x1080, 30 fps, H.264 + AAC. There is no length limit: the length is the sum of the scenes.
- Intro banner (logo, title, subtitle, chips), scenes, outro card.
- Narration by a neural voice (Edge TTS, `vi-VN-HoaiMyNeural` by default), set in each scene's `say`; the voice sets the length of the scene.
- Captions in a band under the app (never over it), a progress line, a hand cursor with a press effect, camera zoom, a spotlight that dims
  everything but the target.
- Sound: a stock mouse click on every click, the stock laptop typing while text is typed, a whoosh and a chime on the
  transitions, a soft lo-fi loop that goes down under the voice.

## Steps

1. **Setup, once**: `python3 "${CLAUDE_SKILL_DIR}/scripts/setup.py"` (run it by that full path: the skill's folder is `${CLAUDE_SKILL_DIR}`, not your working folder). It installs numpy, playwright, imageio-ffmpeg and edge-tts
   into `~/.cache/kanban-demo-video` (never into the repo), finds the headless Chromium Playwright has (if there is none:
   `python3 -m playwright install chromium-headless-shell`) and fetches the two stock sounds (Mixkit, free) into `~/.cache/kanban-demo-video/assets`. Edge TTS needs the network and sends only the narration text; behind a TLS-intercepting proxy it trusts the CA bundle named by `SSL_CERT_FILE`. If the voice cannot be reached the build goes on without it (captions only, scene length from reading time), and a stock sound that could not be fetched is skipped.
2. **Start a throwaway board**:
   `python3 "${CLAUDE_SKILL_DIR}/scripts/start_board.py" start --dir <empty folder> [--seed rich-docs] [--fake] [--clock] [--ui-dist <built ui>]`
   Run it from the board's repository (it finds `server/` from the folder you are in, or pass `--repo <path>`). It starts the Rust
   server (`server/target/debug/kanban-server`; built with `cargo build -p kanban-server -p kanban-mcp-stdio -p fake-claude` when
   missing) with its own config, database, logs, uploads, workspace, home, UI build (`npx vite build` into `<folder>/ui-dist`, or the
   one given by `--ui-dist`) and key file, never the person's real board, waits for the `READY port=N` line, seeds it and prints
   the board's URL (leaves it running). Seeds: `tour` (default) is the project KAN with a ticket in every column and an AI team;
   `rich-docs` is the project Atlas with a Docs space (a rich page with two versions, child pages, a member and a highlight).
   There is **no paid AI run by default**, so the AI scenes of `tour` have nothing in them. `--run --account-folder
   ~/.kanban-board/ai-accounts/<board account>` lets the team fix a small bug (KAN-7) with Haiku for real (it costs a little: ask which account).
   For AI scenes with no paid run use `--fake` (below).
3. **Write or adapt the scenario** (below). Start from `scenarios/kanban-tour.json` (its AI scenes need the board started with `--run`, otherwise they time out on an empty screen), or, for a short check of the pipeline, `scenarios/smoke.json` (on a `--fake --clock` board it also plays a scene with the fake AI).
4. **Build**: `python3 "${CLAUDE_SKILL_DIR}/scripts/build.py" "${CLAUDE_SKILL_DIR}/scenarios/<scenario>.json" --url <the board's URL> --out <output folder>`.
   A few minutes. The video is `<out>/<name>.mp4`. The build finds the board's clock and time zone from the URL
   (`start_board.py` records each running board under `~/.cache/kanban-demo-video/boards`); `--clock <file>` only overrides it.
5. **Look before you hand it over**: cut a contact sheet and read it, one frame every 3 seconds:
   `ffmpeg -i video.mp4 -vf "fps=1/3,scale=640:-1,tile=5x10" -frames:v 1 sheet.png`
   (use the ffmpeg in `~/.cache/kanban-demo-video/pylib/imageio_ffmpeg/binaries/`). Check that each caption matches what is on
   screen, the spotlight sits on its target, and the zoom shows what the voice talks about. You cannot hear the video, so say so.
   To show that time passes: start the board with `--clock`, put a `forward` step in a scene and `{time}` in the captions. By hand: `start_board.py forward --dir <folder> --hours 8`. A release server has no
   such clock. A `forward` leaves the board moved: for a second build that must look the same, start a fresh board.
6. **Stop the board**: `python3 "${CLAUDE_SKILL_DIR}/scripts/start_board.py" stop --dir <folder>`.
7. **Hand it over**: attach the MP4 to the ticket with `ticket_items(item='attachment', path=<the mp4>, post=false)` and link the markdown it
   returns in your report (one comment, not one for the file and one for the report); the board plays a video right in the comment. Never give only a path on your disk.

## A board where the AI is played (`--fake`)

`start_board.py start --dir <empty folder> --fake --clock` seeds a made-up bakery instead of a `--seed`: a project, an AI team,
its code repository and release 2.4 with no goal yet. `fake-claude`, the stand-in of the tests, plays the AI, told what to say
by `scripts/fake_board.py` and `scripts/fake_ai.py`: no account, no real AI, nothing paid. On it the whole way of a release
works: the goal and two open points, "Plan it", approve, one ticket asks a question, one is set aside after three tries, the
morning note and "Go". The answers are staged, so a video made on it must say so on its end card.

`--hour 0-23` (default 16) is the time of day on the board when it starts (with `--clock`, on the hour). From 18:00 the app shows its card for the day over
the board, so start earlier. `--clock` needs a debug build of the server. A scenario is for one fresh board: after a build,
stop it and start a new one.

## A real run: film it once, cut it afterwards

For what a scenario cannot replay (a real AI run takes its own time and never goes the same way twice), film the run and
edit the film. Every app picture is a frame of the film. A real run costs money or usage: ask the person which account
pays, and give it a throwaway board of its own (step 2 above: `--run --account-folder`), never the person's real board.

1. **Record** from the first click: `python3 "${CLAUDE_SKILL_DIR}/scripts/record.py" --url <the app's URL> --out <new folder>
   --port 8765 --zone <time zone>`, in the background (it films until `stop`). Drive it one command at a time:
   `curl -s 127.0.0.1:8765 -d '{"do": "click", "target": "role:button=Approve"}'`. The commands are in the top of
   `record.py`; `mark` names a moment and `note` keeps the place of a thing, both for the edit. A click on a disabled or
   covered target is refused, so close the dialog (or name the button inside it) and send it again. It keeps a frame when the
   screen changes (one a second at most while you wait), so an hour of waiting stays small. End with
   `{"do": "stop"}` and wait for the recorder to exit. Keep the film's folder: it is not in the repository, and without
   it the video cannot be cut again.
2. **Cut**: `python3 "${CLAUDE_SKILL_DIR}/scripts/cut.py" <cut.json> --raw <the film's folder> --out <output folder>`
   (`--plan` only speaks the scenes and prints their times). A scene has `cap`, `say` and `shots`; a shot takes the film
   from `from` to `to` (seconds from the first frame, or `mark:<name>+2.5`), fitted into `in` seconds, with an optional
   `cam` and `spot` (a box in the app's 1280x640 pixels, or `note:<name>`), `badge` (text in the corner) and `jump`
   (no camera travel into it). The band shows the time of day (the scenario's `zone`, else the recorder's `--zone`) and
   says in Vietnamese what was skipped before a shot (from 10 s) and how much faster it runs (from 1.2).
   `scenarios/team-drives-itself.json` (the cut of one real release, from one sentence to "Go") and
   `scenarios/smoke-film.json` are for `cut.py`, not for `build.py`.
3. After changing `record.py` or `cut.py`, run `python3 "${CLAUDE_SKILL_DIR}/scripts/test_film.py"` (a minute, no board
   and no AI).

The tool cannot tell a real AI from a played one: write on the end card that the AI is real only when it was, and of a
film made on `--fake`, that it is staged.

## The scenario file

```json
{
  "name": "kanban-tour", "voice": "vi-VN-HoaiMyNeural", "tempo": 1.08, "bpm": 76,
  "ready": "text:Fix add() in calc.py",
  "intro": {"title": "...", "subtitle": "...", "chips": ["..."], "say": "..."},
  "scenes": [ {"cap": "caption under the app", "say": "narration", "steps": [ ... ]} ],
  "outro": {"title": "...", "tagline": "...", "say": "...", "caption": "...", "steps": [{"do": "key", "key": "Escape"}]}
}
```

`ready` is a target that must exist before the intro ends. A scene lasts as long as its narration; its steps run in order
and the scene waits for the voice to finish. Each scene also has `"kind": "app"`.

Optional keys: `needs` (`["fake", "clock"]`, on the scenario or on one scene) says which flags the board must have been
started with: a scenario that lacks one stops and names them, a scene that lacks one is left out and the build prints it.
`max_mb` encodes the video again so that it fits (1 MB = 1,000,000 bytes), at the cost of some sharpness. `{time}` in a
caption is the time on the board when the scene starts.

**Targets** (what a step acts on, inside the app): `testid:comments`, `text:Fix add()` (contains), `exact:Detailed`,
`re:^\s*assignee\s*$` (regex, any case), `css:[data-testid^="tl-bar-"]`. The first match is used. Inside an HTML embed's or a canvas frame's page: `in:<css of the iframe> >> <text:|exact:|css: target>` (e.g. `in:iframe[src*="/docs/sites/"] >> text:Save view`); scaled frames are handled.

**Steps** (`do`):

| do | fields | what it does |
|---|---|---|
| `hover` | `target` | the hand moves there |
| `click` | `target`, `settle` (s, default 1) | moves, clicks (with the click sound), waits |
| `type` | `target` (clicked first), `text`, `delay` (ms) | types with the typing sound |
| `scroll` | `to` (px), `ms` | scrolls the biggest scrolling area (the open ticket) smoothly |
| `cam` | `target`, `scale`, `ms` | zooms to the target; without `target` zooms back out |
| `spot` | `target`, `grow` {left,right,top,bottom}, `pad` | dims everything but the target; without `target` clears it |
| `until` | `frac` | waits until that fraction of the narration has played |
| `wait` | `seconds` | pauses |
| `key` | `key` | presses a key (`Escape` closes a ticket) |
| `forward` | `hours`, or `to` ("08:02", the next time it is) | lets time pass for the board and its browser (needs `--clock`, step 5) |
| `skip` | `target`, `state`, `timeout` (s, default 60), `settle`, `first` | stops filming, waits for the target, then films again: for the time the AI works. `first` is a list of `click` and `key` steps done while not filming (the camera goes back to the whole app), so the next scene starts where it happens. `next_caption: true` puts the next scene's caption up before filming goes on, so the new screen never shows the old words |
| `drag` | `target`, `dx`, `dy` (px), `ms` | presses on the target and moves by dx, dy (turns a 3D view) |
| `select` | `target`, `value` | picks an option of a `<select>` |

Order matters for zoom and spotlight: **zoom first, then spotlight**, and reset the camera (`cam` with no target) before a click
somewhere else. Keep a sentence of narration to one idea, and keep the caption shorter than the sentence.

## Rules that keep it good

- Show real data from the throwaway board. Never film the person's real board, and never let a process of this skill touch their
  real database (the board of `start_board.py` has its own).
- One idea per scene, as long as the voice needs to say it. No fixed length for a scene or for the video: add scenes until the story is shown, but cut a scene that repeats another. Zoom on what the voice names, in the order it names it.
- Captions never cover the app: they live in the band under it, so do not try to put text over the UI.
- If a scene shows an empty area (no run, no comment) the board has no data for it: fix the data, not the scenario.
- Do not invent features. Every scene must show something that works in the board now.
- The sound is stock and the music is made by code; if the person wants other sounds, put your own `mk_click.wav` and
  `mk_typing.wav` (mono, 44.1 kHz) in `~/.cache/kanban-demo-video/assets` and nothing else changes.
