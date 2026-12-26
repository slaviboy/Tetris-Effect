import { beat, composition, hold, melody, once, riff, type PartGenerator } from '@prismfall/sdk';
import type { NoteEvent } from '../notes';

/**
 * "A Sol Is Longer Than a Day": Mars turns almost as fast as the earth does, but not quite. Its day, the
 * sol, is longer by one part in thirty-six. Here two clocks play the same eighteen notes: the one on the
 * left takes thirty-six sixteenths for them, three bars, as a day on earth; the one on the right takes
 * thirty-seven. So they begin together, and with every round the right one falls behind by one sixteenth
 * more: first it is an echo, then an answer, then an accompaniment, and at last it comes up from behind
 * as a foreboding of the other. After thirty-seven days, which are thirty-six sols, they strike as one
 * again. That is where the sun rises.
 *
 * In D lydian, in three: 111 bars of night and dusk, and then the morning. Original composition for Prismfall.
 */

/** Sixteenths in a day, and in a sol. */
export const DAY = 36;
export const SOL = 37;
/** What both of them play, in eighths. Five notes that get on with one another however they are shifted. */
export const CLOCK = [1, 5, 6, 10, 9, 6, 5, 10, 12, 9, 6, 5, 3, 6, 9, 8, 5, 2] as const;

const BAR = 12;
/** Bars of each part of the night: all of them together are thirty-seven days. */
export const NIGHT = [12, 24, 24, 12, 15, 24] as const;
const startOf = (part: number): number => NIGHT.slice(0, part).reduce((s, n) => s + n, 0) * BAR;

/** One of the two clocks, from the bar on where a section begins. `round`: how many sixteenths it takes for its eighteen notes. */
export function clock(round: number, from: number, o: { readonly octave: number; readonly vel: number; readonly ramp?: readonly [number, number] }): PartGenerator {
  const pitch = melody(CLOCK.map((d) => `${d}:2`).join(' '), { octave: o.octave, vel: o.vel });
  return (ctx) => {
    // The notes themselves come from the language: eighteen of them, one after the other.
    const notes = pitch({ ...ctx, bars: 3 }).slice(0, CLOCK.length);
    const total = ctx.bars * ctx.beatsPerBar * 4;
    const out: NoteEvent[] = [];
    for (let k = Math.floor(from / round); k * round < from + total; k++)
      notes.forEach((n, i) => {
        const step = k * round + i * 2 - from;
        if (step < 0 || step >= total) return;
        const swell = o.ramp ? o.ramp[0] + (o.ramp[1] - o.ramp[0]) * (step / total) : 1;
        // The first note of a round is the one that is heard to wander.
        out.push({ ...n, step, dur: 2.6, vel: o.vel * swell * (i === 0 ? 1.35 : i % 3 === 0 ? 1.06 : 0.86) });
      });
    return out;
  };
}
const clocks = (part: number, vel: number, ramp?: readonly [number, number]): Record<string, PartGenerator> => ({
  earth: clock(DAY, startOf(part), { octave: 4, vel, ...(ramp ? { ramp } : {}) }),
  mars: clock(SOL, startOf(part), { octave: 4, vel, ...(ramp ? { ramp } : {}) }),
});

const SKY = ['I', 'I', 'I', 'vi7', 'vi7', 'vi7', 'II', 'II', 'II', 'V', 'V', 'V'];
const RISE = ['I', 'I', 'II', 'II', 'vi7', 'vi7', 'V', 'V', 'I', 'I', 'II', 'II', 'iii7', 'vi7', 'V', 'V'];
/** The song of the morning: it steps over the raised fourth, which nothing on the way there has done. */
const SONG = "1:6 5:6 | 5:9 4:3 | 4:6 3:6 | 2:12 | 1:6 5:6 | 7:9 6:3 | 5:6 4:6 | 5:12 | 1:6 5:6 | 1':9 7:3 | 6:6 4:6 | 6:12 | 7:6 5:6 | 6:9 3:3 | 2:6 3:6 | 5:12";
const UNDER = "5,:12 | 5,:12 | 6,:12 | 6,:12 | 3:12 | 3:12 | 2:12 | 2:12 | 5,:12 | 5,:12 | 4:12 | 4:12 | 5:12 | 3:12 | 2:12 | 7,:12";

