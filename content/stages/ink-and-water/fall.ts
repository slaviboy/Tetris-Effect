import { clamp, float, fract, max, mix, sin, smoothstep, step, uniform, vec3 } from 'three/tsl';
import { clearFront, dotCloud, floatUniform, seeded, z, type DotCloud, type DotNodes } from '@prismfall/sdk';
import type { Gap } from './folds';
import { as, asPaint, fieldAt, GLOW, grainAt, lagNode, mistNode, PIXEL, pointAt, turnNodes, viewOf, washNode, wetNode, type F, type Sheet, type V3 } from './sheet';

/**
 * Waterfalls: fine dots falling in threads down a cleft the folds leave open.
 *
 * The water is what a painter does not paint. By day it is mostly bare paper let down between two
 * black edges of rock, with a little pale ink in it for its own shadow; by night the threads carry
 * the light. Each thread keeps its lane and its own pace, clots of water travel down it, and near
 * the foot the threads open and are lost in the mist.
 */

export const zFall = z.object({
  /** Azimuth of its lip, and how far it leans on the way down (degrees). */
  az: z.number(),
  lean: z.number().default(0.3),
  /** Elevations of lip and foot. */
  el: z.tuple([z.number(), z.number()]),
  distance: z.number().positive(),
  /** Width at the lip and at the foot (degrees). */
  width: z.tuple([z.number().positive(), z.number().positive()]).default([0.4, 0.85]),
  /** Seconds a thread takes from lip to foot. */
  seconds: z.number().positive().default(4.6),
  /** Its share of the falling dots. */
  share: z.number().positive().default(1),
  /** Light at night. */
  light: z.number().min(0).default(1),
});
export type FallSpec = z.infer<typeof zFall>;

/** Middle and half width of a fall at a share of its way down (0 lip, 1 foot). */
export function fallLine(f: FallSpec, down: number): { az: number; half: number } {
  // It slides a little over ledges on the way.
  const slide = Math.sin(down * 7.1 + f.az) * 0.12 * down;
  return { az: f.az + f.lean * down + slide, half: (f.width[0] + (f.width[1] - f.width[0]) * down * down) / 2 };
}

/** The clefts the falls need in the folds behind them. */
export const gapsOf = (falls: readonly FallSpec[]): Gap[] =>
  falls.map((f) => ({
    distance: f.distance,
    at: (el) => {
      const down = (el - f.el[0]) / (f.el[1] - f.el[0]);
      return down < -0.05 || down > 1 ? null : fallLine(f, Math.max(0, down));
    },
  }));

/**
 * What the falls do to the washes behind them: 0 on the water itself, 1 away from it, and above 1
 * along its edges, where the rock is wet and black. TSL twin of `fallLine`.
 */
export function cleftNode(falls: readonly FallSpec[], az: F, el: F): F {
  let keep: F = float(1);
  for (const f of falls) {
    const down = el.sub(f.el[0]).div(f.el[1] - f.el[0]);
    const d = down.clamp(0, 1);
    const middle = d.mul(f.lean).add(sin(d.mul(7.1).add(f.az)).mul(0.12).mul(d)).add(f.az);
    const half = d.mul(d).mul((f.width[1] - f.width[0]) / 2).add(f.width[0] / 2);
    const off = az.sub(middle).abs().div(half);
    const within = smoothstep(-0.06, 0.02, down).mul(smoothstep(1, 0.86, down));
    const water = smoothstep(1.15, 0.75, off).mul(within);
    const edge = smoothstep(1, 1.5, off).mul(smoothstep(4.6, 1.6, off)).mul(within);
    keep = as<F>(keep.mul(float(1).sub(water.mul(0.94))).add(edge.mul(0.9)));
  }
  return keep;
}

/** How far down a drop is after a share of its time: it leaves the lip slowly and gathers pace. */
export const dropped = (t: number): number => t * (0.42 + 0.58 * t);

const THREADS = 11;

