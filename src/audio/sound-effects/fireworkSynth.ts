/**
 * Fireworks as they are heard across a bay: a shell that bursts two or three kilometres away, and the
 * crackle of the glitter that hangs in the air after it. Synthesised sample by sample like the creature
 * sounds (pure and deterministic per seed). Distance has taken the crack out of them: what arrives is soft,
 * low and round, with the hills answering a moment later, so that many in a row never tire the ear.
 */
import { finish, mix, pan } from './creatureSynth';
import { Biquad, Canvas, rng, type StereoSamples } from './impactSynth';

/** Energy above 150 Hz at gain 1, as for the creature sounds (the weight of a big shell lies below that). */
const LOUDNESS_DB = { firework: -40, crackle: -47 } as const;

type Pan = ReturnType<typeof pan>;
/** Swells from nothing to one within `rise` samples. */
const swell = (i: number, rise: number): number => {
  const u = Math.min(1, i / rise);
  return u * u * (3 - 2 * u);
};

/** A low tone that swells up, sags in pitch and dies away within `t60` seconds. */
function push(c: Canvas, s0: number, hz: number, t60: number, amp: number, rise: number, g: Pan): void {
  const decay = Math.exp(-6.9 / (t60 * c.sr));
  let [ph, env] = [0, amp];
  for (let i = 0; i < t60 * 1.2 * c.sr; i++) {
    ph += (2 * Math.PI * hz * (0.72 + 0.28 * Math.exp((-14 * i) / c.sr))) / c.sr;
    mix(c, s0 + i, Math.sin(ph) * env * swell(i, rise * c.sr), g);
    env *= decay;
  }
}

/** One arrival of the burst: a push of air that swells within some milliseconds, and the noise it rolls along with. */
function boom(c: Canvas, at: number, amp: number, w: number, dull: number, side: number, r: () => number): void {
  const s0 = Math.round(at * c.sr);
  const g = pan(side);
  // The bigger the shell the lower and longer.
  const hz = (78 - 30 * w) * (0.94 + r() * 0.12);
  push(c, s0, hz, 0.4 + 0.4 * w, amp * 0.85, 0.014, g);
  push(c, s0, hz * 1.53, 0.24 + 0.12 * w, amp * 0.42, 0.01, g);
  const [low, air] = [new Biquad('lowpass', (620 - 260 * w) * dull, 0.6, c.sr), new Biquad('lowpass', 1500 * dull, 0.5, c.sr)];
  const long = 0.5 + 0.5 * w;
  const n = Math.min(c.length - s0, Math.round(long * 1.4 * c.sr));
  const [rise, fall, crisp] = [(0.007 + 0.006 * w) * c.sr, Math.exp(-6.9 / (long * c.sr)), Math.exp(-6.9 / (0.075 * c.sr))];
  let [body, edge] = [amp * 1.7, amp * 0.5 * dull * (1 - 0.45 * w)];
  for (let i = 0; i < n; i++) {
    const x = r() * 2 - 1;
    mix(c, s0 + i, (low.process(x) * body + air.process(x) * edge) * swell(i, rise), g);
    body *= fall;
    edge *= crisp;
  }
}

/** A shell bursting far away. `weight` 0..1: a rocket from somebody's roof, or one of the great shells over the beach. */
export function renderFirework(weight: number, seed: number, sampleRate: number): StereoSamples {
  const w = Math.max(0, Math.min(1, weight));
  const r = rng(seed * 7307 + Math.round(w * 131));
  const c = new Canvas(Math.round((1.45 + 0.95 * w) * sampleRate), sampleRate);
  const side = (r() - 0.5) * 0.3;
  boom(c, 0.002, 1, w, 1, side, r);
  // The mountains round the bay give it back, twice, from the other side and duller each time.
  const first = 0.27 + r() * 0.12;
  boom(c, first, 0.3 + 0.08 * w, w, 0.55, -Math.sign(side || 1) * 0.45, r);
  boom(c, first + 0.3 + r() * 0.16, 0.15 + 0.07 * w, w, 0.36, side * 1.8, r);
  // What rolls on after a great one.
  const roll = new Biquad('lowpass', 190 + 60 * r(), 0.7, sampleRate);
  let slow = 0;
  for (let i = 0; i < c.length; i++) {
    const t = i / sampleRate;
    slow += (r() * 2 - 1 - slow) * 0.0009;
    const v = roll.process(r() * 2 - 1) * 0.6 * w * Math.min(1, t / 0.12) * Math.exp(-2.4 * t) * (1 + 14 * slow);
    c.left[i]! += v;
    c.right[i]! += v;
  }
  return finish(c, LOUDNESS_DB.firework + 2 * w, -9);
}

/** The glitter of a golden willow: a hundred tiny pops, thick at first and thinner and thinner. */
export function renderCrackle(seed: number, sampleRate: number): StereoSamples {
  const r = rng(seed * 4409);
  const long = 1.9;
  const c = new Canvas(Math.round((long + 0.1) * sampleRate), sampleRate);
  const many = 110 + Math.round(r() * 40);
  for (let k = 0; k < many; k++) {
    // Most of them in the first half second, some after everybody has stopped listening.
    const t = long * (0.03 + 0.97 * r() ** 2.1);
    const s0 = Math.round(t * sampleRate);
    const g = pan((r() - 0.5) * 1.5);
    const band = new Biquad('bandpass', 900 + 2300 * r(), 2.2, sampleRate);
    const amp = (0.25 + 0.75 * r() ** 2) * (1 - 0.6 * (t / long)) * Math.min(1, t / 0.2);
    const [n, hit] = [Math.round(0.012 * sampleRate), Math.round((0.0004 + 0.0007 * r()) * sampleRate)];
    for (let i = 0; i < n; i++) mix(c, s0 + i, band.process(i < hit ? r() * 2 - 1 : 0) * amp * 4, g);
  }
  return finish(c, LOUDNESS_DB.crackle, -14);
}
