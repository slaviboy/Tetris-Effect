"""
The half of `build-skyline.ts` that Blender does: a bombed city seen from high up, drawn from the level's eye by its path
tracer, one light at a time.

    "<blender>" -b -Y --factory-startup -P scripts/bake_skyline.py -- plants <folder>
    "<blender>" -b -Y --factory-startup -P scripts/bake_skyline.py -- look <folder> <picture.png> <ruin>...
    "<blender>" -b -Y --factory-startup -P scripts/bake_skyline.py -- view <folder> <job.json>
    "<blender>" -b -Y --factory-startup -P scripts/bake_skyline.py -- deck <job.json>

What every painted view needs is in `bake_view.py`; here is what stands in this one.
"""
import json
import math
import os
import sys

import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bake_view import Lights, Nodes, eye, fresh, growing, net, passes, picture, plants, said, scattered, texture, view  # noqa: E402

# Name, folder under assets/external, which meshes, hue, saturation and brightness.
KINDS = {
    'frames-5': ('sketchfab/city-ruins', 'ruim.005', 0.5, 0.7, 0.8),
    'frames-6': ('sketchfab/city-ruins', 'ruim.006', 0.5, 0.7, 0.8),
    'frames-7': ('sketchfab/city-ruins', 'ruim.007', 0.5, 0.7, 0.8),
    'frames-8': ('sketchfab/city-ruins', 'ruim.008', 0.5, 0.7, 0.8),
    'frames-9': ('sketchfab/city-ruins', 'ruim.009', 0.5, 0.7, 0.8),
    'tower-1': ('sketchfab/post-apocalyptic-buildings', 'Building #1 ', 0.5, 0.6, 0.6),
    'tower-2': ('sketchfab/post-apocalyptic-buildings', 'Building #2 ', 0.5, 0.6, 0.6),
    'tower-3': ('sketchfab/post-apocalyptic-buildings', 'Building #3 ', 0.5, 0.6, 0.6),
    'tower-4': ('sketchfab/post-apocalyptic-buildings', 'Building #4 ', 0.5, 0.6, 0.6),
    'tower-5': ('sketchfab/post-apocalyptic-buildings', 'Building #5 ', 0.5, 0.6, 0.6),
    'tower-6': ('sketchfab/post-apocalyptic-buildings', 'Building #6 ', 0.5, 0.6, 0.6),
    'tree-1': ('sketchfab/dead-oak-12m', '', 0.5, 0.3, 0.3),
    'tree-2': ('sketchfab/dead-oak-9m', '', 0.5, 0.3, 0.3),
    'tree-3': ('sketchfab/dead-poplar-snag', '', 0.5, 0.3, 0.3),
    'lamp': ('polyhaven/street_lamp_01', '', 0.5, 0.6, 0.6),
}
STILL = ('sketchfab', 'polyhaven')


def scanned(n, file):
    """The colour a scan has at a point."""
    return n.new('ShaderNodeTexImage', {'Vector': n.new('ShaderNodeUVMap').outputs[0]}, image=picture(file)).outputs[0]


def grey(n, colour):
    return n.new('ShaderNodeRGBToBW', {0: colour}).outputs[0]


def charred(n, seen, tones):
    """What grew there has burnt: whatever is green in the scan."""
    green = n.math('MULTIPLY', n.math('MULTIPLY', n.ramp(tones[0], 0.15, 0.19), n.math('SUBTRACT', 1.0, n.ramp(tones[0], 0.42, 0.5))), n.ramp(tones[1], 0.22, 0.38))
    return n.mix(green, seen, (0.018, 0.015, 0.012))


