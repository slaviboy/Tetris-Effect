import { describe, expect, it } from 'vitest';
import { clearAt, DUSK, hours, light, luminance, nightGrade, skyAt, skyLeft, skySchema, calmAt, stormAt, waterHours, written, type Rgb } from './light';
import stage from './stage.json';

const look = skySchema.parse(stage.environment.layers.find((l) => l.type === 'monsoonSky')!.params);
const steps = Array.from({ length: 21 }, (_, i) => i / 20);

describe('the hours', () => {
  it('pass from night over dawn into day and never back', () => {
    expect(hours(0)).toEqual([0, 0]);
    expect(hours(1)).toEqual([1, 1]);
    for (let i = 1; i < steps.length; i++) {
      const [a, b] = [hours(steps[i - 1]!), hours(steps[i]!)];
      expect(b[0]).toBeGreaterThanOrEqual(a[0]);
      expect(b[1]).toBeGreaterThanOrEqual(a[1]);
    }
    // The dawn is there for itself before the day begins.
    expect(hours(0.55)).toEqual([1, 0]);
  });

  it('enter the valley from below: the lowest water is ahead and no water is behind the sky', () => {
    for (const day of steps) {
      let before = waterHours(day, 0);
      for (const up of steps) {
        const now = waterHours(day, up);
        for (const i of [0, 1] as const) {
          expect(now[i]).toBeGreaterThanOrEqual(hours(day)[i] - 1e-9);
          expect(now[i]).toBeLessThanOrEqual(before[i] + 1e-9);
        }
        before = now;
      }
      expect(waterHours(day, 1)).toEqual(hours(day));
    }
    // Well ahead while it matters, and not at the ends: night and day are the same everywhere.
    expect(waterHours(0.2, 0)[0]).toBeGreaterThan(hours(0.2)[0] + 0.3);
    expect(waterHours(0, 0)).toEqual([0, 0]);
    expect(waterHours(1, 0)).toEqual([1, 1]);
  });
});

describe('the light behind the playfield', () => {
  it('stays low from night to day, in the sky as in the water', () => {
    let sky = 0;
    let water = 0;
    for (const day of steps)
      for (let a = -11; a <= 11; a += 1) {
        for (let e = 0; e <= 22; e += 2) sky = Math.max(sky, luminance(skyAt(look, a, e, hours(day), 1)) * skyLeft(look, a, e, hours(day)));
        // A mirror shows the sky above it, dimmer.
        for (const up of [0, 0.4, 0.8]) water = Math.max(water, luminance(skyAt(look, a, 12, waterHours(day, up), 1)) * calmAt(look, a, hours(day)));
      }
    // White is 1, and the blocks' own light lies above 0.3.
    expect(sky).toBeLessThan(0.12);
    expect(water).toBeLessThan(0.16);
  });

  it('gives the dark there a reason: a rain cloud that ends beside the board', () => {
    expect(stormAt(look, 0, 10)).toBe(1);
    expect(stormAt(look, 11, 5)).toBe(1);
    expect(stormAt(look, 31, 5)).toBe(0);
    for (const side of [-1, 1]) for (let a = 0; a < 40; a++) expect(stormAt(look, side * (a + 1), 8)).toBeLessThanOrEqual(stormAt(look, side * a, 8));
    // The calm over land and water goes with it, and leaves the outer hills alone.
    for (const day of steps) expect(calmAt(look, 40, hours(day))).toBe(1);
  });

  it('keeps moon and sun beside the board and on a 16:9 screen', () => {
    for (const body of [look.moon, look.sun]) {
      expect(Math.abs(body.azimuth) - body.size).toBeGreaterThan(20);
      expect(Math.abs(body.azimuth) + body.size).toBeLessThan(34);
      expect(body.elevation).toBeGreaterThan(5);
      expect(body.elevation).toBeLessThan(17);
    }
    expect(Math.sign(look.moon.azimuth)).toBe(-Math.sign(look.sun.azimuth));
  });
});

describe('colours written for the night', () => {
  it('come out of the night grade as they were meant', () => {
    const wanted: Rgb[] = [];
    for (const hour of ['night', 'dawn', 'day'] as const) for (const hex of Object.values(look[hour])) wanted.push(light(hex));
    // The moon's disc, the sun's, a lantern, an ember, near black.
    wanted.push([1.02, 1.06, 1.1], [3.4, 2.6, 1.4], [1.6, 0.88, 0.32], [0.6, 0.3, 0.1], [0.002, 0.003, 0.006]);
    let worst = 0;
    for (const c of wanted)
      for (const day of steps) {
        const back = nightGrade(written(c, day), day);
        for (const i of [0, 1, 2] as const) worst = Math.max(worst, Math.abs(back[i] - c[i]) / Math.max(0.02, c[i]));
      }
    // At every hour: an inverse that is right only at night and by day lets the moon sag as the dawn begins.
    expect(worst).toBeLessThan(0.09);
    // By day the host changes nothing, and nothing is changed for it.
    for (const c of wanted) expect(written(c, 1)).toEqual(c.map((v) => expect.closeTo(v, 9)));
  });

  it('leave the dusk of a QUAD bluer and no brighter', () => {
    expect(DUSK[0]).toBeLessThan(DUSK[1]);
    expect(DUSK[1]).toBeLessThan(DUSK[2]);
    expect((DUSK[0] + DUSK[1] + DUSK[2]) / 3).toBeLessThan(1.08);
  });
});

describe('the mist', () => {
  it('takes the far and the deep first', () => {
    for (let d = 40; d < 400; d += 20) expect(clearAt(look, d + 20, -10)).toBeLessThan(clearAt(look, d, -10));
    for (let y = -36; y < -12; y += 4) expect(clearAt(look, 180, y)).toBeLessThan(clearAt(look, 180, y + 4));
    // What stands near is hardly touched, the ridges are half gone.
    expect(clearAt(look, 60, -20)).toBeGreaterThan(0.9);
    expect(clearAt(look, 300, 5)).toBeLessThan(0.6);
  });
});
