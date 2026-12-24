import { afterEach, describe, expect, it } from 'vitest';
import { Scene, Vector3, Vector4 } from 'three/webgpu';
import { uniform } from 'three/tsl';
import { Noise2, environmentUniforms, frameUniforms, type EnvironmentContext } from '@prismfall/sdk';
import { land } from './land';
import {
  GROUND_WAVE,
  NEAR_STEPS,
  PASSING,
  STEP_REACH,
  SWING,
  WAVE_OVER,
  addStep,
  cast,
  frontLight,
  fullness,
  giants,
  groundWave,
  passingLight,
  riverCentre,
  riverHalf,
  riverShore,
  skyColour,
  stepLean,
  swing,
  throughTheNight,
  tremor,
  tremorLight,
  type F,
  type Giants,
  type V2,
  type V3,
} from './shared';
import { DEG, createValley, direction } from './valley';
import stage from './stage.json';

/*
 * What moves in the valley is written twice: in plain TypeScript, where it can be looked at, and in
 * TSL, where it runs. A TSL expression is a tree of nodes; `read` works such a tree out on the CPU,
 * so what is checked here is the shader's own formula and not another copy of it.
 */

type Value = number | readonly number[];
interface TreeNode {
  readonly type: string;
  readonly value?: unknown;
  readonly op?: string;
  readonly method?: string;
  readonly aNode?: TreeNode;
  readonly bNode?: TreeNode;
  readonly cNode?: TreeNode;
  readonly node?: TreeNode & { readonly array?: readonly { toArray(): number[] }[] };
  readonly indexNode?: TreeNode;
  readonly nodes?: readonly TreeNode[];
  readonly components?: string;
  readonly convertTo?: string;
}

const each = (f: (...x: number[]) => number, ...v: Value[]): Value => {
  const size = Math.max(...v.map((x) => (typeof x === 'number' ? 0 : x.length)));
  const at = (x: Value, i: number): number => (typeof x === 'number' ? x : (x[i] as number));
  return size === 0 ? f(...(v as number[])) : Array.from({ length: size }, (_, i) => f(...v.map((x) => at(x, i))));
};
const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));
const OPS: Record<string, (a: number, b: number) => number> = { '+': (a, b) => a + b, '-': (a, b) => a - b, '*': (a, b) => a * b, '/': (a, b) => a / b };
type Sum = (a: number, b: number, c: number) => number;
const MATHS: Record<string, Sum> = {
  sqrt: Math.sqrt,
  exp: Math.exp,
  log: Math.log,
  sin: Math.sin,
  cos: Math.cos,
  asin: Math.asin,
  abs: Math.abs,
  sign: Math.sign,
  negate: (x) => -x,
  atan: (y, x) => (Number.isNaN(x) ? Math.atan(y) : Math.atan2(y, x)),
  max: (a, b) => Math.max(a, b),
  min: (a, b) => Math.min(a, b),
  pow: (a, b) => Math.pow(a, b),
  step: (edge, x) => (x < edge ? 0 : 1),
  mix: (a, b, t) => a + (b - a) * t,
  clamp,
  smoothstep: (a, b, x) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  },
};

