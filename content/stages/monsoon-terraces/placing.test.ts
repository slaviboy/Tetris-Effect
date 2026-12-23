import { describe, expect, it } from 'vitest';
import { DEFAULT_LAND } from './landShape';
import { BRIGHT_CONE, climbs, dewLines, DROP_REACH, EDGE, fieldOrder, fringe, glitterPlaces, lanternSites, lips, mirroredPlants, openWaters, overFields, PATH_STEP, QUIET_CONE, rainCells, rainfall, seedlings, walkingPaths, type Plants } from './placing';
import { riceSchema } from './rice';
import { RING_LAYERS } from './rings';
import { EYE, inPicture, seenAt, Terraces } from './terraces';
import { waterSchema } from './water';

/** Everything here is asked for as the layers ask for it at High detail. */
const land = new Terraces(DEFAULT_LAND);
const { rings } = waterSchema.parse({});
const fallow = riceSchema.parse({}).fallow;
const rice = seedlings(land, 52_000, { near: 36, far: 150, along: 0.56, between: 0.82, height: [0.4, 0.62], blades: 5, fallow, seed: 19 });
const grass = fringe(land, 18_000, { near: 36, far: 190, along: 0.055, height: [0.22, 0.66], seed: 23 });
const lanterns = lanternSites(land, 620, { near: 40, far: 215, apart: 1.25, seed: 103, height: 0.5 });

const azimuth = (x: number, z: number): number => Math.abs(seenAt(x, 0, z).azimuth);
const feet = (p: Plants): [number, number, number][] => Array.from({ length: p.count }, (_, i) => [p.foot[i * 3]!, p.foot[i * 3 + 1]!, p.foot[i * 3 + 2]!]);
/** The middle of a sorted list, a share of the way in. */
const at = (list: number[], share: number): number => [...list].sort((a, b) => a - b)[Math.floor((list.length - 1) * share)]!;

describe('what stands beside the board', () => {
  it('keeps out of its calm: dark things a little, bright and moving ones a good deal', () => {
    const quiet = [...feet(rice), ...feet(grass)].map(([x, , z]) => azimuth(x, z));
    expect(Math.min(...quiet)).toBeGreaterThan(QUIET_CONE - 0.2);
    const bright: number[] = [
      ...lanterns.map((s) => azimuth(s.x, s.z)),
      ...lips(land, { near: 38, far: 175, apart: 0.55, cone: BRIGHT_CONE, seed: 31 }).map((l) => azimuth(l.x, l.z)),
      ...glitterPlaces(land, 4600, { azimuth: -27, wide: 7.5, near: 38, far: 190, seed: 110 }).map((g) => azimuth(g.x, g.z)),
      ...overFields(land, 520, { near: 42, far: 118, seed: 131 }).map((f) => azimuth(f.x, f.z)),
      ...openWaters(land, DROP_REACH).flat().map((p) => Math.abs(p.azimuth)),
      ...walkingPaths(land, 6, { near: 47, far: 165, from: 21.5, to: 32.5, least: 9 }).flatMap((p) => Array.from({ length: p.points.length / 3 }, (_, i) => azimuth(p.points[i * 3]!, p.points[i * 3 + 2]!))),
    ];
    expect(Math.min(...bright)).toBeGreaterThan(BRIGHT_CONE - 0.2);
    expect(Math.max(...bright)).toBeLessThan(EDGE + 6);
  });

  it('is all in the same places every time', () => {
    const again = seedlings(land, 52_000, { near: 36, far: 150, along: 0.56, between: 0.82, height: [0.4, 0.62], blades: 5, fallow, seed: 19 });
    expect(again.count).toBe(rice.count);
    expect(again.foot.every((v, i) => v === rice.foot[i])).toBe(true);
    expect(lanternSites(land, 620, { near: 40, far: 215, apart: 1.25, seed: 103, height: 0.5 })).toEqual(lanterns);
  });
});