def ruin(told, file, part):
    """
    A building as it was scanned, burnt out: its dark panes are holes, soot runs up its walls, and what was sprayed on it
    is gone. `panes`: how dark a wall has to be to be a window; `eaves`: how high its walls are (metres).
    """
    n = Nodes(f'ruin {os.path.basename(file)}')
    shape = n.new('ShaderNodeNewGeometry')
    at, up = shape.outputs['Position'], n.apart(shape.outputs['Normal'])[2]
    over = n.own('over')
    seen = scanned(n, file)
    light = grey(n, seen)
    tones = n.new('ShaderNodeSeparateColor', {0: seen}, mode='HSV').outputs
    if 'colourful' in part:
        seen = n.new('ShaderNodeHueSaturation', {'Hue': 0.5, 'Saturation': part['colourful'], 'Value': part.get('bright', 1), 'Color': seen}).outputs[0]
    seen = charred(n, seen, tones)
    wall = n.math('SUBTRACT', 1.0, n.ramp(n.math('ABSOLUTE', up), 0.35, 0.6))
    # Paint out of cans: whiter or more colourful than any old wall.
    paint = n.math('MAXIMUM', n.ramp(light, *part.get('white', (0.5, 0.62))), n.math('MULTIPLY', n.ramp(tones[1], 0.55, 0.7), n.ramp(light, 0.05, 0.1)))
    plain = n.mix(1.0, n.noise(at, 1.7, 5, 0.6), tuple(part.get('tint', (0.34, 0.28, 0.21))), 'MULTIPLY')
    colour = n.mix(paint, seen, plain)
    # An old roof, and a flat one: dark, whatever was written on it.
    roof = n.math('MULTIPLY', n.ramp(up, 0.3, 0.5), n.ramp(over, part['eaves'] - 1, part['eaves']))
    dull = n.new('ShaderNodeHueSaturation', {'Hue': 0.5, 'Saturation': 0.55, 'Value': n.math('DIVIDE', 0.06, n.math('MAXIMUM', light, 0.06)), 'Color': seen}).outputs[0]
    colour = n.mix(roof, colour, dull)
    # Soot: streaks that run up, thicker towards the top, and patches where it burnt longest.
    x, y, z = n.apart(at)[0:3]
    streak = n.noise(n.together(x, y, n.math('MULTIPLY', z, 0.14)), 0.9, 5, 0.65)
    patch = n.noise(at, 7, 4, 0.6)
    black = n.ramp(n.math('ADD', n.math('MULTIPLY', streak, 0.6), n.math('ADD', n.math('MULTIPLY', patch, 0.55), n.math('MULTIPLY', n.math('DIVIDE', over, part['eaves']), 0.14))), 0.58, 0.74)
    colour = n.mix(n.math('MULTIPLY', black, 0.8), colour, n.mix(1.0, colour, (0.13, 0.125, 0.12), 'MULTIPLY'))
    bump = n.new('ShaderNodeBump', {'Strength': 0.5, 'Distance': 0.04, 'Height': n.math('ADD', light, n.math('MULTIPLY', n.noise(at, 0.12, 4, 0.7), 0.3))})
    body = n.new('ShaderNodeBsdfDiffuse', {'Color': colour, 'Normal': bump.outputs[0]}).outputs[0]
    if part.get('panes'):
        dark = n.math('SUBTRACT', 1.0, n.ramp(light, part['panes'] * 0.7, part['panes']))
        pane = n.math('MULTIPLY', n.math('MULTIPLY', wall, dark), n.math('MULTIPLY', n.ramp(over, 1.0, 1.8), n.math('SUBTRACT', 1.0, n.ramp(over, part['eaves'] - 0.6, part['eaves']))))
        body = n.new('ShaderNodeMixShader', {0: n.math('GREATER_THAN', pane, 0.5), 1: body, 2: n.new('ShaderNodeBsdfTransparent').outputs[0]}).outputs[0]
    n.set(n.out.inputs['Surface'], body)
    return n.material


