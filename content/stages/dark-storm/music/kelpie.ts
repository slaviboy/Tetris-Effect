import { beat, composition, melody, once, stab, strum } from '@prismfall/sdk';

/**
 * "Kelpie": a jig danced in the rain, A dorian on a triplet grid at 116 BPM. A fiddle plays the
 * tune over a pipe drone on the fifth, a frame drum rattles the three-in-a-beat, a guitar chops the
 * chords and a whistle joins an octave above when the water-horse breaks the surface; the middle
 * goes as still as the loch, one guitar and a slow air, before the whole band comes back with the
 * thunder. Original composition for Prismfall.
 */

/** The first part of the jig (8 bars: i VII i VII, then i VII v i), two jig bars to each bar here. */
const PART_A =
  "1:2 5:2 5:1 6:1 5:2 4:2 5:2 3:2 1:2 | 2:2 4:2 4:1 5:1 4:2 2:2 7,:2 7,:2 2:2 | 1:2 5:2 5:1 6:1 5:2 1':2 7:2 5:2 4:2 | 2:1 4:1 2:2 7,:1 2:1 4:2 5:2 4:2 2:4 | " +
  "1:2 5:2 5:1 6:1 5:2 4:2 5:2 3:2 1:2 | 2:2 4:2 4:1 5:1 4:2 2:2 7,:2 7,:2 2:2 | 5:2 7:2 7:1 1':1 7:2 6:2 5:2 4:2 2:2 | 3:1 2:1 1:2 2:1 1:1 7,:2 1:2 5,:2 1:4";
/** The second part (8 bars: III VII i v, then III VII v i), up on the third chord. */
const PART_B =
  "3:2 5:2 7:1 5:1 3:2 5:2 7:2 1':2 7:2 | 4:2 7:2 2':1 7:1 4:2 7:2 5:2 4:2 2:2 | 3:2 5:2 1':1 5:1 3:2 5:2 1':2 2':2 1':2 | 7:2 5:2 4:1 2:1 4:2 5:4 5:1 6:1 7:2 | " +
  "3:2 5:2 7:1 5:1 3:2 5:2 7:2 1':2 7:2 | 4:2 7:2 2':1 7:1 4:2 7:2 5:2 4:2 2:2 | 5:2 7:2 2':2 7:2 1':1 7:1 5:2 6:1 5:1 4:2 | 3:1 2:1 1:2 2:1 1:1 7,:2 1:2 5,:2 1:4";
const CHORDS_A = ['i', 'VII', 'i', 'VII', 'i', 'VII', 'v', 'i'];
const CHORDS_B = ['III', 'VII', 'i', 'v', 'III', 'VII', 'v', 'i'];
/** The bass is written out, root and fifth, so that the chords above the keynote are played below it. */
const ROOT_FIFTH: Record<string, readonly [string, string]> = { i: ['1', '5'], VII: ['7,', '4'], v: ['5,', '2'], III: ['3,', '7,'], IV: ['4,', '1'] };
const bassNotes = (chords: readonly string[], bar: (root: string, fifth: string) => string): string => chords.map((c) => bar(...(ROOT_FIFTH[c] as readonly [string, string]))).join(' | ');
const twoBeat = (chords: readonly string[]): string => bassNotes(chords, (r, f) => `${r}:8 ${f}:8`);
const driving = (chords: readonly string[]): string => bassNotes(chords, (r, f) => `${r}:2 ${r}:2 ${f}:2 ${r}:2 ${r}:2 ${r}:2 ${f}:2 ${r}:2`);
const held = (chords: readonly string[]): string => bassNotes(chords, (r) => `${r}:16`);

