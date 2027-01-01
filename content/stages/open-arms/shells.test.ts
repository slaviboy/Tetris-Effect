import { describe, expect, it } from 'vitest';
import { seeded } from '@game/sdk';
import { goldenRain } from './effects';
import { Show } from './fireworks';
import { EYE_EAST, EYE_NORTH, STATUE, VIEWER, seen } from './place';
import { COLORS, KINDS, NEAREST, STATUE_SIDES, WIDEST, arms, ball, beach, clearShow, glowAt, greatShow, musicShow, over, smallOne, spreadAt, sunkAt, type Order, type Shell, type Spot } from './shells';

const RAD = Math.PI / 180;
const side = (at: Spot): number => Math.atan2(at[0], -at[2]) / RAD;
const away = (at: Spot): number => Math.hypot(at[0], at[2]);
/** Degrees over the horizon. */
const rise = (at: Spot): number => Math.atan2(at[1], away(at)) / RAD;
/** Runs `ask` with many rows of chances. */
const often = <T>(ask: (d: () => number) => T, times = 200): T[] => Array.from({ length: times }, (_, i) => ask(seeded(i + 1)));

describe('the stars of a shell', () => {
  it('fly out fast, stand in the air and sink', () => {
    for (const k of Object.values(KINDS)) {
      expect(spreadAt(k, 0)).toBe(0);
      expect(sunkAt(k, 0)).toBe(0);
      expect(spreadAt(k, 0.4)).toBeGreaterThan(0.38);
      expect(spreadAt(k, k.life)).toBeGreaterThan(0.97);
      for (let t = 0.1; t < k.life; t += 0.1) {
        expect(spreadAt(k, t)).toBeGreaterThan(spreadAt(k, t - 0.1));
        expect(sunkAt(k, t)).toBeGreaterThan(sunkAt(k, t - 0.1));
      }
    }
    // The golden hair of the willow hangs longest.
    for (const [name, k] of Object.entries(KINDS)) if (name !== 'willow') expect(k.life).toBeLessThan(KINDS.willow.life);
  });

  it('throw a light that swells up and never flashes', () => {
    for (const k of Object.values(KINDS)) {
      let [before, most, when] = [0, 0, 0];
      for (let t = 0; t < k.life + 0.5; t += 1 / 60) {
        const now = glowAt(k, t);
        expect(now - before).toBeLessThan(0.17);
        if (now > most) [most, when] = [now, t];
        before = now;
      }
      expect(most).toBeGreaterThan(0.9);
      expect(when).toBeGreaterThan(0.15);
      expect(glowAt(k, k.life + 0.1)).toBe(0);
      expect(glowAt(k, -1)).toBe(0);
    }
  });

  it('lie evenly round its middle, and a palm has arms', () => {
    const stars = ball(200, 3);
    const sum = [0, 0, 0];
    for (let i = 0; i < 200; i++) {
      const [x, y, z, far] = [...stars.subarray(i * 4, i * 4 + 4)] as [number, number, number, number];
      expect(Math.hypot(x, y, z)).toBeGreaterThan(0.93);
      expect(Math.hypot(x, y, z)).toBeLessThan(1.07);
      expect(far).toBeGreaterThan(0.3);
      expect(far).toBeLessThan(1.1);
      [x, y, z].forEach((v, k) => (sum[k]! += v / 200));
    }
    for (const v of sum) expect(Math.abs(v)).toBeLessThan(0.06);
    // Stars of one arm fly the same way, one behind the other.
    const palm = arms(130, 5, 13);
    for (let a = 0; a < 13; a++) {
      const first = palm.subarray(a * 4, a * 4 + 4);
      let far = 0;
      for (let i = a; i < 130; i += 13) {
        const s = palm.subarray(i * 4, i * 4 + 4);
        expect((s[0]! * first[0]! + s[1]! * first[1]! + s[2]! * first[2]!) / Math.hypot(s[0]!, s[1]!, s[2]!) / Math.hypot(first[0]!, first[1]!, first[2]!)).toBeGreaterThan(0.99);
        expect(s[3]!).toBeGreaterThan(far);
        far = s[3]!;
      }
      expect(far).toBeCloseTo(1, 5);
    }
  });
});

