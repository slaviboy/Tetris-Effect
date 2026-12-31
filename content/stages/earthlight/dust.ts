import { Group } from 'three/webgpu';
import { cos, dot, exp, float, length, mix, sin, smoothstep, sqrt, step, texture, vec2, vec3 } from 'three/tsl';
import { dotCloud, floatUniform, frameUniforms, z, type ComponentFactory } from '@game/sdk';
import { FALL, FALLS, FOUNTAIN, GRAINS, HOP, MOST_FALLS, RINGS } from './falls';
import { calmNode } from './nodes';
import { CLOSER, EYE } from './place';
import { daysOf, f, releaseDays, v2, v3, v4, type Days, type F, type V3, type V4 } from './state';

const schema = z.object({
  /** Light of the dust in the light of the Earth, and in the sun. */
  blue: z.number().min(0).default(2.8),
  gold: z.number().min(0).default(4.2),
  /** Grains that hop at one place, and the dust a great and a small stone throw up. */
  grains: z.number().int().min(0).default(7),
  great: z.number().int().min(0).default(15_000),
  small: z.number().int().min(0).default(3_200),
});
type Params = z.infer<typeof schema>;

/** mulberry32. */
function randoms(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The grains of every place where dust lies: `each` of them within some hundred metres of it. */
export function grainsAt(each: number): { positions: Float32Array; sizes: Float32Array; extra: Float32Array } {
  const many = GRAINS.length * each;
  const [positions, sizes, extra] = [new Float32Array(many * 3), new Float32Array(many), new Float32Array(many * 4)];
  const rand = randoms(17);
  for (let i = 0; i < many; i++) {
    const g = Math.floor(i / each);
    const [x, y, zz] = GRAINS[g]!;
    const far = Math.hypot(x, y, zz);
    const [a, r] = [rand() * Math.PI * 2, Math.sqrt(rand()) * (120 + far * 0.012)];
    positions.set([x + Math.cos(a) * r, y, zz + Math.sin(a) * r], i * 3);
    sizes[i] = far * CLOSER * (0.0009 + 0.0013 * rand() ** 2);
    // Its row in the table of shadows, how high it hops, when it hops by itself, and how long it waits after the ring.
    extra.set([(g + 0.5) / GRAINS.length, rand(), rand() * 100, rand()], i * 4);
  }
  return { positions, sizes, extra };
}

/** The dust of all the stones: which stone each belongs to, which way it flies, how steeply, how fast, and how large it is. */
export function fountains(great: number, small: number): { positions: Float32Array; sizes: Float32Array; extra: Float32Array; extraB: Float32Array } {
  const many = FALLS.great * great + FALLS.small * small;
  const [positions, sizes, extra, extraB] = [new Float32Array(many * 3), new Float32Array(many), new Float32Array(many * 4), new Float32Array(many * 4)];
  const rand = randoms(23);
  for (let i = 0; i < many; i++) {
    const big = i < FALLS.great * great;
    const stone = big ? Math.floor(i / great) : FALLS.great + Math.floor((i - FALLS.great * great) / small);
    // Most of it is slow and stays close; a little flies far. In a real fall it leaves the ground as a cone, half way up.
    const speed = 0.16 + 0.84 * rand() ** 1.9;
    const steep = (big ? 56 : 58) + (rand() - 0.5) * 16 + (1 - speed) * 6;
    const veil = rand() < 0.42;
    // It leaves in streaks, not evenly all round.
    const streak = Math.floor(rand() * 26) / 26 + (rand() + rand() - 1) * 0.028;
    const turn = (rand() < 0.62 ? streak : rand()) * Math.PI * 2;
    extra.set([stone, turn, (steep * Math.PI) / 180, speed], i * 4);
    extraB.set([veil ? 1 : 0, rand(), big ? 1 : 0, rand()], i * 4);
    sizes[i] = CLOSER * (big ? 1 : veil ? 0.22 : 0.42) * (veil ? 120 + 200 * rand() : 7 + 19 * rand() ** 2.4);
  }
  return { positions, sizes, extra, extraB };
}

/** What the light of the day makes of dust at some height: blue in the shadow, and as gold as the sun where it rises out of it. */
function dustLight(days: Days, p: Params, above: F, shadow: F, facing: F): V3 {
  const c = days.u.color;
  // The more of the ground lies in the sun, the less a cloud of dust stands out before it.
  const day = f(smoothstep(0.35, 0.85, days.u.hour).mul(-0.5).add(1));
  const out = f(smoothstep(shadow.mul(0.93).sub(12), shadow.mul(1.07).add(14), above));
  // Just over the edge of the shadow the sun is a strip on a hill far away.
  const gold = v3(mix(c.low, c.sun, smoothstep(shadow.mul(1.05), shadow.mul(1.5).add(300), above)));
  return v3(v3(c.blue).mul(p.blue).add(v3(c.dim).mul(2)).mul(out.mul(-0.85).add(1)).add(gold.mul(p.gold).mul(facing).mul(out).mul(day)));
}

/** The dust of the Moon: grains that hop as a ring runs under them, and the fountains of fallen stones, which rise and fall without any air to hold them. */
export const dustLayer: ComponentFactory<Params> = {
  type: 'lunarDust',
  version: 1,
  description: 'Dust that hops as the ring of a landing runs through the ground, and the fountains stones throw up that fall for cleared lines: blue in the light of the Earth, gold where they rise into the sun.',
  schema,
  create(ctx, p) {
    const days = daysOf(ctx);
    const { u } = days;
    const calm = ctx.quality.reducedMotion;
    const own = { loft: floatUniform(1), brightness: floatUniform(1) };
    const budget = ctx.quality.detail === 'low' ? 0.5 : 1;
    const each = Math.max(1, Math.round(p.grains * budget));
    const group = new Group();
    group.name = 'dust';

    // ---- grains
    const lie = grainsAt(each);
    /** How high a grain is now. */
    const hop = (home: V3, extra: V4): F => {
      let up = f(float(0));
      for (let i = 0; i < RINGS.most; i++) {
        const ring = v4(u.rings.element(i));
        const away = f(length(v2(home.xz).sub(ring.xy)));
        const age = f(ring.z.sub(away.div(RINGS.speed)).sub(extra.w.mul(0.22)));
        const high = f(mix(float(HOP.least), float(HOP.most), extra.y.mul(extra.y)).mul(ring.w));
        const lasts = f(sqrt(high.max(0.01).mul(8).div(FALL)));
        const t = f(age.div(lasts));
        up = f(up.max(high.mul(4).mul(t).mul(t.oneMinus()).mul(step(0, t)).mul(step(t, 1))));
      }
      return up;
    };
    const wander = (extra: V4, seed: F): F => {
      // Now and then a grain rises by itself where light and shadow meet: the sun charges the dust there.
      const t = f(f(u.time).mul(seed.mul(0.05).add(0.05)).add(extra.z).fract());
      return f(smoothstep(0, 0.3, t).mul(smoothstep(1, 0.45, t)).mul(extra.y.mul(80).add(25)));
    };
    const shadowOf = (extra: V4): F => f(texture(days.shadows, v2(vec2(f(u.at), extra.x))).level(float(0)).r.mul(1000));
    const grains = dotCloud({
      positions: lie.positions,
      sizes: lie.sizes,
      extra: lie.extra,
      seed: 3,
      bloom: 0.12,
      minPixels: 1.1,
      renderOrder: -24,
      haze: { color: '#000000', density: 0 },
      name: 'grains:particles',
      position: (d) => {
        const extra = v4(d.extra);
        const edge = f(exp(shadowOf(extra).div(-70)).mul(step(1, shadowOf(extra))));
        return v3(v3(d.home).add(vec3(0, hop(v3(d.home), extra).add(wander(extra, f(d.seed)).mul(edge)), 0)).mul(CLOSER)) as never;
      },
      light: (d, at) => {
        const extra = v4(d.extra);
        const above = f(v3(at).y.div(CLOSER).sub(v3(d.home).y));
        const shadow = shadowOf(extra);
        const away = v3(v3(at).normalize());
        // One sees a grain only while it is off the ground. The nearer the hour comes to the sun, the more of them glitter.
        const seen = f(smoothstep(1, 16, above));
        const glint = f(sin(f(frameUniforms.time).mul(d.seed.mul(5).add(2)).add(d.seed.mul(97))).mul(0.35).add(0.65));
        const facing = f(dot(away, v3(u.sun)).mul(-0.25).add(0.75));
        return dustLight(days, p, above, shadow, facing).mul(seen).mul(glint).mul(smoothstep(0.3, 0.75, u.hour).mul(-0.36).add(0.6)).mul(calmNode(days, away)).mul(own.loft) as never;
      },
    });

    // ---- fountains
    const { positions, sizes, extra, extraB } = fountains(Math.round(p.great * budget), Math.round(p.small * budget));
    const flight = (extraOf: V4, bOf: V4): { at: V3; above: F; left: F; trait: V4; age: F } => {
      const stone = f(extraOf.x).toInt();
      const fall = v4(u.falls.element(stone as never));
      const trait = v4(u.traits.element(stone as never));
      const great = f(bOf.z);
      const speed = f(extraOf.w.mul(mix(float(FOUNTAIN.small.speed), float(FOUNTAIN.great.speed), great)));
      // The first tenth of a second belongs to the stone; then the slow dust follows the fast.
      const age = f(fall.w.sub(bOf.y.mul(0.12)).max(0));
      const [rise, along] = [f(speed.mul(sin(extraOf.z))), f(speed.mul(cos(extraOf.z)))];
      const above = f(rise.mul(age).sub(age.mul(age).mul(FALL / 2)));
      const lasts = f(rise.mul(2 / FALL));
      const left = f(step(0.001, age).mul(smoothstep(lasts, lasts.mul(0.86), age)).mul(trait.x));
      const out = f(along.mul(age.min(lasts)));
      const turn = f(extraOf.y.add(trait.z.mul(6.283)));
      return { at: v3(fall.xyz.add(vec3(cos(turn).mul(out), above.max(0), sin(turn).mul(out)))), above, left, trait, age };
    };
    const fountain = dotCloud({
      positions,
      sizes,
      extra,
      extraB,
      seed: 9,
      bloom: 0.1,
      minPixels: 1.1,
      maxPixels: 120,
      renderOrder: -23,
      haze: { color: '#000000', density: 0 },
      name: 'fountains:particles',
      position: (d) => v3(flight(v4(d.extra), v4(d.extraB)).at.mul(CLOSER)) as never,
      scale: (d) => {
        const b = v4(d.extraB);
        const { left, age } = flight(v4(d.extra), b);
        // A veil of the finest dust spreads as it flies.
        return f(step(0.004, left).mul(mix(float(1), age.mul(0.2).add(0.4).min(2), b.x))) as never;
      },
      light: (d, at) => {
        const [e, b] = [v4(d.extra), v4(d.extraB)];
        const { above, left, trait, age } = flight(e, b);
        const away = v3(v3(at).normalize());
        const facing = f(dot(away, v3(u.sun)).mul(-0.25).add(0.75));
        const lit = dustLight(days, p, above, f(trait.y), facing);
        // A stone gives its heat back as light for a moment: the dust close to the ground glows and cools.
        const heat = f(exp(age.mul(-2.6)).mul(smoothstep(0, 0.16, age)).mul(exp(above.div(-300))).mul(e.w.oneMinus()));
        const glow = v3(vec3(1, 0.42, 0.12).mul(heat).mul(1.6));
        // What spreads grows thin.
        const thin = f(age.mul(0.2).add(0.4).min(2));
        const much = f(mix(float(1), f(mix(float(0.05), float(0.019), b.z)).div(thin.mul(thin)), b.x));
        // Close to the ground it is so dense that it hides itself.
        const dense = f(smoothstep(-60, mix(float(90), float(420), b.z), above).mul(0.75).add(0.25));
        // The little dust of a small stone would be lost in front of all that land.
        const clear = f(mix(float(2), float(1), b.z));
        return v3(lit.mul(dense).mul(clear).add(glow)).mul(much).mul(left).mul(calmNode(days, away)).mul(b.w.mul(0.7).add(0.5)) as never;
      },
    });
    for (const cloud of [grains, fountain]) {
      cloud.object.position.set(...EYE);
      group.add(cloud.object);
    }
    if (calm) grains.reactive.density.value = 0.5;
    return {
      object: group,
      reactive: { loft: own.loft, brightness: fountain.reactive.brightness },
      update() {
        // Nothing to draw while no stone has fallen.
        fountain.object.visible = days.fallValues.some((v, i) => i < MOST_FALLS && v.w < FOUNTAIN[i < FALLS.great ? 'great' : 'small'].seconds);
      },
      setPresence(v) {
        for (const cloud of [grains, fountain]) cloud.setPresence(v);
      },
      dispose() {
        for (const cloud of [grains, fountain]) cloud.dispose();
        releaseDays(ctx, days);
      },
    };
  },
};
