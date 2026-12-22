import { arp, bassline, beat, composition, hold, melody, once, riff } from '@prismfall/sdk';

/**
 * "The Heron Waits": five beats to the bar, three and then two, C dorian at 104 BPM. A low harp
 * steps through the shallows on the same five notes, a thumb piano answers in the gaps and frogs
 * plop in pairs; a flute calls, finds its tune and, when the bird finally opens its wings,
 * carries it up over strings while something far larger sounds a horn out in the mist. Original
 * composition for Prismfall.
 */

/** The gait: root, fifth, tenth, octave, seventh; two steps, a pause, a quick one, and two more. */
const GAIT = 'x...x.....x.x...x...';
const GAIT_DEGREES = [1, 5, 10, 8, 7];
/** The flute's tune (8 bars: i IV i IV, III VII ii v): a long note for the three, two steps for the two. */
const TUNE = "5:12 3:4 4:4 | 6:12 5:4 4:4 | 5:12 7:4 1':4 | 2':8 1':4 6:8 | 7:12 5:4 3:4 | 4:12 2:4 7,:4 | 2:8 4:4 6:8 | 5:12 4:4 2:4";
const TUNE_CHORDS = ['i', 'IV', 'i', 'IV', 'III', 'VII', 'ii', 'v'];

export default composition({
  id: 'the-veil-the-heron-waits',
  title: 'The Heron Waits',
  bpm: 104,
  beatsPerBar: 5,
  key: 'C',
  scale: 'dorian',
  swing: 0.04,
  space: { decay: 3.8, wet: 0.34, damping: 0.5 },
  stinger: 'kalimba',
  instruments: {
    harp: { kind: 'guitar', decay: 1.3, cutoff: 3000, gain: 0.56, pan: -0.15, reverb: 0.35, delay: 0.1 },
    kalimba: { kind: 'mallet', ratio: 5, index: 1.3, decay: 0.6, gain: 0.44, pan: 0.3, reverb: 0.4, delay: 0.2 },
    flute: { kind: 'flute', index: 1.6, attack: 0.06, release: 0.3, gain: 0.34, pan: 0.1, reverb: 0.65, delay: 0.15, glide: 0.04 },
    strings: { kind: 'strings', wave: 'sawtooth', voices: 5, detune: 12, cutoff: 1100, attack: 1.6, release: 3.2, gain: 0.2, reverb: 0.7, layer: 0.25 },
    choir: { kind: 'choir', attack: 2, release: 3.6, gain: 0.15, reverb: 0.85, layer: 0.5 },
    horn: { kind: 'brass', voices: 3, detune: 12, cutoff: 620, attack: 0.5, release: 1.4, sustain: 0.9, gain: 0.34, pan: -0.3, reverb: 0.95, layer: 0.5 },
    sub: { kind: 'sub', attack: 0.04, release: 0.6, gain: 0.5 },
    frog: { kind: 'perc', gain: 0.3, pan: 0.35, reverb: 0.5, delay: 0.2, layer: 0.2 },
    drum: { kind: 'tom', tone: 60, decay: 0.4, gain: 0.4, reverb: 0.4, layer: 0.3 },
    tick: { kind: 'perc', gain: 0.24, pan: 0.15, reverb: 0.3, layer: 0.3 },
    reeds: { kind: 'shaker', tone: 5200, decay: 0.07, gain: 0.2, pan: -0.3, layer: 0.3 },
    wind: { kind: 'riser', gain: 0.2, reverb: 0.8 },
  },
  sections: [
    {
      name: 'still water',
      kind: 'intro',
      bars: 4,
      intensity: 0.16,
      chords: ['i'],
      parts: {
        harp: riff(GAIT, GAIT_DEGREES, { octave: 3, gate: 1.4, vel: 0.5, ramp: [0.5, 1] }),
        sub: bassline('x...................', { octave: 2, gate: 0.9, vel: 0.38 }),
      },
    },
    {
      name: 'one step',
      kind: 'verse',
      bars: 8,
      intensity: 0.36,
      chords: ['i', 'i', 'IV', 'IV', 'i', 'i', 'VII', 'VII'],
      parts: {
        harp: riff(GAIT, GAIT_DEGREES, { octave: 3, gate: 1.4, vel: 0.52 }),
        kalimba: riff('..x.....x.....x...x.', [5, 3, 5, 8], { octave: 4, gate: 1.6, vel: 0.44 }),
        sub: bassline('x...........x.......', { octave: 2, gate: 0.85, vel: 0.56 }),
        frog: melody('-:14 1:2 1:4 | -:20 | -:14 5,:2 5,:4 | -:20', { octave: 3, vel: 0.5 }),
        flute: melody("-:20 | -:12 5:1 1':1 5:6 | -:20 | -:12 6:1 1':1 6:6 | -:20 | -:12 5:1 2':1 1':6 | -:20 | -:8 4:1 7:1 4:10", { octave: 5, vel: 0.46 }),
      },
    },
    {
      name: 'ripples',
      kind: 'verse',
      bars: 8,
      intensity: 0.5,
      chords: TUNE_CHORDS,
      parts: {
        harp: riff(GAIT, GAIT_DEGREES, { octave: 3, gate: 1.4, vel: 0.52 }),
        kalimba: riff('..x.....x.....x...x.', [5, 3, 5, 8], { octave: 4, gate: 1.6, vel: 0.44 }),
        strings: hold({ octave: 3, voicing: 'open', vel: 0.38 }),
        sub: bassline('x...........x.......', { octave: 2, gate: 0.85, vel: 0.56 }),
        drum: beat('x...........o.......', { vel: 0.6 }),
        tick: beat('....x...x.......x...', { vel: 0.5 }),
        reeds: beat('x...x...x...x...x...', { vel: 0.45 }),
        frog: melody('-:14 1:2 1:4 | -:20 | -:14 5,:2 5,:4 | -:20', { octave: 3, vel: 0.5 }),
        flute: melody(TUNE, { octave: 4, vel: 0.5 }),
      },
    },
    {
      name: 'it lifts its head',
      kind: 'build',
      bars: 4,
      intensity: 0.66,
      chords: ['IV', 'IV', 'v', 'v'],
      parts: {
        harp: arp({ rate: 2, octave: 3, span: 2, order: 'up', vel: 0.44, gate: 1.4, ramp: [0.6, 1] }),
        kalimba: riff('..x...x.x.....x.x.x.', [5, 3, 8, 5, 3, 8], { octave: 4, gate: 1.6, vel: 0.44, ramp: [0.6, 1] }),
        strings: hold({ octave: 3, voicing: 'spread', vel: 0.44 }),
        sub: bassline('x...........x.......', { octave: 2, gate: 0.85, vel: 0.6 }),
        drum: beat('x...........x.......', { vel: 0.66, ramp: [0.6, 1], fillLastBar: 'x...........x...x.x.' }),
        reeds: beat('x.x.x.x.x.x.x.x.x.x.', { vel: 0.45, ramp: [0.4, 1] }),
        flute: melody("-:20 | -:20 | -:20 | -:12 5:1 6:1 5:1 6:1 5:1 6:1 7:2", { octave: 5, vel: 0.46 }),
        wind: once({ vel: 0.6 }),
      },
    },
    {
      name: 'the heron waits',
      kind: 'drop',
      bars: 8,
      intensity: 0.84,
      chords: TUNE_CHORDS,
      parts: {
        harp: riff(GAIT, GAIT_DEGREES, { octave: 3, gate: 1.4, vel: 0.56 }),
        kalimba: riff('..x.x.x.x...x.x.x.x.', [5, 8, 3, 5, 8, 5, 3, 8], { octave: 4, gate: 1.4, vel: 0.5 }),
        strings: hold({ octave: 3, voicing: 'spread', vel: 0.4 }),
        choir: hold({ octave: 4, voicing: 'close', vel: 0.36 }),
        horn: melody('1:12 5:8 | -:20 | 1:12 5:8 | -:20 | 3:12 7:8 | -:20 | 2:12 6:8 | 5:20', { octave: 3, vel: 0.5 }),
        sub: bassline('x...........x.......', { octave: 2, gate: 0.85, vel: 0.62 }),
        drum: beat('x...........x.....o.', { vel: 0.7 }),
        tick: beat('....x...x.......x...', { vel: 0.6 }),
        reeds: beat('x.x.x.x.x.x.x.x.x.x.', { vel: 0.5 }),
        frog: melody('-:14 1:2 1:4 | -:20 | -:14 5,:2 5,:4 | -:20', { octave: 3, vel: 0.5 }),
        flute: melody(TUNE, { octave: 5, vel: 0.5 }),
      },
    },
    {
      name: 'mist closes',
      kind: 'break',
      bars: 8,
      intensity: 0.2,
      chords: ['IV', 'IV', 'i', 'i', 'VII', 'VII', 'v', 'v'],
      parts: {
        harp: riff('x...........x.......', [1, 5], { octave: 3, gate: 3, vel: 0.44 }),
        strings: hold({ octave: 3, voicing: 'open', vel: 0.34, every: 2 }),
        kalimba: melody('6:8 4:12 | -:20 | 5:8 3:12 | -:20 | 4:8 2:12 | -:20 | 2:8 7,:12 | 5,:20', { octave: 5, vel: 0.46 }),
        frog: melody('-:14 1:2 1:4 | -:20 | -:20 | -:6 5,:2 5,:4 -:8', { octave: 3, vel: 0.46 }),
        horn: melody('-:20 | 1:20 | -:20 | 5,:20', { octave: 3, vel: 0.44 }),
        sub: bassline('x...................', { octave: 2, gate: 0.9, vel: 0.4 }),
      },
    },
    {
      name: 'wings',
      kind: 'drop',
      bars: 8,
      intensity: 0.9,
      chords: ['III', 'VII', 'i', 'IV', 'III', 'VII', 'IV', 'i'],
      parts: {
        harp: riff(GAIT, GAIT_DEGREES, { octave: 3, gate: 1.4, vel: 0.56 }),
        kalimba: arp({ rate: 2, octave: 4, span: 2, order: 'updown', vel: 0.52, gate: 1.2, accent: 0.1 }),
        strings: hold({ octave: 3, voicing: 'spread', vel: 0.4 }),
        choir: hold({ octave: 4, voicing: 'close', vel: 0.36 }),
        horn: melody('3:12 7:8 | -:20 | 1:12 5:8 | -:20 | 3:12 7:8 | -:20 | 4:12 1:8 | 1:20', { octave: 3, vel: 0.5 }),
        sub: bassline('x...........x.......', { octave: 2, gate: 0.85, vel: 0.64 }),
        drum: beat('x...........x.....o.', { vel: 0.72 }),
        tick: beat('....x...x.......x.x.', { vel: 0.62 }),
        reeds: beat('x.x.x.x.x.x.x.x.x.x.', { vel: 0.52 }),
        flute: melody("3:8 5:4 7:8 | 2':12 1':4 7:4 | 1':8 5:4 3':8 | 2':4 1':4 6:4 1':8 | 3':12 2':4 7:4 | 2':8 7:4 4:8 | 6:8 1':4 4':8 | 3':12 1':8", { octave: 5, vel: 0.52 }),
      },
    },
    {
      name: 'gone into the reeds',
      kind: 'outro',
      bars: 4,
      intensity: 0.26,
      chords: ['i', 'i', 'VII', 'i'],
      parts: {
        harp: riff(GAIT, GAIT_DEGREES, { octave: 3, gate: 1.4, vel: 0.5, ramp: [1, 0.5] }),
        kalimba: riff('..x.....x.....x...x.', [5, 3, 5, 8], { octave: 4, gate: 1.6, vel: 0.42, ramp: [1, 0.4] }),
        sub: bassline('x...................', { octave: 2, gate: 0.9, vel: 0.5 }),
        frog: melody('-:14 1:2 1:4 | -:20', { octave: 3, vel: 0.46 }),
      },
    },
  ],
  loopFrom: 1,
});
