import { arp, beat, composition, hold, melody, once, riff, stab } from '@prismfall/sdk';

/**
 * "Reef Rush Hour": dusk on the reef, when the day fish hurry home and the night fish come out,
 * E major at 126 BPM. Two guitars lock into one figure, each playing in the other's gaps; a bass
 * bounces from root to fifth to octave under an iron bell, shakers and two small drums, a flute
 * sings the verse off the beat, and when the whole reef is on the move a horn section answers the
 * chorus with the one lick it knows. In the middle the cleaner station is open and only the two
 * guitars talk. Original composition for Prismfall.
 */

/** The high guitar: three hits in the space of two beats, twice a bar; two shapes that alternate. */
const HIGH = 'x..x..x.x..x..x.';
const HIGH_DEGREES = [3, 5, 3, 1, 3, 5, 3, 5, 8, 5, 3, 1];
/** The low guitar plays where the high one rests, so the two together run in sixteenths. */
const LOW = '..x.x..x..x.x..x';
const LOW_DEGREES = [5, 8, 10, 8, 5, 3];
/** The iron bell: seven strokes spread over the bar, on two pitches. */
const IRON = "1':2 5:2 5:3 1':2 5:2 5:2 5:3";
const VERSE = ['I', 'IV', 'V', 'IV'];
const CHORUS = ['vi', 'IV', 'I', 'V', 'vi', 'IV', 'V', 'I'];
const BRIDGE = ['ii', 'V', 'ii', 'V', 'IV', 'IV', 'V', 'V'];
/** The verse tune (8 bars over I IV V IV twice): it waits an eighth, says three notes and answers itself. */
const VERSE_TUNE = "-:2 5:2 5:2 6:2 5:4 3:4 | -:2 4:2 4:2 6:2 1':4 6:4 | -:2 5:2 5:2 7:2 2':4 7:4 | 1':4 6:4 4:8 | -:2 5:2 5:2 6:2 5:4 1':4 | -:2 6:2 6:2 1':2 4':4 1':4 | 5':4 2':4 7:4 5:4 | 4:4 6:4 1':8";
/** The chorus tune (8 bars: vi IV I V, vi IV V I): a long high note, then the way down. */
const CHORUS_TUNE = "3':6 1':2 6:4 1':4 | 1':6 6:2 4:8 | 5:4 3:4 5:4 1':4 | 2':6 7:2 5:8 | 3':6 1':2 6:4 3':4 | 4':6 3':2 1':8 | 2':4 7:4 2':4 5':4 | 3':8 1':8";
/** The horns' answers in the chorus's gaps, and a run up to each turnaround. */
const LICK = "-:8 6:2 6:2 -:2 6:2 | -:8 4:2 4:2 -:2 6:2 | -:8 5:2 5:2 -:2 3:2 | 5:2 7:2 2':2 7:2 5:4 -:4 | -:8 6:2 6:2 -:2 1':2 | -:8 4:2 4:2 -:2 6:2 | 5:2 7:2 2':2 5':2 2':4 -:4 | 3':2 -:2 3':2 -:2 1':4 -:4";
/** The bass, written out: root, a breath, root and fifth, then fifth, octave and fifth again. */
const BOUNCE: Record<string, readonly [string, string, string]> = { I: ['1', '5', "1'"], ii: ['2', '6', "2'"], IV: ['4', "1'", "4'"], V: ['5', "2'", "5'"], vi: ['6,', '3', '6'] };
const bounce = (chords: readonly string[]): string => chords.map((chord) => BOUNCE[chord] as readonly [string, string, string]).map(([root, fifth, octave]) => `${root}:3 -:1 ${root}:2 ${fifth}:2 -:2 ${fifth}:2 ${octave}:2 ${fifth}:2`).join(' | ');
const roots = (chords: readonly string[]): string => chords.map((chord) => `${(BOUNCE[chord] as readonly [string, string, string])[0]}:16`).join(' | ');

