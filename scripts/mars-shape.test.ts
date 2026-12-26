import { describe, expect, it } from 'vitest';
import { bentAway, bridged, carriedOut, draw, evened, inside, laidOver, meanOver, middleOf, placeAt, planeUnder, seenAt, sharedOut, sharesAt, sheetOf, type Frame } from './mars-shape.ts';

describe('the mean of what is known', () => {
  it('is what adding up says, also at the edges and beside what is unknown', () => {
    const n = 23;
    const v = Float32Array.from({ length: n * n }, (_, i) => ((i * 7919) % 31) - 11);
    v[40] = v[41] = v[200] = NaN;
    const k = 3;
    const m = meanOver(v, n, k);
    for (const [i, j] of [[0, 0], [22, 22], [11, 9], [17, 1], [16, 2]] as const) {
      let [s, c] = [0, 0];
      for (let y = Math.max(0, j - k); y <= Math.min(n - 1, j + k); y++) for (let x = Math.max(0, i - k); x <= Math.min(n - 1, i + k); x++) if (!Number.isNaN(v[y * n + x]!)) [s, c] = [s + v[y * n + x]!, c + 1];
      expect(m[j * n + i]).toBeCloseTo(s / c, 4);
    }
  });

  it('is unknown where too little is known', () => {
    const v = new Float32Array(100).fill(NaN);
    v[0] = 5;
    expect(meanOver(v, 10, 2)[0]).toBe(5);
    expect(meanOver(v, 10, 2, 0.3)[0]).toBeNaN();
    expect(meanOver(v, 10, 2)[99]).toBeNaN();
  });
});

describe('a bridge over what is unknown', () => {
  it('keeps what is known, and lies between the edges of the gap', () => {
    const n = 40;
    const v = Float32Array.from({ length: n * n }, (_, k) => (k % n) * 2);
    for (let j = 10; j < 30; j++) for (let i = 12; i < 25; i++) v[j * n + i] = NaN;
    const out = bridged(v, n);
    out.forEach((x, k) => {
      if (!Number.isNaN(v[k]!)) expect(x).toBe(v[k]);
      else expect(x > 20 && x < 54).toBe(true);
    });
    // It rises from the left edge to the right one.
    const row = Array.from({ length: 13 }, (_, i) => out[20 * n + 12 + i]!);
    expect(row[12]! - row[0]!).toBeGreaterThan(14);
    expect(Math.max(...row.slice(1).map((x, i) => Math.abs(x - row[i]!)))).toBeLessThan(5);
  });
});

describe('sharp maps over a soft one', () => {
  const n = 300;
  const res = 40;
  const soft = Float32Array.from({ length: n * n }, (_, k) => 0.05 * (k % n) * res - 0.02 * Math.floor(k / n) * res);
  const detail = (i: number, j: number): number => 25 * Math.sin(i * 0.5) * Math.cos(j * 0.4);
  /** A strip that is 300 m too high, and tilted besides. */
  const strip = (): Float32Array => Float32Array.from({ length: n * n }, (_, k) => {
    const [i, j] = [k % n, Math.floor(k / n)];
    return i > 80 && i < 220 ? soft[k]! + 300 + i * 0.4 + detail(i, j) : NaN;
  });

  it('takes the detail and leaves the error', () => {
    const { h, known, needles } = laidOver(soft, [strip()], n, res);
    expect(needles).toBe(0);
    expect(known).toBeGreaterThan(0.25);
    for (const [i, j] of [[150, 150], [140, 60], [165, 240]] as const) expect(h[j * n + i]! - soft[j * n + i]!).toBeCloseTo(detail(i, j), -1);
    expect(h[150 * n + 20]).toBe(soft[150 * n + 20]);
  });

  it('melts into the soft map at the edge of a strip', () => {
    const { h } = laidOver(soft, [strip()], n, res);
    const off = (i: number): number => Math.max(...Array.from({ length: 40 }, (_, j) => Math.abs(h[(100 + j) * n + i]! - soft[(100 + j) * n + i]!)));
    expect(off(81)).toBeLessThan(4);
    expect(off(148)).toBeGreaterThan(20);
  });

  it('cuts a needle out, and leaves the soft map there with what lies round it', () => {
    const s = strip();
    for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) s[(150 + y) * n + 150 + x] = s[(150 + y) * n + 150 + x]! + 500 + 60 * x * y;
    const { h, needles } = laidOver(soft, [s], n, res);
    expect(needles).toBeGreaterThan(25);
    expect(needles).toBeLessThan(900);
    expect(Math.abs(h[150 * n + 150]! - soft[150 * n + 150]!)).toBeLessThan(26);
  });

  it('bridges a gap in a strip without a step at its edges', () => {
    // Long slow swells, and in the middle of them a hole of a kilometre.
    const swell = (i: number, j: number): number => 70 * Math.sin(i * 0.11) * Math.cos(j * 0.1);
    const s = strip().map((v, k) => v - detail(k % n, Math.floor(k / n)) + swell(k % n, Math.floor(k / n)));
    for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) s[(138 + y) * n + 140 + x] = NaN;
    const { h } = laidOver(soft, [s], n, res);
    const own = (i: number, j: number): number => h[j * n + i]! - soft[j * n + i]!;
    let step = 0;
    for (let y = 136; y < 164; y++) for (let x = 138; x < 166; x++) step = Math.max(step, Math.abs(own(x + 1, y) - own(x, y)), Math.abs(own(x, y + 1) - own(x, y)));
    expect(step).toBeLessThan(16);
    expect(Math.max(...Array.from({ length: 24 }, (_, k) => Math.abs(own(140 + k, 138) - own(140 + k, 137))))).toBeLessThan(16);
  });

  it('knows the middle', () => {
    expect(middleOf(Float32Array.from([3, NaN, 1, 2]))).toBe(2);
    expect(middleOf(new Float32Array(3).fill(NaN))).toBeNaN();
  });
});

