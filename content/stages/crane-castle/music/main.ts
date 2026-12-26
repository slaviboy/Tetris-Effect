import { beat, composition, once } from '@game/sdk';
import { BELOW, BELOW_BLOSSOM, BLOSSOM, BLOSSOM_CHORDS, CLIMB, CLIMB_CHORDS, DROPS, NIGHT, NIGHT_CHORDS, broken, footed, held, line, quickening, silence, slower, sung, swept } from '../songs';

/**
 * "Crane Castle": the last hours of a night in spring. A great drum is rolled in, a koto drips like water into a stone
 * basin, and a bamboo flute has the tune, in the five notes of the old koto music. Somebody climbs the wall; when the
 * sun finds the topmost roof the whole castle answers. Original composition for this game.
 */

const TUNE = line(NIGHT);
const CHORDS = line(NIGHT_CHORDS);
const UNDER = line(BELOW);
const SUN = line(BLOSSOM);
const SUN_CHORDS = line(BLOSSOM_CHORDS);
const UNDER_SUN = line(BELOW_BLOSSOM);
const UP = line(CLIMB);
const UP_CHORDS = line(CLIMB_CHORDS);
/** The same with a last bar that leads a tone higher. */
const UP_HIGHER = line([...CLIMB.slice(0, 7), 'A5:8 B5:8']);
const UP_HIGHER_CHORDS = line([...CLIMB_CHORDS.slice(0, 7), 'A7sus:8 B7:8']);
const KOTO = '5.4.3.2.1...2.3.';
const KOTO_FULL = '1.3452351.345243';
const TAIKO = 'X.....x.X..x....|X.....x.X.x.x.x.';
const [IN_THE_NIGHT, IN_THE_SUN, CLIMBED] = [['i', 'iv', 'II', 'III', 'iv', 'VI', 'II', 'i'], ['i', 'iv', 'III', 'III', 'II', 'VI', 'VI', 'i'], ['i', 'vii', 'iv', 'III', 'VI', 'iv', 'II', 'i']] as const;

