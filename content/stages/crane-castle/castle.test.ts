import { describe, expect, it } from 'vitest';
import type { Vector3 } from 'three/webgpu';
import { petalCut } from './effects';
import { HOURS, MENU_HOUR, NightClock, POLE, Palette, clamp01, colorOf, hourAt, moonAt, skyDirection, skyTurned, sunShares, sunSide } from './hours';
import { MOON_SIZE } from './nodes';
import { BOUGHS } from './petals';
import { BEARING, CORNER, EARTH, FAR, FIRE, GUARD, MOON_PATH, NIGHT, RIDGE, SUNS, VIEWER, seen, sideOf } from './place';
import { starColor, starsOf } from './sky';
import stage from './stage.json';
import stars from './stars.json';
import { FALLS, MOST_LEAP, WatchFire, flickerAt } from './watch';

const RAD = Math.PI / 180;
/** Degrees to the right of straight ahead, and above the horizon, of a place (metres from the eye). */
const looks = ([x, y, z]: readonly [number, number, number]): readonly [side: number, up: number] => [Math.atan2(x, -z) / RAD, Math.atan2(y, Math.hypot(x, z)) / RAD];
/** The board reaches so many degrees to each side; the edge of a 16:9 picture is so many degrees off. */
const [BOARD, SCREEN] = [9.3, 34];

describe('the place', () => {
  it('turns the map the right way round, and lets the earth curve away', () => {
    const ahead = seen(VIEWER.east - 5000, VIEWER.north, VIEWER.high);
    expect(Math.abs(ahead[0])).toBeLessThan(1e-6);
    expect(ahead[2]).toBeCloseTo(-5000, 6);
    expect(ahead[1]).toBeCloseTo(-1.7, 1);
    // One looks west: the north lies on the right.
    expect(seen(VIEWER.east, VIEWER.north + 100, VIEWER.high)[0]).toBeCloseTo(100, 3);
    expect(sideOf(BEARING)).toBe(0);
    expect(sideOf(BEARING - 190)).toBeCloseTo(170, 9);
  });

  it('has the roof left of the board and the guard with his fire right of it, inside a 16:9 picture', () => {
    expect(RIDGE.from).toBeLessThan(-SCREEN);
    expect(RIDGE.to).toBeLessThan(-BOARD - 8);
    const [man, fire] = [looks(seen(GUARD.east, GUARD.north, CORNER.high)), looks(seen(FIRE.east, FIRE.north, CORNER.high + FIRE.tall))];
    for (const [side] of [man, fire]) {
      expect(side).toBeGreaterThan(BOARD + 4);
      expect(side).toBeLessThan(SCREEN - 5);
    }
    // The fire burns between him and the board: it lights the side of him that one sees.
    expect(fire[0]).toBeLessThan(man[0] - 5);
    // Both stand below the horizon, inside the pictures.
    for (const [, up] of [man, fire]) expect(up).toBeLessThan(0);
    expect(Math.tan(man[1] * RAD)).toBeGreaterThan(FAR.from);
  });
});

