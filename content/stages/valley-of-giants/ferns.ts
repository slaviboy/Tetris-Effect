import { cameraPosition, float, int, length, max, mix, normalize, sin, smoothstep, vec2, vec3 } from 'three/tsl';
import { clearFrontMotion, dotCloud, floatUniform, scaledCount, seeded, z, zColor, type ComponentFactory } from '@prismfall/sdk';
import { ASKED, cast, firstLight, frontLight, fullLight, fullness, giants, groundWave, meadowWind, parted, put3, put4, stepLean, throughAir, throughTheNight, tint, tremor, walkersAt, type F, type Giants, type Sway, type Tip, type V2, type V3 } from './shared';
import { distanceOf, ramp, spotAt, type Valley } from './valley';

const pair = z.tuple([z.number(), z.number()]);
const leaf = (base: string, tip: string) => z.object({ base: zColor.default(base), tip: zColor.default(tip) }).prefault({});

const schema = z.object({
  /**
   * The large ferns in front: how many, how long their fronds are (units), how many fronds each has,
   * how far to the side of the board they stand (degrees) and between which distances; dots along a
   * frond's stem, pairs of leaflets along it, dots on the longest leaflet, and the diameter of a dot
   * at the stem's foot and at a leaflet's tip (units).
   */
  near: z
    .object({
      count: z.number().int().min(0).max(120).default(32),
      frond: pair.default([3.8, 5.8]),
      fronds: pair.default([8, 11]),
      azimuth: pair.default([15.5, 45]),
      distance: pair.default([32.5, 52]),
      stem: z.number().int().min(2).max(40).default(15),
      leaflets: z.number().int().min(1).max(40).default(15),
      dots: z.number().int().min(1).max(10).default(5),
      size: pair.default([0.125, 0.092]),
    })
    .prefault({}),
  /** The meadow behind them, with the same fields: the same plants, smaller in the picture and drawn with fewer dots, which grow with distance so that they stay to be seen. */
  middle: z
    .object({
      count: z.number().int().min(0).max(3000).default(265),
      frond: pair.default([3, 4.8]),
      fronds: pair.default([6, 8]),
      azimuth: pair.default([12.5, 47]),
      distance: pair.default([49, 128]),
      stem: z.number().int().min(1).max(40).default(3),
      leaflets: z.number().int().min(1).max(40).default(4),
      dots: z.number().int().min(1).max(10).default(2),
      size: pair.default([0.14, 0.115]),
    })
    .prefault({}),
  /** And out to where the plain goes into the haze, thinner and thinner. */
  far: z
    .object({
      count: z.number().int().min(0).max(3000).default(700),
      frond: pair.default([2.8, 4.8]),
      fronds: pair.default([4, 6]),
      azimuth: pair.default([12, 48]),
      distance: pair.default([112, 345]),
      stem: z.number().int().min(1).max(40).default(1),
      leaflets: z.number().int().min(1).max(40).default(1),
      dots: z.number().int().min(1).max(10).default(1),
      size: pair.default([0.14, 0.115]),
    })
    .prefault({}),
  /** Low young ferns where the board stands: the middle is left open for it, but it is no lawn. With the same fields, and how much of the light they get down there (share): they must never compete with the blocks. */
  carpet: z
    .object({
      count: z.number().int().min(0).max(1000).default(118),
      frond: pair.default([1.3, 2.3]),
      fronds: pair.default([4, 6]),
      azimuth: pair.default([0, 14]),
      distance: pair.default([33, 104]),
      stem: z.number().int().min(1).max(40).default(2),
      leaflets: z.number().int().min(1).max(40).default(3),
      dots: z.number().int().min(1).max(10).default(1),
      size: pair.default([0.115, 0.095]),
      shade: z.number().min(0).max(1).default(0.62),
    })
    .prefault({}),
  /** Horsetails: jointed stems with whorls of thin branches, in groups near the water; their height (units). */
  horsetails: z.object({ count: z.number().int().min(0).max(80).default(24), height: pair.default([3.2, 5.8]) }).prefault({}),
  /** Colours in the shade below and at the tips, at night, at first light and in the full morning, as the picture shows them. */
  night: leaf('#0b2021', '#4f8c89'),
  rose: leaf('#15251f', '#6f8f74'),
  gold: leaf('#1d3614', '#a9b84a'),
  /** The tips that stand against the light: the colour of their edge at night, at first light and in the full morning, and how many have one (share). */
  rim: z.object({ night: zColor.default('#a3d2c4'), rose: zColor.default('#f4b6b4'), gold: zColor.default('#ffe28e'), share: z.number().min(0).max(1).default(0.24) }).prefault({}),
  /** The wind's gusts run over the meadow as bands of turned leaves, and so does the wave after a QUAD: how much paler they are. */
  gusts: z.number().min(0).default(0.75),
  bowed: z.number().min(0).default(0.9),
  /** How far the wind, a giant's step, a body that passes, the wave after a QUAD and a clear front move them (share of a frond's length). */
  sway: z
    .object({
      wind: z.number().min(0).default(0.17),
      step: z.number().min(0).default(0.5),
      body: z.number().min(0).default(0.2),
      wave: z.number().min(0).default(0.42),
      clear: z.number().min(0).default(0.26),
    })
    .prefault({}),
  /** How much more of the haze lies over them than over the ground they stand on (a power of what comes through). */
  haze: z.number().min(0).default(1.35),
  /** What a clear lights up as it passes: the leaves' colour then at night and by day, and how much of it they take. */
  clearWave: z.object({ night: zColor.default('#96ffd2'), day: zColor.default('#fff2a0'), lighten: z.number().min(0).max(1).default(0.85) }).prefault({}),
  /** What a heavy step shakes off them, a soft ring of light that runs out from the foot: how much of the edge's colour the leaves take. */
  tremor: z.number().min(0).max(1).default(0.8),
  seed: z.number().int().default(23),
});
type Params = z.infer<typeof schema>;