export function fallCloud(s: Sheet, falls: readonly FallSpec[], count: number, seed: number, reduced: boolean): { cloud: DotCloud; speed: { value: number }; glow: { value: number }; update(dt: number): void } {
  const rand = seeded(seed + 501);
  const shares = falls.reduce((sum, f) => sum + f.share, 0);
  const n = Math.max(1, count);
  const positions = new Float32Array(n * 3);
  const fallen = new Float32Array(n * 3);
  const sizes = new Float32Array(n);
  const extra = new Float32Array(n * 4);
  const extraB = new Float32Array(n * 4);
  let i = 0;
  falls.forEach((f, k) => {
    const mine = k === falls.length - 1 ? n - i : Math.min(n - i, Math.round((n * f.share) / shares));
    const lane = Array.from({ length: THREADS }, () => ({ at: rand() * 2 - 1, pace: 0.86 + rand() * 0.3, body: 0.35 + rand() * 0.65 }));
    for (let j = 0; j < mine; j++, i++) {
      const thread = Math.floor(rand() * THREADS);
      const l = lane[thread]!;
      const side = Math.max(-1, Math.min(1, l.at + (rand() + rand() - 1) * 0.34));
      const top = fallLine(f, 0);
      const foot = fallLine(f, 1);
      const a = pointAt(top.az + side * top.half, f.el[0] + (rand() - 0.5) * 0.12, f.distance);
      const b = pointAt(foot.az + side * foot.half * 1.15, f.el[1], f.distance);
      positions.set(a, i * 3);
      fallen.set([b[0] - a[0], b[1] - a[1], b[2] - a[2]], i * 3);
      sizes[i] = f.distance * PIXEL * (1.05 + Math.pow(rand(), 2) * 1.5);
      // When it leaves the lip, the thread's pace, which thread, whether it is a dot of ink or of paper.
      extra.set([rand(), l.pace / f.seconds, (thread + k * 17.3) * 0.137, rand() < 0.26 ? 1 : 0], i * 4);
      extraB.set([l.body * f.light, side, f.distance, rand()], i * 4);
    }
  });
  const clock = uniform(0);
  const speed = floatUniform(1);
  const glow = floatUniform(1);
  let last: { d: DotNodes; n: ReturnType<typeof nodes> } | null = null;
  const nodes = (d: DotNodes) => {
    const t = fract(d.extra.x.add(clock.mul(d.extra.y)));
    const down = t.mul(t.mul(0.58).add(0.42));
    const at = d.home.add(d.color.mul(down));
    const view = viewOf(as<V3>(at));
    const field = fieldAt(s, view.az, view.el);
    const turn = turnNodes(s, as<F>(field.x), lagNode(s, as<F>(d.extraB.z)));
    const mist = mistNode(s, view.az, view.el, as<F>(float(1).sub(down).mul(6.5)), 0.4);
    // Clots of water run down each thread.
    const clot = grainAt(s, as<F>(d.extra.z.add(clock.mul(0.013))), as<F>(down.mul(0.8).sub(clock.mul(0.1)).add(d.extra.z.mul(3)))).y;
    const lip = smoothstep(0, 0.05, down).mul(smoothstep(1, 0.9, down));
    const body = smoothstep(0.32, 0.62, clot).mul(0.7).add(0.3).mul(lip).mul(float(1).sub(mist.mul(0.7)));
    return { down, view, field, turn, mist, body: as<F>(body) };
  };
  const of = (d: DotNodes) => {
    if (last?.d !== d) last = { d, n: nodes(d) };
    return last.n;
  };
  const layers = (d: DotNodes) => {
    const m = of(d);
    const ink = d.extra.w;
    const wet = wetNode(s, as<F>(d.extraB.z));
    const paint = m.turn.ink.mul(m.body).mul(mix(float(0.62), float(0.34), ink));
    const light = d.extraB.x.mul(m.turn.night).mul(m.body).mul(mix(float(0.42), float(0.12), ink)).mul(glow).mul(wet.add(1)).mul(clearFront(d.home).mul(0.5).add(1)).mul(float(1).sub(m.field.y.mul(0.7)));
    return { paint: as<F>(paint), shine: as<F>(light.div(GLOW).clamp(0, 1)) };
  };
  const cloud = dotCloud({
    positions,
    sizes,
    colors: fallen,
    extra,
    extraB,
    seed: 13,
    blend: 'normal',
    minPixels: 1.05,
    haze: { color: '#000000', density: 1e-6 },
    name: 'ink:falls',
    renderOrder: -19,
    position: (d) => {
      const m = of(d);
      const sway = sin(m.down.mul(9).add(d.extra.z.mul(40)).sub(clock.mul(1.3))).mul(m.down).mul(d.extraB.z).mul(PIXEL * 1.3);
      // At the foot it opens and hangs in the air.
      const open = smoothstep(0.82, 1, m.down).mul(d.extraB.w.sub(0.5)).mul(d.extraB.z).mul(PIXEL * 26);
      return as<V3>(d.home.add(d.color.mul(m.down)).add(vec3(sway.add(open), open.abs().mul(0.35), 0)));
    },
    scale: (d) => as<F>(max(of(d).turn.swell.mul(0.5).add(1), 0).mul(smoothstep(0.82, 1, of(d).down).mul(0.8).add(1))),
    stretch: (d) => as<V3>(vec3(0, d.color.y.mul(d.extra.y).mul(of(d).down.mul(0.075).add(0.022)).mul(speed), 0)),
    light: (d) => {
      const { paint, shine } = layers(d);
      const m = of(d);
      const paper = asPaint(as<V3>(s.tones.paper.mul(washNode(s, as<F>(m.field.y)))));
      const dayTone = mix(paper, s.tones.far, step(0.5, d.extra.w));
      return as<V3>(dayTone.mul(paint).add(s.tones.moonlit.mul(shine).mul(GLOW)).div(max(paint.add(shine), 1e-4)));
    },
    opacity: (d) => {
      const { paint, shine } = layers(d);
      return as<F>(clamp(paint.add(shine), 0, 1));
    },
  });
  return {
    cloud,
    speed,
    glow,
    update(dt) {
      clock.value += Math.min(0.1, dt) * speed.value * (reduced ? 0.4 : 1);
    },
  };
}
