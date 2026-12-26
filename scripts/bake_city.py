"""
The half of `build-city.ts` that Blender does: light on surfaces, worked out by its path tracer.

    "<blender>" -b -Y --factory-startup -P scripts/bake_city.py -- bare <folder>

`bare` takes the light out of the pictures of the city's model. They were painted with it: a sun from
the front left and a blue sky lie on every wall, and a second sun would throw a second shadow beside
the painted one. Where that sun stood was found by trying: at (37.6, 44.2) its shadows and the painted
ones lie on each other. How strong it was beside the sky is the number at which nothing of the shadows
is left in the colours. The light of that sky and sun on the model is worked out again here, and each
point of the picture divided by what it gets.

    "<blender>" -b -Y --factory-startup -P scripts/bake_city.py -- light <folder>

`light` lights the city as it is put together for the level (`city-raw.glb`, with a picture of its own
for the light) and what stands round it (`beside.glb`), once for each kind of light in `lamps.json`,
and writes the results as plain numbers (half floats, one a point) for `build-city.ts` to pack.

    "<blender>" -b -Y --factory-startup -P scripts/bake_city.py -- arches <folder>

`arches` makes one piece of the aqueduct, two of its great arches, out of a bridge that is laid of a
third of a million faces, stone by stone: a skin over all of them, thinned out, with the colours of the
stones on it, and the light it gets where it stands in the row (`arches.json` says how it stands).

    "<blender>" -b -Y --factory-startup -P scripts/bake_city.py -- galley <folder>

`galley` gives the ship one picture instead of eleven, without ropes and oars, and works out the light
on her as she lies on the river (`galley.json` says how).
"""
import json
import math
import os
import re
import sys
import time

import bpy
import numpy as np
from mathutils import Matrix, Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CITY = os.path.join(ROOT, 'assets', 'external', 'sketchfab', 'rome-river-side', 'gltf', 'scene.gltf')
BRIDGE = os.path.join(ROOT, 'assets', 'external', 'sketchfab', 'arch-bridge', 'gltf', 'scene.gltf')
GALLEY = os.path.join(ROOT, 'assets', 'external', 'sketchfab', 'quadrireme', 'gltf', 'scene.gltf')
METRE = 77
# The sun the pictures were painted under: degrees to the left of the river's side, and over the horizon.
PAINTED = (37.6, 44.2)
# How much brighter than the sky it was, red, green and blue.
AGAINST_SKY = (2.35, 2.5, 2.5)
# What is left is brought to where white marble is white, and nothing gives back more than that.
WHITE, MOST = 2.3, 0.74


def fresh():
    """An empty scene with the graphics card at work."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.use_denoising = False
    scene.cycles.max_bounces = scene.cycles.diffuse_bounces = 4
    cards = bpy.context.preferences.addons['cycles'].preferences
    for kind in ('OPTIX', 'CUDA', 'HIP', 'METAL', 'ONEAPI'):
        try:
            cards.compute_device_type = kind
        except TypeError:
            continue
        cards.get_devices()
        found = [d for d in cards.devices if d.type == kind]
        for d in cards.devices:
            d.use = d.type == kind
        if found:
            scene.cycles.device = 'GPU'
            print('light by', kind, found[0].name)
            break
    scene.render.bake.use_pass_color = False
    scene.world = bpy.data.worlds.new('sky')
    scene.world.use_nodes = True
    return scene


def loaded(scene, file, scale=1):
    """The meshes of a file, in their places, without anything above them."""
    before = set(scene.objects)
    bpy.ops.import_scene.gltf(filepath=file)
    new = [o for o in scene.objects if o not in before]
    meshes = [o for o in new if o.type == 'MESH']
    places = [o.matrix_world.copy() for o in meshes]
    for o, m in zip(meshes, places):
        if o.data.users > 1:
            o.data = o.data.copy()
        o.parent = None
        o.data.transform(Matrix.Scale(scale, 4) @ m)
        o.matrix_world = Matrix.Identity(4)
    for o in new:
        if o.type != 'MESH':
            bpy.data.objects.remove(o)
    return meshes


def one(objects):
    """All of them as a single object."""
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    if len(objects) > 1:
        bpy.ops.object.join()
    return bpy.context.view_layer.objects.active


def sky_light(scene, strength):
    sky = scene.world.node_tree.nodes['Background']
    sky.inputs[0].default_value = (1, 1, 1, 1)
    sky.inputs[1].default_value = strength


def towards(left, up):
    """The way to a light: degrees to the left of the river's side (towards the viewer), and over the horizon."""
    a, e = math.radians(left), math.radians(up)
    return Vector((-math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))