export interface FernLayout {
  readonly count: number;
  readonly home: Float32Array;
  readonly size: Float32Array;
  /** How freely it moves (0 at the foot .. 1 at a tip), its tone (0 in the shade .. 1 in the light), the first of the walkers it asks for, a phase. */
  readonly a: Float32Array;
  /** Foot of its plant (x, z), length it swings with (units), share of the bright edge. */
  readonly b: Float32Array;
  readonly tips: readonly Tip[];
  readonly plants: number;
}

interface Dot {
  x: number;
  y: number;
  z: number;
  size: number;
  free: number;
  tone: number;
  phase: number;
  fx: number;
  fz: number;
  reach: number;
  rim: number;
  asks: number;
  far: number;
}

/**
 * Lays the meadow's plants out as dots. A frond is an arc: it rises from the crown, leans over and
 * droops at its tip; its leaflets stand off it in pairs, longest a third of the way up, each a
 * short row of dots. Nothing here is a mesh or a silhouette, only points along those arcs.
 */
export function layFerns(p: Pick<Params, 'near' | 'middle' | 'far' | 'carpet' | 'horsetails'>, valley: Valley, seed: number, amount: number, asks: (x: number, z: number) => number): FernLayout {
  const rand = seeded(seed * 5171);
  const between = (r: readonly [number, number]): number => r[0] + (r[1] - r[0]) * rand();
  const dots: Dot[] = [];
  const tips: Tip[] = [];
  let plants = 0;
  // Fewer dots: some fewer plants, each with some fewer dots.
  const thin = Math.sqrt(Math.max(0.05, amount));

  /** `open`: its tips stand free, where light catches them and spores rest. */
  const frond = (fx: number, fy: number, fz: number, heading: number, long: number, rise: number, kind: Params['near'], big: number, walker: number, shade: number, open: boolean): void => {
    const stem = Math.max(1, Math.round(kind.stem * thin));
    const pairs = Math.max(1, Math.round(kind.leaflets * thin));
    const across = 0.21 + 0.05 * rand();
    const size = kind.size;
    const hx = Math.sin(heading);
    const hz = Math.cos(heading);
    // The arc: up and outward, over, and down again at the tip.
    const p1 = [long * 0.3 * (1.4 - rise), long * (0.52 + 0.34 * rise)] as const;
    const p2 = [long * (0.98 - 0.26 * rise), long * (0.16 + 0.42 * rise)] as const;
    const twist = (rand() - 0.5) * 0.5;
    const phase = rand() * 6.28;
    const at = (s: number): readonly [number, number, number, number] => {
      const a = 2 * s * (1 - s);
      const b = s * s;
      const out = a * p1[0] + b * p2[0];
      const up = a * p1[1] + b * p2[1];
      const dOut = 2 * (1 - s) * p1[0] + 2 * s * (p2[0] - p1[0]);
      const dUp = 2 * (1 - s) * p1[1] + 2 * s * (p2[1] - p1[1]);
      const l = Math.max(1e-6, Math.hypot(dOut, dUp));
      return [out, up, dOut / l, dUp / l];
    };
    const put = (out: number, up: number, side: number, wide: number, s: number, own: number, rim: number): void => {
      const x = fx + hx * out - hz * side;
      const zz = fz + hz * out + hx * side;
      // Far out one dot is a whole frond, and its shaded side is hidden behind the lit ones.
      const tone = own + (1 - own) * 0.75 * ramp(70, 210, distanceOf(x, zz));
      dots.push({ x, y: fy + up, z: zz, size: wide * big, free: Math.pow(s, 1.35), tone: Math.min(1, Math.max(0, tone * shade)), phase, fx, fz, reach: long, rim: open ? rim : 0, asks: walker, far: distanceOf(x, zz) });
    };
    for (let i = 0; i < stem; i++) {
      const s = (i + 0.4) / stem;
      const [out, up] = at(s);
      put(out, up, 0, size[0] * (1 - 0.4 * s), s, 0.12 + 0.5 * s, 0);
    }
    for (let k = 0; k < pairs; k++) {
      const s = 0.09 + (0.89 * (k + 0.5)) / pairs;
      const [out, up, dOut, dUp] = at(s);
      // Longest a third of the way up, shorter towards the crown, tapering evenly to the tip.
      const wide = long * across * ramp(-0.06, 0.26, s) * Math.pow(1 - s, 0.82);
      const n = Math.max(1, Math.round((wide / (long * across)) * kind.dots));
      for (const side of [-1, 1] as const) {
        for (let j = 1; j <= n; j++) {
          const q = j / n;
          const w = wide * q;
          // They lean towards the tip and hang a little.
          const lean = w * 0.42;
          const hang = 0.16 * w * q + side * twist * w * 0.4;
          put(out + dOut * lean, up + dUp * lean - hang, side * w * 0.92, size[0] * 0.92 + (size[1] - size[0] * 0.92) * q, Math.min(1, s + 0.1 * q), 0.26 + 0.42 * s + 0.36 * q, q > 0.99 || s > 0.9 ? rand() : 0);
        }
      }
    }
    const [out, up] = at(1);
    put(out, up, 0, size[1], 1, 1, 1);
    if (open) tips.push({ x: fx + hx * out, y: fy + up, z: fz + hz * out, foot: [fx, fz], reach: long, asks: walker, phase });
  };

  const place = (range: Params['near'], away: number, near: boolean): readonly [number, number] | null => {
    const { azimuth, distance } = range;
    for (let tries = 0; tries < 60; tries++) {
      const side = rand() < (near ? 0.6 : 0.54) ? -1 : 1;
      const az = side * (azimuth[0] + (azimuth[1] - azimuth[0]) * Math.pow(rand(), near ? 0.8 : 1));
      // Evenly over the ground, somewhat thinner far out.
      const share = near ? rand() : Math.pow(rand(), 0.8);
      // The outer edge of a belt is ragged, so that no line shows where it ends.
      if (!near && rand() < ramp(0.55, 1, share) * 0.85) continue;
      const d = distance[0] + (distance[1] - distance[0]) * share;
      const at = spotAt(az, d);
      if (valley.shore(at.x, at.z) < away) continue;
      // The near bank on the right stays low and open: the river and the comet's picture in it lie behind.
      if (near && side > 0 && d > 36 && az > 23) continue;
      return [at.x, at.z];
    }
    return null;
  };

  const fern = (x: number, zz: number, range: Params['near'], big: number, shade = 1): void => {
    const walker = asks(x, zz);
    const y = valley.height(x, zz) - 0.12;
    const age = 0.72 + 0.28 * rand();
    const fronds = Math.max(4, Math.round(between(range.fronds) * age));
    const turn = rand() * Math.PI * 2;
    for (let i = 0; i < fronds; i++) {
      const heading = turn + ((i + 0.6 * (rand() - 0.5)) / fronds) * Math.PI * 2;
      // The inner fronds stand, the outer ones lie over.
      const rise = i % 3 === 0 ? 0.75 + 0.25 * rand() : 0.12 + 0.5 * rand();
      frond(x, y, zz, heading, between(range.frond) * age, rise, range, big, walker, (0.72 + 0.38 * rand()) * shade, shade === 1);
    }
    plants++;
  };

  for (let i = 0; i < Math.round(p.near.count * thin); i++) {
    const at = place(p.near, 1.2, true);
    if (at) fern(at[0], at[1], p.near, 1);
  }
  for (const belt of [p.middle, p.far]) {
    for (let i = 0; i < Math.round(belt.count * thin); i++) {
      const at = place(belt, 1.4, false);
      if (at) fern(at[0], at[1], belt, Math.pow(Math.max(1, distanceOf(at[0], at[1]) / 50), 0.68));
    }
  }

  // Horsetails, in loose groups by the water.
  const groups: (readonly [number, number])[] = [];
  for (let i = 0; i < 6; i++) {
    for (let tries = 0; tries < 60; tries++) {
      const side = i === 0 ? 1 : -1;
      const at = spotAt(side * (side > 0 ? 30 + 12 * rand() : 18 + 26 * rand()), side > 0 ? 84 + 40 * rand() : 40 + 40 * rand());
      const shore = valley.shore(at.x, at.z);
      if (shore < 1 || (side > 0 && shore > 12)) continue;
      groups.push([at.x, at.z]);
      break;
    }
  }
  for (let i = 0; i < Math.round(p.horsetails.count * thin) && groups.length > 0; i++) {
    const [gx, gz] = groups[i % groups.length] as readonly [number, number];
    const x = gx + (rand() - 0.5) * 7;
    const zz = gz + (rand() - 0.5) * 7;
    if (valley.shore(x, zz) < 0.4) continue;
    plants++;
    const y = valley.height(x, zz) - 0.1;
    const tall = between(p.horsetails.height);
    const lean = rand() * 6.28;
    const bow = tall * 0.2 * rand();
    const joints = Math.max(5, Math.round((tall / 0.62) * Math.min(1, 0.6 + 0.4 * thin)));
    const walker = asks(x, zz);
    const phase = rand() * 6.28;
    const add = (s: number, side: number, turn: number, up: number, size: number, tone: number, rim: number): void => {
      const o = bow * s * s;
      const dx = Math.cos(lean) * o + Math.cos(turn) * side;
      const dz = Math.sin(lean) * o + Math.sin(turn) * side;
      dots.push({ x: x + dx, y: y + s * tall + up, z: zz + dz, size, free: Math.pow(Math.min(1, s), 1.7), tone, phase, fx: x, fz: zz, reach: tall * 0.7, rim, asks: walker, far: distanceOf(x + dx, zz + dz) });
    };
    for (let j = 0; j < joints; j++) {
      const s = (j + 0.5) / joints;
      add(s, 0, 0, 0, 0.15 * (1 - 0.35 * s), 0.35 + 0.5 * s, 0);
      add(s + 0.3 / joints, 0, 0, 0, 0.11 * (1 - 0.35 * s), 0.28 + 0.4 * s, 0);
      add(s + 0.6 / joints, 0, 0, 0, 0.11 * (1 - 0.35 * s), 0.28 + 0.4 * s, 0);
      if (s < 0.22) continue;
      const long = 0.95 * Math.pow(1 - s, 0.7) + 0.12;
      const turn = rand() * 6.28;
      for (let k = 0; k < 6; k++) for (let q = 1; q <= (long > 0.55 ? 3 : 2); q++) add(s, (long * q) / (long > 0.55 ? 3 : 2), turn + (k * Math.PI) / 3, 0.11 * long * q, 0.085, 0.4 + 0.5 * s, q >= 2 ? rand() * 0.8 : 0);
    }
    add(1, 0, 0, 0.1, 0.12, 0.8, 0.5);
    tips.push({ x: x + Math.cos(lean) * bow, y: y + tall + 0.12, z: zz + Math.sin(lean) * bow, foot: [x, zz], reach: tall * 0.7, asks: walker, phase });
  }

  for (let i = 0; i < Math.round(p.carpet.count * thin); i++) {
    const at = place(p.carpet, 1.4, false);
    if (at) fern(at[0], at[1], p.carpet, 1, p.carpet.shade);
  }

  // Laid over one another from the far ones to the near ones.
  dots.sort((p1, p2) => p2.far - p1.far);
  const n = dots.length;
  const out = { count: n, home: new Float32Array(n * 3), size: new Float32Array(n), a: new Float32Array(n * 4), b: new Float32Array(n * 4), tips, plants };
  dots.forEach((d, i) => {
    put3(out.home, i, d.x, d.y, d.z);
    out.size[i] = d.size;
    put4(out.a, i, d.free, d.tone, d.asks, d.phase);
    put4(out.b, i, d.fx, d.fz, d.reach, d.rim);
  });
  return out;
}

