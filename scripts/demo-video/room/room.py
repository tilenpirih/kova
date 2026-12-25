"""
The room the 'home' trailer opens and ends in: a desk at night, a monitor, and on the shelf a small server that is
Kova's mark, its LED the orange dot. Modelled from primitives here (nothing downloaded, nothing drawn by hand), then its
light is baked once per lamp and film.mjs flies a camera through it in the browser, frame by frame: light adds up, so
the film can turn each lamp up and down (the LED, the monitor, night into dawn) without another bake.

  B=../.work/blender/blender-5.3.1-linux-x64/blender
  $B -b -P room.py -- still <out.png> [night|on|dawn] [samples] [wide|shelf|screen]   a look, rendered by Cycles
  $B -b -P room.py -- bake <dir> [atlas px] [samples]                               room.glb and light-<lamp>-<part>.exr

Metres; x to the right, y into the back wall (y = 0; the room is in front of it, y < 0), z up. glTF turns that into
y up: (x, z, -y).
"""
import math
import random
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['still', '/tmp/room.png']
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
rnd = random.Random(7)

# ─── colours: one flat material each; the page multiplies them with the baked light ───

COLOURS = {
    'wall': '#5d6b86', 'side': '#5d6b86', 'ceiling': '#c9cdd6', 'floor': '#6b4a35', 'skirting': '#d9dce3',
    'oak': '#b98552', 'oak-dark': '#94673d', 'white': '#e4e6ea', 'metal': '#22252c', 'black': '#14161b',
    'grey': '#7b8290', 'key': '#d7dae1', 'key-dark': '#8f97a6', 'mat': '#2c3546', 'pot': '#d8cbb8', 'pot-dark': '#3c4658',
    'soil': '#2c211a', 'leaf': '#3f7a4d', 'leaf-light': '#5d9a5a', 'leaf-dark': '#2b5d3f', 'curtain': '#aab3c4',
    'paper': '#efe9dc', 'chair': '#39445a', 'mug': '#e9e4da', 'coffee': '#2a1810',
    'blue': '#2f6bdb', 'mark': '#ffffff', 'led': '#ff8a3d', 'rubber': '#101216',
    'book-1': '#33507f', 'book-2': '#e3d9c4', 'book-3': '#8a4b3c', 'book-4': '#4f7f7a', 'book-5': '#c3c8d2', 'book-6': '#23304a', 'book-7': '#b8934f',
}


