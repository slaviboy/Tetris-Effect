import { Group, InstancedBufferAttribute, NormalBlending, Sprite, SpriteNodeMaterial, Vector4 } from 'three/webgpu';
import { abs, dot, float, instancedBufferAttribute, max, min, mix, mrt, pow, smoothstep, sqrt, uniform, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { asShown, bakedNoise, floatUniform, seeded, z, type ComponentFactory } from '@prismfall/sdk';
import { burning, f, forgeOf, outOfHall, releaseForge, tick, v2, v3, v4, type V3 } from './air';
import { FIRES, METRE } from './place';

const schema = z.object({
  /** How high a tongue of flame stands while the fire burns as usual (metres), and how high it can get. */
  high: z.number().min(0).max(3).default(0.62),
  most: z.number().min(0).max(5).default(2.1),
  /** Tongues at every door. */
  tongues: z.number().int().min(1).max(4).default(2),
});
type Params = z.infer<typeof schema>;

/** The low doors in the furnace's front, out of which its fire licks: how far along the hall, how far out and how high over the floor. */
export const MOUTHS = [
  { z: 1.62, x: 4.62, y: 1.06 },
  { z: 1.12, x: 4.6, y: 1.05 },
  { z: 0.46, x: 4.6, y: 1.06 },
  { z: -0.02, x: 4.62, y: 1.02 },
  { z: -0.45, x: 4.62, y: 1.02 },
  { z: -1.3, x: 4.62, y: 1 },
  { z: -2.05, x: 4.62, y: 1 },
  { z: -2.75, x: 4.62, y: 1 },
] as const;
/** Which of the four fires burns behind a door: the nearest. */
export const fireBehind = (z1: number): number => FIRES.map((p) => Math.abs(p[2] - z1)).reduce((best, d, i, all) => (d < all[best]! ? i : best), 0);

/** The light of a flame by how hot it is there (0 its dark red edge .. 1 its core). No brighter than this: the picture's tone curve pales what is, and fire turns pink. */
function flameColor(heat: ReturnType<typeof f>): V3 {
  const low = v3(mix(vec3(0.34, 0.012, 0.001), vec3(1, 0.13, 0.008), smoothstep(0, 0.42, heat)));
  const high = v3(mix(vec3(1, 0.34, 0.025), vec3(1, 0.8, 0.34), smoothstep(0.62, 1.05, heat)));
  return v3(mix(low, high, smoothstep(0.3, 0.72, heat)).mul(heat.mul(0.6).add(0.55)));
}

/** The furnace's fire, as far as one sees it: tongues of flame that lick out of its doors, and shoot up when lines are cleared. */
export const fireLayer: ComponentFactory<Params> = {
  type: 'forgeFire',
  version: 1,
  description: 'Tongues of flame at the doors of the furnace, as high as its fires are strong.',
  schema,
  create(ctx, p) {
    const g = forgeOf(ctx);
    const group = new Group();
    group.name = 'fire';
    const brightness = floatUniform(1);
    const presence = floatUniform(1);
    /** How strong each of the four fires burns, 1 as usual. */
    const strength = uniform(new Vector4(1, 1, 1, 1));
    const rnd = seeded(5);
    const count = MOUTHS.length * p.tongues;
    const places = new Float32Array(count * 4);
    const behind = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      const door = MOUTHS[i % MOUTHS.length]!;
      places.set([door.x + (rnd() - 0.6) * 0.09, door.y, door.z + (rnd() - 0.5) * 0.24, rnd()], i * 4);
      behind[i * 4 + fireBehind(door.z)] = 1;
    }
    const place = v4(instancedBufferAttribute<'vec4'>(new InstancedBufferAttribute(places, 4), 'vec4'));
    const own = v4(instancedBufferAttribute<'vec4'>(new InstancedBufferAttribute(behind, 4), 'vec4'));
    const seed = place.w;
    const burn = f(dot(own, strength));
    // Every tongue rises and falls on its own.
    const alive = f(bakedNoise(v3(vec3(g.time.mul(1.7), seed.mul(57), 0.5))).mul(0.42).add(bakedNoise(v3(vec3(g.time.mul(4.1), seed.mul(23), 3.5))).mul(0.2)).add(1));
    const tall = f(min(burn.mul(0.8).add(0.2).mul(alive).mul(seed.mul(0.5).add(0.75)).mul(p.high), p.most).max(0.05));
    const m = new SpriteNodeMaterial();
    m.positionNode = outOfHall(place.xyz);
    m.scaleNode = vec2(sqrt(tall).mul(0.72), tall).mul(METRE);

    // 0 at the foot of a tongue .. 1 at its tip; it sways, and the more so the higher up.
    const at = v2(uv());
    const y = at.y;
    const time = f(g.time.mul(seed.mul(0.4).add(0.85)));
    const flow = f(y.mul(1.5).sub(time.mul(2.3)));
    const x = f(at.x.mul(2).sub(1));
    const sway = f(bakedNoise(v3(vec3(seed.mul(31), y.mul(0.8).sub(time.mul(1.2)), time.mul(0.2)))).mul(0.7).mul(y));
    const lick = f(bakedNoise(v3(vec3(x.mul(0.7).add(seed.mul(17)), flow, time.mul(0.3)))));
    const shred = f(bakedNoise(v3(vec3(x.mul(1.9).add(seed.mul(9)), flow.mul(2.1), time.mul(0.5)))).mul(0.6).add(bakedNoise(v3(vec3(x.mul(4.2), flow.mul(4.3), seed.mul(13)))).mul(0.34)));
    const across = f(abs(x.sub(sway).sub(lick.mul(0.42).mul(pow(y, 0.7)))));
    const wide = f(min(sqrt(y.mul(4.5).add(0.06)), 1).mul(pow(max(y.oneMinus(), 0), 0.8)).mul(0.62).add(0.01));
    const inside = f(float(1).sub(across.div(wide)).add(shred.mul(y.mul(1.2).add(0.22))));
    const body = f(smoothstep(0, 0.42, inside).mul(smoothstep(1, 0.8, y)));
    const heat = f(inside.clamp(0, 1.15).mul(y.mul(-0.72).add(1.12)).add(shred.mul(0.14)).clamp(0, 1.2));
    const alpha = f(body.mul(y.mul(-0.4).add(0.94)).mul(presence));
    const color = v3(asShown(v3(flameColor(heat).mul(brightness).mul(varying(f(burn.sub(1).clamp(0, 2).mul(0.18).add(1))))), 1.08));
    m.colorNode = vec4(color, 1);
    m.opacityNode = alpha;
    m.mrtNode = mrt({ emissive: vec4(color.mul(0.42), alpha) });
    m.transparent = true;
    m.depthWrite = false;
    m.blending = NormalBlending;
    m.fog = false;
    m.userData.ownNight = true;
    const flames = new Sprite(m);
    flames.center.set(0.5, 0.04);
    flames.count = count;
    flames.frustumCulled = false;
    flames.renderOrder = 5;
    flames.name = 'flames:particles';
    group.add(flames);
    return {
      object: group,
      reactive: { brightness },
      update(frame) {
        tick(ctx, g, frame);
        strength.value.set(burning(g, 0), burning(g, 1), burning(g, 2), burning(g, 3));
      },
      setPresence(v) {
        presence.value = v;
        flames.visible = v > 1e-3;
      },
      dispose() {
        m.dispose();
        releaseForge(ctx);
      },
    };
  },
};