def stuff(told, file, part):
    """Wrecks and heaps as they were scanned, sooty."""
    n = Nodes(f'stuff {os.path.basename(file)}')
    at = n.new('ShaderNodeNewGeometry').outputs['Position']
    seen = scanned(n, file)
    colour = n.new('ShaderNodeHueSaturation', {'Hue': 0.5, 'Saturation': part.get('colourful', 0.7), 'Value': part.get('bright', 0.7), 'Color': seen}).outputs[0]
    colour = charred(n, colour, n.new('ShaderNodeSeparateColor', {0: seen}, mode='HSV').outputs)
    black = n.ramp(n.noise(at, 0.8, 5, 0.65), 0.45, 0.62)
    colour = n.mix(n.math('MULTIPLY', black, 0.6), colour, n.mix(1.0, colour, (0.2, 0.19, 0.18), 'MULTIPLY'))
    n.set(n.out.inputs['Surface'], n.new('ShaderNodeBsdfDiffuse', {'Color': colour}).outputs[0])
    return n.material


# The boulevard: degrees to the right of straight ahead, as in `build-skyline.ts`.
WAY = math.radians(2.5)


def road(n, told, at):
    """
    The asphalt: old and patched, torn by cracks, with holes down to its gravel, two pairs of rails, and what is left of the
    lines on it. Gives back its colour, how high it lies, and where its steel is.
    """
    x, y = n.apart(at)[0:2]
    off = n.math('SUBTRACT', n.math('MULTIPLY', x, math.cos(WAY)), n.math('MULTIPLY', y, math.sin(WAY)))
    far = n.math('ADD', n.math('MULTIPLY', x, math.sin(WAY)), n.math('MULTIPLY', y, math.cos(WAY)))
    turned = n.together(n.math('ADD', n.math('MULTIPLY', x, 0.8), n.math('MULTIPLY', y, 0.6)), n.math('SUBTRACT', n.math('MULTIPLY', y, 0.8), n.math('MULTIPLY', x, 0.6)), 0.0)
    asphalt = texture(told, 'asphalt_04', 'diffuse')
    colour = n.mix(n.ramp(n.noise(at, 6, 3), 0.44, 0.56), n.picture(asphalt, at, 5.3), n.picture(asphalt, turned, 3.9))
    colour = n.mix(1.0, colour, (0.34, 0.335, 0.34), 'MULTIPLY')
    # Patches from better years, each of its own grey.
    bent = n.vector('ADD', at, n.scaled(n.new('ShaderNodeTexNoise', {'Vector': at, 'Scale': 0.9, 'Detail': 4}).outputs[1], 0.9))
    flat = n.together(off, far, 0.0)
    patch = n.new('ShaderNodeTexVoronoi', {'Vector': n.vector('MULTIPLY', flat, (0.16, 0.07, 0)), 'Scale': 1.0}, distance='CHEBYCHEV').outputs['Color']
    colour = n.mix(1.0, colour, n.mix(n.apart(patch)[0], (0.66, 0.66, 0.67), (1.3, 1.28, 1.24)), 'MULTIPLY')

    def cracks(size, wide):
        edge = n.new('ShaderNodeTexVoronoi', {'Vector': n.vector('MULTIPLY', bent, (1, 1, 0)), 'Scale': 1 / size}, feature='DISTANCE_TO_EDGE').outputs['Distance']
        return n.math('SUBTRACT', 1.0, n.ramp(n.math('MULTIPLY', edge, size), wide * 0.35, wide))

    def rifts(size, wide, seed):
        """Long cracks that wander and end somewhere: where a slow noise passes through its middle."""
        slow = n.noise(n.vector('ADD', bent, (seed, -seed, 0)), size, 7, 0.56)
        return n.math('SUBTRACT', 1.0, n.ramp(n.math('ABSOLUTE', n.math('SUBTRACT', slow, 0.5)), wide * 0.4, wide))

    worn = n.noise(at, 13, 5, 0.62)
    crack = n.math('MAXIMUM', n.math('MULTIPLY', rifts(8.0, 0.0042, 3.0), n.ramp(n.noise(at, 17, 3), 0.43, 0.52)), n.math('MULTIPLY', rifts(3.4, 0.006, 11.0), n.ramp(worn, 0.5, 0.58)))
    crack = n.math('MAXIMUM', crack, n.math('MULTIPLY', n.math('MULTIPLY', cracks(0.62, 0.034), 0.7), n.ramp(worn, 0.585, 0.65)))
    # Lines: one down the middle of each half, a long one at the kerb, and a crossing where the square begins.
    half = n.math('ABSOLUTE', off)

    def line(where, wide):
        return n.math('LESS_THAN', n.math('ABSOLUTE', n.math('SUBTRACT', half, where)), wide)

    dash = n.math('LESS_THAN', n.math('FRACT', n.math('DIVIDE', far, 9.0)), 0.36)
    zebra = n.math('MULTIPLY', n.math('LESS_THAN', n.math('ABSOLUTE', n.math('SUBTRACT', far, 99.0)), 2.1), n.math('MULTIPLY', n.math('LESS_THAN', n.math('FRACT', n.math('DIVIDE', off, 1.3)), 0.5), n.math('LESS_THAN', half, 13.0)))
    marks = n.math('MAXIMUM', n.math('MULTIPLY', line(8.1, 0.1), dash), n.math('MAXIMUM', line(12.9, 0.08), line(3.9, 0.08)))
    marks = n.math('MAXIMUM', n.math('MULTIPLY', marks, n.math('GREATER_THAN', far, 102.5)), zebra)
    marks = n.math('MULTIPLY', n.math('MULTIPLY', marks, n.math('SUBTRACT', 1.0, n.ramp(n.noise(at, 0.55, 6, 0.72), 0.42, 0.56))), n.math('SUBTRACT', 1.0, n.math('MULTIPLY', n.ramp(n.noise(at, 6.5, 4, 0.6), 0.44, 0.6), 0.85)))
    colour = n.mix(n.math('MULTIPLY', marks, 0.62), colour, (0.5, 0.49, 0.46))
    # Grit and dust, thickest along the kerbs; brick dust in some places; then holes, and cracks through it all.
    drift = n.math('ADD', n.noise(at, 4.5, 6, 0.68), n.math('MULTIPLY', n.ramp(half, 9.0, 16.0), 0.09))
    grit = n.mix(1.0, n.picture(texture(told, 'rubble', 'diffuse'), turned, 3.1), (0.5, 0.48, 0.45), 'MULTIPLY')
    colour = n.mix(n.math('MULTIPLY', n.ramp(drift, 0.53, 0.66), 0.85), colour, grit)
    colour = n.mix(n.math('MULTIPLY', n.ramp(n.noise(at, 9, 6, 0.7), 0.54, 0.74), 0.4), colour, n.mix(1.0, n.picture(texture(told, 'brick_gravel', 'diffuse'), at, 2.6), (0.44, 0.41, 0.4), 'MULTIPLY'))
    hole = n.ramp(n.noise(at, 3.1, 4, 0.55), 0.645, 0.68)
    colour = n.mix(hole, colour, n.mix(1.0, n.picture(texture(told, 'rubble', 'diffuse'), turned, 2.3), (0.26, 0.25, 0.24), 'MULTIPLY'))
    colour = n.mix(n.math('MULTIPLY', crack, 0.85), colour, (0.012, 0.011, 0.01))
    rails = n.math('LESS_THAN', n.math('ABSOLUTE', n.math('SUBTRACT', n.math('ABSOLUTE', n.math('SUBTRACT', half, 1.75)), 0.72)), 0.05)
    beds = n.math('LESS_THAN', n.math('ABSOLUTE', n.math('SUBTRACT', n.math('ABSOLUTE', n.math('SUBTRACT', half, 1.75)), 0.72)), 0.12)
    shown = n.math('SUBTRACT', 1.0, n.ramp(drift, 0.52, 0.63))
    rails, beds = n.math('MULTIPLY', rails, shown), n.math('MULTIPLY', beds, shown)
    colour = n.mix(beds, colour, (0.014, 0.012, 0.011))
    colour = n.mix(rails, colour, (0.17, 0.15, 0.135))
    high = n.math('SUBTRACT', n.math('SUBTRACT', n.math('MULTIPLY', grey(n, colour), 0.6), n.math('MULTIPLY', crack, 0.5)), n.math('MULTIPLY', hole, 0.8))
    return colour, high, rails