/** The value of a TSL expression with its uniforms as they stand. */
function read(root: unknown): Value {
  const known = new Map<TreeNode, Value>();
  const go = (n: TreeNode): Value => {
    let v = known.get(n);
    if (v === undefined) known.set(n, (v = work(n)));
    return v;
  };
  const work = (n: TreeNode): Value => {
    switch (n.type) {
      case 'ConstNode':
      case 'UniformNode': {
        const v = n.value as number | { toArray(): number[] };
        return typeof v === 'number' ? v : v.toArray();
      }
      case 'UniformArrayElementNode':
        return (n.node!.array![go(n.indexNode!) as number] as Vector4).toArray();
      case 'OperatorNode': {
        const f = OPS[n.op as string];
        if (f) return each(f, go(n.aNode!), go(n.bNode!));
        break;
      }
      case 'MathNode': {
        const args = [n.aNode, n.bNode, n.cNode].map((x) => (x ? go(x) : Number.NaN));
        if (n.method === 'length') return Math.hypot(...(args[0] as number[]));
        if (n.method === 'dot') return (args[0] as number[]).reduce((sum, x, i) => sum + x * ((args[1] as number[])[i] as number), 0);
        const f = MATHS[n.method as string] as ((...x: number[]) => number) | undefined;
        if (f) return each(f, ...args);
        break;
      }
      case 'SplitNode': {
        const v = go(n.node!) as readonly number[];
        const out = [...(n.components as string)].map((c) => v[(/[rgba]/.test(c) ? 'rgba' : 'xyzw').indexOf(c)] as number);
        return out.length === 1 ? (out[0] as number) : out;
      }
      case 'JoinNode':
        return n.nodes!.flatMap((x) => go(x) as number | number[]);
      case 'ConvertNode':
        return n.convertTo === 'int' ? each(Math.trunc, go(n.node!)) : go(n.node!);
    }
    throw new Error(`the tests cannot read a ${n.type} (${n.op ?? n.method ?? ''})`);
  };
  return go(root as TreeNode);
}

const world = (): Giants => giants({ ground: {}, scene: new Scene() } as unknown as EnvironmentContext);
const number = (v = 0) => uniform(v);
const time = number();
const T = cast<F>(time);
const steps = (from: number, to: number, by: number): number[] => Array.from({ length: Math.round((to - from) / by) + 1 }, (_, i) => from + i * by);

describe('the river', () => {
  const p = land.schema.parse(stage.environment.layers.find((l) => l.type === 'giantsLand')?.params);
  const valley = createValley(p.river, p.land, p.volcanoes, new Noise2(p.seed));
  const [x, z] = [number(), number()];
  const nodes = [riverCentre(p.river, cast<F>(z)), riverHalf(p.river, cast<F>(z)), riverShore(p.river, cast<F>(x), cast<F>(z))];

  it('has the same banks in the shader as for whoever is planted or walks beside it', () => {
    for (const zz of steps(-300, 20, 20)) {
      for (const xx of [-90, -40, -11, 0, 18, 70]) {
        x.value = xx;
        z.value = zz;
        const [centre, half, shore] = nodes.map((n) => read(n) as number);
        expect(centre).toBeCloseTo(valley.centre(zz), 6);
        expect(half).toBeCloseTo(valley.half(zz), 6);
        expect(shore, `${xx}, ${zz}`).toBeCloseTo(valley.shore(xx, zz), 6);
      }
    }
  });
});

