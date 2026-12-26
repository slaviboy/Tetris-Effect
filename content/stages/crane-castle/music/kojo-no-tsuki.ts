import { beat, composition, once } from '@game/sdk';
import { GEESE, GEESE_CHORDS, MOON, MOON_CHORDS, MOON_OVER, broken, footed, held, line, quickening, silence, sung } from '../songs';

/**
 * "Kōjō no Tsuki" (Moon over the Ruined Castle) by Rentarō Taki, 1901. The poet, Bansui Doi, had the ruins of this very
 * castle in mind among others, and a stone with the song stands in its grounds. The tune is Taki's own, with the
 * raised note that later editions left out; harmony, second voice and the geese are this level's own.
 */

const SONG = line(MOON);
const CHORDS = line(MOON_CHORDS);
const OVER = line(MOON_OVER);
const FLIGHT = line(GEESE);
const FLIGHT_CHORDS = line(GEESE_CHORDS);
/** The same with a last bar that leads a tone higher. */
const FLIGHT_UP = line([...GEESE.slice(0, 7), 'B4:8 D#5:4 F#5:4']);
const FLIGHT_UP_CHORDS = line([...GEESE_CHORDS.slice(0, 7), 'B7:16']);
const STRINGS = '1...3...5...3.2.';
const FULL = '1.3.5.3.4.3.2.3.';
const SUNG = ['i', 'i', 'iv', 'V', 'i', 'iv', 'ii', 'i', 'i', 'iv', 'iv', 'V', 'i', 'iv', 'ii', 'i'] as const;
const FLOWN = ['i', 'iv', 'i', 'iv', 'i', 'VI', 'V', 'V'] as const;
/** Water into a stone basin, in the notes of the song. */
const BASIN = 'A5:2 F5:2 E5:2 D5:2 -:8 | F5:2 E5:2 D5:2 A4:2 -:8 | Bb5:2 A5:2 F5:2 D5:2 -:8 | E5:2 C#5:2 A4:2 E4:2 -:8';

