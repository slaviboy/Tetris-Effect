import { clamp, float, max, mix, sin, smoothstep, step, vec3 } from 'three/tsl';
import { clearFront, clearFrontMotion, currents, dotCloud, floatUniform, frameUniforms, scaledCount, seeded, z, type DotCloud, type DotNodes, type EnvironmentContext } from '@prismfall/sdk';
import { edgeAt, spotOn, tuftsOf, type Placed } from './cards';
import { as, asPaint, fieldAt, GLOW, lagNode, mistNode, paintedNode, PIXEL, pointAt, turnNodes, viewOf, wetNode, type F, type Sheet, type V3 } from './sheet';

/**
 * Moss dots: what a painter sets along the crests last of all, with the tip of a nearly dry brush.
 *
 * Here they are the living part of the mountains. They sit in tufts where the script found the
 * crests, level and a little ragged; the air moves them, a clear's front lifts them off and lets
 * them settle, and before a drop in the music they begin to come loose. By night they are silver
 * and a few are gold; by day most are ink, some malachite, a few gold leaf. The stars are drawn
 * with them, far behind the mountains.
 */

export const zMoss = z
  .object({
    /** Dots at High detail. */
    count: z.number().int().min(0).max(80_000).default(20_000),
    /** Their size and how much longer than high they are (pixels of a 1080-line picture). */
    size: z.number().positive().default(1.3),
    long: z.number().min(0).default(1.7),
    /** How far a tuft spreads (degrees, across and up). */
    spread: z.tuple([z.number().min(0), z.number().min(0)]).default([0.5, 0.16]),
    /** Light at night, ink by day. */
    glow: z.number().min(0).default(0.45),
    ink: z.number().min(0).max(1).default(0.85),
    /** Shares of them that are gold, and (by day) malachite. */
    gold: z.number().min(0).max(1).default(0.2),
    green: z.number().min(0).max(1).default(0.3),
    /** How far the air carries them (pixels), and how much further where mist lies. */
    drift: z.number().min(0).max(60).default(3.2),
    loosen: z.number().min(0).max(20).default(3),
  })
  .prefault({});
export type MossParams = z.infer<typeof zMoss>;

export const zStars = z
  .object({
    count: z.number().int().min(0).max(5000).default(620),
    light: z.number().min(0).default(0.8),
    /** Elevations they fill. */
    el: z.tuple([z.number(), z.number()]).default([1, 24]),
  })
  .prefault({});
export type StarParams = z.infer<typeof zStars>;

export const KIND = { ink: 0, green: 1, gold: 2, star: 3 } as const;

export interface MossDots {
  readonly count: number;
  readonly positions: Float32Array;
  readonly sizes: Float32Array;
  /** Light at night, ink by day, height on its mountain (0 foot .. 1 summit). */
  readonly tones: Float32Array;
  /** How long it is (units), kind, the mist's phase, its own number 0..1. */
  readonly shape: Float32Array;
  /** Group, place in the order of painting, distance, how much of the card there is. */
  readonly place: Float32Array;
}