it('lets the land of a small world fall away sooner', () => {
  // Three kilometres off, a man's height is gone behind the horizon of Mars; on earth it is less than one metre of him.
  expect(bentAway(0)).toBe(0);
  expect(bentAway(3000) + 3000 ** 2 / (2 * 6_371_000 * 1.15)).toBeCloseTo(3000 ** 2 / (2 * 3_396_190), 6);
});

describe('the picture round an eye', () => {
  const f: Frame = { width: 400, height: 200, side: 60, from: -0.5, to: 0.3 };

  it('finds the place again', () => {
    for (const [x, y, z] of [[3, -2, -9], [-14, 1.5, -12], [0.1, -2.1, -4]] as const) {
      const [u, v, far] = seenAt(f, x, y, z);
      const back = placeAt(f, u, v, far);
      expect(back[0]).toBeCloseTo(x, 6);
      expect(back[1]).toBeCloseTo(y, 6);
      expect(back[2]).toBeCloseTo(z, 6);
    }
    expect(seenAt(f, 0, 0, -10)[0]).toBeCloseTo(200, 6);
    expect(seenAt(f, 0, 0, -10)[1]).toBeCloseTo(75, 6);
  });

  /** Two triangles over the corners a, b, c, d (in this order round). */
  const square = Uint32Array.from([0, 1, 2, 0, 2, 3]);
  const cornersOf = (places: readonly (readonly [number, number, number])[]): Float32Array =>
    Float32Array.from(places.flatMap(([x, y, z]) => {
      const [u, v, far] = seenAt(f, x, y, z);
      return [u, v, 1 / far];
    }));

  it('sees the nearer of two faces, at its true distance', () => {
    const sheet = sheetOf(f.width, f.height);
    const wall = (z: number): Float32Array => cornersOf([[-3, 1, z], [3, 1, z], [3, -3, z], [-3, -3, z]]);
    draw(sheet, wall(-20), square);
    const middle = 75 * f.width + 200;
    // A wall this wide is not quite straight in such a picture; the faces of a scan are small.
    expect(1 / sheet.near[middle]!).toBeCloseTo(20, 0);
    draw(sheet, wall(-10), square, () => true);
    expect(1 / sheet.near[middle]!).toBeCloseTo(10, 0);
    draw(sheet, wall(-5), square, () => false);
    expect(1 / sheet.near[middle]!).toBeCloseTo(10, 0);
  });

  it('tells a face from its back', () => {
    const wall = cornersOf([[-3, 1, -10], [3, 1, -10], [3, -3, -10], [-3, -3, -10]]);
    const seen = (way: 1 | -1): number => {
      const sheet = sheetOf(f.width, f.height);
      draw(sheet, wall, square, undefined, way);
      return sheet.face.filter((t) => t >= 0).length;
    };
    expect(Math.min(seen(1), seen(-1))).toBe(0);
    expect(Math.max(seen(1), seen(-1))).toBeGreaterThan(1000);
  });

  it('reads a value off a floor where it is, not where its corners make it lie on the screen', () => {
    // A floor from 4 to 40 metres: the middle of the screen between its ends is far nearer than its middle.
    const places = [[-1, -2, -40], [1, -2, -40], [1, -2, -4], [-1, -2, -4]] as const;
    const corner = cornersOf(places);
    const sheet = sheetOf(f.width, f.height);
    draw(sheet, corner, square);
    const [u, v] = seenAt(f, 0, -2, -8);
    const o = Math.floor(v) * f.width + Math.floor(u);
    const s = new Float64Array(3);
    sharesAt(sheet, corner, square, o, true, s);
    const t = sheet.face[o]! * 3;
    const z = s[0]! * places[square[t]!]![2] + s[1]! * places[square[t + 1]!]![2] + s[2]! * places[square[t + 2]!]![2];
    expect(z).toBeCloseTo(-8, 0);
    expect(s[0]! + s[1]! + s[2]!).toBeCloseTo(1, 9);
  });
});

