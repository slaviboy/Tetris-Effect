import { arp, bassline, beat, composition, hold, melody, once, riff } from '@prismfall/sdk';

/**
 * "What Rises at Night": every night the deep sea climbs toward the surface, and by morning it is
 * gone again. Ab minor at 84 BPM. The bass walks up the scale a step a bar, one chord to each
 * step, and comes back down only once, at the turn; over it a voice sings a tune that climbs a
 * third and reaches for the note above, each pair of bars starting where the last one stopped. A
 * low pluck and then a string of small bells run up every chord from the bottom, lights come on
 * one at a time far overhead, and nothing strikes the beat until the whole sea is moving; a second
 * voice, lower and slower, sinks through the same chords the other way. Original composition for
 * Prismfall.
 */

/** The climb (8 bars): the roots go up the scale from the keynote to its octave, then drop to the fifth to start again. */
const CLIMB = ['iadd9', 'III7', 'iv7', 'v7', 'VI7', 'VII', 'iadd9', 'v7'];
/** The last time round it stays on the keynote instead. */
const HOME = [...CLIMB.slice(0, 7), 'iadd9'];
const STEPS = ['1', '3', '4', '5', '6', '7', "1'"];
const roots = (last: string): string => [...STEPS, last].map((root) => `${root}:16`).join(' | ');
const pulse = (last: string): string => [...STEPS.map((root) => `${root}:6 ${root}:6 ${root}:4`), `${last}:6 ${last}:6 ${last}:2 ${last}:2`].join(' | ');
const ROOTS = roots('5');
const PULSE = pulse('5');
/** The tune (8 bars): up a third and a reach above, three times, each from where the last left off; then it lets go. */
const ASCENT = "1:6 2:2 3:8 | 5:12 3:4 | 4:6 5:2 6:8 | 7:12 5:4 | 6:6 7:2 1':8 | 2':12 7:4 | 3':8 2':4 1':4 | 5:16";
/** The same, coming to rest on the keynote. */
const ARRIVAL = "1:6 2:2 3:8 | 5:12 3:4 | 4:6 5:2 6:8 | 7:12 5:4 | 6:6 7:2 1':8 | 2':12 7:4 | 3':8 2':4 1':4 | 1':16";
/** The other voice (8 bars): one note a bar, sinking through the same chords. */
const sinking = (last: string): string => `3':16 | 3':16 | 1':16 | 7:16 | 6:16 | 4:16 | 3:16 | ${last}:16`;
const SINKING = sinking('2');
/** Lights far overhead, two bars at a time. */
const LIGHTS = "-:4 5:4 -:6 2':2 | -:10 1':6";

