import { describe, expect, it } from 'vitest';
import { seeded } from '@game/sdk';
import { Bombs, CLOUDS, Lightning, PLACES, arrivalOf, boltLight, fireOf, frontOf, heatOf, heightsOf, pictureOf, swell, thereOf } from './bombs';
import { channelOf } from './channel';
import { glowOf } from './clouds';
import { AGAIN, DAY, DoomClock, MENU, Palette, WHOLE, duskShares, momentOf, sunShares, type Moment } from './hours';
import { BOMBS, CITY, EYE, FIRES, HIGH, SHEETS, SUNS, direction, toWorld } from './place';

const RAD = Math.PI / 180;
/** The board and the pieces beside it reach so many degrees to each side; the edge of a 16:9 picture, and of a 21:9 one. */
const [BOARD, SCREEN, WIDE] = [9.3, 34, 42];
const lightOf = (c: readonly number[]): number => 0.21 * c[0]! + 0.72 * c[1]! + 0.07 * c[2]!;
const at = (seconds: number): Palette => {
  const p = new Palette();
  p.set(seconds);
  return p;
};

describe('the place', () => {
  it('tells the same place in metres from the eye and in the world', () => {
    expect(toWorld(0, 0, 0)).toEqual(EYE);
    const [x, y, z] = toWorld(10, 100, -24);
    expect([x, y, z]).toEqual([10, EYE[1] - 24, EYE[2] - 100]);
    const ahead = direction(0, 0);
    expect(ahead[2]).toBeCloseTo(-1, 9);
    expect(direction(90, 0)[0]).toBeCloseTo(1, 9);
    expect(direction(0, 90)[1]).toBeCloseTo(1, 9);
  });

  it('has its bombs, its sun and its fires beside the board, where a 16:9 picture shows them', () => {
    for (const side of [BOMBS.left.side, BOMBS.right.side, ...SUNS.map((s) => s.side)]) {
      expect(Math.abs(side)).toBeGreaterThan(BOARD + 6);
      expect(Math.abs(side)).toBeLessThan(SCREEN - 4);
    }
    // The sun stands between the board and the bomb on its side, and goes down to the right.
    expect(SUNS[0].side).toBeLessThan(SUNS[1].side);
    expect(SUNS[1].side).toBeLessThan(BOMBS.right.side);
    for (const [name, sign] of [['left', -1], ['right', 1]] as const)
      for (const { at: [x, y, z] } of FIRES[name]) {
        expect(Math.sign(x)).toBe(sign);
        expect(Math.abs(Math.atan2(x, y) / RAD)).toBeGreaterThan(BOARD);
        // On the ground or in a house: never under the street, and inside the picture.
        expect(z).toBeGreaterThanOrEqual(-HIGH);
        expect(z / y).toBeGreaterThan(CITY.from);
      }
  });
});

