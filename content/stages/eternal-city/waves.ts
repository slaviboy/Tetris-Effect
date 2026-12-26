import { exp, float, vec2, vec3 } from 'three/tsl';
import { bakedNoise } from '@prismfall/sdk';
import { f, v2, v3, type F, type V2 } from './air';

/**
 * The waves of the river, from a swell of five metres down to ripples of a hand's breadth. Where they can be
 * made out one by one they lean the water; further away they are finer than a point of the picture, and only
 * their roughness is left. Both together always make up the same water, so that a lamp's streak grows out of
 * the near glitter into the far shine without a seam.
 */

/** Metres from crest to crest, how steep they are on average, which way they run (degrees), and how fast (metres a second). */
export const WAVES = [
  { long: 5.2, steep: 0.012, way: 20, runs: 1.1 },
  { long: 2.1, steep: 0.022, way: -32, runs: 0.75 },
  { long: 0.86, steep: 0.034, way: 48, runs: 0.5 },
  { long: 0.36, steep: 0.042, way: -8, runs: 0.32 },
  { long: 0.15, steep: 0.034, way: 75, runs: 0.2 },
] as const;
/** How rough even the smoothest water is, as a slope. */
export const SMOOTH = 0.016;
/** The noise the waves are made of goes so far from nothing on average. */
const NOISE = 0.27;
const RAD = Math.PI / 180;

/** 1 where a wave of this length can be seen by itself .. 0 where it would be grain: half of it is left where it is five points of the picture long, a sixth where it is three. `point`: metres a point covers along the line of sight. */
const shownAt = (long: number, point: F): F => f(exp(point.div(long).pow(2).mul(-16)));

/** How the waves lean the water at a place (metres, right and towards the viewer). `rough`: 1 as they are above. */
export function wavesAt(at: V2, time: F, drift: F, rough: F, point: F): V2 {
  let sum = v2(vec2(0, 0));
  WAVES.forEach((w, i) => {
    const [c, s] = [Math.cos(w.way * RAD), Math.sin(w.way * RAD)];
    // A crest and a trough take two cells of the noise.
    const cell = w.long / 2;
    const q = v2(vec2(at.x.mul(c).add(at.y.mul(s)).sub(time.mul(w.runs)), at.y.mul(c).sub(at.x.mul(s)).add(drift.mul(0.25))).div(cell));
    const turns = f(time.mul(0.24 / Math.sqrt(w.long)).add(i * 3.3));
    const lean = v2(vec2(bakedNoise(v3(vec3(q.x, turns, q.y))), bakedNoise(v3(vec3(q.x.add(7.7), turns.add(5.1), q.y.add(1.9))))));
    sum = v2(sum.add(lean.mul(shownAt(w.long, point).mul(w.steep / NOISE))));
  });
  return v2(sum.mul(rough));
}

/** How rough the water still is under what is seen of its waves: the square of a slope. */
export function roughAt(rough: F, point: F): F {
  let left = f(float(0));
  for (const w of WAVES) left = f(left.add(shownAt(w.long, point).pow(2).oneMinus().mul(w.steep ** 2)));
  return f(left.mul(rough).mul(rough).add(SMOOTH ** 2));
}

/** The same in plain numbers, for the tests: how rough the water is as a whole. */
export const ROUGH = Math.sqrt(WAVES.reduce((s, w) => s + w.steep ** 2, SMOOTH ** 2));
