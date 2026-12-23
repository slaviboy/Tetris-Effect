import { beat, composition, hold, melody, once, riff } from '@prismfall/sdk';

/**
 * "The Plain Wakes": the savanna from the last of the night to the sun clearing the horizon,
 * F# major at 104 BPM on a light swing. A soft drum keeps the pace of something large walking and
 * never stops. A thumb piano has three notes, the keynote and the two fifths stacked on it, and
 * plays them round and round in eighths whatever the harmony does, so the figure turns against
 * the bar and comes out differently each time; the bass rocks between the chords in slow steps.
 * A wooden xylophone has the tune, which tumbles down from the top and lands on a long note;
 * the second time the birds answer every other bar, and the third a second xylophone sings
 * under it. When the light breaks the xylophone dances a quicker figure with a second one tucked
 * in just ahead of each beat, over claps, a bell that counts in threes and three hand drums
 * tuned to the thumb piano's three notes, and one held note above for the width of the place.
 * Original composition for Prismfall.
 */

/** The thumb piano: keynote, fifth, and the fifth above that, three eighths long against the bar's eight. */
const turning = (eighths: number): string => Array.from({ length: eighths }, (_, i) => `${['1', '5', "2'"][i % 3] as string}:2`).join(' ');
const TURN = turning(3);
/** The second xylophone: one note just ahead of every beat, the chord's fifth or its root. */
const AHEAD = '...x...x...x...x';
const AHEAD_DEGREES = [5, 8, 5, 1];
/** The verse (8 bars): home and away twice, the sixth, and an open chord on the fifth to turn on. */
const VERSE = ['I', 'IVadd9', 'I', 'IVadd9', 'vi7', 'IVadd9', 'I', 'Vsus4'];
/** The tune tumbles: three notes down from the top in long-long-short steps and a held one; every second bar leaves a beat open. */
const TUNE = "2':3 1':3 6:2 5:6 3:2 | 5:3 6:3 1':2 6:4 -:4 | 2':3 1':3 6:2 5:6 6:2 | 1':3 6:3 5:2 4:4 -:4 | 3':4 2':2 1':2 6:3 1':3 6:2 | 6:3 5:3 3:2 2:4 -:4 | 1:3 3:3 5:2 6:3 5:3 2:2 | 1:8 -:8";
/** The second xylophone's line under it: two steps of the five-note scale below, so mostly a fourth away. */
const UNDER = "6:3 5:3 3:2 2:6 1:2 | 2:3 3:3 5:2 3:4 -:4 | 6:3 5:3 3:2 2:6 3:2 | 5:3 3:3 2:2 2:4 -:4 | 1':4 6:2 5:2 3:3 5:3 3:2 | 3:3 2:3 1:2 6,:4 -:4 | 5,:3 1:3 2:2 3:3 2:3 6,:2 | 5,:8 -:8";
/** What the birds say into those open beats. */
const BIRDS = "-:16 | -:12 6:1 1':1 2':2 | -:16 | -:12 2':1 1':1 6:2 | -:16 | -:12 6:1 1':1 3':2 | -:16 | -:8 5:1 6:1 1':2 6:1 1':1 2':2";
/** Daylight (8 bars): the fourth, the open fifth and the sixth chord climbing, then home. */
const DAY = ['IV', 'Vsus4', 'vi', 'vi', 'IV', 'Vsus4', 'I', 'I'];
/** The dance: a busy bar and a bar that lands and waits. */
const DANCE = "1':2 1':2 6:2 1':3 2':3 1':2 6:2 | 5:3 6:3 2':6 -:4 | 3':2 3':2 2':2 3':3 5':3 3':2 2':2 | 1':3 2':3 1':6 -:4 | 1':2 1':2 6:2 1':3 2':3 1':2 6:2 | 5:3 6:3 2':4 3':2 5':4 | 6':3 5':3 3':2 2':3 1':3 6:2 | 1':8 -:8";
/** The second time the waiting bars are filled in, and it goes over the top before it comes home. */
const DANCE_ON = "1':2 1':2 6:2 1':3 2':3 1':2 6:2 | 5:3 6:3 2':2 3':2 2':2 5:2 6:2 | 3':2 3':2 2':2 3':3 5':3 3':2 2':2 | 1':3 2':3 3':2 5':2 3':2 2':2 1':2 | 6':2 6':2 5':2 6':3 5':3 3':2 2':2 | 5':3 3':3 2':6 -:4 | 3':3 2':3 1':2 6:3 1':3 2':2 | 1':12 -:4";
/** The horizon: the keynote held through four chords, then a step up, and another. */
const WIDE = "1':64 | 2':32 | 3':24 -:8";
/** The bass walks: a half note on each chord's root, then two slow steps towards the next one. */
const WALK = '1:8 6,:4 5,:4 | 4,:8 5,:4 6,:4 | 1:8 6,:4 5,:4 | 4,:8 4,:4 5,:4 | 6,:8 6,:4 5,:4 | 4,:8 5,:4 6,:4 | 1:8 1:4 6,:4 | 5,:8 5,:4 6,:4';
/** By day it strides: root, a push, the fifth, and root and fifth again. Written out so every chord but the first sits below the keynote. */
const STRIDE: Record<string, readonly [string, string]> = { I: ['1', '5'], IV: ['4,', '1'], Vsus4: ['5,', '2'], vi: ['6,', '3'] };
const stride = (chords: readonly string[]): string => chords.map((chord) => STRIDE[chord] as readonly [string, string]).map(([root, fifth]) => `${root}:6 ${root}:2 ${fifth}:4 ${root}:2 ${fifth}:2`).join(' | ');
/** The bell counts in threes: a stroke every three sixteenths, the third of each four on the keynote above. */
const THREES = "5:3 5:3 1':3 5:3";
/** Fireflies: a few high notes, never where you expect them. */
const FIREFLIES = "-:6 5':2 -:8 | -:10 2':2 -:4 | -:4 6:2 -:10 | -:12 3':2 -:2 | -:2 1':2 -:12 | -:8 5':2 -:6 | -:14 2':2 | -:6 6:2 -:8";
/** The hand drums: the low one on one and after three, the middle one after two and after four, the high one on four. */
const LOW_DRUM = 'x.........x.....';
const MID_DRUM = '......x.......x.';
const HIGH_DRUM = '............x...............x.x.';

