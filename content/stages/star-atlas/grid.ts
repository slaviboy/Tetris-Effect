import { mix, sin, smoothstep } from 'three/tsl';
import { dotCloud, floatUniform, frameUniforms, scaledCount, seeded, z, type ComponentFactory } from '@prismfall/sdk';
import type { Atlas } from './atlas';
import { addScaled3, cross3, direction, dot3, equatorial, normalize3, offAxis, seen, smooth, type Vec3 } from './celestial';
import { cast, ease, fullness, gilt, gleam, goldSchema, overhead, skyOf, tonesOf, type F, type V3 } from './shared';

export const gridSchema = z.object({
  /** Dots in all (High); the lines are as long as they are, so this sets how close the dots stand. */
  count: z.number().int().min(0).max(20000).default(7000),
  distance: z.number().positive().default(640),
  /** Degrees between two hour circles, and between two parallels. */
  hours: z.number().positive().default(15),
  parallels: z.number().positive().default(10),
  /** The part of the sky that is ruled: degrees to either side, and up to. */
  width: z.number().positive().default(47),
  top: z.number().default(33),
  /** The lines end this far off the middle of the picture (none there: full), so that the board stands free. */
  calm: z.tuple([z.number(), z.number()]).default([20, 29]),
  /** The ecliptic runs through this star of this figure, at its true slope there, as in the sky. */
  ecliptic: z.object({ figure: z.string().default('leo'), star: z.string().default('Regulus'), gap: z.number().default(0.42), tick: z.number().default(0.5) }).prefault({}),
  /** Share of the run at which the engraver begins the grid and has finished it, and seconds he needs at least. */
  from: z.number().default(0.52),
  until: z.number().default(0.82),
  seconds: z.number().positive().default(16),
  size: z.number().positive().default(0.78),
  light: z.number().min(0).default(1.3),
  gold: goldSchema,
  seed: z.number().int().default(23),
});
type Params = z.infer<typeof gridSchema>;

/** Inclination of the ecliptic to the equator, degrees. */
const OBLIQUITY = 23.4393;

/**
 * The great circle of the ecliptic through a figure's star, as its axis in sky space. The
 * constellations of the atlas are set apart from each other, so there is no one ecliptic for all of
 * them; it is drawn where it matters, through the Lion's heart, with the slope it has there.
 */
export function eclipticAxis(atlas: Pick<Atlas, 'figures'>, figure: string, star: string): Vec3 {
  const f = atlas.figures.find((x) => x.plan.id === figure);
  const i = f?.constellation.stars.findIndex((s) => s.name === star) ?? -1;
  const s = f?.constellation.stars[i];
  const at = f?.stars[i];
  if (!f || !s || !at) return normalize3([0.2, 1, 0]);
  const pole = equatorial(270, 90 - OBLIQUITY);
  // Its direction at the star, among the stars; then the same direction on the figure's plate.
  const along = normalize3(cross3(pole, equatorial(s.ra, s.dec)));
  const { plate } = f;
  const across = addScaled3(addScaled3([0, 0, 0], plate.right, -dot3(along, plate.east)), plate.up, dot3(along, plate.north));
  const axis = normalize3(cross3(at, across));
  return axis[1] < 0 ? [-axis[0], -axis[1], -axis[2]] : axis;
}

export interface GridLine {
  /** Directions in sky space, one a dot. */
  readonly points: Vec3[];
  /** When it is engraved: a share of the whole work for its first and its last point. */
  readonly from: number;
  readonly to: number;
  readonly weight: number;
}

/** A circle about `axis`, `polar` degrees from it, as directions `step` degrees apart. */
function circle(axis: Vec3, polar: number, step: number): Vec3[] {
  const side = normalize3(cross3(Math.abs(axis[1]) > 0.95 ? [0, 0, 1] : [0, 1, 0], axis));
  const third = cross3(axis, side);
  const r = Math.sin((polar * Math.PI) / 180);
  const h = Math.cos((polar * Math.PI) / 180);
  const n = Math.max(8, Math.round((360 * r) / step));
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return addScaled3(addScaled3(addScaled3([0, 0, 0], axis, h), side, r * Math.cos(a)), third, r * Math.sin(a));
  });
}

