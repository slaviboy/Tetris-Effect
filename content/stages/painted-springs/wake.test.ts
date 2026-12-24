import { afterEach, describe, expect, it } from 'vitest';
import { Vector3, type Vector4 } from 'three/webgpu';
import { uniform } from 'three/tsl';
import { frameUniforms } from '@prismfall/sdk';
import stage from './stage.json';
import { createBasin, basinSchema, EYE } from './basin';
import { v3, wakeNode } from './nodes';
import { WAKE, wakeAt } from './wake';

/*
 * `wakeAt` runs in the shader, written a second time in TSL. A TSL expression is a tree of nodes;
 * `read` works such a tree out on the CPU, so what is checked here is the shader's own formula and
 * not another copy of it.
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
  readonly node?: TreeNode;
  readonly components?: string;
}
const each = (f: (...x: number[]) => number, ...v: Value[]): Value => {
  const size = Math.max(...v.map((x) => (typeof x === 'number' ? 0 : x.length)));
  const at = (x: Value, i: number): number => (typeof x === 'number' ? x : (x[i] as number));
  return size === 0 ? f(...(v as number[])) : Array.from({ length: size }, (_, i) => f(...v.map((x) => at(x, i))));
};
const OPS: Record<string, (a: number, b: number) => number> = { '+': (a, b) => a + b, '-': (a, b) => a - b, '*': (a, b) => a * b, '/': (a, b) => a / b };
const MATHS: Record<string, (a: number, b: number, c: number) => number> = {
  exp: Math.exp,
  log: Math.log,
  pow: Math.pow,
  negate: (x) => -x,
  oneMinus: (x) => 1 - x,
  max: (a, b) => Math.max(a, b),
  min: (a, b) => Math.min(a, b),
  step: (edge, x) => (x < edge ? 0 : 1),
  mix: (a, b, t) => a + (b - a) * t,
  clamp: (x, a, b) => Math.min(b, Math.max(a, x)),
};
function read(n: TreeNode): Value {
  switch (n.type) {
    case 'ConstNode':
    case 'UniformNode': {
      const v = n.value as number | { toArray(): number[] };
      return typeof v === 'number' ? v : v.toArray();
    }
    case 'OperatorNode':
      return each(OPS[n.op as string]!, read(n.aNode!), read(n.bNode!));
    case 'MathNode': {
      const args = [n.aNode, n.bNode, n.cNode].map((x) => (x ? read(x) : Number.NaN));
      if (n.method === 'length') return Math.hypot(...(args[0] as number[]));
      return each(MATHS[n.method as string]!, ...args);
    }
    case 'SplitNode':
      return (read(n.node!) as readonly number[])['xyzw'.indexOf(n.components as string)] as number;
    case 'ConvertNode':
      return read(n.node!);
  }
  throw new Error(`the tests cannot read a ${n.type}`);
}

/** The manifest's front, as the engine sends it (content/stages/<id>/stage.json `clearWave`). */
const { near, far, travel } = stage.clearWave;
/** Strength and reach the engine gives a clear of 1, 2, 3 and 4 lines. */
const CLEARS = [0.32, 0.5, 0.68, 1].map((s) => [s, 0.55 + 0.75 * s] as const);
const wayTo = (distance: number): number => Math.log(Math.max(distance, near) / near) / Math.log(far / near);
const seconds = Array.from({ length: 121 }, (_, i) => i / 20);

