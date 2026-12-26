import { Vector3, type Mesh, type Node, type Object3D } from 'three/webgpu';
import { float, mix, normalize, sin, smoothstep, vec3, vec4 } from 'three/tsl';
import { bakedNoise, dotCloud, floatUniform, scaledCount, seeded, z, type ComponentFactory } from '@prismfall/sdk';
import { f, releaseWood, seenAt, through, tick, v3, woodOf, type F, type V3, type V4 } from './air';
import { LANTERNS, SCALE, WATER, worldOf } from './place';
import { STAG_FILE, antlersOf } from './stag';

const schema = z.object({
  /** Small lights between the trees, and those that only come for the giant. */
  count: z.number().int().min(0).max(400).default(54),
  crown: z.number().int().min(0).max(1200).default(260),
  /** Those that always sit in his antlers. */
  carried: z.number().int().min(0).max(100).default(18),
  size: z.number().min(0).max(4).default(1),
});
type Params = z.infer<typeof schema>;

/** Points of his antlers for the lights to sit on: well spread, the tips first (metres of a stag at rest). */
export function perches(root: Object3D, count: number): Float32Array {
  root.updateWorldMatrix(true, true);
  const mesh: Mesh = antlersOf(root);
  const at = mesh.geometry.getAttribute('position');
  const to = root.matrixWorld.clone().invert().multiply(mesh.matrixWorld);
  const all: Vector3[] = [];
  for (let i = 0; i < at.count; i++) all.push(new Vector3().fromBufferAttribute(at, i).applyMatrix4(to));
  const out = new Float32Array(count * 3);
  if (all.length === 0 || count === 0) return out;
  // Each new one goes where it is furthest from all others: tips and forks come first.
  const least = new Float32Array(all.length).fill(Infinity);
  let next = all.reduce((best, v, i) => (v.y > all[best]!.y ? i : best), 0);
  for (let k = 0; k < count; k++) {
    const v = all[next]!;
    v.toArray(out, k * 3);
    let far = -1;
    for (let i = 0; i < all.length; i++) {
      least[i] = Math.min(least[i]!, all[i]!.distanceToSquared(v));
      if (least[i]! > far) [far, next] = [least[i]!, i];
    }
  }
  return out;
}