def street(told):
    """Rubble, crushed brick, and where the ground is `even` the broken road, all of it dry."""
    n = Nodes('street')
    at = n.new('ShaderNodeNewGeometry').outputs['Position']
    even = n.own('even')
    rubble = n.picture(texture(told, 'rubble', 'diffuse'), at, 4.0)
    debris = n.picture(texture(told, 'concrete_debris', 'diffuse'), at, 3.3)
    bricks = n.picture(texture(told, 'brick_gravel', 'diffuse'), at, 2.6)
    waste = n.mix(n.ramp(n.noise(at, 9, 4, 0.6), 0.47, 0.56), n.mix(n.ramp(n.noise(at, 5, 4, 0.6), 0.46, 0.54), rubble, debris), n.mix(1.0, bricks, (0.72, 0.72, 0.72), 'MULTIPLY'))
    waste = n.new('ShaderNodeHueSaturation', {'Hue': 0.5, 'Saturation': 0.55, 'Value': 0.8, 'Color': waste}).outputs[0]
    # What lies low in it is dark: from so far away that is what tells broken stone from sand.
    waste = n.mix(1.0, waste, n.scaled(waste, 2.1), 'MULTIPLY')
    asphalt, high, _ = road(n, told, at)
    colour = n.mix(even, waste, asphalt)
    # Mud at the bottom of a crater, and soot where something burned.
    colour = n.mix(n.own('pit'), colour, n.mix(1.0, n.picture(texture(told, 'rubble', 'diffuse'), at, 5.0), (0.2, 0.175, 0.15), 'MULTIPLY'))
    burnt = n.ramp(n.noise(at, 16, 5, 0.6), 0.5, 0.68)
    colour = n.mix(n.math('MULTIPLY', burnt, 0.7), colour, n.mix(1.0, colour, (0.28, 0.27, 0.26), 'MULTIPLY'))
    bump = n.new('ShaderNodeBump', {'Strength': 0.8, 'Distance': 0.06, 'Height': n.math('ADD', n.blend(even, grey(n, waste), high), n.math('MULTIPLY', n.noise(at, 0.2, 4, 0.7), 0.35))})
    n.set(n.out.inputs['Surface'], n.new('ShaderNodeBsdfDiffuse', {'Color': colour, 'Normal': bump.outputs[0]}).outputs[0])
    return n.material