describe('the rice', () => {
  it('stands in the water, on both hills', () => {
    let wet = 0;
    let left = 0;
    for (const [x, y, z] of feet(rice)) {
      if (land.ground(x, z) === 'water' && Math.abs(land.height(x, z) - y) < 1e-3) wet++;
      if (x < 0) left++;
    }
    expect(rice.count).toBeGreaterThan(20_000);
    expect(rice.count).toBeLessThanOrEqual(52_000 * 1.03);
    // A blade at the very edge of a bank is a plant like any other.
    expect(wet / rice.count).toBeGreaterThan(0.97);
    expect(left / rice.count).toBeGreaterThan(0.3);
    expect(left / rice.count).toBeLessThan(0.7);
  });

  it('is planted field by field, whole fields at a time', () => {
    const fields = new Map<number, number>();
    for (let i = 0; i < rice.count; i++) {
      const order = rice.form[i * 4 + 3]!;
      expect(order).toBeGreaterThanOrEqual(0);
      expect(order).toBeLessThan(1);
    }
    // Plants close together on one step belong to one field, and there are many fields.
    for (const [x, y, z] of feet(rice).filter((_, i) => i % 7 === 0)) {
      const k = land.levels.findIndex((l) => Math.abs(l - y) < 1e-3);
      const o = fieldOrder(x, z, k);
      fields.set(Math.round(o * 1e6) + k * 1e7, (fields.get(Math.round(o * 1e6) + k * 1e7) ?? 0) + 1);
    }
    expect(fields.size).toBeGreaterThan(60);
    const orders = [...fields.keys()].map((v) => (v % 1e7) / 1e6);
    // Spread over the whole run, not in a rush.
    for (const share of [0.25, 0.5, 0.75]) expect(Math.abs(at(orders, share) - share)).toBeLessThan(0.13);
  });

  it('leaves the open water open', () => {
    for (const [fx, fz, radius] of fallow) {
      const k = land.step(land.smooth(fx, fz));
      const near = feet(rice).filter(([x, y, z]) => Math.abs(y - land.levels[k]!) < 1e-3 && Math.hypot(x - fx, z - fz) < radius - 0.2);
      expect(near.length, `the water at ${fx}, ${fz}`).toBe(0);
    }
  });

  it('is mirrored only where its image falls on its own step', () => {
    const twins = mirroredPlants(land, rice, { far: 82, most: 7000, seed: 27 });
    expect(twins.length).toBeGreaterThan(3000);
    expect(twins.length).toBeLessThanOrEqual(7000);
    expect(new Set(twins).size).toBe(twins.length);
    for (const i of twins.slice(0, 500)) {
      const [x, y, z] = [rice.foot[i * 3]!, rice.foot[i * 3 + 1]!, rice.foot[i * 3 + 2]!];
      const share = (EYE.y - y) / (EYE.y - y + rice.form[i * 4]!);
      const [mx, mz] = [EYE.x + (x + rice.form[i * 4 + 1]! - EYE.x) * share, EYE.z + (z + rice.form[i * 4 + 2]! - EYE.z) * share];
      expect(land.height(mx, mz)).toBeCloseTo(y, 2);
    }
  });
});

describe('the grass and the drops in it', () => {
  it('stand on the banks', () => {
    let off = 0;
    for (const [x, y, z] of feet(grass)) if (Math.abs(land.height(x, z) - y) > 0.2) off++;
    expect(grass.count).toBeGreaterThan(9000);
    expect(off / grass.count).toBeLessThan(0.08);
    const dew = dewLines(land, 17_000, { near: 37, far: 205, apart: 0.1, high: 0.42, seed: 107 });
    expect(dew.length).toBeGreaterThan(12_000);
    expect(dew.length).toBeLessThanOrEqual(17_000 * 1.03);
    // A bank is a little lower at its edges than along its middle.
    for (const d of dew) expect(d.y - (land.levels[d.level]! + DEFAULT_LAND.bank.height)).toBeGreaterThan(-0.1);
  });

  it('draw every step as an unbroken line of lights', () => {
    const dew = dewLines(land, 17_000, { near: 37, far: 205, apart: 0.1, high: 0.42, seed: 107 });
    // On each step that is well seen, from the edge of the picture inwards: no gap wider than a hand on the screen.
    const byLevel = new Map<number, number[]>();
    for (const d of dew) if (d.away < 120) byLevel.set(d.level, [...(byLevel.get(d.level) ?? []), seenAt(d.x, d.y, d.z).azimuth]);
    const full = [...byLevel.values()].filter((l) => l.length > 150);
    expect(full.length).toBeGreaterThan(12);
    for (const l of full) {
      const right = l.filter((a) => a > BRIGHT_CONE + 3).sort((a, b) => a - b);
      const gaps = right.slice(1).map((a, i) => a - right[i]!);
      if (gaps.length > 40) expect(at(gaps, 0.98)).toBeLessThan(0.8);
    }
  });
});

