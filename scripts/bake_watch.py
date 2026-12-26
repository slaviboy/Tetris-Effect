"""
The half of `build-watch.ts` that Blender does: the Great Wall of "Ten Thousand Li" with its mountains, drawn
from the level's eye by its path tracer, one light at a time.

    "<blender>" -b -Y --factory-startup -P scripts/bake_watch.py -- plants <folder>
    "<blender>" -b -Y --factory-startup -P scripts/bake_watch.py -- view <folder> <job.json>

`plants` makes the plants and stones of `scene.json` ready once (`plants.blend`): each a single object, one
metre high, its foot at nothing, with leaves that let light through. `view` puts the scene together, looks at
it as the job says and writes what it gets as plain numbers (half floats): the colour of things with how much
of each point they cover, how far away they are, and for each light how much of it arrives, without colour.
"""
import json
import math
import os
import sys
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


def ground(told):
    """Dry grass, leaves under the trees, bare earth where people walk and rock where it is steep."""
    n = Nodes('ground')
    shape = n.new('ShaderNodeNewGeometry')
    at, facing = shape.outputs['Position'], shape.outputs['Normal']
    up = n.apart(facing)[2]
    far = n.ramp(n.vector('LENGTH', at), 60, 260)
    wood, track = n.own('wood'), n.own('track')
    patches = n.noise(at, 7)
    wide = n.noise(at, 55)
    # Turned a little and larger the second time, so that no tile is seen to repeat.
    other = n.new('ShaderNodeVectorRotate', {'Vector': at, 'Angle': 0.7}, rotation_type='Z_AXIS').outputs[0]

    def twice(name, size, share=0.5):
        """A photograph of the ground laid twice, turned and in another size, in patches of each."""
        return n.mix(n.ramp(n.noise(at, 3.3), share - 0.09, share + 0.09), n.picture(texture(told, name, 'diffuse'), at, size), n.picture(texture(told, name, 'diffuse'), other, size * 1.43))

    straw = n.mix(1.0, twice('withered_grass', 2.3), (0.80, 0.60, 0.34), 'MULTIPLY')
    earth = n.mix(1.0, twice('dry_ground_rocks', 2.6), (0.72, 0.66, 0.60), 'MULTIPLY')
    leaves = n.mix(1.0, twice('leaves_forest_ground', 2.2), (0.92, 0.70, 0.50), 'MULTIPLY')
    near = n.mix(n.ramp(n.noise(at, 5, 4), 0.42, 0.58), straw, earth)
    near = n.mix(n.ramp(n.math('ADD', wood, n.math('MULTIPLY', n.math('SUBTRACT', patches, 0.5), 2.0)), 0.30, 0.62), near, leaves)
    # The slopes seen from far: straw, rust and brown, in large patches, with the dots of single bushes.
    tone = n.mix(n.ramp(wide, 0.38, 0.62), (0.236, 0.170, 0.084), (0.182, 0.126, 0.062))
    tone = n.mix(n.math('MULTIPLY', n.ramp(wood, 0.25, 0.8), 0.85), tone, (0.120, 0.064, 0.030))
    # Scrub: close in the hollows and on the shady side, in clumps on the spurs.
    clumps = n.math('ADD', n.math('MULTIPLY', n.math('SUBTRACT', n.noise(at, 26, 4, 0.65), 0.5), 0.55), n.math('MULTIPLY', n.math('SUBTRACT', n.noise(at, 110, 3, 0.6), 0.5), 0.3))
    thick = n.math('ADD', n.math('MULTIPLY', n.math('SUBTRACT', wood, 0.14), 0.24), clumps)
    dots = n.math('ADD', n.noise(at, 5.0, 4, 0.65), thick)
    tone = n.mix(n.math('MULTIPLY', n.ramp(dots, 0.48, 0.56), 0.88), tone, n.mix(n.ramp(n.noise(at, 23), 0.42, 0.58), (0.105, 0.045, 0.020), (0.062, 0.058, 0.026)))
    # Tufts, as long as they are not smaller than a point.
    tufts = n.math('MULTIPLY', n.ramp(n.noise(at, 1.5, 3, 0.7), 0.42, 0.60), n.math('SUBTRACT', 1.0, n.ramp(n.vector('LENGTH', at), 250, 700)))
    tone = n.mix(tufts, n.mix(1.0, tone, (0.80, 0.78, 0.74), 'MULTIPLY'), n.mix(1.0, tone, (1.42, 1.36, 1.2), 'MULTIPLY'))
    colour = n.mix(far, near, tone)
    colour = n.mix(1.0, colour, n.mix(n.noise(at, 1.1, 5, 0.7), (0.62, 0.62, 0.62), (1.36, 1.34, 1.3)), 'MULTIPLY')
    rock = n.mix(1.0, n.picture(texture(told, 'aerial_rocks_02', 'diffuse'), at, 13, True, True), (1.0, 0.93, 0.88), 'MULTIPLY')
    rock = n.new('ShaderNodeHueSaturation', {'Hue': 0.48, 'Saturation': 0.6, 'Value': 1.0, 'Color': rock}).outputs[0]
    steep = n.ramp(n.math('ADD', n.math('SUBTRACT', 1.0, up), n.math('MULTIPLY', n.math('SUBTRACT', n.noise(at, 13, 5, 0.65), 0.5), 0.75)), 0.27, 0.36)
    colour = n.mix(steep, colour, rock)
    colour = n.mix(n.math('MULTIPLY', n.ramp(n.math('ADD', track, n.math('MULTIPLY', n.math('SUBTRACT', patches, 0.5), 1.4)), 0.62, 0.95), 0.6), colour, earth)
    lumps = n.math('ADD', n.noise(at, 0.7, 6, 0.7), n.math('MULTIPLY', n.noise(at, 6, 5, 0.6), 4.0))
    lumps = n.math('ADD', lumps, n.math('MULTIPLY', n.math('MULTIPLY', steep, n.new('ShaderNodeRGBToBW', {0: rock}).outputs[0]), 9.0))
    bump = n.new('ShaderNodeBump', {'Strength': 0.85, 'Distance': 0.16, 'Height': lumps})
    n.set(n.out.inputs['Surface'], n.new('ShaderNodeBsdfDiffuse', {'Color': colour, 'Normal': bump.outputs[0]}).outputs[0])
    return n.material


