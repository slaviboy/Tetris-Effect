import { beat, composition, hold, melody, once, riff, strum } from '@prismfall/sdk';

/**
 * "Obsidian Fandango": a dance on black glass, B phrygian dominant in three at 132 BPM, counted in
 * twelves: two threes, then three twos. A guitar strums the count and another runs the tune over
 * hand claps and a wooden box drum; when the mountain joins in, a trumpet takes the long notes over
 * great drums, and in the middle a flute is left alone with the heat. Original composition for
 * Prismfall.
 */

/** The count of twelve over two bars: two beats of three, then three beats of two. */
const COUNT = 'X.....X.....X...X...X...';
const STRUM = 'D.d.u.D.d.u.D.u.D.u.D.u.';
const OFF_CLAPS = 'o.x.x.o.x.x.o.x.o.x.o.x.';
/** First tune (8 bars: I II I II, iv vii II I): arpeggios up, the scale back down through the wide step. */
const TUNE_A = "1:2 3:2 5:2 1':2 5:2 3:2 | 2':4 1':2 7:2 6:2 4:2 | 3:2 5:2 1':2 3':2 1':2 5:2 | 4':4 2':2 1':2 7:2 6:2 | 4:2 6:2 1':2 4':2 1':2 6:2 | 7:2 2':2 4':2 2':2 7:4 | 6:1 7:1 1':1 2':1 4':2 2':2 1':2 7:2 | 6:2 4:2 3:2 2:2 1:4";
const CHORDS_A = ['I', 'II', 'I', 'II', 'iv', 'vii', 'II', 'I'];
/** Second tune (8 bars: iv vii II I twice): falling threes, then runs. */
const TUNE_B = "4':2 1':2 6:2 4':2 1':2 6:2 | 2':2 7:2 2':2 4':2 2':2 7:2 | 4':2 2':2 6:2 4':2 2':2 6:2 | 3':4 1':4 5:4 | 6:1 7:1 1':1 2':1 4':2 1':2 6:2 4:2 | 7:1 1':1 2':1 3':1 4':4 2':4 | 6':2 4':2 2':2 1':2 7:2 6:2 | 5:2 6:2 5:2 3:2 1:4";
const CHORDS_B = ['iv', 'vii', 'II', 'I'];
/** The trumpet's line over the second tune's chords: a bar in two, a bar in three. */
const CALL = "4:6 6:6 | 7:4 2':4 4':4 | 4':6 2':6 | 1':8 5:4 | 6:6 1':6 | 2':4 4':4 2':4 | 6':6 4':6 | 3':4 2':4 1':4";

