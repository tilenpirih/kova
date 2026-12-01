# The trailer's 3D shots, rendered by Blender (EEVEE) from the clips tour.mjs recorded: a dark studio, devices whose
# screens play a clip, a camera moving between keyframes. trailer.mjs writes the shots as JSON and runs
#   blender -b -P stage.py -- shots.json OUT_DIR [--scale 0.5] [--only NAME] [--hdri studio.exr]
# and composes the MP4s it gets back.
#
# A shot: {name, duration (s), devices: [{kind, clip, at (s into it), rate, pos, rot (deg), power: [[t, 0..1]…]}],
#          camera: [{t, pos, aim, lens, focus?}…], fstop}
# kind: monitor (on a stand), panel (a bare screen), laptop, phone, tablet (crop: [u0, v0, u1, v1] of the clip, which
# sets its shape), or logo (Kova's mark, its strokes drawn by draw: [[t, 0..1]…], no clip). Rotations key like the
# camera: rot may be [[t, [x, y, z]]…]; scale sizes a device. lights: {key, rim, top, glow, hdri} multipliers, turn (the
# studio's rotation, degrees); floor: false for screens in a void.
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
# A studio's light for reflections: softboxes in the glass and on the metal; the camera itself sees the dark.
HDRI = args[args.index('--hdri') + 1] if '--hdri' in args else None

# The page as recorded: 1440 × 750 CSS px.
SCREEN_W, SCREEN_H = 1.92, 1.0
FLOOR = -1.04
CORNER = 0.049  # a phone screen's corner radius: the tour's phone frames, 70 px of a 1423 px screen
WORLD = (0.004, 0.006, 0.012)


def material(name, color, metallic=0.0, roughness=0.5, coat=0.0):
    m = bpy.data.materials.new(name)
    p = m.node_tree.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value = (*color, 1)
    p.inputs['Metallic'].default_value = metallic
    p.inputs['Roughness'].default_value = roughness
    p.inputs['Coat Weight'].default_value = coat
    return m


def glass_black(name):
    """The black glass over a display's bezel and a phone's face: a mirror for the studio's softboxes."""
    m = material(name, (0.004, 0.004, 0.005), roughness=0.05, coat=1.0)
    m.node_tree.nodes['Principled BSDF'].inputs['Coat Roughness'].default_value = 0.02
    return m


def emissive(name, color, strength):
    m = material(name, color, roughness=0.3)
    p = m.node_tree.nodes['Principled BSDF']
    p.inputs['Emission Color'].default_value = (*color, 1)
    p.inputs['Emission Strength'].default_value = strength
    return m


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


def rounded_plane(name, w, h, r):
    """A w × h rectangle facing -Y with corners of radius r (its UVs still 0..1 across it)."""
    bpy.ops.mesh.primitive_plane_add(size=1)
    o = bpy.context.object
    o.name = name
    o.scale = (w, h, 1)
    bpy.ops.object.transform_apply(scale=True)
    if r > 0:
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.mesh.bevel(offset=r, segments=16, affect='VERTICES')
        bpy.ops.object.mode_set(mode='OBJECT')
    o.rotation_euler = (math.radians(90), 0, 0)
    bpy.ops.object.transform_apply(rotation=True)
    return o


def rounded_slab(name, w, h, r, thick, soft, mat):
    """A flat body with rounded corners and softened edges (an app icon, a phone), centred on its middle plane."""
    o = rounded_plane(name, w, h, r)
    t = o.modifiers.new('solid', 'SOLIDIFY')
    t.thickness = thick
    t.offset = 0
    b = o.modifiers.new('soft', 'BEVEL')
    b.width = soft
    b.segments = 5
    b.limit_method = 'ANGLE'
    o.data.materials.append(mat)
    bpy.ops.object.shade_auto_smooth()
    return o


def logo(root, spec):
    """docs/kova.svg in 3D: the blue tile; the K's strokes, outlined as the SVG strokes them, raised on it (rising out of
    it as draw goes 0 → 1); the orange dot in its blue ring on top of them (popped by dot)."""
    # An app icon's corners (15/64 of its side), extruded, its edges softened.
    parts = [rounded_slab('tile', 1, 1, 15 / 64, 0.16, 0.03, MATS['blue'])]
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
    if spec.get('back'):  # the mark on the back too, turned to read from behind: a spin shows it all the way round
        back = bpy.data.objects.new('back', None)
        bpy.context.collection.objects.link(back)
        back.rotation_euler = (0, 0, math.pi)
        for o in parts[1:]:
            copy = o.copy()
            copy.data = o.data.copy() if o.data else None
            if copy.animation_data:
                copy.animation_data_clear()
            bpy.context.collection.objects.link(copy)
            copy.parent = back
            for child in o.children:
                c = child.copy()
                bpy.context.collection.objects.link(c)
                c.parent = copy
        parts.append(back)
    for o in parts:
        o.parent = root


