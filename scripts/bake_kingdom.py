"""
The half of `build-kingdom.ts` that Blender does: an old gate in the rainforest, the stream that has found it and the
pool under it, drawn from the level's eye by its path tracer, one light at a time.

    "<blender>" -b -Y --factory-startup -P scripts/bake_kingdom.py -- plants <folder>
    "<blender>" -b -Y --factory-startup -P scripts/bake_kingdom.py -- view <folder> <job.json>

What every painted view needs is in `bake_view.py`; here is what stands in this one.
"""
import os
import sys

import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bake_view import Nodes, growing, net, picture, plants, said, scattered, texture, view  # noqa: E402

# Name, folder under assets/external, which meshes, hue, saturation and brightness.
PACK = 'sketchfab/tropical-plants'
VINES = 'sketchfab/hanging-plants'
POINCIANA = ','.join(f'Delonix_regia_HD_Delonix {k}' for k in ('trunk', 'twig', 'stalk', 'leaf'))
KINDS = {
    'canopy': ('sketchfab/jungle-canopy-tree', '', 0.5, 1.0, 0.95),
    'orchid-tree': ('sketchfab/orchid-tree-40', '', 0.5, 1.0, 0.85),
    'feather-tree': ('sketchfab/flame-tree-16', POINCIANA, 0.5, 1.0, 0.85),
    'royal-palm': ('sketchfab/royal-palm-5', '', 0.5, 1.0, 0.85),
    'bamboo-palm': ('sketchfab/bamboo-palm-10', '', 0.5, 1.0, 0.85),
    'palm-1': (PACK, 'SM_MZRa_Palm_B081', 0.5, 0.95, 0.9),
    'palm-2': (PACK, 'SM_MZRa_Palm_B082', 0.5, 0.95, 0.9),
    'palm-3': (PACK, 'SM_MZRa_Palm_B083', 0.5, 0.95, 0.9),
    'broad-1': (PACK, 'SM_MZRa_Banana_B091', 0.5, 0.95, 0.85),
    'broad-2': (PACK, 'SM_MZRa_Banana_B092', 0.5, 0.95, 0.85),
    'fern-1': (PACK, 'SM_MZRa_Fern_B051_', 0.5, 0.95, 0.9),
    'fern-2': (PACK, 'SM_MZRa_Fern_B052_', 0.5, 0.95, 0.9),
    'fern-3': (PACK, 'SM_MZRa_Fern_B053_', 0.5, 0.95, 0.9),
    'split-1': (PACK, 'tree.006SM_MZRa_Monstera_B071', 0.5, 0.95, 0.85),
    'split-2': (PACK, 'tree.007SM_MZRa_Monstera_B072', 0.5, 0.95, 0.85),
    'split-3': (PACK, 'tree.003SM_MZRa_Monstera_B073', 0.5, 0.95, 0.85),
    'pachira-1': ('polyhaven/pachira_aquatica_01', 'pachira_aquatica_01_bark_a,pachira_aquatica_01_leaves_a', 0.5, 0.95, 0.95),
    'pachira-2': ('polyhaven/pachira_aquatica_01', 'pachira_aquatica_01_bark_c,pachira_aquatica_01_leaves_c', 0.5, 0.95, 0.95),
    'pachira-3': ('polyhaven/pachira_aquatica_01', 'pachira_aquatica_01_bark_d,pachira_aquatica_01_leaves_d', 0.5, 0.95, 0.95),
    'round-1': ('polyhaven/calathea_orbifolia_01', 'calathea_orbifolia_01_a', 0.5, 0.95, 0.95),
    'round-2': ('polyhaven/calathea_orbifolia_01', 'calathea_orbifolia_01_b', 0.5, 0.95, 0.95),
    'sword-1': ('polyhaven/anthurium_botany_01', 'anthurium_botany_01_a', 0.5, 0.95, 0.9),
    'sword-2': ('polyhaven/anthurium_botany_01', 'anthurium_botany_01_b', 0.5, 0.95, 0.9),
    'sword-3': ('polyhaven/anthurium_botany_01', 'anthurium_botany_01_c', 0.5, 0.95, 0.9),
    'bank-fern-1': ('polyhaven/fern_02', 'fern_02_b', 0.5, 0.95, 0.9),
    'bank-fern-2': ('polyhaven/fern_02', 'fern_02_c', 0.5, 0.95, 0.9),
    'hanging-1': (VINES, 'Hanging_plant_side_3_no_flowers_LOD0', 0.5, 0.95, 0.85),
    'hanging-2': (VINES, 'Hanging_plant_side_4_no_flowers_LOD0', 0.5, 0.95, 0.85),
    'hanging-3': (VINES, 'Hanging_plant_top_3_no_flowers_LOD0', 0.5, 0.95, 0.85),
    'mossy-1': ('polyhaven/rock_moss_set_01', 'rock_moss_set_01_rock01', 0.5, 0.9, 0.8),
    'mossy-2': ('polyhaven/rock_moss_set_01', 'rock_moss_set_01_rock02', 0.5, 0.9, 0.8),
    'mossy-3': ('polyhaven/rock_moss_set_01', 'rock_moss_set_01_rock03', 0.5, 0.9, 0.8),
    'mossy-4': ('polyhaven/rock_moss_set_01', 'rock_moss_set_01_rock04', 0.5, 0.9, 0.8),
    'mossy-5': ('polyhaven/rock_moss_set_01', 'rock_moss_set_01_rock05', 0.5, 0.9, 0.8),
}
STILL = ('polyhaven/rock_moss_set_01',)


