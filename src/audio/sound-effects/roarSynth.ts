/**
 * The roar of a flame as a loop without a seam (`WorldSounds.roar`): the burner of a hot-air balloon,
 * a blast of gas. Broad noise with most of its weight low, torn by its own turbulence. Pure and
 * deterministic per seed; the audio system plays it round and round and opens and closes it with the
 * flame.
 */
import { Biquad, rng, type StereoSamples } from './impactSynth';

/** Loudness of the loop (RMS), dBFS. */
export const ROAR_DB = -20;

/** Slow random swells: noise through two one-pole low-passes, brought to a spread of about 1. */
function swells(n: number, hz: number, sr: number, r: () => number): Float32Array {
  const out = new Float32Array(n);
  const k = 1 - Math.exp((-2 * Math.PI * hz) / sr);
  let [a, b, sum] = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    a += (r() * 2 - 1 - a) * k;
    b += (a - b) * k;
    out[i] = b;
    sum += b * b;
  }
  const scale = 1 / Math.sqrt(sum / n + 1e-20);
  for (let i = 0; i < n; i++) out[i]! *= scale;
  return out;
}

export function renderRoar(seconds: number, seed: number, sampleRate: number): StereoSamples {
  const r = rng(seed * 7919 + 13);
  const n = Math.round(seconds * sampleRate);
  const seam = Math.round(Math.min(0.4, seconds * 0.2) * sampleRate);
  const long = n + seam;
  const shared = Float32Array.from({ length: long }, () => r() * 2 - 1);
  // The flame tears off the nozzle again and again (fast), and the air in the envelope breathes (slow).
  const [breath, tear] = [swells(long, 6, sampleRate, r), swells(long, 26, sampleRate, r)];
  const channel = (): Float32Array => {
    const bands = [
      { f: new Biquad('bandpass', 165, 0.6, sampleRate), k: 1 },
      { f: new Biquad('bandpass', 420, 0.7, sampleRate), k: 0.62 },
      { f: new Biquad('bandpass', 1050, 0.6, sampleRate), k: 0.17 },
      { f: new Biquad('highpass', 3400, 0.7, sampleRate), k: 0.022 },
    ];
    const raw = new Float32Array(long);
    for (let i = 0; i < long; i++) {
      const x = shared[i]! * 0.8 + (r() * 2 - 1) * 0.5;
      let v = 0;
      for (const { f, k } of bands) v += f.process(x) * k;
      raw[i] = v * Math.max(0.3, 1 + 0.2 * breath[i]! + 0.16 * tear[i]!);
    }
    // What runs past the end is laid over the beginning: the loop has no seam.
    const out = raw.slice(0, n);
    for (let i = 0; i < seam; i++) {
      const t = ((i + 0.5) / seam) * (Math.PI / 2);
      out[i] = raw[i]! * Math.sin(t) + raw[n + i]! * Math.cos(t);
    }
    return out;
  };
  const [left, right] = [channel(), channel()];
  let sum = 0;
  for (const d of [left, right]) {
    const mean = d.reduce((a, v) => a + v, 0) / n;
    for (let i = 0; i < n; i++) sum += (d[i]! -= mean) ** 2;
  }
  const k = Math.pow(10, ROAR_DB / 20) / Math.sqrt(sum / (2 * n) + 1e-20);
  for (const d of [left, right]) for (let i = 0; i < n; i++) d[i]! *= k;
  return { left, right, sampleRate };
}
