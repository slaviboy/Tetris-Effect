import { beat, composition, hold, melody, once, stab } from '@prismfall/sdk';

/**
 * "Tarantella for the Bitten": the old cure for a spider's bite was to dance until you dropped,
 * F# harmonic minor on a triplet grid at 144 BPM. A mandolin starts it in the feet with a tune of
 * stamped notes and quick turns over an oom-pah bass, a squeezebox and a tambourine; a violin
 * takes the second strain round and round, the third runs up and down the chords faster than is
 * wise, and then everybody plays the first one together. Halfway through the dancer runs out of
 * breath and the tune limps on at half speed, until the bite reminds them. Original composition
 * for Prismfall.
 */

/** First strain (8 bars: i V i V, i iv V i), two bars of six-eight to each bar here: stamp, stamp, turn. */
const STAMP =
  "5:2 5:2 5:1 6:1 5:2 3:2 3:2 3:1 4:1 3:2 | 2:2 2:2 2:1 3:1 2:2 7,:2 7,:2 7,:1 1:1 2:2 | 1:2 3:2 5:1 6:1 5:2 1':2 5:2 3:1 4:1 3:2 | 2:2 7,:2 2:1 3:1 2:2 5:4 5:1 4:1 2:2 | " +
  "5:2 5:2 5:1 6:1 5:2 3:2 3:2 3:1 4:1 3:2 | 4:2 4:2 4:1 5:1 4:2 6:2 6:2 6:1 5:1 4:2 | 5:2 7:2 2':1 1':1 7:2 5:2 4:2 2:1 4:1 2:2 | 1:2 3:2 5:1 3:1 1:2 1:4 -:4";
const STAMP_CHORDS = ['i', 'V', 'i', 'V', 'i', 'iv', 'V', 'i'];
/** Second strain (8 bars: VI VI iv iv, VI iv V V): the spin, longer notes that rock between two chords. */
const SPIN =
  "3:4 1:2 3:2 6:4 3:2 1:2 | 6:2 3:2 6:1 5:1 3:2 1:4 1:2 3:2 | 4:4 1:2 4:2 6:4 4:2 1:2 | 6:2 4:2 6:1 5:1 4:2 1:4 2:2 4:2 | " +
  "3:4 1:2 3:2 6:4 1':2 6:2 | 4':4 1':2 6:2 4:4 6:2 4:2 | 5:2 7:2 2':1 1':1 7:2 5:2 7:2 2':1 3':1 2':2 | 7:2 5:2 4:1 2:1 7,:2 5,:4 5:4";
const SPIN_CHORDS = ['VI', 'VI', 'iv', 'iv', 'VI', 'iv', 'V', 'V'];
/** Third strain (8 bars: iv i V i twice): nothing but running triplets, up each chord and back. */
const FRENZY =
  "4:1 6:1 1':2 6:1 1':1 4':2 1':1 6:1 4:2 6:1 4:1 1:2 | 1:1 3:1 5:2 3:1 5:1 1':2 5:1 3:1 1:2 3:1 1:1 5,:2 | 5,:1 7,:1 2:2 7,:1 2:1 5:2 2:1 7,:1 5,:2 7,:1 2:1 4:2 | 3:2 1:2 3:1 4:1 5:2 1':4 -:4 | " +
  "4:1 6:1 1':2 6:1 1':1 4':2 1':1 6:1 4:2 6:1 4:1 1:2 | 1:1 3:1 5:2 3:1 5:1 1':2 5:1 3:1 1:2 3:1 1:1 5,:2 | 5:1 7:1 2':2 7:1 2':1 4':2 2':1 7:1 5:2 4:1 2:1 7,:2 | 1:4 5,:2 5,:2 1:4 -:4";
