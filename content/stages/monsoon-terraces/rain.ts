import { float, fract, int, max, mix, mx_noise_float, pow, smoothstep, step, vec3 } from 'three/tsl';
import { dotCloud, scaledCount, seeded, z, zColor, type ComponentFactory, type DotNodes } from '@prismfall/sdk';
import { DROPS } from './director';
import { clock, fall, LAMPLIGHT, lampsNode, now, once, rgb, tint, under } from './nodes';
import { rainCells, rainfall, type RainLot } from './placing';
import { RING, RING_LAYERS, ringNode } from './rings';
import { as, landOf, valley, type F, type V2, type V3, type V4 } from './valley';

const three = (a: number, b: number, c: number) => z.tuple([z.number().min(0), z.number().min(0), z.number().min(0)]).default([a, b, c]);

export const rainSchema = z.object({
  /** Falling drops at High detail: near, middle, far. How far from the eye each lot begins (the last number is where the far one ends). */
  counts: three(1400, 2900, 3000),
  reach: z.tuple([z.number(), z.number(), z.number(), z.number()]).default([33, 60, 108, 200]),
  /** Width of a falling drop and its brightness, lot by lot. */
  width: three(0.045, 0.062, 0.095),
  light: three(0.54, 0.44, 0.3),
  /** Fall in units a second [slowest, fastest], and the time the eye holds a drop: its streak is as long as it falls in it. */
  speed: z.tuple([z.number().positive(), z.number().positive()]).default([26, 33]),
  held: z.number().min(0).default(0.042),
  /** How far the wind drives it sideways for every unit it falls: always, and with a full wind. */
  slant: z.tuple([z.number(), z.number()]).default([0.05, 0.17]),
  /** Rain comes in curtains that pass over the hills: how wide (units), how fast (units a second), and how much thinner it is between them. */
  curtains: z.object({ wide: z.number().positive().default(52), speed: z.number().default(8), thin: z.number().min(0).max(1).default(0.62) }).prefault({}),
  /** Colour of the rain at night, at dawn and by day; how much brighter it is against the moon or the dawn; and lit by a lantern that is carried through it. */
  colors: z.tuple([zColor, zColor, zColor]).default(['#a9c1e6', '#e3bcc4', '#e8f2f2']),
  backlit: z.number().min(0).default(1.7),
  lamp: z.number().min(0).default(2.6),
  /**
   * Where single drops are seen to hit the water: `cells` of it at most (of each of the two sizes of
   * rings), from `near` to `far` units
   * away. Each has a drop that falls, a crown of `crown` droplets (thrown `out` and `up`, units a
   * second) and `ring` points on the first ring, whose size and pace are the mirrors' own (the
   * layer `land`, `water.rings`).
   */
  splash: z
    .object({
      cells: z.number().int().min(0).max(900).default(260),
      near: z.number().default(38),
      far: z.number().default(98),
      crown: z.number().int().min(0).max(16).default(7),
      ring: z.number().int().min(0).max(24).default(9),
      out: z.number().min(0).default(0.75),
      up: z.number().min(0).default(2.3),
      size: z.number().positive().default(0.062),
      light: z.number().min(0).default(0.95),
    })
    .prefault({}),
  /** The drop a landing lets fall: from how high, the crown and the points on its ring, how far they are thrown, their size and light. */
  landing: z
    .object({
      height: z.number().positive().default(17),
      trail: z.number().int().min(1).max(24).default(9),
      crown: z.number().int().min(0).max(60).default(30),
      ring: z.number().int().min(0).max(90).default(48),
      out: z.number().min(0).default(1.55),
      up: z.number().min(0).default(5.2),
      size: z.number().positive().default(0.15),
      light: z.number().min(0).default(1.8),
    })
    .prefault({}),
  /** Pull on what is thrown up, units a second squared. */
  gravity: z.number().positive().default(9.5),
});
export type RainParams = z.infer<typeof rainSchema>;

/** Share of a ring's turn during which the drop that makes it is seen falling. */
const AHEAD = 0.17;

/** What a dot of the cloud is. */
const KIND = { rain: 0, streak: 1, crown: 2, ring: 3, drop: 4, dropCrown: 5, dropRing: 6 } as const;

/** Height of something thrown up at `up`, `age` seconds later (below 0 it has come down). */
export const thrown = (up: number, gravity: number, age: number): number => age * (up - 0.5 * gravity * age);

/**
 * The rain. Fine streaks fall at every depth, in curtains that pass over the hills; on the waters
 * near the viewer single drops are followed to their end, the drop, its ring and a crown of
 * droplets; and a piece that lands lets one large drop fall into a step on its side. All of it is
 * one cloud of dots: a dot knows what it is and works out from the clock where it is.
 */
