import { arp, beat, bassline, composition, hold, melody, once, stab } from '@game/sdk';
import { geiger } from '../songs';

/**
 * "Umbrella for One": a waltz on a music box that somebody has found in the ruins and wound up. Rain falls on the
 * umbrella faster and faster, and for a while the whole empty square dances. Original composition for this game.
 */

/** Eight bars that only come down, and eight that try to get up first. */
const DOWN = '5:8 6:4 | 5:8 3:4 | 4:8 5:4 | 3:12 | 2:8 3:4 | 4:4 3:4 2:4 | 1:8 7,:4 | 1:12';
const UP = "1':8 7:4 | 1':8 5:4 | 6:8 5:4 | 4:12 | 3:8 4:4 | 5:4 4:4 3:4 | 2:8 7,:4 | 1:12";
const TUNE = `${DOWN} ${UP}`;
const CHORDS = ['i', 'i', 'iv', 'i', 'V', 'V', 'V', 'i', 'i', 'i', 'VI', 'iv', 'i', 'VI', 'V', 'i'] as const;
/** A voice under it that goes the other way. */
const AGAINST = '3:12 | 1:12 | 1:8 2:4 | 1:12 | 7,:12 | 2:12 | 3:8 2:4 | 3:12 | 3:12 | 5:12 | 4:12 | 6:12 | 5:12 | 4:12 | 4:8 2:4 | 3:12';
const [ONE, TWO_THREE] = ['x...........', '....x...x...'] as const;

