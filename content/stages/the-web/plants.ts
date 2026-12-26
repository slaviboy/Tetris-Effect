import { Group, Matrix4, Mesh, MeshBasicNodeMaterial, Vector3, type BufferGeometry, type Object3D } from 'three/webgpu';
import { attribute, float, mix, normalWorld, normalize, positionWorld, uniform, vec4, faceDirection } from 'three/tsl';
import { asShown, floatUniform, noBloom, revealMask, scaledCount, seeded, z, type ComponentFactory } from '@prismfall/sdk';
import { f, meadowLit, meadowOf, releaseMeadow, sideOf, tick, toEye, v3, v4, type V3 } from './air';
import { dropMaterial, dropQuads } from './dew';
import { CM, THISTLE } from './place';

const schema = z.object({
  calm: z.number().min(0).max(1).default(0.5),
  /** Drops of dew on its leaves and flowers. */
  dew: z.number().int().min(0).max(4000).default(760),
  wind: z.number().min(0).max(4).default(1),
});
type Params = z.infer<typeof schema>;

const FILE = 'models/thistle.glb';

/** The colour a scan has in its corners (`scripts/build-web.ts`), as light. */
export const tint = (): V3 => v3(v3(attribute<'vec3'>('_tint', 'vec3')).pow(2.2));

/** The only mesh of a built model. */
export function meshOf(root: Object3D): Mesh {
  let found: Mesh | null = null;
  root.traverse((o) => {
    if ((o as Mesh).isMesh) found = o as Mesh;
  });
  if (!found) throw new Error('the model has no mesh');
  return found;
}

/** Places for dew on a leaf: its size and where it sits, more of them where the leaf looks up. In the file's own units. */
export function settle(geometry: BufferGeometry, to: Matrix4, count: number): { readonly at: Float32Array; readonly own: Float32Array } {
  const rnd = seeded(31);
  const [p, n] = [geometry.getAttribute('position'), geometry.getAttribute('normal')];
  const [at, own] = [new Float32Array(count * 4), new Float32Array(count * 4)];
  const [v, d] = [new Vector3(), new Vector3()];
  let k = 0;
  for (let tries = 0; k < count && tries < count * 40; tries++) {
    const i = Math.floor(rnd() * p.count);
    d.fromBufferAttribute(n, i).normalize();
    if (rnd() > 0.24 + 0.76 * Math.max(0, d.y)) continue;
    v.fromBufferAttribute(p, i).applyMatrix4(to);
    // Many small ones, a few large.
    const size = 0.011 + 0.046 * rnd() ** 4;
    v.addScaledVector(d, size * 0.55);
    at.set([v.x, v.y, v.z, size], k * 4);
    own.set([rnd(), rnd(), 0, 0], k * 4);
    k++;
  }
  return { at: at.slice(0, k * 4), own: own.slice(0, k * 4) };
}

/** The thistle that stands in the lens's focus: a scan of a real one, with dew on its thorns. */
export const thistleLayer: ComponentFactory<Params> = {
  type: 'webThistle',
  version: 1,
  description: 'A thistle in flower beside the web, sharp to its last thorn, with drops of dew on it.',
  schema,
  async create(ctx, p) {
    const g = meadowOf(ctx);
    const group = new Group();
    group.name = 'thistle';
    const presence = floatUniform(1);
    const brightness = floatUniform(1);
    const file = await ctx.assets.loadGLTF(FILE);
    const root = file.scene as never as Object3D;
    root.updateWorldMatrix(true, true);
    const source = meshOf(root);
    const material = new MeshBasicNodeMaterial();
    const at = v3(positionWorld);
    const dir = v3(normalize(toEye(at)).negate());
    const normal = v3(v3(normalWorld).mul(faceDirection));
    const lit = meadowLit(g, { albedo: tint(), normal, at, through: 0.55, soft: 0.16, gloss: 0.1 });
    material.colorNode = vec4(asShown(v3(lit.mul(brightness).mul(mix(float(p.calm), 1, sideOf(dir)))), 1.08), 1);
    material.opacityNode = f(revealMask(presence, 1400));
    material.alphaTest = 0.5;
    material.side = 2;
    material.fog = false;
    material.userData.ownNight = true;
    noBloom(material);
    const stand = new Group();
    const mesh = new Mesh(source.geometry, material);
    mesh.applyMatrix4(source.matrixWorld);
    mesh.name = 'thistle:solid';
    stand.add(mesh);
    stand.position.set(THISTLE.x, THISTLE.foot, THISTLE.z);
    stand.scale.setScalar(CM * THISTLE.size);
    group.add(stand);

    const where = uniform(new Matrix4());
    const count = scaledCount(p.dew, ctx.quality.detail, ctx.quality.particles);
    const drops = count > 0 ? settle(source.geometry, source.matrixWorld, count) : null;
    let dew: Mesh | null = null;
    if (drops) {
      for (let i = 3; i < drops.at.length; i += 4) drops.at[i]! *= CM * THISTLE.size;
      const water = dropMaterial(g, { place: (a) => v3(v4((where as unknown as { mul(v: unknown): unknown }).mul(vec4(a.xyz, 1))).xyz), presence, brightness, calm: p.calm, blur: 0.3 });
      dew = new Mesh(dropQuads(drops), water);
      dew.name = 'thistle:particles';
      dew.renderOrder = -28;
      dew.frustumCulled = false;
      group.add(dew);
    }

    return {
      object: group,
      reactive: { brightness },
      update(frame) {
        tick(ctx, g, frame);
        const t = g.time;
        const wide = 0.011 * p.wind * g.wind * (g.reduced ? 0.3 : 1);
        stand.rotation.set(wide * (Math.sin(t * 0.71 + 0.6) + 0.4 * Math.sin(t * 1.9)), THISTLE.turn, wide * (Math.sin(t * 0.53) + 0.3 * Math.sin(t * 1.47 + 2)));
        stand.updateWorldMatrix(true, true);
        where.value.copy(stand.matrixWorld);
      },
      setPresence(v) {
        presence.value = v;
        group.visible = v > 1e-3;
      },
      dispose() {
        material.dispose();
        if (dew) {
          dew.geometry.dispose();
          (dew.material as MeshBasicNodeMaterial).dispose();
        }
        ctx.assets.release(FILE);
        releaseMeadow(ctx);
      },
    };
  },
};
