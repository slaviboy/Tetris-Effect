import { arp, bassline, beat, composition, euclid, hold, melody, once, stab } from '@prismfall/sdk';

/**
 * "Red Optics": something large walks the skyline on an uneven count, Bb phrygian in seven
 * (two, two, three) at 176 eighths a minute. A driven kick and a snare that lands a step early, a
 * bass riff that crawls up and back down the half step, horn blasts on the three footfalls and a
 * square lead that sweeps like a searchlight; the scanner's seven pings are all that is left in the
 * blind spot. Beats are eighth notes. Original composition for Prismfall.
 */

/**
 * The riff: two bars of seven eighths, each note counted from the chord root (0 is the step below
 * it) and written out, so that the chords on the fourth, sixth and seventh are played below the
 * keynote instead of above it.
 */
const RIFF_SHAPES = [
  [1, 1, 1, 2, 1, 0, 1, 3, 2, 1],
  [1, 1, 1, 2, 1, 0, 1, 5, 4, 3],
];
const RIFF_LENGTHS = [4, 2, 2, 4, 2, 2, 4, 4, 2, 2];
const RIFF_ROOTS: Record<string, number> = { i: 1, II: 2, iv: -3, VI: -1, vii: 0 };
const degreeToken = (degree: number): string => {
  const octave = Math.floor((degree - 1) / 7);
  return `${degree - octave * 7}${octave > 0 ? "'".repeat(octave) : ','.repeat(-octave)}`;
};
const riffLine = (chords: readonly string[]): string =>
  chords.map((chord, bar) => (RIFF_SHAPES[bar % 2] as number[]).map((step, i) => `${degreeToken((RIFF_ROOTS[chord] as number) + step - 1)}:${RIFF_LENGTHS[i]}`).join(' ')).join(' | ');
const VERSE_CHORDS = ['i', 'i', 'II', 'i', 'i', 'i', 'II', 'vii'];
const DROP_CHORDS = ['i', 'II', 'i', 'vii', 'i', 'II', 'VI', 'vii'];
const LOCK_CHORDS = ['iv', 'II', 'i', 'i', 'iv', 'II', 'vii', 'i'];
/** The three footfalls of the bar. */
const STEPS = 'x.......x.......x...........';

