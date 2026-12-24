import { describe, expect, it } from 'vitest';
import { basinSchema, bearing, createBasin, EYE, project } from './basin';
import { CARDS, plant, springsWoods, type Tree } from './woods';

const p = springsWoods.schema.parse({});
const basin = createBasin(basinSchema.parse({}));
const wood = plant(basin, p);
const away = (t: Pick<Tree, 'x' | 'z'>): number => Math.hypot(t.x - EYE.x, t.z - EYE.z);

describe('the wood on the plateau', () => {
  it('is as large as asked for, the same every time, and drawn from the far trees to the near ones', () => {
    expect(wood.length).toBe(p.count);
    expect(plant(basin, p)).toEqual(wood);
    for (let i = 1; i < wood.length; i++) expect(away(wood[i]!)).toBeLessThanOrEqual(away(wood[i - 1]!));
    expect(plant(basin, { ...p, count: 0 })).toEqual([]);
  });

  it('stands on the ground, with a card for every tree and heights of their kind', () => {
    for (const t of wood) {
      expect(t.y).toBe(basin.height(t.x, t.z));
      const card = CARDS[t.card]!;
      const [low, high] = card.tall ? p.tall : p.young;
      expect(t.high).toBeGreaterThanOrEqual(low);
      expect(t.high).toBeLessThanOrEqual(high);
      expect(t.own).toBeGreaterThanOrEqual(0);
      expect(t.own).toBeLessThan(1);
    }
    // Every card is used, and turned both ways, so that no two neighbours need look alike.
    expect(new Set(wood.map((t) => t.card)).size).toBe(CARDS.length);
    const turned = wood.filter((t) => t.turned).length / wood.length;
    expect(turned).toBeGreaterThan(0.4);
    expect(turned).toBeLessThan(0.6);
  });

  it('keeps off the hot ground: no tree in a pool, on a vent or on the travertine', () => {
    for (const t of wood) {
      for (const q of basin.pools) expect(Math.hypot(t.x - q.x, t.z - q.z), q.id).toBeGreaterThan(q.radius * 1.5);
      for (const v of basin.vents) expect(Math.hypot(t.x - v.x, t.z - v.z), v.id).toBeGreaterThan(v.cone[1]);
      const m = basin.mound.polar(t.x, t.z);
      expect(basin.mound.level(m.r, m.angle)).toBe(-Infinity);
    }
  });

  it('hides no spring: none stands before the water', () => {
    for (const q of basin.pools) {
      const at = bearing(q.x, q.z);
      const far = Math.hypot(q.x - EYE.x, q.z - EYE.z);
      const half = (Math.atan2(q.radius, far) * 180) / Math.PI;
      for (const t of wood) if (away(t) < far) expect(Math.abs(bearing(t.x, t.z).azimuth - at.azimuth), `${q.id} and the tree at ${t.x.toFixed(0)}, ${t.z.toFixed(0)}`).toBeGreaterThan(half);
    }
  });

  it('gives its trunks room', () => {
    let least = Infinity;
    for (let i = 0; i < wood.length; i++) for (let k = i + 1; k < wood.length; k++) least = Math.min(least, Math.hypot(wood[i]!.x - wood[k]!.x, wood[i]!.z - wood[k]!.z));
    expect(least).toBeGreaterThanOrEqual(p.apart);
  });

  it('begins behind the basin with a ragged edge, a few trees out in front of it', () => {
    const d = wood.map(away).sort((a, b) => a - b);
    expect(d[0]).toBeGreaterThan(p.from - p.edge * 1.7);
    expect(d[d.length - 1]).toBeLessThanOrEqual(p.to);
    // In each direction it begins somewhere else.
    const first = Array.from({ length: 14 }, (_, i) => Math.min(...wood.filter((t) => Math.abs(bearing(t.x, t.z).azimuth - (i * 6 - 39)) < 3).map(away)));
    expect(Math.max(...first) - Math.min(...first)).toBeGreaterThan(35);
    const lone = d.filter((v) => v < p.from - p.edge).length;
    expect(lone).toBeGreaterThan(0);
    expect(lone).toBeLessThan(wood.length * 0.05);
  });

  it('is young at its edge and old inside', () => {
    const young = (list: Tree[]): number => list.filter((t) => !CARDS[t.card]!.tall).length / list.length;
    const edge = wood.filter((t) => away(t) < p.from + 12);
    const crest = wood.filter((t) => away(t) > 600);
    expect(young(edge)).toBeGreaterThan(young(crest) * 1.6);
    expect(young(crest)).toBeGreaterThan(0);
  });

  it('stands along the whole crest, so that the sky begins at treetops and not at a bare ridge', () => {
    // The highest thing in each half degree of the picture.
    const across = 160;
    const tops = Array.from({ length: across }, () => -1);
    const bare = Array.from({ length: across }, () => -1);
    const column = (x: number): number => Math.floor(((x + 1) / 2) * across);
    for (const t of wood) {
      const at = project(t.x, t.y + t.high, t.z, 2560 / 1080);
      const c = column(at.x);
      if (c >= 0 && c < across) tops[c] = Math.max(tops[c]!, at.y);
    }
    for (let a = -46; a <= 46; a += 0.25)
      for (let d = 300; d < 760; d += 12) {
        const x = EYE.x + d * Math.sin((a * Math.PI) / 180);
        const z = EYE.z - d * Math.cos((a * Math.PI) / 180);
        const at = project(x, basin.height(x, z), z, 2560 / 1080);
        const c = column(at.x);
        if (c >= 0 && c < across) bare[c] = Math.max(bare[c]!, at.y);
      }
    const covered = tops.filter((y, i) => y > bare[i]!).length / across;
    expect(covered).toBeGreaterThan(0.9);
  });

  it('is thinner where the settings ask for less, and stays the same wood', () => {
    const few = plant(basin, { ...p, count: Math.round(p.count * 0.45), apart: p.apart / Math.sqrt(0.45) });
    expect(few.length).toBe(Math.round(p.count * 0.45));
    const spread = (list: Tree[]): number => list.filter((t) => away(t) > 480).length / list.length;
    expect(Math.abs(spread(few) - spread(wood))).toBeLessThan(0.08);
  });
});
