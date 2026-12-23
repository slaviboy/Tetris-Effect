import { beat, composition, hold, melody, once, riff } from '@prismfall/sdk';

/**
 * "Dust and Stripes": one zebra's head comes up, and then the whole herd is running, G# dorian
 * in twelve-eight (four beats of three) at 138 BPM. An iron bell keeps the old seven-stroke
 * count of twelve and a plucked lute plays only where the bell is silent, so the two together
 * fill every pulse; a xylophone runs unbroken triplets in which every other note is the same
 * one, black, white, black, white, so its moving notes come six to the bar against the drums'
 * four. A whistle calls over the trot; at the gallop the xylophone stamps a tune of falling
 * triplets and landings, the second xylophone takes the six, the hand drums put two quick
 * strokes in front of the first and third beats, and at the last the whistle rides above it all
 * in long notes. Original composition for Prismfall.
 */

/** The bell: seven strokes over the twelve pulses (2 2 1 2 2 2 1), the first one high. */
const BELL = "1':2 5:3 5:1 5:3 5:3 5:2 5:2";
/** The lute plays the five pulses the bell leaves out. */
const GAPS = '.x..x...x.x..x..';
const GAPS_DEGREES = [8, 5, 8, 10, 5];
/** Six even strokes over the four beats: every second pulse. */
const SIX = 'x.x..x..x.x..x..';
/** The trot (4 bars): the keynote twice, the chord below it and the bright fourth of the mode. */
const TROT = ['i', 'i', 'VII', 'IV'];
/** Stripes: twelve notes to the bar, every other one the fifth of the key; the six in between are the tune. */
const stripes = (bars: readonly (readonly string[])[]): string => bars.map(([a, b, c, d, e, f]) => `${a}:1 5:1 ${b}:2 5:1 ${c}:1 5:2 ${d}:1 5:1 ${e}:2 5:1 ${f}:1 5:2`).join(' | ');
/** The same six on their own, for the second xylophone. */
const six = (bars: readonly (readonly string[])[]): string => bars.map(([a, b, c, d, e, f]) => `${a}:2 ${b}:3 ${c}:3 ${d}:2 ${e}:3 ${f}:3`).join(' | ');
const STRIPE_NOTES = [
  ["1'", "3'", "1'", '7', "1'", "3'"],
  ["4'", "3'", "1'", '7', "1'", '7'],
  ['7', "2'", '7', '6', '7', "2'"],
  ["1'", "2'", "4'", "2'", "1'", '6'],
];
/** The whistle's call over the trot (8 bars): from the fifth up to the third above the keynote and held, then down the other side. */
const CALL = "5:4 1':2 2':2 3':8 | 2':2 1':2 7:4 5:2 7:6 | 2':4 4':2 2':2 7:8 | 6:2 1':2 2':4 1':8 | 5:4 1':2 2':2 3':8 | 5':2 3':2 2':4 1':2 7:6 | 2':4 4':2 2':2 7:4 2':4 | 1':2 2':2 1':4 5:8";
/** The gallop (8 bars): up through the third and fourth chords to the seventh, and the second time to the fifth. */
const GALLOP = ['i', 'III', 'IV', 'VII', 'i', 'III', 'IV', 'v'];
/** Its tune: three quick notes and a landing, twice a bar; the last bar stamps on one note. */
const STAMP = "1':1 7:1 5:2 7:4 1':1 7:1 5:2 3:4 | 7:1 2':1 3':2 5':4 3':1 2':1 7:2 5:4 | 4':1 2':1 1':2 6:4 6:1 1':1 2':2 4':4 | 2':1 4':1 2':2 7:4 4:1 6:1 7:2 2':4 | 1':1 7:1 5:2 7:4 1':1 7:1 5:2 3:4 | 7:1 2':1 3':2 5':4 7':1 5':1 2':2 3':4 | 4':1 2':1 1':2 6:4 1':1 2':1 4':2 6':4 | 5':1 2':1 7:2 5:4 5':2 5':2 5':2 5':2";
/** What the second xylophone holds against the stamping tune: six even notes to the bar, down each chord and back. */
const STAMP_SIX = [
  ["1'", '5', '3', '5', "1'", '5'],
  ["3'", '7', '5', '7', "3'", '7'],
  ["4'", "1'", '6', "1'", "4'", "1'"],
  ["2'", '7', '4', '7', "2'", '7'],
  ["1'", '5', '3', '5', "1'", '5'],
  ["3'", '7', '5', '7', "3'", '7'],
  ["4'", "1'", '6', "1'", "4'", "1'"],
  ["2'", '7', '5', '7', "2'", "2'"],
];
/** Before the gallop the second xylophone climbs each chord in sixes, a step higher every two bars. */
const CLIMB_SIX = [
  ['4', '6', "1'", '6', "1'", "4'"],
  ['4', '6', "1'", '6', "1'", "4'"],
  ['5', '7', "2'", '7', "2'", "5'"],
  ['5', '7', "2'", '7', "2'", "5'"],
  ['6', "1'", "4'", "1'", "4'", "6'"],
  ['6', "1'", "4'", "1'", "4'", "6'"],
  ['7', "2'", "5'", "2'", "5'", "7'"],
  ['7', "2'", "5'", "2'", "5'", "7'"],
];
/** The whistle above the last eight bars: one or two long notes to each chord. */
const ABOVE = "5':16 | 7':8 5':8 | 6':8 4':8 | 7':8 2'':8 | 1'':16 | 7':8 5':8 | 4':8 6':8 | 5':16";

