import { composition, once } from '@prismfall/sdk';
import { named, ticking } from '../notes';

/**
 * "Five Steps in the Dust", after Gustav Holst. In 1914 he gave Mars its music, "the Bringer of War": a
 * rhythm of five beats that never lets go, and over it three notes, a fifth up and then half a tone down.
 * Now somebody is there, and it is quiet. The five beats are the ticking of a machine at work in the
 * cold, and the three notes are the same three: but where he set the last of them against the first, as an
 * enemy, here it gets ground of its own to stand on. From there it goes on a third higher each time, and
 * after four of these steps it is back where it began, an octave up.
 *
 * The rhythm and the three notes are his ("The Planets", in the public domain); everything else, the
 * harmony, the other voices and the way it goes, was made for Prismfall. Five beats in a bar, at 138.
 */

/** Sixteenths in a bar of five. */
const BAR = 20;
/** Three in the first beat, then two, two halves, and one. */
export const FIVE = [[0, 1], [4 / 3, 0.62], [8 / 3, 0.7], [4, 0.9], [8, 0.8], [12, 0.72], [14, 0.6], [16, 0.86]] as const;
/** Only where the feet come down. */
const STEPS = [[0, 1], [8, 0.6], [16, 0.75]] as const;

/** The four steps, each of them four bars: what it stands on, and what the third note opens. */
export const GROUND = ['G2', 'Db2', 'Db2', 'Db2', 'Bb2', 'E2', 'E2', 'E2', 'Db2', 'G2', 'G2', 'G2', 'E2', 'Bb1', 'Bb1', 'Bb1'] as const;
/** The three notes, four times. */
export const CALL = 'G3:12 D4:8 | Db4:20 | -:20 | -:20 | Bb3:12 F4:8 | E4:20 | -:20 | -:20 | Db4:12 Ab4:8 | G4:20 | -:20 | -:20 | E4:12 B4:8 | Bb4:20 | -:20 | -:20';
/** What the last note rings in: the bright chord that has the first note in it as well. */
const LIGHT = 'G3+D4+A4:20 | Db3+Ab3+F4:20 | Db3+Ab3+F4+C5:20 | Db3+Ab3+F4+G4:20 | Bb3+F4+C5:20 | E3+B3+G#4:20 | E3+B3+G#4+D#5:20 | E3+B3+G#4+A#4:20 | Db3+Ab3+Eb4:20 | G3+D4+B4:20 | G3+D4+B4+F#5:20 | G3+D4+B4+C#5:20 | E3+B3+F#4:20 | Bb3+F4+D5:20 | Bb3+F4+D5+A5:20 | Bb3+F4+D5+E5:20';
const ANSWER = '-:20 | -:8 Ab4:4 C5:4 Eb5:4 | F5:12 Eb5:8 | C5:20 | -:20 | -:8 B4:4 D#5:4 F#5:4 | G#5:12 F#5:8 | D#5:20 | -:20 | -:8 D5:4 F#5:4 A5:4 | B5:12 A5:8 | F#5:20 | -:20 | -:8 F5:4 A5:4 C6:4 | D6:12 C6:8 | A5:20';
const STAR = '-:20 | -:12 G5:8 | -:20 | -:12 Ab5:4 G5:4 | -:20 | -:12 A#5:8 | -:20 | -:12 B5:4 A#5:4 | -:20 | -:12 C#6:8 | -:20 | -:12 D6:4 C#6:4 | -:20 | -:12 E6:8 | -:20 | -:12 F6:4 E6:4';

