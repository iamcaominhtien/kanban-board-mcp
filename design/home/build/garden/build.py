"""Take Monet's Woman in the Garden (1867) apart into its brush strokes.  python3 -I build.py SCAN WORK_DIR

SCAN is a full scan of the painting, 2790x2260 (not kept here; public domain):
https://uploads5.wikiart.org/images/claude-monet/jeanne-marguerite-lecadre-in-the-garden.jpg

Every leaf, blossom and flower that Monet put down as one touch is found, cut out with a soft edge and stored in an
atlas; what stays behind (shade between leaves, sky, lawn) becomes the layers under them. garden.js moves them: a leaf on
its twig, a twig on its tree, a tree on its foot. At rest the pieces come close to the scan, not to every pixel: the white
dust and the glints of varnish are taken off, and the soft edges are Monet's paint mixed with a guess of what is behind.
What the painting does not show is filled in: the ground behind the lady, the shade behind leaves. The loose petals are
new, cut from the paint of the blossoms.
"""

import json
import pathlib
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

rnd = np.random.default_rng(1867)

# ---------------------------------------------------------------- where things are (the scan shrunk to 1400 wide)
UNITS = 1400
CROWN = [
    (560, 335),
    (585, 300),
    (640, 300),
    (720, 292),
    (815, 325),
    (870, 385),
    (925, 460),
    (950, 520),
    (935, 555),
    (886, 580),
    (874, 618),
    (856, 645),
    (790, 640),
    (745, 650),
    (745, 785),
    (650, 785),
    (648, 660),
    (600, 712),
    (520, 722),
    (445, 670),
    (408, 610),
    (418, 530),
    (465, 480),
    (500, 420),
]
TRUNK = [(678, 590), (704, 590), (708, 812), (683, 812)]
YELLOW = [
    (866, 604),
    (892, 558),
    (950, 546),
    (1020, 552),
    (1085, 543),
    (1145, 590),
    (1175, 660),
    (1140, 725),
    (1085, 758),
    (1055, 760),
    (1054, 828),
    (1030, 828),
    (1026, 760),
    (1000, 760),
    (925, 750),
    (880, 690),
]
BED = [
    (312, 905),
    (330, 868),
    (360, 840),
    (470, 795),
    (640, 762),
    (760, 768),
    (872, 793),
    (930, 808),
    (958, 826),
    (1000, 833),
    (1030, 852),
    (1048, 876),
    (1066, 900),
    (1050, 930),
    (960, 962),
    (780, 975),
    (600, 974),
    (420, 960),
    (340, 935),
]
WHITE_BUSH = [(186, 765), (260, 742), (340, 705), (420, 720), (500, 770), (455, 828), (300, 850), (190, 850)]
ROSES = [(1112, 785), (1140, 715), (1185, 668), (1260, 675), (1310, 662), (1345, 640), (1400, 660), (1400, 820), (1112, 818)]
CLIMBER_LEFT = [(0, 280), (90, 210), (165, 265), (205, 380), (215, 520), (185, 640), (60, 660), (0, 640)]
CLIMBER = [
    (200, 420),
    (320, 322),
    (440, 360),
    (560, 380),
    (490, 480),
    (430, 500),
    (410, 620),
    (425, 705),
    (320, 715),
    (225, 695),
    (200, 560),
]
RIGHT_TREE = [
    (1030, 300),
    (1070, 240),
    (1120, 195),
    (1180, 235),
    (1230, 195),
    (1300, 205),
    (1372, 300),
    (1356, 400),
    (1250, 455),
    (1100, 445),
]
RIGHT_TREE += [(1036, 385)]
HEDGE = [(900, 420), (1000, 330), (1100, 430), (1250, 440), (1400, 370), (1400, 640), (1180, 640), (1130, 560), (960, 550), (930, 480)]
CYPRESSES = [(720, 0), (940, 0), (965, 150), (1000, 300), (960, 400), (800, 400), (730, 300)]
LADY = [(84, 648), (92, 606), (118, 587), (152, 585), (194, 607), (182, 624), (176, 636), (160, 642), (172, 665), (184, 700), (195, 724)]
LADY += [(183, 742), (183, 775), (198, 820), (212, 880), (229, 955), (192, 980), (130, 990), (68, 983), (32, 957), (50, 900), (74, 830)]
LADY += [(79, 775), (80, 750), (90, 700), (103, 665), (98, 664)]
HEAD = [(108, 632), (110, 618), (122, 610), (136, 610), (146, 618), (148, 634), (144, 648), (138, 658), (118, 662), (114, 648)]
PARASOL = [(82, 652), (90, 602), (118, 583), (154, 583), (198, 606), (184, 627), (170, 640), (150, 645), (128, 648), (116, 656), (106, 670)]
PARASOL += [(94, 666)]
OPEN_SKY = [(945, 0), (1400, 0), (1400, 350), (1376, 300), (1310, 200), (1180, 188), (1100, 185), (1030, 240), (1004, 180), (955, 90)]
#: a second patch of plain sky, between the right-hand tree and the picture edge, too pink to be found by colour
RIGHT_SKY = [(1362, 300), (1400, 300), (1400, 350), (1372, 358), (1362, 385), (1350, 385), (1358, 335)]
SHADOWS = [
    [(925, 960), (1040, 930), (1075, 905), (1200, 905), (1370, 960), (1350, 1010), (1220, 1035), (1080, 1025), (960, 990)],
    [(985, 822), (1030, 812), (1180, 826), (1320, 846), (1300, 868), (1150, 862), (1010, 850)],
]
#: trees that lean as a whole: name, foot x, foot y, height, lean of the top, sway of a twig (all in units)
PLANTS = {
    "crown": (692, 800, 490, 15.0, 5.0),
    "yellow": (1042, 825, 275, 13.0, 5.0),
    "right": (1240, 480, 290, 10.0, 4.0),
    "cypress": (850, 480, 480, 9.0, 2.0),
    "climber": (300, 740, 430, 4.0, 5.0),
    "climber_left": (90, 700, 480, 4.0, 5.0),
    "hedge": (1150, 700, 330, 3.0, 4.0),
    "white": (330, 850, 150, 4.0, 3.5),
    "roses": (1260, 806, 150, 7.0, 3.0),
    "bed": (690, 975, 210, 0.0, 4.2),
    "wood": (400, 800, 800, 5.0, 2.5),
}