/** Where a dot of a plant is now: bent by the wind, by steps, by whoever passes, and by the waves that cross the meadow. */
export function bent(g: Giants, home: V3, foot: V2, free: F, reach: F, asks: F, phase: F, time: F, s: Sway): V3 {
  const out = cast<V2>(normalize(foot.sub(cameraPosition.xz)));
  const far = cast<F>(length(foot.sub(cameraPosition.xz)));
  const near = parted(g, foot, time, int(asks), ASKED);
  const lean = meadowWind(cast<V2>(foot.add(home.xz.sub(foot).mul(0.35))), time)
    .mul(s.wind)
    .add(stepLean(g, foot, time).mul(s.step))
    .add(near.push.mul(s.body))
    .add(out.mul(clearFrontMotion(home).mul(s.clear)))
    .sub(out.mul(groundWave(g, far, time).mul(s.wave)));
  // However hard it is pushed, a stem only bends so far.
  const much = length(lean).add(1e-4);
  const held = cast<V2>(lean.div(much).mul(float(1).sub(much.mul(-1.35).exp()).mul(0.9)));
  const bend = free.mul(reach);
  const flutter = sin(time.mul(phase.mul(0.31).add(1.7)).add(phase.mul(7)).add(home.y.mul(1.9))).mul(free.mul(0.035));
  const down = held.x.mul(held.x).add(held.y.mul(held.y)).mul(-0.42).mul(bend);
  return cast<V3>(home.add(vec3(held.x.mul(bend).add(flutter), down.sub(near.body.mul(bend).mul(0.35)), held.y.mul(bend).add(flutter.mul(0.6)))));
}

