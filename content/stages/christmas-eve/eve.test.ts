import { describe, expect, it } from 'vitest';
import { Matrix4, Vector3 } from 'three/webgpu';
import { HOMEWARD, LIGHTS } from './air';
import { AT_MOON, AT_TREE, LANDS, LASTS, LEAVES, flightOf, greeting, inTracks, onSnow, tracksOf } from './flight';
import { AT, LAMPS, LIT, MOON, OVERCAST, SNOWFALL, STAR, SUN_UP, along, hours } from './hours';
import { lampLightOn, lampsOf } from './lamps';
import { fromHouse, fromTree, groundAt, moonlitAt, openAt, yardAt } from './land';
import { COTTAGE, EYE, FACTS, FLOOR, PARKED, TREE, farOf, fromCottage, placed, sideAt, toCottage, turnedOut } from './place';
import { shadesOf, treesOf } from './plants';
import { ELBOW, REINS, SHOULDER, between, turnArm, waving, type Way } from './poses';
import stage from './stage.json';
import { yardEdge } from './yard';

const DEG = 180 / Math.PI;
/** Half of what a 16:9 picture shows, and where the board and the pieces beside it end, in degrees. */
const PICTURE = 34.2;
const BOARD = 9.5;
const PIECES = 17.5;
/** Metres from the viewer to the board. */
const BOARD_FAR = EYE.z;

describe('the place', () => {
  it('has the tree at the left of the board, the cottage and the sleigh at its right, on a 16:9 screen as well', () => {
    const wide = Math.atan2(5, farOf(TREE)) * DEG;
    expect(sideAt(TREE) - wide).toBeGreaterThan(-PICTURE);
    expect(sideAt(TREE) + wide).toBeLessThan(-PIECES);
    expect(sideAt(COTTAGE) - 8).toBeGreaterThan(PIECES);
    expect(sideAt(COTTAGE) + 8).toBeLessThan(PICTURE + 0.5);
    expect(sideAt(PARKED)).toBeGreaterThan(BOARD + 4);
  });

  it('finds the way into the house and back', () => {
    for (const [x, y, z] of [[0, 0, 0], [6.7, 4.9, 5.6], [-11, 2, 8]] as const) {
      const [wx, wy, wz] = fromCottage(x, y, z);
      const back = toCottage({ x: wx, z: wz });
      expect(back.x).toBeCloseTo(x, 6);
      expect(back.z).toBeCloseTo(z, 6);
      expect((wy - COTTAGE.foot) / COTTAGE.size).toBeCloseTo(y, 6);
    }
    // A step along its ridge is as long in the world, but for its size.
    const [a, b, d] = [fromCottage(0, 0, 0), fromCottage(1, 0, 0), turnedOut(1, 0)];
    expect(b[0] - a[0]).toBeCloseTo(d.x * COTTAGE.size, 6);
    expect(b[2] - a[2]).toBeCloseTo(d.z * COTTAGE.size, 6);
  });

  it('lies on a slope that goes from under the viewer down to the floor of the valley', () => {
    for (let side = -60; side <= 60; side += 7.5) {
      for (const far of [12, 30, 60, 110, 200, 330]) expect(groundAt(placed(side, far))).toBeLessThan(EYE.y - 5);
      expect(Math.abs(groundAt(placed(side, 420)) - FLOOR)).toBeLessThan(1);
    }
  });

  it("keeps the scan's own ground round the house", () => {
    for (const [x, z] of [[-6, 9.6], [6, 9.6], [12.4, 3], [-12, -3]] as const) {
      expect(yardEdge(x, z)).toBeLessThan(0);
      const [wx, , wz] = fromCottage(x, 0, z);
      expect(Math.abs(groundAt({ x: wx, z: wz }) - (COTTAGE.foot + yardAt(x, z) * COTTAGE.size))).toBeLessThan(0.4);
    }
  });

  it('has every lamp over the snow, and the windows in the walls', () => {
    for (const lamp of LIGHTS) {
      if (!lamp.at) continue;
      const [x, y, z] = lamp.at;
      expect(y).toBeGreaterThan(groundAt({ x, z }) + 1);
      if (lamp.of === 'windows') expect(Math.abs(fromHouse(x, y, z))).toBeLessThan(1.6);
      else expect(fromTree(x, y, z)).toBeLessThan(0);
    }
  });

  it('throws the shadows of the moon towards the viewer', () => {
    expect(moonlitAt(placed(-6, 62))).toBeGreaterThan(0.9);
    const before = { x: TREE.x - Math.sin(FACTS.moon / DEG) * 8, z: TREE.z + Math.cos(FACTS.moon / DEG) * 8 };
    expect(moonlitAt(before)).toBeLessThan(0.4);
    expect(openAt(TREE)).toBeLessThan(0.6);
    expect(openAt(placed(-6, 62))).toBeGreaterThan(0.9);
  });
});

