"""Adds the redesign boards to a copy of the design canvas index: `python3 index.py OUT canvas.json`.

canvas.json: the current index of the design artifact. The result is written to OUT/project/canvas.json.
Only the page `canvas_a2` is rewritten; every other key and entry is kept. Needs OUT/sizes.json from shoot.mjs.
"""

import json
import pathlib
import sys

PAGE = "canvas_a2"
GAP = 120


def main():
    out = pathlib.Path(sys.argv[1])
    index = json.loads(pathlib.Path(sys.argv[2]).read_text(encoding="utf-8"))
    sizes = json.loads((out / "sizes.json").read_text(encoding="utf-8"))
    boards = json.loads((out / "states.json").read_text(encoding="utf-8"))
    if not any(p["id"] == PAGE for p in index["pages"]):
        index["pages"].append({"id": PAGE, "name": "Canvas redo (gh-376)"})
    old = [k for k, v in index["boards"].items() if v.get("page") == PAGE and k.startswith("CanvasRedo")]
    for k in old:
        del index["boards"][k]
        index["order"].remove(k)
    # One row per area (the tens digit of `order`), boards side by side; the style tiles stay on top.
    y, row, x, tallest = 1800, None, 0, 0
    for b in boards:
        area = b["order"] // 10
        if area != row:
            y += tallest + (GAP if row is not None else 0)
            row, x, tallest = area, 0, 0
        s = sizes[b["key"]]
        name = f"{b['key']}.dc.html"
        index["boards"][name] = {"x": x, "y": y, "w": s["w"], "h": min(s["h"], 8000), "page": PAGE, "title": b["title"]}
        index["order"].append(name)
        x += s["w"] + 80
        tallest = max(tallest, min(s["h"], 8000))
    if "a2_style_title" in index["notes"]:
        index["notes"]["a2_style_title"]["text"] = "Style tiles (A and B chosen, with a switch); the screens are below"
    (out / "project").mkdir(parents=True, exist_ok=True)
    (out / "project" / "canvas.json").write_text(json.dumps(index, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(len(boards), "boards placed")


if __name__ == "__main__":
    main()