def linear(c):
    v = [int(c[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in v)


MATS = {}


def mat(name):
    if name not in MATS:
        m = bpy.data.materials.new(name)
        p = m.node_tree.nodes['Principled BSDF']
        p.inputs['Base Color'].default_value = (*linear(COLOURS[name]), 1)
        p.inputs['Roughness'].default_value = 0.7
        p.inputs['Specular IOR Level'].default_value = 0.0
        MATS[name] = m
    return MATS[name]


# ─── shapes ───

PARTS = {'shell': [], 'props': [], 'server': [], 'own': []}


def add(name, bm, material, part='props', loc=(0, 0, 0), rot=(0, 0, 0), bevel=0.0, segments=3, smooth=35):
    me = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    me.materials.append(mat(material))
    o = bpy.data.objects.new(name, me)
    scene.collection.objects.link(o)
    o.location, o.rotation_euler = loc, [math.radians(a) for a in rot]
    if bevel:
        b = o.modifiers.new('bevel', 'BEVEL')
        b.width, b.segments, b.limit_method, b.angle_limit = bevel, segments, 'ANGLE', math.radians(40)
    if smooth:
        for f in me.polygons:
            f.use_smooth = True
        o['smooth'] = smooth
    PARTS[part].append(o)
    return o


def box(name, size, loc, material, part='props', rot=(0, 0, 0), bevel=0.003, **kw):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    return add(name, bm, material, part, loc, rot, bevel, **kw)


def span(name, lo, hi, material, part='props', **kw):
    return box(name, [b - a for a, b in zip(lo, hi)], [(a + b) / 2 for a, b in zip(lo, hi)], material, part, **kw)


def lathe(name, profile, loc, material, part='props', segments=48, rot=(0, 0, 0), **kw):
    """A (radius, height) profile spun round z."""
    bm = bmesh.new()
    vs = [bm.verts.new((max(r, 1e-4), 0, z)) for r, z in profile]
    es = [bm.edges.new(p) for p in zip(vs, vs[1:])]
    bmesh.ops.spin(bm, geom=vs + es, cent=(0, 0, 0), axis=(0, 0, 1), angle=math.tau, steps=segments, use_merge=True)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return add(name, bm, material, part, loc, rot, **kw)


def tube(name, points, radius, material, part='props', closed=False, sides=10):
    """A round wire through points, smoothed."""
    c = bpy.data.curves.new(name, 'CURVE')
    c.dimensions, c.bevel_depth, c.bevel_resolution, c.resolution_u = '3D', radius, max(1, sides // 4), 10
    s = c.splines.new('NURBS')
    s.points.add(len(points) - 1)
    for p, q in zip(s.points, points):
        p.co = (*q, 1)
    s.use_endpoint_u, s.order_u, s.use_cyclic_u = not closed, 4, closed
    c.materials.append(mat(material))
    o = bpy.data.objects.new(name, c)
    scene.collection.objects.link(o)
    o['smooth'] = 60
    PARTS[part].append(o)
    return o


def outline(name, points, depth, material, part, to_world, bevel=0.0, **kw):
    """A flat outline (x, z) given a depth, standing up facing the room (-y)."""
    bm = bmesh.new()
    face = bm.faces.new([bm.verts.new((x, 0, z)) for x, z in points])
    out = bmesh.ops.extrude_face_region(bm, geom=[face])
    bmesh.ops.translate(bm, vec=(0, depth, 0), verts=[v for v in out['geom'] if isinstance(v, bmesh.types.BMVert)])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return add(name, bm, material, part, to_world, bevel=bevel, **kw)


def rounded(w, h, r, n=14, cx=0.0, cz=0.0):
    pts = []
    for sx, sz, a0 in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
        for i in range(n + 1):
            a = math.radians(a0 + 90 * i / n)
            pts.append((cx + sx * (w / 2 - r) + r * math.cos(a), cz + sz * (h / 2 - r) + r * math.sin(a)))
    return pts


def capsule(a, b, r, n=14):
    (ax, az), (bx, bz) = a, b
    t = math.atan2(bz - az, bx - ax)
    return [(bx + r * math.cos(t - math.pi / 2 + math.pi * i / n), bz + r * math.sin(t - math.pi / 2 + math.pi * i / n)) for i in range(n + 1)] \
        + [(ax + r * math.cos(t + math.pi / 2 + math.pi * i / n), az + r * math.sin(t + math.pi / 2 + math.pi * i / n)) for i in range(n + 1)]


def leaf(name, at, heading, droop, size, material, fold=0.25, slim=0.72, part='props'):
    """A leaf from its stem's end: a pointed oval, folded along its middle and bent down along its length."""
    bm = bmesh.new()
    n, m = 8, 4
    grid = []
    for i in range(n + 1):
        u = i / n
        half = slim * 0.5 * size * math.sin(math.pi * u ** 0.75) * (1 - 0.25 * u) + 1e-4
        bend = droop * u * u * size
        row = []
        for j in range(m + 1):
            v = j / m * 2 - 1
            row.append(bm.verts.new((u * size, v * half, abs(v) * half * fold - bend)))
        grid.append(row)
    for i in range(n):
        for j in range(m):
            bm.faces.new((grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]))
    bmesh.ops.transform(bm, matrix=Matrix.Rotation(heading[1], 4, 'Y'), verts=bm.verts)
    bmesh.ops.transform(bm, matrix=Matrix.Rotation(heading[0], 4, 'Z'), verts=bm.verts)
    o = add(name, bm, material, part, at, smooth=80)
    s = o.modifiers.new('thick', 'SOLIDIFY')
    s.thickness = 0.0012
    return o


# ─── the room ───

W0, W1, FRONT, H = -2.7, 2.9, -4.6, 2.7
WIN = dict(x0=-1.98, x1=-0.98, z0=0.98, z1=2.28)  # in the back wall: the one the film sees
SIDE = dict(y0=-2.75, y1=-1.25, z0=0.9, z1=2.35)  # in the left wall: only its light is seen, on the back wall


def wall_with_hole(name, axis, lo, hi, hole, at, thick):
    """A wall of four boxes round an opening. axis 'x': along x at y = at; 'y': along y at x = at."""
    (a0, a1), (z0, z1) = (lo, hi), (0, H)
    h0, h1, hz0, hz1 = hole
    pieces = [(a0, h0, z0, z1), (h1, a1, z0, z1), (h0, h1, z0, hz0), (h0, h1, hz1, z1)]
    for i, (p, q, r, s) in enumerate(pieces):
        if axis == 'x':
            span(f'{name}{i}', (p, at, r), (q, at + thick, s), 'wall', 'shell', bevel=0, smooth=0)
        else:
            span(f'{name}{i}', (at - thick, p, r), (at, q, s), 'side', 'shell', bevel=0, smooth=0)


wall_with_hole('back', 'x', W0, W1, (WIN['x0'], WIN['x1'], WIN['z0'], WIN['z1']), 0, 0.16)
wall_with_hole('left', 'y', FRONT, 0, (SIDE['y0'], SIDE['y1'], SIDE['z0'], SIDE['z1']), W0, 0.16)
span('right', (W1, FRONT, 0), (W1 + 0.1, 0, H), 'side', 'shell', bevel=0, smooth=0)
span('behind', (W0, FRONT - 0.1, 0), (W1, FRONT, H), 'side', 'shell', bevel=0, smooth=0)
span('ceiling', (W0, FRONT, H), (W1, 0, H + 0.1), 'ceiling', 'shell', bevel=0, smooth=0)
for i in range(22):
    x0 = W0 + (W1 - W0) * i / 22
    span(f'plank{i}', (x0 + 0.001, FRONT, -0.05), (x0 + (W1 - W0) / 22 - 0.001, 0, 0), 'floor', 'shell', bevel=0.002, segments=1)
span('skirting', (W0, -0.018, 0), (W1, 0, 0.09), 'skirting', 'shell', bevel=0.004)

# The window: a frame, one mullion and one bar, a sill. The side one only needs the bars its light is cut by.
x0, x1, z0, z1 = WIN['x0'], WIN['x1'], WIN['z0'], WIN['z1']
f = 0.05
for n, lo, hi in (('l', (x0, -0.015, z0), (x0 + f, 0.1, z1)), ('r', (x1 - f, -0.015, z0), (x1, 0.1, z1)), ('t', (x0, -0.015, z1 - f), (x1, 0.1, z1)), ('b', (x0, -0.015, z0), (x1, 0.1, z0 + f)),
                  ('m', ((x0 + x1) / 2 - 0.02, 0.02, z0), ((x0 + x1) / 2 + 0.02, 0.07, z1)), ('h', (x0, 0.025, 1.76), (x1, 0.065, 1.795))):
    span(f'frame-{n}', lo, hi, 'white', 'shell', bevel=0.004)
span('sill', (x0 - 0.06, -0.15, z0 - 0.035), (x1 + 0.06, 0.02, z0), 'white', 'shell', bevel=0.006)
sy0, sy1, sz0, sz1 = SIDE['y0'], SIDE['y1'], SIDE['z0'], SIDE['z1']
for i, y in enumerate((sy0, (sy0 + sy1) / 2 - 0.02, sy1 - 0.04)):
    span(f'side-v{i}', (W0 - 0.1, y, sz0), (W0 - 0.04, y + 0.04, sz1), 'white', 'shell', bevel=0)
for i, z in enumerate((sz0, (sz0 + sz1) / 2, sz1 - 0.04)):
    span(f'side-h{i}', (W0 - 0.1, sy0, z), (W0 - 0.04, sy1, z + 0.04), 'white', 'shell', bevel=0)


def curtain(name, x_a, x_b, folds):
    bm = bmesh.new()
    nu, nv = folds * 10, 14
    g = []
    for i in range(nu + 1):
        u = i / nu
        col = []
        for j in range(nv + 1):
            v = j / nv
            wave = math.sin(u * folds * math.tau) * 0.032 * (0.75 + 0.35 * v) + math.sin(u * folds * math.pi + 1) * 0.012 * v
            col.append(bm.verts.new((x_a + (x_b - x_a) * u + 0.01 * math.sin(v * 3 + u * 9), -0.09 + wave, 2.44 - v * 2.4)))
        g.append(col)
    for i in range(nu):
        for j in range(nv):
            bm.faces.new((g[i][j], g[i][j + 1], g[i + 1][j + 1], g[i + 1][j]))
    add(name, bm, 'curtain', 'shell', smooth=80).modifiers.new('thick', 'SOLIDIFY').thickness = 0.002


curtain('curtain-l', W0 + 0.12, x0 + 0.03, 4)
curtain('curtain-r', x1 - 0.02, x1 + 0.34, 3)
tube('rod', [(W0 + 0.08, -0.09, 2.455), (-1.6, -0.09, 2.455), (x1 + 0.42, -0.09, 2.455)], 0.011, 'metal', 'shell')

# ─── the desk ───

DZ = 0.74
D0, D1 = -0.86, 1.16
span('desk', (D0, -0.80, DZ - 0.034), (D1, -0.03, DZ), 'oak', 'shell', bevel=0.005)
for x in (D0 + 0.09, D1 - 0.09):
    for y in (-0.74, -0.1):
        span('leg', (x - 0.02, y - 0.02, 0), (x + 0.02, y + 0.02, DZ - 0.034), 'metal', 'props', bevel=0.003)
    span('leg-bar', (x - 0.02, -0.74, 0.02), (x + 0.02, -0.1, 0.06), 'metal', 'props', bevel=0.003)
span('drawers', (0.66, -0.72, 0.12), (1.02, -0.1, DZ - 0.036), 'white', 'props', bevel=0.004)
for i in range(3):
    z = 0.135 + i * 0.187
    span(f'drawer{i}', (0.672, -0.732, z), (1.008, -0.715, z + 0.177), 'white', 'props', bevel=0.003)
    span(f'pull{i}', (0.78, -0.742, z + 0.135), (0.90, -0.73, z + 0.145), 'metal', 'props', bevel=0.002)

# The monitor. Its picture is a plane of its own ('screen'), 16:9, square to the camera: the film flies into it.
SCREEN = dict(x=0.12, y=-0.330, z=1.165, w=0.88, h=0.495)
sx, sy, sz, sw, sh = (SCREEN[k] for k in 'xyzwh')
box('bezel', (sw + 0.020, 0.030, sh + 0.020), (sx, sy + 0.0162, sz), 'black', bevel=0.006)
box('monitor-back', (0.52, 0.035, 0.30), (sx, sy + 0.045, sz - 0.01), 'metal', bevel=0.012)
box('neck', (0.075, 0.022, 0.36), (sx, sy + 0.075, DZ + 0.20), 'metal', bevel=0.006)
box('foot', (0.30, 0.21, 0.012), (sx, sy + 0.055, DZ + 0.006), 'metal', bevel=0.005)

# What lies on the desk.
box('mat', (0.86, 0.33, 0.004), (0.10, -0.615, DZ + 0.002), 'mat', bevel=0.0015)
KX, KY, KZ = 0.02, -0.585, DZ + 0.004
box('keyboard', (0.335, 0.122, 0.014), (KX, KY, KZ + 0.008), 'grey', bevel=0.005)
for r in range(5):
    x = KX - 0.158
    widths = {0: [1] * 13 + [1.6], 1: [1.4] + [1] * 12 + [1.2], 2: [1.7] + [1] * 11 + [1.9], 3: [2.2] + [1] * 10 + [2.4], 4: [1.3, 1.3, 1.3, 6.2, 1.3, 1.1, 1.05, 1.05]}[r]
    unit = 0.316 / sum(widths)
    for i, w in enumerate(widths):
        size = w * unit
        dark = (r in (0, 1, 2, 3) and i in (0, len(widths) - 1)) or (r == 4 and i != 3)
        box(f'key{r}-{i}', (size - 0.003, 0.0185, 0.008), (x + size / 2, KY + 0.046 - r * 0.0225, KZ + 0.018), 'key-dark' if dark else 'key', bevel=0.0018, segments=2)
        x += size
# A mouse: a squashed ball cut flat.
bm = bmesh.new()
bmesh.ops.create_uvsphere(bm, u_segments=28, v_segments=18, radius=1)
bmesh.ops.scale(bm, vec=(0.031, 0.054, 0.034), verts=bm.verts)
bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, 0), plane_no=(0, 0, -1), clear_outer=True)
add('mouse', bm, 'white', loc=(0.335, -0.60, DZ + 0.005), rot=(0, 0, -6), smooth=60)
MX, MY = 0.72, -0.52
lathe('mug', [(0, 0), (0.034, 0), (0.038, 0.004), (0.040, 0.092), (0.0385, 0.095), (0.0365, 0.092), (0.035, 0.010), (0, 0.008)], (MX, MY, DZ), 'mug', smooth=50)
lathe('coffee', [(0, 0.076), (0.0362, 0.076)], (MX, MY, DZ), 'coffee')
tube('handle', [(MX + 0.037, MY - 0.008, DZ + 0.077), (MX + 0.066, MY - 0.018, DZ + 0.079), (MX + 0.072, MY - 0.020, DZ + 0.048), (MX + 0.060, MY - 0.016, DZ + 0.02), (MX + 0.036, MY - 0.008, DZ + 0.022)], 0.0052, 'mug')
box('notebook', (0.148, 0.21, 0.014), (-0.48, -0.56, DZ + 0.007), 'book-1', rot=(0, 0, 12), bevel=0.003)
box('pages', (0.142, 0.204, 0.010), (-0.4785, -0.561, DZ + 0.0072), 'paper', rot=(0, 0, 12), bevel=0.001)
tube('pen', [(-0.50, -0.64, DZ + 0.0185), (-0.47, -0.56, DZ + 0.0185), (-0.44, -0.48, DZ + 0.0185)], 0.0042, 'black')
# A desk lamp, off: this film has other lights.
lathe('lamp-foot', [(0, 0), (0.075, 0), (0.078, 0.006), (0.072, 0.016), (0.012, 0.022), (0, 0.022)], (-0.68, -0.24, DZ), 'metal')
tube('lamp-low', [(-0.68, -0.24, DZ + 0.02), (-0.72, -0.235, DZ + 0.16), (-0.755, -0.23, DZ + 0.31)], 0.006, 'metal')
tube('lamp-high', [(-0.755, -0.23, DZ + 0.31), (-0.66, -0.26, DZ + 0.42), (-0.555, -0.29, DZ + 0.52)], 0.006, 'metal')
lathe('lamp-head', [(0.018, 0.065), (0.026, 0.05), (0.062, -0.03), (0.0605, -0.032), (0.022, 0.048), (0, 0.055)], (-0.545, -0.295, DZ + 0.49), 'metal', rot=(-14, -22, 0))

