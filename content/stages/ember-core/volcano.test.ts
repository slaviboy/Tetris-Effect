import { Vector4 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { GRAVITY, HEARTH, HEIGHT, NOTES, OPEN, RATE, lift, lifted, send, tornAt, touch, type Volcano } from './air';
import { AT, CLOUDS, FIRE_BY, SUN_UP, along } from './hours';
import living from './living.json';
import { AS_IS, CAMERA, EYE_HIGH, GROUND, LAVA, SUN, VENTS, VIEW, drawnAt, inWorld, onSite, trulyAt, turned } from './place';

/** Degrees to the right of straight ahead, and over the horizon, as the game's camera sees a place of the world. */
function seen(p: readonly [number, number, number]): readonly [side: number, up: number] {
  const [x, y, z] = p.map((v, i) => v - CAMERA[i]!) as [number, number, number];
  return [(Math.atan2(x, -z) * 180) / Math.PI, (Math.atan2(y, Math.hypot(x, z)) * 180) / Math.PI];
}

describe('the valley in the world', () => {
  it('has the viewer at the camera', () => {
    inWorld(VIEW.x, EYE_HIGH, VIEW.z).forEach((v, i) => expect(v).toBeCloseTo(CAMERA[i]!, 9));
  });

  it('looks the way the viewer looks', () => {
    const b = (VIEW.bearing * Math.PI) / 180;
    const [side, up] = seen(inWorld(VIEW.x + 100 * Math.sin(b), EYE_HIGH, VIEW.z - 100 * Math.cos(b)));
    expect(side).toBeCloseTo(0, 6);
    expect(up).toBeCloseTo(0, 6);
    // A quarter turn to the right on the site is a quarter turn to the right in the world.
    expect(seen(inWorld(VIEW.x + 100 * Math.cos(b), EYE_HIGH, VIEW.z + 100 * Math.sin(b)))[0]).toBeCloseTo(90, 6);
  });

  it('goes there and back', () => {
    const places: readonly (readonly [number, number, number])[] = [[0, 0, 0], [127, 35, 66], [-140, 3, 90]];
    for (const p of places) onSite(...inWorld(...p)).forEach((v, i) => expect(v).toBeCloseTo(p[i]!, 9));
    const [x, z] = turned(3, 4);
    expect(Math.hypot(x, z)).toBeCloseTo(5, 9);
  });

  it('has its fountains beside the board and on every screen', () => {
    for (const [i, v] of VENTS.entries()) {
      const [side] = seen(inWorld(v.x, v.y, v.z));
      // The board is a good nine degrees wide to each side; a screen of 16:9 shows 34.
      expect(side).toBeLessThan(-14);
      expect(side).toBeGreaterThan(-32);
      // As high as they get in a QUAD they stay in the picture, which ends some 19 degrees over the horizon.
      expect(seen(inWorld(v.x, v.y + HEIGHT[i]! * 2, v.z))[1]).toBeLessThan(19);
    }
    expect(seen([...HEARTH])[0]).toBeLessThan(-14);
  });

  it('has its lava inside the pictures of its ground', () => {
    expect(LAVA.x0).toBeGreaterThan(GROUND.x0);
    expect(LAVA.z0).toBeGreaterThan(GROUND.z0);
    expect(LAVA.x0 + LAVA.wide).toBeLessThan(GROUND.x0 + GROUND.size);
    expect(LAVA.z0 + LAVA.high).toBeLessThan(GROUND.z0 + GROUND.size);
    // Squares, or its threads would be drawn out.
    expect(LAVA.wide / 3072).toBeCloseTo(LAVA.high / 2304, 9);
  });

  it('draws the furthest hills nearer, in front of the stars, and knows how far away they are', () => {
    let before = 0;
    for (let d = 1; d < 12_000; d *= 1.07) {
      const drawn = drawnAt(d);
      expect(drawn).toBeGreaterThan(before);
      expect(drawn).toBeLessThanOrEqual(d);
      expect(drawn).toBeLessThan(1600);
      expect(trulyAt(drawn) / d).toBeCloseTo(1, 6);
      before = drawn;
    }
    // Everything the pictures cover stands where it is.
    for (const x of [GROUND.x0, GROUND.x0 + GROUND.size]) for (const z of [GROUND.z0, GROUND.z0 + GROUND.size]) expect(Math.hypot(x - VIEW.x, z - VIEW.z)).toBeLessThan(AS_IS);
  });
});

describe('the hours of the volcano', () => {
  it('run from night to morning', () => {
    expect(AT[0]).toBe(0);
    expect(AT.at(-1)).toBe(1);
    for (let i = 1; i < AT.length; i++) expect(AT[i]!).toBeGreaterThan(AT[i - 1]!);
    expect(along(SUN_UP, 0)).toBeLessThan(-10);
    expect(along(SUN_UP, 1)).toBeGreaterThan(10);
    expect(Math.abs(SUN)).toBeGreaterThan(60);
  });

  it('take the strength of what glows, but never all of it', () => {
    let before = 1;
    for (let day = 0; day <= 1; day += 0.05) {
      const by = along(FIRE_BY, day);
      expect(by).toBeLessThanOrEqual(before);
      before = by;
    }
    expect(along(FIRE_BY, 0)).toBe(1);
    expect(along(FIRE_BY, 1)).toBeGreaterThan(0.4);
    expect(along(CLOUDS, 1)).toBeLessThan(along(CLOUDS, 0));
  });
});

describe('the fountains', () => {
  it('leap at once and sink slowly', () => {
    expect(lifted(-0.1, 1)).toBe(0);
    expect(lifted(0, 1)).toBe(0);
    expect(lifted(0.14, 1)).toBeCloseTo(1, 6);
    expect(lifted(1.14, 1)).toBeCloseTo(Math.exp(-1), 6);
    expect(lifted(6, 1)).toBeLessThan(0.01);
  });

  it('remember their height for longer than anything they throw is in the air', () => {
    const highest = Math.max(...HEIGHT) * 3 + 34;
    const up = Math.sqrt(2 * GRAVITY * highest);
    expect(NOTES / RATE).toBeGreaterThan((2 * up) / GRAVITY);
  });

  it('forget their oldest leap when many come at once', () => {
    const g = { lifts: [] } as unknown as Volcano;
    for (let i = 0; i < 9; i++) lift(g, i, 1);
    expect(g.lifts.length).toBeLessThanOrEqual(5);
    expect(g.lifts.at(-1)!.power).toBe(8);
  });

  it('become a curtain for some seconds when the fissure tears', () => {
    expect(tornAt(-1)).toBe(0);
    expect(tornAt(0)).toBe(0);
    expect(tornAt(1)).toBe(1);
    expect(tornAt(OPEN)).toBe(0);
    expect(tornAt(Infinity)).toBe(0);
    let before = 1;
    for (let age = 2; age < OPEN; age += 0.1) {
      expect(tornAt(age)).toBeLessThanOrEqual(before);
      before = tornAt(age);
    }
  });
});

describe('what runs down the channels', () => {
  const some = (n: number): Vector4[] => Array.from({ length: n }, () => new Vector4());

  it('takes turns: the newest surge replaces the oldest', () => {
    const g = { time: { value: 7 }, surges: some(4), nextSurge: 3 } as unknown as Volcano;
    send(g, 0.9, 3, 0.4);
    expect(g.surges[3]!.toArray()).toEqual([7, 0.9, 3, 0.4]);
    expect(g.nextSurge).toBe(0);
  });

  it('and so do the rings round what has landed', () => {
    const g = { time: { value: 2 }, rings: some(5), nextRing: 0 } as unknown as Volcano;
    for (let i = 0; i < 6; i++) touch(g, i, -26, 0.5);
    expect(g.rings[0]!.toArray()).toEqual([5, -26, 2, 0.5]);
    expect(g.nextRing).toBe(1);
  });

  it('is called by the music in words the land knows', () => {
    // `wave` would be the wave of the whole world, and never reach a layer.
    const calls = living.events.filter((e) => e.layer === 'land').map((e) => e.action);
    expect(calls).toHaveLength(living.events.length);
    expect(new Set(calls)).toEqual(new Set(['burst', 'pass']));
  });
});
