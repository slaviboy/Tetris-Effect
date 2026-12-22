import { beat, composition, hold, melody, riff } from '@prismfall/sdk';

/**
 * "Turtle Current": slow and weightless, Bb major in seven (four and three) at 80 BPM. A harp
 * climbs for four beats and sinks for three, like one long stroke of the flippers and the glide
 * after it; an electric piano lays the tune over a pad that hardly moves, a low sine voice follows
 * in long slides, and when the current takes hold the harp doubles its pace and a flute rides
 * along. Original composition for Prismfall.
 */

/** One stroke: seven quarters, four up the chord and three back down. */
const STROKE = 'x...x...x...x...x...x...x...';
const STROKE_DEGREES = [1, 5, 8, 10, 8, 5, 3];
/** The same stroke in eighths, for when the current runs. */
const RUN = 'x.x.x.x.x.x.x.x.x.x.x.x.x.x.';
const RUN_DEGREES = [1, 5, 8, 10, 12, 10, 8, 5, 3, 5, 8, 10, 8, 5];
/** The tune (8 bars: I IV I V, vi IV ii V): a note for the four, a note or two for the three. */
const TUNE = "3:16 5:12 | 6:16 4:8 6:4 | 5:16 1':12 | 7:16 5:8 2':4 | 3':16 1':12 | 1':16 6:8 4:4 | 4:8 6:8 2':12 | 2':16 7:12";
const CHORDS = ['I', 'IV', 'I', 'V', 'vi', 'IV', 'ii', 'V'];
/** The flute's line over the same chords: half notes, moving where the tune holds. */
const FLOW = "5:8 6:4 5:4 3:12 | 1':8 6:8 4:12 | 3:8 5:8 1':12 | 2':8 1':4 7:4 5:12 | 6:8 1':8 3':12 | 4':8 3':4 1':4 6:12 | 6:8 4:8 2:12 | 5:8 7:8 2':12";
/** The lowest voice, written out: each chord's root, held under the four and touched again for the three. */
const DEEP = '1:16 1:12 | 4:16 4:12 | 1:16 1:12 | 5:16 5:12 | 6:16 6:12 | 4:16 4:12 | 2:16 2:12 | 5:16 5:12';

