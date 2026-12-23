import type { Group } from 'three/webgpu';
import { exp, int, max, mix, sin, smoothstep, vec3 } from 'three/tsl';
import { dotCloud, floatUniform, frameUniforms, scaledCount, seeded, z, zColor, type ComponentFactory, type DotCloud } from '@prismfall/sdk';
import { Atlas, stretchesOf, type Figure } from './atlas';
import { addScaled3, cross3, length3, normalize3, starColor, starLight, type Vec3 } from './celestial';
import { inkTime, pressure, type PenScript } from './pen';
import { cast, fullness, gilt, gleam, goldSchema, hash, light, onGold, overhead, skyOf, tonesOf, type F, type V3, type V4 } from './shared';

const zDegrees = z.tuple([z.number(), z.number()]);

export const figurePlanSchema = z.object({
  /** Id of a constellation of the catalogue. */
  id: z.string(),
  /** Where its middle stands: degrees right of the view axis, and up; degrees it is turned anticlockwise from north-up. */
  azimuth: z.number(),
  elevation: z.number(),
  roll: z.number().default(0),
  /** Apparent degrees for one true degree of sky: in its place, and when it is brought forward for its beast. */
  scale: z.number().positive(),
  near: z.number().positive().default(0.4),
  /** Its own place in front (degrees outward and up), if not the common one. */
  front: zDegrees.optional(),
  /** Share of the run (0..1) by which the pen has finished it at the latest. */
  at: z.number().min(0).max(1),
});

export const atlasSchema = z.object({
  /** The constellations, in the order each side's pen draws them (the sign of the azimuth says which side). */
  figures: z.array(figurePlanSchema).min(1).max(14),
  /** Units from the eye. */
  distance: z.number().positive().default(300),
  /** Where a constellation is brought to for its beast: degrees outward and up. */
  front: zDegrees.default([30, 6.5]),
  /** The hand: degrees of line a second as the viewer sees them, seconds of rest on a star, seconds to lift to the next stroke. */
  pen: z.object({ speed: z.number().positive().default(2.2), rest: z.number().min(0).default(0.2), lift: z.number().min(0).default(0.5) }).prefault({}),
  pace: z
    .object({
      /** Seconds of drawing for every line cleared. */
      perLine: z.number().min(0).default(1.6),
      /** Seconds in which a backlog is caught up (a QUAD, a far jump of the run). */
      catchUp: z.number().positive().default(2.5),
      /** Seconds a fresh line stays wet and bright; seconds in which the old drawing is wiped for a new run. */
      dry: z.number().positive().default(3.5),
      wipe: z.number().positive().default(0.8),
      /** Share of each side's first figure that stands there when a run begins. */
      begun: z.number().min(0).max(1).default(0.85),
    })
    .prefault({}),
  /** While a beast stands in front, the other figures of its side keep this share of their light. */
  giveWay: z.number().min(0).max(1).default(0.42),
  /** Seconds in which the gilding of the whole sky follows the run. */
  gildSeconds: z.number().positive().default(6),
  /** The lines: dots in all (High), their diameter (units), how far they stray from the line (units), and their light. */
  line: z
    .object({
      count: z.number().int().min(0).max(40000).default(9000),
      size: z.number().positive().default(0.62),
      stray: z.number().min(0).default(0.34),
      /** Share of the dots that lie beside the line as shaken-off gold dust. */
      dust: z.number().min(0).max(1).default(0.22),
      chalk: zColor.default('#b9c9ea'),
      chalkLight: z.number().min(0).default(0.34),
      light: z.number().min(0).default(0.5),
      wet: z.number().min(0).default(0.9),
    })
    .prefault({}),
  /** The stars of the figures: size and light of one of magnitude 3, and the rays the finished atlas gives them. */
  star: z
    .object({
      size: z.number().positive().default(2.3),
      light: z.number().min(0).default(1.15),
      rays: z.number().int().min(0).max(80).default(40),
      ray: z.number().min(0).default(2.7),
      rayLight: z.number().min(0).default(0.62),
      /** Saturation of their colours at night (1: as a black body of that heat glows). */
      colour: z.number().min(0).default(1.15),
    })
    .prefault({}),
  /** A landing makes a star on its side ring: speed of the wave and its width (units). */
  ring: z.object({ speed: z.number().positive().default(27), width: z.number().positive().default(5.5), strength: z.number().min(0).default(0.8) }).prefault({}),
  gold: goldSchema,
  seed: z.number().int().default(41),
});
type Params = z.infer<typeof atlasSchema>;

