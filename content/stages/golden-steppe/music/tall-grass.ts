import { arp, beat, composition, hold, melody, riff, strum } from '@prismfall/sdk';

/**
 * "Tall Grass": lying in it, looking up, A major in three at 88 BPM. A guitar rolls each chord
 * like one sway of the stems, a cello sings the tune low down and a flute takes it up an octave
 * the second time; strings swell and fall with the gusts, a dulcimer scatters seed over the top,
 * and somewhere off across the plain a single drum keeps a horse's walking pace. Original
 * composition for Prismfall.
 */

/** The sway: six eighths up the chord and back, one roll to the bar. */
const SWAY = 'x.x.x.x.x.x.';
const SWAY_DEGREES = [1, 5, 8, 10, 8, 5];
/** The tune (16 bars: I I IV IV V V I I, vi vi IV IV ii V I I): a long note and a short one, then the answer. */
const TUNE = "5:8 3:4 | 1:6 2:2 3:4 | 4:8 6:4 | 1':6 6:2 4:4 | 5:8 7:4 | 2':6 7:2 5:4 | 3:4 5:4 1':4 | 1':12 | 6:8 1':4 | 3':6 1':2 6:4 | 6:8 4':4 | 2':6 1':2 6:4 | 2:4 4:4 6:4 | 7:8 2':4 | 1':6 5:2 3:4 | 1:12";
const CHORDS = ['I', 'I', 'IV', 'IV', 'V', 'V', 'I', 'I', 'vi', 'vi', 'IV', 'IV', 'ii', 'V', 'I', 'I'];
/** The cello's long notes under the flute: a third or a fifth of each chord. */
const UNDER = "3:12 | 3:12 | 6:12 | 6:12 | 7:12 | 7:12 | 5:12 | 5:12 | 1':12 | 1':12 | 6:12 | 6:12 | 4:12 | 7:12 | 5:12 | 3:12";
/** The bass, written out so every chord but the second is played below the keynote. */
const ROOTS: Record<string, string> = { I: '1', ii: '2', IV: '4,', V: '5,', vi: '6,' };
const roots = (chords: readonly string[]): string => chords.map((chord) => `${ROOTS[chord] as string}:12`).join(' | ');

