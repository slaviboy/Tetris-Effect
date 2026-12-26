import { beat, composition, once } from '@game/sdk';
import { ODEON_B, ODEON_BASS, ODEON_B_CHORDS, ODEON_B_UNDER, ODEON_B_UPBEAT, ODEON_CHORDS, ODEON_RIGHT, ODEON_SIGH, ODEON_UPBEAT, footed, held, line, silence, slower, strummed, sung } from '../songs';

/**
 * "Odeon" by Ernesto Nazareth, Rio de Janeiro, 1909: he called it a Brazilian tango. The notes are his, the setting is
 * this level's own. In the first part the bass has the tune, so here a guitar with seven strings plays it; in the
 * second it goes up to the flute.
 */

const LOW = line(ODEON_BASS);
const RIGHT = line(ODEON_RIGHT);
const CHORDS = line(ODEON_CHORDS);
const HIGH_UNDER = line(ODEON_B_UNDER);
const HIGH_CHORDS = line(ODEON_B_CHORDS);
/** The first part without the upbeat to its own beginning, when something else follows; and so the second. */
const GO_ON = [...ODEON_BASS.slice(0, 15), 'C#2:4 -:4'] as const;
const LAST = 'E4:2 E5:2 -:4';
const HIGH = line([...ODEON_B.slice(0, 15), LAST]);
/** The upbeat of the first part alone, at the end of sixteen bars. */
const PICK_UP = `${silence(125)} ${ODEON_UPBEAT}`;
/** What the right hand sings in the last four bars of the first part, as long as a bar of eight. */
const SIGH = `${silence(96)} | ${line(ODEON_SIGH)}`;
/** The two bars of a tamborim as in `TELECOTECO`, begun one beat later. */
const TAP = 'xx.x.x.xx.x.x.x.';

