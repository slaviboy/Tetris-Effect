"""
What stands beside the line of Night Train, out of three Sketchfab models (CC BY 4.0): "Utility Pole -
2048px²" by Mark Peters without its two transformers and with a second crossarm, one lamp of "Early
1900s Railroad Oil Lamps" by Mad_Lobster_Workshop on a post, and a fence post; both posts are logs of
"Old wooden hut (gameready,LODs + parts)" by LOLIPOP. Downloads: scripts/fetch-sketchfab.ts.

    "<blender>" -b -Y --factory-startup -P scripts/build_trackside.py -- <file.glb>
    node node_modules/@gltf-transform/cli/bin/cli.js optimize <file.glb> content/shared/creatures/night-trackside.glb \
        --compress meshopt --texture-compress webp --texture-size 512 --simplify false --palette false --flatten false --join false

Three things stand side by side, each on y = 0, in metres: the pole at x = 0, the lamp at x = 10 (it
looks along +z; its glass is the material "Glass"), the post at x = 20.
"""
import math
import os
import sys

import bpy
from mathutils import Matrix

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SOURCES = os.path.join(ROOT, 'assets', 'external', 'sketchfab')


def load(name, wanted):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(SOURCES, name, 'gltf', 'scene.gltf'))
    bpy.context.view_layer.update()
    kept = []
    for o in [o for o in bpy.data.objects if o not in before]:
        if o.type == 'MESH' and any(o.name.startswith(w) for w in wanted):
            world = o.matrix_world.copy()
            o.data = o.data.copy()
            o.data.transform(world)
            o.parent = None
            o.matrix_world = Matrix.Identity(4)
            kept.append(o)
        else:
            o.hide_set(True)
            o['drop'] = True
    return kept


def only(o):
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    bpy.context.view_layer.objects.active = o


def thin(o, share):
    only(o)
    m = o.modifiers.new('fewer', 'DECIMATE')
    m.ratio = share
    bpy.ops.object.modifier_apply(modifier=m.name)


def box(o):
    points = [v.co for v in o.data.vertices]
    return [min(p[i] for p in points) for i in range(3)], [max(p[i] for p in points) for i in range(3)]


def pieces(o):
    """Takes a mesh apart into its loose pieces."""
    only(o)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.remove_doubles(threshold=1e-5)
    bpy.ops.mesh.separate(type='LOOSE')
    bpy.ops.object.mode_set(mode='OBJECT')
    return list(bpy.context.selected_objects)


def join(objects, name):
    only(objects[0])
    for o in objects:
        o.select_set(True)
    bpy.ops.object.join()
    objects[0].name = name
    objects[0].data.name = name
    return objects[0]


def copy(o, to):
    c = o.copy()
    c.data = o.data.copy()
    bpy.context.scene.collection.objects.link(c)
    c.data.transform(to)
    return c


def plain(material):
    nodes = material.node_tree.nodes
    shader = next(n for n in nodes if n.type == 'BSDF_PRINCIPLED')
    for socket in shader.inputs:
        if socket.name != 'Base Color':
            for link in list(socket.links):
                material.node_tree.links.remove(link)
    shader.inputs['Metallic'].default_value = 0
    shader.inputs['Alpha'].default_value = 1


def build(target):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    things = []

    # The pole: the drums hang in front of it between 4.6 and 5.4 m, with their wires up to the crossarm.
    (pole,) = load('crossarm-pole', ['Utility'])
    thin(pole, 0.35)
    kept, arm = [], []
    for part in pieces(pole):
        lo, hi = box(part)
        post = hi[2] - lo[2] > 4
        if not post and lo[2] < 5.55:
            bpy.data.objects.remove(part, do_unlink=True)
            continue
        kept.append(part)
        if not post:
            arm.append(part)
    second = [copy(a, Matrix.Translation((0, 0, -0.75)) @ Matrix.Translation((0, 0, 5.8)) @ Matrix.Diagonal((0.82, 1, 1, 1)) @ Matrix.Translation((0, 0, -5.8))) for a in arm]
    things.append(join(kept + second, 'Pole'))

    # The hut's logs lie about its place: each is stood up on its own middle.
    logs = load('old-wooden-hut', ['Log_1_Logs', 'Log_2_Logs'])
    posts = []
    for o in logs:
        lo, hi = box(o)
        size = [hi[i] - lo[i] for i in range(3)]
        long = size.index(max(size))
        to = Matrix.Translation([-(lo[i] + hi[i]) / 2 for i in range(3)])
        stand = {0: Matrix.Rotation(math.radians(90), 4, 'Y'), 1: Matrix.Rotation(math.radians(90), 4, 'X'), 2: Matrix.Identity(4)}[long]
        o.data.transform(Matrix.Scale(1 / size[long], 4) @ stand @ to)
        posts.append(o)
        print('LOG', o.name, [round(s, 2) for s in size], flush=True)

    # The lamp with the glass bull's-eye, on a post; the glass looks towards -y here, which is +z in the game.
    lamp = load('railroad-lamps', ['Object_6', 'Object_7', 'Object_8'])
    for o in lamp:
        lo, hi = box(o)
        print('LAMP', o.name, o.material_slots[0].material.name, [round(v, 3) for v in lo], [round(v, 3) for v in hi], flush=True)
    body = [o for o in lamp if 'Glass' not in o.material_slots[0].material.name]
    glass = [o for o in lamp if 'Glass' in o.material_slots[0].material.name]
    lo, hi = box(body[0])
    middle = [(lo[i] + hi[i]) / 2 for i in range(3)]
    size = 0.82 / (hi[2] - lo[2])
    place = Matrix.Translation((10, 0, 1.55)) @ Matrix.Scale(size, 4) @ Matrix.Translation((-middle[0], -middle[1], -lo[2]))
    for o in lamp:
        o.data.transform(place)
        thin(o, 0.22 if o in body else 0.6)
    for o in glass:
        o.material_slots[0].material.name = 'Glass'
    stem = copy(posts[0], Matrix.Translation((10, 0, 0.72)) @ Matrix.Diagonal((0.62, 0.62, 1.72, 1)))
    things += [join(body, 'Lamp'), join(glass, 'LampGlass'), stem]
    stem.name = stem.data.name = 'LampPost'

    fence = copy(posts[-1], Matrix.Translation((20, 0, 0.95)) @ Matrix.Diagonal((0.8, 0.8, 2.3, 1)))
    fence.name = fence.data.name = 'Post'
    things.append(fence)

    for m in {s.material for o in things for s in o.material_slots if s.material}:
        plain(m)
    keep = set(things)
    for o in list(bpy.data.objects):
        if o not in keep:
            bpy.data.objects.remove(o, do_unlink=True)
    for o in bpy.data.objects:
        o.data.transform(o.matrix_world)
        o.matrix_world = Matrix.Identity(4)
        lo, hi = box(o)
        print('PART', o.name, len(o.data.polygons), [round(v, 2) for v in lo], [round(v, 2) for v in hi], flush=True)
    bpy.ops.export_scene.gltf(filepath=target, export_format='GLB', export_yup=True, export_apply=True, export_tangents=False)


build(os.path.abspath(sys.argv[sys.argv.index('--') + 1]))