export default composition({
  id: 'crane-castle-kojo-no-tsuki',
  title: 'Kōjō no Tsuki',
  bpm: 76,
  beatsPerBar: 4,
  key: 'D',
  scale: 'harmonicMinor',
  swing: 0,
  space: { decay: 4.6, wet: 0.34, damping: 0.5 },
  stinger: 'koto',
  instruments: {
    shakuhachi: { kind: 'flute', attack: 0.09, release: 0.34, glide: 0.07, gain: 0.62, pan: -0.06, reverb: 0.54, delay: 0.1 },
    kokyu: { kind: 'lead', wave: 'sawtooth', voices: 1, cutoff: 2000, envAmount: 0.5, resonance: 1.5, attack: 0.1, release: 0.26, glide: 0.09, gain: 0.64, pan: 0.08, reverb: 0.48, delay: 0.08 },
    koto: { kind: 'guitar', decay: 1.8, cutoff: 3900, gain: 0.98, pan: 0.28, reverb: 0.38 },
    strings: { kind: 'strings', attack: 0.36, release: 1.3, cutoff: 2700, gain: 0.4, reverb: 0.5 },
    voices: { kind: 'choir', attack: 0.16, release: 1, gain: 0.45, reverb: 0.62 },
    horns: { kind: 'brass', attack: 0.1, release: 0.4, cutoff: 1200, gain: 0.32, pan: 0.1, reverb: 0.5 },
    air: { kind: 'pad', wave: 'triangle', attack: 1.6, release: 2.8, cutoff: 1000, detune: 8, gain: 0.28, reverb: 0.62 },
    deep: { kind: 'sub', attack: 0.06, release: 0.6, gain: 0.29 },
    chime: { kind: 'bell', ratio: 5.2, index: 0.5, decay: 2.2, gain: 0.26, pan: 0.36, reverb: 0.62, delay: 0.2 },
    bell: { kind: 'bell', ratio: 1.41, index: 2.4, decay: 7, gain: 0.23, reverb: 0.62 },
    taiko: { kind: 'tom', tone: 50, decay: 0.85, gain: 0.75, reverb: 0.38 },
    clappers: { kind: 'perc', gain: 0.8, pan: -0.24, reverb: 0.34 },
    cymbal: { kind: 'crash', tone: 4800, decay: 1.6, gain: 0.31, pan: 0.1, reverb: 0.5 },
    rise: { kind: 'riser', gain: 0.15, reverb: 0.44 },
  },
  sections: [
    {
      name: 'grass between the stones',
      kind: 'intro',
      bars: 4,
      intensity: 0.16,
      chords: ['i', 'i', 'iv', 'V'],
      parts: {
        koto: sung(BASIN, { vel: 0.44 }),
        air: held('Dm:32 | Gm/D:16 | A:16', { low: 53, vel: 0.4 }),
        deep: sung('D2:46 -:2 A2:15 -:1', { vel: 0.4 }),
        chime: sung(`${silence(28)} D7:4 ${silence(28)} A6:4`, { vel: 0.3 }),
      },
    },
    {
      name: 'a feast beneath the blossom',
      kind: 'verse',
      bars: 16,
      intensity: 0.32,
      chords: [...SUNG],
      parts: {
        shakuhachi: sung(SONG, { vel: 0.6, gate: 0.97 }),
        koto: broken(CHORDS, STRINGS, { low: 50, vel: 0.44 }),
        air: held(CHORDS, { low: 53, vel: 0.3 }),
        deep: footed(CHORDS, '1...............', { low: 34, vel: 0.4, gate: 0.9 }),
      },
    },
    {
      name: 'frost on the camp',
      kind: 'verse',
      bars: 16,
      intensity: 0.5,
      chords: [...SUNG],
      parts: {
        kokyu: sung(SONG, { vel: 0.6, gate: 0.98 }),
        shakuhachi: sung(OVER, { vel: 0.4, up: 12, gate: 0.97 }),
        koto: broken(CHORDS, FULL, { low: 50, vel: 0.43 }),
        strings: held(CHORDS, { low: 53, vel: 0.32 }),
        deep: footed(CHORDS, '1.......5.......', { low: 34, vel: 0.44, gate: 0.9 }),
        taiko: beat('x...............|x.......o.......', { vel: 0.56 }),
        clappers: beat('........o.......', { vel: 0.42 }),
      },
    },
    {
      name: 'the wild geese',
      kind: 'build',
      bars: 8,
      intensity: 0.68,
      chords: [...FLOWN],
      parts: {
        kokyu: sung(FLIGHT, { vel: 0.58, gate: 0.97, ramp: [0.7, 1.15] }),
        shakuhachi: sung(FLIGHT, { vel: 0.44, up: 12, gate: 0.95, ramp: [0.4, 1.15] }),
        strings: held(FLIGHT_CHORDS, { low: 53, vel: 0.38, ramp: [0.6, 1.2] }),
        horns: held(FLIGHT_CHORDS, { low: 48, vel: 0.3, ramp: [0.3, 1.2] }),
        koto: broken(FLIGHT_CHORDS, FULL, { low: 50, vel: 0.44 }),
        deep: footed(FLIGHT_CHORDS, '1...5...1...5...', { low: 34, vel: 0.5, gate: 0.7 }),
        taiko: [beat('x.......x.......|x.......x.......|x.......x.......|x...o...x...o...|x...x...x...x...|x...x...x...x...|................|................', { vel: 0.72, ramp: [0.7, 1.05] }), quickening(20, 32, { at: 96, vel: 0.9, shorter: 0.89 })],
        rise: once({ step: 64, dur: 64, vel: 0.56 }),
      },
    },
    {
      name: 'the light of that time',
      kind: 'drop',
      bars: 16,
      intensity: 0.88,
      chords: [...SUNG],
      parts: {
        voices: [sung(SONG, { vel: 0.7, gate: 0.98 }), held(CHORDS, { low: 53, vel: 0.28 })],
        kokyu: sung(SONG, { vel: 0.7, up: 12, gate: 0.98 }),
        strings: [sung(OVER, { vel: 0.46, gate: 0.99 }), held(CHORDS, { low: 53, vel: 0.34 })],
        horns: held(CHORDS, { low: 48, vel: 0.32 }),
        koto: broken(CHORDS, '1.3452351.345243', { low: 50, vel: 0.46 }),
        deep: footed(CHORDS, '1.....1.5.......', { low: 34, vel: 0.62, gate: 0.85 }),
        taiko: beat('X.......X...x...|X.......X...x.x.', { vel: 0.94 }),
        clappers: beat('....x.......x...', { vel: 0.5 }),
        cymbal: beat('x...............|................|................|................', { vel: 0.72 }),
        bell: sung(`D3:16 ${silence(112)}`, { vel: 0.5 }),
      },
    },
    {
      name: 'ivy on the wall',
      kind: 'break',
      bars: 8,
      intensity: 0.2,
      chords: [...SUNG.slice(0, 8)],
      parts: {
        shakuhachi: sung(line(MOON.slice(0, 8)), { vel: 0.5, gate: 0.97 }),
        koto: sung(BASIN, { vel: 0.36 }),
        air: held(line(MOON_CHORDS.slice(0, 8)), { low: 53, vel: 0.38 }),
        voices: held(line(MOON_CHORDS.slice(0, 8)), { low: 57, vel: 0.18 }),
      },
    },
    {
      name: 'only the wind in the pines',
      kind: 'build',
      bars: 8,
      intensity: 0.72,
      chords: [...FLOWN],
      parts: {
        kokyu: sung(FLIGHT_UP, { vel: 0.6, gate: 0.97, ramp: [0.6, 1.2] }),
        shakuhachi: sung(FLIGHT_UP, { vel: 0.48, up: 12, gate: 0.95, ramp: [0.5, 1.15] }),
        strings: held(FLIGHT_UP_CHORDS, { low: 53, vel: 0.4, ramp: [0.5, 1.2] }),
        voices: held(FLIGHT_UP_CHORDS, { low: 57, vel: 0.3, ramp: [0.3, 1.2] }),
        horns: held(FLIGHT_UP_CHORDS, { low: 48, vel: 0.32, ramp: [0.3, 1.2] }),
        koto: broken(FLIGHT_UP_CHORDS, FULL, { low: 50, vel: 0.46 }),
        deep: footed(FLIGHT_UP_CHORDS, '1...5...1...5...', { low: 34, vel: 0.52, gate: 0.7 }),
        taiko: [beat('x.......x.......|x.......x.......|x...o...x...o...|x...o...x...o...|x...x...x...x...|x...x...x...x...|................|................', { vel: 0.76, ramp: [0.7, 1.05] }), quickening(20, 32, { at: 96, vel: 0.94, shorter: 0.89 })],
        rise: once({ step: 64, dur: 64, vel: 0.58 }),
      },
    },
    {
      name: 'the moon has not changed',
      kind: 'drop',
      bars: 16,
      intensity: 0.96,
      up: 2,
      chords: [...SUNG],
      parts: {
        voices: [sung(SONG, { vel: 0.76, up: 14, gate: 0.98 }), held(CHORDS, { low: 53, vel: 0.3, up: 2 })],
        kokyu: sung(SONG, { vel: 0.74, up: 14, gate: 0.98 }),
        shakuhachi: sung(OVER, { vel: 0.5, up: 14, gate: 0.97 }),
        strings: [sung(OVER, { vel: 0.52, up: 2, gate: 0.99 }), held(CHORDS, { low: 53, vel: 0.36, up: 2 })],
        horns: [held(CHORDS, { low: 48, vel: 0.34, up: 2 }), sung(SONG, { vel: 0.4, up: 2, gate: 0.94 })],
        koto: broken(CHORDS, '1.3452351.345243', { low: 50, vel: 0.5, up: 2 }),
        chime: sung(SONG, { vel: 0.24, up: 26 }),
        deep: footed(CHORDS, '1.....1.5.....5.', { low: 34, vel: 0.68, gate: 0.85, up: 2 }),
        taiko: beat('X.....x.X...x...|X.....x.X...x.x.', { vel: 1 }),
        clappers: beat('....x.......x.o.', { vel: 0.56 }),
        cymbal: beat('x...............|................|................|................', { vel: 0.76 }),
        bell: sung(`E3:16 ${silence(112)}`, { vel: 0.52 }),
      },
    },
    {
      name: 'grass again',
      kind: 'outro',
      bars: 8,
      intensity: 0.22,
      chords: [...SUNG.slice(8)],
      parts: {
        shakuhachi: sung(line(MOON.slice(8)), { vel: 0.5, gate: 0.97, ramp: [1, 0.55] }),
        koto: broken(line(MOON_CHORDS.slice(8)), STRINGS, { low: 50, vel: 0.42, ramp: [1, 0.5] }),
        air: held(line(MOON_CHORDS.slice(8)), { low: 53, vel: 0.36, ramp: [1, 0.6] }),
        chime: sung(`${silence(28)} A6:4 ${silence(28)} D7:4`, { vel: 0.28, ramp: [1, 0.6] }),
        bell: sung(`${silence(112)} D3:16`, { vel: 0.4 }),
      },
    },
  ],
  loopFrom: 0,
});
