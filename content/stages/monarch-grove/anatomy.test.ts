import { describe, expect, it } from 'vitest';
import { flatten, plainWings, wingImage, type SurfaceDots, type WingImage } from './anatomy';
import { Num, wingFace, wingPoint, type Vec } from './motion';

const flat = flatten(plainWings(60_000));
const n = (v: number): Num => new Num(v);
const xyz = (v: Vec): [number, number, number] => [(v.x as Num).v, (v.y as Num).v, (v.z as Num).v];
const apart = (a: readonly number[], b: readonly number[]): number => Math.hypot(...a.map((v, i) => v - (b[i] as number)));

describe('a butterfly laid flat', () => {
  const small = flatten(plainWings());
  /** The flat wings raised by `angle` about their hinges, both alike: what a model stands in. */
  const raised = (angle: number): SurfaceDots => {
    const out = { count: small.wing.length * 2, positions: new Float32Array(small.wing.length * 6), colors: new Float32Array(small.wing.length * 6) };
    small.wing.forEach((p, i) => {
      for (const s of [0, 1]) {
        const x = small.hinge + p.u * Math.cos(angle) - p.w * Math.sin(angle);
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
      expect(Math.abs(f.area / small.area - 1)).toBeLessThan(0.12);
    }
  });

  it('is not led astray by legs and antennae', () => {
    const v = plainWings();
    const more: SurfaceDots = { count: v.count + 120, positions: new Float32Array((v.count + 120) * 3), colors: new Float32Array((v.count + 120) * 3) };
    more.positions.set(v.positions);
    more.colors.set(v.colors);
    for (let i = 0; i < 120; i++) more.positions.set([(i % 2 ? 1 : -1) * 0.12, -0.2 - i * 0.004, 0.1], (v.count + i) * 3);
    const f = flatten(more);
    expect(f.hinge).toBeCloseTo(small.hinge, 2);
    expect(f.area).toBeCloseTo(small.area, 2);
  });

  it('of nothing is nothing', () => {
    const none = flatten({ count: 0, positions: new Float32Array(0), colors: new Float32Array(0) });
    expect(none.wing).toHaveLength(0);
    expect(wingImage(none).data.every((v) => v === 0)).toBe(true);
  });
});

describe('the picture of a wing', () => {
  const image = wingImage(flat);
  /** The picture at a place of the wing, 0..1 a channel. */
  const at = (i: WingImage, u: number, v: number): [number, number, number, number] => {
    const x = Math.floor(((u - i.u[0]) / (i.u[1] - i.u[0])) * i.width);
    const y = Math.floor(((v - i.v[0]) / (i.v[1] - i.v[0])) * i.height);
    const k = (y * i.width + x) * 4;
    return [i.data[k]! / 255, i.data[k + 1]! / 255, i.data[k + 2]! / 255, i.data[k + 3]! / 255];
  };

  it('is upright and undistorted, with air all around it', () => {
    expect((image.u[1] - image.u[0]) / image.width).toBeCloseTo((image.v[1] - image.v[0]) / image.height, 9);
    // From the middle of the body to beyond the tip.
    expect(image.u[0]).toBeCloseTo(-flat.hinge, 9);
    expect(image.u[1]).toBeGreaterThan(flat.reach);
    expect(image.data).toHaveLength(image.width * image.height * 4);
    // Nothing that would be drawn touches the picture's edge.
    for (let x = 0; x < image.width; x++) for (const y of [0, image.height - 1]) expect(image.data[(y * image.width + x) * 4 + 3]).toBeLessThan(26);
    for (let y = 0; y < image.height; y++) expect(image.data[(y * image.width + image.width - 1) * 4 + 3]).toBeLessThan(26);
  });

  it('covers what the wing covers, in one piece down to the hinge', () => {
    const texel = ((image.u[1] - image.u[0]) / image.width) ** 2;
    let area = 0;
    for (let y = 0; y < image.height; y++) for (let x = 0; x < image.width; x++) if ((x + 0.5) * Math.sqrt(texel) > flat.hinge) area += (image.data[(y * image.width + x) * 4 + 3]! / 255) * texel;
    expect(area / flat.area).toBeGreaterThan(0.75);
    expect(area / flat.area).toBeLessThan(1.15);
    expect(at(image, 0.3, 0.1)[3]).toBe(1);
  });

  it('says monarch: orange inside, dark towards the edge', () => {
    const inside = at(image, 0.24, 0.1);
    expect(inside[0]).toBeGreaterThan(0.8);
    expect(inside[0]).toBeGreaterThan(inside[2] * 3);
    // Along a line outwards the last opaque texel belongs to the margin, black or one of its white spots: never orange.
    for (const v of [0.05, 0.1, 0.15]) {
      let edge = inside;
      for (let u = 0.24; u < image.u[1]; u += 0.002) if (at(image, u, v)[3] > 0.9) edge = at(image, u, v);
      expect(edge[0] - edge[2]).toBeLessThan(0.35);
    }
  });

  it('has half of a dark body on the other side of the hinge', () => {
    const body = at(image, -flat.hinge * 0.9, -0.05);
    expect(body[3]).toBe(1);
    expect(Math.max(body[0], body[1], body[2])).toBeLessThan(0.25);
  });

  it('keeps its colours going beyond the outline, so that its smaller copies have no dark seam', () => {
    for (let k = 0; k < image.width * image.height; k++) expect(image.data[k * 4]! + image.data[k * 4 + 1]! + image.data[k * 4 + 2]!).toBeGreaterThan(0);
  });

  it('is tinted where it is orange, and nowhere else', () => {
    const red = wingImage(flat, [1, 0.5, 1]);
    let turned = 0;
    for (let k = 0; k < image.width * image.height; k++) {
      const [r, g, b] = [image.data[k * 4]!, image.data[k * 4 + 1]!, image.data[k * 4 + 2]!];
      // White and grey: as much blue as red.
      if (b > r * 0.9) expect(Math.abs(red.data[k * 4 + 1]! - g)).toBeLessThanOrEqual(1);
      if (r > b * 3 && r > 120) turned += red.data[k * 4 + 1]! < g - 10 ? 1 : 0;
    }
    expect(turned).toBeGreaterThan(500);
  });

  it('leaves out what is not joined to the wing, such as an antenna in its plane', () => {
    const more = { ...flat, wing: [...flat.wing, ...Array.from({ length: 400 }, (_, i) => ({ u: 0.06 + (i % 9) * 0.001, v: 0.42 + i * 0.0001, w: 0, r: 0.02, g: 0.02, b: 0.02 }))] };
    const other = wingImage(more);
    expect(other.height).toBe(image.height);
    for (let u = 0.05; u < 0.08; u += 0.004) expect(at(other, u, image.v[1] - 0.004)[3]).toBeLessThan(0.05);
  });
});

describe('the hinge', () => {
  const at = (side: number, u: number, v: number, angle: number): [number, number, number] => xyz(wingPoint(n(side), n(u), n(v), flat.hinge, n(angle)));

  it('moves the two wings as mirror images', () => {
    for (const angle of [-0.6, 0, 0.12, 0.9, 1.5]) {
      const l = at(-1, 0.3, 0.1, angle);
      const r = at(1, 0.3, 0.1, angle);
      expect(l[0]).toBeCloseTo(-r[0], 9);
      expect(l[1]).toBeCloseTo(r[1], 9);
      expect(l[2]).toBeCloseTo(r[2], 9);
    }
  });

  it('turns a wing as one stiff piece about a fixed line along the body', () => {
    const points: readonly (readonly [number, number])[] = [[0.05, 0.1], [0.3, -0.2], [0.45, 0.12]];
    for (const angle of [0.12, 0.8, 1.5]) {
      for (const a of points) for (const b of points) expect(apart(at(1, ...a, angle), at(1, ...b, angle))).toBeCloseTo(apart(at(1, ...a, 0), at(1, ...b, 0)), 9);
      expect(at(1, 0, 0.2, angle)).toEqual([flat.hinge, 0, 0.2]);
    }
    // Folded, the wings stand up over the back and all but touch.
    expect(at(1, 0.45, 0, 1.5)[1]).toBeGreaterThan(0.44);
    expect(at(1, 0.45, 0, 1.5)[0]).toBeLessThan(0.09);
  });

  it('keeps the halves of the body together, and below the wings when they are folded', () => {
    for (const angle of [0, 0.7, 1.5]) {
      const [l, r] = [at(-1, -flat.hinge, 0, angle), at(1, -flat.hinge, 0, angle)];
      expect(apart(l, r)).toBeLessThan(flat.hinge * 2.1);
      expect(r[1]).toBeLessThanOrEqual(0);
    }
    expect(apart(at(-1, -flat.hinge, 0, 0), at(1, -flat.hinge, 0, 0))).toBeCloseTo(0, 9);
  });

  it('knows which way a wing looks: square to it, and up when it is spread', () => {
    for (const side of [-1, 1]) {
      for (const angle of [-0.5, 0, 0.7, 1.5]) {
        const face = xyz(wingFace(n(side), n(angle)));
        const a = at(side, 0.1, 0, angle);
        const b = at(side, 0.4, 0, angle);
        expect(face[0] * (b[0] - a[0]) + face[1] * (b[1] - a[1])).toBeCloseTo(0, 9);
        expect(Math.hypot(...face)).toBeCloseTo(1, 9);
      }
      expect(xyz(wingFace(n(side), n(0)))[1]).toBeCloseTo(1, 9);
    }
  });
});
