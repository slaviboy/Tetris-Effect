/**
 * The light on the ground of "Morning on Mars" (`build-mars.ts`): how high stands what is before the sun
 * and before the light of the night at every point of the picture, and how much of the sky is open to it.
 */
import { NIGHT, SUN, UP } from '../content/stages/morning-on-mars/place.ts';
import { at, each, fieldOf, type Field } from './eruption-shape.ts';
import type { Ground } from './mars-ground.ts';
import { evened, placeAt } from './mars-shape.ts';
import { STANDS } from './relief-cast.ts';

/** What the light needs to know of a ground. */
export type Lit = Pick<Ground, 'frame' | 'normal' | 'far' | 'solid' | 'heights'>;
type Heights = (x: number, z: number) => number;

const RAD = Math.PI / 180;
/** From this many metres on, what stands before a light is worked out once for a place of the ground, not for each point of the picture. */
const FAR_FROM = 1.2;
/** Degrees to both sides of a light that are asked too: the crest of the cliff is ragged, and far from it the edge of its shadow is not. */
const BESIDE: readonly number[] = [-1, -0.5, 0, 0.5, 1];

/** How high (degrees) the ground stands before a light at a place, between two distances from it, asked every `step` metres. `azimuth`: radians to the right of ahead (-z). */
export function stands(height: Heights, [x, y, z]: readonly [number, number, number], azimuth: number, from: number, to: number, step: number): number {
  const [sx, sz] = [Math.sin(azimuth), -Math.cos(azimuth)];
  let best = -0.2;
  for (let t = from; t < to; t += Math.max(step, t * 0.006)) best = Math.max(best, (height(x + sx * t, z + sz * t) - y) / t);
  return Math.atan(best) / RAD;
}

/** The mean of what stands before a light and a little to both sides of it, but for what is close by. */
const standsWide = (height: Heights, place: readonly [number, number, number], azimuth: number, to: number): number => BESIDE.reduce((s, d) => s + stands(height, place, azimuth + d * RAD, FAR_FROM, to, 0.1), 0) / BESIDE.length;

/**
 * From a place on a wall out into the open: heights know a wall only as a step, and all that lies on its
 * face as inside it. `n`: the way the wall faces.
 */
export function steppedOut(height: Heights, [x, y, z]: readonly [number, number, number], n: readonly [number, number, number], step: number, most = 1.8): readonly [number, number, number] {
  const level = Math.hypot(n[0], n[2]);
  if (level < 0.25) return [x, y, z];
  const [dx, dz] = [n[0] / level, n[2] / level];
  for (let out = 0; out < most; out += step) if (height(x + dx * out, z + dz * out) <= y) return [x + dx * out, y, z + dz * out];
  return [x, y, z];
}

/**
 * A small patch that a light seems to reach though all round it is in the shade is a fault of the heights:
 * it gets what stands before the light beside it. What touches the sky (`far` is NaN there) or the edge of
 * the picture is left alone: so is the crest of a cliff, which the sun does reach.
 */
export function noLonePatches(data: Uint8Array, channels: number, channel: number, [W, H]: readonly [number, number], far: Float32Array, limit: number, most: number): number {
  const done = new Uint8Array(W * H);
  const free = (k: number): boolean => data[k * channels + channel]! < limit;
  let filled = 0;
  for (let from = 0; from < W * H; from++) {
    if (done[from] || Number.isNaN(far[from]!) || !free(from)) continue;
    const patch = [from];
    done[from] = 1;
    let [open, sum, many] = [false, 0, 0];
    for (let at0 = 0; at0 < patch.length; at0++) {
      const k = patch[at0]!;
      const [i, j] = [k % W, Math.floor(k / W)];
      if (i === 0 || j === 0 || i === W - 1 || j === H - 1) {
        open = true;
        continue;
      }
      for (const o of [k - 1, k + 1, k - W, k + W]) {
        if (Number.isNaN(far[o]!)) open = true;
        else if (!free(o)) {
          sum += data[o * channels + channel]!;
          many++;
        } else if (!done[o]) {
          done[o] = 1;
          patch.push(o);
        }
      }
    }
    if (open || patch.length > most || many === 0) continue;
    for (const k of patch) data[k * channels + channel] = Math.round(sum / many);
    filled++;
  }
  return filled;
}

