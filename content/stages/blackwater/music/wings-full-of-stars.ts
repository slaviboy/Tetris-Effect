import { arp, beat, composition, hold, melody, once, strum } from '@prismfall/sdk';

/**
 * "Wings Full of Stars": a manta comes up out of the dark with its whole underside lit like a
 * constellation, turns once overhead and is gone. Eb lydian at 108 BPM. A wide chord swells and
 * falls with every kick like a wingbeat, slow at first, two to the bar; bells mark the stars in
 * dotted steps that drift against the beat, and a voice with long slides sings a tune of wide
 * leaps that keeps landing on the raised fourth, the one note that makes the scale float. When it
 * passes directly over, the kick comes on every beat and a flute rides an octave above; the
 * second strain banks through the darker chords and climbs back out. Original composition for
 * Prismfall.
 */

/** The pass (8 bars: I I II II vi vi II II): a fifth up, then higher still; each phrase leans on the raised fourth or lands beside it. */
const PASS = "1:8 5:8 | 3':12 2':4 | 4':12 2':4 | 6:16 | 1':8 3':8 | 5':12 3':4 | 4':8 6':8 | 2':16";
const PASS_CHORDS = ['I', 'I', 'II', 'II', 'vi', 'vi', 'II', 'II'];
/** The turn (8 bars: iii iii II II vii vii II V): through the darker chords and out. */
const BANK = "5:8 7:8 | 3':12 7:4 | 6:8 2':8 | 4':16 | 7:8 2':8 | 4':12 2':4 | 6':8 4':8 | 5':8 2':8";
const BANK_CHORDS = ['iii', 'iii', 'II', 'II', 'vii', 'vii', 'II', 'V'];
/** Five stars and, a bar later, a sixth: the same figure wherever the harmony goes. */
const CONSTELLATION = "1':3 5:3 2':3 6:3 3':4 | -:6 4':4 -:6";
/** The bass, written out: every root within an octave of the keynote, the lower ones below it. */
const ROOT: Record<string, string> = { I: '1', II: '2', iii: '3', V: '5', vi: '6,', vii: '7,' };
const held = (chords: readonly string[]): string => chords.map((chord) => `${ROOT[chord] as string}:16`).join(' | ');
const driving = (chords: readonly string[]): string => chords.map((chord) => ROOT[chord] as string).map((root) => `${root}:6 ${root}:2 ${root}':4 ${root}:4`).join(' | ');
/** The lowest voice holds the same roots, every one above the keynote, where a sine can still be heard. */
const deepest = (chords: readonly string[]): string => chords.map((chord) => `${(ROOT[chord] as string).replace(',', '')}:16`).join(' | ');

