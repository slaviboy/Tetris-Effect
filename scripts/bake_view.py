"""
What the builders of a painted view share on Blender's side: a scene out of plain numbers, materials written as
formulas, plants that share one shape, one light at a time, and the pictures that come out of it. A level's own
script (`bake_crane.py`, `bake_watch.py`) says what stands in its scene and calls `plants` and `view`.

`plants` makes the plants and things of a scene ready once (`plants.blend`): each a single object, one metre
high, its foot at nothing, with leaves that let light through. `view` has the scene put together, looks at it as
the job says and writes what it gets as plain numbers (half floats): the colour of things with how much of each
point they cover, how far away they are, and for each light how much of it arrives, without colour.
"""
import json
import math
import os
import time

import bpy
import numpy as np
from mathutils import Matrix, Vector

START = time.time()


def said(*what):
    print(f'[{time.time() - START:6.1f} s]', *what, flush=True)


def fresh():
    """An empty scene with the graphics card at work."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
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
            if kind == 'HIP':
                cards.use_hiprt = True
            scene.cycles.device = 'GPU'
            said('light by', kind, found[0].name)
            break
    scene.world = bpy.data.worlds.new('sky')
    scene.world.use_nodes = True
    return scene


# ---------------------------------------------------------------- materials

class Nodes:
    """A material's nodes, written as formulas."""

    def __init__(self, name):
        self.material = bpy.data.materials.new(name)
        self.material.use_nodes = True
        self.tree = self.material.node_tree
        self.tree.nodes.clear()
        self.out = self.tree.nodes.new('ShaderNodeOutputMaterial')

    def new(self, kind, inputs=None, **how):
        n = self.tree.nodes.new(kind)
        for k, v in how.items():
            setattr(n, k, v)
        for k, v in (inputs or {}).items():
            self.set(n.inputs[k], v)
        return n

    def set(self, socket, v):
        if isinstance(v, bpy.types.NodeSocket):
            self.tree.links.new(v, socket)
        elif isinstance(v, (tuple, list)) and len(v) == 3 and socket.type == 'RGBA':
            socket.default_value = (*v, 1)
        else:
            socket.default_value = v

    def math(self, how, a, b=0.0, c=0.0, clamp=False):
        return self.new('ShaderNodeMath', {0: a, 1: b, 2: c}, operation=how, use_clamp=clamp).outputs[0]

    def vector(self, how, a, b=(0, 0, 0), c=(0, 0, 0)):
        n = self.new('ShaderNodeVectorMath', {0: a, 1: b, 2: c}, operation=how)
        return n.outputs[1 if how in ('DOT_PRODUCT', 'LENGTH', 'DISTANCE') else 0]

    def scaled(self, v, by):
        n = self.new('ShaderNodeVectorMath', {0: v}, operation='SCALE')
        self.set(n.inputs['Scale'], by)
        return n.outputs[0]

    def ramp(self, v, low, high):
        """0 below `low`, 1 above `high`, smooth between."""
        return self.new('ShaderNodeMapRange', {'Value': v, 'From Min': low, 'From Max': high}, interpolation_type='SMOOTHSTEP').outputs[0]

    def mix(self, share, a, b, how='MIX'):
        n = self.new('ShaderNodeMix', data_type='RGBA', blend_type=how)
        self.set(n.inputs[0], share)
        self.set(n.inputs[6], a)
        self.set(n.inputs[7], b)
        return n.outputs[2]

    def blend(self, share, a, b):
        n = self.new('ShaderNodeMix', data_type='FLOAT')
        self.set(n.inputs[0], share)
        self.set(n.inputs[2], a)
        self.set(n.inputs[3], b)
        return n.outputs[0]

    def noise(self, where, size, detail=3, rough=0.55):
        """From about 0.25 to 0.75, one bump to `size` metres."""
        return self.new('ShaderNodeTexNoise', {'Vector': where, 'Scale': 1 / size, 'Detail': detail, 'Roughness': rough}).outputs[0]

    def picture(self, file, where, size, colour=True, box=False):
        n = self.new('ShaderNodeTexImage', {'Vector': self.scaled(where, 1 / size)}, image=picture(file, colour))
        if box:
            n.projection, n.projection_blend = 'BOX', 0.3
        return n.outputs[0]

    def own(self, name):
        return self.new('ShaderNodeAttribute', attribute_name=name).outputs['Fac']

    def apart(self, v):
        return self.new('ShaderNodeSeparateXYZ', {0: v}).outputs

    def together(self, x, y, z=0.0):
        return self.new('ShaderNodeCombineXYZ', {0: x, 1: y, 2: z}).outputs[0]