/** All lines of the grid with a dot every `step` degrees (pure). */
export function gridLines(p: Params, pole: Vec3, ecliptic: Vec3, step: number): GridLine[] {
  const lines: GridLine[] = [];
  const side = normalize3(cross3([0, 1, 0], pole));
  const third = cross3(pole, side);
  const hours = Math.round(360 / p.hours);
  for (let i = 0; i < hours; i++) {
    const a = (i / hours) * Math.PI * 2 + 0.11;
    const out = addScaled3(addScaled3([0, 0, 0], side, Math.cos(a)), third, Math.sin(a));
    const points: Vec3[] = [];
    for (let d = 14; d < 100; d += step) points.push(addScaled3(addScaled3([0, 0, 0], pole, Math.cos((d * Math.PI) / 180)), out, Math.sin((d * Math.PI) / 180)));
    lines.push({ points, from: 0.02 * (i % 5), to: 0.38 + 0.02 * (i % 5), weight: 0.8 });
  }
  for (let d = p.parallels * 2; d < 95; d += p.parallels) lines.push({ points: circle(pole, d, step), from: 0.3 + 0.03 * ((d / p.parallels) % 4), to: 0.7, weight: 0.65 });
  // The ecliptic: a fine line, a stronger one, and between them the degrees, every fifth and tenth longer.
  const g = p.ecliptic;
  lines.push({ points: circle(ecliptic, 90 - g.gap / 2, step * 0.8), from: 0.62, to: 0.86, weight: 1.15 });
  lines.push({ points: circle(ecliptic, 90 + g.gap / 2, step * 0.8), from: 0.66, to: 0.9, weight: 0.8 });
  for (let i = 0; i < 360; i++) {
    const a = (i / 360) * Math.PI * 2;
    const long = i % 10 === 0 ? 1.9 : i % 5 === 0 ? 1.35 : 0.8;
    const s2 = normalize3(cross3(Math.abs(ecliptic[1]) > 0.95 ? [0, 0, 1] : [0, 1, 0], ecliptic));
    const t2 = cross3(ecliptic, s2);
    const at = addScaled3(addScaled3([0, 0, 0], s2, Math.cos(a)), t2, Math.sin(a));
    const points: Vec3[] = [];
    for (let k = 0; k <= long * g.tick; k += step * 0.75) points.push(normalize3(addScaled3(at, ecliptic, ((k + g.gap / 2) * Math.PI) / 180)));
    lines.push({ points, from: 0.8, to: 0.99, weight: i % 10 === 0 ? 1.2 : 0.85 });
  }
  return lines;
}

export interface GridDots {
  readonly positions: Float32Array;
  readonly sizes: Float32Array;
  readonly extra: Float32Array;
  readonly count: number;
}

/** The lines as dots: only what can be seen, thinned towards the board, uneven as a burin's stroke. */
export function gridDots(p: Params, lines: readonly GridLine[]): GridDots {
  const random = seeded(p.seed);
  const positions: number[] = [];
  const sizes: number[] = [];
  const extra: number[] = [];
  for (const line of lines) {
    const n = line.points.length;
    const phase = random() * 50;
    line.points.forEach((d, i) => {
      const s = seen(d);
      if (Math.abs(s.azimuth) > p.width || s.elevation < -5 || s.elevation > p.top) return;
      const free = smooth(p.calm[0], p.calm[1], offAxis(d));
      if (free < 0.02) return;
      // The burin is pressed unevenly and lifted now and then.
      const press = 0.72 + 0.28 * Math.sin(i * 0.21 + phase) * Math.sin(i * 0.053 + phase * 1.7);
      if (press < 0.5 && random() < 0.75) return;
      const shake = 0.00045;
      positions.push(...addScaled3([(random() - 0.5) * shake * p.distance, (random() - 0.5) * shake * p.distance, 0], d, p.distance));
      sizes.push(p.size * (0.8 + 0.45 * press) * (random() > 0.985 ? 1.6 : 1));
      extra.push(line.from + ((line.to - line.from) * i) / Math.max(1, n - 1), free * line.weight * press, i * 0.02 + phase, 0);
    });
  }
  return { positions: new Float32Array(positions), sizes: new Float32Array(sizes), extra: new Float32Array(extra), count: sizes.length };
}