# A chair, turned away, low in front.
ch = Vector((-0.52, -1.20, 0))
o = box('chair-back', (0.46, 0.06, 0.52), ch + Vector((0, 0, 0.80)), 'chair', rot=(-8, 0, 24), bevel=0.028, segments=6)
box('chair-seat', (0.50, 0.48, 0.08), ch + Vector((-0.10, 0.23, 0.47)), 'chair', rot=(0, 0, 24), bevel=0.035, segments=6)
tube('chair-post', [ch + Vector((-0.10, 0.23, 0.08)), ch + Vector((-0.10, 0.23, 0.25)), ch + Vector((-0.10, 0.23, 0.44))], 0.022, 'metal')
for k in range(5):
    a = math.tau * k / 5 + 0.3
    c0 = ch + Vector((-0.10, 0.23, 0))
    tube(f'chair-foot{k}', [c0 + Vector((0, 0, 0.10)), c0 + Vector((math.cos(a) * 0.15, math.sin(a) * 0.15, 0.085)), c0 + Vector((math.cos(a) * 0.29, math.sin(a) * 0.29, 0.05))], 0.016, 'metal')

# ─── the shelves ───

S1, S2 = 1.44, 1.93  # the tops of the two boards
SX0, SX1 = 0.80, 2.12
for z, a, b in ((S1, SX0, SX1), (S2, 1.02, SX1)):
    span(f'shelf{z}', (a, -0.235, z - 0.026), (b, -0.002, z), 'oak', 'shell', bevel=0.004)
    for x in (a + 0.16, b - 0.16):
        span('bracket', (x - 0.012, -0.20, z - 0.034), (x + 0.012, -0.002, z - 0.026), 'metal', 'props', bevel=0.002)
        span('bracket', (x - 0.012, -0.010, z - 0.14), (x + 0.012, -0.002, z - 0.03), 'metal', 'props', bevel=0.002)