describe('what is fired', () => {
  it('keeps off the board, and stays in the picture', () => {
    const all: Order[] = often((d) => [...clearShow({ lines: 1 + Math.floor(d() * 3), combo: Math.floor(d() * 7), spin: d() < 0.3 }, d), ...musicShow(d, 4), smallOne(d)]).flat();
    expect(all.length).toBeGreaterThan(1500);
    for (const { shell } of all) {
      expect(Math.abs(side(shell.at))).toBeGreaterThanOrEqual(NEAREST - 1e-6);
      expect(Math.abs(side(shell.at))).toBeLessThanOrEqual(38);
      expect(shell.from[1]).toBeLessThan(shell.at[1]);
      expect(shell.color).not.toBe(shell.heart);
    }
    // What the player fires stays in a picture of 16:9 as well.
    for (const { shell } of often((d) => clearShow({ lines: 3, combo: 4, spin: true }, d)).flat()) expect(Math.abs(side(shell.at))).toBeLessThanOrEqual(WIDEST);
  });

  it('never hides behind the statue when it is small', () => {
    const statue = seen(STATUE.east, STATUE.north, STATUE.floor + 20);
    // The body of the statue stands between these sides.
    const at = Math.atan2(statue[0], -statue[2]) / RAD;
    expect(at).toBeGreaterThan(STATUE_SIDES[0]);
    expect(at).toBeLessThan(STATUE_SIDES[1]);
    for (const { shell } of often((d) => [...clearShow({ lines: 3, combo: 5, spin: false }, d), smallOne(d), ...musicShow(d, 3)]).flat()) {
      const s = side(shell.at);
      expect(s <= STATUE_SIDES[0] + 1e-6 || s >= STATUE_SIDES[1] - 1e-6, `at ${s}`).toBe(true);
    }
  });

  it('is more for more lines, and a combo adds quick small ones', () => {
    const many = (lines: number, combo = 0, spin = false): Order[] => clearShow({ lines, combo, spin }, seeded(5));
    expect([1, 2, 3].map((l) => many(l).length)).toEqual([1, 3, 5]);
    expect(many(1, 0, true)).toHaveLength(2);
    expect(many(1, 3)).toHaveLength(4);
    expect(many(1, 30)).toHaveLength(6);
    // The first shell sets out at once and bursts well within a second.
    for (const l of [1, 2, 3]) {
      const first = many(l)[0]!;
      expect(first.wait).toBe(0);
      expect(first.shell.rise).toBeLessThan(0.7);
    }
    expect(Math.max(...often((d) => clearShow({ lines: 1, combo: 0, spin: false }, d)).flat().map((o) => o.shell.radius))).toBeLessThan(Math.max(...often((d) => clearShow({ lines: 3, combo: 0, spin: false }, d)).flat().map((o) => o.shell.radius)));
  });

  it('is the great show for a QUAD: a chain along the beach, then golden willows on both sides', () => {
    for (const d of [1, 2, 3, 4].map(seeded)) {
      const show = greatShow(d);
      const chain = show.slice(0, 8);
      const sides = chain.map((o) => side(o.shell.at));
      // From one end of the beach to the other, one after the other.
      const way = Math.sign(sides[7]! - sides[0]!);
      for (let i = 1; i < 8; i++) {
        expect((sides[i]! - sides[i - 1]!) * way).toBeGreaterThan(0);
        expect(chain[i]!.wait).toBeGreaterThan(chain[i - 1]!.wait);
      }
      expect(Math.max(...sides)).toBeLessThan(-NEAREST + 0.5);
      const willows = show.filter((o) => o.shell.kind === 'willow');
      expect(willows).toHaveLength(2);
      expect(side(willows[0]!.shell.at) * side(willows[1]!.shell.at)).toBeLessThan(0);
      // One of them opens right behind the statue, higher than its feet stand.
      const behind = willows.find((o) => side(o.shell.at) > 0)!;
      expect(side(behind.shell.at)).toBeGreaterThan(STATUE_SIDES[0]);
      expect(side(behind.shell.at)).toBeLessThan(STATUE_SIDES[1]);
      expect(behind.shell.at[1] + VIEWER.high).toBeGreaterThan(STATUE.floor);
      expect(behind.shell.radius).toBeGreaterThan(300);
      // All of it has set out within two and a half seconds.
      expect(Math.max(...show.map((o) => o.wait))).toBeLessThan(2.5);
      expect(greatShow(d, true).length).toBeGreaterThan(show.length);
    }
  });

  it('burns over the water: the barges lie off the beach', () => {
    const [near, far] = [beach(0, 300), beach(1, 300)];
    for (const at of [near, far, beach(0.5, 300)]) {
      expect(away(at)).toBeGreaterThan(4500);
      expect(rise(at)).toBeLessThan(0);
    }
    expect(side(near)).toBeCloseTo(-12.6, 6);
    expect(over(0, 1000, VIEWER.high)).toEqual([0, 0, -1000]);
    // The statue's own place on the map, seen from the eye.
    expect(Math.hypot(STATUE.east - EYE_EAST, STATUE.north - EYE_NORTH)).toBeCloseTo(VIEWER.away, 6);
  });

  it('has colours of its own, none of them pale but silver', () => {
    for (const [name, c] of Object.entries(COLORS)) if (name !== 'silver') expect(Math.min(...c) / Math.max(...c), name).toBeLessThan(0.3);
  });
});