describe('the warmth a clear leaves', () => {
  it('comes up as the front goes by, is fullest there and stays for a good second', () => {
    for (const way of [0.1, 0.4, 0.7]) {
      const at = (age: number): number => wakeAt(way, age, 1, 1.3, travel);
      const passes = way * travel;
      expect(at(passes)).toBeCloseTo(1, 6);
      expect(at(passes - 3 * WAKE.lead)).toBeLessThan(0.001);
      expect(at(passes + 1)).toBeGreaterThan(0.4);
      expect(at(passes + 6)).toBeLessThan(0.01);
      for (let i = 1; i < seconds.length; i++) expect(Math.abs(at(seconds[i]!) - at(seconds[i - 1]!))).toBeLessThan(0.35);
    }
  });

  it('is seen after one line, and after four is not three times as strong', () => {
    const full = CLEARS.map(([s, reach]) => wakeAt(0.3, 0.3 * travel, s, reach, travel));
    expect(full[0]).toBeGreaterThan(0.6);
    expect(full[3]).toBeLessThan(1.001);
    for (let i = 1; i < 4; i++) expect(full[i]!).toBeGreaterThan(full[i - 1]!);
    expect(wakeAt(0.3, 0.3 * travel, 0, 1, travel)).toBe(0);
  });

  it('goes as far as the front does and thins out before it stops', () => {
    for (const [s, reach] of CLEARS) {
      const at = (way: number): number => wakeAt(way, way * travel, s, reach, travel);
      expect(at(reach * 0.5)).toBeCloseTo(at(0), 6);
      if (reach < 1) expect(at(reach * 1.12)).toBeLessThan(0.01);
    }
  });

  it('reaches both pools within a second, the hill soon after and the wood at the last, for one line too', () => {
    const basin = createBasin(basinSchema.parse({}));
    const [reach] = [CLEARS[0]![1]];
    const passes = (x: number, y: number, z: number): number => wayTo(Math.hypot(x, y, z)) * travel;
    for (const q of basin.pools.slice(0, 2)) expect(passes(q.x, q.level, q.z), q.id).toBeLessThan(1.1);
    const summit = basin.vents[1]!;
    expect(passes(summit.x, summit.y, summit.z)).toBeLessThan(1.6);
    // The edge of the wood is some 320 units from the eye.
    const wood = wayTo(320 - EYE.z);
    expect(wood * travel).toBeLessThan(2);
    expect(wakeAt(wood, wood * travel, CLEARS[0]![0], reach, travel)).toBeGreaterThan(0.2);
  });
});

describe('the same in the shader', () => {
  const waves = [frameUniforms.wave0, frameUniforms.wave1, frameUniforms.wave2, frameUniforms.wave3].map((w) => w.value as Vector4);
  const shape = frameUniforms.waveShape.value as Vector3;
  const kept = { waves: waves.map((w) => w.clone()), shape: shape.clone(), time: frameUniforms.time.value, light: frameUniforms.waveLight.value };
  afterEach(() => {
    waves.forEach((w, i) => w.copy(kept.waves[i]!));
    shape.copy(kept.shape);
    frameUniforms.time.value = kept.time;
    frameUniforms.waveLight.value = kept.light;
  });

  it('is what the plain function says, wherever a place lies and however long ago the clear was', () => {
    const place = uniform(new Vector3());
    const node = wakeNode(v3(place)) as unknown as TreeNode;
    const origin = frameUniforms.waveOrigin.value as Vector3;
    shape.set(near, 1 / Math.log(far / near), 1 / travel);
    frameUniforms.waveLight.value = 1;
    waves.forEach((w) => w.set(-1000, 0, 0, 0.05));
    for (const [strength, reach] of CLEARS) {
      waves[1]!.set(100, strength, reach, 0.05);
      for (const distance of [4, 30, 75, 160, 420])
        for (const age of [0, 0.4, 0.9, 1.5, 3]) {
          place.value.copy(origin).add(new Vector3(distance * 0.8, 0, -distance * 0.6));
          frameUniforms.time.value = 100 + age;
          expect(read(node) as number, `${distance} units, ${age} s, strength ${strength}`).toBeCloseTo(wakeAt(wayTo(distance), age, strength, reach, travel), 4);
        }
    }
  });

  it('adds up clears that follow each other, up to a limit, and shows as much as the player lets it', () => {
    const place = uniform(new Vector3(0, 0, -60));
    const node = wakeNode(v3(place)) as unknown as TreeNode;
    shape.set(near, 1 / Math.log(far / near), 1 / travel);
    frameUniforms.time.value = 100 + wayTo((frameUniforms.waveOrigin.value as Vector3).distanceTo(place.value)) * travel;
    frameUniforms.waveLight.value = 1;
    waves.forEach((w) => w.set(100, 1, 1.3, 0.05));
    expect(read(node)).toBeCloseTo(1.3, 6);
    frameUniforms.waveLight.value = 0.25;
    expect(read(node)).toBeCloseTo(0.325, 6);
    waves.forEach((w) => w.set(-1000, 0, 0, 0.05));
    expect(read(node)).toBe(0);
  });
});