/** The lights over the water: a few that wander and shine on trees and mist, many small ones further off; a QUAD sends all of them to the giant, and they sit in his antlers like a crown. */
export const lightsLayer: ComponentFactory<Params> = {
  type: 'veilLights',
  version: 1,
  description: 'Will-o’-the-wisps between the trees; a QUAD calls every one of them to the antlers of the giant.',
  schema,
  async create(ctx, p) {
    const g = woodOf(ctx);
    const c = g.light.color;
    const brightness = floatUniform(1);
    const dance = floatUniform(0);
    const file = await ctx.assets.loadGLTF(STAG_FILE);
    const rnd = seeded(77);
    const many = scaledCount(p.crown, ctx.quality.detail, ctx.quality.particles);
    const lanterns = LANTERNS.length;
    const count = lanterns + p.carried + p.count + many;
    const [positions, sizes, extra, extraB] = [new Float32Array(count * 3), new Float32Array(count), new Float32Array(count * 4), new Float32Array(count * 4)];
    const perch = perches(file.scene as never as Object3D, p.carried + p.count + many);
    for (let i = 0; i < count; i++) {
      const lantern = i < lanterns;
      const small = i - lanterns;
      const deg = (rnd() < 0.5 ? -1 : 1) * (12 + 32 * rnd()) * (Math.PI / 180);
      const away = 16 + 120 * rnd() ** 1.4;
      const at = worldOf(Math.sin(deg) * away, Math.cos(deg) * away, small < p.carried + p.count ? 0.5 + 2.6 * rnd() * rnd() : 0.1);
      positions.set(at, i * 3);
      sizes[i] = (lantern ? 0.62 : 0.2 + 0.16 * rnd()) * SCALE * p.size;
      // Which it is (0..3 a lantern, 10 always there, 20 comes for him only, 30 always with him), when it sets out, how it goes round, its own time.
      extra.set([lantern ? i : small < p.carried ? 30 : small < p.carried + p.count ? 10 : 20, rnd(), (rnd() - 0.5) * 2, rnd() * 6.28], i * 4);
      if (!lantern) extraB.set([...perch.subarray(small * 3, small * 3 + 3), 0.6 + 0.8 * rnd()], i * 4);
    }
    /** How far a light is on its way to him: 0 at home, 1 on its perch. */
    const gone = (d: { readonly extra: V4 }): F => f(d.extra.x.greaterThan(25).select(float(1), smoothstep(0, 1, f(g.gather.mul(1.5).sub(d.extra.y.mul(0.5))).clamp(0, 1))));
    const cloud = dotCloud({
      positions,
      sizes,
      extra,
      extraB,
      seed: 6,
      bloom: 0.5,
      near: [6, 14],
      maxPixels: 130,
      renderOrder: -20,
      name: 'lights:particles',
      position: (d) => {
        let lantern = v3(g.lamps[0]!);
        for (let i = 1; i < lanterns; i++) lantern = v3(d.extra.x.greaterThan(i - 0.5).select(g.lamps[i]!, lantern));
        const own = f(d.extra.w);
        const t = f(g.time);
        const slow = v3(vec3(d.home.x.div(90), own, t.mul(0.05)));
        const stray = v3(vec3(bakedNoise(slow), bakedNoise(v3(slow.add(vec3(5.1, 0.7, 0)))).mul(0.32), bakedNoise(v3(slow.add(vec3(1.3, 4.9, 0))))).mul(7 * SCALE));
        const bob = f(sin(t.mul(0.9).add(own)).mul(0.22 * SCALE).add(sin(t.mul(4.1).add(own.mul(3))).mul(dance).mul(0.3 * SCALE)));
        const home = v3(d.home.add(stray).add(vec3(0, bob, 0)));
        const over = v3(vec3(home.x, home.y.max(WATER + 0.3 * SCALE), home.z));
        const goal = v3((g.head as unknown as { mul(v: unknown): Node<'vec4'> }).mul(vec4(d.extraB.xyz, 1)).xyz);
        const k = gone(d as never);
        // They rise, and come to him in a wide bow.
        const arc = f(sin(k.mul(Math.PI)));
        const side = v3(normalize(vec3(goal.z.sub(over.z), 0, over.x.sub(goal.x))));
        const way = v3(mix(over, goal, k).add(vec3(0, arc.mul(d.extraB.w.mul(8 * SCALE)), 0)).add(side.mul(arc.mul(d.extra.z).mul(13 * SCALE))));
        return d.extra.x.lessThan(9).select(lantern, way) as never;
      },
      scale: (d) => {
        const k = gone(d as never);
        const small = f(d.extra.x.greaterThan(15).select(smoothstep(0, 0.1, k), float(1)).mul(k.mul(1.6).add(1)));
        return d.extra.x.lessThan(9).select(float(1), small) as never;
      },
      light: (d, at) => {
        const seen = seenAt(v3(at));
        const k = gone(d as never);
        const own = f(d.extra.w);
        // Small ones come and go as if somebody covered them with a hand.
        const pulse = f(smoothstep(-0.35, 0.6, sin(g.time.mul(d.extraB.w.mul(0.42)).add(own))));
        const calling = v3(vec3(1, 0.6, 0.2).mul(2.3));
        const his = f(d.extra.x.greaterThan(25).select(f(g.carried.max(g.gather)).mul(pulse.mul(0.4).add(0.6)), float(1)));
        const small = v3(mix(v3(c.lamp.mul(pulse).mul(0.95)), calling, k).mul(his));
        let lantern = f(g.power[0]!);
        for (let i = 1; i < lanterns; i++) lantern = f(d.extra.x.greaterThan(i - 0.5).select(f(g.power[i]!), lantern));
        const color: V3 = v3(d.extra.x.lessThan(9).select(v3(c.lamp.mul(lantern).mul(1.5)), small));
        return color.mul(through(g, seen).pow(0.75)).mul(f(g.lampAll)).mul(brightness) as never;
      },
    });
    return {
      object: cloud.object,
      reactive: {
        brightness,
        dance,
        /** The light they throw on trees, water and mist, with their own. */
        glow: {
          get value() {
            return g.lampGain;
          },
          set value(v: number) {
            g.lampGain = v;
          },
        },
      },
      update(frame) {
        tick(ctx, g, frame);
        cloud.object.visible = g.day.value < 0.98 || g.gather.value > 0.001;
      },
      setPresence: cloud.setPresence,
      dispose() {
        cloud.dispose();
        ctx.assets.release(STAG_FILE);
        releaseWood(ctx);
      },
    };
  },
};
