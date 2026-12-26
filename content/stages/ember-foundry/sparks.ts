import { Group, Vector4 } from 'three/webgpu';
import { cos, float, int, max, min, mix, sin, smoothstep, sqrt, step, uniformArray, vec3 } from 'three/tsl';
import { bakedNoise, dotCloud, floatUniform, scaledCount, seeded, z, type ComponentFactory } from '@prismfall/sdk';
import { doorLight, f, forgeOf, outOfHall, releaseForge, tick, v3, v4, type F, type V3 } from './air';
import { DOOR, FIRES, IRON_AT, SUN_WAY } from './place';

const schema = z.object({
  /** Sparks a blow can throw at the most (at the high setting). */
  each: z.number().int().min(0).max(600).default(210),
  /** Embers that rise out of the furnace, and motes of dust in the light from the door. */
  embers: z.number().int().min(0).max(600).default(110),
  motes: z.number().int().min(0).max(2000).default(420),
});
type Params = z.infer<typeof schema>;

/** So many showers can be in the air at once. */
export const SHOWERS = 10;
const GRAVITY = 9.81;
/** Seconds the light of a flying spark is drawn out over. */
const SHUTTER = 0.021;
const FLOOR_AT = 0.02;

/**
 * Seconds until a spark that leaves `from` metres over the floor, upwards at `up` metres a second, meets
 * the floor.
 */
export const landsAfter = (from: number, up: number): number => (up + Math.sqrt(up * up + 2 * GRAVITY * Math.max(0, from - FLOOR_AT))) / GRAVITY;