def stone(told, fine):
    """The Wall's rubble: a photograph of old masonry along the wall and up it, over the top along and across it."""
    n = Nodes('stone')
    shape = n.new('ShaderNodeNewGeometry')
    along, left, over = n.own('along'), n.own('left'), n.own('over')
    at = n.together(along, left, over)
    size = 3.6
    flat = n.ramp(n.math('ABSOLUTE', n.apart(shape.outputs['Normal'])[2]), 0.62, 0.8)
    # Courses of stones are never quite level.
    wave = n.math('MULTIPLY', n.math('SUBTRACT', n.noise(at, 4.0), 0.5), 0.9)
    side, above = n.together(along, n.math('ADD', over, wave)), n.together(along, left)

    def both(what, colour):
        return n.mix(flat, n.picture(texture(told, 'rock_wall_11', what), side, size, colour), n.picture(texture(told, 'rock_wall_11', what), above, size, colour))

    colour = both('diffuse', True)
    # Granite and limestone of the hill, paler than the photograph's sandstone, with rain and lichen on it.
    grey = n.new('ShaderNodeHueSaturation', {'Hue': 0.492, 'Saturation': 0.62, 'Value': 0.7, 'Color': colour}).outputs[0]
    streaks = n.noise(n.together(along, left, n.math('MULTIPLY', over, 0.18)), 0.8, 4, 0.6)
    colour = n.mix(n.math('MULTIPLY', n.ramp(streaks, 0.5, 0.7), 0.55), grey, n.mix(1.0, grey, (0.5, 0.47, 0.43), 'MULTIPLY'))
    colour = n.mix(n.math('MULTIPLY', n.ramp(n.noise(at, 2.7, 4), 0.56, 0.7), 0.4), colour, n.mix(1.0, colour, (0.72, 0.7, 0.5), 'MULTIPLY'))
    colour = n.mix(n.math('MULTIPLY', flat, 0.35), colour, (0.2, 0.15, 0.1))
    high = both('displacement', False)
    n.set(n.out.inputs['Surface'], n.new('ShaderNodeBsdfDiffuse', {'Color': colour, 'Normal': n.new('ShaderNodeBump', {'Strength': 1.0, 'Distance': 0.16, 'Height': high}).outputs[0]}).outputs[0])
    if fine:
        n.set(n.out.inputs['Displacement'], n.new('ShaderNodeDisplacement', {'Height': high, 'Midlevel': 0.45, 'Scale': 0.16}).outputs[0])
        n.material.displacement_method = 'DISPLACEMENT'
    return n.material