def scanned(n, file):
    """The colour a scan has at a point."""
    return n.new('ShaderNodeTexImage', {'Vector': n.new('ShaderNodeUVMap').outputs[0]}, image=picture(file)).outputs[0]


def grey(n, colour):
    return n.new('ShaderNodeRGBToBW', {0: colour}).outputs[0]


def ruin(told, file, tint, moss, near, even, stream):
    """Old stone as it was scanned, and what a rainforest does to it: moss where rain stays, black algae where it runs down, and wet stone along the water. `stream`: where a stream runs down over it, and how wide."""
    n = Nodes(f'ruin {os.path.basename(file)}')
    shape = n.new('ShaderNodeNewGeometry')
    at, up = shape.outputs['Position'], n.apart(shape.outputs['Normal'])[2]
    level = n.math('SUBTRACT', n.apart(at)[2], told['water'])
    colour = n.mix(1.0, scanned(n, file), tint, 'MULTIPLY')
    light = grey(n, scanned(n, file))
    # What the scan has of the light it was taken in goes out of it.
    if even:
        colour = n.mix(1.0, colour, n.together(n.own('even'), n.own('even'), n.own('even')), 'MULTIPLY')
    # Rain runs down in streaks: narrow across, long from top to bottom.
    x, y, z = n.apart(at)[0:3]
    streak = n.noise(n.together(x, y, n.math('MULTIPLY', z, 0.16)), 0.55, 5, 0.6)
    black = n.math('MULTIPLY', n.ramp(streak, 0.5, 0.64), n.math('SUBTRACT', 1.0, n.ramp(up, 0.35, 0.7)))
    colour = n.mix(n.math('MULTIPLY', black, 0.55), colour, n.mix(1.0, colour, (0.34, 0.36, 0.32), 'MULTIPLY'))
    lie = n.math('ADD', n.math('MULTIPLY', n.ramp(up, 0.12, 0.85), 0.24), n.noise(at, 0.8, 5, 0.65))
    green = n.math('MULTIPLY', n.ramp(lie, 0.62, 0.74), moss)
    fine = n.new('ShaderNodeHueSaturation', {'Hue': 0.5, 'Saturation': 1.05, 'Value': 0.62, 'Color': n.picture(texture(told, 'mossy_rock', 'diffuse'), at, 1.3, True, True)}).outputs[0]
    colour = n.mix(green, colour, n.mix(0.5, fine, (0.045, 0.075, 0.018)))
    wet = n.math('SUBTRACT', 1.0, n.ramp(n.math('ADD', level, n.math('MULTIPLY', n.noise(at, 0.6, 3), 0.5)), 0.32, 0.62))
    if stream:
        side = n.math('ADD', n.math('ABSOLUTE', n.math('SUBTRACT', x, stream[0])), n.math('MULTIPLY', n.noise(at, 0.7, 4), 1.4))
        wet = n.math('MAXIMUM', wet, n.math('SUBTRACT', 1.0, n.ramp(side, stream[1] + 0.2, stream[1] + 1.1)))
    colour = n.mix(wet, colour, n.mix(1.0, colour, (0.46, 0.5, 0.42), 'MULTIPLY'))
    bump = n.new('ShaderNodeBump', {'Strength': 0.55, 'Distance': 0.03, 'Height': n.math('ADD', n.math('MULTIPLY', light, 1.4), n.math('MULTIPLY', green, n.noise(at, 0.05, 3)))})
    n.set(n.out.inputs['Surface'], n.new('ShaderNodeBsdfPrincipled', {'Base Color': colour, 'Normal': bump.outputs[0], 'Roughness': n.blend(wet, 0.9, 0.35), 'Specular IOR Level': n.blend(wet, 0.1, 0.5)}).outputs[0])
    return n.material


