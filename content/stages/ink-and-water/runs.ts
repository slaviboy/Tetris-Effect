import { cos, clamp, float, fract, max, mix, sin, smoothstep, step, tan, uniform, vec2, vec3 } from 'three/tsl';
import { dotCloud, floatUniform, scaledCount, seeded, z, type DotCloud, type DotNodes, type EnvironmentContext } from '@prismfall/sdk';
import { edgeAt, runsOf, type Placed, type Run } from './cards';
import { as, asPaint, DEG, EYE, fieldAt, GLOW, grainAt, lagNode, mistNode, paintedNode, PIXEL, turnNodes, wetNode, type F, type Sheet, type V2, type V3, type V4 } from './sheet';

/**
 * Water in the flutes.
 *
 * These cliffs were cut by rain, and the script has followed the way it takes: a few hundred curves,
 * each from under a crest down its own gully to where a nearer ridge hides it or the lake takes it.
 * Fine dots run down them without end. A few deep gullies always carry water; after a clear the wet
 * brush goes over the picture, and behind it all of them pour and run dry again: one line wets a
 * mountain, four lines hang every flute with a waterfall. Some runs the manifest names are real
 * falls, broad and always full.
 *
 * It is light in the dark by night, and by day what a painter leaves blank: shell white between
 * black rocks.
 */

const zFall = z.object({
  card: z.string(),
  /** Which of the card's runs. */
  run: z.number().int().min(0),
  /** Its width at the foot (degrees), and how many times the dots of a common run it gets. */
  width: z.number().positive().default(0.7),
  share: z.number().positive().default(7),
});

export const zRuns = z
  .object({
    /** Falling dots at High detail. */
    count: z.number().int().min(0).max(80_000).default(26_000),
    /** Diameter of a dot (pixels of a 1080-line picture), and widths of a run at its head and at its foot (degrees). */
    size: z.number().positive().default(1.25),
    width: z.tuple([z.number().min(0), z.number().min(0)]).default([0.05, 0.17]),
    /** Seconds water takes for ten degrees of the picture. */
    seconds: z.number().positive().default(3.6),
    /** Share of the runs that always carry water, the deeper gullies first, and how much. */
    always: z.number().min(0).max(1).default(0.083),
    trickle: z.number().min(0).max(1).default(0.55),
    /** Light at night, white by day. */
    glow: z.number().min(0).default(0.8),
    white: z.number().min(0).max(1).default(0.72),
    falls: z.array(zFall).max(8).default([]),
  })
  .prefault({});
export type RunParams = z.infer<typeof zRuns>;

export interface RunDots {
  readonly count: number;
  /** Azimuth and elevation of the run's head (degrees), distance. */
  readonly homes: Float32Array;
  readonly sizes: Float32Array;
  /** The other three points of its curve, from its head: (az, el, az), (el, az, el), and when the dot leaves the head (0..1). */
  readonly bend: Float32Array;
  readonly more: Float32Array;
  /** Falls down the run a second; place across it (degrees at the foot); water it always carries (0..1); group and a tenth of its share of the card (packed). */
  readonly pace: Float32Array;
}

/** Which of the runs are falls, and how much water each always has. */
export function watersOf(runs: readonly Run[], p: RunParams): { fall: z.infer<typeof zFall> | null; flow: number }[] {
  const falls = runs.map((r) => p.falls.find((f) => f.card === r.card.name && f.run === r.number) ?? null);
  // Evenly scattered over the runs, the deeper gullies first.
  const lot = (r: Run): number => ((r.number * 0.618034 + r.card.phase) % 1) * 0.7 + (1 - r.strength) * 0.3;
  const others = runs.filter((_, i) => !falls[i]).sort((a, b) => lot(a) - lot(b));
  const wet = new Set(others.slice(0, Math.round(others.length * p.always)));
  return runs.map((r, i) => ({ fall: falls[i]!, flow: falls[i] ? 1 : wet.has(r) ? p.trickle : 0 }));
}

