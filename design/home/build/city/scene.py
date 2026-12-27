"""A snowed-in city square at night, all built from code.

Run: blender -b -P scene.py -- OUT_DIR [frame ...]

Layout is in output pixels (u right, v down, 480x360). The camera is orthographic, pitched
down 30 degrees, so one world unit across the ground is one pixel. Every motion has a whole
number of cycles in LOOP frames, so the video loops.
"""

import json
import math
import random
import sys

import bpy
import numpy as np

W, H, LOOP = 576, 360, 150
PITCH = math.radians(30)
SP, CP = math.sin(PITCH), math.cos(PITCH)
TAU = math.tau
HORIZON = 112

args = sys.argv[sys.argv.index("--") + 1 :]
OUT, FRAMES = args[0], [int(a) for a in args[1:]] or list(range(LOOP))
rng = random.Random(21)


def ground(u, v, z=0.0):
    return (u - W / 2, (H / 2 - v) / SP, z)


def screen(x, y, z):
    return x + W / 2, H / 2 - (y * SP + z * CP)


def lin(c):
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in (i / 255 for i in c))


bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
MATS = {}


def mat(color, glow=0.0):
    key = (color, glow)
    if key not in MATS:
        m = bpy.data.materials.new(f"m{len(MATS)}")
        m.use_nodes = True
        nt = m.node_tree
        nt.nodes.clear()
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        if glow:
            sh = nt.nodes.new("ShaderNodeEmission")
            sh.inputs["Strength"].default_value = glow
        else:
            sh = nt.nodes.new("ShaderNodeBsdfDiffuse")
        sh.inputs["Color"].default_value = (*lin(color), 1)
        nt.links.new(sh.outputs[0], out.inputs[0])
        MATS[key] = m
    return MATS[key]


class Mesh:
    def __init__(self):
        self.v, self.f, self.m, self.slots = [], [], [], []

    def face(self, pts, color, glow=0.0):
        m = mat(color, glow)
        if m not in self.slots:
            self.slots.append(m)
        n = len(self.v)
        self.v += pts
        self.f.append(list(range(n, n + len(pts))))
        self.m.append(self.slots.index(m))

    def box(self, x, y, z, sx, sy, sz, color, glow=0.0, rot=0.0):
        c, s = math.cos(rot), math.sin(rot)
        p = [
            (x + c * dx - s * dy, y + s * dx + c * dy, z + dz)
            for dz in (0, sz)
            for dx, dy in ((-sx / 2, -sy / 2), (sx / 2, -sy / 2), (sx / 2, sy / 2), (-sx / 2, sy / 2))
        ]
        for q in ((0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)):
            self.face([p[i] for i in q], color, glow)

    def ring(self, x, y, z, r0, r1, h, n, colors, glow=0.0):
        a = [(x + r0 * math.cos(TAU * i / n), y + r0 * math.sin(TAU * i / n), z) for i in range(n)]
        b = [(x + r1 * math.cos(TAU * i / n), y + r1 * math.sin(TAU * i / n), z + h) for i in range(n)]
        for i in range(n):
            j = (i + 1) % n
            self.face([a[i], a[j], b[j], b[i]], colors[i % len(colors)], glow)
        self.face(b, colors[0], glow)

    def data(self, name="mesh"):
        me = bpy.data.meshes.new(name)
        me.from_pydata(self.v, [], self.f)
        for m in self.slots:
            me.materials.append(m)
        me.polygons.foreach_set("material_index", self.m)
        return me


def place(me, loc=(0, 0, 0), rot=0.0, scale=1.0, shadow=True):
    o = bpy.data.objects.new("o", me)
    o.location, o.rotation_euler.z, o.scale = loc, rot, (scale,) * 3
    o.visible_shadow = shadow
    scene.collection.objects.link(o)
    return o


def point_light(loc, color, power, radius=2.0):
    li = bpy.data.lights.new("l", "POINT")
    li.energy, li.color, li.shadow_soft_size = power, color, radius
    o = bpy.data.objects.new("l", li)
    o.location = loc
    scene.collection.objects.link(o)
    return o


