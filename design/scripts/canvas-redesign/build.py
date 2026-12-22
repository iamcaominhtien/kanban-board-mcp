"""Builds the boards of the redesigned Canvas from the screen modules.

    python3 build.py OUT            writes OUT/project/CanvasRedo*.dc.html and OUT/states.json
    python3 build.py OUT --only shell,edit     only those screens_<name>.py modules

Each module `screens_<name>.py` in this folder exposes `boards() -> list[kit.Board]`.
Measuring, screenshots and the canvas index are done by `shoot.mjs` and `index.py`.
"""

import argparse
import importlib
import json
import pathlib
import sys

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import kit  # noqa: E402

WIDTH = 2680


def dc_file(board):
    return f'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>{kit.esc(board.title)}</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
<link rel="stylesheet" href="{kit.FONT_URL.replace("&", "&amp;")}">
<style>
{kit.stylesheet()}
</style>
</helmet>
<div class="board" style="width:{WIDTH}px">{board.body()}</div>
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{{"$preview":{{"width":{WIDTH},"height":4000}}}}'>
class Component extends DCLogic {{}}
</script>
</body>
</html>
'''


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("out", type=pathlib.Path)
    ap.add_argument("--only", default="")
    args = ap.parse_args()
    names = [n for n in args.only.split(",") if n] or sorted(p.stem[len("screens_"):] for p in HERE.glob("screens_*.py"))
    (args.out / "project").mkdir(parents=True, exist_ok=True)
    meta, seen = [], set()
    for name in names:
        for b in importlib.import_module(f"screens_{name}").boards():
            assert b.key.startswith("CanvasRedo") and b.key.isalnum() and b.key not in seen, b.key
            seen.add(b.key)
            text = dc_file(b)
            assert "{{" not in b.body(), f"{b.key}: double braces would be read as a template hole"
            (args.out / "project" / f"{b.key}.dc.html").write_text(text, encoding="utf-8")
            meta.append(dict(key=b.key, title=b.title, order=b.order, lead=b.lead,
                             items=[dict(heading=i["heading"], note=i["note"], states=i["states"]) for i in b.items]))
    meta.sort(key=lambda m: m["order"])
    (args.out / "states.json").write_text(json.dumps(meta, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{len(meta)} boards")


if __name__ == "__main__":
    main()
