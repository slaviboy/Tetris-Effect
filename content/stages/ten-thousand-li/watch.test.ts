import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three/webgpu';
import { flames } from './beacons';
import { risingSparks } from './effects';
import seenFires from './fires.json';
import { HOURS, MENU_HOUR, NightClock, POLE, Palette, clamp01, colorOf, hourAt, skyDirection, skyTurned, sunShares, sunSide } from './hours';
import { BEARING, EARTH, FRONT, MOON, REACH, SUNS, TOWER, VIEWER, seen, sideOf } from './place';
import { FIRES, NEAR, SMOKE, answersAfter, burns, firesFor, guns, lasts, type Times } from './signals';
import { starColor, starsOf } from './sky';
import stage from './stage.json';
import stars from './stars.json';

const RAD = Math.PI / 180;
const TIMES: Times = { gap: 0.42, hold: 4.6, fall: 2.6, pace: 0.95 };

describe('the place', () => {
  it('has the near tower left of the board, whole in the picture', () => {
    const [x, y, z] = seen(TOWER.east, TOWER.north, TOWER.roof);
    const side = Math.atan2(x, -z) / RAD;
    // The board reaches nine degrees to each side, the piece that is held hangs at up to seventeen, higher up.
    expect(side).toBeLessThan(-17);
    expect(side).toBeGreaterThan(-32);
    const away = Math.hypot(x, z);
    expect(away).toBeCloseTo(NEAR, -0.5);
    expect(Math.atan2(y, away) / RAD).toBeGreaterThan(5);
    expect(Math.atan2(y, away) / RAD).toBeLessThan(16);
    expect(seen(TOWER.east, TOWER.north, TOWER.foot)[1]).toBeLessThan(0);
  });

  it('turns the map the right way round, and lets the earth curve away', () => {
    const ahead = seen(VIEWER.east + Math.sin(BEARING * RAD) * 5000, VIEWER.north + Math.cos(BEARING * RAD) * 5000, VIEWER.high);
    expect(Math.abs(ahead[0])).toBeLessThan(1e-6);
    expect(ahead[2]).toBeCloseTo(-5000, 6);
    expect(ahead[1]).toBeCloseTo(-1.7, 1);
    // The east lies on the right.
    expect(seen(VIEWER.east + 100, VIEWER.north, VIEWER.high)[0]).toBeGreaterThan(90);
    expect(sideOf(BEARING)).toBe(0);
    expect(sideOf(BEARING - 190)).toBeCloseTo(170, 9);
  });

  it('has the sun come up beside the picture and the moon behind the viewer', () => {
    // The edge of a wide screen is 42 degrees off, that of the picture 45.
    for (const [side] of SUNS) expect(side).toBeGreaterThan(Math.atan(FRONT.side) / RAD + 20);
    // In the middle of October the sun comes up a little south of the east.
    const compass = SUNS[0][0] + BEARING;
    expect(compass).toBeGreaterThan(94);
    expect(compass).toBeLessThan(106);
    expect(Math.abs(MOON[0])).toBeGreaterThan(100);
  });
});