/** A list of dots being gathered: places, sizes and the free values of the shader. */
class Dots {
  readonly positions: number[] = [];
  readonly sizes: number[] = [];
  readonly colors: number[] = [];
  readonly extra: number[] = [];
  readonly extraB: number[] = [];
  add(at: Vec3, size: number, color: Vec3, extra: readonly [number, number, number, number], extraB: readonly [number, number, number, number]): void {
    this.positions.push(...at);
    this.sizes.push(size);
    this.colors.push(...color);
    this.extra.push(...extra);
    this.extraB.push(...extraB);
  }
  get data(): { positions: Float32Array; sizes: Float32Array; colors: Float32Array; extra: Float32Array; extraB: Float32Array } {
    return { positions: new Float32Array(this.positions), sizes: new Float32Array(this.sizes), colors: new Float32Array(this.colors), extra: new Float32Array(this.extra), extraB: new Float32Array(this.extraB) };
  }
}

/** Gaussian by two random numbers. */
const normal = (random: () => number): number => Math.sqrt(-2 * Math.log(1 - 0.999 * random())) * Math.cos(random() * Math.PI * 2);

/**
 * The strokes of one pen as dots. `extra`: the figure, the moment it is drawn (ink seconds), the side,
 * how hard the pen was pressed there. `extraB`: 1 for the line itself, 0 for the dust beside it; how
 * far aside; two random numbers.
 */
export function lineDots(figures: readonly Figure[], side: 0 | 1, script: PenScript, line: Params['line'], count: number, random: () => number, out: Dots = new Dots()): Dots {
  const { ends } = stretchesOf(figures, side);
  const total = script.stretches.reduce((s, x) => s + x.length, 0) || 1;
  script.stretches.forEach((s, i) => {
    const e = ends[i];
    if (!e) return;
    const a = e.figure.stars[e.from] as Vec3;
    const b = e.figure.stars[e.to] as Vec3;
    const way = addScaled3(b, a, -1);
    const length = length3(way);
    // Across the line, as the viewer sees it.
    const across = normalize3(cross3(way, a));
    const n = Math.max(2, Math.round((count * s.length) / total));
    // The lines leave the stars themselves free, as on a chart.
    const free = Math.min(0.3, 1.5 / length);
    for (let k = 0; k < n; k++) {
      const t = free + (1 - 2 * free) * Math.min(1, Math.max(0, (k + 0.8 * random()) / n));
      const press = pressure(s, t);
      const loose = random() < line.dust;
      const hand = (Math.sin(t * s.length * 1.3 + s.grain * 31) * 0.5 + Math.sin(t * s.length * 3.7 + s.grain * 67) * 0.22) * 0.32 * Math.sin(Math.PI * t);
      const aside = loose ? normal(random) * line.stray * 3.4 : normal(random) * line.stray * 0.5 * press;
      const at = addScaled3(addScaled3(a, way, t), across, hand + aside);
      const size = line.size * (loose ? 0.62 + 0.3 * random() : 0.62 + 0.5 * press + 0.25 * random()) * (random() > 0.985 ? 1.7 : 1);
      out.add(at, size, [1, 1, 1], [e.figure.index, inkTime(s, t) + (loose ? 0.35 * random() : 0), side, press], [loose ? 0 : 1, Math.abs(aside), random(), random()]);
    }
  });
  return out;
}

/** When the pen first comes to each star of a figure (ink seconds). */
export function starTimes(figures: readonly Figure[], figure: Figure, script: PenScript): number[] {
  const { ends } = stretchesOf(figures, figure.side);
  return figure.stars.map((_, star) => {
    let first = Infinity;
    script.stretches.forEach((s, i) => {
      const e = ends[i];
      if (!e || e.figure !== figure) return;
      if (e.from === star) first = Math.min(first, s.start);
      if (e.to === star) first = Math.min(first, s.end);
    });
    return Number.isFinite(first) ? first : (script.finished[figure.order] ?? 0);
  });
}

/**
 * The stars of the figures: a true star each, and the rays an engraver gives it. `extra`: figure, the
 * moment the pen reaches it, side, kind (0 the star, 1 its glow, 2 a ray). `extraB`: how far out along
 * the ray (0..1), a random phase, the star's own light, how bright the ray is there.
 */