def wet_street(told):
    """The same ground after hours of rain, and nothing of it but what it mirrors: water lies still, a wet road is a dull mirror, rubble hardly one."""
    n = Nodes('wet street')
    at = n.new('ShaderNodeNewGeometry').outputs['Position']
    even, wet = n.own('even'), n.own('wet')
    _, high, rails = road(n, told, at)
    grain = n.math('ADD', high, n.math('MULTIPLY', n.noise(at, 0.3, 4, 0.7), 0.4))
    bump = n.new('ShaderNodeBump', {'Strength': n.blend(wet, 0.3, 0.0), 'Distance': 0.03, 'Height': grain}).outputs[0]
    share = n.math('MULTIPLY', n.new('ShaderNodeFresnel', {'IOR': 1.36, 'Normal': bump}).outputs[0], n.blend(wet, n.blend(even, 0.45, n.blend(rails, 1.1, 1.7)), 1.0))
    shine = n.new('ShaderNodeBsdfAnisotropic', {'Color': (1, 1, 1, 1), 'Roughness': n.blend(wet, n.blend(even, 0.46, n.blend(rails, 0.2, 0.12)), 0.05), 'Normal': bump}).outputs[0]
    dark = n.new('ShaderNodeBsdfDiffuse', {'Color': (0, 0, 0, 1)}).outputs[0]
    n.set(n.out.inputs['Surface'], n.new('ShaderNodeMixShader', {0: n.math('MINIMUM', share, 1.0), 1: dark, 2: shine}).outputs[0])
    return n.material