def far_light(scene, way, wide):
    """A light of the sky, `wide` degrees across: 1 on whatever faces it."""
    light = bpy.data.lights.new('far', 'SUN')
    light.energy = math.pi
    light.angle = math.radians(wide)
    o = bpy.data.objects.new('far', light)
    scene.collection.objects.link(o)
    o.rotation_euler = way.to_track_quat('Z', 'Y').to_euler()
    return o


class Sheet:
    """A picture of light on one object."""

    def __init__(self, scene, wide, high, grey=0.5):
        self.scene, self.wide, self.high = scene, wide, high
        self.image = bpy.data.images.new('light', wide, high, float_buffer=True, alpha=True)
        self.material = bpy.data.materials.new('grey')
        self.material.use_nodes = True
        nodes = self.material.node_tree.nodes
        shader = nodes['Principled BSDF']
        shader.inputs['Base Color'].default_value = (grey, grey, grey, 1)
        shader.inputs['Roughness'].default_value = 1
        shader.inputs['Specular IOR Level'].default_value = 0
        into = nodes.new('ShaderNodeTexImage')
        into.image = self.image
        nodes.active = into

    def take(self, o, samples, direct=True, indirect=True, margin=0):
        """The light on object `o`, and which points of the picture are its own."""
        start = time.time()
        bake = self.scene.render.bake
        bake.use_pass_direct, bake.use_pass_indirect, bake.margin = direct, indirect, margin
        self.scene.cycles.samples = samples
        bpy.ops.object.select_all(action='DESELECT')
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.bake(type='DIFFUSE')
        all_ = np.empty(self.wide * self.high * 4, np.float32)
        self.image.pixels.foreach_get(all_)
        all_ = all_.reshape(self.high, self.wide, 4)
        light, own = all_[:, :, 0].astype(np.float16), all_[:, :, 3] > 0.5
        print(f'{o.name}: {time.time() - start:.1f} s, mean {float(light[own].astype(np.float32).mean()):.4f}, most {float(light.max()):.3f}', flush=True)
        return light, own


def linear(v):
    return np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)


def shown(v):
    return np.where(v <= 0.0031308, v * 12.92, 1.055 * v ** (1 / 2.4) - 0.055)


def bare(folder):
    os.makedirs(folder, exist_ok=True)
    scene = fresh()
    meshes = loaded(scene, CITY, METRE)
    kinds = {}
    for o in meshes:
        kinds.setdefault(o.data.materials[0].name.split('Mat')[0].split('.')[0], []).append(o)
    print({k: len(v) for k, v in kinds.items()})
    for o in kinds.pop('Fire'):
        bpy.data.objects.remove(o)
    things = {k: one(v) for k, v in kinds.items()}
    picture = {k: next(n.image for n in o.data.materials[0].node_tree.nodes if n.type == 'TEX_IMAGE') for k, o in things.items()}
    sun = far_light(scene, towards(*PAINTED), 0.53)
    for name, out in (('mainMehs', 'city'), ('Attachments', 'things')):
        o, image = things[name], picture[name]
        n = image.size[0]
        sheet = Sheet(scene, n, n)
        for other in things.values():
            other.data.materials[0] = sheet.material
        sun.data.energy = math.pi
        sky_light(scene, 0)
        lit, own = sheet.take(o, 16, True, False)
        thrown, _ = sheet.take(o, 48, False, True)
        sun.data.energy = 0
        sky_light(scene, 1)
        open_, _ = sheet.take(o, 48)
        bpy.data.images.remove(sheet.image)
        painted = np.empty(n * n * 4, np.float32)
        image.pixels.foreach_get(painted)
        painted = painted.reshape(n, n, 4)
        result = np.zeros((n, n, 3), np.uint8)
        # A few rows at a time: the whole picture would need gigabytes.
        for y in range(0, n, 512):
            rows = slice(y, min(n, y + 512))
            a, b, k = (v[rows].astype(np.float32) for v in (lit, thrown, open_))
            colour = linear(painted[rows, :, :3])
            for c in range(3):
                colour[:, :, c] *= WHITE / (AGAINST_SKY[c] * (a + b) + k + 0.05)
            # Rooms that were painted with lamps in them come out far too bright: they keep their hue.
            bright = colour @ np.array([0.2126, 0.7152, 0.0722], np.float32)
            colour *= np.minimum(1, MOST / np.maximum(bright, 1e-5))[:, :, None]
            colour[~own[rows]] = 0
            result[rows] = (shown(np.clip(colour, 0, 1)) * 255 + 0.5).astype(np.uint8)
        # The rows of Blender's pictures run upwards.
        result[::-1].tofile(os.path.join(folder, f'{out}-{n}.rgb'))
        own[::-1].astype(np.uint8).tofile(os.path.join(folder, f'{out}-{n}.own'))
        print('written', out, n, flush=True)