describe('the bombs', () => {
  it('swell and go out without a flash, and gently for who asks for it', () => {
    for (const gentle of [false, true]) {
      let [before, most, when] = [0, 0, 0];
      for (let t = 0; t <= 80; t += 1 / 60) {
        const now = swell(t, gentle);
        // At most a twentieth of its light more from one drawn picture to the next, and it never rises again.
        expect(Math.abs(now - before)).toBeLessThan(gentle ? 0.012 : 0.05);
        if (now > most) [most, when] = [now, t];
        before = now;
      }
      expect(when).toBeGreaterThan(gentle ? 2 : 0.9);
      expect(most).toBeLessThanOrEqual(1);
      expect(swell(80, gentle)).toBeLessThan(1e-3);
    }
    expect(Math.max(...[1, 2, 3, 4, 6].map((t) => swell(t, true)))).toBeLessThan(0.7);
  });

  it('burn from nearly white to dark red, and never blue', () => {
    for (let t = 0; t < 60; t += 0.5) {
      const [now, later] = [heatOf(t), heatOf(t + 0.5)];
      expect(now[0]).toBeGreaterThanOrEqual(now[1]);
      expect(now[1]).toBeGreaterThan(now[2]);
      expect(later[1]).toBeLessThan(now[1]);
    }
  });

  it('grow as they were simulated: every picture comes later than the one before, and the fire rises', () => {
    for (const kind of ['great', 'other'] as const) {
      const sheet = SHEETS[kind];
      let [picture, fire] = [-1, 0];
      for (let t = 0; t < 120; t += 0.25) {
        const [p, f] = [pictureOf(t, sheet), fireOf(t, kind, 20)];
        expect(p).toBeGreaterThanOrEqual(picture);
        expect(p).toBeLessThanOrEqual(sheet.frames - 1);
        expect(f).toBeGreaterThanOrEqual(fire);
        [picture, fire] = [p, f];
      }
      expect(picture).toBeCloseTo(sheet.frames - 1, 5);
      expect(fire).toBeLessThan(20);
    }
  });

  it('light the city from three heights that always make one light', () => {
    for (let up = -2; up < 25; up += 0.1) {
      const parts = heightsOf(up);
      expect(parts.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
      for (const p of parts) expect(p).toBeGreaterThanOrEqual(0);
    }
  });

  it('never stand behind the board, and never more of them than there are places, over a long game', () => {
    const lot = seeded(3);
    const bombs = new Bombs(lot);
    bombs.begin();
    let [count, great] = [0, 0];
    for (let t = 0; t < 1200; t += 0.1) {
      const by = bombs.update(0.1, t > 200 ? 1 : 0);
      if (by) count++;
      // The player clears lines now and then, sometimes four.
      if (lot() < 0.008) {
        const b = bombs.setOff(lot() < 0.3 ? 'great' : 'other');
        if (b.kind === 'great') great++;
      }
      const there = bombs.all.filter((b) => b.there);
      expect(there.length).toBeLessThanOrEqual(CLOUDS);
      for (const b of there) {
        // The cap is about three fifths as wide as the cloud is tall.
        expect(Math.abs(b.side) - 0.3 * b.tall).toBeGreaterThan(BOARD + 2);
        expect(Math.abs(b.side)).toBeLessThan(WIDE);
        expect(b.right).toBe(b.side > 0);
        // The roof on the right reaches six degrees up: over it one still sees the cap.
        if (b.side > 25 && b.side < 37.5) expect(0.8 * b.tall).toBeGreaterThan(9);
      }
    }
    expect(count).toBeGreaterThan(12);
    expect(great).toBeGreaterThan(5);
  });

  it('a great one gets a side to itself: two never grow into each other', () => {
    const bombs = new Bombs(seeded(9));
    for (let k = 0; k < 4; k++) bombs.setOff('great');
    const all = bombs.all.filter((b) => b.there && b.kind === 'great');
    expect(all.map((b) => b.right).sort()).toEqual([false, true]);
  });

  it('thin out when there are too many, and none is gone from one picture to the next', () => {
    const lot = seeded(21);
    const bombs = new Bombs(lot);
    bombs.begin();
    // Somebody clears something every four seconds, for three minutes.
    for (let t = 0; t < 180; t += 0.05) {
      const before = bombs.all.map((b) => ({ there: b.there, much: thereOf(b.age) * b.left, age: b.age }));
      bombs.update(0.05, 0);
      if (Math.floor(t / 4) !== Math.floor((t - 0.05) / 4)) bombs.setOff(lot() < 0.2 ? 'great' : 'other');
      for (const [k, b] of bombs.all.entries()) if (before[k]!.there && (!b.there || b.age < before[k]!.age)) expect(before[k]!.much).toBeLessThan(0.45);
    }
  });

  it('send their blast through the city towards the viewer, far houses first, after the light', () => {
    for (const far of [BOMBS.left.far, BOMBS.right.far, 21_000]) {
      const due = arrivalOf({ far });
      expect(due).toBeGreaterThan(5);
      expect(due).toBeLessThan(13);
      expect(frontOf({ age: due, far })).toBeCloseTo(0, 6);
      let before = Infinity;
      for (let age = 0; age < 15; age += 0.5) {
        const now = frontOf({ age, far });
        expect(now).toBeLessThan(before);
        before = now;
      }
    }
  });

  it('thin out before they are gone, and glow less the older they are', () => {
    expect(thereOf(0)).toBe(0);
    expect(thereOf(10)).toBe(1);
    expect(thereOf(100)).toBeLessThan(0.6);
    expect(thereOf(118)).toBe(0);
    expect(glowOf(90, false)).toBeLessThan(0.5 * glowOf(15, false));
    for (let t = 0; t < 100; t += 1 / 60) expect(Math.abs(glowOf(t + 1 / 60, false) - glowOf(t, false))).toBeLessThan(0.03);
  });
});

describe('the lightning', () => {
  it('never strikes more than three times in a second, however hard the storm is', () => {
    for (const gentle of [false, true]) {
      const lightning = new Lightning(seeded(17));
      const strokes: number[] = [];
      for (let t = 0; t < 400; t += 1 / 60) {
        const s = lightning.update(1 / 60, 40, gentle);
        if (s) for (const k of s.strokes) strokes.push(t + k);
      }
      expect(strokes.length).toBeGreaterThan(60);
      for (let k = 3; k < strokes.length; k++) expect(strokes[k]! - strokes[k - 3]!).toBeGreaterThan(1);
      if (gentle) expect(boltLight(0.02, [0], true)).toBeLessThan(0.2);
    }
  });

  it('comes down beside the board, where its clouds light up, and ends at the skyline', () => {
    const lightning = new Lightning(seeded(5));
    let ground = 0;
    for (let k = 0; k < 200; k++) {
      const s = lightning.strike(0.35 + 0.65 * (k / 200));
      if (!s.ground) continue;
      ground++;
      expect(Math.sign(s.side)).toBe(Math.sign(PLACES[s.place].side));
      const way = channelOf(s.seed, s.side, 460);
      expect(way.length).toBeGreaterThan(80);
      expect(way.length).toBeLessThanOrEqual(460);
      const main = way.filter((p) => p.level === 0);
      expect(main[0]!.a[1]).toBeGreaterThan(0.24);
      expect(main.at(-1)!.b[0]).toBeCloseTo(Math.tan(s.side * RAD), 2);
      expect(main.at(-1)!.b[1]).toBeCloseTo(-0.01, 2);
      // One piece begins where the last one ends, and nothing of it reaches the board.
      for (let n = 1; n < main.length; n++) expect(main[n]!.a).toEqual(main[n - 1]!.b);
      for (const p of way) expect(Math.abs(Math.atan(p.b[0]) / RAD)).toBeGreaterThan(BOARD + 1);
    }
    expect(ground).toBeGreaterThan(40);
  });
});

describe('the day', () => {
  it('has bombs and a red sun first; the rain only begins after two minutes, and the sun goes down in it', () => {
    for (let t = 0; t <= 120; t += 5) expect(at(t).amount.rain).toBe(0);
    const starts = DAY.find((m) => m.rain > 0)!.at;
    expect(starts).toBeGreaterThanOrEqual(120);
    expect(starts).toBeLessThanOrEqual(180);
    // The streets get wet after it has begun to rain, not before.
    for (let t = 0; t < starts - 31; t += 5) expect(at(t).amount.wet).toBe(0);
    const [dry, rain, sunk] = [at(70), at(240), at(370)];
    expect(rain.amount.rain).toBeGreaterThan(0.9);
    expect(rain.amount.wet).toBeGreaterThan(0.8);
    expect(dry.amount.up).toBeGreaterThan(rain.amount.up);
    expect(rain.amount.up).toBeGreaterThan(0);
    expect(sunk.amount.up).toBeLessThan(-5);
  });

  it('gets darker all the while from the red sun to the night', () => {
    let before = Infinity;
    for (let t = 60; t <= 540; t += 10) {
      const now = lightOf(at(t).now.horizon) + lightOf(at(t).now.zenith);
      expect(now).toBeLessThanOrEqual(before + 1e-9);
      before = now;
    }
    expect(before).toBeLessThan(0.3 * (lightOf(at(60).now.horizon) + lightOf(at(60).now.zenith)));
    // A run begins in the dark as well, as every level does.
    expect(lightOf(at(0).now.horizon)).toBeLessThan(0.35 * lightOf(at(60).now.horizon));
  });

  it('never jumps, not even where it begins again', () => {
    const end = DAY.at(-1)!;
    expect(momentOf(end.at)).toBe(end.at);
    expect(momentOf(end.at + 1)).toBeCloseTo(AGAIN + 1, 9);
    const first = DAY.find((m) => m.at === AGAIN)!;
    for (const key of Object.keys(first) as (keyof Moment)[]) if (key !== 'at' && key !== 'wet') expect(end[key]).toEqual(first[key]);
    let before = at(0);
    for (let t = 1; t < 2200; t++) {
      const now = at(momentOf(t));
      expect(Math.abs(lightOf(now.now.horizon) - lightOf(before.now.horizon))).toBeLessThan(0.012);
      expect(Math.abs(now.amount.rain - before.amount.rain)).toBeLessThan(0.03);
      before = now;
    }
  });

  it('gives the sun to one picture or the other, and takes it away when it has set', () => {
    for (let up = -10; up < 12; up += 0.1) for (const v of [...sunShares(up), ...duskShares(up)]) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
    expect(sunShares(9)).toEqual([1, 0]);
    expect(sunShares(2.6)[1]).toBeCloseTo(1, 6);
    expect(sunShares(-1)).toEqual([0, 0]);
    expect(duskShares(-10)).toEqual([0, 0]);
  });
});

describe('the clock', () => {
  it('stands at a moment of its own in the menus, and begins at the beginning with every run', () => {
    const clock = new DoomClock();
    clock.update(0.1, { progress: 0, daylight: 1 });
    expect(clock.moment).toBe(MENU);
    clock.update(0.016, { progress: 0, daylight: 0 });
    expect(clock.begins).toBe(true);
    expect(clock.seconds).toBe(0);
    for (let k = 0; k < 600; k++) clock.update(1 / 60, { progress: 0, daylight: 0 });
    expect(clock.seconds).toBeCloseTo(10, 1);
  });

  it('hurries after a run with a goal without a jump, and has reached the black rain when it ends', () => {
    const clock = new DoomClock();
    clock.update(0.016, { progress: 0, daylight: 1 });
    clock.update(0.016, { progress: 0, daylight: 0 });
    let before = clock.seconds;
    // Forty lines in two minutes.
    for (let t = 0; t < 120; t += 1 / 60) {
      clock.update(1 / 60, { progress: t / 120, daylight: t / 120 });
      expect(clock.seconds - before).toBeGreaterThanOrEqual(0);
      expect(clock.seconds - before).toBeLessThan(0.25);
      before = clock.seconds;
    }
    expect(clock.seconds).toBeGreaterThan(WHOLE - 60);
    expect(at(clock.moment).amount.rain).toBeGreaterThan(0.8);
  });
});
