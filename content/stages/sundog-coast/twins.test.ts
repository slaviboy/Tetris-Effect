import { afterEach, describe, expect, it } from 'vitest';
import { Vector3, Vector4, type Scene } from 'three/webgpu';
import { uniform } from 'three/tsl';
import { frameUniforms, seeded, type EnvironmentContext } from '@prismfall/sdk';
import { windAt } from './iceField';
import { blowAt, bodyAt, breathAt, liftAt, passingLight, puffAt, ribbonAt, smokeAt, strikeLight, type WhalePose } from './motion';
import { blowNode, bodyNode, liftNode, puffNode, ribbonNode, smokeNode } from './motionNodes';
import { ARCS, CALM, EYE, azimuthOf, bend, czaAltitude, czaReach, direction, display, iceIndex, makeLens, openness, sundogAzimuth, trace, type ArcLevels, type Vec } from './optics';
import { bendNode, cast, displayNode, opennessNode, traceNode, unbendNode, type DisplayNodes, type F, type V3, type V4 } from './opticsNodes';
import { frontLight, quietNode, strike, strikeNode, sundog, windNode, type Sundog } from './shared';
import stage from './stage.json';

/*
 * The optics and the movements of this world are written twice: in plain TypeScript, where they can
 * be looked at, and in TSL, where they run. A TSL expression is a tree of nodes; `read` works such a
 * tree out on the CPU, so what is checked here is the shader's own formula and not another copy of it.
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
  readonly condNode?: TreeNode;
  readonly ifNode?: TreeNode;
  readonly elseNode?: TreeNode;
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
const OPS: Record<string, (a: number, b: number) => number> = {
  '+': (a, b) => a + b,
  '-': (a, b) => a - b,
  '*': (a, b) => a * b,
  '/': (a, b) => a / b,
  '<': (a, b) => (a < b ? 1 : 0),
};
type Sum = (a: number, b: number, c: number) => number;
const MATHS: Record<string, Sum> = {
  sqrt: Math.sqrt,
  exp: Math.exp,
  log: Math.log,
  sin: Math.sin,
  cos: Math.cos,
  asin: Math.asin,
  acos: Math.acos,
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
const dot = (a: readonly number[], b: readonly number[]): number => a.reduce((sum, x, i) => sum + x * (b[i] as number), 0);
/** GLSL's and WGSL's `refract`. */
const refract = (ray: readonly number[], n: readonly number[], eta: number): number[] => {
  const c = dot(ray, n);
  const k = 1 - eta * eta * (1 - c * c);
  return ray.map((x, i) => (k < 0 ? 0 : eta * x - (eta * c + Math.sqrt(k)) * (n[i] as number)));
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
      case 'ConditionalNode':
        return go(n.condNode!) ? go(n.ifNode!) : go(n.elseNode!);
      case 'MathNode': {
        const args = [n.aNode, n.bNode, n.cNode].map((x) => (x ? go(x) : Number.NaN));
        if (n.method === 'length') return Math.hypot(...(args[0] as number[]));
        if (n.method === 'dot') return dot(args[0] as number[], args[1] as number[]);
        if (n.method === 'refract') return refract(args[0] as number[], args[1] as number[], args[2] as number);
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

const steps = (from: number, to: number, by: number): number[] => Array.from({ length: Math.round((to - from) / by) + 1 }, (_, i) => from + i * by);
const number = (v = 0) => uniform(v);
const context = (): EnvironmentContext => ({ ground: {}, uniforms: frameUniforms, scene: {} as Scene }) as unknown as EnvironmentContext;
const close = (got: Value, wanted: Value, digits: number, about: string): void => {
  const [a, b] = [got, wanted].map((v) => (typeof v === 'number' ? [v] : [...v])) as [number[], number[]];
  expect(a.length, about).toBe(b.length);
  a.forEach((v, i) => expect(v, `${about} [${i}]`).toBeCloseTo(b[i]!, digits));
};

const look = uniform(new Vector3());
const V = cast<V3>(look);
/** Directions all over the sky and the ice in front of the player, some of them right at the arcs. */
const DIRECTIONS: Vec[] = (() => {
  const rand = seeded(9);
  const out: Vec[] = [];
  for (let i = 0; i < 500; i++) out.push(direction(-70 + 140 * rand(), -30 + 85 * rand()));
  for (const az of [-22.4, -22, 0.01, 21.9, 22.3, 24, 30]) for (const alt of [2.5, 3.2, 4.4, 25.3, 48]) out.push(direction(az, alt));
  return out.map((v) => [...v] as const);
})();

describe('the display', () => {
  /** What the world tells its shaders when the light stands at `altitude`. */
  const told = (altitude: number, arcs: ArcLevels, colour = 1): { readonly nodes: DisplayNodes; readonly light: Vec } => {
    const light = [...direction(0, altitude)] as unknown as Vec;
    const hues = [0.06, 0.42, 0.86].map(iceIndex) as [number, number, number];
    const uniforms = {
      dir: uniform(new Vector3(...light)),
      sun: uniform(new Vector4(altitude, czaReach(altitude, hues[1]), colour, 0)),
      dogs: uniform(new Vector3(...hues.map((n) => sundogAzimuth(altitude, n)))),
      zenith: uniform(new Vector3(...hues.map((n) => czaAltitude(altitude, n)))),
    };
    const values = ARCS.map((a) => uniform(new Vector4(arcs[a].steady, arcs[a].extra, arcs[a].unfold, 0)));
    const element = (i: unknown): unknown => values[read(i) as number];
    return { light, nodes: { dir: cast<V3>(uniforms.dir), sun: cast<V4>(uniforms.sun), dogs: cast<V3>(uniforms.dogs), zenith: cast<V3>(uniforms.zenith), arcs: { element } } };
  };
  const half = (over: Partial<ArcLevels> = {}): ArcLevels => ({ ...(Object.fromEntries(ARCS.map((a, i) => [a, { steady: 0.2 + 0.1 * i, extra: 1.4, unfold: 0.15 * i }])) as unknown as ArcLevels), ...over });

  it('is in the shader what it is here, for every arc, height of the light and moment of unfolding', () => {
    for (const altitude of [3.2, 4.6, 11])
      for (const blur of [1, 2.8]) {
        const arcs = half();
        const { nodes, light } = told(altitude, arcs);
        const node = displayNode(V, nodes, blur);
        for (const v of DIRECTIONS) {
          look.value.set(...v);
          close(read(node), display(v, light, arcs, blur), 5, `${v.map((x) => x.toFixed(2)).join()} at ${altitude}, blur ${blur}`);
        }
      }
  });

  it('is grey by moonlight: the same light without its colours', () => {
    const arcs = half();
    const { nodes, light } = told(3.2, arcs, 0);
    const node = displayNode(V, nodes);
    for (const v of DIRECTIONS.slice(0, 200)) {
      look.value.set(...v);
      const c = display(v, light, arcs);
      const grey = (c[0] + c[1] + c[2]) / 3;
      close(read(node), [grey, grey, grey], 5, v.join());
    }
  });

  it('is shown through the same lens, and the lens can be undone', () => {
    const light = [...direction(0, 4)] as unknown as Vec;
    const lens = makeLens(33.5);
    const L = cast<V3>(uniform(new Vector3(...light)));
    const [there, back] = [bendNode(V, L, lens), unbendNode(bendNode(V, L, lens), L, lens)];
    for (const v of DIRECTIONS) {
      look.value.set(...v);
      close(read(there), bend(v, light, lens, [0, 0, 0]), 6, v.join());
      close(read(back), v, 5, v.join());
    }
  });

  it('sends light through a crystal as the crystals were grown with', () => {
    const [entry, exit] = [uniform(new Vector3()), uniform(new Vector3())];
    const light = [...direction(0, 4)] as unknown as Vec;
    const index = number(1.31);
    const node = traceNode(cast<V3>(uniform(new Vector3(...light))), cast<V3>(entry), cast<V3>(exit), cast<F>(index));
    const rand = seeded(4);
    const out: [number, number, number] = [0, 0, 0];
    let [through, blocked] = [0, 0];
    for (let i = 0; i < 4000; i++) {
      const a = direction(360 * rand(), 90 - 180 * rand());
      const one = [...a] as unknown as Vec;
      const other = i % 7 === 0 ? ([0, 0, 0] as const) : ([...direction(360 * rand(), 90 - 180 * rand())] as unknown as Vec);
      index.value = iceIndex(rand());
      // The crystals carry only faces that let light through: those the growing has kept.
      if (!trace(light, one, other, index.value, out)) {
        blocked++;
        continue;
      }
      through++;
      entry.value.set(...one);
      exit.value.set(...other);
      close(read(node), out, 6, `crystal ${i}`);
    }
    expect(through).toBeGreaterThan(400);
    expect(blocked).toBeGreaterThan(400);
  });

  it('is kept away from the board by the same measure', () => {
    const node = opennessNode(V, CALM);
    let [shut, open] = [0, 0];
    for (const v of DIRECTIONS) {
      look.value.set(...v);
      const o = openness(v);
      close(read(node), o, 6, v.join());
      if (o < 0.01) shut++;
      if (o > 0.99) open++;
    }
    expect(shut).toBeGreaterThan(30);
    expect(open).toBeGreaterThan(200);
  });
});

describe('what moves', () => {
  const [a, b] = [number(), number()];
  const [A, B] = [cast<F>(a), cast<F>(b)];

  it('is the same movement in the shaders: smoke, ribbons, dust, powder and breath', () => {
    const [smoke, puff, blow] = [smokeNode(A), puffNode(A), blowNode(A, B)];
    const [ribbon, lift] = [ribbonNode(A), liftNode(A, B)];
    for (const age of steps(0, 1, 0.02)) {
      a.value = age;
      const s = smokeAt(age);
      close([smoke.rise, smoke.lean, smoke.seen].map((n) => read(n) as number), [s.rise, s.lean, s.seen], 9, `smoke at ${age}`);
      const along = ribbonAt(age, 1, 0, 90);
      if (age < 1) close(read(ribbon), along.seen, 9, `ribbon at ${age}`);
      const g = puffAt(age, 1);
      if (age > 0 && age < 1) close([puff.out, puff.up, puff.seen].map((n) => read(n) as number), [g.out, g.up, g.seen], 9, `powder at ${age}`);
    }
    for (const life of [2, 6, 11]) {
      b.value = life;
      for (const age of steps(0.05, 13, 0.21)) {
        a.value = age;
        close(read(lift), liftAt(age, life), 9, `dust after ${age} of ${life} s`);
        const d = blowAt(age, life);
        if (age < life) close([blow.up, blow.out, blow.seen].map((n) => read(n) as number), [d.up, d.out, d.seen], 9, `breath after ${age} of ${life} s`);
      }
    }
  });

  it('bends the whale as it is bent here, at every moment of its breath', () => {
    const pose = uniform(new Vector4());
    const now: WhalePose = { forward: 0, height: 0, pitch: 0, bend: 0 };
    const body = bodyNode(cast<V4>(pose), A, B);
    for (const t of steps(0, 9.9, 0.3)) {
      breathAt(t, now);
      pose.value.set(now.forward, now.height, now.pitch, now.bend);
      for (const along of steps(-0.68, 0.32, 0.1))
        for (const above of [-0.1, 0, 0.09]) {
          a.value = along;
          b.value = above;
          close([body.forward, body.height].map((n) => read(n) as number), bodyAt(now, along, above), 5, `${along}, ${above} at ${t} s`);
        }
    }
  });

  it('is blown by one wind', () => {
    const node = windNode(A, 11);
    for (const x of steps(-90, 90, 7.5)) {
      a.value = x;
      const [aside, on] = windAt(x, 11, [0, 0]);
      close(read(node), [aside, 0, on], 9, `at ${x}`);
    }
  });
});

describe('the light in the ice', () => {
  const place = uniform(new Vector3());
  const time = number();
  const [P, T] = [cast<V3>(place), cast<F>(time)];
  const { near, far, travel } = stage.clearWave;
  const slots = [frameUniforms.wave0, frameUniforms.wave1, frameUniforms.wave2, frameUniforms.wave3];
  const out = (way: number): number => near * Math.pow(far / near, way);

  afterEach(() => {
    slots.forEach((s) => s.value.set(-1000, 0, 0, 0.05));
    frameUniforms.waveLight.value = 1;
  });
  const setUp = (): void => {
    frameUniforms.waveOrigin.value.set(0, 0, 0);
    frameUniforms.waveShape.value.set(near, 1 / Math.log(far / near), 1 / travel);
    frameUniforms.waveLight.value = 1;
  };

  it('of a clear is the light worked out here, one clear on top of another, and no more than the player wants', () => {
    setUp();
    const node = frontLight(P, T);
    for (const strength of [0.32, 0.5, 0.68, 1]) {
      const reach = 0.55 + 0.75 * strength;
      slots[0]!.value.set(200, strength, reach, 0.05);
      for (const way of [0, 0.15, 0.4, 0.7, 0.95]) {
        place.value.set(0, 0, -out(way));
        for (const age of steps(0, 5, 0.25)) {
          time.value = 200 + age;
          close(read(node), Math.min(1.4, passingLight(way, age, strength, reach, travel)), 3, `${strength} at ${way} after ${age} s`);
        }
      }
    }
    for (let i = 0; i < 3; i++) slots[i]!.value.set(300 + i * 0.2, 1, 1.3, 0.08);
    place.value.set(0, 0, -out(0.1));
    time.value = 300.9;
    expect(read(node)).toBeCloseTo(1.4, 5);
    frameUniforms.waveLight.value = 0;
    expect(read(node)).toBe(0);
  });

  it('of landings starts under each piece, and the oldest is long gone when its place is taken', () => {
    const ctx = context();
    const s: Sundog = sundog(ctx);
    const node = strikeNode(s, P, T);
    time.value = 100;
    expect(read(node)).toBeCloseTo(0, 9);
    frameUniforms.time.value = 100;
    strike(s, ctx, 0, 1);
    frameUniforms.time.value = 100.2;
    strike(s, ctx, 9, 0.55);
    frameUniforms.waveLight.value = 1;
    for (const [x, z] of [[-5, 0], [4, 0], [-22, -6], [0, -30]] as const)
      for (const age of steps(0.25, 3, 0.25)) {
        place.value.set(x, -12.5, z);
        time.value = 100 + age;
        const wanted = strikeLight(Math.hypot(x + 5, z), age, 1) + strikeLight(Math.hypot(x - 4, z), age - 0.2, 0.55);
        close(read(node), Math.min(1, wanted), 6, `${x}, ${z} after ${age} s`);
      }
    // Six are remembered. Even at five pieces a second the first has faded when the seventh lands.
    const strikes = s.strikes.values.length;
    expect(strikes).toBe(6);
    expect(strikeLight(4, strikes / 5, 1)).toBeLessThan(0.2);
  });

  it('is dim behind the board, in a colour of dusk, and as it is elsewhere and in the menus', () => {
    const s = sundog(context());
    const node = quietNode(V, s);
    const at = (azimuth: number, altitude: number): number[] => {
      look.value.set(...direction(azimuth, altitude));
      return read(node) as number[];
    };
    const { dim, tint } = s.o.calm;
    const [r, , b] = at(0, -2) as [number, number, number];
    expect(r).toBeCloseTo(dim * tint[0], 5);
    expect(b).toBeGreaterThan(r * 1.5);
    close(at(32, 4), [1, 1, 1], 5, 'in the open');
    // It comes in without an edge.
    let last = at(0, -2)[0]!;
    for (const azimuth of steps(0.5, 40, 0.5)) {
      const v = at(azimuth, -2)[0]!;
      expect(v).toBeGreaterThanOrEqual(last - 1e-9);
      expect(v - last).toBeLessThan(0.05);
      last = v;
    }
    s.u.rest.value = 1;
    close(at(0, -2), [1, 1, 1], 5, 'with nobody playing');
  });
});

it('looks from where the game’s camera stands', () => {
  // Every direction above is counted from here; the light stands straight ahead of it.
  expect(EYE[0]).toBe(0);
  expect(azimuthOf(direction(0, 4))).toBeCloseTo(0, 9);
});