export function signDots(figures: readonly Figure[], scripts: readonly [PenScript, PenScript], star: Params['star'], share: number, random: () => number): Dots {
  const out = new Dots();
  for (const f of figures) {
    const times = starTimes(figures, f, scripts[f.side]);
    f.constellation.stars.forEach((s, i) => {
      const at = f.stars[i] as Vec3;
      const color = starColor(s.colorIndex, star.colour);
      const own = starLight(s.magnitude, 0.42);
      const size = star.size * 1.17 ** (3 - s.magnitude);
      const phase = random();
      const t = times[i] as number;
      out.add(at, size, color, [f.index, t, f.side, 0], [0, phase, own, 1]);
      out.add(at, size * 3.1, color, [f.index, t, f.side, 1], [0, phase, own, 1]);
      // Eight rays for the bright stars, six and five for the lesser: long and short in turn.
      const bright = s.magnitude < 1.7 ? 3 : s.magnitude < 2.6 ? 2 : s.magnitude < 3.6 ? 1 : 0;
      const rays = [5, 6, 8, 16][bright] as number;
      const reach = star.ray * ([0.34, 0.5, 0.78, 1.12][bright] as number);
      const dots = Math.max(rays, Math.round(star.rays * share * ([0.35, 0.6, 1.1, 2] as const)[bright as 0 | 1 | 2 | 3]));
      const turn = random() * Math.PI;
      for (let k = 0; k < dots; k++) {
        const ray = k % rays;
        const short = rays > 6 && ray % 2 === 1;
        const steps = Math.max(1, Math.floor(dots / rays));
        const far = (Math.floor(k / rays) + 0.35 + 0.5 * random()) / steps;
        const r = (0.24 + 0.76 * Math.min(1, far)) * reach * (short ? 0.52 : 1);
        const a = turn + (ray / rays) * Math.PI * 2;
        const place = addScaled3(addScaled3(at, f.plate.right, Math.cos(a) * r), f.plate.up, Math.sin(a) * r);
        out.add(place, 0.72 * (1.15 - 0.6 * Math.min(1, far)), color, [f.index, t, f.side, 2], [r / Math.max(0.1, star.ray), phase, own, 1 - 0.72 * Math.min(1, far)]);
      }
    });
  }
  return out;
}

