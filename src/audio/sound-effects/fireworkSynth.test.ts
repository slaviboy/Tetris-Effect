import { describe, expect, it } from 'vitest';
import { renderCrackle, renderFirework } from './fireworkSynth';
import { Biquad, type StereoSamples } from './impactSynth';

const SR = 48000;

/** Share of the energy of both channels below `hz`. */
function below(s: StereoSamples, hz: number): number {
  let [part, all] = [0, 0];
  for (const d of [s.left, s.right]) {
    const f = new Biquad('lowpass', hz, 0.7, SR);
    for (const v of d) {
      part += f.process(v) ** 2;
      all += v * v;
    }
  }
  return part / Math.max(1e-12, all);
}
/** Energy of every twentieth of a second. */
function course(s: StereoSamples): number[] {
  const step = SR / 20;
  return Array.from({ length: Math.floor(s.left.length / step) }, (_, k) => {
    let e = 0;
    for (let i = k * step; i < (k + 1) * step; i++) e += s.left[i]! ** 2 + s.right[i]! ** 2;
    return e;
  });
}

describe('fireworks across a bay', () => {
  it('a great shell is lower and rolls on for longer than a rocket from a roof', () => {
    for (const seed of [1, 2, 3]) {
      const [rocket, great] = [renderFirework(0.1, seed, SR), renderFirework(1, seed, SR)];
      expect(below(great, 160), `seed ${seed}`).toBeGreaterThan(below(rocket, 160));
      expect(great.left.length).toBeGreaterThan(rocket.left.length * 1.3);
      // Nothing sharp comes across three kilometres of air.
      expect(below(great, 1200)).toBeGreaterThan(0.97);
      expect(below(rocket, 1800)).toBeGreaterThan(0.94);
    }
  });

  it('swells within some milliseconds instead of clicking, and has gone at the end', () => {
    for (const w of [0.1, 0.6, 1]) {
      const s = renderFirework(w, 2, SR);
      const peak = Math.max(...s.left.map(Math.abs));
      expect(Math.max(...s.left.slice(0, Math.round(0.003 * SR)).map(Math.abs))).toBeLessThan(peak * 0.35);
      const parts = course(s);
      expect(parts.indexOf(Math.max(...parts))).toBeLessThan(3);
      expect(parts.at(-1)!).toBeLessThan(parts[0]! * 0.01);
    }
  });

  it('the crackle begins thick and thins out, and is far brighter than any boom', () => {
    for (const seed of [1, 2, 3]) {
      const s = renderCrackle(seed, SR);
      const parts = course(s);
      const half = Math.floor(parts.length / 2);
      const sum = (list: number[]): number => list.reduce((a, b) => a + b, 0);
      expect(sum(parts.slice(0, half))).toBeGreaterThan(2.5 * sum(parts.slice(half)));
      expect(below(s, 500)).toBeLessThan(0.15);
    }
  });
});
