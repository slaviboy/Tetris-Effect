"""
Flat pictures of real trees, for the thousands of them that stand far away (`treeCards.ts`).

One picture holds the colour and the outline of every tree, a second one the way its surface faces,
so that the moon and the sun of a level light the far wood as they light the near one. Made from the
full models in assets/external/sketchfab/ (download them again with scripts/fetch-sketchfab.ts,
the ids are in their source.json), in two steps:

    "<blender>" -b -Y --factory-startup -P scripts/bake_tree_cards.py -- <folder for the parts> [fir-tall,spruce,...]
    python -P scripts/bake_tree_cards.py <folder for the parts> content/shared/textures/tree-cards

The first takes about ten seconds a tree; with names it bakes only those, so two can run side by
side. The second step prints the table of sizes for `TREE_CARDS`.
"""
import json
import math
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SOURCES = os.path.join(ROOT, 'assets', 'external', 'sketchfab')
# Name, download, the meshes that make it (part of their names), turn about the upright.
TREES = [
    ('fir-tall', 'fir-trees-pack', 'Christmas tree_LOD0', 0),
    ('fir-bent', 'fir-trees-pack', 'Christmas tree_2_LOD0', 90),
    ('fir-broken', 'fir-trees-pack', 'Christmas tree_3_LOD0', 30),
    ('fir-full', 'fir-trees-pack', 'Christmas tree_6_LOD0', 0),
    ('fir-young', 'fir-trees-pack', 'Christmas tree_4_LOD0', 0),
    ('fir-small', 'fir-trees-pack', 'Christmas tree_5_LOD0', 60),
    ('spruce', 'spruce-tree', '', 0),
    ('larch', 'larch-tree', '', 0),
]
CELL = (256, 512)
FINE = 3


def bake(out, only):
    import bpy
    from mathutils import Matrix, Vector

    os.makedirs(out, exist_ok=True)
    for name, source, meshes, turn in TREES:
        if only and name not in only:
            continue
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=os.path.join(SOURCES, source, 'gltf', 'scene.gltf'))
        for o in list(bpy.data.objects):
            if o.type != 'MESH' or not o.name.startswith(meshes):
                if o.type == 'MESH':
                    bpy.data.objects.remove(o, do_unlink=True)
        bpy.context.view_layer.update()
        trees = [o for o in bpy.data.objects if o.type == 'MESH']
        spin = Matrix.Rotation(math.radians(turn), 4, 'Z')
        points = [o.matrix_world @ v.co for o in trees for v in o.data.vertices]
        # The roots of the larch reach into the ground: its foot is where the file's own zero is.
        foot = max(min(p.z for p in points), 0.0)
        trunk = [p for p in points if p.z < foot + 0.06 * (max(q.z for q in points) - foot)]
        middle = Vector((sum(p.x for p in trunk) / len(trunk), sum(p.y for p in trunk) / len(trunk), foot))
        place = spin @ Matrix.Translation(-middle)
        turned = [place @ p for p in points]
        high = max(p.z for p in turned)
        half = max(abs(p.x) for p in turned if p.z > 0) * 1.03
        half = max(half, high * 1.02 * CELL[0] / CELL[1] / 2)
        tall = half * 2 * CELL[1] / CELL[0]
        scene = bpy.context.scene
        camera = bpy.data.cameras.new('eye')
        camera.type = 'ORTHO'
        camera.ortho_scale = tall
        camera.clip_end = 500
        eye = bpy.data.objects.new('eye', camera)
        scene.collection.objects.link(eye)
        look = place.inverted() @ Matrix.Translation((0, -60, tall / 2)) @ Matrix.Rotation(math.radians(90), 4, 'X')
        eye.matrix_world = look
        scene.camera = eye
        scene.render.engine = 'CYCLES'
        scene.cycles.device = 'CPU'
        scene.cycles.samples = 12
        scene.cycles.use_denoising = False
        scene.cycles.max_bounces = 0
        scene.cycles.transparent_max_bounces = 64
        scene.render.film_transparent = True
        scene.render.resolution_x = CELL[0] * FINE
        scene.render.resolution_y = CELL[1] * FINE
        scene.render.image_settings.file_format = 'PNG'
        scene.render.image_settings.color_mode = 'RGBA'
        scene.render.image_settings.color_depth = '8'
        scene.view_settings.view_transform = 'Raw'
        scene.view_settings.look = 'None'
        for what in ('color', 'normal'):
            for m in bpy.data.materials:
                if not m.use_nodes:
                    continue
                nodes, links = m.node_tree.nodes, m.node_tree.links
                shader = next((n for n in nodes if n.type == 'BSDF_PRINCIPLED'), None)
                if shader is None:
                    continue
                goal = next(n for n in nodes if n.type == 'OUTPUT_MATERIAL')
                light = nodes.new('ShaderNodeEmission')
                if what == 'color':
                    socket = shader.inputs['Base Color']
                    if socket.is_linked:
                        # The picture's own numbers, as they are in the file.
                        picture = socket.links[0].from_node
                        while picture.type != 'TEX_IMAGE' and picture.inputs and any(i.is_linked for i in picture.inputs):
                            picture = next(i for i in picture.inputs if i.is_linked).links[0].from_node
                        if picture.type == 'TEX_IMAGE':
                            picture.image.colorspace_settings.name = 'Non-Color'
                            links.new(picture.outputs['Color'], light.inputs['Color'])
                    else:
                        light.inputs['Color'].default_value = socket.default_value
                else:
                    # The way the surface faces, as the camera sees it: right, up, towards the eye.
                    shape = nodes.new('ShaderNodeNewGeometry')
                    into = nodes.new('ShaderNodeVectorTransform')
                    into.vector_type = 'NORMAL'
                    into.convert_from = 'WORLD'
                    into.convert_to = 'CAMERA'
                    links.new(shape.outputs['Normal'], into.inputs['Vector'])
                    pack = nodes.new('ShaderNodeVectorMath')
                    pack.operation = 'MULTIPLY_ADD'
                    pack.inputs[1].default_value = (0.5, 0.5, -0.5)
                    pack.inputs[2].default_value = (0.5, 0.5, 0.5)
                    links.new(into.outputs['Vector'], pack.inputs[0])
                    links.new(pack.outputs['Vector'], light.inputs['Color'])
                alpha = shader.inputs['Alpha']
                clear = nodes.new('ShaderNodeBsdfTransparent')
                mix = nodes.new('ShaderNodeMixShader')
                if alpha.is_linked:
                    cut = nodes.new('ShaderNodeMath')
                    cut.operation = 'GREATER_THAN'
                    cut.inputs[1].default_value = 0.4
                    links.new(alpha.links[0].from_socket, cut.inputs[0])
                    links.new(cut.outputs[0], mix.inputs[0])
                else:
                    mix.inputs[0].default_value = 1
                links.new(clear.outputs[0], mix.inputs[1])
                links.new(light.outputs[0], mix.inputs[2])
                links.new(mix.outputs[0], goal.inputs['Surface'])
            scene.render.filepath = os.path.join(out, f'{name}-{what}.png')
            bpy.ops.render.render(write_still=True)
        with open(os.path.join(out, f'{name}.json'), 'w', encoding='utf-8', newline='') as f:
            json.dump({'name': name, 'wide': half * 2 / high, 'tall': tall / high, 'height': high}, f)
        print('baked', name, flush=True)