/** The dots: the stars first (they lie behind everything), then the tufts, the farthest card first. */
export function layMoss(cards: readonly Placed[], p: MossParams, stars: StarParams, count: number, starCount: number, seed: number): MossDots {
  const tufts = tuftsOf(cards);
  const rand = seeded(seed * 77 + 5);
  const n = starCount + (tufts.length > 0 ? count : 0);
  const out: MossDots = { count: n, positions: new Float32Array(n * 3), sizes: new Float32Array(n), tones: new Float32Array(n * 3), shape: new Float32Array(n * 4), place: new Float32Array(n * 4) };
  const far = 1350;
  for (let i = 0; i < starCount; i++) {
    const bright = Math.pow(rand(), 3.2);
    out.positions.set(pointAt((rand() - 0.5) * 124, stars.el[0] + (stars.el[1] - stars.el[0]) * Math.pow(rand(), 0.7), far), i * 3);
    out.sizes[i] = far * PIXEL * (1.2 + bright * 1.7);
    out.tones.set([stars.light * (0.12 + 0.88 * bright), 0, 1], i * 3);
    out.shape.set([0, KIND.star, 0, rand()], i * 4);
    out.place.set([0, 0, far, 1], i * 4);
  }
  for (let k = 0; k < n - starCount; k++) {
    const i = starCount + k;
    // Every tuft gets its share, in order, so that far cards stay behind near ones.
    const tuft = tufts[Math.min(tufts.length - 1, Math.floor((k / (n - starCount)) * tufts.length))]!;
    const { card } = tuft;
    const at = spotOn(card, tuft.right, tuft.down);
    const { distance } = card.spec;
    // Nearer mountains take a broader brush.
    const brush = 0.75 + 0.6 * Math.min(1, 150 / distance);
    const az = at.az + (rand() + rand() - 1) * p.spread[0] * brush;
    const el = Math.max(card.foot + 0.1, at.el + (rand() + rand() - 1) * p.spread[1] * brush);
    const rise = Math.min(1, Math.max(0, (at.el - card.foot) / (card.top - card.foot)));
    const pick = rand();
    const kind = pick < p.gold ? KIND.gold : pick < p.gold + p.green ? KIND.green : KIND.ink;
    const size = 0.55 + Math.pow(rand(), 2) * 1.15;
    const pixel = distance * PIXEL;
    out.positions.set(pointAt(az, el, distance * 0.998), i * 3);
    out.sizes[i] = pixel * p.size * size * brush * (kind === KIND.gold ? 0.8 : 1);
    out.tones.set([(0.35 + rand() * 0.65) * (1 - card.spec.haze * 0.6), (0.5 + rand() * 0.5) * (1 - card.spec.haze), rise], i * 3);
    out.shape.set([pixel * p.long * size * brush * (0.4 + rand() * 0.9), kind, card.phase, rand()], i * 4);
    out.place.set([card.group, 0.9, distance, edgeAt(card, az)], i * 4);
  }
  return out;
}

