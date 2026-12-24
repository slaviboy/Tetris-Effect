import { afterEach, describe, expect, it } from 'vitest';
import { Vector4, type Mesh } from 'three/webgpu';
import { uniform } from 'three/tsl';
import { DAYLIGHT, environmentUniforms, frameUniforms } from '@prismfall/sdk';
import { clearHalf, FLOOR, PHOTO, stand, TREES } from './grove';
import { EYE } from './motion';
import { against, againstNode, BEHIND, behindNode, buildWood, firstSun, lightBehind, linear, placeAt, SKIN, skinSheet, spent, trunkStrips, wayTo } from './wood';

/*
 * What runs in the shader is written twice: in plain TypeScript, where it can be looked at, and in
 * TSL. A TSL expression is a tree of nodes; `read` works such a tree out on the CPU, so what is
 * checked here is the shader's own formula and not another copy of it.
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
  readonly nodes?: readonly TreeNode[];
  readonly components?: string;
}
const each = (f: (...x: number[]) => number, ...v: Value[]): Value => {
  const size = Math.max(...v.map((x) => (typeof x === 'number' ? 0 : x.length)));
  const at = (x: Value, i: number): number => (typeof x === 'number' ? x : (x[i] as number));
  return size === 0 ? f(...(v as number[])) : Array.from({ length: size }, (_, i) => f(...v.map((x) => at(x, i))));
};
const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));
const smooth = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const OPS: Record<string, (a: number, b: number) => number> = { '+': (a, b) => a + b, '-': (a, b) => a - b, '*': (a, b) => a * b, '/': (a, b) => a / b };
const MATHS: Record<string, (a: number, b: number, c: number) => number> = {
  sqrt: Math.sqrt,
  exp: Math.exp,
  log: Math.log,
  negate: (x) => -x,
  oneMinus: (x) => 1 - x,
  max: (a, b) => Math.max(a, b),
  min: (a, b) => Math.min(a, b),
  pow: (a, b) => Math.pow(a, b),
  step: (edge, x) => (x < edge ? 0 : 1),
  mix: (a, b, t) => a + (b - a) * t,
  clamp,
  smoothstep: smooth,
};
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
      case 'OperatorNode': {
        const f = OPS[n.op as string];
        if (f) return each(f, go(n.aNode!), go(n.bNode!));
        break;
      }
      case 'MathNode': {
        const args = [n.aNode, n.bNode, n.cNode].map((x) => (x ? go(x) : Number.NaN));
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
        return go(n.node!);
    }
    throw new Error(`the tests cannot read a ${n.type} (${n.op ?? n.method ?? ''})`);
  };
  return go(root as TreeNode);
}

const deg = (r: number): number => (r * 180) / Math.PI;
const seen = (p: readonly number[]): { azimuth: number; elevation: number } => ({
  azimuth: deg(Math.atan2(p[0]! - EYE.x, EYE.z - p[2]!)),
  elevation: deg(Math.atan2(p[1]! - EYE.y, Math.hypot(p[0]! - EYE.x, EYE.z - p[2]!))),
});
const corners = (position: Float32Array): number[][] => Array.from({ length: position.length / 3 }, (_, i) => [...position.subarray(i * 3, i * 3 + 3)]);
const waves = [frameUniforms.wave0, frameUniforms.wave1, frameUniforms.wave2, frameUniforms.wave3];
const kept = { waves: waves.map((w) => (w.value as Vector4).clone()), time: frameUniforms.time.value, day: environmentUniforms.daylight.value, light: frameUniforms.waveLight.value };
afterEach(() => {
  waves.forEach((w, i) => (w.value as Vector4).copy(kept.waves[i]!));
  frameUniforms.time.value = kept.time;
  frameUniforms.waveLight.value = kept.light;
  environmentUniforms.daylight.value = kept.day;
});

describe('the depth of the photographed firs', () => {
  const strips = trunkStrips();

  it('is a strip exactly as wide as each trunk, from its foot to above the picture', () => {
    const all = Object.values(PHOTO);
    const points = corners(strips.position);
    expect(points).toHaveLength(all.length * 4);
    all.forEach((s, i) => {
      const [bl, br, tl, tr] = points.slice(i * 4, i * 4 + 4).map(seen) as [ReturnType<typeof seen>, ReturnType<typeof seen>, ReturnType<typeof seen>, ReturnType<typeof seen>];
      expect(br.azimuth - bl.azimuth).toBeCloseTo(s.wide, 1);
      expect(tr.azimuth - tl.azimuth).toBeGreaterThan(s.wide * 0.8);
      expect((bl.azimuth + br.azimuth) / 2).toBeCloseTo(s.at, 1);
      expect(-bl.elevation).toBeGreaterThan(s.foot - 0.05);
      expect(-bl.elevation).toBeLessThan(s.foot + 1.5);
      expect(tl.elevation).toBeGreaterThan(30);
      // The middle of the wood: a coat on its near side is before it, a flight behind it is not.
      const t = stand(s);
      expect(Math.hypot((points[i * 4]![0]! + points[i * 4 + 1]![0]!) / 2 - t.x, (points[i * 4]![2]! + points[i * 4 + 1]![2]!) / 2 - t.z)).toBeLessThan(0.1);
    });
    expect(Math.max(...strips.index)).toBe(points.length - 1);
  });
});

describe('the skin over the photograph', () => {
  const sheet = skinSheet();
  const points = corners(sheet.position);
  const about = Array.from({ length: points.length }, (_, i) => [...sheet.seen.subarray(i * 4, i * 4 + 4)] as [number, number, number, number]);

  it('lies on the ground as far as that is seen, and stands on the wood behind it', () => {
    for (const [azimuth, elevation] of [[0, -20], [30, -12], [-40, -8]] as const) {
      const p = placeAt(azimuth, elevation);
      expect(p[1]).toBe(FLOOR);
      expect(seen(p).azimuth).toBeCloseTo(azimuth, 6);
      expect(seen(p).elevation).toBeCloseTo(elevation, 6);
    }
    for (const elevation of [-5, 0, 15]) {
      const p = placeAt(-25, elevation);
      expect(Math.hypot(p[0], EYE.z - p[2])).toBeCloseTo(SKIN.edge, 6);
      expect(seen(p).elevation).toBeCloseTo(elevation, 6);
    }
  });

  it('covers the whole picture without a gap', () => {
    const [a, e] = [about.map((s) => s[1]), about.map((s) => s[2])];
    expect(Math.min(...a)).toBeLessThan(-50);
    expect(Math.max(...a)).toBeGreaterThan(50);
    expect(Math.min(...e)).toBeLessThan(-30);
    expect(Math.max(...e)).toBeGreaterThan(30);
    // What it says of a corner is where it is seen, and nothing of it is broken.
    points.forEach((p, i) => {
      expect(seen(p).azimuth).toBeCloseTo(about[i]![1], 3);
      expect(seen(p).elevation).toBeCloseTo(about[i]![2], 3);
      expect(p.every(Number.isFinite)).toBe(true);
      expect(about[i]![0]).toBeCloseTo(wayTo(p[0]!, p[1]!, p[2]!), 3);
    });
    expect(sheet.index.length % 3).toBe(0);
    expect(Math.max(...sheet.index)).toBe(points.length - 1);
  });

  it('takes its light whole inside the picture, and none at its own edges', () => {
    // (The strips of the trunks come after the sheet, and go on above the picture.)
    const sheetOnly = about.slice(0, about.length - Object.keys(PHOTO).length * 4);
    for (const [, azimuth, elevation, share] of sheetOnly) {
      if (Math.abs(azimuth) < 45 && elevation < 20) expect(share).toBe(1);
      if (Math.abs(azimuth) > SKIN.side - 0.01 || elevation > SKIN.high - 0.01) expect(share).toBeLessThan(0.05);
    }
  });

  it('is lit from the board outwards, and at a tree from the foot up', () => {
    expect(wayTo(0, FLOOR, 5)).toBeLessThan(wayTo(0, FLOOR, -20));
    expect(wayTo(20, FLOOR, -20)).toBeLessThan(wayTo(20, FLOOR + 10, -20));
    // The gates of the board feel it before the wood behind does.
    const gate = stand(PHOTO.rightGate);
    const wood = placeAt(5, 2);
    expect(wayTo(gate.x, gate.foot, gate.z)).toBeLessThan(wayTo(...wood) * 0.5);
  });
});

describe("the light behind a clear's front", () => {
  const travel = 2.8;

  it('comes when the front does, swells and fades away behind it', () => {
    const at = (age: number): number => lightBehind(0.4, age, 1, 1.3, travel);
    const arrives = 0.4 * travel;
    expect(at(arrives - 0.6)).toBeLessThan(0.01);
    expect(at(arrives)).toBeCloseTo(1, 6);
    expect(at(arrives + BEHIND.after)).toBeCloseTo(Math.exp(-1), 6);
    expect(at(spent(travel))).toBeLessThan(0.02);
    // Never a flash: it takes several frames to rise, and longer to go.
    let most = 0;
    for (let age = 0; age < 6; age += 1 / 60) most = Math.max(most, at(age + 1 / 60) - at(age));
    expect(most).toBeLessThan(0.1);
  });

  it('can be seen after a single line, and is more after four', () => {
    // Strength and reach as the host gives them (one line, four lines).
    const one = lightBehind(0.4, 0.4 * travel, 0.32, 0.79, travel);
    const four = lightBehind(0.4, 0.4 * travel, 1, 1.3, travel);
    expect(one).toBeGreaterThan(0.5);
    expect(four).toBeGreaterThan(one * 1.4);
    // It dies on its way out, and four lines reach the end.
    expect(lightBehind(0.9, 0.9 * travel, 0.32, 0.79, travel)).toBeLessThan(0.02);
    expect(lightBehind(0.95, 0.95 * travel, 1, 1.3, travel)).toBeGreaterThan(0.8);
    expect(lightBehind(0.4, 0.4 * travel, 0, 1, travel)).toBe(0);
  });

  it('is the same in the shader', () => {
    const shape = frameUniforms.waveShape.value;
    frameUniforms.time.value = 100;
    frameUniforms.waveLight.value = 1;
    for (const w of waves) (w.value as Vector4).set(-1000, 0, 0, 0.05);
    (waves[1]!.value as Vector4).set(98.9, 0.32, 0.79, 0.05);
    for (const far of [9, 22, 47, 110, 300]) {
      const way = Math.log(Math.max(far, shape.x) / shape.x) * shape.y;
      expect(read(behindNode(uniform(far) as never)) as number, String(far)).toBeCloseTo(lightBehind(way, 1.1, 0.32, 0.79, 1 / shape.z), 5);
    }
    // Two at once add up, and as much of it is left as the player's settings leave.
    (waves[2]!.value as Vector4).set(98.9, 0.32, 0.79, 0.05);
    const both = read(behindNode(uniform(40) as never)) as number;
    (waves[2]!.value as Vector4).set(-1000, 0, 0, 0.05);
    expect(both).toBeCloseTo(2 * (read(behindNode(uniform(40) as never)) as number), 5);
    frameUniforms.waveLight.value = 0;
    expect(read(behindNode(uniform(40) as never))).toBe(0);
  });
});

describe('the first sun on the photograph', () => {
  it('comes down a tree and its surroundings, and leaves the rest of the wood in the dark', () => {
    const front = 0.5;
    expect(firstSun(20, 15, 20, front)).toBeGreaterThan(0.95);
    expect(firstSun(20, -15, 20, front)).toBe(0);
    expect(firstSun(20, -15, 20, 1.25)).toBeCloseTo(1, 6);
    expect(firstSun(20, 15, 20, 0)).toBe(0);
    expect(firstSun(0, 15, 20, 1.25)).toBeLessThan(0.001);
  });

  it('has reached every part of the picture beside the board when all trees are awake', () => {
    const trees = TREES.filter((t) => !t.spray).map((t) => deg(Math.atan2(t.x, EYE.z - t.z)));
    for (const azimuth of [-40, -35, -25, -18, 16, 20, 30, 38]) expect(Math.min(1, trees.reduce((sum, t) => sum + firstSun(azimuth, 0, t, 1.25), 0)), String(azimuth)).toBeGreaterThan(0.5);
  });
});

describe('against the night of the host', () => {
  /** What the host leaves of a colour (its `nightGrade`), in plain numbers. */
  const graded = (c: readonly number[], day: number): number[] => {
    const luminance = 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
    const blend = (a: number, b: number, t: number): number => a + (b - a) * t;
    const share = blend(DAYLIGHT.floor + Math.exp(-luminance / DAYLIGHT.darkScale) * (DAYLIGHT.darkShare - DAYLIGHT.floor), 1, day);
    const shining = smooth(DAYLIGHT.lamp[0], DAYLIGHT.lamp[1], Math.max(...c));
    return c.map((v, i) => v * blend(share, 1, shining) * blend(blend(DAYLIGHT.tint[i]!, 1, day), 1, shining));
  };
  const GOLD = linear('#ffc27a');

  it('what is asked for arrives, at every hour and however bright', () => {
    for (const day of [0, 0.15, 0.4, 0.75, 1]) {
      for (const k of [0.01, 0.1, 0.4, 1, 2, 3.6, 5]) {
        const wanted = GOLD.map((v) => v * k) as [number, number, number];
        graded(against(wanted, day), day).forEach((v, i) => expect(Math.abs(v / wanted[i]! - 1), `${k} at ${day}`).toBeLessThan(0.12));
      }
    }
  });

  it('and the shader asks for the same', () => {
    for (const day of [0, 0.3, 1]) {
      environmentUniforms.daylight.value = day;
      for (const k of [0.05, 0.6, 2.4, 5]) {
        const wanted = GOLD.map((v) => v * k) as [number, number, number];
        const nodes = read(againstNode(uniform({ toArray: () => wanted } as never) as never)) as number[];
        against(wanted, day).forEach((v, i) => expect(nodes[i]! / v).toBeCloseTo(1, 4));
      }
    }
  });
});