describe('the rain', () => {
  const lots = [
    { count: 1400, near: 33, far: 60, calm: [15, 23, 0] },
    { count: 2900, near: 60, far: 108, calm: [11, 24, 0.12] },
    { count: 3000, near: 108, far: 200, calm: [8, 24, 0.22] },
  ] as const;

  it('falls over the whole picture and thins towards the board', () => {
    const rain = rainfall(land, lots, 17);
    expect(rain.count).toBeGreaterThan(4000);
    const across = Array.from({ length: rain.count }, (_, i) => ({ a: azimuth(rain.foot[i * 3]!, rain.foot[i * 3 + 2]!), lot: rain.fall[i * 2 + 1]! }));
    const dense = (lot: number, from: number, to: number): number => across.filter((o) => o.lot === lot && o.a >= from && o.a < to).length / (to - from);
    for (const lot of [0, 1, 2]) {
      expect(dense(lot, 0, 8)).toBeLessThan(dense(lot, 26, 44) * 0.3);
      expect(dense(lot, 26, 35) / dense(lot, 35, 44)).toBeCloseTo(1, 0);
    }
    // Nothing falls between the eye and the board.
    expect(dense(0, 0, 14.5)).toBe(0);
    for (let i = 0; i < rain.count; i++) {
      // Each begins above the picture and ends on the land.
      const [x, y, z] = [rain.foot[i * 3]!, rain.foot[i * 3 + 1]!, rain.foot[i * 3 + 2]!];
      expect(y).toBeCloseTo(land.height(x, z), 4);
      expect(y + rain.fall[i * 2]!).toBeGreaterThan(EYE.y + 10);
    }
  });

  it('is followed to the water only where there is water for the whole ring', () => {
    const cells = RING_LAYERS.flatMap((layer, i) => rainCells(land, rings, layer, { near: 38, far: 98, count: 260, seed: 29 + i }));
    expect(cells.length).toBeGreaterThan(250);
    for (const c of cells) {
      expect(land.ground(c.x, c.z)).toBe('water');
      expect(land.height(c.x, c.z)).toBeCloseTo(c.y, 6);
      expect(azimuth(c.x, c.z)).toBeGreaterThan(BRIGHT_CONE - 2.1);
    }
  });

  it('has open water ready for the drop of every landing, on a 16:9 screen too', () => {
    for (const side of openWaters(land, DROP_REACH)) {
      expect(side.length).toBeGreaterThanOrEqual(5);
      for (const p of side) {
        expect(p.room).toBeGreaterThan(0.8);
        expect(Math.abs(p.azimuth)).toBeLessThanOrEqual(33);
        expect(inPicture(p.y, p.z)).toBeGreaterThan(-0.9);
        for (const q of side) if (q !== p) expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeGreaterThan(DROP_REACH.apart);
      }
    }
  });
});

describe('water and mist on the slopes', () => {
  it('comes over banks that face the viewer, and falls to the next step', () => {
    const all = lips(land, { near: 38, far: 175, apart: 0.55, cone: BRIGHT_CONE, seed: 31 });
    expect(all.length).toBeGreaterThan(1500);
    for (const l of all) {
      expect(l.from).toBeGreaterThan(l.to + 0.7);
      expect(l.from - l.to).toBeLessThan(1.6);
      expect(Math.hypot(l.dx, l.dz)).toBeCloseTo(1, 5);
      // Downhill is where the land falls.
      expect(land.smooth(l.x + l.dx, l.z + l.dz)).toBeLessThan(land.smooth(l.x - l.dx, l.z - l.dz));
    }
  });

  it('climbs, clear of the board from beginning to end', () => {
    const ways = climbs(land, 780, { near: 84, far: 320, cone: 17, length: [16, 42], across: 0, seed: 73 });
    const streams = climbs(land, 76, { near: 56, far: 190, cone: 23, length: [16, 42], across: 0.42, seed: 79 });
    expect(ways.length).toBeGreaterThan(700);
    expect(streams.length).toBeGreaterThan(60);
    for (const [list, cone] of [[ways, 17], [streams, 23]] as const)
      for (const w of list) {
        expect(w.dy).toBeGreaterThan(0);
        for (const t of [0, 1]) expect(azimuth(w.x + w.dx * t, w.z + w.dz * t)).toBeGreaterThanOrEqual(cone - 0.01);
      }
    for (const side of [-1, 1]) expect(ways.filter((w) => Math.sign(w.x) === side).length).toBeGreaterThan(ways.length * 0.3);
  });
});

