import { beat, composition, hold, melody, once, riff, stab } from '@prismfall/sdk';
import { ADONIC, SAPPHIC, line, struck, sung } from '../songs';

/**
 * "Three Times Nine": so many boys, and as many girls, sang the hymn at the games of the centuries, before
 * the temple of Apollo and then on the Capitol. The words that Horace wrote for them in 17 BC are known,
 * the tune is lost. This one is new, but it goes in the metre of his verses, syllable for syllable, long
 * and short: three lines of eleven and one of five. The boys stand on the left and the girls on the right;
 * they take the lines in turn, as they were taught to, and sing the short one together.
 *
 * In D dorian, in a walking four. Original composition for Prismfall.
 */

const LINES = ['1 1 3 4 5 5 4 5 6 5 4', "5 5 1' 7 6 6 5 6 7 6 5", "1' 7 6 5 4 4 5 4 3 2 3"].map((l) => sung(l, SAPPHIC));
const CLOSE = sung('5 4 3 2 1', ADONIC);
const REST = '-:48';
/** What the horns answer when a verse is over. */
const ANSWER = "1:6 1:2 5:4 5:4 | 1':8 5:8";
const HYMN = `${line(LINES)} | ${CLOSE} | -:32`;
const CHORDS = ['i', 'v', 'IV', 'i', 'IV', 'v', 'IV', 'VII', 'III', 'i', 'i', 'i'];
/** The bass goes against the hymn, step by step. */
const GROUND = '1:8 7,:8 | 6,:8 5,:8 | 4,:16 | 1:8 2:8 | 4:8 2:8 | 5:16 | 4:8 2:8 | 7,:8 2:8 | 3:16 | 5:8 3:8 | 1:16 | 1:8 5,:8';
const STAIR = "1:4 2:2 3:2 4:4 5:4 | 2:4 3:2 4:2 5:4 6:4 | 3:4 4:2 5:2 6:4 7:4 | 4:4 5:2 6:2 7:4 1':4";

