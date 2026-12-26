import { describe, expect, it } from 'vitest';
import { Biquad } from './impactSynth';
import { ROAR_DB, renderRoar } from './roarSynth';

const SR = 24_000;
const rms = (d: ArrayLike<number>, from = 0, to = d.length): number => {
  let sum = 0;
  for (let i = from; i < to; i++) sum += d[i]! * d[i]!;
  return Math.sqrt(sum / (to - from));
};
/** Share of a signal's energy above (or below) a frequency. */
const share = (d: Float32Array, type: 'highpass' | 'lowpass', hz: number): number => {
  const f = new Biquad(type, hz, 0.7, SR);
  return (rms(d.map((v) => f.process(v))) / rms(d)) ** 2;
};

describe('the roar of a flame', () => {
  const loop = renderRoar(3, 1, SR);

  it('is as loud as it says, stays under full scale and has no offset', () => {
    expect(20 * Math.log10(Math.sqrt((rms(loop.left) ** 2 + rms(loop.right) ** 2) / 2))).toBeCloseTo(ROAR_DB, 1);
    expect(loop.left.reduce((m, v) => Math.max(m, Math.abs(v)), 0)).toBeLessThan(0.95);
    expect(Math.abs(loop.left.reduce((a, v) => a + v, 0) / loop.left.length)).toBeLessThan(1e-4);
  });

  it('has its weight low, a little hiss on top and no rumble below', () => {
    expect(share(loop.left, 'lowpass', 1000)).toBeGreaterThan(0.6);
    expect(share(loop.left, 'highpass', 3000)).toBeGreaterThan(0.002);
    expect(share(loop.left, 'highpass', 3000)).toBeLessThan(0.1);
    expect(share(loop.left, 'lowpass', 45)).toBeLessThan(0.08);
  });

  it('is torn by its own turbulence', () => {
    const step = Math.round(SR * 0.04);
    const parts = Array.from({ length: Math.floor(loop.left.length / step) }, (_, i) => rms(loop.left, i * step, (i + 1) * step));
    const mean = parts.reduce((a, b) => a + b, 0) / parts.length;
    const spread = Math.sqrt(parts.reduce((a, b) => a + (b - mean) ** 2, 0) / parts.length) / mean;
    expect(spread).toBeGreaterThan(0.12);
    expect(spread).toBeLessThan(0.6);
  });

  it('goes round without a seam', () => {
    const { left } = loop;
    const n = left.length;
    let most = 0;
    for (let i = 1; i < n; i++) most = Math.max(most, Math.abs(left[i]! - left[i - 1]!));
    expect(Math.abs(left[0]! - left[n - 1]!)).toBeLessThan(most);
    // As loud over the seam as anywhere.
    const around = Math.hypot(rms(left, 0, 2400), rms(left, n - 2400, n)) / Math.SQRT2;
    expect(around / rms(left)).toBeGreaterThan(0.6);
    expect(around / rms(left)).toBeLessThan(1.6);
  });

  it('is the same for the same seed and wide in stereo', () => {
    expect(renderRoar(0.5, 4, SR).left).toEqual(renderRoar(0.5, 4, SR).left);
    let [lr, ll, rr] = [0, 0, 0];
    loop.left.forEach((v, i) => {
      const w = loop.right[i]!;
      [lr, ll, rr] = [lr + v * w, ll + v * v, rr + w * w];
    });
    const alike = lr / Math.sqrt(ll * rr);
    expect(alike).toBeGreaterThan(0.3);
    expect(alike).toBeLessThan(0.95);
  });
});