const FRENZY_CHORDS = ['iv', 'i', 'V', 'i', 'iv', 'i', 'V', 'i'];
/** The first strain's opening at half speed (8 bars: i i V V twice), for a dancer out of breath. */
const LIMP = "5:4 5:4 5:2 6:2 5:4 | 3:4 3:4 3:2 4:2 3:4 | 2:4 2:4 2:2 3:2 2:4 | 7,:4 7,:4 7,:2 1:2 2:4 | 1:4 3:4 5:2 6:2 5:4 | 1':4 5:4 3:2 4:2 3:4 | 2:4 7,:4 2:2 3:2 2:4 | 5:8 5:2 4:2 2:4";
const LIMP_CHORDS = ['i', 'i', 'V', 'V', 'i', 'i', 'V', 'V'];
/** The bass, written out: the root on one and three, the fifth on two and four. */
const OOM: Record<string, readonly [string, string]> = { i: ['1', '5,'], iv: ['4,', '1'], V: ['5,', '2'], VI: ['6,', '3'] };
const oom = (chords: readonly string[]): string => chords.map((chord) => OOM[chord] as readonly [string, string]).map(([root, fifth]) => `${root}:4 ${fifth}:4 ${root}:4 ${fifth}:4`).join(' | ');
/** One note shaken out in triplets for a bar. */
const shake = (degree: string): string => Array.from({ length: 4 }, () => `${degree}:1 ${degree}:1 ${degree}:2`).join(' ');
const REST_8_BARS = '-:128';
/** Silence in a rhythm pattern, for so many bars. */
const still = (bars: number): string => '.'.repeat(16 * bars);
const CHOP = 'x.x.x.x.x.x.x.x.';

