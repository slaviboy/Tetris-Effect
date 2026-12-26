import { beat, composition, once } from '@game/sdk';
import { WINGS, WINGS_CHORDS, WINGS_OVER, WINGS_UPBEAT, WINGS_VAMP, footed, held, line, silence, slower, strummed, sung } from '../songs';

/**
 * "Ó Abre Alas", the first song that was ever written for the carnival: Chiquinha Gonzaga, Rio de Janeiro, 1899. Tune
 * and harmony as her archive has them, the setting is this level's own. A cordon forms in a side street, one flute and
 * a guitar; the drum joins; by the square it is a whole band, and everybody has to open the way.
 */

const SONG = line(WINGS);
const CHORDS = line(WINGS_CHORDS);
const OVER = line(WINGS_OVER);
/** The three notes of "ó abre" on every step up, over a bass that waits. */
const PUSH = `-:2 G4:2 G4:2 F4:2 E4:8 | -:2 Bb4:2 Bb4:2 Ab4:2 G4:8 | -:2 C5:2 C5:2 Bb4:2 Ab4:8 | -:2 Eb5:2 Eb5:2 Db5:2 C5:8 | -:2 F5:2 F5:2 Eb5:2 Db5:8 | -:2 F5:2 F5:2 Eb5:2 Db5:8 | -:2 E5:2 E5:2 F5:2 G5:8 | Bb4:4 G4:4 E4:2 ${WINGS_UPBEAT}`;
const PUSH_CHORDS = 'C7:16 | C7:16 | Fm:16 | F7:16 | Bbm:16 | Bbm/Db:16 | C7:16 | C7:16';
/** The same with a last bar that leads a tone higher. */
const PUSH_UP = PUSH.replace(`E4:2 ${WINGS_UPBEAT}`, 'F#4:2 Bb4:2 Bb4:2 A4:2');
const PUSH_UP_CHORDS = PUSH_CHORDS.replace(/C7:16$/, 'C7:8 D7:8');
const OOM = '1...5...1...5...';
const PAH = '..x...x...x...x.';

