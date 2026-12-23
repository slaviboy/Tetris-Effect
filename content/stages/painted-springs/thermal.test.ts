import { describe, expect, it } from 'vitest';
import { bakeField, createField, fieldSchema, heatLight, light, MAP_RHO, ramp, runnelAngle, temperatureAt, THERMAL, truthAt, type FieldSample, type Rgb } from './thermal';

const shown = (v: number): number => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
/** Hue in degrees, as the eye is shown it. */
function hue(c: Rgb): number {
  const [r, g, b] = [shown(c[0]), shown(c[1]), shown(c[2])];
  const top = Math.max(r, g, b);
  const d = top - Math.min(r, g, b);
  if (d < 1e-6) return 0;
  const h = top === r ? (g - b) / d : top === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}
const luminance = (c: Rgb): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const along = (n: number): number[] => Array.from({ length: n + 1 }, (_, i) => i / n);

describe('temperature', () => {
  it('is highest over the vent and falls all the way out', () => {
    expect(temperatureAt(0)).toBe(1);
    expect(temperatureAt(3)).toBeCloseTo(0, 6);
    for (let rho = 0; rho < 2; rho += 0.01) expect(temperatureAt(rho + 0.01)).toBeLessThanOrEqual(temperatureAt(rho) + 1e-12);
  });
});

describe('the rings by day', () => {
  const at = (t: number): number => hue(ramp(THERMAL.rings, t));

  it('are blue, turquoise, green, yellow, orange and rust, in the order of their heat', () => {
    const between = (h: number, a: number, b: number): void => {
      expect(h).toBeGreaterThanOrEqual(a);
      expect(h).toBeLessThanOrEqual(b);
    };
    between(at(1), 205, 240);
    between(at(0.91), 205, 235);
    between(at(0.77), 180, 200);
    between(at(0.65), 110, 165);
    between(at(0.54), 44, 62);
    between(at(0.42), 24, 40);
    between(at(0.29), 8, 24);
  });

  it('follow each other without going back, all the way across', () => {
    for (let t = 1; t > 0.3; t -= 0.005) expect(at(t - 0.005)).toBeLessThanOrEqual(at(t) + 1);
  });

  it('each have their own width of water between the vent and the rim', () => {
    const names = (h: number): string => (h > 202 ? 'blue' : h > 172 ? 'turquoise' : h > 80 ? 'green' : h > 42 ? 'yellow' : h > 24 ? 'orange' : 'rust');
    const wide = new Map<string, number>();
    const order: string[] = [];
    for (let rho = 0; rho < 1.24; rho += 0.005) {
      const n = names(at(temperatureAt(rho)));
      wide.set(n, (wide.get(n) ?? 0) + 0.005);
      if (order[order.length - 1] !== n) order.push(n);
    }
    expect(order).toEqual(['blue', 'turquoise', 'green', 'yellow', 'orange', 'rust']);
    for (const [name, width] of wide) expect(width, name).toBeGreaterThan(0.05);
  });
});

describe('the heat by night', () => {
  it('shines brighter the hotter it is', () => {
    let before = -1;
    for (const t of along(200)) {
      const l = luminance(heatLight(t));
      expect(l).toBeGreaterThan(before);
      before = l;
    }
  });

  it('cools from white-gold through orange and magenta to violet', () => {
    const named = [0.98, 0.62, 0.36, 0.15].map((t) => hue(heatLight(t)));
    expect(named[0]).toBeGreaterThan(35);
    expect(named[0]).toBeLessThan(55);
    expect(named[1]).toBeGreaterThan(15);
    expect(named[1]).toBeLessThan(35);
    expect(named[2]).toBeGreaterThan(305);
    expect(named[2]).toBeLessThan(330);
    expect(named[3]).toBeGreaterThan(250);
    expect(named[3]).toBeLessThan(270);
    // One way round the circle, never back.
    let before = hue(heatLight(1));
    let turned = 0;
    for (let t = 1; t > 0.05; t -= 0.01) {
      const h = hue(heatLight(t));
      const d = ((h - before + 540) % 360) - 180;
      expect(d).toBeLessThan(1);
      turned += d;
      before = h;
    }
    expect(turned).toBeLessThan(-120);
  });
});

describe('the true colours', () => {
  it('are not there at night and all there by day', () => {
    for (const t of along(20)) {
      expect(truthAt(t, 0)).toBe(0);
      expect(truthAt(t, 1)).toBe(1);
    }
  });

  it('come in from the cold rim to the boiling middle', () => {
    for (const day of along(40)) for (const t of along(20)) expect(truthAt(Math.min(1, t + 0.05), day)).toBeLessThanOrEqual(truthAt(t, day) + 1e-12);
    // Half way through the morning the rim has its colours and the heart still glows.
    expect(truthAt(0.2, 0.5)).toBeGreaterThan(0.9);
    expect(truthAt(1, 0.5)).toBe(0);
  });
});