def wood(told, file, tint):
    """Roots and trunks: as they were scanned, with moss on what looks up."""
    n = Nodes(f'wood {os.path.basename(file)}')
    shape = n.new('ShaderNodeNewGeometry')
    at, up = shape.outputs['Position'], n.apart(shape.outputs['Normal'])[2]
    colour = n.mix(1.0, scanned(n, file), tint, 'MULTIPLY')
    green = n.ramp(n.math('ADD', n.math('MULTIPLY', n.ramp(up, 0.2, 0.9), 0.2), n.noise(at, 0.7, 5, 0.65)), 0.64, 0.76)
    colour = n.mix(n.math('MULTIPLY', green, 0.75), colour, (0.05, 0.085, 0.02))
    bump = n.new('ShaderNodeBump', {'Strength': 0.5, 'Distance': 0.03, 'Height': grey(n, scanned(n, file))})
    n.set(n.out.inputs['Surface'], n.new('ShaderNodeBsdfDiffuse', {'Color': colour, 'Normal': bump.outputs[0]}).outputs[0])
    return n.material


def land(told):
    """The floor of the forest and, under the water, the pale stone the pool has laid down: `deep` metres under it."""
    n = Nodes('land')
    at = n.new('ShaderNodeNewGeometry').outputs['Position']
    deep = n.own('deep')
    # Fallen leaves, bare earth where water has run, moss.
    litter = n.mix(1.0, n.picture(texture(told, 'forest_leaves_03', 'diffuse'), at, 2.3, True, True), (1.3, 1.24, 1.05), 'MULTIPLY')
    earth = n.mix(1.0, n.picture(texture(told, 'mud_forest', 'diffuse'), at, 2.0, True, True), (1.25, 1.2, 1.05), 'MULTIPLY')
    floor = n.mix(n.ramp(n.noise(at, 1.3, 5, 0.6), 0.52, 0.64), litter, earth)
    fine = n.new('ShaderNodeHueSaturation', {'Hue': 0.5, 'Saturation': 1.05, 'Value': 0.75, 'Color': n.picture(texture(told, 'mossy_rock', 'diffuse'), at, 1.3, True, True)}).outputs[0]
    floor = n.mix(n.math('MULTIPLY', n.ramp(n.noise(at, 0.7, 5, 0.65), 0.56, 0.7), 0.8), floor, n.mix(0.5, fine, (0.045, 0.08, 0.02)))
    # Along the water it is wet.
    damp = n.math('SUBTRACT', 1.0, n.ramp(n.math('ADD', n.math('MULTIPLY', deep, -1.0), n.math('MULTIPLY', n.noise(at, 0.5, 4), 0.4)), 0.22, 0.6))
    floor = n.mix(damp, floor, n.mix(1.0, floor, (0.5, 0.52, 0.5), 'MULTIPLY'))
    # The bed: limestone with drifts of sand, dark leaves in its hollows, algae along the shore.
    stone = n.mix(1.0, n.picture(texture(told, 'worn_rock_natural_01', 'diffuse'), at, 2.4), (1.15, 1.36, 1.5), 'MULTIPLY')
    sand = n.mix(1.0, n.picture(texture(told, 'gravelly_sand', 'diffuse'), at, 1.4), (1.15, 1.34, 1.46), 'MULTIPLY')
    bed = n.mix(n.ramp(n.noise(at, 1.9, 5, 0.6), 0.42, 0.58), stone, sand)
    leaves = n.math('MULTIPLY', n.ramp(n.noise(at, 0.55, 6, 0.75), 0.63, 0.8), 0.5)
    bed = n.mix(leaves, bed, n.mix(1.0, n.picture(texture(told, 'forest_leaves_03', 'diffuse'), at, 2.3), (1.1, 1.0, 0.7), 'MULTIPLY'))
    algae = n.math('MULTIPLY', n.math('SUBTRACT', 1.0, n.ramp(deep, 0.1, 1.1)), n.ramp(n.noise(at, 0.7, 4), 0.4, 0.62))
    bed = n.mix(n.math('MULTIPLY', algae, 0.7), bed, (0.12, 0.15, 0.05))
    under = n.ramp(n.math('ADD', deep, n.math('MULTIPLY', n.math('SUBTRACT', n.noise(at, 0.5, 4), 0.5), 0.3)), -0.12, 0.05)
    colour = n.mix(under, floor, bed)
    lie = n.math('MULTIPLY', n.picture(texture(told, 'forest_leaves_03', 'displacement'), at, 2.3, False, True), n.math('SUBTRACT', 1.0, under))
    high = n.math('ADD', n.math('ADD', grey(n, colour), n.noise(at, 0.22, 5, 0.7)), n.math('MULTIPLY', lie, 0.7))
    bump = n.new('ShaderNodeBump', {'Strength': 0.8, 'Distance': 0.06, 'Height': high})
    body = n.new('ShaderNodeBsdfDiffuse', {'Color': colour, 'Normal': bump.outputs[0]}).outputs[0]
    # An eye that is under the land sees it from below only in a mirror's picture, and is not meant to.
    under = n.math('MULTIPLY', n.new('ShaderNodeNewGeometry').outputs['Backfacing'], n.new('ShaderNodeLightPath').outputs['Is Camera Ray'])
    n.set(n.out.inputs['Surface'], n.new('ShaderNodeMixShader', {0: under, 1: body, 2: n.new('ShaderNodeBsdfTransparent').outputs[0]}).outputs[0])
    return n.material


