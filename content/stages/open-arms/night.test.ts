import { describe, expect, it } from 'vitest';
import { HOURS, MENU_HOUR, NightClock, Palette, colorOf, ease, hourAt, skyDirection } from './hours';
import { carAt, carsOn, lampsOf, roadsOf } from './lamps';
import lights from './lights.json';
import { BEARING, EYE, FRONT, REACH, STATUE, SUNRISE, SUN_SIDE, VIEWER, seen, sideOf } from './place';
import { starColor, starsOf } from './sky';
import stage from './stage.json';
import stars from './stars.json';
import summit from './summit.json';
import { Feast, sunShares } from './summit';
import { CELLS, treesOf } from './wood';

const RAD = Math.PI / 180;

describe('the place', () => {
  const at = seen(STATUE.east, STATUE.north, STATUE.floor);

  it('has the statue right of the board, whole in the picture', () => {
    const away = Math.hypot(at[0], at[2]);
    expect(away).toBeCloseTo(VIEWER.away, 1);
    const side = Math.atan2(at[0], -at[2]) / RAD;
    // Its arms reach 14 metres to each side, turned a little away from the viewer; hold and next pieces hang at up to 17 degrees.
    expect(side).toBeGreaterThan(20);
    expect(side).toBeLessThan(28);
    const top = Math.atan2(at[1] + STATUE.tall, away) / RAD;
    // Half of the picture is 21 degrees high, and the camera looks one degree down.
    expect(top).toBeLessThan(18.5);
    expect(top).toBeGreaterThan(8);
    expect(Math.atan2(at[1], away) / RAD).toBeLessThan(0);
  });

  it('turns the map the right way round', () => {
    // Straight ahead is south-southwest, over the lagoon out to sea; what lies further west lies further right.
    const [ahead, west] = [seen(STATUE.east + Math.sin(BEARING * RAD) * 5000, STATUE.north + Math.cos(BEARING * RAD) * 5000, 0), seen(STATUE.east - 5000, STATUE.north, 0)];
    expect(-ahead[2]).toBeGreaterThan(4800);
    expect(west[0]).toBeGreaterThan(4000);
    expect(sideOf(BEARING)).toBe(0);
    expect(sideOf(BEARING + 10)).toBeCloseTo(10, 9);
    expect(sideOf(BEARING - 190)).toBeCloseTo(170, 9);
    // The sea curves away: thirty kilometres out it has sunk by some sixty metres.
    expect(seen(STATUE.east + 30_000, STATUE.north, VIEWER.high)[1]).toBeCloseTo(-61, 0);
  });

  it('has the sun come up left of the picture', () => {
    expect(SUN_SIDE).toBeCloseTo(SUNRISE - BEARING, 9);
    expect(SUN_SIDE).toBeLessThan(-45);
    const { x, y, z } = skyDirection(SUN_SIDE, 0);
    expect(x).toBeLessThan(-0.9);
    expect(Math.abs(y)).toBeLessThan(1e-9);
    expect(Math.hypot(x, z)).toBeCloseTo(1, 9);
  });
});