def way(told):
    n = Nodes('way')
    at = n.new('ShaderNodeNewGeometry').outputs['Position']
    earth = n.mix(n.noise(at, 0.9, 5, 0.7), (0.15, 0.105, 0.068), (0.33, 0.25, 0.17))
    colour = n.mix(n.ramp(n.noise(at, 1.6, 4), 0.42, 0.6), earth, n.picture(texture(told, 'withered_grass', 'diffuse'), at, 2.2))
    bump = n.new('ShaderNodeBump', {'Strength': 0.7, 'Distance': 0.1, 'Height': n.noise(at, 0.4, 6, 0.7)})
    n.set(n.out.inputs['Surface'], n.new('ShaderNodeBsdfDiffuse', {'Color': colour, 'Normal': bump.outputs[0]}).outputs[0])
    return n.material


def tower(file):
    n = Nodes('tower')
    uv = n.new('ShaderNodeUVMap').outputs[0]
    colour = n.new('ShaderNodeTexImage', {'Vector': uv}, image=picture(file)).outputs[0]
    bump = n.new('ShaderNodeBump', {'Strength': 0.35, 'Distance': 0.05, 'Height': n.new('ShaderNodeRGBToBW', {0: colour}).outputs[0]})
    n.set(n.out.inputs['Surface'], n.new('ShaderNodeBsdfDiffuse', {'Color': colour, 'Normal': bump.outputs[0]}).outputs[0])
    return n.material


# ---------------------------------------------------------------- plants and stones

# Name, folder under assets/external, which meshes (part of the name), hue, saturation and brightness of its leaves.
PLANTS = {
    # Oaks in autumn: from red over rust to gold, each kind in a tone of its own.
    **{f'red-oak-{k}': (f'sketchfab/red-oak-{k}', '', tone, 0.94, bright) for k, tone, bright in (
        (82, 0.5, 1.4), (83, 0.515, 1.5), (99, 0.532, 1.6), (38, 0.548, 1.7), (97, 0.503, 1.45), (36, 0.56, 1.75), (96, 0.51, 1.5), (111, 0.538, 1.65))},
    # Its green leaves turn gold.
    'red-oak-94': ('sketchfab/red-oak-94', '', 0.40, 1.05, 1.9),
    **{f'hoary-willow-{k}': (f'sketchfab/hoary-willow-{k}', '', 0.465, 0.85, 1.1) for k in (47, 63, 84)},
    # Another shrub in its autumn red.
    'fringe-flower-6': ('sketchfab/fringe-flower-6', '', 0.29, 0.95, 0.75),
    'young-pine': ('sketchfab/young-pine', '', 0.5, 0.9, 0.8),
    'mountain-pine': ('sketchfab/mountain-pine', '', 0.455, 0.72, 0.52),
    'dry-1': ('sketchfab/grass-pack', 'Grass main dry_', 0.45, 0.85, 1.0),
    'dry-2': ('sketchfab/grass-pack', 'Grass main dry.001_', 0.45, 0.85, 1.0),
    'dry-3': ('sketchfab/grass-pack', 'Grass main dry.002_', 0.45, 0.85, 1.0),
    'aged-1': ('sketchfab/grass-pack', 'Grass main aged_', 0.462, 0.85, 1.0),
    'aged-2': ('sketchfab/grass-pack', 'Grass main aged.001_', 0.462, 0.85, 1.0),
    'aged-3': ('sketchfab/grass-pack', 'Grass main aged.002_', 0.462, 0.85, 1.0),
    'tall-1': ('sketchfab/grass-pack', 'Grass tall high_', 0.44, 0.7, 1.1),
    'tall-2': ('sketchfab/grass-pack', 'Grass tall high.001_', 0.44, 0.7, 1.1),
    'tall-3': ('sketchfab/grass-pack', 'Grass tall high.002_', 0.44, 0.7, 1.1),
    'boulder_01': ('polyhaven/boulder_01', '', 0.5, 0.7, 1.15),
    'rock_07': ('polyhaven/rock_07', '', 0.5, 0.7, 1.15),
    'namaqualand_boulder_02': ('polyhaven/namaqualand_boulder_02', '', 0.5, 0.7, 1.1),
    'namaqualand_boulder_05': ('polyhaven/namaqualand_boulder_05', '', 0.5, 0.7, 1.1),
    # The iron baskets of the watch's fires.
    'medieval-brazier': ('sketchfab/medieval-brazier', '', 0.5, 0.9, 1.0),
}
# What no wind moves.
STILL = ('polyhaven/', 'sketchfab/medieval-brazier')