export default composition({
  id: 'morning-on-mars-five-steps',
  title: 'Five Steps in the Dust',
  bpm: 138,
  beatsPerBar: 5,
  key: 'G',
  scale: 'lydian',
  swing: 0,
  space: { decay: 4.2, wet: 0.36, damping: 0.4 },
  stinger: 'star',
  instruments: {
    machine: { kind: 'mallet', ratio: 5, index: 0.9, decay: 0.2, gain: 1, pan: -0.3, reverb: 0.25, delay: 0.1 },
    ground: { kind: 'bass', wave: 'triangle', cutoff: 640, resonance: 0.8, envAmount: 0.6, attack: 0.01, release: 0.2, gain: 0.56 },
    low: { kind: 'sub', attack: 0.06, release: 0.8, gain: 0.31 },
    call: { kind: 'brass', attack: 0.2, release: 1, cutoff: 1750, gain: 0.8, pan: -0.08, reverb: 0.6, glide: 0.05 },
    light: { kind: 'pad', attack: 1.3, release: 2.8, cutoff: 2300, detune: 8, gain: 0.6, reverb: 0.7, duck: 0.2 },
    choir: { kind: 'choir', attack: 1.1, release: 2.4, gain: 0.6, reverb: 0.75, layer: 0.35 },
    answer: { kind: 'flute', index: 1.1, attack: 0.08, gain: 0.76, pan: 0.2, reverb: 0.65, glide: 0.05 },
    strings: { kind: 'strings', attack: 0.4, release: 1.2, cutoff: 4400, gain: 0.66, reverb: 0.55 },
    star: { kind: 'bell', ratio: 3.5, index: 0.8, decay: 2.6, gain: 0.5, pan: 0.35, reverb: 0.75, delay: 0.3 },
    drum: { kind: 'tom', tone: 84, decay: 0.34, gain: 0.62, reverb: 0.3, layer: 0.4 },
    feet: { kind: 'kick', tone: 52, decay: 0.36, gain: 0.56, layer: 0.45 },
    dust: { kind: 'shaker', tone: 6800, decay: 0.07, gain: 0.42, pan: 0.3 },
    sky: { kind: 'crash', tone: 4800, decay: 3.2, gain: 0.18, reverb: 0.6 },
    wind: { kind: 'riser', gain: 0.14, reverb: 0.5 },
  },
  sections: [
    {
      name: 'something ticks',
      kind: 'intro',
      bars: 8,
      intensity: 0.24,
      chords: ['I'],
      parts: {
        machine: ticking(FIVE, BAR, { vel: 0.62, notes: ['G4'], ramp: [0.5, 1] }),
        dust: ticking(STEPS, BAR, { vel: 0.4, ramp: [0.3, 1] }),
        low: named('G1:80 | Db2:80', { vel: 0.4 }),
      },
    },
    {
      name: 'three notes',
      kind: 'verse',
      bars: 16,
      intensity: 0.38,
      chords: ['I'],
      parts: {
        machine: ticking(FIVE, BAR, { vel: 0.44, notes: GROUND.map((n) => n.replace(/\d/, (d) => String(Number(d) + 2))) }),
        dust: ticking(STEPS, BAR, { vel: 0.42 }),
        light: named(LIGHT, { vel: 0.4 }),
        low: named(GROUND.map((n) => `${n}:20`).join(' '), { vel: 0.5 }),
        call: named(CALL, { vel: 0.46 }),
        star: named(STAR, { vel: 0.32 }),
      },
    },
    {
      name: 'an answer',
      kind: 'verse',
      bars: 16,
      intensity: 0.54,
      chords: ['I'],
      parts: {
        machine: ticking(FIVE, BAR, { vel: 0.44, notes: GROUND.map((n) => n.replace(/\d/, (d) => String(Number(d) + 2))) }),
        ground: ticking(FIVE, BAR, { vel: 0.46, notes: GROUND, long: 1.4 }),
        drum: ticking(STEPS, BAR, { vel: 0.6 }),
        feet: ticking([[0, 1]], BAR, { vel: 0.75 }),
        dust: ticking(FIVE, BAR, { vel: 0.42 }),
        light: named(LIGHT, { vel: 0.4 }),
        choir: named(LIGHT, { vel: 0.3 }),
        call: named(CALL, { vel: 0.5 }),
        answer: named(ANSWER, { vel: 0.44 }),
      },
    },
    {
      name: 'nobody else is there',
      kind: 'break',
      bars: 8,
      intensity: 0.22,
      chords: ['I'],
      parts: {
        choir: named('Db3+Ab3+F4+C5:40 | G3+D4+B4+F#5:40 | E3+B3+G#4+D#5:40 | Bb3+F4+D5+A5:40', { vel: 0.66 }),
        light: named('Db3+Ab3+F4+C5:40 | G3+D4+B4+F#5:40 | E3+B3+G#4+D#5:40 | Bb3+F4+D5+A5:40', { vel: 0.42 }),
        machine: ticking([[16, 1]], BAR, { vel: 0.6, notes: ['Db5', 'Db5', 'G5', 'G5', 'E5', 'E5', 'Bb5', 'Bb5'] }),
        star: named('-:20 | G5:12 F5:8 | -:20 | C#6:12 B5:8 | -:20 | A#5:12 G#5:8 | -:20 | E6:12 D6:8', { vel: 0.5 }),
      },
    },
    {
      name: 'the light comes down the wall',
      kind: 'build',
      bars: 8,
      intensity: 0.62,
      chords: ['I'],
      parts: {
        ground: ticking(FIVE, BAR, { vel: 0.5, notes: ['G2', 'Db2', 'Bb2', 'E2', 'Db3', 'G2', 'E3', 'Bb2'], long: 1.4, ramp: [0.7, 1.1] }),
        machine: ticking(FIVE, BAR, { vel: 0.44, notes: ['G4', 'Db4', 'Bb4', 'E4', 'Db5', 'G4', 'E5', 'Bb4'], ramp: [0.7, 1.1] }),
        call: named('G3:12 D4:8 | Db4:20 | Bb3:12 F4:8 | E4:20 | Db4:12 Ab4:8 | G4:20 | E4:12 B4:8 | Bb4:20', { vel: 0.5, ramp: [0.8, 1.1] }),
        strings: named('A4:20 | F4:20 | C5:20 | G#4:20 | Eb5:20 | B4:20 | F#5:20 | D5:20', { vel: 0.4, ramp: [0.6, 1.1] }),
        light: named('G3+D4+A4:20 | Db3+Ab3+F4:20 | Bb3+F4+C5:20 | E3+B3+G#4:20 | Db3+Ab3+Eb4:20 | G3+D4+B4:20 | E3+B3+F#4:20 | Bb3+F4+D5:20', { vel: 0.4 }),
        drum: ticking(FIVE, BAR, { vel: 0.6, ramp: [0.4, 1.1] }),
        feet: ticking([[0, 1], [8, 0.7]], BAR, { vel: 0.75, ramp: [0.7, 1] }),
        wind: once({ step: 100, dur: 60, vel: 0.6 }),
      },
    },
    {
      name: 'five steps',
      kind: 'drop',
      bars: 32,
      intensity: 0.88,
      chords: ['I'],
      parts: {
        machine: ticking(FIVE, BAR, { vel: 0.42, notes: GROUND.map((n) => n.replace(/\d/, (d) => String(Number(d) + 3))) }),
        ground: ticking(FIVE, BAR, { vel: 0.56, notes: GROUND, long: 1.4 }),
        low: named(GROUND.map((n) => `${n}:20`).join(' '), { vel: 0.5 }),
        call: named(CALL, { vel: 0.6 }),
        answer: named(ANSWER, { vel: 0.46 }),
        strings: named(ANSWER, { vel: 0.46, up: -12 }),
        light: named(LIGHT, { vel: 0.42 }),
        choir: named(LIGHT, { vel: 0.38 }),
        drum: ticking(FIVE, BAR, { vel: 0.72 }),
        feet: ticking([[0, 1], [8, 0.8], [16, 0.9]], BAR, { vel: 0.85 }),
        dust: ticking([[0, 0.7], [2, 0.5], [4, 0.9], [6, 0.5], [8, 0.7], [10, 0.5], [12, 0.9], [14, 0.6], [16, 0.8], [18, 0.5]], BAR, { vel: 0.5 }),
        sky: once({ vel: 0.6, dur: 20 }),
      },
    },
    {
      name: 'on it goes',
      kind: 'bridge',
      bars: 8,
      intensity: 0.34,
      chords: ['I'],
      parts: {
        machine: ticking(FIVE, BAR, { vel: 0.44, notes: ['G4'], ramp: [1, 0.6] }),
        light: named('G3+D4+A4:80 | Db3+Ab3+F4+G4:80', { vel: 0.4 }),
        low: named('G1:80 | Db2:80', { vel: 0.44 }),
        call: named('G3:12 D4:8 | Db4:60 | -:80', { vel: 0.4 }),
        star: named('-:40 | G5:20 | -:20 | -:40 | G5:12 F5:8 | -:20', { vel: 0.32 }),
      },
    },
  ],
  loopFrom: 1,
});