export default composition({
  id: 'dark-storm-kelpie',
  title: 'Kelpie',
  bpm: 116,
  beatsPerBar: 4,
  key: 'A',
  scale: 'dorian',
  swing: 0.33,
  shuffle: 0.67,
  space: { decay: 2.8, wet: 0.3, damping: 0.5 },
  stinger: 'guitar',
  instruments: {
    fiddle: { kind: 'lead', wave: 'sawtooth', cutoff: 2600, resonance: 1.6, envAmount: 0.6, decay: 0.6, attack: 0.02, release: 0.08, gain: 0.401, pan: -0.1, reverb: 0.4, glide: 0.03 },
    whistle: { kind: 'flute', index: 1.4, attack: 0.03, release: 0.1, gain: 0.32, pan: 0.2, reverb: 0.5, delay: 0.12, glide: 0.02, layer: 0.35 },
    pipes: { kind: 'organ', voices: 4, cutoff: 1700, attack: 0.4, release: 0.8, gain: 0.2, pan: 0.1, reverb: 0.5 },
    guitar: { kind: 'guitar', decay: 0.7, cutoff: 3400, gain: 0.401, pan: 0.3, reverb: 0.3 },
    bass: { kind: 'bass', wave: 'triangle', cutoff: 460, envAmount: 1.4, decay: 0.2, gain: 0.666 },
    bodhran: { kind: 'tom', tone: 86, decay: 0.16, gain: 0.56, pan: -0.15, reverb: 0.3 },
    rim: { kind: 'perc', gain: 0.213, pan: 0.25, layer: 0.3 },
    stomp: { kind: 'kick', tone: 100, decay: 0.22, gain: 0.773 },
    clap: { kind: 'clap', gain: 0.267, reverb: 0.35, layer: 0.5 },
    rain: { kind: 'shaker', tone: 6800, decay: 0.05, gain: 0.174, pan: -0.3, layer: 0.25 },
    thunder: { kind: 'tom', tone: 44, decay: 1.3, gain: 0.533, reverb: 0.9 },
    crack: { kind: 'impact', gain: 0.533, reverb: 0.9 },
    wind: { kind: 'riser', gain: 0.32, reverb: 0.7 },
  },
  sections: [
    {
      name: 'thunder over the loch',
      kind: 'intro',
      bars: 4,
      intensity: 0.2,
      chords: ['i'],
      parts: {
        pipes: [melody('1:64', { octave: 2, gate: 1, vel: 0.62 }), melody('5:64', { octave: 2, gate: 1, vel: 0.54 }), melody('1:64', { octave: 3, gate: 1, vel: 0.4 })],
        bodhran: beat('X.x.x.x.X.x.xox.', { vel: 0.64, ramp: [0.5, 1] }),
        thunder: beat('x...............................................................', { vel: 0.7 }),
        guitar: stab('................................x.o.x.o.x.o.x.o.x.o.x.o.x.o.xox.', { octave: 3, voicing: 'open', gate: 1.6, vel: 0.44 }),
      },
    },
    {
      name: 'hoofprints on the shore',
      kind: 'verse',
      bars: 8,
      intensity: 0.45,
      chords: CHORDS_A,
      parts: {
        pipes: [melody('1:64', { octave: 2, gate: 1, vel: 0.46 }), melody('5:64', { octave: 2, gate: 1, vel: 0.4 })],
        fiddle: melody(PART_A, { octave: 4, vel: 0.52 }),
        guitar: stab('x.o.x.o.x.o.x.o.', { octave: 3, voicing: 'open', gate: 1.6, vel: 0.46 }),
        bass: melody(twoBeat(CHORDS_A), { octave: 2, gate: 0.6, vel: 0.68 }),
        bodhran: beat('X.x.x.x.X.x.xox.', { vel: 0.62 }),
        stomp: beat('x.......x.......', { vel: 0.8 }),
        rain: beat('..x...x...x...x.', { vel: 0.5 }),
      },
    },
    {
      name: 'it lets you ride',
      kind: 'verse',
      bars: 8,
      intensity: 0.56,
      chords: CHORDS_B,
      parts: {
        pipes: [melody('1:64', { octave: 2, gate: 1, vel: 0.46 }), melody('5:64', { octave: 2, gate: 1, vel: 0.4 })],
        fiddle: melody(PART_B, { octave: 4, vel: 0.52 }),
        whistle: melody("5:8 7:8 | 4:8 7:8 | 5:8 1':8 | 7:12 -:4 | 5:8 7:8 | 4:8 7:8 | 7:8 2':8 | 1':12 -:4", { octave: 5, vel: 0.44 }),
        guitar: stab('x.o.x.o.x.o.x.o.', { octave: 3, voicing: 'open', gate: 1.6, vel: 0.46 }),
        bass: melody(twoBeat(CHORDS_B), { octave: 2, gate: 0.6, vel: 0.68 }),
        bodhran: beat('Xox.xox.Xox.xox.', { vel: 0.6 }),
        rim: beat('..x...x...x...x.', { vel: 0.5 }),
        stomp: beat('x.......x.......', { vel: 0.8 }),
        rain: beat('x.x.x.x.x.x.x.x.', { vel: 0.45 }),
      },
    },
    {
      name: 'deeper water',
      kind: 'build',
      bars: 4,
      intensity: 0.7,
      chords: ['IV', 'IV', 'v', 'v'],
      parts: {
        pipes: [melody('1:64', { octave: 2, gate: 1, vel: 0.5 }), melody('5:64', { octave: 2, gate: 1, vel: 0.44 })],
        fiddle: melody("4:1 6:1 1':2 4:1 6:1 1':2 4:1 6:1 1':2 2':2 1':2 | 4:1 6:1 1':2 4:1 6:1 1':2 2':2 1':2 6:2 4:2 | 5:1 7:1 2':2 5:1 7:1 2':2 5:1 7:1 2':2 3':2 2':2 | 5:1 7:1 2':2 3':2 2':2 5':4 5:1 6:1 7:2", { octave: 4, vel: 0.5, ramp: [0.7, 1] }),
        guitar: stab('xoo.xoo.xoo.xoo.', { octave: 3, voicing: 'open', gate: 1.3, vel: 0.44 }),
        bass: melody(driving(['IV', 'IV', 'v', 'v']), { octave: 2, gate: 0.6, vel: 0.66 }),
        bodhran: beat('Xox.xox.Xox.xox.', { vel: 0.62, ramp: [0.6, 1], fillLastBar: 'Xox.xox.xxx.XXX.' }),
        stomp: beat('x...x...x...x...', { vel: 0.8, ramp: [0.6, 1] }),
        rain: beat('xxx.xxx.xxx.xxx.', { vel: 0.4, ramp: [0.4, 1] }),
        thunder: beat('................................................x.......x.x.xxx.', { vel: 0.7 }),
        wind: once({ vel: 0.7 }),
      },
    },
    {
      name: 'kelpie',
      kind: 'drop',
      bars: 16,
      intensity: 0.9,
      chords: [...CHORDS_A, ...CHORDS_B],
      parts: {
        crack: once({ dur: 8, vel: 0.7 }),
        pipes: [melody('1:64', { octave: 2, gate: 1, vel: 0.5 }), melody('5:64', { octave: 2, gate: 1, vel: 0.44 })],
        fiddle: melody(PART_A + ' | ' + PART_B, { octave: 4, vel: 0.54 }),
        whistle: melody(PART_A + ' | ' + PART_B, { octave: 5, vel: 0.44 }),
        guitar: stab('xoo.xoo.xoo.xoo.', { octave: 3, voicing: 'open', gate: 1.3, vel: 0.46 }),
        bass: melody(driving([...CHORDS_A, ...CHORDS_B]), { octave: 2, gate: 0.6, vel: 0.7 }),
        bodhran: beat('Xox.xox.Xox.xox.', { vel: 0.64 }),
        rim: beat('..x...x...x...x.', { vel: 0.5 }),
        stomp: beat('x...x...x...x...', { vel: 0.85 }),
        clap: beat('....x.......x...', { vel: 0.7 }),
        rain: beat('x.x.x.x.x.x.x.x.', { vel: 0.45 }),
      },
    },
    {
      name: 'the loch goes still',
      kind: 'break',
      bars: 8,
      intensity: 0.24,
      chords: ['i', 'VII', 'III', 'IV', 'i', 'VII', 'v', 'v'],
      parts: {
        pipes: [melody('1:64', { octave: 2, gate: 1, vel: 0.5 }), melody('5:64', { octave: 2, gate: 1, vel: 0.4 })],
        guitar: strum('D.......d.......', { octave: 3, voicing: 'open', gate: 7, vel: 0.62, spread: 0.6 }),
        bass: melody(held(['i', 'VII', 'III', 'IV', 'i', 'VII', 'v', 'v']), { octave: 2, gate: 0.9, vel: 0.56 }),
        fiddle: melody("1:4 5:8 6:2 5:2 | 4:8 2:8 | 3:4 5:8 7:2 5:2 | 4:12 -:4 | 1:4 5:8 1':2 7:2 | 4:8 2:8 | 5:6 7:2 2':8 | 7:12 -:4", { octave: 4, gate: 1, vel: 0.5 }),
        whistle: melody("-:16 | -:16 | -:16 | -:8 6:4 1':4 | -:16 | -:16 | -:16 | -:8 2':4 5':4", { octave: 4, vel: 0.44 }),
        thunder: beat('................................................................x...............................................................', { vel: 0.5 }),
        rain: beat('xxx.xxx.xxx.xxx.', { vel: 0.3 }),
      },
    },
    {
      name: 'under',
      kind: 'drop',
      bars: 16,
      intensity: 0.94,
      chords: [...CHORDS_B, ...CHORDS_A],
      parts: {
        crack: once({ dur: 8, vel: 0.7 }),
        pipes: [melody('1:64', { octave: 2, gate: 1, vel: 0.5 }), melody('5:64', { octave: 2, gate: 1, vel: 0.44 })],
        fiddle: melody(PART_B + ' | ' + PART_A, { octave: 4, vel: 0.54 }),
        whistle: melody(PART_B + ' | ' + PART_A, { octave: 5, vel: 0.46 }),
        guitar: stab('xoo.xoo.xoo.xoo.', { octave: 3, voicing: 'open', gate: 1.3, vel: 0.48 }),
        bass: melody(driving([...CHORDS_B, ...CHORDS_A]), { octave: 2, gate: 0.6, vel: 0.7 }),
        bodhran: beat('Xox.xox.Xox.xox.', { vel: 0.66, fillLastBar: 'Xox.xox.xxx.XXX.' }),
        rim: beat('..x...x...x...x.', { vel: 0.5 }),
        stomp: beat('x...x...x...x...', { vel: 0.85 }),
        clap: beat('....x.......x...', { vel: 0.7 }),
        rain: beat('xxx.xxx.xxx.xxx.', { vel: 0.4 }),
        thunder: beat('................................................................................................................................x...............................................................................................................................', { vel: 0.6 }),
      },
    },
    {
      name: 'ripples',
      kind: 'outro',
      bars: 4,
      intensity: 0.3,
      chords: ['i', 'VII', 'i', 'i'],
      parts: {
        pipes: [melody('1:64', { octave: 2, gate: 1, vel: 0.46 }), melody('5:64', { octave: 2, gate: 1, vel: 0.4 })],
        guitar: stab('x.o.x.o.x.o.x.o.', { octave: 3, voicing: 'open', gate: 1.6, vel: 0.44 }),
        bodhran: beat('X.x.x.x.X.x.xox.', { vel: 0.6, ramp: [1, 0.3] }),
        bass: melody(twoBeat(['i', 'VII', 'i', 'i']), { octave: 2, gate: 0.6, vel: 0.6 }),
        rain: beat('..x...x...x...x.', { vel: 0.45, ramp: [1, 0.3] }),
      },
    },
  ],
  loopFrom: 1,
});