# The pass that says how much of a point is a plant.
SOFT = 'soft'


def file_of(told, folder):
    where = os.path.join(os.path.dirname(told['sketchfab']), folder)
    if folder.startswith('sketchfab'):
        return os.path.join(where, 'gltf', 'scene.gltf')
    return next(os.path.join(where, f) for f in sorted(os.listdir(where)) if f.endswith('.gltf'))


def leaf(old, hue, colourful, bright, swaying):
    """A plant's own picture on something that scatters light and, where it is a leaf, lets some of it through."""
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
    body = n.new('ShaderNodeBsdfDiffuse', {'Color': rgb}).outputs[0]
    if cut and alpha is not None:
        through = n.new('ShaderNodeBsdfTranslucent', {'Color': rgb}).outputs[0]
        body = n.new('ShaderNodeMixShader', {0: 0.48, 1: body, 2: through}).outputs[0]
        body = n.new('ShaderNodeMixShader', {0: n.math('GREATER_THAN', alpha, 0.42), 1: n.new('ShaderNodeBsdfTransparent').outputs[0], 2: body}).outputs[0]
    n.set(n.out.inputs['Surface'], body)
    if swaying:
        # What the wind moves: leaves and blades altogether, wood less.
        n.new('ShaderNodeOutputAOV', {'Value': n.math('GREATER_THAN', alpha, 0.42) if cut and alpha is not None else 0.4}, aov_name=SOFT)
    return n.material


def plants(folder):
    """Every kind as one object, one metre high, in a file of its own."""
    with open(os.path.join(folder, 'scene.json'), encoding='utf-8') as f:
        told = json.load(f)
    scene = fresh()
    ready = []
    for name, (where, part, hue, colourful, bright) in PLANTS.items():
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=file_of(told, where))
        new = [o for o in bpy.data.objects if o not in before]
        # The importer adds a little ball of its own to show bones with.
        meshes = [o for o in new if o.type == 'MESH' and o.name.startswith(part) and not o.name.startswith('Icosphere')]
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
            o.data.materials[k] = leaf(m, hue, colourful, bright, not where.startswith(STILL))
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

