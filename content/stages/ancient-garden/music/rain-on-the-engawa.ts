import { arp, beat, composition, hold, melody, riff } from '@prismfall/sdk';

/**
 * "Rain on the Engawa": a slow three-in-a-bar in A (in scale) at 76 BPM. Plucked strings drip like
 * rain from the eaves, a bamboo flute breathes long phrases over them, and one low drum marks the
 * bar now and then. Sparse on purpose: the silences are part of it. Original composition for Prismfall.
 */
export default composition({
  id: 'ancient-garden-rain-on-the-engawa',
  title: 'Rain on the Engawa',
  bpm: 76,
  beatsPerBar: 3,
  key: 'A',
  scale: 'inScale',
  swing: 0,
  space: { decay: 4.2, wet: 0.42, damping: 0.4 },
  stinger: 'koto',
  instruments: {
    koto: { kind: 'guitar', decay: 1.9, cutoff: 4200, resonance: 1.4, gain: 0.3, pan: -0.2, reverb: 0.5, delay: 0.22 },
    drip: { kind: 'guitar', decay: 0.8, cutoff: 5200, gain: 0.16, pan: 0.3, reverb: 0.6, delay: 0.35, layer: 0.3 },
    flute: { kind: 'flute', index: 1.8, attack: 0.12, release: 0.3, gain: 0.26, pan: 0.1, reverb: 0.65, glide: 0.09 },
    pad: { kind: 'pad', wave: 'triangle', voices: 3, detune: 7, cutoff: 1100, attack: 2, release: 4, gain: 0.2, reverb: 0.7 },
    bass: { kind: 'sub', attack: 0.04, release: 0.5, gain: 0.3 },
    drum: { kind: 'tom', tone: 62, decay: 0.7, gain: 0.34, reverb: 0.55 },
    rim: { kind: 'perc', gain: 0.14, pan: -0.3, reverb: 0.5, layer: 0.4 },
    bell: { kind: 'bell', ratio: 3.01, index: 1.6, decay: 3.4, gain: 0.12, pan: 0.25, reverb: 0.7, layer: 0.5 },
  },
  sections: [
    {
      name: 'first drops',
      kind: 'intro',
      bars: 8,
      intensity: 0.18,
      chords: ['i', 'i', 'iv', 'iv', 'i', 'i', 'v', 'i'],
      parts: {
        pad: hold({ octave: 3, voicing: 'open', vel: 0.36, every: 2 }),
        koto: melody("1:4 5:4 -:4 | 4:4 -:8 | 1:4 4:4 -:4 | 5:4 -:8 | 1':4 5:4 -:4 | 4:4 3:4 -:4 | 2:4 1:4 -:4 | 1:12", { octave: 4, vel: 0.46 }),
      },
    },
    {
      name: 'the eaves',
      kind: 'verse',
      bars: 16,
      intensity: 0.36,
      chords: ['i', 'iv', 'i', 'v', 'i', 'iv', 'ii', 'i'],
      parts: {
        pad: hold({ octave: 3, voicing: 'open', vel: 0.36 }),
        koto: arp({ rate: 2, octave: 4, span: 2, order: 'updown', vel: 0.4, gate: 1.8 }),
        bass: riff('x...........', [1], { octave: 2, gate: 0.95, vel: 0.6 }),
        drum: beat('x.......................', { vel: 0.7 }),
        flute: melody("5:8 4:4 | 3:12 | 4:6 5:2 4:4 | 1:12 | 5:8 1':4 | 5:8 4:4 | 3:4 2:4 1:4 | 1:12 | -:12 | 1':8 5:4 | 4:12 | 5:6 4:2 3:4 | 2:12 | 3:4 4:4 5:4 | 4:8 2:4 | 1:12", { octave: 5, vel: 0.46 }),
      },
    },
    {
      name: 'moss',
      kind: 'verse',
      bars: 16,
      intensity: 0.5,
      chords: ['iv', 'i', 'iv', 'v', 'iv', 'i', 'v', 'i'],
      parts: {
        pad: hold({ octave: 3, voicing: 'spread', vel: 0.38 }),
        koto: arp({ rate: 2, octave: 4, span: 2, order: 'pendulum', vel: 0.42, gate: 1.8 }),
        drip: melody("-:6 5':2 -:4 | -:10 1':2 | -:4 4':2 -:6 | -:8 5':2 -:2 | -:6 1'':2 -:4 | -:10 4':2 | -:2 5':2 -:8 | -:12", { octave: 5, vel: 0.4 }),
        bass: riff('x.......x...', [1, 5], { octave: 2, gate: 0.9, vel: 0.6 }),
        drum: beat('x...........', { vel: 0.7 }),
        rim: beat('....x.....x.', { vel: 0.6 }),
        bell: melody("1:12 | -:12 | 5:12 | -:12 | 4:12 | -:12 | 5:12 | -:12", { octave: 5, vel: 0.4 }),
        flute: melody("4:4 5:4 1':4 | 5:12 | 4:4 3:4 1:4 | 5,:12 | 4:4 5:4 1':4 | 2':8 1':4 | 5:6 4:2 3:4 | 1:12 | 1':12 | 5:8 4:4 | 5:12 | 1':6 5:2 4:4 | 3:12 | 4:4 5:4 4:4 | 2:8 1:4 | 1:12", { octave: 5, vel: 0.5 }),
      },
    },
    {
      name: 'a lull',
      kind: 'break',
      bars: 8,
      intensity: 0.22,
      chords: ['i', 'i', 'v', 'v', 'iv', 'iv', 'i', 'i'],
      parts: {
        pad: hold({ octave: 3, voicing: 'open', vel: 0.38, every: 2 }),
        koto: melody("1':4 -:8 | 5:4 -:8 | 5:4 -:8 | 2:4 -:8 | 4:4 -:8 | 1:4 -:8 | 1:4 5,:4 -:4 | 1:12", { octave: 4, vel: 0.46 }),
        bell: melody("-:12 | 5:12 | -:12 | 2:12 | -:12 | 4:12 | -:12 | 1:12", { octave: 5, vel: 0.38 }),
      },
    },
    {
      name: 'steady rain',
      kind: 'drop',
      bars: 16,
      intensity: 0.7,
      chords: ['i', 'iv', 'i', 'v', 'iv', 'i', 'v', 'i'],
      parts: {
        pad: hold({ octave: 3, voicing: 'spread', vel: 0.4 }),
        koto: arp({ rate: 1, octave: 4, span: 2, order: 'updown', vel: 0.38, gate: 1.4 }),
        drip: arp({ rate: 4, octave: 5, span: 1, order: 'random', vel: 0.32, gate: 1 }),
        bass: riff('x.......x...', [1, 5], { octave: 2, gate: 0.9, vel: 0.65 }),
        drum: beat('x.......x...', { vel: 0.7 }),
        rim: beat('....x.x...x.', { vel: 0.6 }),
        bell: melody("1:12 | 4:12 | 1:12 | 5:12 | 4:12 | 1:12 | 5:12 | 1:12", { octave: 5, vel: 0.42 }),
        flute: melody("5:8 4:4 | 3:12 | 4:6 5:2 4:4 | 1:12 | 5:8 1':4 | 5:8 4:4 | 3:4 2:4 1:4 | 1:12 | 1':8 2':4 | 1':12 | 5:6 1':2 5:4 | 4:12 | 5:4 4:4 3:4 | 4:8 5:4 | 2:8 1:4 | 1:12", { octave: 5, vel: 0.54 }),
      },
    },
    {
      name: 'clearing sky',
      kind: 'outro',
      bars: 8,
      intensity: 0.26,
      chords: ['i', 'iv', 'i', 'v', 'i', 'iv', 'i', 'i'],
      parts: {
        pad: hold({ octave: 3, voicing: 'open', vel: 0.36 }),
        koto: arp({ rate: 4, octave: 4, span: 2, order: 'down', vel: 0.4, gate: 3, ramp: [1, 0.5] }),
        bass: riff('x...........', [1], { octave: 2, gate: 0.95, vel: 0.5 }),
        flute: melody("5:12 | 4:12 | 5:8 4:4 | 2:12 | 3:12 | 4:8 2:4 | 1:12 | 1:12", { octave: 5, vel: 0.44, ramp: [1, 0.6] }),
      },
    },
  ],
  loopFrom: 1,
});