export const monsoonRain: ComponentFactory<RainParams> = {
  type: 'monsoonRain',
  version: 1,
  description: 'Rain in passing curtains, drops that hit the near waters with a ring and a crown, and the drop of every landing.',
  schema: rainSchema,
  create(ctx, p) {
    const v = valley(ctx);
    const { land, look, rings } = landOf(v, 'monsoonRain');
    const slow = ctx.quality.reducedMotion ? 0.55 : 1;
    const share = (n: number): number => scaledCount(n, ctx.quality.detail, ctx.quality.particles) * (ctx.quality.reducedMotion ? 0.6 : 1);
    const rand = seeded(83);

    const home: number[] = [];
    const sizes: number[] = [];
    const extra: number[] = [];
    const extraB: number[] = [];
    const dot = (x: number, y: number, zz: number, size: number, a: readonly [number, number, number, number], b: readonly [number, number, number, number]): void => {
      home.push(x, y, zz);
      sizes.push(size);
      extra.push(...a);
      extraB.push(...b);
    };

    // Falling rain: [kind, height of the fall, turns a second, phase], [light, 0, 0, 0].
    const calm: RainLot['calm'][] = [
      [15, 23, 0],
      [11, 24, 0.12],
      [8, 24, 0.22],
    ];
    const lots: RainLot[] = [0, 1, 2].map((i) => ({ count: Math.round(share(p.counts[i] as number)), near: p.reach[i] as number, far: p.reach[i + 1] as number, calm: calm[i] as RainLot['calm'] }));
    const rain = rainfall(land, lots, 17);
    for (let i = 0; i < rain.count; i++) {
      const lot = rain.fall[i * 2 + 1] as number;
      const high = rain.fall[i * 2] as number;
      const speed = p.speed[0] + rand() * (p.speed[1] - p.speed[0]);
      dot(rain.foot[i * 3] as number, rain.foot[i * 3 + 1] as number, rain.foot[i * 3 + 2] as number, (p.width[lot] as number) * (0.75 + rand() * 0.5), [KIND.rain, high, (speed * slow) / high, rand()], [(p.light[lot] as number) * (0.55 + rand() * 0.9), speed, 0, 0]);
    }
    // Drops that hit the near water: home is [column, height, row] of the cell; [kind, step, delay, which layer of rings], [cos, sin, out, up].
    const s = p.splash;
    RING_LAYERS.forEach((layer, which) => {
      const big = Math.sqrt(layer.size);
      for (const c of rainCells(land, rings, layer, { near: s.near, far: s.far, count: Math.round(share(s.cells)), seed: 29 + which })) {
        dot(c.ix, c.y, c.iz, s.size * 0.8, [KIND.streak, c.level, 0, which], [0, 0, 0, 0]);
        for (let i = 0; i < s.crown; i++) {
          const a = ((i + rand() * 0.8) / s.crown) * Math.PI * 2;
          // The last one is the drop the water throws straight back up.
          const jet = i === s.crown - 1;
          dot(c.ix, c.y, c.iz, s.size * (jet ? 1.35 : 0.7 + rand() * 0.5), [KIND.crown, c.level, jet ? 0.1 : 0, which], [Math.cos(a), Math.sin(a), jet ? 0 : s.out * (0.6 + rand() * 0.8), s.up * big * (jet ? 1.2 : 0.55 + rand() * 0.5)]);
        }
        for (let i = 0; i < s.ring; i++) {
          const a = ((i + rand() * 0.5) / s.ring) * Math.PI * 2;
          dot(c.ix, c.y, c.iz, s.size * 0.75, [KIND.ring, c.level, 0, which], [Math.cos(a), Math.sin(a), 0, 0]);
        }
      }
    });
    // The drops of landings: [kind, slot, delay or place in the trail, 0], [cos, sin, out, up].
    const l = p.landing;
    for (let slot = 0; slot < DROPS; slot++) {
      for (let i = 0; i < l.trail; i++) dot(0, 0, 0, l.size * (i === 0 ? 1.7 : 1.05 - (0.6 * i) / l.trail), [KIND.drop, slot, i / l.trail, 0], [0, 0, 0, 0]);
      for (let i = 0; i < l.crown; i++) {
        const a = ((i + rand() * 0.7) / l.crown) * Math.PI * 2;
        // Two crowns, one inside the other, and three drops straight up after them.
        const jet = i >= l.crown - 3;
        const inner = i % 3 === 0;
        dot(0, 0, 0, l.size * (jet ? 1.3 - 0.25 * (i - l.crown + 3) : 0.55 + rand() * 0.5), [KIND.dropCrown, slot, jet ? 0.14 + 0.05 * (i - l.crown + 3) : 0, 0], [
          Math.cos(a),
          Math.sin(a),
          jet ? 0.05 : l.out * (inner ? 0.45 : 0.8 + rand() * 0.45),
          l.up * (jet ? 1.3 - 0.2 * (i - l.crown + 3) : inner ? 0.8 + rand() * 0.25 : 0.5 + rand() * 0.35),
        ]);
      }
      for (let i = 0; i < l.ring; i++) {
        const a = ((i + rand() * 0.6) / l.ring) * Math.PI * 2;
        dot(0, 0, 0, l.size * 0.62, [KIND.dropRing, slot, i % 2 === 0 ? 0 : 0.42, 0], [Math.cos(a), Math.sin(a), 0, 0]);
      }
    }

    const rainNow = as<F>(v.u.rain);
    const slant = as<F>(as<F>(v.u.wind).mul(p.slant[1]).add(p.slant[0]));
    const drop = v.director.p.drop;
    /** 1 for dots of a kind. */
    const is = (kind: F, k: number): F => as<F>(step(k - 0.5, kind).mul(step(kind, k + 0.5)));
    const [first, second] = RING_LAYERS;
    const meanSpeed = (p.speed[0] + p.speed[1]) / 2;

    /** Everything about a dot that more than one hook needs. */
    const read = once((d: DotNodes) => {
      const kind = as<F>(d.extra.x);
      // Falling rain.
      const t = as<F>(fract(clock.mul(d.extra.z).add(d.extra.w)));
      const high = as<F>(d.extra.y.mul(t.oneMinus()));
      // The near waters.
      const id = as<V2>(d.home.xz);
      const which = d.extra.w;
      const layer = { seed: as<F>(mix(float(first.seed), float(second.seed), which)), pace: as<F>(mix(float(first.pace), float(second.pace), which)) };
      const wide = as<F>(mix(float(first.size), float(second.size), which));
      const cell = wide.mul(rings.apart);
      const life = layer.pace.mul(rings.life);
      const next = ringNode(rings, layer, id, rainNow, AHEAD);
      const last = ringNode(rings, layer, id, rainNow);
      const middle = (place: V2): V3 => as<V3>(vec3(d.home.x.add(place.x).sub(d.extra.y.mul(RING.shift[0])).mul(cell), d.home.y, d.home.z.add(place.y).sub(d.extra.y.mul(RING.shift[1])).mul(cell)));
      const togo = as<F>(max(float(AHEAD).sub(next.turn), 0).mul(life).mul(meanSpeed));
      const age = as<F>(last.turn.mul(life).sub(d.extra.z));
      const lift = as<F>(age.mul(d.extraB.w.sub(age.mul(p.gravity * 0.5))));
      // The drops of landings.
      const slot = int(d.extra.y.add(0.5));
      const where = as<V4>(v.u.drops.element(slot));
      const force = as<V4>(v.u.dropForce.element(slot));
      const since = as<F>(clock.sub(where.w).sub(drop.fall));
      const above = as<F>(since.negate().mul(l.height / drop.fall).add(d.extra.z.mul(l.height * 0.34)));
      const after = as<F>(since.sub(d.extra.z));
      const push = as<F>(force.x.mul(0.35).add(0.65));
      const lift2 = as<F>(after.mul(d.extraB.w.mul(push).sub(after.mul(p.gravity * 0.5))));
      const run = as<F>(after.max(0).mul(drop.speed));
      return { kind, high, wide, next, last, middle, togo, age, lift, where, force, since, above, after, lift2, push, run };
    });

    const cloud = dotCloud({
      positions: new Float32Array(home),
      sizes: new Float32Array(sizes),
      extra: new Float32Array(extra),
      extraB: new Float32Array(extraB),
      seed: 5,
      bloom: 0.1,
      name: 'rain:particles',
      position: (d) => {
        const o = read(d);
        const away = vec3(d.extraB.x, 0, d.extraB.y);
        const falling = d.home.add(vec3(slant.mul(o.high).negate(), o.high, 0));
        const streak = o.middle(o.next.place).add(vec3(slant.mul(o.togo).negate(), o.togo, 0));
        const hit = o.middle(o.last.place);
        const crown = hit.add(away.mul(d.extraB.z.mul(o.age.max(0)))).add(vec3(0, o.lift.max(0).add(0.03), 0));
        const ring = hit.add(away.mul(o.last.turn.mul(o.wide).mul(rings.reach))).add(vec3(0, 0.04, 0));
        const at = o.where.xyz;
        const big = at.add(vec3(slant.mul(o.above).negate(), o.above.max(0), 0));
        const bigCrown = at.add(away.mul(d.extraB.z.mul(o.push).mul(o.after.max(0)))).add(vec3(0, o.lift2.max(0).add(0.04), 0));
        const bigRing = at.add(away.mul(o.run)).add(vec3(0, 0.05, 0));
        return falling
          .mul(is(o.kind, KIND.rain))
          .add(streak.mul(is(o.kind, KIND.streak)))
          .add(crown.mul(is(o.kind, KIND.crown)))
          .add(ring.mul(is(o.kind, KIND.ring)))
          .add(big.mul(is(o.kind, KIND.drop)))
          .add(bigCrown.mul(is(o.kind, KIND.dropCrown)))
          .add(bigRing.mul(is(o.kind, KIND.dropRing))) as never;
      },
      scale: (d) => {
        const o = read(d);
        // How hard it rains here: in curtains, and never quite the same twice.
        const c = p.curtains;
        const sheet = mx_noise_float(vec3(d.home.x.sub(clock.mul(c.speed)).div(c.wide), d.home.z.div(c.wide * 1.7), clock.mul(0.05)));
        const here = rainNow.mul(mix(float(1 - c.thin), float(1), smoothstep(-0.3, 0.25, sheet)));
        const falling = smoothstep(d.seed.mul(0.94), d.seed.mul(0.94).add(0.06), here);
        const streak = o.next.falls.mul(step(o.next.turn, AHEAD));
        const crown = o.last.falls.mul(step(0, o.age)).mul(step(0, o.lift));
        const ring = o.last.falls;
        const lives = step(0.001, o.force.x);
        const big = step(drop.fall * -1, o.since).mul(step(0, o.above)).mul(step(o.since, drop.fall)).mul(lives);
        const bigCrown = step(0, o.after).mul(step(0, o.lift2)).mul(lives);
        const bigRing = step(0, o.after).mul(step(o.run, o.force.y)).mul(lives);
        return falling
          .mul(is(o.kind, KIND.rain))
          .add(streak.mul(is(o.kind, KIND.streak)))
          .add(crown.mul(is(o.kind, KIND.crown)))
          .add(ring.mul(is(o.kind, KIND.ring)))
          .add(big.mul(is(o.kind, KIND.drop)))
          .add(bigCrown.mul(is(o.kind, KIND.dropCrown)))
          .add(bigRing.mul(is(o.kind, KIND.dropRing))) as never;
      },
      light: (d, at) => {
        const o = read(d);
        const [toDawn, toDay] = now;
        const color = as<V3>(mix(mix(tint(p.colors[0]), tint(p.colors[1]), toDawn), tint(p.colors[2]), toDay));
        const ringFade = pow(o.last.turn.oneMinus(), 1.7).mul(smoothstep(0, 0.06, o.last.turn)).mul(0.62);
        const bigRing = fall(0.3, 1, as<F>(o.run.div(o.force.y.max(0.2)))).mul(float(1).div(o.run.mul(0.35).add(1)));
        const strength = d.extraB.x
          .mul(is(o.kind, KIND.rain))
          .add(is(o.kind, KIND.streak).mul(s.light * 0.75))
          .add(is(o.kind, KIND.crown).mul(s.light))
          .add(ringFade.mul(is(o.kind, KIND.ring)).mul(s.light))
          .add(is(o.kind, KIND.drop).mul(d.extra.z.oneMinus().mul(0.75).add(0.25)).mul(l.light))
          .add(is(o.kind, KIND.dropCrown).mul(l.light))
          .add(bigRing.mul(is(o.kind, KIND.dropRing)).mul(l.light * 0.7));
        // Against the moon, and then against the dawn, every drop is a small lens.
        const behind = under(at, look.moon.azimuth, 46).mul(toDawn.oneMinus()).add(under(at, look.sun.azimuth, 20).mul(toDawn).mul(0.6));
        return color.mul(strength).mul(behind.mul(p.backlit).add(0.8)).add(rgb(LAMPLIGHT).mul(lampsNode(v, at, 2.2).mul(p.lamp).mul(strength))) as never;
      },
      stretch: (d) => {
        const o = read(d);
        const speed = is(o.kind, KIND.rain).mul(d.extraB.y).add(is(o.kind, KIND.streak).mul(meanSpeed)).add(is(o.kind, KIND.drop).mul((l.height / drop.fall) * 0.8));
        const down = vec3(slant, -1, 0).mul(speed.mul(p.held));
        // Droplets are drawn out a little on their way.
        const flying = is(o.kind, KIND.crown).mul(d.extraB.w.sub(o.age.mul(p.gravity))).add(is(o.kind, KIND.dropCrown).mul(d.extraB.w.mul(o.push).sub(o.after.mul(p.gravity))));
        return down.add(vec3(0, flying.mul(p.held * 0.7), 0)) as never;
      },
    });
    return { object: cloud.object, reactive: { brightness: cloud.reactive.brightness, density: cloud.reactive.density }, setPresence: cloud.setPresence, dispose: cloud.dispose };
  },
};