def light(folder):
    with open(os.path.join(folder, 'lamps.json'), encoding='utf-8') as f:
        told = json.load(f)
    scene = fresh()
    meshes = loaded(scene, os.path.join(folder, 'city-raw.glb'))
    # Joining takes away the objects that are joined: who is who is asked before.
    hidden = [o for o in meshes if o.name == 'hidden']
    seen = one([o for o in meshes if o.name != 'hidden'])
    seen.name = 'seen'
    n = told['size']
    sheet = Sheet(scene, n, n)
    # Trees and whatever else stands in the light without having its picture here.
    beside = os.path.join(folder, 'beside.glb')
    rest = hidden + (loaded(scene, beside) if os.path.exists(beside) else [])
    for o in [seen, *rest]:
        o.data.materials.clear()
        o.data.materials.append(sheet.material)
    for group in told['groups']:
        sky_light(scene, 1 if group['kind'] == 'sky' else 0)
        lamps = []
        if group['kind'] == 'far':
            x, y, z = group['way']
            lamps.append(far_light(scene, Vector((x, -z, y)), group['wide']))
        for x, y, z, power, size in group.get('lamps', ()):
            lamp = bpy.data.lights.new('fire', 'POINT')
            # 1 on whatever faces it a metre away.
            lamp.energy = 4 * math.pi ** 2 * power
            lamp.shadow_soft_size = size
            o = bpy.data.objects.new('fire', lamp)
            o.location = (x, -z, y)
            scene.collection.objects.link(o)
            lamps.append(o)
        got, own = sheet.take(seen, group['rays'])
        got[::-1].tofile(os.path.join(folder, f'light-{group["name"]}.f16'))
        own[::-1].astype(np.uint8).tofile(os.path.join(folder, 'light.own'))
        print('written', group['name'], flush=True)
        for o in lamps:
            bpy.data.objects.remove(o)


def cut_off(o, axis, at, side):
    """Takes away what lies beyond an upright plane; the cut stays open."""
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    normal = [0, 0, 0]
    normal[axis] = side
    place = [0, 0, 0]
    place[axis] = at
    bpy.ops.mesh.bisect(plane_co=place, plane_no=normal, clear_outer=True, use_fill=False)
    bpy.ops.object.mode_set(mode='OBJECT')


def modified(o, kind, **how):
    m = o.modifiers.new(kind, kind)
    for k, v in how.items():
        setattr(m, k, v)
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    bpy.ops.object.modifier_apply(modifier=m.name)