export default composition({
  id: 'broken-skyline-umbrella',
  title: 'Umbrella for One',
  bpm: 92,
  beatsPerBar: 3,
  key: 'A',
  scale: 'harmonicMinor',
  swing: 0,
  space: { decay: 3.6, wet: 0.32, damping: 0.5 },
  stinger: 'glass',
  instruments: {
    box: { kind: 'mallet', decay: 1.5, gain: 0.565, pan: 0.1, reverb: 0.5, delay: 0.16 },
    tines: { kind: 'bell', ratio: 4.02, index: 0.7, decay: 1.6, gain: 0.226, pan: 0.18, reverb: 0.55 },
    piano: { kind: 'epiano', ratio: 1, index: 1.1, decay: 1.8, gain: 0.384, pan: -0.2, reverb: 0.4 },
    bow: { kind: 'bass', wave: 'triangle', cutoff: 700, envAmount: 0.6, decay: 0.3, gain: 0.497, pan: -0.06, reverb: 0.2 },
    flute: { kind: 'flute', attack: 0.06, release: 0.24, glide: 0.06, gain: 0.565, pan: -0.14, reverb: 0.5, delay: 0.1 },
    violin: { kind: 'lead', wave: 'sawtooth', voices: 1, cutoff: 2200, envAmount: 0.4, resonance: 1.3, attack: 0.09, release: 0.24, glide: 0.07, gain: 0.565, pan: 0.16, reverb: 0.46 },
    strings: { kind: 'strings', attack: 0.22, release: 0.9, cutoff: 2700, gain: 0.429, reverb: 0.48 },
    voices: { kind: 'choir', attack: 0.22, release: 1, gain: 0.475, reverb: 0.6 },
    air: { kind: 'pad', wave: 'triangle', attack: 1.8, release: 2.8, cutoff: 900, detune: 9, gain: 0.316, reverb: 0.6 },
    deep: { kind: 'sub', attack: 0.04, release: 0.5, gain: 0.339 },
    drops: { kind: 'bell', ratio: 5.4, index: 0.4, decay: 0.7, gain: 0.181, pan: 0.4, reverb: 0.5, delay: 0.28 },
    cloth: { kind: 'hat', tone: 1900, decay: 0.014, gain: 0.384, pan: -0.34, reverb: 0.1 },
    drum: { kind: 'tom', tone: 52, decay: 0.9, gain: 0.814, reverb: 0.42 },
    brush: { kind: 'shaker', gain: 0.339, pan: 0.24, reverb: 0.2 },
    cymbal: { kind: 'crash', tone: 4400, decay: 2, gain: 0.316, reverb: 0.5 },
    rise: { kind: 'riser', gain: 0.169, reverb: 0.4 },
  },
  sections: [
    {
      name: 'first drops',
      kind: 'intro',
      bars: 8,
      intensity: 0.12,
      chords: ['i', 'i', 'iv', 'V'],
      parts: {
        cloth: geiger(1.5, 8, 0.6),
        drops: arp({ rate: 6, octave: 6, span: 1, order: 'random', gate: 0.8, vel: 0.26 }),
        air: hold({ octave: 3, voicing: 'open', vel: 0.46, every: 2 }),
        box: melody('-:48 5:8 3:4 1:12 -:24', { octave: 5, vel: 0.4, bars: 8 }),
      },
    },
    {
      name: 'wound up',
      kind: 'verse',
      bars: 16,
      intensity: 0.26,
      chords: [...CHORDS],
      parts: {
        box: melody(TUNE, { octave: 5, vel: 0.54, gate: 0.95 }),
        tines: melody(TUNE, { octave: 6, vel: 0.3, gate: 0.95 }),
        piano: stab(TWO_THREE, { octave: 4, voicing: 'close', gate: 0.7, vel: 0.3 }),
        deep: bassline(ONE, { octave: 1, gate: 0.8, vel: 0.4 }),
        cloth: geiger(7, 10, 0.44),
      },
    },
    {
      name: 'across the square',
      kind: 'verse',
      bars: 16,
      intensity: 0.44,
      chords: [...CHORDS],
      parts: {
        flute: melody(TUNE, { octave: 5, vel: 0.54, gate: 0.96 }),
        box: melody(AGAINST, { octave: 5, vel: 0.36, gate: 0.96 }),
        bow: bassline('x...........|x.......x...', { octave: 2, fifths: 0.4, gate: 0.7, vel: 0.56 }),
        piano: stab(TWO_THREE, { octave: 4, voicing: 'close', gate: 0.7, vel: 0.36 }),
        brush: beat('....x...x...', { vel: 0.4 }),
        deep: bassline(ONE, { octave: 1, gate: 0.8, vel: 0.42 }),
        cloth: geiger(10, 14, 0.4),
      },
    },
    {
      name: 'the puddles look back',
      kind: 'build',
      bars: 8,
      intensity: 0.66,
      chords: ['iv', 'iv', 'i', 'i', 'VI', 'VI', 'V', 'V'],
      parts: {
        strings: melody('4:12 | 6:12 | 5:12 | 3:12 | 6:12 | 1\':12 | 7:12 | 2\':12', { octave: 4, vel: 0.5, gate: 0.99, ramp: [0.6, 1.2] }),
        violin: arp({ rate: 2, octave: 4, span: 2, order: 'up', gate: 0.7, vel: 0.34, ramp: [0.4, 1.15] }),
        voices: hold({ octave: 4, voicing: 'open', vel: 0.36, every: 2 }),
        bow: bassline('x...x...x...', { octave: 2, gate: 0.6, vel: 0.56 }),
        drum: beat('X...........|X...........|X...........|X...........|X.....x.....|X.....x.....|X...x...x...|X.x.x.x.x.xX', { vel: 0.66, ramp: [0.7, 1.15] }),
        brush: beat('x.x.x.x.x.x.', { vel: 0.4, ramp: [0.5, 1.2] }),
        rise: once({ step: 48, dur: 48, vel: 0.6 }),
        cloth: geiger(14, 30, 0.44),
      },
    },
    {
      name: 'everyone who was here',
      kind: 'drop',
      bars: 16,
      intensity: 0.86,
      chords: [...CHORDS],
      parts: {
        violin: melody(TUNE, { octave: 5, vel: 0.64, gate: 0.97 }),
        strings: [melody(TUNE, { octave: 4, vel: 0.5, gate: 0.98 }), hold({ octave: 3, voicing: 'open', vel: 0.3 })],
        voices: [melody(AGAINST, { octave: 4, vel: 0.52, gate: 0.99 }), hold({ octave: 3, voicing: 'close', vel: 0.24 })],
        box: arp({ rate: 2, octave: 5, span: 2, order: 'updown', gate: 0.8, vel: 0.3 }),
        bow: bassline('x...........|x.......x...', { octave: 2, fifths: 0.4, gate: 0.8, vel: 0.66 }),
        piano: stab(TWO_THREE, { octave: 4, voicing: 'open', gate: 0.7, vel: 0.46 }),
        deep: bassline(ONE, { octave: 1, gate: 0.85, vel: 0.6 }),
        drum: beat('X.......x...|X.......x.x.', { vel: 0.78, fillLastBar: 'X...x...xxxx' }),
        brush: beat('....x...x...', { vel: 0.56 }),
        cymbal: beat('x...........|............|............|............|............|............|............|............', { vel: 0.66 }),
        cloth: geiger(18, 18, 0.3),
      },
    },
    {
      name: 'it drips from the rim',
      kind: 'break',
      bars: 8,
      intensity: 0.18,
      chords: [...CHORDS.slice(0, 8)],
      parts: {
        box: melody(DOWN, { octave: 5, vel: 0.44, gate: 0.96 }),
        drops: arp({ rate: 6, octave: 6, span: 1, order: 'random', gate: 0.8, vel: 0.3 }),
        air: hold({ octave: 3, voicing: 'open', vel: 0.5, every: 2 }),
        cloth: geiger(40, 52, 0.34),
      },
    },
    {
      name: 'once more round',
      kind: 'build',
      bars: 8,
      intensity: 0.7,
      chords: ['iv', 'iv', 'i', 'i', 'VI', 'VI', 'V', 'V'],
      parts: {
        flute: melody('6:12 | 4:12 | 5:12 | 1\':12 | 1\':12 | 3\':12 | 2\':12 | 7:12', { octave: 4, vel: 0.5, gate: 0.98, ramp: [0.7, 1.1] }),
        strings: melody('4:12 | 6:12 | 5:12 | 3:12 | 6:12 | 1\':12 | 7:12 | 2\':12', { octave: 4, vel: 0.5, gate: 0.99, ramp: [0.6, 1.2] }),
        violin: arp({ rate: 1, octave: 4, span: 2, order: 'up', gate: 0.7, vel: 0.3, ramp: [0.3, 1.2] }),
        voices: hold({ octave: 4, voicing: 'open', vel: 0.42, every: 2 }),
        bow: bassline('x...x...x...', { octave: 2, gate: 0.6, vel: 0.6 }),
        drum: beat('X...........|X...........|X.....x.....|X.....x.....|X...x...x...|X...x...x...|X.x.x.x.x.x.|XxXxXxXxXXXX', { vel: 0.74, ramp: [0.7, 1.15] }),
        rise: once({ step: 36, dur: 60, vel: 0.66 }),
        cloth: geiger(24, 46, 0.4),
      },
    },
    {
      name: 'umbrella for one',
      kind: 'drop',
      bars: 16,
      intensity: 0.95,
      chords: [...CHORDS],
      parts: {
        violin: melody(TUNE, { octave: 5, vel: 0.68, gate: 0.97 }),
        flute: melody(TUNE, { octave: 6, vel: 0.36, gate: 0.95 }),
        strings: [melody(TUNE, { octave: 4, vel: 0.54, gate: 0.98 }), hold({ octave: 3, voicing: 'open', vel: 0.34 })],
        voices: [melody(AGAINST, { octave: 4, vel: 0.56, gate: 0.99 }), hold({ octave: 3, voicing: 'close', vel: 0.28 })],
        box: arp({ rate: 2, octave: 5, span: 2, order: 'updown', gate: 0.8, vel: 0.34 }),
        bow: bassline('x.......x...|x...x...x...', { octave: 2, fifths: 0.4, gate: 0.8, vel: 0.7 }),
        piano: stab(TWO_THREE, { octave: 4, voicing: 'open', gate: 0.7, vel: 0.5 }),
        deep: bassline(ONE, { octave: 1, gate: 0.85, vel: 0.64 }),
        drum: beat('X.......x...|X...x...x.x.', { vel: 0.84, fillLastBar: 'X...x...XXXX' }),
        brush: beat('....x.x.x.x.', { vel: 0.56 }),
        cymbal: beat('x...........|............|............|............|............|............|............|............', { vel: 0.72 }),
        cloth: geiger(18, 24, 0.3),
      },
    },
    {
      name: 'shut',
      kind: 'outro',
      bars: 8,
      intensity: 0.14,
      chords: [...CHORDS.slice(0, 8)],
      parts: {
        box: melody(DOWN, { octave: 5, vel: 0.42, gate: 0.96, ramp: [1, 0.55] }),
        air: hold({ octave: 3, voicing: 'open', vel: 0.44, every: 2 }),
        cloth: geiger(16, 2, 0.44),
      },
    },
  ],
  loopFrom: 1,
});