const toByte = (v: number): number => Math.max(0, Math.min(255, Math.round(v * 255)));

/** Half as fine as the picture: before the sun, before the light of the night (both `STANDS`), open sky. */
export function lightOn(g: Lit): { readonly width: number; readonly height: number; readonly data: Uint8Array } {
  const { frame } = g;
  const [W, H] = [frame.width / 2, frame.height / 2];
  const half = { ...frame, width: W, height: H };
  const [fine, wide] = g.heights as [Field, Field];
  const isFine = (x: number, z: number): boolean => x > fine.x0 + 0.2 && x < fine.x0 + fine.wide * fine.step - 0.2 && z > fine.z0 + 0.2 && z < fine.z0 + fine.high * fine.step - 0.2;
  const ground: Heights = (x, z) => (isFine(x, z) ? at(fine, x, z) : at(wide, x, z));
  const plain: Heights = (x, z) => at(wide, x, z);

  const [sun, moon] = [SUN * RAD, NIGHT * RAD];
  const plan = (azimuth: number, to: number): Field => each(fieldOf(-48, -46, 0.1, 960, 465), (x, z) => standsWide(plain, [x, plain(x, z), z], azimuth, to));
  const [farSun, farMoon] = [plan(sun, 55), plan(moon, 40)];
  const onPlan = (x: number, z: number): boolean => Math.abs(x) < 47.5 && z > -45.5 && z < 0.3;

  const data = new Uint8Array(W * H * 3).fill(255);
  const log = new Float32Array(W * H).fill(NaN);
  const inRange = (v: number): number => toByte((v - STANDS[0]) / (STANDS[1] - STANDS[0]));
  for (let k = 0; k < W * H; k++) {
    const [i, j] = [k % W, Math.floor(k / W)];
    // Of the four points of the picture the nearest one that has ground.
    let o = -1;
    for (const p of [0, 1, frame.width, frame.width + 1].map((q) => j * 2 * frame.width + i * 2 + q)) if (g.solid[p]! > 0.02 && (o < 0 || g.far[p]! < g.far[o]!)) o = p;
    if (o < 0) continue;
    const far = g.far[o]!;
    log[k] = Math.log(far);
    const [x, y, z] = placeAt(half, i + 0.5, j + 0.5, far);
    const res = isFine(x, z) ? fine.step : wide.step;
    // A little off the surface, or a slope would stand in its own light.
    const off = Math.max(res * 1.6, far * 0.0012);
    const n = [g.normal[o * 3]! / 127, g.normal[o * 3 + 1]! / 127, g.normal[o * 3 + 2]! / 127] as const;
    const place = steppedOut(ground, [x + n[0] * off, y + UP + Math.max(0.3, n[1]) * off * 0.7, z + n[2] * off], n, res);
    const step = Math.max(res, far * 0.0016);
    // What is close by is asked with steps as short as a stone is wide. On the ground the rest is known; on a wall it is asked as well.
    const known = onPlan(place[0], place[2]) && Math.abs(plain(place[0], place[2]) - (y + UP)) < 0.2;
    const before = (azimuth: number, all: Field, to: number): number => Math.max(stands(ground, place, azimuth, step, FAR_FROM * 1.1, step), known ? at(all, place[0], place[2]) : standsWide(plain, place, azimuth, to));
    data[k * 3] = inRange(before(sun, farSun, 55));
    data[k * 3 + 1] = inRange(before(moon, farMoon, 40));
    let open = 0;
    for (let q = 0; q < 8; q++) {
      const way = (q * Math.PI) / 4 + 0.2;
      open += Math.cos(Math.max(0, stands(ground, place, way, step * 1.5, 1.2, step * 1.5), stands(plain, place, way, 1.2, 9, 0.5)) * RAD) ** 2 / 8;
    }
    // Under an overhang there is still what comes from the sides.
    data[k * 3 + 2] = toByte(0.1 + 0.9 * open);
  }
  for (const channel of [0, 1]) noLonePatches(data, 3, channel, [W, H], log, inRange(33), 700);
  const same = (a: number, b: number): boolean => Math.abs(log[a]! - log[b]!) < 0.05;
  return { width: W, height: H, data: evened(data, 3, [W, H], 2, same) };
}