export default composition({
  id: 'blackwater-what-rises-at-night',
  title: 'What Rises at Night',
  bpm: 84,
  beatsPerBar: 4,
  key: 'Ab',
  scale: 'minor',
  swing: 0.03,
  space: { decay: 7, wet: 0.46, damping: 0.55 },
  stinger: 'light',
  instruments: {
    deep: { kind: 'pad', wave: 'sine', voices: 3, detune: 5, cutoff: 600, attack: 3, release: 5, gain: 0.2, reverb: 0.7 },
    pad: { kind: 'pad', wave: 'sawtooth', voices: 5, detune: 14, cutoff: 800, attack: 2.4, release: 4, gain: 0.22, reverb: 0.8, layer: 0.25, duck: 0.2 },
    choir: { kind: 'choir', attack: 1.8, release: 3.2, gain: 0.2, reverb: 0.9, layer: 0.5 },
    voice: { kind: 'lead', wave: 'triangle', voices: 2, detune: 8, cutoff: 1800, envAmount: 0.3, attack: 0.12, decay: 2.4, release: 0.7, gain: 0.56, pan: -0.1, reverb: 0.7, delay: 0.3, glide: 0.09 },
    call: { kind: 'lead', wave: 'sine', voices: 2, detune: 6, cutoff: 1000, envAmount: 0.2, attack: 0.5, decay: 3, release: 1.4, gain: 0.36, pan: 0.2, reverb: 0.9, delay: 0.35, glide: 0.5, layer: 0.3 },
    light: { kind: 'bell', ratio: 5.4, index: 0.8, decay: 3, gain: 0.17, pan: 0.3, reverb: 0.85, delay: 0.45 },
    lantern: { kind: 'bell', ratio: 3, index: 0.9, decay: 2.2, gain: 0.2, pan: -0.25, reverb: 0.7, delay: 0.25, layer: 0.45 },
    rise: { kind: 'pluck', wave: 'triangle', cutoff: 520, resonance: 2, envAmount: 2.2, decay: 0.4, sustain: 0.3, gain: 0.52, pan: -0.15, reverb: 0.45, delay: 0.15 },
    glow: { kind: 'mallet', ratio: 4, index: 1.1, decay: 0.45, gain: 0.34, pan: 0.2, reverb: 0.6, delay: 0.3, layer: 0.3 },
    sub: { kind: 'sub', attack: 0.06, release: 0.8, gain: 0.32, duck: 0.2 },
    bass: { kind: 'bass', wave: 'triangle', cutoff: 320, envAmount: 1.4, decay: 0.3, gain: 0.56, layer: 0.35, duck: 0.2 },
    pulse: { kind: 'kick', tone: 68, decay: 0.34, gain: 0.78 },
    pressure: { kind: 'tom', tone: 46, decay: 0.9, gain: 0.5, reverb: 0.5 },
    snap: { kind: 'snare', tone: 130, decay: 0.3, gain: 0.32, reverb: 0.8, layer: 0.45 },
    krill: { kind: 'shaker', tone: 5600, decay: 0.05, gain: 0.28, pan: -0.3, layer: 0.35 },
    tick: { kind: 'perc', gain: 0.24, pan: 0.3, reverb: 0.4, delay: 0.3, layer: 0.3 },
    riser: { kind: 'riser', gain: 0.26, reverb: 0.85 },
    impact: { kind: 'impact', gain: 0.4, reverb: 0.9 },
  },
  sections: [
    {
      name: 'no light from above',
      kind: 'intro',
      bars: 4,
      intensity: 0.12,
      chords: ['iadd9'],
      parts: {
        deep: hold({ octave: 2, voicing: 'open', vel: 0.5 }),
        sub: melody('1:64', { octave: 1, gate: 1, vel: 0.5 }),
        light: melody('-:16 | -:8 5:8 | -:16 | -:4 5:4 -:8', { octave: 5, vel: 0.4 }),
      },
    },
    {
      name: 'the first lights',
      kind: 'verse',
      bars: 8,
      intensity: 0.3,
      chords: CLIMB,
      parts: {
        deep: hold({ octave: 2, voicing: 'open', vel: 0.5 }),
        pad: hold({ octave: 3, voicing: 'open', vel: 0.36 }),
        sub: melody(ROOTS, { octave: 1, gate: 0.95, vel: 0.56 }),
        rise: riff('x.....x.....x...', [1, 5, 8], { octave: 2, gate: 1.2, vel: 0.5 }),
        light: melody(LIGHTS, { octave: 5, vel: 0.4 }),
        pressure: beat('x...............................', { vel: 0.6 }),
      },
    },
    {
      name: 'the long climb',
      kind: 'verse',
      bars: 8,
      intensity: 0.46,
      chords: CLIMB,
      parts: {
        voice: melody(ASCENT, { octave: 3, gate: 0.95, vel: 0.56 }),
        deep: hold({ octave: 2, voicing: 'open', vel: 0.5 }),
        pad: hold({ octave: 3, voicing: 'open', vel: 0.38 }),
        sub: melody(ROOTS, { octave: 1, gate: 0.95, vel: 0.58 }),
        bass: melody(ROOTS, { octave: 2, gate: 0.5, vel: 0.44 }),
        rise: riff('x...x...x...x.x.', [1, 3, 5, 8, 10], { octave: 2, gate: 1.2, vel: 0.5 }),
        glow: arp({ rate: 2, octave: 4, span: 2, order: 'up', vel: 0.4, gate: 1.2, accent: 0.1 }),
        light: melody(LIGHTS, { octave: 5, vel: 0.4 }),
        pressure: beat('x...............', { vel: 0.62 }),
        tick: beat('..x...x...x...x.', { vel: 0.5 }),
      },
    },
    {
      name: 'a mile of water',
      kind: 'build',
      bars: 4,
      intensity: 0.62,
      chords: ['VI7', 'VII', 'VI7', 'VII'],
      parts: {
        call: melody("6:16 | 7:16 | 1':16 | 2':8 4':8", { octave: 3, gate: 1, vel: 0.5 }),
        deep: hold({ octave: 2, voicing: 'open', vel: 0.5 }),
        pad: hold({ octave: 3, voicing: 'open', vel: 0.42 }),
        sub: bassline('x...............', { octave: 1, gate: 0.95, vel: 0.6 }),
        bass: bassline('x.......x.......', { octave: 2, gate: 0.9, vel: 0.58 }),
        rise: riff('x...x...x...x.x.', [1, 3, 5, 8, 10], { octave: 2, gate: 1.2, vel: 0.5, ramp: [0.7, 1] }),
        glow: arp({ rate: 1, octave: 4, span: 2, order: 'up', vel: 0.38, gate: 1.2, accent: 0.1, ramp: [0.4, 1] }),
        pulse: beat('x.......x.......', { vel: 0.6, ramp: [0.5, 1], fillLastBar: 'x...x...x...x.x.' }),
        krill: beat('x.x.x.x.x.x.x.x.', { vel: 0.44, ramp: [0.3, 1] }),
        riser: once({ dur: 64, vel: 0.6 }),
      },
    },
    {
      name: 'what rises at night',
      kind: 'drop',
      bars: 16,
      intensity: 0.84,
      chords: [...CLIMB, ...HOME],
      parts: {
        impact: once({ dur: 8, vel: 0.6 }),
        voice: melody(ASCENT + ' | ' + ARRIVAL, { octave: 3, gate: 0.95, vel: 0.6 }),
        lantern: melody('-:128 | ' + ARRIVAL, { octave: 4, vel: 0.44 }),
        choir: melody(SINKING + ' | ' + sinking('1'), { octave: 3, gate: 1, vel: 0.44 }),
        deep: hold({ octave: 2, voicing: 'open', vel: 0.5 }),
        pad: hold({ octave: 3, voicing: 'open', vel: 0.42 }),
        sub: melody(ROOTS + ' | ' + roots("1'"), { octave: 1, gate: 0.95, vel: 0.6 }),
        bass: melody(PULSE + ' | ' + pulse("1'"), { octave: 2, gate: 0.8, vel: 0.62 }),
        rise: riff('x...x...x...x.x.', [1, 3, 5, 8, 10], { octave: 2, gate: 1.2, vel: 0.52 }),
        glow: arp({ rate: 1, octave: 4, span: 2, order: 'up', vel: 0.4, gate: 1.2, accent: 0.12 }),
        light: melody(LIGHTS, { octave: 5, vel: 0.42 }),
        pulse: beat('x...x...x...x...', { vel: 0.72 }),
        snap: beat('........x.......', { vel: 0.6 }),
        krill: beat('xoxoxoxoxoxoxoxo', { vel: 0.46 }),
        tick: beat('..x...x...x...x.', { vel: 0.5 }),
      },
    },
    {
      name: 'hanging in the dark',
      kind: 'break',
      bars: 8,
      intensity: 0.2,
      chords: ['VI7', 'VI7', 'iv7', 'iv7', 'iadd9', 'iadd9', 'v7', 'v7'],
      parts: {
        call: melody('6:32 | 4:32 | 3:32 | 2:16 5:16', { octave: 3, gate: 1, vel: 0.5 }),
        deep: hold({ octave: 2, voicing: 'open', vel: 0.5, every: 2 }),
        sub: melody('6:32 | 4:32 | 1:32 | 5:32', { octave: 1, gate: 0.95, vel: 0.54 }),
        light: melody("-:8 3':8 -:16 | -:12 1':4 -:16 | -:8 5:8 -:16 | -:4 2':4 -:8 5:8 -:8", { octave: 5, vel: 0.4 }),
        rise: riff('x...............', [1, 5], { octave: 2, gate: 4, vel: 0.44 }),
      },
    },
    {
      name: 'the whole sea climbs',
      kind: 'drop',
      bars: 16,
      intensity: 0.9,
      chords: [...CLIMB, ...HOME],
      parts: {
        impact: once({ dur: 8, vel: 0.6 }),
        voice: melody(ASCENT + ' | ' + ARRIVAL, { octave: 4, gate: 0.95, vel: 0.58 }),
        lantern: melody(ASCENT + ' | ' + ARRIVAL, { octave: 4, vel: 0.44 }),
        call: melody(SINKING + ' | ' + sinking('1'), { octave: 3, gate: 1, vel: 0.5 }),
        choir: hold({ octave: 3, voicing: 'open', vel: 0.4 }),
        deep: hold({ octave: 2, voicing: 'open', vel: 0.5 }),
        pad: hold({ octave: 3, voicing: 'open', vel: 0.42 }),
        sub: melody(ROOTS + ' | ' + roots("1'"), { octave: 1, gate: 0.95, vel: 0.62 }),
        bass: melody(PULSE + ' | ' + pulse("1'"), { octave: 2, gate: 0.8, vel: 0.64 }),
        rise: riff('x...x...x...x.x.', [1, 3, 5, 8, 10], { octave: 2, gate: 1.2, vel: 0.54 }),
        glow: arp({ rate: 1, octave: 4, span: 2, order: 'up', vel: 0.42, gate: 1.2, accent: 0.12 }),
        light: melody(LIGHTS, { octave: 5, vel: 0.42 }),
        pulse: beat('x...x...x...x...', { vel: 0.76 }),
        snap: beat('........x.......', { vel: 0.64, fillLastBar: '........x...x.xx' }),
        pressure: beat('..............x.', { vel: 0.5 }),
        krill: beat('xoxoxoxoxoxoxoxo', { vel: 0.48 }),
        tick: beat('..x...x...x...x.', { vel: 0.52 }),
      },
    },
    {
      name: 'sinking with the dawn',
      kind: 'outro',
      bars: 4,
      intensity: 0.24,
      chords: ['VI7', 'iv7', 'iadd9', 'iadd9'],
      parts: {
        call: melody('6:16 | 4:16 | 3:16 | 1:16', { octave: 3, gate: 1, vel: 0.46 }),
        deep: hold({ octave: 2, voicing: 'open', vel: 0.5 }),
        sub: melody('6:16 | 4:16 | 1:32', { octave: 1, gate: 0.95, vel: 0.54 }),
        glow: arp({ rate: 2, octave: 4, span: 2, order: 'down', vel: 0.36, gate: 1.2, ramp: [1, 0.4] }),
        light: melody(LIGHTS, { octave: 5, vel: 0.36 }),
      },
    },
  ],
  loopFrom: 1,
});
