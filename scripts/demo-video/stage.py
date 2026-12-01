# The trailer's 3D shots, rendered by Blender (EEVEE) from the clips tour.mjs recorded: a dark studio, devices whose
# screens play a clip, a camera moving between keyframes. trailer.mjs writes the shots as JSON and runs
#   blender -b -P stage.py -- shots.json OUT_DIR [--scale 0.5] [--only NAME]
# and composes the MP4s it gets back.
#
# A shot: {name, duration (s), devices: [{kind, clip, at (s into it), rate, pos, rot (deg), power: [[t, 0..1]…]}],
#          camera: [{t, pos, aim, lens, focus?}…], fstop}
# kind: monitor (on a stand), panel (a bare screen), phone, or logo (Kova's mark, its strokes drawn by draw: [[t, 0..1]…],
# no clip). Rotations key like the camera: rot may be [[t, [x, y, z]]…]. lights: {key, rim, top, glow} multipliers;
# floor: false for screens in a void.
import json
import math
import os
import sys

import bpy
from mathutils import Vector

FPS = 60
args = sys.argv[sys.argv.index('--') + 1:]
SHOTS, OUT = json.load(open(args[0])), args[1]
SCALE = float(args[args.index('--scale') + 1]) if '--scale' in args else 1.0
ONLY = args[args.index('--only') + 1] if '--only' in args else None
FRAME = args[args.index('--frame') + 1] if '--frame' in args else None  # one still per shot, at this fraction

# The page as recorded: 1440 × 750 CSS px.
SCREEN_W, SCREEN_H = 1.92, 1.0
FLOOR = -1.04
WORLD = (0.004, 0.006, 0.012)


def material(name, color, metallic=0.0, roughness=0.5, coat=0.0):
    m = bpy.data.materials.new(name)
    p = m.node_tree.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value = (*color, 1)
    p.inputs['Metallic'].default_value = metallic
    p.inputs['Roughness'].default_value = roughness
    p.inputs['Coat Weight'].default_value = coat
    return m


def emissive(name, color, strength):
    m = material(name, color, roughness=0.3)
    p = m.node_tree.nodes['Principled BSDF']
    p.inputs['Emission Color'].default_value = (*color, 1)
    p.inputs['Emission Strength'].default_value = strength
    return m


def rounded_box(name, size, bevel, mat, segments=8):
    bpy.ops.mesh.primitive_cube_add(size=1)
    o = bpy.context.object
    o.name = name
    o.scale = size
    bpy.ops.object.transform_apply(scale=True)
    b = o.modifiers.new('bevel', 'BEVEL')
    b.width = bevel
    b.segments = segments
    b.limit_method = 'NONE'
    o.data.materials.append(mat)
    bpy.ops.object.shade_smooth()
    return o


def screen_material(name, clip, at, rate, frames):
    """The clip on glass: its picture as emission under a glossy coat, faded by an 'power' value (0 off, 1 on)."""
    m = bpy.data.materials.new(name)
    nt = m.node_tree
    p = nt.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value = (0, 0, 0, 1)
    p.inputs['Roughness'].default_value = 0.08
    p.inputs['Coat Weight'].default_value = 0.6
    p.inputs['Coat Roughness'].default_value = 0.03
    tex = nt.nodes.new('ShaderNodeTexImage')
    img = bpy.data.images.load(clip, check_existing=True)
    img.source = 'MOVIE'
    img.colorspace_settings.name = 'sRGB'
    tex.image = img
    u = tex.image_user
    u.use_auto_refresh = True
    u.frame_start = 1
    # rate != 1: the frames the shot needs, picked by a driver on the offset (Blender's movie texture has no speed).
    u.frame_offset = round(at * FPS)
    u.frame_duration = max(1, round(frames * rate) + 2)
    if rate != 1:
        d = u.driver_add('frame_offset').driver
        d.expression = f'{round(at * FPS)} + frame * {rate - 1:.4f}'
    power = nt.nodes.new('ShaderNodeValue')
    power.name = 'power'
    power.outputs[0].default_value = 1
    mul = nt.nodes.new('ShaderNodeMath')
    mul.operation = 'MULTIPLY'
    nt.links.new(power.outputs[0], mul.inputs[0])
    mul.inputs[1].default_value = 1.0
    nt.links.new(tex.outputs['Color'], p.inputs['Emission Color'])
    nt.links.new(mul.outputs[0], p.inputs['Emission Strength'])
    return m, power