it('counts the squares to the edge of what is known', () => {
  const v = new Float32Array(21 * 11).fill(1);
  v[5 * 21 + 10] = NaN;
  const d = inside(v, 21, 11);
  expect(d[5 * 21 + 10]).toBe(0);
  expect(d[5 * 21 + 12]).toBe(2);
  expect(d[0]).toBe(1);
  expect(d[5 * 21 + 5]).toBe(5);
});

it('carries what is known out over what is not, from the nearest place', () => {
  const [w, h] = [30, 20];
  const v = Float32Array.from({ length: w * h }, (_, k) => ((k % w) < 8 ? 1 : (k % w) > 24 && k > 10 * w ? 5 : NaN));
  const out = carriedOut(v, w, h);
  expect([out.v[3], out.far[3]]).toEqual([1, 0]);
  expect([out.v[15 * w + 12], out.far[15 * w + 12]]).toEqual([1, 5]);
  expect([out.v[15 * w + 22], out.far[15 * w + 22]]).toEqual([5, 3]);
  expect(out.v[2 * w + 14]).toBe(1);
  expect(carriedOut(new Float32Array(6).fill(NaN), 3, 2).far[0]).toBe(Infinity);
});

describe('what each layer has of a point', () => {
  const out = new Float64Array(3);
  it('melts two scans into one another, whichever is the nearer by a hair', () => {
    for (const [a, b] of [[9.99, 10], [10.01, 10]] as const) {
      expect(sharedOut([{ far: a, share: 0.3 }, { far: b, share: 0.7 }, { far: 30, share: 1 }], out)).toBeLessThan(1e-3);
      expect(out[0]).toBeCloseTo(0.3, 9);
      expect(out[1]).toBeCloseTo(0.7, 9);
      expect(out[2]).toBeCloseTo(0, 9);
    }
  });
  it('hides what stands behind a rock, and says how much is left open', () => {
    sharedOut([{ far: 30, share: 1 }, { far: 12, share: 1 }, { far: Infinity, share: 0 }], out);
    expect([...out]).toEqual([0, 1, 0]);
    expect(sharedOut([{ far: 30, share: 0.4 }, { far: Infinity, share: 0 }, { far: Infinity, share: 0 }], out)).toBeCloseTo(0.6, 9);
  });
});

it('finds the plane something stands on', () => {
  const feet = [[-1, 1], [1.2, 0.9], [-1, -1.1], [1, -1], [0, 0.2]] as const;
  const flat = planeUnder(feet.map(([x, z]) => [x, 0.4 + 0.1 * x - 0.06 * z, z] as const));
  expect(flat.high).toBeCloseTo(0.4, 9);
  expect(flat.lean[0]).toBeCloseTo(0.1, 9);
  expect(flat.lean[1]).toBeCloseTo(-0.06, 9);
  expect(flat.off).toBeLessThan(1e-9);
  expect(planeUnder(feet.map(([x, z], i) => [x, i === 0 ? 0.05 : 0, z] as const)).off).toBeGreaterThan(0.01);
});

describe('numbers of a picture made even', () => {
  const [W, H] = [12, 9];
  /** Two numbers a point: a step in the middle, and one that is the same everywhere. */
  const data = Uint8Array.from({ length: W * H * 2 }, (_, o) => (o % 2 ? 90 : Math.floor(o / 2) % W < 6 ? 0 : 200));

  it('turn a step into a slope, and leave alone what is even already', () => {
    const out = evened(data, 2, [W, H], 2, () => true);
    const row = Array.from({ length: W }, (_, i) => out[(4 * W + i) * 2]!);
    expect(row[2]).toBe(0);
    expect(row[9]).toBe(200);
    for (let i = 1; i < W; i++) expect(row[i]!).toBeGreaterThanOrEqual(row[i - 1]!);
    expect(row[5]!).toBeGreaterThan(20);
    expect(row[5]! + row[6]!).toBeCloseTo(200, -1);
    expect(out.filter((_, o) => o % 2 === 1).every((v) => v === 90)).toBe(true);
  });

  it('mix nothing across the outline of what stands further in front', () => {
    const out = evened(data, 2, [W, H], 2, (a, b) => a % W < 6 === b % W < 6);
    expect(Array.from(out)).toEqual(Array.from(data));
  });
});
