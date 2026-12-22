import { beat, composition, melody, once, riff, stab } from '@prismfall/sdk';

/**
 * "Rigor Mortis Rag": the dead keep time better than you would think, G harmonic minor at 84 BPM.
 * An out-of-tune upright piano plays a stiff-legged rag over a tuba and an off-beat banjo, a
 * xylophone rattles the second strain like loose bones, a muted trumpet tiptoes through the middle
 * with everything else holding its breath, and now and then something in the field groans along.
 * Original composition for Prismfall.
 */

/** First strain (8 bars: i V V i, iv i V i), sixteenth-eighth-sixteenth all the way down. */
const STRAIN_A =
  "5:1 1':2 5:1 3:2 5:2 1':1 7:2 1':1 2':2 3':2 | 2':1 7:2 5:1 4:2 2:2 7,:1 2:1 4:1 5:1 7:2 2':2 | 6:1 5:2 6:1 5:2 4:2 2:1 4:2 5:1 7:2 2':2 | 3':1 1':2 5:1 3:2 1:2 5,:2 7,:2 1:4 | " +
  "1':1 4':2 1':1 6:2 1':2 4':1 3':2 4':1 5':2 6':2 | 3':1 1':2 5:1 3:2 5:2 1':2 5:1 3:2 1:1 3:2 | 7,:1 2:2 4:1 5:2 4:2 2:1 4:2 5:1 7:2 2':2 | 2':1 1':2 7:1 1':4 5:2 3:2 1:4";
/** Second strain (8 bars: VI i V i, VI i ii V): three of everything, like knuckles on a door. */
const STRAIN_B =
  "3':1 3':1 3':2 1':1 1':1 1':2 6:1 6:1 6:2 1':2 3':2 | 2':1 2':1 2':2 1':1 1':1 1':2 5:1 5:1 5:2 3:2 5:2 | 2':1 2':1 2':2 7:1 7:1 7:2 5:1 5:1 5:2 4:2 2:2 | 3:1 5:1 1':2 5:1 1':1 3':2 1':4 -:4 | " +
  "3':1 3':1 3':2 1':1 1':1 1':2 6:1 6:1 6:2 1':2 3':2 | 2':1 2':1 2':2 1':1 1':1 1':2 5:1 5:1 5:2 3:2 5:2 | 6:1 6:1 6:2 4:1 4:1 4:2 2:1 2:1 2:2 4:2 6:2 | 5:1 7:1 2':2 7:1 2':1 4':2 2':4 -:4";
const CHORDS_A = ['i', 'V', 'V', 'i', 'iv', 'i', 'V', 'i'];
const CHORDS_B = ['VI', 'i', 'V', 'i', 'VI', 'i', 'ii', 'V'];

