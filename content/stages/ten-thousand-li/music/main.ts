import { beat, composition, once } from '@game/sdk';
import { ANSWER, BELOW, BELOW_SUNLIT, CALL, CLIMB, CLIMB_CHORDS, SUNLIT, SUNLIT_CHORDS, WATCH, WATCH_CHORDS, broken, footed, held, line, rolled, silence, slower, sung, swept } from '../songs';

/**
 * "Ten Thousand Li": a night on the Great Wall, from the first watch to the sun. A drum counts the watch, a zither
 * keeps the torches burning, and a two-stringed fiddle has the tune, in the five notes of the old songs of the
 * frontier. When every tower is on fire the horns call from one to the next; at the end the same tune stands a tone
 * higher in the sun. Original composition for this game.
 */

const TUNE = line(WATCH);
const CHORDS = line(WATCH_CHORDS);
const UNDER = line(BELOW);
const SUN = line(SUNLIT);
const SUN_CHORDS = line(SUNLIT_CHORDS);
const UNDER_SUN = line(BELOW_SUNLIT);
const STEPS = line(CLIMB);
const STEPS_CHORDS = line(CLIMB_CHORDS);
/** The same with a last bar that leads a tone higher. */
const STEPS_UP = line([...CLIMB.slice(0, 7), 'A5:8 B5:8']);
const STEPS_UP_CHORDS = line([...CLIMB_CHORDS.slice(0, 7), 'Am7:8 Bm7:8']);
const TORCHES = '1.3.5.3.4.3.2.3.';
const BLAZE = '1.3452351.345243';
const MARCH = 'X..x..X...x.X...|X..x..X.x.x.X.x.';
const [WATCHED, IN_SUN, CLIMBED] = [['i7', 'III', 'VI', 'VII', 'i', 'iv7', 'v7', 'i'], ['VI', 'VII', 'III', 'iv7', 'III', 'iv', 'v7', 'i'], ['i', 'i', 'VII', 'III', 'VI', 'iv7', 'VII', 'v7']] as const;

