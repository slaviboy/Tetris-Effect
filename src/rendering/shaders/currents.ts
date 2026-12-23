import type { Node } from 'three/webgpu';
import { cos, dot, sin, vec3 } from 'three/tsl';

/**
 * Currents (since SDK 1.10): a smooth field of eddies that turns over slowly, for dots that should
 * drift together like snow in water or dust in air rather than each on an orbit of its own.
 *
 * It is a sum of three Arnold-Beltrami-Childress flows, each turned to its own axes, half the size
 * and faster than the one before. Such a flow has no divergence, so dots carried along it never
 * gather into clumps or leave holes, and it costs a few sines rather than the eighteen noise
 * lookups of a curl of noise. `currents()` is the shader's; `currentsAt()` is the same field on the
 * CPU (creatures that ride it, and the tests).
 */
interface Eddies {
  /** Turns per unit of the input (each octave is finer). */
  readonly f: number;
  /** Radians per second the pattern shifts. */
  readonly s: number;
  readonly amp: readonly [number, number, number];
  readonly phase: readonly [number, number, number];
  /** The octave's own axes (a rotation, by rows). */
  readonly axes: readonly [readonly [number, number, number], readonly [number, number, number], readonly [number, number, number]];
}

/** The rotation about `axis` (unit) by `angle`, as rows. */
function turn(axis: readonly [number, number, number], angle: number): Eddies['axes'] {
  const [x, y, z] = axis;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const k = 1 - c;
  return [
    [c + x * x * k, x * y * k - z * s, x * z * k + y * s],
    [y * x * k + z * s, c + y * y * k, y * z * k - x * s],
    [z * x * k - y * s, z * y * k + x * s, c + z * z * k],
  ];
}

const S3 = 1 / Math.sqrt(3);
const S2 = Math.SQRT1_2;
const OCTAVES: readonly Eddies[] = [
  { f: 1, s: 0.23, amp: [0.34, 0.29, 0.25], phase: [0, 1.7, 3.1], axes: turn([S3, S3, S3], 0.61) },
  { f: 2.07, s: -0.37, amp: [0.17, 0.2, 0.15], phase: [2.3, 0.4, 5.2], axes: turn([S2, 0, -S2], 1.27) },
  { f: 4.31, s: 0.71, amp: [0.09, 0.07, 0.1], phase: [4.4, 2.9, 1.1], axes: turn([0, S2, S2], 2.13) },
];

/** The furthest any component of the field can reach: scale by it to keep a displacement within bounds. */
export const CURRENTS_MAX = OCTAVES.reduce((sum, o) => {
  // Each axis of the flow is at most the sum of two amplitudes; the turn can add up all three axes.
  const [a, b, c] = o.amp;
  return sum + Math.hypot(a + c, b + a, c + b);
}, 0);

/**
 * The current at `p` (dimensionless: divide a world position by the size of an eddy) at `time`
 * seconds: a vector about one unit long at most in practice, zero on average.
 */
export function currents(p: Node<'vec3'>, time: Node<'float'>): Node<'vec3'> {
  let sum: Node<'vec3'> = vec3(0, 0, 0) as unknown as Node<'vec3'>;
  for (const o of OCTAVES) {
    const [r0, r1, r2] = o.axes;
    const x = dot(p, vec3(...r0)).mul(o.f).add(time.mul(o.s)).add(o.phase[0]);
    const y = dot(p, vec3(...r1)).mul(o.f).add(time.mul(o.s * 0.83)).add(o.phase[1]);
    const z = dot(p, vec3(...r2)).mul(o.f).add(time.mul(o.s * 1.19)).add(o.phase[2]);
    const [a, b, c] = o.amp;
    const vx = sin(z).mul(a).add(cos(y).mul(c));
    const vy = sin(x).mul(b).add(cos(z).mul(a));
    const vz = sin(y).mul(c).add(cos(x).mul(b));
    // Back from the octave's axes to the world's.
    sum = sum.add(vec3(...r0).mul(vx)).add(vec3(...r1).mul(vy)).add(vec3(...r2).mul(vz)) as unknown as Node<'vec3'>;
  }
  return sum;
}

/** The same field on the CPU, written to `out`. */
export function currentsAt(px: number, py: number, pz: number, time: number, out: { x: number; y: number; z: number }): { x: number; y: number; z: number } {
  out.x = 0;
  out.y = 0;
  out.z = 0;
  for (const o of OCTAVES) {
    const [r0, r1, r2] = o.axes;
    const x = (px * r0[0] + py * r0[1] + pz * r0[2]) * o.f + time * o.s + o.phase[0];
    const y = (px * r1[0] + py * r1[1] + pz * r1[2]) * o.f + time * o.s * 0.83 + o.phase[1];
    const z = (px * r2[0] + py * r2[1] + pz * r2[2]) * o.f + time * o.s * 1.19 + o.phase[2];
    const [a, b, c] = o.amp;
    const vx = a * Math.sin(z) + c * Math.cos(y);
    const vy = b * Math.sin(x) + a * Math.cos(z);
    const vz = c * Math.sin(y) + b * Math.cos(x);
    out.x += r0[0] * vx + r1[0] * vy + r2[0] * vz;
    out.y += r0[1] * vx + r1[1] * vy + r2[1] * vz;
    out.z += r0[2] * vx + r1[2] * vy + r2[2] * vz;
  }
  return out;
}