export default composition({
  id: 'savanna-dawn-the-plain-wakes',
  title: 'The Plain Wakes',
  bpm: 104,
  beatsPerBar: 4,
  key: 'F#',
  scale: 'major',
  swing: 0.1,
  space: { decay: 2.8, wet: 0.28, damping: 0.45 },
  stinger: 'kalimba',
  instruments: {
    balafon: { kind: 'mallet', ratio: 4, index: 1.3, decay: 0.42, gain: 0.767, pan: -0.2, reverb: 0.3 },
    gyil: { kind: 'mallet', ratio: 3, index: 1, decay: 0.5, gain: 0.519, pan: 0.3, reverb: 0.3, layer: 0.3 },
    kalimba: { kind: 'mallet', ratio: 6.27, index: 0.9, decay: 0.75, gain: 0.564, pan: 0.2, reverb: 0.4, delay: 0.12 },
    birds: { kind: 'flute', index: 1.1, attack: 0.035, release: 0.2, gain: 0.519, pan: -0.1, reverb: 0.55, delay: 0.15, glide: 0.03 },
    horizon: { kind: 'choir', attack: 1.4, release: 2.6, gain: 0.248, reverb: 0.8, layer: 0.6 },
    pad: { kind: 'pad', wave: 'triangle', voices: 4, detune: 9, cutoff: 1300, attack: 1.6, release: 3, gain: 0.316, reverb: 0.6 },
    fireflies: { kind: 'bell', ratio: 5.4, index: 0.7, decay: 1.6, gain: 0.169, pan: 0.3, reverb: 0.8, delay: 0.4 },
    bass: { kind: 'bass', wave: 'triangle', cutoff: 440, envAmount: 1.4, decay: 0.24, gain: 0.835 },
    walk: { kind: 'kick', tone: 84, decay: 0.22, gain: 0.767 },
    clap: { kind: 'clap', gain: 0.248, reverb: 0.3, layer: 0.25 },
    shaker: { kind: 'shaker', tone: 5600, decay: 0.05, gain: 0.316, pan: 0.25 },
    lowDrum: { kind: 'tom', tone: 92.5, decay: 0.3, gain: 0.497, pan: -0.1, reverb: 0.25, layer: 0.3 },
    midDrum: { kind: 'tom', tone: 138.6, decay: 0.16, gain: 0.429, pan: 0.2, reverb: 0.25, layer: 0.3 },
    highDrum: { kind: 'tom', tone: 207.7, decay: 0.1, gain: 0.384, pan: -0.25, reverb: 0.25, layer: 0.35 },
    bell: { kind: 'perc', gain: 0.271, pan: -0.35, reverb: 0.2, layer: 0.55 },
    sunrise: { kind: 'riser', gain: 0.293, reverb: 0.6 },
    sunburst: { kind: 'crash', tone: 4800, decay: 1.2, gain: 0.226, reverb: 0.5 },
  },
  sections: [
    {
      name: 'before the light',
      kind: 'intro',
      bars: 8,
      intensity: 0.2,
      chords: ['I', 'I', 'IVadd9', 'IVadd9'],
      parts: {
        walk: beat('x...x...x...x...', { vel: 0.62, ramp: [0.5, 1] }),
        shaker: beat('..x...x...x...x.', { vel: 0.42, ramp: [0.4, 1] }),
        pad: hold({ octave: 3, voicing: 'open', vel: 0.4, every: 2 }),
        kalimba: melody('-:32 | ' + turning(48), { octave: 3, vel: 0.5 }),
        fireflies: melody(FIREFLIES, { octave: 5, vel: 0.4 }),
        bass: melody('-:64 | 1:32 | 4,:16 4,:8 5,:4 6,:4', { octave: 2, gate: 0.9, vel: 0.54 }),
        birds: melody("-:112 | -:8 5:1 6:1 1':2 -:4", { octave: 5, gate: 0.85, vel: 0.42 }),
      },
    },
    {
      name: 'dark shapes, walking',
      kind: 'verse',
      bars: 8,
      intensity: 0.38,
      chords: VERSE,
      parts: {
        balafon: melody(TUNE, { octave: 4, vel: 0.54 }),
        kalimba: melody(TURN, { octave: 3, vel: 0.46 }),
        pad: hold({ octave: 3, voicing: 'open', vel: 0.38 }),
        bass: melody(WALK, { octave: 2, gate: 0.85, vel: 0.58 }),
        walk: beat('x...x...x...x...', { vel: 0.72 }),
        clap: beat('....x.......x...', { vel: 0.5 }),
        shaker: beat('..x...x...x...x.', { vel: 0.46 }),
        fireflies: melody(FIREFLIES, { octave: 5, vel: 0.34 }),
      },
    },
    {
      name: 'the first birds',
      kind: 'verse',
      bars: 16,
      intensity: 0.5,
      chords: VERSE,
      parts: {
        balafon: melody(TUNE, { octave: 4, vel: 0.56 }),
        birds: melody(BIRDS, { octave: 5, gate: 0.85, vel: 0.5 }),
        gyil: [riff(AHEAD.repeat(8) + '.'.repeat(128), AHEAD_DEGREES, { octave: 3, gate: 1, vel: 0.44 }), melody('-:128 | ' + UNDER, { octave: 4, vel: 0.48 })],
        kalimba: melody(TURN, { octave: 3, vel: 0.46 }),
        pad: hold({ octave: 3, voicing: 'open', vel: 0.4 }),
        bass: melody(WALK, { octave: 2, gate: 0.85, vel: 0.62 }),
        walk: beat('x...x...x...x...', { vel: 0.76 }),
        clap: beat('....x.......x...', { vel: 0.56 }),
        shaker: beat('o.x.o.x.o.x.o.x.', { vel: 0.46 }),
        lowDrum: beat(LOW_DRUM, { vel: 0.6 }),
        midDrum: beat(MID_DRUM, { vel: 0.56 }),
        highDrum: beat(HIGH_DRUM, { vel: 0.5 }),
      },
    },
    {
      name: 'the rim of the sun',
      kind: 'build',
      bars: 8,
      intensity: 0.66,
      chords: ['IV', 'IV', 'Vsus4', 'Vsus4'],
      parts: {
        balafon: melody("4:3 6:3 1':2 4:3 6:3 1':2 | 6:3 1':3 4':2 6:3 1':3 4':2 | 5:3 1':3 2':2 5:3 1':3 2':2 | 1':3 2':3 5':2 1':3 2':3 5':2 | 1':3 4':3 6':2 1':3 4':3 6':2 | 1':3 4':3 6':2 1':3 4':3 6':2 | 2':3 5':3 1'':2 2':3 5':3 1'':2 | 2':2 2':2 2':2 2':2 2':1 2':1 2':1 2':1 2':1 2':1 2':1 2':1", { octave: 4, vel: 0.56, ramp: [0.75, 1] }),
        birds: melody("6:32 | 2':32 | 1':32 | 2':16 5':16", { octave: 4, gate: 0.95, vel: 0.46, ramp: [0.8, 1] }),
        gyil: riff(AHEAD, AHEAD_DEGREES, { octave: 3, gate: 1, vel: 0.46 }),
        kalimba: melody(TURN, { octave: 3, vel: 0.48, ramp: [0.9, 1] }),
        horizon: hold({ octave: 3, voicing: 'open', vel: 0.38, every: 2 }),
        pad: hold({ octave: 3, voicing: 'spread', vel: 0.44 }),
        bass: melody('4,:4 4,:4 4,:4 4,:4 | 4,:4 4,:4 4,:2 4,:2 4,:2 4,:2 | 5,:4 5,:4 5,:4 5,:4 | 5,:4 5,:4 5,:2 5,:2 5,:2 5,:2 | 4:2 4:2 4:2 4:2 4:2 4:2 4:2 4:2 | 4:2 4:2 4:2 4:2 4:2 4:2 4:2 4:2 | 5:2 5:2 5:2 5:2 5:2 5:2 5:2 5:2 | 5:2 5:2 5:2 5:2 5:2 5:2 5,:2 5,:2', { octave: 2, gate: 0.8, vel: 0.62 }),
        walk: beat('x...x...x...x...', { vel: 0.78, ramp: [0.85, 1] }),
        clap: beat('....x.......x...', { vel: 0.58, fillLastBar: '....x...x.x.x.x.' }),
        shaker: beat('x.x.x.x.x.x.x.x.', { vel: 0.46, ramp: [0.6, 1] }),
        lowDrum: beat(LOW_DRUM, { vel: 0.62, ramp: [0.7, 1], fillLastBar: 'x...x...x.x.x.x.' }),
        midDrum: beat(MID_DRUM, { vel: 0.58, ramp: [0.7, 1], fillLastBar: '..x...x...x.x.x.' }),
        highDrum: beat('............x.x.', { vel: 0.52, ramp: [0.6, 1] }),
        sunrise: once({ step: 64, dur: 64, vel: 0.7 }),
      },
    },
    {
      name: 'the plain wakes',
      kind: 'drop',
      bars: 16,
      intensity: 0.88,
      chords: DAY,
      parts: {
        sunburst: once({ dur: 4, vel: 0.6 }),
        balafon: melody(DANCE, { octave: 4, vel: 0.6 }),
        birds: melody(WIDE, { octave: 4, gate: 0.98, vel: 0.42 }),
        gyil: riff(AHEAD, AHEAD_DEGREES, { octave: 3, gate: 1, vel: 0.5 }),
        kalimba: melody(TURN, { octave: 3, vel: 0.5 }),
        horizon: hold({ octave: 3, voicing: 'open', vel: 0.44 }),
        pad: hold({ octave: 3, voicing: 'spread', vel: 0.42 }),
        bass: melody(stride(DAY), { octave: 2, gate: 0.8, vel: 0.68 }),
        walk: beat('x...x...x...x...', { vel: 0.82 }),
        clap: beat('....x.......x...', { vel: 0.64 }),
        shaker: beat('x.x.x.x.x.x.x.x.', { vel: 0.48 }),
        lowDrum: beat(LOW_DRUM, { vel: 0.64 }),
        midDrum: beat(MID_DRUM, { vel: 0.62 }),
        highDrum: beat(HIGH_DRUM, { vel: 0.56 }),
        bell: melody(THREES, { octave: 5, vel: 0.48 }),
      },
    },
    {
      name: 'giraffes, standing very still',
      kind: 'break',
      bars: 8,
      intensity: 0.24,
      chords: ['vi7', 'vi7', 'IVadd9', 'IVadd9', 'I', 'I', 'Vsus4', 'Vsus4'],
      parts: {
        birds: melody("3':8 1':4 6:4 | 5:12 -:4 | 6:8 1':4 2':4 | 1':12 -:4 | 3':4 2':4 1':4 6:4 | 5:12 6:4 | 1':8 2':8 | 2':12 -:4", { octave: 4, gate: 0.95, vel: 0.5 }),
        kalimba: melody(TURN, { octave: 3, vel: 0.44 }),
        pad: hold({ octave: 3, voicing: 'open', vel: 0.42, every: 2 }),
        bass: melody('6,:32 | 4,:32 | 1:32 | 5,:16 5,:8 5,:4 6,:4', { octave: 2, gate: 0.9, vel: 0.54 }),
        walk: beat('x...x...x...x...', { vel: 0.58 }),
        shaker: beat('..x...x...x...x.', { vel: 0.4 }),
        fireflies: melody(FIREFLIES, { octave: 5, vel: 0.36 }),
      },
    },
    {
      name: 'everything that walks',
      kind: 'drop',
      bars: 16,
      intensity: 0.94,
      chords: DAY,
      parts: {
        sunburst: once({ dur: 4, vel: 0.6 }),
        balafon: melody(DANCE + ' | ' + DANCE_ON, { octave: 4, vel: 0.62 }),
        birds: [melody(WIDE, { octave: 4, gate: 0.98, vel: 0.42, bars: 8 }), melody('-:128 | ' + DANCE_ON, { octave: 4, gate: 0.85, vel: 0.46 })],
        gyil: riff(AHEAD, AHEAD_DEGREES, { octave: 3, gate: 1, vel: 0.52 }),
        kalimba: melody(TURN, { octave: 3, vel: 0.52 }),
        horizon: hold({ octave: 3, voicing: 'open', vel: 0.46 }),
        pad: hold({ octave: 3, voicing: 'spread', vel: 0.42 }),
        bass: melody(stride(DAY), { octave: 2, gate: 0.8, vel: 0.7 }),
        walk: beat('x...x...x...x...', { vel: 0.84 }),
        clap: beat('....x.......x...', { vel: 0.66, fillLastBar: '....x...x.x.x.x.' }),
        shaker: beat('x.x.x.x.x.x.x.x.', { vel: 0.5 }),
        lowDrum: beat(LOW_DRUM, { vel: 0.66 }),
        midDrum: beat(MID_DRUM, { vel: 0.64 }),
        highDrum: beat(HIGH_DRUM, { vel: 0.58 }),
        bell: melody(THREES, { octave: 5, vel: 0.5 }),
      },
    },
    {
      name: 'the day begins',
      kind: 'outro',
      bars: 4,
      intensity: 0.3,
      chords: ['I', 'IVadd9', 'I', 'Vsus4'],
      parts: {
        balafon: melody("2':3 1':3 6:2 5:6 3:2 | 5:3 6:3 1':2 6:4 -:4 | 1:3 3:3 5:2 6:3 5:3 2:2 | 1:8 -:8", { octave: 4, vel: 0.52, ramp: [1, 0.7] }),
        kalimba: melody(TURN, { octave: 3, vel: 0.46 }),
        pad: hold({ octave: 3, voicing: 'open', vel: 0.4 }),
        bass: melody('1:8 6,:4 5,:4 | 4,:8 5,:4 6,:4 | 1:8 1:4 6,:4 | 5,:8 5,:4 6,:4', { octave: 2, gate: 0.85, vel: 0.56 }),
        walk: beat('x...x...x...x...', { vel: 0.68 }),
        shaker: beat('..x...x...x...x.', { vel: 0.42 }),
      },
    },
  ],
  loopFrom: 1,
});
