import { beat, composition, once } from '@game/sdk';
import { ALONE, MONTH, NIGHT_CHORDS, YEAR_CHORDS, footed, held, line, rippled, sung } from '../songs';

/**
 * "Twenty-Nine and a Half": the days from one full Earth to the next. A ring of seven bells is as many eighths long,
 * so that it comes back a little earlier in the bar each time and stands at its old place only after sixteen rounds.
 * Around it everything goes slowly: a sun that never climbs, a voice that is alone, and once, for a few bars, a whole
 * choir of light.
 */

const [CHORDS, NIGHT, TUNE] = [line(YEAR_CHORDS), line(NIGHT_CHORDS), line(ALONE)];

export default composition({
  id: 'earthlight-month',
  title: 'Twenty-Nine and a Half',
  bpm: 76,
  beatsPerBar: 4,
  key: 'F#',
  scale: 'major',
  swing: 0,
  space: { decay: 6.5, wet: 0.42, damping: 0.36 },
  stinger: 'bells',
  instruments: {
    bells: { kind: 'bell', ratio: 3.5, index: 0.9, decay: 3, gain: 0.4, pan: 0.28, reverb: 0.6 },
    deep: { kind: 'bell', ratio: 2.01, index: 0.6, decay: 3.4, gain: 0.34, pan: -0.36, reverb: 0.6 },
    piano: { kind: 'epiano', ratio: 2, index: 0.5, decay: 2.6, gain: 0.5, pan: -0.12, reverb: 0.45 },
    alone: { kind: 'flute', gain: 0.6, pan: 0.06, reverb: 0.6 },
    air: { kind: 'pad', wave: 'triangle', attack: 2.2, release: 4, cutoff: 1100, detune: 9, gain: 0.5, reverb: 0.7 },
    choir: { kind: 'choir', attack: 0.8, release: 2.4, gain: 0.62, reverb: 0.7 },
    strings: { kind: 'strings', attack: 0.8, release: 2.4, cutoff: 2800, gain: 0.56, reverb: 0.6 },
    bass: { kind: 'bass', wave: 'sine', cutoff: 420, envAmount: 0.8, decay: 0.8, gain: 0.66 },
    sub: { kind: 'sub', gain: 0.4 },
    heart: { kind: 'kick', tone: 76, decay: 0.4, gain: 0.62, reverb: 0.2 },
    stone: { kind: 'tom', tone: 58, decay: 0.9, gain: 0.5, reverb: 0.5 },
    dust: { kind: 'shaker', tone: 6800, decay: 0.07, gain: 0.2, pan: 0.34, reverb: 0.3 },
    tick: { kind: 'perc', tone: 1800, decay: 0.05, gain: 0.18, pan: -0.4, reverb: 0.3 },
    rise: { kind: 'riser', gain: 0.16, reverb: 0.6 },
  },
  sections: [
    {
      name: 'day one',
      kind: 'intro',
      bars: 8,
      intensity: 0.14,
      chords: ['I', 'I', 'vi', 'vi', 'IV', 'IV', 'V', 'V'],
      parts: {
        bells: sung(MONTH, { vel: 0.46, gate: 1.3 }),
        air: held(CHORDS, { low: 54, vel: 0.32 }),
      },
    },
    {
      name: 'the sun goes round',
      kind: 'verse',
      bars: 16,
      intensity: 0.34,
      chords: ['I', 'I', 'vi', 'vi', 'IV', 'IV', 'V', 'V'],
      parts: {
        bells: sung(MONTH, { vel: 0.46, gate: 1.3 }),
        piano: rippled(CHORDS, { low: 54, every: 4, span: 2, vel: 0.44, gate: 2 }),
        air: held(CHORDS, { low: 54, vel: 0.3 }),
        bass: footed(CHORDS, '1...............', { low: 30, vel: 0.5 }),
        heart: beat('x...............', { vel: 0.44 }),
      },
    },
    {
      name: 'somebody alone',
      kind: 'verse',
      bars: 16,
      intensity: 0.48,
      chords: ['I', 'I', 'vi', 'vi', 'IV', 'IV', 'V', 'V'],
      parts: {
        alone: sung(TUNE, { vel: 0.58, gate: 0.97 }),
        bells: sung(MONTH, { vel: 0.38, gate: 1.3 }),
        piano: rippled(CHORDS, { low: 54, every: 4, span: 2, vel: 0.44, gate: 2 }),
        air: held(CHORDS, { low: 54, vel: 0.3 }),
        bass: footed(CHORDS, '1.........5.....', { low: 30, vel: 0.54 }),
        heart: beat('x.........x.....', { vel: 0.52 }),
        dust: beat('....x.......x...', { vel: 0.42 }),
      },
    },
    {
      name: 'light on one side',
      kind: 'build',
      bars: 8,
      intensity: 0.66,
      chords: ['IV', 'IV', 'I', 'I', 'ii', 'ii', 'V', 'V'],
      parts: {
        strings: held(NIGHT, { low: 58, vel: 0.36, ramp: [0.5, 1.25] }),
        choir: held(NIGHT, { low: 54, vel: 0.3, ramp: [0.3, 1.2] }),
        piano: rippled(NIGHT, { low: 54, every: 2, span: 2, vel: 0.42, gate: 1.8, ramp: [0.7, 1.15] }),
        deep: sung(MONTH, { vel: 0.4, up: -12, gate: 1.2 }),
        bass: footed(NIGHT, '1.......1.......', { low: 30, vel: 0.54, ramp: [0.8, 1.1] }),
        heart: beat('x.......x.......|x.......x.......|x...x...x...x...|x...x...x...x...', { vel: 0.6, ramp: [0.6, 1.1] }),
        dust: beat('x.x.x.x.x.x.x.x.', { vel: 0.4, ramp: [0.4, 1.2] }),
        rise: once({ step: 64, dur: 64, vel: 0.6 }),
      },
    },
    {
      name: 'full',
      kind: 'drop',
      bars: 16,
      intensity: 0.86,
      chords: ['I', 'I', 'vi', 'vi', 'IV', 'IV', 'V', 'V'],
      parts: {
        choir: [sung(TUNE, { vel: 0.6, gate: 0.98 }), held(CHORDS, { low: 54, vel: 0.36 })],
        alone: sung(TUNE, { vel: 0.6, up: 12, gate: 0.97 }),
        strings: [held(CHORDS, { low: 58, vel: 0.42 }), sung(TUNE, { vel: 0.36, up: 12, gate: 0.98 })],
        bells: sung(MONTH, { vel: 0.5, gate: 1.3 }),
        deep: sung(MONTH, { vel: 0.4, up: -12, gate: 1.2, late: 16 }),
        piano: rippled(CHORDS, { low: 54, every: 2, span: 2, vel: 0.46, gate: 1.8 }),
        bass: footed(CHORDS, '1.....1...5.....', { low: 30, vel: 0.64 }),
        sub: footed(CHORDS, '1...............', { low: 30, vel: 0.44, gate: 0.96 }),
        heart: beat('x.....x...x.....', { vel: 0.86 }),
        stone: beat('........x.......', { vel: 0.64 }),
        dust: beat('x.o.x.o.x.o.x.o.', { vel: 0.5 }),
        tick: beat('..x..x....x..x..', { vel: 0.5 }),
      },
    },
    {
      name: 'day twenty-nine',
      kind: 'break',
      bars: 8,
      intensity: 0.18,
      chords: ['IV', 'IV', 'I', 'I', 'ii', 'ii', 'V', 'V'],
      parts: {
        air: held(NIGHT, { low: 54, vel: 0.36 }),
        bells: sung(MONTH, { vel: 0.44, gate: 1.3 }),
        alone: sung('D#5:16 C#5:16 | A#4:32 | B4:16 A#4:16 | G#4:32', { vel: 0.4, gate: 0.98 }),
      },
    },
    {
      name: 'and a half',
      kind: 'outro',
      bars: 8,
      intensity: 0.26,
      chords: ['I', 'I', 'vi', 'vi', 'IV', 'IV', 'V', 'V'],
      parts: {
        bells: sung(MONTH, { vel: 0.44, gate: 1.3 }),
        piano: rippled(CHORDS, { low: 54, every: 4, span: 2, vel: 0.4, gate: 2, ramp: [1, 0.6] }),
        air: held(CHORDS, { low: 54, vel: 0.32 }),
        bass: footed(CHORDS, '1...............', { low: 30, vel: 0.44, ramp: [1, 0.6] }),
      },
    },
  ],
  loopFrom: 1,
});
