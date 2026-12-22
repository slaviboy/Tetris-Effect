import { arp, beat, composition, hold, melody, once, stab } from '@prismfall/sdk';

/**
 * "First Light": the flat holds the whole sky, so everything is said twice, Gb major at 76 BPM. An
 * electric piano plays a three-note phrase and a second, softer piano answers with the same
 * phrase upside down, a bar later and an octave lower, the way the water returns the clouds;
 * strings come up slowly underneath, a guitar starts the ripples, and when the sun clears the rim
 * a flute takes a long tune over all of it. Original composition for Prismfall.
 */

/** The phrase (8 bars: I V vi IV, I V I V): three notes in every other bar. */
const SKY = "1:4 2:4 3:8 | -:16 | 3:4 5:4 6:8 | -:16 | 5:4 6:4 1':8 | -:16 | 3':4 2':4 1':8 | -:16";
/** Its reflection: each note turned about the fifth, in the bars the phrase leaves empty. */
const WATER = "-:16 | 2':4 1':4 7:8 | -:16 | 7:4 5:4 4:8 | -:16 | 5:4 4:4 2:8 | -:16 | 7,:4 1:4 2:8";
const CHORDS = ['Iadd9', 'V', 'vi7', 'IV7', 'Iadd9', 'V7', 'I', 'V'];
/** The flute's tune over the same eight bars. */
const TUNE = "3:8 5:4 1':4 | 7:12 5:4 | 6:8 1':4 3':4 | 1':12 6:4 | 5:8 1':4 3':4 | 2':12 7:4 | 3':8 2':4 1':4 | 7:8 5:8";
/** The bass, written out so the fifth and sixth sit under the keynote: root, then fifth. */
const BASS = '1:8 5:8 | 5,:8 2:8 | 6,:8 3:8 | 4:8 1:8 | 1:8 5:8 | 5,:8 2:8 | 1:8 5:8 | 5,:8 2:8';
const RISE_CHORDS = ['IV7', 'V', 'iii7', 'vi7', 'IV7', 'V', 'IV', 'V'];

