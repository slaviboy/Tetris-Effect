import { Quaternion, Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { BREATHS, RUN, breathAt, runAt } from './air';
import { FLOCK, MOST_CRANES, craneAt, flightsFor, paperOf, placeOn } from './flights';
import { HOURS, MENU_HOUR, NightClock, Palette, hourAt, hourSchema, moonShares, moonSide, moonUp, skyDirection, skyTurned, sunShares, sunSide, sunUp } from './hours';
import { LAKE, MOONS, NIGHT, OVER, SUNS, VIEWER, VIEWS, seen, sideOf } from './place';
import { starColor, starsOf } from './sky';
import list from './stars.json';

const run = (rand: number[]): (() => number) => {
  let i = 0;
  return () => rand[i++ % rand.length]!;
};

describe('the morning over Crater Lake', () => {
  it('goes from the night to the morning without ever turning back', () => {
    for (const h of HOURS) expect(hourSchema.parse(h)).toEqual(h);
    expect(HOURS[0]!.at).toBe(0);
    expect(HOURS.at(-1)!.at).toBe(1);
    for (let i = 1; i < HOURS.length; i++) {
      expect(HOURS[i]!.at).toBeGreaterThan(HOURS[i - 1]!.at);
      expect(HOURS[i]!.clock).toBeGreaterThan(HOURS[i - 1]!.clock);
    }
    let last = -1;
    for (let gone = 0; gone <= 1; gone += 0.01) {
      expect(hourAt(gone)).toBeGreaterThan(last - 1e-9);
      last = hourAt(gone);
    }
    expect(hourAt(0)).toBe(0);
    expect(hourAt(1)).toBe(1);
  });

  it('lets the moon go down before the sun comes up, on the other side of the sky', () => {
    const palette = new Palette(HOURS);
    palette.set(0);
    expect(moonUp(palette.amount.clock)).toBeGreaterThan(14);
    expect(sunUp(palette.amount.clock)).toBeLessThan(-18);
    // Ahead to the right of the board, where one can see it, and always on its way down to the right.
    let [side, up] = [moonSide(palette.amount.clock), moonUp(palette.amount.clock)];
    for (let hour = 0.05; hour <= 0.6; hour += 0.05) {
      palette.set(hour);
      const [s, u] = [moonSide(palette.amount.clock), moonUp(palette.amount.clock)];
      expect(s).toBeGreaterThanOrEqual(side);
      expect(u).toBeLessThan(up);
      [side, up] = [s, u];
    }
    palette.set(0.7);
    expect(moonUp(palette.amount.clock)).toBeLessThan(0);
    expect(sunUp(palette.amount.clock)).toBeGreaterThan(0);
    // The sun stays behind the viewer all morning.
    for (let u = -20; u < 25; u++) expect(skyDirection(sunSide(u), 0).z).toBeGreaterThan(0.5);
  });

  it('shares sun and moon among the pictures of their light', () => {
    for (const [i, [, high]] of SUNS.entries()) expect(sunShares(high).toArray()[i]).toBeGreaterThan(i ? 0.99 : 0.5);
    for (let up = 1.4; up < 25; up += 0.5) expect(sunShares(up).toArray().reduce((a, b) => a + b)).toBeCloseTo(1, 5);
    expect(sunShares(-1).toArray()).toEqual([0, 0, 0, 0]);
    expect(moonShares(MOONS[0][1])[0]).toBeCloseTo(1, 5);
    expect(moonShares(MOONS[1][1])[1]).toBeCloseTo(1, 5);
    expect(moonShares(-1)).toEqual([0, 0]);
  });

  it('turns the stars about the pole, and not at all at the hour their list was made for', () => {
    expect(skyTurned(NIGHT.clock).angleTo(new Quaternion())).toBeCloseTo(0, 6);
    // To the south the stars go to the right, as the moon does.
    const south = skyDirection(sideOf(180), 40);
    const later = south.clone().applyQuaternion(skyTurned(NIGHT.clock + 1));
    const right = new Vector3(0, 1, 0).cross(south).negate();
    expect(later.sub(south).dot(right)).toBeGreaterThan(0.1);
  });

  it('counts on by itself in a run and shows its best hour in the menus', () => {
    const clock = new NightClock();
    expect(clock.update(0.016, { progress: 0, daylight: 1 })).toBe(MENU_HOUR);
    expect(clock.update(0.016, { progress: 0, daylight: 0 })).toBeLessThan(MENU_HOUR);
    for (let i = 0; i < 600; i++) clock.update(0.1, { progress: 0, daylight: 0 });
    expect(clock.hour).toBeLessThan(0.1);
    clock.cleared(40);
    for (let i = 0; i < 600; i++) clock.update(0.1, { progress: 0, daylight: 0.2 });
    expect(clock.hour).toBeCloseTo(hourAt(0.5), 1);
  });

  it('knows its place: half a kilometre over the water, the pictures wide enough for the lake', () => {
    expect(seen(VIEWER.east, VIEWER.north, LAKE)).toEqual([0, -OVER, expect.closeTo(0, 6)]);
    // Straight ahead on the map is straight ahead in the picture.
    const a = (256 * Math.PI) / 180;
    const p = seen(VIEWER.east + Math.sin(a) * 1000, VIEWER.north + Math.cos(a) * 1000, VIEWER.high);
    expect(p[0]).toBeCloseTo(0, 6);
    expect(p[2]).toBeCloseTo(-1000, 6);
    // What the lake mirrors begins where the lake ends.
    expect(-VIEWS.below.from).toBeGreaterThanOrEqual(-0.06);
    expect(VIEWS.below.to).toBeGreaterThanOrEqual(-VIEWS.ahead.from);
  });

  it('has real stars', () => {
    expect(list.stars.length % 4).toBe(0);
    const { positions, sizes, colors } = starsOf(list.stars, 100);
    expect(sizes.length).toBe(list.stars.length / 4);
    for (let i = 0; i < sizes.length; i++) expect(Math.hypot(positions[i * 3]!, positions[i * 3 + 1]!, positions[i * 3 + 2]!)).toBeCloseTo(100, 2);
    expect(Math.min(...colors)).toBeGreaterThan(0);
    expect(starColor(-0.3)[2]).toBeGreaterThan(starColor(-0.3)[0]);
    expect(starColor(1.6)[0]).toBeGreaterThan(starColor(1.6)[2]);
  });
});

describe('what the player does to it', () => {
  it('sends a light through the folds that slows down and goes out', () => {
    expect(runAt(0)).toEqual({ reach: 0, left: 0 });
    expect(runAt(RUN.seconds)).toEqual({ reach: 0, left: 0 });
    let last = 0;
    for (let t = 0.1; t < RUN.seconds; t += 0.1) {
      const { reach, left } = runAt(t);
      expect(reach).toBeGreaterThan(last);
      expect(reach).toBeLessThan(RUN.reach);
      expect(left).toBeGreaterThanOrEqual(0);
      expect(left).toBeLessThanOrEqual(1);
      last = reach;
    }
    expect(breathAt(BREATHS.seconds / 2).reach).toBeGreaterThan(BREATHS.reach / 2);
    expect(breathAt(BREATHS.seconds + 1).left).toBe(0);
  });

  it('sends up more cranes for more lines, and never more than there is room for', () => {
    const many = [1, 2, 3, 4].map((lines) => flightsFor(lines, run([0.3, 0.8, 0.1, 0.6])).length);
    expect(many).toEqual(FLOCK.slice(1));
    expect(FLOCK[4]).toBeLessThanOrEqual(MOST_CRANES);
    expect(flightsFor(0, run([0.5]))).toEqual([]);
    expect(flightsFor(4, run([0.5]), 0.1).length).toBe(4);
    expect(flightsFor(1, run([0.5]), 0).length).toBe(1);
  });

  it('gives them four kinds of paper', () => {
    expect([0, 0.41, 0.7, 0.99, 1].map(paperOf)).toEqual([0, 1, 2, 3, 3]);
  });

  it('never lets a crane fly before or behind the board', () => {
    const at = new Vector3();
    for (let n = 0; n < 200; n++) {
      const lots = [n * 0.137, n * 0.291, n * 0.617, n * 0.733].map((v) => v % 1);
      const flight = flightsFor(2, run(lots))[n % 2]!;
      for (let s = 0; s <= 1; s += 0.02) {
        placeOn(flight, s, at);
        // As the eye sees it (it stands 31 m before the board): beside the board's edge, on its own side.
        const across = (at.x * 31) / (31 - at.z);
        expect(across * flight.side, `${JSON.stringify(flight)} at ${s}`).toBeGreaterThan(at.y > 12 || at.z < -60 ? 4 : 5.6);
        expect(at.z).toBeLessThan(0);
      }
    }
  });

  it('turns them head first and lets them come and go softly', () => {
    const [flight] = flightsFor(1, run([0.4]));
    const [at, turn, next] = [new Vector3(), new Quaternion(), new Vector3()];
    expect(craneAt(flight!, -1, at, turn).there).toBe(0);
    expect(craneAt(flight!, flight!.wait + flight!.lasts, at, turn).there).toBe(0);
    for (let s = 0.1; s < 0.85; s += 0.05) {
      const { there, wings } = craneAt(flight!, flight!.wait + s * flight!.lasts, at, turn);
      expect(there).toBeGreaterThan(0.95);
      expect(Math.abs(wings)).toBeLessThan(1);
      expect(turn.length()).toBeCloseTo(1, 5);
      placeOn(flight!, s + 0.01, next);
      const way = next.sub(at).normalize();
      expect(new Vector3(0, 0, -1).applyQuaternion(turn).dot(way)).toBeGreaterThan(0.6);
      expect(new Vector3(0, 1, 0).applyQuaternion(turn).y).toBeGreaterThan(0.5);
    }
  });
});
