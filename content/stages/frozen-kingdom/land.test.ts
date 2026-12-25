import { describe, expect, it } from 'vitest';
import { BREAKUP, NEAR_SUN, quadAt } from './air';
import { AT, AURORA, MIST, SUN_UP, along, hours } from './hours';
import { BERG, FRONT, SCAN, bergAt, groundAt, placeOf } from './land';
import { EYE, FACTS, ICE } from './place';
import stage from './stage.json';

const DEG = 180 / Math.PI;
/** What the widest usual picture (21:9) shows to each side, and where the board ends, in degrees. */
const PICTURE = 42;
const BOARD = 9.5;

const azimuthOf = (x: number, z: number): number => Math.atan2(x - EYE.x, EYE.z - z) * DEG;

/** From where to where a piece of the front is seen, in degrees, by the two ends of its face. */
function seenAs(piece: (typeof FRONT)[number]): { from: number; to: number } {
  const at = placeOf(piece);
  const end = (side: number): number => {
    const [x, z] = [side * (SCAN.wide / 2) * piece.scale, SCAN.face * piece.scale];
    return azimuthOf(at.x + x * Math.cos(at.yaw) + z * Math.sin(at.yaw), at.z - x * Math.sin(at.yaw) + z * Math.cos(at.yaw));
  };
  return { from: end(-1), to: end(1) };
}

describe('the frozen lake', () => {
  it('lies where the survey has the ice of the glacier', () => {
    expect(EYE.y - ICE).toBeCloseTo(FACTS.eye - FACTS.water!, 6);
    expect(groundAt()).toBe(ICE);
  });
});

describe('the front of the glacier', () => {
  it('closes the gorge from one side of the picture to the other', () => {
    const pieces = FRONT.map(seenAs);
    for (let a = -PICTURE; a <= PICTURE; a += 0.5) expect(pieces.some((p) => a >= p.from && a <= p.to), `${a} degrees`).toBe(true);
  });

  it('closes it as well with the four pieces of the low preset', () => {
    const pieces = FRONT.slice(0, 4).map(seenAs);
    for (let a = -PICTURE; a <= PICTURE; a += 0.5) expect(pieces.some((p) => a >= p.from && a <= p.to), `${a} degrees`).toBe(true);
  });

  it('has every piece with its face towards the viewer, where it is said to stand', () => {
    for (const piece of FRONT) {
      const at = placeOf(piece);
      const [nx, nz] = [Math.sin(at.yaw), Math.cos(at.yaw)];
      const [x, z] = [at.x + nx * SCAN.face * piece.scale, at.z + nz * SCAN.face * piece.scale];
      expect(azimuthOf(x, z)).toBeCloseTo(piece.azimuth, 5);
      expect(Math.hypot(x - EYE.x, z - EYE.z)).toBeCloseTo(piece.far, 5);
      expect((nx * (EYE.x - x) + nz * (EYE.z - z)) / piece.far).toBeGreaterThan(Math.cos(30 / DEG));
    }
  });

  it('stands low behind the board and higher under the great wall', () => {
    const high = (piece: (typeof FRONT)[number]): number => Math.atan2(SCAN.high * piece.scale, piece.far) * DEG;
    for (const piece of FRONT) expect(high(piece)).toBeLessThan(10);
    expect(high(FRONT[0]!)).toBeGreaterThan(high(FRONT[3]!) * 1.5);
  });
});

describe('the iceberg', () => {
  it('is seen beside the board, and before the front', () => {
    const at = bergAt();
    const a = azimuthOf(at.x, at.z);
    const half = Math.atan2(BERG.half, BERG.far) * DEG;
    expect(a - half).toBeGreaterThan(BOARD + 5);
    expect(a).toBeLessThan(34);
    expect(BERG.far + BERG.half).toBeLessThan(Math.min(...FRONT.map((p) => p.far)));
  });
});