export default composition({
  id: 'morning-on-mars-a-sol-is-longer',
  title: 'A Sol Is Longer Than a Day',
  bpm: 108,
  beatsPerBar: 3,
  key: 'D',
  scale: 'lydian',
  swing: 0,
  space: { decay: 5.2, wet: 0.44, damping: 0.35 },
  stinger: 'star',
  instruments: {
    earth: { kind: 'epiano', ratio: 2, index: 1.2, decay: 1.5, gain: 0.56, pan: -0.5, reverb: 0.45, delay: 0.08 },
    mars: { kind: 'epiano', ratio: 3, index: 0.75, decay: 1.7, gain: 0.56, pan: 0.5, reverb: 0.5, delay: 0.08 },
    air: { kind: 'pad', attack: 1.8, release: 3.4, cutoff: 1500, detune: 9, gain: 0.3, reverb: 0.75, duck: 0.15 },
    choir: { kind: 'choir', attack: 1.6, release: 3, gain: 0.34, reverb: 0.8, layer: 0.3 },
    star: { kind: 'bell', ratio: 3.5, index: 0.9, decay: 3.2, gain: 0.28, pan: -0.25, reverb: 0.8, delay: 0.35 },
    low: { kind: 'sub', attack: 0.05, release: 0.7, gain: 0.29 },
    strings: { kind: 'strings', attack: 0.5, release: 1.4, cutoff: 4200, gain: 0.46, reverb: 0.6 },
    horn: { kind: 'brass', attack: 0.16, release: 0.7, cutoff: 2000, gain: 0.44, pan: 0.12, reverb: 0.6, glide: 0.04 },
    heart: { kind: 'kick', tone: 58, decay: 0.42, gain: 0.45, layer: 0.32 },
    sand: { kind: 'shaker', tone: 6200, decay: 0.09, gain: 0.2, pan: 0.3, layer: 0.4 },
    skin: { kind: 'tom', tone: 92, decay: 0.34, gain: 0.3, pan: -0.2, reverb: 0.4, layer: 0.5 },
    swell: { kind: 'riser', gain: 0.13, reverb: 0.5 },
    light: { kind: 'crash', tone: 5200, decay: 3.4, gain: 0.18, reverb: 0.7 },
  },
  sections: [
    {
      name: 'the same hour',
      kind: 'intro',
      bars: NIGHT[0],
      intensity: 0.2,
      chords: ['I'],
      parts: {
        ...clocks(0, 0.62, [0.6, 1]),
        air: hold({ octave: 3, voicing: 'open', vel: 0.42, every: 3 }),
        star: melody('-:36 | -:24 5:12 | -:36 | 3:12 -:24', { octave: 6, vel: 0.3 }),
      },
    },
    {
      name: 'an echo',
      kind: 'verse',
      bars: NIGHT[1],
      intensity: 0.36,
      chords: SKY,
      parts: {
        ...clocks(1, 0.62),
        air: hold({ octave: 2, voicing: 'open', vel: 0.36, every: 3 }),
        choir: hold({ octave: 3, voicing: 'spread', vel: 0.3, every: 3 }),
        low: riff('x...........', [1], { octave: 1, gate: 0.95, vel: 0.5 }),
        star: melody("5:12 -:24 | 6:12 -:24 | 2':12 -:24 | -:12 2':12 1':12", { octave: 5, vel: 0.32 }),
      },
    },
    {
      name: 'an answer',
      kind: 'verse',
      bars: NIGHT[2],
      intensity: 0.5,
      chords: SKY,
      parts: {
        ...clocks(2, 0.62),
        air: hold({ octave: 2, voicing: 'open', vel: 0.36, every: 3 }),
        choir: hold({ octave: 3, voicing: 'spread', vel: 0.32, every: 3 }),
        low: riff('x.......x...', [1, 5], { octave: 1, gate: 0.9, vel: 0.55 }),
        heart: beat('x...........', { vel: 0.7 }),
        sand: beat('....o...x.o.', { vel: 0.55 }),
        horn: melody("-:36 | 5:12 6:12 3:12 | 2:24 -:12 | 5:12 2:24 | -:36 | 3':12 1':12 6:12 | 4:24 -:12 | 2:12 5,:24", { octave: 3, vel: 0.36 }),
      },
    },
    {
      name: 'the cold before the sun',
      kind: 'break',
      bars: NIGHT[3],
      intensity: 0.22,
      chords: ['vi7', 'vi7', 'vi7', 'iii7', 'iii7', 'iii7'],
      parts: {
        ...clocks(3, 0.56),
        choir: hold({ octave: 3, voicing: 'spread', vel: 0.55, every: 3 }),
        air: hold({ octave: 3, voicing: 'open', vel: 0.4, every: 3 }),
        star: melody("3':12 -:24 | 7:12 -:24", { octave: 5, vel: 0.48 }),
      },
    },
    {
      name: 'blue',
      kind: 'build',
      bars: NIGHT[4],
      intensity: 0.55,
      chords: ['V', 'V', 'V', 'vi7', 'vi7', 'vi7', 'II', 'II', 'II', 'iii7', 'iii7', 'iii7', 'V', 'V', 'V'],
      parts: {
        ...clocks(4, 0.6, [0.9, 1.1]),
        air: hold({ octave: 2, voicing: 'open', vel: 0.38, every: 3 }),
        strings: hold({ octave: 3, voicing: 'open', vel: 0.32, every: 3 }),
        low: riff('x.......x...', [1, 1], { octave: 1, gate: 0.9, vel: 0.55 }),
        heart: beat('x.......o...', { vel: 0.7, ramp: [0.6, 1] }),
        sand: beat('..o.x.o.x.o.', { vel: 0.5, ramp: [0.5, 1] }),
      },
    },
    {
      name: 'they draw near',
      kind: 'verse',
      bars: NIGHT[5],
      intensity: 0.64,
      chords: SKY,
      parts: {
        ...clocks(5, 0.64, [1, 1.15]),
        air: hold({ octave: 2, voicing: 'open', vel: 0.38, every: 3 }),
        strings: melody("5:36 | 6:36 | 4:36 | 5:36 | 1':36 | 3':36 | 2':36 | 2':36", { octave: 4, vel: 0.36, gate: 0.98, ramp: [0.7, 1.1] }),
        choir: hold({ octave: 3, voicing: 'spread', vel: 0.34, every: 3 }),
        low: riff('x.....x.x...', [1, 5, 1], { octave: 1, gate: 0.85, vel: 0.58 }),
        heart: beat('x.....o.x...', { vel: 0.75 }),
        skin: beat('....o.....o.', { vel: 0.6, ramp: [0.5, 1] }),
        sand: beat('o.x.o.x.o.x.', { vel: 0.5 }),
        swell: once({ step: 24 * BAR - 48, dur: 48, vel: 0.6 }),
      },
    },
    {
      name: 'sunrise',
      kind: 'drop',
      bars: 32,
      intensity: 0.86,
      chords: RISE,
      parts: {
        earth: clock(DAY, 0, { octave: 4, vel: 0.58 }),
        mars: clock(DAY, 0, { octave: 4, vel: 0.58 }),
        air: hold({ octave: 2, voicing: 'open', vel: 0.4 }),
        choir: hold({ octave: 3, voicing: 'spread', vel: 0.38 }),
        strings: melody(SONG, { octave: 5, vel: 0.5, gate: 0.98 }),
        horn: melody(UNDER, { octave: 3, vel: 0.44, gate: 0.96 }),
        low: riff('x.....x.x...', [1, 5, 8], { octave: 1, gate: 0.85, vel: 0.62 }),
        heart: beat('X.......x...', { vel: 0.85 }),
        skin: beat('....x...o.x.', { vel: 0.62 }),
        sand: beat('o.x.o.x.o.x.', { vel: 0.6 }),
        light: once({ vel: 0.6, dur: 12 }),
      },
    },
    {
      name: 'the long shadows',
      kind: 'bridge',
      bars: 18,
      intensity: 0.44,
      chords: ['I', 'I', 'I', 'V', 'V', 'V', 'vi7', 'vi7', 'vi7', 'II', 'II', 'II', 'I', 'I', 'I', 'I', 'I', 'I'],
      parts: {
        earth: clock(DAY, 0, { octave: 4, vel: 0.5, ramp: [1, 0.6] }),
        mars: clock(DAY, 0, { octave: 3, vel: 0.44, ramp: [1, 0.6] }),
        air: hold({ octave: 2, voicing: 'open', vel: 0.36, every: 3 }),
        horn: melody("5:12 6:12 5:12 | 2:36 | 3:12 5:12 6:12 | 4:36 | 5:24 3:12 | 1:36", { octave: 3, vel: 0.38, ramp: [1, 0.7] }),
        star: melody("-:24 5:12 | -:24 2':12 | -:24 3':12 | -:24 6:12 | -:36 | -:36", { octave: 5, vel: 0.32 }),
        low: riff('x...........', [1], { octave: 1, gate: 0.95, vel: 0.5 }),
      },
    },
  ],
  loopFrom: 0,
});
