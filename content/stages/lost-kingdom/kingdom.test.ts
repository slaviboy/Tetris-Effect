import { describe, expect, it } from 'vitest';
import { Quaternion, Vector3 } from 'three/webgpu';
import { jadeAwakening } from './effects';
import { Way, aimed, drift, heldOn } from './flight';
import { HOURS, MENU_HOUR, NightClock, POLE, Palette, clamp01, colorOf, hourAt, moonAt, skyDirection, skyTurned, sunAt, sunShares, venusAt } from './hours';
import living from './living.json';
import { BEARING, BOARD_AHEAD, EARTH, EYE_HIGH, GATE, JAGUAR, MOON_PATH, NIGHT, POOL, SHORE, STELA, SUNS, TEMPLE, WALL, WATER_Y, sideOf } from './place';
import { CALM, Eased, Rest, STRETCH, WASH, type Doing } from './rest';
import { starColor, starsOf } from './sky';
import stage from './stage.json';
import stars from './stars.json';
import { Swell, TOUCHES, Touches, type Touch } from './swell';
import { CELL, LONGEST_STEP, RUBS, SPEED, STEP } from './waves';
import { DRINKS, FISHES, MEADOWS, batWay, beats, butterflyAt, drinkingWay, kingfisherAt, quetzalWay } from './ways';

const RAD = Math.PI / 180;
/** Degrees to the right of straight ahead, and above the horizon, of a place of the site (metres). */
const looks = (x: number, y: number, z: number): readonly [side: number, up: number] => [Math.atan2(x, z) / RAD, Math.atan2(y - EYE_HIGH, Math.hypot(x, z)) / RAD];
/** The board reaches so many degrees to each side, with the pieces beside it so many; the edges of a 16:9 and of a 21:9 picture are so many degrees off, the upper edge so many degrees up. */
const [BOARD, PIECES, SCREEN, WIDE, TOP] = [9.3, 17.5, 34, 42.6, 17];

