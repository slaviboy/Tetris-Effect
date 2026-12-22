import { beat, composition, hold, melody, once, stab } from '@prismfall/sdk';

/**
 * "The Lure": one small light, swaying, and something very patient behind it. A phrygian in five
 * (three and two) at 76 BPM, with a lazy swing. A bell bobs between the fifth and the note a
 * half step above it and never changes whatever the harmony does underneath; a bass creeps to the
 * note below each root and back, an electric piano drops chords into the gaps and a slow
 * drum-kit beat leans on the fourth beat. The light flickers faster, goes out, and the jaws
 * close: low brass, a heavy kick and a voice that slides between its notes like something
 * swallowing. Then, a little way off, another light. Original composition for Prismfall.
 */

/** The lure (2 bars): it bobs up a half step and back, waits, and bobs again a little lower. */
const LURE = "5':6 6':2 5':4 -:8 | -:4 5':2 6':2 5':4 3':4 -:4";
/** A second light, a third lower and a bar behind. */
const OTHER = "-:20 | 3':6 4':2 3':4 -:8";
const WATER = ['i', 'i', 'II', 'i', 'iv', 'iv', 'II', 'vii'];
const JAWS = ['i', 'II', 'i', 'vii', 'i', 'II', 'III', 'II'];
/** The voice (8 bars: i II i vii, i II III II): it leans on the flat second and ends there, a half step above home. */
const SWALLOW = "1':8 7:4 1':8 | 2':12 1':8 | 3':8 1':4 5:8 | 4':12 2':8 | 1':6 3':6 5':8 | 6':8 4':4 2':8 | 3':4 5':8 7':8 | 6':12 2':8";
/** What it sings before that, in the gaps (8 bars over the verse chords). */
const NEARER = "-:20 | -:20 | 2':12 1':8 | -:20 | 4':8 3':4 1':8 | -:20 | 2':12 4':8 | 2':12 -:8";
/** The bass, written out: each root, a breath, the root again, the note below it, and back. */
const CREEP: Record<string, readonly [string, string]> = { i: ['1', '7,'], II: ['2', '1'], III: ['3', '2'], iv: ['4', '3'], vii: ['7,', '6,'] };
const creep = (chords: readonly string[]): string => chords.map((chord) => CREEP[chord] as readonly [string, string]).map(([root, below]) => `${root}:6 -:2 ${root}:4 ${below}:4 ${root}:4`).join(' | ');
const under = (chords: readonly string[]): string => chords.map((chord) => `${(CREEP[chord] as readonly [string, string])[0]}:20`).join(' | ');
/** Five beats of drums: the kick on one and just before four, the snare on four. */
const KICK = 'x.........x.........';
const SNARE = '............x......o';
const HAT = 'x.xxx.x.x.xxx.x.x.x.';