export default composition({
  id: 'crane-castle-main',
  title: 'Crane Castle',
  bpm: 88,
  beatsPerBar: 4,
  key: 'D',
  scale: 'phrygian',
  swing: 0,
  space: { decay: 3.8, wet: 0.32, damping: 0.46 },
  stinger: 'koto',
  instruments: {
    shakuhachi: { kind: 'flute', attack: 0.07, release: 0.28, glide: 0.07, gain: 0.62, pan: -0.08, reverb: 0.5, delay: 0.1 },
    koto: { kind: 'guitar', decay: 1.5, cutoff: 4300, gain: 0.98, pan: 0.28, reverb: 0.34, delay: 0.08 },
    shamisen: { kind: 'guitar', decay: 0.32, cutoff: 5600, gain: 0.86, pan: -0.3, reverb: 0.24 },
    kokyu: { kind: 'lead', wave: 'sawtooth', voices: 1, cutoff: 2200, envAmount: 0.5, resonance: 1.6, attack: 0.08, release: 0.22, glide: 0.08, gain: 0.56, pan: 0.1, reverb: 0.44 },
    strings: { kind: 'strings', attack: 0.26, release: 1, cutoff: 3000, gain: 0.4, reverb: 0.48 },
    voices: { kind: 'choir', attack: 0.16, release: 0.9, gain: 0.43, reverb: 0.6 },
    horns: { kind: 'brass', attack: 0.07, release: 0.3, cutoff: 1400, gain: 0.36, pan: 0.1, reverb: 0.48 },
    air: { kind: 'pad', wave: 'triangle', attack: 1.4, release: 2.6, cutoff: 1000, detune: 8, gain: 0.3, reverb: 0.6 },
    deep: { kind: 'sub', attack: 0.05, release: 0.5, gain: 0.3 },
    chime: { kind: 'bell', ratio: 5.2, index: 0.5, decay: 1.9, gain: 0.26, pan: 0.4, reverb: 0.6, delay: 0.16 },
    bell: { kind: 'bell', ratio: 1.41, index: 2.4, decay: 7, gain: 0.25, pan: -0.12, reverb: 0.62 },
    taiko: { kind: 'tom', tone: 50, decay: 0.85, gain: 0.76, reverb: 0.36 },
    shime: { kind: 'tom', tone: 236, decay: 0.09, gain: 0.62, pan: 0.2, reverb: 0.24 },
    clappers: { kind: 'perc', gain: 0.74, pan: -0.24, reverb: 0.34 },
    cymbal: { kind: 'crash', tone: 5000, decay: 1.1, gain: 0.31, pan: 0.1, reverb: 0.4 },
    rise: { kind: 'riser', gain: 0.16, reverb: 0.4 },
  },
  sections: [
    {
      name: 'the drum tower',
      kind: 'intro',
      bars: 4,
      intensity: 0.18,
      chords: ['i', 'i', 'i', 'i'],
      parts: {
        taiko: quickening(15, 40, { vel: 0.74, shorter: 0.86 }),
        bell: sung(`${silence(48)} D3:16`, { vel: 0.5 }),
        air: held('D5:64', { low: 50, vel: 0.42 }),
        deep: sung('D2:60 -:4', { vel: 0.48 }),
        chime: sung(`${silence(44)} A6:4 -:8 D7:4 -:4`, { vel: 0.34 }),
        koto: swept('D5', 'D3', 6, { at: 40, each: 64, vel: 0.36 }),
      },
    },
    {
      name: 'moonlight on the walls',
      kind: 'verse',
      bars: 8,
      intensity: 0.36,
      chords: [...IN_THE_NIGHT],
      parts: {
        shakuhachi: sung(TUNE, { vel: 0.6, gate: 0.96 }),
        koto: broken(CHORDS, KOTO, { low: 50, vel: 0.44 }),
        air: held(CHORDS, { low: 53, vel: 0.34 }),
        deep: footed(CHORDS, '1...............', { low: 34, vel: 0.42, gate: 0.9 }),
        taiko: beat('x...............|........o.......', { vel: 0.6 }),
      },
    },
    {
      name: 'a shadow on the ridge',
      kind: 'verse',
      bars: 8,
      intensity: 0.54,
      chords: [...IN_THE_NIGHT],
      parts: {
        kokyu: sung(TUNE, { vel: 0.56, gate: 0.97 }),
        shakuhachi: sung(UNDER, { vel: 0.4, up: 12, gate: 0.97 }),
        shamisen: broken(CHORDS, '1.1213.11.1214.2', { low: 50, vel: 0.44 }),
        koto: sung(DROPS, { vel: 0.4 }),
        strings: held(CHORDS, { low: 57, vel: 0.26 }),
        deep: footed(CHORDS, '1.......5.......', { low: 34, vel: 0.48, gate: 0.8 }),
        taiko: beat('X.........x.....|x.....o...x.....', { vel: 0.7 }),
        clappers: beat('....o.......o...|....o.......o.o.', { vel: 0.5 }),
      },
    },
    {
      name: 'up the wall',
      kind: 'build',
      bars: 8,
      intensity: 0.7,
      chords: [...CLIMBED],
      parts: {
        shamisen: sung(UP, { vel: 0.56, gate: 0.8, ramp: [0.6, 1.15] }),
        koto: broken(UP_CHORDS, KOTO_FULL, { low: 50, vel: 0.42, ramp: [0.5, 1.1] }),
        strings: held(UP_CHORDS, { low: 57, vel: 0.36, ramp: [0.5, 1.2] }),
        horns: sung(UP, { vel: 0.4, gate: 0.9, ramp: [0.3, 1.2] }),
        deep: footed(UP_CHORDS, '1...1...1...1...', { low: 34, vel: 0.5, gate: 0.7 }),
        taiko: [beat('X.......x.......|X.......x.......|X...x...X...x...|X...x...X...x...|X.x.X.x.X.x.X.x.|X.x.X.x.X.x.X.x.|................|................', { vel: 0.72, ramp: [0.7, 1.05] }), quickening(22, 32, { at: 96, vel: 0.92, shorter: 0.9 })],
        shime: beat('................|................|..o...o...o...o.|..o...o...o...o.|..o.o.oo..o.o.oo|..o.o.oo..o.o.oo|oooooooooooooooo|xxxxxxxxxxxxxxxx', { vel: 0.66, ramp: [0.5, 1.12] }),
        rise: once({ step: 64, dur: 64, vel: 0.6 }),
      },
    },
    {
      name: 'the castle wakes',
      kind: 'drop',
      bars: 16,
      intensity: 0.88,
      chords: [...IN_THE_SUN, ...IN_THE_SUN],
      parts: {
        kokyu: sung(SUN, { vel: 0.66, gate: 0.97 }),
        shakuhachi: sung(SUN, { vel: 0.5, up: 12, gate: 0.94 }),
        voices: [sung(UNDER_SUN, { vel: 0.44, gate: 0.98 }), held(SUN_CHORDS, { low: 57, vel: 0.26 })],
        strings: held(SUN_CHORDS, { low: 57, vel: 0.36 }),
        horns: sung(UNDER_SUN, { vel: 0.38, gate: 0.94 }),
        koto: broken(SUN_CHORDS, KOTO_FULL, { low: 50, vel: 0.48 }),
        deep: footed(SUN_CHORDS, '1..1..1.1...5...', { low: 34, vel: 0.62, gate: 0.7 }),
        taiko: beat(TAIKO, { vel: 0.92 }),
        shime: beat('..o.o.x...o.o.xo', { vel: 0.62, fillLastBar: 'o.o.x.x.xxxxxxxx' }),
        clappers: beat('....x.......x...', { vel: 0.66 }),
        cymbal: beat('x...............|................|................|................', { vel: 0.7 }),
        bell: sung(`D3:16 ${silence(112)}`, { vel: 0.5 }),
      },
    },
    {
      name: 'petals on the moat',
      kind: 'break',
      bars: 8,
      intensity: 0.24,
      chords: [...IN_THE_NIGHT],
      parts: {
        koto: sung(slower(DROPS, 1), { vel: 0.46 }),
        shakuhachi: sung(TUNE, { vel: 0.48, gate: 0.97 }),
        chime: sung(`-:12 D7:4 ${silence(24)} A6:4 ${silence(20)}`, { vel: 0.3 }),
        air: held(CHORDS, { low: 53, vel: 0.4 }),
        deep: footed(CHORDS, '1...............', { low: 34, vel: 0.36, gate: 0.9 }),
      },
    },
    {
      name: 'the last roof',
      kind: 'build',
      bars: 8,
      intensity: 0.74,
      chords: [...CLIMBED],
      parts: {
        shamisen: sung(UP_HIGHER, { vel: 0.58, gate: 0.8, ramp: [0.5, 1.15] }),
        koto: broken(UP_HIGHER_CHORDS, KOTO_FULL, { low: 50, vel: 0.44, ramp: [0.4, 1.12] }),
        strings: held(UP_HIGHER_CHORDS, { low: 57, vel: 0.38, ramp: [0.4, 1.2] }),
        voices: held(UP_HIGHER_CHORDS, { low: 57, vel: 0.3, ramp: [0.2, 1.2] }),
        horns: sung(UP_HIGHER, { vel: 0.44, gate: 0.9, ramp: [0.3, 1.2] }),
        deep: footed(UP_HIGHER_CHORDS, '1...1...1...1...', { low: 34, vel: 0.52, gate: 0.7 }),
        taiko: [beat('X.......x.......|X.......x.......|X...x...X...x...|X...x...X...x...|X.x.X.x.X.x.X.x.|X.x.X.x.X.x.X.x.|................|................', { vel: 0.76, ramp: [0.7, 1.05] }), quickening(22, 32, { at: 96, vel: 0.96, shorter: 0.9 })],
        shime: beat('................|................|..o...o...o...o.|..o...o...o...o.|..o.o.oo..o.o.oo|..o.o.oo..o.o.oo|oooooooooooooooo|xxxxxxxxxxxxxxxx', { vel: 0.68, ramp: [0.5, 1.12] }),
        rise: once({ step: 64, dur: 64, vel: 0.62 }),
      },
    },
    {
      name: 'the sun on the keep',
      kind: 'drop',
      bars: 16,
      intensity: 0.97,
      up: 2,
      chords: [...IN_THE_SUN, ...IN_THE_SUN],
      parts: {
        kokyu: sung(SUN, { vel: 0.7, up: 2, gate: 0.97 }),
        shakuhachi: sung(SUN, { vel: 0.54, up: 14, gate: 0.94 }),
        voices: [sung(SUN, { vel: 0.5, up: 2, gate: 0.98 }), held(SUN_CHORDS, { low: 57, vel: 0.3, up: 2 })],
        strings: [sung(UNDER_SUN, { vel: 0.4, up: 2, gate: 0.98 }), held(SUN_CHORDS, { low: 57, vel: 0.36, up: 2 })],
        horns: [sung(UNDER_SUN, { vel: 0.42, up: 2, gate: 0.94 }), held(SUN_CHORDS, { low: 50, vel: 0.24, up: 2 })],
        koto: broken(SUN_CHORDS, KOTO_FULL, { low: 50, vel: 0.52, up: 2 }),
        shamisen: broken(SUN_CHORDS, '1.1213.11.1214.2', { low: 50, vel: 0.38, up: 2 }),
        deep: footed(SUN_CHORDS, '1..1..1.1..15...', { low: 34, vel: 0.68, gate: 0.7, up: 2 }),
        taiko: beat('X..x..x.X..xx...|X..x..x.X.xxx.x.', { vel: 1 }),
        shime: beat('o.o.x.oo..o.x.oo', { vel: 0.7, fillLastBar: 'o.o.x.x.xxxxxxxx' }),
        clappers: beat('....x.......x...', { vel: 0.74 }),
        cymbal: beat('x...............|................|x...............|................', { vel: 0.74 }),
        bell: sung(`E3:16 ${silence(112)}`, { vel: 0.52 }),
      },
    },
    {
      name: 'nobody was here',
      kind: 'outro',
      bars: 8,
      intensity: 0.24,
      chords: [...IN_THE_NIGHT],
      parts: {
        shakuhachi: sung(TUNE, { vel: 0.5, gate: 0.96, ramp: [1, 0.55] }),
        koto: broken(CHORDS, KOTO, { low: 50, vel: 0.42, ramp: [1, 0.5] }),
        air: held(CHORDS, { low: 53, vel: 0.36, ramp: [1, 0.6] }),
        chime: sung(`${silence(28)} A6:4 ${silence(28)} D7:4`, { vel: 0.3 }),
        taiko: beat('x...............|................|x.......o.......|................', { vel: 0.52 }),
      },
    },
  ],
  loopFrom: 0,
});
