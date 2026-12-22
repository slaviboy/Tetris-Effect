import { arp, beat, composition, euclid, hold, melody, once, riff } from '@prismfall/sdk';

/**
 * "Orrery": a brass model of the heavens, wound up and let go, Ab major in six at 108 BPM. A harp
 * turns one arpeggio per bar like the big wheel, a celesta plays the tune in long-short steps, and
 * the smaller wheels run at their own rates: a music box whose five notes take five bars to come
 * round, a sparkle that takes seven, ticks every five and seven sixteenths; a horn holds one note
 * a bar for the slow planets. Original composition for Prismfall.
 */

/** The tune (8 bars: I IV V I, vi IV ii V): a long note and a short one, twice a bar. */
const TUNE = "5:8 3:4 1':8 7:4 | 6:8 4:4 1':8 6:4 | 7:8 5:4 2':8 1':4 | 1':12 5:8 3:4 | 6:8 1':4 3':8 1':4 | 4':8 3':4 1':8 6:4 | 2':8 1':4 6:8 4:4 | 5:8 7:4 2':12";
const TUNE_CHORDS = ['I', 'IV', 'V', 'I', 'vi', 'IV', 'ii', 'V'];
/** The second strain (8 bars: IV V iii vi, IV V I I): three steps up and a held note. */
const STRAIN = "4:4 6:4 1':4 4':8 3':4 | 5:4 7:4 2':4 5':8 4':4 | 3':4 5':4 3':4 7:8 5:4 | 6:4 1':4 3':4 1':12 | 4:4 6:4 1':4 4':8 6':4 | 5':8 4':4 2':8 7:4 | 1':8 3':4 5':12 | 3':8 2':4 1':12";
const STRAIN_CHORDS = ['IV', 'V', 'iii', 'vi', 'IV', 'V', 'I', 'I'];
/** The big wheel: twelve eighths up the chord, down, and up again past the octave. */
const WHEEL = 'x.x.x.x.x.x.x.x.x.x.x.x.';
const WHEEL_DEGREES = [1, 3, 5, 8, 5, 3, 1, 3, 5, 8, 10, 8];
/** Six hits a bar on five notes, and eight hits a bar on seven: neither comes round with the bar. */
const SMALL_WHEEL = '..x...x...x...x...x...x.';
const SMALL_WHEEL_DEGREES = [5, 8, 3, 5, 10];
const SPARK = 'x..x..x..x..x..x..x..x..';
const SPARK_DEGREES = [1, 5, 8, 12, 10, 8, 5];
/** The bass, written out so the chords above the keynote are played below it: root, then fifth. */
const BASS_TUNE = '1:12 5:12 | 4,:12 1:12 | 5,:12 2:12 | 1:12 5:12 | 6,:12 3:12 | 4,:12 1:12 | 2:12 6,:12 | 5,:12 2:12';
const BASS_STRAIN = "4,:12 1:8 4:4 | 5,:12 2:8 5:4 | 3,:12 7,:8 3:4 | 6,:12 3:8 6:4 | 4,:12 1:8 4:4 | 5,:12 2:8 5:4 | 1:12 5:8 1':4 | 1:12 5:8 1:4";

