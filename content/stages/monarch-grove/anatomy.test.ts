import { describe, expect, it } from 'vitest';
import { butterflyDots, flatten, plainWings, type SurfaceDots, type WingDot } from './anatomy';
import { Num, wingFace, wingPoint, type Vec } from './motion';

const flat = flatten(plainWings());
const DOTS = { margin: 0.27, spots: 0.17, cover: 1 };
const n = (v: number): Num => new Num(v);
const xyz = (v: Vec): [number, number, number] => [(v.x as Num).v, (v.y as Num).v, (v.z as Num).v];
const apart = (a: readonly number[], b: readonly number[]): number => Math.hypot(...a.map((v, i) => v - (b[i] as number)));
const luma = (d: WingDot): number => 0.2126 * d.r + 0.7152 * d.g + 0.0722 * d.b;

describe('a butterfly laid flat', () => {
  /** The flat wings raised by `angle` about their hinges, both alike: what a model stands in. */
  const raised = (angle: number): SurfaceDots => {
    const out = { count: flat.wing.length * 2, positions: new Float32Array(flat.wing.length * 6), colors: new Float32Array(flat.wing.length * 6) };
    flat.wing.forEach((p, i) => {
      for (const s of [0, 1]) {
        const x = flat.hinge + p.u * Math.cos(angle) - p.w * Math.sin(angle);
        out.positions.set([s ? x : -x, p.u * Math.sin(angle) + p.w * Math.cos(angle), p.v], (i * 2 + s) * 3);
        out.colors.set([p.r, p.g, p.b], (i * 2 + s) * 3);
      }
    });
    return out;
  };

  it('is one wingspan across with both wings in one plane, however far they were raised', () => {
    for (const angle of [0, 0.4, 0.9]) {
      const f = flatten(raised(angle));
      expect(f.hinge + f.reach).toBeCloseTo(0.5, 6);
      expect(Math.max(...f.wing.map((p) => Math.abs(p.w)))).toBeLessThan(0.01);
      expect(Math.min(...f.wing.map((p) => p.u))).toBeGreaterThanOrEqual(0);
      // Nor does its area depend on how it was posed (counted in small squares).
      expect(Math.abs(f.area / flat.area - 1)).toBeLessThan(0.12);
    }
  });

  it('is not led astray by legs and antennae', () => {
    const v = plainWings();
    const more: SurfaceDots = { count: v.count + 120, positions: new Float32Array((v.count + 120) * 3), colors: new Float32Array((v.count + 120) * 3) };
    more.positions.set(v.positions);
    more.colors.set(v.colors);
    for (let i = 0; i < 120; i++) more.positions.set([(i % 2 ? 1 : -1) * 0.12, -0.2 - i * 0.004, 0.1], (v.count + i) * 3);
    const f = flatten(more);
    expect(f.hinge).toBeCloseTo(flat.hinge, 2);
    expect(f.area).toBeCloseTo(flat.area, 2);
  });

  it('of nothing is nothing', () => {
    const none = flatten({ count: 0, positions: new Float32Array(0), colors: new Float32Array(0) });
    expect(none.wing).toHaveLength(0);
    expect(butterflyDots(none, { dots: 20, ...DOTS })).toHaveLength(0);
  });
});

