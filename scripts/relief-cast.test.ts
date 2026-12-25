import { describe, expect, it } from 'vitest';
import { REACH, STANDS, acrossAt, azimuthAt, castRelief, fromLens, landOf, shored, standTrees, standsBefore, throughLens, type Dem, type Land, type ReliefPlace } from './relief-cast.ts';

const RAD = Math.PI / 180;

/** A lake at 1000 m with a cone in it, 1200 m high over the water, 4 km ahead (north) of the viewer; hills all round further out. */
const cone = (x: number, y: number): number => Math.max(0, 1200 - Math.hypot(x, y - 4000) * 0.8);
const world: Land = { height: (x, y) => 1000 + cone(x, y) + Math.max(0, Math.hypot(x, y) - 9000) * 0.05, res: () => 10 };
const place: ReliefPlace = {
  name: 'test',
  lat: 0,
  lon: 0,
  maps: [],
  eye: { east: 0, north: 0, up: 16 },
  bearing: 0,
  water: 1000,
  picture: { width: 256, height: 128, front: 80, share: 0.78, from: -0.02, to: 0.4 },
  sun: 90,
  moon: -90,
  near: 200,
  far: 30_000,
};
const { width: W, height: H } = place.picture;
const column = (azimuth: number): number => Math.floor(acrossAt(azimuth, 80, 0.78) * W);
const row = (rise: number): number => Math.floor(((0.4 - rise) / 0.42) * H);
const metres = (pictures: ReturnType<typeof castRelief>['pictures'], c: number, r: number): number => {
  const o = (r * W + c) * 3;
  return REACH[0] * Math.exp((((pictures.place[o]! << 8) + pictures.place[o + 1]!) / 65535) * Math.log(REACH[1] / REACH[0]));
};

describe('the directions of a relief', () => {
  it('come back the way they went, with and without a lens', () => {
    for (const a of [-179, -120, -80, -33.3, -1, 0.5, 47, 79.9, 80.1, 150]) {
      expect(azimuthAt(acrossAt(a, 80, 0.78), 80, 0.78)).toBeCloseTo(a, 6);
      expect(fromLens(throughLens(a, 80, 1.25), 80, 1.25)).toBeCloseTo(a, 6);
    }
    expect(throughLens(40, 80, 1.25)).toBe(50);
    expect(throughLens(180, 80, 1.25)).toBeCloseTo(180, 9);
  });
});

describe('a relief', () => {
  const { pictures, facts } = castRelief(world, place, undefined, 2);

  it('shows the mountain where it stands, with the sky over it and the lake before it', () => {
    const c = column(0);
    // The summit is 1184 m over the eye and 4 km away.
    expect(pictures.shape[(row(0.31) * W + c) * 3 + 2]).toBeLessThan(10);
    expect(pictures.shape[(row(0.28) * W + c) * 3 + 2]).toBeGreaterThan(110);
    expect(metres(pictures, c, row(0.28))).toBeGreaterThan(3700);
    expect(metres(pictures, c, row(0.28))).toBeLessThan(4050);
    // Under the horizon there is water, and it says so.
    expect(pictures.shape[(row(-0.012) * W + c) * 3 + 2]).toBeGreaterThan(200);
    expect(facts.eye).toBe(1016);
    expect(facts.water).toBe(1000);
  });

  it('knows its slopes: the right side leans to the right, the front towards the viewer', () => {
    const r = row(0.1);
    const left = (r * W + column(-6)) * 3;
    const right = (r * W + column(6)) * 3;
    expect(pictures.shape[left]!).toBeLessThan(118);
    expect(pictures.shape[right]!).toBeGreaterThan(138);
    expect(pictures.shape[(r * W + column(0)) * 3 + 1]!).toBeGreaterThan(170);
  });

  it('knows what stands before the sun: nothing on the sunny side, the mountain itself behind it', () => {
    const degrees = (c: number, r: number, at: 0 | 1): number => STANDS[0] + (pictures.light[(r * W + c) * 3 + at]! / 255) * (STANDS[1] - STANDS[0]);
    const r = row(0.1);
    // The sun stands at the right: the right flank is free, the left one has the mountain before it.
    expect(degrees(column(14), r, 0)).toBeLessThan(6);
    expect(degrees(column(-14), r, 0)).toBeGreaterThan(25);
    expect(degrees(column(-14), r, 1)).toBeLessThan(6);
    expect(degrees(column(14), r, 1)).toBeGreaterThan(25);
  });

  it('tells the sky over a ridge what the ridge is like, so that nothing foreign is mixed into its edge', () => {
    const c = column(0);
    let top = 0;
    while (pictures.shape[(top * W + c) * 3 + 2]! === 0) top++;
    expect(top).toBeGreaterThan(10);
    for (const at of [0, 1]) expect(pictures.shape[((top - 1) * W + c) * 3 + at]).toBe(pictures.shape[(top * W + c) * 3 + at]);
    expect(metres(pictures, c, top - 1)).toBeCloseTo(metres(pictures, c, top), 6);
  });

  it('is seen smaller through a wider lens, and stays where it is', () => {
    const wide = castRelief(world, { ...place, lens: 1.25 }, undefined, 1);
    const topOf = (p: typeof pictures, c: number): number => {
      let r = 0;
      while (r < H && p.shape[(r * W + c) * 3 + 2]! < 60) r++;
      return 0.4 - (r / H) * 0.42;
    };
    expect(topOf(wide.pictures, column(0))).toBeCloseTo(topOf(pictures, column(0)) / 1.25, 1);
    expect(wide.facts.lens).toBe(1.25);
    expect(metres(wide.pictures, column(0), row(0.22))).toBeGreaterThan(3700);
  });

  it('leaves no row of dots where a far mountain looks over a near ridge by a hair', () => {
    // A wall 1 km away, and behind it at 12 km a range that stands higher by less than a point of the picture.
    const point = 0.42 / H;
    const wall: Land = { height: (_x, y) => (y > 1000 && y < 1400 ? 1016 + 200 : y > 11_900 && y < 12_400 ? 1016 + 12_000 * (0.2 + point * 1.2) + 12_000 ** 2 / (2 * 6_371_000 * 1.15) : 1000), res: () => 10 };
    const { pictures: p } = castRelief(wall, place, undefined, 2);
    const c = column(0);
    let top = 0;
    while (p.shape[(top * W + c) * 3 + 2]! === 0) top++;
    expect(metres(p, c, top)).toBeLessThan(1500);
  });
});