export default composition({
  id: 'mirror-flats-first-light',
  title: 'First Light',
  bpm: 76,
  beatsPerBar: 4,
  key: 'Gb',
  scale: 'major',
  swing: 0.06,
  space: { decay: 3.8, wet: 0.32, damping: 0.4 },
  stinger: 'keys',
  instruments: {
    keys: { kind: 'epiano', ratio: 2, index: 1, decay: 2.2, gain: 0.722, pan: -0.15, reverb: 0.45, delay: 0.15 },
    mirror: { kind: 'epiano', ratio: 4, index: 0.6, decay: 2.6, gain: 0.492, pan: 0.25, reverb: 0.75, delay: 0.4 },
    guitar: { kind: 'guitar', decay: 1.4, cutoff: 4200, gain: 0.838, pan: 0.2, reverb: 0.3, layer: 0.25 },
    strings: { kind: 'strings', wave: 'sawtooth', voices: 5, detune: 11, cutoff: 1500, attack: 1.4, release: 3, gain: 0.289, reverb: 0.65 },
    flute: { kind: 'flute', index: 1, attack: 0.08, release: 0.35, gain: 0.579, pan: 0.1, reverb: 0.6, delay: 0.15, glide: 0.05 },
    choir: { kind: 'choir', attack: 1.6, release: 3, gain: 0.188, reverb: 0.8, layer: 0.5 },
    glint: { kind: 'bell', ratio: 5.2, index: 0.7, decay: 1.8, gain: 0.188, pan: -0.3, reverb: 0.75, delay: 0.4, layer: 0.4 },
    bass: { kind: 'bass', wave: 'triangle', cutoff: 420, envAmount: 1.2, decay: 0.3, gain: 0.867 },
    kick: { kind: 'kick', tone: 76, decay: 0.24, gain: 0.722, layer: 0.3 },
    rim: { kind: 'perc', gain: 0.434, pan: 0.2, reverb: 0.25, layer: 0.35 },
    shaker: { kind: 'shaker', tone: 6200, decay: 0.06, gain: 0.347, pan: -0.25, layer: 0.3 },
    sun: { kind: 'crash', tone: 3600, decay: 2.4, gain: 0.203, reverb: 0.7 },
  },
  sections: [
    {
      name: 'before the sun',
      kind: 'intro',
      bars: 4,
      intensity: 0.14,
      chords: ['Iadd9', 'V', 'vi7', 'IV7'],
      parts: {
        keys: melody(SKY, { octave: 4, vel: 0.5 }),
        mirror: melody(WATER, { octave: 3, vel: 0.46 }),
        strings: hold({ octave: 3, voicing: 'open', vel: 0.3, every: 2 }),
      },
    },
    {
      name: 'the flat fills with sky',
      kind: 'verse',
      bars: 8,
      intensity: 0.32,
      chords: CHORDS,
      parts: {
        keys: melody(SKY, { octave: 4, vel: 0.52 }),
        mirror: melody(WATER, { octave: 3, vel: 0.48 }),
        strings: hold({ octave: 3, voicing: 'open', vel: 0.36 }),
        bass: melody('1:16 | 5,:16 | 6,:16 | 4:16 | 1:16 | 5,:16 | 1:16 | 5,:16', { octave: 2, gate: 0.9, vel: 0.58 }),
      },
    },
    {
      name: 'long clouds',
      kind: 'verse',
      bars: 8,
      intensity: 0.46,
      chords: CHORDS,
      parts: {
        keys: melody(SKY, { octave: 4, vel: 0.52 }),
        mirror: melody(WATER, { octave: 3, vel: 0.48 }),
        guitar: arp({ rate: 2, octave: 3, span: 2, order: 'updown', vel: 0.4, gate: 1.8 }),
        strings: hold({ octave: 3, voicing: 'open', vel: 0.38 }),
        flute: melody("-:16 | 5:12 -:4 | -:16 | 6:12 -:4 | -:16 | 7:12 -:4 | -:16 | 2':12 -:4", { octave: 4, vel: 0.42 }),
        bass: melody(BASS, { octave: 2, gate: 0.85, vel: 0.6 }),
        shaker: beat('..x...x...x...x.', { vel: 0.45 }),
      },
    },
    {
      name: 'the rim of the sun',
      kind: 'build',
      bars: 8,
      intensity: 0.62,
      chords: RISE_CHORDS,
      parts: {
        keys: stab('x...x...x...x...', { octave: 3, voicing: 'close', gate: 3, vel: 0.44 }),
        guitar: arp({ rate: 2, octave: 3, span: 2, order: 'up', vel: 0.42, gate: 1.8, ramp: [0.7, 1] }),
        strings: hold({ octave: 3, voicing: 'open', vel: 0.44 }),
        flute: melody("4:16 | 5:16 | 5:8 7:8 | 6:8 1':8 | 1':16 | 2':16 | 1':8 4':8 | 2':8 5':8", { octave: 4, vel: 0.46, ramp: [0.7, 1] }),
        bass: melody('4:16 | 5,:16 | 3:16 | 6,:16 | 4:16 | 5,:16 | 4:8 4:8 | 5,:8 5,:8', { octave: 2, gate: 0.9, vel: 0.62 }),
        kick: beat('x...............', { vel: 0.7, ramp: [0.5, 1] }),
        rim: beat('........x.......', { vel: 0.5, ramp: [0.5, 1] }),
        shaker: beat('x.x.x.x.x.x.x.x.', { vel: 0.4, ramp: [0.4, 1] }),
      },
    },
    {
      name: 'first light',
      kind: 'drop',
      bars: 16,
      intensity: 0.84,
      chords: CHORDS,
      parts: {
        sun: once({ dur: 16, vel: 0.6 }),
        flute: melody(TUNE, { octave: 4, vel: 0.52 }),
        keys: melody(SKY, { octave: 4, vel: 0.54 }),
        mirror: melody(WATER, { octave: 3, vel: 0.5 }),
        guitar: arp({ rate: 2, octave: 3, span: 2, order: 'updown', vel: 0.44, gate: 1.8 }),
        strings: hold({ octave: 3, voicing: 'open', vel: 0.44 }),
        choir: hold({ octave: 3, voicing: 'close', vel: 0.38 }),
        glint: arp({ rate: 4, octave: 4, span: 1, order: 'random', vel: 0.32, gate: 2 }),
        bass: melody(BASS, { octave: 2, gate: 0.85, vel: 0.66 }),
        kick: beat('x.........x.....', { vel: 0.8 }),
        rim: beat('....x..x....x...', { vel: 0.6 }),
        shaker: beat('x.x.x.x.x.x.x.x.', { vel: 0.5 }),
      },
    },
    {
      name: 'the whole sky, twice',
      kind: 'break',
      bars: 8,
      intensity: 0.22,
      chords: CHORDS,
      parts: {
        mirror: melody(SKY, { octave: 3, vel: 0.5 }),
        keys: melody(WATER, { octave: 4, vel: 0.46 }),
        strings: hold({ octave: 3, voicing: 'open', vel: 0.36 }),
        bass: melody('1:16 | 5,:16 | 6,:16 | 4:16 | 1:16 | 5,:16 | 1:16 | 5,:16', { octave: 2, gate: 0.9, vel: 0.54 }),
      },
    },
    {
      name: 'full morning',
      kind: 'drop',
      bars: 8,
      intensity: 0.9,
      chords: CHORDS,
      parts: {
        sun: once({ dur: 16, vel: 0.6 }),
        flute: melody(TUNE, { octave: 4, vel: 0.54 }),
        keys: [melody(SKY, { octave: 4, vel: 0.54 }), stab('x.......x.......', { octave: 3, voicing: 'close', gate: 6, vel: 0.4 })],
        mirror: melody(WATER, { octave: 3, vel: 0.5 }),
        guitar: arp({ rate: 2, octave: 3, span: 2, order: 'pendulum', vel: 0.46, gate: 1.8 }),
        strings: hold({ octave: 3, voicing: 'open', vel: 0.46 }),
        choir: hold({ octave: 3, voicing: 'close', vel: 0.4 }),
        glint: arp({ rate: 2, octave: 4, span: 1, order: 'random', vel: 0.3, gate: 2 }),
        bass: melody(BASS, { octave: 2, gate: 0.85, vel: 0.68 }),
        kick: beat('x.........x.....', { vel: 0.82 }),
        rim: beat('....x..x....x..x', { vel: 0.62 }),
        shaker: beat('x.xxx.x.x.xxx.x.', { vel: 0.5 }),
      },
    },
    {
      name: 'day',
      kind: 'outro',
      bars: 4,
      intensity: 0.26,
      chords: ['Iadd9', 'V', 'I', 'V'],
      parts: {
        keys: melody("1:4 2:4 3:8 | -:16 | 3':4 2':4 1':8 | -:16", { octave: 4, vel: 0.5 }),
        mirror: melody("-:16 | 2':4 1':4 7:8 | -:16 | 7,:4 1:4 2:8", { octave: 3, vel: 0.46 }),
        strings: hold({ octave: 3, voicing: 'open', vel: 0.34 }),
        bass: melody('1:16 | 5,:16 | 1:16 | 5,:16', { octave: 2, gate: 0.9, vel: 0.54 }),
      },
    },
  ],
  loopFrom: 1,
});