export function layRuns(runs: readonly Run[], p: RunParams, count: number, seed: number): RunDots {
  const rand = seeded(seed * 53 + 9);
  const kinds = watersOf(runs, p);
  const weight = runs.map((r, i) => r.length * (0.45 + r.strength) * (1 - r.card.spec.haze * 0.6) * (kinds[i]!.fall?.share ?? 1));
  const all = weight.reduce((a, b) => a + b, 0);
  const n = all > 0 ? count : 0;
  const out: RunDots = { count: n, homes: new Float32Array(n * 3), sizes: new Float32Array(n), bend: new Float32Array(n * 3), more: new Float32Array(n * 4), pace: new Float32Array(n * 4) };
  let i = 0;
  let sum = 0;
  runs.forEach((run, k) => {
    sum += weight[k]!;
    const end = k === runs.length - 1 ? n : Math.round((sum / all) * n);
    const { distance } = run.card.spec;
    const [a, b, c, d] = run.points as [readonly [number, number], readonly [number, number], readonly [number, number], readonly [number, number]];
    const { fall, flow } = kinds[k]!;
    const wide = fall ? fall.width : p.width[0] + (p.width[1] - p.width[0]) * run.strength;
    const beside = edgeAt(run.card, (a[0] + d[0]) / 2);
    for (; i < end; i++) {
      // Threads: water keeps to its lanes.
      const lane = Math.floor(rand() * (fall ? 9 : 3));
      const across = ((lane + 0.5) / (fall ? 9 : 3)) * 2 - 1 + (rand() + rand() - 1) * (fall ? 0.13 : 0.4);
      out.homes.set([a[0], a[1], distance * 0.996], i * 3);
      out.sizes[i] = distance * PIXEL * p.size * (0.7 + Math.pow(rand(), 2) * 1.2);
      out.bend.set([b[0] - a[0], b[1] - a[1], c[0] - a[0]], i * 3);
      out.more.set([c[1] - a[1], d[0] - a[0], d[1] - a[1], rand()], i * 4);
      out.pace.set([(10 / Math.max(2.5, run.length) / p.seconds) * (0.85 + ((lane * 0.37 + k * 0.17) % 1) * 0.35), across * wide * 0.5, flow * beside, run.card.group + 0.9 * Math.min(1, beside * (1 - run.card.spec.haze))], i * 4);
    }
  });
  return out;
}

/** How far down its run a drop is after a share of its time: it leaves the crest slowly and gathers pace. */
export const dropped = (t: number): number => t * (0.45 + 0.55 * t);
export const droppedNode = (t: F): F => as<F>(t.mul(t.mul(0.55).add(0.45)));

/** TSL twin of `runAt`, from the run's head on (`bend` and `more` as `layRuns` writes them): where a drop is, and which way it falls there, in degrees to a whole run. */
export function curveNode(bend: V3, more: V4, down: F): { at: V2; way: V2 } {
  const b1 = vec2(bend.x, bend.y);
  const b2 = vec2(bend.z, more.x);
  const b3 = vec2(more.y, more.z);
  const u = float(1).sub(down);
  return {
    at: as<V2>(b1.mul(u.mul(u).mul(down).mul(3)).add(b2.mul(u.mul(down).mul(down).mul(3))).add(b3.mul(down.mul(down).mul(down)))),
    way: as<V2>(b1.mul(u.mul(u).mul(3).sub(u.mul(down).mul(6))).add(b2.mul(u.mul(down).mul(6).sub(down.mul(down).mul(3)))).add(b3.mul(down.mul(down).mul(3)))),
  };
}