def onto(material):
    """A material's nodes, and what it is made of so far."""
    n = Nodes.__new__(Nodes)
    n.tree = material.node_tree
    out = next(k for k in n.tree.nodes if k.type == 'OUTPUT_MATERIAL' and k.inputs['Surface'].is_linked)
    return n, out.inputs['Surface'], out.inputs['Surface'].links[0].from_socket


def unseen(material):
    """Black to the eye itself, and as it is to whatever mirrors it."""
    n, into, body = onto(material)
    n.set(into, n.new('ShaderNodeMixShader', {0: n.new('ShaderNodeLightPath').outputs['Is Camera Ray'], 1: body, 2: n.new('ShaderNodeBsdfDiffuse', {'Color': (0, 0, 0, 1)}).outputs[0]}).outputs[0])


def torn(material):
    """A tower after a blast: its top broken off unevenly, and holes as large as rooms; another one at every place."""
    n, into, body = onto(material)
    at = n.new('ShaderNodeNewGeometry').outputs['Position']
    x, y = n.apart(at)[0:2]
    high = n.apart(n.new('ShaderNodeTexCoord').outputs['Object'])[2]
    edge = n.math('MULTIPLY_ADD', n.noise(n.together(x, y, 0.0), 34, 5, 0.62), 2.6, -0.5)
    gone = n.math('GREATER_THAN', high, edge)
    hole = n.math('GREATER_THAN', n.noise(at, 15, 4, 0.62), 0.63)
    n.set(into, n.new('ShaderNodeMixShader', {0: n.math('MAXIMUM', gone, hole), 1: body, 2: n.new('ShaderNodeBsdfTransparent').outputs[0]}).outputs[0])



def still_water():
    """Water that has filled a crater: nothing of it but what it mirrors. Its ripples are the level's own."""
    n = Nodes('still water')
    shine = n.new('ShaderNodeBsdfAnisotropic', {'Color': (1, 1, 1, 1), 'Roughness': 0.03}).outputs[0]
    dark = n.new('ShaderNodeBsdfDiffuse', {'Color': (0, 0, 0, 1)}).outputs[0]
    n.set(n.out.inputs['Surface'], n.new('ShaderNodeMixShader', {0: n.new('ShaderNodeFresnel', {'IOR': 1.36}).outputs[0], 1: dark, 2: shine}).outputs[0])
    return n.material


MADE = {'water': lambda told, file, part: still_water(), 'ruin': ruin, 'stuff': stuff, 'street': lambda told, file, part: street(told), 'wet': lambda told, file, part: wet_street(told)}


def put_together(scene, folder, told, job):
    made = {}

    def material(part, file):
        kind = 'wet' if job.get('mirrored') and part['material'] == 'street' else part['material']
        key = (kind, file, part.get('of', ''))
        if key not in made:
            made[key] = MADE[kind](told, file, part)
        return made[key]

    store = bpy.data.collections.new('store')
    wanted = job.get('only')
    many = 0
    for part in told['nets']:
        if wanted and part['name'] not in wanted:
            continue
        # Dry craters hold none.
        if part['material'] == 'water' and not job.get('mirrored'):
            continue
        o = net(scene, folder, part, [material(part, file) for file in part.get('pictures', [''])])
        # A building that stands in several places is one shape.
        if wanted or part['name'] in told['grown']:
            for c in o.users_collection:
                c.objects.unlink(o)
            store.objects.link(o)
            if not wanted:
                spots = np.fromfile(os.path.join(folder, told['grown'][part['name']]['file']), np.float32).reshape(-1, 8)
                scattered(scene, o, spots, growing)
                many += len(spots)
    said('walls and land')
    if wanted:
        return store
    names = {k.split('@')[0] for k in told['grown'] if k in KINDS}
    with bpy.data.libraries.load(os.path.join(folder, 'plants.blend')) as (there, got):
        got.objects = [n for n in there.objects if n in names]
    for plant in got.objects:
        store.objects.link(plant)
        spots = np.fromfile(os.path.join(folder, told['grown'][plant.name]['file']), np.float32).reshape(-1, 8)
        scattered(scene, plant, spots, growing)
        many += len(spots)
        for m in plant.data.materials:
            if plant.name.startswith('tower-'):
                torn(m)
    if job.get('mirrored'):
        ground = {m for (kind, _, _), m in made.items() if kind in ('wet', 'water')}
        for m in {m for o in store.objects for m in o.data.materials} - ground:
            unseen(m)
    said(f'{many} ruins, heaps and things')
    return store


