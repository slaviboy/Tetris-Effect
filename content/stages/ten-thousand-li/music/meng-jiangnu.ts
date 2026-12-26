import { beat, composition, once } from '@game/sdk';
import { MENG, MENG_CHORDS, MENG_OVER, NORTH, NORTH_CHORDS, SNOW, broken, footed, held, line, rolled, silence, sung, swept } from '../songs';

/**
 * "Meng Jiangnü", the old song about the woman who walked north through the snow to bring her husband warm clothes,
 * and found that he had died building the Wall. She wept, and the Wall fell down. The tune is the one that is sung in
 * Wuxi; harmony, second voice and the way north are this level's own.
 */

const SONG = line(MENG);
const CHORDS = line(MENG_CHORDS);
const OVER = line(MENG_OVER);
const WALK = line(NORTH);
const WALK_CHORDS = line(NORTH_CHORDS);
/** The same with a last bar that leads a tone higher. */
const WALK_UP = line([...NORTH.slice(0, 7), 'G5:8 A5:8']);
const WALK_UP_CHORDS = line([...NORTH_CHORDS.slice(0, 7), 'C:8 D:8']);
const STRINGS = '1...3...5...3.2.';
const FULL = '1.3.5.3.2.4.3.2.';
const SUNG = ['I', 'V', 'I', 'V', 'I', 'vi', 'ii7', 'V'] as const;
const WALKED = ['I', 'vi7', 'I', 'V', 'vi7', 'I', 'IV', 'V'] as const;
/** The five notes of the song. */
const FIVE = ['F', 'G', 'A', 'C', 'D'];