export function runsCloud(s: Sheet, cards: readonly Placed[], p: RunParams, quality: EnvironmentContext['quality'], seed: number): { cloud: DotCloud; speed: ReturnType<typeof floatUniform>; glow: ReturnType<typeof floatUniform>; surge(strength: number): void; update(dt: number): void } {
  const count = scaledCount(p.count, quality.detail, quality.particles);
  const dots = layRuns(runsOf(cards), p, count, seed);
  const fuller = Math.min(1.6, Math.sqrt(p.count / Math.max(1, count)));
  const calm = quality.reducedMotion ? 0.45 : 1;
  const clock = uniform(0);
  const speed = floatUniform(1);
  const glow = floatUniform(1);
  let rush = 0;

  const nodes = (d: DotNodes) => {
    const t = as<F>(fract(d.extra.w.add(clock.mul(d.extraB.x))));
    const down = droppedNode(t);
    const { at: curve, way } = curveNode(d.color, d.extra, down);
    // A fall is a broad ribbon that wavers a little, never parts, and bursts where it strikes the lake.
    const broad = smoothstep(0.8, 1, d.extraB.z);
    const spread = down.mul(0.7).add(0.3).add(broad.mul(smoothstep(0.9, 1, down).mul(1.3).add(sin(down.mul(17).add(d.home.x)).mul(0.13)).add(sin(down.mul(41).sub(clock.mul(1.7))).mul(0.06))));
    const az = as<F>(d.home.x.add(curve.x).add(d.extraB.y.mul(spread)));
    const el = as<F>(d.home.y.add(curve.y));
    const distance = as<F>(d.home.z);
    const field = fieldAt(s, az, el);
    const turn = turnNodes(s, as<F>(field.x), lagNode(s, distance));
    const mist = mistNode(s, az, el, as<F>(float(1).sub(down).mul(1.4).add(0.25)), 0.4);
    const group = d.extraB.w.floor();
    const beside = d.extraB.w.sub(group).div(0.9);
    const { painted } = paintedNode(s, as<F>(group), as<F>(down.mul(0.3).add(0.6)));
    const wet = wetNode(s, az, as<F>(down.mul(0.8)));
    // The more water, the more of the dots are drops; each comes in at its own share of it.
    const flow = max(d.extraB.z, wet.mul(1.15).mul(beside));
    const own = fract(d.extra.w.mul(37.7));
    const shown = smoothstep(own.mul(0.95), own.mul(0.95).add(0.12), flow);
    // Clots of water travel down each run.
    const lane = d.home.x.mul(0.137).add(d.home.y.mul(0.071));
    const clot = grainAt(s, as<F>(lane.add(d.extraB.y.mul(0.6)).add(clock.mul(0.011))), as<F>(down.mul(0.7).sub(clock.mul(0.09)).add(lane.mul(3)))).y;
    const ends = smoothstep(0, 0.06, down).mul(smoothstep(1, 0.86, down));
    const body = smoothstep(0.3, 0.62, clot).mul(mix(float(0.65), float(0.25), broad)).add(mix(float(0.35), float(0.75), broad)).mul(ends).mul(shown).mul(painted).mul(beside).mul(float(1).sub(smoothstep(0.25, 0.7, mist))).mul(float(1).sub(smoothstep(0.35, 0.9, field.y).mul(0.75)));
    const cover = as<F>(body.mul(turn.ink).mul(p.white).clamp(0, 1));
    const shine = as<F>(body.mul(turn.night).mul(p.glow).mul(glow).mul(wet.mul(0.6).add(0.75)).div(GLOW).clamp(0, 1));
    return { az, el, distance, down, way, cover, shine };
  };
  let last: { d: DotNodes; n: ReturnType<typeof nodes> } | null = null;
  const of = (d: DotNodes) => {
    if (last?.d !== d) last = { d, n: nodes(d) };
    return last.n;
  };

  const cloud = dotCloud({
    positions: dots.homes,
    sizes: dots.sizes,
    colors: dots.bend,
    extra: dots.more,
    extraB: dots.pace,
    seed: 13,
    blend: 'normal',
    minPixels: 1.05,
    haze: { color: '#000000', density: 1e-6 },
    name: 'ink:runs',
    renderOrder: -19,
    position: (d) => {
      const { az, el, distance } = of(d);
      const a = az.mul(DEG);
      return as<V3>(vec3(sin(a).mul(distance).add(EYE.x), tan(el.mul(DEG)).mul(distance).add(EYE.y), float(EYE.z).sub(cos(a).mul(distance))));
    },
    scale: (d) => {
      const { cover, shine } = of(d);
      return as<F>(step(5e-4, cover.add(shine)).mul(fuller));
    },
    stretch: (d) => {
      // A drop is drawn out by its speed, along its way.
      const { way, distance, down, az } = of(d);
      const long = distance.mul(DEG).mul(down.mul(0.03).add(0.012)).mul(speed);
      const a = az.mul(DEG);
      return as<V3>(vec3(way.x.mul(long).mul(cos(a)), way.y.mul(long), way.x.mul(long).mul(sin(a))));
    },
    light: (d) => {
      const { cover, shine } = of(d);
      const day = asPaint(as<V3>(mix(s.tones.white, s.tones.azurite, fract(d.extra.w.mul(7.3)).mul(0.22))));
      const night = mix(s.tones.moonlit, s.tones.distant, fract(d.extra.w.mul(11.9)).mul(0.6));
      const pale = night.div(max(night.x, max(night.y, night.z)));
      return as<V3>(day.mul(cover).add(pale.mul(shine).mul(GLOW)).div(max(cover.add(shine), 1e-4)));
    },
    opacity: (d) => {
      const { cover, shine } = of(d);
      return as<F>(clamp(cover.add(shine), 0, 1));
    },
  });
  return {
    cloud,
    speed,
    glow,
    surge(strength) {
      rush = Math.max(rush, strength);
    },
    update(dt) {
      // After a clear the water hurries for a while.
      const step1 = Math.min(0.1, Math.max(0, dt));
      rush *= Math.exp(-step1 / 1.8);
      clock.value += step1 * speed.value * calm * (1 + rush * 0.7);
    },
  };
}