/** The constellations: their stars, and the lines the two gilt pens draw between them as the run goes on. */
export const starAtlasFigures: ComponentFactory<Params> = {
  type: 'starAtlasFigures',
  version: 1,
  description: 'Constellations at their true shapes, drawn star by star in chalk and gilded: cleared lines and the run move the pens on; a landing makes a star ring.',
  schema: atlasSchema,
  create(ctx, p) {
    const sky = skyOf(ctx);
    const random = seeded(p.seed);
    const atlas = new Atlas({
      figures: p.figures,
      distance: p.distance,
      front: p.front,
      hand: p.pen,
      pace: p.pace,
      giveWay: p.giveWay,
      gildSeconds: p.gildSeconds,
      seed: p.seed,
      reducedMotion: ctx.quality.reducedMotion,
    });
    sky.atlas = atlas;
    const tones = tonesOf(p.gold);
    const u = { lines: floatUniform(1), stars: floatUniform(1), wet: floatUniform(p.line.wet), shimmer: floatUniform(0), front: floatUniform(1), ring: floatUniform(1) };
    const time = frameUniforms.time;
    const far = { color: '#000000', density: 1e-4 };
    const shift = (figure: F): V4 => atlas.shiftArray.element(int(figure.add(0.5)));
    const ink = (side: F): { drawn: F; dry: F; gilded: F; stands: F } => ({
      drawn: cast<F>(mix(atlas.u.ink.x, atlas.u.ink.z, side)),
      dry: cast<F>(mix(atlas.u.ink.y, atlas.u.ink.w, side)),
      gilded: cast<F>(mix(atlas.u.leaf.x, atlas.u.leaf.y, side)),
      stands: cast<F>(mix(atlas.u.leaf.z, atlas.u.leaf.w, side)),
    });

    // The lines.
    const wanted = scaledCount(p.line.count, ctx.quality.detail, ctx.quality.particles);
    const lengths = atlas.scripts.map((s) => s.stretches.reduce((n, x) => n + x.length, 0));
    const all = Math.max(1e-6, (lengths[0] ?? 0) + (lengths[1] ?? 0));
    const strokes = new Dots();
    const line = { ...p.line, size: p.line.size * fullness(p.line.count, wanted) };
    for (const side of [0, 1] as const) lineDots(atlas.figures, side, atlas.scripts[side], line, (wanted * (lengths[side] ?? 0)) / all, random, strokes);
    const chalk = light(p.line.chalk, p.line.chalkLight);
    const lines = dotCloud({
      name: 'starAtlasLines:particles',
      ...strokes.data,
      seed: p.seed,
      bloom: 0.25,
      minPixels: 1.3,
      haze: far,
      renderOrder: -6,
      position: (dot) => {
        // Gold dust lies loose on the line: it stirs a little, the grains beside it more.
        const loose = mix(0.5, 0.05, dot.extraB.x);
        const stir = vec3(sin(time.mul(0.5).add(dot.seed.mul(60))), sin(time.mul(0.43).add(dot.seed.mul(83))), 0).mul(loose);
        return cast<V3>(dot.home.add(shift(cast<F>(dot.extra.x)).xyz).add(stir));
      },
      light: (dot, at) => {
        const k = ink(cast<F>(dot.extra.z));
        const t = dot.extra.y;
        const press = dot.extra.w;
        const there = smoothstep(0, 0.09, k.drawn.sub(t));
        // Wet until it has dried, and brightest under the pen itself.
        const wet = smoothstep(k.dry.sub(0.05), k.drawn.add(0.12), t).mul(smoothstep(0.02, 0.35, k.drawn.sub(k.dry)));
        const point = exp(k.drawn.sub(t).div(-0.16)).mul(wet);
        const gold = smoothstep(0, 1.4, k.gilded.sub(t));
        const edge = exp(t.sub(k.gilded).div(0.7).pow(2).negate()).mul(smoothstep(0.01, 0.4, k.drawn.sub(k.gilded))).mul(gold.add(0.3));
        // Chalk takes on the tooth of the paper: some grains hold it, some hardly.
        const tooth = smoothstep(0.25, 0.75, dot.extraB.z).mul(0.85).add(0.15);
        const wave = sin(at.x.mul(0.05).add(at.y.mul(0.08)).sub(time.mul(0.5)).add(dot.seed.mul(1.5))).mul(0.17).add(1);
        const leaf = smoothstep(0.93, 1, sin(time.mul(hash(dot.seed, 2).mul(0.8).add(0.35)).add(dot.seed.mul(517)))).mul(smoothstep(0.55, 0.6, dot.extraB.w)).mul(u.shimmer.mul(1.4).add(0.9));
        const front = gleam(overhead(at)).mul(u.front);
        const body = press.mul(0.75).add(0.3).mul(mix(0.42, 1, dot.extraB.x));
        const level = body.mul(p.line.light).mul(wave).mul(leaf.mul(2.2).add(1)).add(wet.mul(u.wet).mul(body)).add(point.mul(1.6)).add(edge.mul(0.8)).add(front.mul(body).mul(1.1).mul(onGold(sky.gild, 2))).add(sky.ringing(at).mul(u.ring).mul(body).mul(0.9));
        const metal = max(gold, max(wet, front.mul(0.8).min(1)));
        return cast<V3>(mix(chalk.mul(body).mul(tooth).mul(wave), gilt(cast<F>(level), tones), metal).mul(there).mul(k.stands).mul(shift(cast<F>(dot.extra.x)).w).mul(u.lines));
      },
      scale: (dot, at) => {
        const k = ink(cast<F>(dot.extra.z));
        const fresh = exp(k.drawn.sub(dot.extra.y).max(0).div(-0.5));
        return cast<F>(smoothstep(0, 0.04, k.drawn.sub(dot.extra.y)).mul(fresh.mul(0.6).add(gleam(overhead(at)).mul(u.front).mul(0.45)).add(1)));
      },
    });

    // The stars at their ends.
    const signs = signDots(atlas.figures, atlas.scripts, p.star, scaledCount(100, ctx.quality.detail, ctx.quality.particles) / 100, random);
    const stars = dotCloud({
      name: 'starAtlasSigns:particles',
      ...signs.data,
      seed: p.seed + 1,
      bloom: 0.4,
      minPixels: 1.3,
      haze: far,
      renderOrder: -5,
      position: (dot) => cast<V3>(dot.home.add(shift(cast<F>(dot.extra.x)).xyz)),
      light: (dot, at) => {
        const k = ink(cast<F>(dot.extra.z));
        const s = shift(cast<F>(dot.extra.x));
        const kind = dot.extra.w;
        const phase = dot.extraB.y;
        const beat = sin(time.mul(phase.mul(1.4).add(1.1)).add(phase.mul(77))).mul(sin(time.mul(phase.mul(0.8).add(0.6)).add(phase.mul(31)))).mul(0.2).add(1);
        const gold = smoothstep(0, 1.6, k.gilded.sub(dot.extra.y)).mul(k.stands);
        const reached = exp(k.drawn.sub(dot.extra.y).sub(0.25).div(0.5).pow(2).negate()).mul(k.stands);
        const ring = sky.ringing(at).mul(u.ring);
        const front = gleam(overhead(at)).mul(u.front);
        const own = dot.extraB.z;
        // The star itself: true to its colour at night, a disc of gold with a pale heart by day.
        const night = dot.color.mul(own.mul(p.star.light).mul(beat));
        const day = gilt(cast<F>(own.mul(0.5).add(0.75).mul(beat)), tones);
        const body = mix(night, day, gold.mul(0.85)).add(gilt(cast<F>(ring.add(front.mul(0.9).mul(onGold(sky.gild, 1.5))).add(reached.mul(0.9))), tones));
        // Its rays: cut after the star is gilded, from the inside outward.
        const grown = smoothstep(0, 0.35, gold.mul(1.35).sub(dot.extraB.x.min(1)));
        const level = dot.extraB.w.mul(p.star.rayLight).mul(beat).add(front.mul(0.7)).add(ring.mul(1.1)).add(u.shimmer.mul(0.3));
        const rays = gilt(cast<F>(level), tones).mul(grown);
        const isRay = smoothstep(1.5, 1.6, kind);
        const isGlow = smoothstep(0.5, 0.6, kind).mul(isRay.oneMinus());
        return cast<V3>(mix(body.mul(mix(1, 0.075, isGlow)), rays, isRay).mul(s.w).mul(u.stars));
      },
      scale: (dot, at) => cast<F>(sky.ringing(at).mul(u.ring).mul(0.4).add(gleam(overhead(at)).mul(u.front).mul(0.28)).mul(smoothstep(1.6, 1.5, dot.extra.w)).add(1)),
    });

    const group: Group = sky.mount(lines.object, stars.object);
    group.name = 'starAtlasFigures';
    const clouds: DotCloud[] = [lines, stars];
    let clock = 0;
    let lastRing = -10;
    let fall = 0;
    /** A star of a finished or begun figure on that side, bright ones more often. */
    const ringOn = (side: 0 | 1, strength: number): void => {
      const own = atlas.figures.filter((f) => f.side === side);
      const out = own.filter((f) => f.order <= atlas.pens[side].figures);
      const f = out[Math.floor(random() * out.length)] ?? own[0];
      if (!f) return;
      let best = 0;
      let score = -Infinity;
      f.constellation.stars.forEach((s, i) => {
        const v = random() * 3 - s.magnitude * 0.5;
        if (v > score) {
          score = v;
          best = i;
        }
      });
      const at = f.stars[best] as Vec3;
      const s = atlas.shifts[f.index];
      if (s) sky.ring([at[0] + s.x, at[1] + s.y, at[2] + s.z], clock, strength * Math.min(1, frameUniforms.flashLimit.value * 1.2), p.ring.speed, p.ring.width);
    };
    return {
      object: group,
      reactive: { lines: u.lines, stars: u.stars, wet: u.wet, shimmer: u.shimmer, front: u.front, ring: u.ring },
      update(f) {
        clock = f.time;
        sky.step(f);
      },
      onGameEvent(e) {
        if (e.kind === 'hardDrop') fall = Math.min(1, e.rows / 18);
        else if (e.kind === 'lock') {
          if (clock - lastRing > 0.12) {
            const column = e.column ?? random() * 10;
            ringOn(column < 5 ? 0 : 1, p.ring.strength * (0.75 + 0.45 * fall));
            lastRing = clock;
          }
          fall = 0;
        } else if (e.kind === 'clear') atlas.clear(e.lines);
        else if (e.kind === 'gameOver') atlas.company?.director.dismissAll();
      },
      onCall(call) {
        // `burst`: a star rings by itself, with the music. `reveal`: the pens go on by so many lines.
        if (call.action === 'burst') ringOn(random() < 0.5 ? 0 : 1, p.ring.strength * 0.6 * Math.max(0.3, call.strength));
        else if (call.action === 'reveal') atlas.clear(Number(call.params['lines'] ?? 1));
      },
      setPresence(v) {
        for (const c of clouds) c.setPresence(v);
      },
      dispose() {
        sky.unmount(group);
        if (sky.atlas === atlas) sky.atlas = null;
        for (const c of clouds) c.dispose();
      },
    };
  },
};