describe('the wood, built', () => {
  const states = TREES.map(() => new Vector4(0, 0, 1000, 0));
  const shine = { color: linear('#ffc27a'), night: 3, day: 0.5, dawn: 2 };

  it('is two draw calls: one that only writes depth, one that only brightens what is there', () => {
    const wood = buildWood(shine, states);
    const [depth, light] = wood.object.children as [Mesh, Mesh];
    expect(wood.object.children).toHaveLength(2);
    const [d, l] = [depth, light].map((m) => m.material as unknown as { colorWrite: boolean; depthWrite: boolean; transparent: boolean });
    expect([d!.colorWrite, d!.depthWrite]).toEqual([false, true]);
    expect([l!.colorWrite, l!.depthWrite, l!.transparent]).toEqual([true, false, true]);
    // After the sky (-20), before all that stands in the wood.
    expect(depth.renderOrder).toBeGreaterThan(-20);
    expect(depth.renderOrder).toBeLessThan(light.renderOrder);
    let freed = 0;
    for (const m of [depth, light]) m.geometry.addEventListener('dispose', () => freed++);
    wood.dispose();
    expect(freed).toBe(2);
  });

  it('costs nothing while there is no light on it', () => {
    const wood = buildWood(shine, states);
    const light = wood.object.children[1]!;
    for (const w of waves) (w.value as Vector4).set(-1000, 0, 0, 0.05);
    frameUniforms.time.value = 100;
    wood.update(1);
    expect(light.visible).toBe(false);
    wood.update(0);
    expect(light.visible).toBe(false);
    // A clear, until its light is gone.
    (waves[0]!.value as Vector4).set(99, 0.32, 0.79, 0.05);
    wood.update(1);
    expect(light.visible).toBe(true);
    frameUniforms.time.value = 99 + spent(1 / frameUniforms.waveShape.value.z) + 0.1;
    wood.update(1);
    expect(light.visible).toBe(false);
    // A tree in the sun while the world is still dark.
    states[3]!.x = 0.4;
    wood.update(0.2);
    expect(light.visible).toBe(true);
    wood.update(1);
    expect(light.visible).toBe(false);
    states[3]!.x = 0;
    wood.dispose();
  });

  it('cuts no hole into another world while the two cross', () => {
    const wood = buildWood(shine, states);
    wood.setPresence(0.3);
    expect(wood.object.children[0]!.visible).toBe(false);
    wood.setPresence(1);
    expect(wood.object.children[0]!.visible).toBe(true);
    wood.dispose();
  });

  it('hides no garland behind a trunk that stands before the board', () => {
    // Where a trunk of the picture crosses the calm cone nothing hangs that it could cut.
    for (const s of [PHOTO.behindBoard, PHOTO.behindNext]) {
      const t = stand(s);
      expect(Math.abs(t.x)).toBeLessThan(clearHalf(t.z));
    }
  });
});