export default composition({
  id: 'coral-shallows-turtle-current',
  title: 'Turtle Current',
  bpm: 80,
  beatsPerBar: 7,
  key: 'Bb',
  scale: 'major',
  swing: 0,
  space: { decay: 4.2, wet: 0.34, damping: 0.4 },
  stinger: 'harp',
  instruments: {
    harp: { kind: 'guitar', decay: 1.8, cutoff: 4400, gain: 0.64, pan: -0.15, reverb: 0.35, delay: 0.1 },
    keys: { kind: 'epiano', ratio: 2, index: 0.8, decay: 2.4, gain: 0.4, pan: 0.2, reverb: 0.5, delay: 0.2 },
    turtle: { kind: 'lead', wave: 'sine', voices: 2, detune: 5, cutoff: 2400, envAmount: 0.2, attack: 0.5, decay: 3, release: 1.2, gain: 0.34, pan: -0.1, reverb: 0.75, delay: 0.3, glide: 0.4 },
    flute: { kind: 'flute', index: 1, attack: 0.1, release: 0.4, gain: 0.36, pan: 0.15, reverb: 0.6, delay: 0.2, glide: 0.06, layer: 0.35 },
    pad: { kind: 'pad', wave: 'triangle', voices: 4, detune: 10, cutoff: 1100, attack: 2.4, release: 4, gain: 0.2, reverb: 0.7 },
    choir: { kind: 'choir', attack: 2, release: 3.6, gain: 0.12, reverb: 0.8, layer: 0.5 },
    glass: { kind: 'bell', ratio: 4.6, index: 0.8, decay: 3, gain: 0.14, pan: 0.35, reverb: 0.8, delay: 0.4, layer: 0.3 },
    deep: { kind: 'sub', attack: 0.06, release: 0.9, gain: 0.42 },
    pulse: { kind: 'kick', tone: 64, decay: 0.3, gain: 0.34, layer: 0.45 },
    sand: { kind: 'perc', gain: 0.3, pan: 0.3, reverb: 0.3, delay: 0.2, layer: 0.4 },
    wash: { kind: 'shaker', tone: 2600, decay: 0.5, gain: 0.12, pan: -0.2, reverb: 0.6, layer: 0.25 },
  },
  sections: [
    {
      name: 'slack water',
      kind: 'intro',
      bars: 2,
      intensity: 0.14,
      chords: ['I', 'IV'],
      parts: {
        pad: hold({ octave: 2, voicing: 'open', vel: 0.44 }),
        harp: riff(STROKE, STROKE_DEGREES, { octave: 2, gate: 1.6, vel: 0.56, ramp: [0.7, 1] }),
        deep: melody('-:28 | 4:16 4:12', { octave: 1, gate: 0.95, vel: 0.5 }),
      },
    },
    {
      name: 'the green turtle',
      kind: 'verse',
      bars: 4,
      intensity: 0.3,
      chords: ['I', 'IV', 'I', 'V'],
      parts: {
        pad: hold({ octave: 2, voicing: 'open', vel: 0.4 }),
        harp: riff(STROKE, STROKE_DEGREES, { octave: 2, gate: 1.6, vel: 0.52 }),
        deep: melody('1:16 1:12 | 4:16 4:12 | 1:16 1:12 | 5:16 5:12', { octave: 1, gate: 0.95, vel: 0.56 }),
        turtle: melody("5:28 | 6:28 | 5:16 3:12 | 2:28", { octave: 3, gate: 0.95, vel: 0.5 }),
      },
    },
    {
      name: 'riding the current',
      kind: 'verse',
      bars: 8,
      intensity: 0.46,
      chords: CHORDS,
      parts: {
        pad: hold({ octave: 2, voicing: 'open', vel: 0.4 }),
        harp: riff(STROKE, STROKE_DEGREES, { octave: 2, gate: 1.6, vel: 0.52 }),
        keys: melody(TUNE, { octave: 3, gate: 0.95, vel: 0.54 }),
        deep: melody(DEEP, { octave: 1, gate: 0.95, vel: 0.56 }),
        wash: beat('x...............x...........', { vel: 0.5 }),
        glass: melody("-:28 | -:16 1':12 | -:28 | -:16 2':12 | -:28 | -:16 6:12 | -:28 | -:16 5:12", { octave: 4, vel: 0.4 }),
      },
    },
    {
      name: 'the reef wall',
      kind: 'build',
      bars: 2,
      intensity: 0.6,
      chords: ['IV', 'V'],
      parts: {
        pad: hold({ octave: 2, voicing: 'spread', vel: 0.44 }),
        harp: riff(RUN, RUN_DEGREES, { octave: 2, gate: 1.6, vel: 0.5, ramp: [0.7, 1] }),
        flute: melody("4:8 6:8 1':12 | 5:8 7:8 2':12", { octave: 4, vel: 0.46 }),
        deep: melody('4:16 4:12 | 5:16 5:12', { octave: 1, gate: 0.95, vel: 0.58 }),
        wash: beat('x...............x...........', { vel: 0.55 }),
        pulse: beat('x...............x...........', { vel: 0.6, ramp: [0.6, 1] }),
      },
    },
    {
      name: 'turtle current',
      kind: 'drop',
      bars: 8,
      intensity: 0.8,
      chords: CHORDS,
      parts: {
        pad: hold({ octave: 2, voicing: 'spread', vel: 0.4 }),
        choir: hold({ octave: 3, voicing: 'close', vel: 0.38 }),
        harp: riff(RUN, RUN_DEGREES, { octave: 2, gate: 1.6, vel: 0.54 }),
        keys: melody(TUNE, { octave: 3, gate: 0.95, vel: 0.56 }),
        flute: melody(FLOW, { octave: 4, vel: 0.46 }),
        deep: melody(DEEP, { octave: 1, gate: 0.95, vel: 0.6 }),
        pulse: beat('x...............x...........', { vel: 0.7 }),
        sand: beat('..x...x...x...x...x...x...x.', { vel: 0.55 }),
        wash: beat('x...............x...........', { vel: 0.55 }),
        glass: melody("-:28 | -:16 1':12 | -:28 | -:16 2':12 | -:28 | -:16 6:12 | -:28 | -:16 5:12", { octave: 4, vel: 0.4 }),
      },
    },
    {
      name: 'hanging in the blue',
      kind: 'break',
      bars: 4,
      intensity: 0.18,
      chords: ['vi', 'IV', 'I', 'V'],
      parts: {
        pad: hold({ octave: 2, voicing: 'open', vel: 0.42 }),
        turtle: melody("3':16 1':12 | 6:28 | 5:16 3:12 | 2:28", { octave: 3, gate: 0.95, vel: 0.5 }),
        harp: riff('x...............x...........', [1, 5], { octave: 2, gate: 3, vel: 0.46 }),
        deep: melody('6:28 | 4:28 | 1:28 | 5:28', { octave: 1, gate: 0.95, vel: 0.5 }),
        glass: melody("-:16 3':12 | -:28 | -:16 5:12 | -:28", { octave: 4, vel: 0.4 }),
      },
    },
    {
      name: 'the long way home',
      kind: 'drop',
      bars: 8,
      intensity: 0.86,
      chords: CHORDS,
      parts: {
        pad: hold({ octave: 2, voicing: 'spread', vel: 0.4 }),
        choir: hold({ octave: 3, voicing: 'close', vel: 0.4 }),
        harp: riff(RUN, RUN_DEGREES, { octave: 2, gate: 1.6, vel: 0.56 }),
        keys: melody(FLOW, { octave: 3, gate: 0.95, vel: 0.56 }),
        flute: melody(FLOW, { octave: 4, vel: 0.46 }),
        turtle: melody(TUNE, { octave: 3, gate: 0.95, vel: 0.46 }),
        deep: melody(DEEP, { octave: 1, gate: 0.95, vel: 0.62 }),
        pulse: beat('x...............x...........', { vel: 0.72 }),
        sand: beat('..x...x...x...x...x...x.x.x.', { vel: 0.58 }),
        wash: beat('x...............x...........', { vel: 0.55 }),
        glass: melody("-:28 | -:16 1':12 | -:28 | -:16 2':12 | -:28 | -:16 6:12 | -:28 | -:16 5:12", { octave: 4, vel: 0.42 }),
      },
    },
    {
      name: 'surfacing',
      kind: 'outro',
      bars: 2,
      intensity: 0.22,
      chords: ['I', 'V'],
      parts: {
        pad: hold({ octave: 2, voicing: 'open', vel: 0.4 }),
        harp: riff(STROKE, STROKE_DEGREES, { octave: 2, gate: 1.6, vel: 0.5, ramp: [1, 0.6] }),
        deep: melody('1:28 | 5:28', { octave: 1, gate: 0.95, vel: 0.5 }),
        turtle: melody("3:28 | 2:28", { octave: 3, gate: 0.95, vel: 0.44 }),
      },
    },
  ],
  loopFrom: 1,
});
