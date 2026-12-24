import { describe, expect, it } from 'vitest';
import { seeded } from '@prismfall/sdk';
import { boughAt, boughsOf, clearHalf, FLOOR, PHOTO, plant, promote, PUDDLES, stand, TREES, trunkRadius, WINGSPAN, type Home, type Planting, type Size, type Tree } from './grove';
import { EYE } from './motion';
import { towards } from './swarm';

const deg = (r: number): number => (r * 180) / Math.PI;
/** Degrees to the right of the board's axis and above the horizon, and the distance, from the game's eye. */
const seen = (p: { readonly x: number; readonly y?: number; readonly z: number }): { azimuth: number; elevation: number; distance: number } => {
  const distance = Math.hypot(p.x, EYE.z - p.z);
  return { azimuth: deg(Math.atan2(p.x, EYE.z - p.z)), elevation: deg(Math.atan2((p.y ?? 0) - EYE.y, distance)), distance };
};

const SIZES: readonly Size[] = ['far', 'mid', 'near', 'fine'];
const planting: Planting = { density: 1, radius: 7.5, sun: towards(21.3, 42) };
const grown = (o: Planting = planting, seed = 46): Home[] => {
  const rand = seeded(seed);
  return SIZES.flatMap((size) => plant(size, o, rand));
};
const homes = grown();
const treeOf = (h: Home): Tree => TREES[h.tree] as Tree;
const trunks = TREES.filter((t) => !t.spray);
/** The middle of a trunk at a height: hardly any stands quite upright. */
const axisAt = (t: Tree, y: number): number => t.x + t.lean * (y - t.foot);
const onTrunk = homes.filter((h) => h.lie === 0 && h.tip === 0);
const onBough = homes.filter((h) => h.tip > 0);
const onGround = homes.filter((h) => h.lie === 1);

describe('the photograph', () => {
  it('has its trunks where they are seen: at their own bearing, as wide as they are, on the ground', () => {
    for (const [name, s] of Object.entries(PHOTO)) {
      const t = stand(s);
      const at = seen({ x: t.x, y: t.foot, z: t.z });
      expect(at.azimuth, name).toBeCloseTo(s.at, 6);
      expect(-at.elevation, name).toBeCloseTo(s.foot, 6);
      expect(deg(Math.atan(t.radius / at.distance)) * 2, name).toBeCloseTo(s.wide, 1);
      // Forty degrees up it has gone over to where the picture shows its top.
      const up = at.distance * Math.tan((40 * Math.PI) / 180);
      expect(deg((t.lean * up) / at.distance), name).toBeCloseTo(s.top - s.at, 1);
    }
  });

  it('has all of them on the forest floor but those that stand on a slope', () => {
    for (const s of Object.values(PHOTO)) if (!('away' in s)) expect(stand(s).foot).toBeCloseTo(FLOOR, 6);
  });
});

