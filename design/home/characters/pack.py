"""Joins the frames of vox6.py into the sheets the app ships: one row of 320x320 frames.

    python3 -I design/home/characters/pack.py FRAMES_DIR [OUT_DIR]

Needs numpy and Pillow. OUT_DIR is ui/src/home/assets/characters/ unless given.
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

SIZE = 320
FRAMES = {"work": 16, "ask": 16, "done": 16, "rest": 8, "stuck": 8}
HERE = Path(__file__).resolve().parent


def art_frame(path):
    """The picture, with no colour left under full transparency (it would only cost bytes)."""
    pixels = np.asarray(Image.open(path).convert("RGBA")).copy()
    pixels[pixels[..., 3] == 0] = 0
    return pixels


def mask_frame(path):
    """White, with the share of the team colour as alpha: what CSS `mask-image` reads."""
    pixels = np.asarray(Image.open(path).convert("RGBA")).astype(float) / 255
    lit = pixels[..., 0]
    # the mask pass shows the share as light; the PNG holds it sRGB encoded
    share = np.where(lit <= 0.04045, lit / 12.92, ((lit + 0.055) / 1.055) ** 2.4) * pixels[..., 3]
    out = np.full(pixels.shape, 255, dtype=np.uint8)
    out[..., 3] = np.round(share * 255).astype(np.uint8)
    out[out[..., 3] < 3] = (255, 255, 255, 0)
    return out


def main():
    source = Path(sys.argv[1])
    out = Path(sys.argv[2]) if len(sys.argv) > 2 else HERE.parents[2] / "ui/src/home/assets/characters"
    out.mkdir(parents=True, exist_ok=True)
    roles = json.loads((HERE / "roles.json").read_text(encoding="utf-8"))
    for name, role in roles.items():
        for state, count in FRAMES.items():
            stem = [source / f"{role['model']}_{state}_{n:02d}" for n in range(count)]
            absent = [f"{p.name}_{kind}.png" for p in stem for kind in ("art", "mask") if not Path(f"{p}_{kind}.png").is_file()]
            if absent:
                sys.exit(f"{len(absent)} frames of {name} {state} are missing in {source}, the first is {absent[0]}: render them (README.md)")
            art = np.concatenate([art_frame(f"{p}_art.png") for p in stem], axis=1)
            mask = np.concatenate([mask_frame(f"{p}_mask.png") for p in stem], axis=1)
            Image.fromarray(art).save(out / f"{name}_{state}_art.webp", quality=76, alpha_quality=90, method=6)
            Image.fromarray(mask).save(out / f"{name}_{state}_mask.webp", lossless=True, method=6)
    total = sum(f.stat().st_size for f in out.glob("*.webp"))
    print(f"{len(roles) * len(FRAMES)} pairs, {total / 1e6:.1f} MB in {out}")


if __name__ == "__main__":
    main()
