"""Renders trees from Poly Haven .blend files as cards: colour with outline, and the light on them.
Used for the woods of Painted Springs; scripts/painted_springs_textures.py packs what comes out.

  blender -b -Y --factory-startup --python assets/blender/scripts/tree_cards.py -- <out dir> <blend> <object> <yaw degrees> <name> [<blend> <object> <yaw> <name> ...]

The .blend files are not kept: assets/external/polyhaven/<id>/source.json has the addresses and MD5s.
Put each with its textures/ in a folder of its own. The eight cards of the world:
  fir_tree_01_1k.blend         fir_tree_01_a_LOD1 0 ta0, fir_tree_01_a_LOD1 130 ta1, fir_tree_01_b_LOD1 30 tb0, fir_tree_01_c_LOD1 0 tc0
  fir_sapling_medium_2k.blend  fir_sapling_medium_a_LOD0 0 ma0, fir_sapling_medium_a_LOD0 95 ma1, fir_sapling_medium_b_LOD0 40 mb0, fir_sapling_medium_c_LOD0 110 mc0
"""
import math, os, sys, time
import bpy
from mathutils import Vector

args = sys.argv[sys.argv.index('--') + 1:]
out, jobs = args[0], [args[i:i + 4] for i in range(1, len(args), 4)]
W, H = 512, 1024
SUN = (116, 20)       # azimuth to the right of the view, elevation: as in the world
os.makedirs(out, exist_ok=True)

def fresh():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    s.cycles.device = 'CPU'
    s.render.threads_mode = 'FIXED'
    s.render.threads = 10
    s.cycles.use_denoising = False
    s.cycles.transparent_max_bounces = 32
    s.cycles.max_bounces = 3
    s.cycles.diffuse_bounces = 2
    s.cycles.transmission_bounces = 2
    s.render.film_transparent = True
    s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage = W, H, 100
    s.render.image_settings.file_format = 'PNG'
    s.render.image_settings.color_mode = 'RGBA'
    s.render.image_settings.color_depth = '8'
    s.render.filter_size = 1.2
    s.world = bpy.data.worlds.new('w')
    return s

def tex(tree, image, colour):
    n = tree.nodes.new('ShaderNodeTexImage'); n.image = image
    if image: image.colorspace_settings.name = 'sRGB' if colour else 'Non-Color'
    return n

def find(material, *words):
    for n in material.node_tree.nodes:
        if n.type == 'TEX_IMAGE' and n.image and any(w in n.image.filepath.lower() or w in n.image.name.lower() for w in words): return n.image
    return None

def rebuild(material, mode, keep):
    """The material as this pass needs it: its own colour as light, or white and lit."""
    diff, alpha, nor = keep
    t = material.node_tree
    for n in list(t.nodes): t.nodes.remove(n)
    o = t.nodes.new('ShaderNodeOutputMaterial')
    if mode == 'colour':
        s = t.nodes.new('ShaderNodeEmission')
        if diff: t.links.new(tex(t, diff, True).outputs['Color'], s.inputs['Color'])
    else:
        s = t.nodes.new('ShaderNodeBsdfDiffuse'); s.inputs['Color'].default_value = (0.8, 0.8, 0.8, 1)
        if nor:
            m = t.nodes.new('ShaderNodeNormalMap'); m.inputs['Strength'].default_value = 0.8
            t.links.new(tex(t, nor, False).outputs['Color'], m.inputs['Color']); t.links.new(m.outputs['Normal'], s.inputs['Normal'])
        if alpha:
            # Needles let some light through.
            thin = t.nodes.new('ShaderNodeBsdfTranslucent'); thin.inputs['Color'].default_value = (0.8, 0.8, 0.8, 1)
            mix = t.nodes.new('ShaderNodeMixShader'); mix.inputs['Fac'].default_value = 0.3
            t.links.new(s.outputs[0], mix.inputs[1]); t.links.new(thin.outputs[0], mix.inputs[2]); s = mix
    if alpha:
        clear = t.nodes.new('ShaderNodeBsdfTransparent'); mix = t.nodes.new('ShaderNodeMixShader')
        t.links.new(tex(t, alpha, False).outputs['Color'], mix.inputs['Fac'])
        t.links.new(clear.outputs[0], mix.inputs[1]); t.links.new(s.outputs[0], mix.inputs[2]); s = mix
    t.links.new(s.outputs[0], o.inputs['Surface'])

def world(s, strength):
    s.world.use_nodes = True
    b = s.world.node_tree.nodes.get('Background')
    if not b:
        b = s.world.node_tree.nodes.new('ShaderNodeBackground'); w = s.world.node_tree.nodes.new('ShaderNodeOutputWorld')
        s.world.node_tree.links.new(b.outputs[0], w.inputs[0])
    b.inputs['Color'].default_value = (1, 1, 1, 1); b.inputs['Strength'].default_value = strength

for blend, name, yaw, title in jobs:
    began = time.time()
    s = fresh()
    with bpy.data.libraries.load(blend, link=False) as (src, dst):
        dst.objects = [n for n in src.objects if n == name]
    ob = dst.objects[0]
    s.collection.objects.link(ob)
    ob.location = (0, 0, 0); ob.rotation_euler = (0, 0, math.radians(float(yaw))); ob.hide_render = False
    base = os.path.dirname(blend)
    for i in bpy.data.images:
        if i.filepath: i.filepath = os.path.join(base, 'textures', os.path.basename(i.filepath.replace('\\', '/')))
    bpy.context.view_layer.update()
    box = [ob.matrix_world @ Vector(c) for c in ob.bound_box]
    wide = 2 * max(max(abs(v.x) for v in box), 0.01); high = max(v.z for v in box)
    scale = max(high * 1.02, wide * 1.02 * H / W)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); s.collection.objects.link(cam); s.camera = cam
    cam.data.type = 'ORTHO'; cam.data.ortho_scale = scale; cam.data.clip_end = 500
    # Level, the foot of the trunk at the lower edge.
    cam.location = (0, -60, scale / 2 - 0.005 * scale); cam.rotation_euler = (math.pi / 2, 0, 0)
    lamp = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); s.collection.objects.link(lamp)
    lamp.data.angle = math.radians(2)
    kept = {m: (find(m, 'diff'), find(m, 'alpha'), find(m, 'nor')) for m in ob.data.materials if m and m.node_tree}
    print('TREE', title, name, 'high %.2f wide %.2f scale %.2f' % (high, wide, scale), [(m.name, [i.name if i else None for i in k]) for m, k in kept.items()])
    def shine(azimuth, elevation, strength):
        a, e = math.radians(azimuth), math.radians(elevation)
        towards = Vector((math.sin(a) * math.cos(e), math.cos(a) * math.cos(e), math.sin(e)))
        lamp.rotation_euler = towards.to_track_quat('Z', 'Y').to_euler(); lamp.data.energy = strength
    for mode, samples in (('colour', 24), ('sun', 48), ('sky', 48), ('below', 32)):
        for m, k in kept.items(): rebuild(m, 'colour' if mode == 'colour' else 'lit', k)
        s.cycles.samples = samples
        s.view_settings.view_transform = 'Standard' if mode == 'colour' else 'Raw'
        s.view_settings.look = 'None'
        world(s, 1.0 if mode == 'sky' else 0.0)
        if mode == 'sun': shine(*SUN, math.pi)
        elif mode == 'below': shine(180, -14, math.pi)
        else: lamp.data.energy = 0
        s.render.filepath = os.path.join(out, '%s-%s.png' % (title, mode))
        bpy.ops.render.render(write_still=True)
    print('DONE', title, round(time.time() - began, 1), 's')
