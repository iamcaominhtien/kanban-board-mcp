# The characters of Home

Fifteen voxel characters, one for each role, in five states. The app ships them as sheets in
`ui/src/home/assets/characters/`; this folder holds what makes them.

## Look at them

Open `preview.html` in a browser (double-click is enough). It shows all 15 in all five states, in the
team colours or any other, on a light or a dark ground.

`compare-board.webp` puts the sheets beside the approved characters of the board `CastMeet`. It pairs
the first frame of each sheet with its crop of the board.

## Roles

`roles.json` is the list: the file name of each role, the letters on its board, and the name the render
script uses for it. `plain` (letters AI, no tool) is for a role a user made.

| Role | Letters | Role | Letters | Role | Letters |
|---|---|---|---|---|---|
| `pm` | PM | `rev` | REV | `data` | DATA |
| `ba` | BA | `uat` | UAT | `tri` | TRI |
| `ux` | UX | `doc` | DOC | `lead` | LEAD |
| `dev` | DEV | `ops` | OPS | `mcp` | MCP |
| `qa` | QA | `sec` | SEC | `plain` | AI |

## The files

For each role and state, two WebP sheets of 320 x 320 frames in one row, of the same size:

- `<role>_<state>_art.webp`: the character, grey where the team colour goes: the board; on `ops` also the badge
  of the helmet; on `lead` also the head, hands, feet and flag;
- `<role>_<state>_mask.webp`: white where the team colour goes. Its alpha is the share: 84% on the board, and
  between 42% (hands) and 74% (feet) on the other parts. Below 100% a little white stays in, which brings the
  colours close to the approved ones (`vox6.py`: `PLATE_SHARE`, `LEAD_SHARE`, and the badge's share in `mat()`). The check holds the same shares as alphas (`../assets.mjs`, `BOARD` and `PARTS`): change them together, and give a role with a new team-colour part an entry in `PARTS`.

| State | Frames | Milliseconds for one frame |
|---|---|---|
| `work` | 16 | 90 |
| `ask` | 16 | 65 |
| `done` | 16 | 70 |
| `rest` | 8 | 230 |
| `stuck` | 8 | 170 |

The app paints the team colour with CSS, so any colour works without a new file: the art below, and above it
an element of the same size with `background-color: <team>`, `mask-image: <mask>` and `mix-blend-mode: multiply`,
both inside an `isolation: isolate` box. `preview.html` does exactly this. For the 16 frames of `work`:

```css
.sprite { position: relative; isolation: isolate; width: 144px; height: 144px; }
.sprite > * { position: absolute; inset: 0; animation: play 1440ms steps(16, jump-none) infinite; }
.art { background: url(dev_work_art.webp) 0 0 / 1600% 100% no-repeat; }
.paint { background-color: #1b7a45; mix-blend-mode: multiply; mask: url(dev_work_mask.webp) 0 0 / 1600% 100% no-repeat; }
@keyframes play { from { background-position-x: 0%; mask-position: 0% 0; } to { background-position-x: 100%; mask-position: 100% 0; } }
```

`jump-none` matters: with a plain `steps(16)` each step shows parts of two frames. A page opened from a file
cannot use an image as a mask.

White letters stay readable (4.5:1 or more) on the team colours `#1B7A45`, `#4F46C8`, `#B8327A` and `#4A5878`.
A pale team colour (white, neon yellow) makes them hard to read: the screen that lets a user pick one has to
keep it dark enough.

## Add a role

1. `roles.json`: the file name, the letters, the script's name for it (`model`) and the role in words.
2. `vox6.py`: the same `model` in `COL` (body colour) and `NAME` (letters), its hat in the `elif w==...` list
   and its tool in the table of tools (copy `plain`, which has a simple cap and no tool). A letter the script
   has not drawn yet needs a glyph in `FONT`.
3. `preview.html`: add it to `ROLES`.
4. Render that role alone (below, with its `model` as the roles), then `pack.py` and the check.
   `pack.py` packs every role, so the frames folder needs all of them: render all when it is empty.

## Render again

Needs [Blender](https://download.blender.org/release/) 5.3 (rendered with 5.3.1; no GPU needed), and Python
with numpy and Pillow. About 15 minutes on 4 cores for everything. From the root of the repository:

```bash
FRAMES=$(mktemp -d)
# one process for each group of roles; fewer groups or one role is fine
for roles in pm,ba,designer,dev qa,reviewer,tester,writer devops,security,data,triage lead,guest,plain; do
  blender -b -t 1 -P design/home/characters/vox6.py -- "$FRAMES" 320 24 "$roles" \
    work,ask,done,rest,stuck 0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15 &
done
wait
python3 -I design/home/characters/pack.py "$FRAMES"
NODE_PATH=$(npm root -g) node design/home/check.mjs --assets
```

The arguments of `vox6.py` are the output folder, the frame size, the samples, the roles (the script's own
names, the `model` of `roles.json`), the states and the frames. Add `--skip` to keep frames that are there.
The script keeps X as it was first drawn: another shape was refused.
