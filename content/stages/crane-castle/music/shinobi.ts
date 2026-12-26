import { beat, composition, once } from '@game/sdk';
import { GATHER, GATHER_CHORDS, HIDING, LEAP, LEAP_CHORDS, TILES, TILES_CHORDS, broken, footed, held, line, quickening, silence, sung, swept } from '../songs';

/**
 * "Shinobi": a chase over the roofs of the castle. A shamisen runs along the ridge without a pause, drums run after it,
 * and the bamboo flute makes the leap. In the middle everybody holds their breath; then they come over the wall one by
 * one. Original composition for this game.
 */

const RUN = line(TILES);
const RUN_CHORDS = line(TILES_CHORDS);
const FLIGHT = line(LEAP);
const FLIGHT_CHORDS = line(LEAP_CHORDS);
const COMING = line(GATHER);
const COMING_CHORDS = line(GATHER_CHORDS);
/** The same with a last bar that leads a tone higher. */
const COMING_UP = line([...GATHER.slice(0, 7), 'A5:8 B5:8']);
const COMING_UP_CHORDS = line([...GATHER_CHORDS.slice(0, 7), 'A7sus:8 B7:8']);
const CHASE = 'X..xX.x.X..xX.xx';
const [RAN, LEAPT, GATHERED] = [['i', 'iv', 'vii', 'i'], ['i', 'iv', 'II', 'III', 'i', 'iv', 'vii', 'i'], ['i', 'vii', 'iv', 'iv', 'VI', 'II', 'iv', 'i']] as const;