SNOW, SNOW_D = (232, 236, 248), (190, 198, 222)
DARK, IRON = (30, 34, 52), (52, 56, 76)
WOOD, WOOD_D = (116, 76, 56), (74, 50, 44)
WARM = [(255, 196, 104), (255, 214, 140), (250, 172, 88), (255, 232, 180)]
GLASS = (30, 40, 70)
RED, GREEN = (196, 56, 62), (48, 110, 84)
COATS = [(176, 52, 60), (58, 90, 150), (48, 116, 106), (200, 148, 52), (116, 70, 130),
         (206, 206, 220), (52, 54, 76), (190, 94, 52), (86, 124, 76)]

movers = []  # (object, t -> (location, heading))
LAMPS, HALOS = [], []  # screen positions the post step puts a glow on


def halo(loc, radius, color, strength=1.0):
    u, v = screen(*loc)
    HALOS.append((u, v, radius, color, strength))


# ---------------------------------------------------------------- ground
def paint_ground():
    u0, v0, tw, th = -30, HORIZON, 640, 280
    nr = np.random.default_rng(5)

    def noise(cell):
        g = nr.random((th // cell + 2, tw // cell + 2))
        yy, xx = np.mgrid[0:th, 0:tw] / cell
        yi, xi = yy.astype(int), xx.astype(int)
        fy, fx = yy - yi, xx - xi
        fy, fx = fy * fy * (3 - 2 * fy), fx * fx * (3 - 2 * fx)
        a = g[yi, xi] * (1 - fx) + g[yi, xi + 1] * fx
        b = g[yi + 1, xi] * (1 - fx) + g[yi + 1, xi + 1] * fx
        return a * (1 - fy) + b * fy

    img = np.empty((th, tw, 3))
    img[:] = SNOW
    img += ((noise(30) - 0.5) * 18 + (noise(7) - 0.5) * 10)[..., None]

    def paint(u, v, col, w=1, h=1, a=1.0):
        x, y = int(u - u0), int(v - v0)
        if 0 <= x <= tw - w and 0 <= y <= th - h:
            img[y : y + h, x : x + w] = img[y : y + h, x : x + w] * (1 - a) + np.array(col) * a

    # road: packed snow, tyre ruts, tram rails
    road = slice(206 - v0, 266 - v0)
    img[road] = img[road] * 0.55 + np.array((128, 134, 164)) * 0.45
    img[road] += ((noise(4)[road] - 0.5) * 26)[..., None]
    for x in range(u0, u0 + tw):
        for v in (214, 221):
            paint(x, v, (66, 68, 92), a=0.9)
        for centre in (237, 255):
            for d in (-4, 3):
                paint(x, centre + d + round(math.sin(x / 47 + centre)), (84, 88, 120), 1, 2, 0.65)
    # footprints on the pavements and the square
    for v, n in ((196, 150), (274, 190)):
        for _ in range(n):
            paint(nr.uniform(0, W), v + nr.normal(0, 3), (150, 160, 196), 2, 1, 0.8)
    for _ in range(46):
        x, y = nr.uniform(30, 550), nr.uniform(292, 356)
        dx, dy = nr.uniform(-3.4, 3.4), nr.uniform(-1.4, 1.4)
        for k in range(int(nr.uniform(5, 16))):
            paint(x + dx * k + (k % 2) * 2, y + dy * k, (162, 172, 206), a=0.8)
    # skating rink
    yy, xx = np.mgrid[0:th, 0:tw]
    r = ((xx + u0 - 98) / 70) ** 2 + ((yy + v0 - 324) / 27) ** 2
    ice = r < 1
    img[ice] = np.array((176, 224, 250)) + ((noise(12)[ice] - 0.5) * 30)[:, None]
    for _ in range(70):
        a, rr = nr.uniform(0, TAU), nr.uniform(0.3, 0.9)
        for k in range(14):
            paint(98 + 70 * rr * math.cos(a + k * 0.04), 324 + 27 * rr * math.sin(a + k * 0.04), (214, 236, 248), a=0.6)

    bim = bpy.data.images.new("ground", tw, th, alpha=True)
    rgba = np.ones((th, tw, 4), np.float32)
    rgba[..., :3] = np.clip(img[::-1] / 255, 0, 1)
    bim.pixels.foreach_set(rgba.ravel())
    m = bpy.data.materials.new("ground")
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image, tex.interpolation = bim, "Closest"
    dif = nt.nodes.new("ShaderNodeBsdfDiffuse")
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(tex.outputs["Color"], dif.inputs["Color"])
    nt.links.new(dif.outputs[0], out.inputs[0])
    me = bpy.data.meshes.new("ground")
    me.from_pydata([ground(u0, v0 + th), ground(u0 + tw, v0 + th), ground(u0 + tw, v0), ground(u0, v0)], [], [[0, 1, 2, 3]])
    uv = me.uv_layers.new()
    for i, c in enumerate(((0, 0), (1, 0), (1, 1), (0, 1))):
        uv.data[i].uv = c
    me.materials.append(m)
    place(me)


paint_ground()
city = Mesh()

# snow banks along the kerbs
for v in (205, 267):
    u = -10
    while u < 590:
        w = rng.uniform(9, 22)
        city.box(*ground(u + w / 2, v), w, rng.uniform(4, 6), rng.uniform(1.5, 3), SNOW)
        u += w - 1


# ---------------------------------------------------------------- buildings
def window(m, x, y, z, w, h, lit=True):
    colour = rng.choice(WARM) if lit else GLASS
    m.box(x, y - 0.3, z, w, 0.8, h, colour, glow=rng.choice((0.75, 0.9, 1.05)) if lit else 0.0)
    m.box(x, y - 0.8, z, 0.8, 0.5, h, DARK)
    m.box(x, y - 0.8, z + h * 0.55, w, 0.5, 0.8, DARK)
    m.box(x, y - 1.6, z - 1.4, w + 2.4, 2.8, 1.4, SNOW)


def roof_flat(m, x, y, w, d, h):
    m.box(x, y, h, w + 3, d + 3, 2.6, DARK)
    m.box(x, y, h + 2.6, w + 2, d + 2, 2.6, SNOW)
    sx = w * 0.4
    m.box(x - w * 0.22, y - 3, h + 5.25, sx, d * 0.5, 2.0, SNOW)


def roof_gable(m, x, y, w, d, h, wall, rise):
    f, b = y - d / 2 - 3, y + d / 2 + 2
    m.face([(x - w / 2, y - d / 2, h), (x + w / 2, y - d / 2, h), (x, y - d / 2, h + rise - 2)], wall)
    window(m, x, y - d / 2, h + rise * 0.22, 8, 8)
    for side in (-1, 1):
        ex = x + side * (w / 2 + 3)
        m.face([(ex, f, h), (x, f, h + rise), (x, b, h + rise), (ex, b, h)], SNOW)
        m.face([(ex, f, h - 3), (x, f, h + rise - 3), (x, f, h + rise), (ex, f, h)], WOOD_D)


chimneys = []


def building(u, width, height, wall, gable=0, depth=30, base=187, shop=RED):
    x, y, _ = ground(u, base)
    y += depth / 2
    city.box(x, y, 0, width, depth, height, wall)
    front = y - depth / 2
    # ground floor: shop window, door, awning, sign
    city.box(x - width * 0.14, front - 0.4, 2, width * 0.52, 0.8, 14, rng.choice(WARM), glow=0.95)
    for k in (-0.3, -0.14, 0.02):
        city.box(x + width * k, front - 1, 2, 1, 0.6, 14, DARK)
    city.box(x + width * 0.29, front - 0.4, 0, 10, 0.8, 16, WOOD_D)
    city.box(x + width * 0.29, front - 1, 8, 6, 0.6, 5, rng.choice(WARM), glow=0.8)
    for i in range(int(width // 6)):
        sx = x - width / 2 + 3 + i * 6
        city.box(sx, front - 5, 18, 6, 10, 2.4, shop if i % 2 else (226, 218, 220))
    city.box(x, front - 5.5, 20.4, width - 2, 8, 1.6, SNOW)
    cols = max(2, int(width // 16))
    z = 30
    while z + 13 < height:
        for c in range(cols):
            window(city, x - width / 2 + (c + 0.5) * width / cols, front, z, 8, 10, lit=rng.random() < 0.55)
        city.box(x, front - 1, z - 4, width, 2, 1.2, DARK)
        z += 17
    if gable:
        roof_gable(city, x, y, width, depth, height, wall, gable)
        cxp, cz = x + width * 0.24, height + gable * 0.35
    else:
        roof_flat(city, x, y, width, depth, height)
        cxp, cz = x + width * 0.22, height + 5
    city.box(cxp, y + 3, cz + 0.3, 7, 7, gable * 0.5 + 9 if gable else 10, (96, 58, 58))
    top = cz + (gable * 0.5 + 9 if gable else 10)
    city.box(cxp, y + 3, top, 9, 9, 2, SNOW)
    chimneys.append((cxp, y + 3, top + 3))


building(16, 56, 92, (84, 62, 92), shop=GREEN)
building(78, 62, 66, (118, 62, 60), gable=30)
building(143, 60, 108, (62, 76, 108), shop=(60, 92, 150))
building(210, 66, 76, (128, 98, 72), gable=26)
building(268, 46, 58, (52, 88, 94), gable=22, shop=(200, 148, 52))
building(372, 60, 82, (116, 60, 66), gable=30, shop=GREEN)
building(431, 54, 112, (70, 72, 104))
building(481, 42, 70, (124, 94, 70), gable=22)
building(531, 54, 98, (58, 78, 112), shop=RED)
building(586, 52, 64, (118, 62, 60), gable=28, shop=(200, 148, 52))

# clock tower
x, y, _ = ground(319, 185)
y += 14
city.box(x, y, 0, 40, 30, 110, (98, 90, 112))
for z in (22, 52, 80):
    city.box(x, y - 16, z, 44, 3, 2, SNOW)
for z in (30, 58):
    for dx in (-9, 9):
        window(city, x + dx, y - 15, z, 7, 14)
city.box(x, y - 15.4, 0, 16, 0.8, 18, WOOD_D)
city.box(x, y - 15.8, 0, 1, 0.6, 18, DARK)
face_z = 96


def clock_disc(m, r, depth, color, glow):
    pts = [(x + r * math.cos(TAU * i / 20), y - 15 - depth, face_z + r * math.sin(TAU * i / 20)) for i in range(20)]
    m.face(pts, color, glow)


clock_disc(city, 12, 0.4, DARK, 0)
clock_disc(city, 10, 0.8, (255, 236, 190), 1.0)
city.box(x, y - 16.4, face_z - 0.8, 1.6, 0.4, 8, DARK)
city.box(x + 3, y - 16.4, face_z - 0.8, 6, 0.4, 1.6, DARK)
halo((x, y - 16, face_z), 26, (255, 224, 160), 0.45)
city.box(x, y, 110, 46, 36, 3, DARK)
city.box(x, y, 113.1, 44, 34, 2.5, SNOW)
city.ring(x, y, 115, 22, 1, 42, 4, [(74, 92, 120), (168, 182, 212), (168, 182, 212), (74, 92, 120)])
city.box(x, y, 155, 1.5, 1.5, 10, IRON)
city.box(x, y, 165, 4, 4, 4, (255, 214, 120), glow=1.2)


# ---------------------------------------------------------------- street lamps
def lamp(u, v, power=21000, h=34):
    x, y, _ = ground(u, v)
    city.box(x, y, 0, 5, 5, 3, IRON)
    city.box(x, y, 3, 1.8, 1.8, h - 3, IRON)
    city.box(x, y, h + 6.5, 9, 9, 1.6, IRON)
    city.box(x, y, h + 8.1, 8, 8, 2.2, SNOW)
    lantern = Mesh()
    lantern.box(x, y, h, 6.4, 6.4, 6.5, (255, 208, 122), glow=1.3)
    place(lantern.data("lantern"), shadow=False)
    point_light((x, y - 5, h - 2), (1.0, 0.62, 0.26), power)
    halo((x, y, h + 3), 17, (255, 190, 100), 0.75)
    LAMPS.append((u, v))


for u in (44, 112, 176, 240, 290, 348, 404, 458, 508, 562):
    lamp(u, 202, 15000, 30)
for u in (26, 128, 232, 336, 444, 548):
    lamp(u, 280, 24000, 36)
lamp(196, 344, 16000, 32)
lamp(304, 348, 16000, 32)


# ---------------------------------------------------------------- trees, furniture
def pine(u, v, scale=1.0):
    x, y, _ = ground(u, v)
    city.box(x, y, 0, 3, 3, 6 * scale, WOOD_D)
    z, size = 5 * scale, 20 * scale
    while size > 4:
        rot = rng.uniform(-0.25, 0.25)
        city.box(x, y, z, size, size * 0.9, 3 * scale, (34, 70, 74), rot=rot)
        city.box(x, y - 0.5, z + 3 * scale, size * 0.84, size * 0.76, 1.8 * scale, SNOW, rot=rot)
        z += 5.2 * scale
        size -= 3.8 * scale
    city.box(x, y, z, 3, 3, 3, SNOW)


for u, v, s in ((12, 296, 1.0), (15, 346, 1.2), (463, 300, 1.05), (472, 342, 1.2), (442, 356, 0.9), (560, 306, 1.15), (536, 350, 1.25), (566, 354, 0.95), (506, 296, 0.75),
                (196, 298, 0.8), (290, 296, 0.75)):
    pine(u, v, s)


def bench(u, v):
    x, y, _ = ground(u, v)
    for dx in (-9, 9):
        city.box(x + dx, y, 0, 2, 7, 4, IRON)
    city.box(x, y, 4, 23, 8, 1.6, WOOD)
    city.box(x, y, 5.6, 21, 7, 1.6, SNOW)
    city.box(x, y + 4, 6, 23, 1.6, 6, WOOD)
    city.box(x, y + 4, 12, 23, 2.4, 1.6, SNOW)


bench(196, 316)
bench(296, 320)
bench(520, 322)

# snowman
x, y, _ = ground(330, 336)
city.ring(x, y, 0, 6, 8, 5, 10, [SNOW])
city.ring(x, y, 5, 8, 5, 5, 10, [SNOW])
city.ring(x, y, 10, 5, 6, 4, 10, [SNOW])
city.ring(x, y, 14, 6, 3, 4, 10, [SNOW])
city.box(x, y - 3, 17, 12, 8, 2, RED)
city.box(x, y - 1, 18, 9, 7, 1.4, DARK)
city.box(x, y - 1, 19.4, 6, 5, 5, DARK)
city.box(x + 2, y - 7, 14, 6, 1.6, 1.6, (232, 128, 50))
for dx in (-2, 2):
    city.box(x + dx, y - 6, 16, 1.4, 1.4, 1.4, DARK)

# market stall
x, y, _ = ground(392, 342)
city.box(x, y, 0, 52, 14, 12, WOOD)
city.box(x, y - 7.4, 9, 52, 1, 2, WOOD_D)
for dx in (-24, 24):
    city.box(x + dx, y - 6, 0, 2.4, 2.4, 32, WOOD_D)
    city.box(x + dx, y + 8, 0, 2.4, 2.4, 34, WOOD_D)
city.box(x, y + 8, 12, 48, 2, 16, (130, 84, 52))
for i in range(9):
    city.box(x - 24 + i * 6, y, 31, 6, 22, 3, RED if i % 2 else (228, 220, 222))
city.box(x, y + 6, 34.1, 56, 12, 3, SNOW)
for i in range(9):
    city.box(x - 24 + i * 6, y - 11.6, 26 - (i % 2), 6, 1.2, 8 + (i % 2), RED if i % 2 else (228, 220, 222))
for i in range(8):
    city.box(x - 20 + i * 5.6, y - 4, 12, 3, 3, rng.choice((3, 4, 5)), rng.choice(WARM + COATS))
point_light((x, y - 2, 27), (1.0, 0.66, 0.3), 5000)
halo((x, y, 22), 30, (255, 180, 90), 0.35)

# rink fence with fairy lights
bulbs = [[], [], []]
for i in range(34):
    a = TAU * i / 34
    u, v = 98 + 76 * math.cos(a), 324 + 31 * math.sin(a)
    city.box(*ground(u, v), 1.6, 1.6, 7, IRON)
    city.box(*ground(u, v, 7), 2.2, 2.2, 1.2, SNOW)
    bulbs[i % 3].append(ground(u, v, 8.6))
for group, colour in zip(bulbs, ((255, 100, 90), (255, 214, 110), (110, 200, 255))):
    bm = Mesh()
    for p in group:
        bm.box(*p, 2.2, 2.2, 2.2, colour, glow=1.3)
    place(bm.data("bulbs"), shadow=False)

# the big tree
tx, ty, _ = ground(246, 344)
city.box(tx, ty, 0, 8, 8, 8, WOOD_D)
z, size = 7.0, 46.0
tiers = []
while size > 7:
    city.ring(tx, ty, z, size / 2, size / 5, 11, 10, [(30, 82, 68), (38, 96, 76)])
    city.ring(tx, ty, z + 5.2, size / 2.7, size / 6, 4.2, 10, [SNOW])
    tiers.append((z + 1.5, size / 2 + 0.5))
    z += 8.6
    size -= 6.2
tree_top = z + 6
for dx, dz, w, h in ((0, 0, 3, 11), (0, 4, 11, 3)):
    city.box(tx + dx, ty, tree_top + dz - 3, w, 3, h, (255, 222, 110), glow=1.5)
halo((tx, ty, tree_top + 2), 18, (255, 220, 130), 0.9)
halo((tx, ty, 30), 46, (255, 170, 90), 0.22)
point_light((tx, ty - 34, 30), (1.0, 0.7, 0.4), 6000)
for k, colour in enumerate(((255, 92, 84), (255, 210, 100), (104, 196, 255))):
    bm = Mesh()
    for j, (z, r) in enumerate(tiers):
        for i in range(12):
            if (i + j) % 3 == k:
                a = TAU * (i + j * 0.5) / 12
                bm.box(tx + r * math.cos(a), ty + r * math.sin(a), z, 2.4, 2.4, 2.4, colour, glow=1.4)
    o = place(bm.data("baubles"), shadow=False)
    movers.append((o, lambda t, k=k: ((0, 0, 0) if (int(t * 20) + k) % 3 else (0, 0, -900), 0.0)))
for dx, colour in ((-22, RED), (20, (60, 92, 160)), (30, GREEN)):
    city.box(tx + dx, ty - 22, 0, 9, 8, 7, colour)
    city.box(tx + dx, ty - 22, 0, 2, 8.4, 7.4, (240, 220, 150))
    city.box(tx + dx, ty - 22, 7, 8, 7, 1.4, SNOW)

# amber night signal
x, y, _ = ground(72, 270)
city.box(x, y, 0, 2.4, 2.4, 26, IRON)
city.box(x, y, 26, 6, 5, 13, DARK)
city.box(x, y, 39, 7, 6, 2, SNOW)
am = Mesh()
am.box(x, y - 3, 31, 3.4, 0.8, 3.4, (255, 180, 40), glow=2.0)
amber = place(am.data("amber"), shadow=False)
movers.append((amber, lambda t: ((0, 0, 0) if int(t * 16) % 2 else (0, 9, 0), 0.0)))

place(city.data("city"))

# chimney smoke
sm = Mesh()
sm.box(0, 0, 0, 5, 5, 5, (150, 158, 190))
smoke = sm.data("smoke")
for n, (x, y, z) in enumerate(chimneys[::2]):
    for i in range(7):
        o = place(smoke, shadow=False)

        def move(t, i=i, o=o, x=x, y=y, z=z, n=n):
            k = (t * 3 + i / 7 + n * 0.3) % 1
            o.scale = (math.sin(math.pi * min(0.96, 0.12 + k * 0.86)) * (0.6 + k),) * 3
            return (x + 24 * k * k + 2.5 * math.sin(TAU * k * 2 + i), y, z + 36 * k), k * 3

        movers.append((o, move))


# ---------------------------------------------------------------- traffic
def car_mesh(body):
    m = Mesh()
    for dx in (-9, 9):
        for dy in (-6, 6):
            m.box(dx, dy, 0, 6, 2.6, 5, (18, 18, 28))
    m.box(0, 0, 2.5, 30, 13, 6, body)
    m.box(-2, 0, 8.5, 17, 12, 5.5, body)
    m.box(-2, -6.2, 9.4, 14, 0.6, 3.8, (120, 164, 200), glow=0.35)
    m.box(-2, -6.6, 9.4, 1.2, 0.4, 3.8, body)
    m.box(-2, 0, 14, 17, 12, 2.2, SNOW)
    m.box(11, 0, 8.5, 6, 11, 1.2, SNOW)
    m.box(-13.5, 0, 8.5, 3, 11, 1.2, SNOW)
    for dy in (-4, 4):
        m.box(15.2, dy, 4.5, 0.8, 2.8, 2.4, (255, 244, 200), glow=2.2)
        m.box(-15.2, dy, 4.5, 0.8, 2.8, 2.4, (255, 50, 50), glow=1.6)
    return m.data("car")


SPAN = 736


def drive(mesh, v, direction, phase, ahead, power, colour=(1.0, 0.9, 0.7)):
    o = place(mesh, rot=0.0 if direction > 0 else math.pi)
    light = point_light((0, 0, 0), colour, power, 3.0)

    def u_at(t):
        return (phase + direction * t * SPAN) % SPAN - 80

    movers.append((o, lambda t: (ground(u_at(t), v), o.rotation_euler.z)))
    movers.append((light, lambda t: (ground(u_at(t) + direction * ahead, v + 3, 9), 0.0)))


for i, body in enumerate(((176, 52, 60), (58, 100, 160), (204, 160, 60))):
    drive(car_mesh(body), 237, -1, i * SPAN / 3 + 40, 27, 3500)
for i, body in enumerate(((52, 120, 108), (196, 200, 214), (118, 72, 132))):
    drive(car_mesh(body), 255, 1, i * SPAN / 3 + 150, 27, 3500)

tm = Mesh()
for dx in (-32, 32):
    tm.box(dx, 0, 0, 20, 12, 4, (20, 20, 30))
tm.box(0, 0, 3.5, 96, 15, 8, (168, 48, 58))
tm.box(0, 0, 11.5, 94, 14, 11, (232, 214, 180))
for i in range(9):
    tm.box(-40 + i * 10, -7.3, 13, 7, 0.6, 8, (255, 216, 140), glow=1.0)
    if i % 4 != 1:
        tm.box(-40 + i * 10 + (i % 3 - 1), -7.8, 13, 3, 0.3, 3.4, (92, 60, 70))
        tm.box(-40 + i * 10 + (i % 3 - 1), -7.8, 16.4, 2.2, 0.3, 2.2, (70, 44, 50))
tm.box(0, 0, 22.5, 96, 15, 3, (168, 48, 58))
tm.box(0, 0, 25.5, 92, 13, 2.8, SNOW)
for dx in (-48.4, 48.4):
    tm.box(dx, 0, 7, 0.8, 8, 3, (255, 240, 190), glow=2.0)
tm.box(8, 0, 28, 1.2, 1.2, 9, IRON)
tm.box(8, 0, 37, 1.2, 12, 1.2, IRON)
drive(tm.data("tram"), 217, 1, 60, 10, 6000, (1.0, 0.78, 0.45))


# ---------------------------------------------------------------- people
def person_mesh(coat, hat, umbrella=None):
    m = Mesh()
    for sx in (-1.1, 1.1):
        m.box(sx, 0, 0, 1.7, 2, 4.5, DARK)
    m.box(0, 0, 4.3, 4.8, 3.2, 5.4, coat)
    for sx in (-3, 3):
        m.box(sx, 0, 5.5, 1.4, 1.6, 3.4, coat)
    m.box(0, -0.2, 9.6, 3.2, 3, 2.8, (228, 176, 146))
    m.box(0, 0, 12.2, 3.8, 3.6, 1.8, hat)
    m.box(0, 0.4, 14, 2.2, 2.2, 0.8, SNOW)
    if umbrella:
        m.box(2.6, 0, 8, 0.7, 0.7, 11, IRON)
        m.ring(0, 0, 18, 8.5, 1, 3.6, 8, [umbrella])
        m.ring(0, 0, 20.4, 3.4, 0.6, 2, 8, [SNOW])
    return m.data("person")


def someone(umbrella_chance=0.3):
    return person_mesh(rng.choice(COATS), rng.choice(COATS),
                       rng.choice((RED, (60, 92, 160), (200, 148, 52), (50, 52, 74))) if rng.random() < umbrella_chance else None)


WALKERS = []


def stroll(v, direction, phase, loops=1, span=624):
    """Walks the whole width of a pavement and comes round again off screen."""
    o = place(someone())
    WALKERS.append(o)
    head = math.pi / 2 if direction < 0 else -math.pi / 2

    def move(t):
        u = (phase + direction * t * span * loops) % span - 24
        step = abs(math.sin(TAU * t * 20 + phase))
        return ground(u, v, step * 1.1), head

    movers.append((o, move))


for i in range(11):
    stroll(193 if i % 2 else 198, 1 if i % 2 else -1, (i * 0.618 % 1) * 624 + i * 2)
for i in range(8):
    stroll(272 if i % 2 else 276, 1 if i % 2 else -1, (i * 0.618 % 1) * 624)


def stand(u, v, facing=0.0):
    o = place(someone(0.1), ground(u, v), facing)
    ph, cycles = rng.random(), rng.choice((2, 3, 4))
    movers.append((o, lambda t: (ground(u, v, 1 if math.sin(TAU * (cycles * t + ph)) > 0.75 else 0),
                                 facing + 0.4 * math.sin(TAU * (t * 2 + ph)))))


for u, v in ((374, 354), (388, 356), (404, 353), (422, 356), (359, 346), (222, 356), (230, 359), (268, 356), (217, 320), (498, 340), (507, 342), (520, 312), (478, 352)):
    stand(u, v)


def skate(rx, ry, phase, loops):
    o = place(person_mesh(rng.choice(COATS), rng.choice(COATS)))

    def move(t):
        a = TAU * (loops * t + phase)
        u, v = 98 + rx * math.cos(a), 324 + ry * math.sin(a)
        du, dv = -rx * math.sin(a), ry * math.cos(a)
        return ground(u, v, 0.5), math.atan2(du, dv / SP)

    movers.append((o, move))


for i in range(5):
    skate(56, 20, i / 5, 2)
for i in range(3):
    skate(30, 9, i / 3 + 0.1, 3)

# ---------------------------------------------------------------- camera, light, render
cam = bpy.data.cameras.new("cam")
cam.type, cam.ortho_scale, cam.clip_end = "ORTHO", W, 8000
co = bpy.data.objects.new("cam", cam)
co.rotation_euler = (math.radians(90) - PITCH, 0, 0)
co.location = (0, -2500 * CP, 2500 * SP)
scene.collection.objects.link(co)
scene.camera = co

moon = bpy.data.lights.new("moon", "SUN")
moon.energy, moon.color, moon.angle = 0.55, (0.45, 0.6, 1.0), math.radians(2)
so = bpy.data.objects.new("moon", moon)
so.rotation_euler = (math.radians(52), 0, math.radians(-40))
scene.collection.objects.link(so)

world = bpy.data.worlds.new("night")
scene.world = world
world.use_nodes = True
bg = world.node_tree.nodes["Background"]
bg.inputs["Color"].default_value = (0.045, 0.065, 0.17, 1)
bg.inputs["Strength"].default_value = 1.0

scene.render.engine = "CYCLES"
scene.cycles.samples = 64
scene.cycles.use_denoising = True
scene.cycles.use_adaptive_sampling = False
scene.cycles.max_bounces = 2
scene.cycles.filter_width = 0.7
scene.render.resolution_x, scene.render.resolution_y = W, H
scene.render.film_transparent = True
scene.render.use_persistent_data = True
scene.view_settings.view_transform = "Standard"
scene.render.image_settings.color_mode = "RGBA"

with open(f"{OUT}.halos.json", "w") as fh:
    json.dump(HALOS, fh)

for frame in FRAMES:
    t = frame / LOOP
    for o, move in movers:
        loc, head = move(t)
        o.location = loc
        if o.type == "MESH":
            o.rotation_euler.z = head
    scene.render.filepath = f"{OUT}/f{frame:04d}.png"
    bpy.ops.render.render(write_still=True)
