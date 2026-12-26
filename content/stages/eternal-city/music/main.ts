import { beat, composition, hold, melody, once, riff } from '@game/sdk';
import { SHINE, SHINE_CHORDS, line, raised, struck } from '../songs';

/**
 * "While You Live, Shine": the song from the gravestone of Seikilos, the oldest piece of music that we have
 * whole. One lyre plays it as it stands on the stone; then the pipes take it up, the drum of the feast
 * comes in, and at last the whole city sings it. Nobody wrote down more than the tune, and nothing here is
 * claimed to be what a Roman heard: chords, second voices and drums are this level's own.
 *
 * In A mixolydian; three beats to a bar, in which the song counts two times three.
 */

const SONG = line(SHINE);
const CHORDS = [...SHINE_CHORDS];
/** What the strings sing against it. */
const UNDER = '3:12 | 4:6 6:6 | 5:12 | 7:12 | 5:6 4:6 | 5:6 7:6 | 6:12 | 6:6 5:6';
/** The first call of the song, one step higher every time. */
const CLIMB = "1:2 5:4 5:6 | 2:2 6:4 6:6 | 3:2 7:4 7:6 | 4:2 1':4 1':6 | 5:2 2':4 2':6 | 6:2 3':4 3':6 | 7:2 4':4 4':6 | 1':2 5':4 5':6";
/** The second half of the song, half as fast. */
const LINGER = "1:4 3:4 5:4 | 4:4 3:4 4:4 | 3:4 1:8 | 2:4 7,:8 | 1:4 3:4 2:4 | 4:4 5:4 3:4 | 1:4 1:8 | 1:4 6,:4 5,:4";