export default composition({
  id: 'golden-steppe-tall-grass',
  title: 'Tall Grass',
  bpm: 88,
  beatsPerBar: 3,
  key: 'A',
  scale: 'major',
  swing: 0.05,
  space: { decay: 3.2, wet: 0.3, damping: 0.4 },
  stinger: 'guitar',
  instruments: {
    guitar: { kind: 'guitar', decay: 1.3, cutoff: 3800, gain: 0.836, pan: -0.2, reverb: 0.3 },
    cello: { kind: 'lead', wave: 'sawtooth', cutoff: 950, resonance: 1.1, envAmount: 0.5, attack: 0.12, decay: 2, release: 0.4, gain: 0.54, pan: 0.1, reverb: 0.5, glide: 0.1 },
    flute: { kind: 'flute', index: 1.2, attack: 0.07, release: 0.3, gain: 0.513, pan: 0.2, reverb: 0.6, delay: 0.15, glide: 0.05 },
    strings: { kind: 'strings', wave: 'sawtooth', voices: 5, detune: 12, cutoff: 1400, attack: 1.2, release: 2.6, gain: 0.256, reverb: 0.65, layer: 0.25 },
    choir: { kind: 'choir', attack: 1.4, release: 2.8, gain: 0.162, reverb: 0.8, layer: 0.5 },
    dulcimer: { kind: 'guitar', decay: 0.5, cutoff: 5200, detune: 6, gain: 0.594, pan: 0.3, reverb: 0.35, delay: 0.15, layer: 0.35 },
    seeds: { kind: 'bell', ratio: 5.6, index: 0.7, decay: 1.6, gain: 0.162, pan: -0.3, reverb: 0.75, delay: 0.4, layer: 0.3 },
    bass: { kind: 'bass', wave: 'triangle', cutoff: 420, envAmount: 1.2, decay: 0.3, gain: 0.755 },
    hoof: { kind: 'tom', tone: 74, decay: 0.3, gain: 0.405, reverb: 0.4, layer: 0.3 },
    rustle: { kind: 'shaker', tone: 4400, decay: 0.14, gain: 0.243, pan: 0.25, reverb: 0.35 },
  },
  sections: [
    {
      name: 'the wind first',
      kind: 'intro',
      bars: 8,
      intensity: 0.18,
      chords: ['I', 'I', 'IV', 'IV', 'I', 'I', 'V', 'V'],
      parts: {
        guitar: riff(SWAY, SWAY_DEGREES, { octave: 2, gate: 1.6, vel: 0.58, ramp: [0.7, 1] }),
        rustle: beat('....x...x...', { vel: 0.44, ramp: [0.5, 1] }),
      },
    },
    {
      name: 'seed heads',
      kind: 'verse',
      bars: 16,
      intensity: 0.38,
      chords: CHORDS,
      parts: {
        cello: melody(TUNE, { octave: 2, vel: 0.54 }),
        guitar: riff(SWAY, SWAY_DEGREES, { octave: 2, gate: 1.6, vel: 0.5 }),
        bass: melody(roots(CHORDS), { octave: 2, gate: 0.9, vel: 0.6 }),
        rustle: beat('....x...x...', { vel: 0.44 }),
      },
    },
    {
      name: 'a mare and her foal',
      kind: 'verse',
      bars: 16,
      intensity: 0.5,
      chords: CHORDS,
      parts: {
        flute: melody(TUNE, { octave: 4, vel: 0.5 }),
        cello: melody(UNDER, { octave: 2, gate: 0.95, vel: 0.46 }),
        strings: hold({ octave: 3, voicing: 'open', vel: 0.38, every: 2 }),
        guitar: riff(SWAY, SWAY_DEGREES, { octave: 2, gate: 1.6, vel: 0.5 }),
        bass: melody(roots(CHORDS), { octave: 2, gate: 0.9, vel: 0.6 }),
        hoof: beat('x...........', { vel: 0.6 }),
        rustle: beat('....x...x...', { vel: 0.44 }),
      },
    },
    {
      name: 'the gust',
      kind: 'build',
      bars: 8,
      intensity: 0.64,
      chords: ['IV', 'IV', 'V', 'V', 'IV', 'IV', 'V', 'V'],
      parts: {
        strings: hold({ octave: 3, voicing: 'spread', vel: 0.44 }),
        guitar: strum('D...d...d...', { octave: 2, voicing: 'open', gate: 3, vel: 0.5, spread: 0.4 }),
        dulcimer: arp({ rate: 2, octave: 3, span: 2, order: 'up', vel: 0.4, gate: 1.4, ramp: [0.5, 1] }),
        flute: melody("4:12 | 6:8 1':4 | 5:12 | 7:8 2':4 | 6:12 | 1':8 4':4 | 2':12 | 5':8 4':2 2':2", { octave: 4, vel: 0.46 }),
        cello: melody("4:12 | 4:12 | 5:12 | 5:12 | 6:12 | 6:12 | 7:12 | 7:6 5:6", { octave: 2, gate: 0.95, vel: 0.5 }),
        bass: melody(roots(['IV', 'IV', 'V', 'V', 'IV', 'IV', 'V', 'V']), { octave: 2, gate: 0.9, vel: 0.62 }),
        hoof: beat('x.......x...', { vel: 0.6, ramp: [0.6, 1] }),
        rustle: beat('x...x...x...', { vel: 0.44, ramp: [0.5, 1] }),
      },
    },
    {
      name: 'tall grass',
      kind: 'drop',
      bars: 16,
      intensity: 0.84,
      chords: CHORDS,
      parts: {
        cello: melody(TUNE, { octave: 2, vel: 0.56 }),
        flute: melody(TUNE, { octave: 4, vel: 0.5 }),
        strings: hold({ octave: 3, voicing: 'spread', vel: 0.44 }),
        choir: hold({ octave: 3, voicing: 'open', vel: 0.38, every: 2 }),
        guitar: riff(SWAY, SWAY_DEGREES, { octave: 2, gate: 1.6, vel: 0.54 }),
        dulcimer: arp({ rate: 2, octave: 3, span: 2, order: 'updown', vel: 0.44, gate: 1.2, accent: 0.2 }),
        seeds: arp({ rate: 4, octave: 4, span: 1, order: 'random', vel: 0.3, gate: 2 }),
        bass: melody(roots(CHORDS), { octave: 2, gate: 0.9, vel: 0.66 }),
        hoof: beat('x.......x...', { vel: 0.66 }),
        rustle: beat('....x...x...', { vel: 0.46 }),
      },
    },
    {
      name: 'lying in it',
      kind: 'break',
      bars: 8,
      intensity: 0.22,
      chords: ['vi', 'vi', 'IV', 'IV', 'I', 'I', 'V', 'V'],
      parts: {
        guitar: riff(SWAY, SWAY_DEGREES, { octave: 2, gate: 1.6, vel: 0.46 }),
        cello: melody("3':12 | 1':12 | 6:12 | 4:12 | 5:12 | 3:12 | 2:12 | 7,:12", { octave: 2, gate: 0.95, vel: 0.46 }),
        seeds: melody("-:12 | 3':8 1':4 | -:12 | 1':8 6:4 | -:12 | 5:8 3:4 | -:12 | 2':8 7:4", { octave: 4, vel: 0.36 }),
        bass: melody(roots(['vi', 'vi', 'IV', 'IV', 'I', 'I', 'V', 'V']), { octave: 2, gate: 0.9, vel: 0.54 }),
        rustle: beat('....x...x...', { vel: 0.36 }),
      },
    },
    {
      name: 'the whole plain moves',
      kind: 'drop',
      bars: 16,
      intensity: 0.9,
      chords: CHORDS,
      parts: {
        cello: melody(TUNE, { octave: 2, vel: 0.58 }),
        flute: melody(TUNE, { octave: 4, vel: 0.52 }),
        strings: [hold({ octave: 3, voicing: 'spread', vel: 0.44 }), melody(UNDER, { octave: 4, gate: 0.95, vel: 0.36 })],
        choir: hold({ octave: 3, voicing: 'open', vel: 0.4 }),
        guitar: riff(SWAY, SWAY_DEGREES, { octave: 2, gate: 1.6, vel: 0.56 }),
        dulcimer: arp({ rate: 1, octave: 3, span: 2, order: 'pendulum', vel: 0.42, gate: 1.2, accent: 0.25 }),
        seeds: arp({ rate: 2, octave: 4, span: 1, order: 'random', vel: 0.3, gate: 2 }),
        bass: melody(roots(CHORDS), { octave: 2, gate: 0.9, vel: 0.68 }),
        hoof: beat('x.......x...', { vel: 0.7 }),
        rustle: beat('x...x...x...', { vel: 0.46 }),
      },
    },
    {
      name: 'evening',
      kind: 'outro',
      bars: 8,
      intensity: 0.26,
      chords: ['I', 'I', 'IV', 'IV', 'V', 'V', 'I', 'I'],
      parts: {
        guitar: riff(SWAY, SWAY_DEGREES, { octave: 2, gate: 1.6, vel: 0.48, ramp: [1, 0.5] }),
        cello: melody("5:8 3:4 | 1:12 | 4:8 6:4 | 4:12 | 5:8 7:4 | 5:12 | 3:4 2:4 1:4 | 1:12", { octave: 2, vel: 0.5, ramp: [1, 0.6] }),
        bass: melody(roots(['I', 'I', 'IV', 'IV', 'V', 'V', 'I', 'I']), { octave: 2, gate: 0.9, vel: 0.56 }),
        rustle: beat('....x...x...', { vel: 0.4, ramp: [1, 0.3] }),
      },
    },
  ],
  loopFrom: 1,
});
