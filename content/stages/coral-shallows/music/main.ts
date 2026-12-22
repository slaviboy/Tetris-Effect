import { arp, beat, composition, euclid, hold, melody, once, riff } from '@prismfall/sdk';

/**
 * "Sunlit Shoal": a few metres down, where the light still moves, D lydian at 112 BPM. A marimba
 * rocks a six-note figure in long and short steps, a thumb piano darts between its notes like the
 * small fish, a round bass bounces underneath and a flute takes the tune; when the shoal turns
 * the whole figure flips over, and a shadow passing overhead leaves only bubbles and a few slow
 * notes. Original composition for Prismfall.
 */

/** The shoal: long, short, long, twice a bar; up the chord and back. */
const SHOAL = 'x..x.x..x..x.x..';
const SHOAL_DEGREES = [1, 5, 8, 10, 8, 5];
const SHOAL_TURNED = [10, 8, 5, 1, 5, 8];
/** The tune (8 bars: I II I II, vi V II I): two dotted steps and a hop, resting on the raised fourth. */
const TUNE = "5:3 6:3 5:2 3:4 1:4 | 2:3 4:3 6:2 4:8 | 5:3 6:3 1':2 6:4 5:4 | 6:3 2':3 4':2 2':8 | 3':3 1':3 6:2 1':4 3':4 | 2':3 7:3 5:2 7:4 2':4 | 6:3 4:3 2:2 4:4 6:4 | 5:6 3:2 1:8";
const TUNE_CHORDS = ['I', 'II', 'I', 'II', 'vi', 'V', 'II', 'I'];
/** The answer (8 bars: vi V I II, vi V II I): the same step, started from the sixth. */
const ANSWER = "6:3 1':3 3':2 1':4 6:4 | 5:3 7:3 2':2 7:4 5:4 | 3:3 5:3 1':2 3':8 | 2':3 6:3 4:2 6:8 | 6:3 1':3 3':2 5':4 3':4 | 2':3 7:3 5:2 7:4 2':4 | 4':3 2':3 6:2 4:4 2:4 | 3:6 5:2 1':8";
const ANSWER_CHORDS = ['vi', 'V', 'I', 'II', 'vi', 'V', 'II', 'I'];
/** The chorus (8 bars: I V vi II, I V II I): long notes over the turning figure. */
const CHORUS = "3':8 1':4 5:4 | 2':8 7:4 5:4 | 3':6 1':2 6:8 | 4':8 2':4 6:4 | 5':8 3':4 1':4 | 2':6 3':2 5':8 | 4':4 2':4 6:4 4:4 | 5:4 3:4 1':8";
const CHORUS_CHORDS = ['I', 'V', 'vi', 'II', 'I', 'V', 'II', 'I'];
const BASS = 'x..x..x...x.x...';
const BASS_DEGREES = [1, 5, 8, 5, 1];