describe('the trees', () => {
  it('stand on both sides from near to far, clear of the board, most of them in the picture at 16:9', () => {
    for (const side of [-1, 1]) {
      const here = trunks.filter((t) => Math.sign(t.x) === side).map(seen);
      expect(here.length).toBeGreaterThanOrEqual(4);
      expect(Math.min(...here.map((s) => s.distance))).toBeLessThan(60);
      expect(Math.max(...here.map((s) => s.distance))).toBeGreaterThan(165);
      expect(here.filter((s) => Math.abs(s.azimuth) < 34).length).toBeGreaterThanOrEqual(4);
      for (const s of here) if (s.distance < 165) expect(Math.abs(s.azimuth)).toBeGreaterThan(18);
    }
  });

  it('have a trunk that swells at the roots and thins to the top', () => {
    for (const t of trunks) {
      expect(trunkRadius(t, 0)).toBeGreaterThan(trunkRadius(t, 3) * 1.15);
      for (let h = 0; h < Math.min(t.height, 58); h += 2) expect(trunkRadius(t, h + 2)).toBeLessThan(trunkRadius(t, h));
      expect(trunkRadius(t, t.height)).toBeGreaterThan(0);
    }
    // The insects sit just outside the bark that the photograph shows.
    const barks = Object.values(PHOTO).map(stand);
    for (const t of trunks) {
      const bark = barks.find((b) => Math.hypot(b.x - t.x, b.z - t.z) < 1e-6);
      if (!bark) continue;
      expect(t.trunk - bark.radius).toBeGreaterThan(0.1);
      expect(t.trunk - bark.radius).toBeLessThan(0.4);
      expect(t.lean).toBe(bark.lean);
    }
  });

  it('carry boughs that leave the bark, droop towards their tips and end before the board', () => {
    for (const t of trunks) {
      const boughs = boughsOf(t, seeded(3));
      expect(boughs.length).toBeGreaterThan(12);
      for (const b of boughs) {
        const root = boughAt(t, b, 0);
        const middle = boughAt(t, b, 0.5);
        const tip = boughAt(t, b, 1);
        expect(Math.hypot(root[0] - axisAt(t, t.foot + b.h), root[2] - t.z)).toBeLessThan(trunkRadius(t, b.h));
        expect(Math.hypot(tip[0] - axisAt(t, t.foot + b.h), tip[2] - t.z)).toBeGreaterThan(2);
        // The outer half falls more than the inner one.
        expect(tip[1] - middle[1]).toBeLessThan(middle[1] - root[1]);
        expect(Math.abs(tip[0])).toBeGreaterThan(clearHalf(tip[2]));
      }
      // Longest at the foot, short under the crown.
      const by = [...boughs].sort((a, b) => a.h - b.h);
      const mean = (list: typeof by): number => list.reduce((s, b) => s + b.length, 0) / list.length;
      const third = Math.floor(by.length / 3);
      if (by.length > 20) expect(mean(by.slice(0, third)), t.id).toBeGreaterThan(mean(by.slice(-third)) * 0.98);
    }
  });

  it('are reached by the sun one at a time, the nearest and the hanging sprays last', () => {
    const order = [...TREES].sort((a, b) => a.dawn - b.dawn);
    for (let i = 1; i < order.length; i++) expect(order[i]!.dawn - order[i - 1]!.dawn).toBeGreaterThan(0.025);
    expect(order[0]!.dawn).toBeGreaterThan(0);
    expect(order.at(-1)!.dawn).toBeLessThan(0.95);
    expect(order.slice(-2).every((t) => t.spray)).toBe(true);
    // Neither side wakes long before the other.
    for (const half of [order.slice(0, 7), order.slice(7)]) expect(Math.abs(half.filter((t) => t.x < 0).length - 3.5)).toBeLessThan(2);
  });
});