def books(x, z, sizes, lean=()):
    for i, (t, h, d, colour) in enumerate(sizes):
        tilt = lean[i] if i < len(lean) else 0
        ox = x + t / 2 + (math.sin(math.radians(abs(tilt))) * h / 2 if tilt else 0)
        bz = z + (h * math.cos(math.radians(tilt)) + t * math.sin(math.radians(abs(tilt)))) / 2
        box(f'book{x:.2f}-{i}', (t, d, h), (ox, -0.02 - d / 2, bz), colour, rot=(0, tilt, 0), bevel=0.0025)
        box(f'leaves{x:.2f}-{i}', (t - 0.007, d - 0.006, h + 0.0004 - 0.008), (ox, -0.0195 - d / 2 + 0.004, bz), 'paper', rot=(0, tilt, 0), bevel=0)
        # A band or two on the spine.
        if i % 3 != 1:
            box(f'band{x:.2f}-{i}', (t + 0.0006, 0.001, 0.012), (ox + math.sin(math.radians(tilt)) * h * 0.3, -0.0205 - d, bz + h * 0.3), 'book-2' if colour != 'book-2' else 'book-6', rot=(0, tilt, 0), bevel=0)
        x += t + 0.001 + (math.sin(math.radians(abs(tilt))) * h if tilt else 0)