def keyed(obj, path, value, convert=lambda v: v):
    """A constant, or [[t, value]…] keyframes."""
    if isinstance(value, list) and value and isinstance(value[0], list) and len(value[0]) == 2 and not isinstance(value[0][0], list):
        for t, v in value:
            setattr(obj, path, convert(v))
            obj.keyframe_insert(path, frame=1 + round(t * FPS))
    else:
        setattr(obj, path, convert(value))


def stroke_outline(pts, hw, seg=12):
    """A polyline stroked hw either side, as the SVG draws it: round caps, a round outer join, a sharp inner one."""
    P = [Vector(p) for p in pts]
    D = [(P[i + 1] - P[i]).normalized() for i in range(len(P) - 1)]
    left = lambda d: Vector((-d.y, d.x))
    ang = lambda v: math.atan2(v.y, v.x)

    def arc(c, a0, sweep):  # clockwise from angle a0 by sweep
        n = max(2, round(sweep / math.pi * seg))
        return [c + hw * Vector((math.cos(a0 - sweep * k / n), math.sin(a0 - sweep * k / n))) for k in range(n + 1)]

    def meet(p, d, q, e):  # where the line p + t·d crosses q + s·e
        t = ((q - p).x * e.y - (q - p).y * e.x) / (d.x * e.y - d.y * e.x)
        return p + d * t

    turn = [math.acos(max(-1, min(1, D[i - 1].dot(D[i])))) for i in range(1, len(P) - 1)]
    cross = [D[i - 1].x * D[i].y - D[i - 1].y * D[i].x for i in range(1, len(P) - 1)]
    out = [P[0] + hw * left(D[0])]
    for i in range(1, len(P) - 1):  # the left side, forwards
        a, b = D[i - 1], D[i]
        out += arc(P[i], ang(left(a)), turn[i - 1]) if cross[i - 1] < 0 else [meet(P[i - 1] + hw * left(a), a, P[i] + hw * left(b), b)]
    out += arc(P[-1], ang(left(D[-1])), math.pi)  # the end cap
    for i in range(len(P) - 2, 0, -1):  # the right side, backwards
        a, b = D[i - 1], D[i]
        out += arc(P[i], ang(-left(b)), turn[i - 1]) if cross[i - 1] > 0 else [meet(P[i] - hw * left(b), b, P[i - 1] - hw * left(a), a)]
    out += arc(P[0], ang(-left(D[0])), math.pi)  # the start cap
    clean = []
    for v in out:
        if not clean or (v - clean[-1]).length > 1e-4:
            clean.append(v)
    return clean[:-1] if (clean[0] - clean[-1]).length < 1e-4 else clean


def solid(name, outline, depth, bevel, mat):
    """An outline in SVG units (y down, 64 a side) as a raised shape on the tile, its top edge rounded."""
    import bmesh
    bm = bmesh.new()
    face = bm.faces.new([bm.verts.new((x / 64 - 0.5, 0, 0.5 - y / 64)) for x, y in outline])
    top = bmesh.ops.extrude_face_region(bm, geom=[face])
    bmesh.ops.translate(bm, verts=[g for g in top['geom'] if isinstance(g, bmesh.types.BMVert)], vec=(0, -depth, 0))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    me.materials.append(mat)
    b = o.modifiers.new('round', 'BEVEL')
    b.width = bevel
    b.segments = 5
    b.limit_method = 'ANGLE'
    b.angle_limit = math.radians(40)
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    bpy.ops.object.shade_auto_smooth()
    return o


