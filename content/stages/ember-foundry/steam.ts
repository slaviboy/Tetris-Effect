import { Group, InstancedBufferAttribute, NormalBlending, Sprite, SpriteNodeMaterial, Vector4 } from 'three/webgpu';
import { cameraPosition, exp, float, fract, instancedBufferAttribute, int, length, max, mix, smoothstep, step, uniformArray, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { asShown, bakedNoise, floatUniform, noBloom, scaledCount, seeded, z, type ComponentFactory } from '@prismfall/sdk';
import { f, forgeOf, outOfHall, releaseForge, shouldered, tick, v2, v3, v4, type F, type Forge, type V3, type V4 } from './air';
import { DOOR, FIRES, GROUPS, IRON_AT, LUMP_AT, type Point } from './place';

const schema = z.object({
  /** Wisps of steam a stroke lets out, and wisps of smoke over the furnace (at the high setting). */
  each: z.number().int().min(0).max(60).default(16),
  smoke: z.number().int().min(0).max(120).default(30),
  opacity: z.number().min(0).max(1).default(0.42),
});
type Params = z.infer<typeof schema>;

const PUFFS = 7;
/** Where the hammer lets its steam out, in the hall (metres): the end of the pipe over it, and the valve beside the cylinder. */
const OUTLETS: readonly Point[] = [
  [-2.75, 4.42, 3.25],
  [-2.95, 2.95, 3.7],
];

interface Wisp {
  /** Four numbers of its own. */
  readonly own: V4;
}
interface WispOptions {
  readonly own: Float32Array;
  /** Where it is in the hall (metres), how large (metres) and how thick (0..1) it is now. */
  readonly at: (w: Wisp) => V3;
  readonly size: (w: Wisp) => F;
  readonly thick: (w: Wisp) => F;
  readonly light: (at: V3) => V3;
  readonly name: string;
  readonly order: number;
}

/** Steam and smoke: soft clouds with torn edges that boil as they drift. */
function wisps(g: Forge, presence: F, o: WispOptions): { readonly object: Sprite; dispose(): void } {
  const count = o.own.length / 4;
  const own = v4(instancedBufferAttribute<'vec4'>(new InstancedBufferAttribute(count > 0 ? o.own : new Float32Array(4), 4), 'vec4'));
  const w: Wisp = { own };
  const here = o.at(w);
  const world = outOfHall(here);
  const m = new SpriteNodeMaterial();
  const size = f(o.size(w).mul(4.8));
  m.positionNode = world;
  m.scaleNode = size;
  m.rotationNode = f(own.w.mul(40).add(g.time.mul(own.y.sub(0.5).mul(0.24))));
  const q = v2(uv().sub(0.5).mul(2));
  const boil = v3(vec3(q.mul(1.15).add(vec2(own.w.mul(9), own.y.mul(7))), g.time.mul(0.16).add(own.x.mul(3))));
  const torn = f(bakedNoise(boil).mul(0.75).add(bakedNoise(v3(boil.mul(2.3).add(3.1))).mul(0.42)).add(bakedNoise(v3(boil.mul(5.1).add(1.7))).mul(0.18)));
  const body = f(smoothstep(0.95, 0.05, length(q).add(torn.mul(0.62)).add(0.08)).mul(smoothstep(1, 0.72, length(q))));
  // Nothing hangs in the lens.
  const near = f(smoothstep(9, 22, length(world.sub(cameraPosition))));
  const alpha = f(varying(f(o.thick(w).mul(near).mul(presence))).mul(body));
  m.colorNode = vec4(asShown(varying(o.light(here)), 1.08), 1);
  m.opacityNode = alpha;
  m.transparent = true;
  m.depthWrite = false;
  m.blending = NormalBlending;
  m.fog = false;
  m.userData.ownNight = true;
  noBloom(m);
  const sprite = new Sprite(m);
  sprite.count = Math.max(1, count);
  sprite.visible = count > 0;
  sprite.frustumCulled = false;
  sprite.renderOrder = o.order;
  sprite.name = `${o.name}:particles`;
  return { object: sprite, dispose: () => m.dispose() };
}

/** Steam: every stroke lets a cloud of it out over the hammer, which drifts away under the roof; and the smoke that rises from the furnace. */
export const steamLayer: ComponentFactory<Params> = {
  type: 'forgeSteam',
  version: 1,
  description: 'The steam that the hammer lets out at every stroke, and the smoke over the furnace.',
  schema,
  create(ctx, p) {
    const g = forgeOf(ctx);
    const group = new Group();
    group.name = 'steam';
    const density = floatUniform(1);
    const presence = floatUniform(1);
    const puffs = Array.from({ length: PUFFS }, () => new Vector4(-100, 0, 0, 0));
    const puff = uniformArray(puffs, 'vec4');
    const each = scaledCount(p.each, ctx.quality.detail, ctx.quality.particles);
    const rnd = seeded(23);

    /** The light in steam at a place of the hall: from every fire by how near it is, and from the door. */
    const lightAt = (at: V3): V3 => {
      let sum: V3 = v3(vec3(0.004, 0.004, 0.005));
      const from = (place: Point, of: (typeof GROUPS)[number], much: number, soft: number): void => {
        const way = v3(vec3(...place).sub(at));
        sum = v3(sum.add(v3(g.glow[GROUPS.indexOf(of)]!).mul(much).div(way.dot(way).add(soft))));
      };
      from(IRON_AT, 'iron', 0.011, 1.5);
      from(LUMP_AT, 'lump', 0.12, 1);
      // The fires burn deep in the furnace: most of their light comes out at its top.
      FIRES.forEach(([x, y, z1], i) => from([x, y + 0.7, z1], GROUPS[i + 1]!, 0.017, 1.4));
      const door = v3(vec3(DOOR.x + 0.3, 2.6, 1.8).sub(at));
      const cold = f(float(1.7).div(door.dot(door).add(1.8)));
      return shouldered(v3(sum.add(g.light.color.sky.mul(cold.mul(1.6))).add(g.light.color.beam.mul(cold.mul(0.16)))), 1.4);
    };

    // ---- The hammer's steam. Its own numbers: which puff it belongs to, two chances, and which outlet it leaves by.
    const LIFE = 3.6;
    const hammer = new Float32Array(each * PUFFS * 4);
    for (let i = 0; i < each * PUFFS; i++) hammer.set([i % PUFFS, rnd(), Math.floor(i / PUFFS) % 4 === 3 ? 1 : 0, rnd()], i * 4);
    const puffOf = (w: Wisp): V4 => v4(puff.element(int(w.own.x.add(0.5))));
    const ageOf = (w: Wisp): F => f(g.time.sub(puffOf(w).x).sub(w.own.y.mul(0.3)).div(LIFE));
    const steam = wisps(g, f(presence), {
      own: hammer,
      name: 'steam',
      order: 6,
      at: (w) => {
        const t = f(ageOf(w).clamp(0, 1));
        // It shoots out, slows down at once and drifts on.
        const shot = f(exp(t.mul(-8)).oneMinus().mul(w.own.w.mul(0.7).add(0.4)));
        const q = v3(vec3(w.own.w.mul(7), t.mul(1.8).sub(g.time.mul(0.07)), w.own.y.mul(5)));
        const curl = v3(vec3(bakedNoise(q), bakedNoise(v3(q.add(3.7))), bakedNoise(v3(q.add(8.1)))));
        const home = v3(mix(vec3(...OUTLETS[0]!), vec3(...OUTLETS[1]!), w.own.z));
        const up = v3(mix(vec3(0.06, 0.95, 0.04), vec3(-0.62, 0.2, 0.42), w.own.z));
        return v3(home.add(up.mul(shot)).add(vec3(0.45, 0.6, 0.2).mul(t)).add(curl.mul(t.mul(0.8).add(0.06))));
      },
      size: (w) => {
        const t = ageOf(w);
        return f(step(0, t).mul(step(t, 1)).mul(t.clamp(0, 1).pow(0.6).mul(1.9).add(0.22)).mul(w.own.w.mul(0.5).add(0.75)));
      },
      thick: (w) => {
        const t = f(ageOf(w).clamp(0, 1));
        return f(smoothstep(0, 0.025, t).mul(t.oneMinus().pow(1.7)).mul(p.opacity).mul(w.own.z.mul(-0.45).add(1)).mul(puffOf(w).y).mul(density));
      },
      light: lightAt,
    });

    // ---- The furnace's smoke: always there, slow. Which fire it rises from, where in its rise it is, and two chances.
    const count = scaledCount(p.smoke, ctx.quality.detail, ctx.quality.particles);
    const furnace = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) furnace.set([Math.floor(rnd() * FIRES.length), (i + rnd() * 0.6) / Math.max(1, count), rnd(), rnd()], i * 4);
    const riseOf = (w: Wisp): F => f(fract(w.own.y.add(g.time.div(26))));
    const smoke = wisps(g, f(presence), {
      own: furnace,
      name: 'smoke',
      order: 6,
      at: (w) => {
        const t = riseOf(w);
        const q = v3(vec3(w.own.w.mul(7), t.mul(2.2), w.own.z.mul(5).add(g.time.mul(0.03))));
        const curl = v3(vec3(bakedNoise(q), 0, bakedNoise(v3(q.add(8.1)))));
        const z1 = f(mix(float(FIRES[0]![2]), FIRES[3]![2], w.own.x.div(FIRES.length - 1)));
        return v3(vec3(f(float(FIRES[0]![0])).sub(t.mul(0.9)).add(w.own.z.sub(0.5).mul(0.7)), t.mul(4.2).add(1.45), z1.add(w.own.w.sub(0.5))).add(curl.mul(t.mul(1.5).add(0.2))));
      },
      size: (w) => f(riseOf(w).mul(2.1).add(0.9)),
      thick: (w) => {
        const t = riseOf(w);
        return f(smoothstep(0, 0.12, t).mul(max(t.oneMinus(), 0).pow(1.2)).mul(0.34).mul(density));
      },
      light: lightAt,
    });
    group.add(smoke.object, steam.object);

    let seen = g.blows;
    let slot = 0;
    /** While the hammer rests, steam still leaks out of it from time to time. */
    let next = 2;
    return {
      object: group,
      reactive: { density },
      update(frame) {
        tick(ctx, g, frame);
        const t = g.time.value;
        const release = (power: number, at: number): void => {
          puffs[slot]!.set(at, power, 0, 0);
          slot = (slot + 1) % PUFFS;
          next = t + 2.6;
        };
        if (g.blows !== seen) {
          seen = g.blows;
          // The steam that threw the ram down is let out as it is lifted. Not at every blow: they come too fast.
          if (t - Math.max(...puffs.map((q) => q.x)) > 0.42) release(Math.min(1, 0.6 + 0.3 * g.blowPower), t + 0.08);
        } else if (t > next) release(0.6, t);
      },
      setPresence(v) {
        presence.value = v;
        for (const c of [smoke, steam]) c.object.visible = v > 1e-3;
      },
      dispose() {
        smoke.dispose();
        steam.dispose();
        releaseForge(ctx);
      },
    };
  },
};
