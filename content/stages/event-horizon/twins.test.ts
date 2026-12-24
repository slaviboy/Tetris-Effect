import { describe, expect, it } from 'vitest';
import { Color, Vector3, Vector4 } from 'three/webgpu';
import { uniform, vec4 } from 'three/tsl';
import { clumpAt, clumpNode } from './clumps';
import { horizonDust, moteAt, moteNode } from './dust';
import {
  HEAT_STOPS,
  PLUNGE,
  abundance,
  abundanceNode,
  arms,
  armsNode,
  feedLight,
  feedLightNode,
  generation,
  heatColor,
  heatColorNode,
  knots,
  knotsNode,
  orbit,
  orbitNode,
  orbitSpeed,
  packGeneration,
  plungeNode,
  plungeRadius,
  reach,
  throughNode,
  type Generation,
  type HeatColors,
} from './gas';
import { beaming, beamingNode, impact, impactAround, impactAroundNode, impactNode, lensed, lensedNode, seen, seenNode, shift, shiftNode, type F, type V3, type V4 } from './optics';
import { horizonRocks, litNode, litShare } from './rocks';
import { starNode, starSeen } from './sky';
import { beside, besideNode, layTide, tideAt, tideNode, tideTexture } from './tide';
import { calmAt, holeSchema, onScreen, picture, swung, worldAt } from './view';

/*
 * Everything that moves here is written twice: in plain TypeScript, where the other tests can look
 * at it, and in TSL, where it runs. These tests hold the two together. A TSL expression is a tree
 * of nodes; `read` works such a tree out on the CPU, so what is checked is the shader's own formula
 * and not another copy of it.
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
  readonly convertTo?: string;
  readonly uvNode?: TreeNode;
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
const MATHS: Record<string, (...x: number[]) => number> = {
  sqrt: Math.sqrt,
  exp: Math.exp,
  log: Math.log,
  sin: Math.sin,
  cos: Math.cos,
  floor: Math.floor,
  negate: (x) => -(x as number),
  fract: (x) => (x as number) - Math.floor(x as number),
  max: Math.max,
  min: Math.min,
  pow: Math.pow,
  step: (edge, x) => ((x as number) < (edge as number) ? 0 : 1),
  mix: (a, b, t) => (a as number) + ((b as number) - (a as number)) * (t as number),
  clamp: (x, a, b) => clamp(x as number, a as number, b as number),
  smoothstep: (a, b, x) => smooth(a as number, b as number, x as number),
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
      case 'OperatorNode': {
        const f = OPS[n.op as string];
        if (f) return each(f, go(n.aNode as TreeNode), go(n.bNode as TreeNode));
        break;
      }
      case 'MathNode': {
        const args = [n.aNode, n.bNode, n.cNode].filter((x): x is TreeNode => !!x).map(go);
        if (n.method === 'length') return Math.hypot(...(args[0] as number[]));
        if (n.method === 'dot') return (args[0] as number[]).reduce((sum, x, i) => sum + x * ((args[1] as number[])[i] as number), 0);
        if (n.method === 'normalize') {
          const long = Math.hypot(...(args[0] as number[]));
          return (args[0] as number[]).map((x) => x / long);
        }
        const f = MATHS[n.method as string];
        if (f) return each(f, ...args);
        break;
      }
      case 'SplitNode': {
        const v = go(n.node as TreeNode) as readonly number[];
        const out = [...(n.components as string)].map((c) => v['xyzw'.indexOf(c)] as number);
        return out.length === 1 ? (out[0] as number) : out;
      }
      case 'JoinNode':
        return (n.nodes as TreeNode[]).flatMap((x) => go(x) as number | number[]);
      case 'ConvertNode':
        return n.convertTo === 'int' ? each(Math.trunc, go(n.node as TreeNode)) : go(n.node as TreeNode);
      case 'TextureNode': {
        const { image } = n.value as { image: { data: Float32Array; width: number } };
        const [x, y] = go(n.uvNode as TreeNode) as [number, number];
        const at = (y * image.width + x) * 4;
        return [...image.data.subarray(at, at + 4)];
      }
    }
    throw new Error(`the tests cannot read a ${n.type} (${n.op ?? n.method ?? ''})`);
  };
  return go(root as TreeNode);
}
const one = (n: unknown): number => read(n) as number;

const input = (): { node: F; set(v: number): void } => {
  const u = uniform(0);
  return { node: u as unknown as F, set: (v) => void ((u as unknown as { value: number }).value = v) };
};
let state = 7;
const random = (from: number, to: number): number => {
  state = (state * 48271) % 2147483647;
  return from + ((to - from) * state) / 2147483647;
};
/** Many random places, always the same ones. */
const times = (n: number, f: () => void): void => {
  state = 7;
  for (let i = 0; i < n; i++) f();
};
const DEG = Math.PI / 180;