def look(folder, file, names):
    """Each ruin from eight sides in a low sun, for the eye: the first picture from the side that looks at the viewer."""
    with open(os.path.join(folder, 'scene.json'), encoding='utf-8') as f:
        told = json.load(f)
    scene = fresh()
    store = put_together(scene, folder, told, {'only': names})
    camera = bpy.data.cameras.new('eye')
    camera.lens = 50
    eye = bpy.data.objects.new('eye', camera)
    scene.collection.objects.link(eye)
    scene.camera = eye
    lights = Lights(scene, told)
    lights.far(-50, 24, 1)
    lights.sky(0.5)
    wide, high = 480, 340
    r = scene.render
    r.resolution_x, r.resolution_y, r.resolution_percentage = wide, high, 100
    scene.cycles.samples, scene.cycles.use_denoising = 24, True
    scene.cycles.denoiser, scene.cycles.denoising_use_gpu = 'OPENIMAGEDENOISE', True
    scene.view_settings.view_transform = 'Standard'
    r.image_settings.file_format = 'PNG'
    rows = []
    for name in names:
        o = store.objects[name]
        scene.collection.objects.link(o)
        box = np.array([tuple(c) for c in o.bound_box])
        low, top = box.min(0), box.max(0)
        said(name, 'metres', (top - low).round(1), 'from', low.round(1))
        size = float(np.linalg.norm((top - low)[:2]))
        middle = (low + top) / 2
        row = []
        for k in range(8):
            a = math.radians(k * 45)
            far = max(size, float(top[2]) * 1.6) * 1.35
            eye.location = (middle[0] + math.sin(a) * far, middle[1] - math.cos(a) * far, middle[2] + 0.3 * far)
            way = np.array(middle) - np.array(eye.location)
            eye.rotation_euler = (math.atan2(float(np.hypot(way[0], way[1])), -float(way[2])), 0, math.atan2(-float(way[0]), float(way[1])))
            r.filepath = os.path.join(folder, 'look.png')
            bpy.ops.render.render(write_still=True)
            image = bpy.data.images.load(r.filepath, check_existing=False)
            px = np.empty(wide * high * 4, np.float32)
            image.pixels.foreach_get(px)
            bpy.data.images.remove(image)
            row.append(px.reshape(high, wide, 4))
        scene.collection.objects.unlink(o)
        rows.append(np.concatenate([np.concatenate(row[:4], 1), np.concatenate(row[4:], 1)][::-1], 0))
        said(name)
    whole = np.concatenate(rows[::-1], 0)
    out = bpy.data.images.new('sheet', whole.shape[1], whole.shape[0])
    out.pixels.foreach_set(whole.ravel())
    out.filepath_raw, out.file_format = file, 'PNG'
    out.save()
    os.remove(os.path.join(folder, 'look.png'))


