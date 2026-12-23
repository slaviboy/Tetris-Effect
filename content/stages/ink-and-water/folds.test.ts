import { describe, expect, it } from 'vitest';
import { Noise2 } from '@prismfall/sdk';
import { fallLine, gapsOf, zFall } from './fall';
import { atOnce, coverAt, crestAt, crowding, groupsOf, landAt, paintFolds, pileFolds, zFold, type Fold } from './folds';
import { paintedBy, reflect } from './mountains';
import { DEG, GROUPS, pointAt, seenAt, WATER } from './sheet';
import stage from './stage.json';

const layers = (stage as unknown as { environment: { layers: { id: string; params: Record<string, unknown> }[] } }).environment.layers;
const params = layers.find((l) => l.id === 'mountains')!.params;
const specs = zFold.array().parse(params.folds);
const falls = zFall.array().parse(params.falls);
const seed = 5;
const folds = pileFolds(specs, seed);
const asked = params.count as number;
const marks = atOnce(paintFolds(folds, asked, seed, gapsOf(falls)));
const seen = Array.from({ length: marks.count }, (_, i) => seenAt(marks.positions[i * 3]!, marks.positions[i * 3 + 1]!, marks.positions[i * 3 + 2]!));
const foldOf = (i: number): Fold => {
  const d = marks.place[i * 4 + 2]!;
  return folds.find((f) => Math.abs(f.spec.distance - d) < 1e-3)!;
};
/** Height of a place on the glass of a level camera; the top edge of the picture is at 0.344. */
const onGlass = (az: number, el: number): number => Math.tan(el * DEG) / Math.cos(az * DEG);

describe('the pile of folds', () => {
  it('is laid from the farthest to the nearest, and a lobe stands before its mountain', () => {
    for (let i = 1; i < folds.length; i++) expect(folds[i]!.spec.distance).toBeLessThanOrEqual(folds[i - 1]!.spec.distance);
    for (const f of folds) {
      const parent = specs.find((s) => f.spec.id.startsWith(`${s.id}-`) && s.lobes > 0);
      if (parent && f.spec.id !== parent.id) expect(f.spec.distance).toBeLessThan(parent.distance);
    }
    // Far, middle and near, each with several.
    expect(folds.filter((f) => f.spec.distance > 250).length).toBeGreaterThan(5);
    expect(folds.filter((f) => f.spec.distance < 125).length).toBeGreaterThan(5);
  });

  it('runs out on the water at both ends of every crest: nothing hangs in the air or is cut off', () => {
    for (const f of folds) {
      for (const end of [f.crest[0]!, f.crest[f.crest.length - 1]!]) expect(end - f.foot, f.spec.id).toBeLessThan(0.4);
      for (const y of f.crest) expect(y).toBeGreaterThanOrEqual(f.foot - 1e-4);
    }
  });

  it('keeps every summit inside the picture and the middle of it low', () => {
    for (const f of folds) {
      for (let az = Math.max(-42, f.az0); az <= Math.min(42, f.az1); az += 0.5) {
        expect(onGlass(az, crestAt(f, az)), `${f.spec.id} at ${az}`).toBeLessThan(0.335);
        if (Math.abs(az) < 18) expect(crestAt(f, az), f.spec.id).toBeLessThan(4);
      }
    }
  });

  it('paints what arrives with the run in its own order, and the four peaks of a QUAD apart from it', () => {
    const { arrivals, group } = groupsOf(specs);
    expect(arrivals).toEqual([...arrivals].sort((a, b) => a - b));
    expect(arrivals.length).toBeGreaterThanOrEqual(4);
    expect(arrivals.length).toBeLessThanOrEqual(GROUPS - 5);
    expect(specs.filter((s) => s.peak > 0).map(group).sort((a, b) => a - b)).toEqual([1, 2, 3, 4].map((k) => GROUPS - 5 + k));
    // A run without a goal gets there by its light, and a menu shows everything.
    expect(paintedBy(0, 0)).toBe(0);
    expect(paintedBy(0, 1)).toBe(1);
    for (let p = 0; p < 1; p += 0.05) expect(paintedBy(p + 0.05, p)).toBeGreaterThanOrEqual(paintedBy(p, p));
  });

  it('tells what stands on a crest how high it is and whose mist it shares', () => {
    const host = folds.find((f) => f.spec.id === 'host')!;
    const [x, , z] = pointAt(host.summit, 0, host.spec.distance);
    const land = landAt(folds, x, z);
    expect(land.fold?.spec.id).toBe('host');
    expect(land.y).toBeCloseTo(pointAt(host.summit, crestAt(host, host.summit), host.spec.distance)[1], 0);
    expect(landAt(folds, 0, 0)).toEqual({ y: WATER, fold: null });
  });
});

