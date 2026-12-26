import { beat, composition, hold, melody, once, riff, stab, type PartGenerator } from '@prismfall/sdk';
import { SILENCE, chordsOf, cut, cuts, strand, struck } from '../songs';

/**
 * "Spin, Measure, Cut": the first night of the games belonged to the Moirae, the three sisters who have
 * everybody's life in their hands. Clotho spins the thread: three strands that go round three, four and five
 * notes, so that it never lies the same way twice. Lachesis measures it: one long note to each thread.
 * Atropos cuts it off, and for a moment there is nothing. Then the next one begins, and it is shorter:
 * six bars, four, three, two, one.
 *
 * In E phrygian, which the Greeks called Dorian and held to be the most manly of all. Original composition
 * for Prismfall.
 */

const SHORTER = [6, 4, 3, 2, 1] as const;
const FOURS = [4, 4, 4, 4] as const;
const LAST = [4, 4, 4, 4, 2, 2, 2, 1, 1] as const;

const strands = (lengths: readonly number[], vel: number, o: { readonly up?: number; readonly from?: readonly [number, number, number]; readonly ramp?: readonly [number, number] } = {}): Record<string, PartGenerator> =>
  Object.fromEntries(
    (['wool', 'flax', 'gold'] as const).map((name, k) => [name, strand(k as 0 | 1 | 2, lengths, { octave: 3 + (o.up ?? 0), vel, ...(o.from ? { from: o.from[k]! } : {}), ...(o.ramp ? { ramp: o.ramp } : {}) })]),
  );
/** One stroke of the shears. */
const shears = (lengths: readonly number[], vel: number): Record<string, PartGenerator> => ({
  blade: cuts(lengths, { vel, note: 83 }),
  knell: cuts(lengths, { vel, note: 40, dur: 8 }),
});
/** The motive of the three sisters, over whatever chord a thread is spun on. */
const SISTERS = 'x...........x...|x.......x.......|x...........x...|x...............';
const STEPS = [1, 2, 3, 2, 1, 0, 1] as const;