describe('the way of the sleigh', () => {
  const flight = flightOf();
  /** The whole team, `t` seconds after it has set out: from the back of the sleigh to the noses of the first deer. */
  const team = (t: number): readonly (readonly [number, number, number])[] => [-2, 0, 2.5, 4.3, 6, 7.6, 9].map((k) => flight.placeAt(flight.metresAt(t) + k, [0, 0, 0]));
  const times = Array.from({ length: 553 }, (_, i) => Math.min(LASTS, i * 0.05));

  it('ends where it begins, looking the same way', () => {
    expect(flight.metresAt(0)).toBe(0);
    expect(flight.metresAt(LASTS)).toBeCloseTo(flight.long, 6);
    for (const m of [0, flight.long]) {
      const [a, b] = [flight.placeAt(m - 1, [0, 0, 0]), flight.placeAt(m + 1, [0, 0, 0])];
      const mid = flight.placeAt(m, [0, 0, 0]);
      expect(Math.hypot(mid[0] - PARKED.x, mid[2] - PARKED.z)).toBeLessThan(0.02);
      expect(Math.atan2(b[0] - a[0], b[2] - a[2])).toBeCloseTo(PARKED.heading, 2);
    }
  });

  it('never comes between the viewer and the board, nor the pieces beside it', () => {
    for (const t of times)
      for (const [x, , z] of team(t)) {
        if (Math.abs(sideAt({ x, z })) < PIECES) expect(EYE.z - z).toBeGreaterThan(BOARD_FAR + 2);
        expect(farOf({ x, z })).toBeGreaterThan(20);
      }
  });

  it('goes round the house, the tree and the woods', () => {
    const trees = treesOf(1500);
    for (const t of times)
      for (const [x, y, z] of team(t)) {
        expect(fromHouse(x, y + 1, z)).toBeGreaterThan(2.5);
        expect(fromTree(x, y, z)).toBeGreaterThan(2);
        for (const wood of trees) {
          const off = Math.hypot(x - wood.x, z - wood.z);
          if (off < 6) expect(y).toBeGreaterThan(groundAt(wood) + wood.tall);
        }
      }
  });

  it('runs on the snow, and flies over it', () => {
    for (const t of times) {
      const [x, y, z] = flight.placeAt(flight.metresAt(t), [0, 0, 0]);
      const over = y - groundAt({ x, z });
      if (onSnow(t) === 1) expect(Math.abs(over)).toBeLessThan(0.06);
      else expect(over).toBeGreaterThan(-0.06);
      if (t > LEAVES + 1.2 && t < LANDS - 0.6) expect(over).toBeGreaterThan(1.5);
    }
    expect([onSnow(0), onSnow(LEAVES), onSnow(12), onSnow(LANDS), onSnow(LASTS)]).toEqual([1, 1, 0, 1, 1]);
  });

  it('sets out slowly, never jumps and never stands still in the air', () => {
    expect(flight.metresAt(0.5)).toBeLessThan(1.5);
    let before = 0;
    for (const t of times.slice(1)) {
      const now = flight.metresAt(t);
      if (t < LASTS) expect(now).toBeGreaterThan(before);
      expect((now - before) / 0.05).toBeLessThan(80);
      if (onSnow(t) === 0) expect((now - before) / 0.05).toBeGreaterThan(8);
      before = now;
    }
  });

  it('goes with the whole team into the disc of the moon', () => {
    for (const k of [-1, 0, 4, 8]) {
      const p = flight.placeAt(flight.metresAt(AT_MOON) + k, [0, 0, 0]);
      const [side, up] = [sideAt({ x: p[0], z: p[2] }) - FACTS.moon, Math.atan2(p[1] + 1 - EYE.y, farOf({ x: p[0], z: p[2] })) * DEG - MOON.up];
      // As degrees on the sky: sideways they grow shorter with the height.
      expect(Math.hypot(side * Math.cos(MOON.up / DEG), up)).toBeLessThan(MOON.wide + 0.9);
    }
  });

  it('has the viewer on its right, the side it tips to, as he greets them', () => {
    const greets = times.filter((s) => greeting(s) > 0.95);
    expect(greets.length).toBeGreaterThan(20);
    for (const t of greets) {
      const [a, b] = [flight.placeAt(flight.metresAt(t), [0, 0, 0]), flight.placeAt(flight.metresAt(t) + 2, [0, 0, 0])];
      const [wx, wz] = [b[0] - a[0], b[2] - a[2]];
      expect((EYE.x - a[0]) * wz - (EYE.z - a[2]) * wx).toBeLessThan(0);
    }
    expect(greeting(AT_TREE)).toBe(1);
    expect([greeting(AT_MOON), greeting(LANDS), greeting(AT_TREE - 2), greeting(AT_TREE + 1.6)]).toEqual([0, 0, 0, 0]);
  });

  it('passes close by the star of the tree', () => {
    const star = [TREE.x, groundAt(TREE) + TREE.high, TREE.z] as const;
    let [near, when] = [Infinity, 0];
    for (const t of times) {
      const [x, y, z] = flight.placeAt(flight.metresAt(t), [0, 0, 0]);
      const off = Math.hypot(x - star[0], y - star[1], z - star[2]);
      if (off < near) [near, when] = [off, t];
    }
    expect(near).toBeGreaterThan(4);
    expect(near).toBeLessThan(14);
    expect(Math.abs(when - AT_TREE)).toBeLessThan(0.7);
  });

  it('comes home out of the snowfall when a run begins', () => {
    const [x, y, z] = flight.placeAt(flight.metresAt(HOMEWARD), [0, 0, 0]);
    expect(farOf({ x, z })).toBeGreaterThan(120);
    expect(y).toBeGreaterThan(20);
    expect(HOMEWARD).toBeLessThan(AT_TREE);
  });

  it('leaves its tracks where it stands and runs, and nowhere else', () => {
    const tracks = tracksOf(flight);
    expect(Math.abs(inTracks(PARKED, tracks)[0])).toBeLessThan(0.1);
    // A metre to its right is a metre across.
    const right = { x: PARKED.x - Math.cos(PARKED.heading), z: PARKED.z + Math.sin(PARKED.heading) };
    expect(Math.abs(inTracks(right, tracks)[0])).toBeCloseTo(1, 1);
    expect(inTracks(placed(-20, 70), tracks)[0]).toBe(9);
  });
});