export default composition({
  id: 'blackwater-the-lure',
  title: 'The Lure',
  bpm: 76,
  beatsPerBar: 5,
  key: 'A',
  scale: 'phrygian',
  swing: 0.18,
  space: { decay: 5.4, wet: 0.4, damping: 0.6 },
  stinger: 'lamp',
  instruments: {
    lamp: { kind: 'bell', ratio: 3.5, index: 1.2, decay: 2.6, gain: 0.22, pan: 0.2, reverb: 0.8, delay: 0.4 },
    other: { kind: 'bell', ratio: 4.2, index: 1, decay: 2.2, gain: 0.15, pan: -0.3, reverb: 0.85, delay: 0.45, layer: 0.3 },
    voice: { kind: 'lead', wave: 'sine', voices: 2, detune: 9, cutoff: 2200, envAmount: 0.2, attack: 0.14, decay: 2.5, release: 0.6, gain: 0.52, pan: -0.05, reverb: 0.7, delay: 0.3, glide: 0.22 },
    keys: { kind: 'epiano', ratio: 2, index: 0.7, decay: 1.6, gain: 0.36, pan: -0.25, reverb: 0.5, delay: 0.2 },
    pad: { kind: 'pad', wave: 'sawtooth', voices: 5, detune: 18, cutoff: 620, attack: 2.5, release: 4, gain: 0.24, reverb: 0.8 },
    choir: { kind: 'choir', attack: 1.6, release: 3, gain: 0.18, reverb: 0.9, layer: 0.5 },
    jaws: { kind: 'brass', voices: 3, detune: 12, cutoff: 700, attack: 0.08, release: 0.5, sustain: 0.85, gain: 0.46, reverb: 0.6, layer: 0.5 },
    bass: { kind: 'bass', wave: 'sawtooth', cutoff: 300, resonance: 4, envAmount: 1.8, decay: 0.3, gain: 0.62 },
    sub: { kind: 'sub', attack: 0.05, release: 0.6, gain: 0.46 },
    kick: { kind: 'kick', tone: 64, decay: 0.36, gain: 0.72, drive: 0.3 },
    snare: { kind: 'snare', tone: 150, decay: 0.22, gain: 0.36, reverb: 0.5 },
    clap: { kind: 'clap', gain: 0.22, reverb: 0.6, layer: 0.5 },
    hat: { kind: 'hat', tone: 6800, decay: 0.03, gain: 0.267, pan: 0.3 },
    open: { kind: 'openhat', tone: 6000, decay: 0.22, gain: 0.187, pan: -0.3, layer: 0.45 },
    rim: { kind: 'perc', gain: 0.24, pan: -0.2, reverb: 0.45, delay: 0.25 },
    riser: { kind: 'riser', gain: 0.26, reverb: 0.85 },
    impact: { kind: 'impact', gain: 0.46, reverb: 0.9 },
  },
  sections: [
    {
      name: 'a light',
      kind: 'intro',
      bars: 2,
      intensity: 0.14,
      chords: ['i'],
      parts: {
        lamp: melody(LURE, { octave: 4, vel: 0.46 }),
        sub: melody('1:40', { octave: 1, gate: 1, vel: 0.5 }),
      },
    },
    {
      name: 'closer',
      kind: 'verse',
      bars: 8,
      intensity: 0.34,
      chords: WATER,
      parts: {
        lamp: melody(LURE, { octave: 4, vel: 0.46 }),
        pad: hold({ octave: 3, voicing: 'open', vel: 0.38 }),
        bass: melody(creep(WATER), { octave: 2, gate: 0.85, vel: 0.56 }),
        sub: melody(under(WATER), { octave: 1, gate: 0.95, vel: 0.5 }),
        rim: beat('............x.......', { vel: 0.5 }),
        hat: beat('x...x...x...x...x...', { vel: 0.44 }),
      },
    },
    {
      name: 'closer still',
      kind: 'verse',
      bars: 8,
      intensity: 0.48,
      chords: WATER,
      parts: {
        lamp: melody(LURE, { octave: 4, vel: 0.46 }),
        voice: melody(NEARER, { octave: 3, gate: 0.95, vel: 0.52 }),
        keys: stab('......x.........x...', { octave: 3, voicing: 'close', gate: 3, vel: 0.46 }),
        pad: hold({ octave: 3, voicing: 'open', vel: 0.4 }),
        bass: melody(creep(WATER), { octave: 2, gate: 0.85, vel: 0.6 }),
        sub: melody(under(WATER), { octave: 1, gate: 0.95, vel: 0.52 }),
        kick: beat(KICK, { vel: 0.7 }),
        snare: beat(SNARE, { vel: 0.56 }),
        hat: beat(HAT, { vel: 0.44 }),
      },
    },
    {
      name: 'the light goes out',
      kind: 'build',
      bars: 4,
      intensity: 0.6,
      chords: ['II', 'II', 'vii', 'II'],
      parts: {
        lamp: melody("5':4 5':4 5':4 5':4 5':4 | 5':2 5':2 5':2 5':2 5':2 5':2 5':2 5':2 5':2 5':2 | 6':2 6':2 6':2 6':2 6':2 6':2 6':2 6':2 6':2 6':2 | 6':1 6':1 6':1 6':1 6':1 6':1 6':1 6':1 6':1 6':1 6':1 6':1 -:8", { octave: 4, vel: 0.44, ramp: [0.7, 1] }),
        keys: stab('......x.........x...', { octave: 3, voicing: 'close', gate: 3, vel: 0.46 }),
        pad: hold({ octave: 3, voicing: 'open', vel: 0.42 }),
        bass: melody(creep(['II', 'II', 'vii']) + ' | 2:6 -:2 2:4 -:8', { octave: 2, gate: 0.85, vel: 0.6 }),
        sub: melody('2:20 | 2:20 | 7,:20 | 2:12 -:8', { octave: 1, gate: 0.95, vel: 0.54 }),
        kick: beat(KICK + KICK + KICK + 'x.....x...x.........', { vel: 0.7 }),
        snare: beat(SNARE + SNARE + SNARE + '....................', { vel: 0.56 }),
        hat: beat(HAT + HAT + HAT + 'xxxxxxxxxxxx........', { vel: 0.44, ramp: [0.7, 1] }),
        riser: once({ step: 40, dur: 32, vel: 0.6 }),
      },
    },
    {
      name: 'the snap',
      kind: 'drop',
      bars: 8,
      intensity: 0.86,
      chords: JAWS,
      parts: {
        impact: once({ dur: 8, vel: 0.66 }),
        voice: melody(SWALLOW, { octave: 3, gate: 0.95, vel: 0.58 }),
        jaws: [melody(under(JAWS), { octave: 2, gate: 0.9, vel: 0.56 }), melody('5:20 | 6:20 | 5:20 | 4:20 | 5:20 | 6:20 | 7:20 | 6:20', { octave: 2, gate: 0.9, vel: 0.46 })],
        choir: hold({ octave: 3, voicing: 'open', vel: 0.4 }),
        keys: stab('......x.........x...', { octave: 3, voicing: 'close', gate: 3, vel: 0.5 }),
        pad: hold({ octave: 3, voicing: 'open', vel: 0.42 }),
        bass: melody(creep(JAWS), { octave: 2, gate: 0.85, vel: 0.68 }),
        sub: melody(under(JAWS), { octave: 1, gate: 0.95, vel: 0.58 }),
        kick: beat('x.....x...x.........', { vel: 0.82 }),
        snare: beat(SNARE, { vel: 0.68 }),
        clap: beat('............x.......', { vel: 0.56 }),
        hat: beat(HAT, { vel: 0.5 }),
        open: beat('..................x.', { vel: 0.5 }),
        rim: beat('......x.........x...', { vel: 0.46 }),
      },
    },
    {
      name: 'nothing there',
      kind: 'break',
      bars: 4,
      intensity: 0.18,
      chords: ['i', 'i', 'II', 'i'],
      parts: {
        pad: hold({ octave: 3, voicing: 'open', vel: 0.4 }),
        sub: melody('1:40 | 2:20 1:20', { octave: 1, gate: 0.95, vel: 0.5 }),
        lamp: melody('-:40 | ' + LURE, { octave: 4, vel: 0.42 }),
      },
    },
    {
      name: 'another light',
      kind: 'verse',
      bars: 8,
      intensity: 0.5,
      chords: WATER,
      parts: {
        lamp: melody(LURE, { octave: 4, vel: 0.46 }),
        other: melody(OTHER, { octave: 4, vel: 0.42 }),
        voice: melody('1:20 | 7,:20 | 2:20 | 1:20 | 4:20 | 3:12 4:8 | 2:20 | 2:12 7,:8', { octave: 3, gate: 1, vel: 0.5 }),
        keys: stab('......x.........x...', { octave: 3, voicing: 'close', gate: 3, vel: 0.46 }),
        pad: hold({ octave: 3, voicing: 'open', vel: 0.4 }),
        bass: melody(creep(WATER), { octave: 2, gate: 0.85, vel: 0.6 }),
        sub: melody(under(WATER), { octave: 1, gate: 0.95, vel: 0.52 }),
        kick: beat(KICK, { vel: 0.72 }),
        snare: beat(SNARE, { vel: 0.58, fillLastBar: '............x...x.xx' }),
        hat: beat(HAT, { vel: 0.46 }),
      },
    },
    {
      name: 'all teeth',
      kind: 'drop',
      bars: 8,
      intensity: 0.92,
      chords: JAWS,
      parts: {
        impact: once({ dur: 8, vel: 0.66 }),
        voice: melody(SWALLOW, { octave: 3, gate: 0.95, vel: 0.6 }),
        lamp: melody(SWALLOW, { octave: 4, vel: 0.4 }),
        other: melody(LURE, { octave: 4, vel: 0.4 }),
        jaws: [melody(under(JAWS), { octave: 2, gate: 0.9, vel: 0.58 }), melody('5:20 | 6:20 | 5:20 | 4:20 | 5:20 | 6:20 | 7:20 | 6:20', { octave: 2, gate: 0.9, vel: 0.48 })],
        choir: hold({ octave: 3, voicing: 'open', vel: 0.42 }),
        keys: stab('......x.........x...', { octave: 3, voicing: 'close', gate: 3, vel: 0.5 }),
        pad: hold({ octave: 3, voicing: 'open', vel: 0.42 }),
        bass: melody(creep(JAWS), { octave: 2, gate: 0.85, vel: 0.7 }),
        sub: melody(under(JAWS), { octave: 1, gate: 0.95, vel: 0.6 }),
        kick: beat('x.....x...x.........', { vel: 0.84 }),
        snare: beat(SNARE, { vel: 0.7, fillLastBar: '............x...x.xx' }),
        clap: beat('............x.......', { vel: 0.58 }),
        hat: beat('x.xxx.xxx.xxx.xxx.xx', { vel: 0.5 }),
        open: beat('..................x.', { vel: 0.5 }),
        rim: beat('......x.........x...', { vel: 0.48 }),
      },
    },
    {
      name: 'the light again',
      kind: 'outro',
      bars: 2,
      intensity: 0.22,
      chords: ['i'],
      parts: {
        lamp: melody(LURE, { octave: 4, vel: 0.44 }),
        pad: hold({ octave: 3, voicing: 'open', vel: 0.4, every: 2 }),
        sub: melody('1:40', { octave: 1, gate: 1, vel: 0.5 }),
      },
    },
  ],
  loopFrom: 1,
});
