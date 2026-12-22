import { arp, beat, composition, hold, melody, riff } from '@prismfall/sdk';

/**
 * "Cenote": the still water under the forest, B pentatonic minor at 78 BPM. Mallet notes fall like
 * drops and ring off the walls in long echoes, a sub note moves once every two bars, a choir opens
 * above it like light through the roof and a slow heartbeat only joins near the end. Original
 * composition for Prismfall.
 */
export default composition({
  id: 'lost-kingdom-cenote',
  title: 'Cenote',
  bpm: 78,
  beatsPerBar: 4,
  key: 'B',
  scale: 'pentatonicMinor',
  swing: 0,
  space: { decay: 5.4, wet: 0.5, damping: 0.35 },
  stinger: 'drop',
  instruments: {
    drop: { kind: 'mallet', ratio: 3.5, index: 1.5, decay: 1.4, gain: 0.26, pan: -0.25, reverb: 0.7, delay: 0.55 },
    ring: { kind: 'bell', ratio: 2.4, index: 1.2, decay: 4, gain: 0.12, pan: 0.3, reverb: 0.8, delay: 0.4, layer: 0.3 },
    choir: { kind: 'choir', attack: 2.2, release: 4, gain: 0.18, reverb: 0.8 },
    pad: { kind: 'pad', wave: 'triangle', voices: 4, detune: 9, cutoff: 900, attack: 2.4, release: 4.5, gain: 0.2, reverb: 0.75 },
    flute: { kind: 'flute', index: 1.6, attack: 0.14, release: 0.4, gain: 0.22, pan: 0.1, reverb: 0.75, delay: 0.3, glide: 0.1, layer: 0.4 },
    sub: { kind: 'sub', attack: 0.06, release: 0.9, gain: 0.36 },
    heart: { kind: 'kick', tone: 62, decay: 0.34, gain: 0.34, layer: 0.5 },
    stone: { kind: 'perc', gain: 0.12, pan: 0.3, delay: 0.5, reverb: 0.6, layer: 0.35 },
    water: { kind: 'shaker', tone: 3000, decay: 0.2, gain: 0.07, pan: -0.3, reverb: 0.6, layer: 0.45 },
  },
  sections: [
    {
      name: 'the opening in the roof',
      kind: 'intro',
      bars: 8,
      intensity: 0.16,
      chords: ['i', 'i', 'i', 'i', 'iv', 'iv', 'i', 'i'],
      parts: {
        pad: hold({ octave: 3, voicing: 'open', vel: 0.36, every: 2 }),
        drop: melody("5:16 | -:16 | 3:16 | -:16 | 4:16 | -:8 1:8 | 1:16 | -:16", { octave: 5, vel: 0.46 }),
      },
    },
    {
      name: 'still water',
      kind: 'verse',
      bars: 16,
      intensity: 0.34,
      chords: ['i', 'i', 'iv', 'iv', 'i', 'i', 'v', 'v'],
      parts: {
        pad: hold({ octave: 3, voicing: 'open', vel: 0.36, every: 2 }),
        choir: hold({ octave: 4, voicing: 'close', vel: 0.34, every: 2 }),
        sub: riff('x...............................', [1], { octave: 1, gate: 0.9, vel: 0.6 }),
        drop: melody("5:8 3:8 | -:8 1:8 | 4:8 1':8 | -:8 5:8 | 3:8 1:8 | -:8 5,:8 | 2:8 5:8 | -:16 | 1':8 5:8 | -:8 3:8 | 4:8 1:8 | -:8 4:8 | 5:8 3:8 | -:8 1:8 | 2:8 5,:8 | 1:16", { octave: 5, vel: 0.46 }),
        stone: beat('......x.........................', { vel: 0.5 }),
      },
    },
    {
      name: 'roots in the dark',
      kind: 'verse',
      bars: 16,
      intensity: 0.48,
      chords: ['iv', 'iv', 'i', 'i', 'iv', 'iv', 'v', 'v'],
      parts: {
        pad: hold({ octave: 3, voicing: 'spread', vel: 0.38 }),
        choir: hold({ octave: 4, voicing: 'close', vel: 0.36, every: 2 }),
        sub: riff('x...............................', [1], { octave: 1, gate: 0.9, vel: 0.6 }),
        ring: melody("1:16 | -:16 | 5:16 | -:16 | 4:16 | -:16 | 2:16 | -:16", { octave: 5, vel: 0.38 }),
        water: beat('....x.......x...', { vel: 0.4 }),
        stone: beat('......x.......x.................', { vel: 0.5 }),
        drop: arp({ rate: 4, octave: 5, span: 1, order: 'updown', vel: 0.4, gate: 3 }),
        flute: melody("4:12 5:4 | 1':16 | 5:12 3:4 | 1:16 | 4:12 1':4 | 5:16 | 2:12 5:4 | 2:16", { octave: 5, vel: 0.42 }),
      },
    },
    {
      name: 'holding breath',
      kind: 'break',
      bars: 8,
      intensity: 0.18,
      chords: ['i', 'i', 'iv', 'iv', 'i', 'i', 'i', 'i'],
      parts: {
        pad: hold({ octave: 3, voicing: 'open', vel: 0.38, every: 2 }),
        ring: melody("5:16 | -:16 | 4:16 | -:16 | 3:16 | -:16 | 1:16 | -:16", { octave: 5, vel: 0.38 }),
      },
    },
    {
      name: 'cenote',
      kind: 'drop',
      bars: 16,
      intensity: 0.66,
      chords: ['i', 'i', 'iv', 'iv', 'i', 'i', 'v', 'v'],
      parts: {
        pad: hold({ octave: 3, voicing: 'spread', vel: 0.4 }),
        choir: hold({ octave: 4, voicing: 'close', vel: 0.4 }),
        sub: riff('x...............', [1], { octave: 1, gate: 0.9, vel: 0.6 }),
        heart: beat('x..x............', { vel: 0.7 }),
        water: beat('....x.......x...', { vel: 0.4 }),
        stone: beat('......x.......x.', { vel: 0.5 }),
        ring: melody("1:16 | 5:16 | 4:16 | 1:16 | 3:16 | 5:16 | 2:16 | 5:16", { octave: 5, vel: 0.38 }),
        drop: arp({ rate: 2, octave: 5, span: 1, order: 'pendulum', vel: 0.4, gate: 1.8 }),
        flute: melody("5:12 3:4 | 1:16 | 4:12 1':4 | 5:16 | 1':12 5:4 | 3:16 | 2:12 4:4 | 5:16 | 5:12 1':4 | 3':16 | 1':12 4:4 | 5:16 | 3:12 1:4 | 5,:16 | 2:8 5:8 | 1:16", { octave: 5, vel: 0.46 }),
      },
    },
    {
      name: 'the surface closes',
      kind: 'outro',
      bars: 8,
      intensity: 0.18,
      chords: ['i', 'i', 'iv', 'iv', 'i', 'i', 'i', 'i'],
      parts: {
        pad: hold({ octave: 3, voicing: 'open', vel: 0.36, every: 2 }),
        choir: hold({ octave: 4, voicing: 'close', vel: 0.32, every: 2 }),
        drop: melody("5:16 | -:16 | 3:16 | -:16 | 4:16 | -:16 | 1:16 | -:16", { octave: 5, vel: 0.42, ramp: [1, 0.5] }),
      },
    },
  ],
  loopFrom: 1,
});