describe('the marks', () => {
  it('come out at about the number asked for at every quality, down to the nearest bank', () => {
    const counts = [12_000, 30_000].map((n) => [n, atOnce(paintFolds(folds, n, seed, gapsOf(falls))).count] as const);
    for (const [wanted, got] of [...counts, [asked, marks.count] as const]) {
      expect(got / wanted, `${wanted} asked`).toBeGreaterThan(0.92);
      // At the cap (1.12) the nearest folds would be missing.
      expect(got / wanted, `${wanted} asked`).toBeLessThan(1.09);
    }
    for (const id of ['bank-left', 'bank-right', 'islet-left']) {
      const d = specs.find((s) => s.id === id)!.distance;
      expect(marks.place.filter((v, i) => i % 4 === 2 && Math.abs(v - d) < 1e-3).length, id).toBeGreaterThan(60);
    }
  });

  it('crowd at the crest, open towards the foot, and are never above it', () => {
    const noise = new Noise2(seed + 3);
    for (const f of folds.filter((g) => g.height > g.spec.fall * 2.5)) {
      let crest = 0;
      let middle = 0;
      let foot = 0;
      let n = 0;
      for (let az = f.az0; az < f.az1; az += 0.5) {
        const high = crestAt(f, az) - f.foot;
        if (high < f.height * 0.5) continue;
        crest += crowding(f, noise, az, 0.1).all;
        middle += crowding(f, noise, az, high * 0.5).all;
        foot += crowding(f, noise, az, high * 0.98).all;
        n++;
      }
      expect(crest / n, f.spec.id).toBeGreaterThan(1.4 * (middle / n));
      expect(foot / n, f.spec.id).toBeLessThan(0.05);
    }
    const bands = new Float64Array(5);
    const area = new Float64Array(5);
    const host = folds.find((f) => f.spec.id === 'host')!;
    for (let i = 0; i < marks.count; i++) {
      const f = foldOf(i);
      const below = crestAt(f, seen[i]!.az) - seen[i]!.el;
      expect(below).toBeGreaterThan(-0.9);
      const band = Math.floor(Math.max(0, below) / 1.2);
      if (f === host && band < 5) bands[band]! += 1;
    }
    // Only where the mountain is seen: what nearer folds hide is not painted.
    for (let az = host.az0; az < host.az1; az += 0.1) {
      for (let b = 0; b < 5; b++) for (let k = 0; k < 6; k++) if (crestAt(host, az) - (b + (k + 0.5) / 6) * 1.2 > Math.max(host.foot, coverAt(host, az))) area[b]! += 1;
    }
    const density = [...bands].map((v, b) => v / Math.max(1, area[b]!));
    expect(density[0]!).toBeGreaterThan(1.8 * density[2]!);
    expect(density[0]!).toBeGreaterThan(2.5 * density[4]!);
  });

  it('are not wasted on what nearer folds hide', () => {
    let hidden = 0;
    for (let i = 0; i < marks.count; i++) if (seen[i]!.el < coverAt(foldOf(i), seen[i]!.az) - 0.6) hidden++;
    expect(hidden / marks.count).toBeLessThan(0.002);
  });

  it('leave the waterfall open and gather at its edges', () => {
    for (const fall of falls) {
      let inside = 0;
      let edge = 0;
      for (let i = 0; i < marks.count; i++) {
        if (marks.place[i * 4 + 2]! < fall.distance * 0.985) continue;
        const down = (seen[i]!.el - fall.el[0]) / (fall.el[1] - fall.el[0]);
        if (down < 0 || down > 1) continue;
        const line = fallLine(fall, down);
        const off = Math.abs(seen[i]!.az - line.az) / line.half;
        if (off < 0.85) inside++;
        else if (off > 1 && off < 2.4) edge++;
      }
      expect(inside).toBe(0);
      expect(edge).toBeGreaterThan(40);
    }
  });

  it('are the same every time', () => {
    const again = atOnce(paintFolds(pileFolds(specs, seed), 6000, seed, gapsOf(falls)));
    const once = atOnce(paintFolds(folds, 6000, seed, gapsOf(falls)));
    expect(again.count).toBe(once.count);
    expect(again.positions).toEqual(once.positions);
  });

  it('are repeated in the lake exactly below themselves', () => {
    const lake = reflect(marks, 5000, seed);
    expect(lake.count).toBeLessThanOrEqual(5000);
    expect(lake.count).toBeGreaterThan(4000);
    const tops = new Set(Array.from({ length: marks.count }, (_, i) => `${marks.positions[i * 3]!.toFixed(3)} ${marks.positions[i * 3 + 2]!.toFixed(3)}`));
    for (let i = 0; i < lake.count; i++) {
      expect(lake.positions[i * 3 + 1]!).toBeLessThanOrEqual(WATER + 0.7);
      expect(tops.has(`${lake.positions[i * 3]!.toFixed(3)} ${lake.positions[i * 3 + 2]!.toFixed(3)}`)).toBe(true);
    }
  });
});
