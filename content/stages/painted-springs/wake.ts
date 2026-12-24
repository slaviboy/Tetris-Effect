import { clamp01, smooth } from './basin';

/**
 * What a clear does to the ground. The engine sends a front outward from the board; in this world hot
 * water follows it, so the warmth comes up as the front goes by and stays for a while: pool after
 * pool and step after step grow hotter and cool again. A narrow band of light alone passes in a
 * blink, and that of one line is hardly there; this way one line is seen, and four are not much
 * louder.
 *
 * nodes.ts mirrors `wakeAt` for the shader.
 */

/** Seconds in which the warmth comes up before the front and dies down behind it, and how much a small clear is raised (its strength to this power). */
export const WAKE = { lead: 0.16, after: 1.15, lift: 0.4 } as const;

/** The warmth `way` of the way out (0 the board .. 1 as far as the front can go), `age` seconds after a clear of `strength` that gets as far as `reach`; the whole way takes `travel` seconds. */
export function wakeAt(way: number, age: number, strength: number, reach: number, travel: number): number {
  if (strength <= 0) return 0;
  const since = age - way * travel;
  const swell = since < 0 ? Math.exp(-((since / WAKE.lead) ** 2)) : Math.exp(-since / WAKE.after);
  return swell * clamp01(strength) ** WAKE.lift * (1 - smooth((way - reach * 0.75) / (reach * 0.35)));
}