def picture(file, colour=True):
    image = bpy.data.images.load(file, check_existing=True)
    image.colorspace_settings.name = 'sRGB' if colour else 'Non-Color'
    return image


def texture(told, name, what):
    folder = os.path.join(told['textures'], name)
    for where, _, files in os.walk(folder):
        for f in sorted(files, reverse=True):
            if f.startswith(f'{name}_{what}') and f.endswith('.jpg'):
                return os.path.join(where, f)
    raise FileNotFoundError(f'{folder}: {what}')


# ---------------------------------------------------------------- plants and things

# The pass that says how much of a point is a plant.
SOFT = 'soft'


def file_of(told, folder):
    where = os.path.join(os.path.dirname(told['sketchfab']), folder)
    if folder.startswith('sketchfab'):
        return os.path.join(where, 'gltf', 'scene.gltf')
    return next(os.path.join(where, f) for f in sorted(os.listdir(where)) if f.endswith('.gltf'))


def leaf(old, hue, colourful, bright, swaying, lawn=False):
    """
    A plant's own picture on something that scatters light and, where it is a leaf, lets some of it through. The blades of a
    `lawn` are lit as the ground they stand on is, not each by the way it is turned: together they are its fur.
    """
    source = next((k for k in old.node_tree.nodes if k.type == 'BSDF_PRINCIPLED'), None)
    n = Nodes(old.name)
    colour = source.inputs['Base Color'] if source else None
    image = None
    if colour is not None and colour.is_linked:
        look = colour.links[0].from_node
        while look.type != 'TEX_IMAGE' and any(i.is_linked for i in look.inputs):
            look = next(i for i in look.inputs if i.is_linked).links[0].from_node
        image = look.image if look.type == 'TEX_IMAGE' else None
    cut = bool(source and (source.inputs['Alpha'].is_linked or old.name.lower().find('leaf') >= 0))
    lot = n.new('ShaderNodeObjectInfo').outputs['Random']
    if image is not None:
        seen = n.new('ShaderNodeTexImage', image=image)
        rgb, alpha = seen.outputs[0], seen.outputs[1]
    else:
        rgb, alpha = n.new('ShaderNodeRGB').outputs[0], None
        rgb.default_value = colour.default_value if colour is not None else (0.3, 0.3, 0.3, 1)
    more = n.math('SUBTRACT', lot, 0.5)
    rgb = n.new('ShaderNodeHueSaturation', {
        'Hue': n.math('ADD', hue, n.math('MULTIPLY', more, 0.035 if cut else 0.0)),
        'Saturation': colourful,
        'Value': n.math('MULTIPLY', bright, n.math('ADD', 1.0, n.math('MULTIPLY', n.math('SUBTRACT', n.math('FRACT', n.math('MULTIPLY', lot, 7.3)), 0.5), 0.5))),
        'Color': rgb,
    }).outputs[0]
    if lawn:
        # Light from the front meets the one, light from behind the other: together as much as open ground gets.
        up = n.vector('NORMALIZE', n.vector('MULTIPLY_ADD', n.new('ShaderNodeNewGeometry').outputs['Normal'], (0.35, 0.35, 0.35), (0, 0, 1)))
        front = n.new('ShaderNodeBsdfDiffuse', {'Color': rgb, 'Normal': up}).outputs[0]
        behind = n.new('ShaderNodeBsdfTranslucent', {'Color': rgb, 'Normal': n.scaled(up, -1)}).outputs[0]
        body = n.new('ShaderNodeAddShader', {0: front, 1: behind}).outputs[0]
    else:
        body = n.new('ShaderNodeBsdfDiffuse', {'Color': rgb}).outputs[0]
    if cut and alpha is not None:
        if not lawn:
            through = n.new('ShaderNodeBsdfTranslucent', {'Color': rgb}).outputs[0]
            body = n.new('ShaderNodeMixShader', {0: 0.48, 1: body, 2: through}).outputs[0]
        body = n.new('ShaderNodeMixShader', {0: n.math('GREATER_THAN', alpha, 0.42), 1: n.new('ShaderNodeBsdfTransparent').outputs[0], 2: body}).outputs[0]
    n.set(n.out.inputs['Surface'], body)
    if swaying:
        # What the wind moves: leaves and blades altogether, wood less.
        n.new('ShaderNodeOutputAOV', {'Value': n.math('GREATER_THAN', alpha, 0.42) if cut and alpha is not None else 0.4}, aov_name=SOFT)
    return n.material