describe('the shader works out what the tests look at', () => {
  it('bends light alike', () => {
    const [r, phi, h, tilt, x] = [input(), input(), input(), input(), input()];
    const c = { cosPhi: input(), sinPhi: input(), cosTilt: input(), sinTilt: input() };
    const image = seenNode(r.node, c.cosPhi.node, c.sinPhi.node, h.node, { cos: c.cosTilt.node, sin: c.sinTilt.node });
    const b = impactNode(r.node, x.node);
    const around = impactAroundNode(r.node, phi.node);
    const star = lensedNode(r.node, 2.95);
    times(200, () => {
      const at = { r: random(1.5, 14), phi: random(0, 2 * Math.PI), h: random(-0.4, 0.4), tilt: random(20, 85) * DEG };
      r.set(at.r);
      phi.set(at.phi / 2);
      h.set(at.h);
      tilt.set(at.tilt);
      c.cosPhi.set(Math.cos(at.phi));
      c.sinPhi.set(Math.sin(at.phi));
      c.cosTilt.set(Math.cos(at.tilt));
      c.sinTilt.set(Math.sin(at.tilt));
      const want = seen(at.r, at.phi, at.h, at.tilt);
      expect(one(image.x)).toBeCloseTo(want.x, 5);
      expect(one(image.y)).toBeCloseTo(want.y, 5);
      expect(one(image.b)).toBeCloseTo(want.b, 5);
      expect(one(image.toward)).toBeCloseTo(want.toward, 6);
      x.set(Math.cos(at.phi));
      expect(one(b)).toBeCloseTo(impact(at.r, Math.cos(at.phi)), 6);
      expect(one(around)).toBeCloseTo(impactAround(at.r, at.phi / 2), 6);
      expect(one(star)).toBeCloseTo(lensed(at.r, 2.95), 6);
    });
  });

  it('shifts and brightens light alike, and lets it go out at the horizon', () => {
    const [r, x, tilt] = [input(), input(), input()];
    const g = shiftNode(r.node, x.node, tilt.node);
    const bright = beamingNode(r.node, 2, 0.75);
    times(200, () => {
      const at = { r: random(3, 12), x: random(-9, 9), tilt: Math.sin(random(30, 80) * DEG) };
      r.set(at.r);
      x.set(at.x);
      tilt.set(at.tilt);
      expect(one(g)).toBeCloseTo(shift(at.r, at.x, at.tilt), 6);
      r.set(at.r / 6);
      expect(one(bright)).toBeCloseTo(beaming(at.r / 6, 2, 0.75), 6);
    });
    // Inside the last stable orbit only the shader goes on: gas falls there, and its light dies.
    x.set(0);
    const falling = [2.9, 2.2, 1.6, 1.2, 1].map((at) => {
      r.set(at);
      return one(g);
    });
    for (let i = 1; i < falling.length; i++) expect(falling[i]).toBeLessThanOrEqual(falling[i - 1] as number);
    expect(falling[4]).toBe(0);
  });

  it('carries the gas alike', () => {
    const gas = { period: 40, fall: 260, outer: 9 };
    const { span } = reach(gas);
    const [birth, short, start, phase, fed, depth] = [input(), input(), input(), input(), input(), input()];
    const on = orbitNode(birth.node, short.node, start.node, phase.node, gas);
    const down = plungeNode(birth.node, short.node, start.node, phase.node);
    const feed = { ember: 0.62, lanes: 0.045, emberReach: 4.5 };
    const share = abundanceNode(depth.node, fed.node, span, feed);
    const arm = armsNode(depth.node, start.node, phase.node, 7);
    times(200, () => {
      const g = { birth: random(0, 1), short: [1, 2, 4][Math.floor(random(0, 3))] as number, start: random(0, 6) };
      const at = random(0, 1);
      birth.set(g.birth);
      short.set(g.short);
      start.set(g.start);
      phase.set(at);
      const want = orbit(g, at, gas);
      expect(one(on.r)).toBeCloseTo(want.r, 5);
      expect(one(on.phi)).toBeCloseTo(want.phi, 5);
      expect(one(on.depth)).toBeCloseTo(want.depth, 6);
      const s = g.birth + g.short * at;
      const a = PLUNGE.from + (PLUNGE.to - PLUNGE.from) * (s - Math.floor(s));
      expect(one(down.r)).toBeCloseTo(plungeRadius(a), 6);
      expect(one(down.phi)).toBeCloseTo(g.start + a, 6);
      depth.set(want.depth);
      fed.set(g.birth);
      expect(one(share)).toBeCloseTo(abundance(want.depth, g.birth, span, feed), 6);
      expect(one(arm)).toBeCloseTo(arms(want.depth, g.start, at, 7), 6);
    });
  });

  it('paints and patterns it alike', () => {
    const colors: HeatColors = HEAT_STOPS.map((_, i) => [0.1 + 0.1 * i, 0.9 - 0.1 * i, (i * 0.37) % 1] as const);
    const [t, depth, phi, speed] = [input(), input(), input(), input()];
    const packed = [uniform(new Vector4()), uniform(new Vector4())];
    const color = heatColorNode(t.node, colors);
    const knot = knotsNode(depth.node, phi.node, speed.node, packed as unknown as V4[]);
    const gens: Generation[] = [0, 1].map(() => ({ age: 0, weight: 0, a: 0, b: 0 }));
    times(120, () => {
      const heat = random(0, 1.4);
      t.set(heat);
      (read(color) as number[]).forEach((v, i) => expect(v).toBeCloseTo(heatColor(heat, colors)[i] as number, 6));
      const clock = random(0, 900);
      gens.forEach((g, i) => packGeneration(generation(i as 0 | 1, clock, 76, g), (packed[i] as unknown as { value: Vector4 }).value));
      const at = { depth: random(0, 1.1), phi: random(0, 6.3) };
      depth.set(at.depth);
      phi.set(at.phi);
      speed.set(orbitSpeed(3 * Math.exp(at.depth), 40));
      expect(one(knot)).toBeCloseTo(knots(at.depth, at.phi, 40, gens), 5);
    });
  });

  it('feeds it alike: the wave, with its front a little ahead on one side', () => {
    const [r, phi, width] = [input(), input(), input()];
    const wave = uniform(new Vector4(5, 0.8, 1, 0));
    const lit = feedLightNode(r.node, phi.node, wave as unknown as V4, width.node);
    times(120, () => {
      const at = { r: random(3, 9), phi: random(0, 6.3), width: random(0.3, 1.5) };
      r.set(at.r);
      phi.set(at.phi);
      width.set(at.width);
      expect(one(lit)).toBeCloseTo(0.8 * feedLight(at.r, 5 * (1 + 0.12 * Math.cos(at.phi - 1)), at.width), 6);
    });
  });

  it('lets a clump, a mote and a star fall alike', () => {
    const spec = { fall: 2.7, linger: 2.6, from: 6.3, to: 3.7, period: 40 };
    const [age, start, limit, along, across] = [input(), input(), input(), input(), input()];
    limit.set(1);
    const clump = clumpNode(age.node, start.node, vec4(along.node, across.node, 1, 0) as unknown as V4, limit.node, spec);
    const [s, from] = [input(), input()];
    const mote = moteNode(s.node, from.node, 0.5, 1.9);
    const [a, c, by, offset, heavy] = [input(), input(), input(), input(), input()];
    heavy.set(1);
    const star = starNode(a.node, c.node, by.node, offset.node, 0.44, 2.95, heavy.node);
    times(150, () => {
      const at = { age: random(0, 5.3), start: random(-1, 3), along: random(-1, 1), across: random(-1.5, 1.5) };
      age.set(at.age);
      start.set(at.start);
      along.set(at.along);
      across.set(at.across);
      const want = clumpAt(at.age, at.start, at.along, at.across, spec);
      expect(one(clump.r)).toBeCloseTo(want.r, 5);
      expect(one(clump.phi)).toBeCloseTo(want.phi, 5);
      expect(one(clump.light)).toBeCloseTo(want.light, 5);
      const share = random(0, 1);
      const far = random(1.1, 1.4);
      s.set(share);
      from.set(far);
      const fallen = moteAt(share, far, 0.5, 1.9);
      expect(one(mote.rho)).toBeCloseTo(fallen.rho, 6);
      expect(one(mote.turned)).toBeCloseTo(fallen.turned, 6);
      const sky = { a: random(-8, 8), c: random(-6, 6), by: random(-20, 20), offset: random(-0.9, 0.9) };
      a.set(sky.a);
      c.set(sky.c);
      by.set(sky.by);
      offset.set(sky.offset);
      const at2 = starSeen(sky.a, sky.c, sky.by, sky.offset, 0.44, 2.95);
      expect(one(star.x)).toBeCloseTo(at2.x, 4);
      expect(one(star.y)).toBeCloseTo(at2.y, 4);
    });
  });

  it('lights a rock alike', () => {
    const [normal, here] = [uniform(new Vector3()), uniform(new Vector3())];
    const [hole, viewer] = [new Vector3(0, -40, -270), new Vector3(0, 1, 30)];
    const lit = litNode(normal as unknown as V3, here as unknown as V3, uniform(hole) as unknown as V3, uniform(viewer) as unknown as V3, 1);
    times(150, () => {
      normal.value.set(random(-1, 1), random(-1, 1), random(-1, 1)).normalize();
      here.value.set(random(-90, 90), random(-40, 60), random(-120, -80));
      expect(one(lit)).toBeCloseTo(litShare(normal.value, here.value, hole, viewer, 1), 5);
    });
  });

  it('takes the light on the left from ember to blue without ever turning grey', () => {
    const fed = input();
    const color = (hex: string): V3 => uniform(new Color(hex)) as unknown as V3;
    for (const p of [horizonRocks.schema.parse({}), horizonDust.schema.parse({})]) {
      const light = throughNode(color(p.night[0]), color(p.between), color(p.day[0]), fed.node);
      let last = [...(new Color(p.night[0]).toArray() as number[])];
      for (let i = 0; i <= 100; i++) {
        fed.set(i / 100);
        const now = read(light) as number[];
        expect((Math.max(...now) - Math.min(...now)) / Math.max(...now), `fed ${i / 100}`).toBeGreaterThan(0.4);
        now.forEach((v, k) => expect(Math.abs(v - (last[k] as number))).toBeLessThan(0.05));
        last = now;
      }
      new Color(p.day[0]).toArray().forEach((v, k) => expect(last[k]).toBeCloseTo(v as number, 6));
    }
  });

  it('reads the torn star from its table alike', () => {
    const table = layTide({ near: 3.5, clock: 6, turn: 4.8, appears: 2.6, freed: 0.12, bound: 0.06, length: 2, grip: 1.7, inner: 3.9, outer: 6.4, slows: 4, slowing: 5, period: 40, lasts: 10 });
    const texture = tideTexture(table);
    const [t, e] = [input(), input()];
    const o = tideNode(table, texture, t.node, e.node);
    times(150, () => {
      const at = { t: random(-table.lead - 1, 12), e: random(-1, 1) };
      t.set(at.t);
      e.set(at.e);
      const want = tideAt(table, at.t, at.e);
      expect(one(o.r)).toBeCloseTo(want.r, 5);
      expect(one(o.phi)).toBeCloseTo(want.phi, 5);
    });
    texture.dispose();
  });

  it('keeps a grain beside its orbit alike', () => {
    const [r, phi, r2, phi2, wide] = [input(), input(), input(), input(), input()];
    const o = besideNode({ r: r.node, phi: phi.node }, { r: r2.node, phi: phi2.node }, wide.node);
    times(100, () => {
      const at = { r: random(3, 14), phi: random(0, 6) };
      const next = { r: at.r + random(-0.4, 0.4), phi: at.phi + random(0.001, 0.2) };
      const far = random(-0.3, 0.3);
      r.set(at.r);
      phi.set(at.phi);
      r2.set(next.r);
      phi2.set(next.phi);
      wide.set(far);
      const want = beside(at, next, far);
      expect(one(o.r)).toBeCloseTo(want.r, 6);
      expect(one(o.phi)).toBeCloseTo(want.phi, 6);
    });
  });

  it('puts it all in the same place of the picture', () => {
    const hole = holeSchema.parse({});
    const view = picture(hole, false);
    const [x, y] = [input(), input()];
    const screen = view.screen(x.node, y.node);
    const calm = view.calm(screen);
    const place = view.place(screen);
    times(80, () => {
      const time = random(0, 400);
      view.update(time);
      const at = { x: random(-7, 7), y: random(-5, 5) };
      x.set(at.x);
      y.set(at.y);
      const [tx, ty] = onScreen(hole, swung(hole, time, 1).roll, at.x, at.y);
      const got = read(screen) as number[];
      expect(got[0]).toBeCloseTo(tx, 6);
      expect(got[1]).toBeCloseTo(ty, 6);
      expect(one(calm)).toBeCloseTo(calmAt(hole, tx, ty), 6);
      const world = worldAt(hole, tx, ty, hole.distance);
      (read(place) as number[]).forEach((v, i) => expect(v).toBeCloseTo(world.toArray()[i] as number, 3));
    });
  });
});
