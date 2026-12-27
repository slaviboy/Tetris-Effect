/**
 * What only the special modes sound like: jelly, blasts, a well that turns over, rock that grinds
 * upwards, trembling ground, ice and frost. Synthesised sample by sample like the creature sounds
 * (pure and deterministic per seed), and the same in every world: jelly is jelly whatever the blocks
 * are made of. Everything that has a pitch in the music's key is a tonal recipe of the bank instead.
 */
import { finish, mix, pan } from './creatureSynth';
import { Biquad, Canvas, rng, type StereoSamples } from './impactSynth';

/** Energy above 150 Hz at gain 1, as for the creature sounds (a landing piece measures about -38). */
const LOUDNESS_DB = { squish: -36, wobble: -42, blast: -29, flip: -37, rumble: -41, grind: -37, slide: -43, frost: -42 } as const;

const TAU = Math.PI * 2;
const MIDDLE = pan(0);
/** From nothing to one and back within `n` samples, with its top at `top` (0..1). */
const hump = (i: number, n: number, top: number): number => {
  const u = i / n;
  if (u <= 0 || u >= 1) return 0;
  const v = u < top ? u / top : (1 - u) / (1 - top);
  return v * v * (3 - 2 * v);
};

/** A band whose middle can be moved while noise runs through it: two gentle poles, cheap to steer. */
class Sweep {
  private low = 0;
  private band = 0;
  constructor(
    private readonly sr: number,
    private readonly damp: number,
  ) {}

  run(x: number, hz: number): number {
    const f = 2 * Math.sin((Math.PI * Math.min(hz, this.sr / 7)) / this.sr);
    this.low += f * this.band;
    this.band += f * (x - this.low - this.damp * this.band);
    return this.band * this.damp;
  }
}

/** Soft blocks give way under a piece: a round "blop" that dips and springs back, with something wet in it. */
export function renderSquish(weight: number, seed: number, sr: number): StereoSamples {
  const r = rng(seed * 6151 + Math.round(weight * 97));
  const c = new Canvas(Math.round((0.42 + 0.2 * weight) * sr), sr);
  const low = (118 - 38 * weight) * (0.94 + r() * 0.12);
  const [sink, spring] = [0.05 + 0.03 * weight, 0.13 + 0.05 * weight];
  let [ph, ph2] = [0, 0];
  const wet = new Sweep(sr, 0.5);
  for (let i = 0; i < c.length; i++) {
    const t = i / sr;
    // Down with the piece, up as it springs back, then it quivers and comes to rest.
    const bend = t < sink ? 1 - 0.42 * Math.sin((t / sink) * 1.57) : 0.58 + 1.15 * Math.exp(-(((t - spring) / 0.05) ** 2)) + 0.3 * Math.exp(-7 * (t - sink)) * Math.sin(TAU * 11 * (t - sink));
    const hz = low * Math.max(0.35, bend) * 1.45;
    ph += (TAU * hz) / sr;
    ph2 += (TAU * hz * 2.02) / sr;
    const env = Math.min(1, t / 0.006) * Math.exp(-t * (9 - 3 * weight));
    const body = (Math.sin(ph) + 0.35 * Math.sin(ph2)) * env;
    // The wet part follows the same bend, two octaves up.
    const noise = wet.run(r() * 2 - 1, 420 + 900 * Math.max(0, bend - 0.5)) * hump(i, 0.24 * sr, 0.3) * 1.6;
    mix(c, i, body + noise * (0.5 + 0.5 * weight), MIDDLE);
  }
  // Two or three little smacks where it lets go again.
  for (let k = 0; k < 3; k++) {
    const s0 = Math.round((sink + 0.02 + r() * 0.12) * sr);
    const band = new Biquad('bandpass', 700 + r() * 900, 3, sr);
    const g = pan((r() - 0.5) * 0.5);
    for (let i = 0; i < 0.02 * sr; i++) mix(c, s0 + i, band.process(i < 24 ? r() * 2 - 1 : 0) * 1.1, g);
  }
  return finish(c, LOUDNESS_DB.squish + 2 * weight, -8);
}