def arches(folder):
    with open(os.path.join(folder, 'arches.json'), encoding='utf-8') as f:
        told = json.load(f)
    scene = fresh()
    meshes = loaded(scene, BRIDGE)
    # The skin lies round what is closed. The stones of the piers are open behind, with nothing in the piers:
    # a core as large as each pier stands in for them, and only their colours are taken.
    thick = []
    for o in meshes:
        if any(told['open'] in m.name for m in o.data.materials):
            continue
        c = o.copy()
        c.data = o.data.copy()
        scene.collection.objects.link(c)
        thick.append(c)
    for x, half_x, half_z, y0, y1 in told['cores']:
        bpy.ops.mesh.primitive_cube_add(size=2, location=(x, 0, (y0 + y1) / 2))
        core = bpy.context.view_layer.objects.active
        core.scale = (half_x, half_z, (y1 - y0) / 2)
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        thick.append(core)
    stones = one(meshes)
    stones.name = 'stones'
    n = told['size']
    # A skin over all stones, thinned out, and one piece of it from the middle of a pier to the middle of the next but one.
    skin = one(thick)
    skin.name = 'skin'
    skin.data.materials.clear()
    modified(skin, 'REMESH', mode='VOXEL', voxel_size=told['voxel'], use_smooth_shade=False)
    print('light by skin', len(skin.data.polygons), flush=True)
    low, high = told['piece']
    # A little more than the piece stays while it is thinned out, so that both ends are thinned like the rest.
    cut_off(skin, 0, high + 3, 1)
    cut_off(skin, 0, low - 3, -1)
    faces = sum(len(p.vertices) - 2 for p in skin.data.polygons)
    modified(skin, 'DECIMATE', ratio=told['faces'] * (high - low + 6) / (high - low) / faces, use_collapse_triangulate=True)
    cut_off(skin, 0, high, 1)
    cut_off(skin, 0, low, -1)
    # What lies under the ground.
    cut_off(skin, 2, told['foot'], -1)
    print('light by thin skin', len(skin.data.polygons), flush=True)
    for p in skin.data.polygons:
        p.use_smooth = False
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active = skin
    skin.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.quads_convert_to_tris()
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.002, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    # The colours of the stones, seen from the skin.
    sheet = Sheet(scene, n, n)
    skin.data.materials.append(sheet.material)
    bake = scene.render.bake
    bake.use_selected_to_active, bake.cage_extrusion, bake.max_ray_distance, bake.margin = True, 0.22, 0.6, 6
    bake.use_pass_direct, bake.use_pass_indirect, bake.use_pass_color = False, False, True
    scene.cycles.samples = 24
    stones.select_set(True)
    skin.select_set(True)
    bpy.context.view_layer.objects.active = skin
    bpy.ops.object.bake(type='DIFFUSE')
    got = np.empty(n * n * 4, np.float32)
    sheet.image.pixels.foreach_get(got)
    got = got.reshape(n, n, 4)
    print('light by colours, mean', got[got[:, :, 3] > 0.5][:, :3].mean(0), flush=True)
    (shown(np.clip(got[::-1, :, :3], 0, 1)) * 255 + 0.5).astype(np.uint8).tofile(os.path.join(folder, f'arches-{n}.rgb'))
    bake.use_selected_to_active, bake.use_pass_color = False, False
    bpy.data.objects.remove(stones)
    # In metres, as it stands in the row, with its neighbours and the ground it stands on.
    size, turn = told['scale'], math.radians(told['turn'])
    skin.data.transform(Matrix.Translation((-low * size, 0, 0)) @ Matrix.Scale(size, 4))
    long = (high - low) * size
    bpy.ops.object.select_all(action='DESELECT')
    skin.select_set(True)
    bpy.context.view_layer.objects.active = skin
    bpy.ops.export_scene.gltf(filepath=os.path.join(folder, 'arches-raw.glb'), use_selection=True, export_materials='NONE', export_yup=True)
    for k in (-4, -3, -2, -1, 1, 2, 3, 4):
        other = bpy.data.objects.new(f'other{k}', skin.data)
        other.location = (k * long, 0, 0)
        scene.collection.objects.link(other)
    bpy.ops.mesh.primitive_plane_add(size=4000, location=(0, 0, told['foot'] * size))
    ground = bpy.context.view_layer.objects.active
    ground.data.materials.append(sheet.material)
    turned = Matrix.Rotation(turn, 4, 'Z')
    for o in scene.objects:
        if o.type == 'MESH':
            o.matrix_world = turned @ o.matrix_world
    in_place(scene, sheet, skin, told['groups'], turned, os.path.join(folder, 'arches'))
    print('written arches', flush=True)


def in_place(scene, sheet, target, groups, turned, file):
    """Every kind of light on something that stands turned in the place; the lamps are told in its own metres."""
    for group in groups:
        sky_light(scene, 1 if group['kind'] == 'sky' else 0)
        lamps = []
        if group['kind'] == 'far':
            x, y, z = group['way']
            lamps.append(far_light(scene, Vector((x, -z, y)), group['wide']))
        for x, y, z, power, size in group.get('lamps', ()):
            lamp = bpy.data.lights.new('fire', 'POINT')
            lamp.energy = 4 * math.pi ** 2 * power
            lamp.shadow_soft_size = size
            o = bpy.data.objects.new('fire', lamp)
            scene.collection.objects.link(o)
            o.matrix_world = turned @ Matrix.Translation((x, -z, y))
            lamps.append(o)
        got, own = sheet.take(target, group['rays'], margin=6)
        got[::-1].tofile(f'{file}-{group["name"]}.f16')
        for o in lamps:
            bpy.data.objects.remove(o)