/** Sparks: every blow throws a shower of them out from under the ram; they fly, meet the floor and jump once more. */
export const sparksLayer: ComponentFactory<Params> = {
  type: 'forgeSparks',
  version: 1,
  description: 'Sparks that every blow of the hammer throws, embers over the furnace, and dust in the light of the door.',
  schema,
  async create(ctx, p) {
    const g = forgeOf(ctx);
    const map = await g.shadow;
    const group = new Group();
    group.name = 'sparks';
    /** How many sparks a blow throws: the treble of the music adds to them. */
    const amount = floatUniform(1);
    const showers = Array.from({ length: SHOWERS }, () => new Vector4(-100, 0, 0, 0));
    const shower = uniformArray(showers, 'vec4');
    const rnd = seeded(41);

    // ---- The sparks of the blows
    const each = scaledCount(p.each, ctx.quality.detail, ctx.quality.particles);
    const count = each * SHOWERS;
    const extra = new Float32Array(count * 4);
    const extraB = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      extra.set([i % SHOWERS, rnd() * Math.PI * 2, rnd(), rnd()], i * 4);
      extraB.set([rnd(), rnd(), rnd(), rnd()], i * 4);
    }
    interface Dot {
      readonly extra: { readonly x: F; readonly y: F; readonly z: F; readonly w: F };
      readonly extraB: { readonly x: F; readonly y: F; readonly z: F; readonly w: F };
    }
    /** x its age in seconds, y how much of its life is over, z how hard the blow was. */
    const lifeOf = (d: Dot): V3 => {
      const s = v4(shower.element(int(d.extra.x.add(0.5))));
      const age = f(g.time.sub(s.x));
      const life = f(d.extraB.x.mul(d.extraB.x).mul(1.1).add(0.34).mul(sqrt(s.y.max(0.05))));
      return v3(vec3(age, age.div(life), s.y));
    };
    const flight = (d: Dot): { readonly at: V3; readonly way: V3 } => {
      const s = v4(shower.element(int(d.extra.x.add(0.5))));
      const age = f(g.time.sub(s.x).max(0));
      // Squeezed out between ram and anvil they fly flat; a hard blow throws them up to the rafters.
      const high = f(smoothstep(1.02, 1.5, s.y));
      const lift = f(mix(d.extra.w.mul(d.extra.w).mul(0.75).add(0.02), sqrt(d.extra.w).mul(1.05).add(0.2), high.mul(smoothstep(0.2, 0.5, d.extraB.z))));
      const fast = f(mix(f(d.extra.z.mul(d.extra.z).mul(6.4).add(1.3)), f(d.extra.z.mul(6.5).add(4.2)), high).mul(sqrt(s.y.max(0.05))));
      const v = v3(vec3(cos(d.extra.y).mul(cos(lift)), sin(lift), sin(d.extra.y).mul(cos(lift))).mul(fast));
      const from = v3(vec3(IRON_AT[0], 0.47, IRON_AT[2]).add(vec3(cos(d.extra.y), 0, sin(d.extra.y)).mul(0.17)));
      const lands = f(v.y.add(sqrt(v.y.mul(v.y).add(2 * GRAVITY * (0.47 - FLOOR_AT)))).div(GRAVITY));
      const [a, b] = [f(min(age, lands)), f(max(age.sub(lands), 0))];
      const falling = f(v.y.sub(a.mul(GRAVITY)));
      // From the floor it jumps up once more, slower, and lies still where it lands then.
      const again = f(lands.mul(GRAVITY).sub(v.y).mul(d.extraB.w.mul(0.22).add(0.2)));
      const over = f(min(b, again.mul(2 / GRAVITY)));
      const slow = f(d.extraB.y.mul(0.3).add(0.35));
      const at = v3(vec3(
        from.x.add(v.x.mul(a.add(over.mul(slow)))),
        from.y.add(v.y.mul(a)).sub(a.mul(a).mul(GRAVITY / 2)).add(again.mul(over)).sub(over.mul(over).mul(GRAVITY / 2)).max(FLOOR_AT),
        from.z.add(v.z.mul(a.add(over.mul(slow)))),
      ));
      const jumping = f(step(1e-4, b));
      const still = f(step(over.add(1e-4), b));
      const way = v3(vec3(v.x.mul(mix(float(1), slow, jumping)), mix(falling, again.sub(over.mul(GRAVITY)), jumping), v.z.mul(mix(float(1), slow, jumping))).mul(still.oneMinus()));
      return { at, way };
    };
    const turnedOut = (way: V3): V3 => v3(outOfHall(way).sub(outOfHall(v3(vec3(0)))));
    const sparks = dotCloud({
      positions: new Float32Array(count * 3),
      sizes: 1,
      extra,
      extraB,
      seed: 7,
      bloom: 0.34,
      minPixels: 1.3,
      maxPixels: 40,
      renderOrder: 7,
      name: 'sparks:particles',
      position: (d) => outOfHall(flight(d as unknown as Dot).at) as never,
      stretch: (d) => turnedOut(v3(flight(d as unknown as Dot).way.mul(SHUTTER))) as never,
      scale: (d) => {
        const l = lifeOf(d as unknown as Dot);
        const there = f(step(0, l.x).mul(step(l.y, 1)).mul(step((d as unknown as Dot).extraB.z, f(l.z.mul(0.55).add(0.12).mul(amount)))));
        return f(there.mul((d as unknown as Dot).extraB.y.mul(0.05).add(0.05)).mul(smoothstep(1.02, 0.7, l.y).mul(0.5).add(0.5))) as never;
      },
      light: (d) => {
        const l = lifeOf(d as unknown as Dot);
        // White-gold as it leaves the iron, then orange, then a dull red.
        const color = mix(mix(vec3(1, 0.88, 0.58), vec3(1, 0.62, 0.2), smoothstep(0.02, 0.32, l.y)), vec3(1, 0.26, 0.05), smoothstep(0.4, 0.95, l.y));
        return color.mul(f(l.y.oneMinus().clamp(0, 1)).pow(0.8).mul(4.2).add(0.3)) as never;
      },
    });
    group.add(sparks.object);

    // ---- Embers over the furnace
    const embers = scaledCount(p.embers, ctx.quality.detail, ctx.quality.particles);
    const homes = new Float32Array(embers * 3);
    const own = new Float32Array(embers * 4);
    for (let i = 0; i < embers; i++) {
      const fire = FIRES[Math.floor(rnd() * FIRES.length)]!;
      homes.set([fire[0] + (rnd() - 0.6) * 0.8, 1.3, fire[2] + (rnd() - 0.5) * 1.4], i * 3);
      own.set([rnd(), rnd(), rnd(), rnd()], i * 4);
    }
    const rising = dotCloud({
      positions: homes,
      sizes: 0.055,
      extra: own,
      seed: 3,
      bloom: 0.3,
      minPixels: 1.2,
      renderOrder: 7,
      name: 'embers:particles',
      position: (d) => {
        const t = f(g.time.mul(0.13).mul(d.extra.y.mul(0.7).add(0.65)).add(d.extra.x).fract());
        const q = v3(vec3(d.extra.z.mul(9), t.mul(2.6).add(d.extra.w.mul(5)), g.time.mul(0.11)));
        const sway = v3(vec3(bakedNoise(q), 0, bakedNoise(v3(q.add(4.3)))));
        return outOfHall(v3(d.home.add(vec3(sway.x.mul(1.2).sub(t.mul(0.7)), t.mul(4.4), sway.z.mul(1.2))))) as never;
      },
      light: (d) => {
        const t = f(g.time.mul(0.13).mul(d.extra.y.mul(0.7).add(0.65)).add(d.extra.x).fract());
        const glint = f(sin(g.time.mul(d.extra.z.mul(5).add(3)).add(d.extra.w.mul(40))).mul(0.4).add(0.6));
        return vec3(1, 0.5, 0.13).mul(smoothstep(0, 0.06, t).mul(smoothstep(1, 0.35, t)).mul(glint).mul(2.6)).mul(f(g.glow[2]!.x).div(52)) as never;
      },
    });
    group.add(rising.object);

    // ---- Dust in the light that comes in by the door
    const motes = scaledCount(p.motes, ctx.quality.detail, ctx.quality.particles);
    const dust = new Float32Array(motes * 3);
    for (let i = 0; i < motes; i++) {
      const t = 1 + rnd() * 9;
      const y = DOOR.y0 + rnd() * (DOOR.y1 - DOOR.y0) + SUN_WAY[1] * t;
      dust.set([DOOR.x + SUN_WAY[0] * t, Math.max(0.1, y), DOOR.z0 + rnd() * (DOOR.z1 - DOOR.z0) + SUN_WAY[2] * t], i * 3);
    }
    const floating = dotCloud({
      positions: dust,
      sizes: 0.03,
      seed: 5,
      bloom: 0.05,
      minPixels: 1.1,
      renderOrder: 7,
      name: 'dust:particles',
      position: (d) => {
        const q = v3(d.home.mul(0.6).add(vec3(g.time.mul(0.05), g.time.mul(-0.03), d.seed.mul(6))));
        return outOfHall(v3(d.home.add(vec3(bakedNoise(q), bakedNoise(v3(q.add(3.1))), bakedNoise(v3(q.add(7.7)))).mul(0.55)))) as never;
      },
      light: (d) => {
        const here = v3(d.home);
        return g.light.color.beam.mul(doorLight(map, here, 0.05, false)).mul(sin(g.time.mul(d.seed.mul(1.6).add(0.5)).add(d.seed.mul(70))).mul(0.5).add(0.5)).mul(0.5) as never;
      },
    });
    group.add(floating.object);

    let seen = g.blows;
    let slot = 0;
    return {
      object: group,
      reactive: { amount, brightness: sparks.reactive.brightness, embers: rising.reactive.brightness },
      update(frame) {
        tick(ctx, g, frame);
        if (g.blows !== seen) {
          seen = g.blows;
          showers[slot]!.set(g.blowAt, g.blowPower, 0, 0);
          slot = (slot + 1) % SHOWERS;
        }
      },
      setPresence(v) {
        for (const c of [sparks, rising, floating]) c.setPresence(v);
      },
      dispose() {
        for (const c of [sparks, rising, floating]) c.dispose();
        releaseForge(ctx);
      },
    };
  },
};
