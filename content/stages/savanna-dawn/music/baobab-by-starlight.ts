import { arp, beat, composition, hold, melody, riff } from '@prismfall/sdk';

/**
 * "Baobab by Starlight": the hours before any light, C# dorian in a slow rocking six at 132
 * eighths a minute. A low thumb piano turns a four-note figure against the six eighths of the
 * bar, so the stress falls differently in every other bar, and a higher one keeps four even
 * strokes to the bar across it; a harp sings a cradle tune that rocks a third up and back, a
 * night bird repeats the end of each line from further off, and an owl says its two notes.
 * When the east starts to pale the harmony climbs by fifths, a drum counts three over the two
 * slow beats and far voices come up under the bird, which has the tune by then while the harp
 * answers it going the other way. Beats are eighth notes. Original composition for Prismfall.
 */

/** The six eighths of the bar. The low thumb piano's figure has four notes, so it takes two bars to come round. */
const SIX = 'x...x...x...x...x...x...';
const TURNING = [1, 5, 10, 5];
/** Four even strokes to the bar, against the six. */
const FOUR = 'x.....x.....x.....x.....';
const FOUR_DEGREES = [8, 5, 10, 5];
/** Night (8 bars): the keynote, the bright fourth chord of the mode, the chord below the keynote, and home. */
const NIGHT = ['iadd9', 'iadd9', 'IV', 'IV', 'VII', 'VII', 'iadd9', 'iadd9'];
/** The cradle tune: long, short, long, short, a third up and back; the second bar of each pair rests and picks up. */
const CRADLE = "5:8 7:4 5:8 3:4 | 5:12 -:4 1:4 3:4 | 6:8 1':4 6:8 5:4 | 4:12 -:4 6:4 1':4 | 2':8 7:4 2':8 4':4 | 2':12 7:8 6:4 | 5:8 3:4 5:8 7:4 | 1':16 -:8";
/** The night bird, from further off: the end of each line again, a little higher. */
const ECHO = "-:24 | -:8 5:4 7:12 | -:24 | -:8 6:4 1':12 | -:24 | -:8 7:4 2':12 | -:24 | -:4 5:4 7:4 1':12";
/** Paling (8 bars): each chord a fifth above the last, twice. */
const PALING = ['III', 'VII', 'IV', 'iadd9', 'III', 'VII', 'IV', 'iadd9'];
/** The second tune: a held note and a climb through each chord, and the long way down at the end. */
const RISING = "5:12 7:8 3':4 | 2':12 7:4 2':4 4':4 | 3':12 1':8 6:4 | 5:16 -:8 | 5:12 7:8 3':4 | 2':12 4':8 2':4 | 1':8 6:4 5:8 4:4 | 3:8 2:4 1:12";
/** The harp under the bird the last time: the cradle rhythm again, falling where the tune climbs. */
const FALLING = "3':8 7:4 5:8 3:4 | 4:8 2:4 7,:12 | 6:8 4:4 1:8 4:4 | 5:8 3:4 1:12 | 3':8 7:4 5:8 7:4 | 2':8 7:4 4:12 | 6:8 1':4 6:8 4:4 | 5:8 3:4 1:12";
/** The bass rocks with the bar: root, root and the fifth, written out so the seventh chord sits below the keynote. */
const ROCK: Record<string, readonly [string, string]> = { iadd9: ['1', '5'], III: ['3', '7'], IV: ['4', "1'"], VII: ['7,', '4'] };
const rock = (chords: readonly string[]): string => chords.map((chord) => ROCK[chord] as readonly [string, string]).map(([root, fifth]) => `${root}:12 ${root}:8 ${fifth}:4`).join(' | ');
const ground = (chords: readonly string[]): string => chords.map((chord) => `${(ROCK[chord] as readonly [string, string])[0]}:24`).join(' | ');
/** The owl: one note, then two. */
const OWL = '-:12 5:6 -:6 | 5:4 5:10 -:10 | -:24 | -:24';
/** A few stars, four bars at a time; only notes that agree with every chord of the piece. */
const STARS = "-:10 5':2 -:12 | -:20 2':4 | -:4 1':2 -:18 | -:14 5:2 -:8";
/** Crickets: two quick strokes, twice a bar, between the eighths. */
const CRICKETS = '......xx..........xx....';
/** Three over the bar: the drum that comes with the first grey light. */
const THREE = "1:8 5,:8 5,:8";