/** The stack goes on quivering after rows have been taken out of it. */
export function renderWobble(seed: number, sr: number): StereoSamples {
  const r = rng(seed * 3571);
  const c = new Canvas(Math.round(0.75 * sr), sr);
  const base = 150 * (0.95 + r() * 0.1);
  let ph = 0;
  for (let i = 0; i < c.length; i++) {
    const t = i / sr;
    const sway = Math.sin(TAU * (8.2 - 2.4 * t) * t);
    ph += (TAU * base * (1 + 0.2 * sway * Math.exp(-3 * t))) / sr;
    const env = Math.min(1, t / 0.03) * Math.exp(-5.2 * t) * (0.7 + 0.3 * sway);
    const v = (Math.sin(ph) + 0.3 * Math.sin(ph * 2.01) + 0.12 * Math.sin(ph * 3.02)) * env;
    mix(c, i, v, pan(0.25 * sway * Math.exp(-2 * t)));
  }
  return finish(c, LOUDNESS_DB.wobble, -10);
}

/** A bomb goes off: a push of air, noise that closes behind it, and what it threw up coming down again. */
export function renderBlast(weight: number, seed: number, sr: number): StereoSamples {
  const r = rng(seed * 8191 + Math.round(weight * 61));
  const c = new Canvas(Math.round((1.15 + 0.75 * weight) * sr), sr);
  const [top, floor] = [92 - 26 * weight, 41 - 9 * weight];
  let ph = 0;
  for (let i = 0; i < 0.9 * sr; i++) {
    const t = i / sr;
    ph += (TAU * (floor + (top - floor) * Math.exp(-16 * t))) / sr;
    mix(c, i, Math.sin(ph) * Math.min(1, t / 0.004) * Math.exp(-(6.4 - 2.4 * weight) * t) * 1.5, MIDDLE);
  }
  const [l, m] = [new Sweep(sr, 1.1), new Sweep(sr, 1.1)];
  const n = Math.min(c.length, Math.round((0.75 + 0.35 * weight) * sr));
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const hz = 170 + 2300 * Math.exp(-13 * t);
    const env = Math.min(1, t / 0.0025) * (0.9 * Math.exp(-15 * t) + 0.42 * Math.exp(-5 * t));
    c.left[i]! += l.run(r() * 2 - 1, hz) * env * 2.1;
    c.right[i]! += m.run(r() * 2 - 1, hz) * env * 2.1;
  }
  // Pieces of blocks, thick at first, further apart and lower as they come to rest.
  const many = 16 + Math.round(26 * weight);
  for (let k = 0; k < many; k++) {
    const u = r();
    const s0 = Math.round((0.07 + (0.75 + 0.5 * weight) * u ** 1.5) * sr);
    const band = new Biquad('bandpass', (500 + 2400 * r()) * (1 - 0.45 * u), 4.5, sr);
    const g = pan((r() - 0.5) * 1.5);
    const amp = (0.16 + 0.5 * r() ** 2) * (1 - 0.7 * u);
    for (let i = 0; i < 0.035 * sr; i++) mix(c, s0 + i, band.process(i < 30 ? r() * 2 - 1 : 0) * amp * 3, g);
  }
  return finish(c, LOUDNESS_DB.blast + 3 * weight, -5);
}

/** The whole well goes over: air that is moved aside, from one ear to the other, and something heavy settling. */
export function renderFlip(seed: number, sr: number): StereoSamples {
  const r = rng(seed * 5519);
  const c = new Canvas(Math.round(0.95 * sr), sr);
  const [air, deep] = [new Sweep(sr, 0.55), new Sweep(sr, 0.8)];
  const n = Math.round(0.8 * sr);
  for (let i = 0; i < n; i++) {
    const u = i / n;
    const h = hump(i, n, 0.52);
    const x = r() * 2 - 1;
    const v = air.run(x, 260 + 1500 * h) * h * 1.5 + deep.run(x, 90 + 160 * h) * h * 1.7;
    mix(c, i, v, pan(-0.75 + 1.5 * u));
  }
  let ph = 0;
  const s0 = Math.round(0.68 * sr);
  for (let i = 0; i < 0.24 * sr; i++) {
    const t = i / sr;
    ph += (TAU * (58 + 40 * Math.exp(-30 * t))) / sr;
    mix(c, s0 + i, Math.sin(ph) * Math.min(1, t / 0.005) * Math.exp(-17 * t) * 0.7, MIDDLE);
  }
  return finish(c, LOUDNESS_DB.flip, -9);
}

