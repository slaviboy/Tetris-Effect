"""
The half of `build-crane.ts` that Blender does: Tsuruga Castle in cherry blossom, drawn from the level's eye by its
path tracer, one light at a time.

    "<blender>" -b -Y --factory-startup -P scripts/bake_crane.py -- plants <folder>
    "<blender>" -b -Y --factory-startup -P scripts/bake_crane.py -- view <folder> <job.json>

What every painted view needs is in `bake_view.py`; here is what stands in this one.
"""
import os
import sys

import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bake_view import Nodes, growing, net, picture, plants, said, scattered, texture, view  # noqa: E402

# Name, folder under assets/external, which meshes, hue, saturation and brightness.
BLOSSOM = (0.495, 0.86, 1.28)
KINDS = {
    'cherry-1': ('sketchfab/cherry-trees-jagobo', 'Object_4,Object_6', *BLOSSOM),
    'cherry-2': ('sketchfab/cherry-trees-jagobo', 'Object_8,Object_10,Object_11', *BLOSSOM),
    'cherry-3': ('sketchfab/cherry-trees-jagobo', 'Object_13,Object_15', *BLOSSOM),
    'pine': ('sketchfab/mountain-pine', '', 0.47, 0.8, 0.62),
    'grass-1': ('sketchfab/grass-pack', 'Grass main fresh_', 0.48, 0.8, 0.75),
    'grass-2': ('sketchfab/grass-pack', 'Grass main aged.001_', 0.49, 0.85, 0.8),
    'grass-3': ('sketchfab/grass-pack', 'Grass main fresh.002_', 0.48, 0.8, 0.75),
    'brazier': ('sketchfab/medieval-brazier', '', 0.5, 0.9, 1.0),
}
STILL = ('sketchfab/medieval-brazier',)
LAWN = ('sketchfab/grass-pack',)


def scanned(n, file):
    """The colour a scan has at a point."""
    return n.new('ShaderNodeTexImage', {'Vector': n.new('ShaderNodeUVMap').outputs[0]}, image=picture(file)).outputs[0]


def tones(n, colour):
    c = n.new('ShaderNodeSeparateColor', {0: colour}).outputs
    return c[0], c[1], c[2]


def castle(told, file, near):
    """White plaster, stones, and glazed tiles that shine a little: they are what is mauve and slopes."""
    n = Nodes(f'castle {os.path.basename(file)}')
    colour = scanned(n, file)
    r, g, b = tones(n, colour)
    light = n.new('ShaderNodeRGBToBW', {0: colour}).outputs[0]
    up = n.apart(n.new('ShaderNodeNewGeometry').outputs['Normal'])[2]
    mauve = n.ramp(n.math('SUBTRACT', n.math('MULTIPLY', n.math('ADD', r, b), 0.5), g), 0.004, 0.02)
    tiles = n.math('MULTIPLY', n.math('MULTIPLY', mauve, n.math('SUBTRACT', 1.0, n.ramp(light, 0.4, 0.55))), n.ramp(up, 0.2, 0.42))
    bump = n.new('ShaderNodeBump', {'Strength': 0.5 if near else 0.3, 'Distance': 0.025, 'Height': n.math('MULTIPLY', light, n.blend(tiles, 0.4, 1.6))})
    # The plaster has the blue of the sky it was photographed under.
    white = n.ramp(light, 0.42, 0.6)
    colour = n.mix(white, colour, n.mix(0.75, colour, n.new('ShaderNodeCombineColor', {0: light, 1: n.math('MULTIPLY', light, 0.985), 2: n.math('MULTIPLY', light, 0.95)}).outputs[0]))
    # And the tiles are what they are in Aizu since 2011: glazed, of a red brown.
    colour = n.mix(tiles, colour, n.new('ShaderNodeHueSaturation', {'Hue': 0.515, 'Saturation': 1.1, 'Value': 0.8, 'Color': colour}).outputs[0])
    n.set(n.out.inputs['Surface'], n.new('ShaderNodeBsdfPrincipled', {
        'Base Color': colour, 'Normal': bump.outputs[0], 'Roughness': n.blend(tiles, 1.0, 0.34), 'Specular IOR Level': n.math('MULTIPLY', tiles, 0.62),
    }).outputs[0])
    return n.material


