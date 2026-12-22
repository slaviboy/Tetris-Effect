import { bassline, beat, composition, hold, melody, once, riff, stab, strum } from '@prismfall/sdk';

/**
 * "Standoff at Red Rock": two shadows and a long street, C# harmonic minor at 100 BPM. A bell, a
 * low twanging guitar with the tune and nothing else for a while; a whistle takes it up over a
 * slow strum and a far snare, the drums find the gallop, and a trumpet rides out over cellos,
 * shouted voices and a tremolo guitar. It stops dead for the wind once, and then somebody draws.
 * Original composition for Prismfall.
 */

/** The lonely tune (8 bars: i i VI V, i iv V i): up a fifth and hold, then the turn around the fifth. */
const TUNE = "1:6 5:2 5:8 | 5:4 6:2 5:2 3:8 | 6:6 1':2 1':8 | 7:4 1':2 7:2 5:8 | 1':6 5:2 3':8 | 4':4 3':2 1':2 6:8 | 5:4 7:4 2':4 7:4 | 1':12 -:4";
const TUNE_CHORDS = ['i', 'i', 'VI', 'V', 'i', 'iv', 'V', 'i'];
/** The ride (8 bars: i VI iv V, i VI V i): the trumpet's, rising through each chord. */
const RIDE = "5:6 1':2 3':8 | 4':2 3':2 1':4 6:8 | 6:6 1':2 4':8 | 5':2 4':2 2':4 7:8 | 5:6 1':2 3':8 | 6':6 5':2 3':8 | 5':8 4':4 2':4 | 1':12 -:4";
const RIDE_CHORDS = ['i', 'VI', 'iv', 'V', 'i', 'VI', 'V', 'i'];
const GALLOP = 'x.xxx.xxx.xxx.xx';
const REST_8 = '-:16 | -:16 | -:16 | -:16 | -:16 | -:16 | -:16 | -:16';