def net(scene, folder, told, material):
    place = np.fromfile(os.path.join(folder, told['place']), np.float32)
    index = np.fromfile(os.path.join(folder, told['index']), np.uint32).astype(np.int32)
    mesh = bpy.data.meshes.new(told['name'])
    mesh.vertices.add(len(place) // 3)
    mesh.vertices.foreach_set('co', place)
    mesh.loops.add(len(index))
    mesh.loops.foreach_set('vertex_index', index)
    mesh.polygons.add(len(index) // 3)
    mesh.polygons.foreach_set('loop_start', np.arange(0, len(index), 3, np.int32))
    if 'uv' in told:
        uv = np.fromfile(os.path.join(folder, told['uv']), np.float32).reshape(-1, 2)[index]
        uv[:, 1] = 1 - uv[:, 1]
        mesh.uv_layers.new(name='UVMap').data.foreach_set('uv', uv.ravel())
    for name, file in told['own'].items():
        mesh.attributes.new(name, 'FLOAT', 'POINT').data.foreach_set('value', np.fromfile(os.path.join(folder, file), np.float32))
    mesh.update(calc_edges=True)
    mesh.shade_smooth()
    mesh.materials.append(material)
    o = bpy.data.objects.new(told['name'], mesh)
    scene.collection.objects.link(o)
    return o


def put_together(scene, folder, told, job):
    made = {'ground': ground(told), 'way': way(told), 'stone': stone(told, False), 'fine': stone(told, True)}
    for part in told['nets']:
        kind = part['material']
        if kind == 'tower':
            made.setdefault(part['picture'], tower(part['picture']))
            kind = part['picture']
        if kind == 'stone' and part['name'].endswith('-spur') or part['name'] == 'skin-tower':
            kind = 'fine'
        o = net(scene, folder, part, made[kind])
        if kind == 'fine' and job.get('fine', True):
            m = o.modifiers.new('fine', 'SUBSURF')
            m.subdivision_type = 'SIMPLE'
            if hasattr(m, 'use_adaptive_subdivision'):
                m.use_adaptive_subdivision = True
            else:
                o.cycles.use_adaptive_subdivision = True
    said('the land and the Wall')
    with bpy.data.libraries.load(os.path.join(folder, 'plants.blend')) as (there, here):
        here.objects = [n for n in there.objects if n in told['grown']]
    store = bpy.data.collections.new('store')
    many = 0
    for plant in here.objects:
        store.objects.link(plant)
        spots = np.fromfile(os.path.join(folder, told['grown'][plant.name]['file']), np.float32).reshape(-1, 8)
        scattered(scene, plant, spots, growing)
        many += len(spots)
    said(f'{many} plants and stones of {len(here.objects)} kinds')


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

    def sky(self, strength, side=None):
        """An even sky, 1 on open ground; or the glow of one that is bright low down on one side."""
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
        round_ = w.math('POWER', w.math('MAXIMUM', w.math('MULTIPLY_ADD', towards, 0.5, 0.5), 0.0), 5.0)
        low = w.math('POWER', w.math('MAXIMUM', w.math('SUBTRACT', 1.0, w.math('MAXIMUM', z, 0.0)), 0.0), 5.0)
        w.set(back.inputs[1], w.math('MULTIPLY', w.math('MULTIPLY', round_, low), strength))

    def far(self, side, up, wide):
        """A light of the sky: 1 on whatever faces it."""
        light = bpy.data.lights.new('far', 'SUN')
        light.energy, light.angle = math.pi, math.radians(wide)
        o = bpy.data.objects.new('far', light)
        self.scene.collection.objects.link(o)
        o.rotation_euler = way_to(side, up).to_track_quat('Z', 'Y').to_euler()
        self.lamps.append(o)

    def points(self, spots, size, reach):
        """Fires: 1 on whatever faces one of them `reach` metres away."""
        for x, y, z, *_ in spots:
            light = bpy.data.lights.new('fire', 'POINT')
            light.energy, light.shadow_soft_size = 4 * math.pi ** 2 * reach ** 2, size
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
            self.sky(what.get('strength', 6), what['side'])
        elif kind == 'far':
            self.far(what['side'], what['up'], what.get('wide', 0.53))
        else:
            self.points(self.told[kind], what['size'], what['reach'])


# ---------------------------------------------------------------- looking

def eye(scene, job):
    camera = bpy.data.cameras.new('eye')
    camera.clip_start, camera.clip_end = 1, 200_000
    o = bpy.data.objects.new('eye', camera)
    o.rotation_euler = (math.radians(90), 0, 0)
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
    if 'piece' in job:
        # Only a part of the picture, in points from its upper left corner: for a look at something small.
        x0, y0, x1, y1 = job['piece']
        r = scene.render
        r.use_border = r.use_crop_to_border = True
        r.border_min_x, r.border_max_x, r.border_min_y, r.border_max_y = x0 / wide, x1 / wide, 1 - y1 / high, 1 - y0 / high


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


def view(folder, jobfile):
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
    c, r = scene.cycles, scene.render
    c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transmission_bounces = 4, 4, 0, 4
    c.transparent_max_bounces = 48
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
    for n, what in enumerate(job['lights']):
        first = n == 0
        layer.use_pass_z = first
        lights.take(what)
        c.samples = what['rays']
        r.filepath = os.path.join(out, 'pass.exr')
        t = time.time()
        bpy.ops.render.render(write_still=True)
        got = passes(oiio, r.filepath)
        if first:
            said(sorted(got))
            np.concatenate([got['Diffuse Color'][:, :, :3], got['Combined'][:, :, 3:]], 2).astype(np.float16).tofile(os.path.join(out, 'paint.f16'))
            got['Depth'][:, :, 0].astype(np.float32).tofile(os.path.join(out, 'far.f32'))
            np.clip(got[SOFT][:, :, 0], 0, 1).astype(np.float16).tofile(os.path.join(out, 'soft.f16'))
        # What arrives: what is seen, divided by the colour of what it falls on.
        light = got['Combined'][:, :, :3].sum(2) / np.maximum(got['Diffuse Color'][:, :, :3].sum(2), 0.004)
        light.astype(np.float16).tofile(os.path.join(out, f'{what["name"]}.f16'))
        said(f'{what["name"]}: {time.time() - t:.1f} s, mean {float(light.mean()):.3f}, most {float(light.max()):.2f}')
    os.remove(os.path.join(out, 'pass.exr'))
    said('done')


if __name__ == '__main__':
    what, *where = sys.argv[sys.argv.index('--') + 1:]
    {'plants': plants, 'view': view}[what](*where)