export default composition({
  id: 'ten-thousand-li-meng-jiangnu',
  title: 'Meng Jiangnü',
  bpm: 68,
  beatsPerBar: 4,
  key: 'F',
  scale: 'major',
  swing: 0,
  space: { decay: 4.6, wet: 0.34, damping: 0.5 },
  stinger: 'bells',
  instruments: {
    erhu: { kind: 'lead', wave: 'sawtooth', voices: 1, cutoff: 2100, envAmount: 0.5, resonance: 1.6, attack: 0.09, release: 0.24, glide: 0.09, gain: 0.68, pan: -0.06, reverb: 0.46, delay: 0.08 },
    xiao: { kind: 'flute', attack: 0.09, release: 0.34, glide: 0.06, gain: 0.58, pan: 0.2, reverb: 0.56, delay: 0.1 },
    zither: { kind: 'guitar', decay: 1.8, cutoff: 3600, gain: 0.98, pan: 0.28, reverb: 0.4 },
    pipa: { kind: 'guitar', decay: 0.42, cutoff: 5000, gain: 0.86, pan: -0.3, reverb: 0.34 },
    strings: { kind: 'strings', attack: 0.36, release: 1.3, cutoff: 2700, gain: 0.4, reverb: 0.5 },
    voices: { kind: 'choir', attack: 0.16, release: 1, gain: 0.45, reverb: 0.62 },
    horns: { kind: 'brass', attack: 0.09, release: 0.4, cutoff: 1200, gain: 0.32, pan: 0.1, reverb: 0.5 },
    air: { kind: 'pad', wave: 'triangle', attack: 1.6, release: 2.8, cutoff: 1050, detune: 8, gain: 0.28, reverb: 0.62 },
    deep: { kind: 'sub', attack: 0.06, release: 0.6, gain: 0.29 },
    snow: { kind: 'bell', ratio: 3.98, index: 0.7, decay: 2.2, gain: 0.32, pan: 0.34, reverb: 0.62, delay: 0.22 },
    gong: { kind: 'bell', ratio: 1.41, index: 2.4, decay: 6, gain: 0.22, reverb: 0.6 },
    drum: { kind: 'tom', tone: 56, decay: 0.7, gain: 0.75, reverb: 0.36 },
    wood: { kind: 'perc', gain: 0.83, pan: -0.24, reverb: 0.32 },
    cymbal: { kind: 'crash', tone: 4800, decay: 1.6, gain: 0.31, pan: 0.1, reverb: 0.5 },
    rise: { kind: 'riser', gain: 0.15, reverb: 0.44 },
  },
  sections: [
    {
      name: 'snow',
      kind: 'intro',
      bars: 4,
      intensity: 0.16,
      chords: ['I', 'I', 'vi', 'I'],
      parts: {
        snow: sung(SNOW, { vel: 0.42 }),
        air: held('F:32 | Dm:16 | F:16', { low: 53, vel: 0.42 }),
        deep: sung('F2:30 -:2 D2:15 -:1 F2:15 -:1', { vel: 0.42 }),
        zither: swept('C3', 'C5', 6, { at: 56, each: 64, vel: 0.34, five: FIVE }),
      },
    },
    {
      name: 'the song',
      kind: 'verse',
      bars: 8,
      intensity: 0.32,
      chords: [...SUNG],
      parts: {
        erhu: sung(SONG, { vel: 0.62, gate: 0.98 }),
        zither: broken(CHORDS, STRINGS, { low: 48, vel: 0.44 }),
        air: held(CHORDS, { low: 53, vel: 0.32 }),
        deep: footed(CHORDS, '1...............', { low: 34, vel: 0.4, gate: 0.9 }),
      },
    },
    {
      name: 'warm clothes',
      kind: 'verse',
      bars: 8,
      intensity: 0.48,
      chords: [...SUNG],
      parts: {
        xiao: sung(SONG, { vel: 0.56, up: 12, gate: 0.96 }),
        erhu: sung(OVER, { vel: 0.4, up: -12, gate: 0.98 }),
        zither: broken(CHORDS, FULL, { low: 48, vel: 0.42 }),
        strings: held(CHORDS, { low: 53, vel: 0.32 }),
        snow: sung(SNOW, { vel: 0.26 }),
        deep: footed(CHORDS, '1.......5.......', { low: 34, vel: 0.44, gate: 0.9 }),
        drum: beat('x...............|x.......o.......', { vel: 0.56 }),
        wood: beat('........o.......', { vel: 0.44 }),
      },
    },
    {
      name: 'the way north',
      kind: 'build',
      bars: 8,
      intensity: 0.66,
      chords: [...WALKED],
      parts: {
        erhu: sung(WALK, { vel: 0.58, gate: 0.97, ramp: [0.7, 1.15] }),
        pipa: rolled(WALK, { vel: 0.4, ramp: [0.4, 1.15] }),
        strings: held(WALK_CHORDS, { low: 53, vel: 0.38, ramp: [0.6, 1.2] }),
        horns: held(WALK_CHORDS, { low: 48, vel: 0.3, ramp: [0.3, 1.2] }),
        zither: broken(WALK_CHORDS, FULL, { low: 48, vel: 0.42 }),
        deep: footed(WALK_CHORDS, '1...5...1...5...', { low: 34, vel: 0.5, gate: 0.7 }),
        drum: beat('x.......x.......|x.......x.......|x.......x.......|x...o...x...o...|x...x...x...x...|x...x...x...x...|x.x.x.x.x.x.x.x.|X.x.X.x.XXXXXXXX', { vel: 0.72, ramp: [0.7, 1.12] }),
        rise: once({ step: 64, dur: 64, vel: 0.56 }),
      },
    },
    {
      name: 'the Wall falls',
      kind: 'drop',
      bars: 16,
      intensity: 0.88,
      chords: [...SUNG, ...SUNG],
      parts: {
        voices: [sung(SONG, { vel: 0.7, gate: 0.98 }), held(CHORDS, { low: 53, vel: 0.3 })],
        erhu: sung(SONG, { vel: 0.72, up: 12, gate: 0.98 }),
        strings: [sung(OVER, { vel: 0.46, gate: 0.99 }), held(CHORDS, { low: 53, vel: 0.34 })],
        horns: held(CHORDS, { low: 48, vel: 0.34 }),
        zither: broken(CHORDS, '1.3452351.345243', { low: 48, vel: 0.44 }),
        deep: footed(CHORDS, '1.....1.5.......', { low: 34, vel: 0.62, gate: 0.85 }),
        drum: beat('X.......X...x...|X.......X...x.x.', { vel: 0.96 }),
        wood: beat('....x.......x...', { vel: 0.5 }),
        cymbal: beat('x...............|................|................|................', { vel: 0.72 }),
        gong: sung(`F2:16 ${silence(112)}`, { vel: 0.5 }),
      },
    },
    {
      name: 'nothing but snow',
      kind: 'break',
      bars: 8,
      intensity: 0.2,
      chords: [...SUNG],
      parts: {
        xiao: sung(SONG, { vel: 0.5, gate: 0.97 }),
        snow: sung(SNOW, { vel: 0.4 }),
        air: held(CHORDS, { low: 53, vel: 0.4 }),
        voices: held(CHORDS, { low: 57, vel: 0.2 }),
        zither: swept('C3', 'C5', 7, { at: 25, each: 32, vel: 0.32, five: FIVE }),
      },
    },
    {
      name: 'she is sung about',
      kind: 'build',
      bars: 8,
      intensity: 0.7,
      chords: [...WALKED],
      parts: {
        xiao: sung(WALK_UP, { vel: 0.5, up: 12, gate: 0.96, ramp: [0.6, 1.15] }),
        erhu: sung(WALK_UP, { vel: 0.6, gate: 0.97, ramp: [0.6, 1.2] }),
        pipa: rolled(WALK_UP, { vel: 0.42, ramp: [0.4, 1.15] }),
        strings: held(WALK_UP_CHORDS, { low: 53, vel: 0.4, ramp: [0.5, 1.2] }),
        voices: held(WALK_UP_CHORDS, { low: 57, vel: 0.3, ramp: [0.3, 1.2] }),
        zither: broken(WALK_UP_CHORDS, FULL, { low: 48, vel: 0.44 }),
        deep: footed(WALK_UP_CHORDS, '1...5...1...5...', { low: 34, vel: 0.52, gate: 0.7 }),
        drum: beat('x.......x.......|x.......x.......|x...o...x...o...|x...o...x...o...|x...x...x...x...|x...x...x...x...|x.x.x.x.x.x.x.x.|X.x.X.x.XXXXXXXX', { vel: 0.76, ramp: [0.7, 1.12] }),
        rise: once({ step: 64, dur: 64, vel: 0.58 }),
      },
    },
    {
      name: 'to this day',
      kind: 'drop',
      bars: 16,
      intensity: 0.96,
      up: 2,
      chords: [...SUNG, ...SUNG],
      parts: {
        voices: [sung(SONG, { vel: 0.76, up: 14, gate: 0.98 }), held(CHORDS, { low: 53, vel: 0.32, up: 2 })],
        erhu: sung(SONG, { vel: 0.76, up: 14, gate: 0.98 }),
        xiao: sung(OVER, { vel: 0.52, up: 14, gate: 0.97 }),
        strings: [sung(OVER, { vel: 0.52, up: 2, gate: 0.99 }), held(CHORDS, { low: 53, vel: 0.36, up: 2 })],
        horns: [held(CHORDS, { low: 48, vel: 0.36, up: 2 }), sung(SONG, { vel: 0.4, up: 2, gate: 0.94 })],
        zither: broken(CHORDS, '1.3452351.345243', { low: 48, vel: 0.48, up: 2 }),
        snow: sung(SONG, { vel: 0.28, up: 26 }),
        deep: footed(CHORDS, '1.....1.5.....5.', { low: 34, vel: 0.68, gate: 0.85, up: 2 }),
        drum: beat('X.....x.X...x...|X.....x.X...x.x.', { vel: 1 }),
        wood: beat('....x.......x.o.', { vel: 0.56 }),
        cymbal: beat('x...............|................|................|................', { vel: 0.76 }),
        gong: sung(`G2:16 ${silence(112)}`, { vel: 0.52 }),
      },
    },
    {
      name: 'snow again',
      kind: 'outro',
      bars: 8,
      intensity: 0.22,
      chords: ['I', 'V', 'I', 'V', 'I', 'vi', 'ii7', 'I'],
      parts: {
        erhu: sung(line([...MENG.slice(0, 7), 'G4:3 F4:1 D4:2 F4:2 C4:8']), { vel: 0.5, gate: 0.98, ramp: [1, 0.55] }),
        zither: broken(line([...MENG_CHORDS.slice(0, 7), 'Bb:8 F/C:8']), STRINGS, { low: 48, vel: 0.4, ramp: [1, 0.5] }),
        air: held(line([...MENG_CHORDS.slice(0, 7), 'Bb:8 F/C:8']), { low: 53, vel: 0.36, ramp: [1, 0.6] }),
        snow: sung(SNOW, { vel: 0.32, ramp: [1, 0.6] }),
      },
    },
  ],
  loopFrom: 0,
});