describe('the woods', () => {
  const trees = treesOf(1500);
  it('leave the house, the tree and the way in front of them free, and are the same every time', () => {
    expect(trees.length).toBe(1500);
    expect(treesOf(1500)[1499]).toEqual(trees[1499]);
    for (const t of trees) {
      expect(fromHouse(t.x, groundAt(t) + 1, t.z)).toBeGreaterThanOrEqual(9);
      expect(Math.hypot(t.x - TREE.x, t.z - TREE.z)).toBeGreaterThanOrEqual(24);
      expect(t.chance).toBeGreaterThan(0);
      expect(t.chance).toBeLessThan(1);
      // Nothing stands before the board, nor before what the level is about.
      if (farOf(t) < 100) expect(Math.abs(sideAt(t))).toBeGreaterThan(34);
    }
  });

  it('take the moonlight behind them', () => {
    const one = { ...placed(-8, 200), tall: 12, kind: 0, chance: 0.5 };
    const shade = shadesOf([one]);
    const at = (metres: number, across: number): readonly [number, number] => shade({ x: one.x - Math.sin(FACTS.moon / DEG) * metres + Math.cos(FACTS.moon / DEG) * across, z: one.z + Math.cos(FACTS.moon / DEG) * metres + Math.sin(FACTS.moon / DEG) * across });
    expect(at(6, 0)[0]).toBeLessThan(0.3);
    expect(at(6, 8)[0]).toBeGreaterThan(0.95);
    expect(at(-6, 0)[0]).toBeGreaterThan(0.95);
    expect(at(0, 0)[1]).toBeLessThan(0.7);
  });
});