describe('the homes', () => {
  it('hang on the bark of a trunk, on its side towards the eye', () => {
    expect(onTrunk.length).toBeGreaterThan(3000);
    for (const h of onTrunk) {
      const t = treeOf(h);
      const x = h.x - axisAt(t, h.y);
      const from = Math.hypot(x, h.z - t.z);
      expect(Math.abs(from - trunkRadius(t, h.y - t.foot))).toBeLessThan(0.3);
      // Its back looks away from the trunk.
      expect(x * Math.cos(h.out) + (h.z - t.z) * Math.sin(h.out)).toBeGreaterThan(from * 0.98);
    }
    // Nobody is planted where no one would see it: at the back of the trunk.
    const toEye = (h: Home): number => Math.cos(h.out - Math.atan2(EYE.z - treeOf(h).z, EYE.x - treeOf(h).x));
    expect(Math.min(...onTrunk.map(toEye))).toBeGreaterThan(-0.7);
    expect(onTrunk.filter((h) => toEye(h) > -0.2).length / onTrunk.length).toBeGreaterThan(0.95);
  });

  it('or under a bough, no further out than one reaches', () => {
    expect(onBough.length).toBeGreaterThan(onTrunk.length);
    for (const h of onBough) {
      const t = treeOf(h);
      if (t.spray) continue;
      expect(Math.hypot(h.x - axisAt(t, h.y), h.z - t.z)).toBeLessThan(t.crown * 1.12 + t.trunk + 1.6);
      expect(h.y).toBeGreaterThan(FLOOR);
      expect(h.y).toBeLessThan(t.foot + t.height);
    }
  });

  it('or on wet ground, sitting on the floor', () => {
    expect(onGround.length).toBeGreaterThan(100);
    for (const h of onGround) {
      expect(h.y - FLOOR).toBeGreaterThan(0);
      expect(h.y - FLOOR).toBeLessThan(0.3);
      expect(PUDDLES.some((p) => ((h.x - p.x) / p.rx) ** 2 + ((h.z - p.z) / p.rz) ** 2 <= 1)).toBe(true);
    }
  });

  it('leave the board and what hangs beside it free, at any width of the picture', () => {
    // The board, its frame and the boxes beside it end 12 degrees from the axis.
    for (const h of homes) {
      const s = seen(h);
      expect(Math.abs(h.x)).toBeGreaterThan(clearHalf(h.z));
      if (s.distance < 165) expect(Math.abs(s.azimuth)).toBeGreaterThan(14.3);
      // Further off they are specks in the haze, and still not behind the blocks themselves.
      expect(Math.abs(s.azimuth)).toBeGreaterThan(7);
    }
  });

  it('are planted where the camera sees them', () => {
    const inside = (width: number): number => homes.filter((h) => {
      const s = seen(h);
      return Math.abs(s.azimuth) < width && s.elevation > -23 && s.elevation < 19;
    }).length / homes.length;
    expect(inside(34.3)).toBeGreaterThan(0.6);
    expect(inside(42.3)).toBeGreaterThan(0.85);
  });

  it('are woken from the crown to the foot', () => {
    for (let tree = 0; tree < TREES.length; tree++) {
      const mine = homes.filter((h) => h.tree === tree).sort((a, b) => b.y - a.y);
      expect(mine.length).toBeGreaterThan(20);
      for (let i = 1; i < mine.length; i++) expect(mine[i]!.wake).toBeGreaterThanOrEqual(mine[i - 1]!.wake);
      expect(mine[0]!.wake).toBeLessThan(0.15);
      if (!TREES[tree]!.spray) expect(mine.at(-1)!.wake).toBeGreaterThan(0.85);
    }
  });

  it('are the same every time, and others for another seed', () => {
    expect(grown()).toEqual(homes);
    expect(grown(planting, 47)).not.toEqual(homes);
  });

  it('are fewer on a small machine, and then a little larger', () => {
    const few = grown({ ...planting, density: 0.4 });
    expect(few.length / homes.length).toBeGreaterThan(0.3);
    expect(few.length / homes.length).toBeLessThan(0.52);
    const mean = (list: readonly Home[]): number => list.reduce((s, h) => s + h.size, 0) / list.length;
    expect(mean(few)).toBeGreaterThan(mean(homes) * 1.1);
    expect(mean(few)).toBeLessThan(mean(homes) * 1.4);
  });

  it('give those close to the board small rounds, so that they need not be pushed aside', () => {
    for (const h of homes) {
      expect(h.radius).toBeGreaterThanOrEqual(0.7);
      expect(h.radius).toBeLessThanOrEqual(7.5 * 1.5);
      const room = Math.abs(h.x) - clearHalf(h.z);
      if (room < 2) expect(h.radius).toBeLessThan(2.2);
    }
  });
});

describe('the finely drawn ones', () => {
  it('are taken evenly from the near trees, and nobody is lost or doubled', () => {
    const rand = seeded(46);
    const near = plant('near', planting, rand);
    const before = [...near];
    const fine: Home[] = [];
    promote(near, fine);
    expect(near.length + fine.length).toBe(before.length);
    expect(fine.length / before.length).toBeCloseTo(1 / 9, 2);
    const at = (h: Home): string => `${h.x} ${h.y} ${h.z}`;
    expect(new Set([...near, ...fine].map(at)).size).toBe(new Set(before.map(at)).size);
    // They are the ones that pass closest when the river comes by.
    for (const h of fine) expect(h.deep).toBeLessThan(near[0]!.deep);
  });

  it('have the wingspan of their neighbours', () => {
    expect(Math.abs(WINGSPAN.fine / WINGSPAN.near - 1)).toBeLessThan(0.1);
  });
});