export default composition({
  id: 'open-arms-odeon',
  title: 'Odeon',
  bpm: 84,
  beatsPerBar: 2,
  key: 'C#',
  scale: 'minor',
  swing: 0,
  space: { decay: 2.6, wet: 0.26, damping: 0.48 },
  stinger: 'bells',
  instruments: {
    seven: { kind: 'guitar', decay: 1, cutoff: 2300, gain: 0.86, pan: -0.16, reverb: 0.22 },
    piano: { kind: 'epiano', ratio: 2, index: 0.9, decay: 1, gain: 0.5, pan: 0.16, reverb: 0.28 },
    cavaquinho: { kind: 'guitar', decay: 0.3, cutoff: 5200, gain: 0.45, pan: 0.36, reverb: 0.2 },
    flute: { kind: 'flute', gain: 0.65, pan: 0.1, reverb: 0.38 },
    clarinet: { kind: 'organ', voices: 1, cutoff: 1700, attack: 0.03, release: 0.12, gain: 0.37, pan: -0.28, reverb: 0.34 },
    trombone: { kind: 'brass', attack: 0.04, release: 0.16, cutoff: 1300, gain: 0.67, pan: -0.06, reverb: 0.3 },
    cornet: { kind: 'brass', attack: 0.025, release: 0.14, cutoff: 3000, gain: 0.54, pan: 0.08, reverb: 0.34 },
    voices: { kind: 'choir', attack: 0.12, release: 0.7, gain: 0.59, reverb: 0.6 },
    strings: { kind: 'strings', attack: 0.22, release: 0.9, cutoff: 3200, gain: 0.56, reverb: 0.5 },
    air: { kind: 'pad', wave: 'triangle', attack: 1.2, release: 2.2, cutoff: 1100, detune: 8, gain: 0.41, reverb: 0.6 },
    bells: { kind: 'bell', ratio: 3.5, index: 0.9, decay: 1.4, gain: 0.28, pan: 0.2, reverb: 0.5 },
    bass: { kind: 'bass', wave: 'triangle', cutoff: 480, envAmount: 1.1, decay: 0.3, gain: 0.63 },
    surdo: { kind: 'tom', tone: 60, decay: 0.46, gain: 0.76, reverb: 0.18 },
    kick: { kind: 'kick', tone: 104, decay: 0.2, gain: 0.54 },
    tamborim: { kind: 'perc', tone: 1500, decay: 0.07, gain: 0.35, pan: 0.32, reverb: 0.2 },
    pandeiro: { kind: 'shaker', tone: 7200, decay: 0.05, gain: 0.32, pan: -0.32 },
    caixa: { kind: 'snare', tone: 215, decay: 0.11, gain: 0.3, pan: 0.05, reverb: 0.28 },
    rise: { kind: 'riser', gain: 0.17, reverb: 0.36 },
    cymbal: { kind: 'crash', tone: 4800, decay: 1.8, gain: 0.22, reverb: 0.45 },
  },
  sections: [
    {
      name: 'the lights go down',
      kind: 'intro',
      bars: 4,
      intensity: 0.2,
      chords: ['iisus4', 'i', 'i', 'i'],
      parts: {
        piano: sung(line(ODEON_RIGHT.slice(12)), { vel: 0.5 }),
        air: held(line(ODEON_CHORDS.slice(12)), { low: 56, vel: 0.3 }),
        seven: sung(`${silence(24)} | C#2:4 -:1 ${ODEON_UPBEAT}`, { vel: 0.6 }),
      },
    },
    {
      name: 'the pianist of the cinema',
      kind: 'verse',
      bars: 16,
      intensity: 0.4,
      chords: ['i', 'i', 'iv', 'iv', 'iv', 'ii', 'Vsus4', 'i', 'i', 'i', 'iv', 'iv', 'ii', 'i', 'i', 'i'],
      parts: {
        seven: sung(LOW, { vel: 0.68, gate: 0.94 }),
        piano: sung(RIGHT, { vel: 0.48, gate: 0.72 }),
        pandeiro: beat('XooxXoox', { vel: 0.34 }),
        flute: sung(`${silence(56)} | ${line(ODEON_RIGHT.slice(7, 8)).replace('B#3+D#4', 'D#4')} | ${silence(64)}`, { vel: 0.4 }),
      },
    },
    {
      name: 'gingando',
      kind: 'verse',
      bars: 16,
      intensity: 0.56,
      chords: ['i', 'i', 'iv', 'iv', 'iv', 'ii', 'Vsus4', 'i', 'i', 'i', 'iv', 'iv', 'ii', 'i', 'i', 'i'],
      parts: {
        seven: sung(line(GO_ON), { vel: 0.7, gate: 0.94 }),
        trombone: sung(line(GO_ON), { vel: 0.44, gate: 0.8 }),
        piano: sung(RIGHT, { vel: 0.46, gate: 0.7 }),
        cavaquinho: strummed(CHORDS, 'x.xx.xx.x.x.xx.x', { low: 68, vel: 0.4, roll: 0.3, long: 0.8 }),
        flute: [sung(SIGH, { vel: 0.46, up: 12 }), sung(`${silence(125)} ${ODEON_B_UPBEAT}`, { vel: 0.52 })],
        kick: beat('x..xx..x', { vel: 0.46 }),
        surdo: beat('....X...', { vel: 0.56 }),
        pandeiro: beat('XooxXoox', { vel: 0.5 }),
        tamborim: beat(TAP, { vel: 0.4 }),
      },
    },
    {
      name: 'in the foyer',
      kind: 'build',
      bars: 16,
      intensity: 0.68,
      chords: ['VIIsus4', 'III', 'VIIsus4', 'VIIsus4', 'iv', 'III', 'VII7', 'III', 'VIIsus4', 'III', 'VIIsus4', 'VIIsus4', 'iv', 'III', 'VII7', 'III'],
      parts: {
        flute: sung(HIGH, { vel: 0.58, gate: 0.86 }),
        clarinet: sung(HIGH_UNDER, { vel: 0.44, gate: 0.8 }),
        seven: footed(HIGH_CHORDS, '1.5.1.5.', { low: 40, vel: 0.5, gate: 0.8 }),
        trombone: sung(PICK_UP, { vel: 0.7 }),
        cavaquinho: strummed(HIGH_CHORDS, 'x.xx.xx.x.x.xx.x', { low: 68, vel: 0.42, roll: 0.3, long: 0.8, ramp: [0.8, 1.15] }),
        strings: held(HIGH_CHORDS, { low: 57, vel: 0.3, ramp: [0.5, 1.2] }),
        bass: footed(HIGH_CHORDS, '1..15..1', { low: 28, vel: 0.5, gate: 0.8 }),
        kick: beat('x..xx..x', { vel: 0.56, ramp: [0.7, 1.1] }),
        surdo: beat('....X...', { vel: 0.64, ramp: [0.7, 1.15] }),
        pandeiro: beat('XooxXoox', { vel: 0.54, ramp: [0.7, 1.15] }),
        tamborim: beat(TAP, { vel: 0.46, ramp: [0.6, 1.2] }),
        caixa: beat(`${'........'.repeat(12)}o...o...|o...o.o.|o.o.o.o.|oooooxxx`, { vel: 0.7 }),
        rise: once({ step: 96, dur: 32, vel: 0.6 }),
      },
    },
    {
      name: 'they dance in the aisle',
      kind: 'drop',
      bars: 16,
      intensity: 0.9,
      chords: ['i', 'i', 'iv', 'iv', 'iv', 'ii', 'Vsus4', 'i', 'i', 'i', 'iv', 'iv', 'ii', 'i', 'i', 'i'],
      parts: {
        trombone: sung(LOW, { vel: 0.72, gate: 0.86 }),
        seven: sung(LOW, { vel: 0.68, gate: 0.94 }),
        piano: sung(RIGHT, { vel: 0.5, gate: 0.7 }),
        cornet: sung(RIGHT, { vel: 0.34, gate: 0.6 }),
        flute: sung(RIGHT, { vel: 0.3, up: 12, gate: 0.7 }),
        voices: held(CHORDS, { low: 56, vel: 0.36 }),
        cavaquinho: strummed(CHORDS, 'X.xx.Xx.X.x.xX.x', { low: 68, vel: 0.5, roll: 0.3, long: 0.8 }),
        bass: footed(CHORDS, '1..11..1', { low: 28, vel: 0.56, gate: 0.8 }),
        kick: beat('x..xx..x', { vel: 0.74 }),
        surdo: beat('o...X...', { vel: 0.86 }),
        pandeiro: beat('XooxXoox', { vel: 0.66 }),
        tamborim: beat(TAP, { vel: 0.68 }),
        caixa: beat('ooxoxoox', { vel: 0.56 }),
        cymbal: once({ vel: 0.6, dur: 8 }),
      },
    },
    {
      // His two themes at half their pace, and nobody else in the house.
      name: 'an empty house',
      kind: 'break',
      bars: 16,
      intensity: 0.22,
      chords: ['i', 'Vsus4', 'i', 'i', 'iv', 'i', 'iv', 'iv', 'ii', 'Vsus4', 'i', 'iv', 'i', 'Vsus4', 'i', 'i'],
      parts: {
        seven: sung(`${slower(line(ODEON_BASS.slice(0, 4)), 2)} | ${silence(64)}`, { vel: 0.54, gate: 0.96, up: 12 }),
        piano: sung(`${silence(64)} | ${slower(line(ODEON_RIGHT.slice(12)), 2)}`, { vel: 0.46 }),
        flute: sung(`${silence(64)} | ${slower(line(ODEON_SIGH), 2)}`, { vel: 0.42, up: 12 }),
        air: held(`${slower(line(ODEON_CHORDS.slice(0, 4)), 2)} | ${slower(line(ODEON_CHORDS.slice(12)), 2)}`, { low: 56, vel: 0.42 }),
      },
    },
    {
      name: 'one more reel',
      kind: 'build',
      bars: 8,
      intensity: 0.7,
      chords: ['i', 'i', 'iv', 'iv', 'ii', 'i', 'i', 'i'],
      parts: {
        seven: sung(line(GO_ON.slice(8)), { vel: 0.68, gate: 0.94 }),
        trombone: sung(line(GO_ON.slice(8)), { vel: 0.5, gate: 0.84, ramp: [0.6, 1.2] }),
        piano: sung(line(ODEON_RIGHT.slice(8)), { vel: 0.48, gate: 0.7 }),
        strings: held(line(ODEON_CHORDS.slice(8)), { low: 56, vel: 0.34, ramp: [0.5, 1.2] }),
        cavaquinho: strummed(line(ODEON_CHORDS.slice(8)), 'x.xx.xx.x.x.xx.x', { low: 68, vel: 0.44, roll: 0.3, long: 0.8, ramp: [0.6, 1.2] }),
        kick: beat('x..xx..x', { vel: 0.62, ramp: [0.6, 1.15] }),
        surdo: beat('....X...|....X...|....X...|....X...|X...X...|X...X...|X.X.X.X.|XXXXX...', { vel: 0.74 }),
        tamborim: beat(TAP, { vel: 0.56, ramp: [0.5, 1.2] }),
        pandeiro: beat('XooxXoox', { vel: 0.58, ramp: [0.6, 1.15] }),
        caixa: beat(`${'........'.repeat(4)}o...o...|o.o.o.o.|oooooooo|xxxxx...`, { vel: 0.72 }),
        flute: sung(`${silence(61)} C#5:2 B4:1`, { vel: 0.6, up: 14 }),
        rise: once({ dur: 60, vel: 0.62 }),
      },
    },
    {
      name: 'the whole Avenida',
      kind: 'drop',
      bars: 16,
      intensity: 0.98,
      up: 2,
      chords: ['VIIsus4', 'III', 'VIIsus4', 'VIIsus4', 'iv', 'III', 'VII7', 'III', 'VIIsus4', 'III', 'VIIsus4', 'VIIsus4', 'iv', 'III', 'VII7', 'III'],
      parts: {
        cornet: sung(HIGH, { vel: 0.68, up: 2, gate: 0.82 }),
        flute: sung(HIGH, { vel: 0.46, up: 14, gate: 0.84 }),
        voices: [sung(HIGH, { vel: 0.5, up: 2, gate: 0.9 }), held(HIGH_CHORDS, { low: 56, vel: 0.26, up: 2 })],
        clarinet: sung(HIGH_UNDER, { vel: 0.5, up: 2, gate: 0.8 }),
        strings: held(HIGH_CHORDS, { low: 64, vel: 0.36, up: 2 }),
        piano: strummed(HIGH_CHORDS, '..x...x.', { low: 60, vel: 0.46, roll: 0, long: 1.2, up: 2 }),
        seven: [footed(HIGH_CHORDS, '1.5.8.5.', { low: 40, vel: 0.56, gate: 0.8, up: 2 }), sung(PICK_UP, { vel: 0.6 })],
        trombone: footed(HIGH_CHORDS, '1...5...', { low: 40, vel: 0.52, gate: 0.6, up: 2 }),
        cavaquinho: strummed(HIGH_CHORDS, 'X.xx.Xx.X.x.xX.x', { low: 68, vel: 0.54, roll: 0.3, long: 0.8, up: 2 }),
        bass: footed(HIGH_CHORDS, '1..15..1', { low: 28, vel: 0.66, gate: 0.8, up: 2 }),
        kick: beat('x..xx..x', { vel: 0.8 }),
        surdo: beat('o...X...', { vel: 0.94 }),
        pandeiro: beat('XooxXoox', { vel: 0.72 }),
        tamborim: beat(TAP, { vel: 0.76 }),
        caixa: beat('ooxoxoox', { vel: 0.64, fillLastBar: 'xoxoxxxx' }),
        cymbal: beat('x.......'.padEnd(64, '.'), { vel: 0.64 }),
        bells: sung(`${silence(112)} | -:1 B5:2 A#5:1 A5:1 G#5:2 F#5:1 | ${LAST}`, { vel: 0.44, up: 2 }),
      },
    },
    {
      name: 'the end, in white letters',
      kind: 'outro',
      bars: 8,
      intensity: 0.24,
      chords: ['i', 'i', 'iv', 'iv', 'ii', 'i', 'i', 'i'],
      parts: {
        seven: sung(line(GO_ON.slice(8)), { vel: 0.56, gate: 0.94, ramp: [1, 0.7] }),
        piano: sung(line(ODEON_RIGHT.slice(8)), { vel: 0.44, gate: 0.76, ramp: [1, 0.7] }),
        air: held(line(ODEON_CHORDS.slice(8)), { low: 56, vel: 0.3 }),
        pandeiro: beat('XooxXoox', { vel: 0.32, ramp: [1, 0.2] }),
      },
    },
  ],
  loopFrom: 0,
});