export default composition({
  id: 'crane-castle-shinobi',
  title: 'Shinobi',
  bpm: 132,
  beatsPerBar: 4,
  key: 'D',
  scale: 'phrygian',
  swing: 0,
  space: { decay: 2.4, wet: 0.24, damping: 0.46 },
  stinger: 'koto',
  instruments: {
    shamisen: { kind: 'guitar', decay: 0.28, cutoff: 5600, gain: 0.8, pan: -0.24, reverb: 0.2 },
    koto: { kind: 'guitar', decay: 1.1, cutoff: 4200, gain: 0.76, pan: 0.3, reverb: 0.3 },
    shinobue: { kind: 'flute', attack: 0.035, release: 0.14, glide: 0.035, gain: 0.55, pan: 0.16, reverb: 0.38 },
    kokyu: { kind: 'lead', wave: 'sawtooth', voices: 1, cutoff: 2400, envAmount: 0.5, resonance: 1.6, attack: 0.05, release: 0.16, glide: 0.06, gain: 0.56, pan: -0.1, reverb: 0.34 },
    horns: { kind: 'brass', attack: 0.04, release: 0.22, cutoff: 1800, gain: 0.42, pan: 0.06, reverb: 0.4 },
    strings: { kind: 'strings', attack: 0.16, release: 0.7, cutoff: 3200, gain: 0.38, reverb: 0.4 },
    voices: { kind: 'choir', attack: 0.1, release: 0.6, gain: 0.42, reverb: 0.5 },
    air: { kind: 'pad', wave: 'triangle', attack: 1.2, release: 2, cutoff: 950, detune: 8, gain: 0.28, reverb: 0.56 },
    deep: { kind: 'bass', cutoff: 420, envAmount: 1.2, decay: 0.3, gain: 0.48, reverb: 0.08 },
    bell: { kind: 'bell', ratio: 1.41, index: 2.5, decay: 5, gain: 0.24, reverb: 0.56 },
    taiko: { kind: 'tom', tone: 52, decay: 0.6, gain: 0.74, reverb: 0.3 },
    shime: { kind: 'tom', tone: 242, decay: 0.08, gain: 0.62, pan: 0.18, reverb: 0.2 },
    clappers: { kind: 'perc', gain: 0.72, pan: -0.2, reverb: 0.26 },
    cymbal: { kind: 'crash', tone: 5400, decay: 0.8, gain: 0.32, pan: 0.12, reverb: 0.34 },
    rise: { kind: 'riser', gain: 0.16, reverb: 0.36 },
  },
  sections: [
    {
      name: 'clappers in the dark',
      kind: 'intro',
      bars: 8,
      intensity: 0.26,
      chords: [...RAN, ...RAN],
      parts: {
        clappers: quickening(26, 96, { vel: 0.78, shorter: 0.9 }),
        shamisen: sung(HIDING, { vel: 0.5, gate: 0.8 }),
        air: held('D5:128', { low: 50, vel: 0.36 }),
        taiko: beat('X...............|................|X...............|................|X.......X.......|................|X...X...X...X...|X.X.X.X.XXXXXXXX', { vel: 0.72 }),
      },
    },
    {
      name: 'along the ridge',
      kind: 'verse',
      bars: 8,
      intensity: 0.52,
      chords: [...RAN, ...RAN],
      parts: {
        shamisen: sung(RUN, { vel: 0.58, gate: 0.86 }),
        deep: footed(RUN_CHORDS, '1..1..1.1..1..5.', { low: 38, vel: 0.56, gate: 0.6 }),
        taiko: beat('X.....x...x.....', { vel: 0.72 }),
        clappers: beat('....x.......x...', { vel: 0.58 }),
        air: held(RUN_CHORDS, { low: 57, vel: 0.24 }),
      },
    },
    {
      name: 'another one behind',
      kind: 'verse',
      bars: 8,
      intensity: 0.66,
      chords: [...RAN, ...RAN],
      parts: {
        shamisen: sung(RUN, { vel: 0.6, gate: 0.86 }),
        kokyu: sung('-:8 D4:2 A4:6 | -:4 Bb4:2 A4:6 -:4 | -:8 C4:2 G4:6 | -:4 Eb4:2 D4:10', { vel: 0.5, gate: 0.94 }),
        koto: swept('D5', 'D3', 3, { at: 60, each: 64, vel: 0.4 }),
        strings: held(RUN_CHORDS, { low: 57, vel: 0.28 }),
        deep: footed(RUN_CHORDS, '1..1..1.1..1..5.', { low: 38, vel: 0.6, gate: 0.6 }),
        taiko: beat('X..x..x...x...x.', { vel: 0.8 }),
        shime: beat('..o.o.oo..o.o.oo', { vel: 0.6 }),
        clappers: beat('....x.......x...', { vel: 0.62 }),
      },
    },
    {
      name: 'over the wall, one by one',
      kind: 'build',
      bars: 8,
      intensity: 0.78,
      chords: [...GATHERED],
      parts: {
        shamisen: sung(RUN, { vel: 0.5, gate: 0.86, ramp: [0.7, 1.1] }),
        horns: sung(COMING, { vel: 0.52, gate: 0.8, ramp: [0.6, 1.2] }),
        strings: held(COMING_CHORDS, { low: 57, vel: 0.36, ramp: [0.5, 1.2] }),
        koto: sung(COMING, { vel: 0.5, up: 12, gate: 0.9 }),
        deep: footed(COMING_CHORDS, '1.......1.......', { low: 38, vel: 0.6, gate: 0.5 }),
        taiko: [beat('X.......x.......|X.......x.......|X...x...X...x...|X...x...X...x...|X.x.X.x.X.x.X.x.|X.x.X.x.X.x.X.x.|................|................', { vel: 0.84, ramp: [0.8, 1.05] }), quickening(24, 32, { at: 96, vel: 0.98, shorter: 0.91 })],
        shime: beat('..o...o...o...o.|..o...o...o...o.|..o.o.oo..o.o.oo|..o.o.oo..o.o.oo|oooooooooooooooo|oooooooooooooooo|xoxoxoxoxoxoxoxo|xxxxxxxxxxxxxxxx', { vel: 0.7, ramp: [0.6, 1.12] }),
        rise: once({ step: 64, dur: 64, vel: 0.64 }),
      },
    },
    {
      name: 'the leap',
      kind: 'drop',
      bars: 16,
      intensity: 0.92,
      chords: [...LEAPT, ...LEAPT],
      parts: {
        shinobue: sung(FLIGHT, { vel: 0.62, gate: 0.94 }),
        kokyu: sung(FLIGHT, { vel: 0.54, up: -12, gate: 0.96 }),
        voices: held(FLIGHT_CHORDS, { low: 57, vel: 0.32 }),
        strings: held(FLIGHT_CHORDS, { low: 57, vel: 0.32 }),
        horns: held(FLIGHT_CHORDS, { low: 50, vel: 0.26 }),
        shamisen: broken(FLIGHT_CHORDS, '1121131211211412', { low: 50, vel: 0.46 }),
        deep: footed(FLIGHT_CHORDS, '1..11..11..11.5.', { low: 38, vel: 0.7, gate: 0.6 }),
        taiko: beat(CHASE, { vel: 0.94 }),
        shime: beat('..o.o.oo..o.o.oo', { vel: 0.7, fillLastBar: 'o.o.x.x.xxxxxxxx' }),
        clappers: beat('....x.......x...', { vel: 0.74 }),
        cymbal: beat('x...............|................|x...............|................', { vel: 0.7 }),
        bell: sung(`D3:16 ${silence(112)}`, { vel: 0.5 }),
      },
    },
    {
      name: 'hold your breath',
      kind: 'break',
      bars: 8,
      intensity: 0.22,
      chords: [...RAN, ...RAN],
      parts: {
        shamisen: sung(HIDING, { vel: 0.48, gate: 0.8 }),
        shinobue: sung(`${silence(16)} A4:10 -:6 ${silence(16)} Bb4:6 A4:8 -:2`, { vel: 0.4, gate: 0.96 }),
        air: held('Dm:32 | Gm/D:32', { low: 53, vel: 0.4 }),
        clappers: beat('................|............o...|................|........o...o...', { vel: 0.44 }),
        taiko: beat('................|................|................|x.......x.......', { vel: 0.5 }),
      },
    },
    {
      name: 'all of them',
      kind: 'build',
      bars: 8,
      intensity: 0.8,
      chords: [...GATHERED],
      parts: {
        shamisen: sung(RUN, { vel: 0.54, gate: 0.86, ramp: [0.4, 1.15] }),
        horns: sung(COMING_UP, { vel: 0.54, gate: 0.8, ramp: [0.5, 1.2] }),
        strings: held(COMING_UP_CHORDS, { low: 57, vel: 0.38, ramp: [0.4, 1.2] }),
        voices: held(COMING_UP_CHORDS, { low: 57, vel: 0.3, ramp: [0.2, 1.2] }),
        koto: sung(COMING_UP, { vel: 0.5, up: 12, gate: 0.9 }),
        deep: footed(COMING_UP_CHORDS, '1.......1.......', { low: 38, vel: 0.62, gate: 0.5 }),
        taiko: [beat('X.......x.......|X.......x.......|X...x...X...x...|X...x...X...x...|X.x.X.x.X.x.X.x.|X.x.X.x.X.x.X.x.|................|................', { vel: 0.88, ramp: [0.7, 1.05] }), quickening(24, 32, { at: 96, vel: 1, shorter: 0.91 })],
        shime: beat('..o...o...o...o.|..o...o...o...o.|..o.o.oo..o.o.oo|..o.o.oo..o.o.oo|oooooooooooooooo|oooooooooooooooo|xoxoxoxoxoxoxoxo|xxxxxxxxxxxxxxxx', { vel: 0.72, ramp: [0.5, 1.15] }),
        rise: once({ step: 64, dur: 64, vel: 0.66 }),
      },
    },
    {
      name: 'before the moon',
      kind: 'drop',
      bars: 16,
      intensity: 0.98,
      up: 2,
      chords: [...LEAPT, ...LEAPT],
      parts: {
        shinobue: sung(FLIGHT, { vel: 0.66, up: 2, gate: 0.94 }),
        kokyu: sung(FLIGHT, { vel: 0.6, up: -10, gate: 0.96 }),
        horns: [sung(FLIGHT, { vel: 0.5, up: -10, gate: 0.9 }), held(FLIGHT_CHORDS, { low: 50, vel: 0.26, up: 2 })],
        voices: [sung(FLIGHT, { vel: 0.44, up: -10, gate: 0.96 }), held(FLIGHT_CHORDS, { low: 57, vel: 0.3, up: 2 })],
        strings: held(FLIGHT_CHORDS, { low: 57, vel: 0.36, up: 2 }),
        shamisen: broken(FLIGHT_CHORDS, '1121131211211412', { low: 50, vel: 0.52, up: 2 }),
        koto: broken(FLIGHT_CHORDS, '1.3452351.345243', { low: 50, vel: 0.44, up: 2 }),
        deep: footed(FLIGHT_CHORDS, '1..11..11..11.5.', { low: 38, vel: 0.74, gate: 0.6, up: 2 }),
        taiko: beat('X..xX.x.X..xX.xx|X..xX.x.X.xxX.xx', { vel: 1 }),
        shime: beat('o.o.x.ooo.o.x.oo', { vel: 0.78, fillLastBar: 'o.o.x.x.xxxxxxxx' }),
        clappers: beat('....x.......x...', { vel: 0.8 }),
        cymbal: beat('x...............|................|x...............|................', { vel: 0.74 }),
        bell: sung(`E3:16 ${silence(112)}`, { vel: 0.54 }),
      },
    },
    {
      name: 'a puff of smoke',
      kind: 'outro',
      bars: 8,
      intensity: 0.28,
      chords: [...RAN, ...RAN],
      parts: {
        shamisen: sung(RUN, { vel: 0.46, gate: 0.86, ramp: [1, 0.3] }),
        deep: footed(RUN_CHORDS, '1.......1.......', { low: 38, vel: 0.5, gate: 0.5, ramp: [1, 0.4] }),
        taiko: beat('X...............|................|X.......x.......|................', { vel: 0.6 }),
        air: held(RUN_CHORDS, { low: 57, vel: 0.3 }),
      },
    },
  ],
  loopFrom: 0,
});