def pack(parts, target):
    import numpy as np
    from PIL import Image

    table = [json.load(open(os.path.join(parts, f'{name}.json'), encoding='utf-8')) for name, *_ in TREES]
    w, h = CELL
    color = np.zeros((h, w * len(table), 4), np.float32)
    normal = np.zeros((h, w * len(table), 3), np.float32)
    for i, tree in enumerate(table):
        read = lambda what: np.asarray(Image.open(os.path.join(parts, f"{tree['name']}-{what}.png")).convert('RGBA'), np.float32) / 255
        c, n = read('color'), read('normal')

        def small(p):
            """Averages FINE x FINE points, each as heavy as there is something in it."""
            a = p[..., 3:4]
            s = p[..., :3] * a
            box = lambda q: q.reshape(h, FINE, w, FINE, q.shape[-1]).mean((1, 3))
            weight = box(a)
            return box(s) / np.maximum(weight, 1e-4), weight

        rgb, a = small(c)
        dirs, _ = small(n)
        # The colour runs on past the outline, so that no dark edge comes in when the picture is drawn small.
        known = (a[..., 0] > 0.15).astype(np.float32)
        for picture in (rgb, dirs):
            have = known.copy()
            keep = picture * have[..., None]
            for _ in range(28):
                total, weight = np.zeros_like(keep), np.zeros_like(have)
                for dy in (-1, 0, 1):
                    for dx in (-1, 0, 1):
                        total += np.roll(keep, (dy, dx), (0, 1))
                        weight += np.roll(have, (dy, dx), (0, 1))
                grown = total / np.maximum(weight, 1)[..., None]
                fresh = (have == 0) & (weight > 0)
                keep[fresh] = grown[fresh]
                have[fresh] = 1
            middle = (picture * known[..., None]).sum((0, 1)) / max(1, known.sum())
            keep[have == 0] = middle
            picture[...] = keep
        color[:, i * w:(i + 1) * w, :3] = rgb
        color[:, i * w:(i + 1) * w, 3] = a[..., 0]
        normal[:, i * w:(i + 1) * w] = dirs
    os.makedirs(os.path.dirname(target), exist_ok=True)
    to8 = lambda p: (np.clip(p, 0, 1) * 255 + 0.5).astype(np.uint8)
    Image.fromarray(to8(color), 'RGBA').save(f'{target}.webp', quality=88, method=6, exact=True)
    Image.fromarray(to8(normal), 'RGB').save(f'{target}-normal.webp', quality=90, method=6)
    print('size', color.shape[1], 'x', h, [round(os.path.getsize(f'{target}{e}.webp') / 1024) for e in ('', '-normal')], 'KB')
    for tree in table:
        print(f"  {{ name: '{tree['name']}', wide: {tree['wide']:.3f}, tall: {tree['tall']:.3f} }},")


if '--' in sys.argv:
    own = sys.argv[sys.argv.index('--') + 1:]
    bake(own[0], own[1].split(',') if len(own) > 1 else [])
else:
    pack(sys.argv[1], sys.argv[2])