export default composition({
  id: 'eternal-city-three-times-nine',
  title: 'Three Times Nine',
  bpm: 112,
  beatsPerBar: 4,
  key: 'D',
  scale: 'dorian',
  swing: 0,
  space: { decay: 4.2, wet: 0.38, damping: 0.4 },
  stinger: 'zills',
  instruments: {
    boys: { kind: 'choir', attack: 0.16, release: 0.7, gain: 0.97, pan: -0.42, reverb: 0.6 },
    girls: { kind: 'choir', attack: 0.16, release: 0.7, gain: 0.9, pan: 0.42, reverb: 0.6 },
    lyre: { kind: 'guitar', decay: 1.5, cutoff: 3000, gain: 0.9, pan: 0.16, reverb: 0.36 },
    aulos: { kind: 'lead', wave: 'square', voices: 2, detune: 7, attack: 0.05, release: 0.16, cutoff: 1500, envAmount: 0.5, resonance: 1.1, glide: 0.03, gain: 0.62, pan: -0.12, reverb: 0.5 },
    horns: { kind: 'brass', attack: 0.07, release: 0.4, cutoff: 1900, gain: 0.85, pan: 0.08, reverb: 0.55 },
    hydra: { kind: 'organ', voices: 5, attack: 0.04, release: 0.22, cutoff: 3200, gain: 0.47, reverb: 0.5 },
    strings: { kind: 'strings', attack: 0.4, release: 1.2, cutoff: 3600, gain: 0.7, reverb: 0.55 },
    ground: { kind: 'pad', wave: 'triangle', attack: 1.2, release: 2.4, cutoff: 1100, detune: 8, gain: 0.62, reverb: 0.6 },
    low: { kind: 'sub', attack: 0.03, release: 0.4, gain: 0.36 },
    drum: { kind: 'tom', tone: 76, decay: 0.46, gain: 0.58, reverb: 0.34 },
    rim: { kind: 'tom', tone: 186, decay: 0.11, gain: 0.34, pan: 0.24, reverb: 0.3 },
    clappers: { kind: 'mallet', ratio: 2.4, index: 2.6, decay: 0.07, gain: 0.29, pan: -0.3, reverb: 0.3, layer: 0.42 },
    zills: { kind: 'bell', ratio: 2.76, index: 1.1, decay: 1.3, gain: 0.25, pan: 0.34, reverb: 0.6 },
    sistrum: { kind: 'shaker', tone: 7000, decay: 0.08, gain: 0.34, pan: -0.34, layer: 0.45 },
    light: { kind: 'crash', tone: 5000, decay: 3, gain: 0.3, reverb: 0.65 },
    swell: { kind: 'riser', gain: 0.19, reverb: 0.5 },
  },
  sections: [
    {
      name: 'torches on the bridge',
      kind: 'intro',
      bars: 4,
      intensity: 0.32,
      chords: ['i'],
      parts: {
        drum: beat('X.......x.......', { vel: 0.72 }),
        rim: beat('................|................|....o.......o.o.|....o.......o.o.', { vel: 0.6 }),
        horns: melody(`-:32 | ${ANSWER}`, { octave: 3, vel: 0.5 }),
        ground: melody('1:64', { octave: 3, vel: 0.42, gate: 1 }),
      },
    },
    {
      name: 'the boys begin',
      kind: 'verse',
      bars: 12,
      intensity: 0.44,
      chords: CHORDS,
      parts: {
        boys: melody(`${LINES[0]!} | ${REST} | ${LINES[2]!} | ${CLOSE} | -:32`, { octave: 4, vel: 0.62, gate: 0.94 }),
        girls: melody(`${REST} | ${LINES[1]!} | ${REST} | ${CLOSE} | -:32`, { octave: 4, vel: 0.6, gate: 0.94 }),
        lyre: riff('x...x.x.x...x.x.', [1, 5, 8, 10, 8, 5], { octave: 3, gate: 1.2, vel: 0.5 }),
        ground: hold({ octave: 3, voicing: 'open', vel: 0.34 }),
        horns: melody(`-:160 | ${ANSWER}`, { octave: 3, vel: 0.42 }),
        low: melody(GROUND, { octave: 1, vel: 0.5, gate: 0.94 }),
        drum: beat('X.......x.......', { vel: 0.7 }),
        rim: beat('....o.......o.o.', { vel: 0.56 }),
      },
    },
    {
      name: 'the girls answer',
      kind: 'verse',
      bars: 12,
      intensity: 0.56,
      chords: CHORDS,
      parts: {
        girls: melody(`${LINES[0]!} | ${REST} | ${LINES[2]!} | ${CLOSE} | -:32`, { octave: 5, vel: 0.52, gate: 0.94 }),
        boys: melody(`${REST} | ${LINES[1]!} | ${REST} | ${CLOSE} | -:32`, { octave: 3, vel: 0.66, gate: 0.94 }),
        aulos: melody(`-:32 5:8 6:8 | -:32 1':8 7:8 | -:32 5:8 3:8 | ${CLOSE} | -:32`, { octave: 4, vel: 0.44 }),
        lyre: riff('x.x.x.x.x.x.x.x.', [1, 5, 8, 10, 12, 10, 8, 5], { octave: 3, gate: 1.2, vel: 0.5 }),
        hydra: hold({ octave: 3, voicing: 'open', vel: 0.34 }),
        horns: melody(`-:160 | ${ANSWER}`, { octave: 3, vel: 0.46 }),
        low: melody(GROUND, { octave: 1, vel: 0.56, gate: 0.94 }),
        drum: beat('X.......x.....o.', { vel: 0.78 }),
        rim: beat('....x..o....x.x.', { vel: 0.6 }),
        clappers: struck(74, beat('..o...o...o...o.', { vel: 0.6 })),
        sistrum: beat('o...x...o...x...', { vel: 0.55 }),
      },
    },
    {
      name: 'to the moon',
      kind: 'break',
      bars: 8,
      intensity: 0.28,
      chords: ['VI', 'VI', 'III', 'III', 'VII', 'VII', 'v', 'v'],
      parts: {
        aulos: melody("3':12 1':4 | 6:16 | 5:12 1':4 | 3:16 | 2':12 7:4 | 5:16 | 1':8 7:4 6:4 | 5:16", { octave: 4, vel: 0.46, gate: 0.96 }),
        lyre: riff('x...x...x...x...', [1, 5, 10, 8], { octave: 3, gate: 1.5, vel: 0.5 }),
        ground: hold({ octave: 3, voicing: 'open', vel: 0.38, every: 2 }),
        girls: hold({ octave: 4, voicing: 'spread', vel: 0.24, every: 2 }),
        zills: struck(86, beat('x...............|................', { vel: 0.4 })),
      },
    },
    {
      name: 'up the hundred steps',
      kind: 'build',
      bars: 8,
      intensity: 0.66,
      chords: ['i', 'ii', 'III', 'IV', 'i', 'ii', 'III', 'IV'],
      parts: {
        boys: melody(STAIR, { octave: 3, vel: 0.62, ramp: [0.8, 1.1] }),
        girls: melody(`-:64 | ${STAIR}`, { octave: 4, vel: 0.56, ramp: [0.8, 1.1] }),
        lyre: riff('x.x.x.x.x.x.x.x.', [1, 5, 8, 10, 12, 10, 8, 5], { octave: 3, gate: 1.2, vel: 0.52, ramp: [0.9, 1.1] }),
        hydra: hold({ octave: 3, voicing: 'open', vel: 0.38 }),
        low: riff('x...x...x...x...', [1, 1, 5, 1], { octave: 1, gate: 0.8, vel: 0.56 }),
        drum: beat('X...o...x...o...', { vel: 0.84, ramp: [0.7, 1.1] }),
        rim: beat('..o.x.o...o.x.x.', { vel: 0.64, ramp: [0.4, 1.1] }),
        sistrum: beat('x.x.x.x.x.x.x.x.', { vel: 0.5, ramp: [0.3, 1.1] }),
        swell: once({ step: 64, dur: 64, vel: 0.62 }),
      },
    },
    {
      name: 'before the god',
      kind: 'drop',
      bars: 12,
      intensity: 0.88,
      chords: CHORDS,
      parts: {
        boys: melody(HYMN, { octave: 4, vel: 0.7, gate: 0.94 }),
        girls: melody(HYMN, { octave: 5, vel: 0.5, gate: 0.94 }),
        horns: [melody(`-:160 | ${ANSWER}`, { octave: 3, vel: 0.6 }), stab('x...............', { octave: 3, voicing: 'open', gate: 10, vel: 0.36 })],
        aulos: melody(HYMN, { octave: 5, vel: 0.4 }),
        lyre: riff('x.x.x.x.x.x.x.x.', [1, 5, 8, 10, 12, 10, 8, 5], { octave: 3, gate: 1.2, vel: 0.56 }),
        hydra: hold({ octave: 3, voicing: 'open', vel: 0.44 }),
        low: melody(GROUND, { octave: 1, vel: 0.62, gate: 0.94 }),
        drum: beat('X.....o.x...o...', { vel: 0.95 }),
        rim: beat('....x..o....x.x.', { vel: 0.72 }),
        clappers: struck(74, beat('x.x...x.x.x...x.', { vel: 0.6 })),
        zills: struck(91, beat('x...............|........x.......', { vel: 0.56 })),
        sistrum: beat('x.o.x.o.x.o.x.o.', { vel: 0.62 }),
        light: once({ vel: 0.6, dur: 16 }),
      },
    },
    {
      name: 'fifty-four voices',
      kind: 'drop',
      bars: 12,
      intensity: 0.94,
      chords: CHORDS,
      parts: {
        boys: [melody(HYMN, { octave: 4, vel: 0.7, gate: 0.94 }), melody(HYMN, { octave: 3, vel: 0.5, gate: 0.94 })],
        girls: melody(HYMN, { octave: 5, vel: 0.52, gate: 0.94 }),
        strings: melody("5:32 6:16 | 1':32 7:16 | 6:32 5:16 | 3':16 | 1':16 | 5:16", { octave: 5, vel: 0.42, gate: 0.98 }),
        horns: [melody(GROUND, { octave: 3, vel: 0.44, gate: 0.94 }), melody(`-:160 | ${ANSWER}`, { octave: 4, vel: 0.5 })],
        lyre: riff('x.x.x.x.x.x.x.x.', [1, 5, 8, 10, 12, 10, 8, 5], { octave: 4, gate: 1.2, vel: 0.52 }),
        hydra: hold({ octave: 3, voicing: 'open', vel: 0.48 }),
        low: melody(GROUND, { octave: 1, vel: 0.64, gate: 0.94 }),
        drum: beat('X...o...X...o.o.', { vel: 0.98 }),
        rim: beat('..o.x..o..o.x.x.', { vel: 0.76 }),
        clappers: struck(74, beat('x.x...x.x.x...x.', { vel: 0.64 })),
        zills: struck(93, beat('x.......x.......', { vel: 0.54 })),
        sistrum: beat('x.x.x.x.x.x.x.x.', { vel: 0.62 }),
        light: once({ vel: 0.55, dur: 16 }),
      },
    },
    {
      name: 'the way home',
      kind: 'outro',
      bars: 8,
      intensity: 0.3,
      chords: ['IV', 'VII', 'III', 'i', 'IV', 'VII', 'i', 'i'],
      parts: {
        lyre: melody(`${LINES[2]!} | ${CLOSE}`, { octave: 4, vel: 0.55, gate: 1 }),
        girls: melody(`-:64 | ${LINES[2]!} | ${CLOSE}`, { octave: 4, vel: 0.4, gate: 0.96, ramp: [1, 0.7] }),
        ground: hold({ octave: 3, voicing: 'open', vel: 0.36 }),
        low: riff('x...............', [1], { octave: 1, gate: 0.95, vel: 0.46 }),
        drum: beat('x.......o.......', { vel: 0.6, ramp: [1, 0.3] }),
      },
    },
  ],
  loopFrom: 0,
});