describe('the bears', () => {
  const bears = stage.environment.layers.find((l) => l.id === 'bears')! as unknown as {
    params: { instances: { position: number[]; scale: number; snapToGround: boolean; walk: { to: number[]; via: number[][]; closed: boolean; speed: number; phase: number } }[] };
  };
  const ways = bears.params.instances.map((b) => [b.position, ...b.walk.via, b.walk.to]);

  it('walk a round on the ice, beside the board and not under it', () => {
    for (const bear of bears.params.instances) {
      expect(bear.snapToGround).toBe(true);
      expect(bear.walk.closed).toBe(true);
    }
    for (const way of ways)
      for (const [x, , z] of way) {
        expect(azimuthOf(x!, z!)).toBeLessThan(-BOARD - 4);
        // Not so near that one is seen from above, nor so far that nobody finds it.
        expect(Math.hypot(x! - EYE.x, z! - EYE.z)).toBeGreaterThan(45);
        expect(Math.hypot(x! - EYE.x, z! - EYE.z)).toBeLessThan(130);
      }
  });

  it('walk no faster than their short steps cover', () => {
    // The clip covers 44.8 units of the model a second (`inspect-world.ts --strides`): more than twice as fast, and the legs race.
    for (const bear of bears.params.instances) expect(bear.walk.speed / (44.8 * bear.scale)).toBeLessThan(2.3);
    expect(new Set(bears.params.instances.map((bear) => bear.walk.speed)).size).toBe(1);
  });

  it('are a mother and her cub, which follows a few steps behind', () => {
    const [mother, cub] = bears.params.instances;
    expect(cub!.scale).toBeLessThan(mother!.scale * 0.7);
    expect(mother!.walk.phase - cub!.walk.phase).toBeGreaterThan(0.01);
    expect(mother!.walk.phase - cub!.walk.phase).toBeLessThan(0.05);
  });
});

describe('the hours', () => {
  it('bring the sun up and never down, from the polar night to a low sun', () => {
    let before = -99;
    for (let d = 0; d <= 1.0001; d += 0.02) {
      const up = along(SUN_UP, d);
      expect(up).toBeGreaterThanOrEqual(before);
      before = up;
    }
    expect(along(SUN_UP, 0)).toBeLessThan(-10);
    expect(before).toBeGreaterThan(NEAR_SUN + 3);
    expect(before).toBeLessThan(20);
  });

  it('have the aurora by night, and none of it once the sun is up', () => {
    expect(along(AURORA, 0)).toBe(1);
    for (let d = 0; d <= 1.0001; d += 0.02) if (along(SUN_UP, d) > -1.4) expect(along(AURORA, d)).toBe(0);
  });

  it('have their mist in the first sun', () => {
    expect(along(MIST, 0.5)).toBeGreaterThan(along(MIST, 0));
    expect(along(MIST, 0.5)).toBeGreaterThan(along(MIST, 1));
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

describe('a QUAD', () => {
  it('breaks the aurora up and is over after ten seconds', () => {
    expect(quadAt(0)).toEqual({ breakup: 0, run: 0, at: 0 });
    expect(quadAt(BREAKUP.seconds + 0.1)).toEqual({ breakup: 0, run: 0, at: 0 });
    expect(quadAt(Infinity)).toEqual({ breakup: 0, run: 0, at: 0 });
    expect(quadAt(2).breakup).toBe(1);
  });

  it('sends its light through the ice to both sides, and past the ends of the front before it is gone', () => {
    let before = -1;
    let reached = 0;
    for (let t = 0.05; t < BREAKUP.seconds; t += 0.05) {
      const { run, at, breakup } = quadAt(t);
      expect(at).toBeGreaterThan(before);
      for (const v of [run, breakup]) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
      if (run > 0.3) reached = at;
      before = at;
    }
    // The picture is about 420 m wide to each side where the front stands under the great wall.
    expect(reached).toBeGreaterThan(420);
  });
});