describe('the lanterns of a QUAD', () => {
  it('stand on banks, in sight, a pace apart, and are lit from the lowest to the highest', () => {
    expect(lanterns.length).toBeGreaterThan(480);
    expect(lanterns.length).toBeLessThanOrEqual(620);
    const height = DEFAULT_LAND.bank.height;
    for (const s of lanterns) {
      expect(Math.abs(s.y - (land.levels[s.level]! + height + 0.5))).toBeLessThan(0.1);
      expect(land.inSight(s.x, s.y, s.z)).toBe(true);
      expect(inPicture(s.y, s.z)).toBeGreaterThan(-1.03);
    }
    for (let i = 1; i < lanterns.length; i++) expect(lanterns[i]!.order).toBeGreaterThanOrEqual(lanterns[i - 1]!.order);
    expect(lanterns[0]!.order).toBeLessThan(0.05);
    expect(lanterns.at(-1)!.order).toBeGreaterThan(0.95);
    // The first half of the time lights the lower half of the stair.
    const low = lanterns.filter((s) => s.order < 0.5).map((s) => s.level);
    const high = lanterns.filter((s) => s.order > 0.5).map((s) => s.level);
    expect(Math.max(...low)).toBeLessThanOrEqual(Math.min(...high) + 1);
    let close = 0;
    for (let i = 0; i < lanterns.length; i++) for (let j = i + 1; j < lanterns.length; j++) if (Math.hypot(lanterns[i]!.x - lanterns[j]!.x, lanterns[i]!.z - lanterns[j]!.z) < 0.4) close++;
    expect(close).toBeLessThan(4);
  });

  it('are nearly all seen a second time in the water', () => {
    const near = lanterns.filter((s) => s.away < 120);
    expect(near.filter((s) => s.water !== null).length / near.length).toBeGreaterThan(0.9);
    for (const s of lanterns) if (s.water !== null) expect(s.water).toBeLessThan(s.y);
  });

  it('are on both hills, on many steps, and on a 16:9 screen', () => {
    for (const side of [-1, 1]) expect(lanterns.filter((s) => Math.sign(s.x) === side).length).toBeGreaterThan(lanterns.length * 0.3);
    expect(new Set(lanterns.map((s) => s.level)).size).toBeGreaterThan(20);
    expect(lanterns.filter((s) => azimuth(s.x, s.z) < 34).length).toBeGreaterThan(200);
  });
});

describe('the banks people walk on', () => {
  it('are twelve, six to a hill, at every depth, in one piece', () => {
    const paths = walkingPaths(land, 6, { near: 47, far: 165, from: 21.5, to: 32.5, least: 9 });
    for (const side of [-1, 1] as const) {
      const mine = paths.filter((p) => p.side === side);
      expect(mine.length).toBe(6);
      expect(Math.min(...mine.map((p) => p.away))).toBeLessThan(75);
      expect(Math.max(...mine.map((p) => p.away))).toBeGreaterThan(110);
      const levels = mine.map((p) => p.level).sort((a, b) => a - b);
      for (let i = 1; i < levels.length; i++) expect(levels[i]! - levels[i - 1]!).toBeGreaterThan(1);
    }
    for (const p of paths) {
      expect(p.length).toBeGreaterThanOrEqual(9 - PATH_STEP);
      for (let i = 1; i < p.points.length / 3; i++) {
        const gap = Math.hypot(p.points[i * 3]! - p.points[i * 3 - 3]!, p.points[i * 3 + 2]! - p.points[i * 3 - 1]!);
        expect(gap).toBeLessThan(PATH_STEP * 1.6);
      }
    }
  });
});