describe('the night', () => {
  const palette = new Palette(HOURS);

  it('goes on from midnight to the morning, never back', () => {
    expect(hourAt(0)).toBe(0);
    expect(hourAt(1)).toBe(1);
    expect(hourAt(2)).toBe(1);
    for (let g = 0.01; g <= 1; g += 0.01) expect(hourAt(g)).toBeGreaterThanOrEqual(hourAt(g - 0.01));
    // Two thirds of a run belong to the lights of the city: the sun is not up before.
    const height = (hour: number): number => {
      const i = HOURS.findLastIndex((h) => h.at <= hour);
      const [a, b] = [HOURS[i]!, HOURS[Math.min(HOURS.length - 1, i + 1)]!];
      return a === b ? a.sun : a.sun + ((b.sun - a.sun) * (hour - a.at)) / (b.at - a.at);
    };
    expect(height(hourAt(0.66))).toBeLessThan(0);
    expect(height(hourAt(0.8))).toBeGreaterThan(0);
  });

  it('puts out the lights as the sky grows bright', () => {
    let before = { lamps: 2, windows: 2, floods: 2, stars: 2, sky: -1 };
    for (let h = 0; h <= 1.0001; h += 0.02) {
      palette.set(h);
      const { lamps, windows, floods, stars: starry } = palette.amount;
      const sky = palette.now.zenith.x + palette.now.zenith.y + palette.now.zenith.z;
      expect(lamps).toBeLessThanOrEqual(before.lamps);
      expect(windows).toBeLessThanOrEqual(before.windows);
      expect(floods).toBeLessThanOrEqual(before.floods);
      expect(starry).toBeLessThanOrEqual(before.stars);
      before = { lamps, windows, floods, stars: starry, sky };
    }
    expect(before.lamps + before.floods + before.stars).toBe(0);
    palette.set(0);
    expect([palette.amount.lamps, palette.amount.floods, palette.amount.stars]).toEqual([1, 1, 1]);
    expect(colorOf('#ffffff').toArray()).toEqual([1, 1, 1]);
  });

  /** Runs a clock for some seconds. */
  const run = (clock: NightClock, seconds: number, game: { progress: number; daylight?: number }, dt = 1 / 30): number => {
    for (let t = 0; t < seconds; t += dt) clock.update(dt, game);
    return clock.hour;
  };

  it('stands still in the menus, and begins at midnight with every run', () => {
    const clock = new NightClock();
    expect(run(clock, 5, { progress: 0, daylight: 1 })).toBeCloseTo(MENU_HOUR, 6);
    // A run begins: the game's own light falls.
    expect(run(clock, 8, { progress: 0, daylight: 0 })).toBeLessThan(0.02);
    run(clock, 200, { progress: 1, daylight: 1 });
    expect(clock.hour).toBeGreaterThan(0.97);
    expect(run(clock, 8, { progress: 0, daylight: 0 })).toBeLessThan(0.03);
  });

  it('goes on by lines or by minutes where a game knows no end', () => {
    const lines = new NightClock();
    run(lines, 1, { progress: 0, daylight: 1 });
    run(lines, 6, { progress: 0, daylight: 0 });
    // The game's own light is complete after thirty lines or five minutes; this night is not over then.
    for (let i = 0; i < 40; i++) {
      lines.cleared(1);
      run(lines, 1, { progress: 0, daylight: Math.min(1, i / 30) });
    }
    expect(lines.hour).toBeGreaterThan(0.2);
    expect(lines.hour).toBeLessThan(0.55);
    lines.cleared(40);
    expect(run(lines, 30, { progress: 0, daylight: 1 })).toBeCloseTo(1, 1);
    const time = new NightClock();
    run(time, 1, { progress: 0, daylight: 1 });
    run(time, 450, { progress: 0, daylight: 0 }, 0.1);
    expect(time.hour).toBeCloseTo(hourAt(0.5), 1);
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

describe('the lamps of the city', () => {
  const lamps = lampsOf(lights.lamps, 1e9);
  const roads = roadsOf(lights.roads);

  it('are thousands, the strongest first, all of them in the picture', () => {
    expect(lamps.count).toBeGreaterThan(2500);
    for (let i = 0; i < lamps.count; i++) {
      const [across, up, power, white] = lamps.at.subarray(i * 4, i * 4 + 4) as unknown as [number, number, number, number];
      const [metres, way] = lamps.own.subarray(i * 2, i * 2 + 2) as unknown as [number, number];
      expect(Math.abs(across)).toBeLessThanOrEqual(FRONT.side + 1e-6);
      expect(up).toBeGreaterThanOrEqual(FRONT.from - 1e-6);
      expect(up).toBeLessThanOrEqual(FRONT.to + 1e-6);
      expect(power).toBeGreaterThan(0);
      expect(white === 0 || white === 1).toBe(true);
      expect(metres).toBeGreaterThanOrEqual(REACH[0]);
      expect(way).toBeGreaterThanOrEqual(0);
      expect(way).toBeLessThanOrEqual(1);
    }
    expect(lampsOf(lights.lamps, 100).count).toBe(100);
    expect([...lampsOf(lights.lamps, 100).at]).toEqual([...lamps.at.subarray(0, 400)]);
  });

  it('light avenues with cars that stay on them', () => {
    expect(roads.length).toBeGreaterThan(5);
    const cars = carsOn(roads, 600, lights.step, [9, 19]);
    expect(cars.length).toBeGreaterThan(560);
    expect(cars.length).toBeLessThan(640);
    expect(cars.some((c) => c.way > 0) && cars.some((c) => c.way < 0)).toBe(true);
    const out = new Float32Array(8);
    for (const c of cars) {
      const road = roads[c.road]!;
      expect(c.at).toBeGreaterThanOrEqual(0);
      expect(c.at).toBeLessThan(road.count);
      expect(c.speed * lights.step).toBeGreaterThanOrEqual(9 - 1e-9);
      expect(c.speed * lights.step).toBeLessThanOrEqual(19 + 1e-9);
      carAt(road, c.at, out, 4);
      expect(Math.abs(out[4]!)).toBeLessThanOrEqual(FRONT.side + 1e-6);
      expect(out[6]!).toBeGreaterThanOrEqual(REACH[0]);
      expect(out[7] === 0 || out[7] === 1).toBe(true);
    }
    expect(carsOn(roads, 600, lights.step, [9, 19])).toEqual(cars);
  });

  it('mix a car between two points of its road', () => {
    const road = { count: 3, points: Float32Array.from([0, 0, 100, 1, 1, 2, 200, 1, 2, 2, 300, 0]) };
    const out = new Float32Array(4);
    carAt(road, 0.5, out, 0);
    expect([...out]).toEqual([0.5, 1, 150, 1]);
    // Behind a house it cannot be seen.
    carAt(road, 1.5, out, 0);
    expect(out[3]).toBe(0);
    carAt(road, 99, out, 0);
    expect([...out.subarray(0, 3)]).toEqual([2, 2, 300]);
  });
});

describe('the stars', () => {
  it('stand over the horizon, the bright ones larger', () => {
    const { positions, sizes, colors } = starsOf(stars.stars, 1000);
    expect(sizes.length).toBe(stars.stars.length / 4);
    for (let i = 0; i < sizes.length; i++) {
      const [x, y, z] = [positions[i * 3]! - EYE[0], positions[i * 3 + 1]! - EYE[1], positions[i * 3 + 2]! - EYE[2]];
      expect(Math.hypot(x, y, z)).toBeCloseTo(1000, 0);
      // Down to one degree under the horizontal: from seven hundred metres up the horizon of the sea lies nearly as low.
      expect(y).toBeGreaterThan(-17.5);
      expect(Math.min(...colors.subarray(i * 3, i * 3 + 3))).toBeGreaterThan(0);
    }
    const two = starsOf([0, 20, -1, 0, 5, 20, 5, 0], 1000);
    expect(two.sizes[0]!).toBeGreaterThan(two.sizes[1]!);
    expect(starColor(-0.2)[2]).toBeGreaterThan(starColor(-0.2)[0]);
    expect(starColor(1.6)[0]).toBeGreaterThan(starColor(1.6)[2]);
  });
});

describe('the summit', () => {
  it('knows the shadow of every height of the sun', () => {
    for (let h = -3; h < 30; h += 0.5) {
      const shares = sunShares(h).toArray();
      const sum = shares.reduce((a, b) => a + b, 0);
      expect(sum).toBeCloseTo(h <= -0.6 ? 0 : h < 1.2 ? (h + 0.6) / 1.8 : 1, 6);
      for (const s of shares) expect(s).toBeGreaterThanOrEqual(0);
    }
    expect(sunShares(6.5).toArray()).toEqual([0, 1, 0, 0]);
    expect(sunShares(40).toArray()).toEqual([0, 0, 0, 1]);
  });

  it('turns the statue from colour to colour while clears follow each other, and back to white', () => {
    const colors = ['#ffd23c', '#2cf08a'];
    const feast = new Feast(colors, 0.58, 3);
    const far = (): number => Math.hypot(feast.tint.x - 1, feast.tint.y - 1, feast.tint.z - 1);
    feast.update(1);
    expect(far()).toBeCloseTo(0, 6);
    feast.turn();
    let before = feast.tint.clone();
    for (let t = 0; t < 1; t += 1 / 60) {
      feast.update(1 / 60);
      // A swell, not a switch.
      expect(before.distanceTo(feast.tint)).toBeLessThan(0.09);
      before = feast.tint.clone();
    }
    expect(feast.tint.x).toBeGreaterThan(feast.tint.z + 0.2);
    feast.turn();
    for (let t = 0; t < 1; t += 1 / 60) feast.update(1 / 60);
    expect(feast.tint.y).toBeGreaterThan(feast.tint.x + 0.2);
    for (let t = 0; t < 12; t += 1 / 60) feast.update(1 / 60);
    expect(far()).toBeLessThan(0.01);
  });

  it('has its trees where they were set, the farthest first, none of them before the statue', () => {
    const trees = treesOf(summit.trees);
    expect(trees.length).toBe(summit.trees.length / 8);
    expect(trees.length).toBeGreaterThan(100);
    const away = (t: number[]): number => Math.hypot(t[0]!, t[2]!);
    for (let i = 1; i < trees.length; i++) expect(away(trees[i]!)).toBeLessThanOrEqual(away(trees[i - 1]!) + 1e-9);
    for (const t of trees) {
      expect(CELLS[t[4]!]).toBeDefined();
      // Nothing grows up to the eyes of whoever hangs here.
      if (away(t) < 60) expect(t[1]! + t[3]!).toBeLessThan(0);
    }
    expect(summit.lamps.length % 3).toBe(0);
  });
});

describe('the manifest', () => {
  it('asks for every layer that the level has, once', () => {
    const kinds = stage.environment.layers.map((l) => l.type);
    expect(new Set(kinds).size).toBe(kinds.length);
    for (const k of kinds) expect(k.startsWith('rio')).toBe(true);
    expect(ease(0, 1, 0.5)).toBe(0.5);
  });
});