describe('the show', () => {
  const shell = (radius = 150): Shell => ({ kind: 'peony', at: [-900, 0, -2300], from: [-900, -700, -2300], rise: 0.6, radius, color: 'gold', heart: 'silver' });

  it('sends a shell up when its wait is over, and tells when it bursts', () => {
    const show = new Show();
    show.order([{ wait: 1, shell: shell() }, { wait: 0, shell: shell(90) }]);
    const [out, burst]: [number[], number[]] = [[], []];
    for (let t = 0; t < 3; t += 1 / 60) show.update(1 / 60, (_, s) => out.push(s.radius), (s) => burst.push(s.radius, show.now));
    expect(out).toEqual([90, 150]);
    expect(burst.filter((_, i) => i % 2 === 0)).toEqual([90, 150]);
    expect(burst[1]).toBeCloseTo(0.6, 1);
    expect(burst[3]).toBeCloseTo(1.6, 1);
    expect(show.waits).toBe(0);
  });

  it('tells of a burst once, however long a frame takes', () => {
    const show = new Show();
    show.order([{ wait: 0, shell: shell() }]);
    let bursts = 0;
    for (const dt of [0.1, 2, 0, 0.5, 4]) show.update(dt, () => undefined, () => bursts++);
    expect(bursts).toBe(1);
  });

  it('gives its places to the newest when there are more shells than places', () => {
    const show = new Show();
    show.order(Array.from({ length: 50 }, (_, i) => ({ wait: i * 0.01, shell: shell(100 + i) })));
    show.update(1, () => undefined);
    const up = show.up.map((s) => s!.shell.radius).sort((a, b) => a - b);
    expect(up).toEqual(Array.from({ length: show.up.length }, (_, i) => 150 - show.up.length + i));
  });

  it('lights the city with its brightest bursts, and goes dark again', () => {
    const show = new Show();
    show.order(greatShow(seeded(3)));
    const lights: { at: readonly number[]; radius: number; color: readonly number[]; glow: number }[] = [];
    let most = 0;
    for (let t = 0; t < 12; t += 1 / 30) {
      show.update(1 / 30, () => undefined);
      show.lights(lights);
      expect(lights.length).toBeLessThanOrEqual(8);
      for (let i = 1; i < lights.length; i++) expect(lights[i]!.glow).toBeLessThanOrEqual(lights[i - 1]!.glow);
      most = Math.max(most, lights.length);
    }
    expect(most).toBe(8);
    expect(lights).toHaveLength(0);
    show.update(20, () => undefined);
    expect(show.alight).toBe(false);
  });
});

describe('a clear', () => {
  interface Spark {
    x: number;
    vx: number;
    vy: number;
    gravity: number;
    life: number;
    delay: number;
    r: number;
    g: number;
    b: number;
  }
  const run = (lines: number, reducedMotion = false): Spark[] => {
    const sparks: Spark[] = [];
    const cells = Array.from({ length: lines * 10 }, (_, i) => ({ x: i % 10, y: Math.floor(i / 10), color: [0.06, 0.86, 0.58] }));
    const ctx = { bursts: { emit: (s: never) => void sparks.push(s), budget: (n: number) => Math.round(n) }, cols: 10, cellToWorld: (x: number, y: number) => ({ x: x - 4.5, y: y - 9.5, z: 0 }), intensityScale: 1, reducedMotion };
    goldenRain.trigger(ctx as never, { cells, lines, combo: 0, perfectClear: false, intensity: lines / 4, time: 0 } as never, {} as never);
    return sparks;
  };

  it('opens to both sides and sinks as gold', () => {
    const [one, quad, calm] = [run(1), run(4), run(4, true)];
    for (const s of [...one, ...quad, ...calm]) {
      expect(s.vy).toBeGreaterThan(0);
      expect(s.gravity).toBeLessThan(0);
      expect(s.life + s.delay).toBeLessThan(3.3);
    }
    const mean = (list: Spark[]): number => list.reduce((sum, s) => sum + s.vx, 0) / list.length;
    expect(mean(quad.filter((s) => s.x < -3))).toBeLessThan(-2);
    expect(mean(quad.filter((s) => s.x > 3))).toBeGreaterThan(2);
    // Most of it is gold, and not so bright that the screen would make it white.
    const golden = quad.filter((s) => s.r > s.b * 2);
    expect(golden.length).toBeGreaterThan(quad.length * 0.65);
    for (const s of golden) expect(s.r).toBeLessThan(1.4);
    expect(quad.length / 4).toBeGreaterThan(one.length);
    expect(calm.length).toBeLessThan(quad.length * 0.7);
  });
});