export default composition({
  id: 'celestial-drift-orrery',
  title: 'Orrery',
  bpm: 108,
  beatsPerBar: 6,
  key: 'Ab',
  scale: 'major',
  swing: 0,
  space: { decay: 3.4, wet: 0.32, damping: 0.4 },
  stinger: 'celesta',
  instruments: {
    celesta: { kind: 'mallet', ratio: 4, index: 1.1, decay: 0.9, gain: 0.622, pan: -0.15, reverb: 0.5, delay: 0.2 },
    glock: { kind: 'bell', ratio: 3, index: 1.2, decay: 1.6, gain: 0.339, pan: 0.2, reverb: 0.6, delay: 0.25, layer: 0.3 },
    box: { kind: 'mallet', ratio: 5, index: 0.8, decay: 0.5, gain: 0.424, pan: 0.35, reverb: 0.45, delay: 0.3 },
    spark: { kind: 'mallet', ratio: 7, index: 0.6, decay: 0.3, gain: 0.283, pan: -0.35, reverb: 0.5, delay: 0.35, layer: 0.35 },
    harp: { kind: 'guitar', decay: 1.4, cutoff: 3600, gain: 0.565, pan: 0.1, reverb: 0.4 },
    strings: { kind: 'strings', wave: 'sawtooth', voices: 5, detune: 10, cutoff: 1500, attack: 1, release: 2.6, gain: 0.339, reverb: 0.6, layer: 0.25 },
    horn: { kind: 'brass', voices: 3, detune: 8, cutoff: 900, attack: 0.25, release: 0.8, sustain: 0.85, gain: 0.424, pan: -0.2, reverb: 0.6, layer: 0.4 },
    bass: { kind: 'bass', wave: 'triangle', cutoff: 420, envAmount: 1.2, decay: 0.3, gain: 0.706 },
    pendulum: { kind: 'kick', tone: 76, decay: 0.26, gain: 0.706, layer: 0.3 },
    tick: { kind: 'perc', gain: 0.283, pan: 0.25, reverb: 0.2 },
    tock: { kind: 'hat', tone: 6200, decay: 0.02, gain: 0.141, pan: -0.25 },
    escapement: { kind: 'snare', tone: 260, decay: 0.05, gain: 0.198, pan: 0.1, reverb: 0.3, layer: 0.5 },
    ratchet: { kind: 'shaker', tone: 5200, decay: 0.03, gain: 0.198, pan: -0.1 },
    chime: { kind: 'bell', ratio: 2.4, index: 1.8, decay: 5, gain: 0.226, pan: 0.3, reverb: 0.8 },
  },
  sections: [
    {
      name: 'wound',
      kind: 'intro',
      bars: 4,
      intensity: 0.2,
      chords: ['I', 'I', 'IV', 'V'],
      parts: {
        ratchet: beat('xxxxxxxxxxxxxxxxxxxxxxxx........................................................................', { vel: 0.6, ramp: [0.3, 3] }),
        tick: euclid(2, 5, { vel: 0.5 }),
        harp: riff(WHEEL, WHEEL_DEGREES, { octave: 3, gate: 1.6, vel: 0.56, ramp: [0.6, 1] }),
        bass: melody('-:24 | -:24 | 4,:12 1:12 | 5,:12 2:12', { octave: 2, gate: 0.85, vel: 0.6 }),
        chime: once({ step: 24, dur: 48, vel: 0.56, note: 68 }),
      },
    },
    {
      name: 'inner planets',
      kind: 'verse',
      bars: 8,
      intensity: 0.42,
      chords: TUNE_CHORDS,
      parts: {
        celesta: melody(TUNE, { octave: 4, vel: 0.54 }),
        harp: riff(WHEEL, WHEEL_DEGREES, { octave: 3, gate: 1.6, vel: 0.46 }),
        box: riff(SMALL_WHEEL, SMALL_WHEEL_DEGREES, { octave: 4, gate: 1.2, vel: 0.4 }),
        bass: melody(BASS_TUNE, { octave: 2, gate: 0.85, vel: 0.64 }),
        tick: euclid(2, 5, { vel: 0.5 }),
        tock: euclid(3, 7, { vel: 0.5 }),
      },
    },
    {
      name: 'outer planets',
      kind: 'verse',
      bars: 8,
      intensity: 0.54,
      chords: TUNE_CHORDS,
      parts: {
        celesta: melody(TUNE, { octave: 4, vel: 0.54 }),
        glock: melody(TUNE, { octave: 5, vel: 0.44 }),
        harp: riff(WHEEL, WHEEL_DEGREES, { octave: 3, gate: 1.6, vel: 0.46 }),
        box: riff(SMALL_WHEEL, SMALL_WHEEL_DEGREES, { octave: 4, gate: 1.2, vel: 0.4 }),
        spark: riff(SPARK, SPARK_DEGREES, { octave: 4, gate: 1, vel: 0.4 }),
        strings: hold({ octave: 3, voicing: 'open', vel: 0.38 }),
        horn: riff('x.......................', [1], { octave: 3, gate: 0.95, vel: 0.46 }),
        bass: melody(BASS_TUNE, { octave: 2, gate: 0.85, vel: 0.66 }),
        pendulum: beat('x...........x...........', { vel: 0.7 }),
        tick: euclid(2, 5, { vel: 0.5 }),
        tock: euclid(3, 7, { vel: 0.5 }),
        chime: melody('5:96', { octave: 4, vel: 0.4 }),
      },
    },
    {
      name: 'alignment',
      kind: 'build',
      bars: 4,
      intensity: 0.68,
      chords: ['ii', 'ii', 'V', 'V'],
      parts: {
        celesta: arp({ rate: 2, octave: 4, span: 2, order: 'up', vel: 0.44, gate: 1.4, ramp: [0.6, 1] }),
        harp: riff(WHEEL, WHEEL_DEGREES, { octave: 3, gate: 1.6, vel: 0.48, ramp: [0.7, 1] }),
        box: riff(SMALL_WHEEL, SMALL_WHEEL_DEGREES, { octave: 4, gate: 1.2, vel: 0.42 }),
        spark: riff(SPARK, SPARK_DEGREES, { octave: 4, gate: 1, vel: 0.4, ramp: [0.5, 1] }),
        strings: hold({ octave: 3, voicing: 'spread', vel: 0.44 }),
        horn: riff('x.......................', [5], { octave: 2, gate: 0.95, vel: 0.5 }),
        bass: melody('2:8 2:8 2:8 | 2:8 2:8 2:8 | 5,:8 5,:8 5,:8 | 5,:8 5,:8 5,:8', { octave: 2, gate: 0.85, vel: 0.66 }),
        pendulum: beat('x.......x.......x.......', { vel: 0.7, ramp: [0.6, 1] }),
        ratchet: beat('........................................................................xxxxxxxxxxxxxxxxxxxxxxxx', { vel: 0.6, ramp: [0.3, 1.6] }),
        tick: euclid(2, 5, { vel: 0.5 }),
        tock: euclid(3, 7, { vel: 0.5 }),
      },
    },
    {
      name: 'orrery',
      kind: 'drop',
      bars: 8,
      intensity: 0.86,
      chords: STRAIN_CHORDS,
      parts: {
        chime: melody('1:96 5:96', { octave: 4, vel: 0.46 }),
        celesta: melody(STRAIN, { octave: 4, vel: 0.56 }),
        glock: melody(STRAIN, { octave: 5, vel: 0.44 }),
        harp: riff(WHEEL, WHEEL_DEGREES, { octave: 3, gate: 1.6, vel: 0.5 }),
        box: riff(SMALL_WHEEL, SMALL_WHEEL_DEGREES, { octave: 4, gate: 1.2, vel: 0.42 }),
        spark: riff(SPARK, SPARK_DEGREES, { octave: 4, gate: 1, vel: 0.4 }),
        strings: hold({ octave: 3, voicing: 'spread', vel: 0.44 }),
        horn: riff('x...........x...........', [1, 3], { octave: 3, gate: 0.95, vel: 0.5 }),
        bass: melody(BASS_STRAIN, { octave: 2, gate: 0.85, vel: 0.7 }),
        pendulum: beat('x...........x...........', { vel: 0.8 }),
        escapement: beat('....x...x.......x...x...', { vel: 0.6 }),
        tick: euclid(2, 5, { vel: 0.5 }),
        tock: euclid(3, 7, { vel: 0.5 }),
      },
    },
    {
      name: 'the long way round',
      kind: 'break',
      bars: 4,
      intensity: 0.24,
      chords: ['vi', 'IV', 'I', 'V'],
      parts: {
        box: riff(SMALL_WHEEL, SMALL_WHEEL_DEGREES, { octave: 4, gate: 1.2, vel: 0.44 }),
        celesta: melody("6:12 1':12 | 4:12 6:12 | 5:12 3:12 | 2:24", { octave: 4, vel: 0.46 }),
        strings: hold({ octave: 3, voicing: 'open', vel: 0.36 }),
        bass: melody('6,:24 | 4,:24 | 1:24 | 5,:24', { octave: 2, gate: 0.9, vel: 0.56 }),
        tick: euclid(2, 5, { vel: 0.4 }),
        chime: melody('1:96', { octave: 4, vel: 0.44 }),
      },
    },
    {
      name: 'all the wheels',
      kind: 'drop',
      bars: 8,
      intensity: 0.93,
      chords: STRAIN_CHORDS,
      parts: {
        chime: melody('1:96 5:96', { octave: 4, vel: 0.46 }),
        celesta: melody(STRAIN, { octave: 4, vel: 0.58 }),
        glock: melody(STRAIN, { octave: 5, vel: 0.46 }),
        harp: arp({ rate: 1, octave: 3, span: 2, order: 'updown', vel: 0.42, gate: 1.4, accent: 0.2 }),
        box: riff(SMALL_WHEEL, SMALL_WHEEL_DEGREES, { octave: 4, gate: 1.2, vel: 0.42 }),
        spark: riff(SPARK, SPARK_DEGREES, { octave: 4, gate: 1, vel: 0.42 }),
        strings: hold({ octave: 3, voicing: 'spread', vel: 0.46 }),
        horn: melody("6:24 | 5:24 | 5:24 | 3:24 | 4:24 | 5:24 | 5:12 3:12 | 1:24", { octave: 3, vel: 0.52 }),
        bass: melody(BASS_STRAIN, { octave: 2, gate: 0.85, vel: 0.72 }),
        pendulum: beat('x...........x...........', { vel: 0.82 }),
        escapement: beat('....x...x.......x...x...', { vel: 0.62 }),
        ratchet: beat('............................................................................................xxxx', { vel: 0.5 }),
        tick: euclid(2, 5, { vel: 0.5 }),
        tock: euclid(3, 7, { vel: 0.5 }),
      },
    },
    {
      name: 'running down',
      kind: 'outro',
      bars: 4,
      intensity: 0.28,
      chords: ['I', 'IV', 'V', 'V'],
      parts: {
        celesta: melody("5:8 3:4 1':8 7:4 | 6:8 4:4 1':12 | 7:12 5:12 | 2:24", { octave: 4, vel: 0.5, ramp: [1, 0.6] }),
        harp: riff(WHEEL, WHEEL_DEGREES, { octave: 3, gate: 1.6, vel: 0.46, ramp: [1, 0.5] }),
        bass: melody('1:24 | 4,:24 | 5,:24 | 5,:24', { octave: 2, gate: 0.9, vel: 0.6 }),
        tick: euclid(2, 5, { vel: 0.5, ramp: [1, 0.3] }),
      },
    },
  ],
  loopFrom: 1,
});