books(1.50, S1, [(0.031, 0.205, 0.15, 'book-6'), (0.024, 0.19, 0.14, 'book-2'), (0.038, 0.222, 0.16, 'book-4'), (0.022, 0.18, 0.135, 'book-3'), (0.03, 0.21, 0.15, 'book-5'), (0.026, 0.195, 0.14, 'book-1')])
books(1.10, S2, [(0.034, 0.235, 0.17, 'book-5'), (0.028, 0.21, 0.15, 'book-1'), (0.04, 0.245, 0.17, 'book-2'), (0.025, 0.2, 0.15, 'book-6'), (0.033, 0.225, 0.16, 'book-7'), (0.027, 0.205, 0.15, 'book-4')])
box('flat-book', (0.20, 0.145, 0.028), (1.83, -0.115, S1 + 0.014), 'book-3', rot=(0, 0, 5), bevel=0.003)
box('flat-leaves', (0.194, 0.139, 0.020), (1.83, -0.117, S1 + 0.0142), 'paper', rot=(0, 0, 5), bevel=0)
box('flat-book2', (0.18, 0.13, 0.022), (1.832, -0.112, S1 + 0.039), 'book-5', rot=(0, 0, -7), bevel=0.003)

# A small cactus on the books, a trailing plant on the upper board, a tall one in the corner by the window.
lathe('cactus-pot', [(0, 0), (0.028, 0), (0.034, 0.05), (0.030, 0.05), (0.028, 0.042), (0, 0.042)], (1.835, -0.112, S1 + 0.05), 'pot')
lathe('cactus', [(0.018, 0.04), (0.027, 0.06), (0.029, 0.085), (0.022, 0.108), (0.01, 0.118), (0, 0.12)], (1.835, -0.112, S1 + 0.05), 'leaf', segments=20)

PX, PY = 1.76, -0.125
lathe('pot', [(0, 0), (0.05, 0), (0.066, 0.012), (0.074, 0.10), (0.069, 0.10), (0.064, 0.086), (0, 0.086)], (PX, PY, S2), 'pot')
lathe('soil', [(0, 0.088), (0.066, 0.088)], (PX, PY, S2), 'soil')
for v in range(9):
    a = math.radians(-170 + v * 40 + rnd.uniform(-12, 12))
    reach, length = rnd.uniform(0.08, 0.13), rnd.uniform(0.16, 0.62) if v not in (0, 8) else 0.2
    out = Vector((math.cos(a), math.sin(a), 0))
    if out.y > 0.1:
        out.y *= 0.2
        length = 0.08
    base = Vector((PX, PY, S2 + 0.09))
    pts = [base, base + out * reach * 0.6 + Vector((0, 0, 0.06)), base + out * reach + Vector((0, 0, 0.0))]
    drop = 5
    for k in range(1, drop + 1):
        pts.append(base + out * (reach + 0.012 * k) + Vector((rnd.uniform(-0.02, 0.02), rnd.uniform(-0.008, 0.008), -length * k / drop)))
    tube(f'vine{v}', pts, 0.0019, 'leaf-dark', sides=6)
    for k in range(1, len(pts)):
        for side in (-1, 1):
            p = pts[k - 1].lerp(pts[k], rnd.uniform(0.3, 0.9))
            h = a + side * rnd.uniform(0.6, 1.3)
            if math.sin(h) > 0.35:
                h = -h
            leaf(f'pothos{v}-{k}-{side}', p, (h, rnd.uniform(0.2, 0.9)), rnd.uniform(0.2, 0.7), rnd.uniform(0.045, 0.072), rnd.choice(['leaf', 'leaf', 'leaf-light', 'leaf-dark']), slim=0.95)
base = Vector((PX, PY, S2 + 0.09))
for k in range(12):
    a = math.radians(k * 137.5)
    leaf(f'crown{k}', base + Vector((math.cos(a), math.sin(a), 0)) * 0.02 + Vector((0, 0, rnd.uniform(0, 0.05))), (a, rnd.uniform(-0.9, -0.2)), rnd.uniform(0.2, 0.6), rnd.uniform(0.06, 0.09), rnd.choice(['leaf', 'leaf-light']), slim=0.9)

