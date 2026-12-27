import { Matrix4, Vector3, type Quaternion } from 'three/webgpu';

/**
 * How things fly here, as plain numbers: a way through the air is a row of places with the second at which each is passed, and
 * whoever follows it leans into its turns as far as the turn asks for. Places are metres of the site: x to the right, y up from the
 * water, z ahead of the viewer.
 */

export type Spot = readonly [second: number, x: number, y: number, z: number];

/** A smooth way through places in the order of their seconds. */
export class Way {
  readonly begins: number;
  readonly ends: number;
  private readonly spots: readonly Spot[];
  /** How fast each place is passed, in each direction. */
  private readonly speeds: readonly (readonly [number, number, number])[];

  constructor(spots: readonly Spot[]) {
    this.spots = spots;
    this.begins = spots[0]![0];
    this.ends = spots[spots.length - 1]![0];
    this.speeds = spots.map((_, i) => {
      const [a, b] = [spots[Math.max(0, i - 1)]!, spots[Math.min(spots.length - 1, i + 1)]!];
      const dt = Math.max(1e-6, b[0] - a[0]);
      return [(b[1] - a[1]) / dt, (b[2] - a[2]) / dt, (b[3] - a[3]) / dt];
    });
  }
  at(second: number, out = new Vector3()): Vector3 {
    const { spots, speeds } = this;
    const t = Math.min(this.ends, Math.max(this.begins, second));
    let i = 0;
    while (i < spots.length - 2 && t > spots[i + 1]![0]) i++;
    const [a, b] = [spots[i]!, spots[i + 1]!];
    const long = Math.max(1e-6, b[0] - a[0]);
    const s = (t - a[0]) / long;
    const [s2, s3] = [s * s, s * s * s];
    const [h0, h1, k0, k1] = [2 * s3 - 3 * s2 + 1, 3 * s2 - 2 * s3, (s3 - 2 * s2 + s) * long, (s3 - s2) * long];
    const on = (c: 0 | 1 | 2): number => h0 * a[c + 1]! + h1 * b[c + 1]! + k0 * speeds[i]![c] + k1 * speeds[i + 1]![c];
    return out.set(on(0), on(1), on(2));
  }
}

const EARTH_PULLS = 9.81;
const [p0, p1, p2, side, up, nosed] = Array.from({ length: 6 }, () => new Vector3()) as [Vector3, Vector3, Vector3, Vector3, Vector3, Vector3];
const axes = new Matrix4();

export interface Held {
  /** Metres a second, and which way (metres of the site). */
  readonly speed: number;
  readonly along: Vector3;
  /** How far it leans over, in the sense of its turn (radians, to the right more than nothing). */
  readonly lean: number;
}
/**
 * How somebody holds itself on a way at a moment: it looks where it goes and leans into the turn, for a bird is turned by its
 * wings alone. `most`: the furthest it leans (radians).
 */
export function heldOn(place: (second: number, out: Vector3) => Vector3, second: number, most = 1.1, along = new Vector3()): Held {
  const h = 0.05;
  place(second - h, p0);
  place(second, p1);
  place(second + h, p2);
  along.subVectors(p2, p0).divideScalar(2 * h);
  const speed = along.length();
  if (speed < 1e-4) return { speed: 0, along: along.set(0, 0, 1), lean: 0 };
  along.divideScalar(speed);
  // What pushes it to its right hand, on the level.
  side.set(along.z, 0, -along.x);
  const flat = side.length();
  if (flat < 1e-3) return { speed, along, lean: 0 };
  side.divideScalar(flat);
  const push = p2.add(p0).addScaledVector(p1, -2).divideScalar(h * h).dot(side);
  return { speed, along, lean: Math.max(-most, Math.min(most, Math.atan(push / EARTH_PULLS))) };
}

/**
 * The turn that makes a model whose nose points along z, its back up along y, look along a direction of the site and lean over; for
 * places as the viewer has them (z towards the viewer). `nose`: how much further up its nose points than it flies (radians).
 */
export function aimed(along: Vector3, lean: number, nose: number, out: Quaternion): Quaternion {
  nosed.set(along.x, along.y, -along.z).normalize();
  // Its left hand, on the level.
  side.set(nosed.z, 0, -nosed.x);
  if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
  side.normalize();
  up.crossVectors(nosed, side).normalize();
  // Nose up about its left hand, then over to the right about its own length.
  const [cn, sn] = [Math.cos(nose), Math.sin(nose)];
  const [bx, by, bz] = [nosed.x * cn + up.x * sn, nosed.y * cn + up.y * sn, nosed.z * cn + up.z * sn];
  const [ux, uy, uz] = [up.x * cn - nosed.x * sn, up.y * cn - nosed.y * sn, up.z * cn - nosed.z * sn];
  const [cl, sl] = [Math.cos(lean), Math.sin(lean)];
  const [vx, vy, vz] = [ux * cl - side.x * sl, uy * cl - side.y * sl, uz * cl - side.z * sl];
  const [lx, ly, lz] = [side.x * cl + ux * sl, side.y * cl + uy * sl, side.z * cl + uz * sl];
  return out.setFromRotationMatrix(axes.makeBasis(side.set(lx, ly, lz), up.set(vx, vy, vz), nosed.set(bx, by, bz)));
}

/** Soft chance that goes on without a step: -1..1 for a number that grows, another row for every `seed`. */
export function drift(t: number, seed: number): number {
  const at = (k: number): number => {
    const s = Math.sin((k + seed * 57.31) * 127.1) * 43758.5453;
    return (s - Math.floor(s)) * 2 - 1;
  };
  const k = Math.floor(t);
  const s = t - k;
  return at(k) + (at(k + 1) - at(k)) * s * s * s * (s * (s * 6 - 15) + 10);
}