export default composition({
  id: 'open-arms-abre-alas',
  title: 'Ó Abre Alas',
  bpm: 120,
  beatsPerBar: 4,
  key: 'F',
  scale: 'harmonicMinor',
  swing: 0,
  space: { decay: 2.4, wet: 0.24, damping: 0.5 },
  stinger: 'bells',
  instruments: {
    flute: { kind: 'flute', gain: 0.73, pan: 0.18, reverb: 0.36 },
    guitar: { kind: 'guitar', decay: 0.6, cutoff: 3000, gain: 0.71, pan: -0.24, reverb: 0.22 },
    cavaquinho: { kind: 'guitar', decay: 0.3, cutoff: 5200, gain: 0.5, pan: 0.36, reverb: 0.2 },
    cornet: { kind: 'brass', attack: 0.025, release: 0.14, cutoff: 3300, gain: 0.65, pan: 0.05, reverb: 0.34 },
    horns: { kind: 'brass', attack: 0.04, release: 0.2, cutoff: 1500, gain: 0.52, pan: -0.16, reverb: 0.36 },
    tuba: { kind: 'brass', attack: 0.03, release: 0.18, cutoff: 700, gain: 0.9, pan: -0.06, reverb: 0.24 },
    voices: { kind: 'choir', attack: 0.06, release: 0.5, gain: 0.76, reverb: 0.5 },
    strings: { kind: 'strings', attack: 0.3, release: 1.1, cutoff: 3000, gain: 0.64, reverb: 0.5 },
    air: { kind: 'pad', wave: 'triangle', attack: 1.2, release: 2.2, cutoff: 1100, detune: 8, gain: 0.47, reverb: 0.6 },
    bells: { kind: 'bell', ratio: 3.98, index: 0.8, decay: 1.3, gain: 0.33, pan: 0.22, reverb: 0.45 },
    bumbo: { kind: 'tom', tone: 58, decay: 0.42, gain: 0.94, reverb: 0.2 },
    caixa: { kind: 'snare', tone: 215, decay: 0.12, gain: 0.4, pan: 0.08, reverb: 0.28 },
    pandeiro: { kind: 'shaker', tone: 7200, decay: 0.06, gain: 0.35, pan: -0.32 },
    cymbal: { kind: 'crash', tone: 4800, decay: 1.4, gain: 0.24, pan: 0.1, reverb: 0.4 },
    rise: { kind: 'riser', gain: 0.19, reverb: 0.36 },
  },
  sections: [
    {
      name: 'a side street in Andaraí',
      kind: 'intro',
      bars: 4,
      intensity: 0.22,
      chords: ['i', 'i', 'i', 'V7'],
      parts: {
        guitar: sung(WINGS_VAMP, { vel: 0.52, gate: 1 }),
        tuba: sung('F2:4 C3:4 G2:4 C2:4', { vel: 0.4, gate: 0.6 }),
        pandeiro: beat('x..xx.x.x..xx.x.', { vel: 0.4 }),
        flute: sung(`${silence(58)} ${WINGS_UPBEAT}`, { vel: 0.52, up: 12 }),
      },
    },
    {
      name: 'the cordon forms',
      kind: 'verse',
      bars: 8,
      intensity: 0.4,
      chords: ['i', 'i', 'i', 'i', 'iv', 'i', 'V7', 'i'],
      parts: {
        flute: sung(SONG, { vel: 0.58, up: 12, gate: 0.86 }),
        guitar: strummed(CHORDS, PAH, { low: 56, vel: 0.52, long: 1.2 }),
        cavaquinho: strummed(CHORDS, '..xxx.x...xxx.x.', { low: 67, vel: 0.36, roll: 0.3, long: 0.7 }),
        tuba: footed(CHORDS, OOM, { low: 36, vel: 0.48, gate: 0.5 }),
        pandeiro: beat('x..xx.x.x..xx.x.', { vel: 0.52 }),
        bumbo: beat('x.......x.......', { vel: 0.46 }),
      },
    },
    {
      name: 'down to the square',
      kind: 'verse',
      bars: 8,
      intensity: 0.56,
      chords: ['i', 'i', 'i', 'i', 'iv', 'i', 'V7', 'i'],
      parts: {
        cornet: sung(SONG, { vel: 0.6, gate: 0.82 }),
        flute: sung(SONG, { vel: 0.44, up: 12, gate: 0.82 }),
        horns: strummed(CHORDS, PAH, { low: 56, vel: 0.34, roll: 0, long: 1 }),
        guitar: strummed(CHORDS, PAH, { low: 56, vel: 0.52, long: 1.1 }),
        cavaquinho: strummed(CHORDS, 'x.xxx.x.x.xxx.x.', { low: 67, vel: 0.42, roll: 0.3, long: 0.7 }),
        tuba: footed(CHORDS, OOM, { low: 36, vel: 0.6, gate: 0.5 }),
        bumbo: beat('X.......X.....x.', { vel: 0.7 }),
        caixa: beat('..o.o.o...o.oooo', { vel: 0.56 }),
        pandeiro: beat('x..xx.x.x..xx.x.', { vel: 0.6 }),
      },
    },
    {
      name: 'let us through',
      kind: 'build',
      bars: 8,
      intensity: 0.7,
      chords: ['V7', 'V7', 'i', 'isus4', 'iv', 'iv', 'V7', 'V7'],
      parts: {
        cornet: sung(PUSH, { vel: 0.54, gate: 0.82, ramp: [0.75, 1.12] }),
        flute: sung(PUSH, { vel: 0.46, up: 12, gate: 0.82, ramp: [0.75, 1.12] }),
        strings: held(PUSH_CHORDS, { low: 60, vel: 0.34, ramp: [0.6, 1.15] }),
        guitar: strummed(PUSH_CHORDS, 'x.x.x.x.x.x.x.x.', { low: 56, vel: 0.44, long: 1, ramp: [0.7, 1.15] }),
        tuba: footed(PUSH_CHORDS, '1...1...1...1...', { low: 36, vel: 0.6, gate: 0.6, ramp: [0.8, 1.1] }),
        bumbo: beat('X.......X.......|X.......X.......|X.......X.......|X.......X...X...|X...X...X...X...|X...X...X...X...|X...X...X...X...|X.X.X.X.XXXXXXXX', { vel: 0.72, ramp: [0.7, 1.05] }),
        caixa: beat('o...o...o...oooo|o...o...o...oooo|o.o.o.o.o.o.oooo|o.o.o.o.o.o.oooo|oooooooooooooooo|oooooooooooooooo|oooooooooooooooo|ooooooooxxxxxxxx', { vel: 0.72, ramp: [0.6, 1.15] }),
        pandeiro: beat('x.xxx.xxx.xxx.xx', { vel: 0.5, ramp: [0.6, 1.15] }),
        rise: once({ step: 64, dur: 64, vel: 0.6 }),
      },
    },
    {
      name: 'open the wings',
      kind: 'drop',
      bars: 16,
      intensity: 0.9,
      chords: ['i', 'i', 'i', 'i', 'iv', 'i', 'V7', 'i'],
      parts: {
        voices: sung(SONG, { vel: 0.74, gate: 0.9 }),
        cornet: sung(SONG, { vel: 0.6, up: 12, gate: 0.8 }),
        flute: sung(OVER, { vel: 0.5, up: 12, gate: 0.9 }),
        strings: sung(OVER, { vel: 0.44, gate: 0.96 }),
        horns: strummed(CHORDS, PAH, { low: 56, vel: 0.44, roll: 0, long: 1 }),
        guitar: strummed(CHORDS, PAH, { low: 56, vel: 0.52, long: 1 }),
        cavaquinho: strummed(CHORDS, 'x.xxx.x.x.xxx.x.', { low: 67, vel: 0.5, roll: 0.3, long: 0.7 }),
        tuba: footed(CHORDS, '1...5...1...5.5.', { low: 36, vel: 0.72, gate: 0.55 }),
        bumbo: beat('X.......X.....x.', { vel: 0.92 }),
        caixa: beat('..x.o.x...x.oxoo', { vel: 0.7 }),
        pandeiro: beat('x.xxx.xxx.xxx.xx', { vel: 0.62 }),
        cymbal: beat(`x...............${'................'.repeat(3)}`, { vel: 0.66 }),
      },
    },
    {
      // Half as fast: how it sounds from three streets away, or a hundred years.
      name: 'Rosa de Ouro',
      kind: 'break',
      bars: 16,
      intensity: 0.24,
      chords: ['i', 'V7', 'i', 'i', 'i', 'V7', 'i', 'i', 'iv', 'iv', 'i', 'i', 'V7', 'V7', 'i', 'i'],
      parts: {
        voices: sung(slower(SONG, 2), { vel: 0.44, gate: 0.96 }),
        air: held(slower(CHORDS, 2), { low: 53, vel: 0.42 }),
        guitar: strummed(slower(CHORDS, 2), 'x.......x.......', { low: 56, vel: 0.46, roll: 1.4, long: 7 }),
        strings: sung(slower(OVER, 2), { vel: 0.28, up: 12, gate: 0.98 }),
        bells: sung(`${silence(24)} C6:8 | ${silence(32)}`, { vel: 0.34 }),
      },
    },
    {
      name: 'round the corner',
      kind: 'build',
      bars: 8,
      intensity: 0.7,
      chords: ['V7', 'V7', 'i', 'isus4', 'iv', 'iv', 'V7', 'V7'],
      parts: {
        flute: sung(PUSH_UP, { vel: 0.5, up: 12, gate: 0.82, ramp: [0.7, 1.15] }),
        cornet: sung(PUSH_UP, { vel: 0.56, gate: 0.82, ramp: [0.5, 1.15] }),
        horns: held(PUSH_UP_CHORDS, { low: 56, vel: 0.36, ramp: [0.6, 1.2] }),
        guitar: strummed(PUSH_UP_CHORDS, 'x.x.x.x.x.x.x.x.', { low: 56, vel: 0.46, long: 1, ramp: [0.7, 1.15] }),
        cavaquinho: strummed(PUSH_UP_CHORDS, 'x.xxx.x.x.xxx.x.', { low: 67, vel: 0.44, roll: 0.3, long: 0.7, ramp: [0.5, 1.15] }),
        tuba: footed(PUSH_UP_CHORDS, '1...1...1...1...', { low: 36, vel: 0.62, gate: 0.6 }),
        bumbo: beat('X.......X.......|X.......X.......|X.......X.......|X.......X...X...|X...X...X...X...|X...X...X...X...|X...X...X...X...|X.X.X.X.XXXXXXXX', { vel: 0.76, ramp: [0.7, 1.05] }),
        caixa: beat('oooooooooooooooo|oooooooooooooooo|oooooooooooooooo|oooooooooooooooo|oooooooooooooooo|oooooooooooooooo|oooooooooooooooo|ooooooooxxxxxxxx', { vel: 0.74, ramp: [0.4, 1.15] }),
        pandeiro: beat('x.xxx.xxx.xxx.xx', { vel: 0.54, ramp: [0.6, 1.15] }),
        rise: once({ step: 64, dur: 64, vel: 0.62 }),
      },
    },
    {
      name: 'everybody behind the band',
      kind: 'drop',
      bars: 16,
      intensity: 0.98,
      up: 2,
      chords: ['i', 'i', 'i', 'i', 'iv', 'i', 'V7', 'i'],
      parts: {
        voices: [sung(SONG, { vel: 0.76, up: 2, gate: 0.9 }), sung(SONG, { vel: 0.5, up: 14, gate: 0.9 })],
        cornet: sung(SONG, { vel: 0.64, up: 14, gate: 0.8 }),
        flute: sung(OVER, { vel: 0.54, up: 14, gate: 0.9 }),
        strings: sung(OVER, { vel: 0.5, up: 2, gate: 0.96 }),
        horns: strummed(CHORDS, '..x...x...x.x.x.', { low: 56, vel: 0.48, roll: 0, long: 1, up: 2 }),
        guitar: strummed(CHORDS, PAH, { low: 56, vel: 0.54, long: 1, up: 2 }),
        cavaquinho: strummed(CHORDS, 'xxxxxxxxxxxxxxxx', { low: 67, vel: 0.42, roll: 0.3, long: 0.6, up: 2 }),
        tuba: footed(CHORDS, '1...5...1...5.5.', { low: 36, vel: 0.76, gate: 0.55, up: 2 }),
        bumbo: beat('X.......X.....x.|X.......X...x.x.', { vel: 1 }),
        caixa: beat('..x.o.x...x.oxoo', { vel: 0.8, fillLastBar: 'x.x.x.x.xxxxxxxx' }),
        pandeiro: beat('x.xxx.xxx.xxx.xx', { vel: 0.7 }),
        bells: sung(SONG, { vel: 0.34, up: 26, gate: 1 }),
        cymbal: beat('x...............|................|x...............|................', { vel: 0.7 }),
      },
    },
    {
      name: 'down the street',
      kind: 'outro',
      bars: 8,
      intensity: 0.26,
      chords: ['i', 'i', 'i', 'i', 'iv', 'i', 'V7', 'i'],
      parts: {
        flute: sung(`${line(WINGS.slice(0, 7))} | F4:8 -:8`, { vel: 0.5, up: 12, gate: 0.86, ramp: [1, 0.5] }),
        guitar: strummed(CHORDS, PAH, { low: 56, vel: 0.46, long: 1.1, ramp: [1, 0.5] }),
        tuba: footed(CHORDS, '1.......1.......', { low: 36, vel: 0.42, gate: 0.4, ramp: [1, 0.5] }),
        pandeiro: beat('x..xx.x.x..xx.x.', { vel: 0.46, ramp: [1, 0.3] }),
        bumbo: beat('x.......x.......', { vel: 0.4, ramp: [1, 0.3] }),
      },
    },
  ],
  loopFrom: 0,
});