def smoothstep(low, high, value):
    """0 below `low`, 1 above `high`, smooth between."""
    k = np.clip((value - low) / (high - low), 0, 1)
    return k * k * (3 - 2 * k)


def blur(plane, sigma):
    """Gaussian blur of a float plane, as three box blurs."""
    size = max(1, round((np.sqrt(4 * sigma * sigma + 1) - 1) / 2))
    out = plane.astype(np.float32)
    for axis in (0, 1):
        for _ in range(3):
            pad = [(size + 1, size) if i == axis else (0, 0) for i in range(2)]
            total = np.cumsum(np.pad(out, pad, mode="edge"), axis=axis, dtype=np.float64)
            n = out.shape[axis]
            upper = np.take(total, np.arange(2 * size + 1, 2 * size + 1 + n), axis=axis)
            out = ((upper - np.take(total, np.arange(n), axis=axis)) / (2 * size + 1)).astype(np.float32)
    return out


def inpaint(image, known, scales=(60, 30, 15, 8, 4, 2)):
    """The image with everything outside `known` (0..1) filled in from its surroundings, coarse to fine."""
    mean = [float((image[..., i] * known).sum() / max(known.sum(), 1)) for i in range(3)]
    filled = np.broadcast_to(np.array(mean, np.float32), image.shape)  # where nothing known is near
    for sigma in scales:
        weight = blur(known, sigma)
        guess = np.stack([blur(image[..., i] * known, sigma) for i in range(3)], -1) / np.maximum(weight, 1e-5)[..., None]
        sure = smoothstep(0.02, 0.2, weight)[..., None]
        filled = filled * (1 - sure) + guess * sure
    return image * known[..., None] + filled * (1 - known[..., None])