export default composition({
  id: 'savanna-dawn-dust-and-stripes',
  title: 'Dust and Stripes',
  bpm: 138,
  beatsPerBar: 4,
  key: 'G#',
  scale: 'dorian',
  swing: 0.33,
  shuffle: 0.67,
  space: { decay: 2.2, wet: 0.24, damping: 0.5 },
  stinger: 'balafon',
  instruments: {
    balafon: { kind: 'mallet', ratio: 4, index: 1.4, decay: 0.34, gain: 0.628, pan: -0.25, reverb: 0.25 },
    gyil: { kind: 'mallet', ratio: 3, index: 1.1, decay: 0.4, gain: 0.524, pan: 0.3, reverb: 0.25, layer: 0.3 },
    lute: { kind: 'guitar', decay: 0.35, cutoff: 3000, gain: 0.586, pan: 0.2, reverb: 0.2 },
    whistle: { kind: 'flute', index: 1.3, attack: 0.03, release: 0.12, gain: 0.461, pan: -0.1, reverb: 0.45, delay: 0.1, glide: 0.02 },
    drone: { kind: 'pad', wave: 'sawtooth', voices: 3, detune: 8, cutoff: 700, attack: 1, release: 2, gain: 0.251, reverb: 0.5 },
    haze: { kind: 'choir', attack: 1, release: 2.2, gain: 0.209, reverb: 0.75, layer: 0.6 },
    bass: { kind: 'bass', wave: 'triangle', cutoff: 480, envAmount: 1.6, decay: 0.16, gain: 0.775 },
    kick: { kind: 'kick', tone: 96, decay: 0.2, gain: 0.691 },
    low: { kind: 'tom', tone: 103.8, decay: 0.26, gain: 0.461, pan: -0.1, reverb: 0.25 },
    mid: { kind: 'tom', tone: 155.6, decay: 0.14, gain: 0.419, pan: 0.25, reverb: 0.25, layer: 0.25 },
    high: { kind: 'tom', tone: 207.7, decay: 0.08, gain: 0.377, pan: -0.3, reverb: 0.25, layer: 0.3 },
    bell: { kind: 'perc', gain: 0.293, pan: 0.35, reverb: 0.15 },
    shekere: { kind: 'shaker', tone: 5200, decay: 0.05, gain: 0.314, pan: -0.2 },
    clap: { kind: 'clap', gain: 0.293, reverb: 0.3, layer: 0.45 },
    dust: { kind: 'riser', gain: 0.314, reverb: 0.6 },
    burst: { kind: 'crash', tone: 5000, decay: 1, gain: 0.209, reverb: 0.5 },
  },
  sections: [
    {
      name: 'one head comes up',
      kind: 'intro',
      bars: 8,
      intensity: 0.26,
      chords: ['i'],
      parts: {
        bell: melody(BELL, { octave: 5, vel: 0.56, ramp: [0.7, 1] }),
        shekere: beat('.'.repeat(32) + 'x...x...x...x...'.repeat(6), { vel: 0.5 }),
        low: beat('.'.repeat(64) + 'x.......x.......'.repeat(2) + 'x.....x.x.....x.'.repeat(2), { vel: 0.62 }),
        drone: hold({ octave: 2, voicing: 'open', vel: 0.5, every: 4 }),
        lute: riff('.'.repeat(32) + GAPS.repeat(6), GAPS_DEGREES, { octave: 2, gate: 1, vel: 0.54 }),
        bass: melody('-:64 | 1:32 | 1:16 1:8 5:4 7:4', { octave: 1, gate: 0.9, vel: 0.6 }),
      },
    },
    {
      name: 'ears turn',
      kind: 'verse',
      bars: 16,
      intensity: 0.44,
      chords: TROT,
      parts: {
        bell: melody(BELL, { octave: 5, vel: 0.5 }),
        lute: riff(GAPS, GAPS_DEGREES, { octave: 2, gate: 1, vel: 0.52 }),
        balafon: melody('-:128 | ' + stripes(STRIPE_NOTES) + ' | ' + stripes(STRIPE_NOTES), { octave: 4, vel: 0.46 }),
        drone: hold({ octave: 2, voicing: 'open', vel: 0.38 }),
        bass: riff('x....x..x....x..', [1, 5, 8, 5], { octave: 1, gate: 0.8, vel: 0.66 }),
        kick: beat('x.......x.......', { vel: 0.8 }),
        low: beat('x.....x.x.....x.', { vel: 0.58 }),
        shekere: beat('x...x...x...x...', { vel: 0.52 }),
      },
    },
    {
      name: 'the first to run',
      kind: 'verse',
      bars: 16,
      intensity: 0.56,
      chords: TROT,
      parts: {
        whistle: melody(CALL, { octave: 4, gate: 0.9, vel: 0.6 }),
        balafon: melody(stripes(STRIPE_NOTES), { octave: 4, vel: 0.4 }),
        bell: melody(BELL, { octave: 5, vel: 0.5 }),
        lute: riff(GAPS, GAPS_DEGREES, { octave: 2, gate: 1, vel: 0.52 }),
        drone: hold({ octave: 2, voicing: 'open', vel: 0.38 }),
        bass: riff('x....x..x....x..', [1, 5, 8, 5], { octave: 1, gate: 0.8, vel: 0.68 }),
        kick: beat('x.......x.......', { vel: 0.82 }),
        low: beat('x.....x.x.....x.', { vel: 0.6 }),
        mid: beat(SIX, { vel: 0.5 }),
        high: beat('.............xx.', { vel: 0.5 }),
        shekere: beat('xoo.xoo.xoo.xoo.', { vel: 0.46 }),
      },
    },
    {
      name: 'the whole herd turns',
      kind: 'build',
      bars: 8,
      intensity: 0.7,
      chords: ['IV', 'IV', 'v', 'v', 'IV', 'IV', 'v', 'v'],
      parts: {
        whistle: melody("4':16 | 6':8 4':8 | 5':16 | 7':8 5':8 | 4':8 6':8 | 1'':16 | 7':8 2'':8 | 2'':16", { octave: 3, gate: 0.95, vel: 0.58, ramp: [0.85, 1] }),
        balafon: melody("1:1 5:1 1':2 1:1 5:1 1':2 1:1 5:1 1':2 1:1 5:1 1':2", { octave: 4, vel: 0.56, ramp: [0.8, 1] }),
        gyil: melody(six(CLIMB_SIX), { octave: 3, vel: 0.54, ramp: [0.8, 1] }),
        haze: hold({ octave: 3, voicing: 'open', vel: 0.44, every: 2 }),
        bell: melody(BELL, { octave: 5, vel: 0.54 }),
        lute: riff(GAPS, GAPS_DEGREES, { octave: 2, gate: 1, vel: 0.56 }),
        drone: hold({ octave: 2, voicing: 'spread', vel: 0.46 }),
        bass: riff('x.x.x.x.x.x.x.x.', [1, 1, 1, 1, 1, 1, 5, 1], { octave: 1, gate: 0.7, vel: 0.72, ramp: [0.9, 1] }),
        kick: beat('x...x...x...x...', { vel: 0.8, ramp: [0.8, 1] }),
        clap: beat('....x.......x...', { vel: 0.6, ramp: [0.5, 1] }),
        low: beat('x.....x.x.....x.', { vel: 0.6, ramp: [0.7, 1], fillLastBar: 'x.x.x.x.xxx.xxx.' }),
        mid: beat(SIX, { vel: 0.5, ramp: [0.6, 1], fillLastBar: 'x.x..x..xxx.xxx.' }),
        high: beat('.....xx......xx.', { vel: 0.5, ramp: [0.6, 1] }),
        shekere: beat('xxx.xxx.xxx.xxx.', { vel: 0.5, ramp: [0.6, 1] }),
        dust: once({ step: 64, dur: 64, vel: 0.7 }),
      },
    },
    {
      name: 'dust and stripes',
      kind: 'drop',
      bars: 16,
      intensity: 0.9,
      chords: GALLOP,
      parts: {
        burst: once({ dur: 4, vel: 0.6 }),
        balafon: melody(STAMP, { octave: 4, vel: 0.62 }),
        whistle: melody('-:128 | ' + STAMP, { octave: 4, gate: 0.85, vel: 0.52 }),
        gyil: melody(six(STAMP_SIX), { octave: 3, vel: 0.54 }),
        bell: melody(BELL, { octave: 5, vel: 0.56 }),
        lute: riff(GAPS, GAPS_DEGREES, { octave: 2, gate: 1, vel: 0.54 }),
        drone: hold({ octave: 2, voicing: 'spread', vel: 0.42 }),
        haze: hold({ octave: 3, voicing: 'open', vel: 0.4 }),
        bass: riff('x....x..x....x..', [1, 5, 8, 5], { octave: 1, gate: 0.8, vel: 0.72 }),
        kick: beat('x...x...x...x...', { vel: 0.78 }),
        low: beat('x.....x.x.....x.', { vel: 0.6 }),
        mid: beat(SIX, { vel: 0.56 }),
        high: beat('.....xx......xx.', { vel: 0.56 }),
        clap: beat('....x.......x...', { vel: 0.66 }),
        shekere: beat('xoo.xoo.xoo.xoo.', { vel: 0.58 }),
      },
    },
    {
      name: 'dust hanging in the light',
      kind: 'break',
      bars: 8,
      intensity: 0.24,
      chords: ['i', 'i', 'IV', 'IV', 'i', 'i', 'VII', 'VII'],
      parts: {
        whistle: melody("5:16 | 7:8 1':8 | 6:16 | 4':8 2':8 | 1':16 | 3':8 1':8 | 2':16 | 7:8 2':8", { octave: 4, gate: 0.95, vel: 0.5 }),
        bell: melody(BELL, { octave: 5, vel: 0.4 }),
        lute: riff('.x......x.......', [8, 5], { octave: 2, gate: 2, vel: 0.46 }),
        drone: hold({ octave: 2, voicing: 'open', vel: 0.44, every: 2 }),
        bass: riff('x...............', [1], { octave: 1, gate: 0.9, vel: 0.56 }),
        shekere: beat('..x...x...x...x.', { vel: 0.36 }),
      },
    },
    {
      name: 'at full stretch',
      kind: 'drop',
      bars: 16,
      intensity: 0.95,
      chords: GALLOP,
      parts: {
        burst: once({ dur: 4, vel: 0.6 }),
        balafon: melody(STAMP, { octave: 4, vel: 0.64 }),
        whistle: [melody(STAMP, { octave: 4, gate: 0.85, vel: 0.52, bars: 8 }), melody('-:128 | ' + ABOVE, { octave: 3, gate: 0.95, vel: 0.56 })],
        gyil: melody(six(STAMP_SIX), { octave: 3, vel: 0.56 }),
        bell: melody(BELL, { octave: 5, vel: 0.56 }),
        lute: riff(GAPS, GAPS_DEGREES, { octave: 2, gate: 1, vel: 0.56 }),
        drone: hold({ octave: 2, voicing: 'spread', vel: 0.42 }),
        haze: hold({ octave: 3, voicing: 'open', vel: 0.42 }),
        bass: riff('x....x..x....x..', [1, 5, 8, 5], { octave: 1, gate: 0.8, vel: 0.74 }),
        kick: beat('x...x...x...x...', { vel: 0.8 }),
        low: beat('x.....x.x.....x.', { vel: 0.62, fillLastBar: 'x.x.x.x.xxx.xxx.' }),
        mid: beat(SIX, { vel: 0.58 }),
        high: beat('.....xx......xx.', { vel: 0.58 }),
        clap: beat('....x.......x...', { vel: 0.68 }),
        shekere: beat('xxx.xxx.xxx.xxx.', { vel: 0.54 }),
      },
    },
    {
      name: 'slowing to a trot',
      kind: 'outro',
      bars: 8,
      intensity: 0.3,
      chords: TROT,
      parts: {
        balafon: melody(stripes(STRIPE_NOTES), { octave: 4, vel: 0.44, ramp: [1, 0.5] }),
        bell: melody(BELL, { octave: 5, vel: 0.46, ramp: [1, 0.7] }),
        lute: riff(GAPS, GAPS_DEGREES, { octave: 2, gate: 1, vel: 0.5 }),
        drone: hold({ octave: 2, voicing: 'open', vel: 0.4 }),
        bass: riff('x....x..x....x..', [1, 5, 8, 5], { octave: 1, gate: 0.8, vel: 0.62 }),
        kick: beat('x.......x.......', { vel: 0.74, ramp: [1, 0.6] }),
        low: beat('x.....x.x.....x.', { vel: 0.54, ramp: [1, 0.5] }),
        shekere: beat('xoo.xoo.xoo.xoo.', { vel: 0.44, ramp: [1, 0.4] }),
      },
    },
  ],
  loopFrom: 1,
});