def plants(folder, kinds, still=(), lawn=()):
    """
    Every kind as one object, one metre high, in a file of its own. `kinds`: name -> folder under assets/external,
    which meshes (parts of their names, parted by commas; nothing for all), hue, saturation and brightness of its colours.
    No wind moves what lies in one of the folders `still`; what lies in one of `lawn` is short grass.
    """
    with open(os.path.join(folder, 'scene.json'), encoding='utf-8') as f:
        told = json.load(f)
    scene = fresh()
    ready = []
    for name, (where, part, hue, colourful, bright) in kinds.items():
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=file_of(told, where))
        new = [o for o in bpy.data.objects if o not in before]
        # The importer adds a little ball of its own to show bones with.
        meshes = [o for o in new if o.type == 'MESH' and o.name.startswith(tuple(part.split(','))) and not o.name.startswith('Icosphere')]
        for o in meshes:
            o.modifiers.clear()
        bpy.context.view_layer.update()
        for o in meshes:
            if o.data.users > 1:
                o.data = o.data.copy()
            m = o.matrix_world.copy()
            o.parent = None
            o.data.transform(m)
            o.matrix_world = Matrix.Identity(4)
        for o in new:
            if o not in meshes:
                bpy.data.objects.remove(o)
        bpy.ops.object.select_all(action='DESELECT')
        for o in meshes:
            o.select_set(True)
        bpy.context.view_layer.objects.active = meshes[0]
        if len(meshes) > 1:
            bpy.ops.object.join()
        o = bpy.context.view_layer.objects.active
        o.name = o.data.name = name
        co = np.empty(len(o.data.vertices) * 3, np.float32)
        o.data.vertices.foreach_get('co', co)
        co = co.reshape(-1, 3)
        low, high = co[:, 2].min(), co[:, 2].max()
        # Its foot is the middle of what stands lowest: a trunk, not the shadow of its crown.
        foot = co[co[:, 2] < low + 0.04 * (high - low)]
        middle = (foot.min(0) + foot.max(0)) / 2
        co -= (middle[0], middle[1], low)
        co /= high - low
        o.data.vertices.foreach_set('co', co.ravel())
        for k, m in enumerate(o.data.materials):
            o.data.materials[k] = leaf(m, hue, colourful, bright, not where.startswith(tuple(still)), where in lawn)
        o.data.update()
        ready.append(o)
        said(name, len(o.data.polygons), 'faces', f'{high - low:.2f} high', [m.name for m in o.data.materials])
    bpy.data.libraries.write(os.path.join(folder, 'plants.blend'), set(ready), fake_user=True)
    said('written plants')


