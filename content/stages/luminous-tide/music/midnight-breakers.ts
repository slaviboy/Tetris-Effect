import { arp, beat, composition, hold, melody, once, riff, stab } from '@prismfall/sdk';

/**
 * "Midnight Breakers": the surf lit from inside, E minor at 156 BPM. A guitar soaked in reverb
 * runs the riff down three chords and back, a second guitar chugs the low strings, the snare hits
 * twice where you expect it once and the toms roll in like a set; the chorus is one long
 * tremolo-picked line over an organ, with small bells glowing on top of the wave. Original
 * composition for Prismfall.
 */

/** Tremolo picking: every note of a phrase restruck on each sixteenth of its length. */
const tremolo = (phrase: string): string => phrase.replace(/([0-9][0-9',]*):(\d+)/g, (_m, degree: string, steps: string) => Array.from({ length: Number(steps) }, () => `${degree}:1`).join(' '));

/** The riff (8 bars: i i VII VII VI VI VII VII): an arpeggio and its answer, taken down a step each time. */
const RIFF =
  "1:2 1:2 3:2 5:2 1':2 5:2 3:2 5:2 | 7:2 7:2 1':2 7:2 5:4 -:4 | 7,:2 7,:2 2:2 4:2 7:2 4:2 2:2 4:2 | 6:2 6:2 7:2 6:2 4:4 -:4 | " +
  "6,:2 6,:2 1:2 3:2 6:2 3:2 1:2 3:2 | 5:2 5:2 6:2 5:2 3:4 -:4 | 7,:2 2:2 4:2 7:2 2':2 7:2 4:2 2:2 | 7:1 7:1 7:1 7:1 7:1 7:1 7:1 7:1 2':2 1':2 7:2 5:2";
const RIFF_CHORDS = ['i', 'i', 'VII', 'VII', 'VI', 'VI', 'VII', 'VII'];
/** The chorus line (8 bars: VI VII i i, VI VII v v), written long and picked in tremolo. */
const CHORUS = "3:8 6:8 | 4:8 7:8 | 1':12 7:4 | 5:12 -:4 | 3:8 6:8 | 4:8 2':8 | 2':8 7:8 | 7:4 5:4 2:4 7,:4";
/** The same line a third lower (a fourth where the third would rub), for the second voice. */
const CHORUS_LOW = "1:8 4:8 | 2:8 5:8 | 5:12 5:4 | 3:12 -:4 | 1:8 4:8 | 2:8 7:8 | 7:8 5:8 | 5:4 2:4 7,:4 5,:4";
const CHORUS_CHORDS = ['VI', 'VII', 'i', 'i', 'VI', 'VII', 'v', 'v'];
/** A roll down the toms in the last bar of eight. */
const TOM_ROLL = "-:16 | -:16 | -:16 | -:16 | -:16 | -:16 | -:16 | 5:1 5:1 5:1 5:1 3:1 3:1 3:1 3:1 1:1 1:1 1:1 1:1 5,:1 5,:1 5,:1 5,:1";

export default composition({
  id: 'luminous-tide-midnight-breakers',
  title: 'Midnight Breakers',
  bpm: 156,
  beatsPerBar: 4,
  key: 'E',
  scale: 'minor',
  swing: 0,
  space: { decay: 2.6, wet: 0.34, damping: 0.35 },
  stinger: 'lead',
  instruments: {
    lead: { kind: 'guitar', decay: 0.9, cutoff: 5200, detune: 3, gain: 0.465, pan: -0.1, reverb: 0.7, delay: 0.25 },
    rhythm: { kind: 'guitar', decay: 0.25, cutoff: 2600, gain: 0.348, pan: 0.3, reverb: 0.3 },
    organ: { kind: 'organ', voices: 3, cutoff: 2800, attack: 0.01, release: 0.12, gain: 0.232, pan: 0.15, reverb: 0.4, layer: 0.25 },
    sax: { kind: 'brass', voices: 2, detune: 8, cutoff: 1500, attack: 0.03, release: 0.12, gain: 0.302, pan: -0.25, reverb: 0.4, layer: 0.5 },
    glow: { kind: 'bell', ratio: 5.2, index: 0.9, decay: 1.4, gain: 0.163, pan: 0.3, reverb: 0.7, delay: 0.35, layer: 0.4 },
    bass: { kind: 'bass', wave: 'triangle', cutoff: 520, envAmount: 1.6, decay: 0.16, gain: 0.534 },
    kick: { kind: 'kick', tone: 105, decay: 0.22, gain: 0.697 },
    snare: { kind: 'snare', tone: 210, decay: 0.14, gain: 0.348, reverb: 0.45 },
    ride: { kind: 'hat', tone: 7800, decay: 0.05, gain: 0.139, pan: 0.2 },
    toms: { kind: 'tom', decay: 0.2, gain: 0.418, pan: -0.15, reverb: 0.4 },
    clap: { kind: 'clap', gain: 0.209, reverb: 0.4, layer: 0.5 },
    wave: { kind: 'crash', tone: 3200, decay: 2.6, gain: 0.232, reverb: 0.7 },
    swell: { kind: 'riser', gain: 0.302, reverb: 0.6 },
  },
  sections: [
    {
      name: 'the swell',
      kind: 'intro',
      bars: 4,
      intensity: 0.3,
      chords: ['i'],
      parts: {
        wave: once({ dur: 16, vel: 0.6 }),
        rhythm: riff('x.x.x.x.x.x.x.x.', [1, 1, 8, 1, 5, 1, 8, 1], { octave: 3, gate: 0.6, vel: 0.62, ramp: [0.6, 1] }),
        bass: riff('................................x.x.x.x.x.x.x.x.x.x.x.x.x.x.x.x.', [1], { octave: 2, gate: 0.7, vel: 0.62 }),
        kick: beat('................................x.......x.......x.......x.x.....', { vel: 0.8 }),
        ride: beat('x.x.x.x.x.x.x.x.', { vel: 0.5, ramp: [0.3, 1] }),
        toms: melody("-:16 | -:16 | -:16 | 5:1 5:1 5:1 5:1 3:1 3:1 3:1 3:1 1:1 1:1 1:1 1:1 5,:1 5,:1 5,:1 5,:1", { octave: 3, vel: 0.6 }),
      },
    },
    {
      name: 'glow in the shorebreak',
      kind: 'verse',
      bars: 16,
      intensity: 0.5,
      chords: RIFF_CHORDS,
      parts: {
        lead: melody(RIFF, { octave: 3, vel: 0.54 }),
        rhythm: riff('x.x.x.x.x.x.x.x.', [1, 1, 8, 1, 5, 1, 8, 1], { octave: 3, gate: 0.6, vel: 0.46 }),
        bass: riff('x.x.x.x.x.x.x.x.', [1, 1, 1, 1, 1, 1, 5, 7], { octave: 2, gate: 0.7, vel: 0.6 }),
        kick: beat('x.......x.x.....', { vel: 0.85 }),
        snare: beat('....x.x.....x...', { vel: 0.7 }),
        ride: beat('x.x.x.x.x.x.x.x.', { vel: 0.5 }),
        toms: melody(TOM_ROLL, { octave: 3, vel: 0.6 }),
      },
    },
    {
      name: 'a set coming in',
      kind: 'build',
      bars: 8,
      intensity: 0.68,
      chords: ['iv', 'iv', 'v', 'v', 'iv', 'iv', 'v', 'v'],
      parts: {
        lead: melody(tremolo("4:8 6:8 | 1':8 6:8 | 5:8 7:8 | 2':8 7:8 | 4:8 1':8 | 4':8 1':8 | 5:8 2':8 | 5':12 -:4"), { octave: 3, vel: 0.46, ramp: [0.6, 1] }),
        rhythm: riff('x.x.x.x.x.x.x.x.', [1, 1, 8, 1, 5, 1, 8, 1], { octave: 3, gate: 0.6, vel: 0.46 }),
        organ: hold({ octave: 4, voicing: 'close', vel: 0.38 }),
        bass: riff('x.x.x.x.x.x.x.x.', [1, 1, 1, 1, 1, 1, 1, 1], { octave: 2, gate: 0.7, vel: 0.66 }),
        kick: beat('x...x...x...x...', { ramp: [0.7, 1] }),
        snare: beat('....x.x.....x...', { vel: 0.8, ramp: [0.6, 1], fillLastBar: 'x.x.x.x.xxxxxxxx' }),
        toms: melody("-:16 | 5:2 5:2 3:2 3:2 1:2 1:2 5,:2 5,:2 | -:16 | 5:2 5:2 3:2 3:2 1:2 1:2 5,:2 5,:2", { octave: 3, vel: 0.56 }),
        ride: beat('x.x.x.x.x.x.x.x.', { vel: 0.5, ramp: [0.6, 1] }),
        swell: once({ vel: 0.8 }),
      },
    },
    {
      name: 'midnight breakers',
      kind: 'drop',
      bars: 16,
      intensity: 0.9,
      chords: CHORUS_CHORDS,
      parts: {
        wave: once({ dur: 16, vel: 0.6 }),
        lead: melody(tremolo(CHORUS), { octave: 4, vel: 0.5 }),
        rhythm: riff('x.x.x.x.x.x.x.x.', [1, 1, 8, 1, 5, 1, 8, 1], { octave: 3, gate: 0.6, vel: 0.46 }),
        organ: stab('x.....x...x.....', { octave: 4, voicing: 'close', gate: 3, vel: 0.44 }),
        glow: arp({ rate: 4, octave: 5, span: 1, order: 'random', vel: 0.32, gate: 2 }),
        bass: riff('x.x.x.x.x.x.x.x.', [1, 1, 1, 1, 1, 1, 5, 7], { octave: 2, gate: 0.7, vel: 0.7 }),
        kick: beat('x.......x.x.....'),
        snare: beat('....x.x.....x...', { vel: 0.85 }),
        clap: beat('....x.......x...', { vel: 0.7 }),
        ride: beat('x.x.x.x.x.x.x.x.', { vel: 0.55 }),
        toms: melody(TOM_ROLL, { octave: 3, vel: 0.62 }),
      },
    },
    {
      name: 'between sets',
      kind: 'break',
      bars: 8,
      intensity: 0.28,
      chords: CHORUS_CHORDS,
      parts: {
        bass: riff('x.......x.x.....', [1, 5, 8], { octave: 2, gate: 0.8, vel: 0.62 }),
        rhythm: riff('x.x.x.x.x.x.x.x.', [1, 1, 8, 1, 5, 1, 8, 1], { octave: 3, gate: 0.5, vel: 0.36 }),
        lead: melody(CHORUS, { octave: 4, gate: 1, vel: 0.44 }),
        glow: arp({ rate: 4, octave: 5, span: 1, order: 'random', vel: 0.32, gate: 2 }),
        kick: beat('x...............', { vel: 0.7 }),
        ride: beat('..x...x...x...x.', { vel: 0.4 }),
      },
    },
    {
      name: 'second set',
      kind: 'drop',
      bars: 16,
      intensity: 0.86,
      chords: RIFF_CHORDS,
      parts: {
        lead: melody(RIFF, { octave: 3, vel: 0.56 }),
        sax: melody(RIFF, { octave: 2, vel: 0.5 }),
        rhythm: riff('x.x.x.x.x.x.x.x.', [1, 1, 8, 1, 5, 1, 8, 1], { octave: 3, gate: 0.6, vel: 0.46 }),
        organ: stab('..x...x...x...x.', { octave: 4, voicing: 'close', gate: 1.5, vel: 0.42 }),
        bass: riff('x.x.x.x.x.x.x.x.', [1, 1, 1, 1, 1, 1, 5, 7], { octave: 2, gate: 0.7, vel: 0.7 }),
        kick: beat('x.......x.x.....'),
        snare: beat('....x.x.....x...', { vel: 0.85 }),
        clap: beat('....x.......x...', { vel: 0.7 }),
        ride: beat('x.x.x.x.x.x.x.x.', { vel: 0.55 }),
        toms: melody(TOM_ROLL, { octave: 3, vel: 0.62 }),
      },
    },
    {
      name: 'whitewater',
      kind: 'drop',
      bars: 16,
      intensity: 0.95,
      chords: CHORUS_CHORDS,
      parts: {
        wave: once({ dur: 16, vel: 0.6 }),
        lead: melody(tremolo(CHORUS), { octave: 4, vel: 0.52 }),
        sax: melody(CHORUS_LOW, { octave: 4, vel: 0.5 }),
        rhythm: riff('x.x.x.x.x.x.x.x.', [1, 1, 8, 1, 5, 1, 8, 1], { octave: 3, gate: 0.6, vel: 0.48 }),
        organ: stab('x.....x...x.....', { octave: 4, voicing: 'close', gate: 3, vel: 0.44 }),
        glow: arp({ rate: 2, octave: 5, span: 1, order: 'random', vel: 0.3, gate: 2 }),
        bass: riff('x.x.x.x.x.x.x.x.', [1, 1, 1, 1, 1, 1, 5, 7], { octave: 2, gate: 0.7, vel: 0.72 }),
        kick: beat('x.......x.x.....'),
        snare: beat('....x.x.....x...', { vel: 0.88 }),
        clap: beat('....x.......x...', { vel: 0.7 }),
        ride: beat('x.x.x.x.x.x.x.x.', { vel: 0.55 }),
        toms: melody(TOM_ROLL, { octave: 3, vel: 0.64 }),
      },
    },
    {
      name: 'foam',
      kind: 'outro',
      bars: 4,
      intensity: 0.34,
      chords: ['i', 'i', 'VII', 'VII'],
      parts: {
        rhythm: riff('x.x.x.x.x.x.x.x.', [1, 1, 8, 1, 5, 1, 8, 1], { octave: 3, gate: 0.6, vel: 0.46, ramp: [1, 0.5] }),
        bass: riff('x.......x.......', [1, 5], { octave: 2, gate: 0.8, vel: 0.6 }),
        kick: beat('x.......x.x.....', { ramp: [1, 0.5] }),
        ride: beat('x.x.x.x.x.x.x.x.', { vel: 0.5, ramp: [1, 0.3] }),
        lead: melody("1:2 1:2 3:2 5:2 1':8 | -:16 | 7,:2 7,:2 2:2 4:2 7:8 | -:16", { octave: 3, vel: 0.5 }),
      },
    },
  ],
  loopFrom: 1,
});
