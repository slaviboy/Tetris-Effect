import { DEG, smooth } from './sheet';

/**
 * A crane's body, made ready to fly.
 *
 * The model (`whooping-crane.glb`) is one stiff mesh caught in the middle of a downstroke, turned
 * and nose-up, with its legs hanging and its neck raised. It has no skeleton. So its dots are
 * sorted here once into what they belong to and laid straight: the body level and facing -x, the
 * neck stretched out and the legs trailing as cranes fly, and each wing opened flat. A wing dot no
 * longer knows where it was in space but where it is on the wing: how far out along it, how far
 * back from its middle, how far above its surface. The shader bends the wing again as it beats.
 *
 * Coordinates of the model: metres, y up. The angles and joints are read off the mesh.
 */

/** Turned about y by this to face -x, then nose down by this to lie level; about this point. */
const TURN = { yaw: 26 * DEG, pitch: 20.6 * DEG, x: 0.03, y: 0.45 } as const;
const HIP = { x: 0.14, y: 0.34, turn: 40 * DEG } as const;
const NECK = { x: -0.15, y: 0.51, turn: 25 * DEG } as const;
const HEAD = { x: -0.285, y: 0.665, turn: -43 * DEG } as const;
/** Half the width of the body: a wing begins here. */
export const SHOULDER = 0.105;
/** Length of a wing laid flat, from the shoulder: what `out` is measured against. */
export const WING = 0.56;

export interface CraneDots {
  readonly count: number;
  /**
   * Body dots: x (forward is -x), y, z (left is +z), from the middle of the body. Wing dots: x back
   * from the wing's middle line, height above its surface, distance out along it.
   */
  readonly place: Float32Array;
  /** Surface normals in the same frames. */
  readonly normal: Float32Array;
  /** 0 body, 1 left wing (+z), -1 right wing. */
  readonly wing: Float32Array;
  /** 0 black (flight feathers, bill, legs) .. 1 white. */
  readonly white: Float32Array;
}

const rotate = (x: number, y: number, angle: number): [number, number] => [x * Math.cos(angle) - y * Math.sin(angle), x * Math.sin(angle) + y * Math.cos(angle)];