export default composition({
  id: 'coral-shallows-sunlit-shoal',
  title: 'Sunlit Shoal',
  bpm: 112,
  beatsPerBar: 4,
  key: 'D',
  scale: 'lydian',
  swing: 0.12,
  space: { decay: 2.8, wet: 0.3, damping: 0.4 },
  stinger: 'marimba',
  instruments: {
    marimba: { kind: 'mallet', ratio: 4, index: 1.1, decay: 0.5, gain: 0.581, pan: -0.2, reverb: 0.35 },
    kalimba: { kind: 'mallet', ratio: 6, index: 0.8, decay: 0.4, gain: 0.395, pan: 0.3, reverb: 0.4, delay: 0.2, layer: 0.25 },
    harp: { kind: 'guitar', decay: 1.4, cutoff: 4200, gain: 0.465, pan: 0.15, reverb: 0.45, layer: 0.3 },
    glint: { kind: 'bell', ratio: 5.4, index: 0.7, decay: 1.4, gain: 0.163, pan: -0.3, reverb: 0.7, delay: 0.35, layer: 0.4 },
    flute: { kind: 'flute', index: 1.1, attack: 0.05, release: 0.25, gain: 0.465, pan: 0.1, reverb: 0.55, delay: 0.15, glide: 0.04 },
    pad: { kind: 'pad', wave: 'triangle', voices: 4, detune: 9, cutoff: 1500, attack: 1.2, release: 2.6, gain: 0.302, reverb: 0.6 },
    bass: { kind: 'bass', wave: 'triangle', cutoff: 460, envAmount: 1.4, decay: 0.22, gain: 0.767 },
    kick: { kind: 'kick', tone: 92, decay: 0.24, gain: 0.767 },
    rim: { kind: 'perc', gain: 0.279, pan: 0.2, reverb: 0.25 },
    shaker: { kind: 'shaker', tone: 6800, decay: 0.05, gain: 0.232, pan: -0.25 },
    block: { kind: 'perc', gain: 0.232, pan: -0.3, layer: 0.3 },
    conga: { kind: 'tom', decay: 0.16, gain: 0.348, pan: 0.25, layer: 0.45 },
    bubble: { kind: 'perc', gain: 0.256, pan: 0.3, reverb: 0.5, delay: 0.3 },
    shadow: { kind: 'riser', gain: 0.256, reverb: 0.6 },
  },
  sections: [
    {
      name: 'light on the sand',
      kind: 'intro',
      bars: 4,
      intensity: 0.22,
      chords: ['I', 'II', 'I', 'II'],
      parts: {
        marimba: riff(SHOAL, SHOAL_DEGREES, { octave: 4, gate: 0.8, vel: 0.5, ramp: [0.5, 1] }),
        pad: hold({ octave: 3, voicing: 'open', vel: 0.38, every: 2 }),
        shaker: beat('x.xxx.xxx.xxx.xx', { vel: 0.4, ramp: [0.3, 1] }),
        bass: melody('-:16 | -:16 | 1:6 1:6 5:4 | 2:6 2:4 6:2 7:2 2:2', { octave: 2, vel: 0.6 }),
      },
    },
    {
      name: 'the shoal',
      kind: 'verse',
      bars: 8,
      intensity: 0.44,
      chords: TUNE_CHORDS,
      parts: {
        marimba: riff(SHOAL, SHOAL_DEGREES, { octave: 4, gate: 0.8, vel: 0.5 }),
        kalimba: riff('..x....x..x....x', [3, 5, 8, 5], { octave: 4, gate: 0.8, vel: 0.42 }),
        flute: melody(TUNE, { octave: 5, vel: 0.5 }),
        pad: hold({ octave: 3, voicing: 'open', vel: 0.36 }),
        bass: riff(BASS, BASS_DEGREES, { octave: 2, gate: 0.7, vel: 0.66 }),
        kick: beat('x.....x...x.....', { vel: 0.8 }),
        rim: beat('....x.......x...', { vel: 0.6 }),
        shaker: beat('x.xxx.xxx.xxx.xx', { vel: 0.42 }),
      },
    },
    {
      name: 'they turn as one',
      kind: 'verse',
      bars: 8,
      intensity: 0.55,
      chords: ANSWER_CHORDS,
      parts: {
        marimba: [riff(SHOAL, SHOAL_DEGREES, { octave: 4, gate: 0.8, vel: 0.46 }), melody(ANSWER, { octave: 5, vel: 0.5 })],
        kalimba: riff('..x....x..x....x', [3, 5, 8, 5], { octave: 4, gate: 0.8, vel: 0.42 }),
        harp: arp({ rate: 2, octave: 3, span: 2, order: 'updown', vel: 0.38, gate: 1.6 }),
        flute: melody("-:16 | -:16 | -:8 3':8 | -:8 6:8 | -:16 | -:16 | -:8 4:8 | -:8 1':8", { octave: 5, vel: 0.44 }),
        pad: hold({ octave: 3, voicing: 'spread', vel: 0.38 }),
        bass: riff(BASS, BASS_DEGREES, { octave: 2, gate: 0.7, vel: 0.66 }),
        kick: beat('x.....x...x.....', { vel: 0.8 }),
        rim: beat('....x.......x...', { vel: 0.6 }),
        shaker: beat('x.xxx.xxx.xxx.xx', { vel: 0.42 }),
        block: euclid(3, 8, { rotate: 1, vel: 0.5 }),
      },
    },
    {
      name: 'a shadow overhead',
      kind: 'build',
      bars: 4,
      intensity: 0.66,
      chords: ['V', 'V', 'II', 'II'],
      parts: {
        marimba: arp({ rate: 1, octave: 4, span: 2, order: 'up', vel: 0.42, gate: 0.9, ramp: [0.6, 1] }),
        harp: arp({ rate: 2, octave: 3, span: 2, order: 'up', vel: 0.4, gate: 1.6 }),
        pad: hold({ octave: 3, voicing: 'spread', vel: 0.44 }),
        bass: riff('x.x.x.x.x.x.x.x.', [1, 1, 5, 1], { octave: 2, gate: 0.7, vel: 0.66 }),
        kick: beat('x...x...x...x...', { vel: 0.8, ramp: [0.6, 1] }),
        rim: beat('....x.......x...', { vel: 0.6, fillLastBar: '....x...x.x.x.xx' }),
        shaker: beat('xxxxxxxxxxxxxxxx', { vel: 0.4, ramp: [0.5, 1] }),
        conga: melody('-:16 | -:16 | -:16 | -:8 5:2 5:2 3:2 1:2', { octave: 3, vel: 0.6 }),
        shadow: once({ vel: 0.7 }),
      },
    },
    {
      name: 'sunlit shoal',
      kind: 'drop',
      bars: 16,
      intensity: 0.88,
      chords: CHORUS_CHORDS,
      parts: {
        flute: melody(CHORUS, { octave: 5, vel: 0.52 }),
        marimba: riff(SHOAL, SHOAL_DEGREES, { octave: 4, gate: 0.8, vel: 0.52 }),
        kalimba: riff('..x....x..x....x', [3, 5, 8, 5], { octave: 4, gate: 0.8, vel: 0.44 }),
        harp: arp({ rate: 2, octave: 3, span: 2, order: 'updown', vel: 0.4, gate: 1.6 }),
        glint: arp({ rate: 4, octave: 5, span: 1, order: 'random', vel: 0.34, gate: 2 }),
        pad: hold({ octave: 3, voicing: 'spread', vel: 0.4 }),
        bass: riff(BASS, BASS_DEGREES, { octave: 2, gate: 0.7, vel: 0.7 }),
        kick: beat('x.....x...x.....', { vel: 0.85 }),
        rim: beat('....x.......x...', { vel: 0.65 }),
        shaker: beat('x.xxx.xxx.xxx.xx', { vel: 0.45 }),
        block: euclid(3, 8, { rotate: 1, vel: 0.5 }),
        conga: melody('-:3 5:1 -:4 3:2 -:2 5:2 3:2 | -:3 5:1 -:2 5:2 3:2 -:2 1:2 3:2', { octave: 3, vel: 0.55 }),
      },
    },
    {
      name: 'under the manta',
      kind: 'break',
      bars: 8,
      intensity: 0.24,
      chords: ['vi', 'vi', 'V', 'V', 'II', 'II', 'I', 'I'],
      parts: {
        pad: hold({ octave: 3, voicing: 'open', vel: 0.42, every: 2 }),
        bass: riff('x...............', [1], { octave: 2, gate: 0.9, vel: 0.56 }),
        marimba: melody("6:8 3':8 | 1':12 -:4 | 5:8 2':8 | 7:12 -:4 | 2:8 6:8 | 4:12 -:4 | 1:8 5:8 | 3:12 -:4", { octave: 5, vel: 0.46 }),
        bubble: melody("-:12 1:1 3:1 5:1 1':1 | -:16 | -:12 5:1 7:1 2':1 5':1 | -:16 | -:12 2:1 4:1 6:1 2':1 | -:16 | -:12 1:1 3:1 5:1 3':1 | -:8 1:1 2:1 3:1 5:1 6:1 1':1 2':1 3':1", { octave: 5, vel: 0.5 }),
        shaker: beat('....x.......x...', { vel: 0.3 }),
      },
    },
    {
      name: 'silver turn',
      kind: 'drop',
      bars: 16,
      intensity: 0.93,
      chords: CHORUS_CHORDS,
      parts: {
        flute: melody(CHORUS, { octave: 5, vel: 0.54 }),
        kalimba: melody(CHORUS, { octave: 5, vel: 0.4 }),
        marimba: riff(SHOAL, SHOAL_TURNED, { octave: 4, gate: 0.8, vel: 0.52 }),
        harp: arp({ rate: 2, octave: 3, span: 2, order: 'pendulum', vel: 0.42, gate: 1.6 }),
        glint: arp({ rate: 2, octave: 5, span: 1, order: 'random', vel: 0.32, gate: 2 }),
        pad: hold({ octave: 3, voicing: 'spread', vel: 0.4 }),
        bass: riff(BASS, BASS_DEGREES, { octave: 2, gate: 0.7, vel: 0.72 }),
        kick: beat('x.....x...x.....', { vel: 0.88 }),
        rim: beat('....x.......x...', { vel: 0.65, fillLastBar: '....x...x.x.x.xx' }),
        shaker: beat('x.xxx.xxx.xxx.xx', { vel: 0.46 }),
        block: euclid(3, 8, { rotate: 1, vel: 0.5 }),
        conga: melody('-:3 5:1 -:4 3:2 -:2 5:2 3:2 | -:3 5:1 -:2 5:2 3:2 -:2 1:2 3:2', { octave: 3, vel: 0.56 }),
      },
    },
    {
      name: 'the light moves on',
      kind: 'outro',
      bars: 4,
      intensity: 0.3,
      chords: ['I', 'II', 'I', 'II'],
      parts: {
        marimba: riff(SHOAL, SHOAL_DEGREES, { octave: 4, gate: 0.8, vel: 0.48, ramp: [1, 0.5] }),
        pad: hold({ octave: 3, voicing: 'open', vel: 0.38, every: 2 }),
        bass: riff('x.....x.........', [1, 5], { octave: 2, gate: 0.8, vel: 0.6 }),
        shaker: beat('x.xxx.xxx.xxx.xx', { vel: 0.4, ramp: [1, 0.3] }),
        kick: beat('x.....x...x.....', { vel: 0.7, ramp: [1, 0.5] }),
      },
    },
  ],
  loopFrom: 1,
});
