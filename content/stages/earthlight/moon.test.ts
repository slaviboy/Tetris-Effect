import { Quaternion, Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { fountains, grainsAt } from './dust';
import { FALL, FALLS, FOUNTAIN, GRAINS, HOP, RINGS, SITES, Sites, flightOf, ringAt, shadowAt, shadowsOf, throwFor } from './falls';
import { earthAxes, grainOf, starColor, starsOf } from './heaven';
import { HOURS, MENU_HOUR, NightClock, Palette, bounceShares, dayOf, hourAt, hourOf, hourSchema, keyShares, keysAt, skyTurned, sunDirection, toPole } from './hours';
import { BOUNCES, CLOSER, DAYS, DUST, EARTH, GREAT, KEYS, MARGIN, SMALL, STARS_A_DAY, UP, VIEWER, VIEWS, angles, earthWay, keyDay, mapOf, poleWay, seen, seenWay, skyWay, sunLon, sunWay, upAt, wayOf, type Way } from './place';
import list from './stars.json';

const dot = (a: Way, b: Way): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const between = (a: Way, b: Way): number => (Math.acos(Math.min(1, dot(a, b))) * 180) / Math.PI;

describe('the place near the south pole of the Moon', () => {
  it('knows its way from the map to the picture and back', () => {
    const u = upAt(-43_000, 121_000);
    expect(Math.hypot(...u)).toBeCloseTo(1, 9);
    const [x, y] = mapOf(u);
    expect(x).toBeCloseTo(-43_000, 3);
    expect(y).toBeCloseTo(121_000, 3);
    const w = wayOf(77, -12);
    const back = poleWay(seenWay(w));
    for (let i = 0; i < 3; i++) expect(back[i]).toBeCloseTo(w[i]!, 9);
    expect(seen(VIEWER.x, VIEWER.y, VIEWER.high).every((v) => Math.abs(v) < 1e-6)).toBe(true);
    expect(seenWay(UP)[1]).toBeCloseTo(1, 9);
    const [a, b, c] = toPole();
    const v = seenWay(w);
    expect([a, b, c].map((r) => r.x * v[0] + r.y * v[1] + r.z * v[2])[1]).toBeCloseTo(w[1], 9);
  });

  it('has the Earth to the right of the board, a hand over the rim', () => {
    const [side, up] = angles(seenWay(earthWay()));
    expect(side).toBeGreaterThan(20);
    expect(side).toBeLessThan(30);
    expect(up).toBeGreaterThan(5);
    expect(up).toBeLessThan(9);
    // Which stands, for who is there, over the meridian that faces it.
    expect(Math.abs(EARTH.lon)).toBeLessThan(8);
  });

  it('puts the sun where JPL had it: opposite the Earth at new moon, and round behind the viewer', () => {
    expect(between(sunWay(0), wayOf(EARTH.lon, 1.48))).toBeGreaterThan(178);
    for (let day = DAYS[0]; day <= DAYS[1]; day += 0.4) {
      const at = sunDirection(day);
      expect(at.length()).toBeCloseTo(1, 6);
      expect(at.z, `day ${day}`).toBeGreaterThan(-0.25);
      expect(sunLon(day + 0.1)).toBeLessThan(sunLon(day));
    }
    // It never climbs high there.
    expect(angles(seenWay(sunWay(DAYS[1])))[1]).toBeLessThan(9);
  });

  it('has the sky of that week: the sun in the Twins, the Earth before the Archer beside the middle of the Milky Way', () => {
    // Right ascension and declination of the sun at noon of 25 June 2025.
    expect(between(skyWay(94.55, 23.38), sunWay(0))).toBeLessThan(0.5);
    expect(between(skyWay(266.4, -29), earthWay())).toBeLessThan(9);
    // Two stars keep their distance: from Antares to Shaula it is 17.6 degrees.
    expect(between(skyWay(247.35, -26.43), skyWay(263.4, -37.1))).toBeCloseTo(17.3, 0);
    // From the south pole of the Moon the Earth stands on its head.
    const [north, first, second] = earthAxes();
    expect(north.y).toBeLessThan(-0.85);
    expect(first.dot(second)).toBeCloseTo(0, 3);
    expect(first.clone().cross(second).dot(north)).toBeCloseTo(1, 3);
  });

  it('turns the stars with the sun, only a little faster', () => {
    expect(skyTurned(0).angleTo(new Quaternion())).toBeCloseTo(0, 6);
    // What stood behind the sun on the first noon has overtaken it a day later by about one degree.
    const star = new Vector3(...seenWay(skyWay(94.55, 23.38))).applyQuaternion(skyTurned(1));
    const later = sunDirection(1);
    expect((star.angleTo(later) * 180) / Math.PI).toBeCloseTo(STARS_A_DAY - 12.2, 0);
  });
});

describe('nine days', () => {
  it('go from the full Earth to the sun without ever turning back', () => {
    for (const h of HOURS) expect(hourSchema.parse(h)).toEqual(h);
    expect(HOURS[0]!.at).toBe(0);
    expect(HOURS.at(-1)!.at).toBe(1);
    for (let i = 1; i < HOURS.length; i++) {
      expect(HOURS[i]!.at).toBeGreaterThan(HOURS[i - 1]!.at);
      // The Earth wanes while the sun comes.
      expect(HOURS[i]!.earthlight).toBeLessThan(HOURS[i - 1]!.earthlight);
    }
    let last = -1;
    for (let gone = 0; gone <= 1.0001; gone += 0.01) {
      expect(hourAt(gone)).toBeGreaterThan(last - 1e-9);
      last = hourAt(gone);
    }
    expect(hourAt(0)).toBeCloseTo(0, 6);
    expect(hourAt(1)).toBeCloseTo(1, 6);
    expect(dayOf(hourOf(3.3))).toBeCloseTo(3.3, 9);
    const palette = new Palette(HOURS);
    const blue = palette.now.blue.z;
    palette.set(1);
    expect(palette.now.blue.z).toBeLessThan(blue);
  });

  it('shares every moment between two of the known hours', () => {
    for (let k = 0; k < KEYS; k++) expect(keyShares(keyDay(k))[k]).toBeCloseTo(1, 6);
    for (let day = DAYS[0]; day <= DAYS[1]; day += 0.13) {
      const shares = keyShares(day);
      expect(shares.reduce((a, b) => a + b)).toBeCloseTo(1, 6);
      expect(shares.filter((s) => s > 0).length).toBeLessThanOrEqual(2);
      expect(keysAt(day).first).toBeLessThanOrEqual(KEYS - 2);
    }
    expect(bounceShares(0, BOUNCES).length()).toBe(0);
    expect(bounceShares(BOUNCES[1], BOUNCES).y).toBeCloseTo(1, 6);
    // Between two known hours the sun moves by less than what the pictures can tell, so no edge of shadow jumps.
    expect(12.2 * (keyDay(1) - keyDay(0)) * Math.sin((12 * Math.PI) / 180)).toBeLessThan(2 * MARGIN);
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

  it('has real stars, and a river of faint ones', () => {
    expect(list.stars.length % 4).toBe(0);
    expect(list.grain.length % 3).toBe(0);
    for (const { positions, sizes, colors } of [starsOf(list.stars, 100), grainOf(list.grain, 100)]) {
      expect(sizes.length).toBeGreaterThan(1000);
      for (let i = 0; i < sizes.length; i += 7) expect(Math.hypot(positions[i * 3]!, positions[i * 3 + 1]!, positions[i * 3 + 2]!)).toBeCloseTo(100, 2);
      expect(Math.min(...colors.slice(0, 3000))).toBeGreaterThan(0);
    }
    expect(starColor(-0.3)[2]).toBeGreaterThan(starColor(-0.3)[0]);
    expect(starColor(1.6)[0]).toBeGreaterThan(starColor(1.6)[2]);
  });
});

describe('what the player does to it', () => {
  it('sends a ring through the ground that runs evenly and dies away', () => {
    expect(ringAt(0)).toEqual({ reach: 0, left: 0 });
    expect(ringAt(RINGS.seconds + 0.1).left).toBe(0);
    expect(ringAt(2).reach - ringAt(1).reach).toBeCloseTo(RINGS.speed, 6);
    for (let t = 0.3; t < RINGS.seconds - 0.1; t += 0.1) expect(ringAt(t).left).toBeGreaterThan(ringAt(t + 0.1).left);
  });

  it('lets things fall as they do there, only about eight times as fast', () => {
    expect(Math.sqrt(FALL / 1.62)).toBeCloseTo(8, 0);
    // Thrown so that it comes a hundred metres high, a grain is as long in the air as it needs up and down.
    expect((throwFor(100) * flightOf(throwFor(100))) / 4).toBeCloseTo(100, 6);
    expect(flightOf(throwFor(HOP.most))).toBeLessThan(5);
    // Whatever a stone throws up has come down before its fountain is put away.
    for (const kind of ['great', 'small'] as const) expect(flightOf(FOUNTAIN[kind].speed)).toBeLessThanOrEqual(FOUNTAIN[kind].seconds + 4);
  });

  it('drops a stone for every line, more in a chain, and a great one for four', () => {
    const sites = new Sites();
    expect([1, 2, 3].map((n) => sites.for(n, false).length)).toEqual([1, 2, 3]);
    expect(sites.for(1, false, 9)).toHaveLength(4);
    expect(sites.for(3, false, 9).length).toBeLessThanOrEqual(FALLS.small);
    const four = sites.for(4, true);
    expect(four.filter((s) => s.great)).toHaveLength(1);
    expect(four[0]!.great).toBe(true);
    for (const s of four) expect(s.site).toBeLessThan(SITES.length);
    // Two great ones after one another fall in different places, and small ones never where the great ones do.
    const [a, b] = [sites.next(true), sites.next(true)];
    expect(a).not.toBe(b);
    for (let i = 0; i < 25; i++) expect(sites.next(false)).toBeGreaterThanOrEqual(GREAT.length);
  });

  it('lets them fall beside the board, on ground one can see', () => {
    expect(SITES).toHaveLength(GREAT.length + SMALL.length);
    for (const [x, y, z] of SITES) {
      const side = Math.abs((Math.atan2(x, -z) * 180) / Math.PI);
      expect(side).toBeGreaterThan(14);
      expect(side).toBeLessThan(41);
      expect(y / Math.hypot(x, z)).toBeLessThan(-0.09);
      expect(y / -z).toBeGreaterThan(VIEWS.ahead.from);
    }
  });

  it('knows how high the shadow lies over every grain at every hour', () => {
    expect(GRAINS).toHaveLength(DUST.most);
    for (const n of [0, 5, 40, 2000]) {
      const all = shadowsOf(n);
      expect(all).toHaveLength(KEYS);
      expect(shadowAt(n, 3, 0)).toBe(all[3]);
      expect(shadowAt(n, 3, 1)).toBe(all[4]);
      expect(all.every((v) => v >= 0)).toBe(true);
      // Nothing down there is lit on the first day.
      expect(all[0]).toBeGreaterThan(300);
    }
    const lit = (k: number): number => GRAINS.filter((_, i) => shadowsOf(i + SITES.length)[k] === 0).length / GRAINS.length;
    expect(lit(0)).toBe(0);
    expect(lit(10)).toBeGreaterThan(0.5);
    // The camera sees two kilometres far.
    for (const g of GRAINS) expect(Math.hypot(...g) * CLOSER).toBeLessThan(1950);
  });

  it('packs the dust so that every grain has its stone', () => {
    const { sizes, extra } = grainsAt(2);
    expect(sizes).toHaveLength(GRAINS.length * 2);
    expect(extra[0]).toBeCloseTo(0.5 / GRAINS.length, 6);
    const f = fountains(100, 10);
    const stones = new Set(Array.from({ length: f.sizes.length }, (_, i) => f.extra[i * 4]));
    expect(stones).toEqual(new Set(Array.from({ length: FALLS.great + FALLS.small }, (_, i) => i)));
    for (let i = 0; i < f.sizes.length; i++) {
      // Between flat and straight up, and never faster than the fastest.
      expect(f.extra[i * 4 + 2]!).toBeGreaterThan(0.7);
      expect(f.extra[i * 4 + 2]!).toBeLessThan(1.35);
      expect(f.extra[i * 4 + 3]!).toBeLessThanOrEqual(1);
    }
  });
});