def reach(mask, seed):
    """The part of a boolean mask that is connected to `seed`, found by filling whole runs along rows and columns."""
    got = mask & seed
    while True:
        before = got.sum()
        for turned in (False, True):
            m, g = (mask.T, got.T) if turned else (mask, got)
            wall = np.pad(~m, ((0, 0), (0, 1)), constant_values=True)  # a run ends at the edge
            run = np.cumsum(wall.ravel()).reshape(wall.shape)[:, :-1]
            g = m & (np.bincount(run.ravel(), g.ravel()) > 0)[run]
            got = g.T if turned else g
        if got.sum() == before:
            return got


def noise(shape, cell):
    """A smooth random field in about -1..1 whose features are `cell` pixels wide."""
    small = rnd.uniform(-1, 1, (int(shape[0] / cell) + 4, int(shape[1] / cell) + 4)).astype(np.float32)
    big = Image.fromarray(small).resize((int(small.shape[1] * cell), int(small.shape[0] * cell)), Image.BICUBIC)
    return np.asarray(big)[: shape[0], : shape[1]]


def lift(image, under, alpha):
    """The colour that, laid over `under` with `alpha`, gives `image` again."""
    a = np.maximum(alpha, 0.08)[..., None]
    return np.clip((image - (1 - a) * under) / a, 0, 255)


