import { beat, composition, hold, melody, once, riff } from '@prismfall/sdk';
import { STILLE, later, plainHunt, strap, struck, sung } from '../carols';

/**
 * "Silent Night" as it was first heard: for two voices and a guitar, in the church of a village on the
 * river Salzach, on Christmas Eve of 1818. The guitar begins alone. Two voices sing, a third or a
 * sixth apart; then the whole village; then, at midnight, everybody and the bells, which ring their
 * changes in fives across the song's threes and never disturb it. Nothing in it is in a hurry: a
 * track to breathe in.
 *
 * The tune: Franz Xaver Gruber, 1818. This setting was made for Prismfall.
 */

const CHORDS = ['I', 'I', 'I', 'I', 'V', 'V7', 'I', 'I', 'IV', 'IV', 'I', 'I', 'IV', 'IV', 'I', 'I', 'V', 'V7', 'I', 'vi', 'I', 'V7', 'I', 'I'];
/** The thumb on the low strings, three fingers above it. */
const PICKED = [1, 5, 8, 10, 8, 5] as const;
const FULLER = [1, 5, 8, 10, 12, 10] as const;

const HORNS = '1:12 | 1:8 2:4 | 3:12 | 3:8 4:4 | 4:12 | 2:12 | 3:12 | 1:8 7,:4 | 6,:12 | 1:12 | 3:8 2:4 | 1:12 | 6,:12 | 1:8 4:4 | 3:12 | 1:8 3:4 | 4:12 | 2:8 4:4 | 3:12 | 1:8 2:4 | 3:12 | 2:8 7,:4 | 1:12 | 1:12';
const GROUND = '1:12 | 1:12 | 1:12 | 3:8 1:4 | 5,:12 | 5,:8 7,:4 | 1:12 | 1:8 3:4 | 4:12 | 4:8 6,:4 | 1:12 | 1:8 3:4 | 4:12 | 4:8 6,:4 | 1:12 | 3:8 1:4 | 5,:12 | 5,:8 7,:4 | 1:12 | 6,:12 | 5,:12 | 5,:12 | 1:12 | 1:12';

/** Five bells without a half tone between them, one a beat. */
const TOWER = ['1', '2', '3', '5', '6'] as const;
const ROUNDS = plainHunt(15).flat().map((n) => `${TOWER[n - 1]}:4`).join(' ');