def logo(root, spec):
    """docs/kova.svg in 3D: the blue tile; the K's strokes, outlined as the SVG strokes them, raised on it (rising out of
    it as draw goes 0 → 1); the orange dot in its blue ring on top of them (popped by dot)."""
    # An app icon's corners (15/64 of its side), extruded, its edges softened.
    bpy.ops.mesh.primitive_plane_add(size=1, rotation=(math.radians(90), 0, 0))
    tile = bpy.context.object
    bpy.ops.object.transform_apply(rotation=True)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.bevel(offset=15 / 64, segments=16, affect='VERTICES')
    bpy.ops.object.mode_set(mode='OBJECT')
    thick = tile.modifiers.new('solid', 'SOLIDIFY')
    thick.thickness = 0.16
    thick.offset = 0
    soft = tile.modifiers.new('soft', 'BEVEL')
    soft.width = 0.03
    soft.segments = 5
    soft.limit_method = 'ANGLE'
    tile.data.materials.append(MATS['blue'])
    bpy.ops.object.shade_auto_smooth()
    parts = [tile]
    FRONT, DEPTH = -0.08, 0.05
    draw = spec.get('draw', 1.0)
    for i, pts in enumerate([[(21, 14), (21, 50)], [(44, 15), (28, 32), (44, 49)]]):
        o = solid(f'stroke{i}', stroke_outline(pts, 6.5 / 2), DEPTH, 0.011, MATS['white'])
        # Sunk: wholly inside the tile. Raised: its base on the tile's face. The second a moment after the first.
        if isinstance(draw, list):
            keyed(o, 'location', [[t + 0.07 * i, [0, FRONT + (1 - v) * (DEPTH + 0.012), 0]] for t, v in draw])
        else:
            o.location = (0, FRONT + (1 - draw) * (DEPTH + 0.012), 0)
        parts.append(o)
    # The dot: orange (r 6) under a blue ring (stroke 2.5 on r 6): orange to 4.75, blue to 7.25, in front of the strokes.
    dot = bpy.data.objects.new('dot', None)
    bpy.context.collection.objects.link(dot)
    dot.location = (28 / 64 - 0.5, FRONT - DEPTH, 0.5 - 32 / 64)
    for r, d, y, mat in [(7.25, 0.026, 0, MATS['blue']), (4.75, 0.034, 0, MATS['orange'])]:
        bpy.ops.mesh.primitive_cylinder_add(radius=r / 64, depth=d, vertices=96, location=(0, 0, 0), rotation=(math.radians(90), 0, 0))
        c = bpy.context.object
        c.location = (0, y - d / 2, 0)
        c.data.materials.append(mat)
        b = c.modifiers.new('round', 'BEVEL')
        b.width = 0.006
        b.segments = 4
        b.limit_method = 'ANGLE'
        bpy.ops.object.shade_auto_smooth()
        c.parent = dot
    keyed(dot, 'scale', spec.get('dot', 1), lambda v: (v, v, v) if isinstance(v, (int, float)) else v)
    parts.append(dot)
    for o in parts:
        o.parent = root


def device(spec, i, frames):
    kind = spec.get('kind', 'monitor')
    root = bpy.data.objects.new(f'dev{i}', None)
    bpy.context.collection.objects.link(root)
    keyed(root, 'location', spec.get('pos', (0, 0, 0)))
    keyed(root, 'rotation_euler', spec.get('rot', (0, 0, 0)), lambda v: [math.radians(a) for a in v])
    if spec.get('scale'):
        root.scale = (spec['scale'],) * 3
    if kind == 'logo':
        logo(root, spec)
        return root
    clip = spec['clip']
    body = MATS['alu'] if kind != 'panel' else MATS['black']
    scr, power = screen_material(f'screen{i}', clip, spec.get('at', 0), spec.get('rate', 1), frames)
    w, h = SCREEN_W, SCREEN_H
    if kind in ('monitor', 'panel'):
        b = 0.035 if kind == 'monitor' else 0.012
        frame = rounded_box(f'frame{i}', (w + 2 * b, 0.05, h + 2 * b), 0.02, body)
        frame.location = (0, 0.03, 0)
        parts = [frame]
        if kind == 'monitor':
            neck = rounded_box(f'neck{i}', (0.16, 0.05, 0.62), 0.015, body)
            neck.location = (0, 0.1, -h / 2 - 0.22)
            base = rounded_box(f'base{i}', (0.62, 0.36, 0.025), 0.012, body)
            base.location = (0, 0.06, -h / 2 - 0.52)
            parts += [neck, base]
    else:  # phone: a portrait slab; crop picks the phone's screen out of the clip
        w, h = 0.47, 1.0
        frame = rounded_box(f'frame{i}', (w + 0.04, 0.05, h + 0.06), 0.06, MATS['black'], 12)
        frame.location = (0, 0.03, 0)
        parts = [frame]
    bpy.ops.mesh.primitive_plane_add(size=1)
    glass = bpy.context.object
    glass.name = f'glass{i}'
    glass.scale = (w, h, 1)
    glass.rotation_euler = (math.radians(90), 0, 0)
    bpy.ops.object.transform_apply(scale=True, rotation=True)
    glass.location = (0, -0.0005, 0)
    glass.data.materials.append(scr)
    if spec.get('crop'):  # [u0, v0, u1, v1] of the clip, 0..1 from its bottom left
        u0, v0, u1, v1 = spec['crop']
        for loop in glass.data.uv_layers.active.data:
            loop.uv.x = u0 + loop.uv.x * (u1 - u0)
            loop.uv.y = v0 + loop.uv.y * (v1 - v0)
    for o in parts + [glass]:
        o.parent = root
    for t, v in spec.get('power', []):
        power.outputs[0].default_value = v
        power.outputs[0].keyframe_insert('default_value', frame=1 + round(t * FPS))
    return root


