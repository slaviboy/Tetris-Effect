import { beat, composition, hold, melody, once, stab } from '@prismfall/sdk';

/**
 * "Flamingo Walk": one leg, then the other, F major on a swing at 108 BPM. A clarinet struts a
 * tune full of stops and small hops over a walking bass and plucked chords off the beat, two
 * wood blocks tick like knees, a vibraphone answers in the gaps, and now and then something honks;
 * the bridge puts its head down and glides, and when the whole flock walks a muted trumpet joins
 * the line. Original composition for Prismfall.
 */

/** The strut (8 bars: I vi ii V twice): step, a stop, two quick steps and a hop. */
const STRUT = "5:2 -:2 3:2 5:2 1':4 -:4 | 6:2 -:2 3:2 6:2 1':4 -:4 | 2:2 4:2 6:2 2':2 1':2 6:2 4:4 | 2':4 7:2 5:2 2:8 | 5:2 -:2 3:2 5:2 3':4 -:4 | 6:2 -:2 3:2 6:2 3':4 -:4 | 4':2 2':2 6:2 4:2 2:2 4:2 6:4 | 5:2 7:2 2':2 4':2 5':4 -:4";
const STRUT_CHORDS = ['I', 'vi', 'ii', 'V', 'I', 'vi', 'ii', 'V'];
/** The glide (8 bars: IV IV I I, ii ii V V): longer notes, then the steps come back in pairs. */
const GLIDE = "6:6 4:2 1':8 | 4':4 2':2 1':2 6:8 | 5:6 3:2 1':8 | 3':4 1':2 5:2 3:8 | 4:6 2:2 6:8 | 2':4 6:2 4:2 2:8 | 5:2 5:2 7:2 7:2 2':2 2':2 4':4 | 5':4 -:4 2':2 7:2 5:4";
const GLIDE_CHORDS = ['IV', 'IV', 'I', 'I', 'ii', 'ii', 'V', 'V'];
/** The vibraphone's answers in the strut's stops. */
const ANSWERS = "-:12 3':2 1':2 | -:12 3':2 1':2 | -:16 | -:16 | -:12 5':2 3':2 | -:12 5':2 3':2 | -:16 | -:12 2':2 5:2";
/** The walking bass, a bar for each chord, written out so every chord is walked from below. */
const WALK: Record<string, string> = { I: '1:4 3:4 5:4 3:4', vi: '6,:4 1:4 3:4 1:4', ii: '2:4 4:4 6:4 4:4', V: '5,:4 7,:4 2:4 4:4', IV: '4,:4 6,:4 1:4 6,:4' };
const walk = (chords: readonly string[]): string => chords.map((chord) => WALK[chord] as string).join(' | ');
/** Two wood blocks: tick-tock, and a rest. */
const KNEES = "1':2 5:2 -:4 1':2 5:2 -:4";

