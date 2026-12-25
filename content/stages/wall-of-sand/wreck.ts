import { Group, Quaternion, Vector3, type Material, type Mesh, type Object3D } from 'three/webgpu';
import { cameraPosition, exp, float, max, mix, normalize, smoothstep } from 'three/tsl';
import { bakedNoise, disposeKinds, dotCloud, floatUniform, modelCopies, modelKinds, sampleModelDots, scaledCount, z, zColor, type ComponentFactory, type ModelKind } from '@prismfall/sdk';
import { WRECK, landHeight, wreckDrift } from './relief';
import { castShade } from './shadows';
import { airOf, f, inDust, lightOn, paint, releaseAir, sideOf, tick, v3, type V3 } from './shared';

const schema = z.object({
  /** Times the light of its metal. */
  metal: z.number().min(0).default(1.05),
  /** The sand that lies on it, and how much of what faces up it covers. */
  sand: zColor.default('#d8965a'),
  dusted: z.number().min(0).max(1).default(0.5),
  /** How deep it sits in the ground (units). */
  sunk: z.number().default(0.9),
  dots: z.number().int().min(0).max(60_000).default(22_000),
});
type Params = z.infer<typeof schema>;

const FILE = '/content/shared/creatures/dc3-wreck.glb';
/** The model's length from nose to tail (its own units), and which way its nose points there (degrees, like WRECK.yaw). */
const LONG = 27.2;
const NOSE = 26;

/** The airliner that came down here long ago: a real DC-3, half in the sand, with its tail gone. */
export const wreckLayer: ComponentFactory<Params> = {
  type: 'sandstormWreck',
  version: 1,
  description: 'The wreck of an old airliner in the sand, for the size of the storm behind it.',
  schema,
  async create(ctx, p) {
    const air = airOf(ctx);
    const { u } = air;
    const group = new Group();
    const brightness = floatUniform(1);
    const gltf = await ctx.assets.loadGLTF(FILE);
    const root = gltf.scene as unknown as Object3D;
    const scale = WRECK.length / LONG;
    const yaw = ((NOSE - WRECK.yaw) * Math.PI) / 180;
    const y = landHeight(WRECK.x, WRECK.z) - wreckDrift(WRECK.x, WRECK.z) - p.sunk;

    const lit = (at: V3, normal: V3, albedo: V3): V3 => {
      const eye = v3(normalize(cameraPosition.sub(at)));
      // Sand has settled where it can lie, and blown up against the hull where it meets the ground.
      const patch = bakedNoise(v3(at.mul(0.42))).mul(0.5).add(bakedNoise(v3(at.mul(1.6))).mul(0.25));
      const lies = f(smoothstep(0.45, 0.95, normal.y.add(patch.mul(0.7))).mul(p.dusted));
      const foot = f(smoothstep(3.2, 0.6, at.y.sub(y + p.sunk).add(patch.mul(2.2))));
      const skin = v3(mix(albedo.mul(p.metal), paint(p.sand), max(lies, foot.mul(0.92))));
      const half = v3(normalize(u.light.add(eye)));
      const gloss = f(max(normal.dot(half), 0).pow(34).mul(0.55).mul(max(lies, foot).oneMinus()).mul(exp(u.dust.mul(-4))));
      let c = v3(skin.mul(lightOn(air, normal, 0.05)).add(u.color.sun.mul(gloss)));
      // The sky's light off bare metal at a slant.
      const slant = f(float(1).sub(max(normal.dot(eye), 0)).pow(4).mul(0.35));
      c = v3(c.add(u.color.upper.mul(slant).mul(max(lies, foot).oneMinus())));
      c = v3(c.mul(mix(0.6, 1, sideOf(at, 10, 20))));
      return inDust(air, v3(c.mul(brightness)), at);
    };

    const drop: (() => void)[] = [];
    const turn = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw);
    const place = (v: Vector3): Vector3 => v.multiplyScalar(scale).applyQuaternion(turn).add(new Vector3(WRECK.x, y, WRECK.z));
    if (ctx.quality.objects === 'solid') {
      const kinds: ModelKind[] = modelKinds(root, { unit: 'metre', origin: 'keep' });
      const copies = modelCopies([{ kind: kinds[0]!, places: [{ x: WRECK.x, y, z: WRECK.z, yaw, scale }] }], {
        name: 'wreck',
        twoSided: true,
        light: (c) => lit(c.at, c.normal, c.albedo) as never,
      });
      copies.object.traverse((o) => {
        const mat = (o as Mesh).material as Material | undefined;
        if (mat) mat.userData.ownNight = true;
      });
      group.add(copies.object);
      castShade(ctx, 'wreck', kinds[0]!.parts.map(({ geometry }) => ({ geometry, place })));
      drop.push(() => copies.dispose(), () => disposeKinds(kinds));
    } else {
      const m = sampleModelDots(root, scaledCount(p.dots, ctx.quality.detail, ctx.quality.particles), 3);
      const positions = new Float32Array(m.count * 3);
      const extra = new Float32Array(m.count * 4);
      const v = new Vector3();
      for (let i = 0; i < m.count; i++) {
        place(v.fromArray(m.positions, i * 3)).toArray(positions, i * 3);
        v.fromArray(m.normals, i * 3).applyQuaternion(turn).toArray(extra, i * 4);
      }
      const cloud = dotCloud({
        positions,
        sizes: 0.23,
        colors: m.colors,
        extra,
        blend: 'solid',
        name: 'wreck',
        // The far side of the hull would be seen through the gaps between the near dots.
        scale: (d, at) => smoothstep(-0.1, 0.1, d.extra.xyz.dot(normalize(cameraPosition.sub(at)))) as never,
        light: (d, at) => lit(at, v3(d.extra.xyz), d.color) as never,
      });
      (cloud.object.material as Material).userData.ownNight = true;
      group.add(cloud.object);
      drop.push(() => cloud.dispose());
    }

    return {
      object: group,
      reactive: { brightness },
      update(frame) {
        tick(ctx, air, frame);
      },
      dispose() {
        for (const d of drop) d();
        ctx.assets.release(FILE);
        releaseAir(ctx);
      },
    };
  },
};