export default composition({
  id: 'red-horizon-red-optics',
  title: 'Red Optics',
  bpm: 176,
  beatsPerBar: 7,
  key: 'Bb',
  scale: 'phrygian',
  swing: 0,
  space: { decay: 2.8, wet: 0.26, damping: 0.65 },
  stinger: 'ping',
  instruments: {
    kick: { kind: 'kick', tone: 112, decay: 0.3, drive: 0.6, gain: 0.596 },
    snare: { kind: 'snare', tone: 172, decay: 0.2, gain: 0.289, reverb: 0.35 },
    hat: { kind: 'hat', tone: 9800, decay: 0.022, gain: 0.128, pan: 0.2 },
    glitch: { kind: 'perc', gain: 0.17, pan: -0.35, delay: 0.2, layer: 0.3 },
    tom: { kind: 'tom', tone: 72, decay: 0.35, gain: 0.289, reverb: 0.35, layer: 0.4 },
    sub: { kind: 'sub', gain: 0.289, duck: 0.4 },
    bass: { kind: 'bass', wave: 'sawtooth', cutoff: 420, resonance: 5, envAmount: 2.4, decay: 0.14, gain: 0.323, duck: 0.4 },
    pad: { kind: 'pad', wave: 'sawtooth', voices: 4, detune: 16, cutoff: 850, attack: 1.2, release: 2.6, gain: 0.17, reverb: 0.55 },
    horn: { kind: 'brass', voices: 3, detune: 14, cutoff: 1200, attack: 0.03, release: 0.2, gain: 0.221, reverb: 0.4, layer: 0.5 },
    lead: { kind: 'lead', wave: 'square', cutoff: 1700, envAmount: 0.6, decay: 0.9, gain: 0.136, reverb: 0.45, delay: 0.35, glide: 0.14, layer: 0.5 },
    seq: { kind: 'pluck', wave: 'square', cutoff: 1300, envAmount: 2.2, decay: 0.09, gain: 0.119, pan: 0.25, delay: 0.3, layer: 0.35 },
    ping: { kind: 'bell', ratio: 4.2, index: 2.4, decay: 0.7, gain: 0.153, pan: -0.2, reverb: 0.5, delay: 0.3 },
    riser: { kind: 'riser', gain: 0.255, reverb: 0.4 },
    impact: { kind: 'impact', gain: 0.375, reverb: 0.5 },
    crash: { kind: 'crash', gain: 0.153, reverb: 0.5 },
  },
  sections: [
    {
      name: 'scan',
      kind: 'intro',
      bars: 4,
      intensity: 0.25,
      chords: ['i', 'i', 'II', 'i'],
      parts: {
        pad: hold({ octave: 3, voicing: 'open', vel: 0.4, every: 2 }),
        ping: melody("5:4 5:4 1':4 5:4 5:4 6:4 5:4 | 5:4 5:4 1':4 5:4 3:4 4:4 5:4 | 6:4 6:4 2':4 6:4 6:4 4:4 6:4 | 5:4 5:4 1':4 5:4 -:12", { octave: 4, vel: 0.5 }),
        hat: beat('X.x.x.x.X.x.x.x.X.x.x.x.x.x.', { vel: 0.5, ramp: [0.3, 1] }),
        kick: beat('........................................................x.......x.......x...........x.......x.......x...x...x...', { vel: 0.62 }),
      },
    },
    {
      name: 'patrol pattern',
      kind: 'verse',
      bars: 8,
      intensity: 0.48,
      chords: VERSE_CHORDS,
      parts: {
        kick: beat('x...........o...x...........'),
        snare: beat('........x...............x...', { vel: 0.8 }),
        hat: beat('X.x.x.x.X.x.x.x.X.x.x.x.x.x.', { vel: 0.5 }),
        bass: melody(riffLine(VERSE_CHORDS), { octave: 2, gate: 0.6, vel: 0.64 }),
        sub: bassline(STEPS, { octave: 1, gate: 0.8 }),
        pad: hold({ octave: 3, voicing: 'open', vel: 0.38, every: 2 }),
        ping: melody("5:4 -:4 1':4 -:16 | -:28 | 6:4 -:4 2':4 -:16 | -:28", { octave: 4, vel: 0.44 }),
      },
    },
    {
      name: 'seven steps',
      kind: 'verse',
      bars: 8,
      intensity: 0.6,
      chords: DROP_CHORDS,
      parts: {
        kick: beat('x...........o...x...........'),
        snare: beat('........x...............x...', { vel: 0.8, fillLastBar: '........x.......x...x...x.x.' }),
        hat: beat('X.x.x.x.X.x.x.x.X.x.x.x.x.x.', { vel: 0.5 }),
        glitch: euclid(5, 14, { vel: 0.5 }),
        bass: melody(riffLine(DROP_CHORDS), { octave: 2, gate: 0.6, vel: 0.64 }),
        sub: bassline(STEPS, { octave: 1, gate: 0.8 }),
        pad: hold({ octave: 3, voicing: 'spread', vel: 0.38 }),
        seq: arp({ rate: 2, octave: 4, span: 1, order: 'updown', vel: 0.34, gate: 0.6 }),
        lead: melody("5:16 3:12 | 4:16 6:12 | 5:16 1':12 | 7:8 2':8 7:12 | 1':16 5:12 | 6:16 4:12 | 3':8 1':8 6:12 | 7:16 2:12", { octave: 4, vel: 0.44 }),
      },
    },
    {
      name: 'target acquired',
      kind: 'build',
      bars: 4,
      intensity: 0.74,
      chords: ['iv', 'iv', 'II', 'II'],
      parts: {
        kick: beat(STEPS, { ramp: [0.6, 1] }),
        snare: beat('x...x...x...x...x...x...x...', { vel: 0.7, ramp: [0.3, 1], fillLastBar: 'x.x.x.x.x.x.x.x.xxxxxxxxxxxx' }),
        hat: beat('x.x.x.x.x.x.x.x.x.x.x.x.x.x.', { vel: 0.5, ramp: [0.5, 1] }),
        tom: beat('....................x...x.x.', { vel: 0.7, ramp: [0.5, 1] }),
        bass: bassline('x.x.x.x.x.x.x.x.x.x.x.x.x.x.', { octave: 2, gate: 0.5, vel: 0.62 }),
        sub: bassline(STEPS, { octave: 1, gate: 0.8 }),
        pad: hold({ octave: 3, voicing: 'spread', vel: 0.44 }),
        seq: arp({ rate: 2, octave: 4, span: 2, order: 'up', vel: 0.34, gate: 0.6, ramp: [0.5, 1] }),
        riser: once({ vel: 0.8 }),
      },
    },
    {
      name: 'red optics',
      kind: 'drop',
      bars: 16,
      intensity: 0.92,
      chords: DROP_CHORDS,
      parts: {
        impact: once({ dur: 4, vel: 0.8 }),
        crash: once({ dur: 8, vel: 0.6 }),
        kick: beat('x.....x.....x...x.....x.....'),
        snare: beat('........x...............x...', { fillLastBar: '........x.......x...x...x.x.' }),
        hat: beat('X.x.x.x.X.x.x.x.X.x.x.x.x.x.', { vel: 0.55 }),
        glitch: euclid(5, 14, { vel: 0.5 }),
        tom: beat('........................x.x.', { vel: 0.6, prob: 0.5 }),
        bass: melody(riffLine(DROP_CHORDS), { octave: 2, gate: 0.6, vel: 0.68 }),
        sub: bassline(STEPS, { octave: 1, gate: 0.8 }),
        pad: hold({ octave: 3, voicing: 'spread', vel: 0.38 }),
        horn: stab(STEPS, { octave: 3, voicing: 'open', gate: 3, vel: 0.5 }),
        seq: arp({ rate: 2, octave: 4, span: 2, order: 'pendulum', vel: 0.32, gate: 0.6 }),
        lead: melody("5:16 3:12 | 4:16 6:12 | 5:16 1':12 | 7:8 2':8 7:12 | 1':16 5:12 | 6:16 4:12 | 3':8 1':8 6:12 | 7:16 2:12", { octave: 4, vel: 0.5 }),
      },
    },
    {
      name: 'blind spot',
      kind: 'break',
      bars: 8,
      intensity: 0.28,
      chords: ['VI', 'VI', 'iv', 'iv', 'II', 'II', 'i', 'i'],
      parts: {
        pad: hold({ octave: 3, voicing: 'open', vel: 0.44, every: 2 }),
        sub: bassline('x...........................', { octave: 1, gate: 0.9 }),
        glitch: euclid(3, 14, { vel: 0.45 }),
        ping: melody("6:4 6:4 3':4 6:4 6:4 1':4 6:4 | 6:4 6:4 3':4 6:4 -:12 | 4:4 4:4 1':4 4:4 4:4 6:4 4:4 | 4:4 4:4 1':4 4:4 -:12 | 2:4 2:4 6:4 2:4 2:4 4:4 2:4 | 2:4 2:4 6:4 2:4 -:12 | 1:4 1:4 5:4 1:4 1:4 3:4 1:4 | 1:4 1:4 5:4 1:4 5:4 7:4 2':4", { octave: 4, vel: 0.48 }),
      },
    },
    {
      name: 'lock',
      kind: 'drop',
      bars: 16,
      intensity: 0.96,
      chords: LOCK_CHORDS,
      parts: {
        impact: once({ dur: 4, vel: 0.8 }),
        kick: beat('x.....x.....x...x.....x.....'),
        snare: beat('........x...............x...', { fillLastBar: 'x.x.x.x.x.x.x.x.xxxxxxxxxxxx' }),
        hat: beat('X.x.x.x.X.x.x.x.X.x.x.x.x.x.', { vel: 0.55 }),
        glitch: euclid(5, 14, { vel: 0.5, rotate: 3 }),
        tom: beat('....................x...x.x.', { vel: 0.6, prob: 0.5 }),
        bass: melody(riffLine(LOCK_CHORDS), { octave: 2, gate: 0.6, vel: 0.68 }),
        sub: bassline(STEPS, { octave: 1, gate: 0.8 }),
        pad: hold({ octave: 3, voicing: 'spread', vel: 0.38 }),
        horn: stab('x.......x.......x.....x.....', { octave: 3, voicing: 'open', gate: 3, vel: 0.52 }),
        seq: arp({ rate: 2, octave: 4, span: 2, order: 'up', vel: 0.32, gate: 0.6 }),
        lead: melody("4:8 6:8 1':12 | 2':16 6:12 | 1':16 5:12 | 3:8 5:8 1':12 | 6:8 1':8 4':12 | 2':16 4':12 | 4':8 2':8 7:12 | 1':28", { octave: 4, vel: 0.52 }),
      },
    },
    {
      name: 'stand down',
      kind: 'outro',
      bars: 4,
      intensity: 0.34,
      chords: ['i', 'i', 'II', 'i'],
      parts: {
        kick: beat('x...........o...x...........', { ramp: [1, 0.5] }),
        hat: beat('X.x.x.x.X.x.x.x.X.x.x.x.x.x.', { vel: 0.5, ramp: [1, 0.2] }),
        bass: melody(riffLine(['i', 'i', 'II', 'i']), { octave: 2, gate: 0.6, vel: 0.6, ramp: [1, 0.5] }),
        pad: hold({ octave: 3, voicing: 'open', vel: 0.38, every: 2 }),
        ping: melody("5:4 5:4 1':4 5:4 5:4 6:4 5:4 | -:28", { octave: 4, vel: 0.44 }),
      },
    },
  ],
  loopFrom: 1,
});