def look_at(obj, target):
    d = Vector(target) - obj.location
    obj.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()


def floor_material():
    """Dark, a little glossy, fading into the world's colour with distance: no horizon line."""
    m = material('floor', (0.008, 0.01, 0.016), roughness=0.38)
    nt = m.node_tree
    bsdf = nt.nodes['Principled BSDF']
    out = nt.nodes['Material Output']
    coords = nt.nodes.new('ShaderNodeTexCoord')
    dist = nt.nodes.new('ShaderNodeVectorMath')
    dist.operation = 'LENGTH'
    fade = nt.nodes.new('ShaderNodeMapRange')
    fade.inputs['From Min'].default_value = 5
    fade.inputs['From Max'].default_value = 16
    bg = nt.nodes.new('ShaderNodeEmission')
    bg.inputs['Color'].default_value = (*WORLD, 1)
    mix = nt.nodes.new('ShaderNodeMixShader')
    nt.links.new(coords.outputs['Object'], dist.inputs[0])
    nt.links.new(dist.outputs['Value'], fade.inputs['Value'])
    nt.links.new(fade.outputs['Result'], mix.inputs['Fac'])
    nt.links.new(bsdf.outputs['BSDF'], mix.inputs[1])
    nt.links.new(bg.outputs['Emission'], mix.inputs[2])
    nt.links.new(mix.outputs['Shader'], out.inputs['Surface'])
    return m