describe('a heavy step', () => {
  const place = uniform(new Vector3());
  const at = cast<V2>(cast<V3>(place).xy);

  it('leans the ferns out, back past the upright and to rest, and in the shader as here', () => {
    const g = world();
    const lean = stepLean(g, at, T);
    addStep(g, 10, -20, 100, 1);
    let [most, least] = [0, 0];
    for (const d of [1, 3, 6, 12]) {
      place.value.set(10 + d * 0.6, -20 + d * 0.8, 0);
      for (const age of steps(0, 4, 0.05)) {
        time.value = 100 + age;
        const [lx, lz] = read(lean) as number[];
        const wanted = swing(age - (d + 0.05) / SWING.spread) * Math.exp(-(((d + 0.05) / STEP_REACH) ** 2)) * (d / (d + 0.05));
        expect(lx).toBeCloseTo(wanted * 0.6, 6);
        expect(lz).toBeCloseTo(wanted * 0.8, 6);
        most = Math.max(most, wanted);
        least = Math.min(least, wanted);
        if (age > 3.6) expect(Math.abs(wanted)).toBeLessThan(0.01);
      }
    }
    expect(most).toBeGreaterThan(0.6);
    expect(least).toBeLessThan(-0.2);
  });

  it('sends one soft ring of light out through the leaves', () => {
    const g = world();
    const light = tremor(g, at, T);
    addStep(g, 0, 0, 10, 1);
    /** When the ring is brightest at a distance. */
    const peak = (d: number): { readonly when: number; readonly light: number } => {
      let best = { when: 0, light: 0 };
      let last = 0;
      for (const age of steps(0, 4, 1 / 60)) {
        place.value.set(d, 0, 0);
        time.value = 10 + age;
        const v = read(light) as number;
        expect(v).toBeCloseTo(Math.min(1.3, tremorLight(d, age)), 6);
        // A swell, not a flash: it takes its tenth of a second to come.
        expect(Math.abs(v - last)).toBeLessThan(0.22);
        last = v;
        if (v > best.light) best = { when: age, light: v };
      }
      expect(last).toBeLessThan(0.01);
      return best;
    };
    // It begins around the foot, not under it, and is weaker the further it gets.
    const [under, ...rings] = [0.5, 3, 6, 9].map(peak);
    expect(under!.light).toBeGreaterThan(0.4);
    expect(rings[0]!.light).toBeGreaterThan(0.7);
    expect(rings[0]!.when).toBeGreaterThan(under!.when);
    for (let i = 1; i < rings.length; i++) {
      expect(rings[i]!.when).toBeGreaterThan(rings[i - 1]!.when);
      expect(rings[i]!.light).toBeLessThan(rings[i - 1]!.light);
    }
    expect(rings[2]!.light).toBeGreaterThan(0.1);
  });

  it('never takes the place of one the ferns still feel', () => {
    const g = world();
    for (let i = 0; i < NEAR_STEPS; i++) expect(addStep(g, i, 0, 50 + i * 0.01, 1)).toBe(true);
    const full = g.stepValues.map((s) => s.clone());
    // Twelve steps in a tenth of a second: the thirteenth has to do without.
    expect(addStep(g, 99, 0, 50.15, 1)).toBe(false);
    expect(g.stepValues.every((s, i) => s.equals(full[i]!))).toBe(true);
    // A little later the oldest of them is hardly felt any more.
    expect(addStep(g, 99, 0, 51.4, 1)).toBe(true);
    expect(g.stepValues.findIndex((s) => s.x === 99)).toBe(0);
    // A light one goes before a heavy one of the same age, and a light one does not push a heavy one out.
    const h = world();
    for (let i = 0; i < NEAR_STEPS; i++) addStep(h, i, 0, 50, i === 5 ? 0.2 : 1);
    expect(addStep(h, 99, 0, 50.2, 0.3)).toBe(false);
    expect(addStep(h, 99, 0, 50.2, 1)).toBe(true);
    expect(h.stepValues.findIndex((s) => s.x === 99)).toBe(5);
  });
});