export default composition({
  id: 'the-web-tarantella-for-the-bitten',
  title: 'Tarantella for the Bitten',
  bpm: 144,
  beatsPerBar: 4,
  key: 'F#',
  scale: 'harmonicMinor',
  swing: 0.33,
  shuffle: 0.67,
  space: { decay: 2.4, wet: 0.26, damping: 0.5 },
  stinger: 'mandolin',
  instruments: {
    mandolin: { kind: 'guitar', decay: 0.34, cutoff: 5200, detune: 6, gain: 0.535, pan: -0.2, reverb: 0.3 },
    violin: { kind: 'lead', wave: 'sawtooth', cutoff: 2500, resonance: 1.6, envAmount: 0.6, decay: 0.6, attack: 0.02, release: 0.08, gain: 0.382, pan: 0.15, reverb: 0.4, glide: 0.03 },
    clarinet: { kind: 'lead', wave: 'square', voices: 1, cutoff: 1700, resonance: 1.2, envAmount: 0.5, decay: 0.5, attack: 0.02, release: 0.08, gain: 0.286, pan: -0.05, reverb: 0.35, layer: 0.4 },
    squeeze: { kind: 'organ', voices: 4, cutoff: 2400, attack: 0.01, release: 0.08, gain: 0.248, pan: 0.25, reverb: 0.3 },
    guitar: { kind: 'guitar', decay: 0.5, cutoff: 3000, gain: 0.382, pan: 0.3, reverb: 0.25, layer: 0.25 },
    strings: { kind: 'strings', wave: 'sawtooth', voices: 4, detune: 10, cutoff: 1100, attack: 0.5, release: 1.4, gain: 0.21, reverb: 0.6, layer: 0.45 },
    silk: { kind: 'bell', ratio: 4.77, index: 0.9, decay: 3, gain: 0.115, pan: 0.3, reverb: 0.9, delay: 0.4 },
    bass: { kind: 'bass', wave: 'triangle', cutoff: 460, envAmount: 1.4, decay: 0.2, gain: 0.688 },
    stomp: { kind: 'kick', tone: 96, decay: 0.2, gain: 0.688 },
    clap: { kind: 'clap', gain: 0.248, reverb: 0.3, layer: 0.5 },
    tamb: { kind: 'shaker', tone: 7200, decay: 0.05, gain: 0.248, pan: -0.3 },
    jingle: { kind: 'hat', tone: 8400, decay: 0.05, gain: 0.153, pan: 0.3, layer: 0.3 },
    castanet: { kind: 'perc', gain: 0.229, pan: 0.2, reverb: 0.2, layer: 0.35 },
    bite: { kind: 'impact', gain: 0.382, reverb: 0.8 },
  },
  sections: [
    {
      name: 'the bite',
      kind: 'intro',
      bars: 8,
      intensity: 0.24,
      chords: ['i', 'i', 'i', 'i', 'V', 'V', 'V', 'V'],
      parts: {
        bite: once({ dur: 8, vel: 0.6 }),
        silk: melody("-:16 | 5:8 2':8 | -:16 | 5:8 3':8", { octave: 5, vel: 0.36, bars: 4 }),
        bass: melody('1:16 | 1:16 | 1:8 1:8 | 1:4 1:4 1:4 1:4 | ' + oom(['V', 'V', 'V', 'V']), { octave: 2, gate: 0.6, vel: 0.62 }),
        mandolin: melody(['-:64', shake('5'), shake('5'), shake('7'), "2':1 2':1 2':2 2':1 2':1 2':2 2':1 2':1 2':2 5:4"].join(' | '), { octave: 4, vel: 0.5, ramp: [0.4, 1] }),
        tamb: beat('x.x.x.x.x.x.x.x.', { vel: 0.44, ramp: [0.3, 1] }),
        stomp: beat(still(4) + 'x.......x.......x.......x.......x...x...x...x...x...x...x.x.x.x.', { vel: 0.74 }),
      },
    },
    {
      name: 'it starts in the feet',
      kind: 'verse',
      bars: 16,
      intensity: 0.44,
      chords: STAMP_CHORDS,
      parts: {
        mandolin: melody(STAMP, { octave: 4, vel: 0.56 }),
        squeeze: stab('.xx..xx..xx..xx.', { octave: 3, voicing: 'close', gate: 0.8, vel: 0.44 }),
        bass: melody(oom(STAMP_CHORDS), { octave: 2, gate: 0.6, vel: 0.66 }),
        stomp: beat('x.......x.......', { vel: 0.78 }),
        tamb: beat('Xxx.xxx.Xxx.xxx.', { vel: 0.46 }),
      },
    },
    {
      name: 'round and round',
      kind: 'verse',
      bars: 16,
      intensity: 0.54,
      chords: SPIN_CHORDS,
      parts: {
        violin: melody(SPIN, { octave: 4, gate: 0.95, vel: 0.54 }),
        mandolin: stab(CHOP, { octave: 4, voicing: 'close', gate: 1, vel: 0.36 }),
        guitar: stab('.xx..xx..xx..xx.', { octave: 3, voicing: 'open', gate: 1, vel: 0.42 }),
        squeeze: hold({ octave: 3, voicing: 'close', vel: 0.4 }),
        bass: melody(oom(SPIN_CHORDS), { octave: 2, gate: 0.6, vel: 0.66 }),
        stomp: beat('x.......x.......', { vel: 0.78 }),
        tamb: beat('Xxx.xxx.Xxx.xxx.', { vel: 0.46 }),
        castanet: beat('..x...x...x.xxx.', { vel: 0.5 }),
      },
    },
    {
      name: 'faster than is wise',
      kind: 'build',
      bars: 8,
      intensity: 0.68,
      chords: FRENZY_CHORDS,
      parts: {
        mandolin: melody(FRENZY, { octave: 4, vel: 0.54, ramp: [0.8, 1] }),
        clarinet: melody(FRENZY, { octave: 4, vel: 0.46, ramp: [0.7, 1] }),
        squeeze: stab('.xx..xx..xx..xx.', { octave: 3, voicing: 'close', gate: 0.8, vel: 0.44 }),
        guitar: stab(CHOP, { octave: 3, voicing: 'open', gate: 1, vel: 0.42 }),
        bass: melody(oom(FRENZY_CHORDS), { octave: 2, gate: 0.6, vel: 0.68 }),
        stomp: beat('x...x...x...x...', { vel: 0.76, ramp: [0.6, 1] }),
        tamb: beat('xxx.xxx.xxx.xxx.', { vel: 0.46, ramp: [0.5, 1], fillLastBar: 'XxxxXxxxXxxxXXXX' }),
        jingle: beat('x.x.x.x.x.x.x.x.', { vel: 0.5, ramp: [0.4, 1] }),
        castanet: beat('..x...x...x.xxx.', { vel: 0.5 }),
      },
    },
    {
      name: 'tarantella',
      kind: 'drop',
      bars: 16,
      intensity: 0.88,
      chords: STAMP_CHORDS,
      parts: {
        bite: once({ dur: 8, vel: 0.5 }),
        violin: melody(STAMP, { octave: 4, vel: 0.54 }),
        mandolin: melody(STAMP, { octave: 4, vel: 0.56 }),
        clarinet: melody(STAMP, { octave: 5, vel: 0.4 }),
        strings: hold({ octave: 3, voicing: 'open', vel: 0.42 }),
        squeeze: stab('.xx..xx..xx..xx.', { octave: 3, voicing: 'close', gate: 0.8, vel: 0.48 }),
        guitar: stab(CHOP, { octave: 3, voicing: 'open', gate: 1, vel: 0.44 }),
        bass: melody(oom(STAMP_CHORDS), { octave: 2, gate: 0.6, vel: 0.72 }),
        stomp: beat('x...x...x...x...', { vel: 0.82 }),
        clap: beat('....x.......x...', { vel: 0.6 }),
        tamb: beat('Xxx.xxx.Xxx.xxx.', { vel: 0.5 }),
        jingle: beat('x.x.x.x.x.x.x.x.', { vel: 0.5 }),
        castanet: beat('..x...x...x.xxx.', { vel: 0.54 }),
      },
    },
    {
      name: 'out of breath',
      kind: 'break',
      bars: 8,
      intensity: 0.24,
      chords: LIMP_CHORDS,
      parts: {
        mandolin: melody(LIMP, { octave: 4, gate: 0.7, vel: 0.5 }),
        strings: hold({ octave: 2, voicing: 'open', vel: 0.36, every: 2 }),
        silk: melody("-:16 | -:8 5:8 | -:16 | -:8 2':8 | -:16 | -:8 3':8 | -:16 | -:8 7:8", { octave: 5, vel: 0.36 }),
        bass: melody("1:16 | 1:16 | 5,:16 | 5,:16 | 1:16 | 1:16 | 5,:16 | 5,:8 5,:4 5,:4", { octave: 2, gate: 0.8, vel: 0.56 }),
        stomp: beat('x.x.............', { vel: 0.6 }),
      },
    },
    {
      name: 'dance or die',
      kind: 'drop',
      bars: 32,
      intensity: 0.94,
      chords: [...SPIN_CHORDS, ...STAMP_CHORDS, ...FRENZY_CHORDS, ...STAMP_CHORDS],
      parts: {
        bite: once({ dur: 8, vel: 0.5 }),
        violin: melody([SPIN, STAMP, FRENZY, STAMP].join(' | '), { octave: 4, vel: 0.54 }),
        mandolin: [stab(CHOP.repeat(8) + still(24), { octave: 4, voicing: 'close', gate: 1, vel: 0.36 }), melody([REST_8_BARS, STAMP, FRENZY, STAMP].join(' | '), { octave: 4, vel: 0.56 })],
        clarinet: melody([REST_8_BARS, REST_8_BARS, FRENZY, STAMP].join(' | '), { octave: 4, vel: 0.46 }),
        strings: hold({ octave: 3, voicing: 'open', vel: 0.44 }),
        squeeze: stab('.xx..xx..xx..xx.', { octave: 3, voicing: 'close', gate: 0.8, vel: 0.48 }),
        guitar: stab(CHOP, { octave: 3, voicing: 'open', gate: 1, vel: 0.44 }),
        bass: melody(oom([...SPIN_CHORDS, ...STAMP_CHORDS, ...FRENZY_CHORDS, ...STAMP_CHORDS]), { octave: 2, gate: 0.6, vel: 0.74 }),
        stomp: beat('x...x...x...x...', { vel: 0.84 }),
        clap: beat('....x.......x...', { vel: 0.62 }),
        tamb: beat('Xxx.xxx.Xxx.xxx.', { vel: 0.52, fillLastBar: 'XxxxXxxxXxxxXXXX' }),
        jingle: beat('x.x.x.x.x.x.x.x.', { vel: 0.52 }),
        castanet: beat('..x...x...x.xxx.', { vel: 0.56 }),
      },
    },
    {
      name: 'the floor',
      kind: 'outro',
      bars: 8,
      intensity: 0.3,
      chords: STAMP_CHORDS,
      parts: {
        mandolin: melody("5:2 5:2 5:1 6:1 5:2 3:2 3:2 3:1 4:1 3:2 | 2:2 2:2 2:1 3:1 2:2 7,:4 -:4 | 1:2 3:2 5:1 6:1 5:2 1':4 -:4 | 2:2 7,:2 2:1 3:1 2:2 5:4 -:4 | -:64", { octave: 4, vel: 0.5, ramp: [1, 0.5] }),
        squeeze: stab('.xx..xx..xx..xx.', { octave: 3, voicing: 'close', gate: 0.8, vel: 0.42 }),
        bass: melody(oom(STAMP_CHORDS), { octave: 2, gate: 0.6, vel: 0.62 }),
        stomp: beat('x.......x.......', { vel: 0.7, ramp: [1, 0.6] }),
        tamb: beat('Xxx.xxx.Xxx.xxx.', { vel: 0.44, ramp: [1, 0.3] }),
      },
    },
  ],
  loopFrom: 1,
});