def scattered(scene, plant, spots, group):
    """Copies of a plant that share its one shape: a cloud of points, each of which draws it."""
    n = len(spots)
    mesh = bpy.data.meshes.new(f'spots-{plant.name}')
    mesh.vertices.add(n)
    mesh.vertices.foreach_set('co', spots[:, :3].ravel())
    turn = np.stack([spots[:, 5], spots[:, 6], spots[:, 3]], 1)
    mesh.attributes.new('turn', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', turn.astype(np.float32).ravel())
    mesh.attributes.new('tall', 'FLOAT', 'POINT').data.foreach_set('value', spots[:, 4].astype(np.float32))
    mesh.update()
    o = bpy.data.objects.new(f'spots-{plant.name}', mesh)
    scene.collection.objects.link(o)
    m = o.modifiers.new('grow', 'NODES')
    m.node_group = group(plant)
    return o


def growing(plant):
    g = bpy.data.node_groups.new(f'grow-{plant.name}', 'GeometryNodeTree')
    g.interface.new_socket('Geometry', in_out='INPUT', socket_type='NodeSocketGeometry')
    g.interface.new_socket('Geometry', in_out='OUTPUT', socket_type='NodeSocketGeometry')
    into, out = g.nodes.new('NodeGroupInput'), g.nodes.new('NodeGroupOutput')
    what = g.nodes.new('GeometryNodeObjectInfo')
    what.inputs['Object'].default_value = plant
    what.inputs['As Instance'].default_value = True
    turn, tall = g.nodes.new('GeometryNodeInputNamedAttribute'), g.nodes.new('GeometryNodeInputNamedAttribute')
    turn.data_type, tall.data_type = 'FLOAT_VECTOR', 'FLOAT'
    turn.inputs['Name'].default_value, tall.inputs['Name'].default_value = 'turn', 'tall'
    to = g.nodes.new('FunctionNodeEulerToRotation')
    points = g.nodes.new('GeometryNodeInstanceOnPoints')
    link = g.links.new
    link(into.outputs[0], points.inputs['Points'])
    link(what.outputs['Geometry'], points.inputs['Instance'])
    link(turn.outputs['Attribute'], to.inputs[0])
    link(to.outputs[0], points.inputs['Rotation'])
    link(tall.outputs['Attribute'], points.inputs['Scale'])
    link(points.outputs[0], out.inputs[0])
    return g


# ---------------------------------------------------------------- the scene

def as_one(place, index):
    """
    The points of a scan that lie on the same millimetre as one point: it has them once for each piece of its pictures,
    and only as one do the faces round them shade as one surface. Which of the points are left, and what every face has now.
    """
    at = np.round(place * 1000).astype(np.int64) + (1 << 20)
    _, first, which = np.unique(at[:, 0] << 42 | at[:, 1] << 21 | at[:, 2], return_index=True, return_inverse=True)
    return first, which.ravel()[index].astype(np.int32)


def net(scene, folder, told, material):
    """
    One of the scene's surfaces; `material` is a list with one for each of its pictures. `joined`: a scan's, smooth up to
    this angle; `rounder`: made finer that many times.
    """
    place = np.fromfile(os.path.join(folder, told['place']), np.float32).reshape(-1, 3)
    index = np.fromfile(os.path.join(folder, told['index']), np.uint32).astype(np.int32)
    # Which point a corner has its place in the picture from.
    spot, kept = index, slice(None)
    which = np.fromfile(os.path.join(folder, told['which']), np.uint32).astype(np.int32) if 'which' in told else np.zeros(len(index) // 3, np.int32)
    if 'joined' in told:
        kept, index = as_one(place, index)
        a, b, c = index.reshape(-1, 3).T
        whole = (a != b) & (b != c) & (a != c)
        which, whole = which[whole], np.repeat(whole, 3)
        place, index, spot = place[kept], index[whole], spot[whole]
    mesh = bpy.data.meshes.new(told['name'])
    mesh.vertices.add(len(place))
    mesh.vertices.foreach_set('co', place.ravel())
    mesh.loops.add(len(index))
    mesh.loops.foreach_set('vertex_index', index)
    mesh.polygons.add(len(index) // 3)
    mesh.polygons.foreach_set('loop_start', np.arange(0, len(index), 3, np.int32))
    if 'uv' in told:
        uv = np.fromfile(os.path.join(folder, told['uv']), np.float32).reshape(-1, 2)[spot]
        uv[:, 1] = 1 - uv[:, 1]
        mesh.uv_layers.new(name='UVMap').data.foreach_set('uv', uv.ravel())
    for name, file in told['own'].items():
        mesh.attributes.new(name, 'FLOAT', 'POINT').data.foreach_set('value', np.fromfile(os.path.join(folder, file), np.float32)[kept])
    for m in material:
        mesh.materials.append(m)
    mesh.polygons.foreach_set('material_index', which)
    mesh.update(calc_edges=True)
    mesh.shade_smooth()
    if 'joined' in told:
        mesh.validate()
        mesh.set_sharp_from_angle(angle=math.radians(told['joined']))
    o = bpy.data.objects.new(told['name'], mesh)
    scene.collection.objects.link(o)
    if 'rounder' in told:
        finer = o.modifiers.new('rounder', 'SUBSURF')
        finer.levels = finer.render_levels = told['rounder']
        finer.uv_smooth = 'NONE'
    return o


# ---------------------------------------------------------------- light

def way_to(side, up):
    """The way to a light: degrees to the right of straight ahead, and over the horizon."""
    a, e = math.radians(side), math.radians(up)
    return Vector((math.sin(a) * math.cos(e), math.cos(a) * math.cos(e), math.sin(e)))


class Lights:
    def __init__(self, scene, told):
        self.scene, self.told, self.lamps = scene, told, []

    def none(self):
        for o in self.lamps:
            bpy.data.objects.remove(o)
        self.lamps = []
        self.sky(0)

    def sky(self, strength, side=None, narrow=5.0):
        """An even sky, 1 on open ground; or the glow of one that is bright low down on one side, `narrow` or wide."""
        tree = self.scene.world.node_tree
        tree.nodes.clear()
        out, back = tree.nodes.new('ShaderNodeOutputWorld'), tree.nodes.new('ShaderNodeBackground')
        tree.links.new(back.outputs[0], out.inputs[0])
        back.inputs[0].default_value = (1, 1, 1, 1)
        back.inputs[1].default_value = strength
        if side is None or not strength:
            return
        w = Nodes.__new__(Nodes)
        w.tree = tree
        look = w.new('ShaderNodeTexCoord').outputs['Generated']
        x, y, z = w.apart(look)[0:3]
        to = way_to(side, 0)
        level = w.math('SQRT', w.math('ADD', w.math('MULTIPLY', x, x), w.math('MULTIPLY', y, y)))
        towards = w.math('DIVIDE', w.math('ADD', w.math('MULTIPLY', x, to.x), w.math('MULTIPLY', y, to.y)), w.math('MAXIMUM', level, 0.001))
        round_ = w.math('POWER', w.math('MAXIMUM', w.math('MULTIPLY_ADD', towards, 0.5, 0.5), 0.0), narrow)
        low = w.math('POWER', w.math('MAXIMUM', w.math('SUBTRACT', 1.0, w.math('MAXIMUM', z, 0.0)), 0.0), narrow)
        w.set(back.inputs[1], w.math('MULTIPLY', w.math('MULTIPLY', round_, low), strength))

    def far(self, side, up, wide):
        """A light of the sky: 1 on whatever faces it."""
        light = bpy.data.lights.new('far', 'SUN')
        light.energy, light.angle = math.pi, math.radians(wide)
        o = bpy.data.objects.new('far', light)
        self.scene.collection.objects.link(o)
        o.rotation_euler = way_to(side, up).to_track_quat('Z', 'Y').to_euler()
        self.lamps.append(o)

    def points(self, spots, size, reach, strong=None):
        """Fires: 1 on whatever faces one of them `reach` metres away; `strong`: so many times that, one number a fire."""
        for k, (x, y, z, *_) in enumerate(spots):
            light = bpy.data.lights.new('fire', 'POINT')
            light.energy, light.shadow_soft_size = 4 * math.pi ** 2 * reach ** 2 * (strong[k] if strong else 1), size
            o = bpy.data.objects.new('fire', light)
            o.location = (x, y, z)
            self.scene.collection.objects.link(o)
            self.lamps.append(o)

    def take(self, what):
        self.none()
        kind = what['kind']
        if kind == 'sky':
            self.sky(1)
        elif kind == 'glow':
            self.sky(what.get('strength', 6), what['side'], what.get('narrow', 5.0))
        elif kind == 'far':
            self.far(what['side'], what['up'], what.get('wide', 0.53))
        else:
            self.points(self.told[kind], what['size'], what['reach'], what.get('strong'))


# ---------------------------------------------------------------- looking

def eye(scene, job):
    camera = bpy.data.cameras.new('eye')
    camera.clip_start, camera.clip_end = 1, 200_000
    o = bpy.data.objects.new('eye', camera)
    o.rotation_euler = (math.radians(90), 0, 0)
    # `down`: from the eye's own place in a mirror that lies under it, half as deep.
    o.location = (0, 0, -job.get('down', 0))
    scene.collection.objects.link(o)
    scene.camera = o
    wide, high = job['wide'], job['high']
    if job['shape'] == 'flat':
        # Like a photograph: `side` to the left and right, from one rise to another.
        low, top = job['from'], job['to']
        camera.sensor_fit = 'HORIZONTAL'
        camera.sensor_width = 36
        camera.lens = 18 / job['side']
        camera.shift_y = (low + top) / 2 / (2 * job['side'])
        assert abs((top - low) / (2 * job['side']) - high / wide) < 1e-3
    else:
        camera.type = 'PANO'
        camera.panorama_type = 'CENTRAL_CYLINDRICAL'
        camera.central_cylindrical_range_u_min, camera.central_cylindrical_range_u_max = -math.pi, math.pi
        camera.central_cylindrical_range_v_min, camera.central_cylindrical_range_v_max = job['from'], job['to']
        camera.central_cylindrical_radius = 1
    scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = wide, high, 100


# A picture of more points than this is drawn in parts that overlap by so many: every pass of a whole one, the filter that
# takes out its noise and its file would lie in memory at once, and other programs want some of it too.
MOST_AT_ONCE, OVERLAP = 2_300_000, 96


def parts_of(job):
    """The parts a picture is drawn in, in points from its upper left corner; one asked for `piece` is only that."""
    wide, high = job['wide'], job['high']
    if 'piece' in job:
        return [tuple(job['piece'])]
    down = 1 if wide * high <= 2 * MOST_AT_ONCE else 2
    across = math.ceil(wide * high / down / MOST_AT_ONCE)
    half = OVERLAP // 2

    def cuts(whole, many):
        at = [round(whole * k / many) for k in range(many + 1)]
        return [(max(0, a - half), min(whole, b + half)) for a, b in zip(at, at[1:])]

    return [(x0, y0, x1, y1) for y0, y1 in cuts(high, down) for x0, x1 in cuts(wide, across)]


def only(scene, job, part):
    """The next render draws this part of the picture alone."""
    x0, y0, x1, y1 = part
    wide, high = job['wide'], job['high']
    r = scene.render
    r.use_border = r.use_crop_to_border = part != (0, 0, wide, high)
    # Half a point more, as what comes after the comma is cut off.
    r.border_min_x, r.border_max_x = (x0 + 0.5) / wide, min(1, (x1 + 0.5) / wide)
    r.border_min_y, r.border_max_y = (high - y1 + 0.5) / high, min(1, (high - y0 + 0.5) / high)


class Whole:
    """A picture put together out of its parts: they flow into each other where they overlap."""

    def __init__(self, job, channels=1, sharp=False):
        x0, y0, x1, y1 = job['piece'] if 'piece' in job else (0, 0, job['wide'], job['high'])
        self.corner, self.size, self.sharp = (x0, y0), (x1 - x0, y1 - y0), sharp
        self.sum = np.zeros((y1 - y0, x1 - x0, channels), np.float32)
        self.share = np.zeros((y1 - y0, x1 - x0, 1), np.float32)

    def add(self, part, px):
        x0, y0, x1, y1 = part[0] - self.corner[0], part[1] - self.corner[1], part[2] - self.corner[0], part[3] - self.corner[1]
        px = px.reshape(px.shape[0], px.shape[1], -1)
        assert px.shape[:2] == (y1 - y0, x1 - x0), (px.shape, part)

        def slope(a, b, whole):
            at = np.arange(b - a, dtype=np.float32) + 0.5
            left = at / OVERLAP if a > 0 else np.ones_like(at)
            right = (b - a - at) / OVERLAP if b < whole else np.ones_like(at)
            return np.clip(np.minimum(left, right), 1e-4, 1)

        w = slope(y0, y1, self.size[1])[:, None, None] * slope(x0, x1, self.size[0])[None, :, None]
        total, share = self.sum[y0:y1, x0:x1], self.share[y0:y1, x0:x1]
        if self.sharp:
            # How far a thing is cannot be mixed: the part that is surer of a point has it.
            better = w > share
            np.copyto(total, px, where=better)
            np.maximum(share, w, out=share)
        else:
            total += px * w
            share += w

    def done(self):
        out = self.sum if self.sharp else self.sum / self.share
        return out[:, :, 0] if out.shape[2] == 1 else out


def most_memory():
    """The most memory this program has held so far (gigabytes)."""
    import ctypes
    from ctypes import wintypes

    class Counters(ctypes.Structure):
        _fields_ = [('cb', wintypes.DWORD), ('faults', wintypes.DWORD)] + [(n, ctypes.c_size_t) for n in ('peak', 'now', 'a', 'b', 'c', 'd', 'file', 'peak_file')]

    if os.name != 'nt':
        return 0.0
    c = Counters()
    c.cb = ctypes.sizeof(c)
    ask = ctypes.windll.psapi.GetProcessMemoryInfo
    ask.argtypes = [wintypes.HANDLE, ctypes.c_void_p, wintypes.DWORD]
    ctypes.windll.kernel32.GetCurrentProcess.restype = wintypes.HANDLE
    ask(ctypes.windll.kernel32.GetCurrentProcess(), ctypes.byref(c), c.cb)
    return max(c.peak, c.peak_file) / 2 ** 30


def only_above(level):
    """The eye looks through whatever lies lower than this (metres); the light does not."""
    for m in bpy.data.materials:
        if not m.use_nodes:
            continue
        for out in [k for k in m.node_tree.nodes if k.type == 'OUTPUT_MATERIAL' and k.inputs['Surface'].is_linked]:
            n = Nodes.__new__(Nodes)
            n.tree = m.node_tree
            body = out.inputs['Surface'].links[0].from_socket
            low = n.math('LESS_THAN', n.apart(n.new('ShaderNodeNewGeometry').outputs['Position'])[2], level)
            seen = n.math('MULTIPLY', low, n.new('ShaderNodeLightPath').outputs['Is Camera Ray'])
            n.set(out.inputs['Surface'], n.new('ShaderNodeMixShader', {0: seen, 1: body, 2: n.new('ShaderNodeBsdfTransparent').outputs[0]}).outputs[0])


def misty(box, thick, forward):
    """All things black, and thin mist between two corners: what is seen then is the light that hangs in the air. `thick`: how much of it a metre throws off its way."""
    for m in bpy.data.materials:
        if not m.use_nodes:
            continue
        for k in m.node_tree.nodes:
            for name in ('Color', 'Base Color'):
                if k.type.startswith('BSDF') and k.type != 'BSDF_TRANSPARENT' and name in k.inputs:
                    for link in list(k.inputs[name].links):
                        m.node_tree.links.remove(link)
                    k.inputs[name].default_value = (0, 0, 0, 1)
            if k.type == 'BSDF_PRINCIPLED':
                for link in list(k.inputs['Specular IOR Level'].links):
                    m.node_tree.links.remove(link)
                k.inputs['Specular IOR Level'].default_value = 0
    low, high = Vector(box[0]), Vector(box[1])
    mesh = bpy.data.meshes.new('mist')
    corners = [(x, y, z) for x in (low.x, high.x) for y in (low.y, high.y) for z in (low.z, high.z)]
    mesh.from_pydata(corners, [], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)])
    n = Nodes('mist')
    n.set(n.out.inputs['Volume'], n.new('ShaderNodeVolumeScatter', {'Density': thick, 'Anisotropy': forward}).outputs[0])
    mesh.materials.append(n.material)
    o = bpy.data.objects.new('mist', mesh)
    bpy.context.scene.collection.objects.link(o)


def passes(oiio, file):
    """The pictures of a render by the names of their passes; the file has a part for each."""
    image = oiio.ImageInput.open(file)
    out, part = {}, 0
    while image.seek_subimage(part, 0):
        spec = image.spec()
        px = image.read_image(part, 0, 0, spec.nchannels, 'float')
        kinds = {}
        for k, name in enumerate(spec.channelnames):
            kinds.setdefault(name.split('.')[-2], []).append(k)
        for kind, channels in kinds.items():
            out[kind] = px[:, :, channels]
        part += 1
    image.close()
    return out


def view(folder, jobfile, put_together):
    """
    `put_together(scene, folder, told, job)` fills the scene; `told` is the scene's own file, `job` what is asked for. A job
    with `mist` or `mirrored` gives what is seen as it is: its things have no colours to divide it by.
    """
    import OpenImageIO as oiio

    with open(os.path.join(folder, 'scene.json'), encoding='utf-8') as f:
        told = json.load(f)
    with open(jobfile, encoding='utf-8') as f:
        job = json.load(f)
    out = job['out']
    os.makedirs(out, exist_ok=True)
    scene = fresh()
    put_together(scene, folder, told, job)
    eye(scene, job)
    if 'above' in job:
        only_above(job['above'])
    if 'mist' in job:
        misty(**job['mist'])
    c, r = scene.cycles, scene.render
    c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transmission_bounces = 4, 4, job.get('glossy', 0), 4
    c.transparent_max_bounces = 48
    # No picture larger than this many points a side: dozens of scans with four times as many fill the memory.
    if 'pictures' in job:
        r.use_simplify, c.texture_limit_render = True, str(job['pictures'])
    c.use_adaptive_sampling = False
    # What is left of the noise is taken out with the help of colours and shapes.
    c.use_denoising = job.get('calm', True)
    c.denoiser, c.denoising_input_passes, c.denoising_prefilter = 'OPENIMAGEDENOISE', 'RGB_ALBEDO_NORMAL', 'ACCURATE'
    c.denoising_use_gpu = True
    c.dicing_rate, c.max_subdivisions = job.get('dicing', 1.5), 7
    c.pixel_filter_type, c.filter_width = 'BLACKMAN_HARRIS', 1.5
    r.film_transparent = True
    r.use_persistent_data = True
    layer = bpy.context.view_layer
    layer.cycles.use_denoising = True
    layer.use_pass_diffuse_color = True
    soft = layer.aovs.add()
    soft.name, soft.type = SOFT, 'VALUE'
    i = r.image_settings
    i.media_type = 'MULTI_LAYER_IMAGE'
    i.file_format, i.color_depth, i.exr_codec = 'OPEN_EXR_MULTILAYER', '16', 'NONE'
    lights = Lights(scene, told)
    parts = parts_of(job)

    def save(whole, kind, name):
        whole.done().astype(kind).tofile(os.path.join(out, name))

    colours = []
    for n, what in enumerate(job['lights']):
        first = n == 0
        layer.use_pass_z = first
        lights.take(what)
        c.samples = what['rays']
        r.filepath = os.path.join(out, 'pass.exr')
        t = time.time()
        arrives = Whole(job)
        if first:
            paint, far, soft_ = Whole(job, 4), Whole(job, sharp=True), Whole(job)
        for k, part in enumerate(parts):
            only(scene, job, part)
            bpy.ops.render.render(write_still=True)
            got = passes(oiio, r.filepath)
            if 'mist' in job or job.get('mirrored'):
                arrives.add(part, got['Combined'][:, :, :3].mean(2))
                continue
            if first:
                if k == 0:
                    said(sorted(got))
                # Black lacquer that shines would need a light without end: a little grey is added to what is darker than `least`,
                # and as the light is what is seen divided by the colour, the two together still give what was seen.
                colour, cover = got['Diffuse Color'][:, :, :3], got['Combined'][:, :, 3:]
                colour = colour + np.maximum(0, job.get('least', 0) * cover - colour.mean(2, keepdims=True))
                paint.add(part, np.concatenate([colour, cover], 2))
                far.add(part, got['Depth'][:, :, :1])
                soft_.add(part, np.clip(got[SOFT][:, :, :1], 0, 1))
                colours.append(np.maximum(colour.sum(2), 0.004).astype(np.float32))
            # What arrives: what is seen, divided by the colour of what it falls on.
            arrives.add(part, got['Combined'][:, :, :3].sum(2) / colours[k])
        if first and 'mist' not in job and not job.get('mirrored'):
            save(paint, np.float16, 'paint.f16')
            save(far, np.float32, 'far.f32')
            save(soft_, np.float16, 'soft.f16')
            del paint, far, soft_
        light = arrives.done()
        light.astype(np.float16).tofile(os.path.join(out, f'{what["name"]}.f16'))
        said(f'{what["name"]}{" in the air" if "mist" in job else " on wet ground" if job.get("mirrored") else ""}: {time.time() - t:.1f} s, mean {float(light.mean()):.4f}, most {float(light.max()):.3f}, memory {most_memory():.1f} GB')
    os.remove(os.path.join(out, 'pass.exr'))
    said('done')