FX, FY = -1.10, -0.38
lathe('big-pot', [(0, 0), (0.13, 0), (0.15, 0.02), (0.175, 0.30), (0.163, 0.30), (0.155, 0.27), (0, 0.27)], (FX, FY, 0), 'pot-dark')
lathe('big-soil', [(0, 0.272), (0.158, 0.272)], (FX, FY, 0), 'soil')
for k in range(15):
    a = math.radians(k * 137.5 + 20)
    high = 0.55 + 0.055 * k
    lean = 0.10 + 0.012 * (15 - k)
    tip = Vector((FX + math.cos(a) * lean, FY + min(math.sin(a) * lean, 0.16), high))
    tube(f'stem{k}', [Vector((FX + math.cos(a) * 0.02, FY + math.sin(a) * 0.02, 0.27)), Vector((FX + math.cos(a) * lean * 0.4, FY + math.sin(a) * lean * 0.4, 0.27 + (high - 0.27) * 0.6)), tip], 0.0045, 'leaf-dark', sides=6)
    if math.sin(a) > 0.55:
        a = -a
    leaf(f'big{k}', tip, (a, rnd.uniform(-0.45, 0.25)), rnd.uniform(0.25, 0.55), rnd.uniform(0.20, 0.27), rnd.choice(['leaf', 'leaf-dark', 'leaf', 'leaf-light']), slim=0.62, fold=0.3)

# On the sill: two small pots.
lathe('sill-pot', [(0, 0), (0.036, 0), (0.044, 0.07), (0.039, 0.07), (0.036, 0.06), (0, 0.06)], (-1.32, -0.075, z0), 'pot')
for k in range(11):
    a = math.radians(k * 137.5)
    leaf(f'succulent{k}', Vector((-1.32, -0.075, z0 + 0.06)), (a, -0.35 - 0.09 * k), 0.1, 0.075 - 0.002 * k, 'leaf-light', slim=0.5, fold=0.5)
lathe('sill-cup', [(0, 0), (0.03, 0), (0.034, 0.055), (0.031, 0.055), (0.028, 0.006), (0, 0.006)], (-1.80, -0.08, z0), 'book-4')

# A print over the desk: branches and merges.
GX, GZ, GW, GH = 0.12, 1.80, 0.62, 0.42
box('picture', (GW, 0.02, GH), (GX, -0.012, GZ), 'black', bevel=0.003)
box('picture-paper', (GW - 0.03, 0.002, GH - 0.03), (GX, -0.0228, GZ), 'paper', bevel=0)
P = lambda u, v: (GX - GW / 2 + 0.08 + u * (GW - 0.16), -0.0255, GZ + v * 0.075)
LANES = {'blue': [(0, 0), (1, 0)], 'book-4': [(0.12, 0), (0.18, 0.0), (0.26, 1), (0.34, 1), (0.52, 1), (0.60, 1), (0.68, 0), (0.74, 0)], 'grey': [(0.30, 0), (0.36, 0), (0.44, -1), (0.52, -1), (0.70, -1), (0.78, -1), (0.86, 0), (0.92, 0)]}
for name, pts in LANES.items():
    tube(f'lane-{name}', [P(*p) for p in pts], 0.0032, name)
for i, (u, v, c) in enumerate(((0, 0, 'blue'), (0.12, 0, 'blue'), (0.30, 0, 'blue'), (0.34, 1, 'book-4'), (0.47, 1, 'book-4'), (0.52, -1, 'grey'), (0.62, -1, 'grey'), (0.74, 0, 'blue'), (0.92, 0, 'blue'), (1, 0, 'blue'))):
    x, y, z = P(u, v)
    lathe(f'commit{i}', [(0, 0.003), (0.0095, 0.003), (0.0105, 0.001), (0.0105, -0.002)], (x, y, z), c, rot=(90, 0, 0), segments=24)

# ─── the server: the mark, 16 cm across, as deep as it is wide ───

U = 0.16 / 64
KOVA = dict(x=1.09, y=-0.205, z=S1 + 0.004 + 0.08)
kx, ky, kz = KOVA['x'], KOVA['y'], KOVA['z']


def u(x, y):
    """A point of the mark (its SVG's 64 units, y down) on the server's front."""
    return ((x - 32) * U, (32 - y) * U)


outline('server', rounded(0.16, 0.16, 15 * U, 18), 0.155, 'blue', 'server', (kx, ky, kz), bevel=0.0035, segments=4)
for i, (a, b) in enumerate((((21, 14), (21, 50)), ((44, 15), (28, 32)), ((28, 32), (44, 49)))):
    outline(f'stroke{i}', capsule(u(*a), u(*b), 3.25 * U), 0.004, 'mark', 'server', (kx, ky - 0.0016 - i * 0.00002, kz), bevel=0.0007, segments=2)
cx, cz = u(28, 32)
outline('led-ring', rounded(14.5 * U, 14.5 * U, 7.25 * U, 16, cx, cz), 0.005, 'blue', 'server', (kx, ky - 0.0026, kz), bevel=0.0007, segments=2)
lathe('led', [(0, 0.0032), (3.2 * U, 0.0030), (5 * U, 0.0022), (5.8 * U, 0.0008), (6 * U, 0)], (kx + cx, ky - 0.0026, kz + cz), 'led', 'own', rot=(90, 0, 0), segments=40, smooth=80)
for dx in (-0.045, 0.045):
    for dy in (0.03, 0.125):
        lathe('foot', [(0, 0), (0.008, 0), (0.009, 0.005), (0, 0.005)], (kx + dx, ky + dy, S1), 'rubber', 'server', segments=16)