describe('the field of a pool', () => {
  const field = createField(fieldSchema.parse({}));
  const sample = (angle: number, rho: number, of = field): FieldSample => of.sample(angle, rho, { t: 0, grain: 0, wet: 0, cover: 0 });

  it('has no seam where the circle closes', () => {
    for (let rho = 0.05; rho < 2; rho += 0.05) {
      const a = sample(1e-5, rho);
      const b = sample(Math.PI * 2 - 1e-5, rho);
      for (const key of ['t', 'grain', 'wet', 'cover'] as const) expect(Math.abs(a[key] - b[key]), `${key} at ${rho.toFixed(2)}`).toBeLessThan(0.02);
    }
    expect(field.rim(0)).toBeCloseTo(field.rim(Math.PI * 2), 5);
  });

  it('stays within its measure everywhere', () => {
    for (let a = 0; a < 6.28; a += 0.11)
      for (let rho = 0; rho < 2.1; rho += 0.07) {
        const s = sample(a, rho);
        for (const v of [s.t, s.wet, s.cover]) {
          expect(v).toBeGreaterThanOrEqual(0);
          expect(v).toBeLessThanOrEqual(1);
        }
        expect(Math.abs(s.grain)).toBeLessThan(1.5);
      }
  });

  it('is boiling over the vent, water inside its rim, and bare ground at the edge of the map', () => {
    for (let a = 0; a < 6.28; a += 0.2) {
      expect(sample(a, 0.05).t).toBeGreaterThan(0.93);
      expect(sample(a, 0.6).wet).toBeGreaterThan(0.99);
      expect(sample(a, MAP_RHO).cover).toBe(0);
    }
  });

  it('is cooler the further out, taken all round, whatever its lobes and fibres do', () => {
    const mean = (rho: number): number => {
      let sum = 0;
      for (let i = 0; i < 180; i++) sum += sample((i / 180) * Math.PI * 2, rho).t;
      return sum / 180;
    };
    let before = mean(0);
    for (let rho = 0.05; rho < 1.9; rho += 0.05) {
      const m = mean(rho);
      expect(m).toBeLessThan(before + 0.004);
      before = m;
    }
  });

  it('is irregular, but still round', () => {
    const rim = Array.from({ length: 720 }, (_, i) => field.rim((i / 720) * Math.PI * 2));
    const mean = rim.reduce((a, b) => a + b, 0) / rim.length;
    const spread = Math.sqrt(rim.reduce((a, b) => a + (b - mean) ** 2, 0) / rim.length);
    expect(mean).toBeGreaterThan(0.9);
    expect(mean).toBeLessThan(1.1);
    expect(spread).toBeGreaterThan(0.015);
    expect(spread).toBeLessThan(0.12);
  });

  it('sends warm water away in runnels that cool and end on the way', () => {
    expect(field.runnels.length).toBeGreaterThan(12);
    let warmer = 0;
    for (const r of field.runnels) {
      expect(r.reach).toBeGreaterThan(1.2);
      expect(r.reach).toBeLessThan(MAP_RHO);
      const near = sample(runnelAngle(r, 1.12), 1.12);
      const far = sample(runnelAngle(r, r.reach - 0.02), r.reach - 0.02);
      expect(near.wet).toBeGreaterThan(0.4);
      expect(far.t).toBeLessThan(near.t + 0.03);
      let around = 0;
      for (let i = 0; i < 40; i++) around += sample((i / 40) * Math.PI * 2, 1.35).t / 40;
      if (r.reach > 1.5 && sample(runnelAngle(r, 1.35), 1.35).t > around) warmer++;
    }
    expect(warmer).toBeGreaterThan(field.runnels.length * 0.4);
  });

  it('grows the same for the same seed only', () => {
    const again = createField(fieldSchema.parse({}));
    const other = createField(fieldSchema.parse({ seed: 5 }));
    expect(sample(1.3, 0.8, again)).toEqual(sample(1.3, 0.8));
    let differs = 0;
    for (let i = 0; i < 24; i++) differs = Math.max(differs, Math.abs(other.rim(i / 4) - field.rim(i / 4)));
    expect(differs).toBeGreaterThan(0.02);
  });

  it('is written to its picture in slices, as it is', () => {
    const [w, h] = [96, 40];
    const bake = bakeField(field, w, h, 5);
    let slices = 0;
    let step = bake.next();
    while (!step.done) {
      slices++;
      step = bake.next();
    }
    const data = step.value;
    expect(slices).toBeGreaterThanOrEqual(4);
    expect(data.length).toBe(w * h * 4);
    for (const [i, j] of [[0, 0], [40, 12], [95, 25], [12, 39]] as const) {
      const s = sample(((i + 0.5) / w) * Math.PI * 2, ((j + 0.5) / h) * MAP_RHO);
      const o = (j * w + i) * 4;
      expect(Math.abs(data[o]! / 255 - s.t)).toBeLessThan(0.003);
      expect(Math.abs(data[o + 2]! / 255 - s.wet)).toBeLessThan(0.003);
      expect(Math.abs(data[o + 3]! / 255 - s.cover)).toBeLessThan(0.003);
    }
  });
});

describe('a colour as written', () => {
  it('is light: black is nothing, white is one, and the middle grey a fifth', () => {
    expect(light('#000000')).toEqual([0, 0, 0]);
    for (const v of light('#ffffff')) expect(v).toBeCloseTo(1, 6);
    expect(light('#808080')[0]).toBeCloseTo(0.216, 2);
  });
});