def galley(folder):
    with open(os.path.join(folder, 'galley.json'), encoding='utf-8') as f:
        told = json.load(f)
    scene = fresh()
    kept = []
    for o in loaded(scene, GALLEY):
        # Ropes become lines and one oar is enough for all: `build-city.ts` takes them from the file itself.
        if re.search(told['without'], o.name):
            bpy.data.objects.remove(o)
        else:
            kept.append(o)
    ship = one(kept)
    ship.name = 'ship'
    n = told['size']
    sheet = Sheet(scene, n, n)
    shaders = []
    for m in ship.data.materials:
        nodes = m.node_tree.nodes
        shader = next(k for k in nodes if k.type == 'BSDF_PRINCIPLED')
        shaders.append((m, shader))
        # What is of metal has no colour of its own to a tracer of light: here it has the one of its picture.
        for name in ('Metallic', 'Specular IOR Level'):
            for link in list(shader.inputs[name].links):
                m.node_tree.links.remove(link)
            shader.inputs[name].default_value = 0
        for link in list(shader.inputs['Normal'].links):
            m.node_tree.links.remove(link)
        into = nodes.new('ShaderNodeTexImage')
        into.image = sheet.image
        for k in nodes:
            k.select = False
        into.select = True
        nodes.active = into
    # The old places in the eleven pictures are still read while the new ones are written.
    layers = ship.data.uv_layers
    old = layers[0].name
    layers[0].active_render = True
    layers.new(name='all')
    layers.active = layers['all']
    bpy.ops.object.select_all(action='DESELECT')
    ship.select_set(True)
    bpy.context.view_layer.objects.active = ship
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.0015, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    bake = scene.render.bake
    bake.use_pass_direct, bake.use_pass_indirect, bake.use_pass_color, bake.margin = False, False, True, 6
    scene.cycles.samples = 24
    bpy.ops.object.bake(type='DIFFUSE')
    got = np.empty(n * n * 4, np.float32)
    sheet.image.pixels.foreach_get(got)
    got = got.reshape(n, n, 4)
    print('light by colours, mean', got[got[:, :, 3] > 0.5][:, :3].mean(0), flush=True)
    (shown(np.clip(got[::-1, :, :3], 0, 1)) * 255 + 0.5).astype(np.uint8).tofile(os.path.join(folder, f'galley-{n}.rgb'))
    bake.use_pass_color = False
    layers.remove(layers[old])
    for m, shader in shaders:
        for link in list(shader.inputs['Base Color'].links) + list(shader.inputs['Alpha'].links):
            m.node_tree.links.remove(link)
        shader.inputs['Base Color'].default_value = (0.5, 0.5, 0.5, 1)
        shader.inputs['Alpha'].default_value = 1
        shader.inputs['Roughness'].default_value = 1
    # In metres, her middle over nothing and the river's surface at nothing, turned as she lies.
    size = told['scale']
    ship.data.transform(Matrix.Scale(size, 4) @ Matrix.Translation((-told['middle'][0], -told['middle'][1], -told['water'])))
    bpy.ops.export_scene.gltf(filepath=os.path.join(folder, 'galley-raw.glb'), use_selection=True, export_materials='EXPORT', export_image_format='NONE', export_yup=True)
    bpy.ops.mesh.primitive_plane_add(size=2000, location=(0, 0, 0))
    water = bpy.context.view_layer.objects.active
    dark = bpy.data.materials.new('water')
    dark.use_nodes = True
    dark.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.12, 0.12, 0.12, 1)
    water.data.materials.append(dark)
    turned = Matrix.Rotation(math.radians(told['turn']), 4, 'Z')
    ship.matrix_world = turned
    in_place(scene, sheet, ship, told['groups'], turned, os.path.join(folder, 'galley'))
    print('written galley', flush=True)


# ---------------------------------------------------------------- the stars

def stars(folder):
    """A piece of NASA's map of the Milky Way as plain numbers: Blender reads its format, Node does not."""
    with open(os.path.join(folder, 'stars.json'), encoding='utf-8') as f:
        told = json.load(f)
    image = bpy.data.images.load(told['file'])
    wide, high = image.size
    px = np.empty(wide * high * 4, dtype=np.float32)
    image.pixels.foreach_get(px)
    # Blender's first row is the lowest.
    px = px.reshape(high, wide, 4)[::-1, :, :3]
    x0, y0, x1, y1 = [round(v * n) for v, n in zip(told['window'], (wide, high, wide, high))]
    piece = px[y0:y1, x0:x1]
    piece.astype(np.float16).tofile(os.path.join(folder, 'stars.f16'))
    with open(os.path.join(folder, 'stars-size.json'), 'w', encoding='utf-8') as f:
        json.dump({'wide': wide, 'high': high, 'x': x0, 'y': y0, 'across': x1 - x0, 'down': y1 - y0}, f)
    print('written stars, mean', piece.mean(axis=(0, 1)), 'most', piece.max(), flush=True)


if __name__ == '__main__':
    what, where = sys.argv[sys.argv.index('--') + 1:][:2]
    {'bare': bare, 'light': light, 'arches': arches, 'galley': galley, 'stars': stars}[what](where)
