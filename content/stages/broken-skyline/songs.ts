import type { PartGenerator } from '@game/sdk';

/**
 * What the music of Broken Skyline is made of besides the SDK's own patterns: a melody that decays like something
 * radioactive, and a Geiger counter that listens to it.
 */

/** A note as the SDK's melodies write it: a degree of the scale, and how long it lasts (sixteenths). */
export type Note = readonly [degree: string, long: number];

/** Eight notes over two bars, and the answer to them: down from the fifth, as people sigh. */
export const SIGH: readonly Note[] = [
  ['5', 6], ['6', 2], ['5', 4], ['3', 4], ['6', 6], ['5', 2], ['3', 4], ['1', 4],
  ['4', 6], ['5', 2], ['6', 4], ['4', 4], ['5', 6], ['4', 2], ['2', 4], ['7,', 4],
];

/** What is left of it after so many half-lives: every second note is gone each time, and the one before it lasts on in its place. */
export function left(notes: readonly Note[], lives: number): Note[] {
  const each = 2 ** lives;
  const out: Note[] = [];
  for (let k = 0; k < notes.length; k += each) out.push([notes[k]![0], notes.slice(k, k + each).reduce((a, [, long]) => a + long, 0)]);
  return out;
}
export const written = (notes: readonly Note[]): string => notes.map(([degree, long]) => `${degree}:${long}`).join(' ');

/** A Geiger counter: clicks that keep no time, so many a bar when the section begins and when it ends. */
export const geiger = (from: number, to: number, vel = 0.5): PartGenerator => ({ inst, bars, beatsPerBar, rand }) => {
  const bar = beatsPerBar * 4;
  const steps = bars * bar;
  const out: ReturnType<PartGenerator> = [];
  for (let step = 0; ; ) {
    const many = from + ((to - from) * step) / steps;
    step += (-Math.log(1 - 0.999 * rand()) * bar) / Math.max(0.5, many);
    if (step >= steps - 0.2) return out;
    out.push({ inst, step, note: 60, dur: 1, vel: vel * (0.55 + 0.45 * rand()) });
  }
};
