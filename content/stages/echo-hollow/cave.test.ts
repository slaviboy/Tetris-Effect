import { describe, expect, it } from 'vitest';
import { seeded } from '@prismfall/sdk';
import { BANKS, Cave, COLUMNS, EYE, FAR, GALLERIES, seenAt, type Hit } from './field';
import { colorAt, dotPixels, dress, linearStops, rockParams, standingLight } from './rock';
import { acrossOf, surveyNow, waterReturns, type Scan, type ScanOptions } from './scan';
import { sees, sightOf } from './sight';
import { colonies } from './colony';
import stage from './stage.json';

/** The rock of Echo Hollow and the survey the player sees of it. One cave and one survey serve all tests here. */
const layer = stage.environment.layers.find((l) => l.id === 'cave')!;
const p = rockParams(layer.params as unknown as Parameters<typeof rockParams>[0]);
const options = (count: number, seed = p.seed): ScanOptions => ({ count, seed, side: p.picture.side, down: p.picture.down, up: p.picture.up, calm: p.calm, thin: p.calmShare, deep: p.deepShare, outlines: p.outlines, ridges: p.ridges });
const cave = Cave.now({ seed: p.seed, lake: p.lake });

/** How often the field is asked while something runs. */
function asked(c: Cave, run: () => void): number {
  const air = c.air.bind(c);
  let n = 0;
  c.air = (x, y, z) => {
    n++;
    return air(x, y, z);
  };
  run();
  c.air = air;
  return n;
}
let scan!: Scan;
const asks = asked(cave, () => (scan = surveyNow(cave, options(p.count))));

const hit: Hit = { x: 0, y: 0, z: 0 };
const at = (i: number): readonly [number, number, number] => [scan.place[i * 3]!, scan.place[i * 3 + 1]!, scan.place[i * 3 + 2]!];
const across = (i: number): number => acrossOf(at(i)[0], at(i)[2]);
const rise = (i: number): number => (at(i)[1] - EYE.y) / (EYE.z - at(i)[2]);
const every = Array.from({ length: scan.count }, (_, i) => i);
const quantile = (values: readonly number[], q: number): number => [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(q * values.length))]!;

describe('the rock', () => {
  it('leaves the player in open air over the lake', () => {
    expect(cave.air(EYE.x, EYE.y, EYE.z)).toBeGreaterThan(4);
    // The board's own space, and the air before it.
    for (let y = -11; y <= 11; y += 2) for (let x = -8; x <= 8; x += 4) for (const z of [-2, 4, 14, 26]) expect(cave.air(x, y, z), `${x}, ${y}, ${z}`).toBeGreaterThan(1);
    for (const [x, z] of [[0, 0], [0, -40], [-20, -60], [24, -34], [10, -90]] as const) expect(cave.floor(x, z), `bed at ${x}, ${z}`).toBeLessThan(cave.lake - 2);
  });

  it('closes the view on every side: a line of sight ends on rock, or in the dark of a gallery', () => {
    const rand = seeded(2);
    let lost = 0;
    for (let i = 0; i < 1500; i++) {
      const [a, r] = [-0.95 + 1.9 * rand(), -0.42 + 0.8 * rand()];
      const far = cave.look(a, r, hit);
      if (far < 0) {
        lost++;
        continue;
      }
      expect(far).toBeGreaterThan(12);
      expect(far).toBeLessThanOrEqual(FAR);
      expect(Math.abs(cave.air(hit.x, cave.real(hit.y), hit.z))).toBeLessThan(0.35);
      // On its way it went through open air, under the lake through the mirrored cave.
      const l = Math.hypot(a, r, 1);
      for (const share of [0.3, 0.6, 0.85]) {
        const t = 6 + (far - 6) * share;
        expect(cave.air(EYE.x + (a / l) * t, cave.real(EYE.y + (r / l) * t), EYE.z - t / l)).toBeGreaterThan(0);
      }
    }
    expect(lost).toBeLessThan(1500 * 0.03);
  });

  it('never promises more room than there is', () => {
    const rand = seeded(5);
    let wrong = 0;
    let n = 0;
    while (n < 6000) {
      const [x, y, z] = [-90 + 180 * rand(), -12 + 40 * rand(), -190 + 200 * rand()];
      const room = cave.air(x, y, z);
      if (room <= 0.05) continue;
      n++;
      const [u, v] = [rand() * Math.PI * 2, Math.acos(2 * rand() - 1)];
      const s = room * 0.8;
      if (cave.air(x + s * Math.sin(v) * Math.cos(u), y + s * Math.cos(v), z + s * Math.sin(v) * Math.sin(u)) < -0.1) wrong++;
    }
    expect(wrong / n).toBeLessThan(0.002);
  });

  it('has its columns, banks and galleries where the plan puts them', () => {
    for (const [a, depth] of COLUMNS) {
      const [x, z] = seenAt(a, depth);
      for (const y of [-6, 2, 10]) expect(cave.air(x, y, z), `column ${a}@${depth} at ${y}`).toBeLessThan(0);
    }
    for (const [a, depth] of BANKS) {
      const [x, z] = seenAt(a, depth);
      expect(cave.floor(x, z), `bank ${a}@${depth}`).toBeGreaterThan(cave.lake);
    }
    // The way into each gallery at the sides is open, and one looks far into it.
    for (const tube of GALLERIES.slice(0, 2)) for (const [x, y, z] of tube.slice(0, 5)) expect(cave.air(x, Math.max(y, cave.lake + 4), z)).toBeGreaterThan(1.5);
    for (const a of [-0.41, 0.41]) {
      let deepest = 0;
      for (let r = -0.06; r <= 0.08; r += 0.01) for (let d = -0.05; d <= 0.05; d += 0.01) deepest = Math.max(deepest, cave.look(a + d, r, hit) < 0 ? FAR : cave.look(a + d, r, hit));
      expect(deepest).toBeGreaterThan(260);
    }
  });

  it('hangs its stalactites in the air between roof and lake', () => {
    expect(cave.stalactites.length).toBeGreaterThan(120);
    for (const s of cave.stalactites) {
      expect(s.tip).toBeLessThan(s.top);
      expect(s.tip).toBeGreaterThan(cave.lake + 8.9);
    }
  });

  it('is the same cave for the same seed, and another for another', () => {
    const few = (seed: number): Scan => surveyNow(seed === p.seed ? cave : Cave.now({ seed, lake: p.lake }), options(1500, seed));
    const [a, b, c] = [few(p.seed), few(p.seed), few(p.seed + 1)];
    expect(Array.from(a.place)).toEqual(Array.from(b.place));
    expect(Array.from(a.place.subarray(0, 300))).not.toEqual(Array.from(c.place.subarray(0, 300)));
  });
});