def segments(value, sigma, prominence, largest):
    """Label the touches of paint: every pixel climbs to the top of its hill; hills with no real valley between them are one."""
    height, width = value.shape
    hill = blur(value, sigma) + rnd.uniform(0, 1e-3, value.shape).astype(np.float32)
    best, to = hill.copy(), np.arange(height * width).reshape(height, width)
    own = to.copy()
    wide, wide_id = np.pad(hill, 1, constant_values=-1), np.pad(own, 1)
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            window = (slice(1 + dy, 1 + dy + height), slice(1 + dx, 1 + dx + width))
            higher = wide[window] > best
            best = np.where(higher, wide[window], best)
            to = np.where(higher, wide_id[window], to)
    to = to.ravel()
    while True:
        further = to[to]
        if np.array_equal(further, to):
            break
        to = further
    tops, label = np.unique(to, return_inverse=True)
    label = label.reshape(height, width)
    top = hill.ravel()[tops].tolist()
    size = np.bincount(label.ravel()).tolist()
    pairs, saddles = [], []
    for one, two, h1, h2 in ((label[:, 1:], label[:, :-1], hill[:, 1:], hill[:, :-1]), (label[1:], label[:-1], hill[1:], hill[:-1])):
        edge = one != two
        low, high = np.minimum(one[edge], two[edge]).astype(np.int64), np.maximum(one[edge], two[edge])
        pairs.append(low * len(tops) + high)
        saddles.append(np.minimum(h1[edge], h2[edge]))
    pairs, saddles = np.concatenate(pairs), np.concatenate(saddles)
    parent = list(range(len(tops)))

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    for i in np.argsort(-saddles):
        one, two = find(int(pairs[i] // len(tops))), find(int(pairs[i] % len(tops)))
        if one == two or min(top[one], top[two]) - saddles[i] > prominence or size[one] + size[two] > largest:
            continue
        if top[one] < top[two]:
            one, two = two, one
        parent[two] = one
        size[one] += size[two]
    roots = np.array([find(i) for i in range(len(tops))])
    return np.unique(roots[label], return_inverse=True)[1].reshape(height, width)


def cut_petal(patch):
    """One loose petal, 48x36 pixels: a crooked little touch of the paint of the blossom `patch`, a little deeper than it."""
    v, u = np.mgrid[-18:18, -24:24] + 0.5
    u, v = u / 19, v / (15 * rnd.uniform(0.75, 1.0))
    v = v + rnd.uniform(-0.35, 0.35) * u * u
    turn, a, b, c = np.arctan2(v, u), *rnd.uniform(0, 6.28, 3)
    edge = 1 + 0.13 * np.sin(2 * turn + a) + 0.09 * np.sin(3 * turn + b) + 0.05 * np.sin(7 * turn + c)
    paint = np.asarray(Image.fromarray(patch.astype(np.uint8)).resize((48, 36), Image.BICUBIC)).astype(np.float32)
    value = paint.max(-1)
    tone = paint[value > np.percentile(value, 40)].mean(0)
    tone = 0.7 * tone + 0.3 * tone.max() * np.array([1.0, 0.91, 0.81])  # towards pink and cream
    colour = tone * 0.82 + 0.8 * (paint - paint.mean((0, 1))) + 14 * (u * np.cos(a) + v * np.sin(a))[..., None]
    colour = np.minimum(colour, tone * 0.95)
    alpha = smoothstep(1.0, 0.8, np.hypot(u, v) / edge + 0.0016 * (tone.max() - value))
    return np.dstack([colour, 255 * alpha]).clip(0, 255).astype(np.uint8)


class Painting:
    """The scan and the masks of the things in it."""

    def __init__(self, path):
        """Read the scan, take the white dust off its dark parts, and draw the masks."""
        scan = Image.open(path).convert("RGB")
        self.w, self.h = scan.size
        self.k = self.w / UNITS
        rgb = np.asarray(scan).astype(np.float32)
        median = np.asarray(scan.filter(ImageFilter.MedianFilter(7))).astype(np.float32)
        dust = (rgb.max(-1) - median.max(-1) > 26) & (blur(median.max(-1), 5) < 75)
        dust &= self.area(*SHADOWS) == 0  # there the specks are daisies
        dust = np.asarray(Image.fromarray(dust).convert("L").filter(ImageFilter.MaxFilter(3))) > 0
        # and the glints of varnish that dot the flowers and the grass
        glint = (rgb.min(-1) - median.min(-1) > 42) & (np.mgrid[0 : self.h, 0 : self.w][0] > 780 * self.k)
        glint &= self.area([(235, 770), (1110, 770), (1110, 1134), (235, 1134)]) > 0
        dust |= np.asarray(Image.fromarray(glint).convert("L").filter(ImageFilter.MaxFilter(3))) > 0
        self.rgb = np.where(dust[..., None], median, rgb)
        self.value = 0.6 * self.rgb.max(-1) + 0.4 * self.rgb @ np.array([0.3, 0.59, 0.11], np.float32)
        yy, xx = np.mgrid[0 : self.h, 0 : self.w].astype(np.float32)
        self.x, self.y = xx / self.k, yy / self.k

    def area(self, *polygons, soft=0.0):
        """The polygons as a 0..1 mask whose edge fades over `soft` units."""
        mask = Image.new("L", (self.w, self.h), 0)
        for points in polygons:
            ImageDraw.Draw(mask).polygon([(x * self.k, y * self.k) for x, y in points], fill=255)
        mask = np.asarray(mask).astype(np.float32) / 255
        return blur(mask, soft * self.k) if soft else mask


def lady_layers(p):
    """Cut the lady out: her matte, the paint behind her, her parasol and the rest of her."""
    r, g, b = (p.rgb[..., i] for i in range(3))
    near = p.area(LADY, soft=2.5)
    pale = smoothstep(62, 105, p.value) * smoothstep(0.50, 0.62, b / np.maximum(g, 1)) * smoothstep(0.86, 0.97, r / np.maximum(g, 1))
    inside = smoothstep(0.97, 1.0, p.area(LADY, soft=5) + 0.02) * smoothstep(40, 62, blur(p.value, 2))
    head = p.area(HEAD, soft=0.8) * (1 - smoothstep(100, 138, blur(b, 0.8)) * (p.y < 647))
    matte = np.maximum(np.clip(blur(pale, 0.9) * 1.25 - 0.1, 0, 1) * smoothstep(0.25, 0.6, near), np.maximum(inside, head))
    matte *= smoothstep(0.02, 0.15, near)
    # a wide margin, but a narrow one at her feet, where her own shadow begins
    margin = np.where(p.y > 960, blur(matte, 2), blur(matte, 5))
    clear = 1 - smoothstep(0.0, 0.04, margin)
    behind = inpaint(p.rgb, clear)
    grain = np.roll(p.value - blur(p.value, 6), int(150 * p.k), axis=1)  # so that it does not read as a smear
    behind = np.clip(behind * (1 + np.clip(grain / 60, -0.25, 0.25) * (1 - clear))[..., None], 0, 255)
    colour = lift(p.rgb, behind, matte)
    shade = matte * (1 - head) * p.area(PARASOL, soft=0.6)
    whole = inpaint(colour, np.clip(shade * 1.6 - 0.6, 0, 1), (12, 6, 3))
    parasol = np.maximum(shade, head * smoothstep(646, 636, p.y))
    return behind, np.dstack([whole, parasol * 255]), np.dstack([colour, np.maximum(head, matte * (1 - p.area(PARASOL, soft=0.6))) * 255])


def main():
    """Write the layers, the atlas of touches and scene.json into the work folder."""
    p, out = Painting(sys.argv[1]), pathlib.Path(sys.argv[2])
    out.mkdir(parents=True, exist_ok=True)

    def save(name, array):
        Image.fromarray(np.clip(array + 0.5, 0, 255).astype(np.uint8)).save(out / name, compress_level=1)

    paint, parasol, body = lady_layers(p)
    save("parasol.png", parasol)
    save("body.png", body)
    p.value = 0.6 * paint.max(-1) + 0.4 * paint @ np.array([0.3, 0.59, 0.11], np.float32)

    # ------------------------------------------------------------ sky and lawn
    r, g, b = (paint[..., i] for i in range(3))
    sky = smoothstep(2, 20, blur(b - g, 1.0)) * smoothstep(72, 98, blur(p.value, 1.0)) * (p.x > 722) * (p.y < 470)
    sky = np.maximum(np.maximum(sky, smoothstep(0.9, 1.0, blur(sky, 6))), p.area(OPEN_SKY, soft=3))
    right = p.area(RIGHT_SKY, soft=1.5)
    sky = np.maximum(sky, right)
    # Monet's sky is grey and pink in places: what is close in colour to the sky around it is sky too
    sure = smoothstep(0.75, 0.98, blur(sky, 4)) * sky
    around = inpaint(paint, sure, (60, 30, 15))
    alike = 1 - smoothstep(16, 44, blur(np.abs(paint - around).max(-1), 1.0))
    sky = np.maximum(sky, alike * smoothstep(0.05, 0.25, blur(sure, 12)) * (p.x > 722) * (p.y < 470))
    # the sky behind the trees is the one that reaches the open sky; a glimpse of it between leaves belongs to the tree
    glimpse = sky
    sky = sky * blur(reach(sky > 0.35, (p.area(OPEN_SKY) > 0.5) | (right > 0.5) | (p.y < 4)).astype(np.float32), 1.0)
    sky = np.maximum(sky, np.maximum(p.area(OPEN_SKY, soft=3), right))
    # and a stain in the sky that touches no tree is a stain in the sky, unless it is as dark as a leaf
    loose = (sky < 0.65) & ~reach(sky < 0.65, p.y > 470) & (np.abs(paint - around).max(-1) < 75)
    sky = np.maximum(sky, np.clip(blur(loose.astype(np.float32), 1.5) * 2, 0, 1))
    known = smoothstep(0.9, 0.995, blur(sky, 6)) * sky
    skin = inpaint(paint, known)
    canvas = np.clip(paint - np.stack([blur(paint[..., i], 4) for i in range(3)], -1), -14, 14)
    canvas = np.where((p.y < 200)[..., None], np.roll(canvas, -int(250 * p.k), axis=1), np.roll(canvas, int(190 * p.k), axis=0))
    skin = np.clip(skin + canvas * (1 - known)[..., None], 0, 255)  # the weave of the open sky, where the sky is filled in
    # the trees without the sky that shines in at their edge
    paint = np.clip((paint - sky[..., None] * skin) / np.maximum(1 - sky, 0.25)[..., None], 0, 255)
    paint = inpaint(paint, 1 - smoothstep(0.45, 0.75, sky), (250, 120, 60, 30, 12, 6, 3))
    save("sky.png", skin)
    edge = np.interp(p.x, [0, 60, 250, 330, 420, 1000, 1100, 1200, 1400], [868, 866, 868, 868, 840, 822, 816, 820, 824])
    lawn = smoothstep(-2, 2, p.y - edge)

    # ------------------------------------------------------------ which plant every pixel belongs to: later entries win
    names = list(PLANTS)
    plant = np.full(p.value.shape, names.index("wood"), np.uint8)
    shapes = (("cypress", CYPRESSES), ("hedge", HEDGE), ("right", RIGHT_TREE), ("climber", CLIMBER), ("climber_left", CLIMBER_LEFT))
    for name, shape in (*shapes, ("white", WHITE_BUSH), ("roses", ROSES), ("crown", CROWN), ("yellow", YELLOW), ("bed", BED)):
        plant[p.area(shape) > 0.5] = names.index(name)
    grass = (blur(g, 4) > 1.02 * blur(r, 4)) & (blur(g, 4) > 80) & (plant == names.index("bed")) & (p.x > 900) & (p.y < 895)
    ground = (lawn > 0.5) & ~np.isin(plant, [names.index(n) for n in ("bed", "roses", "white", "yellow", "crown")])

    # ------------------------------------------------------------ the touches
    red = np.clip(r - 1.5 * g, 0, 90) * (plant == names.index("bed"))
    label = segments(p.value + 0.9 * red, 1.15 * p.k, 8, int(230 * p.k * p.k))
    count = label.max() + 1
    flat = label.ravel()
    size = np.bincount(flat)
    peak = np.zeros(count, np.float32)
    np.maximum.at(peak, flat, blur(p.value, 1.2).ravel())
    floor = np.full(count, 255, np.float32)
    np.minimum.at(floor, flat, blur(p.value, 1.2).ravel())
    cx, cy = np.bincount(flat, p.x.ravel()) / size, np.bincount(flat, p.y.ravel()) / size
    at = (np.clip(cy * p.k, 0, p.h - 1).astype(int), np.clip(cx * p.k, 0, p.w - 1).astype(int))
    fixed = np.maximum(p.area(TRUNK, soft=1.5), p.area([(1027, 762), (1055, 762), (1055, 830), (1027, 830)]))
    stems = p.area(*[[(x - 4, 712), (x + 4, 712), (x + 4, 790), (x - 4, 790)] for x in (1213, 1245, 1305, 1360)])
    wanted = (
        (peak > 40)
        & (peak - floor > 15)
        & (size > 9 * p.k * p.k)
        & (np.bincount(flat, np.maximum(sky, glimpse).ravel()) / size < 0.35)
        & ~(ground | grass)[at]
        & (np.maximum(fixed, stems)[at] < 0.5)
    )
    share = np.where(wanted[label], smoothstep(0.34, 0.56, blur(p.value, 0.8) / np.maximum(peak[label], 1)), 0)
    share *= 1 - np.maximum(fixed, stems)
    share *= 1 - sky

    # ------------------------------------------------------------ what lies under them
    gone = blur(share, 1.0)
    under = inpaint(paint, 1 - smoothstep(0.02, 0.2, blur(share, 2.0)), (120, 40, 20, 10, 5, 3))
    # deep in a tree there is more foliage behind a leaf, at its rim there is shade
    deep = 0.28 * smoothstep(0.25, 0.5, blur(share, 9 * p.k))[..., None]
    soft = np.stack([blur(paint[..., i], 5 * p.k) for i in range(3)], -1)
    under = np.where(gone[..., None] > 0.01, under * (1 - deep) + np.minimum(soft, under * 2 + 20) * deep, under)
    # grain from the leaves further on, so that a bared patch reads as paint and not as a smear
    grain = np.roll(p.value - blur(p.value, 6), (int(23 * p.k), int(41 * p.k)), axis=(0, 1))
    under *= (1 + np.clip(grain / 55, -0.3, 0.45) * smoothstep(0.02, 0.4, gone))[..., None]

    crown = np.maximum(p.area(CROWN, soft=7), p.area(TRUNK, soft=1.0)) * smoothstep(300, 330, p.y)
    crown = np.maximum(np.clip(crown * 1.7 - 0.7, 0, 1), p.area(TRUNK, soft=1.0))
    yellow = np.clip(p.area(YELLOW, soft=6) * 1.7 - 0.7, 0, 1)
    bed = np.clip(p.area(BED, soft=2.5) * 1.4 - 0.2, 0, 1)
    in_front = np.maximum(np.maximum(crown, yellow), bed)
    yellow = np.clip(p.area(YELLOW, soft=6) * 3.0 - 2.0, 0, 1)
    yellow *= smoothstep(903, 928, p.x)  # on the left single leaves reach out of its shade, over what is behind it
    back_known = 1 - smoothstep(0, 0.3, in_front)
    back_known *= 1 - smoothstep(0.0, 0.5, lawn * (~np.isin(plant, [names.index("roses"), names.index("white")])))
    back = inpaint(under, back_known, (250, 120, 60, 30, 15, 8))
    weave = np.random.default_rng(3).normal(0, 1, (*back_known.shape, 3)).astype(np.float32)
    weave = np.stack([blur(weave[..., i], 0.8) for i in range(3)], -1) * np.array([9.0, 11.0, 14.0], np.float32)
    back = np.clip(back + weave * (1 - back_known)[..., None], 0, 255)
    save("back.png", np.dstack([back, (1 - sky) * 255]))
    save("crown.png", np.dstack([under, crown * 255]))
    save("yellow.png", np.dstack([under, yellow * 255]))
    save("bed.png", np.dstack([under, bed * 255]))

    # the lawn without its two tree shadows, and the shadows as a picture of how much light they take
    full = inpaint(paint, lawn * (1 - smoothstep(0, 0.2, in_front)), (250, 100, 40, 20, 10, 5))
    dark = p.area(*SHADOWS, soft=5)
    # the daisies in the shade are pale specks, unlike the green flecks of sun: they lie on the lawn, not in its shadow
    tone, near = full.min(-1), blur(full.min(-1), 5 * p.k)
    daisy = smoothstep(14, 34, blur(tone, 0.8) - np.minimum(near, blur(tone, 2.5 * p.k))) * smoothstep(0.02, 0.15, dark)
    daisy = np.clip(blur(np.asarray(Image.fromarray(daisy).filter(ImageFilter.MaxFilter(5))), 1.2) * 1.4, 0, 1)
    bare = inpaint(full, 1 - smoothstep(0.0, 0.1, blur(daisy, 1.5)), (30, 12, 6, 3))
    save("daisies.png", np.dstack([lift(full, bare, daisy), daisy * 255]))
    full = bare
    lit = inpaint(full, 1 - smoothstep(0.02, 0.2, dark), (60, 40, 25))
    light = [blur(full[..., i], 2.2) / np.maximum(blur(lit[..., i], 2.2), 1) for i in range(3)]
    shadow = np.clip(np.stack(light, -1), 0.06, 1.0)
    shadow = 1 - (1 - shadow) * smoothstep(0.02, 0.4, dark)[..., None]
    roses = blur((np.isin(plant, [names.index("roses"), names.index("white")])).astype(np.float32), 3)
    save("lawn.png", np.dstack([np.minimum(full / shadow, lit * 2 + 40), lawn * (1 - roses) * 255]))
    save("shadow.png", shadow * 255)

    # ------------------------------------------------------------ the atlas
    chosen = np.nonzero(wanted & (np.bincount(flat, share.ravel()) > 6 * p.k * p.k))[0]
    order = np.argsort(flat, kind="stable")
    starts = np.concatenate([[0], np.cumsum(size)])
    pad = 4
    touches = []
    for i in chosen:
        pixels = order[starts[i] : starts[i + 1]]
        ys, xs = pixels // p.w, pixels % p.w
        x0, x1, y0, y1 = xs.min() - pad, xs.max() + pad + 1, ys.min() - pad, ys.max() + pad + 1
        if x0 < 0 or y0 < 0 or x1 > p.w or y1 > p.h:
            x0, y0, x1, y1 = max(0, x0), max(0, y0), min(p.w, x1), min(p.h, y1)
        window = (slice(y0, y1), slice(x0, x1))
        mine = Image.fromarray(((label[window] == i) * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(3))
        mine = np.asarray(mine.filter(ImageFilter.GaussianBlur(0.9))).astype(np.float32) / 255
        alpha = np.clip(mine * 1.35 - 0.1, 0, 1) * smoothstep(0.34, 0.56, blur(p.value[window], 0.8) / peak[i])
        alpha *= (1 - np.maximum(fixed, stems)[window]) * (1 - sky[window])
        colour = lift(paint[window], under[window], alpha)
        touches.append((i, x0, y0, np.dstack([colour, alpha * 255]).clip(0, 255).astype(np.uint8)))
    side = 4096
    sheet = np.zeros((side, side, 4), np.uint8)
    place, px, py, row = {}, 0, 0, 0
    for i, _, _, picture in sorted(touches, key=lambda s: -s[3].shape[0]):
        ph, pw = picture.shape[:2]
        if px + pw > side:
            px, py, row = 0, py + row, 0
        sheet[py : py + ph, px : px + pw] = picture
        place[i] = (px, py)
        px, row = px + pw, max(row, ph)
    petals = []
    pale = [i for i in chosen if plant[at[0][i], at[1][i]] == names.index("crown") and paint[at[0][i], at[1][i]].min() > 150]
    for n, i in enumerate(rnd.choice(pale, 16, replace=False)):
        y, x = at[0][i], at[1][i]
        sheet[side - 40 : side - 4, n * 56 + 4 : n * 56 + 52] = cut_petal(paint[y - 6 : y + 6, x - 8 : x + 8])
        petals.append([n * 56 + 4, side - 40, 48, 36])
    print(len(touches), "touches; the atlas is filled to row", py + row, "of", side)
    Image.fromarray(sheet).save(out / "atlas.png", compress_level=1)

    # ------------------------------------------------------------ twigs: neighbours that move as one
    phase, gain, ripple = noise(p.value.shape, 70 * p.k), noise(p.value.shape, 55 * p.k), noise(p.value.shape, 26 * p.k)
    step = 34.0
    seeds = {(i, j): (rnd.uniform(0.1, 0.9), rnd.uniform(0.1, 0.9)) for i in range(-1, 44) for j in range(-1, 36)}

    def twig(x, y):
        """The centre of the twig that (x, y) hangs on."""
        i, j = int(x // step), int(y // step)
        near = [((i + a + seeds[i + a, j + c][0]) * step, (j + c + seeds[i + a, j + c][1]) * step) for a in (-1, 0, 1) for c in (-1, 0, 1)]
        return min(near, key=lambda s: (s[0] - x) ** 2 + (s[1] - y) ** 2)

    def read(field, x, y):
        return float(field[int(np.clip(y * p.k, 0, p.h - 1)), int(np.clip(x * p.k, 0, p.w - 1))])

    rows = []
    for i, x0, y0, picture in sorted(touches, key=lambda s: peak[s[0]] + rnd.uniform(-12, 12)):
        ph, pw = picture.shape[:2]
        tx, ty = twig(cx[i], cy[i])
        here = plant[at[0][i], at[1][i]]
        colour = paint[at[0][i], at[1][i]]
        kind = 0
        if colour[2] > colour[0] * 1.25 and colour[2] > colour[1] and names[here] in ("wood", "cypress"):
            kind = 1  # the sky seen through the wood
        elif names[here] == "bed" and colour[0] > colour[1] * 1.5:
            kind = 2  # a red flower
        elif names[here] == "crown" and colour.min() > 105:
            kind = 3  # a pale blossom, which may lose a petal
        centre = [round(float(v), 1) for v in (cx[i], cy[i], tx, ty)]
        chance = [round(v, 3) for v in (read(phase, tx, ty), read(gain, tx, ty), read(ripple, cx[i], cy[i]))]
        rows.append([int(x0), int(y0), pw, ph, *place[i], *centre, int(here), kind, *chance, int(peak[i])])

    # the layers bend on a grid, with the same fields the twigs read
    grid = 12
    nx, ny = UNITS // grid + 2, int(p.h / p.k) // grid + 2
    fields = []
    weights = [blur((plant == n).astype(np.float32), 9 * p.k) for n in range(len(names))]
    for j in range(ny):
        for i in range(nx):
            x, y = min(i * grid, UNITS), min(j * grid, p.h / p.k)
            share_of = [round(read(w, x, y), 2) for w in weights]
            fields.append([round(read(phase, x, y), 3), round(read(gain, x, y), 3), *share_of])
    scene = {
        "size": [p.w, p.h],
        "unit": p.k,
        "atlas": side,
        "plants": [[name, *PLANTS[name]] for name in names],
        "touches": rows,
        "petals": petals,
        "grid": {"step": grid, "nx": nx, "ny": ny, "fields": fields},
    }
    (out / "scene.json").write_text(json.dumps(scene, separators=(",", ":")))


if __name__ == "__main__":
    main()