def stone(told, file):
    """The great wall: the scan's stones, with the grain of a rock's photograph where the eye is closer than the scanner was."""
    n = Nodes(f'stone {os.path.basename(file)}')
    at = n.new('ShaderNodeNewGeometry').outputs['Position']
    colour = scanned(n, file)
    grain = n.new('ShaderNodeRGBToBW', {0: n.picture(texture(told, 'lichen_rock', 'diffuse'), at, 1.1, True, True)}).outputs[0]
    fine = n.new('ShaderNodeRGBToBW', {0: n.picture(texture(told, 'mossy_rock', 'diffuse'), at, 0.6, True, True)}).outputs[0]
    detail = n.math('MULTIPLY', n.math('ADD', n.math('MULTIPLY', grain, 2.2), 0.45), n.math('ADD', n.math('MULTIPLY', fine, 1.6), 0.62))
    colour = n.mix(1.0, colour, n.new('ShaderNodeCombineColor', {0: detail, 1: detail, 2: detail}).outputs[0], 'MULTIPLY')
    high = n.math('ADD', n.math('MULTIPLY', n.new('ShaderNodeRGBToBW', {0: scanned(n, file)}).outputs[0], 2.0), detail)
    bump = n.new('ShaderNodeBump', {'Strength': 0.8, 'Distance': 0.03, 'Height': high})
    n.set(n.out.inputs['Surface'], n.new('ShaderNodeBsdfDiffuse', {'Color': colour, 'Normal': bump.outputs[0]}).outputs[0])
    return n.material


def petals(n, at, size, share):
    """Fallen petals: one or none to a cell of `size` metres, some of the cells empty."""
    cells = n.new('ShaderNodeTexVoronoi', {'Vector': at, 'Scale': 1 / size, 'Randomness': 1.0})
    here = n.math('SUBTRACT', 1.0, n.ramp(n.math('MULTIPLY', cells.outputs['Distance'], size), 0.007, 0.0095))
    lot = n.new('ShaderNodeSeparateColor', {0: cells.outputs['Color']}).outputs
    return n.math('MULTIPLY', here, n.math('LESS_THAN', lot[0], share)), lot[1]


def terrace(told):
    """The top of the great wall: trodden earth, moss and short grass, with the petals of a night on it."""
    n = Nodes('terrace')
    at = n.new('ShaderNodeNewGeometry').outputs['Position']
    grass = n.mix(1.0, n.picture(texture(told, 'leafy_grass', 'diffuse'), at, 1.7), (0.72, 0.78, 0.62), 'MULTIPLY')
    earth = n.mix(1.0, n.picture(texture(told, 'dry_ground_rocks', 'diffuse'), at, 1.9), (0.62, 0.56, 0.5), 'MULTIPLY')
    colour = n.mix(n.ramp(n.noise(at, 1.4, 4), 0.46, 0.58), grass, earth)
    pink, lot = petals(n, at, 0.05, n.ramp(n.noise(at, 0.9, 3), 0.36, 0.66))
    colour = n.mix(pink, colour, n.mix(lot, (0.82, 0.56, 0.6), (0.86, 0.72, 0.74)))
    bump = n.new('ShaderNodeBump', {'Strength': 0.7, 'Distance': 0.03, 'Height': n.math('ADD', n.new('ShaderNodeRGBToBW', {0: colour}).outputs[0], n.noise(at, 0.25, 5, 0.7))})
    n.set(n.out.inputs['Surface'], n.new('ShaderNodeBsdfDiffuse', {'Color': colour, 'Normal': bump.outputs[0]}).outputs[0])
    return n.material


