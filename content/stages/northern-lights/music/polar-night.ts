import { arp, beat, composition, hold, melody, riff } from '@prismfall/sdk';

/**
 * "Polar Night": the dark half of the year, E minor at 60 BPM. Very slow bells over a pad that
 * hardly moves, a deep note once every two bars, and a single high flute line that rises as the
 * lights do; when they flare, glass mallets step through the chord in slow eighths over a faint
 * heartbeat, then fade. Original composition for Prismfall.
 */
export default composition({
  id: 'northern-lights-polar-night',
  title: 'Polar Night',
  bpm: 60,
  beatsPerBar: 4,
  key: 'E',
  scale: 'minor',
  swing: 0,
  space: { decay: 6, wet: 0.5, damping: 0.3 },
  stinger: 'bells',
  instruments: {
    pad: { kind: 'pad', wave: 'sawtooth', voices: 6, detune: 14, cutoff: 900, attack: 3, release: 5, gain: 0.341, reverb: 0.8 },
    ice: { kind: 'pad', wave: 'triangle', voices: 3, detune: 6, cutoff: 3200, attack: 2.4, release: 4, gain: 0.155, pan: 0.2, reverb: 0.8, layer: 0.3 },
    bells: { kind: 'bell', ratio: 3.5, index: 1.8, decay: 4.5, gain: 0.279, pan: -0.2, reverb: 0.75, delay: 0.4 },
    shimmer: { kind: 'mallet', ratio: 4, index: 1.2, decay: 0.9, gain: 0.36, pan: 0.3, reverb: 0.6, delay: 0.4, layer: 0.4 },
    flute: { kind: 'flute', index: 0.9, attack: 0.2, release: 0.6, gain: 0.31, reverb: 0.8, delay: 0.3, glide: 0.12, layer: 0.25 },
    choir: { kind: 'choir', attack: 2.4, release: 4, gain: 0.248, reverb: 0.8, layer: 0.45 },
    sub: { kind: 'sub', attack: 0.08, release: 1.2, gain: 0.558 },
    heart: { kind: 'kick', tone: 58, decay: 0.4, gain: 0.5, layer: 0.4 },
    tick: { kind: 'perc', gain: 0.3, pan: -0.3, delay: 0.3, reverb: 0.5, layer: 0.4 },
    wind: { kind: 'shaker', tone: 2200, decay: 0.8, gain: 0.077, reverb: 0.6, layer: 0.35 },
  },
  sections: [
    {
      name: 'no horizon',
      kind: 'intro',
      bars: 4,
      intensity: 0.14,
      chords: ['i', 'i', 'VI', 'VI'],
      parts: {
        pad: hold({ octave: 3, voicing: 'spread', vel: 0.4, every: 2 }),
        bells: melody("5:16 | -:16 | 3:16 | -:16", { octave: 5, vel: 0.42 }),
      },
    },
    {
      name: 'the long dark',
      kind: 'verse',
      bars: 16,
      intensity: 0.3,
      chords: ['i', 'i', 'VI', 'VI', 'III', 'III', 'VII', 'VII'],
      parts: {
        pad: hold({ octave: 3, voicing: 'spread', vel: 0.4, every: 2 }),
        sub: riff('x...............................', [1], { octave: 1, gate: 0.95, vel: 0.55 }),
        bells: melody("5:16 | 3:16 | 1':16 | 6:16 | 5:16 | 3:16 | 2:16 | -:16 | 5:16 | 1':16 | 6:16 | 3:16 | 7:16 | 5:16 | 4:16 | 2:16", { octave: 5, vel: 0.44 }),
        flute: melody("-:32 | -:16 3:16 | -:32 | -:16 2:16 | -:32 | -:16 1:16 | -:32 | 5:16 2:16", { octave: 5, vel: 0.38 }),
      },
    },
    {
      name: 'first green',
      kind: 'verse',
      bars: 16,
      intensity: 0.46,
      chords: ['VI', 'VI', 'III', 'III', 'iv', 'iv', 'v', 'v'],
      parts: {
        pad: hold({ octave: 3, voicing: 'spread', vel: 0.42 }),
        ice: hold({ octave: 5, voicing: 'close', vel: 0.36, every: 2 }),
        sub: riff('x...............', [1], { octave: 1, gate: 0.95, vel: 0.55 }),
        wind: beat('........x.......................', { vel: 0.5 }),
        bells: melody("1':16 | 6:16 | 5:16 | 3:16 | 6:16 | 4:16 | 7:16 | 5:16", { octave: 5, vel: 0.44 }),
        shimmer: arp({ rate: 4, octave: 5, span: 1, order: 'up', vel: 0.3, gate: 1.4, startBar: 8 }),
        flute: melody("6:12 1':4 | 3':16 | 5:12 7:4 | 2':16 | 4:12 6:4 | 1':16 | 5:12 7:4 | 2':16 | 3':12 1':4 | 6:16 | 2':12 7:4 | 5:16 | 1':12 6:4 | 4:16 | 7:8 5:8 | 2:16", { octave: 5, vel: 0.42 }),
      },
    },
    {
      name: 'the sky holds still',
      kind: 'break',
      bars: 4,
      intensity: 0.16,
      chords: ['i', 'i', 'VI', 'VI'],
      parts: {
        pad: hold({ octave: 3, voicing: 'spread', vel: 0.42, every: 2 }),
        bells: melody("1:16 | -:16 | 6,:16 | -:16", { octave: 5, vel: 0.4 }),
      },
    },
    {
      name: 'curtains',
      kind: 'drop',
      bars: 16,
      intensity: 0.68,
      chords: ['i', 'VI', 'III', 'VII', 'i', 'VI', 'iv', 'v'],
      parts: {
        pad: hold({ octave: 3, voicing: 'spread', vel: 0.44 }),
        ice: hold({ octave: 5, voicing: 'close', vel: 0.38 }),
        choir: hold({ octave: 4, voicing: 'close', vel: 0.4 }),
        sub: riff('x...............', [1], { octave: 1, gate: 0.95, vel: 0.6 }),
        wind: beat('........x.......', { vel: 0.5 }),
        heart: beat('x.....x.........', { vel: 0.7 }),
        tick: beat('..x...x...x...x.', { vel: 0.6 }),
        shimmer: arp({ rate: 2, octave: 5, span: 2, order: 'updown', vel: 0.5, gate: 1.4, accent: 0.1 }),
        bells: melody("5:16 | 1':16 | 7:16 | 2':16 | 3':16 | 1':16 | 6:16 | 7:16", { octave: 5, vel: 0.46 }),
        flute: melody("5:12 7:4 | 1':16 | 7:12 5:4 | 2':16 | 3':12 2':4 | 1':16 | 6:12 4:4 | 5:16 | 1':12 3':4 | 3':16 | 2':12 7:4 | 5':16 | 3':12 1':4 | 6:16 | 4:8 6:8 | 7:16", { octave: 5, vel: 0.46 }),
      },
    },
    {
      name: 'stars again',
      kind: 'outro',
      bars: 8,
      intensity: 0.2,
      chords: ['i', 'i', 'VI', 'VI', 'i', 'i', 'i', 'i'],
      parts: {
        pad: hold({ octave: 3, voicing: 'spread', vel: 0.4, every: 2 }),
        sub: riff('x...............................', [1], { octave: 1, gate: 0.95, vel: 0.5 }),
        bells: melody("5:16 | 3:16 | 1':16 | 6:16 | 5:16 | 3:16 | 1:16 | -:16", { octave: 5, vel: 0.42, ramp: [1, 0.5] }),
      },
    },
  ],
  loopFrom: 1,
});