export default composition({
  id: 'coral-shallows-reef-rush-hour',
  title: 'Reef Rush Hour',
  bpm: 126,
  beatsPerBar: 4,
  key: 'E',
  scale: 'major',
  swing: 0.06,
  space: { decay: 1.9, wet: 0.24, damping: 0.5 },
  stinger: 'high',
  instruments: {
    high: { kind: 'guitar', decay: 0.5, cutoff: 5200, gain: 0.52, pan: -0.3, reverb: 0.22, delay: 0.08 },
    low: { kind: 'guitar', decay: 0.4, cutoff: 3600, gain: 0.5, pan: 0.3, reverb: 0.2 },
    flute: { kind: 'flute', index: 1.1, attack: 0.04, release: 0.14, gain: 0.46, pan: 0.1, reverb: 0.4, delay: 0.1, glide: 0.02 },
    horns: { kind: 'brass', voices: 3, detune: 8, cutoff: 1900, attack: 0.02, release: 0.1, sustain: 0.7, gain: 0.44, pan: -0.1, reverb: 0.3, layer: 0.45 },
    organ: { kind: 'organ', voices: 3, cutoff: 2600, attack: 0.02, release: 0.2, gain: 0.2, pan: 0.15, reverb: 0.3, layer: 0.3 },
    bubbles: { kind: 'mallet', ratio: 4, index: 0.9, decay: 0.5, gain: 0.26, pan: 0.2, reverb: 0.5, delay: 0.25, layer: 0.25 },
    bass: { kind: 'bass', wave: 'triangle', cutoff: 520, envAmount: 1.6, decay: 0.16, gain: 0.82 },
    kick: { kind: 'kick', tone: 92, decay: 0.2, gain: 0.7 },
    rim: { kind: 'perc', gain: 0.3, pan: 0.15, reverb: 0.2 },
    iron: { kind: 'perc', gain: 0.24, pan: 0.35, reverb: 0.15 },
    shaker: { kind: 'shaker', tone: 6200, decay: 0.05, gain: 0.27, pan: -0.25 },
    drum: { kind: 'tom', tone: 208, decay: 0.12, gain: 0.34, pan: 0.25, reverb: 0.2, layer: 0.3 },
    lowDrum: { kind: 'tom', tone: 147, decay: 0.16, gain: 0.36, pan: 0.1, reverb: 0.2, layer: 0.3 },
    splash: { kind: 'crash', tone: 5200, decay: 0.6, gain: 0.2, reverb: 0.4 },
  },
  sections: [
    {
      name: 'first ones home',
      kind: 'intro',
      bars: 8,
      intensity: 0.22,
      chords: VERSE,
      parts: {
        low: riff(LOW, LOW_DEGREES, { octave: 3, gate: 1.4, vel: 0.56, ramp: [0.6, 1] }),
        shaker: beat('x.x.x.x.x.x.x.x.', { vel: 0.42, ramp: [0.3, 1] }),
        iron: melody(['-:64', IRON, IRON, IRON, IRON].join(' | '), { octave: 5, vel: 0.4, ramp: [0.5, 1] }),
        bass: melody('-:64 | -:32 | 5:3 -:1 5:2 5:2 -:2 5:2 6:2 7:2 | 5:8 5:2 6:2 7:2 5:2', { octave: 2, gate: 0.7, vel: 0.6 }),
      },
    },
    {
      name: 'the changeover',
      kind: 'verse',
      bars: 16,
      intensity: 0.42,
      chords: VERSE,
      parts: {
        high: riff(HIGH, HIGH_DEGREES, { octave: 4, gate: 1.2, vel: 0.54 }),
        low: riff(LOW, LOW_DEGREES, { octave: 3, gate: 1.4, vel: 0.5 }),
        bass: melody(bounce(VERSE), { octave: 2, gate: 0.75, vel: 0.66 }),
        kick: beat('x.......x.....x.', { vel: 0.74 }),
        rim: beat('....x..x....x...', { vel: 0.56 }),
        shaker: beat('xoxoxoxoxoxoxoxo', { vel: 0.44 }),
        iron: melody(IRON, { octave: 5, vel: 0.4 }),
      },
    },
    {
      name: 'everybody out',
      kind: 'verse',
      bars: 16,
      intensity: 0.54,
      chords: VERSE,
      parts: {
        flute: melody(VERSE_TUNE, { octave: 4, gate: 0.85, vel: 0.54 }),
        high: riff(HIGH, HIGH_DEGREES, { octave: 4, gate: 1.2, vel: 0.5 }),
        low: riff(LOW, LOW_DEGREES, { octave: 3, gate: 1.4, vel: 0.5 }),
        organ: hold({ octave: 3, voicing: 'close', vel: 0.4 }),
        bass: melody(bounce(VERSE), { octave: 2, gate: 0.75, vel: 0.68 }),
        kick: beat('x.......x.....x.', { vel: 0.76 }),
        rim: beat('....x..x....x...', { vel: 0.58 }),
        shaker: beat('xoxoxoxoxoxoxoxo', { vel: 0.46 }),
        iron: melody(IRON, { octave: 5, vel: 0.42 }),
        drum: beat('..x...xx..x...x.', { vel: 0.56 }),
        lowDrum: beat('....x.......x.xx', { vel: 0.56 }),
      },
    },
    {
      name: 'the current picks up',
      kind: 'build',
      bars: 8,
      intensity: 0.66,
      chords: BRIDGE,
      parts: {
        high: riff(HIGH, HIGH_DEGREES, { octave: 4, gate: 1.2, vel: 0.5, ramp: [0.8, 1] }),
        low: riff(LOW, LOW_DEGREES, { octave: 3, gate: 1.4, vel: 0.5 }),
        horns: [stab('x.....x.........', { octave: 3, voicing: 'close', gate: 1.6, vel: 0.44 }), melody("-:64 | -:32 | -:16 | 5:2 7:2 2':2 7:2 5:2 7:2 2':2 5':2", { octave: 3, gate: 0.8, vel: 0.52 })],
        flute: melody("2:8 4:8 | 5:8 7:8 | 4:8 6:8 | 7:8 2':8 | 6:8 1':8 | 4':12 1':4 | 2':8 7:8 | 5':16", { octave: 4, gate: 0.95, vel: 0.5 }),
        bass: melody(bounce(BRIDGE), { octave: 2, gate: 0.75, vel: 0.68 }),
        kick: beat('x...x...x...x...', { vel: 0.74, ramp: [0.7, 1] }),
        rim: beat('....x..x....x...', { vel: 0.58, fillLastBar: '....x..x..x.xxxx' }),
        shaker: beat('xxxxxxxxxxxxxxxx', { vel: 0.4, ramp: [0.5, 1] }),
        iron: melody(IRON, { octave: 5, vel: 0.42 }),
        drum: beat('..x...xx..x...x.', { vel: 0.56, ramp: [0.6, 1] }),
        lowDrum: beat('....x.......x.xx', { vel: 0.56, ramp: [0.6, 1] }),
      },
    },
    {
      name: 'reef rush hour',
      kind: 'drop',
      bars: 16,
      intensity: 0.86,
      chords: CHORUS,
      parts: {
        splash: once({ dur: 4, vel: 0.6 }),
        flute: melody(CHORUS_TUNE, { octave: 4, gate: 0.9, vel: 0.56 }),
        horns: melody(LICK, { octave: 3, gate: 0.8, vel: 0.52 }),
        high: riff(HIGH, HIGH_DEGREES, { octave: 4, gate: 1.2, vel: 0.52 }),
        low: riff(LOW, LOW_DEGREES, { octave: 3, gate: 1.4, vel: 0.52 }),
        organ: hold({ octave: 3, voicing: 'close', vel: 0.44 }),
        bass: melody(bounce(CHORUS), { octave: 2, gate: 0.75, vel: 0.72 }),
        kick: beat('x...x...x...x.x.', { vel: 0.8 }),
        rim: beat('....x..x....x...', { vel: 0.62 }),
        shaker: beat('xoxxxoxxxoxxxoxx', { vel: 0.46 }),
        iron: melody(IRON, { octave: 5, vel: 0.44 }),
        drum: beat('..x...xx..x...x.', { vel: 0.6 }),
        lowDrum: beat('....x.......x.xx', { vel: 0.6 }),
      },
    },
    {
      name: 'the cleaner station',
      kind: 'break',
      bars: 8,
      intensity: 0.24,
      chords: VERSE,
      parts: {
        high: riff(HIGH, HIGH_DEGREES, { octave: 4, gate: 1.2, vel: 0.46 }),
        low: riff(LOW, LOW_DEGREES, { octave: 3, gate: 1.4, vel: 0.46 }),
        bass: melody(roots(VERSE), { octave: 2, gate: 0.9, vel: 0.56 }),
        bubbles: arp({ rate: 4, octave: 5, span: 1, order: 'random', vel: 0.36, gate: 1.5 }),
        shaker: beat('..x...x...x...x.', { vel: 0.34 }),
      },
    },
    {
      name: 'night shift coming on',
      kind: 'drop',
      bars: 16,
      intensity: 0.92,
      chords: CHORUS,
      parts: {
        splash: once({ dur: 4, vel: 0.6 }),
        flute: melody(CHORUS_TUNE, { octave: 4, gate: 0.9, vel: 0.56 }),
        horns: [melody(LICK, { octave: 3, gate: 0.8, vel: 0.54 }), melody('-:128 | ' + CHORUS_TUNE, { octave: 3, gate: 0.9, vel: 0.4 })],
        high: riff(HIGH, HIGH_DEGREES, { octave: 4, gate: 1.2, vel: 0.54 }),
        low: riff(LOW, LOW_DEGREES, { octave: 3, gate: 1.4, vel: 0.54 }),
        organ: hold({ octave: 3, voicing: 'close', vel: 0.46 }),
        bubbles: arp({ rate: 2, octave: 5, span: 1, order: 'random', vel: 0.32, gate: 1.5 }),
        bass: melody(bounce(CHORUS), { octave: 2, gate: 0.75, vel: 0.74 }),
        kick: beat('x...x...x...x.x.', { vel: 0.82 }),
        rim: beat('....x..x....x...', { vel: 0.64, fillLastBar: '....x..x..x.xxxx' }),
        shaker: beat('xoxxxoxxxoxxxoxx', { vel: 0.48 }),
        iron: melody(IRON, { octave: 5, vel: 0.44 }),
        drum: beat('..x...xx..x...x.', { vel: 0.62 }),
        lowDrum: beat('....x.......x.xx', { vel: 0.62 }),
      },
    },
    {
      name: 'last ones in',
      kind: 'outro',
      bars: 8,
      intensity: 0.3,
      chords: VERSE,
      parts: {
        low: riff(LOW, LOW_DEGREES, { octave: 3, gate: 1.4, vel: 0.5, ramp: [1, 0.6] }),
        flute: melody("-:2 5:2 5:2 6:2 5:4 3:4 | -:16 | -:2 5:2 5:2 7:2 2':4 7:4 | -:16 | -:2 5:2 5:2 6:2 5:4 1':4 | -:16 | -:32", { octave: 4, gate: 0.85, vel: 0.48 }),
        bass: melody(bounce(VERSE), { octave: 2, gate: 0.75, vel: 0.6 }),
        kick: beat('x.......x.......', { vel: 0.66, ramp: [1, 0.6] }),
        shaker: beat('xoxoxoxoxoxoxoxo', { vel: 0.42, ramp: [1, 0.3] }),
        iron: melody(IRON, { octave: 5, vel: 0.38, ramp: [1, 0.4] }),
      },
    },
  ],
  loopFrom: 1,
});