export default composition({
  id: 'ember-core-obsidian-fandango',
  title: 'Obsidian Fandango',
  bpm: 132,
  beatsPerBar: 3,
  key: 'B',
  scale: 'phrygianDominant',
  swing: 0,
  space: { decay: 2.2, wet: 0.26, damping: 0.45 },
  stinger: 'picado',
  instruments: {
    guitar: { kind: 'guitar', decay: 0.7, cutoff: 3600, gain: 0.515, pan: 0.25, reverb: 0.3 },
    picado: { kind: 'guitar', decay: 0.8, cutoff: 4800, gain: 0.644, pan: -0.2, reverb: 0.4, delay: 0.1 },
    trumpet: { kind: 'brass', voices: 3, detune: 8, cutoff: 2200, attack: 0.04, release: 0.2, gain: 0.567, pan: 0.05, reverb: 0.5, layer: 0.45 },
    flute: { kind: 'flute', index: 1.4, attack: 0.06, release: 0.3, gain: 0.515, pan: 0.1, reverb: 0.6, delay: 0.15, glide: 0.06 },
    choir: { kind: 'choir', attack: 0.8, release: 2, gain: 0.283, reverb: 0.7, layer: 0.5 },
    drone: { kind: 'pad', wave: 'sawtooth', voices: 4, detune: 14, cutoff: 420, attack: 2, release: 3, gain: 0.258, reverb: 0.5 },
    bass: { kind: 'bass', wave: 'triangle', cutoff: 480, envAmount: 1.6, decay: 0.2, gain: 0.721 },
    palmas: { kind: 'clap', gain: 0.386, pan: -0.1, reverb: 0.3 },
    castanets: { kind: 'perc', gain: 0.309, pan: 0.3, reverb: 0.25, layer: 0.25 },
    cajon: { kind: 'kick', tone: 96, decay: 0.2, gain: 0.76 },
    slap: { kind: 'snare', tone: 230, decay: 0.08, gain: 0.386, pan: 0.1, reverb: 0.25, layer: 0.2 },
    taiko: { kind: 'tom', tone: 62, decay: 0.5, gain: 0.66, reverb: 0.45, layer: 0.5 },
    eruption: { kind: 'impact', gain: 0.386, reverb: 0.7 },
    ash: { kind: 'riser', gain: 0.386, reverb: 0.5 },
  },
  sections: [
    {
      name: 'ash on the wind',
      kind: 'intro',
      bars: 8,
      intensity: 0.22,
      chords: ['I', 'I', 'II', 'I'],
      parts: {
        guitar: strum(STRUM, { octave: 2, voicing: 'open', gate: 1.6, vel: 0.64, spread: 0.25 }),
        palmas: beat('................................................' + COUNT + COUNT, { vel: 0.6 }),
      },
    },
    {
      name: 'the first step',
      kind: 'verse',
      bars: 16,
      intensity: 0.46,
      chords: CHORDS_A,
      parts: {
        picado: melody(TUNE_A, { octave: 3, vel: 0.56 }),
        guitar: strum(STRUM, { octave: 2, voicing: 'open', gate: 1.6, vel: 0.48, spread: 0.25 }),
        bass: riff('x.....x.....x...x...x...', [1, 5, 1, 5, 8], { octave: 1, gate: 0.7, vel: 0.68 }),
        palmas: beat(COUNT, { vel: 0.7 }),
        cajon: beat('x.....x.....x.......x...', { vel: 0.8 }),
        slap: beat('....x.....x...x...x.....', { vel: 0.6 }),
      },
    },
    {
      name: 'embers circling',
      kind: 'verse',
      bars: 16,
      intensity: 0.56,
      chords: CHORDS_B,
      parts: {
        picado: melody(TUNE_B, { octave: 3, vel: 0.56 }),
        flute: melody("-:12 | -:12 | -:12 | 3':4 1':4 5:4 | -:12 | -:12 | -:12 | 5:2 6:2 5:2 3:2 1:4", { octave: 4, vel: 0.46 }),
        guitar: strum(STRUM, { octave: 2, voicing: 'open', gate: 1.6, vel: 0.48, spread: 0.25 }),
        bass: riff('x.....x.....x...x...x...', [1, 5, 1, 5, 8], { octave: 1, gate: 0.7, vel: 0.68 }),
        palmas: beat(COUNT, { vel: 0.7 }),
        castanets: beat(OFF_CLAPS, { vel: 0.6 }),
        cajon: beat('x.....x.....x.......x...', { vel: 0.8 }),
        slap: beat('....x.....x...x...x.....', { vel: 0.6 }),
      },
    },
    {
      name: 'the mountain answers',
      kind: 'build',
      bars: 8,
      intensity: 0.7,
      chords: ['II', 'II', 'I', 'I', 'II', 'II', 'II', 'II'],
      parts: {
        guitar: strum('D.u.d.u.d.u.', { octave: 2, voicing: 'open', gate: 1.4, vel: 0.5, spread: 0.2 }),
        picado: melody("2:1 4:1 6:1 2':1 6:1 4:1 2:1 4:1 6:1 2':1 6:1 4:1 | 2:1 4:1 6:1 2':1 4':1 2':1 6:1 2':1 4':1 2':1 6:1 4:1 | 1:1 3:1 5:1 1':1 5:1 3:1 1:1 3:1 5:1 1':1 5:1 3:1 | 1:1 3:1 5:1 1':1 3':1 1':1 5:1 1':1 3':1 1':1 5:1 3:1 | 2:1 4:1 6:1 2':1 6:1 4:1 2:1 4:1 6:1 2':1 6:1 4:1 | 2:1 4:1 6:1 2':1 4':1 2':1 6:1 2':1 4':1 2':1 6:1 4:1 | 4:2 6:2 2':2 4':2 6':2 4':2 | 2':2 4':2 6':6 -:2", { octave: 3, vel: 0.46, ramp: [0.6, 1] }),
        drone: hold({ octave: 2, voicing: 'open', vel: 0.46, every: 2 }),
        bass: riff('x.....x.....', [1, 1], { octave: 1, gate: 0.8, vel: 0.68 }),
        palmas: beat('X.x.x.X.x.x.X.x.X.x.X.x.', { vel: 0.6, ramp: [0.5, 1] }),
        cajon: beat('x.....x.....x...x...x...', { vel: 0.8, ramp: [0.6, 1] }),
        taiko: beat(COUNT, { vel: 0.7, ramp: [0.4, 1], fillLastBar: 'x.x.x.xxxxxx' }),
        ash: once({ vel: 0.8 }),
      },
    },
    {
      name: 'obsidian fandango',
      kind: 'drop',
      bars: 16,
      intensity: 0.9,
      chords: CHORDS_B,
      parts: {
        eruption: once({ dur: 6, vel: 0.8 }),
        trumpet: melody(CALL, { octave: 3, vel: 0.56 }),
        picado: melody(TUNE_B, { octave: 3, vel: 0.52 }),
        choir: hold({ octave: 3, voicing: 'open', vel: 0.4 }),
        guitar: strum(STRUM, { octave: 2, voicing: 'open', gate: 1.6, vel: 0.5, spread: 0.25 }),
        bass: riff('x.....x.....x...x...x...', [1, 5, 1, 5, 8], { octave: 1, gate: 0.7, vel: 0.72 }),
        palmas: beat(COUNT, { vel: 0.75 }),
        castanets: beat(OFF_CLAPS, { vel: 0.6 }),
        cajon: beat('x.....x.....x.......x...', { vel: 0.85 }),
        slap: beat('....x.....x...x...x.....', { vel: 0.62 }),
        taiko: beat(COUNT, { vel: 0.72 }),
      },
    },
    {
      name: 'black glass',
      kind: 'break',
      bars: 8,
      intensity: 0.26,
      chords: ['I', 'I', 'II', 'II', 'iv', 'iv', 'II', 'I'],
      parts: {
        flute: melody("5:6 6:2 5:2 3:2 | 3:8 1:4 | 6:6 7:2 6:2 4:2 | 4:8 2:4 | 4:4 6:4 1':4 | 2':4 1':4 7:2 6:2 | 4:2 6:2 2':6 1':2 | 3:2 2:2 1:8", { octave: 4, vel: 0.52 }),
        guitar: strum('D...........', { octave: 2, voicing: 'open', gate: 9, vel: 0.5, spread: 0.7 }),
        drone: hold({ octave: 2, voicing: 'open', vel: 0.46, every: 2 }),
        bass: riff('x...........', [1], { octave: 1, gate: 0.9, vel: 0.58 }),
        palmas: beat('....................x...', { vel: 0.4 }),
      },
    },
    {
      name: 'fire dance',
      kind: 'drop',
      bars: 16,
      intensity: 0.95,
      chords: CHORDS_B,
      parts: {
        eruption: once({ dur: 6, vel: 0.8 }),
        trumpet: melody(CALL, { octave: 3, vel: 0.58 }),
        flute: melody(CALL, { octave: 4, vel: 0.44 }),
        picado: melody(TUNE_B, { octave: 3, vel: 0.54 }),
        choir: hold({ octave: 3, voicing: 'open', vel: 0.42 }),
        guitar: strum(STRUM, { octave: 2, voicing: 'open', gate: 1.6, vel: 0.52, spread: 0.25 }),
        bass: riff('x.....x.....x...x...x...', [1, 5, 1, 5, 8], { octave: 1, gate: 0.7, vel: 0.74 }),
        palmas: beat('X.x.x.X.x.x.X.x.X.x.X.x.', { vel: 0.7 }),
        castanets: beat(OFF_CLAPS, { vel: 0.62 }),
        cajon: beat('x.....x.....x...x...x...', { vel: 0.85 }),
        slap: beat('....x.....x...x...x.....', { vel: 0.64 }),
        taiko: beat(COUNT, { vel: 0.76, fillLastBar: 'x.x.x.xxxxxx' }),
      },
    },
    {
      name: 'cooling',
      kind: 'outro',
      bars: 8,
      intensity: 0.3,
      chords: ['I', 'I', 'II', 'I'],
      parts: {
        guitar: strum(STRUM, { octave: 2, voicing: 'open', gate: 1.6, vel: 0.48, spread: 0.25 }),
        palmas: beat(COUNT, { vel: 0.6, ramp: [1, 0.3] }),
        bass: riff('x.....x.....x...........', [1, 5, 1], { octave: 1, gate: 0.8, vel: 0.6 }),
        cajon: beat('x.....x.....x...........', { vel: 0.7, ramp: [1, 0.5] }),
      },
    },
  ],
  loopFrom: 1,
});