export default composition({
  id: 'ten-thousand-li-main',
  title: 'Ten Thousand Li',
  bpm: 84,
  beatsPerBar: 4,
  key: 'D',
  scale: 'minor',
  swing: 0,
  space: { decay: 4.2, wet: 0.32, damping: 0.46 },
  stinger: 'bells',
  instruments: {
    erhu: { kind: 'lead', wave: 'sawtooth', voices: 1, cutoff: 2300, envAmount: 0.5, resonance: 1.7, attack: 0.07, release: 0.2, glide: 0.075, gain: 0.68, pan: -0.08, reverb: 0.42, delay: 0.08 },
    xiao: { kind: 'flute', attack: 0.08, release: 0.3, glide: 0.05, gain: 0.58, pan: 0.2, reverb: 0.55, delay: 0.1 },
    zither: { kind: 'guitar', decay: 1.6, cutoff: 3900, gain: 0.96, pan: 0.3, reverb: 0.36, delay: 0.08 },
    pipa: { kind: 'guitar', decay: 0.4, cutoff: 5200, gain: 0.83, pan: -0.32, reverb: 0.3 },
    horns: { kind: 'brass', attack: 0.06, release: 0.3, cutoff: 1500, gain: 0.4, pan: 0.12, reverb: 0.5 },
    strings: { kind: 'strings', attack: 0.28, release: 1.1, cutoff: 3000, gain: 0.4, reverb: 0.5 },
    voices: { kind: 'choir', attack: 0.16, release: 0.9, gain: 0.43, reverb: 0.6 },
    air: { kind: 'pad', wave: 'triangle', attack: 1.4, release: 2.6, cutoff: 1000, detune: 8, gain: 0.3, reverb: 0.6 },
    deep: { kind: 'sub', attack: 0.05, release: 0.5, gain: 0.3 },
    chimes: { kind: 'bell', ratio: 2.76, index: 1, decay: 2.6, gain: 0.31, pan: 0.36, reverb: 0.6 },
    gong: { kind: 'bell', ratio: 1.41, index: 2.6, decay: 6, gain: 0.25, pan: -0.1, reverb: 0.6 },
    drum: { kind: 'tom', tone: 54, decay: 0.75, gain: 0.74, reverb: 0.36 },
    small: { kind: 'tom', tone: 176, decay: 0.12, gain: 0.65, pan: 0.18, reverb: 0.28 },
    wood: { kind: 'perc', gain: 0.75, pan: -0.24, reverb: 0.3 },
    cymbal: { kind: 'crash', tone: 5000, decay: 1.1, gain: 0.32, pan: 0.1, reverb: 0.4 },
    rise: { kind: 'riser', gain: 0.16, reverb: 0.4 },
  },
  sections: [
    {
      name: 'the first watch',
      kind: 'intro',
      bars: 4,
      intensity: 0.18,
      chords: ['i', 'i', 'i', 'i'],
      parts: {
        drum: beat('X...............|................|X.......x.......|................', { vel: 0.7 }),
        air: held('Dm:64', { low: 50, vel: 0.42 }),
        deep: sung('D2:60 -:4', { vel: 0.5 }),
        xiao: sung(`${silence(18)} A4:4 C5:2 D5:12 | -:4 C5:2 A4:2 G4:2 A4:14 -:4`, { vel: 0.44 }),
        zither: swept('D3', 'D5', 5, { at: 52, each: 64, vel: 0.36 }),
      },
    },
    {
      name: 'torches',
      kind: 'verse',
      bars: 8,
      intensity: 0.36,
      chords: [...WATCHED],
      parts: {
        erhu: sung(TUNE, { vel: 0.6, gate: 0.97 }),
        zither: broken(CHORDS, TORCHES, { low: 50, vel: 0.42 }),
        air: held(CHORDS, { low: 53, vel: 0.36 }),
        deep: footed(CHORDS, '1...............', { low: 34, vel: 0.42, gate: 0.9 }),
        drum: beat('x...............|........o.......', { vel: 0.6 }),
      },
    },
    {
      name: 'the next tower',
      kind: 'verse',
      bars: 8,
      intensity: 0.52,
      chords: [...WATCHED],
      parts: {
        xiao: sung(TUNE, { vel: 0.56, up: 12, gate: 0.94 }),
        erhu: sung(UNDER, { vel: 0.46, gate: 0.98 }),
        horns: sung(`${CALL} | ${ANSWER}`, { vel: 0.4, gate: 0.92 }),
        zither: broken(CHORDS, TORCHES, { low: 50, vel: 0.46 }),
        strings: held(CHORDS, { low: 57, vel: 0.28 }),
        deep: footed(CHORDS, '1.......5.......', { low: 34, vel: 0.46, gate: 0.9 }),
        drum: beat('x.........x.....|x.....o...x.....', { vel: 0.66 }),
        wood: beat('....o.......o...|....o.......o.o.', { vel: 0.5 }),
      },
    },
    {
      name: 'something moves in the valley',
      kind: 'build',
      bars: 8,
      intensity: 0.7,
      chords: [...CLIMBED],
      parts: {
        pipa: rolled(STEPS, { vel: 0.5, ramp: [0.6, 1.15] }),
        strings: held(STEPS_CHORDS, { low: 57, vel: 0.36, ramp: [0.6, 1.2] }),
        horns: sung(STEPS, { vel: 0.44, gate: 0.9, ramp: [0.4, 1.15] }),
        deep: footed(STEPS_CHORDS, '1...1...1...1...', { low: 34, vel: 0.5, gate: 0.7 }),
        drum: beat('X...............|X...X...........|X...X...X.......|X...X...X...X...|X..X..X..X..X...|X..X..X.X..X..X.|X.X.X.X.X.X.X.X.|XxXxXxXxXXXXXXXX', { vel: 0.72, ramp: [0.7, 1.1] }),
        small: beat('................|................|........o.o.o.o.|........o.o.oooo|..o..o..o..o..oo|..o..o.o..o..o.o|.o.o.o.o.o.o.o.o|oooooooooooooooo', { vel: 0.66, ramp: [0.5, 1.15] }),
        rise: once({ step: 64, dur: 64, vel: 0.6 }),
      },
    },
    {
      name: 'fire on every tower',
      kind: 'drop',
      bars: 16,
      intensity: 0.9,
      chords: [...WATCHED, ...IN_SUN],
      parts: {
        erhu: sung(`${TUNE} | ${SUN}`, { vel: 0.72, gate: 0.96 }),
        strings: [sung(`${TUNE} | ${SUN}`, { vel: 0.44, up: 12, gate: 0.98 }), held(`${CHORDS} | ${SUN_CHORDS}`, { low: 57, vel: 0.3 })],
        voices: held(`${CHORDS} | ${SUN_CHORDS}`, { low: 60, vel: 0.36 }),
        horns: sung(`${UNDER} | ${UNDER_SUN}`, { vel: 0.5, gate: 0.94 }),
        zither: broken(`${CHORDS} | ${SUN_CHORDS}`, BLAZE, { low: 50, vel: 0.46 }),
        deep: footed(`${CHORDS} | ${SUN_CHORDS}`, '1.....1.5.....1.', { low: 34, vel: 0.62, gate: 0.8 }),
        drum: beat(MARCH, { vel: 0.94 }),
        small: beat('..o.x.o...o.x.oo', { vel: 0.7, fillLastBar: 'o.o.x.x.xxxxxxxx' }),
        cymbal: beat(`x...............|${'................|'.repeat(6)}................`, { vel: 0.7 }),
        gong: sung(`D2:16 ${silence(112)}`, { vel: 0.5 }),
      },
    },
    {
      // The first four bars of the tune, half as fast.
      name: 'the moon goes down',
      kind: 'break',
      bars: 8,
      intensity: 0.22,
      chords: ['i7', 'i7', 'III', 'III', 'VI', 'VI', 'VII', 'VII'],
      parts: {
        xiao: sung(slower(line(WATCH.slice(0, 4)), 2), { vel: 0.52, up: 12, gate: 0.98 }),
        air: held(slower(line(WATCH_CHORDS.slice(0, 4)), 2), { low: 53, vel: 0.44 }),
        voices: held(slower(line(WATCH_CHORDS.slice(0, 4)), 2), { low: 57, vel: 0.24 }),
        zither: swept('D3', 'D5', 6, { at: 26, each: 32, vel: 0.36 }),
        chimes: sung(`${silence(24)} A5:4 D6:4 | ${silence(32)}`, { vel: 0.36 }),
        drum: beat('x...............|................', { vel: 0.44 }),
      },
    },
    {
      name: 'the sky turns red',
      kind: 'build',
      bars: 8,
      intensity: 0.72,
      chords: [...CLIMBED],
      parts: {
        pipa: rolled(STEPS_UP, { vel: 0.52, ramp: [0.5, 1.15] }),
        erhu: sung(STEPS_UP, { vel: 0.5, gate: 0.96, ramp: [0.4, 1.2] }),
        strings: held(STEPS_UP_CHORDS, { low: 57, vel: 0.36, ramp: [0.5, 1.2] }),
        horns: sung(STEPS_UP, { vel: 0.44, gate: 0.9, ramp: [0.3, 1.15] }),
        zither: broken(STEPS_UP_CHORDS, TORCHES, { low: 50, vel: 0.42, ramp: [0.7, 1.15] }),
        deep: footed(STEPS_UP_CHORDS, '1...1...1...1...', { low: 34, vel: 0.52, gate: 0.7 }),
        drum: beat('X.......x.......|X.......x.......|X...x...X...x...|X...x...X...x...|X.x.X.x.X.x.X.x.|X.x.X.x.X.x.X.x.|XxXxXxXxXxXxXxXx|XXXXXXXXXXXXXXXX', { vel: 0.74, ramp: [0.6, 1.1] }),
        small: beat('........o.......|........o.......|..o...o...o...o.|..o...o...o...o.|.o.o.o.o.o.o.o.o|.o.o.o.o.o.o.o.o|oooooooooooooooo|xxxxxxxxxxxxxxxx', { vel: 0.7, ramp: [0.5, 1.15] }),
        rise: once({ step: 64, dur: 64, vel: 0.62 }),
      },
    },
    {
      name: 'the sun on the Wall',
      kind: 'drop',
      bars: 16,
      intensity: 0.98,
      up: 2,
      chords: [...IN_SUN, ...WATCHED],
      parts: {
        erhu: sung(`${SUN} | ${TUNE}`, { vel: 0.76, up: 2, gate: 0.96 }),
        xiao: sung(`${SUN} | ${TUNE}`, { vel: 0.5, up: 14, gate: 0.94 }),
        strings: [sung(`${SUN} | ${TUNE}`, { vel: 0.5, up: 14, gate: 0.98 }), held(`${SUN_CHORDS} | ${CHORDS}`, { low: 57, vel: 0.32, up: 2 })],
        voices: [sung(`${UNDER_SUN} | ${UNDER}`, { vel: 0.5, up: 14, gate: 0.98 }), held(`${SUN_CHORDS} | ${CHORDS}`, { low: 60, vel: 0.34, up: 2 })],
        horns: sung(`${UNDER_SUN} | ${UNDER}`, { vel: 0.56, up: 2, gate: 0.94 }),
        zither: broken(`${SUN_CHORDS} | ${CHORDS}`, BLAZE, { low: 50, vel: 0.5, up: 2 }),
        chimes: sung(`${SUN} | ${TUNE}`, { vel: 0.3, up: 14, gate: 1 }),
        deep: footed(`${SUN_CHORDS} | ${CHORDS}`, '1.....1.5.....1.', { low: 34, vel: 0.66, gate: 0.8, up: 2 }),
        drum: beat(MARCH, { vel: 1 }),
        small: beat('o.o.x.oo..o.x.oo', { vel: 0.76, fillLastBar: 'o.o.x.x.xxxxxxxx' }),
        cymbal: beat('x...............|................|................|................', { vel: 0.72 }),
        gong: sung(`E2:16 ${silence(112)}`, { vel: 0.52 }),
      },
    },
    {
      name: 'as far as one can see',
      kind: 'outro',
      bars: 8,
      intensity: 0.26,
      chords: [...WATCHED],
      parts: {
        xiao: sung(line([...WATCH.slice(0, 7), 'A4:2 G4:2 F4:2 G4:2 D4:8']), { vel: 0.5, gate: 0.96, ramp: [1, 0.55] }),
        zither: broken(CHORDS, '1...3...5...3...', { low: 50, vel: 0.4, ramp: [1, 0.5] }),
        air: held(CHORDS, { low: 53, vel: 0.38, ramp: [1, 0.6] }),
        horns: sung(`${silence(64)} | ${CALL} | ${ANSWER}`, { vel: 0.26, gate: 0.92, ramp: [1, 0.5] }),
        drum: beat('x...............|................', { vel: 0.5, ramp: [1, 0.5] }),
      },
    },
  ],
  loopFrom: 0,
});