export default composition({
  id: 'savanna-dawn-baobab-by-starlight',
  title: 'Baobab by Starlight',
  bpm: 132,
  beatsPerBar: 6,
  key: 'C#',
  scale: 'dorian',
  swing: 0,
  space: { decay: 4.6, wet: 0.36, damping: 0.5 },
  stinger: 'kalimba',
  instruments: {
    kalimba: { kind: 'mallet', ratio: 6.27, index: 0.8, decay: 0.9, gain: 0.775, pan: -0.2, reverb: 0.45, delay: 0.15 },
    tines: { kind: 'mallet', ratio: 7, index: 0.5, decay: 0.6, gain: 0.423, pan: 0.3, reverb: 0.55, delay: 0.25, layer: 0.25 },
    kora: { kind: 'guitar', decay: 1.6, cutoff: 3600, gain: 0.916, pan: 0.15, reverb: 0.45, delay: 0.12 },
    nightbird: { kind: 'flute', index: 1.4, attack: 0.08, release: 0.4, gain: 0.587, pan: -0.25, reverb: 0.7, delay: 0.25, glide: 0.06 },
    owl: { kind: 'lead', wave: 'sine', voices: 1, cutoff: 900, envAmount: 0.1, attack: 0.12, decay: 1.2, release: 0.5, gain: 0.587, pan: 0.35, reverb: 0.85, delay: 0.2 },
    sky: { kind: 'pad', wave: 'triangle', voices: 4, detune: 8, cutoff: 900, attack: 2.4, release: 4, gain: 0.376, reverb: 0.7 },
    horizon: { kind: 'choir', attack: 1.8, release: 3.2, gain: 0.258, reverb: 0.85, layer: 0.5 },
    stars: { kind: 'bell', ratio: 5.4, index: 0.6, decay: 2.4, gain: 0.164, pan: 0.3, reverb: 0.85, delay: 0.45 },
    earth: { kind: 'sub', attack: 0.05, release: 0.9, gain: 0.352 },
    bass: { kind: 'bass', wave: 'triangle', cutoff: 380, envAmount: 1.2, decay: 0.3, gain: 0.658, layer: 0.35 },
    heart: { kind: 'kick', tone: 62, decay: 0.3, gain: 0.587, layer: 0.25 },
    drum: { kind: 'tom', decay: 0.4, gain: 0.493, pan: -0.1, reverb: 0.4, layer: 0.4 },
    crickets: { kind: 'shaker', tone: 7400, decay: 0.03, gain: 0.305, pan: -0.35 },
    grass: { kind: 'shaker', tone: 2800, decay: 0.4, gain: 0.164, pan: 0.2, reverb: 0.5, layer: 0.25 },
  },
  sections: [
    {
      name: 'stars',
      kind: 'intro',
      bars: 4,
      intensity: 0.14,
      chords: ['iadd9'],
      parts: {
        sky: hold({ octave: 3, voicing: 'open', vel: 0.44, every: 2 }),
        earth: melody('1:96', { octave: 2, gate: 0.98, vel: 0.42 }),
        kalimba: riff('.'.repeat(48) + SIX.repeat(2), TURNING, { octave: 3, gate: 1.4, vel: 0.5 }),
        owl: melody(OWL, { octave: 4, gate: 0.9, vel: 0.5 }),
        stars: melody(STARS, { octave: 5, vel: 0.42 }),
        crickets: beat(CRICKETS, { vel: 0.44 }),
      },
    },
    {
      name: 'the baobab',
      kind: 'verse',
      bars: 8,
      intensity: 0.3,
      chords: NIGHT,
      parts: {
        kora: melody(CRADLE, { octave: 4, gate: 1, vel: 0.56 }),
        kalimba: riff(SIX, TURNING, { octave: 3, gate: 1.4, vel: 0.5 }),
        sky: hold({ octave: 3, voicing: 'open', vel: 0.42, every: 2 }),
        earth: melody('1:48 | 4:48 | 7,:48 | 1:48', { octave: 2, gate: 0.98, vel: 0.54 }),
        stars: melody(STARS, { octave: 5, vel: 0.4 }),
        crickets: beat(CRICKETS, { vel: 0.44 }),
      },
    },
    {
      name: 'dark shapes in the grass',
      kind: 'verse',
      bars: 8,
      intensity: 0.42,
      chords: NIGHT,
      parts: {
        kora: melody(CRADLE, { octave: 4, gate: 1, vel: 0.56 }),
        nightbird: melody(ECHO, { octave: 5, gate: 0.95, vel: 0.44 }),
        kalimba: riff(SIX, TURNING, { octave: 3, gate: 1.4, vel: 0.5 }),
        tines: riff(FOUR, FOUR_DEGREES, { octave: 4, gate: 1.2, vel: 0.44 }),
        sky: hold({ octave: 3, voicing: 'open', vel: 0.42, every: 2 }),
        earth: melody('1:48 | 4:48 | 7,:48 | 1:48', { octave: 2, gate: 0.98, vel: 0.54 }),
        heart: beat('x...........x...........', { vel: 0.6 }),
        grass: beat('x.......................', { vel: 0.5 }),
        stars: melody(STARS, { octave: 5, vel: 0.4 }),
        crickets: beat(CRICKETS, { vel: 0.44 }),
      },
    },
    {
      name: 'the east goes grey',
      kind: 'build',
      bars: 4,
      intensity: 0.56,
      chords: ['IV', 'IV', 'VII', 'VII'],
      parts: {
        kora: arp({ rate: 2, octave: 3, span: 2, order: 'up', vel: 0.44, gate: 1.6, accent: 0.1, ramp: [0.6, 1] }),
        nightbird: melody("6:24 | 1':16 2':8 | 7:24 | 2':12 4':12", { octave: 4, gate: 0.98, vel: 0.46, ramp: [0.8, 1] }),
        kalimba: riff(SIX, TURNING, { octave: 3, gate: 1.4, vel: 0.5 }),
        tines: riff(FOUR, FOUR_DEGREES, { octave: 4, gate: 1.2, vel: 0.44 }),
        sky: hold({ octave: 3, voicing: 'spread', vel: 0.44, every: 2 }),
        earth: melody('4:48 | 7,:48', { octave: 2, gate: 0.98, vel: 0.56 }),
        bass: melody("4:12 4:8 1':4 | 4:12 4:8 1':4 | 7,:12 7,:8 4:4 | 7,:12 7,:4 7,:4 2:4", { octave: 2, gate: 0.85, vel: 0.56 }),
        heart: beat('x...........x...........', { vel: 0.62, ramp: [0.7, 1] }),
        drum: melody(THREE, { octave: 4, vel: 0.56, ramp: [0.4, 1] }),
        grass: beat('x...........x...........', { vel: 0.5, ramp: [0.5, 1] }),
        crickets: beat(CRICKETS, { vel: 0.44 }),
      },
    },
    {
      name: 'baobab by starlight',
      kind: 'drop',
      bars: 16,
      intensity: 0.8,
      chords: PALING,
      parts: {
        kora: melody(RISING, { octave: 4, gate: 1, vel: 0.6 }),
        nightbird: melody('-:192 | ' + RISING, { octave: 5, gate: 0.95, vel: 0.42 }),
        horizon: hold({ octave: 3, voicing: 'open', vel: 0.42 }),
        kalimba: riff(SIX, TURNING, { octave: 3, gate: 1.4, vel: 0.52 }),
        tines: riff(FOUR, FOUR_DEGREES, { octave: 4, gate: 1.2, vel: 0.46 }),
        sky: hold({ octave: 3, voicing: 'spread', vel: 0.44 }),
        earth: melody(ground(PALING), { octave: 2, gate: 0.98, vel: 0.56 }),
        bass: melody(rock(PALING), { octave: 2, gate: 0.85, vel: 0.6 }),
        heart: beat('x...........x...........', { vel: 0.66 }),
        drum: melody(THREE, { octave: 4, vel: 0.56 }),
        grass: beat('x...........x...........', { vel: 0.5 }),
        stars: melody(STARS, { octave: 5, vel: 0.4 }),
        crickets: beat(CRICKETS, { vel: 0.44 }),
      },
    },
    {
      name: 'an owl, twice',
      kind: 'break',
      bars: 8,
      intensity: 0.18,
      chords: ['iadd9', 'iadd9', 'IV', 'IV', 'iadd9', 'iadd9', 'VII', 'VII'],
      parts: {
        owl: melody(OWL, { octave: 4, gate: 0.9, vel: 0.5 }),
        nightbird: melody("-:48 | 6:12 5:12 | 4:24 | -:48 | 7:12 6:12 | 7:24", { octave: 5, gate: 0.98, vel: 0.42 }),
        kalimba: riff('x...........x...........', [1, 5], { octave: 3, gate: 2, vel: 0.46 }),
        sky: hold({ octave: 3, voicing: 'open', vel: 0.44, every: 2 }),
        earth: melody('1:48 | 4:48 | 1:48 | 7,:48', { octave: 2, gate: 0.98, vel: 0.52 }),
        stars: melody(STARS, { octave: 5, vel: 0.42 }),
        crickets: beat(CRICKETS, { vel: 0.44 }),
      },
    },
    {
      name: 'the first paling',
      kind: 'drop',
      bars: 16,
      intensity: 0.86,
      chords: PALING,
      parts: {
        nightbird: melody(RISING, { octave: 4, gate: 0.95, vel: 0.6 }),
        kora: [arp({ rate: 2, octave: 3, span: 2, order: 'updown', vel: 0.34, gate: 1.6, accent: 0.12 }), melody('-:192 | ' + FALLING, { octave: 3, gate: 1, vel: 0.56 })],
        horizon: hold({ octave: 3, voicing: 'open', vel: 0.44 }),
        kalimba: riff(SIX, TURNING, { octave: 3, gate: 1.4, vel: 0.52 }),
        tines: riff(FOUR, FOUR_DEGREES, { octave: 4, gate: 1.2, vel: 0.46 }),
        sky: hold({ octave: 3, voicing: 'spread', vel: 0.44 }),
        earth: melody(ground(PALING), { octave: 2, gate: 0.98, vel: 0.58 }),
        bass: melody(rock(PALING), { octave: 2, gate: 0.85, vel: 0.62 }),
        heart: beat('x...........x...........', { vel: 0.68 }),
        drum: melody(THREE, { octave: 4, vel: 0.58 }),
        grass: beat('x...........x...........', { vel: 0.5 }),
        stars: melody(STARS, { octave: 5, vel: 0.42 }),
        crickets: beat(CRICKETS, { vel: 0.44 }),
      },
    },
    {
      name: 'still night',
      kind: 'outro',
      bars: 4,
      intensity: 0.2,
      chords: ['iadd9', 'iadd9', 'IV', 'iadd9'],
      parts: {
        kora: melody("5:8 7:4 5:8 3:4 | 5:12 -:12 | 6:8 1':4 6:8 5:4 | 5:24", { octave: 4, gate: 1, vel: 0.5, ramp: [1, 0.7] }),
        kalimba: riff(SIX, TURNING, { octave: 3, gate: 1.4, vel: 0.48, ramp: [1, 0.6] }),
        sky: hold({ octave: 3, voicing: 'open', vel: 0.42, every: 2 }),
        earth: melody('1:48 | 4:24 1:24', { octave: 2, gate: 0.98, vel: 0.52 }),
        stars: melody(STARS, { octave: 5, vel: 0.4 }),
        crickets: beat(CRICKETS, { vel: 0.44 }),
      },
    },
  ],
  loopFrom: 1,
});
