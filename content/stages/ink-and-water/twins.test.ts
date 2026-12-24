import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { DataUtils, Vector2, Vector3, Vector4, type DataTexture } from 'three/webgpu';
import { uniform, uniformArray } from 'three/tsl';
import { DAYLIGHT, environmentUniforms, frameUniforms, seeded, type EnvironmentContext } from '@prismfall/sdk';
import { bodyLight, bodyNodes, bodyOpacity } from './body';
import { placeCards, runAt, runsOf } from './cards';
import { inkMountains } from './mountains';
import { inkPaper, sheetTones, turningNode } from './paper';
import { curveNode, dropped, droppedNode } from './runs';
import { as, asPaint, asSeen, closeSheet, EYE, fieldAt, frontFor, glassAt, glassNode, GROUPS, lagAt, lagNode, lakeDepth, mistNode, openMistNode, openSheet, paintedNode, pointAt, seenAt, strokeNode, turned, turnNodes, valleyNode, viewOf, washNode, washShare, WATER, wetAt, wetNode, type F, type Sheet, type V3, type V4 } from './sheet';
import stage from './stage.json';
import { headAt, headNode, veilAt, veilNode } from './vortex';
import { alongWay, evenWay, wayNode } from './way';

/*
 * What runs in the shader is written twice: in plain TypeScript, where it can be looked at, and in
 * TSL. A TSL expression is a tree of nodes; `read` works such a tree out on the CPU, textures and
 * all, so what is checked here is the shader's own formula and not another copy of it.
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
  readonly uvNode?: TreeNode;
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
const MATHS: Record<string, (a: number, b: number, c: number) => number> = {
  sqrt: Math.sqrt,
  exp: Math.exp,
  log: Math.log,
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  abs: Math.abs,
  floor: Math.floor,
  fract: (x) => x - Math.floor(x),
  negate: (x) => -x,
  oneMinus: (x) => 1 - x,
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
/** A texture of the sheet at a place, between its points as the graphics card does it: the grain tiles, the field ends at its edges. */
function sample(t: DataTexture, u: number, v: number): number[] {
  const { data, width, height } = t.image as { data: Uint8Array | Uint16Array; width: number; height: number };
  const tiles = data instanceof Uint8Array;
  const wrap = (i: number, n: number): number => (tiles ? ((i % n) + n) % n : clamp(i, 0, n - 1));
  const [x, y] = [u * width - 0.5, v * height - 0.5];
  const [x0, y0] = [Math.floor(x), Math.floor(y)];
  const get = (i: number, j: number, c: number): number => {
    const raw = data[(wrap(y0 + j, height) * width + wrap(x0 + i, width)) * 4 + c]!;
    return tiles ? raw / 255 : DataUtils.fromHalfFloat(raw);
  };
  const [f, g] = [x - x0, y - y0];
  return [0, 1, 2, 3].map((c) => (get(0, 0, c) * (1 - f) + get(1, 0, c) * f) * (1 - g) + (get(0, 1, c) * (1 - f) + get(1, 1, c) * f) * g);
}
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
        return n.node!.array![go(n.indexNode!) as number]!.toArray();
      case 'TextureNode': {
        const [u, v] = go(n.uvNode!) as [number, number];
        return sample(n.value as DataTexture, u, v);
      }
      case 'OperatorNode': {
        const f = OPS[n.op as string];
        if (f) return each(f, go(n.aNode!), go(n.bNode!));
        break;
      }
      case 'MathNode': {
        const args = [n.aNode, n.bNode, n.cNode].map((x) => (x ? go(x) : Number.NaN));
        if (n.method === 'length') return Math.hypot(...(args[0] as number[]));
        if (n.method === 'dot') return (args[0] as number[]).reduce((sum, x, i) => sum + x * (args[1] as number[])[i]!, 0);
        const f = MATHS[n.method as string] as ((...x: number[]) => number) | undefined;
        if (f) return each(f, ...args);
        break;
      }
      case 'SplitNode': {
        const v = go(n.node!) as readonly number[];
        const out = [...(n.components as string)].map((c) => v['xyzw'.indexOf(c)] as number);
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
const num = (v: unknown): number => read(v) as number;
const vec = (v: unknown): number[] => [...(read(v) as readonly number[])];
const close = (got: Value, wanted: Value, digits: number, about = ''): void => {
  const [a, b] = [got, wanted].map((v) => (typeof v === 'number' ? [v] : [...v])) as [number[], number[]];
  expect(a.length, about).toBe(b.length);
  a.forEach((v, i) => expect(v, `${about} [${i}]`).toBeCloseTo(b[i]!, digits));
};

const ctx = { ground: {} } as unknown as EnvironmentContext;
let s: Sheet;
beforeAll(() => {
  s = openSheet(ctx);
  return () => closeSheet(ctx, s);
});
const kept = { time: frameUniforms.time.value, day: environmentUniforms.daylight.value };
afterEach(() => {
  frameUniforms.time.value = kept.time;
  environmentUniforms.daylight.value = kept.day;
  s.u.front.value = frontFor(s.params.turning, 1);
  s.u.brush.value.set(-1000, 0, -1000, 0);
  s.u.stroke.value.w = 0;
  s.u.mistClock.value = 0;
  s.u.colour.value = 1;
});
/** Two numbers a node is made from once and then asked at many places. */
const [az, el] = [uniform(0), uniform(0)];
const [A, E] = [as<F>(az), as<F>(el)];
const put = (a: number, e: number): void => {
  az.value = a;
  el.value = e;
};
const lum = (c: readonly number[]): number => c[0]! * 0.2126 + c[1]! * 0.7152 + c[2]! * 0.0722;

describe('the sheet in the shader', () => {
  it('turns every place as the plain function says', () => {
    const [arrival, lag] = [uniform(0), uniform(0)];
    const t = turnNodes(s, as<F>(arrival), as<F>(lag));
    for (const light of [0, 0.15, 0.4, 0.62, 0.8, 1])
      for (const a of [0, 0.3, 0.55, 0.9, 1])
        for (const l of [-0.05, 0, 0.09]) {
          s.u.front.value = frontFor(s.params.turning, light);
          arrival.value = a;
          lag.value = l;
          const want = turned((frontFor(s.params.turning, light) - a - l) / s.params.turning.width);
          for (const k of ['night', 'ink', 'paper', 'swell'] as const) close(num(t[k]), want[k], 5, `${k} at ${light}, ${a}`);
          close(num(t.tide), want.tide * s.params.turning.tide, 5, 'tide');
        }
  });

  it('measures the picture as the plain functions do', () => {
    const p = uniform(new Vector3());
    const view = viewOf(as<V3>(p));
    const glass = glassNode(A, E);
    const lag = lagNode(s, A);
    for (const [a, e, d] of [[-34, 12, 190], [0, -3, 60], [25, 13, 900], [41, -20, 40]] as const) {
      p.value.set(...pointAt(a, e, d));
      const want = seenAt(...pointAt(a, e, d));
      close([num(view.az), num(view.el), num(view.distance)], [want.az, want.el, want.distance], 5);
      put(a, e);
      close([num(glass.x), num(glass.y)], [glassAt(a, e).x, glassAt(a, e).y], 5);
    }
    for (const d of [20, 100, 172, 330, 900]) {
      put(d, 0);
      close(num(lag), lagAt(s.params.turning, d), 6);
    }
    // The lake's surface below the horizon: where a line of sight meets it, straight ahead.
    const depth = lakeDepth(A, E);
    for (const [a, d] of [[0, 60], [-28, 120], [35, 40]] as const) {
      put(a, seenAt(...([Math.sin((a * Math.PI) / 180) * d, WATER, EYE.z - Math.cos((a * Math.PI) / 180) * d] as const)).el);
      close(num(depth), Math.cos((a * Math.PI) / 180) * d, 2);
    }
  });

  it('lays the wash of the pool, and wets the picture after a clear, as the plain functions do', () => {
    const wash = washNode(s, A);
    for (const w of [0, 0.2, 0.5, 0.8, 1]) {
      put(w, 0);
      close(vec(wash), washShare(s.params.valley, w), 6, `wash ${w}`);
    }
    const down = uniform(0);
    const wet = wetNode(s, A, as<F>(down));
    s.u.brush.value.set(100, 0.8, 101.5, 0.5);
    for (const time of [100.1, 101, 101.8, 103, 108])
      for (const a of [-40, -20, 5, 33])
        for (const d of [0, 0.6, 1]) {
          frameUniforms.time.value = time;
          put(a, 0);
          down.value = d;
          const want = wetAt(time - 100, 0.8, a, d, s.params.drying) + wetAt(time - 101.5, 0.5, a, d, s.params.drying);
          close(num(wet), Math.min(1.4, want), 5, `${a} at ${time}`);
        }
  });

  it('paints a group from its first place to its last, wet at the place where the brush is', () => {
    const [group, order] = [uniform(3), uniform(0)];
    const n = paintedNode(s, as<F>(group), as<F>(order));
    const at = (come: number, place: number): [number, number] => {
      s.groupValues[3]!.set(come, 1, 0, 0);
      order.value = place;
      return [num(n.painted), num(n.fresh)];
    };
    for (const place of [0, 0.4, 1]) {
      expect(at(0, place)[0]).toBeLessThan(1e-6);
      expect(at(1, place)[0]).toBeCloseTo(1, 6);
      let last = 0;
      for (let come = 0; come <= 1; come += 0.05) {
        expect(at(come, place)[0]).toBeGreaterThanOrEqual(last);
        [last] = at(come, place);
      }
    }
    expect(at(0.5, 0.45)[1]).toBeGreaterThan(at(0.9, 0.2)[1]);
    s.groupValues[3]!.set(0, 0, 0, 0);
    // What is there from the start is never wet.
    group.value = 0;
    expect(num(n.fresh)).toBe(0);
    expect(GROUPS).toBe(s.groupValues.length);
  });

  it('undoes the night the game lays over everything, for light and for paint', () => {
    const c = uniform(new Vector3(0.3, 0.2, 0.1));
    const [seen, paint] = [asSeen(as<V3>(c)), asPaint(as<V3>(c))];
    for (const day of [0, 0.3, 1]) {
      environmentUniforms.daylight.value = day;
      close(vec(seen).map((v) => v * (DAYLIGHT.lightShare + (1 - DAYLIGHT.lightShare) * day)), [0.3, 0.2, 0.1], 6);
      // Paint is held under the brightness that the grade takes for a lamp.
      close(vec(paint).map((v, i) => v * (DAYLIGHT.floor + (1 - DAYLIGHT.floor) * day) * (DAYLIGHT.tint[i]! + (1 - DAYLIGHT.tint[i]!) * day)), [0.3, 0.2, 0.1].map((v, i) => Math.min(v, DAYLIGHT.lamp[0] * (DAYLIGHT.floor + (1 - DAYLIGHT.floor) * day) * (DAYLIGHT.tint[i]! + (1 - DAYLIGHT.tint[i]!) * day))), 6);
    }
  });
});

describe('what the player sees of it', () => {
  /** The bare silk with everything the turning and the pool do to it, as the paper and the mountains draw it. */
  const silk = (): V3 => {
    const field = fieldAt(s, A, E);
    const tones = sheetTones(s, A, E, as<F>(field.z));
    const shadow = valleyNode(s, A, E);
    return turningNode(s, tones.night, as<V3>(tones.day.mul(washNode(s, shadow))), turnNodes(s, as<F>(field.x)), shadow);
  };

  it('is dark behind the blocks in every state of the run, and at no moment brighter than at its end', () => {
    const node = silk();
    for (const light of [0, 0.2, 0.4, 0.6, 0.7, 0.8, 1]) {
      s.u.front.value = frontFor(s.params.turning, light);
      for (let a = -9; a <= 9; a += 3)
        for (let e = -3; e <= 18; e += 3) {
          put(a, e);
          expect(lum(vec(node)), `${a}, ${e} at ${light}`).toBeLessThan(0.075);
        }
    }
  });

  it('is indigo at the edges by night and gold by day', () => {
    const node = silk();
    s.u.front.value = frontFor(s.params.turning, 0);
    for (const a of [-36, -30, 30, 36]) {
      put(a, 8);
      const [r, g, b] = vec(node) as [number, number, number];
      expect(b).toBeGreaterThan(2 * Math.max(r, g));
      expect(lum([r, g, b])).toBeLessThan(0.03);
    }
    s.u.front.value = frontFor(s.params.turning, 1);
    for (const a of [-36, -30, 30, 36]) {
      put(a, 8);
      const [r, g, b] = vec(node) as [number, number, number];
      expect(r).toBeGreaterThan(g);
      expect(g).toBeGreaterThan(b * 2);
      expect(lum([r, g, b])).toBeGreaterThan(0.25);
    }
  });

  it('has mist in banks that come and go: some of the slopes, never most of them', () => {
    // At the height of a slope's middle, where only the loose banks reach.
    const node = mistNode(s, A, E, as<F>(uniform(2)), 0.3);
    const shares: number[] = [];
    for (let clock = 0; clock < 700; clock += 35) {
      s.u.mistClock.value = clock;
      let covered = 0;
      let n = 0;
      for (let a = -40; a <= -20; a += 2)
        for (let e = -2; e <= 9; e += 1) {
          put(a, e);
          if (num(node) > 0.5) covered++;
          n++;
        }
      shares.push(covered / n);
    }
    const mean = shares.reduce((x, y) => x + y, 0) / shares.length;
    expect(mean).toBeGreaterThan(0.03);
    expect(mean).toBeLessThan(0.3);
    expect(Math.max(...shares)).toBeLessThan(0.75);
    expect(Math.max(...shares) - Math.min(...shares)).toBeGreaterThan(0.08);
    // At the foot there is always some.
    const foot = mistNode(s, A, E, as<F>(uniform(0)), 0.3);
    put(-30, -3);
    expect(num(foot)).toBeGreaterThan(0.6);
    put(-30, 20);
    expect(num(openMistNode(s, A, E))).toBeLessThan(0.3);
  });

  it('is brushed over by the dry stroke of a QUAD, which leaves the middle alone', () => {
    const node = strokeNode(s, A, E);
    const share = (from: number, to: number): number => {
      let sum = 0;
      let n = 0;
      for (let a = from; a <= to; a += 1)
        for (let e = 2; e <= 9; e += 1) {
          put(a, e);
          sum += num(node);
          n++;
        }
      return sum / n;
    };
    expect(share(-40, -22)).toBe(0);
    // From left to right, just past the right edge of the picture.
    s.u.stroke.value.set(45, 5.4, 6, 1);
    s.u.strokeWay.value.set(1, 100);
    expect(share(22, 38)).toBeGreaterThan(0.55);
    expect(share(-9, 9)).toBeLessThan(0.12);
    expect(share(22, 38)).toBeGreaterThan(share(-40, -22));
    const full = share(22, 38);
    s.u.stroke.value.w = 0.4;
    expect(share(22, 38)).toBeLessThan(full);
    s.u.strokeWay.value.copy(new Vector2(1, 0));
  });

  it('paints a white bird white and its black feathers dark, silver by night and shell by day', () => {
    const at = uniform(new Vector3(...pointAt(30, 8, 60)));
    const white = uniform(1);
    const [rim, blank, shown] = [0, 0, 1].map((v) => as<F>(uniform(v)));
    const inks = { ink: 0.95, wash: 0.9, glow: 0.7, solid: 0.96 };
    const n = bodyNodes(s, as<V3>(at), { white: as<F>(white), rim: rim! }, blank!, shown!, inks, as<F>(uniform(1)));
    const [color, cover] = [bodyLight(s, n), bodyOpacity(n)];
    const look = (w: number): { light: number; cover: number } => {
      white.value = w;
      return { light: lum(vec(color)), cover: num(cover) };
    };
    s.u.front.value = frontFor(s.params.turning, 1);
    environmentUniforms.daylight.value = 1;
    const [shell, feather] = [look(1), look(0)];
    expect(shell.light).toBeGreaterThan(0.5);
    expect(feather.light).toBeLessThan(0.02);
    expect(Math.min(shell.cover, feather.cover)).toBeGreaterThan(0.85);
    s.u.front.value = frontFor(s.params.turning, 0);
    environmentUniforms.daylight.value = 0;
    // Light on the dark: how much of it arrives, colour times opacity.
    const [silver, dark] = [look(1), look(0)];
    expect(silver.light * silver.cover).toBeGreaterThan(0.3);
    expect(dark.light * dark.cover).toBeLessThan(silver.light * silver.cover * 0.12);
  });
});

describe('what moves, in the shader', () => {
  it('is the same drop of ink, in the ring and in the veil', () => {
    const p = inkPaper.schema.parse({});
    expect(p.moon.at[1]).toBeGreaterThan(0);
    const V = { depth: 3.9, sinking: 4.2, radius: [0.28, 2.3], widening: 5, core: 0.24, spread: 0.055, winding: 6.5, spin: 3.4, lobes: 7, bulge: [2, 9], ahead: 1.5, pinch: [5.5, 15], small: [0.14, 0.62], deeper: 1.7 } as Parameters<typeof headAt>[0];
    const u = Array.from({ length: 5 }, () => uniform(0));
    const [age, theta, a, b, kind] = u.map((x) => as<F>(x)) as [F, F, F, F, F];
    const [ring, veil] = [headNode(V, age, theta, a, b, kind), veilNode(V, age, theta, a, b, kind)];
    const rand = seeded(12);
    const out = { x: 0, y: 0, z: 0 };
    for (let i = 0; i < 200; i++) {
      const v = [rand() * 18, rand() * Math.PI * 2, rand(), rand() * 6, rand() * 6] as [number, number, number, number, number];
      u.forEach((x, k) => (x.value = v[k]!));
      const h = { ...headAt(V, v[0], v[1], v[2], v[3], v[4], out) };
      close(vec(ring), [h.x, h.y, h.z], 4, `ring ${i}`);
      const w = { ...veilAt(V, v[0], v[1], v[2], v[3], v[4], out) };
      close(vec(veil), [w.x, w.y, w.z], 4, `veil ${i}`);
    }
  });

  it('is the same way for a body that bends along it', () => {
    const { points } = evenWay([[0, 0, 0], [10, 2, -4], [18, 9, -20], [30, 3, -22]], 8);
    const list = uniformArray([new Vector4(9, 9, 9, 0), ...points.map((q) => new Vector4(...q, 0))], 'vec4');
    const t = uniform(0);
    const n = wayNode(list, as<F>(uniform(1)), 8, as<F>(t));
    for (let k = -1.5; k < 9; k += 0.37) {
      t.value = k;
      const want = alongWay(points, k);
      close(vec(n.at), want.at, 4, `at ${k.toFixed(2)}`);
      close(vec(n.to), want.to, 4, `way at ${k.toFixed(2)}`);
    }
  });

  it('is the same curve for the water in a flute, and leads the way it falls', () => {
    const layers = (stage as unknown as { environment: { layers: { id: string; params: Record<string, unknown> }[] } }).environment.layers;
    const cards = placeCards(inkMountains.schema.parse(layers.find((l) => l.id === 'mountains')!.params).cards);
    const [bend, more, down] = [uniform(new Vector3()), uniform(new Vector4()), uniform(0)];
    const n = curveNode(as<V3>(bend), as<V4>(more), as<F>(down));
    const fall = droppedNode(as<F>(down));
    for (const run of runsOf(cards).filter((_, i) => i % 9 === 0)) {
      const [a, b, c, d] = run.points as [readonly [number, number], readonly [number, number], readonly [number, number], readonly [number, number]];
      bend.value.set(b[0] - a[0], b[1] - a[1], c[0] - a[0]);
      more.value.set(c[1] - a[1], d[0] - a[0], d[1] - a[1], 0);
      for (const t of [0, 0.2, 0.5, 0.8, 1]) {
        down.value = t;
        const want = runAt(run.points, t);
        close(vec(n.at), [want[0] - a[0], want[1] - a[1]], 4);
        const [p, q] = [runAt(run.points, t - 1e-4), runAt(run.points, t + 1e-4)];
        close(vec(n.way), [(q[0] - p[0]) / 2e-4, (q[1] - p[1]) / 2e-4], 2);
        close(num(fall), dropped(t), 6);
      }
    }
  });
});