# Its cables: off the shelf's end, down the wall, behind the desk.
for i, (c, dz) in enumerate((('black', 0.05), ('grey', 0.075))):
    x = kx - 0.02 + i * 0.03
    tube(f'cable{i}', [(x, ky + 0.15, S1 + dz), (x, -0.028, S1 + dz), (x - 0.06, -0.018, S1 + dz - 0.01), (0.775 - i * 0.012, -0.016, S1 + 0.03), (0.770 - i * 0.012, -0.012, S1 - 0.10), (0.772 - i * 0.02, -0.012, 1.15), (0.76 - i * 0.016, -0.014, 0.80), (0.75, -0.012, 0.55)], 0.0026, c)

# ─── lamps: each baked alone ───

LAMPS = {}


def lamp(group, kind, colour, watts, loc=(0, 0, 0), look=None, **props):
    data = bpy.data.lights.new(group, kind)
    data.color, data.energy = linear(colour), watts
    for k, v in props.items():
        setattr(data, k, v)
    o = bpy.data.objects.new(group, data)
    scene.collection.objects.link(o)
    o.location = loc
    if look:
        o.rotation_euler = (Vector(look) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    LAMPS.setdefault(group, []).append(o)


wx, wz, ww, wh = (x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0
wsy, wsz, wsw, wsh = (sy0 + sy1) / 2, (sz0 + sz1) / 2, sy1 - sy0, sz1 - sz0
side = (W0 - 0.12, wsy, wsz)
# Night: a high moon through the side window onto the wall, the sky's blue through both.
lamp('moon', 'SUN', '#a9c4ff', 1.15, look=(2.75, 1.75, -0.75), angle=math.radians(1.6))
lamp('moon', 'AREA', '#6f95ff', 9, (wx, 0.12, wz), (wx, -3, wz - 0.4), shape='RECTANGLE', size=ww, size_y=wh)
lamp('moon', 'AREA', '#6f95ff', 11, side, (3, wsy, wsz - 0.3), shape='RECTANGLE', size=wsw, size_y=wsh)
# Dawn: a low sun by the same way, the sky warm by it and pale above.
lamp('dawn', 'SUN', '#ffb27a', 5.2, look=(2.75, 1.55, -0.24), angle=math.radians(1.2))
lamp('dawn', 'AREA', '#ffd2b8', 46, (wx, 0.12, wz), (wx, -3, wz - 0.4), shape='RECTANGLE', size=ww, size_y=wh)
lamp('dawn', 'AREA', '#ffcfae', 52, side, (3, wsy, wsz - 0.3), shape='RECTANGLE', size=wsw, size_y=wsh)
# The monitor: its picture, and a strip behind it on the wall.
lamp('screen', 'AREA', '#dfe9ff', 7, (sx, sy - 0.004, sz), (sx, -3, sz), shape='RECTANGLE', size=sw, size_y=sh)
lamp('glow', 'AREA', '#4c84ff', 5, (sx, sy + 0.10, sz), (sx, 1, sz), shape='RECTANGLE', size=sw * 0.85, size_y=sh * 0.7)
# The LED: a few millimetres in front of itself, or its own dome would swallow it.
lamp('led', 'POINT', '#ff7a26', 0.55, (kx + cx, ky - 0.022, kz + cz), shadow_soft_size=0.012)

world = bpy.data.worlds.new('dark')
scene.world = world
world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0

# The film's own planes: the monitor's picture, and what's outside.
bm = bmesh.new()
uv = bm.loops.layers.uv.new('UVMap')
face = bm.faces.new([bm.verts.new(p) for p in ((-sw / 2, 0, -sh / 2), (sw / 2, 0, -sh / 2), (sw / 2, 0, sh / 2), (-sw / 2, 0, sh / 2))])
for loop, c in zip(face.loops, ((0, 0), (1, 0), (1, 1), (0, 1))):
    loop[uv].uv = c
screen = add('screen', bm, 'black', 'own', (sx, sy, sz), smooth=0)

# ─── camera and Cycles ───

VIEWS = {'wide': ((0.22, -3.9, 1.42), (0.22, 0, 1.36), 31), 'shelf': ((1.0, -1.25, 1.56), (1.16, 0, 1.55), 32), 'screen': ((0.3, -2.0, 1.25), (0.3, 0, 1.2), 32)}


def camera(view):
    at, look, fov = VIEWS[view]
    c = bpy.data.cameras.new('camera')
    c.sensor_fit, c.angle, c.clip_start = 'VERTICAL', math.radians(fov), 0.01
    o = bpy.data.objects.new('camera', c)
    scene.collection.objects.link(o)
    o.location, o.rotation_euler = at, (Vector(look) - Vector(at)).to_track_quat('-Z', 'Y').to_euler()
    scene.camera = o


def cycles(samples):
    scene.render.engine = 'CYCLES'
    scene.cycles.device, scene.cycles.samples = 'CPU', samples
    scene.cycles.max_bounces, scene.cycles.diffuse_bounces = 6, 5
    scene.cycles.use_adaptive_sampling = False


STATES = {'night': {'moon': 1}, 'on': {'moon': 1, 'led': 1, 'screen': 1, 'glow': 1}, 'dawn': {'dawn': 1, 'led': 1, 'screen': 0.6, 'glow': 0.3}}


def glow(material_name, colour, strength):
    p = mat(material_name).node_tree.nodes['Principled BSDF']
    p.inputs['Emission Color'].default_value = (*linear(colour), 1)
    p.inputs['Emission Strength'].default_value = strength


def still(out, state='on', samples=48, view='wide'):
    camera(view)
    cycles(int(samples))
    scene.cycles.use_denoising = True
    for group, objects in LAMPS.items():
        for o in objects:
            o.data.energy *= STATES[state].get(group, 0)
    if state != 'night':
        glow('led', '#ff8a3d', 9)
    # What's outside and on the screen: flat here, the film draws both.
    scene.world.node_tree.nodes['Background'].inputs['Color'].default_value = (*linear('#f6b58a' if state == 'dawn' else '#1a2a52'), 1)
    scene.world.node_tree.nodes['Background'].inputs['Strength'].default_value = 1.0 if state == 'dawn' else 0.25
    screen.data.materials.clear()
    m = bpy.data.materials.new('lit')
    p = m.node_tree.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value = (0, 0, 0, 1)
    p.inputs['Emission Color'].default_value = (*linear('#e8eefb'), 1)
    p.inputs['Emission Strength'].default_value = 0.0 if state == 'night' else 0.8
    screen.data.materials.append(m)
    scene.render.resolution_x, scene.render.resolution_y = 1280, 720
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.exposure = {'night': 1.6, 'on': 1.2, 'dawn': 0}[state]
    scene.render.filepath = out
    bpy.ops.render.render(write_still=True)


def merge(part):
    """Its objects as one mesh, their modifiers applied, with one unwrapped UV for the light."""
    bpy.ops.object.select_all(action='DESELECT')
    for o in PARTS[part]:
        o.select_set(True)
    bpy.context.view_layer.objects.active = next(o for o in PARTS[part] if o.type == 'MESH')
    bpy.ops.object.convert(target='MESH')
    for o in PARTS[part]:
        angle = o.get('smooth', 0)
        if angle:
            bpy.context.view_layer.objects.active = o
            for other in bpy.context.selected_objects:
                other.select_set(other == o)
            bpy.ops.object.shade_smooth_by_angle(angle=math.radians(angle))
    for o in PARTS[part]:
        o.select_set(True)
    bpy.context.view_layer.objects.active = PARTS[part][0]
    bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    bpy.ops.object.convert(target='MESH')
    o.name = part
    while o.data.uv_layers:
        o.data.uv_layers.remove(o.data.uv_layers[0])
    o.data.uv_layers.new(name='light')
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.0015, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    print(part, len(o.data.polygons), 'faces')
    return o


def denoise(image, out):
    """An image through Open Image Denoise (the compositor's node) into an EXR: light is soft, so a tenth of the samples do."""
    tree = scene.compositing_node_group
    if not tree:
        tree = scene.compositing_node_group = bpy.data.node_groups.new('denoise', 'CompositorNodeTree')
        tree.interface.new_socket('Image', in_out='OUTPUT', socket_type='NodeSocketColor')
        source, clean, end = (tree.nodes.new(k) for k in ('CompositorNodeImage', 'CompositorNodeDenoise', 'NodeGroupOutput'))
        source.name = 'source'
        tree.links.new(source.outputs['Image'], clean.inputs['Image'])
        tree.links.new(clean.outputs['Image'], end.inputs[0])
        scene.render.engine = 'BLENDER_WORKBENCH'
        camera('wide')
    tree.nodes['source'].image = image
    engine, scene.render.engine = scene.render.engine, 'BLENDER_WORKBENCH'
    scene.render.use_compositing = True
    scene.render.resolution_x, scene.render.resolution_y = image.size
    s = scene.render.image_settings
    s.file_format, s.color_mode, s.color_depth, s.exr_codec = 'OPEN_EXR', 'RGB', '16', 'ZIP'
    scene.render.filepath = out
    bpy.ops.render.render(write_still=True)
    scene.render.engine = engine


def bake(folder, size=2048, samples=64):
    cycles(int(samples))
    parts = {p: merge(p) for p in ('shell', 'props', 'server')}
    sizes = {'shell': int(size), 'props': int(size), 'server': int(size)}
    screen.hide_render = True  # in front of its own lamp's light it would only cast a shadow
    PARTS['own'][0].visible_shadow = False
    for part, o in parts.items():
        image = bpy.data.images.new(f'light-{part}', sizes[part], sizes[part], alpha=False, float_buffer=True)
        image.colorspace_settings.name = 'Linear Rec.709'
        for slot in o.material_slots:
            nt = slot.material.node_tree
            n = nt.nodes.get('bake') or nt.nodes.new('ShaderNodeTexImage')
            n.name, n.image = 'bake', image
            nt.nodes.active = n
        bpy.ops.object.select_all(action='DESELECT')
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        for group in LAMPS:
            for g, objects in LAMPS.items():
                for l in objects:
                    l.hide_render = g != group
            bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, margin=8, use_clear=True)
            denoise(image, f'{folder}/light-{group}-{part}.exr')
            scene.render.engine = 'CYCLES'
            print('baked', group, part, flush=True)
    for m in MATS.values():
        if m.node_tree.nodes.get('bake'):
            m.node_tree.nodes.remove(m.node_tree.nodes['bake'])
    screen.hide_render = False
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.gltf(filepath=f'{folder}/room.glb', export_format='GLB', use_selection=False, export_lights=False, export_cameras=False, export_materials='EXPORT', export_normals=True, export_yup=True)


if ARGS[0] == 'still':
    still(*ARGS[1:])
elif ARGS[0] == 'bake':
    bake(*ARGS[1:])