describe('the light of a clear', () => {
  const place = uniform(new Vector3());
  const node = frontLight(cast<V3>(place), T);
  const { near, far, travel } = stage.clearWave;
  /** Strength and reach of a clear of one to four lines, as the game sends them. */
  const CLEARS = [0.32, 0.5, 0.68, 1].map((strength) => ({ strength, reach: 0.55 + 0.75 * strength, width: 0.03 + 0.05 * strength }));
  const calm = new Vector4(-1000, 0, 0, 0.05);
  const slots = [frameUniforms.wave0, frameUniforms.wave1, frameUniforms.wave2, frameUniforms.wave3];

  afterEach(() => slots.forEach((s) => s.value.copy(calm)));

  const send = (slot: number, when: number, clear: (typeof CLEARS)[number]): void => {
    slots[slot]!.value.set(when, clear.strength, clear.reach, clear.width);
  };
  const out = (x: number): number => near * Math.pow(far / near, x);
  const setUp = (): void => {
    slots.forEach((s) => s.value.copy(calm));
    frameUniforms.waveOrigin.value.set(0, 0, 0);
    frameUniforms.waveShape.value.set(near, 1 / Math.log(far / near), 1 / travel);
    frameUniforms.waveLight.value = 1;
  };

  it('is in the shader what it is here', () => {
    setUp();
    for (const clear of CLEARS) {
      send(0, 200, clear);
      for (const x of [0, 0.15, 0.4, 0.7, 0.95]) {
        place.value.set(0, 0, -out(x));
        for (const age of steps(0, 5, 0.25)) {
          time.value = 200 + age;
          expect(read(node) as number, `${clear.strength} at ${x} after ${age} s`).toBeCloseTo(Math.min(1.4, passingLight(x, age, clear.strength, clear.reach, travel)), 3);
        }
      }
    }
  });

  it('is seen of a single line as well: half as bright as a QUAD’s, only not so far', () => {
    const [one, , , four] = CLEARS;
    const at = (x: number, c: (typeof CLEARS)[number]): number => passingLight(x, x * travel + 1e-6, c.strength, c.reach, travel);
    for (const x of [0.02, 0.2, 0.4, 0.5]) expect(at(x, one!)).toBeGreaterThan(at(x, four!) * 0.5);
    expect(at(0.9, one!)).toBeLessThan(0.05);
    expect(at(0.9, four!)).toBeGreaterThan(0.5);
    // The ferns around the player light up within half a second, the far plain within three.
    expect((Math.log(24 / near) / Math.log(far / near)) * travel).toBeLessThan(0.7);
  });

  it('comes softly and stays in the leaves for a while', () => {
    for (const c of CLEARS) {
      let last = passingLight(0.3, 0, c.strength, c.reach, travel);
      let [lit, over] = [0, 0];
      for (const age of steps(1 / 60, 6, 1 / 60)) {
        const v = passingLight(0.3, age, c.strength, c.reach, travel);
        expect(Math.abs(v - last)).toBeLessThan(0.1);
        if (v > 0.3) lit += 1 / 60;
        if (v > 0.02) over = age;
        last = v;
      }
      expect(lit).toBeGreaterThan(0.5);
      expect(over).toBeLessThan(0.3 * travel + PASSING.after * 4.5);
    }
  });

  it('has room for one clear after another, and none for a player who wants none of it', () => {
    setUp();
    send(0, 300, CLEARS[3]!);
    send(1, 300.2, CLEARS[3]!);
    send(2, 300.4, CLEARS[3]!);
    place.value.set(0, 0, -out(0.1));
    time.value = 300.9;
    expect(read(node)).toBeCloseTo(1.4, 5);
    frameUniforms.waveLight.value = 0;
    expect(read(node)).toBe(0);
    frameUniforms.waveLight.value = 1;
  });
});

describe('the wave through the ground', () => {
  it('rolls in evenly from the horizon to the player’s feet, and dies away', () => {
    const g = world();
    const d = number();
    const node = groundWave(g, cast<F>(d), T);
    g.u.wave.value.set(40, 1, 4, 0);
    const arrives = (distance: number): number => {
      d.value = distance;
      let best = 0;
      let when = 0;
      for (const t of steps(0, 12, 0.02)) {
        time.value = 40 + t;
        const v = read(node) as number;
        if (v > best + 1e-9) [best, when] = [v, t];
      }
      expect(best).toBeGreaterThan(0.95);
      // Gone, and no longer asked for, when the next one may leave.
      time.value = 40 + 4 * WAVE_OVER;
      expect(read(node)).toBe(0);
      return when;
    };
    const share = (distance: number): number => Math.log(GROUND_WAVE.from / distance) / Math.log(GROUND_WAVE.from / GROUND_WAVE.to);
    for (const distance of [500, 250, 90, 40]) expect(arrives(distance)).toBeCloseTo(4 * share(distance), 1);
    // Not before it has left.
    time.value = 39.9;
    for (const distance of [600, 200, 30]) {
      d.value = distance;
      expect(read(node)).toBe(0);
    }
  });
});

