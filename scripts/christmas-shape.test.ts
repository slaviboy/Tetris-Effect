import { describe, expect, it } from 'vitest';
import * as arms from '../content/stages/christmas-eve/poses.ts';
import * as level from '../content/stages/christmas-eve/yard.ts';
import grid from '../content/stages/christmas-eve/cottage-ground.json';
import type { Soup } from './cherry-shape.ts';
import { ELBOW, HIPS, HOUSE, SHOULDER, WALLS, YARD, armOf, cottageOf, isLumpyTree, roofAt, seated, toHouse, yardEdge, yardGround } from './christmas-shape.ts';

/** Triangles a tenth of a metre large, one at each of the places. */
function bits(...places: (readonly [number, number, number])[]): Soup {
  const position = places.flatMap(([x, y, z]) => [x, y, z, x + 0.1, y, z, x, y, z + 0.1]);
  return { position: Float32Array.from(position), normal: Float32Array.from(position.map((_, i) => (i % 3 === 1 ? 1 : 0))), uv: new Float32Array((position.length / 3) * 2), index: Uint32Array.from({ length: places.length * 3 }, (_, i) => i), picture: new Uint8Array(places.length) };
}

describe('the cottage', () => {
  it('is turned so that its ridge lies along x', () => {
    const along = [Math.cos(HOUSE.turn), Math.sin(HOUSE.turn)] as const;
    const soup = bits([HOUSE.x, 4, HOUSE.z], [HOUSE.x + along[0] * 5, 4, HOUSE.z + along[1] * 5]);
    soup.normal.set([along[0], 0, along[1]], 0);
    toHouse(soup);
    const [a, b] = [Array.from(soup.position.subarray(0, 3)), Array.from(soup.position.subarray(9, 12))];
    expect(a).toEqual([0, 4, 0].map((v) => expect.closeTo(v, 5)));
    expect(b).toEqual([5, 4, 0].map((v) => expect.closeTo(v, 5)));
    expect(Array.from(soup.normal.subarray(0, 3))).toEqual([1, 0, 0].map((v) => expect.closeTo(v, 5)));
  });

  it('keeps its yard, without the rest of the hill and without the lumps of a little tree', () => {
    const soup = bits([0, 5, 0], [0, 1, 9], [0, 1, 14], [20, 1, 0], [-8, 6, 8.5], [-8, 1, 8.5], [YARD.x1 - 0.3, 0, YARD.z1 - 0.3]);
    expect(cottageOf(soup)).toEqual([0, 1, 5]);
    // On its roof the snow stays where it is.
    expect(isLumpyTree(-8, roofAt(6.4) + 0.2, 6.4)).toBe(false);
    expect(isLumpyTree(-8, roofAt(6.4) + 0.9, 6.4)).toBe(true);
  });

  it('has the same edge in the level as in the tool that cut it out', () => {
    for (let x = -16; x <= 16; x += 1.3) for (let z = -12; z <= 14; z += 1.1) expect(level.yardEdge(x, z)).toBeCloseTo(yardEdge(x, z), 6);
  });
});

describe('the ground round it', () => {
  it('is what the scan saw outside the walls, and goes on evenly under the house and beyond the yard', () => {
    const points: number[] = [];
    for (let x = -12.5; x <= 13; x += 0.25) for (let z = -8.3; z <= 10.5; z += 0.25) points.push(x, x > WALLS.x0 && x < WALLS.x1 && z > WALLS.z0 && z < WALLS.z1 ? 6 : 0.1 * x, z);
    const g = yardGround(Float32Array.from(points), { x0: -16, x1: 17, z0: -12, z1: 14 });
    const at = (x: number, z: number): number => g.high[Math.round((z - g.z0) / g.step) * g.nx + Math.round((x - g.x0) / g.step)]!;
    for (const [x, z] of [[-12, 0], [12, 4], [2, 9]] as const) expect(Math.abs(at(x, z) - x * 0.1)).toBeLessThan(0.3);
    // Nothing of the roof has come into it.
    expect(at(0, 0)).toBeGreaterThan(-0.8);
    expect(at(0, 0)).toBeLessThan(0.8);
    expect(Math.abs(at(17, 2))).toBeLessThan(1.6);
  });

  it('lies in a file that covers the whole yard, in centimetres', () => {
    expect(grid.high.length).toBe(grid.nx * grid.nz);
    expect(grid.x0).toBeLessThan(YARD.x0 - 1);
    expect(grid.x0 + (grid.nx - 1) * grid.step).toBeGreaterThan(YARD.x1 + 1);
    expect(grid.z0).toBeLessThan(YARD.z0 - 1);
    expect(grid.z0 + (grid.nz - 1) * grid.step).toBeGreaterThan(YARD.z1 + 1);
    for (const h of grid.high) expect(Math.abs(h)).toBeLessThan(700);
  });
});

describe('Santa Claus', () => {
  it('sits: his hips stay, his thighs go forward, his shins hang down', () => {
    // A point a centimetre down the middle of a leg, a shoulder, and the front of a boot.
    const leg = Array.from({ length: 99 }, (_, i) => [0.1, HIPS - i * 0.01, 0] as const);
    const position = Float32Array.from([...leg.flat(), 0.24, 1.4, 0, 0.1, 0.05, 0.2]);
    const normal = Float32Array.from({ length: position.length }, (_, i) => (i % 3 === 2 ? 1 : 0));
    const before = position.slice();
    seated(position, normal);
    const at = (i: number): readonly [number, number, number] => [position[i * 3]!, position[i * 3 + 1]!, position[i * 3 + 2]!];
    expect(at(0)).toEqual([0.1, HIPS, 0].map((v) => expect.closeTo(v, 5)));
    expect(at(99)).toEqual(Array.from(before.subarray(297, 300)));
    const [knee, foot] = [at(50), at(98)];
    expect(knee[2]).toBeGreaterThan(0.35);
    expect(knee[1]).toBeGreaterThan(HIPS - 0.25);
    expect(foot[2] - knee[2]).toBeLessThan(0.2);
    expect(knee[1] - foot[1]).toBeGreaterThan(0.35);
    // Nothing of him grows longer, and his boot still points ahead.
    for (let i = 1; i < 99; i++) expect(Math.hypot(at(i)[1] - at(i - 1)[1], at(i)[2] - at(i - 1)[2])).toBeCloseTo(0.01, 3);
    expect(at(100)[2] - foot[2]).toBeGreaterThan(0.15);
    for (let i = 0; i < normal.length; i += 3) expect(Math.hypot(normal[i]!, normal[i + 1]!, normal[i + 2]!)).toBeCloseTo(1, 5);
  });

  it('has arms that move from the shoulder and from the elbow, and a body that does not', () => {
    expect(armOf(0, 1.3, 0.1)[0]).toBeCloseTo(0, 6);
    expect(armOf(0.1, 0.9, 0)[0]).toBeCloseTo(0, 6);
    const middle = SHOULDER.map((v, i) => (v + ELBOW[i]!) / 2) as [number, number, number];
    const hand = ELBOW.map((v, i) => v + (v - SHOULDER[i]!) * 0.9) as [number, number, number];
    expect(armOf(...middle)[0]).toBeGreaterThan(0.9);
    expect(armOf(...middle)[1]).toBeLessThan(0.05);
    expect(armOf(...hand)).toEqual([1, 1]);
    expect(armOf(-hand[0], hand[1], hand[2])).toEqual([-1, 1]);
  });

  it('has his joints in the level where the tool has put them', () => {
    expect(arms.SHOULDER).toEqual(SHOULDER);
    expect(arms.ELBOW).toEqual(ELBOW);
  });
});