export default composition({
  id: 'eternal-city-spin-measure-cut',
  title: 'Spin, Measure, Cut',
  bpm: 132,
  beatsPerBar: 4,
  key: 'E',
  scale: 'phrygian',
  swing: 0,
  space: { decay: 4.6, wet: 0.4, damping: 0.36 },
  stinger: 'blade',
  instruments: {
    wool: { kind: 'guitar', decay: 1, cutoff: 2600, gain: 0.55, pan: -0.45, reverb: 0.34 },
    flax: { kind: 'guitar', decay: 0.9, cutoff: 3000, gain: 0.5, pan: 0.05, reverb: 0.34 },
    gold: { kind: 'guitar', decay: 0.8, cutoff: 3800, gain: 0.45, pan: 0.48, reverb: 0.4 },
    measure: { kind: 'strings', attack: 0.5, release: 0.5, cutoff: 2200, gain: 0.63, pan: -0.1, reverb: 0.5 },
    choir: { kind: 'choir', attack: 0.2, release: 0.5, gain: 0.58, reverb: 0.7 },
    horns: { kind: 'brass', attack: 0.05, release: 0.3, cutoff: 1900, gain: 0.53, pan: 0.1, reverb: 0.5 },
    aulos: { kind: 'lead', wave: 'square', voices: 2, detune: 8, attack: 0.06, release: 0.2, cutoff: 1500, envAmount: 0.5, resonance: 1.1, glide: 0.05, gain: 0.43, pan: 0.1, reverb: 0.55 },
    air: { kind: 'pad', wave: 'triangle', attack: 1.4, release: 2, cutoff: 1000, detune: 9, gain: 0.4, reverb: 0.65 },
    low: { kind: 'sub', attack: 0.02, release: 0.3, gain: 0.4 },
    drum: { kind: 'tom', tone: 78, decay: 0.4, gain: 0.66, reverb: 0.32 },
    skin: { kind: 'tom', tone: 132, decay: 0.2, gain: 0.38, pan: -0.25, reverb: 0.32 },
    rim: { kind: 'tom', tone: 190, decay: 0.1, gain: 0.3, pan: 0.26, reverb: 0.3, layer: 0.4 },
    sistrum: { kind: 'shaker', tone: 7200, decay: 0.07, gain: 0.21, pan: 0.32, layer: 0.45 },
    blade: { kind: 'bell', ratio: 2.76, index: 1.8, decay: 1.6, gain: 0.2, pan: -0.05, reverb: 0.8 },
    knell: { kind: 'impact', gain: 0.46, reverb: 0.6 },
    swell: { kind: 'riser', gain: 0.15, reverb: 0.5 },
  },
  sections: [
    {
      name: 'Clotho spins',
      kind: 'intro',
      bars: 8,
      intensity: 0.26,
      chords: ['i'],
      parts: {
        ...strands([8], 0.56, { from: [0, 2, 4] }),
        ...shears([8], 0.6),
        air: cut([8], melody('1:128', { octave: 3, vel: 0.4, gate: 1 })),
      },
    },
    {
      name: 'Lachesis measures',
      kind: 'verse',
      bars: 16,
      intensity: 0.46,
      chords: chordsOf([4, 4, 4, 4], ['i', 'VI', 'iv', 'II']),
      parts: {
        ...strands([8, 8], 0.56),
        ...shears([8, 8], 0.66),
        measure: cut([8, 8], melody('5:64 3:64 | 1:64 2:64', { octave: 3, vel: 0.52, gate: 1 })),
        air: cut([8, 8], hold({ octave: 3, voicing: 'open', vel: 0.34, every: 4 })),
        low: cut([8, 8], riff('x.......x.......', [1], { octave: 1, gate: 0.9, vel: 0.52 })),
        drum: cut([8, 8], beat('x.........x.....', { vel: 0.66 })),
        skin: cut([8, 8], beat('......o.......o.', { vel: 0.6 })),
      },
    },
    {
      name: 'shorter',
      kind: 'build',
      bars: 16,
      intensity: 0.64,
      chords: chordsOf(SHORTER, ['i', 'II', 'iv', 'vii', 'VI']),
      parts: {
        ...strands(SHORTER, 0.58, { ramp: [0.9, 1.15] }),
        ...shears(SHORTER, 0.8),
        measure: cut(SHORTER, melody("1':96 | 2':64 | 4':48 | 7:32 | 6:16", { octave: 3, vel: 0.52, gate: 1, ramp: [0.9, 1.1] })),
        low: cut(SHORTER, riff('x.....x...x.....', [1, 1, 5], { octave: 1, gate: 0.85, vel: 0.56 })),
        drum: cut(SHORTER, beat('x.....x...x.....', { vel: 0.82, ramp: [0.75, 1.1] })),
        skin: cut(SHORTER, beat('..o.....o...x.o.', { vel: 0.66, ramp: [0.5, 1.1] })),
        rim: cut(SHORTER, beat('x..x..x..x..x..x|..x..x..x..x..x.|.x..x..x..x..x..', { vel: 0.5, ramp: [0.4, 1.1] })),
        sistrum: cut(SHORTER, beat('x.x.x.x.x.x.x.x.', { vel: 0.48, ramp: [0.3, 1.1] })),
        swell: once({ step: 192, dur: 64 - SILENCE, vel: 0.6 }),
      },
    },
    {
      name: 'Atropos',
      kind: 'drop',
      bars: 16,
      intensity: 0.88,
      chords: chordsOf(FOURS, ['i', 'VI', 'iv', 'II']),
      parts: {
        ...strands(FOURS, 0.62),
        ...shears(FOURS, 0.95),
        choir: cut(FOURS, riff(SISTERS, STEPS, { octave: 4, gate: 0.96, vel: 0.62 })),
        horns: [cut(FOURS, riff(SISTERS, STEPS, { octave: 3, gate: 0.96, vel: 0.5 })), cut(FOURS, stab('x.....x...x.....', { octave: 3, voicing: 'open', gate: 2.4, vel: 0.34 }))],
        measure: cut(FOURS, hold({ octave: 3, voicing: 'open', vel: 0.36 })),
        low: cut(FOURS, riff('x.....x...x.x...', [1, 1, 5, 8], { octave: 1, gate: 0.8, vel: 0.62 })),
        drum: cut(FOURS, beat('X.....x...X.....', { vel: 0.98 })),
        skin: cut(FOURS, beat('..o.x...o...x.x.', { vel: 0.78 })),
        rim: cut(FOURS, beat('x..x..x..x..x..x|..x..x..x..x..x.|.x..x..x..x..x..', { vel: 0.6 })),
        sistrum: cut(FOURS, beat('x.x.x.x.x.x.x.x.', { vel: 0.62 })),
      },
    },
    {
      name: 'a new thread',
      kind: 'break',
      bars: 8,
      intensity: 0.3,
      chords: chordsOf([4, 4], ['vii', 'III']),
      parts: {
        ...strands([8], 0.5, { from: [4, 2, 0] }),
        ...shears([8], 0.6),
        aulos: cut([8], melody("1':16 | 7:12 6:4 | 5:24 4:8 | 5:32 | 3:16 | 5:12 6:4 | 7:32", { octave: 4, vel: 0.5, gate: 0.98 })),
        air: cut([8], hold({ octave: 3, voicing: 'open', vel: 0.38, every: 4 })),
      },
    },
    {
      name: 'shorter still',
      kind: 'build',
      bars: 16,
      intensity: 0.68,
      chords: chordsOf(SHORTER, ['iv', 'VI', 'vii', 'II', 'i']),
      parts: {
        ...strands(SHORTER, 0.6, { ramp: [0.9, 1.15] }),
        ...shears(SHORTER, 0.85),
        measure: cut(SHORTER, melody("4:96 | 5:64 | 7:48 | 2':32 | 3':16", { octave: 3, vel: 0.54, gate: 1, ramp: [0.9, 1.15] })),
        aulos: cut(SHORTER, melody("-:96 | 3':12 2':4 1':48 | 2':12 1':4 7:32 | 4':12 3':4 2':16 | 5':16", { octave: 4, vel: 0.46, gate: 0.96, ramp: [0.8, 1.1] })),
        low: cut(SHORTER, riff('x.....x...x.....', [1, 1, 5], { octave: 1, gate: 0.85, vel: 0.58 })),
        drum: cut(SHORTER, beat('X.....x...x.....', { vel: 0.86, ramp: [0.75, 1.1] })),
        skin: cut(SHORTER, beat('..o.x...o...x.x.', { vel: 0.7, ramp: [0.5, 1.1] })),
        rim: cut(SHORTER, beat('x..x..x..x..x..x|..x..x..x..x..x.|.x..x..x..x..x..', { vel: 0.54, ramp: [0.4, 1.1] })),
        sistrum: cut(SHORTER, beat('x.x.x.x.x.x.x.x.', { vel: 0.52, ramp: [0.4, 1.1] })),
        swell: once({ step: 192, dur: 64 - SILENCE, vel: 0.65 }),
      },
    },
    {
      name: 'nobody is spared',
      kind: 'drop',
      bars: 24,
      intensity: 0.95,
      chords: chordsOf(LAST, ['i', 'VI', 'iv', 'II', 'i', 'III', 'iv', 'II', 'II']),
      parts: {
        ...strands(LAST, 0.62),
        ...shears(LAST, 0.95),
        choir: [cut(LAST, riff(SISTERS, STEPS, { octave: 4, gate: 0.96, vel: 0.62 })), cut(LAST, riff(SISTERS, [3, 4, 5, 4, 3, 2, 3], { octave: 4, gate: 0.96, vel: 0.42 }))],
        horns: [cut(LAST, riff(SISTERS, STEPS, { octave: 3, gate: 0.96, vel: 0.52 })), cut(LAST, stab('x.....x...x.....', { octave: 3, voicing: 'open', gate: 2.4, vel: 0.36 }))],
        aulos: cut(LAST, riff('x...x...x...x...', [8, 9, 10, 12, 10, 9], { octave: 4, gate: 0.9, vel: 0.4 })),
        measure: cut(LAST, hold({ octave: 3, voicing: 'open', vel: 0.38 })),
        low: cut(LAST, riff('x.....x...x.x...', [1, 1, 5, 8], { octave: 1, gate: 0.8, vel: 0.64 })),
        drum: cut(LAST, beat('X.....x...X...x.', { vel: 1 })),
        skin: cut(LAST, beat('..o.x...o...x.x.', { vel: 0.82 })),
        rim: cut(LAST, beat('x..x..x..x..x..x|..x..x..x..x..x.|.x..x..x..x..x..', { vel: 0.64 })),
        sistrum: cut(LAST, beat('x.x.x.x.x.x.x.x.', { vel: 0.66 })),
      },
    },
    {
      name: 'the empty distaff',
      kind: 'outro',
      bars: 8,
      intensity: 0.24,
      chords: ['i'],
      parts: {
        wool: strand(0, [8], { octave: 3, vel: 0.56, ramp: [1, 0.5] }),
        measure: cut([8], melody('5:128', { octave: 3, vel: 0.36, gate: 1 })),
        air: cut([8], melody('1:128', { octave: 3, vel: 0.4, gate: 1 })),
        ...shears([8], 0.55),
        drum: struck(60, beat('x...............|................', { vel: 0.5, ramp: [1, 0.4] })),
      },
    },
  ],
  loopFrom: 0,
});