describe('the survey', () => {
  it('puts every point on the rock, seen from the eye', () => {
    let off = 0;
    for (const i of every) {
      const [x, y, z] = at(i);
      const d = Math.abs(cave.air(x, cave.real(y), z));
      if (d > 0.25) off++;
      expect(d).toBeLessThan(0.8);
      expect(scan.far[i]).toBeGreaterThan(0);
      expect(EYE.z - z).toBeGreaterThan(10);
    }
    expect(off / scan.count).toBeLessThan(0.012);
  });

  /** Points in the squares of a part of the picture. */
  const squares = (a0: number, a1: number, r0: number, r1: number, n = 12): number[] => {
    const cells = new Array<number>(n * n).fill(0);
    for (const i of every) {
      const c = Math.floor(((across(i) - a0) / (a1 - a0)) * n);
      const r = Math.floor(((rise(i) - r0) / (r1 - r0)) * n);
      if (c >= 0 && c < n && r >= 0 && r < n) cells[r * n + c]!++;
    }
    return cells;
  };

  it('lies evenly over the picture beside the board, and thins out behind it', () => {
    const behind = quantile(squares(-0.19, 0.19, -0.1, 0.36), 0.5) / (0.38 * 0.46);
    for (const [a0, a1] of [[0.4, 0.93], [-0.93, -0.4]] as const) {
      const cells = squares(a0, a1, -0.1, 0.36);
      const middle = quantile(cells, 0.5);
      expect(quantile(cells, 0), 'no hole in the picture').toBeGreaterThan(middle * 0.3);
      expect(quantile(cells, 0.1)).toBeGreaterThan(middle * 0.5);
      expect(quantile(cells, 0.95)).toBeLessThan(middle * 3);
      expect(behind).toBeLessThan((0.6 * middle) / ((a1 - a0) * 0.46));
    }
  });

  it('draws outlines, ridges and shores, so that forms read and not a fog of points', () => {
    const outline = every.filter((i) => scan.edge[i]! >= 1);
    expect(outline.length / scan.count).toBeGreaterThan(0.12);
    expect(outline.length / scan.count).toBeLessThan(0.3);
    expect(every.filter((i) => scan.edge[i]! > 0.5).length / scan.count).toBeGreaterThan(0.25);
    // The great column has an edge on both sides, from the bank to the roof.
    for (const side of [-1, 1]) {
      const rows = new Set(outline.filter((i) => Math.abs(across(i) + 0.59 - side * 0.09) < 0.05 && scan.far[i]! < 75 && scan.mirror[i] === 0).map((i) => Math.floor(rise(i) * 40)));
      for (let k = 0; k <= 13; k++) expect(rows.has(k), `side ${side}, row ${k}`).toBe(true);
    }
    // One sees a long way: near rock, the middle of the hall and the far walls all have their share.
    const share = (from: number, to: number): number => every.filter((i) => scan.far[i]! >= from && scan.far[i]! < to).length / scan.count;
    expect(share(0, 70)).toBeGreaterThan(0.2);
    expect(share(70, 140)).toBeGreaterThan(0.2);
    expect(share(140, FAR)).toBeGreaterThan(0.15);
  });

  it('mirrors the cave in the lake, darker the steeper one looks down', () => {
    const images = every.filter((i) => at(i)[1] < cave.lake);
    expect(images.length / scan.count).toBeGreaterThan(0.1);
    for (const i of every) expect(scan.mirror[i]! > 0).toBe(at(i)[1] < cave.lake);
    let last = 2;
    for (let r = 0; r >= -0.44; r -= 0.02) {
      expect(waterReturns(r)).toBeLessThan(last);
      last = waterReturns(r);
      expect(last).toBeGreaterThan(0.2);
      expect(last).toBeLessThan(1);
    }
  });

  it('keeps its budget: points at every detail level, and the work for each', () => {
    expect(scan.count).toBeLessThanOrEqual(p.count * 1.05);
    expect(scan.count).toBeGreaterThan(p.count * 0.9);
    expect(asks / scan.count, 'questions to the field for each point').toBeLessThan(60);
    // Ultra asks for 1.4 times as many points; each is no dearer.
    const wanted = Math.round(p.count * 1.4);
    let ultra = 0;
    const more = asked(cave, () => (ultra = surveyNow(cave, options(wanted)).count));
    expect(ultra).toBeLessThanOrEqual(wanted * 1.05);
    expect(more / ultra).toBeLessThan(60);
  }, 20_000);
});