describe('the dots of a butterfly', () => {
  it('are as many as asked for, at every distance', () => {
    for (const dots of [6, 11, 18, 40]) {
      const set = butterflyDots(flat, { dots, ...DOTS });
      expect(set.length).toBeLessThanOrEqual(dots);
      expect(set.length).toBeGreaterThanOrEqual(dots - 1);
      expect(set.filter((d) => d.side === 0).length).toBeGreaterThan(0);
    }
  });

  it('are the same on both wings', () => {
    const set = butterflyDots(flat, { dots: 40, ...DOTS });
    const left = set.filter((d) => d.side === -1);
    const right = set.filter((d) => d.side === 1);
    expect(left).toHaveLength(right.length);
    left.forEach((d, i) => expect({ ...d, side: 1 }).toEqual(right[i]));
  });

  it('say monarch: orange inside, a dark margin outside, pale spots in it', () => {
    const set = butterflyDots(flat, { dots: 40, ...DOTS });
    const of = (kind: string): WingDot[] => set.filter((d) => d.kind === kind);
    const mean = (list: WingDot[], f: (d: WingDot) => number): number => list.reduce((s, d) => s + f(d), 0) / list.length;
    expect(of('cell').length).toBeGreaterThan(of('margin').length);
    for (const d of of('cell')) expect(d.r).toBeGreaterThan(d.b * 2);
    expect(mean(of('margin'), luma)).toBeLessThan(mean(of('cell'), luma) * 0.4);
    expect(mean(of('spot'), luma)).toBeGreaterThan(mean(of('cell'), luma) * 1.3);
    expect(mean(of('margin'), (d) => d.u)).toBeGreaterThan(mean(of('cell'), (d) => d.u));
    // The glow is on the rim.
    expect(mean(of('margin'), (d) => d.edge)).toBeGreaterThan(mean(of('cell'), (d) => d.edge) * 2);
  });

  it('cover the wing without lying on top of each other', () => {
    for (const dots of [11, 18, 40]) {
      const right = butterflyDots(flat, { dots, ...DOTS }).filter((d) => d.side === 1 && d.kind === 'cell');
      for (const a of right) for (const b of right) if (a !== b) expect(Math.hypot(a.u - b.u, a.v - b.v)).toBeGreaterThan(a.size * 0.45);
    }
  });
});

describe('the hinge', () => {
  const at = (side: number, u: number, v: number, w: number, angle: number): [number, number, number] => xyz(wingPoint(n(side), n(u), n(v), n(w), flat.hinge, n(angle)));

  it('moves the two wings as mirror images', () => {
    for (const angle of [-0.6, 0, 0.12, 0.9, 1.5]) {
      const l = at(-1, 0.3, 0.1, 0.01, angle);
      const r = at(1, 0.3, 0.1, 0.01, angle);
      expect(l[0]).toBeCloseTo(-r[0], 9);
      expect(l[1]).toBeCloseTo(r[1], 9);
      expect(l[2]).toBeCloseTo(r[2], 9);
    }
  });

  it('turns a wing as one stiff piece about a fixed line along the body', () => {
    const points: readonly (readonly [number, number, number])[] = [[0.05, 0.1, 0], [0.3, -0.2, 0.01], [0.45, 0.12, 0]];
    for (const angle of [0.12, 0.8, 1.5]) {
      for (const a of points) for (const b of points) expect(apart(at(1, ...a, angle), at(1, ...b, angle))).toBeCloseTo(apart(at(1, ...a, 0), at(1, ...b, 0)), 9);
      expect(at(1, 0, 0.2, 0, angle)).toEqual([flat.hinge, 0, 0.2]);
    }
    // Folded, the wings stand up over the back and all but touch.
    expect(at(1, 0.45, 0, 0, 1.5)[1]).toBeGreaterThan(0.44);
    expect(at(1, 0.45, 0, 0, 1.5)[0]).toBeLessThan(0.09);
  });

  it('leaves the body where it is', () => {
    expect(at(0, 0, 0.15, -0.01, 1.2)).toEqual(at(0, 0, 0.15, -0.01, 0));
  });

  it('knows which way a wing looks: square to it, and up when it is spread', () => {
    for (const side of [-1, 1]) {
      for (const angle of [-0.5, 0, 0.7, 1.5]) {
        const face = xyz(wingFace(n(side), n(angle)));
        const a = at(side, 0.1, 0, 0, angle);
        const b = at(side, 0.4, 0, 0, angle);
        expect(face[0] * (b[0] - a[0]) + face[1] * (b[1] - a[1])).toBeCloseTo(0, 9);
        expect(Math.hypot(...face)).toBeCloseTo(1, 9);
      }
      expect(xyz(wingFace(n(side), n(0)))[1]).toBeCloseTo(1, 9);
    }
  });
});