export default composition({
  id: 'blackwater-wings-full-of-stars',
  title: 'Wings Full of Stars',
  bpm: 108,
  beatsPerBar: 4,
  key: 'Eb',
  scale: 'lydian',
  swing: 0,
  space: { decay: 6, wet: 0.42, damping: 0.45 },
  stinger: 'stars',
  instruments: {
    wings: { kind: 'pad', wave: 'sawtooth', voices: 6, detune: 18, cutoff: 1500, attack: 0.8, release: 2.4, gain: 0.3, reverb: 0.65, duck: 0.55 },
    deep: { kind: 'pad', wave: 'sine', voices: 3, detune: 5, cutoff: 700, attack: 2.5, release: 4, gain: 0.3, reverb: 0.7 },
    manta: { kind: 'lead', wave: 'sawtooth', voices: 2, detune: 12, cutoff: 1500, resonance: 1, envAmount: 0.5, attack: 0.1, decay: 2.2, release: 0.6, gain: 0.46, pan: -0.1, reverb: 0.6, delay: 0.3, glide: 0.12 },
    flute: { kind: 'flute', index: 0.9, attack: 0.08, release: 0.4, gain: 0.34, pan: 0.2, reverb: 0.65, delay: 0.25, glide: 0.08, layer: 0.45 },
    choir: { kind: 'choir', attack: 1.4, release: 2.8, gain: 0.18, reverb: 0.85, layer: 0.5, duck: 0.3 },
    stars: { kind: 'bell', ratio: 5.2, index: 0.8, decay: 2.2, gain: 0.15, pan: 0.3, reverb: 0.85, delay: 0.4 },
    points: { kind: 'bell', ratio: 3.02, index: 0.7, decay: 3, gain: 0.15, pan: -0.3, reverb: 0.85, delay: 0.45, layer: 0.25 },
    glints: { kind: 'mallet', ratio: 4, index: 1, decay: 0.35, gain: 0.24, pan: 0.15, reverb: 0.55, delay: 0.3, layer: 0.4 },
    harp: { kind: 'guitar', decay: 2, cutoff: 4400, gain: 0.46, pan: -0.25, reverb: 0.55, delay: 0.15, layer: 0.3 },
    call: { kind: 'lead', wave: 'sine', voices: 2, detune: 6, cutoff: 900, envAmount: 0.2, attack: 0.6, decay: 3, release: 1.6, gain: 0.36, pan: 0.15, reverb: 0.9, delay: 0.35, glide: 0.6 },
    bass: { kind: 'bass', wave: 'sawtooth', cutoff: 360, envAmount: 1.5, decay: 0.24, gain: 0.64, duck: 0.4 },
    sub: { kind: 'sub', attack: 0.05, release: 0.6, gain: 0.42, duck: 0.4 },
    kick: { kind: 'kick', tone: 70, decay: 0.34, gain: 0.7 },
    clap: { kind: 'clap', gain: 0.24, reverb: 0.6, layer: 0.45 },
    rim: { kind: 'perc', gain: 0.22, pan: 0.25, reverb: 0.45, delay: 0.2 },
    hat: { kind: 'hat', tone: 8000, decay: 0.035, gain: 0.2, pan: 0.3, layer: 0.35 },
    open: { kind: 'openhat', tone: 7000, decay: 0.25, gain: 0.14, pan: -0.3, layer: 0.5 },
    krill: { kind: 'shaker', tone: 6000, decay: 0.05, gain: 0.2, pan: -0.25 },
    riser: { kind: 'riser', gain: 0.26, reverb: 0.8 },
    impact: { kind: 'impact', gain: 0.4, reverb: 0.9 },
  },
  sections: [
    {
      name: 'something large',
      kind: 'intro',
      bars: 8,
      intensity: 0.16,
      chords: ['I', 'I', 'II', 'II'],
      parts: {
        deep: hold({ octave: 2, voicing: 'open', vel: 0.5, every: 2 }),
        wings: hold({ octave: 3, voicing: 'open', vel: 0.3, every: 2 }),
        points: melody('-:64 | ' + CONSTELLATION + ' | -:32', { octave: 5, vel: 0.4 }),
        stars: melody("-:16 | -:8 5:8 | -:16 | -:12 4':4 | -:16 | -:8 2':8 | -:16 | -:4 6:4 -:8", { octave: 5, vel: 0.38 }),
        call: melody('1:32 | 2:32 | 5:32 | 4:32', { octave: 2, gate: 1, vel: 0.46 }),
      },
    },
    {
      name: 'one wingtip',
      kind: 'verse',
      bars: 16,
      intensity: 0.36,
      chords: PASS_CHORDS,
      parts: {
        manta: melody('-:128 | ' + PASS, { octave: 4, gate: 0.95, vel: 0.5 }),
        wings: hold({ octave: 3, voicing: 'open', vel: 0.4, every: 2 }),
        deep: hold({ octave: 2, voicing: 'open', vel: 0.5, every: 2 }),
        stars: arp({ rate: 3, octave: 5, span: 1, order: 'up', vel: 0.36, gate: 1.4, accent: 0.06 }),
        points: melody(CONSTELLATION, { octave: 5, vel: 0.38 }),
        bass: melody(held(PASS_CHORDS), { octave: 2, gate: 0.95, vel: 0.58 }),
        sub: melody(deepest(PASS_CHORDS), { octave: 2, gate: 0.95, vel: 0.5 }),
        kick: beat('x.......x.......', { vel: 0.62 }),
        krill: beat('..x...x...x...x.', { vel: 0.42 }),
      },
    },
    {
      name: 'the belly is a sky',
      kind: 'verse',
      bars: 16,
      intensity: 0.5,
      chords: PASS_CHORDS,
      parts: {
        manta: melody(PASS, { octave: 4, gate: 0.95, vel: 0.54 }),
        wings: hold({ octave: 3, voicing: 'open', vel: 0.42, every: 2 }),
        deep: hold({ octave: 2, voicing: 'open', vel: 0.5, every: 2 }),
        harp: strum('D...............................', { octave: 3, voicing: 'spread', gate: 12, vel: 0.5, spread: 1.6 }),
        stars: arp({ rate: 3, octave: 5, span: 1, order: 'up', vel: 0.38, gate: 1.4, accent: 0.06 }),
        points: melody(CONSTELLATION, { octave: 5, vel: 0.4 }),
        bass: melody(held(PASS_CHORDS), { octave: 2, gate: 0.95, vel: 0.6 }),
        sub: melody(deepest(PASS_CHORDS), { octave: 2, gate: 0.95, vel: 0.52 }),
        kick: beat('x.......x.......', { vel: 0.68 }),
        rim: beat('....x.......x..x', { vel: 0.5 }),
        hat: beat('..x...x...x...x.', { vel: 0.46 }),
        krill: beat('x.x.x.x.x.x.x.x.', { vel: 0.42 }),
      },
    },
    {
      name: 'it banks',
      kind: 'build',
      bars: 8,
      intensity: 0.66,
      chords: BANK_CHORDS,
      parts: {
        manta: melody(BANK, { octave: 4, gate: 0.95, vel: 0.54 }),
        wings: hold({ octave: 3, voicing: 'open', vel: 0.44, every: 2 }),
        deep: hold({ octave: 2, voicing: 'open', vel: 0.5, every: 2 }),
        harp: strum('D...............................', { octave: 3, voicing: 'spread', gate: 12, vel: 0.5, spread: 1.6 }),
        glints: arp({ rate: 2, octave: 4, span: 2, order: 'up', vel: 0.36, gate: 1.2, ramp: [0.4, 1] }),
        bass: melody(driving(BANK_CHORDS), { octave: 2, gate: 0.85, vel: 0.62 }),
        sub: melody(deepest(BANK_CHORDS), { octave: 2, gate: 0.95, vel: 0.52 }),
        kick: beat('x.......x.......', { vel: 0.7, ramp: [0.7, 1], fillLastBar: 'x...x...x...x.x.' }),
        clap: beat('....x.......x...', { vel: 0.5, ramp: [0.4, 1], fillLastBar: '....x...x.x.xxxx' }),
        hat: beat('..x...x...x...x.', { vel: 0.46 }),
        krill: beat('xxxxxxxxxxxxxxxx', { vel: 0.38, ramp: [0.4, 1] }),
        riser: once({ step: 64, dur: 64, vel: 0.6 }),
      },
    },
    {
      name: 'wings full of stars',
      kind: 'drop',
      bars: 16,
      intensity: 0.88,
      chords: PASS_CHORDS,
      parts: {
        impact: once({ dur: 8, vel: 0.56 }),
        manta: melody(PASS, { octave: 4, gate: 0.95, vel: 0.58 }),
        flute: melody('-:128 | ' + PASS, { octave: 5, gate: 0.95, vel: 0.44 }),
        choir: hold({ octave: 3, voicing: 'open', vel: 0.4, every: 2 }),
        wings: hold({ octave: 3, voicing: 'spread', vel: 0.46, every: 2 }),
        deep: hold({ octave: 2, voicing: 'open', vel: 0.5, every: 2 }),
        harp: strum('D...............................', { octave: 3, voicing: 'spread', gate: 12, vel: 0.52, spread: 1.6 }),
        glints: arp({ rate: 1, octave: 4, span: 2, order: 'updown', vel: 0.34, gate: 1.2, accent: 0.1 }),
        stars: arp({ rate: 3, octave: 5, span: 1, order: 'up', vel: 0.38, gate: 1.4, accent: 0.06 }),
        points: melody(CONSTELLATION, { octave: 5, vel: 0.4 }),
        bass: melody(driving(PASS_CHORDS), { octave: 2, gate: 0.85, vel: 0.68 }),
        sub: melody(deepest(PASS_CHORDS), { octave: 2, gate: 0.95, vel: 0.54 }),
        kick: beat('x...x...x...x...', { vel: 0.78 }),
        clap: beat('....x.......x...', { vel: 0.56 }),
        hat: beat('..x...x...x...x.', { vel: 0.5 }),
        open: beat('..............x.', { vel: 0.46 }),
        krill: beat('xoxoxoxoxoxoxoxo', { vel: 0.42 }),
      },
    },
    {
      name: 'gone into the dark',
      kind: 'break',
      bars: 8,
      intensity: 0.2,
      chords: ['vi', 'vi', 'II', 'II'],
      parts: {
        call: melody('6:16 3:16 | 2:32 | 6:16 8:16 | 4:32', { octave: 2, gate: 1, vel: 0.5 }),
        deep: hold({ octave: 2, voicing: 'open', vel: 0.5, every: 2 }),
        wings: hold({ octave: 3, voicing: 'open', vel: 0.34, every: 2 }),
        points: melody('-:32 | ' + CONSTELLATION + ' | -:32 | ' + CONSTELLATION, { octave: 5, vel: 0.38 }),
        sub: melody('6:32 | 2:32 | 6:32 | 2:32', { octave: 2, gate: 0.95, vel: 0.5 }),
      },
    },
    {
      name: 'it comes back round',
      kind: 'drop',
      bars: 16,
      intensity: 0.92,
      chords: [...BANK_CHORDS, ...PASS_CHORDS],
      parts: {
        impact: once({ dur: 8, vel: 0.56 }),
        manta: melody(BANK + ' | ' + PASS, { octave: 4, gate: 0.95, vel: 0.58 }),
        flute: melody(BANK + ' | ' + PASS, { octave: 5, gate: 0.95, vel: 0.44 }),
        choir: hold({ octave: 3, voicing: 'open', vel: 0.42, every: 2 }),
        wings: hold({ octave: 3, voicing: 'spread', vel: 0.46, every: 2 }),
        deep: hold({ octave: 2, voicing: 'open', vel: 0.5, every: 2 }),
        harp: strum('D...............................', { octave: 3, voicing: 'spread', gate: 12, vel: 0.52, spread: 1.6 }),
        glints: arp({ rate: 1, octave: 4, span: 2, order: 'updown', vel: 0.36, gate: 1.2, accent: 0.1 }),
        stars: arp({ rate: 3, octave: 5, span: 1, order: 'up', vel: 0.38, gate: 1.4, accent: 0.06 }),
        points: melody(CONSTELLATION, { octave: 5, vel: 0.4 }),
        bass: melody(driving([...BANK_CHORDS, ...PASS_CHORDS]), { octave: 2, gate: 0.85, vel: 0.7 }),
        sub: melody(deepest([...BANK_CHORDS, ...PASS_CHORDS]), { octave: 2, gate: 0.95, vel: 0.56 }),
        kick: beat('x...x...x...x...', { vel: 0.8 }),
        clap: beat('....x.......x...', { vel: 0.58, fillLastBar: '....x...x.x.xxxx' }),
        hat: beat('..x...x...x...x.', { vel: 0.52 }),
        open: beat('..............x.', { vel: 0.46 }),
        krill: beat('xoxoxoxoxoxoxoxo', { vel: 0.44 }),
      },
    },
    {
      name: 'the wake',
      kind: 'outro',
      bars: 8,
      intensity: 0.26,
      chords: PASS_CHORDS,
      parts: {
        call: melody("1:32 | 2:32 | 6,:32 | 2:32", { octave: 3, gate: 1, vel: 0.46 }),
        wings: hold({ octave: 3, voicing: 'open', vel: 0.38, every: 2 }),
        deep: hold({ octave: 2, voicing: 'open', vel: 0.5, every: 2 }),
        stars: arp({ rate: 3, octave: 5, span: 1, order: 'up', vel: 0.36, gate: 1.4, ramp: [1, 0.5] }),
        bass: melody(held(PASS_CHORDS), { octave: 2, gate: 0.95, vel: 0.54 }),
        kick: beat('x.......x.......', { vel: 0.6, ramp: [1, 0.5] }),
        krill: beat('..x...x...x...x.', { vel: 0.4, ramp: [1, 0.3] }),
      },
    },
  ],
  loopFrom: 1,
});
