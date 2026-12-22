import { arp, beat, composition, hold, melody, riff } from '@prismfall/sdk';

/**
 * "Thousand Cranes": patient and bright, G pentatonic major at 88 BPM. A music box folds the same
 * small figure over and over while strings open underneath it a little wider each time; a second
 * box joins a fourth above, and a soft pulse arrives only once the paper is nearly a bird. Original
 * composition for Prismfall.
 */
export default composition({
  id: 'folded-sky-thousand-cranes',
  title: 'Thousand Cranes',
  bpm: 88,
  beatsPerBar: 4,
  key: 'G',
  scale: 'pentatonicMajor',
  swing: 0,
  space: { decay: 3.6, wet: 0.38, damping: 0.4 },
  stinger: 'box',
  instruments: {
    box: { kind: 'mallet', ratio: 5, index: 0.9, decay: 1, gain: 0.468, pan: -0.2, reverb: 0.5, delay: 0.25 },
    box2: { kind: 'mallet', ratio: 7, index: 0.6, decay: 0.8, gain: 0.288, pan: 0.3, reverb: 0.55, delay: 0.3, layer: 0.3 },
    strings: { kind: 'strings', wave: 'sawtooth', voices: 5, detune: 12, cutoff: 1500, attack: 1.2, release: 3, gain: 0.396, reverb: 0.65 },
    cello: { kind: 'strings', wave: 'sawtooth', voices: 2, detune: 6, cutoff: 800, attack: 0.3, release: 1.2, gain: 0.432, reverb: 0.5, layer: 0.25 },
    flute: { kind: 'flute', gain: 0.396, pan: 0.15, reverb: 0.6, glide: 0.05, layer: 0.45 },
    harp: { kind: 'guitar', decay: 2, cutoff: 4600, gain: 0.324, pan: 0.2, reverb: 0.6, layer: 0.4 },
    low: { kind: 'sub', attack: 0.04, release: 0.6, gain: 0.379 },
    pulse: { kind: 'kick', tone: 80, decay: 0.24, gain: 0.648, layer: 0.5 },
    paper: { kind: 'shaker', tone: 7800, decay: 0.04, gain: 0.18, pan: -0.25, layer: 0.35 },
  },
  sections: [
    {
      name: 'the first fold',
      kind: 'intro',
      bars: 8,
      intensity: 0.2,
      chords: ['I', 'I', 'IV', 'IV', 'I', 'I', 'V', 'V'],
      parts: {
        box: melody("1:2 3:2 5:4 3:2 5:2 1':4 | 5:2 3:2 1:4 -:8 | 4:2 1':2 2':4 1':2 4:2 2:4 | 4:2 2:2 1:4 -:8 | 1:2 3:2 5:4 3:2 5:2 1':4 | 2':2 1':2 5:4 -:8 | 5:2 2':2 3':4 2':2 5:2 3:4 | 2:8 -:8", { octave: 5, vel: 0.46, ramp: [0.5, 1] }),
      },
    },
    {
      name: 'crease and turn',
      kind: 'verse',
      bars: 16,
      intensity: 0.38,
      chords: ['I', 'I', 'IV', 'IV', 'I', 'I', 'V', 'V'],
      parts: {
        strings: hold({ octave: 3, voicing: 'open', vel: 0.34, every: 2 }),
        cello: riff('x...............', [1], { octave: 2, gate: 0.95, vel: 0.5 }),
        low: riff('x...............', [1], { octave: 1, gate: 0.95, vel: 0.6 }),
        box: melody("1:2 3:2 5:4 3:2 5:2 1':4 | 5:2 3:2 1:4 -:8 | 4:2 1':2 2':4 1':2 4:2 2:4 | 4:2 2:2 1:4 -:8 | 1:2 3:2 5:4 3:2 5:2 1':4 | 2':2 1':2 5:4 -:8 | 5:2 2':2 3':4 2':2 5:2 3:4 | 2:8 -:8", { octave: 5, vel: 0.48 }),
        box2: melody("-:8 5:2 1':2 2':4 | -:8 3:4 5:4 | -:8 1':2 2':2 4':4 | -:8 1':4 2':4 | -:8 5:2 1':2 3':4 | -:8 5:4 1':4 | -:8 2':2 3':2 5':4 | -:8 2':4 5:4", { octave: 5, vel: 0.36 }),
      },
    },
    {
      name: 'wings',
      kind: 'verse',
      bars: 16,
      intensity: 0.54,
      chords: ['IV', 'IV', 'I', 'I', 'IV', 'IV', 'V', 'V'],
      parts: {
        strings: hold({ octave: 3, voicing: 'spread', vel: 0.38 }),
        cello: riff('x.......x.......', [1, 5], { octave: 2, gate: 0.95, vel: 0.5 }),
        low: riff('x...............', [1], { octave: 1, gate: 0.95, vel: 0.65 }),
        harp: arp({ rate: 2, octave: 4, span: 2, order: 'up', vel: 0.34, gate: 2 }),
        paper: beat('..x...x...x...x.', { vel: 0.5 }),
        box: melody("4:2 1':2 2':4 1':2 4:2 2:4 | 4:2 2:2 1:4 2:4 4:4 | 1:2 3:2 5:4 3:2 5:2 1':4 | 5:2 3:2 1:4 3:4 5:4 | 4:2 1':2 2':4 4':2 2':2 1':4 | 2':2 1':2 4:4 2:4 4:4 | 5:2 2':2 3':4 2':2 5:2 3:4 | 2:8 -:8", { octave: 5, vel: 0.5 }),
        flute: melody("1':16 | 2':12 1':4 | 5:16 | 3:12 5:4 | 1':16 | 4':12 2':4 | 2':16 | 5:12 -:4", { octave: 5, vel: 0.42 }),
      },
    },
    {
      name: 'held in the hand',
      kind: 'break',
      bars: 8,
      intensity: 0.22,
      chords: ['I', 'I', 'IV', 'IV', 'V', 'V', 'I', 'I'],
      parts: {
        strings: hold({ octave: 3, voicing: 'open', vel: 0.36, every: 2 }),
        harp: melody("1:4 3:4 5:8 | -:16 | 4:4 1':4 2':8 | -:16 | 5:4 2':4 3':8 | -:16 | 1:4 5:4 1':8 | -:16", { octave: 4, vel: 0.4 }),
        box2: melody("-:16 | 5:8 3:8 | -:16 | 2':8 1':8 | -:16 | 3':8 2':8 | -:16 | 1':16", { octave: 5, vel: 0.36 }),
      },
    },
    {
      name: 'thousand cranes',
      kind: 'drop',
      bars: 16,
      intensity: 0.74,
      chords: ['I', 'I', 'IV', 'IV', 'I', 'I', 'V', 'V'],
      parts: {
        strings: hold({ octave: 3, voicing: 'spread', vel: 0.4 }),
        cello: riff('x.......x.......', [1, 5], { octave: 2, gate: 0.95, vel: 0.55 }),
        low: riff('x.......x.......', [1, 1], { octave: 1, gate: 0.95, vel: 0.7 }),
        harp: arp({ rate: 2, octave: 4, span: 2, order: 'updown', vel: 0.34, gate: 2 }),
        pulse: beat('x.........x.....', { vel: 0.7 }),
        paper: beat('..x...x...x...x.', { vel: 0.5 }),
        box: melody("1:2 3:2 5:4 3:2 5:2 1':4 | 5:2 3:2 1:4 3:4 5:4 | 4:2 1':2 2':4 1':2 4:2 2:4 | 4:2 2:2 1:4 2:4 4:4 | 1:2 3:2 5:4 3:2 5:2 1':4 | 2':2 1':2 5:4 1':4 2':4 | 5:2 2':2 3':4 2':2 5:2 3:4 | 2:8 5:8", { octave: 5, vel: 0.52 }),
        box2: arp({ rate: 2, octave: 6, span: 1, order: 'down', vel: 0.3, gate: 1.4 }),
        flute: melody("5:12 1':4 | 2':16 | 1':12 2':4 | 4':16 | 5:12 3':4 | 2':16 | 3':12 2':4 | 5:12 -:4", { octave: 5, vel: 0.46 }),
      },
    },
    {
      name: 'let go',
      kind: 'outro',
      bars: 8,
      intensity: 0.22,
      chords: ['I', 'I', 'IV', 'IV', 'I', 'I', 'I', 'I'],
      parts: {
        strings: hold({ octave: 3, voicing: 'open', vel: 0.34, every: 2 }),
        box: melody("1:2 3:2 5:4 3:2 5:2 1':4 | 5:2 3:2 1:4 -:8 | 4:2 1':2 2':4 1':2 4:2 2:4 | 4:2 2:2 1:4 -:8 | 1:2 3:2 5:4 -:8 | 3:2 5:2 1':4 -:8 | 5:8 3:8 | 1:16", { octave: 5, vel: 0.46, ramp: [1, 0.4] }),
      },
    },
  ],
  loopFrom: 1,
});