/** The meadow in the foreground: ferns and horsetails as dots along their arcs, bent by wind, steps and waves. */
export const ferns: ComponentFactory<Params> = {
  type: 'giantsFerns',
  version: 1,
  description: 'Ferns and horsetails as dots along their fronds: they sway, swing aside where a giant treads or passes, bow to the wave after a QUAD, and their tips lighten as a clear front goes through.',
  schema,
  create(ctx, p) {
    const g = giants(ctx);
    const time = cast<F>(ctx.uniforms.time);
    const amount = scaledCount(1000, ctx.quality.detail, ctx.quality.particles) / 1000;
    const laid = layFerns(p, g.valley, p.seed, amount, (x, zz) => walkersAt(g, x, zz, 62));
    const larger = fullness(amount);
    g.tips = laid.tips;
    const calm = ctx.quality.reducedMotion ? 0.4 : 1;
    const u = { wind: floatUniform(1), light: floatUniform(1), lighten: floatUniform(1) };
    const s = { wind: u.wind.mul(p.sway.wind * calm), step: float(p.sway.step * calm), body: float(p.sway.body * calm), wave: float(p.sway.wave * calm), clear: float(p.sway.clear) } as unknown as Sway;
    g.sway = s;
    const cloud = dotCloud({
      positions: laid.home,
      sizes: laid.size.map((size) => size * larger),
      extra: laid.a,
      extraB: laid.b,
      seed: p.seed,
      blend: 'normal',
      minPixels: 1.4,
      haze: { color: '#000000', density: 1e-6 },
      position: (dot) => bent(g, dot.home, cast<V2>(dot.extraB.xy), cast<F>(dot.extra.x), cast<F>(dot.extraB.z), cast<F>(dot.extra.z), cast<F>(dot.extra.w), time, s),
      light: (dot, at) => {
        const first = firstLight(g);
        const full = fullLight(g);
        const tone = dot.extra.y;
        const leafy = (c: { base: string; tip: string }): V3 => cast<V3>(mix(tint(c.base), tint(c.tip), tone.mul(tone)));
        let c = cast<V3>(mix(mix(leafy(p.night), leafy(p.rose), first), leafy(p.gold), full));
        // Some leaflets stand against the light.
        const edge = smoothstep(1 - p.rim.share, 1, dot.extraB.w);
        c = cast<V3>(mix(c, mix(mix(tint(p.rim.night), tint(p.rim.rose), first), tint(p.rim.gold), full), edge.mul(tone).mul(mix(float(0.6), float(1), full))));
        // Those bent towards the light turn paler as they go.
        const moved = length(at.sub(dot.home)).div(dot.extraB.z);
        const gust = length(meadowWind(cast<V2>(dot.extraB.xy), time)).mul(u.wind).mul(p.gusts);
        const bowed = groundWave(g, cast<F>(length(dot.extraB.xy.sub(cameraPosition.xz))), time).mul(p.bowed);
        c = cast<V3>(c.mul(moved.mul(0.6).add(gust.add(bowed).mul(tone)).add(0.8)).mul(u.light));
        const shaken = tremor(g, cast<V2>(dot.home.xz), time).mul(p.tremor);
        const passing = frontLight(dot.home, time).mul(p.clearWave.lighten).mul(u.lighten);
        const lit = mix(tint(p.clearWave.night, 0.8), tint(p.clearWave.day, 1.15), first);
        c = cast<V3>(mix(c, lit, max(passing, shaken).mul(tone.mul(0.75).add(0.25)).min(0.92)));
        // Into the haze of the plain.
        const dist = length(at.sub(cameraPosition));
        const air = mix(mix(g.air.night.low, g.air.rose.low, first), g.air.gold.low, full);
        c = cast<V3>(mix(air, c, throughAir(g, cast<F>(dist)).pow(p.haze)));
        return throughTheNight(g, cast<V3>(max(c, 0)));
      },
      opacity: (dot) => cast<F>(mix(float(0.97), float(0.4), smoothstep(80, 340, length(vec2(dot.home.x, dot.home.z).sub(cameraPosition.xz))))),
      renderOrder: 0.5,
      name: 'ferns:particles',
    });
    return {
      object: cloud.object,
      reactive: { wind: u.wind, light: u.light, lighten: u.lighten },
      setPresence(v) {
        cloud.setPresence(v);
      },
      dispose() {
        cloud.dispose();
        g.tips = [];
        g.sway = null;
      },
    };
  },
};