export function mossCloud(s: Sheet, cards: readonly Placed[], p: MossParams, stars: StarParams, quality: EnvironmentContext['quality'], seed: number): { cloud: DotCloud; swell: ReturnType<typeof floatUniform>; flow: ReturnType<typeof floatUniform>; shimmer: ReturnType<typeof floatUniform> } {
  const { detail, particles, reducedMotion } = quality;
  const count = scaledCount(p.count, detail, particles);
  const dots = layMoss(cards, p, stars, count, scaledCount(stars.count, detail, particles), seed);
  // Fewer dots carry the same crests: each a little larger.
  const fuller = Math.min(1.5, Math.sqrt(p.count / Math.max(1, count)));
  const swell = floatUniform(1);
  const flow = floatUniform(1);
  const shimmer = floatUniform(1);
  const { time } = frameUniforms;
  const calm = reducedMotion ? 0.3 : 1;

  const nodes = (d: DotNodes) => {
    const view = viewOf(d.home);
    const distance = d.extraB.z;
    const star = step(KIND.star - 0.5, d.extra.y);
    const field = fieldAt(s, view.az, view.el);
    const turn = turnNodes(s, as<F>(field.x.add(d.seed.sub(0.5).mul(0.05))), lagNode(s, as<F>(distance)));
    const mist = mistNode(s, view.az, view.el, as<F>(d.color.z.mul(1.5).add(0.3)), as<F>(d.extra.z));
    const { painted, fresh } = paintedNode(s, as<F>(d.extraB.x), as<F>(d.extraB.y.sub(d.extra.w.mul(0.2))));
    const wet = wetNode(s, view.az, as<F>(float(1).sub(d.color.z)));
    const valley = smoothstep(0.3, 0.85, field.y);
    // Where the mountain is lost in the pool of night or in the empty silk, so is its moss.
    const lost = max(smoothstep(0.2, 0.62, field.y), smoothstep(0.9, 0.25, d.extraB.w));
    const there = painted.mul(mix(float(1).sub(lost), float(1), star)).mul(float(1).sub(smoothstep(0.25, 0.7, mist)));
    // A slow shimmer that travels along the crests, and a finer one of their own.
    const twinkle = sin(time.mul(d.extra.w.mul(1.1).add(0.5)).add(d.seed.mul(40))).mul(0.3).mul(shimmer).add(sin(view.az.mul(0.42).sub(time.mul(0.55)).add(view.el.mul(0.8))).mul(0.14)).add(1);
    const shine = d.color.x
      .mul(mix(float(p.glow), float(1), star))
      .mul(turn.night)
      .mul(float(1).sub(valley.mul(0.7)))
      .mul(wet.mul(1.3).add(fresh.mul(1.5)).add(1))
      .mul(clearFront(d.home).mul(0.8).add(1))
      .mul(twinkle)
      .mul(there)
      .div(GLOW);
    const cover = d.color.y.mul(p.ink).mul(turn.ink).mul(float(1).sub(valley)).mul(there).mul(float(1).sub(star)).mul(mix(float(1), s.u.colour, step(KIND.green - 0.5, d.extra.y)));
    return { view, turn, wet, fresh, painted, shine: as<F>(shine.clamp(0, 1)), cover: as<F>(cover.clamp(0, 1)) };
  };
  let last: { d: DotNodes; n: ReturnType<typeof nodes> } | null = null;
  const of = (d: DotNodes) => {
    if (last?.d !== d) last = { d, n: nodes(d) };
    return last.n;
  };

  const cloud = dotCloud({
    positions: dots.positions,
    sizes: dots.sizes,
    colors: dots.tones,
    extra: dots.shape,
    extraB: dots.place,
    seed: 11,
    blend: 'normal',
    minPixels: 1.05,
    // Its own distances: the picture has no air in it but the mist.
    haze: { color: '#000000', density: 1e-6 },
    name: 'ink:moss',
    renderOrder: -20,
    position: (d) => {
      const pixel = d.extraB.z.mul(PIXEL);
      const loose = float(1).sub(smoothstep(0.1, 0.7, d.color.z)).mul(p.loosen * 0.4).add(1);
      const reach = pixel.mul(p.drift * calm).mul(loose).mul(flow).mul(clearFrontMotion(d.home).mul(3).add(1)).mul(step(d.extra.y, KIND.star - 0.5));
      const air = currents(as<V3>(d.home.div(d.extraB.z.mul(0.12))), as<F>(s.u.flowClock.mul(0.8).add(d.extra.z.mul(9)))).mul(reach);
      // A clear lifts them off their crest; they settle again.
      return as<V3>(d.home.add(air).add(vec3(0, clearFrontMotion(d.home).mul(pixel).mul(d.extra.w.mul(9).add(2)).mul(step(d.extra.y, KIND.star - 0.5)), 0)));
    },
    scale: (d) => {
      const m = of(d);
      return as<F>(s.u.wetness.mul(0.14).add(1).mul(swell).mul(m.turn.swell.mul(0.7).add(m.wet.mul(0.4)).add(m.fresh.mul(0.6)).add(1)).mul(step(5e-4, m.shine.add(m.cover))).mul(fuller));
    },
    stretch: (d) => as<V3>(vec3(d.extra.x.mul(fuller), 0, 0)),
    light: (d) => {
      const { shine, cover } = of(d);
      const kind = d.extra.y;
      const gold = step(KIND.gold - 0.5, kind).mul(step(kind, KIND.gold + 0.5));
      const warm = max(gold, step(KIND.star - 0.5, kind).mul(step(0.72, d.extra.w)));
      const night = mix(mix(s.tones.distant, s.tones.moonlit, d.extra.w.mul(0.6).add(0.4)), s.tones.gold, warm);
      // Pure light: as bright as a lamp whatever its hue, or the night would tint it.
      const pale = night.div(max(night.x, max(night.y, night.z)));
      const green = step(KIND.green - 0.5, kind);
      const day = mix(mix(s.tones.near, s.tones.malachite.mul(0.12), 0.5), mix(asPaint(as<V3>(s.tones.malachite.mul(0.75))), asPaint(as<V3>(s.tones.gold.mul(1.05))), gold), green);
      return as<V3>(day.mul(cover).add(pale.mul(shine).mul(GLOW)).div(max(cover.add(shine), 1e-4)));
    },
    opacity: (d) => {
      const { shine, cover } = of(d);
      return as<F>(clamp(cover.add(shine), 0, 1));
    },
  });
  return { cloud, swell, flow, shimmer };
}
