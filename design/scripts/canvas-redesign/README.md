# Canvas redesign: how the boards are made

Everything on the "Canvas redo (gh-376)" page of the design canvas, the clickable prototype and the export come from
this folder, so a colour, a size or a control is defined once (`kit.py`).

```bash
python3 build.py OUT            # the boards: OUT/project/CanvasRedo*.dc.html and OUT/states.json
node shoot.mjs OUT              # pictures and sizes (needs Playwright: NODE_PATH="$(npm root -g)")
python3 export.py OUT           # design/source, design/images/canvas-redesign, the screen and values documents
python3 index.py OUT canvas.json  # places the boards in a copy of the design canvas index
python3 prototype.py            # design/prototype/canvas/index.html
```

Keep `OUT` outside the repository. The walkthrough video is built from `video-scenario.json` with the
`demo-video` skill, against the prototype served on localhost:

```bash
python3 -m http.server 8765 --bind 127.0.0.1 --directory design/prototype/canvas
python3 .claude/skills/demo-video/scripts/build.py design/scripts/canvas-redesign/video-scenario.json \
  --url http://127.0.0.1:8765/index.html --out OUT
```
