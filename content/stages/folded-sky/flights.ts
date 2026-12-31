import { Matrix4, Vector3, type Quaternion } from 'three/webgpu';

/**
 * How the paper cranes fly: they come up out of the depth on both sides of the board, climb past it in long bows, and
 * draw away under the folds of the sky. Everything here is worked out from the time alone, so it
 * can be tried without a picture.
 */

export interface Flight {
  /** Seconds before it shows, and how long it is on its way. */
  readonly wait: number;
  readonly lasts: number;
  /** -1 on the left side of the board, 1 on the right. */
  readonly side: number;
  /** Chance of its own, each 0..1: how far out it flies, how deep, how it sways, and its paper. */
  readonly out: number;
  readonly deep: number;
  readonly sway: number;
  readonly paper: number;
  /** Metres from tip to tip. */
  readonly wide: number;
}

/** How many cranes rise for so many lines. */
export const FLOCK = [0, 3, 6, 10, 40] as const;
/** The most that are in the air at once. */
export const MOST_CRANES = 48;
/** The papers' places in the model's picture: white, vermilion, blue and gold, with how often each is taken. */
const PAPER_SHARE = [0.4, 0.62, 0.8, 1] as const;

export const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
const smooth = (from: number, to: number, v: number): number => {
  const t = clamp01((v - from) / (to - from));
  return t * t * (3 - 2 * t);
};

/** The flights of one clear. `share`: how many of them the machine, the settings and the player allow (0..1). */
export function flightsFor(lines: number, rand: () => number, share = 1): Flight[] {
  const whole = FLOCK[Math.min(4, Math.max(0, Math.round(lines)))]!;
  const many = whole ? Math.max(1, Math.round(whole * share)) : 0;
  const [first, from] = [rand() < 0.5 ? -1 : 1, rand()];
  return Array.from({ length: many }, (_, i) => ({
    // One after the other, on both sides in turn; a great flock comes up in a stream.
    wait: (i / Math.max(1, many)) * (0.5 + many * 0.055) + rand() * 0.18,
    lasts: 6.4 + rand() * 2.2,
    side: i % 2 ? -first : first,
    // Spread evenly over width and depth, so that no two of them fly in one place.
    out: (i * 0.618 + from) % 1,
    deep: (i * 0.755 + from * 3.7) % 1,
    sway: rand(),
    paper: rand(),
    wide: 2.1 + rand() * 0.8,
  }));
}

/** Which of the four papers a crane is made of. */
export const paperOf = (lot: number): number => PAPER_SHARE.findIndex((s) => lot <= s);

/** Where a crane is after the share `s` (0..1) of its way, in the world's own metres (the board stands round nothing, ten to each side of it up and down). */
export function placeOn(o: Flight, s: number, out = new Vector3()): Vector3 {
  const t = o.lasts * s;
  // Beside the board for the eye, which stands 31 m before it: the deeper one flies, the further out.
  const near = (7.2 + o.out * 3.4) * (1 + (3 + o.deep * 14) / 31);
  // They sweep out to the side and come back, so that one sees them from there: neck, wings and tail.
  const x = o.side * (near + (7 + 5 * o.out) * Math.sin(Math.min(1, s * 1.25) * Math.PI) + Math.sin(t * 0.9 + o.sway * 6.3) * (0.5 + 0.4 * o.deep));
  const y = -19 + 30 * s ** 0.8 + 15 * s * s + Math.sin(t * 1.35 + o.sway * 11) * 0.45;
  // They draw away all the time, at last fast; those on the right towards the place where the folds meet, the others up along the folds, so that none crosses behind the board.
  const z = -3 - o.deep * 14 - 9 * s - 96 * s ** 3;
  return out.set(x + (o.side > 0 ? 30 : -14) * s ** 2.8, y, z);
}

const [here, there, ahead, up, right] = [new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Vector3()];
const frame = new Matrix4();

/** A crane at a moment: where it is, how it is turned (its head goes first, and it leans into its bows), how far its wings are up, and how much of it is there. */
export function craneAt(o: Flight, age: number, at: Vector3, turn: Quaternion): { readonly wings: number; readonly there: number } {
  const t = age - o.wait;
  const s = clamp01(t / o.lasts);
  placeOn(o, s, at);
  const step = 0.012;
  placeOn(o, Math.min(1, s + step), there);
  placeOn(o, Math.max(0, s - step), here);
  ahead.copy(there).sub(here).normalize();
  // Paper cranes hang rather level under their wings, however steeply they climb.
  ahead.y *= 0.55;
  ahead.normalize();
  // How hard its way bends to the side says how far it leans.
  const bend = there.x + here.x - 2 * at.x;
  up.set(clamp01(Math.abs(bend) * 9) * Math.sign(bend) * 0.5, 1, 0).normalize();
  right.crossVectors(ahead, up).normalize();
  up.crossVectors(right, ahead);
  turn.setFromRotationMatrix(frame.makeBasis(right, up, ahead.negate()));
  // Strong beats at first, then it sails between them.
  const beat = Math.sin(t * (9.4 + o.sway * 2.2) + o.sway * 6.3);
  const strong = 0.62 - 0.34 * smooth(0.3, 0.8, s) * (0.5 + 0.5 * Math.sin(t * 1.1 + o.sway * 9));
  return { wings: beat * strong + 0.16, there: t < 0 || s >= 1 ? 0 : smooth(0, 0.03, s) * (1 - smooth(0.86, 1, s)) };
}