describe('the land round a lake', () => {
  it('is water near the viewer and itself further out, without a step between', () => {
    const plateau: Land = { height: () => 1060, res: () => 10 };
    const land = shored(plateau, place);
    expect(land.height(0, 150)).toBeLessThan(1000);
    expect(land.height(0, 600)).toBe(1060);
    let before = land.height(0, 200);
    for (let d = 201; d < 600; d++) {
      const h = land.height(0, d);
      expect(Math.abs(h - before)).toBeLessThan(1);
      before = h;
    }
    expect(shored(plateau, { ...place, water: undefined }).height(0, 10)).toBe(1060);
  });

  it('out of nested maps has no seam where one map melts into the next', () => {
    const dem = (half: number, res: number): Dem => {
      const n = Math.round((2 * half) / res);
      const h = new Float32Array(n * n);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) h[j * n + i] = 1000 + 0.1 * (-half + (i + 0.5) * res) + 0.05 * (half - (j + 0.5) * res);
      return { half, res, n, h };
    };
    const land = landOf([dem(1000, 10), dem(5000, 50)]);
    for (const [x, y] of [[0, 0], [840, 100], [930, -300], [990, 990], [2500, -1200]] as const) expect(land.height(x, y)).toBeCloseTo(1000 + 0.1 * x + 0.05 * y, 1);
    expect(land.res(0, 0)).toBe(10);
    expect(land.res(3000, 0)).toBe(50);
  });

  it('casts shadows as high as it stands', () => {
    // From the foot of the cone, looking at it from the south: its flank rises with 0.8.
    expect(standsBefore(world, 0, 2600, 1080, 0, 20)).toBeCloseTo(Math.atan(0.8) / RAD, 0);
    expect(standsBefore(world, 0, 2600, 1080, Math.PI, 20)).toBeLessThan(6);
  });
});

describe('trees', () => {
  const rules = { count: 400, from: 300, to: 6000, line: 1700, soft: 200, size: [10, 20] as const, seed: 3 };
  const trees = standTrees(world, place, rules);

  it('stand on land that can bear them, below the tree line and out of the water', () => {
    expect(trees.length).toBeGreaterThan(200);
    for (const [x, up, z, tall, chance] of trees as [number, number, number, number, number][]) {
      const d = Math.hypot(x, z);
      const h = up + 1016 + (d * d) / (2 * 6_371_000 * 1.15);
      expect(h).toBeGreaterThan(1000);
      expect(h).toBeLessThan(1701);
      expect(Math.abs(h - world.height(x, -z))).toBeLessThan(0.3);
      expect(tall).toBeGreaterThan(5);
      expect(tall).toBeLessThanOrEqual(20);
      expect(chance).toBeGreaterThanOrEqual(0);
    }
  });

  it('come nearest first, and always the same', () => {
    const far = trees.map((t) => Math.hypot(t[0]!, t[2]!));
    for (let i = 1; i < far.length; i++) expect(far[i]!).toBeGreaterThanOrEqual(far[i - 1]! - 1e-9);
    expect(standTrees(world, place, rules)).toEqual(trees);
  });

  it('are drawn where the lens shows their place, and smaller by as much', () => {
    const wide = standTrees(world, { ...place, lens: 1.25 }, rules);
    for (const [x, up, z] of wide as [number, number, number][]) {
      const d = Math.hypot(x, z);
      const seen = Math.atan2(x, -z) / RAD;
      const a = throughLens(seen, 80, 1.25) * RAD;
      expect(Math.abs(up * 1.25 + 1016 + (d * d) / (2 * 6_371_000 * 1.15) - world.height(Math.sin(a) * d, Math.cos(a) * d))).toBeLessThan(0.5);
    }
  });
});