describe('what hides what', () => {
  const sight = sightOf(scan, p.picture);

  it('knows a distance in every direction', () => {
    expect(sight.far.every((d) => d > 10)).toBe(true);
  });

  it('agrees with the cave itself', () => {
    const rand = seeded(4);
    let wrong = 0;
    let n = 0;
    while (n < 3000) {
      const [a, r, depth] = [-0.9 + 1.8 * rand(), -0.2 + 0.5 * rand(), 30 + 150 * rand()];
      const [x, y, z] = [EYE.x + a * depth, EYE.y + r * depth, EYE.z - depth];
      if (y < cave.lake || cave.air(x, y, z) < 1) continue;
      n++;
      const first = cave.look(a, r, hit);
      if ((first < 0 || first > Math.hypot(x, y - EYE.y, depth)) !== sees(sight, x, y, z)) wrong++;
    }
    expect(wrong / n).toBeLessThan(0.04);
  });

  it('puts the great column before what flies behind it', () => {
    const [front, behind] = [seenAt(-0.59, 44), seenAt(-0.59, 90)];
    expect(sees(sight, front[0], 4, front[1])).toBe(true);
    expect(sees(sight, behind[0], 4, behind[1])).toBe(false);
  });
});

describe('its light and colour', () => {
  const stops = linearStops(p.colors);

  it('goes from rose through violet to deep blue with the distance', () => {
    let last = Number.POSITIVE_INFINITY;
    for (const far of [38, 50, 66, 90, 112, 150, 190, 260, 330]) {
      const [r, g, b] = colorAt(stops, far);
      expect(r / b, `at ${far}`).toBeLessThan(last);
      last = r / b;
      // A colour, not a pastel.
      expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeGreaterThan(0.55);
      expect(g).toBeLessThan(Math.max(r, b) * 0.45);
    }
    const [r0, , b0] = colorAt(stops, 30);
    expect(r0).toBeGreaterThan(b0);
    const [r1, , b1] = colorAt(stops, 400);
    expect(b1).toBeGreaterThan(r1 * 8);
  });

  it('models the rock: a side turned to the light is brighter than one turned away, a crevice darker than a boss', () => {
    expect(standingLight(-0.7, 0.3, 0.6, 1)).toBeGreaterThan(3 * standingLight(0.7, 0.3, -0.6, 1));
    expect(standingLight(-0.7, 0.3, 0.6, 1)).toBeGreaterThan(3 * standingLight(-0.7, 0.3, 0.6, 0));
    for (let i = 0; i < 50; i++) expect(standingLight(Math.sin(i), Math.cos(i), Math.sin(i * 2.3), 0.4)).toBeGreaterThan(0);
  });

  it('draws its points two and a half pixels wide or more, near ones larger', () => {
    expect(dotPixels(p.dot, 40)).toBeCloseTo(p.dot[0]);
    expect(dotPixels(p.dot, 300)).toBeCloseTo(p.dot[1]);
    expect(dotPixels(p.dot, 2000)).toBeGreaterThan(2.5);
  });

  it('keeps the middle of the picture dim: nothing behind the board competes with it', () => {
    const dressed = dress(scan, { cave, colonies: colonies(cave, p.colonies, p.seed) }, p);
    let behind = 0;
    let beside = 0;
    let [n0, n1] = [0, 0];
    for (const i of every) {
      const calm = dressed.extra[i * 4 + 2]!;
      const a = Math.abs(across(i));
      if (a < p.calm[0]) expect(calm).toBeCloseTo(p.calmLight);
      if (a > p.calm[1]) expect(calm).toBe(1);
      const light = calm * dressed.extra[i * 4 + 3]!;
      if (a < 0.2) {
        behind += light;
        n0++;
      } else if (a > 0.4) {
        beside += light;
        n1++;
      }
    }
    // By the light of the points, and by their number as well.
    expect(behind / n0).toBeLessThan((0.5 * beside) / n1);
    expect(behind / 0.4).toBeLessThan((0.3 * beside) / 1.14);
  });
});