describe('the night', () => {
  const palette = new Palette(HOURS);

  it('goes on from one in the morning to the forenoon, never back', () => {
    expect(hourAt(0)).toBe(0);
    expect(hourAt(1)).toBe(1);
    expect(hourAt(2)).toBe(1);
    for (let g = 0.01; g <= 1; g += 0.01) expect(hourAt(g)).toBeGreaterThanOrEqual(hourAt(g - 0.01));
    let [clock, sun] = [0, -90];
    for (let h = 0; h <= 1.0001; h += 0.02) {
      palette.set(h);
      expect(palette.amount.clock).toBeGreaterThan(clock);
      expect(palette.amount.sun).toBeGreaterThan(sun);
      ({ clock, sun } = palette.amount);
    }
    // The first half of a run belongs to the torches, and two thirds of it are over when the sun comes up.
    palette.set(hourAt(0.5));
    expect(palette.amount.sun).toBeLessThan(-6);
    palette.set(hourAt(0.72));
    expect(palette.amount.sun).toBeGreaterThan(0);
  });

  it('puts out the torches and the stars as the sky grows bright', () => {
    let before = { lamps: 2, stars: 2 };
    for (let h = 0; h <= 1.0001; h += 0.02) {
      palette.set(h);
      const { lamps, stars: starry } = palette.amount;
      expect(lamps).toBeLessThanOrEqual(before.lamps);
      expect(starry).toBeLessThanOrEqual(before.stars);
      before = { lamps, stars: starry };
    }
    expect(before.lamps + before.stars).toBe(0);
    palette.set(0);
    expect([palette.amount.lamps, palette.amount.stars]).toEqual([1, 1]);
    // No sun at night, no moon by day; and there is always some light.
    expect(palette.now.key.length()).toBe(0);
    expect(palette.now.moon.length()).toBeGreaterThan(0.3);
    palette.set(1);
    expect(palette.now.moon.length()).toBe(0);
    for (const h of [0, 0.3, 0.46, 0.6, 1]) {
      palette.set(h);
      expect(palette.now.fill.length()).toBeGreaterThan(0.1);
    }
    expect(colorOf('#ffffff').toArray()).toEqual([1, 1, 1]);
  });

  it('mixes the three pictures of sunlight, all of it once the sun is up', () => {
    const shares = new Vector3();
    expect(sunShares(-5, shares).length()).toBe(0);
    for (let up = 2; up <= 24; up += 0.5) {
      sunShares(up, shares);
      expect(shares.x + shares.y + shares.z).toBeCloseTo(1, 6);
      expect(Math.min(...shares.toArray())).toBeGreaterThanOrEqual(0);
    }
    SUNS.forEach(([side, up], k) => {
      expect(sunShares(up, shares).toArray()[k]).toBeCloseTo(1, 6);
      expect(sunSide(up)).toBeCloseTo(side, 6);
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

  it('wheel round their pole as they do over the real Wall', () => {
    for (const hours of [0.5, 3.2, 4.7])
      for (let i = 0; i < stars.stars.length; i += 4 * 97) {
        const [side, up] = [stars.stars[i]!, stars.stars[i + 1]!];
        const at = skyDirection(side, up).applyQuaternion(skyTurned(HOURS[0]!.clock + hours));
        expect(at.distanceTo(later(side, up, hours)), `${side}, ${up} after ${hours} hours`).toBeLessThan(1e-3);
      }
  });

  it('stand still where the Pole Star is', () => {
    let [nearest, at] = [9, -1];
    for (let i = 0; i < stars.stars.length; i += 4) {
      if (stars.stars[i + 2]! > 2.3) continue;
      const far = skyDirection(stars.stars[i]!, stars.stars[i + 1]!).distanceTo(POLE);
      if (far < nearest) [nearest, at] = [far, i];
    }
    // Less than a degree from the pole today: Polaris.
    expect(nearest).toBeLessThan(0.018);
    const home = skyDirection(stars.stars[at]!, stars.stars[at + 1]!);
    expect(home.clone().applyQuaternion(skyTurned(HOURS.at(-1)!.clock)).distanceTo(home)).toBeLessThan(0.036);
  });

  it('are as many as the eye sees, the bright ones larger and brighter', () => {
    const { positions, sizes, colors } = starsOf(stars.stars, 2150);
    expect(sizes.length).toBeGreaterThan(1200);
    for (let i = 0; i < sizes.length; i++) expect(Math.hypot(positions[i * 3]!, positions[i * 3 + 1]!, positions[i * 3 + 2]!)).toBeCloseTo(2150, 1);
    const mags = Array.from({ length: sizes.length }, (_, i) => stars.stars[i * 4 + 2]!);
    const [brightest, faintest] = [mags.indexOf(Math.min(...mags)), mags.indexOf(Math.max(...mags))];
    expect(sizes[brightest]!).toBeGreaterThan(sizes[faintest]! * 1.8);
    expect(colors[brightest * 3 + 1]!).toBeGreaterThan(colors[faintest * 3 + 1]! * 4);
    const [blue, orange] = [starColor(-0.2), starColor(1.6)];
    expect(blue[2]).toBeGreaterThan(blue[0]);
    expect(orange[0]).toBeGreaterThan(orange[2]);
  });
});

describe('the signals', () => {
  it('tell the lines: one fire for each, five for an empty field', () => {
    expect([0, 1, 2, 3, 4].map((lines) => firesFor(lines, false))).toEqual([0, 1, 2, 3, 4]);
    expect(firesFor(1, true)).toBe(FIRES);
    expect(firesFor(4, true)).toBe(FIRES);
  });

  it('burn up one after the other, never in a flash, and go down together', () => {
    for (let k = 0; k < 4; k++) {
      let [before, most, when] = [0, 0, 0];
      for (let t = 0; t < 14; t += 1 / 60) {
        const now = burns(t, k, 4, TIMES);
        expect(now - before).toBeLessThan(0.09);
        if (now > most) [most, when] = [now, t];
        before = now;
      }
      expect(most).toBeGreaterThan(1.4);
      expect(when).toBeGreaterThan(k * TIMES.gap + 0.4);
      expect(burns(3 * TIMES.gap + TIMES.hold + TIMES.fall + 0.01, k, 4, TIMES)).toBe(0);
    }
    // A fifth fire is not lit for four lines.
    for (let t = 0; t < 14; t += 0.1) expect(burns(t, 4, 4, TIMES)).toBe(0);
  });

  it('go from tower to tower as far as one can see', () => {
    expect(answersAfter(NEAR, TIMES.pace)).toBe(0);
    expect(answersAfter(20, TIMES.pace)).toBe(0);
    const towers = seenFires.fires.map(([x, , w]) => Math.hypot(x!, w!)).sort((a, b) => a - b);
    expect(towers.length).toBeGreaterThan(6);
    expect(towers[0]!).toBeCloseTo(NEAR, -0.5);
    const answers = towers.map((far) => answersAfter(far, TIMES.pace));
    for (let i = 1; i < answers.length; i++) expect(answers[i]!).toBeGreaterThanOrEqual(answers[i - 1]!);
    // The second tower answers after a breath, the last one while the near one still burns.
    expect(answers[1]!).toBeGreaterThan(0.8);
    expect(answers.at(-1)!).toBeLessThan(TIMES.hold);
    expect(lasts(5, towers.at(-1)!, TIMES)).toBeGreaterThan(answers.at(-1)! + 4 * TIMES.gap + TIMES.hold + TIMES.fall + SMOKE - 0.01);
  });

  it('are heard: a gun for every fire, then the next towers, later and weaker', () => {
    const all = guns(3, [61, 260, 700], TIMES);
    expect(all).toHaveLength(9);
    for (let i = 1; i < all.length; i++) expect(all[i]!.at).toBeGreaterThanOrEqual(all[i - 1]!.at);
    const of = (tower: number): (typeof all)[number][] => all.filter((g) => g.tower === tower);
    expect(of(0).map((g) => g.at)).toEqual([0, 0.42, 0.84]);
    for (const tower of [1, 2]) {
      expect(of(tower)[0]!.gain).toBeLessThan(of(tower - 1)[0]!.gain);
      // Sound needs its time as well.
      expect(of(tower)[0]!.at).toBeGreaterThan(answersAfter([61, 260, 700][tower]!, TIMES.pace) + [61, 260, 700][tower]! / 341);
    }
    for (const g of all) expect(g.gain > 0 && g.gain <= 1).toBe(true);
  });
});

describe('the fires that can be seen', () => {
  const all = flames(0.75, 4.4);

  it('are torches along the Wall, and five places on every tower', () => {
    expect(all.filter((o) => o.kind === 1)).toHaveLength(seenFires.fires.length * FIRES);
    expect(all.filter((o) => o.kind === 0)).toHaveLength(seenFires.torches.length);
    expect(seenFires.torches.length).toBeGreaterThan(60);
    for (const o of all) {
      expect(o.far).toBeGreaterThan(10);
      expect(o.far).toBeLessThan(REACH[1]);
      // Nothing burns behind the board where the pieces lie: what is near keeps off it.
      const side = Math.abs(Math.atan2(o.at[0], -o.at[2]) / RAD);
      if (o.far < 150 && o.kind === 1) expect(side).toBeGreaterThan(12);
    }
  });

  it('stand side by side, far enough apart to be counted', () => {
    const near = all.filter((o) => o.kind === 1 && o.far < 100).sort((a, b) => a.index - b.index);
    expect(near).toHaveLength(FIRES);
    for (let k = 1; k < FIRES; k++) {
      const [a, b] = [near[k - 1]!, near[k]!];
      expect(b.at[0]).toBeGreaterThan(a.at[0]);
      expect(Math.hypot(b.at[0] - a.at[0], b.at[2] - a.at[2])).toBeGreaterThan(1.8);
    }
  });
});

describe('a clear', () => {
  it('goes up in sparks that the wind takes to the right', () => {
    const out: { x: number; vx: number; vy: number; delay: number; life: number; r: number; g: number; b: number }[] = [];
    const ctx = { intensityScale: 1, reducedMotion: false, cols: 10, cellToWorld: (x: number, y: number) => ({ x: x - 4.5, y: y - 9.5, z: 0 }), bursts: { budget: (n: number) => Math.round(n), emit: (o: never) => out.push(o) } };
    const cells = Array.from({ length: 20 }, (_, i) => ({ x: i % 10, y: Math.floor(i / 10), color: [1, 0.1, 0.1] }));
    risingSparks.trigger(ctx as never, { cells, lines: 2, intensity: 0.5, combo: 0, perfectClear: false, time: 0 } as never, {} as never);
    expect(out.length).toBeGreaterThan(60);
    for (const o of out) {
      expect(o.vx).toBeGreaterThan(0);
      expect(o.vy).toBeGreaterThan(0);
      expect(o.delay + o.life).toBeLessThan(3.2);
      expect(Math.max(o.r, o.g, o.b)).toBeLessThanOrEqual(1.3);
    }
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