export default composition({
  id: 'dead-acre-rigor-mortis-rag',
  title: 'Rigor Mortis Rag',
  bpm: 84,
  beatsPerBar: 4,
  key: 'G',
  scale: 'harmonicMinor',
  swing: 0,
  space: { decay: 1.8, wet: 0.22, damping: 0.55 },
  stinger: 'piano',
  instruments: {
    piano: { kind: 'guitar', decay: 1, cutoff: 5200, detune: 13, resonance: 0.7, gain: 0.755, pan: -0.15, reverb: 0.3 },
    bones: { kind: 'mallet', ratio: 3, index: 1.5, decay: 0.28, gain: 0.405, pan: 0.3, reverb: 0.35, layer: 0.3 },
    horn: { kind: 'brass', voices: 2, detune: 5, cutoff: 1300, attack: 0.03, release: 0.1, sustain: 0.6, gain: 0.405, pan: 0.15, reverb: 0.4 },
    tuba: { kind: 'brass', voices: 2, detune: 6, cutoff: 650, attack: 0.03, release: 0.1, sustain: 0.7, gain: 0.809, reverb: 0.2 },
    thump: { kind: 'sub', attack: 0.01, release: 0.12, gain: 0.405 },
    banjo: { kind: 'guitar', decay: 0.28, cutoff: 4200, gain: 0.405, pan: 0.25, reverb: 0.25 },
    moan: { kind: 'lead', wave: 'triangle', voices: 2, detune: 18, cutoff: 520, envAmount: 0.4, attack: 0.3, decay: 2, release: 0.6, gain: 0.351, pan: -0.3, reverb: 0.6, glide: 0.7 },
    drum: { kind: 'kick', tone: 84, decay: 0.24, gain: 0.809 },
    snare: { kind: 'snare', tone: 210, decay: 0.1, gain: 0.324, reverb: 0.3, layer: 0.3 },
    washboard: { kind: 'shaker', tone: 4600, decay: 0.05, gain: 0.27, pan: -0.25 },
    block: { kind: 'perc', gain: 0.27, pan: 0.2, layer: 0.35 },
    cymbal: { kind: 'crash', tone: 5200, decay: 0.7, gain: 0.216, reverb: 0.4 },
  },
  sections: [
    {
      name: 'the gate creaks',
      kind: 'intro',
      bars: 4,
      intensity: 0.22,
      chords: ['vii7', 'V7', 'vii7', 'V7'],
      parts: {
        piano: melody("6':2 4':2 2':2 7:2 6:2 4:2 2:2 7,:2 | 5,:4 2:2 5:2 -:8 | 7,:2 2:2 4:2 6:2 7:2 2':2 4':2 6':2 | 5':4 -:4 5:1 7:1 2':2 5':4", { octave: 4, vel: 0.6 }),
        banjo: stab('................ ........x...x... ................ x.......x.......', { octave: 3, voicing: 'close', gate: 1.2, vel: 0.46 }),
        tuba: riff('................ x.......x....... ................ x.......x.x.x.x.', [1, 1, 1, 1, 3, 5, 7], { octave: 1, gate: 0.6, vel: 0.64 }),
        drum: beat('................ x.......x....... ................ x.......x.x.x.x.', { vel: 0.7 }),
        moan: melody('-:16 | -:8 5:8 | -:16 | 4:10 2:6', { octave: 2, vel: 0.56 }),
      },
    },
    {
      name: 'the shamble',
      kind: 'verse',
      bars: 8,
      intensity: 0.42,
      chords: CHORDS_A,
      parts: {
        piano: melody(STRAIN_A, { octave: 4, vel: 0.54 }),
        tuba: riff('x...x...x...x...', [1, -2], { octave: 2, gate: 0.55, vel: 0.66 }),
        thump: riff('x...x...x...x...', [1, -2], { octave: 2, gate: 0.5, vel: 0.6 }),
        banjo: stab('..x...x...x...x.', { octave: 3, voicing: 'close', gate: 1.1, vel: 0.46 }),
        drum: beat('x.......x.......', { vel: 0.8 }),
        washboard: beat('..x...x...x...x.', { vel: 0.55 }),
      },
    },
    {
      name: 'the shamble, with company',
      kind: 'verse',
      bars: 8,
      intensity: 0.54,
      chords: CHORDS_A,
      parts: {
        piano: melody(STRAIN_A, { octave: 4, vel: 0.54 }),
        bones: melody("-:16 | -:8 7:1 2':1 4':2 2':4 | -:16 | -:8 5:1 3:1 1:2 5:4 | -:16 | -:8 1':1 5:1 3:2 1:4 | -:16 | -:8 5:2 3:2 1:4", { octave: 5, vel: 0.46 }),
        horn: melody('5:8 3:8 | 2:8 4:8 | 7,:8 2:8 | 1:12 -:4 | 6:8 4:8 | 5:8 3:8 | 4:8 7,:8 | 1:12 -:4', { octave: 4, vel: 0.42 }),
        tuba: riff('x...x...x...x...', [1, -2], { octave: 2, gate: 0.55, vel: 0.66 }),
        thump: riff('x...x...x...x...', [1, -2], { octave: 2, gate: 0.5, vel: 0.6 }),
        banjo: stab('..x...x...x...x.', { octave: 3, voicing: 'close', gate: 1.1, vel: 0.46 }),
        drum: beat('x.......x.......', { vel: 0.8 }),
        snare: beat('..x...x...x...x.', { vel: 0.5, fillLastBar: '..x...x...x.xxxx' }),
        washboard: beat('x.xxx.xxx.xxx.xx', { vel: 0.45 }),
      },
    },
    {
      name: 'bones in the furrows',
      kind: 'build',
      bars: 8,
      intensity: 0.68,
      chords: CHORDS_B,
      parts: {
        bones: melody(STRAIN_B, { octave: 5, vel: 0.5 }),
        piano: stab('..x...x...x...x.', { octave: 4, voicing: 'close', gate: 1.1, vel: 0.44 }),
        tuba: riff('x...x...x...x...', [1, -2], { octave: 2, gate: 0.55, vel: 0.68 }),
        thump: riff('x...x...x...x...', [1, -2], { octave: 2, gate: 0.5, vel: 0.6 }),
        banjo: stab('..x...x...x...x.', { octave: 3, voicing: 'close', gate: 1.1, vel: 0.48 }),
        drum: beat('x...x...x...x...', { vel: 0.78, ramp: [0.7, 1] }),
        snare: beat('..x...x...x...x.', { vel: 0.55, ramp: [0.6, 1], fillLastBar: '..x...x.x.x.xxxx' }),
        block: beat('...x..x....x..x.', { vel: 0.55 }),
        washboard: beat('x.xxx.xxx.xxx.xx', { vel: 0.45, ramp: [0.6, 1] }),
      },
    },
    {
      name: 'rigor mortis rag',
      kind: 'drop',
      bars: 8,
      intensity: 0.88,
      chords: CHORDS_A,
      parts: {
        cymbal: once({ dur: 4, vel: 0.6 }),
        piano: melody(STRAIN_A, { octave: 4, vel: 0.56 }),
        bones: melody(STRAIN_A, { octave: 5, vel: 0.44 }),
        horn: melody('5:8 3:8 | 2:8 4:8 | 7,:8 2:8 | 1:12 -:4 | 6:8 4:8 | 5:8 3:8 | 4:8 7,:8 | 1:12 -:4', { octave: 4, vel: 0.46 }),
        tuba: riff('x...x...x...x...', [1, -2], { octave: 2, gate: 0.55, vel: 0.7 }),
        thump: riff('x...x...x...x...', [1, -2], { octave: 2, gate: 0.5, vel: 0.62 }),
        banjo: stab('..x...x...x...x.', { octave: 3, voicing: 'close', gate: 1.1, vel: 0.5 }),
        drum: beat('x...x...x...x...', { vel: 0.82 }),
        snare: beat('..x...x...x...x.', { vel: 0.6, fillLastBar: '..x...x...x.xxxx' }),
        block: beat('...x..x....x..x.', { vel: 0.55 }),
        washboard: beat('x.xxx.xxx.xxx.xx', { vel: 0.48 }),
      },
    },
    {
      name: 'something in the barn',
      kind: 'break',
      bars: 8,
      intensity: 0.24,
      chords: ['i', 'i', 'iv', 'iv', 'VI', 'V', 'i', 'V'],
      parts: {
        horn: melody("1:2 -:2 3:2 -:2 5:2 -:2 6:2 5:2 | 7,:2 -:2 1:2 -:2 3:4 -:4 | 4:2 -:2 6:2 -:2 1':2 -:2 2':2 1':2 | 7:2 -:2 1':2 -:2 6:4 -:4 | 6:2 -:2 1':2 -:2 3':2 -:2 1':2 6:2 | 5:2 -:2 7:2 -:2 2':4 -:4 | 3':2 1':2 5:2 3:2 1:2 3:2 5:2 1':2 | 7:2 -:2 2':2 -:2 4':6 -:2", { octave: 4, gate: 0.6, vel: 0.6 }),
        tuba: riff('x.......x.......', [1, -2], { octave: 2, gate: 0.3, vel: 0.66 }),
        thump: riff('x.......x.......', [1, -2], { octave: 2, gate: 0.3, vel: 0.6 }),
        banjo: stab('....x.......x...', { octave: 3, voicing: 'close', gate: 1.1, vel: 0.5 }),
        washboard: beat('..x...x...x...x.', { vel: 0.4 }),
        block: beat('..x...x...x.....', { vel: 0.55 }),
        moan: melody('-:16 | -:16 | -:16 | 5:10 4:6 | -:16 | -:16 | -:16 | 2:8 5,:8', { octave: 2, vel: 0.46 }),
      },
    },
    {
      name: 'everybody up',
      kind: 'drop',
      bars: 16,
      intensity: 0.94,
      chords: [...CHORDS_B, ...CHORDS_A],
      parts: {
        cymbal: once({ dur: 4, vel: 0.6 }),
        piano: melody(STRAIN_B + ' | ' + STRAIN_A, { octave: 4, vel: 0.56 }),
        bones: melody(STRAIN_B + ' | ' + STRAIN_A, { octave: 5, vel: 0.46 }),
        horn: melody("3:8 1:8 | 3:8 5:8 | 2:8 7,:8 | 1:8 -:8 | 6:8 1':8 | 5:8 3:8 | 4:8 6:8 | 7:8 5:8 | 5:8 3:8 | 2:8 4:8 | 7,:8 2:8 | 1:12 -:4 | 6:8 4:8 | 5:8 3:8 | 4:8 7,:8 | 1:12 -:4", { octave: 4, vel: 0.48 }),
        tuba: riff('x...x...x...x...', [1, -2], { octave: 2, gate: 0.55, vel: 0.7 }),
        thump: riff('x...x...x...x...', [1, -2], { octave: 2, gate: 0.5, vel: 0.62 }),
        banjo: stab('..x...x...x...x.', { octave: 3, voicing: 'close', gate: 1.1, vel: 0.5 }),
        drum: beat('x...x...x...x...', { vel: 0.84 }),
        snare: beat('..x...x...x...x.', { vel: 0.62, fillLastBar: '..x...x.x.x.xxxx' }),
        block: beat('...x..x....x..x.', { vel: 0.55 }),
        washboard: beat('x.xxx.xxx.xxx.xx', { vel: 0.5 }),
      },
    },
    {
      name: 'back in the ground',
      kind: 'outro',
      bars: 4,
      intensity: 0.3,
      chords: ['i', 'V', 'i', 'i'],
      parts: {
        piano: melody("5:1 1':2 5:1 3:2 5:2 1':1 7:2 1':1 2':2 3':2 | 2':1 7:2 5:1 4:2 2:2 7,:1 2:1 4:1 5:1 7:2 2':2 | 3':1 1':2 5:1 3:2 1:2 5,:2 7,:2 1:4 | -:4 5,:2 5,:2 1:8", { octave: 4, vel: 0.5 }),
        tuba: riff('x...x...x...x...', [1, -2], { octave: 2, gate: 0.55, vel: 0.64 }),
        thump: riff('x...x...x...x...', [1, -2], { octave: 2, gate: 0.5, vel: 0.56 }),
        banjo: stab('..x...x...x...x.', { octave: 3, voicing: 'close', gate: 1.1, vel: 0.46 }),
        drum: beat('x.......x.......', { vel: 0.7, ramp: [1, 0.5] }),
        washboard: beat('..x...x...x...x.', { vel: 0.5, ramp: [1, 0.4] }),
      },
    },
  ],
  loopFrom: 1,
});