export default composition({
  id: 'mirror-flats-flamingo-walk',
  title: 'Flamingo Walk',
  bpm: 108,
  beatsPerBar: 4,
  key: 'F',
  scale: 'major',
  swing: 0.33,
  shuffle: 0.67,
  space: { decay: 1.8, wet: 0.22, damping: 0.5 },
  stinger: 'vibes',
  instruments: {
    clarinet: { kind: 'lead', wave: 'square', voices: 1, cutoff: 1500, resonance: 1.2, envAmount: 0.5, decay: 0.6, attack: 0.03, release: 0.1, gain: 0.509, pan: -0.1, reverb: 0.35, glide: 0.03 },
    trumpet: { kind: 'brass', voices: 2, detune: 5, cutoff: 1500, attack: 0.03, release: 0.1, sustain: 0.6, gain: 0.424, pan: 0.15, reverb: 0.35, layer: 0.45 },
    vibes: { kind: 'mallet', ratio: 4, index: 0.9, decay: 1.2, gain: 0.509, pan: -0.25, reverb: 0.45, delay: 0.15 },
    pizz: { kind: 'guitar', decay: 0.35, cutoff: 3200, gain: 0.509, pan: 0.25, reverb: 0.35 },
    strings: { kind: 'strings', wave: 'sawtooth', voices: 4, detune: 10, cutoff: 1300, attack: 0.8, release: 2, gain: 0.283, reverb: 0.55, layer: 0.3 },
    honk: { kind: 'brass', voices: 2, detune: 12, cutoff: 520, attack: 0.02, release: 0.08, sustain: 0.7, gain: 0.509, pan: 0.3, reverb: 0.3, layer: 0.3 },
    bass: { kind: 'bass', wave: 'triangle', cutoff: 420, envAmount: 1.4, decay: 0.2, gain: 0.876 },
    kick: { kind: 'kick', tone: 84, decay: 0.2, gain: 0.735 },
    rim: { kind: 'perc', gain: 0.311, pan: 0.2, reverb: 0.25 },
    brush: { kind: 'shaker', tone: 5200, decay: 0.07, gain: 0.283, pan: -0.2 },
    knees: { kind: 'perc', gain: 0.367, pan: 0.3, reverb: 0.3 },
    splash: { kind: 'crash', tone: 5200, decay: 0.6, gain: 0.198, reverb: 0.4 },
  },
  sections: [
    {
      name: 'ankle deep',
      kind: 'intro',
      bars: 4,
      intensity: 0.24,
      chords: ['I', 'vi', 'ii', 'V'],
      parts: {
        bass: melody(walk(['I', 'vi', 'ii', 'V']), { octave: 2, gate: 0.7, vel: 0.62 }),
        knees: melody(KNEES, { octave: 5, vel: 0.5 }),
        brush: beat('x.x.x.x.x.x.x.x.', { vel: 0.45, ramp: [0.3, 1] }),
        pizz: stab('..................................x...x...x...x...x...x...x...x.', { octave: 3, voicing: 'close', gate: 1, vel: 0.44 }),
      },
    },
    {
      name: 'one leg, then the other',
      kind: 'verse',
      bars: 8,
      intensity: 0.44,
      chords: STRUT_CHORDS,
      parts: {
        clarinet: melody(STRUT, { octave: 4, gate: 0.8, vel: 0.54 }),
        bass: melody(walk(STRUT_CHORDS), { octave: 2, gate: 0.7, vel: 0.64 }),
        pizz: stab('..x...x...x...x.', { octave: 3, voicing: 'close', gate: 1, vel: 0.46 }),
        kick: beat('x.......x.......', { vel: 0.75 }),
        rim: beat('....x.......x...', { vel: 0.6 }),
        brush: beat('x.x.x.x.x.x.x.x.', { vel: 0.45 }),
        knees: melody(KNEES, { octave: 5, vel: 0.46 }),
      },
    },
    {
      name: 'the whole flock',
      kind: 'verse',
      bars: 8,
      intensity: 0.55,
      chords: STRUT_CHORDS,
      parts: {
        clarinet: melody(STRUT, { octave: 4, gate: 0.8, vel: 0.54 }),
        vibes: melody(ANSWERS, { octave: 4, vel: 0.48 }),
        honk: melody('-:16 | -:16 | -:16 | -:12 5,:4 | -:16 | -:16 | -:16 | -:12 5,:2 5,:2', { octave: 3, gate: 0.7, vel: 0.5 }),
        bass: melody(walk(STRUT_CHORDS), { octave: 2, gate: 0.7, vel: 0.64 }),
        pizz: stab('..x...x...x...x.', { octave: 3, voicing: 'close', gate: 1, vel: 0.46 }),
        kick: beat('x.......x.......', { vel: 0.75 }),
        rim: beat('....x.......x...', { vel: 0.6 }),
        brush: beat('x.x.x.x.x.x.x.x.', { vel: 0.45 }),
        knees: melody(KNEES, { octave: 5, vel: 0.46 }),
      },
    },
    {
      name: 'heads down',
      kind: 'build',
      bars: 8,
      intensity: 0.66,
      chords: GLIDE_CHORDS,
      parts: {
        clarinet: melody(GLIDE, { octave: 4, gate: 0.9, vel: 0.54 }),
        strings: hold({ octave: 3, voicing: 'open', vel: 0.4 }),
        vibes: stab('x...............', { octave: 4, voicing: 'close', gate: 8, vel: 0.36 }),
        bass: melody(walk(GLIDE_CHORDS), { octave: 2, gate: 0.7, vel: 0.64 }),
        pizz: stab('..x...x...x...x.', { octave: 3, voicing: 'close', gate: 1, vel: 0.46 }),
        kick: beat('x.......x.......', { vel: 0.75, ramp: [0.7, 1] }),
        rim: beat('....x.......x...', { vel: 0.6, fillLastBar: '....x...x.x.xxx.' }),
        brush: beat('xxx.xxx.xxx.xxx.', { vel: 0.4, ramp: [0.5, 1] }),
      },
    },
    {
      name: 'flamingo walk',
      kind: 'drop',
      bars: 8,
      intensity: 0.86,
      chords: STRUT_CHORDS,
      parts: {
        splash: once({ dur: 4, vel: 0.6 }),
        clarinet: melody(STRUT, { octave: 4, gate: 0.8, vel: 0.56 }),
        trumpet: melody(STRUT, { octave: 4, gate: 0.8, vel: 0.46 }),
        vibes: melody(ANSWERS, { octave: 4, vel: 0.5 }),
        honk: melody('-:16 | -:16 | -:16 | -:12 5,:4 | -:16 | -:16 | -:16 | -:12 5,:2 5,:2', { octave: 3, gate: 0.7, vel: 0.52 }),
        strings: hold({ octave: 3, voicing: 'open', vel: 0.36 }),
        bass: melody(walk(STRUT_CHORDS), { octave: 2, gate: 0.7, vel: 0.68 }),
        pizz: stab('..x...x...x...x.', { octave: 3, voicing: 'close', gate: 1, vel: 0.5 }),
        kick: beat('x.......x.....x.', { vel: 0.8 }),
        rim: beat('....x.......x...', { vel: 0.65 }),
        brush: beat('xxx.xxx.xxx.xxx.', { vel: 0.42 }),
        knees: melody(KNEES, { octave: 5, vel: 0.5 }),
      },
    },
    {
      name: 'standing very still',
      kind: 'break',
      bars: 8,
      intensity: 0.26,
      chords: STRUT_CHORDS,
      parts: {
        vibes: melody("5:2 -:2 3:2 5:2 1':4 -:4 | -:16 | 2:2 4:2 6:2 2':2 1':4 -:4 | -:16 | 5:2 -:2 3:2 5:2 3':4 -:4 | -:16 | 4':2 2':2 6:2 4:2 2:4 -:4 | -:8 5:2 7:2 2':4", { octave: 4, vel: 0.56 }),
        bass: melody('1:4 -:12 | 6,:4 -:12 | 2:4 -:12 | 5,:4 -:4 5,:4 7,:4 | 1:4 -:12 | 6,:4 -:12 | 2:4 -:12 | 5,:4 7,:4 2:4 4:4', { octave: 2, gate: 0.7, vel: 0.6 }),
        pizz: stab('....x.......x...', { octave: 3, voicing: 'close', gate: 1, vel: 0.52 }),
        knees: melody(KNEES, { octave: 5, vel: 0.46 }),
        brush: beat('..x...x...x...x.', { vel: 0.3 }),
      },
    },
    {
      name: 'all together now',
      kind: 'drop',
      bars: 16,
      intensity: 0.92,
      chords: [...GLIDE_CHORDS, ...STRUT_CHORDS],
      parts: {
        splash: once({ dur: 4, vel: 0.6 }),
        clarinet: melody(GLIDE + ' | ' + STRUT, { octave: 4, gate: 0.85, vel: 0.56 }),
        trumpet: melody(GLIDE + ' | ' + STRUT, { octave: 4, gate: 0.85, vel: 0.48 }),
        vibes: melody('-:16 | -:16 | -:16 | -:16 | -:16 | -:16 | -:16 | -:16 | ' + ANSWERS, { octave: 4, vel: 0.5 }),
        honk: melody('-:16 | -:16 | -:16 | -:12 5,:4 | -:16 | -:16 | -:16 | -:12 5,:2 5,:2', { octave: 3, gate: 0.7, vel: 0.52 }),
        strings: hold({ octave: 3, voicing: 'open', vel: 0.4 }),
        bass: melody(walk([...GLIDE_CHORDS, ...STRUT_CHORDS]), { octave: 2, gate: 0.7, vel: 0.7 }),
        pizz: stab('..x...x...x...x.', { octave: 3, voicing: 'close', gate: 1, vel: 0.5 }),
        kick: beat('x.......x.....x.', { vel: 0.82 }),
        rim: beat('....x.......x...', { vel: 0.65, fillLastBar: '....x...x.x.xxx.' }),
        brush: beat('xxx.xxx.xxx.xxx.', { vel: 0.44 }),
        knees: melody(KNEES, { octave: 5, vel: 0.5 }),
      },
    },
    {
      name: 'wading off',
      kind: 'outro',
      bars: 4,
      intensity: 0.3,
      chords: ['I', 'vi', 'ii', 'V'],
      parts: {
        clarinet: melody("5:2 -:2 3:2 5:2 1':4 -:4 | -:16 | -:16 | -:8 5:2 7:2 2':4", { octave: 4, gate: 0.8, vel: 0.5 }),
        bass: melody(walk(['I', 'vi', 'ii', 'V']), { octave: 2, gate: 0.7, vel: 0.6 }),
        pizz: stab('..x...x...x...x.', { octave: 3, voicing: 'close', gate: 1, vel: 0.42 }),
        knees: melody(KNEES, { octave: 5, vel: 0.46 }),
        brush: beat('x.x.x.x.x.x.x.x.', { vel: 0.45, ramp: [1, 0.3] }),
      },
    },
  ],
  loopFrom: 1,
});
