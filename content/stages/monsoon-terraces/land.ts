import { BufferAttribute, BufferGeometry, Group, Mesh } from 'three/webgpu';
import { uniform } from 'three/tsl';
import { z, type ComponentFactory } from '@prismfall/sdk';
import { earthMaterial, earthSchema } from './earth';
import { landShape } from './landShape';
import { DROP_REACH, openWaters } from './placing';
import { cutStair, MESH_DETAIL } from './stair';
import { Terraces } from './terraces';
import { valley } from './valley';
import { waterMaterial, waterSchema } from './water';

const schema = z.object({ shape: landShape.prefault({}), water: waterSchema.prefault({}), earth: earthSchema.prefault({}) });
type Params = z.infer<typeof schema>;

/** Lets the browser draw a frame between two slices of building. */
const breathe = (): Promise<void> => new Promise((done) => setTimeout(done, 0));

/**
 * The land: two hillsides cut into a stair of flooded steps, and the valley between them. It gives
 * the ground its height, so that whatever is placed on it later stands on the banks and in the
 * fields. Two draw calls, the water and the earth.
 */
export const monsoonLand: ComponentFactory<Params> = {
  type: 'monsoonLand',
  version: 1,
  description: 'Flooded rice terraces cut along the contours of two hillsides: level mirrors of the sky, wet banks, a valley in mist.',
  schema,
  async create(ctx, p) {
    const v = valley(ctx);
    if (!v.look) throw new Error('monsoonLand needs the layer monsoonSky before it in the manifest');
    const land = new Terraces(p.shape);
    v.land = land;
    v.rings = p.water.rings;
    ctx.ground.provide((x, z0) => land.height(x, z0));
    v.places = openWaters(land, DROP_REACH);
    const mesh = await cutStair(land, MESH_DETAIL[ctx.quality.detail], breathe);

    const u = { mirror: uniform(1), sheen: uniform(p.water.sheen), glint: uniform(p.earth.sheen), presence: uniform(1) };
    const waterGeometry = new BufferGeometry();
    waterGeometry.setAttribute('position', new BufferAttribute(mesh.water.position, 3));
    waterGeometry.setAttribute('shore', new BufferAttribute(mesh.water.shore, 3));
    waterGeometry.setAttribute('uphill', new BufferAttribute(mesh.water.uphill, 2, true));
    waterGeometry.setIndex(new BufferAttribute(mesh.water.index, 1));
    const earthGeometry = new BufferGeometry();
    earthGeometry.setAttribute('position', new BufferAttribute(mesh.earth.position, 3));
    earthGeometry.setAttribute('face', new BufferAttribute(mesh.earth.face, 4, true));
    earthGeometry.setIndex(new BufferAttribute(mesh.earth.index, 1));

    const water = new Mesh(waterGeometry, waterMaterial(v, land, v.look, p.water, u));
    const earth = new Mesh(earthGeometry, earthMaterial(v, land, v.look, p.earth, { sheen: u.glint, presence: u.presence }));
    water.name = 'water';
    earth.name = 'banks';
    // The banks first: they hide the water behind them, whose pixels cost more.
    earth.renderOrder = -6;
    water.renderOrder = -5;
    for (const m of [water, earth]) m.frustumCulled = false;
    const group = new Group();
    group.add(earth, water);
    return {
      object: group,
      reactive: { mirror: u.mirror, sheen: u.sheen },
      setPresence(value) {
        u.presence.value = value;
      },
      dispose() {
        ctx.ground.provide(null);
        for (const m of [water, earth]) {
          m.geometry.dispose();
          m.material.dispose();
        }
      },
    };
  },
};