def studio(lights, floor=True):
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE'
    scene.render.fps = FPS
    scene.render.resolution_x = round(3840 * SCALE)
    scene.render.resolution_y = round(2160 * SCALE)
    scene.render.resolution_percentage = 100
    scene.render.use_motion_blur = True
    scene.render.motion_blur_shutter = 0.5
    scene.view_settings.view_transform = 'Standard'  # the UI's colours as recorded, not tone-mapped
    scene.view_settings.look = 'None'
    e = scene.eevee
    e.taa_render_samples = 48
    e.use_raytracing = True
    e.ray_tracing_options.resolution_scale = '1'
    e.use_shadows = True
    world = bpy.data.worlds.new('dark')
    world.color = WORLD
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (*WORLD, 1)
    world.node_tree.nodes['Background'].inputs['Strength'].default_value = 1
    scene.world = world
    if floor:
        bpy.ops.mesh.primitive_plane_add(size=60, location=(0, 0, FLOOR))
        bpy.context.object.data.materials.append(floor_material())
    # Bloom: bright screens and the dot glow a little into the dark.
    ng = bpy.data.node_groups.new('comp', 'CompositorNodeTree')
    ng.interface.new_socket('Image', in_out='OUTPUT', socket_type='NodeSocketColor')
    rl = ng.nodes.new('CompositorNodeRLayers')
    glare = ng.nodes.new('CompositorNodeGlare')
    glare.inputs['Type'].default_value = 'Bloom'
    glare.inputs['Threshold'].default_value = 0.9
    glare.inputs['Strength'].default_value = 0.35
    glare.inputs['Size'].default_value = 0.7
    out = ng.nodes.new('NodeGroupOutput')
    ng.links.new(rl.outputs['Image'], glare.inputs['Image'])
    ng.links.new(glare.outputs['Image'], out.inputs['Image'])
    scene.compositing_node_group = ng

    def area(name, loc, color, energy, size, aim=(0, 0, 0)):
        lamp = bpy.data.lights.new(name, 'AREA')
        lamp.color = color
        lamp.energy = energy * lights.get(name, 1)
        lamp.size = size
        o = bpy.data.objects.new(name, lamp)
        scene.collection.objects.link(o)
        o.location = loc
        look_at(o, aim)
        return o

    area('key', (-4, -3.5, 4.5), (1.0, 0.86, 0.72), 450, 2.5)
    area('rim', (3.6, 2.6, 2.0), (0.5, 0.69, 1.0), 1200, 2.5)
    area('top', (0, 0, 6), (0.8, 0.85, 1.0), 60, 6)
    # The accent: an orange pool on the floor behind everything.
    area('glow', (0, 3.2, FLOOR + 2.5), (1.0, 0.5, 0.2), 260, 3, aim=(0, 2.2, FLOOR))


def camera(keys, fstop):
    cam = bpy.data.cameras.new('cam')
    cam.dof.use_dof = True
    cam.dof.aperture_fstop = fstop
    cam.sensor_width = 36
    o = bpy.data.objects.new('cam', cam)
    bpy.context.scene.collection.objects.link(o)
    bpy.context.scene.camera = o
    for k in keys:
        f = 1 + round(k['t'] * FPS)
        o.location = k['pos']
        look_at(o, k['aim'])
        cam.lens = k.get('lens', 50)
        cam.dof.focus_distance = k.get('focus', (Vector(k['aim']) - Vector(k['pos'])).length)
        o.keyframe_insert('location', frame=f)
        o.keyframe_insert('rotation_euler', frame=f)
        cam.keyframe_insert('lens', frame=f)
        cam.dof.keyframe_insert('focus_distance', frame=f)
    return o


for shot in SHOTS:
    if ONLY and shot['name'] != ONLY:
        continue
    bpy.ops.wm.read_factory_settings(use_empty=True)
    MATS = {
        'alu': material('alu', (0.11, 0.12, 0.14), metallic=0.85, roughness=0.32),
        'black': material('black', (0.012, 0.013, 0.016), metallic=0.3, roughness=0.25, coat=0.5),
        'blue': emissive('blue', (0.028, 0.15, 0.7), 0.25),
        'white': emissive('white', (1.0, 1.0, 1.0), 0.55),
        'orange': emissive('orange', (1.0, 0.42, 0.13), 0.7),
    }
    frames = round(shot['duration'] * FPS)
    studio(shot.get('lights', {}), shot.get('floor', True))
    for i, d in enumerate(shot['devices']):
        device(d, i, frames)
    camera(shot['camera'], shot.get('fstop', 2.8))
    scene = bpy.context.scene
    scene.frame_start, scene.frame_end = 1, frames
    if FRAME is not None:
        scene.frame_set(1 + round(float(FRAME) * (frames - 1)))
        scene.render.image_settings.file_format = 'PNG'
        scene.render.filepath = os.path.join(OUT, f"{shot['name']}-{FRAME}.png")
        bpy.ops.render.render(write_still=True)
        continue
    scene.render.image_settings.media_type = 'VIDEO'
    scene.render.image_settings.file_format = 'FFMPEG'
    scene.render.ffmpeg.format = 'MPEG4'
    scene.render.ffmpeg.codec = 'H264'
    scene.render.ffmpeg.constant_rate_factor = 'PERC_LOSSLESS'
    scene.render.ffmpeg.ffmpeg_preset = 'GOOD'
    scene.render.filepath = os.path.join(OUT, shot.get('file', f"{shot['name']}.mp4"))
    bpy.ops.render.render(animation=True)