/** The ground trembles before a quake: deep, uneven, with knocks in it. */
export function renderRumble(seed: number, sr: number): StereoSamples {
  const r = rng(seed * 2741);
  const long = 2.4;
  const c = new Canvas(Math.round(long * sr), sr);
  const [a, b] = [new Biquad('lowpass', 150, 0.8, sr), new Biquad('lowpass', 150, 0.8, sr)];
  let [slow, x1, x2] = [0, 0, 0];
  for (let i = 0; i < c.length; i++) {
    slow += (r() * 2 - 1 - slow) * 0.0007;
    x1 += (r() * 2 - 1 - x1) * 0.06;
    x2 += (r() * 2 - 1 - x2) * 0.06;
    const env = hump(i, c.length, 0.55) * (1 + 16 * slow);
    c.left[i]! += a.process(x1) * env * 5;
    c.right[i]! += b.process(x2) * env * 5;
  }
  for (let k = 0; k < 13; k++) {
    const at = 0.2 + (long - 0.6) * ((k + r()) / 13);
    const s0 = Math.round(at * sr);
    const g = pan((r() - 0.5) * 1.1);
    const amp = 0.3 * hump(s0, c.length, 0.55) * (0.4 + r());
    const band = new Biquad('bandpass', 210 + 240 * r(), 2.4, sr);
    for (let i = 0; i < 0.09 * sr; i++) mix(c, s0 + i, band.process(i < 60 ? r() * 2 - 1 : 0) * amp * 5, g);
  }
  return finish(c, LOUDNESS_DB.rumble, -9);
}

/** Rows push up from below: stone on stone, one notch, and a thud as they lock in. */
export function renderGrind(seed: number, sr: number): StereoSamples {
  const r = rng(seed * 4201);
  const c = new Canvas(Math.round(0.5 * sr), sr);
  const [l, m] = [new Biquad('bandpass', 420, 0.9, sr), new Biquad('bandpass', 520, 0.9, sr)];
  const n = Math.round(0.26 * sr);
  let grip = 0;
  for (let i = 0; i < n; i++) {
    // It moves in jerks: fast ones, none like the other.
    if (r() < 0.0016) grip = 1;
    grip *= 0.9985;
    const env = hump(i, n, 0.6) * (0.3 + grip);
    c.left[i]! += l.process(r() * 2 - 1) * env * 2.4;
    c.right[i]! += m.process(r() * 2 - 1) * env * 2.4;
  }
  let ph = 0;
  const s0 = Math.round(0.22 * sr);
  for (let i = 0; i < 0.26 * sr; i++) {
    const t = i / sr;
    ph += (TAU * (62 + 60 * Math.exp(-34 * t))) / sr;
    mix(c, s0 + i, Math.sin(ph) * Math.min(1, t / 0.003) * Math.exp(-15 * t) * 1.3, MIDDLE);
  }
  return finish(c, LOUDNESS_DB.grind, -7);
}

/** A piece slides on over ice until something stops it. */
export function renderSlide(seed: number, sr: number): StereoSamples {
  const r = rng(seed * 9043);
  const c = new Canvas(Math.round(0.3 * sr), sr);
  const ice = new Sweep(sr, 0.4);
  const n = Math.round(0.26 * sr);
  for (let i = 0; i < n; i++) {
    const u = i / n;
    mix(c, i, ice.run(r() * 2 - 1, 3400 - 1900 * u) * hump(i, n, 0.25) * 1.6, pan(-0.2 + 0.4 * u));
  }
  return finish(c, LOUDNESS_DB.slide, -14);
}

/** Frost creeps over the blocks: hundreds of tiny needles, thicker and thicker, then stillness. */
export function renderFrost(seed: number, sr: number): StereoSamples {
  const r = rng(seed * 6967);
  const long = 0.95;
  const c = new Canvas(Math.round((long + 0.15) * sr), sr);
  for (let k = 0; k < 170; k++) {
    const u = r() ** 0.7;
    const s0 = Math.round(u * long * 0.8 * sr);
    const hz = 2600 + 4800 * r();
    const g = pan((r() - 0.5) * 1.7);
    const amp = 0.12 + 0.5 * r() ** 3;
    let ph = r() * TAU;
    const n = Math.round((0.01 + 0.03 * r()) * sr);
    for (let i = 0; i < n; i++) {
      ph += (TAU * hz) / sr;
      mix(c, s0 + i, Math.sin(ph) * amp * Math.exp((-6 * i) / n) * Math.min(1, i / 12), g);
    }
  }
  return finish(c, LOUDNESS_DB.frost, -14);
}