def display(name, w, h, bezel, r, thick, scr, crop=None, r_screen=0):
    """An aluminium body behind a black glass front, the picture set in it; the picture's middle at the origin, facing -Y."""
    body = rounded_slab(f'{name}-body', w + 2 * bezel, h + 2 * bezel, r, thick, min(0.006, thick / 4), MATS['alu'])
    body.location = (0, thick / 2 + 0.0008, 0)
    front = rounded_plane(f'{name}-front', w + 2 * bezel - 0.004, h + 2 * bezel - 0.004, max(0, r - 0.002))
    front.location = (0, 0.0004, 0)
    front.data.materials.append(MATS['glass'])
    pic = rounded_plane(f'{name}-pic', w, h, r_screen)
    pic.data.materials.append(scr)
    if crop:  # [u0, v0, u1, v1] of the clip, 0..1 from its bottom left
        u0, v0, u1, v1 = crop
        for loop in pic.data.uv_layers.active.data:
            loop.uv.x = u0 + loop.uv.x * (u1 - u0)
            loop.uv.y = v0 + loop.uv.y * (v1 - v0)
    return [body, front, pic]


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
    scr, power = screen_material(f'screen{i}', spec['clip'], spec.get('at', 0), spec.get('rate', 1), frames)
    w, h = SCREEN_W, SCREEN_H
    if kind == 'monitor':
        # A studio display: thin bezels, a leaning arm of one aluminium sheet, a flat foot on the floor.
        parts = display(f'mon{i}', w, h, 0.05, 0.035, 0.04, scr, spec.get('crop'))
        arm = rounded_slab(f'arm{i}', 0.44, 0.98, 0.03, 0.026, 0.006, MATS['alu'])
        arm.rotation_euler = (math.radians(-14), 0, 0)
        arm.location = (0, 0.21, -0.55)
        foot = rounded_slab(f'foot{i}', 0.44, 0.62, 0.05, 0.022, 0.006, MATS['alu'])
        foot.rotation_euler = (math.radians(90), 0, 0)
        foot.location = (0, 0.18, FLOOR + 0.011)
        parts += [arm, foot]
    elif kind == 'panel':
        parts = display(f'pan{i}', w, h, 0.022, 0.026, 0.018, scr, spec.get('crop'))
    elif kind == 'laptop':
        # The lid leans back 14° on a hinge at its foot; the base, with its keys and trackpad, runs forward from there.
        lid = bpy.data.objects.new(f'lid{i}', None)
        bpy.context.collection.objects.link(lid)
        lid_parts = display(f'lap{i}', w, h, 0.07, 0.05, 0.022, scr, spec.get('crop'))
        for o in lid_parts:
            o.parent = lid
        hinge_z = -h / 2 - 0.07
        lid.location = (0, 0, hinge_z)
        for o in lid_parts:
            o.location.z -= hinge_z
        lid.rotation_euler = (math.radians(-14), 0, 0)
        depth = 1.36
        base = rounded_slab(f'base{i}', w + 0.14, depth, 0.06, 0.034, 0.008, MATS['alu'])
        base.rotation_euler = (math.radians(90), 0, 0)
        base.location = (0, -depth / 2 + 0.02, hinge_z - 0.017)
        deck = hinge_z
        well = rounded_plane(f'well{i}', 1.78, 0.6, 0.02)
        well.rotation_euler = (math.radians(-90), 0, 0)  # facing up
        well.location = (0, -0.42, deck + 0.0006)
        well.data.materials.append(MATS['black'])
        keys = rounded_slab(f'key{i}', 0.1, 0.1, 0.012, 0.012, 0.003, MATS['key'])
        keys.rotation_euler = (math.radians(-90), 0, 0)
        keys.location = (-1.78 / 2 + 0.07, -0.42 - 0.6 / 2 + 0.075, deck + 0.006)
        for axis, n, step in [((1, 0, 0), 14, 0.126), ((0, 0, 1), 5, 0.113)]:
            a = keys.modifiers.new('row', 'ARRAY')
            a.count = n
            a.use_relative_offset = False
            a.use_constant_offset = True
            a.constant_offset_displace = [step * c for c in axis]
        pad = rounded_plane(f'pad{i}', 0.78, 0.46, 0.035)
        pad.rotation_euler = (math.radians(-90), 0, 0)
        pad.location = (0, -1.06, deck + 0.0006)
        pad.data.materials.append(MATS['pad'])
        parts = [lid, base, well, keys, pad]
    else:  # phone, tablet: crop picks the screen out of the clip (the tour's phones have corners of 4.9% of their height)
        c = spec.get('crop')
        aspect = SCREEN_W / SCREEN_H * (c[2] - c[0]) / (c[3] - c[1]) if c else 0.472
        bezel, thick = (0.018, 0.042) if kind == 'phone' else (0.04, 0.026)
        r = CORNER if kind == 'phone' else 0.016
        parts = display(f'{kind}{i}', aspect, 1.0, bezel, r + bezel, thick, scr, c, r)
    for o in parts:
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
    m = material('floor', (0.004, 0.005, 0.008), roughness=0.3)
    nt = m.node_tree
    bsdf = nt.nodes['Principled BSDF']
    bsdf.inputs['Specular IOR Level'].default_value = 0.15  # the studio's light shouldn't turn it grey
    out = nt.nodes['Material Output']
    # Gloss that isn't perfectly even: a polished concrete, not a mirror.
    noise = nt.nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 3
    rough = nt.nodes.new('ShaderNodeMapRange')
    rough.inputs['To Min'].default_value = 0.25
    rough.inputs['To Max'].default_value = 0.45
    nt.links.new(noise.outputs['Fac'], rough.inputs['Value'])
    nt.links.new(rough.outputs['Result'], bsdf.inputs['Roughness'])
    coords = nt.nodes.new('ShaderNodeTexCoord')
    dist = nt.nodes.new('ShaderNodeVectorMath')
    dist.operation = 'LENGTH'
    fade = nt.nodes.new('ShaderNodeMapRange')
    # Into the dark from 2.5 m out: further away it only mirrors the studio, at a grazing angle, grey.
    fade.inputs['From Min'].default_value = 2.5
    fade.inputs['From Max'].default_value = 8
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
    nt = world.node_tree
    dark = nt.nodes['Background']
    dark.inputs['Color'].default_value = (*WORLD, 1)
    if HDRI:  # the studio lights and is reflected; the camera looks past it into the dark
        env = nt.nodes.new('ShaderNodeTexEnvironment')
        env.image = bpy.data.images.load(HDRI, check_existing=True)
        turn = nt.nodes.new('ShaderNodeMapping')
        turn.inputs['Rotation'].default_value = (0, 0, math.radians(lights.get('turn', 30)))
        coords = nt.nodes.new('ShaderNodeTexCoord')
        nt.links.new(coords.outputs['Generated'], turn.inputs['Vector'])
        nt.links.new(turn.outputs['Vector'], env.inputs['Vector'])
        studio_bg = nt.nodes.new('ShaderNodeBackground')
        studio_bg.inputs['Strength'].default_value = 0.35 * lights.get('hdri', 1)
        nt.links.new(env.outputs['Color'], studio_bg.inputs['Color'])
        path = nt.nodes.new('ShaderNodeLightPath')
        mix = nt.nodes.new('ShaderNodeMixShader')
        nt.links.new(path.outputs['Is Camera Ray'], mix.inputs['Fac'])
        nt.links.new(studio_bg.outputs['Background'], mix.inputs[1])
        nt.links.new(dark.outputs['Background'], mix.inputs[2])
        nt.links.new(mix.outputs['Shader'], nt.nodes['World Output'].inputs['Surface'])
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
    # A soft vignette: the edges a little darker, the eye kept in the middle.
    mask = ng.nodes.new('CompositorNodeEllipseMask')
    mask.inputs['Size'].default_value = (1.15, 1.15)
    soften = ng.nodes.new('CompositorNodeBlur')
    soften.inputs['Size'].default_value = (round(260 * SCALE), round(260 * SCALE))
    darker = ng.nodes.new('ShaderNodeMix')
    darker.data_type = 'RGBA'
    darker.inputs['Factor'].default_value = 0.4
    darker.inputs[7].default_value = (0, 0, 0, 1)
    vignette = ng.nodes.new('ShaderNodeMix')
    vignette.data_type = 'RGBA'
    ng.links.new(mask.outputs['Mask'], soften.inputs['Image'])
    ng.links.new(glare.outputs['Image'], darker.inputs[6])
    ng.links.new(soften.outputs['Image'], vignette.inputs['Factor'])
    ng.links.new(darker.outputs[2], vignette.inputs[6])
    ng.links.new(glare.outputs['Image'], vignette.inputs[7])
    ng.links.new(vignette.outputs[2], out.inputs['Image'])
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

    area('key', (-4, -3.5, 4.5), (1.0, 0.86, 0.72), 380, 3)
    area('rim', (3.6, 2.6, 2.4), (0.5, 0.69, 1.0), 1000, 2)
    area('top', (0, 0, 6), (0.8, 0.85, 1.0), 25, 6)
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
        'alu': material('alu', (0.16, 0.165, 0.175), metallic=1.0, roughness=0.3),  # space grey, anodised
        'black': material('black', (0.012, 0.013, 0.016), metallic=0.3, roughness=0.25, coat=0.5),
        'glass': glass_black('glass'),
        'key': material('key', (0.02, 0.021, 0.024), roughness=0.5),
        'pad': material('pad', (0.2, 0.205, 0.215), metallic=1.0, roughness=0.18),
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