describe('the night', () => {
  const palette = new Palette(HOURS);

  it('goes on from a quarter past four to the morning, never back', () => {
    expect(HOURS[0]!.clock).toBe(NIGHT.clock);
    expect([hourAt(0), hourAt(1), hourAt(2)]).toEqual([0, 1, 1]);
    for (let g = 0.01; g <= 1; g += 0.01) expect(hourAt(g)).toBeGreaterThanOrEqual(hourAt(g - 0.01));
    let [clock, sun] = [0, -90];
    for (let h = 0; h <= 1.0001; h += 0.02) {
      palette.set(h);
      expect(palette.amount.clock).toBeGreaterThan(clock);
      expect(palette.amount.sun).toBeGreaterThan(sun);
      ({ clock, sun } = palette.amount);
    }
    // Two fifths of a run belong to the moon; two thirds of it are over when the sun comes up.
    palette.set(hourAt(0.4));
    expect(palette.amount.sun).toBeLessThan(-8);
    palette.set(hourAt(0.72));
    expect(palette.amount.sun).toBeGreaterThan(0);
  });

  it('lets the moon go down, to the right, and be gone before the sun is there', () => {
    let before = moonAt(HOURS[0]!.clock);
    for (let clock = HOURS[0]!.clock + 0.1; clock < 8; clock += 0.1) {
      const now = moonAt(clock);
      expect(now[0]).toBeGreaterThan(before[0]);
      expect(now[1]).toBeLessThan(before[1]);
      before = now;
    }
    for (const [clock, side, up] of MOON_PATH) {
      const at = moonAt(clock);
      expect([at[0], at[1]]).toEqual([expect.closeTo(side, 6), expect.closeTo(up, 6)]);
    }
    // At the beginning all of it stands over the roof on the left, and none of it behind the board.
    const [side, up] = moonAt(NIGHT.clock);
    expect(side + MOON_SIZE).toBeLessThan(-BOARD - 3);
    expect(up - MOON_SIZE).toBeGreaterThan(1);
    for (let h = 0; h <= 1; h += 0.01) {
      palette.set(h);
      const [, high] = moonAt(palette.amount.clock);
      if (high < -MOON_SIZE) expect(palette.now.moon.length() * palette.amount.halo).toBeLessThan(0.02);
      if (palette.amount.sun > 1) expect(high).toBeLessThan(-MOON_SIZE);
    }
  });

  it('puts out the lanterns, the fires of the keep and the stars as the sky grows bright', () => {
    let before = { lamps: 2, castle: 2, watch: 2, stars: 2 };
    for (let h = 0; h <= 1.0001; h += 0.02) {
      palette.set(h);
      const { lamps, castle, watch, stars: starry } = palette.amount;
      const now = { lamps, castle, watch, stars: starry };
      for (const k of Object.keys(now) as (keyof typeof now)[]) expect(now[k], k).toBeLessThanOrEqual(before[k]);
      before = now;
    }
    expect(before.lamps + before.castle + before.stars).toBe(0);
    // The guard's own fire answers every landing: it still burns in the morning.
    expect(before.watch).toBeGreaterThan(0.2);
    // No sun at night, no moon by day; and there is always some light.
    palette.set(0);
    expect(palette.now.key.length()).toBe(0);
    expect(palette.now.moon.length()).toBeGreaterThan(0.3);
    palette.set(1);
    expect(palette.now.moon.length()).toBe(0);
    for (const h of [0, 0.3, 0.46, 0.6, 1]) {
      palette.set(h);
      expect(palette.now.fill.length()).toBeGreaterThan(0.05);
    }
    expect(colorOf('#ffffff').toArray()).toEqual([1, 1, 1]);
  });

  it('has the sun come up behind the viewer, and mixes its two pictures', () => {
    expect(sunShares(-5)).toEqual([0, 0]);
    for (let up = 3; up <= 40; up += 0.5) {
      const [low, high] = sunShares(up);
      expect(low + high).toBeCloseTo(1, 6);
      expect(Math.min(low, high)).toBeGreaterThanOrEqual(0);
      expect(Math.abs(sunSide(up))).toBeGreaterThan(150);
    }
    SUNS.forEach(([compass, up], k) => {
      expect(sunShares(up)[k]).toBeCloseTo(1, 6);
      expect(sunSide(up)).toBeCloseTo(sideOf(compass), 6);
    });
  });

  /** Runs a clock for some seconds. */
  const run = (clock: NightClock, seconds: number, game: { progress: number; daylight?: number }, dt = 1 / 30): number => {
    for (let t = 0; t < seconds; t += dt) clock.update(dt, game);
    return clock.hour;
  };

  it('stands still in the menus, and begins at night with every run', () => {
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

  it('wheel round their pole as they do over the real castle', () => {
    for (const hours of [0.3, 1.1])
      for (let i = 0; i < stars.stars.length; i += 4 * 61) {
        const [side, up] = [stars.stars[i]!, stars.stars[i + 1]!];
        const at = skyDirection(side, up).applyQuaternion(skyTurned(HOURS[0]!.clock + hours));
        expect(at.distanceTo(later(side, up, hours)), `${side}, ${up} after ${hours} hours`).toBeLessThan(1e-3);
      }
    expect(POLE.length()).toBeCloseTo(1, 9);
  });

  it('are as many as the eye sees beside a full moon, and Spica stands next to it, as it did that night', () => {
    const { positions, sizes, colors } = starsOf(stars.stars, 1900);
    expect(sizes.length).toBeGreaterThan(500);
    for (let i = 0; i < sizes.length; i++) expect(Math.hypot(positions[i * 3]!, positions[i * 3 + 1]!, positions[i * 3 + 2]!)).toBeCloseTo(1900, 1);
    const all = Array.from({ length: sizes.length }, (_, i) => stars.stars.slice(i * 4, i * 4 + 4) as [number, number, number, number]);
    const mags = all.map((s) => s[2]);
    const [brightest, faintest] = [mags.indexOf(Math.min(...mags)), mags.indexOf(Math.max(...mags))];
    expect(sizes[brightest]!).toBeGreaterThan(sizes[faintest]!);
    expect(colors[brightest * 3 + 1]!).toBeGreaterThan(colors[faintest * 3 + 1]! * 2);
    const moon = skyDirection(...moonAt(NIGHT.clock));
    const beside = all.filter(([side, up]) => skyDirection(side, up).angleTo(moon) < 8 * RAD).sort((a, b) => a[2] - b[2])[0]!;
    // Of the first magnitude, and blue.
    expect(beside[2]).toBeLessThan(1.1);
    expect(beside[3]).toBeLessThan(-0.1);
    const [blue, orange] = [starColor(-0.2), starColor(1.6)];
    expect(blue[2]).toBeGreaterThan(blue[0]);
    expect(orange[0]).toBeGreaterThan(orange[2]);
  });
});

describe('the fire of the guard', () => {
  const FRAME = 1 / 60;

  it('flickers a little by itself', () => {
    let [least, most] = [9, 0];
    for (let t = 0; t < 60; t += FRAME) [least, most] = [Math.min(least, flickerAt(t)), Math.max(most, flickerAt(t))];
    expect(least).toBeGreaterThan(0.78);
    expect(most).toBeLessThan(1.22);
    expect(most - least).toBeGreaterThan(0.2);
  });

  it('leaps up at a landing, never in a flash, and sinks back', () => {
    const fire = new WatchFire();
    fire.stir(1);
    let [before, most, when] = [0, 0, 0];
    for (let t = 0; t < 6; t += FRAME) {
      fire.update(FRAME);
      expect(fire.leap - before).toBeLessThan(0.16);
      if (fire.leap > most) [most, when] = [fire.leap, t];
      before = fire.leap;
    }
    expect(most).toBeGreaterThan(0.7);
    expect(when).toBeGreaterThan(0.1);
    expect(when).toBeLessThan(0.5);
    expect(before).toBeLessThan(Math.exp(-5 / FALLS));
  });

  it('burns higher the harder something falls, and has a most', () => {
    const most = (strength: number, times: number): number => {
      const fire = new WatchFire();
      let top = 0;
      for (let k = 0; k < times; k++) {
        fire.stir(strength);
        for (let i = 0; i < 9; i++) {
          fire.update(FRAME);
          top = Math.max(top, fire.leap);
        }
      }
      return top;
    };
    expect(most(1, 1)).toBeGreaterThan(most(0.36, 1) * 2);
    expect(most(1, 100)).toBeGreaterThan(most(1, 1));
    expect(most(1, 100)).toBeLessThanOrEqual(MOST_LEAP);
  });
});

describe('the petals', () => {
  it('are shaken off trees that stand beside the blocks or behind them', () => {
    for (const { at, round } of BOUGHS) {
      // The blocks are fifteen and a half metres off; what is nearer than eighteen keeps away from them.
      if (-at[2] - round[2] < 18) expect(Math.abs(looks(at)[0])).toBeGreaterThan(BOARD + 15);
      expect(looks(at)[1]).toBeLessThan(5);
    }
  });
});

describe('a clear', () => {
  interface Bit { x: number; y: number; vx: number; vy: number; delay: number; life: number; size: number; shape: string; r: number; g: number; b: number }
  const cut = (lines: number, o: { reducedMotion?: boolean; intensityScale?: number; combo?: number } = {}): Bit[] => {
    const out: Bit[] = [];
    const ctx = { intensityScale: 1, reducedMotion: false, ...o, cols: 10, cellToWorld: (x: number, y: number) => ({ x: x - 4.5, y: y - 9.5, z: 0 }), bursts: { budget: (n: number) => Math.round(n), emit: (b: never) => out.push(b) } };
    const cells = Array.from({ length: lines * 10 }, (_, i) => ({ x: i % 10, y: Math.floor(i / 10), color: [0.6, 0.1, 1] }));
    petalCut.trigger(ctx as never, { cells, lines, intensity: lines / 4, combo: o.combo ?? 0, perfectClear: false, time: 0 } as never, {} as never);
    return out;
  };

  it('is a cut along the row, and then petals that are gone after three seconds', () => {
    const all = cut(2);
    const [petals, edge] = [all.filter((b) => b.shape === 'petal'), all.filter((b) => b.shape !== 'petal')];
    expect(petals.length).toBeGreaterThan(100);
    expect(petals.length).toBeGreaterThan(edge.length * 2);
    for (const b of all) {
      expect(b.delay + b.life).toBeLessThan(3.4);
      // Nothing is brighter than white: it would lose its colour.
      expect(Math.max(b.r, b.g, b.b)).toBeLessThanOrEqual(1);
    }
    // The blade goes from one wall to the other: what stands at its end falls apart last.
    const first = petals.filter((b) => b.y < -9 && b.x < -3.5).map((b) => b.delay);
    const last = petals.filter((b) => b.y < -9 && b.x > 3.5).map((b) => b.delay);
    expect(Math.abs(Math.min(...first) - Math.min(...last))).toBeGreaterThan(0.1);
    // Most of them have the colour of cherry blossom.
    expect(petals.filter((b) => b.r > b.g * 1.3 && b.r > b.b).length).toBeGreaterThan(petals.length * 0.6);
  });

  it('grows with the lines and the combo, and is less with reduced motion', () => {
    expect(cut(4).length).toBeGreaterThan(cut(1).length * 3);
    expect(cut(1, { combo: 8 }).length).toBeGreaterThan(cut(1).length);
    const [full, calm] = [cut(2), cut(2, { reducedMotion: true })];
    expect(calm.length).toBeLessThan(full.length * 0.7);
    expect(Math.max(...calm.map((b) => Math.hypot(b.vx, b.vy)))).toBeLessThan(Math.max(...full.map((b) => Math.hypot(b.vx, b.vy))));
    expect(cut(2, { intensityScale: 0.2 }).length).toBeLessThan(full.length * 0.4);
  });
});

describe('the manifest', () => {
  it('keeps the blocks in one colour', () => {
    const hues = Object.values(stage.blocks.palette).map((hex) => {
      const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
      const [most, least] = [Math.max(...c), Math.min(...c)];
      expect((most - least) / most).toBeGreaterThan(0.6);
      const h = c.indexOf(most) === 0 ? (c[1] - c[2]) / (most - least) : c.indexOf(most) === 1 ? 2 + (c[2] - c[0]) / (most - least) : 4 + (c[0] - c[1]) / (most - least);
      return ((h * 60) + 360) % 360;
    });
    const first = hues[0]!;
    for (const h of hues) expect(Math.min(Math.abs(h - first), 360 - Math.abs(h - first))).toBeLessThan(24);
    expect(clamp01(stage.intensity)).toBe(stage.intensity);
  });
});
