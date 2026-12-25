"""
The carriage of Night Train out of two Sketchfab models (CC BY 4.0): "Passenger Car(Rail)" by Lyskilde,
an old ribbed carriage that stands on bricks as a house and has a door at one end only, and "Railway
Carriage" by Wallenstain, a bogie. The carriage is cut between two windows and its door end mirrored,
so that it has doors and gangways at both ends; bricks, stairs and the signs on its walls are left
out; two bogies carry it. Downloads: scripts/fetch-sketchfab.ts (ids in their source.json).

    "<blender>" -b -Y --factory-startup -P scripts/build_carriage.py -- <file.glb>
    node node_modules/@gltf-transform/cli/bin/cli.js optimize <file.glb> content/shared/creatures/night-carriage.glb \
        --compress meshopt --texture-compress webp --texture-size 1024 --simplify false --palette false

The result runs along x with its middle in the origin and its wheels on y = 0, in metres.
"""
import math
import os
import sys

import bpy
from mathutils import Matrix, Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SOURCES = os.path.join(ROOT, 'assets', 'external', 'sketchfab')
# Where the carriage is cut (its own centimetres), and what its length is stretched by.
CUT = -338.0
STRETCH = 1.05
# How high its walls begin over the rails, and how far its bogies stand from the middle (metres).
SILL = 0.95
BOGIE_AT = 8.5
BOGIE_SIZE = 1.3


def load(name):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(SOURCES, name, 'gltf', 'scene.gltf'))
    bpy.context.view_layer.update()
    return [o for o in bpy.data.objects if o not in before and o.type == 'MESH']


def plain(material):
    """Only the colour picture is used in the game: everything else in the material goes."""
    nodes = material.node_tree.nodes
    shader = next(n for n in nodes if n.type == 'BSDF_PRINCIPLED')
    for socket in shader.inputs:
        if socket.name != 'Base Color':
            for link in list(socket.links):
                material.node_tree.links.remove(link)
    keep = {shader}
    for link in shader.inputs['Base Color'].links:
        keep.add(link.from_node)
    keep |= {n for n in nodes if n.type == 'OUTPUT_MATERIAL'}
    for n in list(nodes):
        if n not in keep:
            nodes.remove(n)
    shader.inputs['Metallic'].default_value = 0
    shader.inputs['Roughness'].default_value = 0.8


def only(o):
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    bpy.context.view_layer.objects.active = o


def freeze(o, to):
    """Writes a change of place into the mesh itself."""
    o.data = o.data.copy()
    o.data.transform(to @ o.matrix_world)
    o.parent = None
    o.matrix_world = Matrix.Identity(4)
    if to.determinant() < 0:
        o.data.flip_normals()


def thin(o, share):
    if share >= 1:
        return
    only(o)
    m = o.modifiers.new('fewer', 'DECIMATE')
    m.ratio = share
    bpy.ops.object.modifier_apply(modifier=m.name)


def build(target):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    parts = []
    for o in load('passenger-carriage'):
        if any(word in o.name for word in ('Bricks', 'Stairs', 'Marks')):
            bpy.data.objects.remove(o, do_unlink=True)
            continue
        freeze(o, Matrix.Identity(4))
        only(o)
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.mesh.bisect(plane_co=(0, CUT, 0), plane_no=(0, 1, 0), clear_inner=True, clear_outer=False)
        bpy.ops.object.mode_set(mode='OBJECT')
        thin(o, 0.5 if 'Details' in o.name else 1)
        # Along x, its middle where it was cut, in metres.
        size = Matrix.Scale(0.01, 4)
        place = Matrix.Translation((0, 0, SILL)) @ Matrix.Rotation(math.radians(-90), 4, 'Z') @ Matrix.Diagonal((1, STRETCH, 1, 1)) @ size @ Matrix.Translation((-1.2, -CUT, -61.6))
        other = o.copy()
        other.data = o.data.copy()
        bpy.context.scene.collection.objects.link(other)
        freeze(o, place)
        freeze(other, Matrix.Diagonal((-1, 1, 1, 1)) @ place)
        parts += [o, other]
    for k, o in enumerate(load('carriage-bogie')):
        thin(o, 0.28)
        # Its wheels turn about the way that is the carriage's own width.
        for side in (-1, 1):
            b = o.copy()
            b.data = o.data.copy()
            bpy.context.scene.collection.objects.link(b)
            points = [o.matrix_world @ v.co for v in o.data.vertices]
            low = min(p.z for p in points)
            freeze(b, Matrix.Translation((side * BOGIE_AT, 0, 0)) @ Matrix.Scale(BOGIE_SIZE, 4) @ Matrix.Translation((0, 0, -low)))
            b.name = f'Bogie{k}{side}'
            parts.append(b)
        bpy.data.objects.remove(o, do_unlink=True)
    # The dark frame under the floor, between the bogies.
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0))
    frame = bpy.context.active_object
    frame.name = 'Frame'
    iron = bpy.data.materials.new('Frame')
    iron.use_nodes = True
    iron.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.02, 0.02, 0.022, 1)
    frame.data.materials.append(iron)
    freeze(frame, Matrix.Translation((0, 0, 0.8)) @ Matrix.Diagonal((13.6, 2.3, 0.4, 1)))
    parts.append(frame)
    for m in {s.material for o in parts for s in o.material_slots if s.material}:
        plain(m)
    # One object for each material.
    groups = {}
    for o in parts:
        groups.setdefault(o.material_slots[0].material.name, []).append(o)
    for name, same in groups.items():
        only(same[0])
        for o in same:
            o.select_set(True)
        bpy.ops.object.join()
        same[0].name = name
    for o in list(bpy.data.objects):
        if o.type != 'MESH':
            bpy.data.objects.remove(o, do_unlink=True)
    for o in bpy.data.objects:
        points = [o.matrix_world @ v.co for v in o.data.vertices]
        print('PART', o.name, len(o.data.polygons), [round(min(p[i] for p in points), 2) for i in range(3)], [round(max(p[i] for p in points), 2) for i in range(3)], flush=True)
    bpy.ops.export_scene.gltf(filepath=target, export_format='GLB', export_yup=True, export_apply=True, export_tangents=False)


build(os.path.abspath(sys.argv[sys.argv.index('--') + 1]))
