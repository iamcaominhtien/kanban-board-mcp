"""Night sky and far skyline behind the render, glows and falling snow on top, then dither.

Run: python3 post.py RENDER_DIR OUT_DIR
"""

import json
import math
import pathlib
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

W, H, LOOP, SCALE = 576, 360, 150, 3
src, dst = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
dst.mkdir(exist_ok=True)
rng = np.random.default_rng(4)
BAYER = (np.array([[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]) + 0.5) / 16 - 0.5
TILE = np.tile(BAYER, (H // 4, W // 4))
YY, XX = np.mgrid[0:H, 0:W]


def backdrop():
    stops = [(0, (10, 12, 34)), (55, (28, 30, 70)), (95, (62, 50, 98)), (115, (104, 70, 110)), (H, (104, 70, 110))]
    sky = np.zeros((H, W, 3))
    for c in range(3):
        sky[..., c] = np.interp(YY, [s[0] for s in stops], [s[1][c] for s in stops])
    d = np.hypot(XX - 62, YY - 34)
    sky += np.exp(-d / 22)[..., None] * np.array((70, 80, 110))
    sky[d < 13] = (232, 236, 250)
    for cx, cy, r in ((57, 30, 3.5), (68, 39, 2.5), (66, 27, 1.5)):
        sky[np.hypot(XX - cx, YY - cy) < r] = (196, 204, 232)

    town = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    dr = ImageDraw.Draw(town)
    blink = []
    for colour, low, high, chance in (((44, 40, 82), 50, 92, 0.1), ((30, 30, 62), 68, 108, 0.16)):
        x = -8
        while x < W:
            w, top = int(rng.integers(16, 40)), int(rng.integers(low, high))
            dr.rectangle([x, top, x + w, 140], fill=colour)
            dr.rectangle([x, top, x + w, top + 1], fill=(108, 108, 150))
            if rng.random() < 0.25:
                dr.line([x + w // 2, top - 10, x + w // 2, top], fill=colour)
                blink.append((x + w // 2, top - 11))
            for wy in range(top + 5, 118, 5):
                for wx in range(x + 3, x + w - 2, 5):
                    if rng.random() < chance:
                        warm = (214, 160, 100) if rng.random() < 0.8 else (130, 170, 220)
                        dr.rectangle([wx, wy, wx + 1, wy + 1], fill=warm)
            x += w + int(rng.integers(0, 5))
    return sky, np.asarray(town).astype(float), blink


SKY, TOWN, BLINK = backdrop()
STARS = [(int(rng.integers(0, W)), int(rng.integers(0, 70)), rng.random(), int(rng.integers(2, 6))) for _ in range(110)]


def glow_map(cx, cy, radius):
    d = np.hypot(XX - cx, YY - cy) / radius
    return np.clip(1 - d, 0, 1) ** 2


HALO = np.zeros((H, W, 3))
for u, v, r, colour, strength in json.loads(pathlib.Path(f"{src}.halos.json").read_text()):
    HALO += glow_map(u, v, r)[..., None] * np.array(colour) * strength * 0.5

# snow: (flakes, fall distance per cycle, cycles per loop, size, opacity, sway)
LAYERS = []
for n, dist, cycles, size, alpha, sway in ((504, 180, 1, 1, 0.45, 3), (312, 360, 1, 1, 0.85, 7), (84, 180, 3, 2, 0.95, 11)):
    flakes = np.column_stack([rng.uniform(0, W, n), rng.uniform(0, dist, n), rng.uniform(0, math.tau, n),
                              rng.integers(1, 4, n)])
    LAYERS.append((flakes, dist, cycles, size, alpha, sway))


def snowfall(img, t):
    colour = np.array((236, 240, 255))
    for flakes, dist, cycles, size, alpha, sway in LAYERS:
        for x0, y0, phase, k in flakes:
            y = (y0 + t * cycles * dist) % dist
            x = int(x0 + sway * math.sin(math.tau * k * t + phase)) % W
            for yy in range(int(y), H, dist):
                patch = img[yy : yy + size, x : x + size]
                patch += (colour - patch) * alpha


def compose(i):
    t = i / LOOP
    img = SKY.copy()
    for x, y, ph, k in STARS:
        a = 0.35 + 0.65 * max(0.0, math.sin(math.tau * (k * t + ph)))
        img[y, x] += (np.array((220, 226, 255)) - img[y, x]) * a
    a = TOWN[..., 3:] / 255
    img = img * (1 - a) + TOWN[..., :3] * a
    for n, (x, y) in enumerate(BLINK):
        if (int(t * 10) + n) % 2 and 0 <= y < H:
            img[y : y + 2, x : x + 2] = (255, 70, 70)
    fg = np.asarray(Image.open(src / f"f{i:04d}.png").convert("RGBA")).astype(float)
    fa = fg[..., 3:] / 255
    img = img * (1 - fa) + fg[..., :3] * fa

    # bloom from whatever is bright and warm (windows, lamps, headlights)
    bright = np.clip(img[..., 0] - 190, 0, None) * np.clip((img[..., 0] - img[..., 2] - 30) / 60, 0, 1)
    soft = np.asarray(Image.fromarray(np.clip(bright * 3, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(4)))
    img += soft[..., None] / 255 * np.array((150, 90, 40))
    img += HALO * (1 + 0.05 * math.sin(math.tau * 7 * t)) * (1 - np.clip(img / 255, 0, 1))
    snowfall(img, t)
    d = np.hypot((XX - W / 2) / (W / 2), (YY - H / 2) / (H / 2))
    img *= (1 - 0.22 * np.clip(d - 0.6, 0, 1))[..., None]
    return np.clip(img, 0, 255)


ids = sorted(int(p.stem[1:]) for p in src.glob("f*.png"))
frames = {i: compose(i) for i in ids}
sample = np.concatenate([frames[i] for i in ids[:: max(1, len(ids) // 3)]]).astype(np.uint8)
palette = Image.fromarray(sample).quantize(colors=128, method=Image.Quantize.MEDIANCUT, kmeans=3)
for i, f in frames.items():
    d = np.clip(f + TILE[..., None] * 11, 0, 255).astype(np.uint8)
    q = Image.fromarray(d).quantize(palette=palette, dither=Image.Dither.NONE).convert("RGB")
    q.resize((W * SCALE, H * SCALE), Image.Resampling.NEAREST).save(dst / f"f{i:04d}.png")