export function layOut(dots: { readonly count: number; readonly positions: Float32Array; readonly normals: Float32Array; readonly colors: Float32Array }): CraneDots {
  const n = dots.count;
  const place = new Float32Array(n * 3);
  const normal = new Float32Array(n * 3);
  const wing = new Float32Array(n);
  const white = new Float32Array(n);
  const BINS = 18;
  // The wings' own lines, a table for each side: mean height and mean place along the body by span.
  const table = [0, 1].map(() => ({ n: new Float64Array(BINS), x: new Float64Array(BINS), y: new Float64Array(BINS) }));
  const span = 0.62 - SHOULDER;
  const cy = Math.cos(TURN.yaw);
  const sy = Math.sin(TURN.yaw);
  for (let i = 0; i < n; i++) {
    const px = dots.positions[i * 3]!;
    const py = dots.positions[i * 3 + 1]!;
    const pz = dots.positions[i * 3 + 2]!;
    const mx = dots.normals[i * 3]!;
    const my = dots.normals[i * 3 + 1]!;
    const mz = dots.normals[i * 3 + 2]!;
    let x = px * cy - pz * sy;
    let y = py;
    const zz = px * sy + pz * cy;
    let nx = mx * cy - mz * sy;
    let ny = my;
    const nz = mx * sy + mz * cy;
    const side = zz >= 0 ? 0 : 1;
    const leg = Math.abs(zz) < 0.17 && x > 0.05 ? smooth(0.35, 0.27, y) : 0;
    const isWing = Math.abs(zz) > SHOULDER && leg < 0.5 && x > -0.2 && x < 0.36;
    if (!isWing) {
      const bend = (about: { x: number; y: number }, angle: number): void => {
        const [rx, ry] = rotate(x - about.x, y - about.y, angle);
        x = about.x + rx;
        y = about.y + ry;
        [nx, ny] = rotate(nx, ny, angle);
      };
      if (leg > 0) bend(HIP, HIP.turn * leg);
      const neck = smooth(-0.14, -0.23, x);
      const head = smooth(-0.262, -0.315, x);
      if (head > 0) bend(HEAD, HEAD.turn * head);
      if (neck > 0) bend(NECK, NECK.turn * neck);
    }
    const [lx, ly] = rotate(x - TURN.x, y - TURN.y, TURN.pitch);
    const [mxx, myy] = rotate(nx, ny, TURN.pitch);
    place[i * 3] = lx;
    place[i * 3 + 1] = ly;
    place[i * 3 + 2] = zz;
    normal[i * 3] = mxx;
    normal[i * 3 + 1] = myy;
    normal[i * 3 + 2] = nz;
    wing[i] = isWing ? (side === 0 ? 1 : -1) : 0;
    const lum = dots.colors[i * 3]! * 0.2126 + dots.colors[i * 3 + 1]! * 0.7152 + dots.colors[i * 3 + 2]! * 0.0722;
    white[i] = smooth(0.06, 0.34, lum);
    if (isWing) {
      const b = Math.min(BINS - 1, Math.floor(((Math.abs(zz) - SHOULDER) / span) * BINS));
      const t = table[side]!;
      t.n[b]!++;
      t.x[b]! += lx;
      t.y[b]! += ly;
    }
  }
  // Where a side has no dots at a span, the line goes on from its neighbour; then it is smoothed.
  const lines = table.map((t) => {
    const x = new Float64Array(BINS);
    const y = new Float64Array(BINS);
    for (let b = 0; b < BINS; b++) {
      const seen = t.n[b]! > 0;
      x[b] = seen ? t.x[b]! / t.n[b]! : b > 0 ? x[b - 1]! : 0;
      y[b] = seen ? t.y[b]! / t.n[b]! : b > 0 ? y[b - 1]! : 0;
    }
    for (const a of [x, y]) {
      for (let pass = 0; pass < 3; pass++) {
        const was = Float64Array.from(a);
        for (let b = 0; b < BINS; b++) a[b] = (was[Math.max(0, b - 1)]! + was[b]! * 2 + was[Math.min(BINS - 1, b + 1)]!) / 4;
      }
    }
    // Length along the drooping line.
    const step = span / BINS;
    const length = new Float64Array(BINS);
    for (let b = 1; b < BINS; b++) length[b] = length[b - 1]! + Math.hypot(step, y[b]! - y[b - 1]!);
    return { x, y, length, step };
  });
  for (let i = 0; i < n; i++) {
    if (wing[i] === 0) continue;
    const line = lines[wing[i]! > 0 ? 0 : 1]!;
    const out = (Math.abs(place[i * 3 + 2]!) - SHOULDER) / line.step - 0.5;
    const b = Math.min(BINS - 2, Math.max(0, Math.floor(out)));
    const f = Math.min(1.6, Math.max(-0.5, out - b));
    const at = (a: Float64Array): number => a[b]! + (a[b + 1]! - a[b]!) * f;
    const droop = Math.atan2(line.y[b + 1]! - line.y[b]!, line.step);
    const above = (place[i * 3 + 1]! - at(line.y)) * Math.cos(droop);
    const along = Math.max(0, at(line.length) + 0.5 * line.step + (place[i * 3 + 1]! - at(line.y)) * Math.sin(droop));
    const reach = Math.min(1.1, along / WING);
    // Both wings the same: swept back a little towards the tip, whatever the pose was.
    place[i * 3] = place[i * 3]! - at(line.x) + 0.015 + 0.11 * Math.pow(reach, 1.7);
    place[i * 3 + 1] = above;
    place[i * 3 + 2] = along;
    const sign = wing[i]!;
    const ny = normal[i * 3 + 1]!;
    const nz = normal[i * 3 + 2]! * sign;
    normal[i * 3 + 1] = ny * Math.cos(droop) - nz * Math.sin(droop);
    normal[i * 3 + 2] = ny * Math.sin(droop) + nz * Math.cos(droop);
  }
  return { count: n, place, normal, wing, white };
}

/**
 * `count` dots of the same crane, shared out as a painter would: neck, bill and legs are so thin
 * that by their area they would get a handful of dots and break up into specks. They get theirs
 * first, up to a fifth of all.
 */
export function shareOut(all: CraneDots, count: number): CraneDots {
  const lines: number[] = [];
  const broad: number[] = [];
  for (let i = 0; i < all.count; i++) {
    const x = all.place[i * 3]!;
    (all.wing[i] === 0 && (x < NECK.x || x > 0.24) ? lines : broad).push(i);
  }
  const some = (from: readonly number[], n: number): number[] => Array.from({ length: Math.min(n, from.length) }, (_, k) => from[Math.floor((k * from.length) / Math.min(n, from.length))]!);
  const thin = some(lines, Math.round(count * 0.2));
  const picked = [...thin, ...some(broad, count - thin.length)].sort((a, b) => a - b);
  const pick = (from: Float32Array, width: number): Float32Array => {
    const out = new Float32Array(picked.length * width);
    picked.forEach((i, k) => out.set(from.subarray(i * width, i * width + width), k * width));
    return out;
  };
  return { count: picked.length, place: pick(all.place, 3), normal: pick(all.normal, 3), wing: pick(all.wing, 1), white: pick(all.white, 1) };
}

/**
 * The wing at a moment of its beat: `lift` the angle at the shoulder (radians, up is positive),
 * `bend` how much further the tip is turned, `fold` how far it is drawn in (0..1). The tip follows
 * the shoulder by most of a radian, which is what makes a wing look like one; on the way up it is
 * drawn in a little. `power` 0 is a glide: wings held out, the tips barely moving.
 */
export function wingAt(phase: number, power: number): { lift: number; bend: number; fold: number } {
  const lift = 0.1 + 0.52 * power * Math.sin(phase);
  const tip = 0.02 + (0.1 + 0.78 * power) * Math.sin(phase - 0.95) - 0.1 * (1 - power);
  return { lift, bend: tip - lift, fold: power * 0.55 * Math.max(0, Math.cos(phase - 0.2)) };
}