def garden(told):
    n = Nodes('garden')
    at = n.new('ShaderNodeNewGeometry').outputs['Position']
    colour = n.mix(1.0, n.picture(texture(told, 'leafy_grass', 'diffuse'), at, 2.3), (0.66, 0.74, 0.55), 'MULTIPLY')
    # Petals lie in drifts, thin at their edges: many small patches, more of them where the wind has swept them together.
    drift = n.ramp(n.noise(at, 6, 4, 0.6), 0.36, 0.66)
    flakes = n.ramp(n.math('ADD', n.noise(at, 0.16, 4, 0.75), n.math('MULTIPLY', drift, 0.13)), 0.59, 0.68)
    colour = n.mix(n.math('MULTIPLY', flakes, 0.8), colour, (0.74, 0.5, 0.55))
    n.set(n.out.inputs['Surface'], n.new('ShaderNodeBsdfDiffuse', {'Color': colour}).outputs[0])
    return n.material


def hills(told):
    """Bare beeches, dark cedars, and above them the snow that lies until May."""
    n = Nodes('hills')
    shape = n.new('ShaderNodeNewGeometry')
    at, up = shape.outputs['Position'], n.apart(shape.outputs['Normal'])[2]
    over = n.own('over')
    wood = n.mix(n.ramp(n.noise(at, 900, 5, 0.6), 0.42, 0.58), (0.075, 0.062, 0.048), (0.022, 0.036, 0.022))
    line = n.math('ADD', over, n.math('ADD', n.math('MULTIPLY', n.math('SUBTRACT', n.noise(at, 700, 6, 0.65), 0.5), 900), n.math('MULTIPLY', n.math('SUBTRACT', up, 0.9), 700)))
    colour = n.mix(n.math('MULTIPLY', n.ramp(line, 620, 1050), 0.92), wood, (0.78, 0.8, 0.84))
    n.set(n.out.inputs['Surface'], n.new('ShaderNodeBsdfDiffuse', {'Color': colour}).outputs[0])
    return n.material


def armour(file, normals):
    """Lacquer, silk and iron."""
    n = Nodes('armour')
    way = n.new('ShaderNodeNormalMap', {'Color': n.new('ShaderNodeTexImage', {'Vector': n.new('ShaderNodeUVMap').outputs[0]}, image=picture(normals, False)).outputs[0]})
    colour = scanned(n, file)
    dark = n.math('SUBTRACT', 1.0, n.ramp(n.new('ShaderNodeRGBToBW', {0: colour}).outputs[0], 0.03, 0.2))
    n.set(n.out.inputs['Surface'], n.new('ShaderNodeBsdfPrincipled', {'Base Color': colour, 'Normal': way.outputs[0], 'Roughness': n.blend(dark, 0.55, 0.3), 'Specular IOR Level': n.blend(dark, 0.35, 0.8)}).outputs[0])
    return n.material


def put_together(scene, folder, told, job):
    made = {}
    here = job['name'] == 'near'

    def material(part, file):
        kind, near = part['material'], part.get('near', False)
        key = (kind, file, near)
        if key not in made:
            made[key] = {
                'castle': lambda: castle(told, file, near),
                'stone': lambda: stone(told, file),
                'terrace': lambda: terrace(told),
                'garden': lambda: garden(told),
                'hills': lambda: hills(told),
                'armour': lambda: armour(file, part['normals']),
            }[kind]()
        return made[key]

    for part in told['nets']:
        o = net(scene, folder, part, [material(part, file) for file in part.get('pictures', [''])])
        # The picture near by and the one behind it: the eye sees only one of them, the light all of both.
        o.visible_camera = part.get('near', False) == here
    said('walls and land')
    names = {k.split('@')[0] for k in told['grown']}
    with bpy.data.libraries.load(os.path.join(folder, 'plants.blend')) as (there, got):
        got.objects = [n for n in there.objects if n in names]
    store = bpy.data.collections.new('store')
    many = 0
    for plant in got.objects:
        store.objects.link(plant)
        for key, what in told['grown'].items():
            if key.split('@')[0] != plant.name:
                continue
            spots = np.fromfile(os.path.join(folder, what['file']), np.float32).reshape(-1, 8)
            o = scattered(scene, plant, spots, growing)
            o.visible_camera = key.endswith('@near') == here
            many += len(spots)
    said(f'{many} plants and things of {len(got.objects)} kinds')


if __name__ == '__main__':
    what, *where = sys.argv[sys.argv.index('--') + 1:]
    if what == 'plants':
        plants(where[0], KINDS, STILL, LAWN)
    else:
        view(where[0], where[1], put_together)
