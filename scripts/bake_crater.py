"""
The half of `build-crater.ts` that Blender does: Crater Lake drawn from the level's eye by its path tracer, one light at
a time, and once more from the eye's image under the water, as the lake mirrors it.

    "<blender>" -b -Y --factory-startup -P scripts/bake_crater.py -- plants <folder>
    "<blender>" -b -Y --factory-startup -P scripts/bake_crater.py -- view <folder> <job.json>

What every painted view needs is in `bake_view.py`; here is what stands in this one.
"""
import os
import sys

import bpy
import numpy as np
from mathutils import Matrix

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bake_view import Nodes, growing, net, picture, plants, said, scattered, view  # noqa: E402

# Name, folder under assets/external, which meshes, hue, saturation and brightness: the dark green of hemlocks and firs.
FIR = (0.505, 0.82, 1.2)
KINDS = {
    'fir-1': ('sketchfab/fir-trees-pack', 'Christmas tree_LOD1', *FIR),
    'fir-2': ('sketchfab/fir-trees-pack', 'Christmas tree_2_LOD1', *FIR),
    'fir-3': ('sketchfab/fir-trees-pack', 'Christmas tree_3_LOD1', *FIR),
}

SLIM = 0.7


def ground(file, far):
    """What the survey's photograph shows. Far away it is all woods, darker than a photograph from above has them."""
    n = Nodes(f'ground {os.path.basename(file)}')
    look = n.new('ShaderNodeTexImage', {'Vector': n.new('ShaderNodeUVMap').outputs[0]}, image=picture(file), extension='EXTEND').outputs[0]
    if far:
        look = n.mix(1.0, look, (0.62, 0.66, 0.66), 'MULTIPLY')
    n.set(n.out.inputs['Surface'], n.new('ShaderNodeBsdfDiffuse', {'Color': look}).outputs[0])
    return n.material


def put_together(scene, folder, told, job):
    made = {}
    for part in told['nets']:
        file = part['pictures'][0]
        if file not in made:
            made[file] = ground(file, part['material'] == 'country')
        net(scene, folder, part, [made[file]])
    said('the land')
    with bpy.data.libraries.load(os.path.join(folder, 'plants.blend')) as (there, got):
        got.objects = [n for n in there.objects if n in told['grown']]
    store = bpy.data.collections.new('store')
    many = 0
    for plant in got.objects:
        store.objects.link(plant)
        # Firs of a garden are as broad as they are let; those of a mountain are spires, for the snow to slide off.
        plant.data.transform(Matrix.Diagonal((SLIM, SLIM, 1, 1)))
        what = told['grown'][plant.name]
        spots = np.fromfile(os.path.join(folder, what['file']), np.float32).reshape(-1, 8)
        scattered(scene, plant, spots, growing)
        many += len(spots)
    said(f'{many} trees of {len(got.objects)} kinds')


if __name__ == '__main__':
    what, *where = sys.argv[sys.argv.index('--') + 1:]
    if what == 'plants':
        plants(where[0], KINDS)
    else:
        view(where[0], where[1], put_together)
