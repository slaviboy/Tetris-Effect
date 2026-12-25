import { describe, expect, it } from 'vitest';
import { SWEEP, sweepAt } from './air';
import { AT, MIST, SCARF, SUN_UP, along, hours } from './hours';
import { BANK, POINT, TONGUE, ashore, banksAlong, groundAt, inside, overLake, spruces, tufts } from './land';
import { EYE, FACTS, LAKE } from './place';
import stage from './stage.json';
import trees from './textures/relief-trees.json';
import { drawnAt, treesOf } from './woods';

const ROUND = 2 * 6_371_000 * 1.15;

describe('the lake', () => {
  it('lies where the survey has it, and is open under the board', () => {
    expect(EYE.y - LAKE).toBeCloseTo(FACTS.eye - FACTS.water!, 6);
    for (let z = 20; z > -400; z -= 12) for (const x of [-40, -20, 0, 20, 40]) expect(overLake(x, z)).toBeLessThan(-3);
  });

  it('gets shallow towards its shores', () => {
    // From open water straight onto the stony front of the point.
    let before = -99;
    for (let z = -20; z > -56; z -= 4) {
      const h = overLake(93, z);
      expect(h).toBeGreaterThan(before - 1.2);
      before = h;
    }
    expect(before).toBeGreaterThan(1);
  });
});

describe('the near land', () => {
  it('knows its inside from its outside', () => {
    expect(inside(120, -80, POINT)).toBeGreaterThan(15);
    expect(inside(0, -80, POINT)).toBeLessThan(-50);
    expect(inside(-170, -128, TONGUE)).toBeGreaterThan(10);
  });

  it('has the scanned stones at the water: their water line lies on its edge', () => {
    const banks = [...banksAlong(POINT, 1, 6, 1.35, 3), ...banksAlong(TONGUE, 2, 6, 1.5, 8)];
    expect(banks.length).toBeGreaterThan(6);
    for (const b of banks) {
      const [x, z] = [b.x + Math.sin(b.yaw) * BANK.water * b.scale, b.z + Math.cos(b.yaw) * BANK.water * b.scale];
      expect(Math.abs(ashore(x, z))).toBeLessThan(4);
      // And its front looks away from the land.
      expect(ashore(b.x + Math.sin(b.yaw) * 12, b.z + Math.cos(b.yaw) * 12)).toBeLessThan(0);
    }
  });

  it('bears its spruces and its grass on dry ground', () => {
    for (const t of spruces()) expect(overLake(t.x, t.z), `${t.x}, ${t.z}`).toBeGreaterThan(0.8);
    const grass = tufts(3000);
    expect(grass.length).toBeGreaterThan(1500);
    for (const t of grass) expect(overLake(t.x, t.z)).toBeGreaterThan(0.6);
  });

  it('has does that walk on it, never in the lake', () => {
    const does = stage.environment.layers.find((l) => l.id === 'does')! as unknown as { params: { instances: { position: number[]; snapToGround: boolean; walk: { to: number[]; via: number[][]; closed: boolean } }[] } };
    for (const doe of does.params.instances) {
      expect(doe.snapToGround).toBe(true);
      expect(doe.walk.closed).toBe(true);
      const way = [doe.position, ...doe.walk.via, doe.walk.to, doe.position];
      for (let i = 1; i < way.length; i++)
        for (let t = 0; t <= 1; t += 0.1) {
          const [x, z] = [way[i - 1]![0]! + (way[i]![0]! - way[i - 1]![0]!) * t, way[i - 1]![2]! + (way[i]![2]! - way[i - 1]![2]!) * t];
          expect(ashore(x, z), `${x}, ${z}`).toBeGreaterThan(4);
          expect(groundAt(x, z)).toBeLessThan(LAKE + 7);
          // Round the trees, not through them.
          for (const t of spruces()) expect(Math.hypot(t.x - x, t.z - z), `${x}, ${z}`).toBeGreaterThan(1.5 + t.tall * 0.12);
        }
    }
  });
});

describe('the trees on the slopes', () => {
  const list = treesOf(trees, 12_000);

  it('are seen where they stand, however near they are drawn', () => {
    expect(list.length).toBeGreaterThan(11_000);
    list.slice(0, 4000).forEach(({ place }, i) => {
      const row = trees[i]! as number[];
      const [far, high] = place.data!;
      expect(Math.atan2(place.x - EYE.x, EYE.z - place.z)).toBeCloseTo(Math.atan2(row[0]!, -row[2]!), 6);
      const near = Math.hypot(place.x - EYE.x, place.z - EYE.z);
      expect((place.y - EYE.y) / near).toBeCloseTo(row[1]! / far, 6);
      expect(near).toBeLessThan(1500);
      // And they know how high they really stand: over the lake, below the last trees of the range.
      expect(high).toBeGreaterThan(FACTS.water! - 2);
      expect(high).toBeLessThan(3000 + (far * far) / ROUND);
    });
  });

  it('keep their order from near to far', () => {
    for (let d = 100; d < 4000; d += 50) expect(drawnAt(d + 50)).toBeGreaterThan(drawnAt(d));
  });

  it('are thinned out evenly when fewer are wanted', () => {
    const few = treesOf(trees, 3000);
    expect(few.length).toBeGreaterThan(2900);
    expect(few.length).toBeLessThan(3100);
    const mean = (l: typeof few): number => l.reduce((s, t) => s + t.place.data![0], 0) / l.length;
    expect(Math.abs(mean(few) / mean(list) - 1)).toBeLessThan(0.03);
  });
});

describe('the hours', () => {
  it('bring the sun up and never down, from deep night to a low morning sun', () => {
    let before = -99;
    for (let d = 0; d <= 1.0001; d += 0.02) {
      const up = along(SUN_UP, d);
      expect(up).toBeGreaterThanOrEqual(before);
      before = up;
    }
    expect(along(SUN_UP, 0)).toBeLessThan(-10);
    expect(before).toBeGreaterThan(12);
    expect(before).toBeLessThan(30);
  });

  it('have their mist in the first light, and next to none by day', () => {
    expect(along(MIST, 0.5)).toBeGreaterThan(along(MIST, 0));
    expect(along(MIST, 1)).toBeLessThan(0.2);
    expect(along(SCARF, 1)).toBe(0);
  });

  it('have no moonlight by day and no sunlight by night', () => {
    const light = hours();
    light.set(0);
    expect(light.color.sun.value.length()).toBe(0);
    expect(light.color.moon.value.length()).toBeGreaterThan(0.2);
    light.set(1);
    expect(light.color.moon.value.length()).toBe(0);
    expect(light.color.sun.value.x).toBeGreaterThan(1);
    expect(AT).toHaveLength(5);
  });
});

describe('the light of a QUAD', () => {
  it('goes along the range from left to right, and is gone afterwards', () => {
    expect(sweepAt(0).strength).toBe(0);
    expect(sweepAt(SWEEP.seconds + 0.1).strength).toBe(0);
    let before = -999;
    for (let t = 0.1; t < SWEEP.seconds; t += 0.2) {
      const { strength, azimuth } = sweepAt(t);
      expect(azimuth).toBeGreaterThan(before);
      expect(strength).toBeGreaterThanOrEqual(0);
      expect(strength).toBeLessThanOrEqual(1);
      before = azimuth;
    }
    expect(sweepAt(SWEEP.seconds / 2).strength).toBe(1);
  });
});