def put_together(scene, folder, told, job):
    made = {}
    # Which picture this is: what stands near by belongs to one, everything else to the other, and all of it to the mirror's.
    which = job['name']

    def shows(near):
        return which == 'mirror' or near == (which == 'near')

    def material(part, file):
        key = (part['material'], file, tuple(part.get('tint', ())), part.get('moss'), part.get('near', False), part.get('even', False), tuple(part.get('stream', ())))
        if key not in made:
            made[key] = {
                'ruin': lambda: ruin(told, file, tuple(part['tint']), part['moss'], part.get('near', False), part.get('even', False), part.get('stream')),
                'wood': lambda: wood(told, file, tuple(part['tint'])),
                'land': lambda: land(told),
            }[part['material']]()
        return made[key]

    for part in told['nets']:
        o = net(scene, folder, part, [material(part, file) for file in part.get('pictures', [''])])
        # The picture near by and the one behind it: the eye sees only one of them, the light all of both.
        near = part.get('near', False)
        o.visible_camera = shows(near)
        # The land is there twice where the viewer hangs over it: sawn off under the water, and as it is for the picture near by.
        if part['name'] == 'bank':
            o.hide_render = which == 'far'
        # What stands near by ends where it goes into the ground: there the ground behind it shows.
        if which == 'near' and part['name'] == 'land':
            o.visible_camera = o.is_holdout = True
    said('ruins and land')
    names = {k.split('@')[0] for k in told['grown']}
    with bpy.data.libraries.load(os.path.join(folder, 'plants.blend')) as (there, got):
        got.objects = [n for n in there.objects if n in names]
    missing = names - {o.name for o in got.objects}
    if missing:
        raise KeyError(f'plants that are not ready: {sorted(missing)}')
    store = bpy.data.collections.new('store')
    many = 0
    for plant in got.objects:
        store.objects.link(plant)
        for key, what in told['grown'].items():
            if key.split('@')[0] != plant.name:
                continue
            spots = np.fromfile(os.path.join(folder, what['file']), np.float32).reshape(-1, 8)
            o = scattered(scene, plant, spots, growing)
            o.visible_camera = shows(key.endswith('@near'))
            many += len(spots)
    said(f'{many} plants and things of {len(got.objects)} kinds')


if __name__ == '__main__':
    what, *where = sys.argv[sys.argv.index('--') + 1:]
    if what == 'plants':
        plants(where[0], KINDS, STILL)
    else:
        view(where[0], where[1], put_together)
