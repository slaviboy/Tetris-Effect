import { arp, bassline, beat, composition, hold, melody, once } from '@prismfall/sdk';

/**
 * The starter's track: short, and only here so that the level sounds from the first second. A
 * level needs a track of its own, with its own tempo, key, metre and one idea you could hum:
 * ADDING_LEVELS.md, section 9.
 */
export default composition({
  id: 'new-level-main',
  title: 'New Level',
  bpm: 92,
  beatsPerBar: 4,
  key: 'D',
  scale: 'dorian',
  swing: 0,
  space: { decay: 3.6, wet: 0.32, damping: 0.5 },
  stinger: 'pluck',
  instruments: {
    pad: { kind: 'pad', wave: 'triangle', voices: 3, detune: 9, cutoff: 1500, attack: 1.6, release: 3, gain: 0.3, reverb: 0.6 },
    pluck: { kind: 'pluck', cutoff: 2600, decay: 0.5, gain: 0.3, reverb: 0.35, delay: 0.3, pan: -0.2 },
    bell: { kind: 'bell', ratio: 3.5, index: 1.4, decay: 1.8, gain: 0.2, reverb: 0.6, pan: 0.25 },
    bass: { kind: 'bass', wave: 'triangle', cutoff: 520, decay: 0.3, gain: 0.4, duck: 0.3 },
    kick: { kind: 'kick', tone: 110, decay: 0.3, gain: 0.55 },
    hat: { kind: 'hat', gain: 0.14, layer: 0.3 },
    crash: { kind: 'crash', gain: 0.2, reverb: 0.5 },
  },
  sections: [
    { name: 'still', kind: 'intro', bars: 8, intensity: 0.2, chords: ['i', 'IV', 'i', 'v'], parts: { pad: hold({ octave: 3, voicing: 'open', vel: 0.5, every: 2 }), bell: melody("5:8 -:8 4:4 3:4 1:8", { octave: 4, vel: 0.5 }) } },
    {
      name: 'the swell',
      kind: 'verse',
      bars: 16,
      intensity: 0.45,
      chords: ['i', 'IV', 'i', 'v', 'VI', 'IV', 'i', 'v'],
      parts: { pad: hold({ octave: 3, voicing: 'open', vel: 0.45, every: 2 }), pluck: arp({ rate: 2, octave: 4, order: 'pendulum', vel: 0.45 }), bass: bassline('x.....x...x.....', { octave: 1 }), kick: beat('x.........x.....'), hat: beat('..x...x...x...x.', { vel: 0.4 }) },
    },
    { name: 'it rises', kind: 'build', bars: 8, intensity: 0.65, chords: ['VI', 'IV', 'v', 'v'], parts: { pad: hold({ octave: 3, vel: 0.5 }), pluck: arp({ rate: 1, octave: 4, order: 'up', vel: 0.45, ramp: [0.5, 1.1] }), bass: bassline('x...x...x...x...', { octave: 1 }), kick: beat('x...x...x...x...', { ramp: [0.5, 1] }) } },
    {
      name: 'open water',
      kind: 'drop',
      bars: 16,
      intensity: 0.9,
      chords: ['i', 'VII', 'IV', 'i', 'VI', 'VII', 'IV', 'v'],
      parts: {
        pad: hold({ octave: 3, voicing: 'spread', vel: 0.55 }),
        pluck: arp({ rate: 1, octave: 4, order: 'updown', vel: 0.5 }),
        bell: melody("5:6 4:2 3:4 1:4 | 2:6 3:2 5:8 | 6:6 5:2 4:4 2:4 | 3:16", { octave: 4, vel: 0.7 }),
        bass: bassline('x..x..x...x.x...', { octave: 1, octaves: 0.2 }),
        kick: beat('x...x...x...x...'),
        hat: beat('..x...x...x...x.', { vel: 0.6 }),
        crash: once({ vel: 0.7, dur: 16 }),
      },
    },
    { name: 'slack water', kind: 'break', bars: 8, intensity: 0.25, chords: ['VI', 'IV', 'i', 'v'], parts: { pad: hold({ octave: 3, voicing: 'open', vel: 0.5, every: 2 }), bell: melody("3:8 2:8 1:12 -:4", { octave: 4, vel: 0.5 }) } },
  ],
  loopFrom: 1,
});