export default composition({
  id: 'christmas-eve-silent-night',
  title: 'Silent Night, 1818',
  bpm: 84,
  beatsPerBar: 3,
  key: 'D',
  scale: 'major',
  swing: 0,
  space: { decay: 5.2, wet: 0.42, damping: 0.42 },
  stinger: 'box',
  instruments: {
    guitar: { kind: 'guitar', decay: 1.7, cutoff: 2500, gain: 0.78, pan: -0.12, reverb: 0.35 },
    first: { kind: 'flute', index: 0.8, attack: 0.08, release: 0.3, glide: 0.03, gain: 0.76, pan: -0.2, reverb: 0.55 },
    second: { kind: 'lead', wave: 'triangle', voices: 1, cutoff: 1500, envAmount: 0.4, resonance: 0.7, attack: 0.07, decay: 0.4, release: 0.3, glide: 0.03, gain: 0.78, pan: 0.24, reverb: 0.5 },
    high: { kind: 'choir', attack: 0.16, release: 0.7, gain: 0.55, pan: -0.24, reverb: 0.8 },
    low: { kind: 'choir', attack: 0.18, release: 0.7, gain: 0.5, pan: 0.28, reverb: 0.8 },
    violins: { kind: 'strings', wave: 'sawtooth', voices: 4, detune: 10, cutoff: 2600, attack: 0.12, release: 0.6, gain: 0.53, pan: -0.2, reverb: 0.6 },
    strings: { kind: 'strings', wave: 'sawtooth', voices: 4, detune: 11, cutoff: 1300, attack: 0.7, release: 1.8, gain: 0.5, pan: 0.12, reverb: 0.65 },
    horns: { kind: 'brass', voices: 3, detune: 6, cutoff: 950, resonance: 0.7, attack: 0.16, release: 0.6, sustain: 0.9, gain: 0.55, pan: 0.3, reverb: 0.65 },
    box: { kind: 'bell', ratio: 4, index: 0.7, decay: 1.8, gain: 0.5, pan: 0.2, reverb: 0.6, delay: 0.18 },
    bells: { kind: 'bell', ratio: 2.76, index: 1.1, decay: 3.4, gain: 0.25, pan: 0.44, reverb: 1 },
    great: { kind: 'bell', ratio: 2.76, index: 1.5, decay: 6, gain: 0.45, pan: -0.16, reverb: 0.95 },
    bass: { kind: 'bass', wave: 'triangle', cutoff: 360, envAmount: 0.9, decay: 0.4, attack: 0.02, release: 0.3, gain: 0.68, reverb: 0.15 },
    drum: { kind: 'tom', tone: 62, decay: 0.7, gain: 0.76, reverb: 0.55 },
    brush: { kind: 'shaker', tone: 5200, decay: 0.12, gain: 0.55, pan: -0.2, reverb: 0.3 },
    strap: { kind: 'bell', ratio: 1.41, index: 1.4, decay: 0.18, gain: 0.18, pan: 0.36, reverb: 0.5 },
    fall: { kind: 'impact', gain: 0.33, reverb: 0.8 },
  },
  sections: [
    {
      name: 'a guitar',
      kind: 'intro',
      bars: 4,
      intensity: 0.14,
      chords: ['I', 'I', 'V7', 'I'],
      parts: {
        guitar: riff('x.x.x.x.x.x.', PICKED, { octave: 2, gate: 1.6, vel: 0.62 }),
        strings: hold({ octave: 4, voicing: 'open', vel: 0.3, every: 2 }),
        strap: strap('............|......o.....|............|..o.........', { vel: 0.36 }),
      },
    },
    {
      name: 'two voices',
      kind: 'verse',
      bars: 24,
      intensity: 0.3,
      chords: CHORDS,
      parts: {
        guitar: riff('x.x.x.x.x.x.', PICKED, { octave: 2, gate: 1.6, vel: 0.6 }),
        first: sung(STILLE.high, { octave: 4, vel: 0.62, gate: 0.94 }),
        second: later(8, sung(STILLE.low.slice(8), { octave: 4, vel: 0.5, gate: 0.94 })),
        strings: later(16, hold({ octave: 3, voicing: 'open', vel: 0.34 })),
        great: melody('1:144 | 1:144', { octave: 3, vel: 0.36 }),
      },
    },
    {
      name: 'the village',
      kind: 'verse',
      bars: 24,
      intensity: 0.52,
      chords: CHORDS,
      parts: {
        guitar: riff('x.x.x.x.x.x.', FULLER, { octave: 2, gate: 1.1, vel: 0.6 }),
        high: sung(STILLE.high, { octave: 4, vel: 0.6, gate: 0.96 }),
        low: sung(STILLE.low, { octave: 4, vel: 0.54, gate: 0.96 }),
        box: sung(STILLE.high, { octave: 5, vel: 0.38 }),
        strings: hold({ octave: 3, voicing: 'open', vel: 0.42 }),
        bass: melody(GROUND, { octave: 2, gate: 0.92, vel: 0.52 }),
        brush: beat('....x...x...', { vel: 0.46 }),
        great: melody('1:144 | 1:144', { octave: 3, vel: 0.42 }),
      },
    },
    {
      name: 'snow',
      kind: 'break',
      bars: 8,
      intensity: 0.18,
      chords: ['IV', 'IV', 'I', 'I', 'IV', 'I', 'V7', 'V7'],
      parts: {
        guitar: riff('x.x.x.x.x.x.', PICKED, { octave: 2, gate: 1.6, vel: 0.52 }),
        box: melody("6:12 | 1':12 | 5:12 | -:12 | 6:12 | 3:12 | 2:12 | -:12", { octave: 5, vel: 0.44 }),
        strings: hold({ octave: 3, voicing: 'open', vel: 0.4 }),
        strap: strap('............|......o.o...|............|..o.........', { vel: 0.4 }),
      },
    },
    {
      name: 'midnight',
      kind: 'drop',
      bars: 24,
      intensity: 0.86,
      chords: CHORDS,
      parts: {
        guitar: riff('x.x.x.x.x.x.', FULLER, { octave: 2, gate: 1.1, vel: 0.68 }),
        high: sung(STILLE.high, { octave: 4, vel: 0.74, gate: 0.96 }),
        low: sung(STILLE.low, { octave: 4, vel: 0.66, gate: 0.96 }),
        violins: sung(STILLE.high, { octave: 5, vel: 0.56, gate: 0.97 }),
        horns: melody(HORNS, { octave: 3, vel: 0.62, gate: 0.98 }),
        strings: hold({ octave: 3, voicing: 'spread', vel: 0.5 }),
        // Five beats a row, over the three of the song.
        bells: melody(ROUNDS, { octave: 5, vel: 0.5 }),
        bass: melody(GROUND, { octave: 2, gate: 0.94, vel: 0.68 }),
        drum: beat('x...........|x.......x...', { vel: 0.62 }),
        brush: beat('....x...x...', { vel: 0.56 }),
        great: melody('1:144 | 1:144', { octave: 3, vel: 0.62 }),
        fall: once({ step: 0, dur: 16, vel: 0.7 }),
      },
    },
    {
      name: 'the guitar again',
      kind: 'outro',
      bars: 8,
      intensity: 0.16,
      chords: ['I', 'vi', 'IV', 'I', 'ii', 'V7', 'I', 'I'],
      parts: {
        guitar: riff('x.x.x.x.x.x.', PICKED, { octave: 2, gate: 1.6, vel: 0.58, ramp: [1, 0.8] }),
        first: melody("1':4 5:4 3:4 | 6:12 | 6:8 4:4 | 5:12 | 4:8 2:4 | 7,:12 | 1:24", { octave: 4, vel: 0.5, gate: 0.94 }),
        strings: hold({ octave: 3, voicing: 'open', vel: 0.36 }),
        great: melody('1:96', { octave: 3, vel: 0.36 }),
        strap: struck(103, beat('............|............|......o.....|............', { vel: 0.3 })),
      },
    },
  ],
  loopFrom: 1,
});