describe('the lamps of the tree', () => {
  // A tree of needles: a cone, as dense inside as at its twigs.
  const corners = new Float32Array(45000 * 3);
  let a = 5;
  const rnd = (): number => (a = (a * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 45000; i++) {
    const [y, turn, out] = [rnd(), rnd() * 6.283, Math.sqrt(rnd())];
    corners.set([Math.cos(turn) * out * 0.22 * (1 - y), y, Math.sin(turn) * out * 0.22 * (1 - y)], i * 3);
  }
  const lamps = lampsOf(corners, 300);

  it('hang at the ends of its twigs, none on another', () => {
    expect(lamps.count).toBe(300);
    for (let i = 0; i < lamps.count; i++) {
      const [x, y, z] = [lamps.at[i * 3]!, lamps.at[i * 3 + 1]!, lamps.at[i * 3 + 2]!];
      expect(Math.hypot(x, z)).toBeGreaterThan(0.6 * 0.22 * (1 - y));
      for (let k = i + 1; k < lamps.count; k++) expect(Math.hypot(lamps.at[k * 3]! - x, lamps.at[k * 3 + 1]! - y, lamps.at[k * 3 + 2]! - z)).toBeGreaterThan(0.018);
    }
  });

  it('are golden for the most part, and of three other colours', () => {
    const of = [0, 0, 0, 0];
    for (const g of lamps.group) of[g]!++;
    expect(of[0]! / lamps.count).toBeGreaterThan(0.55);
    for (const n of of) expect(n).toBeGreaterThan(8);
  });

  it('light the needles round them, each in its colour, and none far away', () => {
    const [x, y, z] = [lamps.at[0]!, lamps.at[1]!, lamps.at[2]!];
    const only = { count: 1, at: Float32Array.of(x, y, z), group: Uint8Array.of(2) };
    const light = lampLightOn(Float32Array.of(x, y, z, x + 0.0135, y, z, x + 0.2, y, z), only);
    expect(light[2]).toBeGreaterThan(190);
    expect(light[6]).toBeGreaterThan(90);
    expect(light[6]).toBeLessThan(light[2]!);
    expect([light[0], light[1], light[3], light[10]]).toEqual([0, 0, 0, 0]);
  });
});

describe("Santa's arms", () => {
  /** Where a hand hangs in the file, roughly. */
  const HAND: Way = [0.6, 0.98, 0.06];
  const long = (p: Way, q: Way): number => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  const pose = (arm: Parameters<typeof turnArm>[0], side: 1 | -1): { readonly hand: Vector3; readonly elbow: Vector3 } => {
    const [upper, fore] = [new Matrix4(), new Matrix4()];
    const hand = turnArm(arm, side, HAND, upper, fore);
    return { hand, elbow: new Vector3(ELBOW[0] * side, ELBOW[1], ELBOW[2]).applyMatrix4(upper) };
  };

  it('keep their length however they are held', () => {
    for (const arm of [REINS, waving(-1), waving(1), between(REINS, waving(0), 0.5)])
      for (const side of [1, -1] as const) {
        const { hand, elbow } = pose(arm, side);
        expect(elbow.distanceTo(new Vector3(SHOULDER[0] * side, SHOULDER[1], SHOULDER[2]))).toBeCloseTo(long(SHOULDER, ELBOW), 5);
        expect(hand.distanceTo(elbow)).toBeCloseTo(long(ELBOW, HAND), 5);
      }
  });

  it('hold the reins before him, one the mirror image of the other', () => {
    const [left, right] = [pose(REINS, 1).hand, pose(REINS, -1).hand];
    expect(left.x).toBeCloseTo(-right.x, 5);
    expect(left.y).toBeCloseTo(right.y, 5);
    expect(left.z).toBeGreaterThan(0.25);
    expect(left.x).toBeGreaterThan(0);
    expect(left.x).toBeLessThan(0.32);
  });

  it('wave beside his head', () => {
    const [out, home] = [pose(waving(1), -1).hand, pose(waving(-1), -1).hand];
    for (const hand of [out, home]) expect(hand.y).toBeGreaterThan(SHOULDER[1] + 0.2);
    expect(out.x).toBeLessThan(home.x - 0.08);
  });
});

describe('the hours of the night', () => {
  it('begin in a dense snowfall, which grows light and never quite stops', () => {
    expect(along(SNOWFALL, 0)).toBe(1);
    expect(along(OVERCAST, 0)).toBe(1);
    expect(along(OVERCAST, AT[1])).toBeLessThan(0.16);
    for (let d = 0; d <= 1; d += 0.02) {
      expect(along(SNOWFALL, d)).toBeGreaterThan(0.3);
      expect(along(SNOWFALL, d)).toBeLessThanOrEqual(1);
    }
  });

  it('light the tree from below, lamp by lamp, and the star when all of them burn', () => {
    let before = 0;
    for (let d = 0; d <= 1; d += 0.01) {
      const lit = along(LIT, d);
      expect(lit).toBeGreaterThanOrEqual(before);
      before = lit;
      if (along(STAR, d) > 0.05) expect(lit).toBeGreaterThan(0.95);
      expect(along(LAMPS, d)).toBeGreaterThan(0.8);
    }
    expect([along(LIT, 1), along(STAR, 1)]).toEqual([1, 1]);
  });

  it('have the moon until noon, when the sun reaches the summits but never the valley', () => {
    const h = hours();
    h.set(AT[1]);
    expect(h.color.sun.value.x).toBe(0);
    const moon = h.color.moon.value.y;
    h.set(0);
    expect(h.color.moon.value.y).toBeLessThan(moon * 0.1);
    h.set(1);
    expect(h.color.sun.value.x).toBeGreaterThan(1.5);
    expect(along(SUN_UP, 1)).toBeGreaterThan(0.5);
    expect(along(SUN_UP, 1)).toBeLessThan(2);
    expect(MOON.up).toBeGreaterThan(10);
  });
});

describe('the manifest', () => {
  it('has the layers in the order they are drawn', () => {
    expect(stage.environment.layers.map((l) => l.id)).toEqual(['sky', 'range', 'snow', 'woods', 'cottage', 'tree', 'team', 'snowfall']);
  });
});