export default composition({
  id: 'eternal-city-shine',
  title: 'While You Live, Shine',
  bpm: 96,
  beatsPerBar: 3,
  key: 'A',
  scale: 'mixolydian',
  swing: 0,
  space: { decay: 3.8, wet: 0.36, damping: 0.42 },
  stinger: 'zills',
  instruments: {
    lyre: { kind: 'guitar', decay: 1.9, cutoff: 3300, gain: 0.78, pan: -0.14, reverb: 0.38 },
    kithara: { kind: 'guitar', decay: 1.3, cutoff: 2300, gain: 0.45, pan: 0.32, reverb: 0.36 },
    aulos: { kind: 'lead', wave: 'square', voices: 2, detune: 7, attack: 0.05, release: 0.16, cutoff: 1500, envAmount: 0.5, resonance: 1.1, glide: 0.03, gain: 0.43, pan: 0.12, reverb: 0.45 },
    pipe: { kind: 'lead', wave: 'square', voices: 1, attack: 0.08, release: 0.2, cutoff: 900, envAmount: 0.4, resonance: 1, gain: 0.25, pan: -0.28, reverb: 0.45 },
    ground: { kind: 'pad', wave: 'triangle', attack: 1.4, release: 2.6, cutoff: 1100, detune: 8, gain: 0.43, reverb: 0.6 },
    choir: { kind: 'choir', attack: 0.22, release: 1.1, gain: 0.53, reverb: 0.7 },
    hydra: { kind: 'organ', voices: 4, attack: 0.05, release: 0.25, cutoff: 3000, gain: 0.3, reverb: 0.55 },
    strings: { kind: 'strings', attack: 0.35, release: 1.2, cutoff: 3400, gain: 0.45, reverb: 0.55 },
    low: { kind: 'sub', attack: 0.03, release: 0.5, gain: 0.38 },
    drum: { kind: 'tom', tone: 84, decay: 0.38, gain: 0.55, pan: -0.06, reverb: 0.32 },
    rim: { kind: 'tom', tone: 178, decay: 0.12, gain: 0.3, pan: 0.2, reverb: 0.3 },
    clappers: { kind: 'mallet', ratio: 2.4, index: 2.6, decay: 0.07, gain: 0.19, pan: -0.34, reverb: 0.3, layer: 0.4 },
    zills: { kind: 'bell', ratio: 2.76, index: 1.1, decay: 1.3, gain: 0.16, pan: 0.36, reverb: 0.6 },
    sistrum: { kind: 'shaker', tone: 7000, decay: 0.09, gain: 0.21, pan: -0.36, layer: 0.45 },
    light: { kind: 'crash', tone: 5200, decay: 3, gain: 0.21, reverb: 0.65 },
    swell: { kind: 'riser', gain: 0.15, reverb: 0.5 },
  },
  sections: [
    {
      name: 'on the stone',
      kind: 'intro',
      bars: 8,
      intensity: 0.22,
      chords: ['I'],
      parts: {
        lyre: melody(SONG, { octave: 4, vel: 0.72, gate: 1 }),
        ground: melody('1:96', { octave: 3, vel: 0.42, gate: 1 }),
      },
    },
    {
      name: 'two pipes',
      kind: 'verse',
      bars: 8,
      intensity: 0.38,
      chords: CHORDS,
      parts: {
        aulos: melody(SONG, { octave: 4, vel: 0.6 }),
        pipe: melody('1:48 | 5,:48', { octave: 4, vel: 0.4, gate: 0.98 }),
        kithara: riff('x.x.x.x.x.x.', [1, 5, 8, 10, 8, 5], { octave: 3, gate: 1.4, vel: 0.5 }),
        ground: hold({ octave: 3, voicing: 'open', vel: 0.34 }),
        low: riff('x...........', [1], { octave: 1, gate: 0.95, vel: 0.5 }),
        drum: beat('x.....o.....', { vel: 0.6 }),
      },
    },
    {
      name: 'the drum of the feast',
      kind: 'verse',
      bars: 8,
      intensity: 0.52,
      chords: CHORDS,
      parts: {
        aulos: melody(SONG, { octave: 5, vel: 0.5 }),
        lyre: melody(SONG, { octave: 4, vel: 0.62, gate: 1 }),
        kithara: riff('x.x.x.x.x.x.', [1, 5, 8, 10, 8, 5], { octave: 3, gate: 1.4, vel: 0.54 }),
        strings: melody(UNDER, { octave: 3, vel: 0.36, gate: 0.98 }),
        ground: hold({ octave: 3, voicing: 'open', vel: 0.32 }),
        low: riff('x.....x.....', [1, 5], { octave: 1, gate: 0.9, vel: 0.56 }),
        drum: beat('X.....x...o.', { vel: 0.78 }),
        rim: beat('....x.....x.', { vel: 0.6 }),
        clappers: struck(76, beat('....o...o.o.', { vel: 0.6 })),
        sistrum: beat('..o.x.o.x.o.', { vel: 0.55 }),
      },
    },
    {
      name: 'up the stair',
      kind: 'build',
      bars: 8,
      intensity: 0.64,
      chords: ['I', 'ii', 'I', 'IV', 'v', 'vi', 'VII', 'I'],
      parts: {
        lyre: melody(CLIMB, { octave: 4, vel: 0.62, gate: 1, ramp: [0.85, 1.1] }),
        aulos: melody(CLIMB, { octave: 4, vel: 0.5, ramp: [0.7, 1.15] }),
        kithara: riff('x.x.x.x.x.x.', [1, 5, 8, 10, 8, 5], { octave: 3, gate: 1.4, vel: 0.52, ramp: [0.9, 1.1] }),
        hydra: hold({ octave: 3, voicing: 'open', vel: 0.36 }),
        low: riff('x.....x.....', [1, 1], { octave: 1, gate: 0.9, vel: 0.56 }),
        drum: beat('X...o.x...o.', { vel: 0.8, ramp: [0.7, 1.1] }),
        rim: beat('..o.x...x.x.', { vel: 0.6, ramp: [0.4, 1.1] }),
        sistrum: beat('x.x.x.x.x.x.', { vel: 0.5, ramp: [0.4, 1.1] }),
        swell: once({ step: 48, dur: 48, vel: 0.6 }),
      },
    },
    {
      name: 'the whole city',
      kind: 'drop',
      bars: 16,
      intensity: 0.86,
      chords: CHORDS,
      parts: {
        choir: melody(SONG, { octave: 4, vel: 0.72, gate: 0.94 }),
        aulos: melody(SONG, { octave: 5, vel: 0.46 }),
        lyre: melody(SONG, { octave: 5, vel: 0.5, gate: 1 }),
        kithara: riff('x.x.x.x.x.x.', [1, 5, 8, 10, 8, 5], { octave: 3, gate: 1.4, vel: 0.56 }),
        hydra: hold({ octave: 3, voicing: 'open', vel: 0.44 }),
        strings: melody(UNDER, { octave: 4, vel: 0.42, gate: 0.98 }),
        low: riff('x.....x...x.', [1, 5, 1], { octave: 1, gate: 0.85, vel: 0.62 }),
        drum: beat('X...o.x...x.', { vel: 0.92 }),
        rim: beat('..o.x...x.x.', { vel: 0.7 }),
        clappers: struck(76, beat('x...x.x...x.', { vel: 0.62 })),
        zills: struck(93, beat('x...........|......x.....', { vel: 0.6 })),
        sistrum: beat('x.x.x.x.x.x.', { vel: 0.6 }),
        light: once({ vel: 0.6, dur: 12 }),
      },
    },
    {
      name: 'time asks for its due',
      kind: 'break',
      bars: 8,
      intensity: 0.26,
      chords: ['I', 'IV', 'v', 'VII', 'I', 'v', 'vi7', 'IV'],
      parts: {
        choir: melody(LINGER, { octave: 4, vel: 0.55, gate: 0.98 }),
        lyre: riff('x...x...x...', [1, 5, 10], { octave: 3, gate: 1.6, vel: 0.5 }),
        ground: hold({ octave: 3, voicing: 'open', vel: 0.36 }),
        zills: struck(88, beat('x...........|............|............|............', { vel: 0.42 })),
      },
    },
    {
      name: 'the fires are lit again',
      kind: 'build',
      bars: 4,
      intensity: 0.6,
      chords: ['v', 'VII', 'vi', 'IV'],
      parts: {
        lyre: melody(line(SHINE.slice(6)), { octave: 4, vel: 0.62, gate: 1, ramp: [0.85, 1.1] }),
        aulos: melody(line(SHINE.slice(6)), { octave: 5, vel: 0.44, ramp: [0.6, 1.1] }),
        hydra: hold({ octave: 3, voicing: 'open', vel: 0.38 }),
        low: riff('x.....x.....', [1, 1], { octave: 1, gate: 0.9, vel: 0.56 }),
        drum: beat('X...x.X...x.', { vel: 0.85, ramp: [0.7, 1.1] }),
        rim: beat('x.x.x.x.x.x.', { vel: 0.62, ramp: [0.4, 1.15] }),
        sistrum: beat('x.x.x.x.x.x.', { vel: 0.55, ramp: [0.5, 1.1] }),
        swell: once({ dur: 48, vel: 0.65 }),
      },
    },
    {
      // A whole tone higher; its last chord leads back to where the stone stands.
      name: 'shine',
      kind: 'drop',
      bars: 16,
      intensity: 0.94,
      up: 2,
      chords: CHORDS,
      parts: {
        choir: [raised(2, melody(SONG, { octave: 4, vel: 0.76, gate: 0.94 })), raised(2, melody(UNDER, { octave: 4, vel: 0.4, gate: 0.96 }))],
        aulos: raised(2, melody(SONG, { octave: 5, vel: 0.5 })),
        lyre: raised(2, melody(SONG, { octave: 5, vel: 0.54, gate: 1 })),
        kithara: raised(2, riff('x.x.x.x.x.x.', [1, 5, 8, 10, 8, 5], { octave: 3, gate: 1.4, vel: 0.58 })),
        hydra: raised(2, hold({ octave: 3, voicing: 'open', vel: 0.48 })),
        strings: raised(2, melody(UNDER, { octave: 5, vel: 0.42, gate: 0.98 })),
        low: raised(2, riff('x.....x...x.', [1, 5, 8], { octave: 1, gate: 0.85, vel: 0.64 })),
        drum: beat('X...o.x...x.', { vel: 0.96 }),
        rim: beat('..x.x...x.x.', { vel: 0.74 }),
        clappers: struck(78, beat('x...x.x...x.', { vel: 0.66 })),
        zills: struck(95, beat('x.....x.....', { vel: 0.56 })),
        sistrum: beat('x.x.x.x.x.x.', { vel: 0.64 }),
        light: once({ vel: 0.62, dur: 12 }),
      },
    },
    {
      name: 'the ashes',
      kind: 'outro',
      bars: 8,
      intensity: 0.28,
      chords: ['I', 'I', 'IV', 'IV', 'I', 'I', 'vi7', 'IV'],
      parts: {
        kithara: riff('x.x.x.x.x.x.', [1, 5, 8, 10, 8, 5], { octave: 3, gate: 1.4, vel: 0.5, ramp: [1, 0.45] }),
        aulos: melody("-:48 | 5:12 4:6 3:6 | 2:12 7,:12", { octave: 4, vel: 0.4 }),
        ground: hold({ octave: 3, voicing: 'open', vel: 0.38 }),
        low: riff('x...........', [1], { octave: 1, gate: 0.95, vel: 0.46 }),
        drum: beat('x.....o.....', { vel: 0.5, ramp: [1, 0.3] }),
      },
    },
  ],
  loopFrom: 0,
});