/** The engraved grid of the finished atlas: hour circles, parallels and the ecliptic with its degrees. */
export const starAtlasGrid: ComponentFactory<Params> = {
  type: 'starAtlasGrid',
  version: 1,
  description: 'The faint engraved grid of the finished atlas: hour circles, parallels, and the ecliptic with a tick at every degree; drawn late in the run.',
  schema: gridSchema,
  create(ctx, p) {
    const sky = skyOf(ctx);
    const pole = direction(sky.turning.pole[0], sky.turning.pole[1]);
    const axis = sky.atlas ? eclipticAxis(sky.atlas, p.ecliptic.figure, p.ecliptic.star) : normalize3([0.2, 1, 0]);
    // First ruled coarsely, to see how many dots the visible part takes; then at the spacing the count allows.
    const wanted = Math.max(1, scaledCount(p.count, ctx.quality.detail, ctx.quality.particles));
    const rough = gridDots(p, gridLines(p, pole, axis, 0.5)).count;
    const laid = gridDots({ ...p, size: p.size * fullness(p.count, wanted) }, gridLines(p, pole, axis, Math.min(3, Math.max(0.05, (0.5 * rough) / wanted))));
    const tones = tonesOf(p.gold);
    const u = { drawn: floatUniform(0), glow: floatUniform(1), front: floatUniform(1), head: floatUniform(0) };
    const time = frameUniforms.time;
    const cloud = dotCloud({
      name: 'starAtlasGrid:particles',
      positions: laid.positions,
      sizes: laid.sizes,
      extra: laid.extra,
      seed: p.seed,
      bloom: 0.2,
      minPixels: 1.25,
      haze: { color: '#000000', density: 1e-4 },
      renderOrder: -9,
      light: (dot, at) => {
        const order = dot.extra.x;
        const there = smoothstep(0, 0.012, u.drawn.sub(order));
        // The burin's point: a bright bead that runs along each line as it is cut.
        const point = smoothstep(0.03, 0, u.drawn.sub(order).abs()).mul(u.head);
        const wave = sin(dot.extra.z.mul(2.2).sub(time.mul(0.35))).mul(0.24).add(sin(at.x.mul(0.013).add(at.y.mul(0.02)).sub(time.mul(0.21))).mul(0.2)).add(1);
        const front = gleam(overhead(at)).mul(u.front);
        const level = dot.extra.y.mul(p.light).mul(wave).mul(u.glow).add(front.mul(dot.extra.y).mul(1.5)).add(point.mul(1.2)).add(sky.ringing(at).mul(dot.extra.y).mul(0.5));
        return cast<V3>(gilt(cast<F>(level), tones).mul(there.max(point.mul(0.8))));
      },
      scale: (dot) => cast<F>(mix(0, 1, smoothstep(-0.03, 0.01, u.drawn.sub(dot.extra.x)))),
    });
    const group = sky.mount(cloud.object);
    group.name = 'starAtlasGrid';
    let first = true;
    let presence = 1;
    return {
      object: group,
      reactive: { glow: u.glow, front: u.front },
      update(f) {
        sky.step(f);
        const share = sky.atlas?.share ?? 1;
        const goal = smooth(p.from, p.until, share);
        const now = u.drawn.value;
        // Engraved at the engraver's pace; wiped quickly for a new run.
        const next = first ? goal : goal > now ? Math.min(goal, now + f.dt / p.seconds) : Math.max(goal, now - f.dt / 1.6);
        first = false;
        u.drawn.value = next;
        u.head.value = ease(u.head.value, next > now + 1e-5 && next < 1 ? 1 : 0, f.dt, 0.5);
        // In the first half of a run there is nothing of it to draw (but once at the start, so that its shader is ready).
        cloud.object.visible = presence > 1e-3 && (next > 0 || goal > 0 || sky.clock < 3);
      },
      setPresence(v) {
        presence = v;
        cloud.setPresence(v);
      },
      dispose() {
        sky.unmount(group);
        cloud.dispose();
      },
    };
  },
};