describe('the light on the horizon', () => {
  const g = world();
  const way = uniform(new Vector3());
  const all = skyColour(g, cast<V3>(way));
  const before = skyColour(g, cast<V3>(way), 0.05);
  const none = skyColour(g, cast<V3>(way), 0);
  const look = (node: V3, azimuth: number, elevation: number): number => {
    way.value.set(...direction(azimuth, elevation));
    return (read(node) as number[]).reduce((sum, v) => sum + v, 0);
  };

  it('stands behind the mountains, which are dark against it', () => {
    g.glowValues[0]!.set(-24 * DEG, 0.8, 12 * DEG, 6);
    for (const e of [1, 4, 8]) {
      const lit = look(all, -24, e) - look(none, -24, e);
      expect(lit).toBeGreaterThan(look(none, -24, e) * 2);
      // What the air in front of them has of it.
      expect(look(before, -24, e) - look(none, -24, e)).toBeCloseTo(lit * 0.05, 6);
    }
    g.glowValues[0]!.y = 0;
  });

  it('reaches over the volcanoes and leaves the sky behind the board alone', () => {
    g.glowValues[0]!.set(-24 * DEG, 0.8, 12 * DEG, 6);
    const lit = (azimuth: number, elevation: number): number => look(all, azimuth, elevation) - look(none, azimuth, elevation);
    expect(lit(-24, 9)).toBeGreaterThan(lit(-24, 1) * 0.2);
    expect(lit(0, 4)).toBeLessThan(lit(-24, 4) * 0.45);
    expect(lit(24, 4)).toBeLessThan(lit(-24, 4) * 0.05);
    g.glowValues[0]!.y = 0;
  });
});

describe('the night turned round', () => {
  type Rgb = readonly [number, number, number];
  const g = world();
  const wanted = uniform(new Vector3());
  const node = throughTheNight(g, cast<V3>(wanted));
  const asked = (day: number, [r, green, b]: Rgb): number[] => {
    environmentUniforms.daylight.value = day;
    g.air.day.value = day;
    wanted.value.set(r, green, b);
    return read(node) as number[];
  };

  afterEach(() => {
    environmentUniforms.daylight.value = 1;
  });

  it('asks by day for just what is wanted', () => {
    for (const c of [[0.02, 0.05, 0.03], [0.3, 0.4, 0.2], [1.2, 1, 0.7]] as Rgb[]) asked(1, c).forEach((v, i) => expect(v).toBeCloseTo(c[i]!, 6));
  });

  it('asks at night for more of everything, and of more the more is wanted', () => {
    let last = 0;
    for (const y of [0.002, 0.01, 0.03, 0.08, 0.2, 0.5, 1]) {
      const [, v] = asked(0, [y * 0.8, y, y * 0.7]) as [number, number, number];
      expect(v).toBeGreaterThan(y);
      expect(v).toBeGreaterThan(last);
      last = v;
    }
  });

  it('goes from one to the other without a step', () => {
    for (const c of [[0.02, 0.05, 0.03], [0.1, 0.2, 0.12], [0.5, 0.6, 0.3]] as Rgb[]) {
      let last = asked(0, c)[1]!;
      const whole = Math.abs(asked(1, c)[1]! - last);
      for (const day of steps(0.002, 1, 0.002)) {
        const v = asked(day, c)[1]!;
        expect(Math.abs(v - last), `${c[1]} at ${day.toFixed(3)}`).toBeLessThan(whole * 0.03 + 0.004);
        last = v;
      }
    }
  });
});

describe('a meadow of fewer dots', () => {
  it('has larger ones, within reason', () => {
    expect(fullness(1)).toBe(1);
    expect(fullness(0.35)).toBeGreaterThan(1.4);
    expect(fullness(0.01)).toBe(1.5);
    expect(fullness(1.4)).toBeLessThan(0.9);
    expect(fullness(0)).toBe(1.5);
    expect(fullness(9)).toBe(0.8);
  });
});