/** A small row of chance that is the same every time. */
function chances(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

describe('the place', () => {
  it('has the temple left of the board and the gate right of it, inside a 16:9 picture', () => {
    const [temple, gate] = [looks(TEMPLE.x, TEMPLE.y + 4, TEMPLE.z), looks(GATE.x, GATE.floor + 2, GATE.z)];
    expect(temple[0]).toBeLessThan(-BOARD - 8);
    expect(temple[0]).toBeGreaterThan(-SCREEN + 5);
    expect(gate[0]).toBeGreaterThan(BOARD + 8);
    expect(gate[0]).toBeLessThan(SCREEN - 5);
    // Both stand over the wood, the stela and the altar below them on the left bank.
    for (const [, up] of [temple, gate]) expect(up).toBeGreaterThan(0);
    for (const [x, y, z] of [[STELA.x, 1, STELA.z], [JAGUAR.x, JAGUAR.y, JAGUAR.z]] as const) {
      const [side, up] = looks(x, y, z);
      expect(side).toBeLessThan(-BOARD - 8);
      expect(side).toBeGreaterThan(-SCREEN);
      expect(up).toBeLessThan(0);
    }
  });

  it('has the board stand in the pool, its foot in the water', () => {
    // The lowest edge of the board lies a little over ten units under the middle.
    expect(WATER_Y).toBeLessThan(-10.2);
    expect(WATER_Y).toBeGreaterThan(-10.9);
    let inside = false;
    SHORE.forEach(([ax, az], k) => {
      const [bx, bz] = SHORE[(k + 1) % SHORE.length]!;
      if (az > BOARD_AHEAD !== bz > BOARD_AHEAD && 0 < ax + ((bx - ax) * (BOARD_AHEAD - az)) / (bz - az)) inside = !inside;
    });
    expect(inside).toBe(true);
    // The water whose waves are worked out holds the board's foot, and the foot of the fall.
    for (const [x, z] of [[-1.7, BOARD_AHEAD], [1.7, BOARD_AHEAD], [WALL.from, WALL.foot], [WALL.to, WALL.foot]] as const) {
      expect(x).toBeGreaterThan(POOL.x);
      expect(x).toBeLessThan(POOL.x + POOL.wide);
      expect(z).toBeGreaterThan(POOL.z);
      expect(z).toBeLessThan(POOL.z + POOL.long);
    }
  });
});

describe('the night of 20 December 2012', () => {
  const palette = new Palette(HOURS);

  it('goes on from half past nine to the next afternoon, never back', () => {
    expect(HOURS[0]!.clock).toBe(NIGHT.clock);
    expect([hourAt(0), hourAt(1), hourAt(2)]).toEqual([0, 1, 1]);
    for (let g = 0.01; g <= 1; g += 0.01) expect(hourAt(g)).toBeGreaterThanOrEqual(hourAt(g - 0.01));
    let clock = 0;
    for (let h = 0; h <= 1.0001; h += 0.02) {
      palette.set(h);
      expect(palette.amount.clock).toBeGreaterThan(clock);
      clock = palette.amount.clock;
    }
    // Two fifths of a run belong to the night; when three quarters of it are over it is day.
    palette.set(hourAt(0.4));
    expect(sunAt(palette.amount.clock)[1]).toBeLessThan(-6);
    palette.set(hourAt(0.75));
    expect(sunAt(palette.amount.clock)[1]).toBeGreaterThan(6);
  });

  /** Whether something in the sky stands in the opening of the gate. */
  const inTheGate = ([side, up]: readonly [number, number]): boolean => {
    const far = Math.hypot(GATE.x, GATE.z);
    const [left, right] = [Math.atan2(GATE.x - GATE.wide / 2, GATE.z) / RAD, Math.atan2(GATE.x + GATE.wide / 2, GATE.z) / RAD];
    return side > left && side < right && up > Math.atan2(GATE.floor - EYE_HIGH, far) / RAD && up < Math.atan2(GATE.floor + GATE.high - EYE_HIGH, far) / RAD;
  };

  it('has the morning star wait in the gate, and after it the sun', () => {
    const seconds = { star: 0, sun: 0 };
    // Of a run, in hundredths.
    for (let g = 0; g <= 1; g += 0.01) {
      palette.set(hourAt(g));
      const { clock } = palette.amount;
      if (inTheGate(venusAt(clock)) && sunAt(clock)[1] < -8) seconds.star++;
      if (inTheGate(sunAt(clock))) seconds.sun++;
    }
    expect(seconds.star).toBeGreaterThanOrEqual(4);
    expect(seconds.sun).toBeGreaterThanOrEqual(4);
  });

  it('has the moon go down behind the viewer long before the sun is there', () => {
    let before = moonAt(NIGHT.clock);
    for (let clock = NIGHT.clock + 0.1; clock < 24.8; clock += 0.1) {
      const now = moonAt(clock);
      expect(now[1]).toBeLessThan(before[1]);
      expect(Math.abs(now[0])).toBeGreaterThan(160);
      before = now;
    }
    for (const [clock, bearing, up] of MOON_PATH) expect(moonAt(clock)).toEqual([expect.closeTo(sideOf(bearing), 6), expect.closeTo(up, 6)]);
    palette.set(0);
    const first = palette.now.moon.length();
    let light = first;
    for (let h = 0; h <= 1; h += 0.01) {
      palette.set(h);
      const { clock } = palette.amount;
      // Its light only fades, does not stop with a step when it is down, and is gone before the east grows red.
      expect(palette.now.moon.length()).toBeLessThanOrEqual(light + 1e-9);
      expect(palette.now.moon.length()).toBeGreaterThan(light - 0.03);
      light = palette.now.moon.length();
      if (moonAt(clock)[1] < 0) expect(light).toBeLessThan(first / 2);
      if (sunAt(clock)[1] > -15) expect(light).toBe(0);
      if (sunAt(clock)[1] < -1) expect(palette.now.key.length()).toBeLessThan(0.7);
      // It is never quite dark.
      expect(palette.now.fill.length()).toBeGreaterThan(0.05);
    }
    expect(colorOf('#ffffff').toArray()).toEqual([1, 1, 1]);
  });

  it('puts out stars and fireflies as the sky grows bright', () => {
    let before = { stars: 2, flies: 2 };
    for (let h = 0; h <= 1.0001; h += 0.02) {
      palette.set(h);
      const now = { stars: palette.amount.stars, flies: palette.amount.flies };
      expect(now.stars).toBeLessThanOrEqual(before.stars);
      expect(now.flies).toBeLessThanOrEqual(before.flies);
      before = now;
    }
    expect(before).toEqual({ stars: 0, flies: 0 });
  });

  it('has each picture of sunlight there at its own hour, and none at night', () => {
    for (let clock = NIGHT.clock; clock < 30.2; clock += 0.2) expect(sunShares(clock)).toEqual([0, 0, 0]);
    let before = sunShares(30.2);
    for (let clock = 30.2; clock < 39; clock += 0.02) {
      const now = sunShares(clock);
      now.forEach((share, k) => {
        expect(share).toBeGreaterThanOrEqual(0);
        expect(share).toBeLessThanOrEqual(1);
        expect(Math.abs(share - before[k]!)).toBeLessThan(0.08);
      });
      // From the morning on there is always sun.
      if (clock > 32.8) expect(now[1] + now[2]).toBeGreaterThan(0.6);
      before = now;
    }
    // Where the sun stands in the gate is where its picture was drawn.
    expect(sunShares(30.8)[0]).toBeGreaterThan(0.95);
    expect(sunAt(30.8)[0]).toBeCloseTo(sideOf(SUNS.gate[0]), 1);
    expect(sunShares(38.7)).toEqual([0, 0, 1]);
  });

  /** Runs a clock for some seconds. */
  const run = (clock: NightClock, seconds: number, game: { progress: number; daylight?: number }, dt = 1 / 30): number => {
    for (let t = 0; t < seconds; t += dt) clock.update(dt, game);
    return clock.hour;
  };

  it('stands still in the menus, and begins in the evening with every run', () => {
    const clock = new NightClock();
    expect(run(clock, 5, { progress: 0, daylight: 1 })).toBeCloseTo(MENU_HOUR, 6);
    // A run begins: the game's own light falls.
    expect(run(clock, 8, { progress: 0, daylight: 0 })).toBeLessThan(0.02);
    run(clock, 200, { progress: 1, daylight: 1 });
    expect(clock.hour).toBeGreaterThan(0.97);
    expect(run(clock, 8, { progress: 0, daylight: 0 })).toBeLessThan(0.03);
  });

  it('never steps while one plays', () => {
    const clock = new NightClock();
    run(clock, 1, { progress: 0, daylight: 1 });
    run(clock, 6, { progress: 0, daylight: 0 });
    let [before, most] = [clock.hour, 0];
    for (let t = 0; t < 120; t += 1 / 30) {
      if (Math.abs(t - 40) < 0.02) clock.cleared(4);
      clock.update(1 / 30, { progress: Math.floor(t / 10) / 12, daylight: Math.min(1, t / 60) });
      most = Math.max(most, clock.hour - before);
      before = clock.hour;
    }
    expect(most).toBeLessThan(0.004);
  });
});

describe('the stars', () => {
  const [sinLat, cosLat] = [Math.sin(EARTH.lat * RAD), Math.cos(EARTH.lat * RAD)];
  /** Where a star stands some hours later, worked out the way of the almanacs: by its declination and hour angle. */
  const later = (side: number, up: number, hours: number): Vector3 => {
    const [az, alt] = [(side + BEARING) * RAD, up * RAD];
    const sinDec = Math.sin(alt) * sinLat + Math.cos(alt) * cosLat * Math.cos(az);
    const dec = Math.asin(sinDec);
    const turn = Math.atan2(-Math.sin(az) * Math.cos(alt), (Math.sin(alt) - sinLat * sinDec) / cosLat) + hours * 15.041 * RAD;
    const alt2 = Math.asin(sinLat * sinDec + cosLat * Math.cos(dec) * Math.cos(turn));
    const az2 = Math.atan2(-Math.cos(dec) * Math.sin(turn), (sinDec - sinLat * Math.sin(alt2)) / cosLat);
    return skyDirection(az2 / RAD - BEARING, alt2 / RAD);
  };

  it('wheel round their pole as they do over Tikal', () => {
    for (const hours of [0.3, 1.1, 7.8])
      for (let i = 0; i < stars.stars.length; i += 4 * 61) {
        const [side, up] = [stars.stars[i]!, stars.stars[i + 1]!];
        const at = skyDirection(side, up).applyQuaternion(skyTurned(NIGHT.clock + hours));
        expect(at.distanceTo(later(side, up, hours)), `${side}, ${up} after ${hours} hours`).toBeLessThan(1e-3);
      }
    expect(POLE.length()).toBeCloseTo(1, 9);
  });

  it('are as many as the eye sees, the bright ones larger', () => {
    const { positions, sizes, colors } = starsOf(stars.stars, 1900);
    expect(sizes.length).toBeGreaterThan(500);
    for (let i = 0; i < sizes.length; i++) expect(Math.hypot(positions[i * 3]!, positions[i * 3 + 1]!, positions[i * 3 + 2]!)).toBeCloseTo(1900, 1);
    const mags = Array.from({ length: sizes.length }, (_, i) => stars.stars[i * 4 + 2]!);
    const [brightest, faintest] = [mags.indexOf(Math.min(...mags)), mags.indexOf(Math.max(...mags))];
    expect(sizes[brightest]!).toBeGreaterThan(sizes[faintest]!);
    expect(colors[brightest * 3 + 1]!).toBeGreaterThan(colors[faintest * 3 + 1]! * 2);
    const [blue, orange] = [starColor(-0.2), starColor(1.6)];
    expect(blue[2]).toBeGreaterThan(blue[0]);
    expect(orange[0]).toBeGreaterThan(orange[2]);
  });
});

describe('what a run wakes', () => {
  const FRAME = 1 / 60;

  it('rises softly, never in a flash, and sinks back', () => {
    const rooms = new Swell(0.55, 4.2, 2.6);
    rooms.wake(2.1);
    let [before, most, when] = [0, 0, 0];
    for (let t = 0; t < 30; t += FRAME) {
      const now = rooms.update(FRAME);
      expect(now - before).toBeLessThan(0.08);
      if (now > most) [most, when] = [now, t];
      before = now;
    }
    expect(most).toBeGreaterThan(1.2);
    expect(when).toBeGreaterThan(0.5);
    expect(when).toBeLessThan(2.5);
    expect(before).toBeLessThan(0.01);
  });

  it('grows with what is asked of it, up to a most', () => {
    const top = (by: number, times: number): number => {
      const swell = new Swell(0.55, 4.2, 2.6);
      let most = 0;
      for (let k = 0; k < times; k++) {
        swell.wake(by);
        for (let i = 0; i < 20; i++) most = Math.max(most, swell.update(FRAME));
      }
      for (let i = 0; i < 200; i++) most = Math.max(most, swell.update(FRAME));
      return most;
    };
    expect(top(0.64, 1)).toBeGreaterThan(top(0.32, 1) * 1.5);
    expect(top(2.1, 50)).toBeLessThanOrEqual(2.6);
  });

  it('is worked out in steps with which a wave stays a wave', () => {
    /** How high the finest ripple there is, every cell against its neighbours, still stands after two thousand steps by the rule of the pool. */
    const ripple = (dt: number): number => {
      const pull = 4 / CELL[0] ** 2 + 4 / CELL[1] ** 2;
      let [high, speed, most] = [1, 0, 0];
      for (let k = 0; k < 2000; k++) {
        speed -= pull * (high * SPEED ** 2 + speed * RUBS) * dt;
        high += speed * dt;
        if (Math.abs(high) > 1e6) return Infinity;
        if (k > 1900) most = Math.max(most, Math.abs(high));
      }
      return most;
    };
    expect(STEP).toBeLessThan(LONGEST_STEP);
    expect(ripple(STEP)).toBeLessThan(0.01);
    expect(ripple(LONGEST_STEP * 1.05)).toBe(Infinity);
  });

  it('gives the pool a few touches at a time, the first first, and forgets what is old when nobody looks', () => {
    const touches = new Touches();
    const touch = (x: number): Touch => ({ x, z: 1, long: 0, from: 0.3, crest: 0.2, high: 0.03 });
    expect(touches.take()).toEqual([]);
    for (let k = 0; k < TOUCHES + 2; k++) touches.add(touch(k));
    expect(touches.take().map((t) => t.x)).toEqual(Array.from({ length: TOUCHES }, (_, k) => k));
    expect(touches.take().map((t) => t.x)).toEqual([TOUCHES, TOUCHES + 1]);
    for (let k = 0; k < 1000; k++) touches.add(touch(k));
    let left = 0;
    for (let some = touches.take(); some.length; some = touches.take()) left += some.length;
    expect(left).toBeLessThanOrEqual(4 * TOUCHES);
  });
});

describe('flying', () => {
  const straight = new Way([[0, 0, 5, 10], [1, 2, 5, 14], [2, 4, 5, 18], [4, 8, 5, 26]]);

  it('passes every place of a way at its second, and stays at its ends', () => {
    for (const way of [straight, quetzalWay(0), drinkingWay()]) {
      expect(way.at(way.begins - 5).distanceTo(way.at(way.begins))).toBe(0);
      expect(way.at(way.ends + 5).distanceTo(way.at(way.ends))).toBe(0);
    }
    expect(straight.at(1).toArray()).toEqual([2, 5, 14]);
    expect(straight.at(3).distanceTo(new Vector3(6, 5, 22))).toBeLessThan(1e-9);
    const drinks = drinkingWay();
    expect(drinks.at(DRINKS.at).distanceTo(new Vector3(DRINKS.x, 0.04, DRINKS.z))).toBeLessThan(1e-9);
  });

  it('looks where it goes, its back up, and leans into a turn as far as the turn asks for', () => {
    const along = new Vector3();
    expect(heldOn((t, out) => straight.at(t, out), 1.5, 1.2, along)).toMatchObject({ lean: expect.closeTo(0, 6) as number, speed: expect.closeTo(Math.hypot(2, 4), 3) as number });
    const held = aimed(along, 0, 0, new Quaternion());
    // The model's nose lies along z, its back along y; for the viewer what is ahead lies at less than nothing.
    expect(new Vector3(0, 0, 1).applyQuaternion(held).distanceTo(new Vector3(along.x, along.y, -along.z))).toBeLessThan(1e-6);
    expect(new Vector3(0, 1, 0).applyQuaternion(held).distanceTo(new Vector3(0, 1, 0))).toBeLessThan(1e-6);
    // Round to the right: ten metres wide, eight metres a second.
    const round = (t: number, out: Vector3): Vector3 => out.set(10 - 10 * Math.cos(0.8 * t), 5, 10 * Math.sin(0.8 * t));
    const { lean } = heldOn(round, 0.5, 1.5, along);
    expect(lean).toBeCloseTo(Math.atan(64 / 10 / 9.81), 2);
    const wing = new Vector3(-1, 0, 0).applyQuaternion(aimed(along, lean, 0, held));
    // Its right wing is the one that goes down.
    expect(wing.y).toBeLessThan(-0.4);
    // And its nose up, when it is held so.
    expect(new Vector3(0, 0, 1).applyQuaternion(aimed(along, 0, 0.3, held)).y).toBeCloseTo(Math.sin(0.3), 6);
    expect(heldOn((_, out) => out.set(1, 2, 3), 1).speed).toBe(0);
  });

  it('beats its wings without a jerk, and holds them out between the beats', () => {
    const how = { many: 5, each: 2.7, glide: 0.42, held: 0.84 };
    const round = how.many / how.each + how.glide;
    let glides = 0;
    for (let t = 0; t < 3 * round; t += 1 / 60) {
      const step = beats(t + 1 / 60, how) - beats(t, how);
      // Where a round is over it begins again at the same place of the clip.
      expect(Math.abs(step - Math.round(step))).toBeLessThan((1.7 * how.each) / 60);
      expect(Math.min(Math.abs(step), Math.abs(step + how.many))).toBeLessThan((1.7 * how.each) / 60);
      if (step === 0) glides++;
    }
    expect(glides / 60).toBeCloseTo(3 * how.glide, 0);
  });

  it('drifts within bounds and without a step', () => {
    for (const seed of [1.3, 8.7])
      for (let t = 0; t < 40; t += 0.01) {
        expect(Math.abs(drift(t, seed))).toBeLessThanOrEqual(1);
        expect(Math.abs(drift(t + 0.01, seed) - drift(t, seed))).toBeLessThan(0.05);
      }
  });
});

describe('the animals in the air', () => {
  const at = new Vector3();
  const rand = chances(77);
  const bats = Array.from({ length: 200 }, () => batWay([rand(), rand(), rand(), rand()]));
  const ways = [quetzalWay(0), quetzalWay(1), drinkingWay(), ...bats];

  it('are never between the viewer and the board, nor before the pieces beside it', () => {
    /** Whoever is less than a wing's length behind the board, or nearer, keeps away from it. */
    const keepsAway = (x: number, y: number, z: number, what: string): void => {
      if (z > BOARD_AHEAD + 0.35) return;
      const [side, up] = looks(x, y, z);
      expect(Math.abs(side) > PIECES || up > TOP, `${what} at ${x.toFixed(1)}, ${y.toFixed(1)}, ${z.toFixed(1)}`).toBe(true);
    };
    ways.forEach((way, k) => {
      for (let t = way.begins; t <= way.ends; t += 0.03) {
        way.at(t, at);
        keepsAway(at.x, at.y, at.z, `way ${k}`);
      }
    });
    for (let t = 0; t <= FISHES.ends; t += 0.03) {
      kingfisherAt(t, at);
      keepsAway(at.x, at.y, at.z, 'the kingfisher');
    }
    for (let k = 0; k < MEADOWS.length; k++)
      for (let t = 0; t < 900; t += 0.25) {
        butterflyAt(k, t, at);
        keepsAway(at.x, at.y, at.z, `butterfly ${k}`);
      }
  });

  it('come out of the dark behind the gate, or from outside the picture, and leave it', () => {
    for (const way of ways) {
      way.at(way.begins, at);
      expect(at.z > GATE.z + 2 || Math.abs(looks(at.x, at.y, at.z)[0]) > SCREEN, `${at.x}, ${at.y}, ${at.z}`).toBe(true);
      way.at(way.ends, at);
      const [side, up] = looks(at.x, at.y, at.z);
      expect(up > TOP || Math.abs(side) > WIDE, `gone at ${side.toFixed(1)}, ${up.toFixed(1)}`).toBe(true);
    }
    // The kingfisher waits behind the big trunk at the edge of the picture.
    kingfisherAt(0, at);
    expect(looks(at.x, at.y, at.z)[0]).toBeGreaterThan(WIDE);
  });

  it('fly through the opening of the gate, not through its stones', () => {
    for (const way of [quetzalWay(0), quetzalWay(1), ...bats]) {
      let [t0, t1] = [way.begins, way.ends];
      // The moment at which it passes the gate.
      for (let i = 0; i < 40; i++) {
        const mid = (t0 + t1) / 2;
        if (way.at(mid, at).z > GATE.z) t0 = mid;
        else t1 = mid;
      }
      way.at(t0, at);
      expect(Math.abs(at.x - GATE.x)).toBeLessThan(GATE.wide / 2);
      expect(at.y).toBeGreaterThan(GATE.floor + 0.4);
      expect(at.y).toBeLessThan(GATE.floor + GATE.high - 0.3);
    }
  });

  it('go as fast as such animals do, and never stand on their way', () => {
    for (const way of ways)
      for (let t = way.begins + 0.1; t <= way.ends - 0.1; t += 0.05) {
        const { speed } = heldOn((s, out) => way.at(s, out), t);
        expect(speed).toBeGreaterThan(1.5);
        expect(speed).toBeLessThan(17);
      }
  });

  it('touch the water where they mean to, and nowhere else', () => {
    for (const way of [quetzalWay(0), quetzalWay(1), ...bats]) for (let t = way.begins; t <= way.ends; t += 0.03) expect(way.at(t, at).y).toBeGreaterThan(1);
    const drinks = drinkingWay();
    let [lowest, when] = [9, 0];
    for (let t = 0; t <= drinks.ends; t += 0.01) {
      const { y } = drinks.at(t, at);
      if (y < lowest) [lowest, when] = [y, t];
    }
    expect(lowest).toBeGreaterThan(-0.02);
    expect(lowest).toBeLessThan(0.06);
    expect(when).toBeCloseTo(DRINKS.at, 0);
    for (let k = 0; k < MEADOWS.length; k++) for (let t = 0; t < 600; t += 0.5) expect(butterflyAt(k, t, at).y).toBeGreaterThan(0.2);
  });

  it('has the kingfisher stand in the air, fall into the pool, and come out of it where it went in', () => {
    // It stands.
    const stands = kingfisherAt(FISHES.stands + 0.4);
    expect(kingfisherAt(FISHES.falls).distanceTo(stands)).toBeLessThan(0.5);
    // It falls faster and faster, and goes in when its moment says so.
    let before = kingfisherAt(FISHES.falls).y;
    let fell = 0;
    for (let t = FISHES.falls + 0.05; t <= FISHES.in; t += 0.05) {
      const { y } = kingfisherAt(t, at);
      expect(before - y).toBeGreaterThan(fell);
      [fell, before] = [before - y, y];
    }
    const water = (from: number, to: number): number => {
      let [a, b] = [from, to];
      const sign = Math.sign(kingfisherAt(a, at).y);
      for (let i = 0; i < 40; i++) {
        const mid = (a + b) / 2;
        if (Math.sign(kingfisherAt(mid, at).y) === sign) a = mid;
        else b = mid;
      }
      return a;
    };
    expect(water(FISHES.falls, FISHES.in)).toBeCloseTo(FISHES.in, 1);
    expect(kingfisherAt(FISHES.in).setY(0).distanceTo(kingfisherAt(FISHES.out).setY(0))).toBeLessThan(0.05);
    expect(water(FISHES.out, FISHES.ends)).toBeLessThan(FISHES.out + 0.25);
  });
});

describe('the jaguar', () => {
  it('never leaves its clip, breathes most of the time, and stretches and washes now and then', () => {
    const rest = new Rest(chances(5));
    const spent: Record<Doing, number> = { calm: 0, stretch: 0, wash: 0 };
    const [dt, all] = [1 / 30, 3600];
    for (let t = 0; t < all; t += dt) {
      rest.update(dt);
      spent[rest.doing] += dt;
      for (const needle of [rest.lead, rest.last]) {
        expect(needle).toBeGreaterThanOrEqual(0);
        expect(needle).toBeLessThanOrEqual(WASH[1] + dt);
      }
      expect(rest.share).toBeGreaterThanOrEqual(0);
      expect(rest.share).toBeLessThanOrEqual(1);
      // While it is calm the needle that counts stays where the clip is calm.
      if (rest.doing === 'calm' && rest.share === 1) expect(rest.lead).toBeLessThan(STRETCH[0] + 2 * dt);
    }
    expect(spent.calm / all).toBeGreaterThan(0.6);
    expect(spent.stretch / all).toBeGreaterThan(0.03);
    expect(spent.wash / all).toBeGreaterThan(0.03);
  });

  it('does what it is asked to, as soon as it can', () => {
    for (const what of ['wash', 'stretch'] as const) {
      const rest = new Rest(() => 0.5);
      rest.update(0.5);
      rest.ask(what);
      let waited = 0;
      while (rest.doing === 'calm' && waited < 20) {
        rest.update(1 / 60);
        waited += 1 / 60;
      }
      expect(rest.doing).toBe(what);
      expect(waited).toBeLessThan(CALM[1] + 1.5);
      const [, ends] = what === 'wash' ? WASH : STRETCH;
      let last = 0;
      for (let t = 0; t < 12 && rest.doing === what; t += 1 / 60) {
        last = rest.lead;
        rest.update(1 / 60);
      }
      // It finishes what it does.
      expect(last).toBeGreaterThan(ends - 0.05);
      expect(rest.doing).toBe('calm');
    }
  });

  it('turns its head without a jerk, and does not swing past what it looks at', () => {
    const head = new Eased(2.4);
    let [before, speed, most] = [0, 0, 0];
    for (let t = 0; t < 4; t += 1 / 60) {
      const now = head.update(1, 1 / 60);
      const fast = (now - before) * 60;
      expect(Math.abs(fast - speed)).toBeLessThan(0.5);
      [before, speed, most] = [now, fast, Math.max(most, now)];
    }
    expect(most).toBeLessThanOrEqual(1 + 1e-9);
    expect(before).toBeCloseTo(1, 3);
    // The size of the steps does not matter.
    const [fine, coarse] = [new Eased(2.4), new Eased(2.4)];
    for (let i = 0; i < 40; i++) fine.update(1, 0.025);
    for (let i = 0; i < 10; i++) coarse.update(1, 0.1);
    expect(fine.now).toBeCloseTo(coarse.now, 9);
  });
});

describe('a clear', () => {
  interface Bit { x: number; y: number; vx: number; vy: number; delay: number; life: number; size: number; shape: string }
  const wake = (lines: number, o: { reducedMotion?: boolean; intensityScale?: number; combo?: number } = {}): Bit[] => {
    const out: Bit[] = [];
    const ctx = { intensityScale: 1, reducedMotion: false, ...o, cols: 10, cellToWorld: (x: number, y: number) => ({ x: x - 4.5, y: y - 9.5, z: 0 }), bursts: { budget: (n: number) => Math.round(n), emit: (b: never) => out.push(b) } };
    const cells = Array.from({ length: lines * 10 }, (_, i) => ({ x: i % 10, y: Math.floor(i / 10), color: [0.2, 1, 0.6] }));
    jadeAwakening.trigger(ctx as never, { cells, rows: Array.from({ length: lines }, (_, i) => i), lines, intensity: lines / 4, combo: o.combo ?? 0, perfectClear: false, time: 0 } as never, {} as never);
    return out;
  };

  it('turns the row to motes that are gone after three seconds', () => {
    for (const lines of [1, 2, 4]) {
      const all = wake(lines);
      expect(all.length).toBeGreaterThan(lines * 30);
      for (const b of all) expect(b.delay + b.life).toBeLessThan(3.2);
    }
  });

  it('grows with the lines and the combo, and is less with reduced motion', () => {
    expect(wake(4).length).toBeGreaterThan(wake(1).length * 4);
    expect(wake(1, { combo: 8 }).length).toBeGreaterThan(wake(1).length);
    expect(wake(4, { reducedMotion: true }).length).toBeLessThan(wake(4).length * 0.9);
    expect(wake(2, { intensityScale: 0.2 }).length).toBeLessThan(wake(2).length * 0.5);
  });
});

describe('the manifest', () => {
  it('keeps the blocks in one colour', () => {
    const hues = Object.values(stage.blocks.palette).map((hex) => {
      const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
      const [most, least] = [Math.max(...c), Math.min(...c)];
      expect((most - least) / most).toBeGreaterThan(0.6);
      const h = c.indexOf(most) === 0 ? (c[1] - c[2]) / (most - least) : c.indexOf(most) === 1 ? 2 + (c[2] - c[0]) / (most - least) : 4 + (c[0] - c[1]) / (most - least);
      return (h * 60 + 360) % 360;
    });
    const first = hues[0]!;
    for (const h of hues) expect(Math.min(Math.abs(h - first), 360 - Math.abs(h - first))).toBeLessThan(24);
    expect(clamp01(stage.intensity)).toBe(stage.intensity);
  });

  it('leaves the quetzals to whoever clears four lines', () => {
    // The music and the clock call only what comes to the water.
    for (const event of living.events.filter((e) => e.layer === 'fliers')) expect((event.params as { who?: string }).who).toBe('water');
  });
});