export default composition({
  id: 'last-frontier-standoff-at-red-rock',
  title: 'Standoff at Red Rock',
  bpm: 100,
  beatsPerBar: 4,
  key: 'C#',
  scale: 'harmonicMinor',
  swing: 0,
  space: { decay: 3.6, wet: 0.34, damping: 0.45 },
  stinger: 'twang',
  instruments: {
    twang: { kind: 'guitar', decay: 1.8, cutoff: 3800, detune: 4, gain: 0.887, pan: -0.15, reverb: 0.5, delay: 0.3 },
    whistle: { kind: 'flute', index: 0.6, attack: 0.05, release: 0.2, gain: 0.532, pan: 0.15, reverb: 0.6, delay: 0.2, glide: 0.05 },
    trumpet: { kind: 'brass', voices: 2, detune: 6, cutoff: 2400, attack: 0.04, release: 0.2, gain: 0.503, pan: 0.05, reverb: 0.5, delay: 0.12, layer: 0.45 },
    tremolo: { kind: 'guitar', decay: 0.3, cutoff: 4400, gain: 0.296, pan: 0.3, reverb: 0.5, layer: 0.5 },
    strummer: { kind: 'guitar', decay: 0.9, cutoff: 3000, gain: 0.414, pan: 0.25, reverb: 0.35 },
    cellos: { kind: 'strings', wave: 'sawtooth', voices: 4, detune: 10, cutoff: 1300, attack: 0.03, release: 0.15, gain: 0.385, pan: -0.2, reverb: 0.4, layer: 0.3 },
    drone: { kind: 'pad', wave: 'sawtooth', voices: 4, detune: 14, cutoff: 500, attack: 2, release: 3.6, gain: 0.325, reverb: 0.6 },
    choir: { kind: 'choir', attack: 1.2, release: 2.6, gain: 0.237, reverb: 0.7, layer: 0.35 },
    chant: { kind: 'choir', attack: 0.04, release: 0.3, gain: 0.296, reverb: 0.5, layer: 0.5 },
    bass: { kind: 'bass', wave: 'triangle', cutoff: 440, envAmount: 1.6, decay: 0.2, gain: 0.74 },
    kick: { kind: 'kick', tone: 90, decay: 0.3, gain: 0.887 },
    snare: { kind: 'snare', tone: 190, decay: 0.12, gain: 0.385, reverb: 0.4 },
    timpani: { kind: 'tom', decay: 0.5, gain: 0.74, reverb: 0.45 },
    rattle: { kind: 'shaker', tone: 7200, decay: 0.03, gain: 0.177, pan: -0.35, layer: 0.2 },
    bell: { kind: 'bell', ratio: 3.2, index: 2.8, decay: 4.5, gain: 0.355, pan: 0.25, reverb: 0.8 },
    wind: { kind: 'riser', gain: 0.325, reverb: 0.7 },
    shot: { kind: 'impact', gain: 0.414, reverb: 0.8 },
    cymbal: { kind: 'crash', gain: 0.207, reverb: 0.5 },
  },
  sections: [
    {
      name: 'the noon bell',
      kind: 'intro',
      bars: 4,
      intensity: 0.2,
      chords: ['i'],
      parts: {
        bell: melody('1:32 5,:32', { octave: 4, vel: 0.5 }),
        drone: hold({ octave: 2, voicing: 'open', vel: 0.5, every: 4 }),
        wind: once({ dur: 32, vel: 0.4 }),
        strummer: strum('................................D...............................', { octave: 3, voicing: 'open', gate: 12, vel: 0.5, spread: 0.7 }),
        timpani: riff('x...............', [1], { octave: 3, gate: 0.8, vel: 0.46 }),
        snare: beat('................................x.xxx.xxx.xxx.xxx.xxx.xxx.xxxxxx', { vel: 0.5, ramp: [0.2, 1] }),
      },
    },
    {
      name: 'two shadows',
      kind: 'verse',
      bars: 8,
      intensity: 0.4,
      chords: TUNE_CHORDS,
      parts: {
        twang: melody(TUNE, { octave: 3, vel: 0.56 }),
        drone: hold({ octave: 2, voicing: 'open', vel: 0.46, every: 2 }),
        bass: bassline('x.........x.....', { octave: 2, gate: 0.8, vel: 0.62 }),
        timpani: riff('x...............', [1], { octave: 3, gate: 0.8, vel: 0.5 }),
        rattle: beat('................................................xxxxxxxxxxxxxxxx', { vel: 0.5, ramp: [0.6, 1] }),
        bell: melody('1:64 5,:64', { octave: 4, vel: 0.4 }),
      },
    },
    {
      name: 'nobody blinks',
      kind: 'verse',
      bars: 8,
      intensity: 0.52,
      chords: TUNE_CHORDS,
      parts: {
        whistle: melody(TUNE, { octave: 5, vel: 0.5 }),
        twang: melody("-:16 | -:8 1:8 | -:16 | -:8 5,:8 | -:16 | -:8 4:8 | -:16 | -:4 5,:4 7,:4 1:4", { octave: 3, vel: 0.5 }),
        strummer: strum('D.....d.d...d.u.', { octave: 3, voicing: 'open', gate: 3, vel: 0.46, spread: 0.3 }),
        choir: hold({ octave: 3, voicing: 'open', vel: 0.38 }),
        drone: hold({ octave: 2, voicing: 'open', vel: 0.44, every: 2 }),
        bass: bassline('x.......x.....x.', { octave: 2, gate: 0.8, vel: 0.64 }),
        snare: beat('o.ooo.ooX.ooo.oo', { vel: 0.5 }),
        timpani: riff('x...............', [1], { octave: 3, gate: 0.8, vel: 0.52 }),
        kick: beat('x...............', { vel: 0.7 }),
      },
    },
    {
      name: 'hands by their sides',
      kind: 'build',
      bars: 4,
      intensity: 0.7,
      chords: ['iv', 'iv', 'V', 'V'],
      parts: {
        cellos: riff(GALLOP, [1, 1, 1, 5, 5, 5, 8, 8, 8, 5, 5, 5], { octave: 3, gate: 0.6, vel: 0.46, ramp: [0.5, 1] }),
        bass: bassline('x.x.x.x.x.x.x.x.', { octave: 2, gate: 0.6, vel: 0.64 }),
        strummer: strum('D...D...D...D...', { octave: 3, voicing: 'open', gate: 2.5, vel: 0.46, spread: 0.3 }),
        choir: hold({ octave: 3, voicing: 'open', vel: 0.42 }),
        trumpet: melody("-:16 | -:16 | 5:6 5:2 7:4 2':4 | 5':12 -:4", { octave: 4, vel: 0.52 }),
        snare: beat(GALLOP, { vel: 0.6, ramp: [0.3, 1], fillLastBar: 'xxxxxxxxxxxxxxxx' }),
        kick: beat('x.......x.......', { vel: 0.75, ramp: [0.6, 1] }),
        timpani: riff('x.......x.......', [1, 1], { octave: 3, gate: 0.8, vel: 0.56, ramp: [0.6, 1] }),
        wind: once({ vel: 0.7 }),
      },
    },
    {
      name: 'standoff at red rock',
      kind: 'drop',
      bars: 16,
      intensity: 0.9,
      chords: [...RIDE_CHORDS, ...TUNE_CHORDS],
      parts: {
        cymbal: once({ dur: 4, vel: 0.6 }),
        bell: melody('1:128', { octave: 4, vel: 0.44 }),
        trumpet: melody(RIDE + ' | ' + TUNE, { octave: 4, vel: 0.56 }),
        whistle: melody(REST_8 + ' | ' + TUNE, { octave: 5, vel: 0.46 }),
        tremolo: riff('xxxxxxxxxxxxxxxx', [5, 5, 5, 5, 8, 8, 8, 8, 10, 10, 10, 10, 8, 8, 8, 8], { octave: 3, gate: 0.8, vel: 0.4 }),
        cellos: riff(GALLOP, [1, 1, 1, 5, 5, 5, 8, 8, 8, 5, 5, 5], { octave: 3, gate: 0.6, vel: 0.48 }),
        chant: stab('....x.......x...', { octave: 3, voicing: 'close', gate: 2, vel: 0.5 }),
        choir: hold({ octave: 3, voicing: 'open', vel: 0.4 }),
        bass: bassline(GALLOP, { octave: 2, gate: 0.6, vel: 0.68 }),
        kick: beat('x.......x.......', { vel: 0.85 }),
        snare: beat('o.ooX.ooo.ooX.oo', { vel: 0.62 }),
        timpani: riff('x.........x.x...', [1, 5, 1], { octave: 3, gate: 0.8, vel: 0.6 }),
      },
    },
    {
      name: 'only the wind',
      kind: 'break',
      bars: 8,
      intensity: 0.24,
      chords: ['i', 'i', 'VI', 'VI', 'iv', 'iv', 'V', 'V'],
      parts: {
        bell: melody('1:64 5,:64', { octave: 4, vel: 0.46 }),
        drone: hold({ octave: 2, voicing: 'open', vel: 0.46, every: 2 }),
        twang: melody("1:8 5:8 | -:16 | 6:8 3':8 | -:16 | 4:8 1':8 | -:16 | 5:8 7:8 | 2':12 -:4", { octave: 3, vel: 0.54 }),
        whistle: melody("-:16 | 5:12 -:4 | -:16 | 3':12 -:4 | -:16 | 1':12 -:4 | -:16 | -:16", { octave: 5, vel: 0.5 }),
        strummer: strum('................D...............', { octave: 3, voicing: 'open', gate: 12, vel: 0.5, spread: 0.7 }),
        bass: bassline('x...............', { octave: 2, gate: 0.9, vel: 0.56 }),
        timpani: riff('x...............................', [1], { octave: 3, gate: 0.8, vel: 0.5 }),
        wind: once({ step: 96, dur: 32, vel: 0.6 }),
      },
    },
    {
      name: 'draw',
      kind: 'drop',
      bars: 8,
      intensity: 0.95,
      chords: RIDE_CHORDS,
      parts: {
        shot: once({ dur: 8, vel: 0.8 }),
        cymbal: once({ dur: 4, vel: 0.6 }),
        bell: melody('1:64 5,:64', { octave: 4, vel: 0.44 }),
        trumpet: melody(RIDE, { octave: 4, vel: 0.58 }),
        whistle: melody(RIDE, { octave: 5, vel: 0.46 }),
        tremolo: riff('xxxxxxxxxxxxxxxx', [5, 5, 5, 5, 8, 8, 8, 8, 10, 10, 10, 10, 8, 8, 8, 8], { octave: 3, gate: 0.8, vel: 0.42 }),
        cellos: riff(GALLOP, [1, 1, 1, 5, 5, 5, 8, 8, 8, 5, 5, 5], { octave: 3, gate: 0.6, vel: 0.5 }),
        strummer: strum('D...D...D...D...', { octave: 3, voicing: 'open', gate: 2.5, vel: 0.46, spread: 0.3 }),
        chant: stab('....x.......x...', { octave: 3, voicing: 'close', gate: 2, vel: 0.52 }),
        choir: hold({ octave: 3, voicing: 'open', vel: 0.4 }),
        bass: bassline(GALLOP, { octave: 2, gate: 0.6, vel: 0.7 }),
        kick: beat('x.......x.......', { vel: 0.88 }),
        snare: beat('o.ooX.ooo.ooX.oo', { vel: 0.64, fillLastBar: 'o.ooX.ooxxxxXXXX' }),
        timpani: riff('x.........x.x...', [1, 5, 1], { octave: 3, gate: 0.8, vel: 0.62 }),
      },
    },
    {
      name: 'dust settles',
      kind: 'outro',
      bars: 4,
      intensity: 0.3,
      chords: ['i', 'VI', 'V', 'i'],
      parts: {
        bell: melody('1:64', { octave: 4, vel: 0.44 }),
        drone: hold({ octave: 2, voicing: 'open', vel: 0.46, every: 2 }),
        twang: melody("1':6 5:2 5:8 | 6:6 3:2 3:8 | 5:4 7:4 2':8 | 1':16", { octave: 3, vel: 0.52 }),
        bass: bassline('x.........x.....', { octave: 2, gate: 0.8, vel: 0.6 }),
        timpani: riff('x...............', [1], { octave: 3, gate: 0.8, vel: 0.46 }),
      },
    },
  ],
  loopFrom: 1,
});