def cloud(told):
    """A deck of cloud, in hundreds of metres: heaps that hang down from it and bulge, thinner at its upper edge."""
    n = Nodes('cloud')
    at = n.new('ShaderNodeNewGeometry').outputs['Position']
    x, y, z = n.apart(at)[0:3]
    high = n.math('DIVIDE', n.math('SUBTRACT', z, told['low']), told['thick'])
    where = n.together(n.math('DIVIDE', x, told['drawn']), y, n.math('MULTIPLY', z, 1.7))
    # Large fields of it with lanes between them, heaps in the fields, and the heaps' own.
    heaps = n.math('ADD', n.noise(where, told['size'], 9, told['rough']), n.math('MULTIPLY', n.math('SUBTRACT', n.noise(where, told['size'] * 4.5, 2, 0.5), 0.5), 0.55))
    edge = n.math('ADD', told['free'], n.math('ADD', n.math('MULTIPLY', n.math('SUBTRACT', 1.0, n.ramp(high, 0.0, 0.55)), 0.3), n.math('MULTIPLY', n.ramp(high, 0.62, 1.0), 0.2)))
    dense = n.math('MULTIPLY', n.ramp(n.math('SUBTRACT', heaps, edge), 0.0, 0.07), told['dense'])
    n.set(n.out.inputs['Volume'], n.new('ShaderNodeVolumeScatter', {'Color': (1, 1, 1, 1), 'Density': dense, 'Anisotropy': 0.35}).outputs[0])
    return n.material


def deck(jobfile):
    """A deck of cloud from below, one light at a time: what each sends to the eye, and how much of what is behind is hidden."""
    import OpenImageIO as oiio

    with open(jobfile, encoding='utf-8') as f:
        job = json.load(f)
    out, told = job['out'], job['deck']
    scene = fresh()
    eye(scene, {**job, 'shape': 'flat'})
    mesh = bpy.data.meshes.new('deck')
    wide = told['far'] * 1.3
    spots = [(x, y, z) for x in (-wide, wide) for y in (told['near'], told['far']) for z in (told['low'], told['low'] + told['thick'])]
    mesh.from_pydata(spots, [], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)])
    mesh.materials.append(cloud(told))
    scene.collection.objects.link(bpy.data.objects.new('deck', mesh))
    c, r = scene.cycles, scene.render
    c.max_bounces, c.volume_bounces, c.transparent_max_bounces = 12, 12, 16
    c.use_adaptive_sampling, c.use_denoising = False, True
    c.denoiser, c.denoising_use_gpu, c.denoising_input_passes = 'OPENIMAGEDENOISE', True, 'RGB'
    r.film_transparent, r.use_persistent_data = True, True
    i = r.image_settings
    i.media_type = 'MULTI_LAYER_IMAGE'
    i.file_format, i.color_depth, i.exr_codec = 'OPEN_EXR_MULTILAYER', '16', 'NONE'
    lights = Lights(scene, {})
    r.filepath = os.path.join(out, 'pass.exr')
    for k, what in enumerate(job['lights']):
        if what['kind'] in ('above', 'below'):
            lights.none()
            tree = scene.world.node_tree
            back = next(n for n in tree.nodes if n.type == 'BACKGROUND')
            w = Nodes.__new__(Nodes)
            w.tree = tree
            up = w.apart(w.new('ShaderNodeTexCoord').outputs['Generated'])[2]
            w.set(back.inputs[1], w.ramp(up if what['kind'] == 'above' else w.math('MULTIPLY', up, -1.0), 0.02, 0.35))
        elif what['kind'] == 'points':
            lights.none()
            lights.points(what['at'], what['size'], what['reach'], what.get('strong'))
        else:
            lights.take(what)
        c.samples = what['rays']
        bpy.ops.render.render(write_still=True)
        seen = passes(oiio, r.filepath)['Combined']
        if k == 0:
            np.clip(seen[:, :, 3], 0, 1).astype(np.float16).tofile(os.path.join(out, 'cover.f16'))
        light = seen[:, :, :3].mean(2)
        light.astype(np.float16).tofile(os.path.join(out, f'{what["name"]}.f16'))
        said(f'{what["name"]} on the clouds: mean {float(light.mean()):.4f}, most {float(light.max()):.3f}, covered {float(seen[:, :, 3].mean()):.2f}')
    os.remove(r.filepath)


if __name__ == '__main__':
    what, *where = sys.argv[sys.argv.index('--') + 1:]
    if what == 'plants':
        plants(where[0], KINDS, STILL)
    elif what == 'look':
        look(where[0], where[1], where[2:])
    elif what == 'deck':
        deck(where[0])
    else:
        view(where[0], where[1], put_together)
