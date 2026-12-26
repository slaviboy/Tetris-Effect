import { TAUT } from './place';

/**
 * How the web moves: it swells in the wind, it bounces when its spider shakes it, and whatever
 * touches it sends a wave along its threads. The same sums stand in the shaders (`air.ts`); here
 * they carry her feet.
 */

/** Waves at once; how fast they run (units a second), how far they reach, how fast they die away and how fast they beat. */
export const PLUCK = { most: 6, speed: 58, reach: 21, fade: 2.1, beat: 16 } as const;

export interface Swinging {
  readonly time: number;
  /** Units the middle stands before the web's plane, and to the right and up in it. */
  readonly belly: number;
  readonly aside: number;
  readonly bounce: number;
  /** The waves: where they began (`x`, `y` in the web's plane), when (`z`), how strong (`w`). */
  readonly plucks: readonly { readonly x: number; readonly y: number; readonly z: number; readonly w: number }[];
}

/** How freely a place of the web swings: the middle most, the frame not at all. */
export function free(u: number, v: number): number {
  const k = 1 - Math.min(1, (u * u + v * v) / (TAUT * TAUT));
  return k * k;
}

/** The wave of a touch, `far` units from it and `age` seconds after it (-1..1, times its strength). */
export function waveOf(far: number, age: number): number {
  const t = age - far / PLUCK.speed;
  return t <= 0 ? 0 : Math.exp(-far / PLUCK.reach - t * PLUCK.fade) * Math.sin(t * PLUCK.beat);
}

/** How far a place of the web is from where it hangs at rest: to the right, up, and towards the viewer. */
export function swingAt(s: Swinging, u: number, v: number): readonly [number, number, number] {
  const k = free(u, v);
  let [a, b, c] = [k * s.aside, k * s.bounce, k * s.belly];
  for (const p of s.plucks) {
    const age = s.time - p.z;
    if (p.w === 0 || age < 0 || age > 5) continue;
    const [du, dv] = [u - p.x, v - p.y];
    const far = Math.hypot(du, dv);
    const w = k * p.w * waveOf(far, age);
    // Along the way it runs, as a pulse runs along a string, and out of the plane.
    a += (w * du) / (far + 1.5);
    b += (w * dv) / (far + 1.5);
    c += w * 0.8;
  }
  return [a, b, c];
}
